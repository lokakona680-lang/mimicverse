// Web Audio engine + original synthesized starter sound pack. No audio files needed.
// A segment: [type, freqStart, freqEnd, startSec, durSec, gain, vibratoHz?]. type 'noise' = filtered noise (freqs = lowpass sweep).
type Seg = [string, number, number, number, number, number, number?];
const R: Record<string, Seg[]> = {
  s01: [['sawtooth',500,900,0,.25,.25],['sawtooth',900,450,.25,.5,.25,6]],
  s02: [['sawtooth',420,160,0,.16,.35],['noise',2500,300,0,.1,.5],['sawtooth',420,150,.32,.16,.35],['noise',2500,300,.32,.1,.5]],
  s03: [['sawtooth',120,95,0,1.3,.3,5]],
  s04: [['sine',2200,3400,0,.12,.25],['sine',3400,2400,.14,.12,.25],['sine',2400,3600,.32,.12,.25],['sine',3600,2600,.46,.15,.25]],
  s05: [['square',700,350,0,.14,.18],['square',700,330,.2,.14,.18],['square',650,300,.4,.18,.18]],
  s06: [['square',200,200,0,.15,.15],['square',400,400,.17,.15,.15],['square',300,300,.34,.15,.15],['square',600,150,.51,.3,.15]],
  s07: [['sawtooth',75,50,0,1.5,.4,11],['noise',200,80,0,1.4,.4]],
  s08: [['sine',350,620,0,1.6,.3,6]],
  s09: [['sawtooth',320,260,0,.14,.22],['sawtooth',300,240,.2,.14,.22],['sawtooth',280,220,.4,.14,.22],['sawtooth',260,200,.6,.14,.22],['sawtooth',240,180,.8,.2,.22]],
  s10: [['sine',750,520,0,.5,.3,9],['sine',780,500,.65,.55,.3,9]],
  s11: [['sawtooth',900,1900,0,1,.25,12]],
  s12: [['square',988,988,0,.09,.15],['square',1319,1319,.09,.45,.15]],
  s13: [['noise',1800,60,0,1.3,.9],['sine',120,35,0,.8,.6]],
  s14: [['sine',600,1000,0,.6,.3],['sine',1000,600,.6,.6,.3],['sine',600,1000,1.2,.6,.3]],
  s15: [['noise',400,80,0,.09,.9],['noise',400,80,.25,.09,.9],['noise',400,80,.5,.09,.9]],
  s16: [0,.12,.24,.36,.6,.72,.84,.96].map((t): Seg => ['square',1400,1400,t,.09,.12]),
  correct: [['sine',660,660,0,.12,.25],['sine',990,990,.12,.25,.25]],
  wrong: [['sawtooth',200,120,0,.35,.25]],
};

let ctx: AudioContext | null = null, master: GainNode | null = null, noise: AudioBuffer | null = null;
let vol = 0.8, muted = false;
const apply = () => { if (master) master.gain.value = muted ? 0 : vol; };

/** Must be called from a user tap (iOS requirement). Safe to call repeatedly. */
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    ctx = new AC(); master = ctx.createGain(); master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    apply();
  }
  if (ctx.state !== 'running') void ctx.resume();
}
export const setVolume = (v: number) => { vol = v; apply(); };
export const setMuted = (m: boolean) => { muted = m; apply(); };

function run(segs: Seg[]) {
  if (!ctx || !master) return;
  const base = ctx.currentTime + 0.05;
  for (const [type, f0, f1, t, d, g, vib] of segs) {
    const st = base + t, en = st + d;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, st);
    env.gain.exponentialRampToValueAtTime(g, st + Math.min(0.02, d / 2));
    env.gain.exponentialRampToValueAtTime(0.0001, en);
    env.connect(master);
    let src: AudioScheduledSourceNode;
    if (type === 'noise') {
      const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(f0, st); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), en);
      s.connect(f); f.connect(env); src = s;
    } else {
      const o = ctx.createOscillator(); o.type = type as OscillatorType;
      o.frequency.setValueAtTime(f0, st); o.frequency.exponentialRampToValueAtTime(f1, en);
      if (vib) {
        const l = ctx.createOscillator(), lg = ctx.createGain();
        l.frequency.value = vib; lg.gain.value = f0 * 0.05; l.connect(lg); lg.connect(o.frequency); l.start(st); l.stop(en + 0.05);
      }
      o.connect(env); src = o;
    }
    src.start(st); src.stop(en + 0.05);
  }
}
/** ref examples: "synth:s01". Later: "file:/audio/x.mp3" handled via fetch + decodeAudioData + cache. */
export function playAudio(ref: string) {
  unlock();
  const id = ref.startsWith('synth:') ? ref.slice(6) : ref;
  if (R[id]) run(R[id]);
}
export const sfx = (name: 'correct' | 'wrong') => { unlock(); run(R[name]); };
