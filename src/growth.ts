// Oman joukkueen kehitys turnauksen tai sarjan aikana: suoritus tilastoista, yhden ottelun vire ja hidas pysyvä muutos. Ei tunne ottelua eikä käyttöliittymää.
import { AIM, PASSING, POWER, READ, SPEED, STAMINA, playerStars, validSkill } from './skills.ts';
import { emptyStat, type Stat } from './sim.ts';

const LINEUP = 11, KEEPER = 5;
/** Ominaisuuden muutos viime ottelussa: up = nousi puoli tähteä, muuten laski. */
export type Change = { slot: number; skill: number; up: boolean };
/** Joukkueen oma kopio tähdistä yhden turnauksen tai sarjan ajan. Rivit ovat kokoonpano ja varapelaajat. step = matka seuraavaan puolen tähden muutokseen (-1..1), form = vire seuraavassa ottelussa, start = pelaajan taso alussa. */
export type Squad = { skill: number[][]; step: number[]; form: number[]; start: number[]; changes: Change[] };

/** rise = puolen tähden askelia ottelussa, kun suoritus on 1. fall = laskun osuus noususta. keeper = maalivahdilla on vain kolme taitoa, joten askel on isompi. sim = simuloidun ottelun paino. */
export const GROWTH = { cup: 2.5, league: 1.1, fall: 0.4, keeper: 0.5, sim: 0.7 };
/** Vire: suorituksen rajat ja vaikutus kaikkiin ominaisuuksiin seuraavassa ottelussa. */
export const FORM = { great: 0.75, good: 0.4, bad: -0.65 };

const mean = (a: number[]) => a.reduce((t, v) => t + v, 0) / a.length, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const newSquad = (skills: number[][]): Squad => ({ skill: skills.map((s) => [...s]), step: skills.map(() => 0), form: skills.map(() => 0), start: skills.map(mean), changes: [] });
/** Taidot seuraavaan otteluun vireen kanssa. */
export const matchSkills = (q: Squad): number[][] => q.skill.map((s, i) => s.map((v) => clamp(v + q.form[i], 1, 5)));
export function swapSquad(q: Squad, a: number, b: number) {
  for (const list of [q.skill, q.step, q.form, q.start] as unknown[][]) [list[a], list[b]] = [list[b], list[a]];
  for (const c of q.changes) c.slot = c.slot === a ? b : c.slot === b ? a : c.slot;
}
/** Tallennuksen tarkistus: viallinen alkaa alusta joukkueen omilla tähdillä. */
export function cleanSquad(v: unknown, skills: number[][]): Squad {
  const q = v as Squad, n = skills.length, list = (a: unknown, ok: (x: number) => boolean) => Array.isArray(a) && a.length === n && a.every((x) => typeof x === 'number' && ok(x));
  const good = q && Array.isArray(q.skill) && q.skill.length === n && q.skill.every(validSkill) && list(q.step, (x) => Math.abs(x) <= 1) && list(q.form, (x) => [-0.5, 0, 0.5, 1].includes(x)) && list(q.start, (x) => x >= 1 && x <= 5)
    && Array.isArray(q.changes) && q.changes.every((c) => c && q.skill[c.slot]?.[c.skill] !== undefined && typeof c.up === 'boolean');
  return good ? q : newSquad(skills);
}

