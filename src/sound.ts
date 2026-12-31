// Soittaa pelin äänet: aitoja äänityksiä, joita sekoitetaan ryhmittäin ja joihin lisätään hallin kaiku.
import { CLIPS, Deck, LOOPS, defaultMix, type ClipId, type GroupId, type LoopId, type Mix } from './clips.ts';
import type { Cue, CueId } from './cues.ts';

/** Kuinka paljon ryhmästä menee hallin kaikuun. Yleisön ja torven äänityksissä kaiku on jo mukana. */
const ECHO: Partial<Record<GroupId, number>> = { ball: 0.3, body: 0.25, ref: 0.35, party: 0.12 };
/** Sävelkorkeuden satunnainen vaihtelu, jotta sama versio ei kuulosta aina samalta. */
const WOBBLE: Partial<Record<GroupId, number>> = { ball: 0.05, body: 0.06, ref: 0.012, crowd: 0.03 };
/** Näytteet, jotka asetusten Kokeile-napista kuulee: ääni ja viive. Yleisöltä ja tuomarilta kuulee joka painalluksella eri tilanteen. */
const SAMPLES: Record<GroupId, [CueId, number][][]> = {
  ball: [[['pass', 0], ['touch', 0.45], ['wrist', 1], ['slap', 1.7], ['board', 2.1]], [['lift', 0], ['floor', 0.5], ['slap', 1.1], ['post', 1.35]]],
  body: [[['squeak', 0], ['tackle', 0.4], ['fall', 0.8]], [['crash', 0], ['save', 1.3]]],
  ref: [[['start', 0]], [['out', 0]], [['foul', 0]], [['card', 0]], [['goal', 0]], [['period', 0]], [['final', 0]]],
  crowd: [[['cheer', 0]], [['boo', 0]], [['ooh', 0]], [['clap', 0]], [['groan', 0]], [['chant', 0]]],
  hall: [[]], horn: [[['horn', 0]], [['buzzer', 0]]], party: [[['riff', 0]], [['slide', 0], ['heap', 0.7]]], menu: [[['click', 0]]],
};
/** Lyhyt halli: hiipuva kohina, josta korkeat äänet katoavat ensin. */
function hall(ctx: BaseAudioContext): AudioBuffer {
  const n = Math.round(ctx.sampleRate * 1.3), b = ctx.createBuffer(2, n, ctx.sampleRate), skip = Math.round(ctx.sampleRate * 0.012);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let low = 0;
    for (let i = skip; i < n; i++) { const t = i / n; low += (Math.random() * 2 - 1 - low) * (0.75 - 0.6 * t); d[i] = low * Math.exp(-6.2 * t); }
  }
  return b;
}
type Voice = { s: AudioBufferSourceNode; g: GainNode; group: GroupId };

