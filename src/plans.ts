// Valittavat taktiikat. Pelaajilla on tehtäviä, ei kiinteitä paikkoja: kun joku juoksee pois,
// lähin ottaa hänen tehtävänsä. Ilman valintaa (plan = null) tätä tiedostoa ei käytetä lainkaan.
// Koordinaatit ovat joukkueen omia: hyökkäyssuunta on -y, oma maali kohdassa y = +GOAL.line.
import { tx } from './lang.ts';
import { GOAL } from './config.ts';
import { QUARTER, goTo, type Command } from './ai.ts';
import { DT, MATCH, levelOf, padOf, random, type Level, type Player, type Team, type World } from './sim.ts';
import { edge, killWaits, newSpecial, penaltyKill, powerPlay, type SpecialState } from './special.ts';
import { CORNER, choose, clamp, gap, lane, look, openness, sign, throughNet, updateCorner, type CornerJob, type Spot, type View } from './tactics.ts';

export type Attack = 'rotate' | 'wide' | 'direct' | 'overload';
export type Defence = '212' | '122' | '221';
export type Plan = { attack: Attack; defence: Defence };
export const BASIC: Plan = { attack: 'rotate', defence: '212' };

/** Hyökkäyksen tehtävät: last = alin varmistaja, near = pallon puolen tuki, weak = pallottoman puolen leveys, mid = kärki keskellä. */
export type Job = 'last' | 'near' | 'weak' | 'mid';
/** Puolustuksen tehtävät: karvaava ja tukeva laituri, sentteri maalin edessä, pallon puolen ja toisen puolen pakki. */
export type Post = 'press' | 'help' | 'slot' | 'corner' | 'front';
/** Juoksu tyhjään tilaan. by = pelaajan järjestysnumero joukkueessa. */
export type Run = { by: number; to: Spot; t: number; wait: number };
export type PlanState = Plan & {
  at: number; won: number; side: 1 | -1; build: boolean; until: number; key: string; jobs: Record<number, Job>;
  hurt: { fast: number; set: number }; shots: [number, number]; // päästetyt maalit: nopeista hyökkäyksistä ja rakennetuista; omat ja vastustajan vedot taktiikan alkaessa
  had: number; held: number; runs: Run[]; next: number; last: number; // had = viimeksi palloa pitänyt, last = viimeksi juossut
  special: SpecialState; kill: SpecialState; // yli- ja alivoiman kuviot (special.ts)
  d: { at: number; lost: number; side: 1 | -1; low: boolean; until: number; key: string; posts: Record<number, Post> };
};
export const newPlan = (p: Plan): PlanState => ({ attack: p.attack, defence: p.defence, at: -9, won: -9, side: 1, build: false, until: 0, key: '', jobs: {}, hurt: { fast: 0, set: 0 }, shots: [0, 0], had: -1, held: 0, runs: [], next: 0, last: -1, special: newSpecial(), kill: newSpecial(),
  d: { at: -9, lost: -9, side: 1, low: false, until: 0, key: '', posts: {} } });

export const PLAN = {
  hold: 0.4, keep: 7, wrong: 9,   // tehtäväjako pysyy (s), oman tehtävän etu ja hyökkääjä alimpana (m²)
  up: 2.5,                        // Kierrossa pallottoman puolen leveys näin paljon palloa ylempänä (m)
  most: 4, wait: 0.5,             // juoksun enimmäiskesto ja odotus perillä (s)
  tired: 0.3,                     // tätä väsyneempi ei lähde juoksuun
  zone: -9,                       // tästä ylempänä pelataan hyökkäyspään muotoa
  low: 8,                         // tästä alempana pakki menee pallolliseen
};

/** Hyökkäystyylit. give = kuinka usein syöttäjä lähtee juoksuun, stall ja rest = pallon pito ennen juoksua ja juoksujen tauko (s), cross ja cycle = risteys ja juoksu ylhäältä maalille,
 *  turn = syötön lisäarvo sivusuunnassa (metriä kohti), reach = pisin syöttö (m), long = pitkän syötön alttius, pass = muiden syöttöjen alttius. */
