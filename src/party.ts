// Maalituuletukset. Vain näyttämistä varten: simulaatio juoksuttaa tekijän kulmaan ja muut hänen luokseen, täällä päätetään asennot.
import type { Player, World } from './sim.ts';

/** jump = hypitään, slide = tekijä liukuu polvillaan, guitar = maila on kitara, pile = kasa tekijän päälle. */
export type Party = 'jump' | 'slide' | 'guitar' | 'pile';
export const PARTIES: Party[] = ['slide', 'guitar', 'pile', 'jump'];
const SPOT = { x: 6.2, y: 11 }; // sama paikka kuin simulaation tuuletuksessa

/** Maalin tuuletus arvotaan maalin hetkestä, joten se on sama molemmilla pelaajilla ja hidastuksessa. */
export function partyOf(w: World): Party | null {
  const e = w.event;
  if (w.drill || w.goalTimer <= 0 || w.goalTimer >= 2.9 || e?.type !== 'goal') return null;
  return PARTIES[Math.imul(Math.round(e.time * 60), 0x9e3779b1) >>> 30];
}
/** Kuinka kaukana tekijä on tuuletuspaikastaan (m). */
export const starGap = (w: World) => { const s = w.scorer === null ? null : w.players[w.scorer]; return s ? Math.hypot(Math.abs(s.x) - SPOT.x, Math.abs(s.y) - SPOT.y) : 99; };

export type Move = { act: 'jump' | 'run' | 'slide' | 'guitar' | 'under' | 'on'; dx: number; dy: number; lift: number }; // siirto metreinä, nosto pikseleinä
export function partyMove(w: World, p: Player, i: number): Move | null {
  const kind = partyOf(w);
  if (!kind || w.event!.team !== p.team || p.down > 0) return null;
  const plain: Move = { act: Math.hypot(p.vx, p.vy) > 0.6 ? 'run' : 'jump', dx: 0, dy: 0, lift: 0 };
  if (p.role === 'G' || w.scorer === null || kind === 'jump') return plain;
  const star = w.players[w.scorer], gap = starGap(w);
  if (p === star) {
    if (kind === 'slide' && gap < 3.4) return { ...plain, act: 'slide' };
    if (kind === 'guitar' && gap < 0.4) return { ...plain, act: 'guitar' };
    if (kind === 'pile' && gap < 0.4) return { ...plain, act: 'under' };
    return plain;
  }
  if (kind !== 'pile') {
    // Tekijän eteen osuva siirtyy vähitellen sivuun, jotta liuku ja kitara näkyvät
    const sx = p.x - star.x, near = Math.max(0, Math.min(1, (3 - Math.hypot(sx, p.y - star.y)) / 1.4));
    return p.y > star.y - 0.3 && Math.abs(sx) < 1.6 ? { ...plain, dx: (sx < 0 ? -1 : 1) * (1.6 - Math.abs(sx)) * near } : plain;
  }
  if (gap >= 0.4 || Math.hypot(p.x - star.x, p.y - star.y) > 1.7) return plain;
  // Kasa: jokainen lähelle ehtinyt makaa edellisten päällä
  const n = w.players.filter((q, k) => k < i && q.team === p.team && q !== star && q.role !== 'G' && !q.out && q.down <= 0 && Math.hypot(q.x - star.x, q.y - star.y) <= 1.7).length;
  return { act: 'on', dx: (star.x - p.x) * 0.72, dy: (star.y - p.y) * 0.72, lift: 6 + n * 6 };
}
