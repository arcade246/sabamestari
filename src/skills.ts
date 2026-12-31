// Pelaajien ominaisuudet 1,0-5,0 tähteä puolen tähden välein ja niiden vaikutus kentällä. Kolme tähteä on peruspeli ilman muutoksia.

/** Taitojen järjestys pelaajakorteissa. Maalivahdilla on omat kolme taitoa. */
import { dec } from './lang.ts';
export const SKILLS = [
  { name: 'Kovuus', info: 'Vetokovuus: laukauksen nopeus' }, { name: 'Tarkkuus', info: 'Vetotarkkuus: laukauksen hajonta' }, { name: 'Syöttö', info: 'Syötön tarkkuus ja hieman kovuutta' },
  { name: 'Nopeus', info: 'Juoksun ja spurtin nopeus' }, { name: 'Kestävyys', info: 'Energian kulutus ja palautuminen' }, { name: 'Pelinluku', info: 'Riistot, syötönkatkot, blokit ja tietokoneen reagointi' },
];
export const KEEPER_SKILLS = [
  { name: 'Torjunta', info: 'Reagointi ja pallon pysäyttäminen' }, { name: 'Sijoitus', info: 'Sijoittuminen ja liikkuminen maalilla' }, { name: 'Avaukset', info: 'Heiton tarkkuus ja vauhti' },
];
export const POWER = 0, AIM = 1, PASSING = 2, SPEED = 3, STAMINA = 4, READ = 5;
export const REFLEX = 0, PLACING = 1, THROW = 2;

/** Vaikutus viidellä tähdellä, yhdellä tähdellä yhtä paljon toiseen suuntaan. noise = heikon syöttäjän lisähajonta (rad). */
export const EDGE = {
  power: 0.08, aim: 0.25, pass: 0.4, passSpeed: 0.05, noise: 0.14, speed: 0.04, stamina: 0.25,
  steal: 0.2, tackle: 0.12, block: 0.15, think: 0.25,
  reflex: 0.25, slip: 0.02, walk: 0.25, lunge: 0.05, placed: 0.015, throw: 0.08,
};
/** Taito välillä -1..1. Ilman taitoja (kaksinpeli) ja kolmella tähdellä 0. */
export const edge = (p: { skill: number[] | null }, i: number) => (p.skill ? (p.skill[i] - 3) / 2 : 0);

const mean = (a: number[]) => a.reduce((t, v) => t + v, 0) / a.length;
const half = (v: number) => Math.max(1, Math.min(5, Math.round(v * 2) / 2));
/** Pelaajan tähdet: ominaisuuksien keskiarvo puolen tähden tarkkuudella. */
export const playerStars = (skill: number[]) => half(mean(skill));
/** Joukkueen taso tarkkana ja tähtinä: pelaajien keskiarvo. */
export const teamLevel = (skills: number[][]) => mean(skills.map(mean));
export const teamStars = (skills: number[][]) => half(teamLevel(skills));
/** Tähdet merkkeinä. ⯪ on puoliksi täynnä oleva tähti, ja molemmat piirtää pelin oma fontti (tools/stars.py). */
export const starText = (n: number) => '★'.repeat(Math.floor(n)) + (n % 1 ? '⯪' : '');
export const skillText = (n: number) => dec(n);

/** Pelaajatyypit: poikkeamat pelaajan omasta tasosta, summa aina 0. */
const TYPES = {
  gun: [1, 0.5, -0.5, -0.5, 0, -0.5], scorer: [0, 1, 0, 0.5, -0.5, -1], maker: [-1, 0, 1, 0, -0.5, 0.5],
  runner: [-0.5, -0.5, 0, 1, 1, -1], guard: [0, -1, 0, -0.5, 0.5, 1], even: [0, 0, 0, 0, 0, 0],
};
const WING = [TYPES.gun, TYPES.scorer, TYPES.runner, TYPES.even], CENTRE = [TYPES.maker, TYPES.scorer, TYPES.even, TYPES.maker], BACK = [TYPES.guard, TYPES.gun, TYPES.maker, TYPES.guard];
const KEEPER = 5, KEEPERS = [[0.5, -0.5, 0], [-0.5, 0.5, 0], [0.5, 0, -0.5], [0, 0, 0]];