export type Style = { name: string; info: string; give: number; stall: number; rest: number; cross: number; cycle: number; turn: number; reach: number; long: number; pass: number };
export const ATTACKS: Record<Attack, Style> = {
  rotate: { name: 'Kierto', info: 'Paikat vaihtuvat jatkuvasti: syöttäjä juoksee ylös ja toinen täyttää hänen paikkansa.', give: 0.5, stall: 0.7, rest: 1.5, cross: 0.5, cycle: 0.6, turn: 0, reach: 16, long: 1, pass: 1 },
  wide: { name: 'Leveä', info: 'Laiturit pysyvät laidoissa ja pakit leveällä. Palloa siirretään puolelta toiselle.', give: 0.2, stall: 1.2, rest: 2, cross: 0.35, cycle: 0.1, turn: 0.07, reach: 19, long: 0.8, pass: 1.15 },
  direct: { name: 'Suora', info: 'Pallo nopeasti ylös: yksi karkaa, yksi juoksee kulmaan ja sentteri tulee perässä.', give: 0.25, stall: 0.4, rest: 1.1, cross: 0.3, cycle: 0.3, turn: 0, reach: 16, long: 2.4, pass: 0.8 },
  overload: { name: 'Ylikuorma', info: 'Kolme pelaajaa samalle laidalle. Kun vastustaja seuraa, pallo käännetään vapaalle puolelle.', give: 0.4, stall: 0.8, rest: 1.7, cross: 0.3, cycle: 0.4, turn: 0.04, reach: 19, long: 1, pass: 1.1 },
};
/** Puolustusmuodot. press = karvaus alkaa, kun pallo on tätä alempana, regain = karvaus heti menetyksen jälkeen (s), men = montako karvaa, kun pallo on ylempänä kuin high, low = montako omassa päässä, reach ja tight = lähellä olevan vartiointi (m ja osuus). */
export type Shape = { name: string; info: string; press: number; regain: number; men: number; high: number; low: number; reach: number; tight: number };
export const DEFENCES: Record<Defence, Shape> = {
  '212': { name: '2-1-2', info: 'Tasapainoinen: laituri karvaa ja sentteri vartioi maalin edustaa.', press: -16.5, regain: 3, men: 1, high: 0, low: 2, reach: 3.8, tight: 0.65 },
  '122': { name: '1-2-2', info: 'Matala muuri: vastustaja saa tuoda pallon keskialueelle, yksi ohjaa ja neljä sulkee keskustan.', press: -5, regain: 1, men: 1, high: 0, low: 2, reach: 4.2, tight: 0.75 },
  '221': { name: '2-2-1', info: 'Kova prässi: kaksi karvaa ylhäällä. Enemmän riistoja, mutta tilaa jää taakse ja maaleja tulee molempiin päihin.', press: -99, regain: 0, men: 2, high: -8, low: 1, reach: 3, tight: 0.45 },
};

export const ATTACK_IDS = Object.keys(ATTACKS) as Attack[], DEFENCE_IDS: Defence[] = ['212', '122', '221'];
/** Tallennettu valinta. Tuntematon korvataan oletuksella. */
export const cleanPlan = (v: unknown): Plan => { const p = (typeof v === 'object' && v ? v : {}) as Partial<Plan>; return { attack: ATTACK_IDS.includes(p.attack!) ? p.attack! : BASIC.attack, defence: DEFENCE_IDS.includes(p.defence!) ? p.defence! : BASIC.defence }; };
/** Taktiikan valinta: valmis pari, ilman kuvioita (free, vain jos lisätty) tai itse koottu (own). */
export type Pick = 'balance' | 'press' | 'wall' | 'control' | 'free' | 'own';
export const PICKS: { id: Pick; name: string; info: string; plan?: Plan }[] = [
  { id: 'balance', name: 'Tasapaino', info: 'Paikat vaihtuvat jatkuvasti ja puolustus on tasapainoinen. Ei selvää heikkoutta.', plan: { attack: 'rotate', defence: '212' } },
  { id: 'press', name: 'Kova prässi', info: 'Riistot ylhäällä ja pallo heti maalille.', plan: { attack: 'direct', defence: '221' } },
  { id: 'wall', name: 'Muuri ja vastaisku', info: 'Vastustaja saa tulla, riistosta heti ylös.', plan: { attack: 'direct', defence: '122' } },
  { id: 'control', name: 'Pallonhallinta', info: 'Koko leveys käyttöön ja tasapainoinen puolustus.', plan: { attack: 'wide', defence: '212' } },
  { id: 'own', name: 'Muokkaa taktiikkaa', info: 'Kokoa itse hyökkäys ja puolustus.' },
];
/** Paikallinen lisätaktiikka: joukkue pelaa ilman kuvioita. Julkaistussa pelissä sitä ei ole. */
export function addFree(name: string, info: string) { if (!PICKS.some((p) => p.id === 'free')) PICKS.splice(-1, 0, { id: 'free', name, info }); }
/** Pelaajan valinta. own muistaa itse kootun, vaikka valittuna olisi muu. */
export type Tactic = { pick: Pick; own: Plan };
/** Valittu taktiikka. null = joukkue pelaa ilman kuvioita. */
export const planOf = (t: Tactic): Plan | null => (t.pick === 'free' ? null : { ...(t.pick === 'own' ? t.own : PICKS.find((p) => p.id === t.pick)!.plan!) });
export const tacticName = (t: Tactic) => (t.pick === 'own' ? tx`Oma (${planName(t.own)})` : tx(PICKS.find((p) => p.id === t.pick)!.name));
/** was = vanhan tallennuksen valinta ajalta, jolloin taktiikat sai pois päältä. */
export function cleanTactic(v: unknown, was: { on: unknown; plan: unknown }): Tactic {
  const t = (typeof v === 'object' && v ? v : {}) as Partial<Tactic>;
  if (PICKS.some((p) => p.id === t.pick)) return { pick: t.pick!, own: cleanPlan(t.own) };
  const own = cleanPlan(t.own ?? was.plan);
  return { pick: was.on === true ? PICKS.find((p) => p.plan && samePlan(p.plan, own))?.id ?? 'own' : 'balance', own };
}
export const samePlan = (a: Plan, b: Plan) => a.attack === b.attack && a.defence === b.defence;
export const planName = (p: Plan) => `${tx(ATTACKS[p.attack].name)}, ${tx(DEFENCES[p.defence].name)}`;

const flip = (t: Team) => (t === 'home' ? 1 : -1);
const own = (p: Spot, m: number): Spot => ({ x: p.x * m, y: p.y * m });
const fit = (p: Player) => !p.out && !p.changing && p.down <= 0;
const isBack = (p: Player) => p.role === 'LD' || p.role === 'RD';

