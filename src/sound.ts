// Pelin äänet Web Audiolla ilman äänitiedostoja: kaikki syntyy sävelistä ja kohinasta, kuten 90-luvun konsoleissa.
import type { Cue, CueId } from './cues.ts';

type Kit = { ctx: BaseAudioContext; out: AudioNode; noise: AudioBuffer; at: number };
export function makeNoise(ctx: BaseAudioContext): AudioBuffer {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function envelope(k: Kit, t: number, attack: number, dur: number, vol: number, hold = false) {
  const g = k.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); if (hold) g.gain.setValueAtTime(vol, t + dur * 0.8);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + 0.01));
  g.connect(k.out); return g;
}
/** Sävel, joka voi liukua taajuudesta toiseen. */
function tone(k: Kit, type: OscillatorType, from: number, to: number, dur: number, vol: number, delay = 0, attack = 0.003, hold = false) {
  const t = k.at + delay, o = k.ctx.createOscillator();
  o.type = type; o.frequency.setValueAtTime(from, t); if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  o.connect(envelope(k, t, attack, dur, vol, hold)); o.start(t); o.stop(t + dur + 0.02);
}
/** Suodatettu kohina. */
function hiss(k: Kit, type: BiquadFilterType, from: number, to: number, q: number, dur: number, vol: number, delay = 0, attack = 0.002) {
  const t = k.at + delay, s = k.ctx.createBufferSource(), f = k.ctx.createBiquadFilter();
  s.buffer = k.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); if (to !== from) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  s.connect(f); f.connect(envelope(k, t, attack, dur, vol)); s.start(t, Math.random()); s.stop(t + dur + 0.02);
}
/** Pilli: kaksi lähekkäistä säveltä, joita herne pätkii. */
function pea(k: Kit, dur: number, delay = 0) { for (let n = 0; n * 0.028 < dur; n++) { tone(k, 'square', 2350, 2300, 0.027, 0.05, delay + n * 0.028); tone(k, 'sine', 2780, 2740, 0.027, 0.09, delay + n * 0.028); } hiss(k, 'bandpass', 2600, 2600, 3, dur, 0.06, delay); }
/** Jäähyn pitkä pilli: korkeus ja voimakkuus aaltoilevat. */
function siren(k: Kit, dur: number) {
  const { ctx, at } = k, main = ctx.createGain(), wave = ctx.createGain(), trill = ctx.createGain();
  main.gain.setValueAtTime(0.0001, at); main.gain.linearRampToValueAtTime(1, at + 0.05); main.gain.setValueAtTime(1, at + dur * 0.82); main.gain.linearRampToValueAtTime(0.0001, at + dur);
  wave.gain.value = 0.62; trill.gain.value = 0.7; trill.connect(wave); wave.connect(main); main.connect(k.out);
  const lfo = (rate: number, depth: number, to: AudioParam) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = rate; g.gain.value = depth; o.connect(g); g.connect(to); o.start(at); o.stop(at + dur); };
  lfo(2.6, 0.36, wave.gain); lfo(34, 0.3, trill.gain);
  for (const [type, f, v] of [['square', 2320, 0.05], ['sine', 2760, 0.1]] as const) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; lfo(2.6, 170, o.frequency); lfo(5.3, 45, o.frequency); o.connect(g); g.connect(trill); o.start(at); o.stop(at + dur);
  }
  hiss({ ...k, out: main }, 'bandpass', 2600, 2600, 3, dur, 0.05);
}
const horn = (k: Kit, dur: number) => { for (const f of [185, 233, 277]) tone(k, 'sawtooth', f, f * 0.99, dur, 0.11, 0, 0.03, true); tone(k, 'square', 92, 92, dur, 0.09, 0, 0.03, true); };
const crowd = (k: Kit, from: number, to: number, dur: number, vol: number, attack: number) => { hiss(k, 'bandpass', from, to, 0.8, dur, vol, 0, attack); hiss(k, 'bandpass', from * 2.1, to * 1.9, 1.2, dur * 0.9, vol * 0.5, 0, attack); };

