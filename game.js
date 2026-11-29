import { SOUNDS } from './sounds.js';

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export const AVATARS = ['🐙','🦊','🐸','🐼','🦄','🐯','🐵','🐲','🦖','🐧','🦉','👾'];
const REVEAL_MS = Number(process.env.REVEAL_MS) || 4500;
const GRACE_MS = Number(process.env.GRACE_MS) || 120000;
const MAX_PLAYERS = 12;
const rooms = new Map();
let io;

const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clean = (s) => String(s ?? '').replace(/[<>]/g, '').trim().slice(0, 12);
const validPid = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 64;
const ack = (cb, o) => typeof cb === 'function' && cb(o);
const newCode = () => { for (;;) { let c = ''; for (let i = 0; i < 6; i++) c += ALPHA[Math.floor(Math.random() * ALPHA.length)]; if (!rooms.has(c)) return c; } };
const connected = (r) => [...r.players.values()].filter((p) => p.connected);

function snapshot(r) {
  const q = (r.phase === 'question' || r.phase === 'reveal') ? r.questions[r.round - 1] : null;
  return {
    code: r.code, phase: r.phase, hostId: r.hostId, settings: r.settings, round: r.round,
    total: r.questions.length || r.settings.rounds, serverNow: Date.now(),
    players: [...r.players.values()].map((p) => ({
      id: p.id, name: p.name, avatar: p.avatar, ready: p.ready, connected: p.connected,
      score: p.score, streak: p.streak, answered: r.answers.has(p.id),
    })),
    // correct index is only present in `reveal`, never during the question
    question: q ? { audio: q.audio, choices: q.choices, category: q.category, endsAt: r.endsAt } : undefined,
    reveal: r.phase === 'reveal' ? r.reveal : undefined,
  };
}
const broadcast = (r) => io.to(r.code).emit('room:state', snapshot(r));

function destroy(r) { clearTimeout(r.timer); for (const p of r.players.values()) clearTimeout(p.timeout); rooms.delete(r.code); }
function electHost(r) { const n = connected(r)[0] || [...r.players.values()][0]; if (n) r.hostId = n.id; }

function afterChange(r) {
  if (r.phase === 'question') {
    const c = connected(r);
    if (c.length && c.every((p) => r.answers.has(p.id))) return endQuestion(r);
  }
  broadcast(r);
}
function removePlayer(r, pid) {
  const p = r.players.get(pid); if (!p) return;
  clearTimeout(p.timeout); r.players.delete(pid); r.answers.delete(pid);
  if (r.players.size === 0) return destroy(r);
  if (r.hostId === pid) electHost(r);
  afterChange(r);
}

function startGame(r) {
  const n = Math.min(r.settings.rounds, SOUNDS.length);
  r.questions = shuffle(SOUNDS).slice(0, n).map((s) => {
    const others = SOUNDS.filter((x) => x.id !== s.id && x.answer !== s.answer);
    const pool = [...shuffle(others.filter((x) => x.category === s.category)), ...shuffle(others.filter((x) => x.category !== s.category))];
    const choices = shuffle([s.answer, ...pool.slice(0, 3).map((x) => x.answer)]);
    return { audio: s.audio, category: s.category, answer: s.answer, choices, correct: choices.indexOf(s.answer) };
  });
  r.round = 0; r.reveal = null;
  for (const p of r.players.values()) { p.score = 0; p.streak = 0; p.ready = false; }
  nextQuestion(r);
}
function nextQuestion(r) {
  r.round++; r.phase = 'question'; r.answers = new Map(); r.reveal = null;
  r.endsAt = Date.now() + r.settings.seconds * 1000 + 1500; // +1.5s grace for audio start
  clearTimeout(r.timer);
  r.timer = setTimeout(() => endQuestion(r), r.endsAt - Date.now());
  broadcast(r);
}
function endQuestion(r) {
  if (r.phase !== 'question') return;
  clearTimeout(r.timer);
  const q = r.questions[r.round - 1];
  const total = r.settings.seconds * 1000 + 1500;
  const results = {};
  for (const p of r.players.values()) {
    const a = r.answers.get(p.id); let pts = 0;
    if (a && a.choice === q.correct) {
      p.streak++;
      const rem = Math.max(0, Math.min(1, (r.endsAt - a.at) / total));
      const mult = Math.min(2, 1 + 0.25 * (p.streak - 1)); // combo multiplier, max x2
      pts = Math.round((100 + Math.round(100 * rem)) * mult); // 100 base + up to 100 speed bonus
    } else p.streak = 0;
    p.score += pts;
    results[p.id] = { choice: a ? a.choice : -1, points: pts, streak: p.streak };
  }
  r.phase = 'reveal'; r.reveal = { correct: q.correct, answer: q.answer, results };
  broadcast(r);
  r.timer = setTimeout(() => (r.round >= r.questions.length ? finish(r) : nextQuestion(r)), REVEAL_MS);
}
function finish(r) { r.phase = 'over'; r.reveal = null; broadcast(r); }