/** Jaa tehtävät niin, että matkaa tulee yhteensä vähiten. */
export function share<T extends string>(men: number[], jobs: T[], cost: (n: number, j: T) => number): Record<number, T> {
  let best = Infinity, pick: Record<number, T> = {};
  const go = (k: number, used: T[], sum: number) => {
    if (sum >= best) return;
    if (k === men.length) { best = sum; pick = Object.fromEntries(used.map((j, i) => [men[i], j])); return; }
    for (const j of jobs) if (!used.includes(j)) go(k + 1, [...used, j], sum + cost(men[k], j));
  };
  go(0, [], 0);
  return pick;
}
/** Kumman tahansa maalin ympäri, ei läpi. */
export function around(from: Spot, to: Spot): Spot {
  for (const s of [1, -1]) {
    const a = { x: from.x, y: from.y * s }, b = { x: to.x, y: to.y * s };
    if (throughNet(a, b, 0.5)) return { x: sign(Math.abs(a.x) > 0.6 ? a.x : b.x) * 2.3, y: s * (Math.abs(a.x) > 1.7 ? b.y : a.y > GOAL.line ? 18.6 : 15) };
  }
  return to;
}

/** Seuraava askelpiste pelaajalle, joka hakee palloa maalin luota: suoraan tai verkon kulmien kautta lyhintä tietä. */
export function netRoute(from: Spot, to: Spot): Spot {
  const s = to.y < 0 ? -1 : 1, hw = GOAL.halfW + 0.47, y0 = GOAL.line - 0.47, y1 = GOAL.line + GOAL.depth + 0.47;
  const a = { x: from.x, y: from.y * s }, b = { x: to.x, y: to.y * s };
  // Kohde aivan verkossa kiinni: lähimmälle reunalle, johon mahtuu seisomaan
  const inX = hw - Math.abs(b.x), inY = Math.min(b.y - y0, y1 - b.y);
  if (inX > 0 && inY > 0) { if (inX < inY) b.x = sign(b.x) * hw; else b.y = b.y - y0 < y1 - b.y ? y0 : y1; }
  const hit = (p: Spot, q: Spot) => { // kulkeeko jana verkon läpi
    let t0 = 0, t1 = 1;
    for (const [o, d, lo, hi] of [[p.x, q.x - p.x, -hw + 0.05, hw - 0.05], [p.y, q.y - p.y, y0 + 0.05, y1 - 0.05]]) {
      if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) return false; continue; }
      const u = (lo - o) / d, v = (hi - o) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    }
    return t0 < t1;
  };
  const out = (p: Spot) => ({ x: p.x, y: p.y * s });
  if (!hit(a, b)) return out(b);
  const corners = [-1, 1].flatMap((x) => [y0 - 0.15, y1 + 0.15].map((y) => ({ x: x * (hw + 0.15), y })));
  const rest = (c: Spot) => (!hit(c, b) ? gap(c, b) : Math.min(...corners.filter((e) => e !== c && !hit(c, e) && !hit(e, b)).map((e) => gap(c, e) + gap(e, b))));
  let best = Infinity, pick = b;
  for (const c of corners) { const d = gap(a, c) + rest(c); if (gap(a, c) > 0.2 && !hit(a, c) && d < best) { best = d; pick = c; } }
  return out(pick);
}

// ---------- Hyökkäys ----------
/** Tehtävien paikat pallon mukaan. f = pallo tai sen vastaanottaja, s = pallon puoli. Kärki, leveys, tuki ja varmistus täyttävät koko kentän. */
export function stations(f: Spot, s: 1 | -1, a: Attack = 'rotate'): Record<Job, Spot> {
  const at = (last: [number, number], near: [number, number], mid: [number, number], weak: [number, number]): Record<Job, Spot> => {
    const q = ([x, y]: [number, number]) => ({ x: clamp(s * x, -9.1, 9.1), y: clamp(y, -15.5, 12.6) });
    return { last: q(last), near: q(near), mid: q(mid), weak: q(weak) };
  };
  const behind = f.y < -GOAL.line, corner = Math.abs(f.x) > CORNER.enter.x, wall = Math.abs(f.x) > 5, y = f.y, point: [number, number] = [CORNER.point.x, CORNER.point.y];
  if (behind) return at([a === 'wide' ? -3 : 0.8, -3.5], [8.6, -7.5], [1.6, -13.3], [-2.6, -11.6]); // maalin takaa: kaksi eri tolpille
  const deep = y > 6 ? 3 : 7;
  if (a === 'wide') {
    if (y < PLAN.zone) return corner ? at([-2.5, -3], point, [0, -12.4], [-3.6, -14]) : at([-4, -3.5], [8.6, -11], [0.6, -13], [-8.2, -11.5]);
    if (y > 2) return at([-5.5, y + 2], [8.9, y - 10], [-0.5, y - 6], [-8.9, y - 9]);    // pakit leveällä, laiturit ylhäällä laidoissa
    return at([-2.5, y + 6.5], wall ? [4.6, y + 4] : [8.9, y - 4], [-1, y - 5.5], [-8.9, y - 4]);
  }
  if (a === 'direct') {
    if (y < PLAN.zone) return corner ? at([0.5, -1.5], [6.5, -7.5], [0.4, -11.8], [-2.6, -14]) : at([0, -1.5], [6, -13.6], [-0.6, -12.2], [-5.5, -10.5]);
    return at([-1.5, y + deep], [7.6, Math.min(-4, y - 11)], [wall ? 1.5 : -3.2, y - 5], [-4.2, clamp(y - 16, -14, -8)]);
  }
  if (a === 'overload') {
    if (y < PLAN.zone) return corner ? at([-1, -4.5], point, [1.8, -12.6], [-3.8, -13]) : at([0, -3.5], [7.5, -8], [2.6, -13], [-5, -11.8]);
    return at([0.5, y + deep], wall ? [8.4, y - 6.5] : [8.7, y - 3], [3.2, y - 6], [-8.4, clamp(y - 5, -11, 4)]);
  }
  if (y < PLAN.zone) return corner ? at([0.8, -2.5], point, [-0.4, -12.6], [-6.6, -14.6]) : at([-1.5, -2.5], [8.2, -10], [0.6, -13.2], [-5.4, -11.8]);
  return at([y > 10 ? -3.5 : -1.8, y + (y > 6 ? 3 : 7.5)], [wall ? 3.4 : 8.7, clamp(y - (wall ? 3.5 : 4.5), -12, 9)], [-2.6, clamp(y * 0.9 - 13, -14, -5)], [-8.6, clamp(y - PLAN.up, -11, 9)]);
}
const NUDGE: Spot[] = [0, -1.8, 1.8].flatMap((y) => [0, -1.8, 1.8].map((x) => ({ x, y })));

