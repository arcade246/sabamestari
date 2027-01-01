import { GOAL, PX, PY, RINK, rinkDistance, rinkNormal } from './config.ts';
import { Buf, mix, rng, shade, textWidth, type Canvas } from './raster.ts';
import { drawFan, makeFan, type Fan } from './crowd.ts';

export const ARENA = { w: 760, h: 780 };
const CX = ARENA.w / 2, CY = ARENA.h / 2;
const BOARD_H = 12, BOARD_T = 0.17;
const SIDE = RINK.halfW * PX, END = RINK.halfL * PY;
const STRIP = 40;                       // vaihtoaitiot ja käytävä laidan ulkopuolella
const STAND_X = SIDE + STRIP;
const STAND_TOP = -END - BOARD_H - 10, STAND_BOTTOM = END + 12;

const ADS: [string, number, number][] = [
  ['PALLOPOJAT', 0x1f5fae, 0xffffff], ['SISU-SAUNA', 0xb5312f, 0xffffff], ['KIOSKI', 0xf2c230, 0x222222],
  ['LAPA + CO', 0x23272f, 0xf2c230], ['MÄKELÄN MAKKARA', 0x2c7a4b, 0xffffff],
];

/** Toimitsijoiden paikat pöydän takana kentän keskipisteestä, pikseleinä. */
export const STAFF_X = SIDE + 32, STAFF_Y = [-15, 15];
export type Arena = { back: Canvas[]; front: Canvas };

export function buildArena(floor: number, board: number, ads: boolean, flip = false): Arena {
  const base = new Buf(ARENA.w, ARENA.h), front = new Buf(ARENA.w, ARENA.h);
  drawHall(base, flip);
  drawFloor(base, floor, ads);
  drawBoards(base, front, board, ads);
  const fans = seatFans();
  const back = [0, 1, 2, 3].map((frame) => {
    const b = new Buf(ARENA.w, ARENA.h);
    b.data.set(base.data);
    for (const f of fans) if (f.look !== 'up') drawFan(b, f, frame);
    for (const f of fans) if (f.look === 'up') drawFan(b, f, frame);
    return b.toCanvas();
  });
  return { back, front: front.toCanvas() };
}

/** flip = penkit oikealla ja toimitsijat vasemmalla (kaksinpelin vieras). */
function drawHall(b: Buf, flip: boolean) {
  for (let py = 0; py < b.h; py++) for (let px = 0; px < b.w; px++) {
    const x = px - CX, y = py - CY, ax = Math.abs(x);
    let c = (px + py) % 2 ? 0x3a4054 : 0x3d4358; // käytävän lattia
    const end = y < STAND_TOP ? STAND_TOP - y : y > STAND_BOTTOM ? y - STAND_BOTTOM : -1;
    if (end >= 0) {
      const r = end % 13;
      c = r === 0 ? 0x4a5270 : r < 4 ? 0x2a2f48 : 0x1f2338;
      if (end < 3) c = 0x8a93ad;
    } else if (ax > STAND_X) {
      const r = Math.floor(ax - STAND_X) % 13;
      c = r === 0 ? 0x4a5270 : r < 4 ? 0x2a2f48 : 0x1f2338;
      if (ax < STAND_X + 3) c = 0x8a93ad;
    }
    b.set(px, py, c);
  }
  // Portaikot
  for (const ax of [-235, -78, 78, 235]) for (const top of [true, false]) {
    const y0 = top ? 0 : CY + STAND_BOTTOM + 3, y1 = top ? CY + STAND_TOP - 2 : b.h;
    for (let y = y0; y < y1; y++) b.rect(CX + ax - 5, y, 10, 1, y % 4 === 0 ? 0x77809c : 0x555d78);
  }
  for (const ay of [-140, 0, 140]) for (const s of [-1, 1])
    for (let k = 3; k < CX - STAND_X; k++) b.rect(CX + s * (STAND_X + k), CY + ay - 5, 1, 10, k % 4 === 0 ? 0x77809c : 0x555d78);
  // Vaihtopenkit vasemmalla, toimitsijapöytä oikealla
  const rect = (x: number, y: number, w: number, h: number, c: number) => b.rect(flip ? 2 * CX - x - w : x, y, w, h, c);
  for (const s of [-1, 1]) {
    const y = CY + s * 74;
    rect(CX - SIDE - 34, y - 50, 14, 104, 0x1a1e30);
    rect(CX - SIDE - 33, y - 49, 12, 102, 0x9a6b3c);
    for (let k = 0; k < 102; k += 17) rect(CX - SIDE - 33, y - 49 + k, 12, 1, 0x6f4a28);
    rect(CX - SIDE - 33, y - 49, 3, 102, s > 0 ? 0xc22f38 : 0xe4e7ee);
  }
  rect(CX + SIDE + 12, CY - 32, 13, 64, 0x1a1e30);
  rect(CX + SIDE + 13, CY - 31, 11, 62, 0xb9c0d0);
  rect(CX + SIDE + 15, CY - 20, 6, 8, 0x2a2f48);
  rect(CX + SIDE + 15, CY + 10, 6, 8, 0xf4f4f4);
  for (const y of STAFF_Y) { rect(CX + SIDE + 28, CY + y - 7, 9, 13, 0x1a1e30); rect(CX + SIDE + 29, CY + y - 6, 7, 11, 0x6f4a28); } // toimitsijoiden tuolit
}

