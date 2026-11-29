// Smoke test: drives the real game logic through a mock Socket.IO layer.
import { EventEmitter } from 'events';
import assert from 'assert';
import { registerSockets } from './game.js';

const chans = new Map(); const byId = new Map(); let onConn;
const io = { on: (_e, f) => (onConn = f), sockets: { sockets: byId },
  to(k) { return { emit: (ev, data) => { const set = chans.get(k) || (byId.get(k) ? new Set([byId.get(k)]) : []); for (const s of set) s.got[ev] = data; } }; } };
registerSockets(io);
let n = 0;
function client() {
  const s = new EventEmitter(); s.id = 'sock' + ++n; s.got = {};
  s.join = (c) => (chans.get(c) || chans.set(c, new Set()).get(c)).add(s);
  s.leave = (c) => chans.get(c)?.delete(s);
  byId.set(s.id, s); onConn(s);
  s.call = (ev, d) => new Promise((res) => s.emit(ev, d, res));
  return s;
}
const wait = async (f, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return; await new Promise((r) => setTimeout(r, 5)); } throw new Error('timeout'); };
const A = client(), B = client();
const a = { playerId: 'player-aaaaaaaa', name: 'Amy', avatar: '🦊' }, b = { playerId: 'player-bbbbbbbb', name: 'Bob', avatar: '🐸' };
const { code } = await A.call('room:create', a); assert.match(code, /^[A-Z2-9]{6}$/);
assert.equal((await B.call('room:join', { ...b, code: 'ZZZZZZ' })).ok, false);
assert.equal((await B.call('room:join', { ...b, code: code.toLowerCase() })).ok, true);
assert.equal((await A.call('game:start')).ok, false, 'must wait for ready');
B.emit('room:ready', { ready: true });
A.emit('room:settings', { rounds: 3, seconds: 10 });
assert.equal((await A.call('game:start')).ok, true);
for (let r = 1; r <= 3; r++) {
  await wait(() => A.got['room:state'].phase === 'question' && A.got['room:state'].round === r);
  const q = A.got['room:state'].question; assert.equal(q.choices.length, 4); assert.ok(!('correct' in q));
  A.emit('game:answer', { choice: 0 }); A.emit('game:answer', { choice: 1 }); // 2nd is ignored
  if (r === 2) { B.emit('disconnect'); const B2 = client(); B2.got = B.got; assert.equal((await B2.call('room:rejoin', { code, playerId: b.playerId })).ok, true); B2.emit('game:answer', { choice: 2 }); }
  else B.emit('game:answer', { choice: 2 });
  await wait(() => A.got['room:state'].phase === 'reveal' || A.got['room:state'].phase === 'over');
}
await wait(() => A.got['room:state'].phase === 'over');
const st = A.got['room:state'];
console.log('final', st.players.map((p) => `${p.name}:${p.score}`).join(' '));
assert.ok(st.players.every((p) => p.score >= 0));
A.emit('game:again'); assert.equal(A.got['room:state'].phase, 'lobby');
console.log('SMOKE TEST PASSED');
process.exit(0);
