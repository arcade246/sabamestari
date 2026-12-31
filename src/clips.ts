// Äänitiedostot ja ääniryhmät. Jokaisesta äänestä on yksi tai useampi versio: public/sounds/<nimi><numero>.ogg
/** [ryhmä, versioita, voimakkuus]. Versiot on tasattu keskenään, joten voimakkuus on äänen paikka kokonaisuudessa. */
export const CLIPS = {
  // Pallo ja mailat
  pass: ['ball', 8, 0.94], lift: ['ball', 3, 0.93], wrist: ['ball', 5, 1.89], slap: ['ball', 5, 1.07], fire: ['ball', 1, 1.2], touch: ['ball', 6, 0.36], board: ['ball', 4, 0.69], floor: ['ball', 3, 0.59], post: ['ball', 4, 0.8], steal: ['ball', 5, 0.53],
  // Pelaajat
  save: ['body', 4, 1.46], block: ['body', 3, 0.75], tackle: ['body', 4, 2.6], crash: ['body', 3, 0.64], fall: ['body', 4, 1.97], squeak: ['body', 6, 0.1],
  // Pilli: aloitus, pallo ulkona, rike, jäähy, maali, erän loppu ja ottelun loppu
  start: ['ref', 3, 0.27], out: ['ref', 3, 0.24], foul: ['ref', 3, 0.39], card: ['ref', 3, 0.57], goal: ['ref', 3, 0.36], period: ['ref', 2, 0.45], final: ['ref', 2, 0.38],
  // Yleisön reaktiot
  cheer: ['crowd', 6, 2.08], clap: ['crowd', 4, 0.71], groan: ['crowd', 3, 1.1], ooh: ['crowd', 4, 0.72], boo: ['crowd', 4, 0.79], chant: ['crowd', 2, 0.44],
  // Yleisön taustaääni soi silmukassa
  hum: ['hall', 1, 0.2], talk: ['hall', 1, 0.16], buzz: ['hall', 1, 0.49],
  horn: ['horn', 2, 0.59], buzzer: ['horn', 1, 0.47],
  riff: ['party', 2, 0.39], slide: ['party', 2, 0.28], heap: ['party', 2, 1.53], mop: ['party', 3, 0.07], slowmo: ['party', 1, 0.39],
  click: ['menu', 2, 0.2],
} as const satisfies Record<string, readonly [string, number, number]>;
export type ClipId = keyof typeof CLIPS;
/** Taustasilmukoiden pituus sekunteina. Tiedoston alussa ja lopussa on kymmenesosan verran samaa ääntä, jotta sauma ei kuulu. */
export const LOOPS = { hum: 23, talk: 17, buzz: 17 } as const;
export type LoopId = keyof typeof LOOPS;

export type GroupId = (typeof CLIPS)[ClipId][0];
export const GROUPS: { id: GroupId; name: string }[] = [
  { id: 'ball', name: 'Pallo ja mailat' }, { id: 'body', name: 'Pelaajat' }, { id: 'ref', name: 'Tuomarin pilli' }, { id: 'crowd', name: 'Yleisön reaktiot' },
  { id: 'hall', name: 'Yleisön taustaääni' }, { id: 'horn', name: 'Maalitorvi ja summeri' }, { id: 'party', name: 'Tuuletukset ja tauot' }, { id: 'menu', name: 'Valikon napit' },
];
/** Ryhmien voimakkuudet prosentteina, 0 = pois. */
export type Mix = Record<GroupId, number>;
export const MIX = { step: 25, max: 100 };
export const defaultMix = () => Object.fromEntries(GROUPS.map((g) => [g.id, MIX.max])) as Mix;
export function cleanMix(v: unknown): Mix {
  const m = defaultMix(), s = (typeof v === 'object' && v ? v : {}) as Partial<Mix>;
  for (const g of GROUPS) { const n = s[g.id]; if (Number.isInteger(n) && n! >= 0 && n! <= MIX.max && n! % MIX.step === 0) m[g.id] = n!; }
  return m;
}

/** Arpoo äänen version niin, ettei sama kuulu heti uudelleen: viimeksi soineista jätetään väliin noin puolet. */
export class Deck {
  private random: () => number; private recent = new Map<ClipId, number[]>();
  constructor(random: () => number = Math.random) { this.random = random; }
  draw(id: ClipId): number {
    const count: number = CLIPS[id][1], past = this.recent.get(id) ?? [], free = Array.from({ length: count }, (_, i) => i + 1).filter((n) => !past.includes(n));
    const n = free[Math.min(free.length - 1, Math.floor(this.random() * free.length))];
    this.recent.set(id, [...past, n].slice(-Math.floor(count / 2)).filter(() => count > 1));
    return n;
  }
}
