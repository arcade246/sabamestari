// Joukkueet ja peliasut.
import { tx } from './lang.ts';
import type { Plan } from './plans.ts';
export type Pattern = 'plain' | 'hoops' | 'stripes' | 'band' | 'sash' | 'halves' | 'quarters';
export type Kit = { pattern: Pattern; wide: boolean; jersey: number; second: number; sleeves: number; shorts: number; socks: number };
/** division = sarjataso, DIVISIONS-listan indeksi. rating = vahvuus, josta tähdet lasketaan (levelFor). floor = kotihallin lattia, FLOORS-listan indeksi. style = oma taktiikka, kun taktiikat ovat mukana. */
export type Club = { name: string; kit: Kit; division: number; rating: number; floor: number; style: Plan };

export const PATTERNS: { id: Pattern; name: string }[] = [
  { id: 'plain', name: 'Kokovärinen' }, { id: 'hoops', name: 'Vaakaraidat' }, { id: 'stripes', name: 'Pystyraidat' },
  { id: 'band', name: 'Rintaraita' }, { id: 'sash', name: 'Vinoraita' }, { id: 'halves', name: 'Puolikkaat' }, { id: 'quarters', name: 'Ruudut' },
];
/** Leveys vaikuttaa vain raitoihin. */
export const hasWidth = (p: Pattern) => p === 'hoops' || p === 'stripes' || p === 'band' || p === 'sash';

export const SWATCHES = [0xd82f38, 0x8c1f3a, 0xf07a28, 0xf5d23c, 0x9ad14b, 0x2c8a57, 0x1f5a4a, 0x3fc0c8, 0x2f7fe0, 0x20356e, 0x6b46b0, 0xe86aa6, 0x7a4a2a, 0xffffff, 0x9aa3b5, 0x20242e];

const kit = (pattern: Pattern, wide: boolean, jersey: number, second: number, sleeves: number, shorts: number, socks: number): Kit =>
  ({ pattern, wide, jersey, second, sleeves, shorts, socks });

export const HOME_KIT = kit('plain', true, 0xd82f38, 0xffffff, 0xd82f38, 0xf2f3f7, 0xd82f38);
export const AWAY_KIT = kit('plain', true, 0xf3f5fa, 0x20242e, 0xf3f5fa, 0x272c3a, 0xf3f5fa);

/** Valmiit asut omalle joukkueelle. */
export const PRESETS: { name: string; kit: Kit }[] = [
  { name: 'Klassikko', kit: HOME_KIT },
  { name: 'Ampiainen', kit: kit('hoops', false, 0xf5d23c, 0x20242e, 0xf5d23c, 0x20242e, 0xf5d23c) },
  { name: 'Merimies', kit: kit('hoops', true, 0xffffff, 0x20356e, 0x20356e, 0x20356e, 0xffffff) },
  { name: 'Seepra', kit: kit('stripes', false, 0xffffff, 0x20242e, 0x20242e, 0x20242e, 0xffffff) },
  { name: 'Perinne', kit: kit('stripes', true, 0x2f7fe0, 0xffffff, 0x2f7fe0, 0xffffff, 0x2f7fe0) },
  { name: 'Metsä', kit: kit('band', true, 0x2c8a57, 0xf5d23c, 0x1f5a4a, 0x20242e, 0x2c8a57) },
  { name: 'Liila', kit: kit('sash', true, 0x6b46b0, 0xffffff, 0x6b46b0, 0xffffff, 0x6b46b0) },
  { name: 'Narri', kit: kit('halves', true, 0xf07a28, 0x20356e, 0xf07a28, 0x20356e, 0xf07a28) },
  { name: 'Shakki', kit: kit('quarters', true, 0x20242e, 0xffffff, 0x20242e, 0xffffff, 0x20242e) },
  { name: 'Flamingo', kit: kit('band', true, 0xe86aa6, 0xffffff, 0xe86aa6, 0xffffff, 0xe86aa6) },
  { name: 'Yö', kit: kit('plain', true, 0x20242e, 0xf5d23c, 0x20242e, 0x20242e, 0xf5d23c) },
  { name: 'Jäätikkö', kit: kit('sash', true, 0x3fc0c8, 0xffffff, 0xffffff, 0x20356e, 0x3fc0c8) },
  { name: 'Laava', kit: kit('hoops', true, 0x20242e, 0xd82f38, 0x20242e, 0x20242e, 0xd82f38) },
  { name: 'Vesimeloni', kit: kit('halves', true, 0x2c8a57, 0xe86aa6, 0x2c8a57, 0x20242e, 0xe86aa6) },
  { name: 'Suklaa', kit: kit('stripes', true, 0x7a4a2a, 0xf3e2b8, 0x7a4a2a, 0xf3e2b8, 0x7a4a2a) },
  { name: 'Viinitarha', kit: kit('band', true, 0x8c1f3a, 0xf3e2b8, 0x8c1f3a, 0x20242e, 0x8c1f3a) },
  { name: 'Limetti', kit: kit('plain', true, 0x9ad14b, 0x20242e, 0x20242e, 0x20242e, 0x9ad14b) },
  { name: 'Kuninkaallinen', kit: kit('quarters', true, 0x6b46b0, 0xf5d23c, 0x6b46b0, 0x20242e, 0xf5d23c) },
  { name: 'Kesätaivas', kit: kit('sash', true, 0x2f7fe0, 0xf5d23c, 0x2f7fe0, 0xffffff, 0xf5d23c) },
  { name: 'Teräs', kit: kit('stripes', false, 0x9aa3b5, 0x20356e, 0x9aa3b5, 0x20356e, 0x9aa3b5) },
];

