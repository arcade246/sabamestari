// Asetukset, oma joukkue ja kesken olevat turnaukset. Tallentuu vain tähän selaimeen.
import { guessLang, isLang, type Lang } from './lang.ts';
import { cleanKeys, type Keys } from './keys.ts';
import { cleanPads, type PadSetup } from './pad.ts';
import type { Level, Rules } from './sim.ts';
import { cleanTactic, type Tactic } from './plans.ts';
import { cleanCareer, type Career } from './career.ts';
import { FOE_STARS, cleanSeason, formatOf, whistleOf, type Kind, type Season } from './season.ts';
import { redraw, cleanRoster, cleanSubs, defaultRoster, type Card } from './players.ts';
import { SHOWN } from './view.ts';
import { cleanDrill, type DrillSetup } from './drill.ts';
import { cleanMix, type Mix } from './clips.ts';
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

/** Tuomarin linja valinnoista: äärimmäisellä tasolla rikkeet ja jäähyt ovat aina Paljon. Oma valinta säilyy muita tasoja varten. */
export type Calls = { foul: Strict; strict: Strict };
export const callsLocked = (level: Level) => level === 'extreme';
export const callsFor = (level: Level, o: Calls): Calls => (callsLocked(level) ? { foul: 'high', strict: 'high' } : { foul: o.foul, strict: o.strict });
/** Turnauksen tai sarjan linja: sarjatason mukaan tai alussa valittu. */
export function seasonCalls(s: Season): Calls { const by = whistleOf(formatOf(s)); return by ? { foul: by, strict: by } : callsFor(s.level, s.calls ?? { foul: 'low', strict: 'low' }); }

/** Yksittäisen ottelun omat valinnat. extra = tasapelistä jatkoajalle ja rangaistuslaukauksiin. */
export type Single = { level: Level; minutes: number; foul: Strict; strict: Strict; extra: boolean };
export const defaultSingle = (): Single => ({ level: 'extreme', minutes: 1, foul: 'low', strict: 'low', extra: true });
/** Tason vaihto: Vaikea siirtää rikkeet ja jäähyt Normaaliin, mutta ne voi sen jälkeen vaihtaa. */
export function setSingleLevel(s: Single, level: Level) { if (level === 'hard' && s.level !== 'hard') s.foul = s.strict = 'normal'; s.level = level; }

