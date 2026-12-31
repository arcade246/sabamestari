// Taktiikat: mihin pallottomat pelaajat liikkuvat, kun oma joukkue avaa peliä omalta puoliskolta.
// Koordinaatit ovat joukkueen omia: hyökkäyssuunta on -y, oma maali kohdassa y = +GOAL.line.
import { GOAL } from './config.ts';
import { clearance, goTo, type Command } from './ai.ts';
import { DT, padOf, random, type Player, type Team, type World } from './sim.ts';
import { planBuild, planRunner, planStyle } from './plans.ts';

export type Tactic = 0 | 1; // 0 = vanha kiinteä muoto, 1 = perustaktiikka: alakolmio
export type Spot = { x: number; y: number };
export type OpenState = {
  at: number;                 // viimeksi päivitetty (pelin aika)
  on: boolean;
  low: number; side: 1 | -1;  // alin puolustaja (3 tai 4) ja toisen puolustajan laita
  spots: Record<string, Spot & { until: number }>; // valitut paikat pysyvät hetken, jotta juoksu ei poukkoile
  run: { up: boolean; to: Spot; wall: 1 | -1 };    // karkaava laituri: ylös kohteeseen, laitaa pitkin alas
  oval: { dir: 1 | -1; spot: Spot | null; until: number; next: number }; // sentterin kierros ja välipysähdys
  mid: { at: number; stall: number; by: number; last: number; up: boolean; to: Spot; t: number; wait: number; next: number }; // laiturin juoksu keskialueelta, by = juoksija (-1 = ei juoksua)
  corner: CornerState;
};
/** Kulmapelin muisti: side = pallon puoli, jobs[pelaaja] = tehtävä. */
export type CornerJob = 'far' | 'front' | 'point' | 'low' | 'near';
export type CornerState = { at: number; on: boolean; side: 1 | -1; key: string; jobs: Record<number, CornerJob> };
export const newOpen = (): OpenState => ({ at: -1, on: false, low: 4, side: -1, spots: {}, run: { up: true, to: { x: 0, y: -12.5 }, wall: 1 }, oval: { dir: 1, spot: null, until: 0, next: 0 },
  mid: { at: -1, stall: 0, by: -1, last: 2, up: true, to: { x: 0, y: 0 }, t: 0, wait: 0, next: 0 },
  corner: { at: -1, on: false, side: 1, key: '', jobs: {} } });

export const OPEN = {
  edge: 5, middle: 3.5,           // puolustajan pallo laidassa / keskellä (m keskilinjasta)
  wall: 9, high: 3, deep: 12,     // laitapelaajien paikka ja korkeuden rajat
  corner: { x: 7.6, y: -15 }, goal: { x: 1.6, y: -12.5 }, turn: -4, // laiturin juoksun kohteet ja kääntöpaikka alhaalla
  oval: { x: 8.7, y: 5, mid: 0.5, ahead: 0.75 },                    // sentterin ovaali
  stay: 1.3, wait: 2.2, free: 3.2, // välipysähdyksen kesto ja väli (s), vaadittu tyhjä tila (m)
  hold: 0.5,                      // paikan valinta pysyy näin kauan (s)
};

/** Laiturin juoksut keskialueelta, kun hyökkäys pysähtyy. on = false palauttaa pelin entiseen muotoonsa. */
export const RUNS = {
  on: true,
  zone: 4.5, slow: 1.5, stall: 0.3, // keskialueen puolikas (m), hitaampi eteneminen on pysähtymistä (m/s), ja näin kauan (s)
  corner: { x: 7.8, y: -15 }, goal: { x: 1.4, y: -12.8 }, // juoksun kohteet
  wait: 0.8, most: 4.5, rest: 0.8, // odotus perillä, juoksun enimmäiskesto ja tauko ennen seuraavaa (s)
  wall: 8.8, back: -5,             // paluu laitaa pitkin tälle korkeudelle
};

/** Kulmapeli: oma pallo hyökkäyskulmassa. on = false palauttaa entisen muodon. */
export const CORNER = {
  on: true,
  enter: { x: 4.5, y: -11 }, leave: { x: 2.5, y: -9 }, // alkaa, kun pallo on tätä laidempana ja ylempänä, ja loppuu vasta väljemmillä rajoilla
  far: { x: 7.4, y: -16 },     // vastakkainen laituri: takakulma, johon voi syöttää maalin takaa
  front: 4,                    // maalin edusta (m maalista)
  point: { x: 9.2, y: -6.7 },  // pallon puolen puolustaja: laidassa ylemmän kolmanneksen rajalla
  low: { x: 0.8, y: -1 },      // toinen puolustaja: kentän keskellä alimpana
  keep: { x: 5, y: -4 },       // muoto pysyy, kun pallo syötetään laitaan nousseelle pakille
  pass: 0.12, slap: 0.45,      // tekoäly: syöttö kulmasta päätöstä kohti, suora lämäri siniviivalta
};

