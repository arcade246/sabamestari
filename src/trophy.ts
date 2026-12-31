// Pokaalit: jokaisella turnauksella ja sarjalla on oma, pikseleinä piirretty pokaalinsa.
type Metal = [light: string, base: string, dark: string];
const GOLD: Metal = ['#fff3a0', '#ffc62e', '#b9780f'], SILVER: Metal = ['#ffffff', '#c9d3e6', '#7683a3'], BRONZE: Metal = ['#ffd2a0', '#d98a48', '#8a4a20'];
const BLACK: Metal = ['#5a648a', '#2a2f45', '#171a29'], RED: Metal = ['#ff9a86', '#d82f38', '#8a1626'], BLUE: Metal = ['#9fd0ff', '#2f6fd0', '#173a80'], GREEN: Metal = ['#b2f59a', '#2fa35a', '#14603a'], WHITE: Metal = ['#ffffff', '#eef1f8', '#aab4cc'];
/** rows = osat ylhäältä alas: [puolikas leveys riveittäin, metalli]. ears = kahvojen ylärivi, korkeus ja leveys. holes = sählypallon reiät: keskikohta ja säde. */
export type Trophy = { name: string; rows: [number[], Metal][]; ears?: [top: number, height: number, width: number, metal: Metal]; holes?: [y: number, r: number]; gem?: [y: number, metal: Metal] };
const FOOT: [number[], Metal] = [[4, 5, 5], BLACK], WIDE: [number[], Metal] = [[5, 6, 7, 7], BLACK];
const BALL = [2, 4, 5, 6, 6, 6, 6, 6, 5, 4, 2];
export const TROPHIES: Record<string, Trophy> = {
  pikacup: { name: 'Pikamalja', rows: [[[5, 5, 5, 5, 4, 4, 3, 2, 1, 1, 2], BRONZE], FOOT], ears: [1, 5, 3, BRONZE] },
  cup8: { name: 'Cup-malja', rows: [[[6, 6, 6, 6, 6, 5, 5, 4, 3, 1, 1, 1, 2, 3], SILVER], FOOT], ears: [1, 7, 3, SILVER], gem: [4, RED] },
  cup16: { name: 'Suurmalja', rows: [[[0, 1, 1, 0, 3, 5], SILVER], [[7, 7, 7, 7, 7, 6, 6, 5, 4, 3, 1, 1, 2, 1, 1, 3], GOLD], WIDE], ears: [6, 9, 4, SILVER], gem: [10, BLUE] },
  lohko8: { name: 'Hopeinen pallo', rows: [[BALL, SILVER], [[1, 1, 1, 2, 3], SILVER], FOOT], holes: [5, 5] },
  lohko16: { name: 'Mestarien kultapallo', rows: [[BALL, WHITE], [[5, 4, 3, 2, 1, 1, 2, 3, 4], GOLD], WIDE], holes: [5, 5], ears: [7, 8, 5, GOLD] },
  liiga: { name: 'Liigan mestaruuspytty', rows: [[[1, 2, 1], GOLD], [[4, 6, 7], GOLD], [[8, 8, 8, 8, 8, 7, 7, 6, 5, 3], SILVER], [[2, 1, 1, 2], GOLD], [[5, 6, 6], SILVER], WIDE], ears: [6, 7, 5, GOLD], gem: [8, RED] },
  div1: { name: 'Ykkösdivarin pokaali', rows: [[[7, 7, 7, 6, 6, 5, 4, 2, 1, 1, 1, 2, 4], GOLD], WIDE], ears: [0, 6, 3, GOLD], gem: [3, BLUE] },
  div2: { name: 'Kakkosdivarin pokaali', rows: [[[6, 6, 6, 5, 5, 4, 2, 1, 1, 3], SILVER], FOOT], ears: [1, 5, 4, BLUE], gem: [3, GREEN] },
  div3: { name: 'Kolmosdivarin tuoppi', rows: [[[5, 5, 5, 5, 5, 5, 5, 5, 4], BRONZE], FOOT], ears: [2, 5, 2, SILVER], gem: [4, GOLD] },
  sarja6: { name: 'Sarjakilpi', rows: [[[6, 7, 7, 7, 7, 7, 7, 6, 6, 5, 4, 3, 2, 1], GREEN], FOOT], gem: [5, GOLD] },
  tupla6: { name: 'Kaksoiskruunu', rows: [[[0, 1, 5, 4, 4, 5], GOLD], [[2, 1, 1], SILVER], [[7, 6, 6, 7, 4, 2, 1, 2], GOLD], FOOT], gem: [11, RED] },
  sarja8: { name: 'Mestaruuskannu', rows: [[[0, 1, 1, 3, 4], GOLD], [[4, 4, 5, 5, 6, 6, 6, 6, 5, 4, 3, 2, 3], SILVER], WIDE], ears: [6, 8, 4, GOLD], gem: [10, BLUE] },
  sarja12: { name: 'Kuningaspokaali', rows: [[[0, 1, 0, 2], RED], [[8, 8, 8, 7, 7, 6, 5, 3], GOLD], [[2, 1, 2], SILVER], [[4, 5, 5, 4, 2, 1, 2, 4], GOLD], WIDE], ears: [4, 7, 4, GOLD], gem: [7, GREEN] },
};
/** Yhden pikselirivin osat: [x, y, leveys, väri]. Käytetään sekä kentällä että valikossa. */
export function trophyParts(id: string): { w: number; h: number; parts: [number, number, number, string][] } {
  const t = TROPHIES[id] ?? TROPHIES.pikacup, rows = t.rows.flatMap(([list, metal]) => list.map((half) => ({ half, metal }))), widest = Math.max(...rows.map((r) => r.half)), arm = t.ears?.[2] ?? 0;
  const mid = widest + arm + 1, w = mid * 2 + 1, h = rows.length + 2, cells = new Map<number, string>(), put = (x: number, y: number, c: string) => cells.set(y * 100 + x, c);
  if (t.ears) {
    const [top, height, width, metal] = t.ears;
    for (let k = 0; k < height; k++) for (const s of [-1, 1]) {
      const from = rows[top + k].half, out = from + (k === 0 || k === height - 1 ? width - 1 : width);
      for (let x = from; x <= out; x++) if (k === 0 || k === height - 1 || x === out) put(mid + s * x, top + k + 1, metal[k === 0 ? 0 : s < 0 ? 1 : 2]);
    }
  }
  rows.forEach(({ half, metal }, y) => { for (let x = -half; x <= half; x++) put(mid + x, y + 1, half < 1 ? metal[1] : x <= -half * 0.35 && x > -half * 0.75 ? metal[0] : x > half * 0.45 ? metal[2] : metal[1]); });
  if (t.holes) { const [y, r] = t.holes; for (const [dx, dy] of [[0, 0], [-3, -1], [3, -1], [-2, 3], [2, 3], [0, -4]]) if (Math.hypot(dx, dy) < r) put(mid + dx, y + dy + 1, '#3a4260'); }
  if (t.gem) { const [y, m] = t.gem; for (const [dx, dy, k] of [[0, -1, 0], [-1, 0, 0], [0, 0, 1], [1, 0, 2], [0, 1, 2]]) put(mid + dx, y + dy + 1, m[k]); }
  for (const key of [...cells.keys()]) for (const d of [-1, 1, -100, 100]) if (!cells.has(key + d)) put(((key + d) % 100), Math.floor((key + d) / 100), '#14172b'); // tumma ääriviiva
  return { w, h, parts: [...cells].map(([key, c]) => [key % 100, Math.floor(key / 100), 1, c]) };
}
const cache = new Map<string, HTMLCanvasElement>();
export function trophySprite(id: string): HTMLCanvasElement {
  let c = cache.get(id);
  if (!c) {
    const { w, h, parts } = trophyParts(id); c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d')!; for (const [x, y, n, color] of parts) { g.fillStyle = color; g.fillRect(x, y, n, 1); }
    cache.set(id, c);
  }
  return c;
}
