'use strict';
// Server copy of the app's rules (ios/TriviaClash/Engine/MatchEngine.swift and
// Scoring.swift). Keep the two in step: same phases, deadlines, scoring,
// standings and per-player views. All times are milliseconds on the server's
// monotonic clock (now()).

const crypto = require('crypto');

const now = () => Math.round(performance.now());

const CATEGORIES = ['general', 'science', 'history', 'geography', 'sports', 'screen', 'music', 'games',
  'tech', 'food', 'arts', 'animals', 'space', 'mythology', 'popculture', 'math'];
const DIFFICULTY_FILTERS = ['mixed', 'easy', 'medium', 'hard', 'expert'];
const SOLO_LENGTHS = [10, 20, 30];
const PARTY_LENGTHS = [5, 10, 15, 20];
const MAX_PLAYERS = 12;

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return s;
}
function normalizeCode(input) {
  return String(input || '').toUpperCase().split('').filter(c => CODE_ALPHABET.includes(c)).join('').slice(0, 5);
}

class EngineError extends Error {
  constructor(code) { super(code); this.code = code; }
}

const MESSAGES = {
  not_host: 'Only the host can do that.',
  not_in_lobby: 'That can only be changed in the lobby.',
  room_full: 'This room is full (12 players).',
  match_in_progress: 'A match is already in progress in this room.',
  need_more_players: 'You need at least 2 players to start.',
  players_not_ready: 'Waiting for everyone to tap Ready.',
  team_empty: 'Every team needs at least one player.',
  team_full: 'That team is full. Try another or ask the host to balance.',
  invalid_team: "That team doesn't exist.",
  not_team_mode: 'Teams are only used in Team Battle.',
  not_member: "You're no longer in this room.",
  not_enough_questions: 'Not enough questions for those settings. Add categories or change difficulty.',
  invalid_choice: "That answer isn't valid.",
  not_allowed: "That action isn't available right now.",
};
const message = code => MESSAGES[code] || 'Something went wrong.';

// Online timing: like nearby play, since every player is a network hop away.
const TIMING = {
  answerWindowMs: 10_000,
  countdownMs: 3_000,
  revealMs: 7_000,
  soloRevealMs: 90_000,
  lateStartGraceMs: 1_500,
  deliveryLeadMs: 1_200,
  maxCompensationMs: 400,
  earlyToleranceMs: 250,
};

// Scoring (docs/SCORING.md)
function score(correct, remainingMs, streakBefore, multiplier) {
  if (!correct) return { base: 0, speed: 0, streakBonus: 0, total: 0 };
  const remaining = Math.min(Math.max(remainingMs, 0), 10_000);
  const speed = Math.floor((250 * remaining) / 10_000);
  const streak = Math.min(Math.max(streakBefore, 0), 4) * 50;
  const m = Math.min(Math.max(multiplier, 1), 2);
  return { base: 1000, speed, streakBonus: streak, total: (1000 + speed + streak) * m };
}

