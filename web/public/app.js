/* Beat the Clock Trivia website. Plain JavaScript, no build step.
   Plays solo and online rooms against the server (lib/rooms.js), the same rooms
   the iPhone app joins, and syncs name, badge and stats with the app through a
   link code (lib/sync.js). Everything else stays in this browser. */
'use strict';

// ---------- Small helpers ----------

const $app = document.getElementById('app');
const nowMs = () => performance.now();
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const secs = ms => (ms == null ? '—' : `${(ms / 1000).toFixed(1)}s`);
const ordinal = n => {
  const s = (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  return `${n}${s}`;
};
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'w' + Math.random().toString(36).slice(2) + Date.now().toString(36));
const randomSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');
/** One seat secret per browser, so rejoining a room after a reload or a crash always works. */
function seatSecret() {
  let s = load('tc.secret', null);
  if (typeof s !== 'string' || s.length < 16) { s = randomSecret(); save('tc.secret', s); }
  return s;
}

// ---------- Icons (24×24, filled) ----------

const P = d => `<path d="${d}"/>`;
const PE = d => `<path fill-rule="evenodd" d="${d}"/>`;
const ICON = {
  bolt: P('M13 2 4 14h6l-1 8 9-12h-6l1-8z'),
  flame: P('M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4.5 2-7 2 1 3 3 3 5 1-2 1-6 0-9z'),
  drop: P('M12 2s7 8 7 13a7 7 0 0 1-14 0c0-5 7-13 7-13z'),
  star: P('M12 2l3 7h7l-5.5 4.5 2 7.5L12 17l-6.5 4 2-7.5L2 9h7z'),
  heart: P('M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z'),
  leaf: P('M4 20C4 10 10 4 21 3c-1 11-7 17-17 17z'),
  sun: P('M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v3h-2zm0 19h2v3h-2zM1 11h3v2H1zm19 0h3v2h-3zM4.2 5.6l1.4-1.4 2.1 2.1-1.4 1.4zm12.1 12.1 1.4-1.4 2.1 2.1-1.4 1.4zM4.2 18.4l2.1-2.1 1.4 1.4-2.1 2.1zM16.3 6.3l2.1-2.1 1.4 1.4-2.1 2.1z'),
  moon: P('M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z'),
  sparkle: P('M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10z'),
  paw: P('M7 11a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm10 0a2 2 0 1 1 0-4 2 2 0 0 1 0 4zM10 7.5a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm4 0a2 2 0 1 1 0-4 2 2 0 0 1 0 4zM12 11c3 0 6 4 6 7 0 2-2 3-6 2-4 1-6 0-6-2 0-3 3-7 6-7z'),
  crown: P('M3 18h18l-1-11-5 4-3-7-3 7-5-4zM3 20h18v2H3z'),
  atom: '<circle cx="12" cy="12" r="2.4"/><g fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/></g>',
  gear: PE('M10.3 2h3.4l.5 2.6 1.6.7 2.2-1.5 2.4 2.4-1.5 2.2.7 1.6 2.4.5v3.4l-2.6.5-.7 1.6 1.5 2.2-2.4 2.4-2.2-1.5-1.6.7-.5 2.6h-3.4l-.5-2.6-1.6-.7-2.2 1.5-2.4-2.4 1.5-2.2-.7-1.6L2 13.7v-3.4l2.6-.5.7-1.6-1.5-2.2 2.4-2.4 2.2 1.5 1.6-.7zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z'),
  back: P('M15.4 4.6 8 12l7.4 7.4-1.4 1.4L5.2 12 14 3.2z'),
  close: P('M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6 10.6 12 5 6.4z'),
  arrow: P('M13 4.6 20.4 12 13 19.4 11.6 18l5-5H4v-2h12.6l-5-5z'),
  check: P('M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z'),
  cross: P('M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6 10.6 12 5 6.4z'),
  lock: PE('M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V11a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z'),
  people: P('M9 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm8 0a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM1 20c0-4 4-6 8-6s8 2 8 6v1H1zm17 1v-1c0-2-.7-3.6-2-4.8 3.5.2 7 1.8 7 4.8v1z'),
  person: P('M12 12a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm-9 9c0-5 4-7 9-7s9 2 9 7v1H3z'),
  code: PE('M4 4h7v7H4zm2 2v3h3V6zm7-2h7v7h-7zm2 2v3h3V6zM4 13h7v7H4zm2 2v3h3v-3zm7-2h3v3h-3zm4 0h3v3h-3zm-4 4h3v3h-3zm4 0h3v3h-3z'),
  link: P('M10.6 13.4a1 1 0 0 1 0-1.4l3.5-3.5a1 1 0 1 1 1.4 1.4L12 13.4a1 1 0 0 1-1.4 0zM8.5 21a5.5 5.5 0 0 1-3.9-9.4l2.1-2.1 1.4 1.4L6 13a3.5 3.5 0 0 0 5 5l2.1-2.1 1.4 1.4-2.1 2.1A5.5 5.5 0 0 1 8.5 21zm8.2-6.6-1.4-1.4L17.4 11a3.5 3.5 0 0 0-5-5l-2.1 2.1-1.4-1.4L11 4.6a5.5 5.5 0 0 1 7.8 7.8z'),
  trophy: P('M7 3h10v2h4v3a5 5 0 0 1-4.6 5A5 5 0 0 1 13 16v2h4v3H7v-3h4v-2a5 5 0 0 1-3.4-3A5 5 0 0 1 3 8V5h4zm10 4v4a3 3 0 0 0 2-3V7zM5 7v1a3 3 0 0 0 2 3V7z'),
  timer: PE('M9 1h6v2H9zm3 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm0 2a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm-1 2h2v5h-2z'),
  // categories
  general: P('M9 21h6v-2H9zm3-19a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z'),
  science: P('M9 2h6v2h-1v5l5.5 9.5A2 2 0 0 1 17.8 21H6.2a2 2 0 0 1-1.7-2.5L10 9V4H9z'),
  history: P('M3 9 12 3l9 6zM5 10h2v8H5zm4 0h2v8H9zm4 0h2v8h-2zm4 0h2v8h-2zM3 19h18v2H3z'),
  geography: PE('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2c1.5 2 2.4 4.6 2.5 7h-5C9.6 8.6 10.5 6 12 4zM4.1 13h3.4c.1 2 .6 4 1.5 5.6A8 8 0 0 1 4.1 13zm0-2A8 8 0 0 1 9 5.4C8.1 7 7.6 9 7.5 11zm5.4 2h5c-.1 2.4-1 5-2.5 7-1.5-2-2.4-4.6-2.5-7zm7 0h3.4a8 8 0 0 1-4.9 5.6c.9-1.6 1.4-3.6 1.5-5.6zm0-2c-.1-2-.6-4-1.5-5.6A8 8 0 0 1 19.9 11z'),
  sports: PE('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4.5 4 2.9-1.5 4.7h-5L8 9.4z'),
  screen: PE('M3 4h18v16H3zm2 2v2h2V6zm4 0v12h6V6zm8 0v2h2V6zM5 10v2h2v-2zm12 0v2h2v-2zM5 14v2h2v-2zm12 0v2h2v-2zM5 18h2v-0zm0 0'),
  music: P('M9 3v12.3A3.5 3.5 0 1 0 11 18V8h8V3z'),
  games: PE('M7 7h10a5 5 0 0 1 4.8 6.3l-1 3.6a2.5 2.5 0 0 1-4.2 1L14 16h-4l-2.6 2a2.5 2.5 0 0 1-4.2-1l-1-3.7A5 5 0 0 1 7 7zm0 3v1.5H5.5v2H7V15h2v-1.5h1.5v-2H9V10zm9 .5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z'),
  tech: PE('M7 7h10v10H7zm2 2v6h6V9zM9 2h2v3H9zm4 0h2v3h-2zM9 19h2v3H9zm4 0h2v3h-2zM2 9h3v2H2zm0 4h3v2H2zm17-4h3v2h-3zm0 4h3v2h-3z'),
  food: P('M7 2h2v7a2 2 0 0 1-1 1.7V22H6V10.7A2 2 0 0 1 5 9V2h1v6h1zm8 0c2 0 4 3 4 7 0 2-1 3-2 3v10h-2z'),
  arts: PE('M12 2a10 10 0 0 0 0 20c1.5 0 2-1 2-2s-1-1.5-1-2.5S14 16 15 16h2a5 5 0 0 0 5-5c0-5-4.5-9-10-9zM7 12a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z'),
  space: P('M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5zM17 2l.8 2.2L20 5l-2.2.8L17 8l-.8-2.2L14 5l2.2-.8z'),
  math: P('M3 11h8v2H3zM6 8h2v8H6zm7 1h8v2h-8zm0 4h8v2h-8z'),
};
ICON.animals = ICON.paw; ICON.mythology = ICON.bolt; ICON.popculture = ICON.sparkle;

const icon = (name, cls) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'currentColor');
  s.setAttribute('aria-hidden', 'true');
  if (cls) s.setAttribute('class', cls);
  s.innerHTML = ICON[name] || '';
  return s;
};

// ---------- Catalogue (matches the app) ----------

