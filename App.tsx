import { useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { socket, call } from './socket';
import type { RoomState } from './types';
import { unlock, playAudio, sfx, setVolume, setMuted } from './audio';

const AVATARS = ['🐙','🦊','🐸','🐼','🦄','🐯','🐵','🐲','🦖','🐧','🦉','👾'];
const pid = (() => {
  let v = localStorage.getItem('mv_pid');
  if (!v) { v = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)) + '-mv'; localStorage.setItem('mv_pid', v); }
  return v;
})();

export default function App() {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [online, setOnline] = useState(false);
  const [toast, setToast] = useState('');
  const [muted, setM] = useState(false);
  const [vol, setV] = useState(0.8);
  const offset = useRef(0);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2500); };

  useEffect(() => {
    const onState = (s: RoomState) => { offset.current = s.serverNow - Date.now(); setRoom(s); localStorage.setItem('mv_room', s.code); };
    const onConnect = () => {
      setOnline(true);
      const code = localStorage.getItem('mv_room');
      if (code) call('room:rejoin', { code, playerId: pid }).then((r) => { if (!r?.ok) { localStorage.removeItem('mv_room'); setRoom(null); } });
    };
    const onKicked = () => { localStorage.removeItem('mv_room'); setRoom(null); flash('You were removed from the room'); };
    socket.on('room:state', onState); socket.on('connect', onConnect); socket.on('disconnect', () => setOnline(false)); socket.on('room:kicked', onKicked);
    const u = () => unlock(); window.addEventListener('pointerdown', u);
    socket.connect();
    return () => { socket.off('room:state', onState); socket.off('connect', onConnect); socket.off('room:kicked', onKicked); window.removeEventListener('pointerdown', u); };
  }, []);

  const leave = async () => { await call('room:leave'); localStorage.removeItem('mv_room'); setRoom(null); };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col gap-4 p-4 pb-10" style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}>
      <header className="flex items-center justify-between">
        <h1 className="neon text-2xl font-black tracking-widest">MIMICVERSE</h1>
        <div className="flex items-center gap-2 text-sm">
          <span className={`h-2.5 w-2.5 rounded-full ${online ? 'bg-emerald-400' : 'animate-pulse bg-rose-500'}`} />
          <button className="text-2xl" onClick={() => { setMuted(!muted); setM(!muted); }}>{muted ? '🔇' : '🔊'}</button>
          <input type="range" min="0" max="1" step="0.05" value={vol} className="w-16" onChange={(e) => { setV(+e.target.value); setVolume(+e.target.value); }} />
        </div>
      </header>
      {!online && <div className="card text-center text-sm">Connecting to server… (free servers can take ~30s to wake up)</div>}
      {!room && <Home online={online} flash={flash} />}
      {room?.phase === 'lobby' && <Lobby room={room} leave={leave} flash={flash} />}
      {(room?.phase === 'question' || room?.phase === 'reveal') && <Game room={room} offset={offset} />}
      {room?.phase === 'over' && <Over room={room} leave={leave} />}
      {toast && <div className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-black/80 px-5 py-3 text-sm">{toast}</div>}
    </div>
  );
}

function Home({ online, flash }: { online: boolean; flash: (m: string) => void }) {
  const [name, setName] = useState(localStorage.getItem('mv_name') || '');
  const [av, setAv] = useState(localStorage.getItem('mv_av') || AVATARS[0]);
  const [code, setCode] = useState((new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, 6));
  const [busy, setBusy] = useState(false);
  const go = async (ev: 'room:create' | 'room:join') => {
    if (!name.trim()) return flash('Enter your name first');
    if (ev === 'room:join' && code.length !== 6) return flash('Room code is 6 characters');
    unlock(); setBusy(true);
    localStorage.setItem('mv_name', name.trim()); localStorage.setItem('mv_av', av);
    const r = await call(ev, { playerId: pid, name: name.trim(), avatar: av, code });
    setBusy(false);
    if (!r?.ok) flash(r?.error || 'Something went wrong');
    else history.replaceState(null, '', location.pathname);
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="text-center text-white/80">Hear the sound. Guess it first. Win the room. 🎧</p>
      <div className="card flex flex-col gap-3">
        <label className="text-sm text-white/70">Your name</label>
        <input value={name} maxLength={12} onChange={(e) => setName(e.target.value)} placeholder="Name" className="rounded-xl bg-black/30 p-3 text-lg outline-none" />
        <div className="grid grid-cols-6 gap-2">
          {AVATARS.map((a) => <button key={a} onClick={() => setAv(a)} className={`rounded-xl p-2 text-2xl ${av === a ? 'bg-fuchsia-500 scale-110' : 'bg-white/10'}`}>{a}</button>)}
        </div>
      </div>
      <button disabled={!online || busy} onClick={() => go('room:create')} className="btn bg-gradient-to-r from-fuchsia-500 to-violet-500">🎉 Create room</button>
      <div className="card flex gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} placeholder="CODE" className="w-full rounded-xl bg-black/30 p-3 text-center text-xl font-bold tracking-[0.4em] outline-none" />
        <button disabled={!online || busy} onClick={() => go('room:join')} className="btn bg-emerald-500 !px-6">Join</button>
      </div>
    </div>
  );
}