export const VOICES: Record<CueId, (k: Kit) => void> = {
  fire: (k) => { hiss(k, 'lowpass', 300, 2600, 0.7, 0.75, 0.75, 0, 0.12); hiss(k, 'bandpass', 1400, 250, 1.5, 0.7, 0.5, 0.1, 0.05); tone(k, 'sawtooth', 70, 130, 0.6, 0.16, 0, 0.1); },
  touch: (k) => { tone(k, 'triangle', 480, 300, 0.035, 0.3); hiss(k, 'bandpass', 1700, 1700, 2, 0.02, 0.2); },
  board: (k) => { tone(k, 'sine', 170, 70, 0.16, 0.8); hiss(k, 'lowpass', 900, 250, 0.7, 0.12, 0.6); },
  floor: (k) => { tone(k, 'triangle', 760, 520, 0.035, 0.3); },
  post: (k) => { for (const [f, v] of [[1180, 0.28], [1770, 0.18], [2930, 0.1]]) tone(k, 'sine', f, f * 0.995, 0.75, v); hiss(k, 'highpass', 3000, 3000, 1, 0.02, 0.4); },
  save: (k) => { tone(k, 'sine', 210, 80, 0.14, 0.8); hiss(k, 'lowpass', 1300, 300, 0.7, 0.12, 0.6); },
  block: (k) => { tone(k, 'sine', 260, 110, 0.1, 0.6); hiss(k, 'bandpass', 1100, 600, 0.9, 0.07, 0.5); },
  tackle: (k) => { tone(k, 'sine', 140, 48, 0.2, 0.9); hiss(k, 'lowpass', 700, 180, 0.7, 0.16, 0.6); },
  steal: (k) => { tone(k, 'square', 820, 560, 0.025, 0.12); tone(k, 'square', 980, 700, 0.025, 0.1, 0.045); hiss(k, 'bandpass', 2600, 2000, 1.5, 0.05, 0.25); },
  fall: (k) => { tone(k, 'sine', 110, 42, 0.24, 0.8, 0.05); hiss(k, 'lowpass', 500, 160, 0.7, 0.25, 0.5, 0.05); },
  birds: (k) => { for (let n = 0; n < 7; n++) { const f = 2500 + ((n * 37) % 11) * 110; tone(k, 'sine', f, f * 1.35, 0.06, 0.11, 0.3 + n * 0.15); tone(k, 'sine', f * 1.3, f * 0.95, 0.05, 0.09, 0.365 + n * 0.15); } },
  whistle: (k) => pea(k, 0.28),
  long: (k) => { pea(k, 0.22); pea(k, 0.6, 0.32); },
  card: (k) => siren(k, 2),
  horn: (k) => horn(k, 1.5),
  end: (k) => horn(k, 1.1),
  roar: (k) => { crowd(k, 520, 760, 3, 0.8, 0.25); for (let n = 0; n < 26; n++) hiss(k, 'bandpass', 1500 + Math.random() * 900, 1500, 1.4, 0.03, 0.16, 0.5 + n * 0.09 + Math.random() * 0.04); },
  groan: (k) => crowd(k, 420, 240, 1.6, 0.45, 0.2),
  ooh: (k) => crowd(k, 380, 620, 0.9, 0.4, 0.18),
  // Oma pieni kitarakuvio särösoundilla
  fanfare: (k) => { [[392, 0, 0.14], [392, 0.17, 0.14], [392, 0.34, 0.14], [523, 0.51, 0.5], [466, 1.05, 0.22], [523, 1.3, 0.22], [659, 1.55, 0.3], [784, 1.9, 1.3]].forEach(([f, t, d]) => { tone(k, 'sawtooth', f, f, d, 0.16, t); tone(k, 'square', f / 2, f / 2, d, 0.09, t); tone(k, 'sawtooth', f * 1.26, f * 1.26, d, 0.08, t); }); },
  riff: (k) => { [[110, 0], [110, 0.13], [165, 0.26], [147, 0.42], [110, 0.58], [196, 0.71], [220, 0.87]].forEach(([f, t], n) => { const d = n === 6 ? 0.6 : 0.14; tone(k, 'sawtooth', f, f, d, 0.2, t); tone(k, 'square', f * 1.5, f * 1.5, d, 0.1, t); tone(k, 'sawtooth', f * 2.01, f * 2, d, 0.08, t); }); },
  slide: (k) => { hiss(k, 'bandpass', 2200, 700, 2, 0.6, 0.4, 0, 0.05); tone(k, 'sine', 1500, 1900, 0.35, 0.05, 0.05, 0.05); },
  heap: (k) => { for (let n = 0; n < 4; n++) { tone(k, 'sine', 130 - n * 8, 45, 0.18, 0.6, n * 0.15); hiss(k, 'lowpass', 600, 180, 0.7, 0.14, 0.4, n * 0.15); } },
  mop: (k) => { tone(k, 'sine', 950, 1500, 0.11, 0.07, 0, 0.03); hiss(k, 'bandpass', 2300, 1700, 2, 0.16, 0.12, 0, 0.04); },
  slowmo: (k) => { tone(k, 'sine', 600, 90, 0.55, 0.22, 0, 0.02); hiss(k, 'lowpass', 1800, 200, 0.8, 0.5, 0.25, 0, 0.03); },
  click: (k) => tone(k, 'square', 660, 880, 0.04, 0.07),
};

