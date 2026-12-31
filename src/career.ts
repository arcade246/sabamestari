// Ura: kaudet seuraavat toisiaan, neljä sarjaa pelataan rinnakkain ja joukkueet nousevat ja putoavat. Ei tunne käyttöliittymää.
import { newSquad, type Squad } from './growth.ts';
import { cleanSeason, createSeason, movesOf, FORMATS, playOther, table, verdict, type Season } from './season.ts';
import { levelFor, teamLevel } from './skills.ts';
import type { Level } from './sim.ts';
import { DIVISIONS, RIVALS, clubsIn } from './teams.ts';

/** Päättynyt kausi: sarjataso, sijoitus, joukkueen taso lopussa ja sarjan mestari (-1 = oma joukkue). */
export type Past = { division: number; place: number; level: number; champion: number };
/** at = oman joukkueen sarjataso, clubs = tietokonejoukkueet sarjatasoittain, others = muut sarjat omina kausinaan (oman paikalla null). Oma kausi on tallennettu erikseen, koska se kulkee kuten muutkin sarjat. */
export type Career = { at: number; clubs: number[][]; others: (Season | null)[]; past: Past[] };

/** start = joukkueen taso uran alussa. above = näin paljon (tähteä) sarjan heikoimman yläpuolella kausi vähintään alkaa. levels = vaikeustaso sarjatasoittain. */
export const CAREER = { start: 2, above: 0.05, first: 3, levels: ['extreme', 'hard', 'normal', 'easy'] as Level[] };
/** Uran alimmassa sarjassa vastustajatkaan eivät väsy. */
export const freshFoes = (c: Career | null) => c?.at === CAREER.first;
const LINEUP = 11, KEEPER = 5;
const formatFor = (division: number) => FORMATS.find((f) => f.division === division)!;
/** Joukkueen taso on kokoonpanon keskiarvo: varapelaajat eivät ole siinä mukana. */
export const squadLevel = (skills: number[][]) => teamLevel(skills.slice(0, LINEUP));

/** Siirrä koko joukkueen tasoa tasaisesti, kunnes kokoonpanon keskiarvo on target. Jokainen pelaaja muuttuu yhtä paljon ja vahvuudet säilyvät. exact = pysähdy heti kohdalle, vaikka viimeinen kierros jäisi kesken. */
export function shiftTo(skills: number[][], target: number, exact = false): number[][] {
  const out = skills.map((s) => [...s]), up = squadLevel(out) < target, done = () => (up ? squadLevel(out) >= target - 1e-9 : squadLevel(out) <= target + 1e-9);
  for (let turn = 0; turn < 200 && !done(); turn++) out.forEach((s, i) => {
    if ((i === KEEPER && turn % 2) || (exact && done())) return; // maalivahdilla on puolet vähemmän taitoja
    for (let k = 0; k < s.length; k++) { // seuraava taito, joka vielä mahtuu asteikolle
      const j = (turn + i + k) % s.length;
      if (up ? s[j] < 5 : s[j] > 1) { s[j] += up ? 0.5 : -0.5; return; }
    }
  });
  return out;
}