/** Ensimmäisen käynnistyksen vaihtoehdot: neljä eri kuviota ja paidan pääväriä valmiista asuista. */
export function drawLooks(random: () => number = Math.random): typeof PRESETS {
  for (;;) {
    const left = [...PRESETS], out: typeof PRESETS = [];
    while (left.length && out.length < 4) {
      const [p] = left.splice(Math.min(left.length - 1, Math.floor(random() * left.length)), 1);
      if (out.every((q) => q.kit.pattern !== p.kit.pattern && distance(q.kit.jersey, p.kit.jersey) >= 60)) out.push(p);
    }
    if (out.length === 4) return out;
  }
}

/** Sarjatasot ylimmästä alkaen. stars = joukkueiden tähtien keskiarvo. Alimmassa on yksi paikka vapaana omalle joukkueelle. */
export const DIVISIONS = [{ name: 'Liiga', stars: 4 }, { name: '1. divisioona', stars: 3 }, { name: '2. divisioona', stars: 2.5 }, { name: '3. divisioona', stars: 1.5 }];

/** Keksityt vastustajat. Hallit ovat vakioita: yksi oranssi, yksi violetti, muutama harmaa ja loput sinisiä. */
const CLUBS: Club[] = [
  { name: 'Kalliolan Kanuuna', division: 0, rating: 0.85, floor: 0, style: { attack: 'direct', defence: '122' }, kit: kit('plain', true, 0x7a4a2a, 0xf5d23c, 0x7a4a2a, 0x20242e, 0xf5d23c) },
  { name: 'Kukkilan Kurjat', division: 0, rating: 0.8, floor: 0, style: { attack: 'rotate', defence: '221' }, kit: kit('hoops', true, 0x20356e, 0x9aa3b5, 0x20356e, 0x20356e, 0x9aa3b5) },
  { name: 'Rantaperän Raju', division: 0, rating: 0.72, floor: 0, style: { attack: 'direct', defence: '221' }, kit: kit('stripes', false, 0x3fc0c8, 0xffffff, 0x3fc0c8, 0xffffff, 0x3fc0c8) },
  { name: 'Tervalammen Tuli', division: 0, rating: 0.68, floor: 3, style: { attack: 'overload', defence: '221' }, kit: kit('sash', true, 0x20242e, 0xf07a28, 0xf07a28, 0x20242e, 0xf07a28) },
  { name: 'Pohjolan Pyry', division: 0, rating: 0.65, floor: 2, style: { attack: 'wide', defence: '212' }, kit: AWAY_KIT },
  { name: 'Suokylän Sudet', division: 1, rating: 0.6, floor: 0, style: { attack: 'overload', defence: '212' }, kit: kit('halves', true, 0x9aa3b5, 0x20242e, 0x9aa3b5, 0x20242e, 0x9aa3b5) },
  { name: 'Vihervaaran Veto', division: 1, rating: 0.55, floor: 0, style: { attack: 'rotate', defence: '212' }, kit: kit('hoops', false, 0x2c8a57, 0xffffff, 0x2c8a57, 0xffffff, 0x2c8a57) },
  { name: 'Kivikosken Kiri', division: 1, rating: 0.5, floor: 2, style: { attack: 'direct', defence: '212' }, kit: kit('band', true, 0xf5d23c, 0x2f7fe0, 0xf5d23c, 0x2f7fe0, 0xf5d23c) },
  { name: 'Lahdenpohjan Lokit', division: 1, rating: 0.48, floor: 0, style: { attack: 'wide', defence: '221' }, kit: kit('stripes', true, 0xffffff, 0x2f7fe0, 0xffffff, 0x2f7fe0, 0xffffff) },
  { name: 'Myllymäen Myrsky', division: 1, rating: 0.45, floor: 0, style: { attack: 'overload', defence: '122' }, kit: kit('plain', true, 0x6b46b0, 0xf5d23c, 0xf5d23c, 0x6b46b0, 0xf5d23c) },
  { name: 'Puistolinnan Puhti', division: 2, rating: 0.451, floor: 4, style: { attack: 'rotate', defence: '122' }, kit: kit('quarters', true, 0xe86aa6, 0xffffff, 0xe86aa6, 0x20242e, 0xe86aa6) },
  { name: 'Saunasaaren Seitti', division: 2, rating: 0.429, floor: 0, style: { attack: 'wide', defence: '122' }, kit: kit('stripes', false, 0x8c1f3a, 0x20242e, 0x8c1f3a, 0x20242e, 0x8c1f3a) },
  { name: 'Orapihlan Oravat', division: 2, rating: 0.406, floor: 0, style: { attack: 'rotate', defence: '212' }, kit: kit('plain', true, 0xf07a28, 0xffffff, 0xffffff, 0xffffff, 0xf07a28) },
  { name: 'Niittykulman Nopsa', division: 2, rating: 0.384, floor: 0, style: { attack: 'direct', defence: '122' }, kit: kit('sash', false, 0x9ad14b, 0x20356e, 0x9ad14b, 0x20356e, 0x9ad14b) },
  { name: 'Hiekkaharjun Hurjat', division: 2, rating: 0.361, floor: 2, style: { attack: 'overload', defence: '221' }, kit: kit('quarters', true, 0xf5d23c, 0x8c1f3a, 0x8c1f3a, 0x8c1f3a, 0xf5d23c) },
  // Myöhemmin lisätyt joukkueet: järjestystä ei saa muuttaa, koska tallennukset viittaavat indekseihin
  { name: 'Paimelan Pamaus', division: 0, rating: 0.82, floor: 0, style: { attack: 'wide', defence: '221' }, kit: kit('band', true, 0x20356e, 0xf5d23c, 0x20356e, 0xf5d23c, 0x20356e) },
  { name: 'Jääsalmen Jyry', division: 0, rating: 0.77, floor: 2, style: { attack: 'overload', defence: '122' }, kit: kit('hoops', true, 0x3fc0c8, 0x20356e, 0x20356e, 0x20356e, 0x3fc0c8) },
  { name: 'Louhivuoren Leijonat', division: 0, rating: 0.74, floor: 0, style: { attack: 'rotate', defence: '221' }, kit: kit('halves', true, 0xf5d23c, 0x20242e, 0xf5d23c, 0x20242e, 0xf5d23c) },
  { name: 'Satamakadun Salamat', division: 0, rating: 0.71, floor: 0, style: { attack: 'direct', defence: '212' }, kit: kit('sash', true, 0x2f7fe0, 0xf5d23c, 0x2f7fe0, 0x20356e, 0xf5d23c) },
  { name: 'Tähtiniemen Tykit', division: 0, rating: 0.67, floor: 0, style: { attack: 'wide', defence: '122' }, kit: kit('stripes', true, 0x20242e, 0xd82f38, 0x20242e, 0x20242e, 0xd82f38) },
  { name: 'Harmaakallion Hukat', division: 1, rating: 0.61, floor: 2, style: { attack: 'rotate', defence: '122' }, kit: kit('band', true, 0x9aa3b5, 0x8c1f3a, 0x9aa3b5, 0x8c1f3a, 0x9aa3b5) },
  { name: 'Merikylän Majakka', division: 1, rating: 0.57, floor: 0, style: { attack: 'direct', defence: '221' }, kit: kit('hoops', true, 0xd82f38, 0xffffff, 0xd82f38, 0x20356e, 0xffffff) },
  { name: 'Vaskilahden Viima', division: 1, rating: 0.54, floor: 0, style: { attack: 'wide', defence: '212' }, kit: kit('halves', true, 0x1f5a4a, 0xf07a28, 0x1f5a4a, 0x1f5a4a, 0xf07a28) },
  { name: 'Ruskovaaran Raketti', division: 1, rating: 0.505, floor: 0, style: { attack: 'overload', defence: '221' }, kit: kit('sash', true, 0x8c1f3a, 0xf5d23c, 0x8c1f3a, 0xf5d23c, 0x8c1f3a) },
  { name: 'Aaltorannan Ahmat', division: 1, rating: 0.46, floor: 0, style: { attack: 'rotate', defence: '212' }, kit: kit('quarters', true, 0x2f7fe0, 0x20242e, 0x2f7fe0, 0x20242e, 0x2f7fe0) },
  { name: 'Petäjäkosken Paukku', division: 2, rating: 0.456, floor: 0, style: { attack: 'direct', defence: '122' }, kit: kit('stripes', false, 0x2c8a57, 0xf5d23c, 0x2c8a57, 0x20242e, 0xf5d23c) },
  { name: 'Kanervamäen Ketut', division: 2, rating: 0.433, floor: 0, style: { attack: 'wide', defence: '221' }, kit: kit('band', true, 0xf07a28, 0x20242e, 0xf07a28, 0x20242e, 0xf07a28) },
  { name: 'Ilveslammen Ilo', division: 2, rating: 0.415, floor: 2, style: { attack: 'overload', defence: '212' }, kit: kit('hoops', false, 0xe86aa6, 0x6b46b0, 0xe86aa6, 0x6b46b0, 0xe86aa6) },
  { name: 'Tuulimyllyn Tuisku', division: 2, rating: 0.397, floor: 0, style: { attack: 'rotate', defence: '221' }, kit: kit('sash', false, 0xffffff, 0x3fc0c8, 0xffffff, 0x3fc0c8, 0xffffff) },
  { name: 'Jokisuun Jermut', division: 2, rating: 0.37, floor: 0, style: { attack: 'direct', defence: '212' }, kit: kit('plain', true, 0x1f5a4a, 0xffffff, 0x1f5a4a, 0x7a4a2a, 0x1f5a4a) },
  { name: 'Peltokylän Pallo', division: 3, rating: 0.265, floor: 0, style: { attack: 'wide', defence: '122' }, kit: kit('stripes', true, 0x9ad14b, 0xffffff, 0x9ad14b, 0x2c8a57, 0x9ad14b) },
  { name: 'Mustikkamäen Muurit', division: 3, rating: 0.245, floor: 0, style: { attack: 'overload', defence: '122' }, kit: kit('plain', true, 0x20356e, 0xe86aa6, 0x6b46b0, 0x20356e, 0x6b46b0) },
  { name: 'Sorapolun Säbä', division: 3, rating: 0.23, floor: 2, style: { attack: 'direct', defence: '221' }, kit: kit('halves', true, 0x9aa3b5, 0xf07a28, 0x9aa3b5, 0x20242e, 0xf07a28) },
  { name: 'Lepikön Lepakot', division: 3, rating: 0.21, floor: 0, style: { attack: 'rotate', defence: '122' }, kit: kit('hoops', true, 0x20242e, 0x6b46b0, 0x20242e, 0x20242e, 0x6b46b0) },
  { name: 'Naavametsän Norsut', division: 3, rating: 0.2, floor: 0, style: { attack: 'wide', defence: '212' }, kit: kit('quarters', true, 0x9aa3b5, 0x2c8a57, 0x9aa3b5, 0x2c8a57, 0x9aa3b5) },
  { name: 'Heinäladon Hirvet', division: 3, rating: 0.19, floor: 0, style: { attack: 'direct', defence: '122' }, kit: kit('sash', true, 0x7a4a2a, 0xffffff, 0x7a4a2a, 0xffffff, 0x7a4a2a) },
  { name: 'Kahvilammen Kaverit', division: 3, rating: 0.17, floor: 0, style: { attack: 'overload', defence: '221' }, kit: kit('stripes', false, 0x7a4a2a, 0xf5d23c, 0x7a4a2a, 0x7a4a2a, 0xffffff) },
  { name: 'Perunamäen Potku', division: 3, rating: 0.155, floor: 2, style: { attack: 'rotate', defence: '212' }, kit: kit('band', false, 0xf5d23c, 0x7a4a2a, 0xf5d23c, 0x7a4a2a, 0xf5d23c) },
  { name: 'Unilahden Untuvat', division: 3, rating: 0.135, floor: 0, style: { attack: 'wide', defence: '221' }, kit: kit('hoops', false, 0xffffff, 0xe86aa6, 0xffffff, 0xe86aa6, 0xffffff) },
];
/** Vastustajat: nimi näkyy valitulla kielellä. */
export const RIVALS: Club[] = CLUBS.map((c) => ({ ...c, get name() { return tx(c.name); } }));
/** Sarjatason joukkueet RIVALS-listan indekseinä vahvimmasta alkaen. */
export const clubsIn = (division: number) => RIVALS.map((_, i) => i).filter((i) => RIVALS[i].division === division).sort((a, b) => RIVALS[b].rating - RIVALS[a].rating);