const CATS = [
  ['general', 'General Knowledge'], ['science', 'Science & Nature'], ['history', 'History'], ['geography', 'Geography'],
  ['sports', 'Sports'], ['screen', 'Movies & TV'], ['music', 'Music'], ['games', 'Video Games'], ['tech', 'Technology'],
  ['food', 'Food & Drink'], ['arts', 'Art & Literature'], ['animals', 'Animals'], ['space', 'Space'],
  ['mythology', 'Mythology'], ['popculture', 'Pop Culture'], ['math', 'Maths & Logic'],
];
const CAT_TITLE = Object.fromEntries(CATS);
const BRIGHTS = ['#6C47FF', '#FF4F8B', '#00A3FF', '#FF8A00', '#00B47A', '#E0399A', '#2F6BFF', '#D9480F',
  '#7A3FE0', '#0E9F9A', '#C2410C', '#0891B2', '#4F46E5', '#B45309', '#DB2777', '#059669'];
const LETTER_TINTS = ['#FF4F8B', '#00A3FF', '#FF8A00', '#00B47A'];
const AVATAR_COLORS = ['#C6FF3D', '#FF7A45', '#3DB8FF', '#C48BFF', '#FF5FA2', '#3DDC97', '#FFD23D', '#6C8BFF', '#FF9E3D', '#2EE6D6', '#E0E5FF', '#FF4F4F'];
const AVATAR_GLYPHS = ['bolt', 'flame', 'drop', 'star', 'heart', 'leaf', 'sun', 'moon', 'sparkle', 'paw', 'crown', 'atom'];
const TEAM_COLORS = ['#C6FF3D', '#FF7A45', '#3DB8FF', '#C48BFF'];
const TEAM_NAMES = ['Volt', 'Ember', 'Tide', 'Bloom'];
const MODE_TITLE = { solo: 'Solo', ffa: 'Free-for-All', teams: 'Team Battle' };
const LOOKS = [
  ['classic', 'Classic', 'Navy and electric lime'],
  ['colorful', 'Colorful', 'A colour for everything'],
  ['midnight', 'Midnight', 'Deep blue, cool cyan'],
  ['sand', 'Sand', 'Warm paper, terracotta'],
];
const BLOCKED = ['fuck', 'shit', 'cunt', 'nigg', 'fag', 'bitch', 'whore', 'slut', 'rape', 'nazi', 'hitler', 'kike', 'spic', 'chink', 'retard'];
const cleanName = s => [...String(s || '').split(/\s+/).filter(Boolean).join(' ')].slice(0, 16).join('');
const validName = s => { const n = cleanName(s); const l = [...n].length; return l >= 2 && l <= 16 && !BLOCKED.some(b => n.toLowerCase().includes(b)); };
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const normCode = (s, len = 5) => String(s || '').toUpperCase().split('').filter(c => CODE_ALPHABET.includes(c)).join('').slice(0, len);

const colorful = () => prefs.look === 'colorful';
const catColor = cat => colorful() ? BRIGHTS[CATS.findIndex(c => c[0] === cat) % BRIGHTS.length] : null;

function avatar(i, size = 36) {
  const n = Math.abs(i | 0) % 12;
  const el = h('span', { class: 'avatar', style: { width: `${size}px`, height: `${size}px`, backgroundColor: AVATAR_COLORS[n] }, 'aria-hidden': 'true' });
  el.append(icon(AVATAR_GLYPHS[n]));
  return el;
}

// ---------- Local data ----------

let prefs = Object.assign({ look: 'classic', appearance: 'system', sound: true }, load('tc.prefs', {}));
let profile = load('tc.profile', null); // { id, name, avatar, at }
let stats = Object.assign({ gamesPlayed: 0, questionsAnswered: 0, correctAnswers: 0, bestStreak: 0, bestScores: {}, multiplayerGames: 0, multiplayerWins: 0 }, load('tc.stats', {}));
let sync = load('tc.sync', null); // { token, player }
let lastSettings = load('tc.settings', { solo: null, party: null });
const seenList = () => load('tc.seen', []);
const recorded = new Set(load('tc.recorded', []));

function applyTheme(animate) {
  const root = document.documentElement;
  const dark = prefs.appearance === 'dark' || (prefs.appearance !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  if (animate && !reduceMotion()) { root.classList.add('theming'); setTimeout(() => root.classList.remove('theming'), 450); }
  root.dataset.look = prefs.look;
  root.dataset.theme = dark ? 'dark' : 'light';
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]').setAttribute('content', bg || '#0B1020');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(true));

function setPrefs(change, animate) {
  prefs = Object.assign({}, prefs, change);
  save('tc.prefs', prefs);
  applyTheme(animate);
}

// ---------- Sound (short tones made on the fly) ----------

let audio;
function tone(freqs, dur = 0.08, type = 'sine', gap = 0.07, vol = 0.12) {
  if (!prefs.sound) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audio.currentTime;
    freqs.forEach((f, i) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = type;
      o.frequency.value = f;
      const s = t0 + i * gap;
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(vol, s + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
      o.connect(g).connect(audio.destination);
      o.start(s);
      o.stop(s + dur + 0.02);
    });
  } catch { /* no audio */ }
}
const SOUND = {
  tick: () => tone([880], 0.05, 'square', 0, 0.05),
  submit: () => tone([660], 0.07, 'triangle'),
  start: () => tone([520, 780], 0.09, 'triangle'),
  correct: () => tone([660, 880, 1175], 0.12, 'triangle'),
  wrong: () => tone([220, 165], 0.18, 'sawtooth', 0.1, 0.06),
  victory: () => tone([523, 659, 784, 1047], 0.2, 'triangle', 0.11),
};
const buzz = ms => { if (navigator.vibrate) try { navigator.vibrate(ms); } catch { /* ignore */ } };

// ---------- Server ----------

async function api(method, path, body, auth = true) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && sync && sync.token) headers.Authorization = `Bearer ${sync.token}`;
  let res;
  try {
    res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Can’t reach Beat the Clock Trivia right now. Check your connection.');
  }
  let data = {};
  try { data = await res.json(); } catch { /* empty */ }
  if (res.status === 401 && auth && sync) { sync = null; save('tc.sync', null); }
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

let meta = null;
api('GET', '/api/meta', null, false).then(m => { meta = m; if (route.name === 'setup') render(); }).catch(() => {});

// ---------- Sync with the app ----------

function adoptPlayer(player) {
  if (!player) return;
  sync = Object.assign({}, sync, { player });
  save('tc.sync', sync);
  // The newest name and badge win, whichever device changed them.
  if (profile && player.profileAt > (profile.at || 0) && (player.name !== profile.name || player.avatar !== profile.avatar)) {
    profile = Object.assign({}, profile, { name: player.name, avatar: player.avatar, at: player.profileAt });
    save('tc.profile', profile);
  }
}

async function syncPull() {
  if (!sync || !sync.token) return;
  try {
    const { player } = await api('GET', '/api/sync/me');
    adoptPlayer(player);
    if (profile && (profile.at || 0) > (player.profileAt || 0)) await syncProfile();
    if (['home', 'settings'].includes(route.name)) render();
  } catch { /* offline: try again later */ }
}

async function syncProfile() {
  if (!sync || !sync.token || !profile) return;
  try {
    const { player } = await api('PUT', '/api/sync/profile', { name: profile.name, avatar: profile.avatar, at: profile.at || Date.now() });
    adoptPlayer(player);
  } catch { /* later */ }
}

async function syncStats() {
  if (!sync || !sync.token) return;
  try {
    const { player } = await api('PUT', '/api/sync/stats', { stats });
    adoptPlayer(player);
  } catch { /* later */ }
}

const deviceLabel = () => {
  const ua = navigator.userAgent;
  const what = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Computer';
  const browser = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : 'Browser';
  return `${what} · ${browser}`;
};

async function startSyncHere() {
  if (sync && sync.token) return;
  const data = await api('POST', '/api/sync/register', { name: profile.name, avatar: profile.avatar, kind: 'web', label: deviceLabel(), stats }, false);
  sync = { token: data.token, player: data.player };
  save('tc.sync', sync);
}

async function claimLink(code) {
  const data = await api('POST', '/api/sync/claim', { code, kind: 'web', label: deviceLabel(), stats }, false);
  sync = { token: data.token, player: data.player };
  save('tc.sync', sync);
  const p = data.player;
  profile = { id: (profile && profile.id) || uuid(), name: p.name, avatar: p.avatar, at: p.profileAt };
  save('tc.profile', profile);
}

// ---------- Online game session ----------

class Session {
  constructor({ create, code, resume }) {
    this.create = create || null;
    this.code = code || null;
    this.playerId = profile.id;
    this.secret = seatSecret();
    this.view = null;
    this.pending = null;
    this.offset = 0;
    this.samples = [];
    this.synced = false;
    this.firstSeen = {};
    this.conn = 'connecting';
    this.lostReason = null;
    this.closed = false;
    this.everConnected = false;
    this.retryUntil = Date.now() + 70_000; // Render's free plan can take ~50 s to wake up
    this.attempt = 0;
    this.connect();
    this.hb = setInterval(() => this.heartbeat(), 1000);
  }