/** Tyhjä tila juoksijalle: kaukana vastustajista, avoin syöttölinja, edessäpäin ja erillään omista. */
function space(w: World, v: View, s: PlanState, n: number): { to: Spot; score: number } | null {
  const me = own(v.team[n], v.m), f = v.focus;
  const list: Spot[] = [-1, 1].flatMap((k) => [{ x: k * 7.8, y: -15 }, { x: k * 1.8, y: -12.8 }, { x: k * 8.7, y: clamp(f.y - 8, -13, 2) }, { x: k * 3.2, y: clamp(f.y - 6, -10.5, 3) }]);
  let best: { to: Spot; score: number } | null = null;
  for (const to of list) {
    if (to.y > me.y - 2.5 || gap(to, f) < 3.5) continue;
    const taken = v.team.some((q, i) => i !== n && !q.out && gap(own(q, v.m), to) < 3) || s.runs.some((r) => gap(r.to, to) < 4.5);
    const score = lane(v, f, to) + 0.45 * openness(v, to) - 0.06 * gap(me, to) - (taken ? 2 : 0) + random(w) * 1.2;
    if (!best || score > best.score) best = { to, score };
  }
  return best;
}

/** Kerran askeleessa: juoksujen alku ja loppu sekä tehtävien jako. */
function updateAttack(w: World, team: Team) {
  const s = w.plan[team]!, k = ATTACKS[s.attack], v = look(w, team), f = v.focus, b = w.ball, human = padOf(w, team)?.controlled ?? -1;
  if (w.time - s.at > 0.5) { s.runs = []; s.key = ''; s.had = -1; s.held = 0; s.next = w.time + 0.5; s.won = w.time; } // pallo oli välissä muualla
  s.at = w.time;
  s.build = f.y > (s.build ? -1 : 0.5);
  if (Math.abs(f.x) > 1.5) s.side = sign(f.x);
  const slot = (n: number) => w.players.indexOf(v.team[n]);
  const free = (n: number) => n !== v.heldBy && fit(v.team[n]) && slot(n) !== human && v.team[n].energy > PLAN.tired && !s.runs.some((r) => r.by === n);
  s.runs = s.runs.filter((r) => {
    r.t += DT;
    if (gap(own(v.team[r.by], v.m), r.to) < 1.3) r.wait += DT;
    return r.by !== v.heldBy && fit(v.team[r.by]) && slot(r.by) !== human && r.t < PLAN.most && r.wait < PLAN.wait;
  });
  const start = (by: number, to: Spot) => { s.runs.push({ by, to, t: 0, wait: 0 }); s.last = by; s.next = w.time + k.rest; s.key = ''; };
  if (!w.restart) {
    if (b.owner !== null && v.heldBy >= 0) {
      s.held = s.had === v.heldBy ? s.held + DT : 0; s.had = v.heldBy;
      if (counter(w, s) && s.runs.length === 0) {
        // Muurin vastaisku: ylin karkaa heti riiston jälkeen
        const far = [0, 1, 2, 3, 4].filter(free).sort((p, q) => own(v.team[p], v.m).y - own(v.team[q], v.m).y)[0];
        if (far !== undefined) { const go = space(w, v, s, far); if (go) start(far, go.to); }
      }
      if (s.held > k.stall && w.time > s.next && s.runs.length === 0) stall(w, v, s, free, start);
    } else if (b.owner === null && b.kind === 'pass' && s.had >= 0) {
      // Syötä ja juokse: syöttäjä lähtee tyhjään tilaan ja lähin täyttää hänen paikkansa
      const n = s.had; s.had = -1;
      if (free(n) && s.runs.length < 2 && random(w) < k.give) { const go = space(w, v, s, n); if (go) start(n, go.to); }
    }
  }
  // Ohjattava pelaaja saa tehtävän siitä, missä hän on, ja muut täyttävät loput
  const all: Job[] = ['last', 'near', 'weak', 'mid'], men = [0, 1, 2, 3, 4].filter((n) => n !== v.heldBy && fit(v.team[n]) && !s.runs.some((r) => r.by === n)).slice(0, 4);
  const jobs = all.slice(0, Math.max(men.length, 1)), key = `${men}|${f.y < PLAN.zone}${s.side}`;
  if (key !== s.key || w.time > s.until || w.time < s.until - 1) {
    const at = stations(f, s.side, s.attack), old = s.jobs;
    s.jobs = share(men, jobs, (n, j) => { const d = gap(own(v.team[n], v.m), at[j]); return d * d * (slot(n) === human ? 3 : 1) - (old[n] === j ? PLAN.keep : 0) + (j === 'last' && !isBack(v.team[n]) ? PLAN.wrong : 0) + 50; });
    s.key = key; s.until = w.time + PLAN.hold;
  }
  // Kulmapelin syötöt ja suorat vedot toimivat tehtävien, eivät pelipaikkojen mukaan
  if (CORNER.on && !w.restart) {
    updateCorner(w, team, f.y > CORNER.enter.y);
    const c = w.open[team].corner, as: Record<Job, CornerJob> = { last: 'low', near: 'point', weak: 'far', mid: 'front' };
    if (c.on) c.jobs = Object.fromEntries(Object.entries(s.jobs).map(([n, j]) => [n, as[j]]));
  }
}
/** Vastaisku: 1-2-2:lla riistetty pallo viedään heti ylös. */
const counter = (w: World, s: PlanState) => s.defence === '122' && w.time - s.won < 3.5;
/** Hyökkäys seisoo: risteys maalilla, sentteri vastaan tai juoksu tyhjään tilaan. */
function stall(w: World, v: View, s: PlanState, free: (n: number) => boolean, start: (n: number, to: Spot) => void) {
  const f = v.focus, k = ATTACKS[s.attack], who = (j: Job) => { const n = Object.keys(s.jobs).find((k) => s.jobs[+k] === j); return n !== undefined && free(+n) ? +n : -1; };
  const mid = who('mid'), weak = who('weak'), near = who('near');
  if (f.y < PLAN.zone) {
    if (mid >= 0 && weak >= 0 && random(w) < k.cross) { start(mid, { x: -s.side * 2.4, y: -13.4 }); start(weak, { x: s.side * 1.2, y: -12 }); return; } // risteys
    if (near >= 0 && random(w) < k.cycle) { start(near, { x: s.side * 1.8, y: -11.8 }); return; } // kulmakierto: ylhäältä maalille, kärki täyttää laidan
  } else if (mid >= 0 && Math.min(9, ...v.foes.map((q) => gap(q, f))) < 3.2) {
    // Pallollinen ahtaalla: kärki tulee vastaan ja toinen juoksee hänen jättämäänsä tilaan
    let best = -1, to: Spot | null = null;
    for (const q of [{ x: f.x - 4.5, y: f.y - 3 }, { x: f.x + 4.5, y: f.y - 3 }, { x: f.x * 0.4, y: f.y - 5 }]) if (Math.abs(q.x) < 9) { const c = lane(v, f, q) + 0.4 * openness(v, q); if (c > best) { best = c; to = q; } }
    if (to) { start(mid, to); if (weak >= 0) start(weak, { x: -s.side * 2.2, y: clamp(f.y - 10, -12.8, 0) }); return; }
  }
  let pick = -1, go: { to: Spot; score: number } | null = null;
  for (const n of [near, weak, mid]) {
    if (n < 0) continue;
    const q = space(w, v, s, n);
    if (q && (q.score += n === s.last ? 0 : 0.8) > (go?.score ?? 0.5)) { go = q; pick = n; }
  }
  if (go) start(pick, go.to); else s.next = w.time + 0.4;
}