const flip = (t: Team) => (t === 'home' ? 1 : -1);
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
export const sign = (v: number) => (v < 0 ? -1 : 1) as 1 | -1;

/** Kulkeeko suora linja oman maalin läpi? */
export function throughNet(a: Spot, b: Spot, pad = 0.35) {
  for (let i = 0; i <= 16; i++) {
    const x = a.x + ((b.x - a.x) * i) / 16, y = a.y + ((b.y - a.y) * i) / 16;
    if (Math.abs(x) < GOAL.halfW + pad && y > GOAL.line - pad && y < GOAL.line + GOAL.depth + pad) return true;
  }
  return false;
}

export type View = { m: number; team: Player[]; foes: Spot[]; ball: Spot; holder: Player | null; heldBy: number; focus: Spot };
export function look(w: World, side: Team): View {
  const m = flip(side), own = (q: Spot) => ({ x: q.x * m, y: q.y * m }), b = w.ball;
  const team = w.players.filter((p) => p.team === side && p.role !== 'G');
  const at = b.owner ?? (w.restart && w.restart.team === side ? w.restart.taker : b.kind === 'pass' ? w.passTarget : null);
  const holder = at === null || w.players[at].team !== side ? null : w.players[at];
  return { m, team, holder, heldBy: holder ? team.indexOf(holder) : -1, ball: own(b), focus: own(holder && b.owner === null && !w.restart ? holder : b),
    foes: w.players.filter((p) => p.team !== side && p.role !== 'G' && !p.out && p.down <= 0).map(own) };
}
export const openness = (v: View, s: Spot) => Math.min(5, ...v.foes.map((f) => gap(f, s)));
export const lane = (v: View, a: Spot, b: Spot) => Math.min(2, clearance(v.foes, a, b));

/** Alakolmion jako: kuka on alin ja kummassa laidassa toinen puolustaja on. */
function assign(s: OpenState, v: View) {
  const h = v.heldBy, x = v.focus.x, own = (n: number) => (n === 3 ? -1 : 1) as 1 | -1;
  if (h === 3 || h === 4) {
    if (Math.abs(x) > OPEN.edge) { s.low = 7 - h; s.side = sign(x); }              // laidassa: toinen puolustaja alimmaksi
    else if (Math.abs(x) < OPEN.middle) { s.low = h; s.side = own(7 - h); }        // keskellä: itse alin, toinen omaan laitaansa
  } else if ((h === 0 || h === 2) && Math.abs(x) > OPEN.middle) {
    const t = sign(x); s.side = -t as 1 | -1; s.low = t < 0 ? 3 : 4;               // laituri kolmion kärjessä: sen puolen puolustaja alin
  } else if (!s.on) {
    const [a, b] = [v.team[3], v.team[4]];
    s.low = a.y * v.m > b.y * v.m ? 3 : 4; s.side = own(7 - s.low);
  }
}

/** Valitse paras paikka ehdokkaista. Edellinen valinta pysyy hetken ja saa pienen edun. */
export function choose(w: World, s: OpenState, key: string, list: Spot[], score: (q: Spot) => number): Spot {
  const old = s.spots[key];
  if (old && w.time < old.until) return old;
  let best = -1e9, pick = list[0];
  for (const q of list) {
    const k = score(q) + (old && gap(old, q) < 1.2 ? 0.5 : 0);
    if (k > best) { best = k; pick = q; }
  }
  s.spots[key] = { x: pick.x, y: pick.y, until: w.time + OPEN.hold };
  return pick;
}

const LOW: Spot[] = [-4, -2, 0, 2, 4].map((x) => ({ x, y: 13 })).concat([-3, 0, 3].map((x) => ({ x, y: 18.6 })), [-3, 0, 3].map((x) => ({ x, y: 10.5 })));