function drawFloor(b: Buf, color: number, ads: boolean) {
  const rnd = rng(5);
  const line = shade(0xf4f6fa, 1), L = GOAL.line;
  const near = (v: number, t: number, w: number) => Math.abs(v - t) < w / 2;
  for (let py = 0; py < b.h; py++) for (let px = 0; px < b.w; px++) {
    const x = (px + 0.5 - CX) / PX, y = (py + 0.5 - CY) / PY;
    const d = rinkDistance(x, y);
    if (d > 0) continue;
    const ay = Math.abs(y), ax = Math.abs(x);
    let k = 1;
    // Valokeilojen heijastukset, sävyt rasteroituna 16-bittiseen tyyliin
    const glow = Math.max(0, 1 - Math.hypot(ax - 4.5, (((ay + 5) % 10) - 5) * 0.8) / 3.6);
    k += Math.floor(glow * 3 + ((px + py) % 2) * 0.5) * 0.035;
    if ((py - CY + 1000) % 41 === 0) k -= 0.05; // mattojen saumat
    if (rnd() < 0.03) k -= 0.025;
    if (d > -0.4) k -= 0.12;
    let c = shade(color, k);
    // Maalialue 4x5 m ja maalivahdin alue 1x2,5 m
    const a0 = L - 3.35, a1 = L + 1.65, g0 = L - 1, g1 = L;
    if (ax < 2.5 && ay > a0 && ay < a1) c = mix(c, 0xffffff, 0.07);
    if (ax < 1.45 && ay > g0 && ay < g1) c = mix(c, 0xd23b3b, 0.45);
    const lx = 0.13, ly = 0.15;
    const box = (hw: number, y0: number, y1: number) =>
      (near(ax, hw, lx) && ay > y0 && ay < y1) || (ax < hw + lx / 2 && (near(ay, y0, ly) || near(ay, y1, ly)));
    if (near(y, 0, 0.17) || box(2.5, a0, a1) || box(1.45, g0, g1)) c = line;
    b.set(px, py, c);
  }
  // Aloituspisteet
  for (const x of [-8.5, 0, 8.5]) for (const y of [-L, 0, L]) {
    if (x === 0 && y !== 0) continue;
    const px = CX + x * PX, py = CY + y * PY;
    b.rect(px - 4, py - 1, 9, 2, line); b.rect(px - 1, py - 3, 2, 7, line);
  }
  if (!ads) return;
  const put = (s: string, y: number, scale: number, c: number, a: number) =>
    b.text(s, Math.round(CX - textWidth(s, scale) / 2), Math.round(CY + y * PY), c, scale, a);
  put('SISU-SAUNA', -6.4, 5, 0xffffff, 0.3);
  put('KIOSKI', 5, 6, 0xffe27a, 0.36);
}

function drawBoards(back: Buf, front: Buf, color: number, ads: boolean) {
  for (let py = 0; py < back.h; py++) for (let px = 0; px < back.w; px++) {
    const x = (px + 0.5 - CX) / PX, y = (py + 0.5 - CY) / PY;
    const d = rinkDistance(x, y);
    if (d < 0 || d > BOARD_T) continue;
    const [nx, ny] = rinkNormal(x, y);
    const b = ny > 0.25 ? front : back;
    const light = ny < 0 ? 0.92 - Math.abs(nx) * 0.1 : 0.78;
    const seam = Math.abs(ny) > 0.9 ? Math.abs(px - CX) % 32 === 0 : false;
    for (let h = 0; h <= BOARD_H; h++) {
      let c = shade(color, h < 2 ? light * 0.6 : seam ? light * 0.75 : light);
      if (h === BOARD_H) c = Math.abs(nx) > 0.9 && (py - CY + 1000) % 28 === 0 ? shade(color, 0.7) : shade(color, 1.05);
      b.set(px, py - h, c);
    }
    if (Math.abs(nx) > 0.9 && d > BOARD_T - 0.07) b.set(px, py - BOARD_H, shade(color, 0.6));
  }
  if (!ads) return;
  let total = -6;
  for (const [s] of ADS) total += textWidth(s) + 8 + 6;
  let x = Math.round(CX - total / 2);
  for (const [s, bg, fg] of ADS) {
    const w = textWidth(s) + 8;
    const topY = Math.round(CY - END) - BOARD_H, botY = Math.round(CY + END) - BOARD_H + 2;
    back.rect(x, topY + 1, w, 9, bg); back.text(s, x + 4, topY + 4, fg);
    front.rect(x, botY + 1, w, 9, shade(bg, 0.85)); front.text(s, x + 4, botY + 4, shade(fg, 0.9));
    x += w + 6;
  }
}