  connect() {
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => {
      if (ws !== this.ws) return;
      this.welcomed = false;
      this.attempt = 0;
      this.send({
        t: 'hello', v: 1, playerId: this.playerId, secret: this.secret, name: profile.name, avatar: profile.avatar, supports: ['expert'],
        seen: seenList().slice(-300),
        ...(this.code ? { code: this.code } : { create: this.create }),
      });
      for (let i = 0; i < 6; i++) setTimeout(() => this.send({ t: 'ping', sentAt: nowMs() }), 150 * i);
    };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } this.handle(m); };
    ws.onclose = () => {
      if (ws !== this.ws || this.closed) return;
      if (this.conn === 'lost') return;
      this.conn = this.everConnected ? 'reconnecting' : 'connecting';
      this.retryUntil ||= Date.now() + 60_000;
      this.attempt++;
      setTimeout(() => { if (!this.closed && this.conn !== 'lost' && this.ws === ws) this.connect(); }, Math.min(500 * this.attempt, 3000));
      gameChanged();
    };
  }

  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }

  heartbeat() {
    if (this.conn === 'connected') this.send({ t: 'ping', sentAt: nowMs() });
    else if (this.conn !== 'lost' && this.retryUntil && Date.now() > this.retryUntil) {
      this.lose(this.everConnected ? 'Lost connection to the game.' : 'Couldn’t reach the game server. Try again in a minute.');
    }
  }

  lose(reason) {
    this.conn = 'lost';
    this.lostReason = reason;
    this.stop();
    gameChanged();
  }

  stop() {
    this.closed = true;
    clearInterval(this.hb);
    try { this.ws.close(); } catch { /* closed */ }
    sessionStorage.removeItem('tc.game');
  }

  handle(m) {
    const t = nowMs();
    switch (m.t) {
      case 'welcome':
        this.welcomed = true;
        this.code = m.code;
        this.create = null;
        this.conn = 'connected';
        this.everConnected = true;
        this.retryUntil = null;
        sessionStorage.setItem('tc.game', JSON.stringify({ code: m.code, secret: this.secret, at: Date.now() }));
        break;
      case 'state': this.apply(m.view, t); break;
      case 'submitResult':
        if (m.outcome.status === 'accepted' || m.outcome.status === 'already_answered') this.pending = m.outcome.choice;
        else {
          this.pending = null;
          if (m.outcome.status === 'too_late') toast('Time’s up: that answer arrived too late.');
        }
        break;
      case 'pong': this.clockSample(m.sentAt, m.serverNow, t); return;
      case 'ping': this.send({ t: 'pong', sentAt: m.sentAt }); return;
      case 'notice': toast(m.message); return;
      case 'rejected':
        // Refused on joining (the room is gone, full, …): nothing to wait for.
        if (!this.welcomed) this.lose(m.reason); else toast(m.reason);
        return;
      case 'closed': this.lose(m.reason); return;
      default: return;
    }
    gameChanged();
  }

  clockSample(sentAt, serverNow, receivedAt) {
    const rtt = receivedAt - sentAt;
    if (rtt < 0) return;
    this.samples.push([rtt, serverNow - (sentAt + rtt / 2)]);
    if (this.samples.length > 12) this.samples.shift();
    const best = this.samples.reduce((a, b) => (b[0] < a[0] ? b : a));
    this.offset = best[1];
    this.synced = true;
  }

  apply(v, receivedAt) {
    const cur = this.view;
    if (cur && cur.room.id === v.room.id && v.version < cur.version) return;
    if (!this.synced) this.offset = v.serverNow - receivedAt;
    if (v.round) {
      const key = `${v.room.id}#${v.room.matchNo}#${v.round.no}`;
      this.firstSeen[key] ??= receivedAt;
    }
    if (!cur || v.round?.no !== cur.round?.no || v.room.matchNo !== cur.room.matchNo) this.pending = null;
    if (v.round && v.round.myChoice != null) this.pending = v.round.myChoice;
    this.view = v;
  }

  local(t) { return t - this.offset; }
  remaining(deadline) { return deadline == null ? 0 : Math.max(0, this.local(deadline) - nowMs()); }
  revealedAt(round) {
    const scheduled = this.local(round.opensAt);
    const seen = this.firstSeen[`${this.view.room.id}#${this.view.room.matchNo}#${round.no}`];
    return seen == null ? scheduled : Math.max(scheduled, seen);
  }
  isRevealed(round) { return nowMs() >= this.revealedAt(round); }

  get me() { return this.view && this.view.members.find(m => m.id === this.view.me); }
  get isHost() { return this.view && this.view.room.hostId === this.playerId; }

  submit(choice) {
    const round = this.view && this.view.round;
    if (!round || this.pending != null || round.closed || !this.isRevealed(round)) return;
    this.pending = choice;
    this.send({ t: 'submit', round: round.no, choice, elapsedMs: Math.round(Math.max(0, nowMs() - this.revealedAt(round))) });
    SOUND.submit();
    buzz(15);
  }

  /** Back to the tab: timers were slowed while it was hidden, so retry at once with a fresh deadline. */
  wake() {
    if (this.closed || this.conn === 'lost' || this.conn === 'connected') return;
    this.retryUntil = Date.now() + 45_000;
    this.attempt = 0;
    const old = this.ws;
    this.ws = null;
    try { old && old.close(); } catch { /* closed */ }
    this.connect();
  }

  leave() {
    this.send({ t: 'leave' });
    setTimeout(() => this.stop(), 200);
    this.closed = true;
    sessionStorage.removeItem('tc.game');
  }
}

let game = null;

// ---------- Routing ----------

let route = { name: 'home' };
let renderedKey = '';

function go(name, params = {}) {
  route = Object.assign({ name }, params);
  if (name !== 'game' && game) { game.leave(); game = null; }
  const path = name === 'join' && params.code ? `/join/${params.code}` : '/';
  if (location.pathname !== path || location.search) history.replaceState(null, '', path);
  renderedKey = '';
  render();
  window.scrollTo(0, 0);
}

function render() {
  if (!profile) route = route.name === 'link' ? route : { name: 'onboarding', join: route.code };
  const screens = { onboarding, home, setup, join, settings, link: linkScreen, game: gameScreen };
  const screen = (screens[route.name] || home)();
  $app.replaceChildren(screen);
}

let toastTimer;
function toast(text) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 3500);
  el.addEventListener('click', () => el.remove());
}

function confirmSheet(title, detail, okLabel, danger = true) {
  return new Promise(resolve => {
    const close = v => { wrap.remove(); document.removeEventListener('keydown', esc); resolve(v); };
    const esc = e => { if (e.key === 'Escape') close(false); };
    const wrap = h('div', { class: 'sheet-wrap', onclick: e => { if (e.target === wrap) close(false); } },
      h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('h2', { class: 'display h3' }, title),
        detail && h('p', { class: 'muted' }, detail),
        h('button', { class: `btn ${danger ? 'secondary danger' : ''}`, onclick: () => close(true) }, okLabel),
        h('button', { class: 'btn secondary', onclick: () => close(false) }, 'Cancel')));
    document.body.append(wrap);
    document.addEventListener('keydown', esc);
    wrap.querySelector('button').focus();
  });
}

// ---------- Shared pieces ----------

function wordmark(big) {
  return h('div', { class: `wordmark${big ? ' big' : ''}`, role: 'img', 'aria-label': 'Beat the Clock Trivia' },
    h('span', {}, 'BEAT THE CLOCK'), h('span', { class: 'bar' }), h('span', { class: 'b' }, 'TRIVIA'));
}

function backBar(title, to = 'home') {
  return h('div', { class: 'row' },
    h('button', { class: 'icon-btn press', 'aria-label': 'Back', onclick: () => go(to) }, icon('back')),
    title && h('h1', { class: 'display h2' }, title));
}

function seg(options, value, onChange, label) {
  const wrap = h('div', { class: 'seg', role: 'group', 'aria-label': label });
  const knob = h('span', { class: 'knob', 'aria-hidden': 'true' });
  wrap.append(knob);
  const buttons = options.map(([v, text]) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(v === value) }, text);
    b.addEventListener('click', () => {
      if (v === value) return;
      value = v;
      buttons.forEach((x, i) => x.setAttribute('aria-pressed', String(options[i][0] === v)));
      place();
      buzz(8);
      onChange(v);
    });
    wrap.append(b);
    return b;
  });
  const place = () => {
    const on = buttons.find(b => b.getAttribute('aria-pressed') === 'true');
    if (!on) return;
    knob.style.width = `${on.offsetWidth}px`;
    knob.style.transform = `translateX(${on.offsetLeft}px)`;
  };
  requestAnimationFrame(() => { knob.style.transition = 'none'; place(); requestAnimationFrame(() => { knob.style.transition = ''; }); });
  new ResizeObserver(place).observe(wrap);
  return wrap;
}

function toggle(label, detail, on, onChange) {
  const b = h('button', { class: 'toggle', role: 'switch', 'aria-checked': String(on) },
    h('span', {}, h('b', {}, label), detail && h('div', { class: 'muted tiny' }, detail)), h('span', { class: 'sw', 'aria-hidden': 'true' }));
  b.addEventListener('click', () => { on = !on; b.setAttribute('aria-checked', String(on)); onChange(on); });
  return b;
}

// ---------- Onboarding ----------

function profileEditor(initial, buttonLabel, onSave) {
  let name = initial.name || '';
  let av = initial.avatar ?? Math.floor(Math.random() * 12);
  const preview = h('span', {});
  const hint = h('p', { class: 'muted small' });
  const btn = h('button', { class: 'btn' }, buttonLabel);
  const input = h('input', { class: 'field', value: name, maxlength: '16', placeholder: 'Display name', autocomplete: 'nickname', 'aria-label': 'Display name' });
  const update = () => {
    preview.replaceChildren(avatar(av, 64));
    const clean = cleanName(name);
    const problem = !clean ? null : [...clean].length < 2 ? 'At least 2 characters.' : !validName(clean) ? 'Please choose a different name.' : null;
    hint.textContent = problem || 'Shown to other players. 2–16 characters.';
    hint.style.color = problem ? 'var(--bad)' : '';
    btn.disabled = !validName(clean);
  };
  input.addEventListener('input', () => { name = input.value; update(); });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !btn.disabled) btn.click(); });
  const grid = h('div', { class: 'badges', role: 'group', 'aria-label': 'Badge' });
  for (let i = 0; i < 12; i++) {
    const b = h('button', { 'aria-pressed': String(i === av), 'aria-label': `Badge ${i + 1}`, class: 'press' }, avatar(i, 44));
    b.addEventListener('click', () => {
      av = i;
      grid.querySelectorAll('button').forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
      update();
    });
    grid.append(b);
  }
  btn.addEventListener('click', () => onSave(cleanName(name), av));
  update();
  return h('div', { class: 'stack', style: { gap: '18px' } },
    h('div', { class: 'row' }, preview, h('div', { class: 'stack', style: { flex: 1, gap: '6px' } }, input, hint)),
    h('p', { class: 'label' }, 'Badge'), grid, btn);
}