/** Alin: maalin eteen tai taakse sinne, minne pallollinen voi syöttää ja mistä pääsee vastakkaiseen laitaan. */
function lowSpot(w: World, s: OpenState, v: View, p: Player): Spot {
  const me = { x: p.x * v.m, y: p.y * v.m }, far = { x: -s.side * OPEN.wall, y: 8 }, deepest = Math.min(12.9, v.focus.y + 1);
  return choose(w, s, 'low', LOW, (q) => (throughNet(v.focus, q) ? -4 : 0) + (q.y < deepest ? -3 : 0)
    + 1.4 * lane(v, v.focus, q) + 0.5 * Math.min(4, openness(v, q)) + 0.35 * lane(v, q, far)
    - 0.08 * gap(me, q) - (gap(v.focus, q) < 4 ? 1.5 : 0) - 0.05 * Math.max(0, gap(v.focus, q) - 8));
}

/** Kolmion ylempi reunapelaaja: aivan laidassa, linja alimmalta ja mieluiten myös suoraan pallolliselta kentän poikki. */
function wallSpot(w: World, s: OpenState, v: View, side: 1 | -1, p: Player): Spot {
  const low = v.team[s.low], from = { x: low.x * v.m, y: low.y * v.m }, me = { x: p.x * v.m, y: p.y * v.m };
  const base = clamp(v.focus.y * 0.4 + 3.5, OPEN.high + 1, 10);
  const list = Array.from({ length: 7 }, (_, i) => ({ x: side * OPEN.wall, y: OPEN.high + ((OPEN.deep - OPEN.high) * i) / 6 }));
  return choose(w, s, `wall${side}`, list, (q) => lane(v, from, q) + 1.1 * lane(v, v.focus, q) - (throughNet(v.focus, q) ? 1 : 0)
    + 0.4 * openness(v, q) - 0.22 * Math.abs(q.y - base) - 0.05 * gap(me, q));
}

/** Karkaava laituri: kohti pallon puolen kulmaa, alimman pallolla maalille. Kulmasta laitaa pitkin alas ja uusi juoksu. */
function runSpot(s: OpenState, v: View, p: Player): Spot & { fast: boolean } {
  const r = s.run, me = { x: p.x * v.m, y: p.y * v.m };
  if (r.up) {
    if (me.y > -9) { // kohde vaihtuu vielä, jos pallo siirtyy kolmiossa
      const centre = Math.abs(v.focus.x) < OPEN.middle;
      r.to = centre ? { x: (Math.abs(me.x) > 1 ? sign(me.x) : -s.side) * OPEN.goal.x, y: OPEN.goal.y } : { x: sign(v.focus.x) * OPEN.corner.x, y: OPEN.corner.y };
    }
    if (gap(me, r.to) < 1.6) { r.up = false; r.wall = Math.abs(me.x) > 3 ? sign(me.x) : (p.role === 'LW' ? -1 : 1); }
  } else if (me.y > OPEN.turn - 0.8) r.up = true;
  if (r.up) return { ...r.to, fast: true };
  // Ensin laitaan, sitten sitä pitkin alas
  return { x: r.wall * OPEN.wall, y: Math.abs(me.x - r.wall * OPEN.wall) > 2.5 ? Math.min(me.y + 2, OPEN.turn) : OPEN.turn, fast: false };
}

/** Sentteri kiertää keskialueella laidasta laitaan ja poikkeaa vapaaseen tilaan kolmion väliin tai laitaan. */
function centreSpot(w: World, s: OpenState, v: View, p: Player): Spot {
  const o = s.oval, me = { x: p.x * v.m, y: p.y * v.m }, { x: a, y: b, mid, ahead } = OPEN.oval;
  if (o.spot && (w.time > o.until || openness(v, o.spot) < 2)) { o.spot = null; o.next = w.time + OPEN.wait; }
  if (!o.spot && w.time > o.next) {
    o.next = w.time + 0.4;
    let best = 0;
    for (const q of [{ x: -2.5, y: 7.5 }, { x: 0, y: 6.5 }, { x: 2.5, y: 7.5 }, { x: -OPEN.wall, y: 0.5 }, { x: OPEN.wall, y: 0.5 }]) {
      const free = openness(v, q), pass = lane(v, v.focus, q);
      if (free < OPEN.free || pass < 1.1 || gap(q, v.focus) < 4 || gap(me, q) > 9 || v.team.some((t) => t !== p && !t.out && gap({ x: t.x * v.m, y: t.y * v.m }, q) < 3)) continue;
      const k = free + pass - 0.15 * gap(me, q);
      if (k > best) { best = k; o.spot = q; o.until = w.time + OPEN.stay + gap(me, q) / 7; }
    }
  }
  if (o.spot) return { ...o.spot };
  const at = Math.atan2((me.y - mid) / b, me.x / a), on = (d: 1 | -1) => ({ x: a * Math.cos(at + d * ahead), y: mid + b * Math.sin(at + d * ahead) });
  if (openness(v, on(o.dir)) < 1.6 && openness(v, on(-o.dir as 1 | -1)) > 3) o.dir = -o.dir as 1 | -1; // edessä vastustaja: toiseen suuntaan
  const to = on(o.dir);
  // Pois vastustajien luota
  for (const f of v.foes) {
    const d = gap(f, me) || 1e-6;
    if (d < 3) { to.x += ((me.x - f.x) / d) * (3 - d); to.y += ((me.y - f.y) / d) * (3 - d); }
  }
  return { x: clamp(to.x, -9.1, 9.1), y: clamp(to.y, -6, 9) };
}