export class Sound {
  private ctx: AudioContext | null = null; private master: GainNode | null = null; private groups = new Map<GroupId, GainNode>();
  private clips = new Map<string, AudioBuffer>(); private loading = false; private tried = -Infinity; private deck = new Deck(); private voices = new Set<Voice>();
  private beds: Partial<Record<LoopId, GainNode>> = {};
  private level = 0.5; private mix: Mix = defaultMix(); private crowdAt = -1; private last = new Map<ClipId, number>(); private reacted = -9; private demoUntil = -1; private turn = new Map<GroupId, number>();
  /** volume 0-1, 0 = mykistetty. mix = ryhmien voimakkuudet prosentteina. */
  set(volume: number, mix: Mix) {
    this.level = volume; this.mix = { ...mix };
    if (!this.ctx) return;
    this.master!.gain.setTargetAtTime(volume * volume, this.ctx.currentTime, 0.02);
    for (const [id, g] of this.groups) g.gain.setTargetAtTime(this.share(id), this.ctx.currentTime, 0.02);
  }
  private share(id: GroupId) { return (this.mix[id] / 100) ** 1.6; }
  /** Selain sallii äänet vasta ensimmäisestä painalluksesta. */
  wake() {
    if (typeof AudioContext === 'undefined' || document.hidden) return;
    try {
      if (!this.ctx) this.build(new AudioContext());
      if (this.ctx!.state !== 'running') void this.ctx!.resume().catch(() => {});
      void this.load();
    } catch { /* ei äänilaitetta: peli toimii äänettä */ }
  }
  sleep() { if (this.ctx?.state === 'running') void this.ctx.suspend().catch(() => {}); }
  private build(ctx: AudioContext) {
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -8; limit.knee.value = 6; limit.ratio.value = 12; limit.attack.value = 0.002; limit.release.value = 0.18; limit.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = this.level * this.level;
    // Rajoitin on ennen voimakkuussäädintä, joten sekoitus kuulostaa samalta kaikilla voimakkuuksilla
    const bus = ctx.createDynamicsCompressor(); bus.threshold.value = -12; bus.knee.value = 10; bus.ratio.value = 5; bus.attack.value = 0.004; bus.release.value = 0.2; bus.connect(this.master); this.master.connect(limit);
    const echo = ctx.createConvolver(); echo.buffer = hall(ctx); echo.connect(bus);
    for (const id of Object.keys(this.mix) as GroupId[]) {
      const g = ctx.createGain(); g.gain.value = this.share(id); g.connect(bus); this.groups.set(id, g);
      if (ECHO[id]) { const e = ctx.createGain(); e.gain.value = ECHO[id]; g.connect(e); e.connect(echo); }
    }
    this.ctx = ctx;
  }
  /** Hakee puuttuvat äänet muutaman kerrallaan. Jos haku ei onnistu, peli jatkuu ilman kyseistä ääntä, ja sitä yritetään myöhemmin uudelleen. */
  private async load() {
    if (this.loading || performance.now() - this.tried < 15000) return;
    const ids = (Object.keys(CLIPS) as ClipId[]).sort((a, b) => Number(b === 'click') - Number(a === 'click'));
    const queue = ids.flatMap((id) => Array.from({ length: CLIPS[id][1] }, (_, i) => `${id}${i + 1}`)).filter((n) => !this.clips.has(n));
    if (!queue.length) return;
    this.loading = true; this.tried = performance.now();
    const work = async () => {
      for (let n = queue.shift(); n; n = queue.shift()) try {
        const r = await fetch(new URL(`sounds/${n}.ogg`, document.baseURI)); if (!r.ok) continue;
        this.clips.set(n, await this.ctx!.decodeAudioData(await r.arrayBuffer()));
        if (n === 'hum1' || n === 'talk1' || n === 'buzz1') this.bed(n.slice(0, -1) as LoopId);
      } catch { /* ääni puuttuu */ }
    };
    await Promise.all(Array.from({ length: 6 }, work));
    this.loading = false;
  }
  private bed(id: LoopId) {
    const ctx = this.ctx!, s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = this.clips.get(`${id}1`)!; s.loop = true; s.loopStart = 0.1; s.loopEnd = 0.1 + LOOPS[id]; g.gain.value = 0;
    s.connect(g); g.connect(this.groups.get('hall')!); s.start(0, 0.1 + Math.random() * LOOPS[id]); this.beds[id] = g; this.crowdAt = -1;
  }
  play({ id, vol, x, wait = 0 }: Cue) {
    const { ctx } = this, [group, , gain] = CLIPS[id];
    if (!ctx || ctx.state !== 'running' || this.level <= 0 || this.mix[group] <= 0) return;
    const at = ctx.currentTime + wait;
    if (Math.abs(at - (this.last.get(id) ?? -1)) < 0.05) return; // sama ääni ei kasaannu
    // Yleisö reagoi yhteen asiaan kerrallaan, mutta hurraus menee aina läpi
    if (group === 'crowd') { if (id !== 'cheer' && Math.abs(at - this.reacted) < 1.5) return; this.reacted = at; }
    const buffer = this.clips.get(`${id}${this.deck.draw(id)}`); if (!buffer) return;
    this.last.set(id, at);
    const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner(), v: Voice = { s, g, group };
    s.buffer = buffer; s.playbackRate.value = 1 + (Math.random() * 2 - 1) * (WOBBLE[group] ?? 0);
    g.gain.value = vol * gain; p.pan.value = Math.max(-1, Math.min(1, x)) * 0.6;
    s.connect(g); g.connect(p); p.connect(this.groups.get(group)!); s.start(at); this.voices.add(v);
    s.onended = () => { p.disconnect(); this.voices.delete(v); };
  }
  /** Häivytä soivat ja odottavat äänet, kun ottelusta poistutaan. */
  hush() {
    const now = this.ctx?.currentTime ?? 0;
    for (const v of this.voices) if (v.group !== 'menu') { v.g.gain.setTargetAtTime(0, now, 0.1); v.s.stop(now + 0.5); }
    this.reacted = -9;
  }
  /** Asetusten näyte ryhmästä. */
  preview(group: GroupId) {
    this.wake(); if (!this.ctx) return;
    this.hush();
    const list = SAMPLES[group], n = this.turn.get(group) ?? 0; this.turn.set(group, n + 1);
    for (const [id, wait] of list[n % list.length]) this.play({ id, vol: 1, x: 0, wait: wait + 0.05 });
    this.demoUntil = group === 'hall' ? this.ctx.currentTime + 4 : -1;
  }
  /** Yleisön innostus 0-1. Taustaääni nousee nopeasti ja laskee hitaasti. 0 = ei ottelua. */
  crowd(level: number) {
    if (!this.ctx) return;
    if (level === 0 && this.crowdAt > 0 && this.demoUntil < 0) this.hush();
    if (this.demoUntil > this.ctx.currentTime) level = Math.max(level, 0.45); else this.demoUntil = -1;
    if (Math.abs(level - this.crowdAt) < 0.01) return;
    const now = this.ctx.currentTime, slow = level === 0 ? 0.15 : level > this.crowdAt ? 0.3 : 1.2; this.crowdAt = level;
    const to = { hum: 0.2 + level * 0.8, talk: 0.2 + level * 0.55, buzz: Math.max(0, level - 0.5) * 1.6 };
    for (const id of Object.keys(LOOPS) as LoopId[]) this.beds[id]?.gain.setTargetAtTime(level === 0 ? 0 : to[id] * CLIPS[id][2], now, slow);
  }
}