/** Tallennettavat kaudet: turnaus, sarja ja ura. */
export type Mode = Kind | 'career';
export type Store = {
  lang: Lang; // pelin kieli
  version: number; // 6 = oman joukkueen tähdet arvotaan uudelleen: kaksi neljän tähden pelaajaa, 2,5-3,5 tähden pelaajia ja kahden tähden varapelaajat, 2 = aloituksen laskurin oletus lyheni 5 sekunnista 2 sekuntiin, 3 = rikkeiden ja jäähyjen oletus laski Normaalista Vähään
  times: Times; volume: number; muted: boolean; mix: Mix; slow: number; fast: boolean; shown: number; keys: Keys; pads: Record<string, PadSetup>; // pads = peliohjainten napit ohjaimen tunnisteen mukaan
  floor: number; /* kotihallin lattia */ board: number; ads: boolean; autoLines: boolean; help: boolean; stats: boolean; // stats = pelaajatilastot näkyvät ottelussa
  setup: boolean; // ensimmäisen käynnistyksen joukkuevalinnat on tehty
 
  foul: Strict; strict: Strict; duoFoul: Strict; duoStrict: Strict; duoExtra: boolean; // duoExtra = kaksinpelin tasapelistä jatkoajalle ja rangaistuslaukauksiin; rikkeiden ja jäähyjen herkkyys, kaksinpelille omat
  tactic: Tactic; mateTactic: Tactic; // oma taktiikka kaikissa pelimuodoissa ja pelaajan 2 taktiikka samalla koneella
  speed: Level; mate: number; // kaksinpeli samalla koneella: pelin nopeus ja toisen pelaajan joukkue (-1 = arvotaan)
  single: Single; level: Level; minutes: number; rival: number; venue: Venue; // level ja minutes = turnaukset, sarjat ja harjoittelu; rival -1 = arvotaan
  name: string; kit: Kit; roster: Card[]; subs: Card[]; rivals: Card[][]; // oman joukkueen kokoonpano ja varapelaajat, vastustajien pelaajakortit
  drill: DrillSetup; // viimeksi valittu harjoitus
  foeStars: number; cups: Season[]; // turnauksen vastustajien viimeksi valittu tähtitaso ja muut turnaukset kuin seasons.cup
  seasons: Record<Mode, Season | null>; career: Career | null; // uran meneillään oleva kausi on seasons.career
};
/** Turnauksia voi olla kesken tai tallessa näin monta. */
export const CUPS = 8;
export const allCups = (s: Store): Season[] => (s.seasons.cup ? [s.seasons.cup, ...s.cups] : [...s.cups]);
/** Ota turnaus esiin. Uusi turnaus tulee mukaan, ja entinen siirtyy muiden joukkoon. */
export function pickCup(s: Store, cup: Season) { const rest = allCups(s).filter((c) => c !== cup); s.seasons.cup = cup; s.cups = rest; }
export function dropCup(s: Store, cup: Season) { const rest = allCups(s).filter((c) => c !== cup); s.seasons.cup = rest[0] ?? null; s.cups = rest.slice(1); }
export const LEVEL_IDS: Level[] = ['easy', 'normal', 'hard', 'extreme'];
/** Kaksinpelissä taso on vain pelin nopeus, joten äärimmäinen olisi sama kuin nopea. */
export const SPEED_IDS: Level[] = ['easy', 'normal', 'hard'];
/** Yksittäisen ottelun vastustaja, kunnes pelaaja valitsee toisen. */
const RIVAL = RIVALS.findIndex((r) => r.name === 'Tervalammen Tuli');
const KEY = 'salibandy'; // pelin vanha nimi: pidetään, jotta tallennukset säilyvät