function onboarding() {
  return h('section', { class: 'screen rise' },
    h('div', { style: { marginTop: '12px' } }, wordmark(true)),
    h('h1', { class: 'display h1' }, 'Ten seconds. No lookups.'),
    h('p', { class: 'muted' }, 'Fast trivia for you and your friends. Play here or on the iPhone app, in the same game, with a 5-letter room code.'),
    h('div', { class: 'card' }, profileEditor({}, 'Let’s play', (name, av) => {
      profile = { id: uuid(), name, avatar: av, at: Date.now() };
      save('tc.profile', profile);
      if (route.join) go('join', { code: route.join }); else go('home');
    })),
    h('button', { class: 'btn secondary', onclick: () => go('link') }, icon('link'), 'I already play on the app'),
    h('p', { class: 'muted tiny' }, 'You play as a guest: no account, ads or tracking. Your name and stats stay in this browser unless you link it with the app.'));
}

// ---------- Home ----------

function home() {
  const s = sync && sync.player ? sync.player.totals : stats;
  const best = s.bestScores && s.bestScores['10'];
  const accuracy = s.questionsAnswered ? `${Math.round((s.correctAnswers / s.questionsAnswered) * 100)}%` : '—';
  const tile = (i, ic, title, sub, onclick) => {
    const tint = colorful() ? [BRIGHTS[0], BRIGHTS[3], BRIGHTS[2]][i] : null;
    return h('button', { class: 'card mode-tile press', onclick },
      h('span', { class: 'tile-icon', style: tint ? { background: tint, color: '#fff' } : {} }, icon(ic)),
      h('span', { class: 'display h3' }, title), h('span', { class: 'muted small' }, sub));
  };
  const stat = (v, k) => h('div', { class: 'card stat' }, h('div', { class: 'num v' }, v), h('div', { class: 'k' }, k));
  return h('section', { class: 'screen rise' },
    h('div', { class: 'row', style: { marginTop: '4px' } }, wordmark(), h('span', { class: 'spacer' }),
      h('button', { class: 'icon-btn press', 'aria-label': 'Settings', onclick: () => go('settings') }, icon('gear')),
      h('button', { class: 'press', 'aria-label': `Profile, ${profile.name}`, onclick: () => go('settings', { focus: 'profile' }) }, avatar(profile.avatar, 40))),
    h('button', { class: 'hero-card press', onclick: () => go('setup', { mode: 'solo' }), 'aria-label': 'Solo. Play now.' },
      icon('bolt', 'glyph'),
      h('div', { class: 'kicker' }, 'Solo'),
      h('div', { class: 'display title' }, 'Play now'),
      h('div', { class: 'sub' }, 'Beat your best score.'),
      h('div', { class: 'foot' },
        best ? h('span', { class: 'pill' }, icon('trophy'), `Best ${fmt(best)}`) : h('span'),
        h('span', { class: 'round-arrow' }, icon('arrow')))),
    h('div', { class: 'grid2' },
      tile(1, 'people', 'Host', 'Friends join on the web or the app', () => go('setup', { mode: 'party' })),
      tile(2, 'code', 'Join', 'Enter a room code', () => go('join'))),
    h('button', { class: 'card sync-chip press', onclick: () => go(sync ? 'settings' : 'link', sync ? { focus: 'sync' } : {}) },
      h('span', { class: `dot${sync ? '' : ' off'}` }),
      h('span', { style: { flex: 1 } }, h('b', {}, sync ? 'Synced with your other devices' : 'Play on the iPhone app too?'),
        h('div', { class: 'muted tiny' }, sync ? 'Name, badge and stats stay the same everywhere.' : 'Link it to keep one name and one set of stats.')),
      icon('arrow')),
    h('div', { class: 'stack' }, h('p', { class: 'label' }, sync ? 'Your record · all devices' : 'Your record'),
      h('div', { class: 'stats' }, stat(best ? fmt(best) : '—', 'Best (10)'), stat(accuracy, 'Accuracy'), stat(s.bestStreak || 0, 'Best streak'), stat(s.multiplayerWins || 0, 'Wins'))),
    h('div', { class: 'stack' }, h('p', { class: 'label' }, 'How scoring works'),
      h('div', { class: 'card stack' },
        h('div', { class: 'rule' }, h('i', {}, '✓'), '1,000 for a correct answer'),
        h('div', { class: 'rule' }, h('i', {}, '+'), 'Up to +250 for answering fast'),
        h('div', { class: 'rule' }, h('i', {}, '×'), '+50 per answer in a streak (max +200)'),
        h('div', { class: 'rule' }, h('i', {}, '10'), '10 seconds per question. First answer is final.'))));
}

// ---------- Setup (solo / host) ----------

function setup() {
  const solo = route.mode === 'solo';
  const saved = solo ? lastSettings.solo : lastSettings.party;
  const st = route.settings ||= Object.assign({ questionCount: 10, categories: [], difficulty: 'mixed', teamCount: 2, finalDouble: false }, saved || {});
  route.partyMode ||= 'ffa';
  const lengths = solo ? [10, 20, 30] : [5, 10, 15, 20];
  if (!lengths.includes(st.questionCount)) st.questionCount = 10;

  const count = (cat) => meta ? meta.counts[cat][st.difficulty] : null;
  const available = () => meta ? (st.categories.length ? st.categories : CATS.map(c => c[0])).reduce((n, c) => n + count(c), 0) : 999;
  const warn = h('p', { class: 'small', style: { color: 'var(--warn)' } });
  const diffNote = h('p', { class: 'muted small' });
  const startBtn = h('button', { class: 'btn' }, solo ? 'Start' : 'Open room');
  const refresh = () => {
    const a = available();
    warn.textContent = a < 3 ? 'Not enough questions for this combination.' : a < st.questionCount ? `Only ${a} questions match, so the match will be shorter.` : '';
    startBtn.disabled = a < 3;
    diffNote.textContent = st.difficulty === 'expert' ? 'Deep-cut questions for people who really know the subject.'
      : st.difficulty === 'mixed' ? 'Easy, medium and hard together. Expert is only played when you choose it.' : '';
    diffNote.hidden = !diffNote.textContent;
  };
  const grid = h('div', { class: 'cats' });
  const drawCats = () => {
    grid.replaceChildren(...CATS.map(([id, title]) => {
      const on = !st.categories.length || st.categories.includes(id);
      const c = catColor(id);
      const n = count(id);
      return h('button', { class: `cat press${on ? ' on' : ''}`, 'aria-pressed': String(on), style: c ? { '--cat': c, '--cat-ink': '#fff' } : {},
        onclick: () => {
          if (!st.categories.length) st.categories = [id];
          else if (st.categories.includes(id)) st.categories = st.categories.filter(x => x !== id);
          else { st.categories.push(id); if (st.categories.length === CATS.length) st.categories = []; }
          buzz(8); drawCats(); refresh();
        } },
      icon(id), h('b', {}, title), n != null && h('small', {}, `${n} Qs`));
    }));
  };
  drawCats();
  refresh();

  startBtn.addEventListener('click', () => {
    if (solo) lastSettings.solo = Object.assign({}, st); else lastSettings.party = Object.assign({}, st);
    save('tc.settings', lastSettings);
    game = new Session({ create: { mode: solo ? 'solo' : route.partyMode, settings: st } });
    route = { name: 'game' };
    renderedKey = '';
    render();
  });

  const section = (label, ...kids) => h('div', { class: 'stack' }, h('p', { class: 'label' }, label), ...kids);
  return h('section', { class: 'screen rise' },
    backBar(solo ? 'Solo' : 'Host a game'),
    !solo && h('div', { class: 'card muted small' }, 'Friends join from their own phones or computers, on this website or in the iPhone app, with the room code. Up to 12 players.'),
    !solo && section('Mode', seg([['ffa', 'Free-for-All'], ['teams', 'Team Battle']], route.partyMode, v => { route.partyMode = v; render(); }, 'Mode')),
    h('div', { class: 'stack' },
      h('div', { class: 'row between' }, h('p', { class: 'label' }, 'Categories'),
        h('div', { class: 'row', style: { gap: '14px' } },
          h('button', { class: 'link', onclick: () => { st.categories = CATS.map(c => c[0]).sort(() => Math.random() - 0.5).slice(0, 3); drawCats(); refresh(); } }, 'Surprise me'),
          h('button', { class: 'link', onclick: () => { st.categories = []; drawCats(); refresh(); } }, 'All on'))),
      grid),
    section('Difficulty', seg([['mixed', 'Mixed'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['expert', 'Expert']], st.difficulty, v => { st.difficulty = v; drawCats(); refresh(); }, 'Difficulty'), diffNote),
    section('Questions', seg(lengths.map(n => [n, String(n)]), st.questionCount, v => { st.questionCount = v; refresh(); }, 'Questions')),
    !solo && route.partyMode === 'teams' && section('Teams', seg([[2, '2 teams'], [3, '3 teams'], [4, '4 teams']], st.teamCount, v => { st.teamCount = v; }, 'Teams')),
    h('div', { class: 'card' }, toggle('Double-points finale', 'The last question is worth twice as much.', st.finalDouble, v => { st.finalDouble = v; })),
    warn,
    solo && (() => {
      const b = (sync && sync.player ? sync.player.totals : stats).bestScores[String(st.questionCount)];
      return h('p', { class: 'muted small row' }, icon('trophy'), b ? `Personal best for ${st.questionCount}: ${fmt(b)}` : `No best score yet for ${st.questionCount} questions.`);
    })(),
    h('div', { class: 'bottom-bar' }, startBtn));
}

// ---------- Join ----------

function join() {
  const input = h('input', { class: 'field code-field', value: route.code || '', maxlength: '5', placeholder: 'ABCDE', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Room code, 5 characters', inputmode: 'text' });
  const btn = h('button', { class: 'btn' }, 'Join');
  const msg = h('p', { class: 'small', style: { color: 'var(--bad)' } });
  const update = () => {
    const n = normCode(input.value);
    if (n !== input.value) input.value = n;
    btn.disabled = n.length !== 5;
  };
  input.addEventListener('input', update);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !btn.disabled) btn.click(); });
  btn.addEventListener('click', async () => {
    const code = normCode(input.value);
    btn.disabled = true;
    btn.textContent = `Looking for ${code}…`;
    msg.textContent = '';
    try {
      await api('GET', `/api/rooms/${code}`, null, false);
      game = new Session({ code });
      route = { name: 'game' };
      renderedKey = '';
      render();
    } catch (e) {
      msg.textContent = /No online game/.test(e.message)
        ? `No game with code ${code} is running online. Check the code. (Games hosted as "Nearby" in the app can only be joined from the app.)`
        : e.message;
      btn.textContent = 'Join';
      update();
    }
  });
  update();
  setTimeout(() => input.focus(), 50);
  return h('section', { class: 'screen rise' },
    backBar('Join a game'),
    h('div', { class: 'stack' }, h('p', { class: 'label' }, 'Room code'), input,
      h('p', { class: 'muted small' }, 'Codes never use O, 0, I, 1 or L, so there’s nothing to mix up.'), msg),
    btn);
}

