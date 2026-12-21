'use strict';
// End-to-end check: starts the server, plays a 2-player online match over
// WebSockets, then links two devices through the sync API.
const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert');
const WebSocket = require('ws');

const PORT = 3900 + Math.floor(Math.random() * 50);
const base = `http://127.0.0.1:${PORT}`;
const wait = ms => new Promise(r => setTimeout(r, ms));

function client(name) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const c = { ws, name, id: `p-${name}-${Math.random().toString(36).slice(2, 10)}`, secret: 'secret-' + Math.random().toString(36).repeat(2), view: null, msgs: [] };
  ws.on('message', d => {
    const m = JSON.parse(d);
    c.msgs.push(m);
    if (m.t === 'state') c.view = m.view;
    if (m.t === 'ping') ws.send(JSON.stringify({ t: 'pong', sentAt: m.sentAt }));
  });
  c.open = new Promise(r => ws.on('open', r));
  c.send = m => ws.send(JSON.stringify(m));
  c.until = async (fn, ms = 20000) => {
    const t = Date.now();
    while (Date.now() - t < ms) { if (fn(c)) return; await wait(20); }
    throw new Error(`${name}: timed out; last status ${c.view && c.view.room.status}; msgs ${JSON.stringify(c.msgs.slice(-3))}`);
  };
  return c;
}