/** Avauspelin liike pelaajalle p, tai null jos taktiikka ei ole nyt käytössä. */
export function openPlay(w: World, p: Player): Command | null {
  const s = w.open[p.team];
  if (w.tactic[p.team] !== 1 || !w.ai || w.restart?.kind === 'free') { s.on = false; return null; }
  const v = look(w, p.team);
  if (s.at !== w.time) {
    if (w.time - s.at > 0.1) { s.on = false; s.spots = {}; s.run.up = true; s.oval.spot = null; } // pallo oli välissä muualla
    const on = v.focus.y > (s.on ? -1 : 0.5);
    if (on) assign(s, v);
    s.on = on; s.at = w.time;
  }
  if (!s.on) return null;
  // Sentteri paikkaa jäähyllä tai vaihdossa olevan. Ensin täytetään kolmio, viimeisenä karkaaja.
  const t = v.team, fit = (n: number) => !t[n].out && !t[n].changing && t[n].down <= 0;
  const winger = s.side > 0 ? 0 : 2, jobs: [string, number][] = [['low', s.low], ['back', 7 - s.low], ['wing', winger], ['run', 2 - winger]];
  const me = t.indexOf(p), hole = jobs.slice(0, 3).find(([, n]) => !fit(n));
  const job = me === 1 ? (hole && fit(1) ? hole[0] : 'centre') : jobs.find(([, n]) => n === me)![0];
  let to: Spot, sprint = p.energy > 0.4 ? 6 : 99; // väsynyt säästää voimiaan
  if (job === 'low') to = lowSpot(w, s, v, p);
  else if (job === 'back') to = wallSpot(w, s, v, s.side, p);
  else if (job === 'wing') to = wallSpot(w, s, v, -s.side as 1 | -1, p);
  else if (job === 'run') { const r = runSpot(s, v, p); to = r; sprint = r.fast && p.energy > 0.68 ? 5 : 99; }
  else { to = centreSpot(w, s, v, p); sprint = 99; }
  // Oman maalin ympäri, ei läpi
  const from = { x: p.x * v.m, y: p.y * v.m };
  if (throughNet(from, to, 0.5)) to = { x: sign(Math.abs(from.x) > 0.6 ? from.x : to.x) * 2.3, y: Math.abs(from.x) > 1.7 ? to.y : from.y > GOAL.line ? 18.6 : 15 };
  const moving = job === 'run' || (job === 'centre' && !s.oval.spot);
  return goTo(p, to.x * v.m, to.y * v.m, sprint, moving ? 0.1 : 0.4, moving ? 0.5 : 1.6);
}