/** Pallottoman liike hyökkäyksessä, tai null jos taktiikkaa ei ole valittu tai on vapaalyönti. */
export function planAttack(w: World, p: Player): Command | null {
  const s = w.plan[p.team];
  if (!s || !ATTACKS[s.attack] || !w.ai || w.restart?.kind === 'free') return null;
  if (s.at !== w.time) updateAttack(w, p.team);
  const power = edge(w, p.team) > 0 ? powerPlay(w, p) : null;
  if (power) { s.runs = []; s.jobs = {}; s.key = ''; return power; }
  const v = look(w, p.team), n = v.team.indexOf(p), me = own(p, v.m), run = s.runs.find((r) => r.by === n);
  if (run) { const to = around(me, run.to); return goTo(p, to.x * v.m, to.y * v.m, p.energy > 0.35 ? 3 : 99, 0.2, 0.8); }
  const job = s.jobs[n];
  if (!job) return null;
  // Paikan ympäriltä valitaan kohta, johon pallollinen voi syöttää
  const base = stations(v.focus, s.side, s.attack)[job], loose = job === 'last' ? 0.45 : 1;
  const list = NUDGE.map((d) => ({ x: clamp(base.x + d.x * loose, -9.1, 9.1), y: clamp(base.y + d.y * loose, -15.5, 13) }));
  const to = around(me, choose(w, w.open[p.team], `plan${job}`, list, (q) => lane(v, v.focus, q) + 0.3 * openness(v, q) - 0.25 * gap(q, base) - (throughNet(v.focus, q) ? 2 : 0)));
  return goTo(p, to.x * v.m, to.y * v.m, p.energy > 0.4 ? 5 : 99, 0.4, 1.5);
}

