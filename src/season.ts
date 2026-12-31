// Turnaukset ja sarjat: otteluohjelma, muiden ottelujen tulokset, taulukot ja jatkopelit. Ei tunne käyttöliittymää.
import { tx } from './lang.ts';
import type { Strict } from './store.ts';
import { LEVELS, emptyStat, type Level, type Stat } from './sim.ts';
import { INJURIES, cleanSquad, develop, fieldSkills, fielded, heal, newSquad, swapSquad, type Squad } from './growth.ts';
import { diceOf, levelFor, ratingFor, teamLevel } from './skills.ts';
import { SUBS, bestOf } from './players.ts';
import { RIVALS, clubsIn } from './teams.ts';

export type Kind = 'cup' | 'league';
/** groups = lohkojen määrä (0 = suoraan pudotuspelit), size = joukkueita lohkossa, legs = kohtaamiset, knockout = jatkoon pääsevät. division = sarjakauden taso (DIVISIONS). */
export type Format = { id: string; kind: Kind; name: string; info: string; groups: number; size: number; legs: number; knockout: number; division?: number };
export const FORMATS: Format[] = [
  { id: 'pikacup', kind: 'cup', name: 'Pikacup', info: '4 joukkuetta: välierä ja loppuottelu', groups: 0, size: 4, legs: 0, knockout: 4 },
  { id: 'cup8', kind: 'cup', name: 'Cup', info: '8 joukkuetta: kolme voittoa mestaruuteen', groups: 0, size: 8, legs: 0, knockout: 8 },
  { id: 'cup16', kind: 'cup', name: 'Suurcup', info: '16 joukkuetta: neljä voittoa mestaruuteen', groups: 0, size: 16, legs: 0, knockout: 16 },
  { id: 'lohko8', kind: 'cup', name: 'Lohkoturnaus', info: '2 lohkoa, 4 joukkuetta kussakin, sitten välierät', groups: 2, size: 4, legs: 1, knockout: 4 },
  { id: 'lohko16', kind: 'cup', name: 'Mestaruusturnaus', info: '4 lohkoa, 4 joukkuetta kussakin, sitten puolivälierät', groups: 4, size: 4, legs: 1, knockout: 8 },
  { id: 'liiga', kind: 'league', name: 'Liiga', info: '10 joukkuetta, 9 ottelua, kaksi putoaa', groups: 1, size: 10, legs: 1, knockout: 0, division: 0 },
  { id: 'div1', kind: 'league', name: '1. divisioona', info: '10 joukkuetta, 9 ottelua, kaksi nousee ja kaksi putoaa', groups: 1, size: 10, legs: 1, knockout: 0, division: 1 },
  { id: 'div2', kind: 'league', name: '2. divisioona', info: '10 joukkuetta, 9 ottelua, kaksi nousee ja kaksi putoaa', groups: 1, size: 10, legs: 1, knockout: 0, division: 2 },
  { id: 'div3', kind: 'league', name: '3. divisioona', info: '10 joukkuetta, 9 ottelua, kaksi nousee', groups: 1, size: 10, legs: 1, knockout: 0, division: 3 },
  { id: 'sarja6', kind: 'league', name: 'Lyhyt sarja', info: '6 joukkuetta, 5 ottelua', groups: 1, size: 6, legs: 1, knockout: 0 },
  { id: 'tupla6', kind: 'league', name: 'Kaksinkertainen sarja', info: '6 joukkuetta, 10 ottelua', groups: 1, size: 6, legs: 2, knockout: 0 },
  { id: 'sarja8', kind: 'league', name: 'Sarja ja pudotuspelit', info: '8 joukkuetta, 7 ottelua, 4 parasta jatkoon', groups: 1, size: 8, legs: 1, knockout: 4 },
  { id: 'sarja12', kind: 'league', name: 'Pitkä sarja', info: '12 joukkuetta, 11 ottelua', groups: 1, size: 12, legs: 1, knockout: 0 },
];

