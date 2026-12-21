'use strict';
// Sync between the iPhone app and the website. No accounts or email: each
// device gets a random token, and a short link code (shown on one device, typed
// on the other) puts a second device on the same player.
//
// A player keeps each device's own stats separately, so totals are simply the
// sum (games, answers, wins) or the best (streak, best scores) across devices,
// and nothing is ever counted twice.
//
//   tc:p:<playerId>   { id, name, avatar, profileAt, created, devices: { <deviceId>: { kind, label, stats, at } } }
//   tc:t:<sha256>     { pid, did }                 a device's token (only the hash is kept)
//   tc:l:<CODE>       playerId                     link code, 10 minutes

const crypto = require('crypto');
const store = require('./store');

const LINK_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LINK_TTL = 600;
const MAX_DEVICES = 10;
const BLOCKED = ['fuck', 'shit', 'cunt', 'nigg', 'fag', 'bitch', 'whore', 'slut', 'rape', 'nazi',
  'hitler', 'kike', 'spic', 'chink', 'retard'];

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const sha = s => crypto.createHash('sha256').update(s).digest('hex');

/** Same rules as Profile.clean / Profile.isValid in the app. */
function cleanName(raw) {
  const s = String(raw || '').split(/\s+/).filter(Boolean).join(' ').replace(/[\u0000-\u001f\u007f]/g, '');
  return [...s].slice(0, 16).join('');
}
function validName(raw) {
  const n = cleanName(raw);
  const len = [...n].length;
  return len >= 2 && len <= 16 && !BLOCKED.some(b => n.toLowerCase().includes(b));
}
function cleanAvatar(a) {
  const n = Number(a);
  return Number.isInteger(n) ? Math.min(Math.max(n, 0), 11) : 0;
}

const int = (v, max = 1e9) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : 0;
};

/** The app's SoloStats, checked. */
function cleanStats(raw) {
  const s = raw || {};
  const best = {};
  for (const k of ['10', '20', '30']) if (s.bestScores && s.bestScores[k] != null) best[k] = int(s.bestScores[k], 100000);
  const questionsAnswered = int(s.questionsAnswered);
  return {
    gamesPlayed: int(s.gamesPlayed),
    questionsAnswered,
    correctAnswers: Math.min(int(s.correctAnswers), questionsAnswered),
    bestStreak: int(s.bestStreak, 1000),
    bestScores: best,
    multiplayerGames: int(s.multiplayerGames),
    multiplayerWins: Math.min(int(s.multiplayerWins), int(s.multiplayerGames)),
  };
}

function totals(player) {
  const t = { gamesPlayed: 0, questionsAnswered: 0, correctAnswers: 0, bestStreak: 0, bestScores: {},
    multiplayerGames: 0, multiplayerWins: 0 };
  for (const d of Object.values(player.devices)) {
    const s = d.stats || {};
    for (const k of ['gamesPlayed', 'questionsAnswered', 'correctAnswers', 'multiplayerGames', 'multiplayerWins']) t[k] += s[k] || 0;
    t.bestStreak = Math.max(t.bestStreak, s.bestStreak || 0);
    for (const [k, v] of Object.entries(s.bestScores || {})) t.bestScores[k] = Math.max(t.bestScores[k] || 0, v);
  }
  return t;
}

function publicPlayer(player, did) {
  return {
    id: player.id,
    name: player.name,
    avatar: player.avatar,
    profileAt: player.profileAt,
    totals: totals(player),
    devices: Object.entries(player.devices)
      .map(([id, d]) => ({ label: d.label, kind: d.kind, at: d.at, thisDevice: id === did }))
      .sort((a, b) => b.at - a.at),
  };
}

