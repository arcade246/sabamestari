// Valikon pieni kenttäkuva: näyttää valitun taktiikan liikkeen samoilla paikoilla kuin peli.
import { tx } from './lang.ts';
import { GOAL, RINK } from './config.ts';
import { posts, share, stations, type Attack, type Defence, type Job, type Plan, type Post } from './plans.ts';
import { gap, sign, type Spot } from './tactics.ts';

const STAY = 1.5; // pallo on yhdessä paikassa näin kauan (s)
/** Pallon reitti omasta päästä maalille (hyökkäyssuunta on -y). */
const PATHS: Record<Attack, Spot[]> = {
  rotate: [{ x: -5, y: 10 }, { x: 6, y: 5 }, { x: 0, y: -1 }, { x: 8, y: -8 }, { x: 8, y: -14.5 }, { x: 0.5, y: -12.5 }],
  wide: [{ x: -5.5, y: 9 }, { x: 5.5, y: 9 }, { x: 8.6, y: 0 }, { x: -8.6, y: -5 }, { x: -8, y: -14 }, { x: 3.5, y: -13 }],
  direct: [{ x: -3, y: 11 }, { x: 5, y: -8 }, { x: 7.6, y: -14 }, { x: 0, y: -12 }],
  overload: [{ x: 2, y: 10 }, { x: 8.4, y: 3 }, { x: 8.4, y: -7 }, { x: 8, y: -14 }, { x: -4, y: -12.5 }],
};
/** Vastustajan hyökkäys, jota vastaan puolustetaan (oma maali +y). */
const THREAT: Spot[] = [{ x: 0, y: -17.9 }, { x: -6, y: -10 }, { x: 6, y: -7 }, { x: 7, y: 0 }, { x: -7, y: 4 }, { x: -7.5, y: 13 }, { x: 5, y: 9 }];
const START: Spot[] = [{ x: -6, y: 0 }, { x: 0, y: 2 }, { x: 6, y: 0 }, { x: -4, y: 9 }, { x: 4, y: 9 }];