async function api(method, p, body, token) {
  const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() };
}

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, UPSTASH_REDIS_REST_URL: '' }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(base + '/healthz'); break; } catch { await wait(100); } }

    const meta = await api('GET', '/api/meta');
    assert.equal(meta.body.questions > 4000, true);

    // Host creates, guest joins
    const host = client('Host'); const guest = client('Guest');
    await host.open; await guest.open;
    host.send({ t: 'hello', v: 1, playerId: host.id, secret: host.secret, name: 'Host', avatar: 1, seen: [], create: { mode: 'ffa', settings: { questionCount: 5 } } });
    await host.until(c => c.view && c.view.room.status === 'lobby');
    const code = host.view.room.code;
    assert.equal((await api('GET', `/api/rooms/${code}`)).body.players, 1);
    guest.send({ t: 'hello', v: 1, playerId: guest.id, secret: guest.secret, name: 'Guest', avatar: 2, seen: [], code: code.toLowerCase() });
    await host.until(c => c.view.members.length === 2);

    // Impersonation is refused
    const fake = client('Fake'); await fake.open;
    fake.send({ t: 'hello', v: 1, playerId: guest.id, secret: 'another-secret-value-123', name: 'Fake', avatar: 0, code });
    await fake.until(c => c.msgs.some(m => m.t === 'rejected'));
    fake.ws.close();

    host.send({ t: 'start' });
    await host.until(c => c.msgs.some(m => m.t === 'notice'));
    guest.send({ t: 'ready', ready: true });
    await host.until(c => c.view.members.every(m => m.ready));
    host.send({ t: 'start' });
    await host.until(c => c.view.room.status === 'question', 10000);
    const round = host.view.round;
    assert.equal(round.options.length, 4);
    assert.equal(host.view.reveal, null);
    // wait for the shared reveal moment, then both answer
    await wait(1300);
    host.send({ t: 'submit', round: round.no, choice: 0, elapsedMs: 100 });
    guest.send({ t: 'submit', round: round.no, choice: 1, elapsedMs: 200 });
    await host.until(c => c.view.room.status === 'reveal');
    const rv = host.view.reveal;
    assert.ok(rv && Number.isInteger(rv.correctChoice));
    assert.equal(rv.distribution.reduce((a, b) => a + b, 0), 2);
    assert.ok(host.view.members.every(m => m.answered === 1));
    console.log('match: ok', code, 'host', rv.my.correct ? 'right' : 'wrong', rv.my.points);

    // Rejoin after a dropped connection keeps the seat and score (same seat secret)
    let second, rejoined;
    const scoreBefore = guest.view.members.find(m => m.id === guest.id).score;
    guest.ws.terminate();
    await host.until(c => c.view.members.find(m => m.id === guest.id).connected === false);
    rejoined = client('GuestAgain'); rejoined.id = guest.id; rejoined.secret = guest.secret; await rejoined.open;
    rejoined.send({ t: 'hello', v: 1, playerId: rejoined.id, secret: rejoined.secret, name: 'Guest', avatar: 2, seen: [], code });
    await rejoined.until(c => c.view && c.msgs.some(m => m.t === 'welcome'));
    assert.equal(rejoined.view.members.find(m => m.id === guest.id).score, scoreBefore);
    await host.until(c => c.view.members.find(m => m.id === guest.id).connected === true);

    // Opening the game in a second window takes the seat; the first is told why
    second = client('GuestWindow2'); second.id = guest.id; second.secret = guest.secret; await second.open;
    second.send({ t: 'hello', v: 1, playerId: second.id, secret: second.secret, name: 'Guest', avatar: 2, seen: [], code });
    await rejoined.until(c => c.msgs.some(m => m.t === 'closed'));
    await second.until(c => c.msgs.some(m => m.t === 'welcome'));
    assert.equal(host.view.members.find(m => m.id === guest.id).connected, true);
    console.log('rejoin: ok');
    host.send({ t: 'leave', endForAll: true });
    await wait(300);
    const late = client('Late'); await late.open;
    late.send({ t: 'hello', v: 1, playerId: late.id, secret: late.secret, name: 'Late', avatar: 0, code });
    await late.until(c => c.msgs.some(m => m.t === 'rejected'));
    late.ws.close();
    await second.until(c => c.msgs.some(m => m.t === 'closed'));
    second.ws.close(); rejoined.ws.close();

    // Solo online (the website's solo)
    const solo = client('Solo'); await solo.open;
    solo.send({ t: 'hello', v: 1, playerId: solo.id, secret: solo.secret, name: 'Solo', avatar: 3, create: { mode: 'solo', settings: { questionCount: 10, categories: ['space'] } } });
    await solo.until(c => c.view && c.view.room.status === 'question', 8000);
    assert.equal(solo.view.round.category, 'space');
    assert.equal((await api('GET', `/api/rooms/${solo.view.room.code}`)).status, 404);
    solo.ws.close(); host.ws.close(); guest.ws.close();
    console.log('solo: ok');

    // Sync: register on the app, link the website, stats add up
    const a = await api('POST', '/api/sync/register', { name: 'Sam', avatar: 4, kind: 'app', stats: { gamesPlayed: 3, questionsAnswered: 30, correctAnswers: 20, bestStreak: 5, bestScores: { '10': 9000 } } });
    assert.equal(a.status, 200);
    const link = await api('POST', '/api/sync/link', {}, a.body.token);
    assert.match(link.body.code, /^[A-Z0-9]{6}$/);
    const w = await api('POST', '/api/sync/claim', { code: link.body.code.toLowerCase(), kind: 'web', stats: { gamesPlayed: 1, questionsAnswered: 10, correctAnswers: 9, bestStreak: 7, bestScores: { '10': 8000 } } });
    assert.equal(w.status, 200);
    assert.equal(w.body.player.name, 'Sam');
    assert.equal(w.body.player.totals.gamesPlayed, 4);
    assert.equal(w.body.player.totals.bestStreak, 7);
    assert.equal(w.body.player.totals.bestScores['10'], 9000);
    assert.equal((await api('POST', '/api/sync/claim', { code: link.body.code })).status, 404); // used once
    const prof = await api('PUT', '/api/sync/profile', { name: 'Sammy', avatar: 2, at: Date.now() }, w.body.token);
    assert.equal(prof.body.player.name, 'Sammy');
    const back = await api('GET', '/api/sync/me', null, a.body.token);
    assert.equal(back.body.player.name, 'Sammy');
    assert.equal(back.body.player.devices.length, 2);
    await api('PUT', '/api/sync/stats', { stats: { gamesPlayed: 4, questionsAnswered: 40, correctAnswers: 25 } }, a.body.token);
    assert.equal((await api('GET', '/api/sync/me', null, w.body.token)).body.player.totals.gamesPlayed, 5);
    assert.equal((await api('DELETE', '/api/sync/device', null, w.body.token)).status, 200);
    assert.equal((await api('GET', '/api/sync/me', null, w.body.token)).status, 401);
    assert.equal((await api('PUT', '/api/sync/profile', { name: 'x' }, a.body.token)).status, 400);
    console.log('sync: ok');
    console.log('ALL OK');
  } finally {
    server.kill();
  }
})().catch(e => { console.error(e); process.exit(1); });