/** Lue tallennus. Puuttuvat tai vialliset kohdat saavat oletukset. star = neljän tähden hyökkääjän paikka, kun vanhan tallennuksen tähdet arvotaan uudelleen. */
export function cleanStore(v: unknown, star?: number): Store {
  const s = (typeof v === 'object' && v ? v : {}) as Partial<Store>;
  const int = (n: unknown, d: number, min: number, max: number) => (Number.isInteger(n) && (n as number) >= min && (n as number) <= max ? (n as number) : d);
  const times = defaultTimes();
  for (const t of TIMES) times[t.id] = int((s.times as Partial<Times> | undefined)?.[t.id], t.value, t.min, t.max);
  const age = Number(s.version ?? 1), old = s as Record<string, unknown>;
  const strict = (v: unknown): Strict => (!isStrict(v) || (age < 3 && v === 'normal') ? 'low' : v); // versiota 3 vanhempi oletus oli Normaali
  if (age < 2 && times.draw === 5) times.draw = 2;
  const roster = cleanRoster(s.roster, -1), subs = cleanSubs(s.subs, roster);
  if (age < 6) redraw(roster, subs, star);
  const skills = [...roster, ...subs].map((c) => c.skill), career = cleanCareer(s.career, s.seasons?.career, skills);
  // Vanhassa tallennuksessa yksittäinen ottelu käytti yhteisiä valintoja, jotka siirtyvät sille sellaisinaan
  const base = defaultSingle(), one = (s.single ?? (s.level !== undefined ? { level: s.level, minutes: s.minutes, foul: strict(s.foul), strict: strict(s.strict) } : {})) as Partial<Single>;
  const single: Single = { level: LEVEL_IDS.includes(one.level!) ? one.level! : base.level, minutes: int(one.minutes, base.minutes, 1, 3), foul: isStrict(one.foul) ? one.foul : base.foul, strict: isStrict(one.strict) ? one.strict : base.strict, extra: one.extra !== false };
  // Turnaus ja sarja muistavat oman linjansa. Vanhempi tallennus saa siihen asti käytetyt yhteiset valinnat
  const season = (v: unknown) => {
    const q = cleanSeason(v, skills); if (!q) return null;
    if (whistleOf(formatOf(q))) delete q.calls; else q.calls = { foul: isStrict(q.calls?.foul) ? q.calls.foul : strict(s.foul), strict: isStrict(q.calls?.strict) ? q.calls.strict : strict(s.strict) };
    return q;
  };
  return {
    lang: isLang(s.lang) ? s.lang : 'fi', version: 6, single, times, volume: VOLUMES.includes(s.volume!) ? s.volume! : 50, muted: s.muted === true, mix: cleanMix(s.mix), slow: SLOW.includes(s.slow!) ? s.slow! : 40, fast: s.fast !== false, shown: SHOWN.includes(s.shown!) ? s.shown! : 0, pads: cleanPads(s.pads), keys: cleanKeys(s.keys),
    floor: int(s.floor, 0, 0, 4), board: int(s.board, 0, 0, 3), ads: ADS && s.ads === true, autoLines: s.autoLines !== false, help: s.help === true, stats: s.stats !== false,
    setup: typeof s.setup === 'boolean' ? s.setup : owned(s),
    foul: strict(s.foul), strict: strict(s.strict), duoFoul: isStrict(s.duoFoul) ? s.duoFoul : 'low', duoStrict: isStrict(s.duoStrict) ? s.duoStrict : 'low', duoExtra: s.duoExtra !== false, tactic: cleanTactic(s.tactic, { on: old.tactics, plan: old.plan }), mateTactic: cleanTactic(s.mateTactic, { on: old.duoTactics, plan: old.matePlan }), speed: SPEED_IDS.includes(s.speed!) ? s.speed! : 'normal', mate: int(s.mate, -1, -1, RIVALS.length - 1),
    level: LEVEL_IDS.includes(s.level!) ? s.level! : 'normal', minutes: int(s.minutes, 2, 1, 3), rival: int(s.rival, RIVAL, -1, RIVALS.length - 1), venue: VENUES.some((v) => v.value === s.venue) ? s.venue! : 'home',
    name: cleanName(s.name), kit: cleanKit(s.kit ?? HOME_KIT),
    roster, subs, rivals: RIVALS.map((_, i) => cleanRoster(Array.isArray(s.rivals) ? s.rivals[i] : null, i)),
    drill: cleanDrill(s.drill), foeStars: FOE_STARS.includes(s.foeStars!) ? s.foeStars! : 0,
    cups: (Array.isArray(s.cups) ? s.cups : []).map(season).filter((c) => c !== null).slice(0, CUPS - 1),
    seasons: { cup: season(s.seasons?.cup), league: season(s.seasons?.league), career: career?.season ?? null }, career: career?.career ?? null,
  };
}
/** Vanhempi tallennus: oma joukkue on jo tehty, jos sitä on muokattu tai sillä on pelattu. Silloin sitä ei kysytä eikä arvota uudelleen. */
function owned(s: Partial<Store>): boolean {
  const base = defaultRoster(-1), roster = cleanRoster(s.roster, -1);
  return cleanName(s.name) !== 'Oma joukkue' || JSON.stringify(cleanKit(s.kit ?? HOME_KIT)) !== JSON.stringify(HOME_KIT) || !!s.seasons?.cup || !!s.cups?.length || !!s.seasons?.league || !!s.seasons?.career
    || roster.some((c, i) => c.games > 0 || c.name !== base[i].name || c.number !== base[i].number);
}
export const cleanName = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 20) : '') || 'Oma joukkue';

export function loadStore(star?: number): Store {
  // Uusi pelaaja saa selaimensa kielen. Ennen kielivalintaa tehty tallennus jatkaa suomeksi
  const fresh = () => ({ ...cleanStore({}, star), lang: guessLang(navigator.languages ?? [navigator.language]) });
  try { const saved = localStorage.getItem(KEY); return saved ? cleanStore(JSON.parse(saved), star) : fresh(); } catch { return fresh(); }
}
/** Palauttaa false, jos selain ei salli tallennusta. */
export function saveStore(s: Store): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}