export type Fixture = { a: number; b: number; ga: number | null; gb: number | null; extra: boolean; pens?: boolean; sim?: boolean }; // extra = ratkesi jatkoajalla tai sen jälkeen, pens = rangaistuslaukauksilla, sim = oma ottelu simuloitiin
/** Pelaajan ottelut, maalit ja syötöt. Pelaajat ovat korttien järjestyksessä (PLACES). */
export type Tally = [games: number, goals: number, assists: number];
/** Pelatun ottelun maalit ja syötöt korttien järjestyksessä. */
export type Lines = [goals: number, assists: number][];
export type Round = { name: string; knockout: boolean; games: Fixture[] };
/** teams: joukkueiden indeksit RIVALS-listassa, oma joukkue on -1 ja aina ensimmäisenä. */
export type Season = {
  format: string; level: Level; minutes: number; seed: number; teams: number[]; groups: number[][];
  rounds: Round[]; round: number; winner: number | null;
  squad: Squad; // oman joukkueen tähdet, vire ja kehitys tämän turnauksen tai sarjan ajan
  calls?: { foul: Strict; strict: Strict }; // alussa valitut rikkeet ja jäähyt, puuttuu kun sarjataso määrää ne
  foes?: number; // turnauksen vastustajien valittu tähtitaso, puuttuu kun taso vaihtelee
  scorers: Tally[][]; since: number; // pistepörssi joukkueittain ja kierros, josta alkaen se on laskettu
};
export type Row = { team: number; played: number; won: number; drawn: number; lost: number; gf: number; ga: number; points: number };

export const formatOf = (s: Season) => FORMATS.find((f) => f.id === s.format)!;
/** Sarjakauden nousijat ja putoajat: ylimmästä ei nousta eikä alimmasta pudota. */
export const movesOf = (f: Format) => ({ up: f.division ? 2 : 0, down: f.division !== undefined && f.division < 3 ? 2 : 0 });
/** Rikkeitä ja jäähyjä vihelletään 2. ja 3. divisioonassa vähän, ylempänä normaalisti. null = asetusten mukaan. */
export const whistleOf = (f: Format): 'low' | 'normal' | null => (f.division === undefined ? null : f.division >= 2 ? 'low' : 'normal');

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

/** Kierroksen nimi valitulla kielellä. Tallennuksessa nimet ovat suomeksi. */
export const roundName = (name: string) => { const n = name.match(/^(\d+)\. kierros$/)?.[1]; return n ? tx('{0}. kierros', n) : tx(name); };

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

/** Turnauksiin ja sarjoihin arvotaan joukkueet Liigasta 2. divisioonaan: keskitaso on kolme tähteä. */
const ENTRANTS = RIVALS.map((_, i) => i).filter((i) => RIVALS[i].division < 3);

/** Vastustajien tähtitason vaihtoehdot turnaukseen, 0 = vaihteleva. */
export const FOE_STARS = [0, 2, 2.5, 3, 3.5, 4];
/** Turnaus: vastustajiksi arvotaan valittua tähtitasoa lähimpänä olevia joukkueita. */
export function createCup(formatId: string, level: Level, minutes: number, seed: number, skills: number[][], stars: number): Season {
  if (!stars) return createSeason(formatId, level, minutes, seed, skills);
  const f = FORMATS.find((q) => q.id === formatId)!, count = Math.max(1, f.groups) * f.size - 1, far = (i: number) => Math.abs(levelFor(RIVALS[i].rating) - stars);
  const near = RIVALS.map((_, i) => i).sort((a, b) => far(a) - far(b)).slice(0, Math.max(count, 10)), dice = diceOf(`turnaus${seed}`);
  for (let i = near.length - 1; i > 0; i--) { const j = Math.floor(dice() * (i + 1)); [near[i], near[j]] = [near[j], near[i]]; }
  return { ...createSeason(formatId, level, minutes, seed, skills, [-1, ...near.slice(0, count)]), foes: stars };
}

