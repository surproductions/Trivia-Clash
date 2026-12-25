// Quick checks of the game rules shared with the iPhone app (MatchEngine.swift).
'use strict';
const assert = require('assert');
const { score, permutation, normalizeCode, newCode, sanitizeSettings } = require('../lib/engine');

// Scoring: 1,000 + up to 250 for speed + 50 per streak answer (max 200), doubled on the finale.
assert.deepStrictEqual(score(false, 9000, 3, 1), { base: 0, speed: 0, streakBonus: 0, total: 0 });
assert.strictEqual(score(true, 10_000, 0, 1).total, 1250);
assert.strictEqual(score(true, 5_000, 0, 1).speed, 125);
assert.strictEqual(score(true, 0, 9, 1).streakBonus, 200);
assert.strictEqual(score(true, 0, 2, 2).total, 2200);

// Every player sees all four answers, in an order that stays the same for them.
const p = permutation('abc', 'player-1');
assert.deepStrictEqual([...p].sort(), [0, 1, 2, 3]);
assert.deepStrictEqual(permutation('abc', 'player-1'), p);

// Room codes skip look-alike characters.
for (let i = 0; i < 200; i++) assert.match(newCode(), /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/);
assert.strictEqual(normalizeCode(' ab-c d e '), 'ABCDE');

// Settings are clamped to what the app offers.
const s = sanitizeSettings({ questionCount: 999, categories: ['nope', 'space'], difficulty: 'weird' }, 'ffa');
assert.ok([5, 10, 15, 20].includes(s.questionCount));
assert.deepStrictEqual(s.categories, ['space']);
assert.strictEqual(s.difficulty, 'mixed');

// Mixed leaves Expert out; Expert is opt-in.
assert.strictEqual(sanitizeSettings({ difficulty: 'expert' }, 'solo').difficulty, 'expert');
const { QuestionBank } = require('../lib/engine');
const real = new QuestionBank(require('../data/questions.json'));
assert.ok(real.count('space', 'expert') >= 60);
const mixed = real.pick(sanitizeSettings({ questionCount: 30 }, 'solo'), new Set(), 30);
assert.ok(mixed.every(q => q.d !== 'expert'));
console.log('engine: ok');