// ---------- Link with the app ----------

function linkScreen() {
  const input = h('input', { class: 'field code-field', maxlength: '6', placeholder: 'ABC123', autocomplete: 'one-time-code', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Link code, 6 characters' });
  const btn = h('button', { class: 'btn' }, 'Link');
  const msg = h('p', { class: 'small', style: { color: 'var(--bad)' } });
  const update = () => { const n = normCode(input.value, 6); if (n !== input.value) input.value = n; btn.disabled = n.length !== 6; };
  input.addEventListener('input', update);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !btn.disabled) btn.click(); });
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    msg.textContent = '';
    try {
      await claimLink(normCode(input.value, 6));
      toast(`Linked. Welcome back, ${profile.name}!`);
      go('home');
    } catch (e) { msg.textContent = e.message; update(); }
  });
  update();
  return h('section', { class: 'screen rise' },
    backBar('Link with the app', profile ? 'home' : 'onboarding'),
    h('div', { class: 'card stack' },
      h('p', { class: 'label' }, 'On your iPhone'),
      h('p', {}, 'Open Beat the Clock Trivia, tap the gear, then ', h('b', {}, 'Sync with the website → Show a link code'), '.'),
      h('p', { class: 'muted small' }, 'Then type the 6-character code here. Your name, badge and stats will be the same on both.')),
    input, msg, btn,
    profile && h('p', { class: 'muted small' }, 'Want to start from this browser instead? Go to Settings → Sync and tap “Show a link code”, then type it in the app.'));
}

// ---------- Settings ----------

function settings() {
  const section = (label, ...kids) => h('div', { class: 'stack', id: label.toLowerCase().replace(/\W+/g, '-') }, h('p', { class: 'label' }, label), ...kids);
  const looks = h('div', { class: 'looks' }, LOOKS.map(([id, name, blurb]) =>
    h('button', { class: 'look press', 'aria-pressed': String(prefs.look === id), 'aria-label': `${name} theme, ${blurb}`,
      onclick: () => { setPrefs({ look: id }, true); render(); } },
    h('div', { class: 'swatch', 'data-look': id, 'data-theme': document.documentElement.dataset.theme },
      h('div', { class: 'a' }), h('div', { class: 'l' }, [0, 1, 2, 3].map(i => h('i', { style: id === 'colorful' ? { background: LETTER_TINTS[i] } : {} }))), h('div', { class: 'c' })),
    h('div', { class: 'name' }, h('span', {}, h('b', {}, name), h('div', { class: 'muted tiny' }, blurb)),
      h('span', { class: 'tick' }, prefs.look === id && icon('check'))))));

  const syncBox = h('div', { class: 'card stack' });
  drawSync(syncBox);

  const view = h('section', { class: 'screen rise' },
    backBar('Settings'),
    section('Your profile', h('div', { class: 'card' }, profileEditor(profile, 'Save', (name, av) => {
      profile = Object.assign({}, profile, { name, avatar: av, at: Date.now() });
      save('tc.profile', profile);
      toast('Saved');
      syncProfile();
    }))),
    section('Theme', looks),
    section('Appearance', seg([['system', 'System'], ['dark', 'Dark'], ['light', 'Light']], prefs.appearance, v => { setPrefs({ appearance: v }, true); render(); }, 'Appearance'),
      h('p', { class: 'muted tiny' }, 'Animations follow your device’s Reduce Motion setting.')),
    section('Sound', h('div', { class: 'card' }, toggle('Sound effects', null, prefs.sound, v => setPrefs({ sound: v })))),
    section('Sync', syncBox),
    section('Privacy', h('div', { class: 'card stack' },
      h('p', { class: 'muted small' }, 'Beat the Clock Trivia has no accounts, ads or tracking. Your name, badge, settings and stats are kept in this browser. In online games, your name and badge are shown to players in the same room. If you link devices, your name, badge and game totals are kept on the Beat the Clock Trivia server so your devices match; turning sync off removes this device from them.'),
      h('button', { class: 'btn secondary', onclick: async () => {
        if (!await confirmSheet('Reset your statistics?', 'This clears the stats kept in this browser.', 'Reset statistics')) return;
        stats = { gamesPlayed: 0, questionsAnswered: 0, correctAnswers: 0, bestStreak: 0, bestScores: {}, multiplayerGames: 0, multiplayerWins: 0 };
        save('tc.stats', stats); syncStats(); render();
      } }, 'Reset statistics'),
      h('button', { class: 'btn secondary danger', onclick: async () => {
        if (!await confirmSheet('Delete all data in this browser?', 'This removes your name, badge, settings, stats and question history here, and stops syncing. It can’t be undone.', 'Delete everything')) return;
        if (sync) await api('DELETE', '/api/sync/device').catch(() => {});
        ['tc.profile', 'tc.stats', 'tc.sync', 'tc.seen', 'tc.settings', 'tc.recorded', 'tc.prefs', 'tc.secret'].forEach(k => localStorage.removeItem(k));
        location.href = '/';
      } }, 'Delete all my data'))),
    h('p', { class: 'muted tiny center links', style: { textAlign: 'center' } },
      h('a', { href: '/privacy' }, 'Privacy Policy'), ' · ', h('a', { href: '/support' }, 'Support')),
    h('p', { class: 'muted tiny center', style: { textAlign: 'center' } }, `Beat the Clock Trivia for the web${meta ? ` · ${fmt(meta.questions)} questions` : ''}`));
  if (route.focus) requestAnimationFrame(() => { document.getElementById(route.focus === 'profile' ? 'your-profile' : route.focus)?.scrollIntoView({ block: 'start' }); route.focus = null; });
  return view;
}

function drawSync(box) {
  if (!sync) {
    const codeBtn = h('button', { class: 'btn' }, 'Show a link code');
    codeBtn.addEventListener('click', async () => {
      codeBtn.disabled = true;
      try { await startSyncHere(); await showLinkCode(box); } catch (e) { toast(e.message); codeBtn.disabled = false; }
    });
    box.replaceChildren(
      h('p', {}, h('b', {}, 'Play on the iPhone app too?')),
      h('p', { class: 'muted small' }, 'Link this browser and the app to keep one name, badge and set of stats. No account or email needed.'),
      codeBtn,
      h('button', { class: 'btn secondary', onclick: () => go('link') }, 'I have a code from the app'));
    return;
  }
  const p = sync.player;
  box.replaceChildren(
    h('div', { class: 'row' }, h('span', { class: 'sync-chip', style: { padding: 0 } }, h('span', { class: 'dot' })), h('b', {}, 'Sync is on')),
    p && h('p', { class: 'muted small' }, `${p.devices.length} device${p.devices.length === 1 ? '' : 's'}: ${p.devices.map(d => d.thisDevice ? `${d.label} (this one)` : d.label).join(', ')}.`),
    h('button', { class: 'btn', onclick: () => showLinkCode(box) }, 'Show a link code'),
    h('button', { class: 'btn secondary danger', onclick: async () => {
      if (!await confirmSheet('Stop syncing in this browser?', 'This browser’s stats leave the shared totals. Your other devices keep syncing.', 'Stop syncing')) return;
      await api('DELETE', '/api/sync/device').catch(() => {});
      sync = null; save('tc.sync', null); drawSync(box);
    } }, 'Stop syncing in this browser'));
}

