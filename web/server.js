'use strict';
// Beat the Clock Trivia website + online game server, made for Render (render.yaml).
//   GET  /                      the website (public/)
//   WS   /ws                    online rooms (lib/rooms.js), shared by the website and the iPhone app
//   GET  /api/meta              question counts for the setup screen
//   GET  /api/rooms/:code       is an online room with this code running? (the app's Join box)
//   /api/sync/*                 link the app and the website to one player (lib/sync.js)

const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { QuestionBank, CATEGORIES } = require('./lib/engine');
const rooms = require('./lib/rooms');
const sync = require('./lib/sync');
const store = require('./lib/store');

const VERSION = '2026-12-25.1';
const PORT = process.env.PORT || 3000;

const bank = new QuestionBank(JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'questions.json'), 'utf8')));

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'same-origin');
  res.set('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; " +
    "connect-src 'self' wss: ws:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  next();
});

// Simple per-IP limits for the sync API.
const hits = new Map();
function limit(name, max, windowMs) {
  return (req, res, next) => {
    const key = `${name}|${req.ip}`;
    const t = Date.now();
    const list = (hits.get(key) || []).filter(x => t - x < windowMs);
    if (list.length >= max) return res.status(429).json({ error: 'Too many tries. Wait a few minutes and try again.' });
    list.push(t);
    hits.set(key, list);
    next();
  };
}
setInterval(() => {
  const t = Date.now();
  for (const [k, list] of hits) if (!list.some(x => t - x < 3600_000)) hits.delete(k);
}, 600_000).unref();

const wrap = fn => async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await fn(req, req.body || {}));
  } catch (e) {
    if (e instanceof sync.HttpError) return res.status(e.status).json({ error: e.message });
    console.error(req.method, req.path, e.message);
    res.status(500).json({ error: 'Something went wrong on the server. Try again in a moment.' });
  }
};

app.get('/healthz', (req, res) => res.json({ ok: true }));

app.get('/api/version', (req, res) => res.json({ version: VERSION, storage: store.persistent ? 'upstash' : 'memory', ...rooms.stats() }));

const meta = (() => {
  const counts = {};
  for (const c of CATEGORIES) {
    counts[c] = { mixed: bank.count(c), easy: bank.count(c, 'easy'), medium: bank.count(c, 'medium'), hard: bank.count(c, 'hard'), expert: bank.count(c, 'expert') };
  }
  return { questions: bank.questions.length, verifiedOn: bank.verifiedOn, counts };
})();
app.get('/api/meta', (req, res) => { res.set('Cache-Control', 'public, max-age=3600'); res.json(meta); });

app.get('/api/rooms/:code', limit('room', 60, 60_000), (req, res) => {
  res.set('Cache-Control', 'no-store');
  const room = rooms.lookup(req.params.code);
  if (!room) return res.status(404).json({ error: 'No online game with that code.' });
  res.json(room);
});

app.post('/api/sync/register', limit('register', 20, 3600_000), wrap((req, b) => sync.register(b)));
app.get('/api/sync/me', limit('sync', 240, 60_000), wrap(req => sync.me(req)));
app.put('/api/sync/profile', limit('sync', 240, 60_000), wrap((req, b) => sync.setProfile(req, b)));
app.put('/api/sync/stats', limit('sync', 240, 60_000), wrap((req, b) => sync.setStats(req, b)));
app.post('/api/sync/link', limit('link', 20, 3600_000), wrap(req => sync.linkStart(req)));
app.post('/api/sync/claim', limit('claim', 10, 3600_000), wrap((req, b) => sync.linkClaim(b)));
app.delete('/api/sync/device', limit('sync', 240, 60_000), wrap(req => sync.removeDevice(req)));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, file) {
    // The page and its scripts change with each deploy: always check for a newer copy.
    res.set('Cache-Control', /\.(svg|png)$/.test(file) ? 'public, max-age=86400' : 'no-cache');
  },
}));
// Links like /join/ABCDE open the website on that code.
app.get(['/join/:code', '/link'], (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/privacy', (req, res) => res.sendFile(path.join(__dirname, 'public', 'privacy.html')));
app.get('/support', (req, res) => res.sendFile(path.join(__dirname, 'public', 'support.html')));

// Broken JSON / too-large bodies answer in plain words.
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'That request wasn’t valid.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That request was too large.' });
  next(err);
});

const server = http.createServer(app);
rooms.attach(server, bank);
server.listen(PORT, () => {
  console.log(`Beat the Clock Trivia ${VERSION} on :${PORT} · ${bank.questions.length} questions · storage ${store.persistent ? 'Upstash' : 'memory (set UPSTASH_REDIS_REST_URL/TOKEN to keep sync data)'}`);
});
