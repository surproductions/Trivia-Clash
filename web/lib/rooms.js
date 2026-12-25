'use strict';
// Online rooms over WebSockets. The server is the referee: it runs MatchEngine,
// timestamps every answer on its own clock and sends each player only their own
// view. Website and app players speak the same JSON protocol (docs/ONLINE.md).

const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { MatchEngine, EngineError, message, now, newCode, normalizeCode } = require('./engine');
const { cleanName, validName, cleanAvatar } = require('./sync');

const PROTOCOL = 1;
const MAX_ROOMS = 400;
const ROOM_IDLE_MS = 10 * 60_000;      // nobody connected
const ROOM_MAX_AGE_MS = 12 * 3600_000;
const HOST_AWAY_MS = 20_000;           // then hosting moves to someone still here
const DEFAULT_COMPENSATION = 150;

const rooms = new Map(); // code → room
let bank = null;

const ipCreates = new Map(); // ip → [times]
function allowCreate(ip) {
  const t = Date.now();
  const list = (ipCreates.get(ip) || []).filter(x => t - x < 3600_000);
  if (list.length >= 30) return false;
  list.push(t);
  ipCreates.set(ip, list);
  return true;
}

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function makeRoom(mode, settings) {
  let code;
  do { code = newCode(); } while (rooms.has(code));
  const room = {
    code,
    engine: new MatchEngine(mode, settings, bank, code),
    conns: new Map(),      // ws → playerId
    secrets: new Map(),    // playerId → sha256(seat secret)
    rtt: new Map(),        // playerId → smoothed round trip
    created: Date.now(),
    emptySince: null,
    hostAwaySince: null,
    sent: new WeakMap(),   // ws → last version sent
  };
  rooms.set(code, room);
  return room;
}

/** App versions from before Expert mode can't read that level, so they are told "hard". */
function viewFor(room, ws, pid, t) {
  const view = room.engine.view(pid, t);
  if (!ws.supportsExpert) {
    if (view.room.difficulty === 'expert') view.room.difficulty = 'hard';
    if (view.round && view.round.difficulty === 'expert') view.round.difficulty = 'hard';
  }
  return view;
}

function broadcast(room, force = false) {
  const t = now();
  for (const [ws, pid] of room.conns) {
    if (!force && room.sent.get(ws) === room.engine.version) continue;
    room.sent.set(ws, room.engine.version);
    send(ws, { t: 'state', view: viewFor(room, ws, pid, t) });
  }
}

function closeRoom(room, reason) {
  room.engine.close();
  for (const ws of room.conns.keys()) {
    send(ws, { t: 'closed', reason });
    ws.close(1000);
  }
  room.conns.clear();
  rooms.delete(room.code);
}

function connectedIds(room) { return new Set(room.conns.values()); }

function disconnect(room, ws) {
  const pid = room.conns.get(ws);
  room.conns.delete(ws);
  if (pid && !connectedIds(room).has(pid)) {
    room.engine.setConnected(pid, false);
    broadcast(room);
  }
}

function compensation(room, pid) {
  const rtt = room.rtt.get(pid);
  return rtt == null ? DEFAULT_COMPENSATION : rtt + 40;
}

