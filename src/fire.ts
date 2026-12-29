// Liekkisavuvana kovimpien vetojen perässä. Vain piirtämistä varten: vana syntyy pallon näytetystä reitistä.
import type { World } from './sim.ts';

export type Puff = { x: number; y: number; z: number; at: number; n: number };
/** gap = hiukkasten väli (m), life = kesto (s), flame = kuinka kauan hiukkanen on liekki ennen savua. */
export const FIRE = { gap: 0.22, life: 0.85, flame: 0.16, most: 160 };
/** Toistuva näennäinen satunnaisluku 0-1, jotta vana ei välky kuvasta toiseen. */
export const noise = (n: number, k: number) => { const v = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };

export class Fire {
  puffs: Puff[] = [];
  private last: { x: number; y: number; z: number; at: number } | null = null; private n = 0;
  reset() { this.puffs = []; this.last = null; }
  update(w: World) {
    const now = w.time, b = w.ball;
    if (this.puffs.length && now < this.puffs[this.puffs.length - 1].at) this.reset(); // uusi hidastus tai ottelu
    this.puffs = this.puffs.filter((p) => now - p.at < FIRE.life);
    if (!b.fire || b.kind !== 'shot' || b.owner !== null || w.goalTimer > 0) { this.last = null; return; }
    const a = this.last, to = { x: b.x, y: b.y, z: b.z, at: now };
    if (!a) { this.last = to; return; }
    const d = Math.hypot(to.x - a.x, to.y - a.y, to.z - a.z), count = Math.floor(d / FIRE.gap);
    if (d > 6) { this.last = to; return; }
    if (!count) return;
    for (let i = 1; i <= count; i++) {
      const t = (i * FIRE.gap) / d;
      this.last = { x: a.x + (to.x - a.x) * t, y: a.y + (to.y - a.y) * t, z: a.z + (to.z - a.z) * t, at: a.at + (now - a.at) * t };
      this.puffs.push({ ...this.last, n: this.n++ });
    }
    if (this.puffs.length > FIRE.most) this.puffs.splice(0, this.puffs.length - FIRE.most);
  }
}

/** Hiukkasen ulkonäkö iän mukaan: valkokeltainen liekki, oranssi, punainen ja lopuksi nouseva, haihtuva savu. Mitat pikseleinä. */
export function puffLook(p: Puff, now: number) {
  const age = Math.max(0, now - p.at), k = age / FIRE.life, flame = FIRE.flame * (0.7 + noise(p.n, 1) * 0.6), side = noise(p.n, 2) - 0.5, lift = noise(p.n, 3);
  if (age < flame) {
    const f = age / flame;
    return { dx: side * 3 * f, up: f * 3 * lift, size: Math.round(5 - f * 1.5 + lift), color: f < 0.25 ? '#fff3b0' : f < 0.55 ? '#ffc02e' : f < 0.8 ? '#ff7a1c' : '#d8341c', alpha: 0.95 };
  }
  const s = (k - flame / FIRE.life) / (1 - flame / FIRE.life);
  return { dx: side * (3 + s * 7), up: 3 * lift + s * (6 + lift * 6), size: Math.round(3 + s * 4 + lift), color: s < 0.2 ? '#6b5a58' : s < 0.6 ? '#8b8f9e' : '#b4b9c8', alpha: 0.5 * (1 - s) };
}