/** Joukkueen hyökkäystyyli, tai null ilman taktiikoita. */
export const planStyle = (w: World, team: Team): Style | null => { const s = w.plan[team]; if (!s || !w.ai) return null; const k = ATTACKS[s.attack] ?? null; return k && counter(w, s) ? { ...k, long: Math.max(4, k.long) } : k; };
const live = (w: World, team: Team) => { const s = w.plan[team]; return s && w.time - s.at < 0.05 ? s : null; };
/** Avaako joukkue peliä omalta puoliskolta taktiikan mukaan? */
export const planBuild = (w: World, team: Team) => live(w, team)?.build ?? false;
/** Ylöspäin juokseva, jolle voi syöttää pitkän. */
export function planRunner(w: World, team: Team): Player | null {
  const s = live(w, team);
  if (!s) return null;
  const men = w.players.filter((p) => p.team === team && p.role !== 'G'), m = flip(team);
  // Suorassa pelissä myös karkuri odottaa pitkää syöttöä
  const far = s.attack === 'direct' ? Object.keys(s.jobs).filter((n) => s.jobs[+n] === 'weak').map(Number) : [];
  return [...s.runs.map((r) => r.by), ...far].map((n) => men[n]).find((q) => fit(q) && q.y * m < -3) ?? null;
}

// ---------- Puolustus ----------
/** Muodon paikat. b = pallo tai sen vastaanottaja, s = pallon puoli. Omassa päässä kaikki tiivistyvät maalin eteen. */
export function posts(b: Spot, s: 1 | -1, d: Defence = '212'): Record<Post, Spot> {
  const deep = clamp((b.y - 6) / 5, 0, 1), mix = (a: number, c: number) => a + (c - a) * deep;
  if (d === '122') { // sentteri edessä, laiturit keskustan reunoilla, pakit matalalla
    const x = b.x * 0.3;
    return {
      press: { x: b.x * mix(0.5, 0.3), y: clamp(b.y * 0.6 + 2, -4, 8.5) },
      slot: { x: x + s * mix(3.8, 2.6), y: clamp(b.y * 0.5 + 5.5, 1.5, 10.5) }, help: { x: x - s * mix(3.8, 2.4), y: clamp(b.y * 0.5 + 5.7, 1.7, 10.7) },
      corner: { x: mix(x + s * 2.6, b.x * 0.75), y: clamp(b.y * 0.4 + 10.8, 8.5, 13.8) }, front: { x: mix(x - s * 2.6, -s * 1), y: clamp(b.y * 0.4 + 11, 8.7, 14.2) },
    };
  }
  if (d === '221') { // kaksi ylhäällä, kaksi heidän takanaan, yksi viimeisenä
    return {
      press: { x: mix(b.x * 0.8 + s, s * 5.2), y: clamp(b.y + 2, -13, 7) }, help: { x: mix(b.x * 0.4 - s * 3, -s * 3), y: clamp(b.y + 3, -12, 4.5) }, // karvaajat jäävät ylemmäs
      slot: { x: mix(b.x * 0.4 - s * 2.5, b.x * 0.22), y: clamp(b.y + 6, -8, 12) }, corner: { x: mix(s * 5, b.x * 0.75), y: clamp(b.y + 7, -7, 13.8) },
      front: { x: mix(b.x * 0.2, -s * 1.2), y: clamp(b.y * 0.7 + 10.5, 1, 14.2) },
    };
  }
  return {
    press: { x: mix(s * 5 + (b.x - s * 5) * 0.3, s * 5.2), y: clamp(b.y * 0.7 + 3, -5.5, 9) },
    help: { x: mix(-s * 3.8, -s * 2.4), y: clamp(b.y * 0.7 + 3.8, -4.5, 9.8) },
    slot: { x: b.x * mix(0.35, 0.22), y: clamp(b.y * 0.6 + 6, 1.5, 12.2) },
    corner: { x: mix(s * 4.4, b.x * 0.75), y: clamp(b.y * 0.5 + 10, 5.5, 13.8) },
    front: { x: -s * mix(3.6, 1.2), y: clamp(b.y * 0.5 + 10.3, 5.8, 14.2) },
  };
}
const shapeOf = (w: World, team: Team): Shape | null => { const s = w.plan[team]; return s && w.ai ? DEFENCES[s.defence] ?? null : null; };
const other = (t: Team): Team => (t === 'home' ? 'away' : 'home');
/** Kärsivällisyys: puolustus ei odota loputtomiin. still = pallo on pysynyt alle reach metrin päässä samasta kohdasta, kept = joukkue on pitänyt sitä odotusalueella (s).
 * hunt = karvaus alkoi. Se jatkuu, kunnes pallo vaihtaa omistajaa tai poistuu odotusalueelta. */
