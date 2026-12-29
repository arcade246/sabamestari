// Taktiikat: mihin pallottomat pelaajat liikkuvat, kun oma joukkue avaa peliä omalta puoliskolta.
// Koordinaatit ovat joukkueen omia: hyökkäyssuunta on -y, oma maali kohdassa y = +GOAL.line.
import { GOAL } from './config.ts';
import { clearance, goTo, type Command } from './ai.ts';
import type { Player, Team, World } from './sim.ts';

export type Tactic = 0 | 1; // 0 = vanha kiinteä muoto, 1 = perustaktiikka: alakolmio
type Spot = { x: number; y: number };
export type OpenState = {
  at: number;                 // viimeksi päivitetty (pelin aika)
  on: boolean;
  low: number; side: 1 | -1;  // alin puolustaja (3 tai 4) ja toisen puolustajan laita
  spots: Record<string, Spot & { until: number }>; // valitut paikat pysyvät hetken, jotta juoksu ei poukkoile
  run: { up: boolean; to: Spot; wall: 1 | -1 };    // karkaava laituri: ylös kohteeseen, laitaa pitkin alas
  oval: { dir: 1 | -1; spot: Spot | null; until: number; next: number }; // sentterin kierros ja välipysähdys
};
export const newOpen = (): OpenState => ({ at: -1, on: false, low: 4, side: -1, spots: {}, run: { up: true, to: { x: 0, y: -12.5 }, wall: 1 }, oval: { dir: 1, spot: null, until: 0, next: 0 } });

export const OPEN = {
  edge: 5, middle: 3.5,           // puolustajan pallo laidassa / keskellä (m keskilinjasta)
  wall: 9, high: 3, deep: 12,     // laitapelaajien paikka ja korkeuden rajat
  corner: { x: 7.6, y: -15 }, goal: { x: 1.6, y: -12.5 }, turn: -4, // laiturin juoksun kohteet ja kääntöpaikka alhaalla
  oval: { x: 8.7, y: 5, mid: 0.5, ahead: 0.75 },                    // sentterin ovaali
  stay: 1.3, wait: 2.2, free: 3.2, // välipysähdyksen kesto ja väli (s), vaadittu tyhjä tila (m)
  hold: 0.5,                      // paikan valinta pysyy näin kauan (s)
};

const flip = (t: Team) => (t === 'home' ? 1 : -1);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
const sign = (v: number) => (v < 0 ? -1 : 1) as 1 | -1;

/** Kulkeeko suora linja oman maalin läpi? */
function throughNet(a: Spot, b: Spot, pad = 0.35) {
  for (let i = 0; i <= 16; i++) {
    const x = a.x + ((b.x - a.x) * i) / 16, y = a.y + ((b.y - a.y) * i) / 16;
    if (Math.abs(x) < GOAL.halfW + pad && y > GOAL.line - pad && y < GOAL.line + GOAL.depth + pad) return true;
  }
  return false;
}

type View = { m: number; team: Player[]; foes: Spot[]; ball: Spot; holder: Player | null; heldBy: number; focus: Spot };
function look(w: World, side: Team): View {
  const m = flip(side), own = (q: Spot) => ({ x: q.x * m, y: q.y * m }), b = w.ball;
  const team = w.players.filter((p) => p.team === side && p.role !== 'G');
  const at = b.owner ?? (w.restart && w.restart.team === side ? w.restart.taker : b.kind === 'pass' ? w.passTarget : null);
  const holder = at === null || w.players[at].team !== side ? null : w.players[at];
  return { m, team, holder, heldBy: holder ? team.indexOf(holder) : -1, ball: own(b), focus: own(holder && b.owner === null && !w.restart ? holder : b),
    foes: w.players.filter((p) => p.team !== side && p.role !== 'G' && !p.out && p.down <= 0).map(own) };
}
const openness = (v: View, s: Spot) => Math.min(5, ...v.foes.map((f) => gap(f, s)));
const lane = (v: View, a: Spot, b: Spot) => Math.min(2, clearance(v.foes, a, b));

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
function choose(w: World, s: OpenState, key: string, list: Spot[], score: (q: Spot) => number): Spot {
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

/** Onko joukkue juuri nyt avaamassa peliä taktiikan mukaan? */
export const opening = (w: World, team: Team) => w.open[team].on && w.time - w.open[team].at < 0.05;

/** Karkaava laituri, jolle pallollinen voi avata pitkän syötön. */
export function runner(w: World, team: Team): Player | null {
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
