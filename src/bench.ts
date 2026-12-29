// Vaihtojen liike: vaihtoon tulevat nousevat penkiltä odottamaan laidan viereen, hyppäävät laidan yli
// kentälle, ja pois tulevat menevät laidan yli istumaan. Vain näyttämistä varten, ei vaikuta peliin.
import { PY } from './config.ts';
import { BENCH_DOOR, DT, type Identity, type Team, type World } from './sim.ts';

export type Walker = { team: Team; number: number; hand: 1 | -1; hurt: boolean; x: number; y: number; vx: number; vy: number; stride: number; pose: 'sit' | 'stand' | 'walk' };
type Enter = { dx: number; dy: number; t: number; time: number };

export const SEAT_X = -11.75, WAIT_X = -10.9, WALL = -10.2;
const WALK = 4.2, RUN = 8;
export const seatY = (team: Team, k: number) => ((team === 'home' ? 74 : -74) - 30 + k * 20) / PY;
const doorY = (team: Team) => (team === 'home' ? BENCH_DOOR.y : -BENCH_DOOR.y);

export class BenchView {
  flip = false; // kaksinpelin vieras näkee kentän toisin päin: penkit oikealla
  private walkers = new Map<string, Walker>();
  private ice = new Map<string, { x: number; y: number }>(); // viimeinen paikka kentällä
  private entering = new Map<number, Enter>();
  private boxed = new Map<number, { x: number; y: number }>(); // jäähyllä olevat

  reset() { this.walkers.clear(); this.ice.clear(); this.entering.clear(); this.boxed.clear(); }

  update(w: World) {
    const m = this.flip ? -1 : 1; // sisäisesti penkit ovat aina vasemmalla
    const key = (team: Team, q: Identity) => `${team}${q.number}`;
    const benched = new Map<string, Walker>();
    for (const team of ['away', 'home'] as Team[]) w.bench[team].forEach((q, k) => {
      const id = key(team, q), from = this.ice.get(id), seat = { x: SEAT_X, y: seatY(team, k) };
      const at = this.walkers.get(id) ?? { ...(from ?? seat), vx: 0, vy: 0, stride: 0 };
      const next = !q.hurt && w.players.some((p) => p.team === team && p.changing && p.next === q.number); // vuorossa seuraavaksi
      const goal = next ? { x: WAIT_X, y: doorY(team) + (k - 2) * 0.75 } : seat;
      benched.set(id, this.walk({ ...at, team, number: q.number, hand: q.hand, hurt: q.hurt, pose: 'stand' }, goal, next));
    });
    w.players.forEach((p, i) => {
      const id = key(p.team, p), was = this.walkers.get(id);
      if (was && !benched.has(id)) {
        const dx = was.x - m * p.x, dy = was.y - p.y;
        this.entering.set(i, { dx, dy, t: 0, time: Math.min(1.5, Math.max(0.35, Math.hypot(dx, dy) / RUN)) });
      }
      // Jäähyltä palaava hyppää kentälle penkiltään
      const box = this.boxed.get(i);
      if (p.out) this.boxed.set(i, { x: m * p.x, y: p.y });
      else if (box) { this.boxed.delete(i); this.entering.set(i, { dx: box.x - m * p.x, dy: box.y - p.y, t: 0, time: 0.6 }); }
      const e = this.entering.get(i);
      if (e && (e.t += DT) >= e.time) this.entering.delete(i);
      this.ice.set(id, { x: m * p.x, y: p.y });
    });
    for (const id of benched.keys()) this.ice.delete(id);
    this.walkers = benched;
  }

  private walk(q: Walker, goal: { x: number; y: number }, waiting: boolean): Walker {
    const dx = goal.x - q.x, dy = goal.y - q.y, d = Math.hypot(dx, dy), v = (q.x > WALL ? RUN : WALK) * DT;
    if (d <= v) return { ...q, ...goal, vx: 0, vy: 0, pose: waiting ? 'stand' : 'sit' };
    const vx = dx / d, vy = dy / d;
    return { ...q, x: q.x + vx * v, y: q.y + vy * v, vx, vy, stride: (q.stride + v * 2) % (Math.PI * 2), pose: 'walk' };
  }

  list(): Walker[] { return [...this.walkers.values()].map((q) => (this.flip ? { ...q, x: -q.x, vx: -q.vx } : q)).sort((a, b) => a.y - b.y); }

  /** Kentälle tulevan pelaajan siirtymä todellisesta paikastaan, 0 kun on perillä. */
  offset(i: number): { x: number; y: number } {
    const e = this.entering.get(i);
    if (!e) return { x: 0, y: 0 };
    const k = 1 - e.t / e.time;
    return { x: (this.flip ? -e.dx : e.dx) * k, y: e.dy * k };
  }
}

/** Hypyn korkeus (m) laidan kohdalla. */
export const hop = (x: number) => 0.75 * Math.max(0, 1 - Math.abs(Math.abs(x) + WALL) / 0.7);