/** Display position i shows original option perm[i]; differs per player and round. */
function permutation(seed, playerId) {
  const h = crypto.createHash('sha256').update(seed + '|' + playerId).digest();
  const order = [0, 1, 2, 3];
  for (let i = 3; i > 0; i--) {
    const j = h[i] % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sanitizeSettings(raw, mode) {
  const s = raw || {};
  const allowed = mode === 'solo' ? SOLO_LENGTHS : PARTY_LENGTHS;
  const questionCount = allowed.includes(s.questionCount) ? s.questionCount : 10;
  const categories = Array.isArray(s.categories)
    ? [...new Set(s.categories.filter(c => CATEGORIES.includes(c)))].sort() : [];
  const difficulty = DIFFICULTY_FILTERS.includes(s.difficulty) ? s.difficulty : 'mixed';
  const teamCount = Math.min(Math.max(Number.isInteger(s.teamCount) ? s.teamCount : 2, 2), 4);
  return { questionCount, categories, difficulty, teamCount, finalDouble: !!s.finalDouble };
}

class QuestionBank {
  constructor(file) {
    this.questions = file.q;
    this.verifiedOn = file.verified_on;
    this.byCategory = {};
    for (const q of this.questions) (this.byCategory[q.c] ||= []).push(q);
  }
  /** Mixed leaves Expert out: those questions are opt-in (DifficultyFilter in the app). */
  matches(filter, d) { return filter === 'mixed' ? d !== 'expert' : filter === d; }
  count(cat, difficulty = 'mixed') {
    return (this.byCategory[cat] || []).filter(q => this.matches(difficulty, q.d)).length;
  }
  available(settings) {
    const cats = settings.categories.length ? settings.categories : CATEGORIES;
    return cats.reduce((n, c) => n + this.count(c, settings.difficulty), 0);
  }
  /** Unseen questions first, categories interleaved (QuestionBank.pick in the app). */
  pick(settings, seen, count) {
    const cats = settings.categories.length ? settings.categories : CATEGORIES;
    const fresh = [];
    const stale = [];
    for (const cat of shuffle(cats)) {
      const pool = (this.byCategory[cat] || []).filter(q => this.matches(settings.difficulty, q.d));
      fresh.push(shuffle(pool.filter(q => !seen.has(q.id))));
      stale.push(...pool.filter(q => seen.has(q.id)));
    }
    const result = [];
    let index = 0;
    while (result.length < count && fresh.some(l => index < l.length)) {
      for (const list of fresh) if (index < list.length && result.length < count) result.push(list[index]);
      index++;
    }
    if (result.length < count) result.push(...shuffle(stale).slice(0, count - result.length));
    return shuffle(result);
  }
}

class MatchEngine {
  constructor(mode, settings, bank, code) {
    this.roomId = crypto.randomUUID();
    this.code = code;
    this.mode = mode;
    this.settings = sanitizeSettings(settings, mode);
    this.bank = bank;
    this.timing = TIMING;
    this.phase = 'lobby';
    this.phaseEndsAt = null;
    this.hostId = null;
    this.players = [];
    this.rounds = [];
    this.currentRound = 0;
    this.matchNo = 0;
    this.version = 1;
    this.joinCounter = 0;
    this.seenByPlayer = new Map();
  }

  get activePlayers() { return this.players.filter(p => !p.left); }
  player(id) { return this.players.find(p => p.id === id); }
  bump() { this.version++; }

  join(id, name, avatar, seen = []) {
    const existing = this.player(id);
    if (existing) {
      existing.left = false;
      existing.connected = true;
      const set = this.seenByPlayer.get(id) || new Set();
      seen.forEach(s => set.add(s));
      this.seenByPlayer.set(id, set);
      if (!this.hostId) this.hostId = id;
      this.bump();
      return existing;
    }
    if (this.phase !== 'lobby') throw new EngineError('match_in_progress');
    if (this.activePlayers.length >= (this.mode === 'solo' ? 1 : MAX_PLAYERS)) throw new EngineError('room_full');
    this.joinCounter++;
    const p = {
      id, name: this.uniqueName(name, id), avatar, team: null, ready: this.players.length === 0,
      joinSeq: this.joinCounter, connected: true, left: false, score: 0, correct: 0, answered: 0,
      streak: 0, bestStreak: 0, correctMs: 0, fastestMs: null, lastPoints: 0, lastCorrect: null,
    };
    if (!this.hostId) { this.hostId = id; p.ready = true; }
    this.players.push(p);
    this.seenByPlayer.set(id, new Set(seen));
    if (this.mode === 'teams') this.fillTeams();
    this.bump();
    return p;
  }

  setConnected(id, connected) {
    const p = this.player(id);
    if (!p || p.connected === connected) return;
    p.connected = connected;
    this.bump();
  }

  leave(id, t) {
    const i = this.players.findIndex(p => p.id === id);
    if (i < 0) return;
    if (this.mode === 'solo') {
      this.phase = 'closed';
      this.phaseEndsAt = null;
    } else if (this.phase === 'lobby' || this.phase === 'finished') {
      this.players.splice(i, 1);
    } else {
      this.players[i].left = true;
      this.players[i].ready = false;
      if (this.phase === 'question' && this.allActiveAnswered()) this.closeRound(t);
    }
    if (this.hostId === id && this.mode !== 'solo') this.reassignHost();
    if (this.mode !== 'solo' && this.activePlayers.length === 0) {
      this.phase = 'closed';
      this.phaseEndsAt = null;
    }
    this.bump();
  }

  kick(requester, target) {
    this.requireHost(requester);
    if (this.phase !== 'lobby') throw new EngineError('not_in_lobby');
    if (target === requester) throw new EngineError('not_allowed');
    this.players = this.players.filter(p => p.id !== target);
    this.bump();
  }

  /** Server only: hands hosting to someone connected when the host has been away a while. */
  handOverFromAbsentHost() {
    const host = this.player(this.hostId);
    if (!host || host.connected) return false;
    const next = this.activePlayers.filter(p => p.connected).sort((a, b) => a.joinSeq - b.joinSeq)[0];
    if (!next) return false;
    this.hostId = next.id;
    next.ready = true;
    this.bump();
    return true;
  }

  reassignHost() {
    const candidates = this.activePlayers.slice()
      .sort((a, b) => (a.connected ? 0 : 1) - (b.connected ? 0 : 1) || a.joinSeq - b.joinSeq);
    this.hostId = candidates[0] ? candidates[0].id : null;
    if (!this.hostId) { this.phase = 'closed'; this.phaseEndsAt = null; }
  }

  uniqueName(name, id) {
    const taken = new Set(this.activePlayers.filter(p => p.id !== id).map(p => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    let n = 2;
    while (taken.has(`${name.slice(0, 13)} ${n}`.toLowerCase())) n++;
    return `${name.slice(0, 13)} ${n}`;
  }

  requireHost(id) { if (id !== this.hostId) throw new EngineError('not_host'); }

  setReady(id, ready) {
    if (this.phase !== 'lobby') throw new EngineError('not_in_lobby');
    const p = this.player(id);
    if (!p || p.left) throw new EngineError('not_member');
    p.ready = !!ready;
    this.bump();
  }

  updateSettings(requester, settings, newMode) {
    this.requireHost(requester);
    if (this.phase !== 'lobby') throw new EngineError('not_in_lobby');
    if (newMode && newMode !== 'solo' && this.mode !== 'solo' && ['ffa', 'teams'].includes(newMode)) this.mode = newMode;
    this.settings = sanitizeSettings(settings, this.mode);
    if (this.mode === 'teams') {
      for (const p of this.players) if ((p.team ?? 0) >= this.settings.teamCount) p.team = null;
      this.fillTeams();
    } else {
      for (const p of this.players) p.team = null;
    }
    this.bump();
  }

  setTeam(requester, target, team) {
    if (this.mode !== 'teams') throw new EngineError('not_team_mode');
    if (this.phase !== 'lobby') throw new EngineError('not_in_lobby');
    if (!Number.isInteger(team) || team < 0 || team >= this.settings.teamCount) throw new EngineError('invalid_team');
    if (target !== requester) this.requireHost(requester);
    const p = this.player(target);
    if (!p || p.left) throw new EngineError('not_member');
    if (requester !== this.hostId) {
      const cap = Math.ceil(this.activePlayers.length / this.settings.teamCount);
      const size = this.activePlayers.filter(x => x.team === team && x.id !== target).length;
      if (size >= cap) throw new EngineError('team_full');
    }
    p.team = team;
    this.bump();
  }

  shuffleTeams(requester) {
    this.requireHost(requester);
    if (this.mode !== 'teams' || this.phase !== 'lobby') throw new EngineError('not_in_lobby');
    shuffle(this.activePlayers.map(p => p.id)).forEach((id, n) => { this.player(id).team = n % this.settings.teamCount; });
    this.bump();
  }

  fillTeams() {
    for (const p of this.players) {
      if (p.left || p.team !== null) continue;
      const counts = new Array(this.settings.teamCount).fill(0);
      for (const a of this.activePlayers) if (a.team !== null && a.team < counts.length) counts[a.team]++;
      let smallest = 0;
      counts.forEach((c, i) => { if (c < counts[smallest]) smallest = i; });
      p.team = smallest;
    }
  }

  get startBlocker() {
    if (this.phase !== 'lobby') return 'not_in_lobby';
    if (this.mode === 'solo') return null;
    const active = this.activePlayers;
    if (active.length < 2) return 'need_more_players';
    if (active.some(p => p.id !== this.hostId && !p.ready && p.connected)) return 'players_not_ready';
    return null;
  }

  start(requester, t) {
    this.requireHost(requester);
    if (this.phase !== 'lobby') throw new EngineError('not_in_lobby');
    if (this.mode !== 'solo') {
      this.players = this.players.filter(p => p.id === this.hostId || p.connected);
      const blocker = this.startBlocker;
      if (blocker) throw new EngineError(blocker);
    }
    if (this.mode === 'teams') {
      this.fillTeams();
      const used = new Set(this.activePlayers.map(p => p.team).filter(x => x !== null));
      if (used.size < this.settings.teamCount) throw new EngineError('team_empty');
    }
    const seen = new Set();
    for (const p of this.activePlayers) for (const s of (this.seenByPlayer.get(p.id) || [])) seen.add(s);
    const questions = this.bank.pick(this.settings, seen, this.settings.questionCount);
    if (questions.length < 3) throw new EngineError('not_enough_questions');

    this.players = this.players.filter(p => !p.left);
    for (const p of this.players) this.resetScores(p);
    this.matchNo++;
    this.rounds = questions.map((q, n) => ({
      no: n + 1, question: q, seed: crypto.randomBytes(8).toString('hex'),
      multiplier: this.settings.finalDouble && n === questions.length - 1 ? 2 : 1,
      opensAt: null, closesAt: null, closedAt: null, answers: new Map(),
    }));
    for (const p of this.activePlayers) {
      const set = this.seenByPlayer.get(p.id) || new Set();
      questions.forEach(q => set.add(q.id));
      this.seenByPlayer.set(p.id, set);
    }
    this.currentRound = 0;
    this.phase = 'countdown';
    this.phaseEndsAt = t + this.timing.countdownMs;
    this.bump();
  }

  resetScores(p) {
    Object.assign(p, { score: 0, correct: 0, answered: 0, streak: 0, bestStreak: 0, correctMs: 0,
      fastestMs: null, lastPoints: 0, lastCorrect: null });
  }

  tick(t) {
    let changed = false;
    let guard = 0;
    while (this.phaseEndsAt !== null && this.phaseEndsAt <= t && guard < 6) {
      guard++;
      changed = true;
      const ends = this.phaseEndsAt;
      const startAt = t - ends < this.timing.lateStartGraceMs ? ends : t;
      if (this.phase === 'countdown') this.openRound(1, startAt);
      else if (this.phase === 'question') this.closeRound(ends);
      else if (this.phase === 'reveal') {
        if (this.currentRound >= this.rounds.length) { this.phase = 'finished'; this.phaseEndsAt = null; }
        else this.openRound(this.currentRound + 1, startAt);
      } else this.phaseEndsAt = null;
    }
    if (changed) this.bump();
    return changed;
  }

  openRound(no, time) {
    const r = this.rounds[no - 1];
    const reveal = time + this.timing.deliveryLeadMs;
    r.opensAt = reveal;
    r.closesAt = reveal + this.timing.answerWindowMs;
    this.currentRound = no;
    this.phase = 'question';
    this.phaseEndsAt = reveal + this.timing.answerWindowMs + this.timing.maxCompensationMs;
  }

  allActiveAnswered() {
    if (this.currentRound <= 0) return false;
    const answers = this.rounds[this.currentRound - 1].answers;
    const active = this.activePlayers;
    return active.length > 0 && active.every(p => answers.has(p.id));
  }

  closeRound(time) {
    const r = this.rounds[this.currentRound - 1];
    if (!r || r.closedAt !== null) return;
    r.closedAt = time;
    for (const p of this.players) {
      const a = r.answers.get(p.id);
      if (a) {
        p.score += a.score.total;
        p.answered++;
        p.lastPoints = a.score.total;
        p.lastCorrect = a.correct;
        if (a.correct) {
          p.correct++;
          p.streak++;
          p.bestStreak = Math.max(p.bestStreak, p.streak);
          p.correctMs += a.responseMs;
          p.fastestMs = Math.min(p.fastestMs ?? a.responseMs, a.responseMs);
        } else p.streak = 0;
      } else {
        p.streak = 0;
        p.lastPoints = 0;
        p.lastCorrect = null;
      }
    }
    this.phase = 'reveal';
    this.phaseEndsAt = time + (this.mode === 'solo' ? this.timing.soloRevealMs : this.timing.revealMs);
  }

  /**
   * Every player is remote, so each reports the reaction time measured on their
   * own device. It is trusted only within `compensationMs` (their measured round
   * trip, capped at 400 ms) of the time worked out from when the answer arrived.
   */
  submit(playerId, roundNo, choice, t, reportedElapsedMs, compensationMs) {
    if (!Number.isInteger(choice) || choice < 0 || choice > 3) throw new EngineError('invalid_choice');
    const p = this.player(playerId);
    if (!p || p.left) throw new EngineError('not_member');
    const r = this.rounds[roundNo - 1];
    if (!r || r.opensAt === null) return { status: 'not_active', choice: null };
    const existing = r.answers.get(playerId);
    if (existing) return { status: 'already_answered', choice: existing.shownChoice };
    const compensation = Math.min(Math.max(compensationMs, 0), this.timing.maxCompensationMs);
    if (this.phase !== 'question' || this.currentRound !== roundNo || r.closedAt !== null || t >= r.closesAt + compensation) {
      this.tick(t);
      return { status: 'too_late', choice: null };
    }
    if (t < r.opensAt - this.timing.earlyToleranceMs) return { status: 'not_active', choice: null };
    const arrivalElapsed = Math.max(0, t - r.opensAt);
    const reported = Math.max(0, Number(reportedElapsedMs) || 0);
    const elapsed = Math.min(arrivalElapsed, Math.max(reported, arrivalElapsed - compensation, 0));
    if (elapsed >= this.timing.answerWindowMs) {
      this.tick(t);
      return { status: 'too_late', choice: null };
    }
    const original = permutation(r.seed, playerId)[choice];
    const correct = original === r.question.a;
    const remaining = this.timing.answerWindowMs - elapsed;
    const breakdown = score(correct, remaining, p.streak, r.multiplier);
    r.answers.set(playerId, { choice: original, shownChoice: choice, correct, score: breakdown,
      responseMs: this.timing.answerWindowMs - remaining });
    if (this.allActiveAnswered()) this.closeRound(t);
    this.bump();
    return { status: 'accepted', choice };
  }

  skipReveal(requester, t) {
    if (this.mode !== 'solo' || requester !== this.hostId) throw new EngineError('not_allowed');
    if (this.phase !== 'reveal') return;
    this.phaseEndsAt = t;
    this.tick(t);
  }

  rematch(requester) {
    this.requireHost(requester);
    if (this.phase !== 'finished') throw new EngineError('not_allowed');
    this.players = this.players.filter(p => !p.left);
    for (const p of this.players) { p.ready = p.id === this.hostId; this.resetScores(p); }
    this.rounds = [];
    this.currentRound = 0;
    this.phase = 'lobby';
    this.phaseEndsAt = null;
    this.bump();
  }

  close() {
    this.phase = 'closed';
    this.phaseEndsAt = null;
    this.bump();
  }

  standings(includeLeft) {
    const list = this.players.filter(p => includeLeft || !p.left).slice().sort((a, b) =>
      b.score - a.score || b.correct - a.correct || a.correctMs - b.correctMs || a.joinSeq - b.joinSeq);
    const out = [];
    list.forEach((p, n) => {
      const prev = out[out.length - 1];
      const tie = prev && prev.p.score === p.score && prev.p.correct === p.correct && prev.p.correctMs === p.correctMs;
      out.push({ p, rank: tie ? prev.rank : n + 1 });
    });
    return out;
  }

  teamStandings(includeLeft) {
    const teams = [];
    for (let t = 0; t < this.settings.teamCount; t++) {
      const members = this.players.filter(p => p.team === t && (includeLeft || !p.left));
      const total = members.reduce((n, p) => n + p.score, 0);
      const correct = members.reduce((n, p) => n + p.correct, 0);
      const avg = members.length ? Math.round(total / members.length) : 0;
      teams.push({ index: t, size: members.length, score: avg, total, correct, rank: 0 });
    }
    teams.sort((a, b) => b.score - a.score || b.correct - a.correct || a.index - b.index);
    teams.forEach((team, n) => {
      const prev = teams[n - 1];
      team.rank = prev && prev.score === team.score && prev.correct === team.correct ? prev.rank : n + 1;
    });
    return teams;
  }

  /** What one player may see. Same shape as PlayerView in the app (Models.swift). */
  view(playerId, t) {
    const round = this.currentRound > 0 ? this.rounds[this.currentRound - 1] : null;
    const lobbyLike = this.phase === 'lobby';
    const members = this.standings(!lobbyLike).map(({ p, rank }) => ({
      id: p.id, name: p.name, avatar: p.avatar, team: p.team, ready: p.ready, host: p.id === this.hostId,
      connected: p.connected, left: p.left, score: p.score, correct: p.correct, answered: p.answered,
      streak: p.streak, bestStreak: p.bestStreak, fastestMs: p.fastestMs,
      avgMs: p.correct > 0 ? Math.floor(p.correctMs / p.correct) : null,
      lastPoints: p.lastPoints, lastCorrect: p.lastCorrect, rank,
      lockedIn: this.phase === 'question' && !!round && round.answers.has(p.id),
    }));
    let roundView = null;
    let reveal = null;
    if (round && round.opensAt !== null && ['question', 'reveal', 'finished'].includes(this.phase)) {
      const perm = permutation(round.seed, playerId);
      const mine = round.answers.get(playerId);
      const q = round.question;
      roundView = {
        no: round.no, qid: q.id, total: this.rounds.length, category: q.c, difficulty: q.d, prompt: q.p,
        options: perm.map(i => q.o[i]), opensAt: round.opensAt, closesAt: round.closesAt,
        multiplier: round.multiplier, answeredCount: round.answers.size,
        myChoice: mine ? mine.shownChoice : null, closed: round.closedAt !== null,
      };
      if (round.closedAt !== null) {
        const answers = [...round.answers.values()];
        reveal = {
          correctChoice: Math.max(0, perm.indexOf(q.a)), explanation: q.e, source: q.s,
          my: mine ? { correct: mine.correct, points: mine.score.total, base: mine.score.base, speed: mine.score.speed,
            streakBonus: mine.score.streakBonus, responseMs: mine.responseMs } : null,
          distribution: perm.map(orig => answers.filter(a => a.choice === orig).length),
        };
      }
    }
    return {
      serverNow: t, version: this.version, me: playerId,
      room: {
        id: this.roomId, code: this.code, mode: this.mode, status: this.phase, hostId: this.hostId,
        questionCount: this.settings.questionCount, totalRounds: this.rounds.length,
        categories: this.settings.categories, difficulty: this.settings.difficulty,
        teamCount: this.settings.teamCount, finalDouble: this.settings.finalDouble, matchNo: this.matchNo,
        currentRound: this.currentRound, phaseEndsAt: this.phaseEndsAt, maxPlayers: MAX_PLAYERS,
      },
      members,
      teams: this.mode === 'teams' ? this.teamStandings(!lobbyLike) : null,
      round: roundView,
      reveal,
    };
  }
}

module.exports = {
  MatchEngine, QuestionBank, EngineError, message, now, newCode, normalizeCode, sanitizeSettings,
  CATEGORIES, permutation, score,
};
