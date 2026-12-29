// Turnaukset ja sarjat: otteluohjelma, muiden ottelujen tulokset, taulukot ja jatkopelit. Ei tunne käyttöliittymää.
import { LEVELS, type Level } from './sim.ts';
import { RIVALS } from './teams.ts';

export type Kind = 'cup' | 'league';
/** groups = lohkojen määrä (0 = suoraan pudotuspelit), size = joukkueita lohkossa, legs = kohtaamiset, knockout = jatkoon pääsevät. */
export type Format = { id: string; kind: Kind; name: string; info: string; groups: number; size: number; legs: number; knockout: number };
export const FORMATS: Format[] = [
  { id: 'pikacup', kind: 'cup', name: 'Pikacup', info: '4 joukkuetta: välierä ja loppuottelu', groups: 0, size: 4, legs: 0, knockout: 4 },
  { id: 'cup8', kind: 'cup', name: 'Cup', info: '8 joukkuetta: kolme voittoa mestaruuteen', groups: 0, size: 8, legs: 0, knockout: 8 },
  { id: 'cup16', kind: 'cup', name: 'Suurcup', info: '16 joukkuetta: neljä voittoa mestaruuteen', groups: 0, size: 16, legs: 0, knockout: 16 },
  { id: 'lohko8', kind: 'cup', name: 'Lohkoturnaus', info: '2 lohkoa, 4 joukkuetta kussakin, sitten välierät', groups: 2, size: 4, legs: 1, knockout: 4 },
  { id: 'lohko16', kind: 'cup', name: 'Mestaruusturnaus', info: '4 lohkoa, 4 joukkuetta kussakin, sitten puolivälierät', groups: 4, size: 4, legs: 1, knockout: 8 },
  { id: 'sarja6', kind: 'league', name: 'Lyhyt sarja', info: '6 joukkuetta, 5 ottelua', groups: 1, size: 6, legs: 1, knockout: 0 },
  { id: 'tupla6', kind: 'league', name: 'Kaksinkertainen sarja', info: '6 joukkuetta, 10 ottelua', groups: 1, size: 6, legs: 2, knockout: 0 },
  { id: 'sarja8', kind: 'league', name: 'Sarja ja pudotuspelit', info: '8 joukkuetta, 7 ottelua, 4 parasta jatkoon', groups: 1, size: 8, legs: 1, knockout: 4 },
  { id: 'sarja12', kind: 'league', name: 'Pitkä sarja', info: '12 joukkuetta, 11 ottelua', groups: 1, size: 12, legs: 1, knockout: 0 },
];

export type Fixture = { a: number; b: number; ga: number | null; gb: number | null; extra: boolean }; // extra = ratkesi jatkoajalla
export type Round = { name: string; knockout: boolean; games: Fixture[] };
/** teams: joukkueiden indeksit RIVALS-listassa, oma joukkue on -1 ja aina ensimmäisenä. */
export type Season = {
  format: string; level: Level; minutes: number; seed: number; teams: number[]; groups: number[][];
  rounds: Round[]; round: number; winner: number | null;
};
export type Row = { team: number; played: number; won: number; drawn: number; lost: number; gf: number; ga: number; points: number };

export const formatOf = (s: Season) => FORMATS.find((f) => f.id === s.format)!;