/** First message on a socket: create a room, or join one with its code. */
function hello(ws, msg, ip, state) {
  if (msg.v !== PROTOCOL) return send(ws, { t: 'rejected', reason: 'Please update Beat the Clock Trivia to play online.' });
  const pid = String(msg.playerId || '').slice(0, 64);
  const secret = String(msg.secret || '');
  if (!/^[\w-]{8,64}$/.test(pid) || secret.length < 16 || secret.length > 128) {
    return send(ws, { t: 'rejected', reason: 'Something went wrong. Try again.' });
  }
  ws.supportsExpert = Array.isArray(msg.supports) && msg.supports.includes('expert');
  const name = validName(msg.name) ? cleanName(msg.name) : 'Player';
  const avatar = cleanAvatar(msg.avatar);
  const seen = Array.isArray(msg.seen) ? msg.seen.slice(-600).map(String) : [];

  let room;
  if (msg.create) {
    const mode = ['solo', 'ffa', 'teams'].includes(msg.create.mode) ? msg.create.mode : 'ffa';
    if (rooms.size >= MAX_ROOMS || !allowCreate(ip)) {
      return send(ws, { t: 'rejected', reason: 'Lots of games are running right now. Try again in a few minutes.' });
    }
    room = makeRoom(mode, msg.create.settings);
  } else {
    room = rooms.get(normalizeCode(msg.code));
    if (!room) return send(ws, { t: 'rejected', reason: 'No game with that code is running. Check the code with the host.' });
  }

  const hash = crypto.createHash('sha256').update(secret).digest('hex');
  const known = room.secrets.get(pid);
  if (known && known !== hash) {
    return send(ws, { t: 'rejected', reason: 'Someone with your player ID is already in this room.' });
  }
  try {
    room.engine.join(pid, name, avatar, seen);
  } catch (e) {
    if (msg.create) rooms.delete(room.code);
    return send(ws, { t: 'rejected', reason: e instanceof EngineError ? message(e.code) : 'Couldn’t join that game.' });
  }
  room.secrets.set(pid, hash);
  // The newest connection takes the seat (a reconnect, or the game opened in another window).
  for (const [other, id] of room.conns) {
    if (id !== pid || other === ws) continue;
    room.conns.delete(other);
    send(other, { t: 'closed', reason: 'You opened this game somewhere else.' });
    try { other.close(1000); } catch { /* already closed */ }
  }
  room.conns.set(ws, pid);
  room.emptySince = null;
  room.engine.setConnected(pid, true);
  state.room = room;
  state.pid = pid;

  if (room.engine.mode === 'solo' && msg.create) {
    try { room.engine.start(pid, now()); } catch (e) {
      send(ws, { t: 'notice', message: e instanceof EngineError ? message(e.code) : 'Couldn’t start.' });
    }
  }
  send(ws, { t: 'welcome', playerId: pid, code: room.code, serverNow: now() });
  broadcast(room, true);
}

function handle(ws, state, msg) {
  const room = state.room;
  const pid = state.pid;
  if (!room || !rooms.has(room.code)) return;
  const e = room.engine;
  const t = now();
  const act = fn => {
    try { fn(); } catch (err) {
      send(ws, { t: 'notice', message: err instanceof EngineError ? message(err.code) : 'Something went wrong.' });
    }
  };
  switch (msg.t) {
    case 'ready': act(() => e.setReady(pid, !!msg.ready)); break;
    case 'team': act(() => e.setTeam(pid, String(msg.target), Number(msg.team))); break;
    case 'shuffle': act(() => e.shuffleTeams(pid)); break;
    case 'settings': act(() => e.updateSettings(pid, msg.settings, msg.mode)); break;
    case 'start': act(() => e.start(pid, t)); break;
    case 'skip': act(() => e.skipReveal(pid, t)); break;
    case 'rematch': act(() => e.rematch(pid)); break;
    case 'kick': {
      const target = String(msg.target);
      act(() => {
        e.kick(pid, target);
        for (const [other, id] of room.conns) {
          if (id === target) {
            send(other, { t: 'closed', reason: 'The host removed you from the room.' });
            room.conns.delete(other);
            other.close(1000);
          }
        }
        room.secrets.delete(target);
      });
      break;
    }
    case 'submit': {
      let outcome;
      act(() => {
        outcome = e.submit(pid, Number(msg.round), Number(msg.choice), t, Number(msg.elapsedMs), compensation(room, pid));
      });
      if (outcome) send(ws, { t: 'submitResult', round: Number(msg.round), outcome });
      break;
    }
    case 'ping':
      send(ws, { t: 'pong', sentAt: msg.sentAt, serverNow: now() });
      return;
    case 'pong': {
      const rtt = Math.max(0, t - Number(msg.sentAt));
      const prev = room.rtt.get(pid);
      // Rises slowly and falls fast, so one slow packet doesn't inflate the credit.
      room.rtt.set(pid, prev == null ? rtt : (rtt < prev ? rtt : Math.round((prev * 3 + rtt) / 4)));
      return;
    }
    case 'leave':
      if (e.mode === 'solo' || (e.hostId === pid && e.mode !== 'solo' && msg.endForAll)) {
        closeRoom(room, e.mode === 'solo' ? 'Game ended.' : 'The host ended the game.');
        return;
      }
      e.leave(pid, t);
      room.conns.delete(ws);
      room.secrets.delete(pid);
      ws.close(1000);
      break;
    default:
      return;
  }
  if (e.phase === 'closed') return closeRoom(room, 'This game has ended.');
  broadcast(room);
}