/** Ilman omia taitoja joukkue on neljän tähden joukkue. */
const FOUR = Array.from({ length: 11 + SUBS }, (_, i) => Array<number>(i === 5 ? 3 : 6).fill(4));
/** skills = kokoonpanon ja varapelaajien taidot alussa. teams = uran sarjan joukkueet valmiina. */
export function createSeason(formatId: string, level: Level, minutes: number, seed: number, skills: number[][] = FOUR, teams?: number[]): Season {
  const f = FORMATS.find((q) => q.id === formatId)!, count = Math.max(1, f.groups) * f.size;
  const s: Season = { format: f.id, level, minutes, seed: seed | 0, teams: [-1], groups: [], rounds: [], round: 0, winner: null, squad: newSquad(skills), scorers: [], since: 0 };
  // Sarjakaudella oma joukkue korvaa sarjatason heikoimman, 3. divisioonassa sille on vapaa paikka
  if (teams) s.teams = [...teams];
  else s.teams.push(...(f.division !== undefined ? clubsIn(f.division) : shuffle(s, ENTRANTS)).slice(0, count - 1));
  s.scorers = blank(s);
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

/** Oman joukkueen taso seuraavassa ottelussa: kokoonpanon tähdet ja vire. */
export const ownLevel = (s: Season) => teamLevel(fieldSkills(s.squad));
const rating = (s: Season, team: number) => (s.teams[team] < 0 ? ratingFor(ownLevel(s)) : RIVALS[s.teams[team]].rating);
function goals(s: Season, mean: number): number { // Poisson-jakauma
  const l = Math.exp(-mean); let k = 0, p = rnd(s);
  while (p > l && k < 15) { p *= rnd(s); k++; }
  return k;
}
/** Ottelun vauhti: keskiarvo 1. Osa otteluista on maalijuhlia ja osa tiukkoja vääntöjä, joten maalimäärä vaihtelee enemmän kuin pelkällä sattumalla. */
function tempo(s: Season): number {
  const spread = 0.36, normal = Math.sqrt(-2 * Math.log(1 - rnd(s))) * Math.cos(2 * Math.PI * rnd(s));
  return Math.exp(normal * spread - (spread * spread) / 2);
}
function simulate(s: Season, f: Fixture, ko: boolean) {
  const d = rating(s, f.a) - rating(s, f.b), t = tempo(s);
  f.extra = false; delete f.pens;
  f.ga = goals(s, Math.max(0.8, 4 + d * 4) * t); f.gb = goals(s, Math.max(0.8, 4 - d * 4) * t);
  if (ko && f.ga === f.gb) { f.extra = true; if (rnd(s) < 0.5) f.pens = true; if (rnd(s) < 0.5 + d * 0.4) f.ga++; else f.gb++; }
}

// ---------- Pistepörssi ----------
const PLAYERS = 11, KEEPER = 5;
/** Omassa joukkueessa on kokoonpanon jälkeen myös varapelaajien rivit. */
const rowsOf = (team: number) => (team === 0 ? PLAYERS + SUBS : PLAYERS);
const blank = (s: Season): Tally[][] => s.teams.map((_, t) => Array.from({ length: rowsOf(t) }, (): Tally => [0, 0, 0]));
/** Kokoonpanon vaihto kesken kauden: pistepörssin rivit, tähdet ja vire seuraavat pelaajia. */
export function swapScorers(s: Season | null, a: number, b: number) { if (s) { const t = s.scorers[0]; [t[a], t[b]] = [t[b], t[a]]; swapSquad(s.squad, a, b); } }
/** Sarjassa pörssiin lasketaan runkosarja, turnauksessa kaikki ottelut. */
const counts = (s: Season, r: Round) => formatOf(s).kind === 'cup' || !r.knockout;
const FORWARDS = [0, 1, 2, 6, 7, 8];
/** Joukkueen kahden tähden paikat. Vastustajilla aina samat, omassa joukkueessa pörssin kaksi parasta. */
export function starsOf(s: Season, team: number): [number, number] {
  const id = s.teams[team];
  if (id >= 0) return bestOf(id);
  const field = fielded(s.squad), best = field.map((slot) => s.scorers[team][slot]).map((t, i) => ({ i, p: t[1] + t[2], g: t[1] })).filter((q) => q.i < PLAYERS && q.i !== KEEPER && q.p > 0).sort((a, b) => b.p - a.p || b.g - a.g).map((q) => q.i);
  const [a, b] = [...best, ...[1, 0, 2].filter((i) => !best.includes(i))];
  return [a, b];
}
function pick(s: Season, weights: number[]): number {
  let r = rnd(s) * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) if ((r -= weights[i]) < 0) return i;
  return weights.length - 1;
}
/** Arvo simuloidun ottelun tekijät ja syöttäjät. */
function drawLines(s: Season, team: number, count: number): Lines {
  const [first, second] = starsOf(s, team), lines = Array.from({ length: PLAYERS }, (): [number, number] => [0, 0]);
  const weigh = (star: number, next: number, forward: number, back: number, keeper: number) => lines.map((_, i) => (i === first ? star : i === second ? next : i === KEEPER ? keeper : FORWARDS.includes(i) ? forward : back));
  const score = weigh(23, 17, 10.5, 4.5, 0), assist = weigh(18, 18, 10, 6.5, 0.7);
  for (let k = 0; k < count; k++) {
    const by = pick(s, score); lines[by][0]++;
    if (rnd(s) < 0.75) lines[pick(s, assist.map((v, i) => (i === by ? 0 : v)))][1]++;
  }
  return lines;
}
/** Pelissä tehdyt maalit: rangaistuslaukauskilpailun voittomaalilla ei ole tekijää. */
export const inPlay = (f: Fixture, team: number) => { const [own, foe] = team === f.a ? [f.ga!, f.gb!] : [f.gb!, f.ga!]; return own - (f.pens && own > foe ? 1 : 0); };
function tally(s: Season, team: number, lines: Lines) {
  (team === 0 ? fielded(s.squad).map((slot) => s.scorers[0][slot]) : s.scorers[team]).forEach((t, i) => { t[0]++; t[1] += lines[i]?.[0] ?? 0; t[2] += lines[i]?.[1] ?? 0; });
}
export type Scorer = { team: number; slot: number; games: number; goals: number; assists: number; points: number };
/** Pistepörssi parhaasta alkaen: koko sarja tai yksi joukkue. */
export function scorers(s: Season, team?: number): Scorer[] {
  return s.scorers.flatMap((list, t) => (team !== undefined && t !== team ? [] : list.map(([games, goals, assists], slot) => ({ team: t, slot, games, goals, assists, points: goals + assists }))))
    .sort((a, b) => b.points - a.points || b.goals - a.goals || a.games - b.games || a.team - b.team || a.slot - b.slot);
}

