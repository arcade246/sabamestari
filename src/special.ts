// Yli- ja alivoiman kuviot valittavien taktiikoiden lisäksi. Tulevat käyttöön jäähyn aikana itsestään.
// Kuvio ohjaa vain pallottomia: kun pallollinenkin pysyi paikallaan, pallo menetettiin ja maalit vähenivät kolmanneksen.
// Koordinaatit ovat joukkueen omia: hyökkäyssuunta on -y, oma maali kohdassa y = +GOAL.line.
import { GOAL } from './config.ts';
import { goTo, type Command } from './ai.ts';
import { padOf, type Player, type Team, type World } from './sim.ts';
import { around, share, type Attack } from './plans.ts';
import { choose, clamp, gap, lane, look, openness, sign, type Spot } from './tactics.ts';

/** point = kärki: yksi ylhäällä keskellä, laukojat laidoilla, yksi maalin edessä ja yksi maaliviivalla. wide = leveä 2-1-2. */
export type Power = 'point' | 'wide';
/** Alivoiman muoto. */
export type Kill = 'diamond' | 'box' | 'triangle';
/** spots[pelaaja] = kuvion paikka, taken = pallollisen paikka. */
export type SpecialState = { at: number; on: Power | null; side: 1 | -1; taken: number; key: string; until: number; spots: Record<number, string> };
export const newSpecial = (): SpecialState => ({ at: -9, on: null, side: 1, taken: -1, key: '', until: 0, spots: {} });

export const SPECIAL = {
  on: true, power: true, kill: true, // kytkimet: kaikki, ylivoimakuviot, alivoimakuviot
  enter: -5, leave: 0,             // kuvio alkaa, kun pallo on tätä ylempänä, ja purkautuu vasta tätä alempana
  hold: 0.5, keep: 8,              // paikkajako pysyy (s), oman paikan etu (m²)
  wait: 0,                         // alivoimalla karvataan vasta, kun pallo on tätä alempana
};

const flip = (t: Team) => (t === 'home' ? 1 : -1);
const other = (t: Team): Team => (t === 'home' ? 'away' : 'home');
const count = (w: World, team: Team) => w.players.filter((p) => p.team === team && p.role !== 'G' && !p.out).length;
/** Yhden pelaajan ylivoiman kuvio hyökkäystyylin mukaan. */
export const powerKind = (a: Attack): Power => (a === 'wide' || a === 'overload' ? 'wide' : 'point');
export const POWER_NAMES: Record<Power, string> = { point: 'kärki maalin edessä', wide: 'leveä 2-1-2' };
/** Pelaajien ero kentällä: positiivinen on ylivoima. */
export const edge = (w: World, team: Team) => count(w, team) - count(w, other(team));

/** Ylivoimakuvion viisi paikkaa. s = puoli, jolla maaliviivan pelaaja on. */
export function powerSpots(kind: Power, s: 1 | -1): Spot[] {
  return kind === 'point'
    ? [{ x: 0, y: -6.5 }, { x: -5.4, y: -10.4 }, { x: 5.4, y: -10.4 }, { x: -s * 0.5, y: -12.4 }, { x: s * 4.2, y: -16.2 }]
    : [{ x: -4.8, y: -7 }, { x: 4.8, y: -7 }, { x: 0, y: -11.4 }, { x: -3.8, y: -13.2 }, { x: 3.8, y: -13.2 }];
}
/** Alivoiman paikat maalin edessä. b = pallo. Kun pallo on ylempänä, muoto nousee sen mukana. */
export function killSpots(kind: Kill, b: Spot): Spot[] {
  const up = clamp((b.y - 7) * 0.5, -5, 0), x = b.x, at = (...q: [number, number][]) => q.map(([a, y]) => ({ x: a, y: y + up }));
  if (kind === 'diamond') return at([x * 0.4, 7.6], [-3.6 + x * 0.25, 10.8], [3.6 + x * 0.25, 10.8], [x * 0.18, 13.6]);
  if (kind === 'box') return at([-2.9 + x * 0.3, 8.8], [2.9 + x * 0.3, 8.8], [-2.2 + x * 0.25, 12.8], [2.2 + x * 0.25, 12.8]);
  return at([x * 0.5, 9], [-2 + x * 0.25, 12.6], [2 + x * 0.25, 12.6]);
}