/** Toistettava arpa merkkijonosta: samat nimet antavat aina samat taidot. */
export function diceOf(text: string): () => number {
  let s = 2166136261;
  for (const c of text) s = Math.imul(s ^ c.codePointAt(0)!, 16777619) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Arvo 11 pelaajan taidot korttien järjestyksessä niin, että joukkueen keskiarvo on target. best = joukkueen kaksi parasta. */
export function drawSkills(target: number, best: [number, number], random: () => number = Math.random): number[][] {
  const pick = <T>(list: T[]) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const team = Array.from({ length: 11 }, (_, i) => {
    const at = target + (i === best[0] ? 0.8 : i === best[1] ? 0.6 : (random() - 0.5) * 0.8);
    const type = i === KEEPER ? pick(KEEPERS) : [1, 7].includes(i) ? pick(CENTRE) : [3, 4, 9, 10].includes(i) ? pick(BACK) : pick(WING);
    return type.map((d) => half(at + d + (random() - 0.5) * 0.5));
  });
  const others = team.map((_, i) => i).filter((i) => !best.includes(i));
  for (let k = 0; k < 2000; k++) {
    const off = target - teamLevel(team);
    if (Math.abs(off) < 0.02) break;
    const s = team[pick(others)], i = Math.floor(random() * s.length);
    s[i] = half(s[i] + Math.sign(off) * 0.5);
  }
  // Tähtipelaajat ovat aina kenttäpelaajista parhaat
  best.forEach((b, n) => {
    for (const i of team.keys()) if (i !== b && i !== KEEPER && !(n && i === best[0]) && mean(team[i]) > mean(team[b])) [team[i], team[b]] = [team[b], team[i]];
  });
  return team;
}
/** Pelaaja, jonka ominaisuuksien keskiarvo on täsmälleen level. */
function drawExact(level: number, type: number[], random: () => number): number[] {
  const s = type.map((d) => half(level + d + (random() - 0.5) * 0.5));
  for (let k = 0; k < 500; k++) {
    const off = level * s.length - s.reduce((t, v) => t + v, 0);
    if (Math.abs(off) < 0.25) break;
    const i = Math.min(s.length - 1, Math.floor(random() * s.length)); s[i] = half(s[i] + Math.sign(off) * 0.5);
  }
  return s;
}
const oneOf = <T>(list: T[], random: () => number) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
/** Oman joukkueen alku: ykköskentässä yksi neljän tähden hyökkääjä ja puolustaja. Muista kolme tai neljä on 3,5 tähden pelaajia, yhtä moni 2,5 tähden ja loput kolmen, joten keskiarvo on aina 3,18 ja varapelaajien kanssa tasan 3. forward ja back = neljän tähden pelaajien paikat, muuten arvotaan. */
export function drawOwnSkills(random: () => number = Math.random, forward?: number, back?: number): number[][] {
  const drawn = [oneOf([0, 1, 2], random), oneOf([3, 4], random)], stars = [forward ?? drawn[0], back ?? drawn[1]], pairs = oneOf([3, 4], random);
  const levels: number[] = Array.from({ length: 9 }, (_, i) => (i < pairs ? 3.5 : i < pairs * 2 ? 2.5 : 3));
  for (let i = 8; i > 0; i--) { const j = Math.min(i, Math.floor(random() * (i + 1))); [levels[i], levels[j]] = [levels[j], levels[i]]; }
  return Array.from({ length: 11 }, (_, i) => drawExact(stars.includes(i) ? 4 : levels.pop()!, oneOf(i === KEEPER ? KEEPERS : [1, 7].includes(i) ? CENTRE : [3, 4, 9, 10].includes(i) ? BACK : WING, random), random));
}
/** Oman joukkueen kaksi varapelaajaa: hyökkääjä ja puolustaja, kumpikin kaksi tähteä. */
export const drawSubSkills = (random: () => number = Math.random): number[][] => [[...WING, TYPES.maker], BACK].map((types) => drawExact(2, oneOf(types, random), random));
/** Vastustajan tähdet joukkueen vahvuudesta: 0,2 on puolitoista ja 0,85 neljä ja puoli tähteä. */
export const levelFor = (rating: number) => Math.max(1, Math.min(5, 1.5 + ((rating - 0.2) / 0.65) * 3));
/** Sama toisin päin: joukkueen vahvuus tähdistä. */
export const ratingFor = (level: number) => 0.2 + ((level - 1.5) / 3) * 0.65;
/** Tallennetut taidot kelpaavat vain kokonaisina. */
export const validSkill = (v: unknown, i: number): v is number[] => Array.isArray(v) && v.length === (i === KEEPER ? 3 : 6) && v.every((n) => typeof n === 'number' && n >= 1 && n <= 5 && n * 2 === Math.round(n * 2));