/** Päivittää keskialueen juoksun kerran askeleessa: aloitus, kohde, katkaisu ja paluu. */
function updateMid(w: World, team: Team) {
  const s = w.open[team].mid, v = look(w, team);
  if (w.time - s.at > 0.1) { s.by = -1; s.stall = 0; } // pallo oli välissä muualla
  s.at = w.time;
  const { x, y } = v.focus, b = w.ball, human = padOf(w, team)?.controlled ?? -1;
  if (s.by >= 0) {
    const p = v.team[s.by], me = { x: p.x * v.m, y: p.y * v.m };
    s.t += DT;
    if (p.out || p.changing || p.down > 0 || w.players.indexOf(p) === human || v.holder === p) { s.by = -1; s.next = w.time + RUNS.rest; return; }
    if (s.up) {
      if (gap(me, s.to) < 1.4) s.wait += DT;
      if (s.wait > RUNS.wait || s.t > RUNS.most) s.up = false;
    } else if (me.y > Math.min(RUNS.back, y - 1) || y < -RUNS.zone - 2) { s.by = -1; s.next = w.time + RUNS.rest; }
    return;
  }
  if (!v.holder || Math.abs(y) > RUNS.zone) { s.stall = 0; return; }
  // Syöttö sivulle tai taakse käynnistää juoksun heti, pallollisen pysähtyminen hetken päästä
  if (b.owner === null) { if (b.kind === 'pass' && -b.vy * v.m < 0.35 * Math.hypot(b.vx, b.vy)) s.stall = RUNS.stall; }
  else s.stall = -v.holder.vy * v.m < RUNS.slow ? s.stall + DT : 0;
  if (s.stall < RUNS.stall || w.time < s.next) return;
  let best = -1e9;
  for (const n of [0, 2]) {
    const p = v.team[n], me = { x: p.x * v.m, y: p.y * v.m }, side = n === 0 ? -1 : 1;
    if (p === v.holder || p.out || p.changing || p.down > 0 || p.energy < 0.25 || w.players.indexOf(p) === human) continue;
    for (const to of [{ x: side * RUNS.corner.x, y: RUNS.corner.y }, { x: side * RUNS.goal.x, y: RUNS.goal.y }, { x: -side * RUNS.corner.x, y: RUNS.corner.y }]) {
      const k = lane(v, { x, y }, to) + 0.4 * openness(v, to) - 0.06 * gap(me, to) + (n === s.last ? 0 : 0.8) + random(w) * 2;
      if (k > best) { best = k; s.by = n; s.to = to; }
    }
  }
  if (s.by >= 0) { s.last = s.by; s.up = true; s.t = s.wait = 0; }
}
/** Ensin laitaan ja sitä pitkin alas. */
function downWall(p: Player, m: number, fast: number): Command {
  const x = p.x * m, y = p.y * m, wall = (Math.abs(x) > 2.5 ? sign(x) : p.role === 'LW' ? -1 : 1) * RUNS.wall;
  return goTo(p, wall * m, (Math.abs(x - wall) > 2 ? y + 3 : y + 6) * m, fast, 0.1, 0.5);
}
/** Laiturin liike keskialueen juoksussa: toinen juoksee, toinen pitää leveyttä. null = tavallinen muoto. */
export function midPlay(w: World, p: Player): Command | null {
  if (!RUNS.on || w.tactic[p.team] !== 1 || !w.ai || w.restart) return null;
  const s = w.open[p.team].mid, m = flip(p.team);
  if (s.at !== w.time) updateMid(w, p.team);
  if (s.by < 0 || (p.role !== 'LW' && p.role !== 'RW')) return null;
  const me = w.players.filter((q) => q.team === p.team && q.role !== 'G').indexOf(p), sprint = p.energy > 0.35 ? 3 : 99;
  if (me === s.by) return s.up ? goTo(p, s.to.x * m, s.to.y * m, sprint, 0.2, 0.8) : downWall(p, m, 99);
  return goTo(p, (me === 0 ? -1 : 1) * RUNS.wall * m, clamp(w.ball.y * m - 1.5, -8, 4) * m, 6, 0.4, 1.6);
}
/** Pallo menetettiin kesken juoksun: juoksija palaa laitaa pitkin alemmas ennen puolustuspaikkaansa. */
export function midRetreat(w: World, p: Player): Command | null {
  const s = w.open[p.team].mid, m = flip(p.team);
  if (!RUNS.on || s.by < 0 || w.time - s.at > 3 || w.players.filter((q) => q.team === p.team && q.role !== 'G').indexOf(p) !== s.by || p.y * m > RUNS.back) return null;
  return downWall(p, m, p.energy > 0.3 ? 0 : 99);
}
/** Keskialueelta juoksuun lähtenyt laituri, jolle voi syöttää. */
export function midRunner(w: World, team: Team): Player | null {
  if (planStyle(w, team)) return planRunner(w, team);
  const s = w.open[team].mid;
  if (!RUNS.on || s.by < 0 || !s.up || w.time - s.at > 0.05) return null;
  const q = w.players.filter((p) => p.team === team && p.role !== 'G')[s.by];
  return q.y * flip(team) < -6 ? q : null;
}