const rgb = (c: number) => [c >> 16, (c >> 8) & 255, c & 255];
const distance = (a: number, b: number) => { const p = rgb(a), q = rgb(b); return Math.hypot((p[0] - q[0]) * 0.8, p[1] - q[1], (p[2] - q[2]) * 0.7); };
export const luma = (c: number) => { const [r, g, b] = rgb(c); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };
/** Luettava tekstin väri taustalla. */
export const inkOn = (c: number) => (luma(c) > 0.55 ? 0x14172b : 0xffffff);
export const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
/** Paidan yleisväri: kuviollisessa kahden värin sekoitus. */
const look = (k: Kit) => {
  const t = k.pattern === 'plain' ? 0 : k.pattern === 'band' || k.pattern === 'sash' ? 0.25 : 0.5, a = rgb(k.jersey), b = rgb(k.second);
  return a.map((v, i) => Math.round(v * (1 - t) + b[i] * t)).reduce((n, v) => n * 256 + v, 0);
};
export const clash = (a: Kit, b: Kit) => distance(look(a), look(b)) < 95 || distance(a.jersey, b.jersey) < 70;

/** Vastustajan asu: vieraspaita, jos asut muistuttavat toisiaan. */
export function awayKit(home: Kit, rival: Kit): Kit {
  if (!clash(home, rival)) return rival;
  const swap = { ...rival, jersey: rival.second, second: rival.jersey, sleeves: rival.second, socks: rival.second };
  if (!clash(home, swap)) return swap;
  const plain = [AWAY_KIT, kit('plain', true, 0x20242e, 0xffffff, 0x20242e, 0xffffff, 0x20242e), kit('plain', true, 0xf5d23c, 0x20242e, 0xf5d23c, 0x20242e, 0xf5d23c)];
  return plain.find((k) => !clash(home, k)) ?? plain[0];
}