async function showLinkCode(box) {
  try {
    const { code, expiresInSec } = await api('POST', '/api/sync/link');
    const ends = Date.now() + expiresInSec * 1000;
    const left = h('p', { class: 'muted small', style: { textAlign: 'center' } });
    const tick = () => {
      const s = Math.max(0, Math.round((ends - Date.now()) / 1000));
      left.textContent = s ? `Works once, for ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} more` : 'This code has run out.';
      if (s && box.isConnected) setTimeout(tick, 1000);
    };
    box.replaceChildren(
      h('p', { class: 'label' }, 'Your link code'),
      h('div', { class: 'link-code', 'aria-label': code.split('').join(' ') }, code),
      left,
      h('p', { class: 'muted small' }, 'In the iPhone app: tap the gear, then Sync with the website → Enter a code. On another browser: open this website and choose “I already play on the app”.'),
      h('button', { class: 'btn secondary', onclick: () => { drawSync(box); syncPull(); } }, 'Done'));
    tick();
  } catch (e) { toast(e.message); drawSync(box); }
}

// ---------- The game ----------

function gameChanged() {
  if (route.name !== 'game') return;
  const v = game && game.view;
  if (v && v.room.status === 'finished') record(v);
  render();
}

function record(v) {
  const key = `${v.room.id}#${v.room.matchNo}`;
  if (recorded.has(key)) return;
  recorded.add(key);
  save('tc.recorded', [...recorded].slice(-50));
  const me = v.members.find(m => m.id === v.me);
  if (!me) return;
  const s = stats;
  s.questionsAnswered += v.room.totalRounds;
  s.correctAnswers += me.correct;
  s.bestStreak = Math.max(s.bestStreak, me.bestStreak);
  if (v.room.mode === 'solo') {
    s.gamesPlayed++;
    const k = String(v.room.totalRounds);
    s.bestScores[k] = Math.max(s.bestScores[k] || 0, me.score);
  } else {
    s.multiplayerGames++;
    const won = v.room.mode === 'teams' && me.team != null
      ? (v.teams || []).find(t => t.index === me.team)?.rank === 1
      : me.rank === 1;
    if (won) s.multiplayerWins++;
  }
  save('tc.stats', s);
  syncStats();
  SOUND.victory();
}

function gameScreen() {
  if (!game) { setTimeout(() => go('home')); return h('section'); }
  const v = game.view;
  if (game.conn === 'lost') {
    return h('section', { class: 'screen center rise', style: { justifyContent: 'center' } },
      h('h1', { class: 'display h2' }, 'Game over'), h('p', { class: 'muted' }, game.lostReason || 'This game has ended.'),
      h('button', { class: 'btn', onclick: () => { game = null; go('home'); } }, 'Back to home'));
  }
  if (!v) {
    const waking = !game.everConnected && Date.now() - (game.startedAt ||= Date.now()) > 4000;
    return h('section', { class: 'screen center', style: { justifyContent: 'center' } },
      h('div', { class: 'spinner' }), h('h1', { class: 'display h3' }, game.code ? 'Joining room…' : 'Setting up…'),
      h('p', { class: 'muted small' }, waking ? 'Waking up the game server. The first game after a quiet spell can take up to a minute.' : 'This usually takes a second.'),
      h('button', { class: 'btn secondary', style: { maxWidth: '200px' }, onclick: () => { game.leave(); game = null; go('home'); } }, 'Cancel'));
  }
  const status = v.room.status;
  const round = v.round;
  const revealed = round && status === 'question' && game.isRevealed(round);
  const key = `${status}|${v.room.matchNo}|${round ? round.no : 0}|${revealed}`;
  const fresh = key !== renderedKey;
  renderedKey = key;
  let body;
  if (status === 'lobby') body = lobby(v);
  else if (status === 'countdown') body = countdown(v);
  else if (status === 'question') body = revealed ? question(v) : getReady(v);
  else if (status === 'reveal') body = revealScreen(v);
  else if (status === 'finished') body = finished(v, fresh);
  else body = h('section', { class: 'screen center' }, h('h1', { class: 'display h2' }, 'This game has ended.'), h('button', { class: 'btn', onclick: () => go('home') }, 'Back to home'));
  if (!fresh) body.classList.remove('rise');
  const banner = game.conn === 'reconnecting' ? h('div', { class: 'banner' }, 'Reconnecting: the clock keeps running')
    : game.conn === 'connecting' && game.everConnected ? h('div', { class: 'banner' }, 'Connecting…') : null;
  return h('div', { class: 'screen' }, banner, body);
}

function matchHeader(v) {
  const me = v.members.find(m => m.id === v.me);
  const r = v.round;
  return h('div', { class: 'match-head' },
    h('button', { class: 'icon-btn press', 'aria-label': 'Leave game', onclick: async () => {
      const solo = v.room.mode === 'solo';
      const ok = await confirmSheet('Leave this game?', solo ? 'Your progress in this game will be lost.'
        : game.isHost ? 'Someone else in the room becomes the host. You can rejoin with the same code.' : 'You can rejoin with the same code while the game is running.', 'Leave game');
      if (ok) { game.leave(); game = null; go('home'); }
    } }, icon('close')),
    r && ['question', 'reveal'].includes(v.room.status) && h('span', { class: 'num' }, `Q${r.no} of ${r.total}`),
    // With the points chip there isn't room for one row on a phone, so the chips get their own.
    r && h('span', { class: `chips${r.multiplier > 1 ? ' own-row' : ''}` },
      ['question', 'reveal'].includes(v.room.status) && h('span', { class: 'chip' }, icon(r.category), CAT_TITLE[r.category].split(' ')[0]),
      r.multiplier > 1 && h('span', { class: 'chip' }, icon('bolt'), '2× points')),
    me && h('span', { class: 'num score', 'aria-label': `Your score ${me.score}` }, fmt(me.score)));
}

function lobby(v) {
  const host = game.isHost;
  const me = v.members.find(m => m.id === v.me);
  const active = v.members.filter(m => !m.left);
  const shareUrl = `${location.origin}/join/${v.room.code}`;
  const blocker = active.length < 2 ? 'Waiting for at least one more player.'
    : active.some(m => !m.host && !m.ready && m.connected) ? 'Waiting for everyone to tap Ready.' : null;
  const playerRow = m => h('div', { class: 'player-row' },
    avatar(m.avatar, 34),
    h('span', { class: `nm${m.id === v.me ? ' me' : ''}` }, m.name, m.id === v.me && h('span', { class: 'muted tiny' }, ' you')),
    v.room.mode === 'teams' && m.team != null && h('span', { class: 'team-dot', style: { background: TEAM_COLORS[m.team] }, title: TEAM_NAMES[m.team] }),
    m.host ? h('span', { class: 'tag' }, 'Host') : h('span', { class: `tag${m.ready ? ' ok' : ''}` }, m.ready ? 'Ready' : (m.connected ? 'Not ready' : 'Away')),
    host && m.id !== v.me && h('button', { class: 'link', 'aria-label': `Remove ${m.name}`, onclick: async () => {
      if (await confirmSheet(`Remove ${m.name}?`, null, 'Remove')) game.send({ t: 'kick', target: m.id });
    } }, icon('close')));

  const teams = v.room.mode === 'teams' && h('div', { class: 'stack' },
    h('p', { class: 'label' }, 'Teams'),
    h('div', { class: 'grid2' }, Array.from({ length: v.room.teamCount }, (_, t) =>
      h('button', { class: `card press stack`, style: { textAlign: 'left', borderColor: me && me.team === t ? TEAM_COLORS[t] : '' },
        onclick: () => game.send({ t: 'team', target: v.me, team: t }) },
      h('div', { class: 'row' }, h('span', { class: 'team-dot', style: { background: TEAM_COLORS[t] } }), h('b', {}, TEAM_NAMES[t])),
      h('span', { class: 'muted tiny' }, active.filter(m => m.team === t).map(m => m.name).join(', ') || 'Nobody yet')))),
    host && h('button', { class: 'link', onclick: () => game.send({ t: 'shuffle' }) }, 'Shuffle teams'));

  const s = v.room;
  return h('section', { class: 'screen rise' },
    matchHeader(v),
    h('div', { class: 'card center stack', style: { textAlign: 'center' } },
      h('p', { class: 'label', style: { textAlign: 'center' } }, `${MODE_TITLE[s.mode]} · room code`),
      h('div', { class: 'room-code' }, s.code),
      h('p', { class: 'muted small' }, 'Join on this website or in the iPhone app (Join a game).'),
      h('div', { class: 'row', style: { justifyContent: 'center' } },
        h('button', { class: 'btn secondary small', onclick: async () => {
          const text = `Join my Beat the Clock Trivia game: code ${s.code}`;
          if (navigator.share) { try { await navigator.share({ title: 'Beat the Clock Trivia', text, url: shareUrl }); } catch { /* cancelled */ } }
          else { try { await navigator.clipboard.writeText(`${text} ${shareUrl}`); toast('Link copied'); } catch { toast(shareUrl); } }
        } }, navigator.share ? 'Share invite' : 'Copy invite link'))),
    h('div', { class: 'stack' }, h('p', { class: 'label' }, `Players · ${active.length} of ${s.maxPlayers}`), h('div', { class: 'card' }, active.map(playerRow))),
    teams,
    h('div', { class: 'card muted small' },
      `${s.questionCount} questions · ${s.difficulty[0].toUpperCase() + s.difficulty.slice(1)} · ${s.categories.length ? s.categories.map(c => CAT_TITLE[c]).join(', ') : 'All categories'}${s.finalDouble ? ' · Double-points finale' : ''}`),
    h('div', { class: 'bottom-bar' },
      host ? [blocker && h('p', { class: 'muted small', style: { textAlign: 'center' } }, blocker),
        h('button', { class: 'btn', disabled: !!blocker, onclick: () => { game.send({ t: 'start' }); buzz(20); } }, 'Start match')]
        : me && [h('button', { class: `btn${me.ready ? ' ok' : ''}`, onclick: () => game.send({ t: 'ready', ready: !me.ready }) }, me.ready ? 'Ready: tap to undo' : 'I’m ready'),
          h('p', { class: 'muted small', style: { textAlign: 'center' } }, 'The host starts the match when everyone is ready.')]));
}