// ---------- Kulmapeli ----------
/** Jakaa tehtävät kerran askeleessa. Pallollisen tehtävän ottaa pallon puolen laituri. point = kuka tahansa pallollinen kelpaa laitaan nousseeksi (plans.ts). */
export function updateCorner(w: World, team: Team, point = false) {
  const s = w.open[team].corner, v = look(w, team), { x, y } = v.focus;
  if (w.time - s.at > 0.1) s.on = false;
  s.at = w.time;
  const edge = s.on ? CORNER.leave : CORNER.enter, behind = y < -GOAL.line;
  // Maalin takana kulkeva pallo pitää muodon koossa, vaikka se on hetken keskellä
  // Syöttö laitaan nousseelle pakille ei pura muotoa: muut jäävät maalille ja kulmiin vetoa varten
  const up = s.on && (v.heldBy === 3 || v.heldBy === 4 || point) && y < CORNER.keep.y && Math.abs(x) > CORNER.keep.x;
  s.on = v.holder !== null && (up || (y < edge.y && (Math.abs(x) > edge.x || (s.on && behind))));
  if (!s.on) { s.key = ''; return; }
  const side = Math.abs(x) > CORNER.enter.x || !s.key ? sign(x) : s.side;
  const fit = v.team.map((p, i) => i !== v.heldBy && !p.out && !p.changing && p.down <= 0);
  const high = up && y > CORNER.enter.y, key = `${side}${v.heldBy}${high}${fit.map(Number).join('')}`;
  if (key === s.key) return;
  s.key = key; s.side = side; s.jobs = {};
  const near = side < 0 ? 0 : 2, nearD = side < 0 ? 3 : 4;
  // Kuka sopii mihinkin, paras ensin
  const want: [CornerJob, number[]][] = [['low', [7 - nearD, nearD, 1, near]], ['far', [2 - near, 1, near]], ['front', [1, near, 2 - near]], high ? ['near', [near, 1, 2 - near]] : ['point', [nearD, near, 1]]];
  for (const [job, order] of want) { const n = order.find((k) => fit[k] && !(k in s.jobs)); if (n !== undefined) s.jobs[n] = job; }
}
const cornerOn = (w: World, team: Team) => CORNER.on && w.open[team].corner.on && w.time - w.open[team].corner.at < 0.05;
/** Pelaajan tehtävä kulmapelissä, tai null. */
export function cornerJob(w: World, p: Player): CornerJob | null {
  return cornerOn(w, p.team) ? w.open[p.team].corner.jobs[w.players.filter((q) => q.team === p.team && q.role !== 'G').indexOf(p)] ?? null : null;
}
/** Pallottoman paikka, kun oma pallo on hyökkäyskulmassa. null = tavallinen muoto. */
export function cornerPlay(w: World, p: Player): Command | null {
  if (!CORNER.on || w.restart) return null;
  if (w.open[p.team].corner.at !== w.time) updateCorner(w, p.team);
  const job = cornerJob(w, p);
  if (!job) return null;
  const s = w.open[p.team].corner, m = flip(p.team), me = { x: p.x * m, y: p.y * m }, sway = Math.sin(w.time * 1.3 + p.number);
  let to: Spot;
  if (job === 'point') to = { x: s.side * CORNER.point.x, y: CORNER.point.y + sway * 0.4 };
  else if (job === 'low') to = { x: s.side * CORNER.low.x, y: CORNER.low.y };
  else if (job === 'front') to = { x: -s.side * 0.4 + sway * 0.8, y: -GOAL.line + CORNER.front + Math.cos(w.time * 0.9) * 0.6 };
  else if (job === 'near') to = { x: s.side * CORNER.far.x, y: CORNER.far.y + 1.5 };
  else to = { x: -s.side * CORNER.far.x, y: CORNER.far.y + sway * 0.5 };
  // Takakulmaan kierretään maalin edestä eikä juosta maalin läpi
  if (job === 'far' && me.x * s.side > -1.5 && me.y < -GOAL.line + 1.5) to = { x: -s.side * 2.5, y: -GOAL.line + 2 };
  return goTo(p, to.x * m, to.y * m, p.energy > 0.3 ? 4 : 99, 0.35, 1.2);
}
/** Laitaan nousseen pakin paikka: siitä saa vetää lämärin suoraan syötöstä. */
export function atPoint(w: World, p: Player): boolean {
  const x = p.x * flip(p.team), y = p.y * flip(p.team);
  return cornerOn(w, p.team) && (p.role === 'LD' || p.role === 'RD' || planStyle(w, p.team) !== null) && Math.abs(x) > CORNER.keep.x && y > -11 && y < CORNER.keep.y;
}
/** Kulmapelin pelaaja annetussa tehtävässä. */
export function cornerMate(w: World, team: Team, job: CornerJob): Player | null {
  if (!cornerOn(w, team)) return null;
  const s = w.open[team].corner, n = Object.keys(s.jobs).find((k) => s.jobs[+k] === job);
  return n === undefined ? null : w.players.filter((q) => q.team === team && q.role !== 'G')[+n];
}