/** Tuomarin asut parhaasta alkaen: tavallisesti keltainen. */
const refKit = (jersey: number, second: number) => kit('plain', true, jersey, second, jersey, 0x20242e, 0x20242e);
export const REF_KITS: Kit[] = [refKit(0xf6e04a, 0x20242e), refKit(0x20242e, 0xf6e04a), refKit(0xe86aa6, 0x20242e), refKit(0x3fc0c8, 0x20242e), refKit(0x9ad14b, 0x20242e), refKit(0xf3f5fa, 0x20242e), refKit(0xd82f38, 0x20242e)];
/** Kuinka paljon tuomarin paita eroaa joukkueen asusta: verrataan yleisväriin (kuvion sekoitus, lievempi raja), paitaan, hihoihin ja isojen kuvioiden toiseen väriin. */
const apart = (ref: Kit, team: Kit) => Math.min(distance(ref.jersey, look(team)) * 1.35, distance(ref.jersey, team.jersey), distance(ref.jersey, team.sleeves),
  ...(['hoops', 'stripes', 'halves', 'quarters'].includes(team.pattern) ? [distance(ref.jersey, team.second)] : []));
/** Tuomarille ensimmäinen asu, joka erottuu selvästi molemmista joukkueista. Jos mikään ei erotu, eniten poikkeava. */
export function refereeKit(home: Kit, away: Kit): Kit {
  const score = (k: Kit) => Math.min(apart(k, home), apart(k, away));
  return REF_KITS.find((k) => score(k) >= 95) ?? REF_KITS.reduce((best, k) => (score(k) > score(best) ? k : best));
}

/** Tallennetun asun tarkistus. */
export function cleanKit(v: unknown): Kit {
  const k = (typeof v === 'object' && v ? v : {}) as Partial<Kit>, color = (c: unknown, d: number) => (Number.isInteger(c) && (c as number) >= 0 && (c as number) <= 0xffffff ? (c as number) : d);
  return { pattern: PATTERNS.some((p) => p.id === k.pattern) ? k.pattern! : 'plain', wide: k.wide !== false, jersey: color(k.jersey, HOME_KIT.jersey), second: color(k.second, HOME_KIT.second),
    sleeves: color(k.sleeves, HOME_KIT.sleeves), shorts: color(k.shorts, HOME_KIT.shorts), socks: color(k.socks, HOME_KIT.socks) };
}