function Lobby({ room, leave, flash }: { room: RoomState; leave: () => void; flash: (m: string) => void }) {
  const isHost = room.hostId === pid;
  const me = room.players.find((p) => p.id === pid);
  const link = `${location.origin}/?room=${room.code}`;
  const invite = async () => {
    try { if (navigator.share) await navigator.share({ title: 'MIMICVERSE', text: `Join my room ${room.code}`, url: link }); else { await navigator.clipboard.writeText(link); flash('Invite link copied'); } } catch { /* cancelled */ }
  };
  const start = async () => { const r = await call('game:start'); if (!r?.ok) flash(r?.error || 'Cannot start'); };
  const setS = (k: 'rounds' | 'seconds', v: number) => socket.emit('room:settings', { ...room.settings, [k]: v });
  const Opt = ({ k, vals, label }: { k: 'rounds' | 'seconds'; vals: number[]; label: string }) => (
    <div><div className="mb-1 text-xs text-white/70">{label}</div>
      <div className="flex gap-2">{vals.map((v) => <button key={v} disabled={!isHost} onClick={() => setS(k, v)} className={`flex-1 rounded-xl py-2 font-bold ${room.settings[k] === v ? 'bg-fuchsia-500' : 'bg-white/10'}`}>{v}</button>)}</div></div>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="card text-center">
        <div className="text-xs text-white/70">ROOM CODE</div>
        <div className="neon text-5xl font-black tracking-[0.25em]">{room.code}</div>
        <button onClick={invite} className="mt-2 rounded-full bg-white/15 px-4 py-2 text-sm">📨 Invite friends</button>
      </div>
      <div className="card flex flex-col gap-2">
        <div className="text-sm text-white/70">Players {room.players.length}/12</div>
        {room.players.map((p) => (
          <div key={p.id} className="flex items-center gap-3 rounded-2xl bg-black/20 p-2">
            <span className="text-3xl">{p.avatar}</span>
            <div className="flex-1 font-bold">{p.name}{p.id === pid && ' (you)'}{p.id === room.hostId && ' 👑'}
              {!p.connected && <span className="ml-1 text-xs text-amber-300">reconnecting…</span>}</div>
            <span className={`text-sm ${p.ready || p.id === room.hostId ? 'text-emerald-300' : 'text-white/40'}`}>{p.id === room.hostId ? 'Host' : p.ready ? 'Ready ✓' : 'Not ready'}</span>
            {isHost && p.id !== pid && <button onClick={() => socket.emit('room:kick', { playerId: p.id })} className="text-rose-300">✕</button>}
          </div>
        ))}
      </div>
      <div className="card flex flex-col gap-3">
        <Opt k="rounds" vals={[5, 8, 10, 15]} label="Rounds" />
        <Opt k="seconds" vals={[10, 15, 20]} label="Seconds per round" />
        {!isHost && <div className="text-center text-xs text-white/60">Only the host can change settings</div>}
      </div>
      {isHost
        ? <button onClick={start} className="btn bg-gradient-to-r from-emerald-500 to-cyan-500">▶ Start game</button>
        : <button onClick={() => socket.emit('room:ready', { ready: !me?.ready })} className={`btn ${me?.ready ? 'bg-white/20' : 'bg-emerald-500'}`}>{me?.ready ? 'Not ready' : "I'm ready!"}</button>}
      <button onClick={leave} className="text-sm text-white/60">Leave room</button>
    </div>
  );
}

function useCountdown(endsAt: number, offset: MutableRefObject<number>) {
  const [t, setT] = useState(0);
  useEffect(() => { const f = () => setT(Math.max(0, endsAt - (Date.now() + offset.current))); f(); const i = setInterval(f, 100); return () => clearInterval(i); }, [endsAt]);
  return t;
}

