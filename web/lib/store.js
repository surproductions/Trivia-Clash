'use strict';
// Tiny key-value store. With UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN it
// uses Upstash Redis (kept across restarts and deploys). Without them it keeps
// everything in memory and in data/store.json, which Render's free plan wipes
// on every restart: fine for trying things out, not for keeping players linked.

const fs = require('fs');
const path = require('path');

const URL_ = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
const PREFIX = 'tc:';

async function upstash(cmd) {
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  if (!res.ok) throw new Error(`store ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(`store: ${body.error}`);
  return body.result;
}

// Memory fallback with expiries, saved to a file now and then.
const FILE = path.join(__dirname, '..', 'data', 'store.json');
const mem = new Map();
let dirty = false;
if (!URL_) {
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const [k, v] of Object.entries(saved)) mem.set(k, v);
  } catch { /* nothing saved yet */ }
  setInterval(() => {
    if (!dirty) return;
    dirty = false;
    const t = Date.now();
    const out = {};
    for (const [k, v] of mem) if (!v.exp || v.exp > t) out[k] = v;
    fs.writeFile(FILE, JSON.stringify(out), () => {});
  }, 5000).unref();
}

function memGet(k) {
  const v = mem.get(k);
  if (!v) return null;
  if (v.exp && v.exp <= Date.now()) { mem.delete(k); return null; }
  return v.val;
}

const store = {
  persistent: !!URL_,

  async get(key) {
    const k = PREFIX + key;
    if (!URL_) return memGet(k);
    const raw = await upstash(['GET', k]);
    return raw == null ? null : JSON.parse(raw);
  },

  async set(key, value, ttlSec) {
    const k = PREFIX + key;
    if (!URL_) {
      mem.set(k, { val: value, exp: ttlSec ? Date.now() + ttlSec * 1000 : 0 });
      dirty = true;
      return;
    }
    const cmd = ['SET', k, JSON.stringify(value)];
    if (ttlSec) cmd.push('EX', String(ttlSec));
    await upstash(cmd);
  },

  /** Sets only if the key is free; returns true when it was set. */
  async setNew(key, value, ttlSec) {
    const k = PREFIX + key;
    if (!URL_) {
      if (memGet(k) !== null) return false;
      await store.set(key, value, ttlSec);
      return true;
    }
    const cmd = ['SET', k, JSON.stringify(value), 'NX'];
    if (ttlSec) cmd.push('EX', String(ttlSec));
    return (await upstash(cmd)) === 'OK';
  },

  async del(key) {
    const k = PREFIX + key;
    if (!URL_) { mem.delete(k); dirty = true; return; }
    await upstash(['DEL', k]);
  },
};

module.exports = store;