export const winnerOf = (f: Fixture) => (f.ga! > f.gb! ? f.a : f.b);
/** Oma ottelu nykyisellä kierroksella, null jos ei enää mukana tai kausi on ohi. */
export function myGame(s: Season): Fixture | null {
  return s.winner !== null ? null : s.rounds[s.round]?.games.find((f) => (f.a === 0 || f.b === 0) && f.ga === null) ?? null;
}
export const opponentOf = (f: Fixture) => (f.a === 0 ? f.b : f.a);

/** Oman joukkueen viimeisin ottelu. */
export const lastGame = (s: Season): Fixture | null => s.rounds.flatMap((r) => r.games).filter((f) => (f.a === 0 || f.b === 0) && f.ga !== null).at(-1) ?? null;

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

/** Oman joukkueen kausi sarjatasolla: sijoitus ja miten kävi. null = kausi kesken tai muu sarja. */
export function verdict(s: Season): { place: number; move: 'champion' | 'up' | 'stay' | 'down'; rose: boolean } | null {
  const f = formatOf(s), { up, down } = movesOf(f);
  if (f.division === undefined || s.winner === null) return null;
  const place = table(s, 0).findIndex((r) => r.team === 0) + 1, rose = place <= up;
  return { place, rose, move: place === 1 ? 'champion' : rose ? 'up' : place > f.size - down ? 'down' : 'stay' };
}

