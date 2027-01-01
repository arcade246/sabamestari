// Maalin hidastus: viimeiset sekunnit tallessa kuvina, joita näytetään hidastettuna omassa ruudussa pelin jatkuessa taustalla.
import type { BenchView, Walker } from './bench.ts';
import { DT, type Player, type World } from './sim.ts';

/** Kaikki, mitä kentän piirtämiseen tarvitaan. */
export type Scene = { w: World; walkers: Walker[]; offsets: { x: number; y: number }[] };
export const REPLAY = { before: 2.4, after: 0.45, wait: 2.2, guard: 0.3 }; // s ennen ja jälkeen maalin, juhlinta ennen hidastusta, vahinkopainallusten suoja

const copy = (p: Player): Player => ({ ...p, charge: p.charge && { ...p.charge }, swing: p.swing && { ...p.swing }, deke: p.deke && { ...p.deke }, hook: p.hook && { ...p.hook },
  tackle: p.tackle && { ...p.tackle }, block: p.block && { ...p.block }, save: p.save && { ...p.save }, throw: p.throw && { ...p.throw } });
const mid = (a: number, b: number, t: number) => (Math.abs(a - b) > 1.5 ? b : a + (b - a) * t);

/** Kuva kahden tilanteen väliltä, t = 0-1. */
export const blend = (a: World, b: World, t: number): World => ({ ...a, time: a.time + (b.time - a.time) * t,
  players: a.players.map((p, k) => { const q = b.players[k]; return q.number === p.number ? { ...p, x: mid(p.x, q.x, t), y: mid(p.y, q.y, t) } : p; }),
  ref: { ...a.ref, x: mid(a.ref.x, b.ref.x, t), y: mid(a.ref.y, b.ref.y, t) },
  ball: { ...a.ball, x: mid(a.ball.x, b.ball.x, t), y: mid(a.ball.y, b.ball.y, t), z: mid(a.ball.z, b.ball.z, t) } });

export class Replay {
  private frames: Scene[] = [];
  private clip: Scene[] | null = null;
  private at = 0; private shown = 0;

  get on() { return this.clip !== null; }
  reset() { this.frames = []; this.clip = null; }

  record(w: World, bench: BenchView) {
    this.frames.push({ w: { ...w, players: w.players.map(copy), ball: { ...w.ball }, ref: { ...w.ref }, penalties: w.penalties.map((k) => ({ ...k })) },
      walkers: bench.list(), offsets: w.players.map((_, i) => bench.offset(i)) });
    if (this.frames.length > (REPLAY.before + REPLAY.wait + 1) / DT) this.frames.shift();
  }
  /** Aloita hidastus maalista, joka syntyi hetkellä goal. */
  start(goal: number) {
    const clip = this.frames.filter((f) => f.w.time >= goal - REPLAY.before && f.w.time <= goal + REPLAY.after);
    this.frames = []; this.at = 0; this.shown = 0;
    if (clip.length > 20) this.clip = clip;
  }
  /** seconds = todellinen aika, speed = hidastuksen nopeus. Palauttaa false, kun hidastus loppui. */
  advance(seconds: number, speed: number): boolean {
    if (!this.clip) return false;
    this.shown += seconds; this.at += (seconds * speed) / DT;
    if (this.at >= this.clip.length - 1) this.clip = null;
    return this.on;
  }
  /** Ohita näppäimellä. Aivan alussa painettu kuuluu vielä peliin eikä ohita. */
  skip(): boolean { if (this.shown < REPLAY.guard) return false; this.clip = null; return true; }

  /** Nykyinen kuva kahden tallennetun väliltä. */
  scene(): Scene {
    const clip = this.clip!, i = Math.floor(this.at), a = clip[i], b = clip[Math.min(i + 1, clip.length - 1)];
    return { ...a, w: blend(a.w, b.w, this.at - i) };
  }
}
