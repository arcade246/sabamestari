import { Buf, mix, shade } from './raster.ts';

export type Look = 'down' | 'up' | 'left' | 'right';
const SKIN = [0xf0c09a, 0xe0a880, 0xc68a60, 0x8d5a3a];
const HAIR = [0x3a2618, 0x6b4526, 0xc99a4a, 0x1d1a22, 0x9a9a9e, 0x8a3b1c];
const CLOTHES = [0x46608c, 0x7a4a6a, 0x4d7a5a, 0x8a7a4a, 0x5a5a6e, 0x9a5a3a, 0x3c7a8a];

export type Fan = { x: number; y: number; look: Look; shirt: number; skin: number; hair: number; phase: number; wild: boolean; scarf: number | null };

export function makeFan(rnd: () => number, x: number, y: number, look: Look): Fan {
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const r = rnd(), dim = (c: number) => mix(c, 0x10132a, 0.22);
  const team = r < 0.3 ? 0xd4313a : r < 0.5 ? 0xe8ebf2 : null;
  return {
    x, y, look, shirt: dim(team ?? pick(CLOTHES)), skin: dim(pick(SKIN)), hair: dim(pick(HAIR)),
    phase: Math.floor(rnd() * 4), wild: rnd() < 0.3,
    scarf: team !== null && rnd() < 0.35 ? dim(team === 0xd4313a ? 0xf5f5f5 : 0x20242e) : null,
  };
}

/** Katsoja, n. 9x13 px. (x, y) = istuimen keskikohta. */
export function drawFan(b: Buf, f: Fan, frame: number) {
  const beat = (frame + f.phase) % 4;
  const cheer = f.wild && beat < 2;
  const x = f.x - 4, y = f.y - 12 - (cheer ? 2 : beat === 0 ? 1 : 0);
  const line = 0x11142a;
  // vartalo
  b.rect(x, y + 6, 9, 7, line);
  b.rect(x + 1, y + 6, 7, 7, f.shirt);
  b.rect(x + 1, y + 6, 7, 1, shade(f.shirt, 1.18));
  b.rect(x + 7, y + 7, 1, 6, shade(f.shirt, 0.7));
  if (f.scarf !== null) b.rect(x + 2, y + 6, 5, 1, f.scarf);
  // kädet
  if (cheer) {
    for (const ax of [x, x + 8]) { b.rect(ax, y + 1, 1, 6, f.shirt); b.rect(ax, y, 1, 2, f.skin); }
  } else if (f.look === 'down') b.rect(x + 3, y + 11, 3, 1, f.skin);
  // pää
  b.rect(x + 1, y, 7, 6, line);
  b.rect(x + 2, y, 5, 6, f.skin);
  b.rect(x + 2, y, 5, 2, f.hair);
  if (f.look === 'up') b.rect(x + 2, y, 5, 5, f.hair);
  if (f.look === 'down') { b.set(x + 3, y + 3, line); b.set(x + 5, y + 3, line); if (cheer) b.set(x + 4, y + 5, 0x7a2020); }
  if (f.look === 'right') { b.rect(x + 2, y, 2, 5, f.hair); b.set(x + 5, y + 3, line); }
  if (f.look === 'left') { b.rect(x + 5, y, 2, 5, f.hair); b.set(x + 3, y + 3, line); }
}