export function registerSockets(server) {
  io = server;
  io.on('connection', (socket) => {
    let ctx = { code: null, pid: null };
    const room = () => rooms.get(ctx.code);
    const me = () => room()?.players.get(ctx.pid);

    function bind(r, p) {
      if (ctx.code && ctx.code !== r.code) leave();
      clearTimeout(p.timeout); p.connected = true; p.socketId = socket.id;
      socket.join(r.code); ctx = { code: r.code, pid: p.id };
    }
    function leave() {
      const r = room(); const pid = ctx.pid; const code = ctx.code;
      ctx = { code: null, pid: null };
      if (!r) return;
      socket.leave(code); removePlayer(r, pid);
    }
    function addPlayer(r, d) {
      const p = { id: d.playerId, name: clean(d.name), avatar: AVATARS.includes(d.avatar) ? d.avatar : AVATARS[0],
        ready: false, connected: true, score: 0, streak: 0, socketId: null, timeout: null };
      r.players.set(p.id, p); bind(r, p); broadcast(r);
    }
    const host = () => { const r = room(); return r && r.hostId === ctx.pid ? r : null; };

    socket.on('room:create', (d, cb) => {
      d = d || {};
      if (!validPid(d.playerId)) return ack(cb, { ok: false, error: 'Bad player id' });
      if (!clean(d.name)) return ack(cb, { ok: false, error: 'Enter a name' });
      leave();
      const code = newCode();
      const r = { code, hostId: d.playerId, players: new Map(), settings: { rounds: 8, seconds: 15 }, phase: 'lobby',
        round: 0, questions: [], answers: new Map(), timer: null, endsAt: 0, reveal: null };
      rooms.set(code, r); addPlayer(r, d); ack(cb, { ok: true, code });
    });

    socket.on('room:join', (d, cb) => {
      d = d || {};
      const code = String(d.code || '').toUpperCase().trim();
      const r = rooms.get(code);
      if (!r) return ack(cb, { ok: false, error: 'Room not found' });
      if (!validPid(d.playerId)) return ack(cb, { ok: false, error: 'Bad player id' });
      const ex = r.players.get(d.playerId);
      if (ex) { bind(r, ex); broadcast(r); return ack(cb, { ok: true, code }); }
      if (r.phase !== 'lobby') return ack(cb, { ok: false, error: 'Game already started' });
      if (r.players.size >= MAX_PLAYERS) return ack(cb, { ok: false, error: 'Room is full (12 max)' });
      if (!clean(d.name)) return ack(cb, { ok: false, error: 'Enter a name' });
      leave(); addPlayer(r, d); ack(cb, { ok: true, code });
    });

    socket.on('room:rejoin', (d, cb) => {
      d = d || {};
      const r = rooms.get(String(d.code || '').toUpperCase());
      const p = r && validPid(d.playerId) && r.players.get(d.playerId);
      if (!p) return ack(cb, { ok: false });
      bind(r, p); broadcast(r); ack(cb, { ok: true, code: r.code });
    });

    socket.on('room:leave', (_d, cb) => { leave(); ack(cb, { ok: true }); });

    socket.on('room:ready', (d) => {
      const r = room(), p = me(); if (!r || !p || r.phase !== 'lobby') return;
      p.ready = !!(d && d.ready); broadcast(r);
    });

    socket.on('room:settings', (d) => {
      const r = host(); if (!r || r.phase !== 'lobby' || !d) return;
      const rounds = Math.round(Number(d.rounds)), seconds = Math.round(Number(d.seconds));
      if (rounds >= 3 && rounds <= 15) r.settings.rounds = rounds;
      if (seconds >= 8 && seconds <= 30) r.settings.seconds = seconds;
      broadcast(r);
    });

    socket.on('room:kick', (d) => {
      const r = host(); if (!r || !d || d.playerId === ctx.pid) return;
      const p = r.players.get(d.playerId); if (!p) return;
      if (p.socketId) { io.to(p.socketId).emit('room:kicked'); io.sockets?.sockets?.get?.(p.socketId)?.leave(r.code); }
      removePlayer(r, p.id);
    });

    socket.on('game:start', (_d, cb) => {
      const r = host(); if (!r || r.phase !== 'lobby') return ack(cb, { ok: false, error: 'Not allowed' });
      const c = connected(r);
      if (c.length < 2) return ack(cb, { ok: false, error: 'Need at least 2 players' });
      if (!c.every((p) => p.id === r.hostId || p.ready)) return ack(cb, { ok: false, error: 'Waiting for everyone to be ready' });
      startGame(r); ack(cb, { ok: true });
    });

    socket.on('game:again', () => {
      const r = host(); if (!r || r.phase !== 'over') return;
      r.phase = 'lobby'; r.round = 0; r.questions = []; r.answers = new Map();
      for (const p of r.players.values()) { p.ready = false; p.score = 0; p.streak = 0; }
      broadcast(r);
    });

    socket.on('game:answer', (d) => {
      const r = room(), p = me(); if (!r || !p || r.phase !== 'question' || !p.connected) return;
      const choice = d && Number.isInteger(d.choice) ? d.choice : -1;
      if (choice < 0 || choice > 3 || r.answers.has(p.id)) return; // one answer per round, validated server-side
      r.answers.set(p.id, { choice, at: Date.now() });
      afterChange(r);
    });

    socket.on('disconnect', () => {
      const r = room(), p = me();
      if (!r || !p || p.socketId !== socket.id) return; // ignore stale sockets replaced by a rejoin
      p.connected = false; p.ready = false;
      clearTimeout(p.timeout); p.timeout = setTimeout(() => removePlayer(r, p.id), GRACE_MS);
      if (r.hostId === p.id) electHost(r);
      afterChange(r);
    });
  });
}