/** Suorituksen pisteet ja odotus pelipaikoittain, kun erä on yhden minuutin ja joukkueet tasaväkisiä (mitattu tekoälyn otteluista). sd = tavallinen vaihtelu. */
const WORTH: Partial<Stat> = { goals: 3, assists: 2, shots: 0.4, steals: 0.5, cuts: 0.7, blocks: 1, penalties: -1.5 };
const PAR = {
  wing: { stat: { goals: 0.22, assists: 0.13, shots: 0.9, steals: 1.4, cuts: 0.38, blocks: 0.02, penalties: 0.08 }, sd: 1.85 },
  centre: { stat: { goals: 0.35, assists: 0.14, shots: 1.3, steals: 1.9, cuts: 0.42, blocks: 0.03, penalties: 0.08 }, sd: 2.2 },
  back: { stat: { goals: 0.03, assists: 0.08, shots: 0.17, steals: 0.75, cuts: 0.14, blocks: 0.19, penalties: 0.04 }, sd: 1.1 },
};
const worth = (s: Partial<Stat>, keys = Object.keys(WORTH) as (keyof Stat)[]) => keys.reduce((t, k) => t + (s[k] ?? 0) * WORTH[k]!, 0);
/** minutes = erän pituus, diff = oman joukkueen maaliero, foe = vastustajan taso tähtinä, sim = simuloitu ottelu, josta tiedetään vain maalit ja syötöt. */
export type Played = { stats: Stat[]; minutes: number; own: number; against: number; foe: number; sim: boolean };
/** Suoritus paikan ja tason odotukseen verrattuna: 0 = odotettu, 1 = loistava, -1 = heikko. */
export function performance(slot: number, level: number, m: Played): number {
  const s = m.stats[slot] ?? emptyStat(), edge = level - m.foe, team = 0.12 * clamp(m.own - m.against - edge * 0.8, -4, 4);
  let z: number;
  if (slot === KEEPER) {
    if (m.sim) z = (4 - 0.87 * edge - m.against) / 2.4;
    else {
      const faced = s.saves + s.conceded, e = clamp(0.745 + 0.02 * edge, 0.6, 0.85);
      z = faced ? (s.saves - faced * e) / Math.sqrt(Math.max(3, faced) * e * (1 - e)) : 0;
    }
  } else {
    const par = slot === 1 || slot === 7 ? PAR.centre : [3, 4, 9, 10].includes(slot) ? PAR.back : PAR.wing, time = m.sim ? 2.3 : m.minutes;
    const keys = m.sim ? (['goals', 'assists'] as (keyof Stat)[]) : undefined;
    z = (worth(s, keys) - worth(par.stat, keys) * time * Math.exp(0.16 * edge)) / (par.sd * Math.sqrt(time));
  }
  return clamp(0.6 * z + team, -1, 1.5);
}

/** Ottelun vaikutus kokoonpanoon: uusi vire ja pysyvä kehitys. Varapelaajan vire palautuu, kun hän ei pelaa. */
export function develop(q: Squad, m: Played, kind: 'cup' | 'league', random: () => number) {
  q.changes = [];
  for (let i = 0; i < q.skill.length; i++) {
    if (i >= LINEUP) { q.form[i] = 0; continue; }
    const level = mean(q.skill[i]), p = performance(i, level, m), s = m.stats[i] ?? emptyStat();
    q.form[i] = p >= FORM.great ? 1 : p >= FORM.good ? 0.5 : p <= FORM.bad ? -0.5 : 0;
    // Mitä parempi pelaaja jo on, sitä hitaammin hän kehittyy
    const rate = GROWTH[kind] * (i === KEEPER ? GROWTH.keeper : 1) * (m.sim ? GROWTH.sim : 1);
    q.step[i] += rate * p * (p > 0 ? clamp((5.25 - level) / 1.25, 0.15, 1.4) : GROWTH.fall);
    while (Math.abs(q.step[i]) >= 1) {
      const up = q.step[i] > 0; q.step[i] -= up ? 1 : -1;
      const skill = pickSkill(q.skill[i], i, s, up, random);
      if (skill >= 0) { q.skill[i][skill] += up ? 0.5 : -0.5; q.changes.push({ slot: i, skill, up }); }
    }
  }
}
/** Nousu tulee siihen, missä pelaaja onnistui ottelussa. Lasku osuu satunnaiseen ominaisuuteen. */
function pickSkill(skill: number[], slot: number, s: Stat, up: boolean, random: () => number): number {
  const w = skill.map(() => 1);
  if (up && slot !== KEEPER) {
    w[POWER] = 0.4 + s.goals; w[AIM] = 0.4 + s.goals + s.shots * 0.15; w[PASSING] = 0.5 + s.assists * 1.5; w[SPEED] = 0.6; w[STAMINA] = 0.6; w[READ] = 0.4 + (s.steals + s.cuts) * 0.2 + s.blocks * 0.6;
  }
  skill.forEach((v, i) => { if (up ? v >= 5 : v <= 1) w[i] = 0; });
  const all = w.reduce((a, b) => a + b, 0);
  if (!all) return -1;
  let r = random() * all;
  for (let i = 0; i < w.length; i++) if (w[i] && (r -= w[i]) < 0) return i;
  return w.reduce((last, v, i) => (v > 0 ? i : last), -1);
}
/** Pelaajan muutos turnauksen tai sarjan alusta tähtinä. */
export const gained = (q: Squad, slot: number) => mean(q.skill[slot]) - q.start[slot];
export const squadStars = (q: Squad, slot: number) => playerStars(q.skill[slot]);