/** Onko joukkue juuri nyt avaamassa peliä taktiikan mukaan? */
export const opening = (w: World, team: Team) => (planStyle(w, team) ? planBuild(w, team) : w.open[team].on && w.time - w.open[team].at < 0.05);

/** Karkaava laituri, jolle pallollinen voi avata pitkän syötön. */
export function runner(w: World, team: Team): Player | null {
  if (planStyle(w, team)) return planRunner(w, team);
  const s = w.open[team];
  if (!opening(w, team) || !s.run.up) return null;
  const q = w.players.filter((p) => p.team === team && p.role !== 'G')[s.side > 0 ? 2 : 0];
  return q.out || q.changing || q.down > 0 || q.y * flip(team) > -3 ? null : q;
}

// ---------- Pallottomana ----------
/** Puolustuksen muisti: karvaaja ja kenellä on mikin neliön kulma (0-1 ylhäällä vasen ja oikea, 2-3 alhaalla). */
export type BoxState = { head: number; until: number; corner: Record<number, number> };
export const newBox = (): BoxState => ({ head: -1, until: 0, corner: {} });

export const BOX = {
  mark: 2, press: 3.6,              // etäisyys kolmion yläpelaajasta (m), ja pallollisesta, jota karvaaja jo prässää
  highX: 6.5, lowX: 4.2, depth: 7.5, // iso neliö vastustajan päässä: leveydet ja korkeus
  smallX: 3.4, smallLowX: 2.5, smallDepth: 4.6, // pieni neliö omalla alueella
  blend: 3,                         // neliö pienenee näin monen metrin matkalla keskiviivan molemmin puolin
  hold: 0.5, wrong: 5,              // kulmajako pysyy (s), hyökkääjä alhaalla tai puolustaja ylhäällä maksaa (m)
  reach: 3.6, tight: 0.55,          // kulman lähellä olevan vastustajan vartiointi: etäisyys (m) ja osuus
  distance: 4.7,                    // karvaajan etäisyys sisäänlyönnistä
};

/** Neliön kulmat omissa koordinaateissa (oma maali +y). ball = pallo tai sen vastaanottaja, carrier = pallollinen vastustaja. */
export function boxCorners(ball: Spot, foes: Spot[], carrier: Spot | null): Spot[] {
  const deepest = Math.min(...foes.map((f) => f.y));
  const small = clamp((ball.y + BOX.blend) / (2 * BOX.blend), 0, 1), mix = (a: number, b: number) => a + (b - a) * small;
  // Iso neliö: yläkulmat 2 metrin päässä kolmion yläpelaajista, heidän ja oman maalin välissä
  const high = ([-1, 1] as const).map((s) => {
    let top: Spot | null = null;
    // Kolmion yläpelaaja on laidassa hieman palloa ylempänä. Keskialueella käyvä sentteri ja karkaaja eivät kelpaa.
    const off = (f: Spot) => Math.abs(f.y - ball.y - 3) + Math.max(0, 8 - Math.abs(f.x));
    for (const f of foes) if (f.x * s > 4 && f.y < -2 && (f.y > deepest + 1 || f === carrier) && (!top || off(f) < off(top))) top = f;
    if (!top) return { x: s * BOX.highX, y: clamp(ball.y + 5, -8, 0.5) };
    const d = top === carrier ? BOX.press : BOX.mark, l = Math.hypot(top.x * 0.55, GOAL.line - top.y);
    return { x: top.x - (top.x * 0.55 * d) / l, y: top.y + ((GOAL.line - top.y) * d) / l };
  });
  const mid = (high[0].y + high[1].y) / 2, up = clamp(ball.y * 0.3 + 6, 6, 9.2);
  const low = ([-1, 1] as const).map((s) => {
    // Alakulma ei päästä karkaajaa kauas selustaansa
    const behind = Math.max(-9, ...foes.filter((f) => f.x * s > -1).map((f) => f.y - 2.5));
    return { x: s * BOX.lowX + ball.x * 0.2, y: clamp(Math.max(mid + BOX.depth, behind), 1, 10) };
  });
  const cx = ball.x * 0.35;
  return [...high.map((q, i) => ({ x: mix(q.x, cx + (i ? 1 : -1) * BOX.smallX), y: mix(q.y, up) })),
    ...low.map((q, i) => ({ x: mix(q.x, cx * 0.7 + (i ? 1 : -1) * BOX.smallLowX), y: mix(q.y, Math.min(13.6, up + BOX.smallDepth)) }))];
}

