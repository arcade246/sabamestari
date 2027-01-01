// Maaliverkon heiluminen pallon osumasta. Vain piirtämistä varten: osumat päätellään pallon näytetystä liikkeestä, peli ei muutu.
import { GOAL, PX, PY, SPRITE } from './config.ts';
import type { World } from './sim.ts';

/** soft = heikoin osuma, joka näkyy (m/s), per = pussin syvyys vauhtia kohti (px / (m/s)), most = syvin pussi (px), rise = pussin syntyaika (s),
 *  fade = heilumisen vaimeneminen (1/s), beat = heilahduksen nopeus (rad/s), lag = aallon viive etäisyyden mukaan (rad/px), wide = pussin leveys (px), life = kesto (s). */
export const NET = { soft: 3, per: 0.4, most: 9, rise: 0.05, fade: 3.2, beat: 14, lag: 0.07, wide: 13, life: 1.5, outside: 0.6 };
/** Osuma: goal = maalin pää (-1 ylä), kohta ja suunta kuvan pikseleinä maaliviivan keskeltä, size = pussin syvyys. */
export type Hit = { goal: -1 | 1; x: number; y: number; dx: number; dy: number; size: number; at: number };
type Seen = { x: number; y: number; z: number; vx: number; vy: number; free: boolean; time: number };

/** Verkon poikkeama pikseleinä kohdassa x, y (maaliviivan keskeltä). v = 0 maalin suulla, jossa verkko on kiinni, 1 takana. */
export function sway(hits: Hit[], now: number, x: number, y: number, v: number): [number, number] {
  let dx = 0, dy = 0;
  for (const h of hits) {
    const t = now - h.at;
    if (t < 0 || t > NET.life) continue;
    const r = Math.hypot(x - h.x, y - h.y), end = Math.min(1, (NET.life - t) / 0.3);
    // Pussi syntyy heti osumakohtaan, heiluminen leviää siitä koko verkkoon
    const wide = NET.wide * (1 + t), near = Math.exp(-(r * r) / (2 * wide * wide));
    const swing = t < NET.rise ? t / NET.rise : Math.exp(-NET.fade * (t - NET.rise)) * Math.cos(NET.beat * (t - NET.rise) - r * NET.lag * Math.min(1, t * 4));
    const k = h.size * near * swing * end * Math.min(1, v * 1.6);
    dx += h.dx * k; dy += h.dy * k;
  }
  return [dx, dy];
}

export class Netting {
  hits: Hit[] = [];
  private was: Seen | null = null; private entry = 0; private done = false;
  reset() { this.hits = []; this.was = null; this.entry = 0; this.done = false; }
  /** Päädyn osumat, jotka vielä näkyvät. */
  of(goal: -1 | 1, now: number) { return this.hits.filter((h) => h.goal === goal && now - h.at <= NET.life); }

  update(w: World) {
    const b = w.ball, a = this.was;
    if (a && (w.time < a.time || w.time - a.time > 0.5)) { this.reset(); this.update(w); return; } // uusi hidastus tai ottelu
    this.hits = this.hits.filter((h) => w.time - h.at <= NET.life);
    const now: Seen = { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, free: b.owner === null, time: w.time };
    this.was = now;
    if (w.goalTimer > 0) {
      if (!a || this.done || Math.abs(b.y) < GOAL.line) return;
      this.entry = Math.max(this.entry, Math.hypot(a.vx, a.vy), Math.hypot(b.vx, b.vy));
      const deep = Math.abs(b.y) - GOAL.line, side = Math.abs(b.x) > GOAL.halfW - 0.25;
      if (deep < 0.55 && !side) return;
      this.done = true;
      this.hit(now, a, this.entry);
      return;
    }
    this.entry = 0; this.done = false;
    if (!a || !a.free || !now.free || a.z > GOAL.height) return;
    // Ulkoa osuva pallo: kimpoaa takaverkosta tai sivuverkosta
    const s = Math.sign(a.y), gapX = Math.abs(a.x) - GOAL.halfW, gapY = s * a.y - GOAL.line - GOAL.depth, turnX = (b.vx - a.vx) * Math.sign(a.x), turnY = (b.vy - a.vy) * s;
    const from = Math.sign(a.x) * a.vx < 0, back = s * a.vy < 0, reach = 0.15 + Math.hypot(a.vx, a.vy) * Math.min(0.05, w.time - a.time + 0.017);
    if (gapX > reach || gapY > reach || s * a.y < GOAL.line) return;
    const sideHit = gapX > 0 && from && turnX > -a.vx * Math.sign(a.x), backHit = gapY > 0 && back && turnY > -a.vy * s;
    if (sideHit || backHit) this.hit(now, a, Math.hypot(sideHit ? a.vx : 0, backHit ? a.vy : 0) * NET.outside);
  }

  private hit(at: Seen, from: Seen, speed: number) {
    if (speed < NET.soft) return;
    const goal = at.y < 0 ? -1 : 1, deep = Math.min(GOAL.depth, Math.max(0, Math.abs(at.y) - GOAL.line)), sx = from.vx * PX, sy = from.vy * PY, n = Math.hypot(sx, sy) || 1;
    const high = Math.min(at.z, GOAL.height) * SPRITE.scale * SPRITE.up * (1 - 0.4 * (deep / GOAL.depth)); // takaseinä on matalampi kuin suu
    this.hits.push({ goal, x: Math.max(-GOAL.halfW, Math.min(GOAL.halfW, at.x)) * PX, y: goal * deep * PY - high, dx: sx / n, dy: sy / n, size: Math.min(NET.most, speed * NET.per), at: at.time });
    if (this.hits.length > 4) this.hits.shift();
  }
}