function Game({ room, offset }: { room: RoomState; offset: MutableRefObject<number> }) {
  const q = room.question!;
  const me = room.players.find((p) => p.id === pid);
  const [picked, setPicked] = useState<number | null>(null);
  const left = useCountdown(q.endsAt, offset);
  const key = `${room.code}-${room.round}`;
  const isQ = room.phase === 'question';
  const mine = room.reveal?.results[pid];
  useEffect(() => { setPicked(null); }, [key]);
  useEffect(() => { if (!isQ) return; const t = setTimeout(() => playAudio(q.audio), 350); return () => clearTimeout(t); }, [key, isQ]);
  useEffect(() => { if (room.phase === 'reveal' && mine) sfx(mine.points > 0 ? 'correct' : 'wrong'); }, [room.phase, key]);
  const total = room.settings.seconds * 1000 + 1500;
  const answer = (i: number) => { if (picked !== null || me?.answered) return; setPicked(i); socket.emit('game:answer', { choice: i }); };
  const board = [...room.players].sort((a, b) => b.score - a.score);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between text-sm"><span>Round {room.round}/{room.total}</span><span className="rounded-full bg-white/15 px-3 py-1">{q.category}</span>
        {(mine?.streak ?? me?.streak ?? 0) > 1 && <span>🔥 x{mine?.streak ?? me?.streak}</span>}</div>
      <div className="h-3 overflow-hidden rounded-full bg-white/15"><div className="h-full bg-gradient-to-r from-fuchsia-500 to-amber-400" style={{ width: `${isQ ? (left / total) * 100 : 0}%` }} /></div>
      <button onClick={() => playAudio(q.audio)} className="card flex flex-col items-center gap-1 py-8 active:scale-95">
        <span className={`text-6xl ${isQ ? 'animate-bounce' : ''}`}>🎧</span><span className="text-sm text-white/70">Tap to replay the sound</span></button>
      <div className="grid grid-cols-2 gap-3">
        {q.choices.map((c, i) => {
          let cls = 'bg-white/10 border-white/20';
          const rv = room.reveal;
          if (rv) { if (i === rv.correct) cls = 'bg-emerald-500/80 border-emerald-300'; else if (rv.results[pid]?.choice === i) cls = 'bg-rose-500/80 border-rose-300'; else cls += ' opacity-40'; }
          else if (picked === i) cls = 'bg-fuchsia-500/70 border-fuchsia-300';
          return <button key={i} disabled={!isQ || picked !== null || !!me?.answered} onClick={() => answer(i)} className={`min-h-[76px] rounded-2xl border-2 p-3 text-lg font-extrabold transition active:scale-95 ${cls}`}>{c}</button>;
        })}
      </div>
      {!isQ && <div className="text-center text-lg font-bold">{mine && mine.points > 0 ? `+${mine.points} points! 🎉` : mine?.choice === -1 ? "Time's up! ⏰" : 'Not this time 😅'}</div>}
      {isQ && (picked !== null || me?.answered) && <div className="text-center text-white/70">Locked in! Waiting for others…</div>}
      <div className="card flex flex-col gap-1">
        {board.map((p) => (
          <div key={p.id} className="flex items-center gap-2 text-sm">
            <span className="text-xl">{p.avatar}</span><span className="flex-1">{p.name}{!p.connected && ' 📴'}</span>
            {isQ && p.answered && <span className="text-emerald-300">✓</span>}
            {room.reveal?.results[p.id]?.points ? <span className="text-emerald-300">+{room.reveal.results[p.id].points}</span> : null}
            <span className="w-14 text-right font-bold">{p.score}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Over({ room, leave }: { room: RoomState; leave: () => void }) {
  const board = [...room.players].sort((a, b) => b.score - a.score);
  const medals = ['🥇', '🥈', '🥉'];
  return (
    <div className="flex flex-col gap-4">
      <h2 className="neon text-center text-3xl font-black">Final results</h2>
      <div className="card flex flex-col gap-2">
        {board.map((p, i) => (
          <div key={p.id} className={`flex items-center gap-3 rounded-2xl p-3 ${i === 0 ? 'bg-amber-400/30' : 'bg-black/20'}`}>
            <span className="w-8 text-2xl">{medals[i] ?? i + 1}</span><span className="text-3xl">{p.avatar}</span>
            <span className="flex-1 font-bold">{p.name}{p.id === pid && ' (you)'}</span><span className="text-xl font-black">{p.score}</span>
          </div>
        ))}
      </div>
      {room.hostId === pid
        ? <button onClick={() => socket.emit('game:again')} className="btn bg-gradient-to-r from-fuchsia-500 to-violet-500">🔁 Play again</button>
        : <div className="text-center text-white/70">Waiting for the host to play again…</div>}
      <button onClick={leave} className="text-sm text-white/60">Leave room</button>
    </div>
  );
}