function deviceLabel(kind, label) {
  const l = String(label || '').replace(/[^\w ·.,()'-]/g, '').slice(0, 40).trim();
  return l || (kind === 'app' ? 'iPhone app' : 'Web browser');
}

async function addDevice(player, kind, label) {
  const ids = Object.keys(player.devices);
  if (ids.length >= MAX_DEVICES) {
    // Make room by forgetting the device used longest ago.
    const oldest = ids.sort((a, b) => player.devices[a].at - player.devices[b].at)[0];
    delete player.devices[oldest];
  }
  const did = crypto.randomUUID();
  const token = crypto.randomBytes(32).toString('base64url');
  player.devices[did] = { kind: kind === 'app' ? 'app' : 'web', label: deviceLabel(kind, label), stats: null, at: Date.now() };
  await store.set(`t:${sha(token)}`, { pid: player.id, did });
  return { did, token };
}

async function register(body) {
  if (!validName(body.name)) throw new HttpError(400, 'Choose a name of 2 to 16 characters.');
  const player = {
    id: crypto.randomUUID(), name: cleanName(body.name), avatar: cleanAvatar(body.avatar),
    profileAt: Date.now(), created: Date.now(), devices: {},
  };
  const { did, token } = await addDevice(player, body.kind, body.label);
  if (body.stats) player.devices[did].stats = cleanStats(body.stats);
  await store.set(`p:${player.id}`, player);
  return { token, player: publicPlayer(player, did) };
}

/** Finds the player and device for a request's bearer token. */
async function auth(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token || token.length > 100) throw new HttpError(401, 'This device isn’t syncing. Turn sync on again.');
  const ref = await store.get(`t:${sha(token)}`);
  if (!ref) throw new HttpError(401, 'This device isn’t syncing any more. Turn sync on again.');
  const player = await store.get(`p:${ref.pid}`);
  if (!player || !player.devices[ref.did]) {
    await store.del(`t:${sha(token)}`);
    throw new HttpError(401, 'This device was removed from sync. Turn sync on again.');
  }
  return { player, did: ref.did, tokenHash: sha(token) };
}

async function me(req) {
  const { player, did } = await auth(req);
  player.devices[did].at = Date.now();
  await store.set(`p:${player.id}`, player);
  return { player: publicPlayer(player, did) };
}

/** Last change wins: `at` is when the person changed their name or badge. */
async function setProfile(req, body) {
  const { player, did } = await auth(req);
  if (!validName(body.name)) throw new HttpError(400, 'Choose a name of 2 to 16 characters.');
  const at = Math.min(int(body.at, 1e14) || Date.now(), Date.now() + 60_000);
  if (at >= (player.profileAt || 0)) {
    player.name = cleanName(body.name);
    player.avatar = cleanAvatar(body.avatar);
    player.profileAt = at;
  }
  player.devices[did].at = Date.now();
  await store.set(`p:${player.id}`, player);
  return { player: publicPlayer(player, did) };
}

async function setStats(req, body) {
  const { player, did } = await auth(req);
  player.devices[did].stats = cleanStats(body.stats);
  player.devices[did].at = Date.now();
  await store.set(`p:${player.id}`, player);
  return { player: publicPlayer(player, did) };
}

async function linkStart(req) {
  const { player } = await auth(req);
  for (let tries = 0; tries < 8; tries++) {
    let code = '';
    for (let i = 0; i < 6; i++) code += LINK_ALPHABET[crypto.randomInt(LINK_ALPHABET.length)];
    if (await store.setNew(`l:${code}`, player.id, LINK_TTL)) {
      return { code, expiresInSec: LINK_TTL };
    }
  }
  throw new HttpError(503, 'Couldn’t make a code just now. Try again.');
}

function normalizeLink(raw) {
  return String(raw || '').toUpperCase().split('').filter(c => LINK_ALPHABET.includes(c)).join('').slice(0, 6);
}

/** Puts this device on the player who showed the code. The code works once. */
async function linkClaim(body) {
  const code = normalizeLink(body.code);
  if (code.length !== 6) throw new HttpError(400, 'Link codes have 6 letters and numbers.');
  const pid = await store.get(`l:${code}`);
  if (!pid) throw new HttpError(404, 'That code didn’t work. Codes last 10 minutes; make a new one.');
  await store.del(`l:${code}`);
  const player = await store.get(`p:${pid}`);
  if (!player) throw new HttpError(404, 'That player no longer exists.');
  const { did, token } = await addDevice(player, body.kind, body.label);
  if (body.stats) player.devices[did].stats = cleanStats(body.stats);
  await store.set(`p:${player.id}`, player);
  return { token, player: publicPlayer(player, did) };
}

/** Stops syncing this device: its stats leave the totals and its token stops working. */
async function removeDevice(req) {
  const { player, did, tokenHash } = await auth(req);
  delete player.devices[did];
  await store.del(`t:${tokenHash}`);
  if (Object.keys(player.devices).length === 0) await store.del(`p:${player.id}`);
  else await store.set(`p:${player.id}`, player);
  return { ok: true };
}

module.exports = {
  register, me, setProfile, setStats, linkStart, linkClaim, removeDevice,
  HttpError, cleanName, validName, cleanAvatar, cleanStats, totals,
};