/** Advances due phases, hands over hosting, tidies up idle rooms. */
function pump() {
  const t = now();
  for (const room of rooms.values()) {
    const e = room.engine;
    if (e.tick(t)) broadcast(room);
    const here = connectedIds(room);
    if (here.size === 0) {
      room.emptySince ??= Date.now();
      if (Date.now() - room.emptySince > (e.mode === 'solo' ? 60_000 : ROOM_IDLE_MS)) { closeRoom(room, 'Closed after a while with nobody in it.'); continue; }
    }
    if (Date.now() - room.created > ROOM_MAX_AGE_MS) { closeRoom(room, 'This room was open for 12 hours and has closed.'); continue; }
    if (e.mode !== 'solo' && e.hostId && !here.has(e.hostId) && here.size > 0) {
      room.hostAwaySince ??= Date.now();
      if (Date.now() - room.hostAwaySince > HOST_AWAY_MS && e.handOverFromAbsentHost()) {
        room.hostAwaySince = null;
        broadcast(room);
      }
    } else room.hostAwaySince = null;
  }
}

function probe() {
  const t = now();
  for (const room of rooms.values()) for (const ws of room.conns.keys()) send(ws, { t: 'ping', sentAt: t });
}

function attach(server, questionBank) {
  bank = questionBank;
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024 });
  wss.on('connection', (ws, req) => {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const state = { room: null, pid: null, count: 0, windowStart: Date.now() };
    ws.on('message', data => {
      // At most 40 messages a second per socket.
      if (Date.now() - state.windowStart > 1000) { state.windowStart = Date.now(); state.count = 0; }
      if (++state.count > 40) return;
      let msg;
      try { msg = JSON.parse(data.toString()); } catch { return; }
      if (!msg || typeof msg.t !== 'string') return;
      if (msg.t === 'hello') {
        if (state.room) disconnect(state.room, ws);
        hello(ws, msg, ip, state);
      } else if (msg.t === 'ping' && !state.room) {
        send(ws, { t: 'pong', sentAt: msg.sentAt, serverNow: now() });
      } else handle(ws, state, msg);
    });
    ws.on('close', () => { if (state.room) disconnect(state.room, ws); });
    ws.on('error', () => {});
  });
  // Drop sockets that stopped answering (phone locked, network gone).
  setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isStale) { ws.terminate(); continue; }
      ws.isStale = true;
      ws.once('pong', () => { ws.isStale = false; });
      try { ws.ping(); } catch { /* closed */ }
    }
  }, 15_000).unref();
  setInterval(pump, 50).unref();
  setInterval(probe, 1500).unref();
}

function lookup(code) {
  const room = rooms.get(normalizeCode(code));
  if (!room || room.engine.mode === 'solo') return null;
  const e = room.engine;
  const host = e.player(e.hostId);
  return { code: room.code, mode: e.mode, status: e.phase, hostName: host ? host.name : null,
    players: e.activePlayers.length, maxPlayers: 12 };
}

module.exports = { attach, lookup, stats: () => ({ rooms: rooms.size }) };
