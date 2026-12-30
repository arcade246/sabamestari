// Asetukset, oma joukkue ja kesken olevat turnaukset. Tallentuu vain tähän selaimeen.
import { cleanKeys, type Keys } from './keys.ts';
import { cleanPads, type PadSetup } from './pad.ts';
import type { Level, Rules } from './sim.ts';
import { cleanSeason, type Kind, type Season } from './season.ts';
import { cleanRoster, defaultRoster, type Card } from './players.ts';
import { SHOWN } from './view.ts';
import { cleanDrill, type DrillSetup } from './drill.ts';
import { HOME_KIT, RIVALS, cleanKit, type Kit } from './teams.ts';

/** Säädettävät ajat (s). Lyhyt = 1 minuutin erä, pitkä = 2 ja 3 minuutin erät. */
export type Times = { draw: number; penaltyShort: number; penaltyLong: number; finalShort: number; finalLong: number };
export const TIMES: { id: keyof Times; name: string; value: number; min: number; max: number; step: number }[] = [
  { id: 'draw', name: 'Aloituksen laskuri', value: 2, min: 1, max: 10, step: 1 },
  { id: 'penaltyShort', name: 'Jäähy, erä 1 min', value: 20, min: 5, max: 60, step: 5 },
  { id: 'penaltyLong', name: 'Jäähy, erä 2-3 min', value: 30, min: 5, max: 120, step: 5 },
  { id: 'finalShort', name: 'Tehokas loppuaika, erä 1 min', value: 15, min: 0, max: 30, step: 5 },
  { id: 'finalLong', name: 'Tehokas loppuaika, erä 2-3 min', value: 25, min: 0, max: 60, step: 5 },
];
export const defaultTimes = () => Object.fromEntries(TIMES.map((t) => [t.id, t.value])) as Times;
/** Mainokset eivät ole käytössä: valinta näkyy asetuksissa lukittuna. true avaa sen, oletus on silloinkin pois. */
export const ADS: boolean = false;
export const rulesFor = (minutes: number, t: Times): Rules => ({ minutes, draw: t.draw, penalty: minutes === 1 ? t.penaltyShort : t.penaltyLong, final: minutes === 1 ? t.finalShort : t.finalLong });
/** Tuomarin herkkyys erikseen rikkeille ja jäähyille. Kertoimet kertovat, kuinka usein tilanteesta vihelletään. */
export type Strict = 'off' | 'low' | 'normal' | 'high';
export const FOULS: { value: Strict; name: string; k: number }[] = [{ value: 'off', name: 'Pois', k: 0 }, { value: 'low', name: 'Vähän', k: 0.5 }, { value: 'normal', name: 'Normaali', k: 1 }, { value: 'high', name: 'Paljon', k: 1.7 }];
export const PENALTIES: typeof FOULS = [{ value: 'off', name: 'Pois', k: 0 }, { value: 'low', name: 'Vähän', k: 0.5 }, { value: 'normal', name: 'Normaali', k: 1 }, { value: 'high', name: 'Paljon', k: 2 }];
export const isStrict = (v: unknown): v is Strict => FOULS.some((f) => f.value === v);
export const calls = (foul: Strict, strict: Strict) => ({ foul: FOULS.find((f) => f.value === foul)!.k, strict: PENALTIES.find((f) => f.value === strict)!.k });
/** Maalin hidastuksen nopeus prosentteina, 0 = ei hidastusta. */
export const SLOW = [0, 25, 40, 60];

/** Äänenvoimakkuudet prosentteina. Mykistys on erikseen, jotta voimakkuus muistetaan. */
export const VOLUMES = [25, 50, 75, 100];

/** Yksittäisen ottelun halli: oma, vastustajan tai arvottu. */
export type Venue = 'any' | 'home' | 'away';
export const VENUES: { value: Venue; name: string }[] = [{ value: 'any', name: 'Arvotaan' }, { value: 'home', name: 'Kotihalli' }, { value: 'away', name: 'Vastustajan halli' }];