export class Sound {
  private ctx: AudioContext | null = null; private master: GainNode | null = null; private hum: GainNode | null = null; private noise: AudioBuffer | null = null;
  private level = 0.5; private crowdAt = -1; private last = new Map<CueId, number>();
  /** volume 0-1, 0 = mykistetty. */
  set(volume: number) {
    this.level = volume;
    if (this.master) this.master.gain.setTargetAtTime(volume * volume, this.ctx!.currentTime, 0.02);
  }
  /** Selain sallii äänet vasta ensimmäisestä painalluksesta. */
  wake() {
    if (typeof AudioContext === 'undefined' || document.hidden) return;
    try {
      if (!this.ctx) this.build(new AudioContext());
      if (this.ctx!.state !== 'running') void this.ctx!.resume().catch(() => {});
    } catch { /* ei äänilaitetta: peli toimii äänettä */ }
  }
  sleep() { if (this.ctx?.state === 'running') void this.ctx.suspend().catch(() => {}); }
  private build(ctx: AudioContext) {
    const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -14; squash.ratio.value = 6; squash.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = this.level * this.level; this.master.connect(squash);
    this.noise = makeNoise(ctx); this.ctx = ctx;
    // Yleisön jatkuva kohina: matala mumina ja ylempi puheensorina, joka aaltoilee hitaasti
    this.hum = ctx.createGain(); this.hum.gain.value = 0; this.hum.connect(this.master);
    for (const [f, q, v, rate, wave] of [[330, 0.6, 0.5, 0.83, 0.13], [820, 0.9, 0.28, 1, 0.21]]) {
      const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
      s.buffer = this.noise; s.loop = true; s.playbackRate.value = rate; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = v;
      lfo.frequency.value = wave; depth.gain.value = v * 0.3; lfo.connect(depth); depth.connect(g.gain);
      s.connect(b); b.connect(g); g.connect(this.hum); s.start(); lfo.start();
    }
  }
  play({ id, vol, x }: Cue) {
    const { ctx, master, noise } = this;
    if (!ctx || !master || !noise || ctx.state !== 'running' || this.level <= 0) return;
    const at = ctx.currentTime;
    if (at - (this.last.get(id) ?? -1) < 0.05) return; // sama ääni ei kasaannu
    this.last.set(id, at);
    const g = ctx.createGain(), p = ctx.createStereoPanner();
    g.gain.value = vol; p.pan.value = Math.max(-1, Math.min(1, x)) * 0.6; g.connect(p); p.connect(master);
    VOICES[id]({ ctx, out: g, noise, at });
    setTimeout(() => p.disconnect(), 4000);
  }
  /** Yleisön voimakkuus 0-1. Nousee nopeasti, laskee hitaasti. */
  crowd(level: number) {
    if (!this.ctx || !this.hum || Math.abs(level - this.crowdAt) < 0.01) return;
    const up = level > this.crowdAt; this.crowdAt = level;
    this.hum.gain.setTargetAtTime(level * level * 0.9, this.ctx.currentTime, level === 0 ? 0.15 : up ? 0.25 : 1.1);
  }
}