function countdown(v) {
  const n = h('span', { 'data-count': '' });
  return h('section', { class: 'screen center rise' },
    matchHeader(v), h('div', { class: 'spacer' }),
    h('h1', { class: 'display h2 muted' }, v.room.matchNo > 1 ? 'Rematch' : 'Get ready'),
    h('div', { class: 'big-count', role: 'timer' }, n),
    h('p', { class: 'muted' }, `${v.room.questionCount} questions · 10 seconds each`),
    h('div', { class: 'spacer' }), h('div', { class: 'spacer' }));
}

function catStyle(cat) {
  const c = catColor(cat);
  return c ? { '--cat': c, '--cat-ink': '#fff' } : {};
}

function getReady(v) {
  const r = v.round;
  return h('section', { class: 'screen center rise', 'aria-label': `Get ready. Question ${r.no}, ${CAT_TITLE[r.category]}` },
    matchHeader(v), h('div', { class: 'spacer' }),
    h('div', { class: 'cat-badge', style: catStyle(r.category) }, icon(r.category)),
    h('h1', { class: 'display h1' }, `Question ${r.no}`),
    h('span', { class: 'chip', style: { alignSelf: 'center' } }, icon(r.category), CAT_TITLE[r.category]),
    r.multiplier > 1 && h('p', { class: 'display h3', style: { color: 'var(--accent-ink)' } }, 'Double points'),
    h('div', { class: 'spacer' }), h('div', { class: 'spacer' }));
}

const LETTERS = ['A', 'B', 'C', 'D'];
function answerButton(i, text, state, count, onClick) {
  const tint = colorful() && ['idle', 'dimmed', 'other'].includes(state) ? LETTER_TINTS[i] : null;
  const mark = state === 'correct' ? 'check' : state === 'wrong' ? 'cross' : state === 'chosen' ? 'lock' : null;
  return h('button', { class: `answer ${state}`, onclick: onClick, disabled: !onClick,
    'aria-label': `Answer ${LETTERS[i]}: ${text}${state === 'chosen' ? ', your answer' : state === 'correct' ? ', correct answer' : state === 'wrong' ? ', your answer, incorrect' : ''}` },
  h('span', { class: 'letter', style: tint ? { background: tint, color: '#fff' } : {} }, LETTERS[i]),
  h('span', { class: 'txt' }, text),
  count != null && h('span', { class: 'count', 'aria-label': `${count} chose this` }, count),
  mark && icon(mark, 'mark'));
}

function question(v) {
  const r = v.round;
  const solo = v.room.mode === 'solo';
  const active = v.members.filter(m => !m.left).length;
  // Drawn with the time already left, so a redraw mid-question never jumps back to 10.
  const left = game.remaining(r.closesAt);
  const sec = Math.ceil(left / 1000);
  const pct = Math.min(100, left / 100);
  const ring = h('div', { class: `ring${sec <= 3 ? ' bad' : sec <= 5 ? ' warn' : ''}`, role: 'timer', 'aria-label': 'Time remaining', 'data-ring': '' },
    h('svg', { viewBox: '0 0 84 84', html: `<circle class="track" cx="42" cy="42" r="38" fill="none" stroke-width="8"/><circle class="bar" cx="42" cy="42" r="38" fill="none" stroke-width="8" stroke-linecap="round" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${100 - pct}"/>` }),
    h('span', { class: 'n num' }, String(sec)));
  const answers = r.options.map((o, i) => {
    const state = game.pending == null ? 'idle' : game.pending === i ? 'chosen' : 'dimmed';
    return answerButton(i, o, state, null, game.pending == null ? () => { game.submit(i); render(); } : null);
  });
  return h('section', { class: 'screen rise' },
    matchHeader(v),
    h('div', { class: 'row', style: { gap: '16px' } }, ring,
      h('div', { class: 'stack', style: { flex: 1, gap: '6px' } },
        h('p', { class: 'label' }, r.difficulty),
        h('div', { class: `progress${sec <= 3 ? ' bad' : ''}`, 'data-bar': '' }, h('i', { style: { width: `${pct}%` } })),
        h('p', { class: 'muted small' }, solo ? (game.pending == null ? 'Answer before time runs out' : 'Locked in') : `${r.answeredCount} of ${active} locked in`))),
    h('h2', { class: 'prompt' }, r.prompt),
    h('div', { class: 'stack rise' }, answers),
    game.pending != null && h('div', { class: 'locked' }, icon('lock'),
      h('div', {}, h('b', {}, 'Answer locked in'), h('div', { class: 'muted tiny' }, solo ? 'The answer is revealed when the round closes.' : 'Results appear when everyone answers or time runs out.'))));
}

function revealScreen(v) {
  const r = v.round;
  const rv = v.reveal;
  if (!r || !rv) return h('section', { class: 'screen' }, matchHeader(v));
  const solo = v.room.mode === 'solo';
  const me = v.members.find(m => m.id === v.me);
  const my = rv.my;
  const isLast = v.room.currentRound >= v.room.totalRounds;
  const points = h('span', { class: 'num display h2', 'data-roll': my ? my.points : 0 }, '+0');
  const verdict = my
    ? h('div', { class: 'stack' },
      h('div', { class: 'row between' }, h('h1', { class: `display verdict ${my.correct ? 'ok' : 'bad'}` }, my.correct ? 'Correct!' : 'Not quite'), points),
      my.correct && h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
        h('span', { class: 'chip' }, `Base ${fmt(my.base)}`), h('span', { class: 'chip' }, icon('bolt'), `Speed +${my.speed}`),
        my.streakBonus > 0 && h('span', { class: 'chip' }, icon('flame'), `Streak +${my.streakBonus}`), r.multiplier > 1 && h('span', { class: 'chip' }, '×2')),
      h('p', { class: 'muted small' }, `Answered in ${secs(my.responseMs)}.${my.correct && me && me.streak >= 2 ? ` ${me.streak} in a row!` : my.correct ? '' : ' Streak reset.'}`))
    : h('div', { class: 'stack' }, h('h1', { class: 'display verdict warn' }, 'Time’s up'), h('p', { class: 'muted small' }, 'No answer this round: 0 points, and streaks reset.'));
  const options = r.options.map((o, i) => {
    const state = i === rv.correctChoice ? 'correct' : i === r.myChoice ? 'wrong' : 'other';
    return answerButton(i, o, state, solo ? null : rv.distribution[i], null);
  });
  const source = /^https:\/\//.test(rv.source) ? h('a', { href: rv.source, target: '_blank', rel: 'noopener', class: 'small' }, 'Source') : null;
  return h('section', { class: 'screen rise' },
    matchHeader(v), verdict,
    h('p', { class: 'prompt', style: { fontSize: '19px' } }, r.prompt),
    h('div', { class: 'stack' }, options),
    h('div', { class: 'card stack' }, h('b', { style: { color: 'var(--accent-ink)' } }, 'Why'), h('p', {}, rv.explanation), source),
    !solo && h('div', { class: 'stack' }, h('p', { class: 'label' }, 'Standings'), h('div', { class: 'card' }, standings(v, 5))),
    h('div', { class: 'bottom-bar' }, solo
      ? h('button', { class: 'btn', onclick: () => game.send({ t: 'skip' }) }, isLast ? 'See results' : 'Next question')
      : h('p', { class: 'muted small', style: { textAlign: 'center' }, 'data-next': isLast ? 'Final results in' : 'Next question in' }, '')));
}

function standings(v, limit = 99) {
  const rows = [];
  if (v.teams) {
    for (const t of v.teams) {
      rows.push(h('div', { class: 'player-row' }, h('span', { class: 'rk num' }, ordinal(t.rank)),
        h('span', { class: 'team-dot', style: { background: TEAM_COLORS[t.index] } }),
        h('span', { class: 'nm' }, `Team ${TEAM_NAMES[t.index]}`, h('span', { class: 'muted tiny' }, ` · ${t.size}`)), h('span', { class: 'num' }, fmt(t.score))));
    }
    rows.push(h('div', { class: 'divider' }));
  }
  let list = v.members.slice(0, limit);
  const me = v.members.find(m => m.id === v.me);
  if (me && !list.includes(me)) list = list.concat(me);
  for (const m of list) {
    rows.push(h('div', { class: 'player-row' }, h('span', { class: 'rk num' }, ordinal(m.rank)), avatar(m.avatar, 24),
      h('span', { class: `nm${m.id === v.me ? ' me' : ''}` }, m.name, m.left && h('span', { class: 'muted tiny' }, ' left')),
      v.room.status === 'reveal' && m.lastPoints > 0 && h('span', { class: 'num small', style: { color: 'var(--ok)' } }, `+${fmt(m.lastPoints)}`),
      h('span', { class: 'num' }, fmt(m.score))));
  }
  return rows;
}