export type Linger = { team: Team | null; x: number; y: number; still: number; kept: number; hunt: boolean };
export const newLinger = (): Linger => ({ team: null, x: 0, y: 0, still: 0, kept: 0, hunt: false });
/** Paikallaan pidon raja on tasossa (LEVELS.calm). kept = syöttelyn raja, kill = lisäaika alivoimalla (s). */
export const LINGER = { reach: 3, kept: 8, kill: 2 };
/** Onko pallo alueella, jolla puolustava joukkue muuten antaisi sen olla rauhassa? */
function calmZone(w: World, team: Team, at: Spot): boolean {
  const k = shapeOf(w, team), y = at.y * flip(team);
  return killWaits(w, team, at) || (k !== null && y < k.press) || (team === 'away' && !padOf(w, team) && levelOf(w).room > 0 && y < -QUARTER);
}
export function stepLinger(w: World) {
  const s = w.linger, b = w.ball, o = b.owner === null ? null : w.players[b.owner], team = o ? o.team : s.team;
  // Pallollisen paikka ratkaisee kuten planWaitsissa, mutta Helpon neljännes mitataan pallosta
  if (!w.ai || w.restart || w.solo || !team || team !== s.team || !(calmZone(w, other(team), b) || (o && calmZone(w, other(team), o)))) {
    w.linger = { ...newLinger(), team: w.restart ? null : team, x: b.x, y: b.y };
    return;
  }
  if (o?.role === 'G') return; // maalivahdilla on oma aikarajansa, kello odottaa
  if (gap(s, b) > LINGER.reach) { s.x = b.x; s.y = b.y; s.still = 0; }
  s.still += DT; s.kept += DT;
  const more = edge(w, other(team)) < 0 ? LINGER.kill : 0;
  if (s.still >= levelOf(w).calm + more || s.kept >= LINGER.kept + more) s.hunt = true;
}
/** Onko joukkueen kärsivällisyys loppunut? */
export const hunting = (w: World, team: Team) => w.linger.hunt && w.linger.team === other(team);

/** Annetaanko pallollisen olla rauhassa? Muoto odottaa, kun pallo on syvällä vastustajan päässä. */
export function planWaits(w: World, team: Team, at: Spot): boolean {
  if (hunting(w, team)) return false;
  const k = shapeOf(w, team);
  return killWaits(w, team, at) || (k !== null && at.y * flip(team) < k.press && w.time - w.plan[team]!.d.lost > k.regain);
}
/** Montako karvaa palloa paikassa at. */
export function planHunters(w: World, team: Team, at: Spot): number {
  const k = shapeOf(w, team), y = at.y * flip(team);
  if (!k || w.players.some((p) => p.team === team && p.out)) return 1;
  return y < k.high ? k.men : y > PLAN.low + 1 ? k.low : 1;
}
/** Karvaajan valinta: ylhäällä hyökkääjä (1-2-2:ssa sentteri), omassa päässä pakki. Lisämatka metreinä. */
export function planStay(w: World, p: Player, foe: Spot): number {
  if (foe.y * flip(p.team) >= PLAN.low) return isBack(p) ? 0 : 1.5;
  const centre = w.plan[p.team]!.defence === '122';
  return isBack(p) ? 4 : p.role === 'C' ? (centre ? 0 : 1.5) : centre ? 1.5 : 0;
}

/** Täytettävät paikat tärkein ensin, kun karvaajat ovat pallolla. Ylhäällä karvaaja korvaa hyökkääjän, omassa päässä pakin. */
const NEED: Record<Defence, { high: Post[]; low: Post[] }> = {
  '212': { high: ['front', 'slot', 'corner', 'help', 'press'], low: ['front', 'slot', 'press', 'help', 'corner'] },
  '122': { high: ['front', 'corner', 'slot', 'help', 'press'], low: ['front', 'slot', 'help', 'press', 'corner'] },
  '221': { high: ['front', 'corner', 'slot', 'help', 'press'], low: ['front', 'slot', 'press', 'help', 'corner'] },
};
/** Puolustajan paikka muodossa, tai null. Vajaalla pelataan entistä neliötä. heads = pallollista prässäävät. */
export function planDefend(w: World, p: Player, heads: Player[]): Command | null {
  const s = w.plan[p.team];
  if (!s || !DEFENCES[s.defence] || !w.ai || w.restart?.kind === 'free') return null;
  const m = flip(p.team), team = w.players.filter((q) => q.team === p.team && q.role !== 'G'), d = s.d, b = w.ball, k = DEFENCES[s.defence];
  const holder = b.owner !== null ? w.players[b.owner] : !w.restart && b.kind === 'pass' && w.passTarget !== null ? w.players[w.passTarget] : null;
  const foe = holder && holder.team !== p.team ? holder : null, ball = own(foe && b.owner === null ? foe : b, m);
  if (d.at !== w.time) {
    if (w.time - s.at < 0.1 && w.time - d.at > 0.1) d.lost = w.time; // pallo menetettiin juuri
    d.at = w.time;
    if (Math.abs(ball.x) > 1.5) d.side = sign(ball.x);
    d.low = ball.y > (d.low ? PLAN.low - 1.5 : PLAN.low);
  }
  if (team.some((q) => q.out)) return penaltyKill(w, p, heads, ball);
  const at = posts(ball, d.side, s.defence), men = [0, 1, 2, 3, 4].filter((n) => fit(team[n]) && !heads.includes(team[n])), foes = w.players.filter((q) => q.team !== p.team && q.role !== 'G' && !q.out && q !== foe).map((q) => own(q, m));
  if (s.defence === '221' && !d.low && foe) {
    // Kolmas katkoo syötön lähimmälle
    let near: Spot | null = null, best = 11;
    for (const q of foes) if (gap(q, ball) < best && gap(q, ball) > 2.5) { best = gap(q, ball); near = q; }
    if (near) { const q: Spot = near; at.slot = { x: ball.x + (q.x - ball.x) * 0.65, y: Math.min(12, ball.y + (q.y - ball.y) * 0.65 + 0.6) }; }
  }
  if (foe && hunting(w, p.team)) {
    // Yksi lähti riistämään: toinen peittää syötön lähimmälle, muut pitävät muodon
    const near = foes.reduce<Spot | null>((a, q) => (!a || gap(q, ball) < gap(a, ball) ? q : a), null);
    if (near) at.help = { x: ball.x + (near.x - ball.x) * 0.6, y: ball.y + (near.y - ball.y) * 0.6 };
  }
  const key = `${men}|${d.low}${d.side}`;
  if (key !== d.key || w.time > d.until || w.time < d.until - 1) {
    const old = d.posts, centre: Post = s.defence === '122' ? 'press' : 'slot';
    d.posts = share(men, NEED[s.defence][d.low ? 'low' : 'high'].slice(0, men.length), (n, j) => {
      const q = team[n], far = gap(own(q, m), at[j]), low = j === 'corner' || j === 'front', wrong = low !== isBack(q) || (j === centre) !== (q.role === 'C');
      return far * far - (old[n] === j ? PLAN.keep : 0) + (wrong ? PLAN.wrong : 0) + 50;
    });
    d.key = key; d.until = w.time + PLAN.hold;
  }
  const post = d.posts[team.indexOf(p)];
  if (!post) return null;
  const to = { ...at[post] };
  // Lähellä oleva vastustaja vartioon maalin puolelta, muotoa rikkomatta
  let mark: Spot | null = null, best = ball.y > -2 || post === 'corner' || post === 'front' ? k.reach : 0;
  for (const q of foes) { const g = gap(q, at[post]); if (g < best) { best = g; mark = q; } }
  if (mark) { to.x += (mark.x * 0.92 - to.x) * k.tight; to.y += (Math.min(14.5, mark.y + 0.9) - to.y) * k.tight; }
  const go = around(own(p, m), to);
  return goTo(p, go.x * m, go.y * m, p.energy > 0.35 ? 4 : 99);
}