/** Sarjat uudelle kaudelle: oma kausi ja muut kolme sarjaa. */
function open(at: number, clubs: number[][], minutes: number, seed: number, squad: Squad): { season: Season; others: (Season | null)[] } {
  const make = (d: number, teams: number[]) => createSeason(formatFor(d).id, CAREER.levels[d], minutes, (seed + d * 7919) | 0, undefined, teams);
  const season = make(at, [-1, ...clubs[at]]); season.squad = squad;
  return { season, others: clubs.map((ids, d) => (d === at ? null : make(d, ids))) };
}
/** skills = joukkueen perustaso: ura alkaa samoilla pelaajilla, mutta kokoonpanon keskiarvo on 2 tähteä. Varapelaajat laskevat saman verran, joten he jäävät sen alle. */
export function startCareer(skills: number[][], minutes: number, seed: number): { career: Career; season: Season } {
  const clubs = DIVISIONS.map((_, d) => clubsIn(d)), { season, others } = open(CAREER.first, clubs, minutes, seed, newSquad(shiftTo(skills, CAREER.start, true)));
  return { career: { at: CAREER.first, clubs, others, past: [] }, season };
}
/** Muut sarjat pelaavat yhtä pitkälle kuin oma. */
export function syncCareer(c: Career, own: Season) {
  const rounds = own.winner !== null ? own.rounds.length : own.round;
  for (const o of c.others) if (o) while (o.winner === null && o.round < rounds) playOther(o);
}
/** Lopputaulukon joukkueet parhaasta alkaen, oma joukkue on -1. */
const order = (s: Season) => table(s, 0).map((r) => s.teams[r.team]);
export type Move = { club: number; from: number; to: number };
/** Kauden päätyttyä kaksi nousee ja kaksi putoaa joka sarjarajalla. Tyhjä, jos kausi on kesken. */
export function careerMoves(c: Career, own: Season): Move[] {
  if (own.winner === null) return [];
  syncCareer(c, own);
  return DIVISIONS.flatMap((_, d) => {
    const list = order(d === c.at ? own : c.others[d]!), { up, down } = movesOf(formatFor(d));
    return [...list.slice(0, up).map((club) => ({ club, from: d, to: d - 1 })), ...(down ? list.slice(-down).map((club) => ({ club, from: d, to: d + 1 })) : [])];
  });
}
/** Kuinka mones oma joukkue on tähtien mukaan sarjassa, jossa ovat joukkueet clubs. */
export const starRank = (level: number, clubs: number[]) => 1 + clubs.filter((id) => levelFor(RIVALS[id].rating) >= level).length;
/** Seuraava kausi. Joukkue pitää kaudella kehittyneet tähtensä, joten nopea nousija on uuden sarjan heikoimpia ja hitaammin noussut ehtii vahvistua.
 * Se ei kuitenkaan aloita kautta sarjan heikoimpana. raised = taso ennen ja jälkeen, jos se siksi nousi. */
export function nextSeason(c: Career, own: Season, minutes: number, seed: number): { career: Career; season: Season; raised: [number, number] | null } {
  const end = verdict(own);
  if (!end) throw new Error('kausi on kesken');
  const moves = careerMoves(c, own), mine = moves.find((m) => m.club === -1), at = mine?.to ?? c.at;
  const clubs = c.clubs.map((ids, d) => [...ids.filter((id) => !moves.some((m) => m.club === id)), ...moves.filter((m) => m.to === d && m.club >= 0).map((m) => m.club)]);
  const level = squadLevel(own.squad.skill), goal = Math.min(...clubs[at].map((id) => levelFor(RIVALS[id].rating))) + CAREER.above, lift = level < goal;
  const squad = newSquad(lift ? shiftTo(own.squad.skill, goal) : own.squad.skill); squad.step = [...own.squad.step];
  const { season, others } = open(at, clubs, minutes, seed, squad);
  const past = [...c.past, { division: c.at, place: end.place, level, champion: own.teams[own.winner!] }];
  return { career: { at, clubs, others, past }, season, raised: lift ? [level, squadLevel(squad.skill)] : null };
}

/** Tallennuksen tarkistus: ura ja sen kausi kelpaavat vain yhdessä. */
export function cleanCareer(v: unknown, saved: unknown, skills: number[][]): { career: Career; season: Season } | null {
  const c = v as Career;
  try {
    const season = cleanSeason(saved, shiftTo(skills, CAREER.start, true)), ids = (a: number[]) => [...a].sort((p, q) => p - q).join();
    if (!c || !season || !DIVISIONS[c.at] || season.format !== formatFor(c.at).id || c.clubs.length !== DIVISIONS.length || c.others.length !== DIVISIONS.length) return null;
    if (ids(c.clubs.flat()) !== RIVALS.map((_, i) => i).join() || !c.clubs.every((a, d) => a.length === (d === c.at ? 9 : 10)) || ids(season.teams.slice(1)) !== ids(c.clubs[c.at])) return null;
    for (const [d, o] of c.others.entries()) {
      if (d === c.at) { if (o !== null) return null; continue; }
      if (!o || o.format !== formatFor(d).id || ids(o.teams) !== ids(c.clubs[d]) || !Number.isInteger(o.seed) || o.rounds.length !== season.rounds.length || !o.rounds.every((r) => r.games.every((g) => o.teams[g.a] !== undefined && o.teams[g.b] !== undefined))) return null;
      if (!Number.isInteger(o.round) || o.round < 0 || o.round > o.rounds.length || (o.winner === null) !== o.round < o.rounds.length) return null;
      table(o, 0);
    }
    if (!Array.isArray(c.past) || !c.past.every((p) => DIVISIONS[p.division] && p.place >= 1 && p.place <= 10 && Number.isFinite(p.level) && (p.champion === -1 || RIVALS[p.champion]))) return null;
    syncCareer(c, season);
    return { career: c, season };
  } catch { return null; }
}