/** Päivitys kerran askeleessa: onko kuvio käytössä ja kuka on missäkin. */
function updatePower(w: World, team: Team, s: SpecialState) {
  const v = look(w, team), f = v.focus, more = edge(w, team), human = padOf(w, team)?.controlled ?? -1;
  if (w.time - s.at > 0.5) { s.on = null; s.key = ''; s.taken = -1; }
  s.at = w.time;
  if (more <= 0 || f.y > (s.on ? SPECIAL.leave : SPECIAL.enter) || w.restart) { s.on = null; return; }
  if (!s.on) {
    // Kahden pelaajan ylivoimalla aina leveä, muuten hyökkäystyylin mukaan
    s.on = more > 1 ? 'wide' : powerKind(w.plan[team]!.attack); s.side = sign(f.x);
  }
  if (Math.abs(f.x) > 4) s.side = sign(f.x);
  const at = powerSpots(s.on, s.side), near = (q: Spot, i: number) => gap(q, f) - (i === s.taken ? 1 : 0);
  s.taken = v.holder ? at.map(near).reduce((b, d, i, all) => (d < all[b] ? i : b), 0) : -1;
  const men = [0, 1, 2, 3, 4].filter((n) => n !== v.heldBy && !v.team[n].out && !v.team[n].changing && v.team[n].down <= 0), free = at.map((_, i) => `${i}`).filter((i) => +i !== s.taken), key = `${s.on}${s.side}${s.taken}${men}`;
  if (men.length > free.length) men.length = free.length;
  if (key === s.key && w.time < s.until && w.time > s.until - 1) return;
  const old = s.spots;
  s.spots = share(men, free, (n, i) => { const p = v.team[n], d = gap({ x: p.x * v.m, y: p.y * v.m }, at[+i]); return d * d * (w.players.indexOf(p) === human ? 3 : 1) - (old[n] === i ? SPECIAL.keep : 0) + 50; });
  s.key = key; s.until = w.time + SPECIAL.hold;
}
/** Onko joukkueen ylivoimakuvio juuri nyt käytössä? */
export function powerOn(w: World, team: Team): Power | null {
  const s = w.plan[team]?.special;
  return s && SPECIAL.on && w.time - s.at < 0.05 ? s.on : null;
}
/** Pallottoman paikka ylivoimalla, tai null. */
export function powerPlay(w: World, p: Player): Command | null {
  const s = w.plan[p.team]!.special;
  if (!SPECIAL.on || !SPECIAL.power) return null;
  if (s.at !== w.time) updatePower(w, p.team, s);
  if (!s.on) return null;
  const v = look(w, p.team), i = s.spots[v.team.indexOf(p)];
  if (i === undefined) return null;
  const base = powerSpots(s.on, s.side)[+i], me = { x: p.x * v.m, y: p.y * v.m }, line = s.on === 'point' && i === '4';
  let to: Spot;
  if (line) to = me.x * base.x < 0 && me.y < -14 ? { x: me.y > -18.2 ? sign(me.x) * 2.6 : base.x, y: -18.8 } : around(me, base); // maaliviivan pelaaja vaihtaa puolta maalin takaa
  else {
    const list = [0, -1.3, 1.3].flatMap((y) => [0, -1.3, 1.3].map((x) => ({ x: base.x + x, y: base.y + y })));
    to = around(me, choose(w, w.open[p.team], `power${i}`, list, (q) => 1.2 * lane(v, v.focus, q) + 0.4 * openness(v, q) - 0.2 * gap(q, base)));
  }
  return goTo(p, to.x * v.m, to.y * v.m, p.energy > 0.3 ? 4 : 99, 0.3, 1.2);
}
/** Alivoiman muoto: kolmella kolmio, kärkeä vastaan timantti, muuten neliö. */
export function killShape(w: World, team: Team): Kill {
  return count(w, team) <= 3 ? 'triangle' : w.plan[other(team)]?.special.on === 'point' ? 'diamond' : 'box';
}
/** Alivoimalla pallollisen annetaan olla rauhassa kaukana omasta maalista. */
export const killWaits = (w: World, team: Team, at: Spot) => SPECIAL.on && SPECIAL.kill && w.plan[team] !== null && edge(w, team) < 0 && at.y * flip(team) < SPECIAL.wait;
/** Puolustajan paikka alivoimalla, tai null. heads = pallollista prässäävät. */
export function penaltyKill(w: World, p: Player, heads: Player[], ball: Spot): Command | null {
  if (!SPECIAL.on || !SPECIAL.kill || edge(w, p.team) >= 0) return null;
  const s = w.plan[p.team]!.kill, m = flip(p.team), team = w.players.filter((q) => q.team === p.team && q.role !== 'G');
  const shape = killShape(w, p.team), at = killSpots(shape, ball), own = (q: Spot) => ({ x: q.x * m, y: q.y * m });
  const men = [0, 1, 2, 3, 4].filter((n) => !team[n].out && !team[n].changing && team[n].down <= 0 && !heads.includes(team[n]));
  // Prässäävä korvaa palloa lähimmän paikan
  const order = at.map((_, i) => `${i}`).sort((a, b) => gap(at[+a], ball) - gap(at[+b], ball)), free = order.slice(Math.max(0, order.length - men.length)).sort(), key = `${shape}${men}${free}`;
  if (key !== s.key || w.time > s.until || w.time < s.until - 1) {
    const old = s.spots;
    s.spots = share(men.slice(0, free.length), free, (n, i) => { const d = gap(own(team[n]), at[+i]); return d * d - (old[n] === i ? SPECIAL.keep : 0) + 50; });
    s.key = key; s.until = w.time + SPECIAL.hold;
  }
  const i = s.spots[team.indexOf(p)];
  if (i === undefined) return null;
  const to = { ...at[+i] };
  // Paikan lähellä oleva vastustaja maalin puolelta, muotoa rikkomatta
  let mark: Spot | null = null, best = 2.8;
  for (const q of w.players) if (q.team !== p.team && q.role !== 'G' && !q.out && w.players[w.ball.owner ?? -1] !== q) { const g = gap(own(q), to); if (g < best) { best = g; mark = own(q); } }
  if (mark) { to.x += (mark.x * 0.9 - to.x) * 0.45; to.y += (Math.min(GOAL.line - 2, mark.y + 0.9) - to.y) * 0.45; }
  const go = around(own(p), to);
  return goTo(p, go.x * m, go.y * m, p.energy > 0.3 ? 3 : 99, 0.25, 1);
}