/** Oman ottelun simuloinnin voittomahdollisuus tähtien erosta: tasaväkistä vastaan 36 %, tähden parempana 55 % ja tähden heikompana 19 %. Pudotuspelissä tasapelien osuus jaetaan puoliksi. */
export function winChance(s: Season, f: Fixture): number {
  return (1 - DRAW) / (1 + Math.exp(0.2 - 0.96 * (ownLevel(s) - levelFor(rating(s, opponentOf(f))))));
}
const DRAW = 0.2; // tasapelin osuus simuloidussa sarjaottelussa
/** Simuloi oma ottelu: ensin lopputulos, sitten siihen sopivat lukemat. Palauttaa ottelun. */
export function simulateMine(s: Season): Fixture | null {
  const f = myGame(s);
  if (!f) return null;
  const ko = s.rounds[s.round].knockout, win = winChance(s, f) + (ko ? DRAW / 2 : 0), r = rnd(s), want = r < win ? 1 : !ko && r < win + DRAW ? 0 : -1;
  const got = () => Math.sign(f.a === 0 ? f.ga! - f.gb! : f.gb! - f.ga!);
  for (let k = 0; k < 500; k++) { simulate(s, f, ko); if (got() === want) break; }
  if (got() !== want) { const mine = want + 3; [f.ga, f.gb] = f.a === 0 ? [mine, 3] : [3, mine]; f.extra = false; delete f.pens; }
  const [mine, theirs] = f.a === 0 ? [f.ga!, f.gb!] : [f.gb!, f.ga!], extra = f.extra, pens = f.pens;
  f.ga = f.gb = null; f.sim = true;
  recordGame(s, mine, theirs, extra, undefined, pens);
  return f;
}

/** Kirjaa oman ottelun ja pelaa muut kierroksen ottelut. Jos oma joukkue ei jatka, loput kierrokset ratkeavat heti. lines = pelatun ottelun tekijät ja omien pelaajien tilastot, simuloidussa ne arvotaan. hurt = loukkaantuneiden paikat. */
export function recordGame(s: Season, mine: number, theirs: number, extra = false, lines?: { mine: Lines; theirs: Lines; stats?: Stat[]; hurt?: number[] }, pens = false) {
  const f = myGame(s);
  if (!f) return;
  if (s.rounds[s.round].knockout && mine === theirs) throw new Error('pudotuspeli ei voi päättyä tasan');
  [f.ga, f.gb] = f.a === 0 ? [mine, theirs] : [theirs, mine]; f.extra = extra; if (pens) f.pens = true; else delete f.pens;
  const own = lines?.mine ?? drawLines(s, 0, inPlay(f, 0)), field = fielded(s.squad);
  develop(s.squad, { stats: lines?.stats ?? own.map(([goals, assists]) => ({ ...emptyStat(), goals, assists })), minutes: s.minutes, own: inPlay(f, 0), against: inPlay(f, opponentOf(f)), foe: levelFor(rating(s, opponentOf(f))), sim: !lines?.stats }, formatOf(s).kind, () => rnd(s));
  if (counts(s, s.rounds[s.round])) { tally(s, 0, own); tally(s, opponentOf(f), lines?.theirs ?? drawLines(s, opponentOf(f), inPlay(f, opponentOf(f)))); }
  const skaters = field.map((_, i) => i).filter((i) => i !== KEEPER);
  heal(s.squad, field, lines ? lines.hurt ?? [] : rnd(s) < INJURIES.sim ? [skaters[Math.floor(rnd(s) * skaters.length)]] : [], () => rnd(s));
  do {
    const r = s.rounds[s.round];
    for (const g of r.games) if (g.ga === null) {
      simulate(s, g, r.knockout);
      if (counts(s, r)) { tally(s, g.a, drawLines(s, g.a, inPlay(g, g.a))); tally(s, g.b, drawLines(s, g.b, inPlay(g, g.b))); }
    }
    advance(s);
  } while (s.winner === null && !myGame(s));
}

/** Pelaa seuraava kierros sarjasta, jossa oma joukkue ei ole. Pistepörssiä ei lasketa. */
export function playOther(s: Season) {
  for (const g of s.rounds[s.round].games) simulate(s, g, false);
  if (++s.round === s.rounds.length) s.winner = table(s, 0)[0].team;
}

/** Jatkopelien paikat lohkoista: [lohko, sijoitus]. Lohkovoittajat kohtaavat toisen lohkon kakkosen, sarjassa 1-4 ja 2-3. */
function seedsOf(f: Format): [group: number, place: number][] {
  if (f.groups === 1) return [[0, 0], [0, 3], [0, 1], [0, 2]];
  return [0, 1].flatMap((side) => { const out: [number, number][] = []; for (let g = 0; g < f.groups; g += 2) out.push([g + side, 0], [g + 1 - side, 1]); return out; });
}