function rnd(s: Season): number {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle<T>(s: Season, a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
const fixture = (a: number, b: number): Fixture => ({ a, b, ga: null, gb: null, extra: false });
const koName = (teams: number) => (teams === 2 ? 'Loppuottelu' : teams === 4 ? 'Välierät' : teams === 8 ? 'Puolivälierät' : 'Neljännesvälierät');

/** Jokainen kohtaa jokaisen: kierrokset kiertomenetelmällä. */
function roundRobin(ids: number[], legs: number): Fixture[][] {
  const n = ids.length, ring = [...ids], out: Fixture[][] = [];
  for (let leg = 0; leg < legs; leg++) for (let r = 0; r < n - 1; r++) {
    const games: Fixture[] = [];
    for (let i = 0; i < n / 2; i++) {
      const [a, b] = [ring[i], ring[n - 1 - i]];
      games.push((r + i + leg) % 2 ? fixture(b, a) : fixture(a, b));
    }
    out.push(games);
    ring.splice(1, 0, ring.pop()!);
  }
  return out;
}

export function createSeason(formatId: string, level: Level, minutes: number, seed: number): Season {
  const f = FORMATS.find((q) => q.id === formatId)!, count = Math.max(1, f.groups) * f.size;
  const s: Season = { format: f.id, level, minutes, seed: seed | 0, teams: [-1], groups: [], rounds: [], round: 0, winner: null };
  s.teams.push(...shuffle(s, RIVALS.map((_, i) => i)).slice(0, count - 1));
  const order = shuffle(s, s.teams.map((_, i) => i));
  if (!f.groups) { s.rounds.push(knockout(order)); return s; }
  for (let g = 0; g < f.groups; g++) s.groups.push(order.slice(g * f.size, (g + 1) * f.size));
  const parts = s.groups.map((ids) => roundRobin(ids, f.legs));
  s.rounds = parts[0].map((_, r) => ({ name: `${r + 1}. kierros`, knockout: false, games: parts.flatMap((p) => p[r]) }));
  return s;
}
function knockout(ids: number[]): Round {
  const games: Fixture[] = [];
  for (let i = 0; i < ids.length; i += 2) games.push(fixture(ids[i], ids[i + 1]));
  return { name: koName(ids.length), knockout: true, games };
}

const rating = (s: Season, team: number) => (s.teams[team] < 0 ? 0.5 : RIVALS[s.teams[team]].rating);
function goals(s: Season, mean: number): number { // Poisson-jakauma
  const l = Math.exp(-mean); let k = 0, p = rnd(s);
  while (p > l && k < 15) { p *= rnd(s); k++; }
  return k;
}
function simulate(s: Season, f: Fixture, ko: boolean) {
  const d = rating(s, f.a) - rating(s, f.b);
  f.ga = goals(s, Math.max(0.8, 4 + d * 4)); f.gb = goals(s, Math.max(0.8, 4 - d * 4));
  if (ko && f.ga === f.gb) { f.extra = true; if (rnd(s) < 0.5 + d * 0.4) f.ga++; else f.gb++; }
}

const winnerOf = (f: Fixture) => (f.ga! > f.gb! ? f.a : f.b);
/** Oma ottelu nykyisellä kierroksella, null jos ei enää mukana tai kausi on ohi. */
export function myGame(s: Season): Fixture | null {
  return s.winner !== null ? null : s.rounds[s.round]?.games.find((f) => (f.a === 0 || f.b === 0) && f.ga === null) ?? null;
}
export const opponentOf = (f: Fixture) => (f.a === 0 ? f.b : f.a);

export function table(s: Season, group: number): Row[] {
  const rows = new Map(s.groups[group].map((t) => [t, { team: t, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0 }]));
  for (const r of s.rounds) if (!r.knockout) for (const f of r.games) {
    const a = rows.get(f.a), b = rows.get(f.b);
    if (!a || !b || f.ga === null || f.gb === null) continue;
    a.played++; b.played++; a.gf += f.ga; a.ga += f.gb; b.gf += f.gb; b.ga += f.ga;
    if (f.ga === f.gb) { a.drawn++; b.drawn++; a.points++; b.points++; }
    else { const [w, l] = f.ga > f.gb ? [a, b] : [b, a]; w.won++; l.lost++; w.points += 3; }
  }
  return [...rows.values()].sort((p, q) => q.points - p.points || q.gf - q.ga - (p.gf - p.ga) || q.gf - p.gf || p.team - q.team);
}

/** Kirjaa oman ottelun ja pelaa muut kierroksen ottelut. Jos oma joukkue ei jatka, loput kierrokset ratkeavat heti. */
export function recordGame(s: Season, mine: number, theirs: number, extra = false) {
  const f = myGame(s);
  if (!f) return;
  if (s.rounds[s.round].knockout && mine === theirs) throw new Error('pudotuspeli ei voi päättyä tasan');
  [f.ga, f.gb] = f.a === 0 ? [mine, theirs] : [theirs, mine]; f.extra = extra;
  do {
    const r = s.rounds[s.round];
    for (const g of r.games) if (g.ga === null) simulate(s, g, r.knockout);
    advance(s);
  } while (s.winner === null && !myGame(s));
}

function advance(s: Season) {
  const f = formatOf(s), r = s.rounds[s.round];
  if (r.knockout) {
    const through = r.games.map(winnerOf);
    if (through.length === 1) { s.winner = through[0]; return; }
    s.rounds.push(knockout(through));
  } else if (s.round === s.rounds.length - 1) {
    const top = s.groups.map((_, g) => table(s, g).map((q) => q.team));
    if (!f.knockout) { s.winner = top[0][0]; return; }
    // Lohkovoittajat kohtaavat toisen lohkon kakkosen, sarjassa 1-4 ja 2-3
    const seeds = f.groups === 1 ? [top[0][0], top[0][3], top[0][1], top[0][2]]
      : [0, 1].flatMap((side) => { const out: number[] = []; for (let g = 0; g < f.groups; g += 2) out.push(top[g + side][0], top[g + 1 - side][1]); return out; });
    s.rounds.push(knockout(seeds));
  }
  s.round++;
}

/** Tallennetun kauden tarkistus: rikkinäinen tallennus hylätään. */
export function cleanSeason(v: unknown): Season | null {
  const s = v as Season;
  try {
    if (!s || !FORMATS.some((f) => f.id === s.format) || !Object.keys(LEVELS).includes(s.level) || ![1, 2, 3].includes(s.minutes)) return null;
    if (s.teams[0] !== -1 || !s.teams.slice(1).every((t) => RIVALS[t]) || !s.rounds[s.round] || !Number.isInteger(s.seed)) return null;
    if (!s.rounds.every((r) => r.games.every((f) => s.teams[f.a] !== undefined && s.teams[f.b] !== undefined))) return null;
    s.groups.forEach((_, g) => table(s, g));
    return s;
  } catch { return null; }
}
