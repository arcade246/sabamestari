// Tasainen liike: peli etenee tasavälein askelin, mutta näytön kuva osuu yleensä kahden askeleen väliin.
// Hitaammilla tasoilla askelia on vähemmän kuin kuvia, joten ilman tätä osa kuvista toistuisi. Vain piirtämistä varten.
import type { BenchView, Walker } from './bench.ts';
import type { Scene } from './replay.ts';
import type { World } from './sim.ts';

type Spot = { x: number; y: number };
type Before = { time: number; players: (Spot & { number: number })[]; ball: Spot & { z: number }; ref: Spot; fly: (Spot & { z: number }) | null; walkers: Map<string, Walker>; offsets: Spot[] };
/** Isompi hyppäys (m) on siirto uuteen paikkaan, ei liikettä. */
const JUMP = 1.5;
const mid = (a: number, b: number, t: number) => (Math.abs(a - b) > JUMP ? b : a + (b - a) * t);
const spot = <T extends Spot>(a: Spot, b: T, t: number): T => (Math.hypot(a.x - b.x, a.y - b.y) > JUMP ? b : { ...b, x: mid(a.x, b.x, t), y: mid(a.y, b.y, t) });
const id = (q: Walker) => `${q.team}${q.number}`;
const now = (w: World, bench: BenchView): Scene => ({ w, walkers: bench.list(), offsets: w.players.map((_, i) => bench.offset(i)) });

export class Smooth {
  private before: Before | null = null;
  /** Seuraava kuva näytetään sellaisenaan: tauko, uusi ottelu tai siirto. */
  reset() { this.before = null; }
  /** Kutsutaan juuri ennen pelin askelta. */
  keep(w: World, bench: BenchView) {
    const { x, y, z } = w.ball, f = w.restart?.fly;
    this.before = { time: w.time, players: w.players.map((p) => ({ x: p.x, y: p.y, number: p.number })), ball: { x, y, z }, ref: { x: w.ref.x, y: w.ref.y }, fly: f ? { x: f.x, y: f.y, z: f.z } : null,
      walkers: new Map(bench.list().map((q) => [id(q), q])), offsets: w.players.map((_, i) => bench.offset(i)) };
  }
  /** Kuva edellisen ja nykyisen askeleen väliltä, t = 0-1. */
  scene(w: World, bench: BenchView, t: number): Scene {
    const a = this.before, s = now(w, bench);
    if (!a) return s;
    const same = (i: number) => a.players[i].number === w.players[i].number, fly = w.restart?.fly;
    return {
      w: { ...w, time: a.time + (w.time - a.time) * t, players: w.players.map((p, i) => (same(i) ? spot(a.players[i], p, t) : p)), ref: spot(a.ref, w.ref, t),
        ball: { ...spot(a.ball, w.ball, t), z: mid(a.ball.z, w.ball.z, t) },
        restart: w.restart && fly && a.fly ? { ...w.restart, fly: { ...spot(a.fly, fly, t), z: mid(a.fly.z, fly.z, t) } } : w.restart },
      walkers: s.walkers.map((q) => { const p = a.walkers.get(id(q)); return p ? spot(p, q, t) : q; }),
      offsets: s.offsets.map((o, i) => (same(i) ? spot(a.offsets[i], o, t) : o)),
    };
  }
}