// ---------- Taktiikan vaihto tauolla ----------
/** Uusi taktiikka joukkueelle. Muisti alkaa alusta. null = ilman kuvioita. */
export function setPlan(w: World, team: Team, p: Plan | null) {
  if (!p) { w.plan[team] = null; return; }
  const s = newPlan(p); s.shots = [w.shots[team], w.shots[other(team)]]; w.plan[team] = s;
}
/** Maali: päästäneelle joukkueelle muistiin, syntyikö se nopeasti pallonriistosta. */
export function planGoal(w: World, team: Team) {
  const a = w.plan[team], b = w.plan[other(team)];
  if (a && b) b.hurt[w.time - a.won < 6 ? 'fast' : 'set']++;
}
/** Kuinka usein tietokone tekee tauolla tilanteeseen sopivan vaihdon. */
export const REACT: Record<Level, number> = { easy: 0.25, normal: 0.6, hard: 0.85, extreme: 1 };
/** Tietokoneen taktiikka seuraavaan erään: tilanteen, päästettyjen maalien ja vetojen mukaan. like = joukkueen oma tyyli. */
export function rethink(w: World, team: Team, like: Plan, roll: () => number): Plan {
  const s = w.plan[team]!, now: Plan = { attack: s.attack, defence: s.defence };
  if (roll() >= REACT[w.level]) return now;
  const diff = w.score[team] - w.score[other(team)], last = w.period + 1 >= MATCH.periods, step = DEFENCE_ORDER.indexOf(now.defence);
  if (diff <= -2 || (diff < 0 && last)) return { attack: 'direct', defence: '221' };                              // tappiolla ylös karvaamaan
  if (diff >= 2 || (diff > 0 && last)) return { attack: like.attack === 'direct' ? 'direct' : 'wide', defence: '122' }; // johdossa muuriin
  if (s.hurt.fast > s.hurt.set) return { attack: now.attack, defence: DEFENCE_ORDER[Math.max(0, step - 1)] };      // vastaiskut purivat: matalammaksi
  if (s.hurt.set > s.hurt.fast) return { attack: now.attack, defence: DEFENCE_ORDER[Math.min(2, step + 1)] };      // vastustaja sai rakentaa: ylemmäs
  if (w.shots[team] - s.shots[0] + 2 < w.shots[other(team)] - s.shots[1]) { const rest = ATTACK_IDS.filter((a) => a !== now.attack); return { attack: rest[Math.floor(roll() * rest.length)], defence: now.defence }; } // hyökkäys ei toimi
  return { ...like };
}
const DEFENCE_ORDER: Defence[] = ['122', '212', '221']; // matalasta ylös
const HINT_D: Record<Defence, string> = { '122': 'vetäytyy muuriin', '212': 'pelaa tasapainoista puolustusta', '221': 'karvaa kahdella ylhäällä' };
const HINT_A: Record<Attack, string> = { rotate: 'vaihtaa paikkoja jatkuvasti', wide: 'levittää pelin laidoille', direct: 'hakee nopeita hyökkäyksiä', overload: 'kerää pelaajia samalle laidalle' };
/** Vihje pelaajalle vastustajan vaihdosta. Tyhjä, jos mikään ei muuttunut. */
export function planHint(was: Plan, now: Plan): string {
  const parts = [was.defence !== now.defence && HINT_D[now.defence], was.attack !== now.attack && HINT_A[now.attack]].filter((x) => x);
  return parts.length ? tx`Vastustaja vaihtoi taktiikkaa: se ${parts.map((x) => tx(x as string)).join(tx(' ja '))}.` : '';
}