function finished(v, fresh) {
  const solo = v.room.mode === 'solo';
  const me = v.members.find(m => m.id === v.me);
  const winners = v.members.filter(m => m.rank === 1 && !m.left);
  const winTeams = (v.teams || []).filter(t => t.rank === 1);
  let headline;
  if (solo) headline = fmt(me ? me.score : 0);
  else if (v.room.mode === 'teams' && winTeams.length) headline = winTeams.length > 1 ? 'It’s a tie!' : `Team ${TEAM_NAMES[winTeams[0].index]} wins!`;
  else if (winners.length > 1) headline = 'Shared victory!';
  else if (winners[0]) headline = winners[0].id === v.me ? 'You win!' : `${winners[0].name} wins!`;
  const allStats = sync && sync.player ? sync.player.totals : stats;
  const best = allStats.bestScores[String(v.room.totalRounds)];
  const top = v.members.filter(m => !m.left).slice(0, 3);
  const summary = (val, k) => h('div', { class: 'card stat' }, h('div', { class: 'num v' }, val), h('div', { class: 'k' }, k));
  if (fresh) setTimeout(confetti, 150);
  return h('section', { class: 'screen rise' },
    h('div', { class: 'stack' }, h('p', { class: 'label' }, 'Match complete'),
      h('h1', { class: 'display verdict', style: { color: 'var(--accent-ink)', fontSize: solo ? '64px' : '36px' } }, headline),
      solo && me && h('b', {}, best != null && me.score >= best ? 'New personal best!' : `Personal best: ${fmt(best || me.score)}`)),
    solo && me ? h('div', { class: 'stats' }, summary(`${me.correct}/${v.room.totalRounds}`, 'Correct'),
      summary(`${Math.round(me.correct * 100 / Math.max(1, v.room.totalRounds))}%`, 'Accuracy'), summary(me.bestStreak, 'Best streak'), summary(secs(me.fastestMs), 'Fastest'))
      : h('div', { class: 'podium' }, top.map((m, n) => h('div', {},
        avatar(m.avatar, n === 0 ? 56 : 44), h('b', { class: 'small', style: { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, m.name),
        h('span', { class: 'num muted small' }, fmt(m.score)),
        h('div', { class: `step${m.rank === 1 ? ' first' : ''}`, style: { height: `${m.rank === 1 ? 96 : m.rank === 2 ? 68 : 46}px`, animationDelay: `${(top.length - n) * 0.18}s` } }, ordinal(m.rank))))),
    !solo && h('div', { class: 'stack' }, h('p', { class: 'label' }, 'Final standings'), h('div', { class: 'card' }, standings(v))),
    h('div', { class: 'bottom-bar' }, solo
      ? [h('button', { class: 'btn', onclick: () => { const st = lastSettings.solo; game.leave(); game = new Session({ create: { mode: 'solo', settings: st } }); renderedKey = ''; render(); } }, 'Play again'),
        h('button', { class: 'btn secondary', onclick: () => { game.leave(); game = null; go('home'); } }, 'Home')]
      : game.isHost
        ? [h('button', { class: 'btn', onclick: () => game.send({ t: 'rematch' }) }, 'Rematch: same players'),
          h('button', { class: 'btn secondary', onclick: () => { game.leave(); game = null; go('home'); } }, 'Leave')]
        : [h('p', { class: 'muted small', style: { textAlign: 'center' } }, 'Waiting for the host to start a rematch…'),
          h('button', { class: 'btn secondary', onclick: () => { game.leave(); game = null; go('home'); } }, 'Leave')]));
}

function confetti() {
  if (reduceMotion()) return;
  const c = h('canvas', { class: 'confetti', 'aria-hidden': 'true' });
  document.body.append(c);
  const dpr = devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  const colors = [...TEAM_COLORS, getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), '#3DDC97'];
  const pieces = Array.from({ length: 80 }, (_, i) => ({ x: Math.random() * innerWidth, v: 180 + Math.random() * 240, d: -60 + Math.random() * 120,
    s: -6 + Math.random() * 12, z: 6 + Math.random() * 6, c: colors[i % colors.length], sq: i % 3 === 0 }));
  const t0 = performance.now();
  const frame = t => {
    const s = (t - t0) / 1000;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (s > 3.2) { c.remove(); return; }
    ctx.globalAlpha = Math.max(0, 1 - s / 3.2);
    for (const p of pieces) {
      ctx.save();
      ctx.translate(p.x + p.d * s, -20 + p.v * s + 90 * s * s);
      ctx.rotate(p.s * s);
      ctx.fillStyle = p.c;
      if (p.sq) ctx.fillRect(-p.z / 2, -p.z / 4, p.z, p.z / 2);
      else { ctx.beginPath(); ctx.ellipse(0, 0, p.z / 2, p.z / 4, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// Timers: redraw only the parts that count down; re-render when the question is due.
let lastSecond = -1;
let lastBeat = '';      // round#second that last pulsed, so a redraw never repeats it
let revealPlayed = '';  // round whose result sound and count-up already played
const notedSeen = new Set();
function tick() {
  if (route.name !== 'game' || !game || !game.view) return;
  const v = game.view;
  const r = v.round;
  if (v.room.status === 'question' && r) {
    const revealed = game.isRevealed(r);
    if (revealed && !renderedKey.endsWith('true')) { SOUND.start(); render(); return; }
    if (!revealed) return;
    // Remember which questions this browser has seen, to avoid repeats.
    if (r.qid && !notedSeen.has(r.qid)) {
      notedSeen.add(r.qid);
      const seen = seenList().filter(id => id !== r.qid);
      seen.push(r.qid);
      save('tc.seen', seen.slice(-5000));
    }
    const left = game.remaining(r.closesAt);
    const sec = Math.ceil(left / 1000);
    const ring = document.querySelector('[data-ring]');
    if (ring) {
      ring.querySelector('.bar').setAttribute('stroke-dashoffset', String(100 - Math.min(100, left / 100)));
      ring.classList.toggle('warn', sec <= 5 && sec > 3);
      ring.classList.toggle('bad', sec <= 3);
      const n = ring.querySelector('.n');
      if (n.textContent !== String(sec)) {
        n.textContent = String(sec);
        ring.setAttribute('aria-valuetext', `${sec} seconds`);
        const beatKey = `${v.room.id}#${v.room.matchNo}#${r.no}#${sec}`;
        if (sec <= 3 && sec > 0 && game.pending == null && lastBeat !== beatKey) {
          lastBeat = beatKey;
          n.classList.remove('beat'); void n.offsetWidth; n.classList.add('beat'); SOUND.tick(); buzz(10);
        }
      }
    }
    const bar = document.querySelector('[data-bar]');
    if (bar) { bar.firstChild.style.width = `${Math.min(100, left / 100)}%`; bar.classList.toggle('bad', sec <= 3); }
  } else if (v.room.status === 'countdown') {
    const el = document.querySelector('[data-count]');
    const sec = Math.max(1, Math.ceil(game.remaining(v.room.phaseEndsAt) / 1000));
    if (el && el.textContent !== String(sec)) {
      const span = h('span', { 'data-count': '' }, String(sec));
      el.replaceWith(span);
      if (sec !== lastSecond) { lastSecond = sec; SOUND.tick(); }
    }
  } else if (v.room.status === 'reveal') {
    const el = document.querySelector('[data-next]');
    if (el) el.textContent = `${el.dataset.next} ${Math.ceil(game.remaining(v.room.phaseEndsAt) / 1000)}s`;
    const roll = document.querySelector('[data-roll]');
    const playKey = `${v.room.id}#${v.room.matchNo}#${r ? r.no : 0}`;
    if (roll && !roll.dataset.done && revealPlayed === playKey) {
      // Redrawn (someone else's update): show the final number without replaying.
      roll.dataset.done = '1';
      roll.textContent = `+${fmt(Number(roll.dataset.roll))}`;
    } else if (roll && !roll.dataset.done) {
      roll.dataset.done = '1';
      revealPlayed = playKey;
      const target = Number(roll.dataset.roll);
      const t0 = performance.now();
      const step = t => {
        const p = reduceMotion() ? 1 : Math.min(1, (t - t0 - 250) / 900);
        roll.textContent = `+${fmt(Math.round(target * (1 - Math.pow(1 - Math.max(0, p), 3))))}`;
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      const my = v.reveal && v.reveal.my;
      if (my && my.correct) { SOUND.correct(); buzz(20); } else { SOUND.wrong(); buzz([30, 40, 30]); }
    }
  }
}
setInterval(tick, 50);

// ---------- Start ----------

applyTheme(false);
const joinMatch = location.pathname.match(/^\/join\/([A-Za-z0-9]{4,8})/);
const qs = new URLSearchParams(location.search);
const startCode = joinMatch ? normCode(joinMatch[1]) : normCode(qs.get('join') || '');
if (location.pathname === '/link') route = { name: 'link' };
else if (startCode.length === 5) route = { name: 'join', code: startCode };

// Back in a game after a reload (same tab, within 2 hours).
const resume = JSON.parse(sessionStorage.getItem('tc.game') || 'null');
if (profile && resume && Date.now() - resume.at < 2 * 3600_000 &&
    (route.name === 'home' || (route.name === 'join' && route.code === resume.code))) {
  game = new Session({ code: resume.code, resume });
  route = { name: 'game' };
}
render();
syncPull();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  syncPull();
  if (game) game.wake();
});