export type Store = {
  version: number; // 2 = aloituksen laskurin oletus lyheni 5 sekunnista 2 sekuntiin
  times: Times; volume: number; muted: boolean; slow: number; fast: boolean; shown: number; keys: Keys; pads: Record<string, PadSetup>; // pads = peliohjainten napit ohjaimen tunnisteen mukaan
  floor: number; /* kotihallin lattia */ board: number; ads: boolean; autoLines: boolean; help: boolean; stats: boolean; // stats = pelaajatilastot näkyvät ottelussa
  setup: boolean; // ensimmäisen käynnistyksen joukkuevalinnat on tehty
 
  foul: Strict; strict: Strict; duoFoul: Strict; duoStrict: Strict; duoExtra: boolean; // duoExtra = kaksinpelin tasapelistä jatkoajalle ja rangaistuslaukauksiin; rikkeiden ja jäähyjen herkkyys, kaksinpelille omat
  speed: Level; mate: number; // kaksinpeli samalla koneella: pelin nopeus ja toisen pelaajan joukkue (-1 = arvotaan)
  level: Level; minutes: number; practice: boolean; rival: number; venue: Venue; // rival -1 = arvotaan
  name: string; kit: Kit; roster: Card[]; rivals: Card[][]; // oman joukkueen ja vastustajien pelaajakortit
  drill: DrillSetup; // viimeksi valittu harjoitus
  seasons: Record<Kind, Season | null>;
};
export const LEVEL_IDS: Level[] = ['easy', 'normal', 'hard', 'extreme'];
/** Kaksinpelissä taso on vain pelin nopeus, joten äärimmäinen olisi sama kuin nopea. */
export const SPEED_IDS: Level[] = ['easy', 'normal', 'hard'];
const KEY = 'salibandy'; // pelin vanha nimi: pidetään, jotta tallennukset säilyvät

/** Lue tallennus. Puuttuvat tai vialliset kohdat saavat oletukset. */
export function cleanStore(v: unknown): Store {
  const s = (typeof v === 'object' && v ? v : {}) as Partial<Store>;
  const int = (n: unknown, d: number, min: number, max: number) => (Number.isInteger(n) && (n as number) >= min && (n as number) <= max ? (n as number) : d);
  const times = defaultTimes();
  for (const t of TIMES) times[t.id] = int((s.times as Partial<Times> | undefined)?.[t.id], t.value, t.min, t.max);
  if (s.version !== 2 && times.draw === 5) times.draw = 2;
  return {
    version: 2, times, volume: VOLUMES.includes(s.volume!) ? s.volume! : 50, muted: s.muted === true, slow: SLOW.includes(s.slow!) ? s.slow! : 40, fast: s.fast !== false, shown: SHOWN.includes(s.shown!) ? s.shown! : 0, pads: cleanPads(s.pads), keys: cleanKeys(s.keys),
    floor: int(s.floor, 0, 0, 4), board: int(s.board, 0, 0, 3), ads: ADS && s.ads === true, autoLines: s.autoLines !== false, help: s.help === true, stats: s.stats !== false,
    setup: typeof s.setup === 'boolean' ? s.setup : owned(s),
    foul: isStrict(s.foul) ? s.foul : 'normal', strict: isStrict(s.strict) ? s.strict : 'normal', duoFoul: isStrict(s.duoFoul) ? s.duoFoul : 'low', duoStrict: isStrict(s.duoStrict) ? s.duoStrict : 'low', duoExtra: s.duoExtra !== false, speed: SPEED_IDS.includes(s.speed!) ? s.speed! : 'normal', mate: int(s.mate, -1, -1, 14),
    level: LEVEL_IDS.includes(s.level!) ? s.level! : 'normal', minutes: int(s.minutes, 2, 1, 3), practice: s.practice === true, rival: int(s.rival, -1, -1, 14), venue: VENUES.some((v) => v.value === s.venue) ? s.venue! : 'any',
    name: cleanName(s.name), kit: cleanKit(s.kit ?? HOME_KIT),
    roster: cleanRoster(s.roster, -1), rivals: RIVALS.map((_, i) => cleanRoster(Array.isArray(s.rivals) ? s.rivals[i] : null, i)),
    drill: cleanDrill(s.drill),
    seasons: { cup: cleanSeason(s.seasons?.cup), league: cleanSeason(s.seasons?.league) },
  };
}
/** Vanhempi tallennus: oma joukkue on jo tehty, jos sitä on muokattu tai sillä on pelattu. Silloin sitä ei kysytä eikä arvota uudelleen. */
function owned(s: Partial<Store>): boolean {
  const base = defaultRoster(-1), roster = cleanRoster(s.roster, -1);
  return cleanName(s.name) !== 'Oma joukkue' || JSON.stringify(cleanKit(s.kit ?? HOME_KIT)) !== JSON.stringify(HOME_KIT) || !!s.seasons?.cup || !!s.seasons?.league
    || roster.some((c, i) => c.games > 0 || c.name !== base[i].name || c.number !== base[i].number);
}
export const cleanName = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 20) : '') || 'Oma joukkue';

export function loadStore(): Store {
  try { return cleanStore(JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { return cleanStore({}); }
}
/** Palauttaa false, jos selain ei salli tallennusta. */
export function saveStore(s: Store): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}