export class PlanDemo {
  men: Spot[] = START.map((q) => ({ ...q })); ball: Spot; holder = -1; runner = -1;
  attack: boolean; plan: Plan; private n = 0; private t = 0; private to: Spot[] = START;
  constructor(attack: boolean, plan: Plan) { this.attack = attack; this.plan = plan; this.ball = { ...this.path()[0] }; this.aim(); }
  private path() { return this.attack ? PATHS[this.plan.attack] : THREAT; }
  /** Uusi vaihe: pallo siirtyy ja muut jakavat tehtävät uudelleen. */
  private aim() {
    const f = this.path()[this.n], s = f.x < 0 ? -1 : 1, all = [0, 1, 2, 3, 4], far = (n: number, q: Spot) => gap(this.men[n], q) ** 2;
    if (!this.attack) {
      const d: Defence = this.plan.defence, at = posts(f, s, d), low = f.y > 8;
      // Karvaajat menevät palloon: 2-2-1 kahdella ylhäällä, 1-2-2 vasta keskialueella
      const heads = low ? 1 : d === '221' ? (f.y < -5 ? 2 : 1) : f.y < (d === '122' ? -5 : -16) ? 0 : 1;
      const spots: Spot[] = [...Array(heads).keys()].map((k) => ({ x: f.x + (k ? -1.6 : 0.8) * s, y: Math.max(-15, f.y + 1.5) }));
      const need = (low ? ['front', 'slot', 'press', 'help', 'corner'] : d === '212' ? ['front', 'slot', 'corner', 'help', 'press'] : ['front', 'corner', 'slot', 'help', 'press']) as Post[];
      spots.push(...need.slice(0, 5 - heads).map((k) => at[k]));
      const who = share(all, spots.map((_, i) => `${i}`), (n, i) => far(n, spots[+i]) + ((n > 2) !== (spots[+i].y > (low ? 11 : f.y + 6)) ? 12 : 0));
      this.to = all.map((n) => spots[+who[n]]);
      return;
    }
    const was = this.holder;
    this.holder = all.reduce((a, b) => (b !== was && (a === was || far(b, f) < far(a, f)) ? b : a), was === 0 ? 1 : 0);
    // Kierrossa syöttäjä juoksee ylös, ja muut täyttävät hänen paikkansa
    this.runner = this.plan.attack === 'rotate' && was >= 0 && this.n > 0 && this.n < 4 ? was : -1;
    const at = stations(f, s, this.plan.attack), men = all.filter((n) => n !== this.holder && n !== this.runner), jobs = (['last', 'near', 'weak', 'mid'] as Job[]).slice(0, men.length), who = share(men, jobs, (n, j) => far(n, at[j]));
    this.to = all.map((n) => (n === this.holder ? f : n === this.runner ? { x: -sign(f.x) * 3, y: Math.max(-13, f.y - 7) } : at[who[n]]));
  }
  step(dt: number) {
    if ((this.t += dt) > STAY) { this.t = 0; this.n = (this.n + 1) % this.path().length; if (this.n === 0) { this.holder = -1; this.men = START.map((q) => ({ ...q })); this.ball = { ...this.path()[0] }; } this.aim(); }
    this.men.forEach((p, n) => { const q = this.to[n], d = gap(p, q), k = d < 1e-6 ? 0 : Math.min(1, (9 * dt) / d); p.x += (q.x - p.x) * k; p.y += (q.y - p.y) * k; });
    const f = this.path()[this.n], k = 1 - Math.exp(-7 * dt); this.ball.x += (f.x - this.ball.x) * k; this.ball.y += (f.y - this.ball.y) * k;
  }
  draw(c: CanvasRenderingContext2D, shirt: string, ink: string) {
    const { width: w, height: h } = c.canvas, k = Math.min(w / (2 * RINK.halfW + 1), h / (2 * RINK.halfL + 1)), X = (x: number) => w / 2 + x * k, Y = (y: number) => h / 2 + y * k;
    c.clearRect(0, 0, w, h); c.fillStyle = '#2059a8'; c.strokeStyle = '#ffffff'; c.lineWidth = 2;
    c.beginPath(); c.roundRect(X(-RINK.halfW), Y(-RINK.halfL), 2 * RINK.halfW * k, 2 * RINK.halfL * k, RINK.corner * k); c.fill(); c.stroke();
    c.globalAlpha = 0.6; c.beginPath(); c.moveTo(X(-RINK.halfW), Y(0)); c.lineTo(X(RINK.halfW), Y(0)); c.stroke();
    for (const s of [-1, 1]) c.strokeRect(X(-2.5), Y(s * GOAL.line - (s < 0 ? 1.5 : 3.5)), 5 * k, 5 * k);
    c.globalAlpha = 1; c.fillStyle = '#ff8a78';
    for (const s of [-1, 1]) c.fillRect(X(-GOAL.halfW), Y(s * GOAL.line + (s < 0 ? -GOAL.depth : 0)), 2 * GOAL.halfW * k, GOAL.depth * k);
    if (this.runner >= 0) { const a = this.men[this.runner], b = this.to[this.runner]; c.strokeStyle = '#ffe14a'; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(X(a.x), Y(a.y)); c.lineTo(X(b.x), Y(b.y)); c.stroke(); c.setLineDash([]); }
    this.men.forEach((p, n) => {
      c.beginPath(); c.arc(X(p.x), Y(p.y), 7, 0, 7); c.fillStyle = shirt; c.fill(); c.strokeStyle = '#14172b'; c.stroke();
      c.fillStyle = ink; c.font = 'bold 9px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(tx('LSLPP')[n], X(p.x), Y(p.y) + 0.5);
    });
    c.beginPath(); c.arc(X(this.ball.x) + 6, Y(this.ball.y) - 6, 3.5, 0, 7); c.fillStyle = '#ffe14a'; c.fill(); c.strokeStyle = '#14172b'; c.stroke();
  }
}