/** Puolustajan liike neliössä, tai null jos taktiikka ei ole käytössä. press = pallollista prässäävä pelaaja. */
export function boxPlay(w: World, p: Player, press: Player | null): Command | null {
  if (w.defence[p.team] !== 1 || !w.ai) return null;
  const s = w.box[p.team], m = flip(p.team), own = (q: Spot) => ({ x: q.x * m, y: q.y * m }), b = w.ball, slot = (q: Player) => w.players.indexOf(q);
  const holder = b.owner !== null ? w.players[b.owner] : !w.restart && b.kind === 'pass' && w.passTarget !== null ? w.players[w.passTarget] : null;
  const foe = holder && holder.team !== p.team ? holder : null, ball = own(foe && b.owner === null ? foe : b);
  const foes = w.players.filter((q) => q.team !== p.team && q.role !== 'G' && !q.out), at = foes.map(own), corners = boxCorners(ball, at, foe ? at[foes.indexOf(foe)] ?? null : null);
  const men = w.players.filter((q) => q.team === p.team && q.role !== 'G' && !q.out && !q.changing), isBack = (q: Player) => q.role === 'LD' || q.role === 'RD';
  let head = press;
  if (!head || !men.includes(head)) {
    let best = 1e9;
    for (const q of men) {
      const d = gap(own(q), ball) + (isBack(q) && ball.y < 0 ? 6 : 0) - (slot(q) === s.head ? 1.5 : 0);
      if (d < best) { best = d; head = q; }
    }
  }
  if (!head) return null;
  const h = slot(head), box = men.filter((q) => q !== head);
  if (h !== s.head || w.time > s.until || w.time < s.until - 1 || box.some((q) => !(slot(q) in s.corner))) {
    // Jaa kulmat niin, että matkaa tulee vähiten. Vajaalla jäävät tyhjiksi ne, joista on vähiten haittaa: ylhäältä pallon vastapuoli.
    const order = box.length === 4 ? [0, 1, 2, 3] : box.length === 3 ? [ball.x < 0 ? 0 : 1, 2, 3] : [2, 3];
    let best = 1e9;
    const go = (k: number, used: number[], cost: number) => {
      if (cost >= best) return;
      if (k === box.length) { best = cost; s.corner = Object.fromEntries(used.map((c, i) => [slot(box[i]), c])); return; }
      for (const c of order) if (!used.includes(c)) {
        const d = gap(own(box[k]), corners[c]) + (isBack(box[k]) !== c > 1 ? BOX.wrong : 0);
        go(k + 1, [...used, c], cost + d * d - (s.corner[slot(box[k])] === c ? 4 : 0) + 4);
      }
    };
    go(0, [], 0);
    s.head = h; s.until = w.time + BOX.hold;
  }
  if (p === head) {
    // Karvaaja pallon ja oman maalin väliin. Varsinainen prässi pallollista vastaan on ai.ts:ssä.
    const d = w.restart ? BOX.distance : 1.6, l = Math.hypot(ball.x, GOAL.line - ball.y) || 1;
    return goTo(p, (ball.x - (ball.x * d) / l) * m, (ball.y + ((GOAL.line - ball.y) * d) / l) * m, 4, 0.3, 1);
  }
  const c = corners[s.corner[slot(p)] ?? 2], to = { ...c }, low = (s.corner[slot(p)] ?? 2) > 1;
  // Kulman lähellä oleva vastustaja otetaan vartioon maalin puolelta, muodostelmaa rikkomatta
  let mark: Spot | null = null, best = low || ball.y > 0 ? BOX.reach : 0;
  at.forEach((f, i) => { if (foes[i] !== foe && gap(f, c) < best) { best = gap(f, c); mark = f; } });
  if (mark) { const f: Spot = mark; to.x += (f.x * 0.92 - to.x) * BOX.tight; to.y += (f.y + 0.9 - to.y) * BOX.tight; }
  return goTo(p, to.x * m, to.y * m, p.energy > 0.35 ? 4 : 99);
}