function seatFans(): Fan[] {
  const rnd = rng(42), fans: Fan[] = [];
  const aisle = (v: number, at: number[]) => at.some((a) => Math.abs(v - a) < 11);
  const xs = [-235, -78, 78, 235], ys = [-140, 0, 140];
  for (let r = 0; r < 9; r++) for (let x = -CX + 4; x < CX; x += 11) {
    const ox = x + (r % 2) * 5;
    if (aisle(ox, xs)) continue;
    if (rnd() < 0.93) fans.push(makeFan(rnd, CX + ox, Math.round(CY + STAND_TOP - 4 - r * 13), 'down'));
    if (rnd() < 0.93) fans.push(makeFan(rnd, CX + ox, Math.round(CY + STAND_BOTTOM + 17 + r * 13), 'up'));
  }
  for (const s of [-1, 1]) for (let r = 0; r < 14; r++) for (let y = STAND_TOP + 16; y < STAND_BOTTOM - 1; y += 14) {
    const oy = y + (r % 2) * 5;
    if (aisle(oy - 6, ys) || rnd() < 0.08) continue;
    fans.push(makeFan(rnd, CX + s * (STAND_X + 10 + r * 13), Math.round(CY + oy), s < 0 ? 'right' : 'left'));
  }
  return fans.sort((a, b) => a.y - b.y);
}

/** Maalikehikko. far = yläpään maali, jonka suu on katsojaan päin. Ankkuri: maaliviivan keskikohta. */
export const GOAL_ANCHOR = { x: 28, y: 40 };
/** sway = verkon poikkeama kohdassa x, y maaliviivan keskeltä, v = 0 suulla ja 1 takana. Putket pysyvät paikoillaan. */
export function buildGoal(far: boolean, sway?: (x: number, y: number, v: number) => [number, number]): Canvas {
  const b = new Buf(56, 64), H = 25, hw = Math.round(GOAL.halfW * PX);
  const dy = Math.round(GOAL.depth * PY) * (far ? -1 : 1);
  const cx = GOAL_ANCHOR.x, y = GOAL_ANCHOR.y, bw = hw - 3, bh = 14;
  const red = 0xe0383a, dark = 0x8e1f28;
  // Verkko: takaseinä ja katto
  const top = y - H, backTop = y + dy - bh, backBottom = y + dy;
  const net = (x: number, yy: number, fx = x, fy = yy) => { const cord = (fx + fy) % 3 === 0 || (fx - fy + 300) % 3 === 0; b.set(x, yy, cord ? 0xeef2fa : 0x18203c, cord ? 0.75 : 0.3); };
  const y0 = Math.min(top, backTop), y1 = Math.max(y, backBottom);
  const inside = (x: number, yy: number) => {
    // reuna kapenee taaksepäin
    const t = far ? Math.min(1, Math.max(0, (y - yy) / -dy)) : Math.min(1, Math.max(0, (yy - y) / dy));
    return yy >= y0 && yy <= y1 && Math.abs(x) <= hw - 3 * t;
  };
  const give = sway ? 9 : 0; // heiluva verkko pullistuu putkien yli
  for (let yy = y0 - give; yy <= y1 + give; yy++) for (let x = -hw - give; x <= hw + give; x++) {
    if (!sway) { if (inside(x, yy)) net(cx + x, yy); continue; }
    const v = far ? (y - yy) / (y - y0) : (yy - y0) / (y1 - y0), [mx, my] = sway(x, yy - y, Math.min(1, Math.max(0, v)));
    const fx = Math.round(x - mx), fy = Math.round(yy - my);
    if (inside(fx, fy)) net(cx + x, yy, cx + fx, fy);
  }
  const back = () => {
    b.line(cx - bw, backBottom, cx + bw, backBottom, dark); b.line(cx - bw, backTop, cx + bw, backTop, dark);
    for (const s of [-1, 1]) {
      b.line(cx + s * bw, backTop, cx + s * bw, backBottom, dark);
      b.line(cx + s * hw, top, cx + s * bw, backTop, dark);
      b.line(cx + s * hw, y, cx + s * bw, backBottom, dark);
    }
  };
  const mouth = () => {
    for (const s of [-1, 1]) { b.rect(cx + s * hw - 1, top, 2, H + 1, red); b.rect(cx + s * hw - 1, top, 1, H, 0xff7a70); }
    b.rect(cx - hw - 1, top, hw * 2 + 2, 2, red); b.rect(cx - hw, top, hw * 2, 1, 0xff7a70);
  };
  if (far) { back(); mouth(); } else { mouth(); back(); }
  return b.toCanvas();
}