/** Turnauskaavion paikka: joukkue tai lohkosijoitus, josta paikalle tullaan. Molemmat null = ei vielä selvillä. */
export type Place = { team: number | null; from: [group: number, place: number] | null };
/** mine = oman joukkueen reitti: past = pelattu, next = seuraava ottelu, ahead = edessä, jos voitot jatkuvat (lohkovaiheessa nykyisellä sijoituksella). */
export type Cell = { a: Place; b: Place; game: Fixture | null; mine: 'past' | 'next' | 'ahead' | null };
/** Pudotuspelien kaavio ensimmäisestä kierroksesta loppuotteluun. Ottelun k voittaja jatkaa seuraavan kierroksen otteluun k / 2. */
export function bracket(s: Season): { name: string; cells: Cell[] }[] {
  const f = formatOf(s), played = s.rounds.filter((r) => r.knockout), seeds = f.groups ? seedsOf(f) : [], out: { name: string; cells: Cell[] }[] = [];
  const rank = s.groups.map((_, g) => table(s, g).findIndex((q) => q.team === 0));
  let mine = played.length ? played[0].games.findIndex((g) => g.a === 0 || g.b === 0) : Math.floor(seeds.findIndex(([g, place]) => rank[g] === place) / 2);
  for (let n = f.knockout / 2, r = 0; n >= 1; n /= 2, r++) {
    const cells = Array.from({ length: n }, (_, i): Cell => {
      const game = played[r]?.games[i] ?? null, place = (k: number): Place => ({ team: game && (k ? game.b : game.a), from: !game && r === 0 ? seeds[i * 2 + k] : null });
      return { a: place(0), b: place(1), game, mine: i !== mine ? null : !game ? 'ahead' : game.ga === null ? 'next' : 'past' };
    });
    out.push({ name: koName(n * 2), cells });
    const g = cells[mine]?.game;
    mine = mine < 0 || (g && g.ga !== null && winnerOf(g) !== 0) ? -1 : Math.floor(mine / 2);
  }
  return out;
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
    s.rounds.push(knockout(seedsOf(f).map(([g, place]) => top[g][place])));
  }
  s.round++;
}

/** Tallennetun kauden tarkistus: rikkinäinen tallennus hylätään. */
export function cleanSeason(v: unknown, skills: number[][] = FOUR): Season | null {
  const s = v as Season;
  try {
    if (!s || !FORMATS.some((f) => f.id === s.format) || !Object.keys(LEVELS).includes(s.level) || ![1, 2, 3].includes(s.minutes)) return null;
    if (s.teams[0] !== -1 || !s.teams.slice(1).every((t) => RIVALS[t]) || !s.rounds[s.round] || !Number.isInteger(s.seed)) return null;
    if (!s.rounds.every((r) => r.games.every((f) => s.teams[f.a] !== undefined && s.teams[f.b] !== undefined))) return null;
    s.groups.forEach((_, g) => table(s, g));
    if (s.foes !== undefined && !FOE_STARS.includes(s.foes)) delete s.foes;
    s.squad = cleanSquad(s.squad, skills);
    const count = (n: unknown) => Number.isInteger(n) && (n as number) >= 0;
    // Vanhemmasta tallennuksesta tekijät puuttuvat: pörssi alkaa seuraavasta kierroksesta
    if (Array.isArray(s.scorers?.[0]) && s.scorers[0].length === PLAYERS) for (let i = 0; i < SUBS; i++) s.scorers[0].push([0, 0, 0]); // varapelaajat tulivat myöhemmin
    if (!Array.isArray(s.scorers) || s.scorers.length !== s.teams.length || !count(s.since) || !s.scorers.every((t, k) => Array.isArray(t) && t.length === rowsOf(k) && t.every((q) => Array.isArray(q) && q.length === 3 && q.every(count)))) { s.scorers = blank(s); s.since = s.round; }
    return s;
  } catch { return null; }
}
