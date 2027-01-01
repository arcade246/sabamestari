// Pelilogiikka. Ei tunne piirtoa eikä näppäimistöä: sama step() käy myöhemmin
// tekoälylle, toiselle pelaajalle ja nettipelille.
import { SAVING, gloveAt, saveBody, type Save, type SaveStyle, type ThrowArm } from './keeper.ts';
import { AIM, EDGE, PASSING, PLACING, POWER, READ, REFLEX, SPEED, STAMINA, THROW, edge } from './skills.ts';
import { CARRY, DEKE_BLADE, GOAL, PX, PY, RINK, SPRITE, rinkDistance, rinkNormal, type DekeArm } from './config.ts';
import { CORNER, atPoint, cornerMate, newBox, newOpen, type BoxState, type OpenState, type Tactic } from './tactics.ts';
import { ROAM, guideRoam, roamCommand, type RoamState } from './roam.ts';
import { newLinger, stepLinger, type Linger, planGoal, setPlan, type Plan, type PlanState } from './plans.ts';
import { BACK, CHASE, CORNER_PASS, aiCommand, stray, guard, pickCorner } from './ai.ts';

export const DT = 1 / 60;
export type Buttons = { passLow?: boolean; passHigh?: boolean; shoot?: boolean };
export type Input = { x: number; y: number; sprint: boolean; deke?: boolean; change?: boolean } & Buttons;
/** spin = spin-o-rama kämmenen puolelle, tip = kärkiveivi vastakkaiseen suuntaan, through = aloituksesta läpi. */
export type Deke = 'spin' | 'tip' | 'through';
/** Pelaajan omat ominaisuudet: vaihtuvat, kun kentällinen vaihtuu. */
/** Pelaajan tilastot yhdessä ottelussa. shots = laukaukset kohti maalia. */
/** steals = pallon riistot vastustajalta, cuts = syötönkatkot, blocks = blokatut vedot, saves ja conceded = maalivahdin torjunnat ja päästetyt maalit. */
export type Stat = { goals: number; assists: number; shots: number; penalties: number; steals: number; cuts: number; blocks: number; saves: number; conceded: number };
export const emptyStat = (): Stat => ({ goals: 0, assists: 0, shots: 0, penalties: 0, steals: 0, cuts: 0, blocks: 0, saves: 0, conceded: 0 });
export type Identity = { number: number; hand: 1 | -1; energy: number; hurt: boolean; place: number; star: number; skill: number[] | null };  // skill = taidot tähtinä (skills.ts), null = kaikki 3, place = oma pelipaikka (ROLES), // hurt = loukkaantunut, poissa erän loppuun, star = tähtipelaajan tehoja jäljellä (s)
export type Button = keyof Buttons;
export type Move = 'passLow' | 'passHigh' | Shot;
export type Shot = 'wrist' | 'slap';
export type Team = 'home' | 'away';
export type Role = 'LW' | 'C' | 'RW' | 'LD' | 'RD' | 'G';
export const ROLES: Role[] = ['LW', 'C', 'RW', 'LD', 'RD', 'G'];
export type Player = Identity & { // hand 1 = laukoo oikealta (oikea käsi alhaalla)
  turned?: boolean; // vapaassa harjoituksessa hyökkäyssuunta on käännetty
  team: Team; role: Role;
  homeX: number; homeY: number;
  x: number; y: number; vx: number; vy: number;
  facing: number; stride: number; sprinting: boolean;
  charge: { move: Shot; t: number } | null;            // vetonappi pohjassa
  swing: { move: Move | 'poke'; t: number; dir: number } | null; // saattoliike
  deke: { type: Deke; t: number; dir: number; side: 1 | -1; speed: number } | null;
  hook: { run: number; t: number; side: 1 | -1; slip: number; from: { x: number; y: number } } | null; // ilmaveivi: juoksu kulmalle (s), kierto tolpan ympäri (s), karkaamisen hetki ja pallon paikka kierron alussa
  dekeWait: number; changing: boolean; next: number | null; out: boolean; // next = tilalle tulevan numero,   // out = jäähyllä, ei kentällä
  pokeWait: number; stun: number;                      // riisto ja horjahdus
  cut: number;                                        // syötönkatkon aikaikkunaa jäljellä
  tackle: { type: Tackle; t: number; dir: number; target: number | null } | null;
  block: { t: number; hold: boolean } | null;         // polviasento laukauksen tiellä
  tackleWait: number; down: number;                   // kaatuneena jäljellä oleva aika
  fell: number;                                       // kaatumistapa 0-14, vain piirtämistä varten
  ai: { think: number; held: number; charge: number; aim: number; stop: number; back?: boolean }; // stop = pysähtyy lämäriä varten, back = sai juuri alas syötetyn pallon
  noTouch: number;                                     // hetki, jolloin ei saa palloa takaisin
  react: number; hold: number;                         // maalivahti
  save: Save | null;
  up: number; throw: Throw | null;                     // maalivahti: 0 = polvillaan, 1 = seisoo, ja käynnissä oleva avaus
};
/** Maalivahdin avaus: roll = vierittää polviltaan lähelle, under = nousee ja heittää alakautta pitkin maata, over = yläkautta tyhjään tilaan. held = napin painalluksen kesto, gone = pallo on jo irti. */
export type Throw = { kind: 'roll' | 'under' | 'over'; t: number; dir: number; aim: { x: number; y: number }; held: number; gone: boolean };
export type Ball = {
  hop: number; // yläkautta heitetyn pallon ensimmäisen pompun vauhti ylös
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  curve: number; lob: boolean; rim: number; bank: number; crisp: number; far: boolean; shot: { team: Team; number: number; counted: boolean; ease: number; hook?: boolean } | null; direct: boolean; fast: number; fire: boolean; zone: number; last: Team; kind: 'loose' | 'pass' | 'shot'; owner: number | null; // crisp = pelaajan terävä syöttö eteenpäin 0-1
};
export type EventType = 'goal' | 'save' | 'post' | 'block' | 'bump' | 'steal' | 'cut' | 'tackle' | 'out' | 'late' | 'nogoal' | 'draw' | 'early' | 'through' | 'foul' | 'penalty' | 'injury' | 'argue' | 'calm' | 'mouth'; // argue = kinastelee tuomarin kanssa, calm = selvisi puhuttelulla, mouth = jäähy suunsoitosta
/** Jäähy: pelaajan paikka jää tyhjäksi, left = jäljellä olevat todelliset sekunnit peliaikaa. */
export type Penalty = { team: Team; slot: number; left: number; mood?: number; hit?: number }; // mood = 0 pää painuksissa, 1 tavallisesti, 2 kiukkuisena; hit = kuinka kauan on lyönyt laitaa (s)
/** Jäähyn näyttäminen: run = tuomari juoksee pelaajan luokse, point = osoittaa jäähypenkkiä, go = pelaaja lähtee. */
export type Booking = { slot: number; stage: 'run' | 'point' | 'go'; t: number };
/** Sisäänlyönti (in) tai vapaalyönti (free, josta saa myös laukoa). setup = pelaajat asettuvat, ready = lyöjällä on 3 s aikaa. */
export type Restart = {
  kind: 'in' | 'free'; injured: number | null;
  spots: Record<number, { x: number; y: number }>; wall: number[]; // vapaalyönti: paikat ja muurin pelaajat
  near: boolean; block: number[]; shooters: number[]; // lähivapari, puolustajat ja timantin laukojat
  rover: number | null; roam: { x: number; y: number; a: number; corner: number }; // puolustuspään vapari: hyökkäyspäässä kiertävä pelaaja
  team: Team; x: number; y: number; taker: number; stage: 'setup' | 'ready'; t: number;
  fly: { x: number; y: number; z: number; vx: number; vy: number; vz: number } | null; // yli lentänyt pallo
};
/** Keskialoitus: wait = laskuri käy, live = pilli soi ja nopeampi painallus voittaa. */
export type FaceOff = {
  stage: 'setup' | 'wait' | 'live'; t: number; whistle: number; swapped?: Team[]; // setup = juostaan paikoilleen, sitten t lasketaan pilliin asti
  aim: { x: number; y: number }; foeAim: { x: number; y: number }; // koti- ja vieraspelaajan valitsema suunta
  ai: Record<Team, { at: number; x: number; y: number }>; // tekoälyn painallus suhteessa pilliin
};
/** Ottelun ajat todellisina sekunteina: erän pituus (min), aloituksen laskuri, jäähy ja erän tehokas loppuaika. */
/** foul ja strict: rikkeiden ja jäähyjen todennäköisyyden kerroin, puuttuva = 1. */
export type Rules = { minutes: number; draw: number; penalty: number; final: number; foul?: number; strict?: number; injury?: number; fresh?: boolean }; // fresh = vastustajakaan ei väsy (uran 3. divisioona), injury = turnauksissa ja sarjoissa loukkaantumisten kerroin, jolloin ne kestävät koko ottelun
export const defaultRules = (minutes: number): Rules => (minutes <= 1 ? { minutes, draw: 2, penalty: 20, final: 15 } : { minutes, draw: 2, penalty: 30, final: 25 });
/** Yhden ihmisen ohjaus: valittu pelaaja, edelliset näppäimet ja kesken olevat painallukset. */
export type Pad = {
  controlled: number; prev: Partial<Input>;
  autoLines: boolean; // oman joukkueen kentälliset vaihtuvat itsestään
  hold: { move: 'passLow' | 'passHigh'; t: number; aim: { x: number; y: number } } | null; // A tai Q pohjassa pallollisena
  spin: number | null;                                       // S pohjassa pallollisena (s)
  stealTap: { at: number; until: number } | null;            // riistonaputus: harhautus lukossa
  tackleTap: { at: number; got: number | null; until: number } | null; // viimeisin W-taklaus, got = pallo saatiin
  kneel: number | null;                                      // S pohjassa pallottomana (s)
  guard: { t: number; done: boolean } | null;                // A pohjassa pallottomana
  glide: { from: { x: number; y: number } | null; t: number } | null;         // juuri vaihdettu pelaaja jatkaa juoksuaan
  switched: number;                                          // edellisen vaihdon aika
  ready: { slot: number; at: number; from: { vx: number; vy: number; z: number }; hold: { x: number; y: number } } | null; // vaparin syöttö tuli juuri: W laukoo suoraan
  volley: { move: Button; t: number; aim: { x: number; y: number } } | null; // odottava suora laukaus tai syöttö
  twice: { until: number; t: number } | null; // W napautettiin vastustajan maalin takana: toinen painallus on ilmaveivi, muuten veto lähtee
  settle: { slot: number; until: number; hold: { x: number; y: number } } | null; // alas syötetty pallo saatiin juuri: syötön suuntaan pohjaan jäänyt nuoli ei vie pakkia alaspäin
};
/** Maailma on samalla kotijoukkueen ohjaus. guest = vierasjoukkuetta ohjaava toinen ihminen, null = tekoäly. */
export type World = Pad & {
  shotSpeed: number; // vetojen nopeutus: 1 = alkuperäiset, QUICK.speed = nopeat
  guest: Pad | null;
  rules: Rules;
  penalties: Penalty[]; booking: Booking | null; ref: { x: number; y: number; vx: number; vy: number; facing: number; stride: number; side: 1 | -1 };
  draw: FaceOff | null;
  period: number; clock: number;      // erä ja jäljellä olevat pelisekunnit
  breakTime: number; over: boolean;   // erätaukoa kulunut (s, 0 = peli käynnissä) ja ottelun loppu
  restart: Restart | null;
  ai: boolean;        // false = harjoitus, vastustajat seisovat
  level: Level;                       // vaikeustaso
  knockout: boolean;                  // pudotuspelissä jatketaan voittomaaliin
  bumpAt: number;                     // milloin pallo voi taas irrota törmäyksessä
  drill: boolean;                     // harjoitus: ei tuuletuksia eikä pelaajatilastoja
  roam: RoamState | null;             // vapaa harjoitus (roam.ts), null = tavallinen peli
  lines: Record<Team, Lines | null>; // ketjujen vuorot joukkueella, joka ei väsy
  linger: Linger; // kuinka kauan palloa on pidetty rauhassa (plans.ts)
  plan: Record<Team, PlanState | null>; // valittu taktiikka (plans.ts), null = pelataan ilman taktiikoita
  defence: Record<Team, Tactic>; box: Record<Team, BoxState>;   // puolustus pallottomana: karvaaja ja neliö (tactics.ts)
  tactic: Record<Team, Tactic>; open: Record<Team, OpenState>; // pelin avaaminen omalta puoliskolta (tactics.ts)
  pair: Record<Team, boolean>; // puolustaja vaihdettiin juuri hyökkäysalueella: toinenkin saa vaihtaa
  autopilot: boolean; // tekoäly ohjaa myös kotijoukkuetta
  shots: { home: number; away: number }; // kaikki laukaisuyritykset
  onGoal: Record<Team, number>; stats: Record<Team, Record<number, Stat>>; // laukaukset kohti maalia, tilastot pelinumeron mukaan
  solo: Solo | null; // rangaistuslaukaus
  shootout: Shootout | null; // rangaistuslaukauskilpailu jatkoajan jälkeen
  gab: { due: number[]; now: { slot: number; number: number; t: number; all: number } | null }; // suunsoitto: missä vaiheessa ottelua (0-1) seuraava rikkoja jää kinastelemaan, ja käynnissä oleva
  fouls: Record<Team, Record<number, number>>; // aiheutetut vapaalyönnit pelinumeron mukaan
  chain: Record<Team, number[]>; goal: { team: Team; by: number; assist: number | null; hook?: boolean } | null; // palloa peräkkäin pelanneet, viimeisin maali
  players: Player[]; bench: Record<Team, Identity[]>; ball: Ball; time: number;
  score: { home: number; away: number };
  event: { type: EventType; team: Team; time: number; who?: number; grip?: boolean } | null; // grip = veto jäi maalivahdin käteen
  touched: Record<Team, number | null>; scorer: number | null; // viimeksi palloa pelannut ja maalintekijä
  holdDraw: boolean;                  // aloitus odottaa, että hidastus on katsottu
  goalTimer: number; seed: number;
  passTarget: number | null;               // syötön vastaanottaja
  passPoint: { x: number; y: number } | null; // tyhjään tilaan menevän syötön kohde
  passInput: { x: number; y: number };     // ohjaus syöttöhetkellä
  setPlay: { team: Team; target: number; rusher: number | null; t: number; react: number; cutter: number | null } | null; // vapaalyönnin syöttö juuri lähtenyt
};

export const TUNE = {
  run: 6.6, sprint: 9, accel: 27, brake: 17, turn: 12,
  radius: 0.45, ballRadius: 0.13, pickup: 0.95, reach: 0.85, lose: 2.8, stick: 26,
  ballFriction: 0.9, gravity: 14, floorBounce: 0.6, boards: 0.7, catchSpeed: 27,
};

/** Laukaukset: time = mittari täynnä (s), limit = veto lähtee itsestään, min/max = pallon vauhti (m/s), tired = väsymyksen vaikutus. */
export const MOVES: Record<Shot, { time: number; min: number; max: number; slow: number; error: number; tired: number; limit: number }> = {
  wrist: { time: 0.7, min: 15, max: 23, slow: 0.9, error: 0.42, tired: 0.8, limit: 1.1 },
  slap: { time: 0.8, min: 27, max: 33, slow: 1, error: 0.5, tired: 1.6, limit: 1.2 },
};
/** Vetojen hajonta: mittarin kohta ja kerroin, täysi mittari ja sen loppu, lämärin raja (m/s ja syötön suunta), matala veto. */
export const SHOT = {
  meter: [[0, 1.1], [0.25, 0.5], [0.5, 0.75], [0.75, 0.35], [1, 1.1]] as [number, number][], full: 1.1, over: 2.6,
  still: 1, side: 0.77, low: 0.4,
};
/** Syötöt: vauhti omalle ja tyhjään tilaan, hakeutumisen kulma (rad) nuolella ja ilman. */
export const PASS = {
  tap: 0.2, full: 0.6, hardMin: 22, hardMax: 26,     // painallus (s): lyhyen raja ja aika täyteen voimaan, kova vauhti
  near: 2.5, nearEnd: 2.2, bankCone: 0.3,                          // laitaa pitkin tältä etäisyydeltä, kimmokkeen tarkennus (rad)
  low: 19, quick: 22.5, touchCone: 0.75, space: 16,    // napautus: tietokone, pelaaja, yhden kosketuksen tähtäyksen väljyys
  cone: 0.42, wideCone: 0.9,
  lobMin: 22, lobMax: 32, chip: 8, chipSpread: 0.5,  // ilmasyöttö (m): pitkän pituus, lyhyt tyhjään, sen hajonta
  lobSpread: 3.2,                                    // pitkän pallon vaihtelu (m)
  around: 18,                                        // syöttö maalin takaa takakulmaan
  rimSpread: 3.5, rimEnd: 3.5, rimFriction: 0.5,     // laitasyöttö: vaihtelu, loppuvauhti, hidastuvuus
};

/** Pelaajan vaihto: automaattisen vaihdon etäisyys (m), hyöty ja väli (s), väärällä puolella olevan sakko (m), juoksun jatkuminen (s). */
export const SWITCH = { far: 3.5, gain: 1.5, wait: 0.5, manual: 1.2, guardFar: 6, wrongSide: 3, glide: 0.6 };

/** Vedon blokkaus polviasennossa: lyhin ja pisin kesto (s), nousu, ulottuvuus ja korkeus (m), onnistuminen. */
/** Nopeat vedot: pallo kulkee täsmälleen saman radan kuin ennen, mutta speed-kertaisella vauhdilla. Kovimmat (fire, m/s ilman nopeutusta) saavat joskus liekkivanan. */
export const QUICK = { speed: 1.4, fire: 29, chance: 0.6 };
export const BLOCK = { min: 0.5, max: 1.6, rise: 0.25, hold: 0.2, width: 0.8, height: 1.05, chance: 0.88 };

/** Energia 0-1, muutokset sekunnissa. Vauhti alkaa hidastua, kun energiaa on alle fresh. */
export const ENERGY = { sprint: 0.08, run: 0.011, rest: 0.015, bench: 0.035, deke: 0.04, fresh: 0.7 };

/** Maalintekijän ja syöttäjän tehot: kesto (s peliaikaa ilman katkoja), spurtin lisä, vedon hajonnan ja omalta puolelta ohi menemisen kerroin, liekin raja (m/s) ja yleisyys. Vain ihmisen joukkueelle. */
export const STAR = { time: 15, sprint: 1.09, aim: 0.5, wild: 0.3, fire: 17, chance: 0.85 };
/** Ilmaveivi maalin takaa (W kahdesti): napautuksen pituus ja väli (s), alue maalin takana (m), juoksu (m/s) ja sen enimmäisaika, kierron kesto; pallon karkaaminen (slip) ja torjunta (save) sekä niiden muutokset. */
export const HOOK = { tap: 0.25, gap: 0.35, wide: 4.5, speed: 8, limit: 1.2, wrap: 0.34, height: 0.92, slip: 0.33, tired: 0.25, near: 0.15, save: 0.5, star: 0.13 };
/** S pallottomana vaihtaa pelaajaa, ellei ohjattava ole lähin eikä blokkaamassa: blokkilinjan leveys ja pituus (m) ja kuinka paljon lähempänä toisen pitää olla. */
export const SWAP = { on: true, lane: 1.6, range: 10, gain: 0.5 };
/** Suunsoitto tuomarille: kesto (s), enimmäisaika, jäähyn ja toisen kerran todennäköisyys. */
export const GAB = { time: 2.6, limit: 7, penalty: 0.5, second: 0.5 };
/** Harhautukset: kesto (s) ja sivuttaissiirtymä (m). */
export const DEKE: Record<Deke, { time: number; shift: number }> = {
  spin: { time: 0.52, shift: 1.5 }, tip: { time: 0.62, shift: 1.8 }, through: { time: 0.42, shift: 1.1 },
};
/** Automaattinen vaihto: kentällisen keskienergia, sama omassa hyökkäyksessä, yksi uupunut, penkin etu ja pallon paikka (m). */
/** Vaihdot: tired = väsynyt vaihtoon, rest = samalla voi vaihtaa tätä väsyneemmät, gain = tulijan pitää olla näin paljon pirteämpi, zone = hyökkäysalue (m keskiviivasta). */
/** red = energiapalkki on punaisella: pakkovaihto, ellei pelaajalla ole palloa. back = väärällä paikalla oleva väistyy, kun oikea pelaaja on levännyt tähän asti. most = näin monta pakkovaihtoa kerralla. */
export const AUTO = { tired: 0.65, rest: 0.85, gain: 0.12, zone: 2, red: 0.31, back: 0.6, most: 2 };
/** Väärä pelipaikka: laukauksen tarkkuus ja voima, riisto, taklaus ja vauhti heikkenevät (hyökkääjä pakkina tai päinvastoin täysin, väärä laita puoliksi). */
export const MISFIT = { side: 0.5, aim: 0.35, power: 0.12, read: 0.9, slip: 0.6, steal: 0.25, tackle: 0.2, speed: 0.06 };
/** Joukkue, joka ei väsy (oma Helpolla, vastustaja uran 3. divisioonassa): ketjut vaihtuvat peliajan mukaan ja vain katkoilla. share = 1. ketjun osuus peliajasta,
 * stint = 1. ketjun lyhin vuoro (s) erän minuuttia kohti ja päälle, top ja low = pallon paikka (m), jonka ulkopuolella sisäänlyönti tai vapari pelataan ilman vaihtoa. */
export const LINES = { share: 2 / 3, stint: 10, extra: 5, top: -11, low: 13, foe: 5 };
/** first = 1. ketjun pelinumerot, second = 2. ketjun vuoro, since = vuoron kesto, own ja all = 1. ketjun ja koko peliaika (s). */
export type Lines = { first: number[]; second: boolean; since: number; own: number; all: number };
export const BENCH_DOOR = { x: -9.4, y: 5.4 };

/** Riisto ja syötönkatko: ulottuvuudet (m), onnistuminen ja hudin horjahdus (s). */
export const POKE = {
  reach: 1.9, wait: 0.75, behind: 0.42, stun: 0.4, beaten: 0.6, fall: 0.01,
  cutReach: 1.6, cutTime: 0.35, cut: 0.7, cutClean: 0.6,
};

export type Level = 'easy' | 'normal' | 'hard' | 'extreme';
/**
 * Vaikeustasot. speed = pelin nopeus; vastustajan pace = juoksuvauhti, think = päätösten hitaus, act = riistot, katkot, taklaukset ja blokit,
 * poke = riiston onnistuminen, aim = vetojen hajonta; keeper = vastustajan maalivahdin virheet.
 * Pelaajan steal/cut = riisto ja katko, reach = ulottuvuus (m), win = taklausten etu, foul = rikkeiden kerroin,
 * bump = pallon irtoaminen törmäyksessä, mate = omien tekoälypelaajien aktiivisuus, energy = energian kulutus,
 * Oman joukkueen energy 0 = energiat pysyvät täynnä.
 * draw = vastustajan nopein reaktio aloituksessa (s), sprint = spurtin energiankulutuksen kerroin, strict = kaikkien omien rikkeiden jäähyherkkyys,
 * room = kuinka kauas (m) vastustaja jää pallollisesta tämän omalla neljänneksellä (0 = karvaa normaalisti), tackle = vastustajan taklausten yleisyys,
 * calm = kuinka kauan (s) palloa voi pitää paikallaan ennen kuin odottava puolustus lähtee riistämään (LINGER),
 * gang = tappiolla oleva vastustaja karvaa kahdella tai kolmella. Miinusmerkkinen keeper = molemmat maalivahdit ovat parempia.
 */
export const LEVELS: Record<Level, {
  name: string; speed: number; pace: number; think: number; act: number; poke: number; aim: number; keeper: number;
  steal: number; cut: number; reach: number; win: number; foul: number; bump: number; mate: number; energy: number; draw: number; sprint: number; strict: number; gang: boolean; room: number; calm: number; tackle: number;
}> = {
  easy: { name: 'Helppo', speed: 0.83, pace: 0.85, think: 2, act: 0.4, poke: 0.32, aim: 1.6, keeper: 0.15, steal: 0.97, cut: 0.96, reach: 2.4, win: 1.3, foul: 0.2, bump: 0.8, mate: 1.7, energy: 0, draw: 0.32, sprint: 1, strict: 1, gang: false, room: 5, calm: 3.5, tackle: 0.35 },
  normal: { name: 'Normaali', speed: 0.88, pace: 0.92, think: 1.2, act: 0.7, poke: 0.42, aim: 1.25, keeper: 0.025, steal: 0.88, cut: 0.92, reach: 2.2, win: 1.18, foul: 0.35, bump: 0.6, mate: 1.35, energy: 0.5, draw: 0.24, sprint: 1, strict: 1, gang: false, room: 0, calm: 2.5, tackle: 1 },
  hard: { name: 'Vaikea', speed: 1, pace: 1, think: 1, act: 1, poke: 0.5, aim: 1, keeper: 0, steal: 0.88, cut: 0.88, reach: 2.05, win: 1.08, foul: 0.55, bump: 0.42, mate: 1, energy: 1, draw: 0.17, sprint: 1.25, strict: 1, gang: false, room: 0, calm: 2.5, tackle: 1 },
  extreme: { name: 'Äärimmäinen', speed: 1, pace: 1.05, think: 0.8, act: 1.35, poke: 0.58, aim: 0.85, keeper: -0.035, steal: 0.78, cut: 0.78, reach: 1.9, win: 1, foul: 0.75, bump: 0.34, mate: 1, energy: 1.15, draw: 0.14, sprint: 1.5, strict: 1.6, gang: true, room: 0, calm: 1.5, tackle: 1 },
};
/** Tekoälyotteluissa pelataan aina vaikean tason säännöillä. */
export const levelOf = (w: World) => (w.guest && !w.autopilot ? DUEL_LEVELS[w.level] : LEVELS[w.autopilot ? 'hard' : w.level]);
/** Kaksinpelissä taso muuttaa vain pelin nopeutta, muuten molemmilla on samat säännöt. */
const DUEL_LEVELS = Object.fromEntries((Object.keys(LEVELS) as Level[]).map((l) => [l, { ...LEVELS.hard, speed: LEVELS[l].speed }])) as typeof LEVELS;
/** Taso, jonka säännöillä pelataan: kaksinpelissä ja tekoälyotteluissa aina vaikea. */
const rulesOf = (w: World): Level => (w.guest || w.autopilot ? 'hard' : w.level);
/** Todellinen aika askelta kohti: helpommilla tasoilla peli kulkee hidastettuna. */
const realDT = (w: World) => DT / levelOf(w).speed;
const other = (t: Team): Team => (t === 'home' ? 'away' : 'home');
/** Joukkueen ohjauksen tila. Kotijoukkueella se on aina, vieraalla vain kaksinpelissä. */
const seat = (w: World, team: Team): Pad | null => (team === 'home' ? w : w.guest);
/** Joukkuetta ohjaava ihminen, null = tekoäly. */
export const padOf = (w: World, team: Team): Pad | null => (w.autopilot ? null : seat(w, team));
const isHuman = (w: World, p: Player) => { const c = padOf(w, p.team); return c !== null && w.players[c.controlled] === p; };
/** Pelaajan joukkue väsyy spurtista tason mukaan, tekoälyn joukkue aina samaa vauhtia. */
const sprintCost = (w: World, p: Player) => (padOf(w, p.team) ? levelOf(w).sprint : 1);
type Inputs = Record<Team, Input>;
const IDLE: Input = { x: 0, y: 0, sprint: false };
/** Ihmisten ohjaamat joukkueet. Kaksinpelissä vuorottelevat, jotta samanaikaisessa painalluksessa kumpikaan ei ole aina ensin. */
function humans(w: World): Team[] {
  if (w.autopilot) return [];
  if (!w.guest) return ['home'];
  return Math.round(w.time / DT) % 2 ? ['home', 'away'] : ['away', 'home'];
}
const newPad = (controlled: number, autoLines: boolean): Pad => ({ controlled, autoLines, prev: {}, twice: null, hold: null, spin: null, stealTap: null, tackleTap: null, kneel: null, guard: null, glide: null, switched: 0, ready: null, volley: null, settle: null });
/** Törmäys pallolliseen: etäisyys (m), kohtaamisnopeus (m/s), väli (s) ja oman tekoälypelaajan osuus. */
export const BUMP = { near: 1, speed: 2, wait: 0.9, mate: 0.45 };

/** Kello: 20 peliminuuttia kuluu valitussa erän pituudessa. pause = tauko tekoälyotteluissa. */
export const MATCH = { periods: 3, length: 1200, extra: 60, // jatkoaika todellisina sekunteina
  pause: 6, penaltyClock: 120, // jäähyn aikana pelikello käy enintään 2 min jäähyä kohti
  rest: 0.5 };
/** Kellon nopeus pelisekunteina todellista sekuntia kohti. Lopussa kello on tehokasta aikaa ja jäähy hidastaa sitä. */
export function clockRate(w: World): number {
  const { minutes, final, penalty } = w.rules, base = (MATCH.length - final) / Math.max(1, minutes * 60 - final);
  return w.period > MATCH.periods || w.clock <= final ? 1 : w.penalties.length ? Math.min(base, MATCH.penaltyClock / penalty) : base;
}
/** Aloitus (s): enin aika juosta paikoilleen, liian aikaisen painalluksen raja, tekoälyn reaktion hajonta ja eteenpäin vedon aikaikkuna. */
export const DRAW = { run: 7, early: 1, aiSpread: 0.2, aiEarly: 0.06, aiForward: 0.04, forward: 0.27, stun: 0.9 };

/** Laidan ylitys: laidan korkeus (m) ja todennäköisyydet. miss = väsyneen huono syöttö tai haltuunotto. */
export const OVER = { height: 0.6, sure: 0.95, rim: 0.5, lob: 0.05, tiredLob: 0.1, tiredPass: 0.08, touch: 0.01, tiredTouch: 0.09, poke: 0.14 };
/** Sisäänlyönti: etäisyys laidasta kulmapisteen mukaan, aika lyödä ja vastustajien etäisyys. */
export const HITIN = { spotX: 8.5, settle: 1.3, max: 7, time: 3, clear: 4.2 };

/** Rikkeet: todennäköisyys tilanteen mukaan ja kuinka usein rike tuo jäähyn. */
export const FOUL = {
  hard: { beside: 0.28, front: 0.4, behind: 0.75, penalty: 0.4 },
  shoulder: { beside: 0.04, front: 0.12, behind: 0.35, penalty: 0.12 },
  poke: { front: 0.015, behind: 0.1, trip: 0.8, penalty: 0.1 },
  repeat: 0.1, // jokainen aiempi vapaalyönti nostaa pelaajan jäähyn todennäköisyyttä näin paljon
  shove: 0.55, boards: 0.3, tired: 0.6, chance: 0.2, // pelkkä tönäisy, laidan lähellä, väsyneenä, maalipaikan esto
};
/** Pelaajan W-taklauksen kertoimet tasoittain [rike, jäähy]: puhdas = pallollinen edestä tai sivulta, takaa. Kaikki 1 = ennen 30.12.2026. */
export const HARDHIT: Record<Level, Record<'clean' | 'behind', [number, number]>> = {
  easy: { clean: [1.3, 1.2], behind: [1.2, 1.3] },
  normal: { clean: [1.75, 1.6], behind: [1.5, 1.8] },
  hard: { clean: [1.25, 1.7], behind: [1.25, 2] },
  extreme: { clean: [1.25, 1.7], behind: [1.2, 1.8] },
};
/** Veto omalta puolelta menee usein ohi: todennäköisyys keskiviivalla (mid) ja syvältä, deep metrin päästä keskiviivasta (far). easy = kerroin pelaajalle helpolla. */
export const WILD = { mid: 0.3, far: 0.6, deep: 9, easy: 0.6 };
/** Pelaajan joukkueen jäähyt ovat harvinaisempia (mine), ja osa ohjattavan rikkeistä onkin puhtaita riistoja (clean). */
/** Jäähyn näyttämisen ajat (s): juoksu vähintään ja enintään, osoitus, lähtö ja laidan lyöminen. Yhteensä noin 5 s. */
export const BOOKING = { run: 1, max: 2, point: 0.9, go: 1.7, hits: 1.1, near: 1.3, speed: 8.5, gain: 0.02 };
export const PENALTY = { mine: 0.4, clean: 0.35, most: 2, run: 7, x: 11.2, y: 3.7, gap: 1.3 };
/** Loukkaantumisen todennäköisyys kaatumisesta. */
export const INJURY = { hard: 0.03, shoulder: 0.012, lie: 1.8 };

export type Tackle = 'shoulder' | 'hard';
/** Taklaukset: win/wrongWin = pallo irtoaa rinnalta / muualta, fall = kaatuminen, self = taklaaja kaatuu epäonnistuessaan. */
export const TACKLE: Record<Tackle, {
  time: number; speed: number; range: number; win: number; wrongWin: number; fall: number; wrongFall: number;
  self: number; miss: number; energy: number; wait: number; push: number;
}> = {
  shoulder: { time: 0.26, speed: 8.5, range: 2.6, win: 0.55, wrongWin: 0.3, fall: 0.12, wrongFall: 0.15, self: 0.02, miss: 0.45, energy: 0.03, wait: 0.9, push: 3 },
  hard: { time: 0.36, speed: 10.5, range: 3.4, win: 0.78, wrongWin: 0.72, fall: 0.42, wrongFall: 0.42, self: 0.25, miss: 0.95, energy: 0.07, wait: 1.6, push: 5.5 },
};
/** Spurttitaklaus: etäisyys (m), vähimmäisvauhti, suunnan tarkkuus ja selän raja (rad); pelaajan etu, pallo suoraan omaan lapaan ja pomppu ilmaan. */
export const SHOULDER = { near: 2.1, speed: 4.5, cone: 0.6, back: 2.4, boost: 1.35, clean: 0.45, aiClean: 0.1, pop: 0.35 };
/** Harhautuksen lukko riistopainalluksen jälkeen (s): ensin, jokaisesta naputuksesta ja enintään. */
export const STEAL_LOCK = { first: 0.6, tap: 0.35, max: 1.2 };
/** Taklausta (W) naputtaneen painallukset eivät omalla puoliskolla laukaise juuri voitettua palloa. chase = näin kauan taklaus muistetaan. */
export const TACKLE_LOCK = { chase: 1.5, first: 0.45, tap: 0.35, max: 1.2 };
/** Vapaalyönti: lähivaparin raja (m maalista), noppavitosen etureuna ja lyhyt syöttö (m), kauimmainen suoran vedon paikka, muurin väli, kuvion kesto, puolustajien reaktio (s) ja suoran vedon todennäköisyys. */
/** Suora veto vaparin syötöstä (A ja W peräkkäin): window = W ehtii vielä näin kauan pallon tulosta (s), still = seisoo paikallaan vetovalmiina,
 * spread ja power = tarkkuus ja voima, near = lyhyt syöttö (m), jonka jälkeen puolustus reagoi vasta ajassa react (s). cut = näin usein joku lukee pitkän maasyötön ja lähtee katkomaan sitä, jos on enintään reach metrin päässä linjasta. */
export const ONETIMER = { window: 0.6, still: 0.25, spread: 0.6, power: 0.8, near: 7, react: 0.6, cut: 1, reach: 3.5 };
export const SETPLAY = { near: 10.5, front: 5.4, short: 4.8, drop: 2.6, edge: 9.2, range: 17.5, gap: 0.5, wait: 4.5, quick: 3, time: 2, react: 0.35, oneTimer: 0.85, shoot: 0.12, long: 0.3, wild: 0.9 };
/** Kaatuneena ollaan 1-2 s, josta viimeinen hetki on ylösnousua. */
export const FALL = { min: 1, max: 2, rise: 0.4 };

export const KEEPER = {
  out: 0.8, walk: 3, reaction: 0.12, slow: 0.15, slip: 0.08, legs: 0.25, anticipate: 0.42, lunge: 3.1, body: 0.35, post: 0.55, arm: 0.7, top: 1.2, holdTime: 0.9,
  wait: 3, ready: 0.25,                              // pelaajan maalivahdilla on näin monta todellista sekuntia aikaa syöttää, muuten vastustaja lyö sisään kulmasta
  grabSlow: 0.2, grabFast: 0.06,                     // pallo jää kiinni, muuten rebound
  own: 0.045, // helpommilla tasoilla pelaajan oma maalivahti paranee enintään tämän verran
  gloveSlow: 0.38, gloveFast: 0.2,                   // käteen tuleva veto jää useammin kiinni (liimaus)
  farSlip: 0.12, nearSlip: 0.05, nearLegs: 0.1, nearBody: 0.12, nearArm: 0.12, // kolmannelta neljännekseltä läpi useammin, läheltä harvemmin
};

/** Maalivahdin avaukset: short = tätä lähemmäs vieritetään polvilta (m), near ja far = pitkän heiton pituus mittarin mukaan, cone = nuolen suunnassa olevan oman löytyminen (rad), past = näin paljon omaa pidemmälle voi heittää ennen kuin pallo menee hänen ylitseen (m).
 * roll, under ja over = vauhdinoton kesto ennen irrotusta (s), after = saatto, step = askelten vauhti, x ja y = maalivahdin alue maaliviivalta (m). out ja walk = pallo kädessä tullaan maalilta näin paljon eteen (m ja m/s). closed = tietokone heittää yli, kun linjalla on vastustaja, lane = pelaajan pitkä heitto menee maata pitkin vain, jos linja on näin vapaa (m). */
export const THROWS = { short: 9.5, near: 9, far: 32, cone: 0.34, past: 9, roll: 0.1, under: 0.4, over: 0.46, after: 0.3, step: 3.4, x: 2.2, y: 3.3, first: 0.42, closed: 0.9, lane: 0.6, out: 1.5, walk: 1.6 };

const LINEUP: [Role, number, number, number][] = [
  // rooli, x, y (kotijoukkue hyökkää ylöspäin), numero
  ['LW', -5.6, 2.2, 9], ['C', 0, 3, 10], ['RW', 5.6, 2.2, 17],
  ['LD', -3.8, 8.5, 4], ['RD', 3.8, 8.5, 6], ['G', 0, GOAL.line - KEEPER.out, 1],
];

const BENCH_NUMBERS = [22, 8, 13, 5, 3];

export function createWorld(ai = true): World {
  const players: Player[] = [];
  for (const team of ['home', 'away'] as Team[]) {
    const s = team === 'home' ? 1 : -1;
    for (const [role, x, y, number] of LINEUP) {
      players.push({
        team, role, number: team === 'home' ? number : number + 10,
        hand: role === 'LW' || role === 'LD' ? 1 : -1,
        homeX: x * s, homeY: y * s, x: x * s, y: y * s, vx: 0, vy: 0,
        facing: (-s * Math.PI) / 2, stride: 0, sprinting: false,
        energy: 1, hurt: false, place: ROLES.indexOf(role), star: 0, skill: null, out: false, deke: null, hook: null, dekeWait: 0, changing: false, next: null,
        cut: 0, tackle: null, block: null, tackleWait: 0, down: 0, fell: 0,
        pokeWait: 0, stun: ai && team === 'away' ? 0.3 : 0, ai: { think: team === 'away' ? 0.4 : 0, held: 0, charge: 0, aim: 0, stop: 0 },
        charge: null, swing: null, noTouch: 0, react: 0, hold: 0, save: null, up: 0, throw: null,
      });
    }
  }
  const bench = (team: Team): Identity[] => BENCH_NUMBERS.map((n, i) => ({
    number: team === 'home' ? n : n + 10, hand: i === 0 || i === 3 ? 1 : -1, energy: 1, hurt: false, place: i, star: 0, skill: null,
  }));
  const w: World = {
    guest: null, penalties: [], booking: null, ref: { x: 2.6, y: 0, vx: 0, vy: 0, facing: Math.PI, stride: 0, side: 1 },
    draw: null, period: 1, clock: MATCH.length, breakTime: 0, over: false, rules: defaultRules(4),
    restart: null, ai, level: 'hard', knockout: false, bumpAt: 0, drill: false, roam: null, lines: { home: null, away: null }, linger: newLinger(), plan: { home: null, away: null }, defence: { home: 1, away: 1 }, box: { home: newBox(), away: newBox() }, tactic: { home: 1, away: 1 }, open: { home: newOpen(), away: newOpen() }, pair: { home: false, away: false }, autoLines: true, shotSpeed: 1, autopilot: false, shots: { home: 0, away: 0 }, onGoal: { home: 0, away: 0 }, stats: { home: {}, away: {} }, solo: null, shootout: null, gab: { due: [], now: null }, fouls: { home: {}, away: {} }, chain: { home: [], away: [] }, goal: null,
    bench: { home: bench('home'), away: bench('away') },
    players, controlled: 1, time: 0, score: { home: 0, away: 0 }, event: null,
    ball: { hop: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, curve: 0, lob: false, rim: 0, bank: 0, crisp: 0, far: false, shot: null, direct: false, fast: 1, fire: false, zone: 0, last: 'home', kind: 'loose', owner: null },
    touched: { home: null, away: null }, scorer: null, holdDraw: false, goalTimer: 0, passTarget: null, passPoint: null, passInput: { x: 0, y: 0 }, twice: null, ready: null, volley: null, settle: null, hold: null, spin: null, setPlay: null, stealTap: null, tackleTap: null, kneel: null, guard: null, glide: null, switched: 0, prev: {}, seed: 1,
  };
  if (ai) startDraw(w);
  return w;
}

/** Uusi ottelu alusta. ai = false on harjoitus ilman kelloa. */
export function newGame(w: World, ai: boolean, options: { level?: Level; rules?: Rules; knockout?: boolean; skills?: Record<Team, number[][]>; plans?: Record<Team, Plan | null>; numbers?: Record<Team, number[]>; guest?: { autoLines: boolean } | null } = {}) {
  const { seed, time, autoLines, shotSpeed, autopilot, tactic, defence } = w, level = options.level ?? w.level;
  Object.assign(w, createWorld(false), { ai, seed, time, autoLines, shotSpeed, autopilot, tactic, defence, level, rules: options.rules ?? w.rules, knockout: options.knockout ?? false, guest: options.guest ? newPad(7, options.guest.autoLines) : null });
  // Suunsoittojen hetket arvotaan siemenestä sitä kuluttamatta
  const dice = { seed: w.seed } as World, roll = () => random(dice); roll(); roll();
  w.gab = { due: [0.04 + roll() * 0.4, ...(roll() < GAB.second ? [0.5 + roll() * 0.35] : [])], now: null };
  if (options.plans) for (const t of ['home', 'away'] as Team[]) if (options.plans[t]) setPlan(w, t, options.plans[t]);
  if (options.numbers) for (const [t, team] of (['home', 'away'] as Team[]).entries()) {
    // Pelaajakorttien järjestys: ykköskenttä, maalivahti, kakkoskenttä
    const n = options.numbers[team];
    for (let i = 0; i < 6; i++) w.players[t * 6 + i].number = n[i];
    w.bench[team].forEach((q, i) => { q.number = n[6 + i]; });
  }
  if (options.skills) for (const [t, team] of (['home', 'away'] as Team[]).entries()) {
    const s = options.skills[team]; // sama järjestys kuin numeroilla
    for (let i = 0; i < 6; i++) w.players[t * 6 + i].skill = s[i];
    w.bench[team].forEach((q, i) => { q.skill = s[6 + i]; });
  }
  if (ai) startDraw(w);
}

/** Aloitus keskeltä, tilanne säilyy. */
export function faceoff(w: World, whole = false) {
  const fresh = createWorld(false);
  // Kesken jäänyt vaihto viedään loppuun katkolla. Erätauolla voi vaihtua koko kentällinen.
  const numbers = w.players.map((p) => p.number);
  for (const team of ['home', 'away'] as Team[]) {
    lineBreak(w, team, whole);
    finishChanges(w, team);
    if (whole && (padOf(w, team)?.autoLines ?? true)) { callChange(w, team, SKATERS, AUTO.rest, AUTO.gain); finishChanges(w, team); }
  }
  w.players = fresh.players.map((p, i) => {
    // Kaikki juoksevat paikoilleen sieltä missä ovat, vaihdosta tulevat laidan luota
    const q = w.players[i], { x, y, vx, vy, facing, stride } = q, side = p.team === 'home' ? 1 : -1;
    const at = q.number !== numbers[i] ? { x: BENCH_DOOR.x, y: side * BENCH_DOOR.y + ((i % 6) - 2) * 0.75 } : { x, y, vx, vy, facing, stride };
    return { ...p, ...at, ...identity(q), out: q.out };
  });
  w.ball = fresh.ball; w.controlled = fresh.controlled;
  w.solo = null; w.gab.now = null; w.restart = null; w.goalTimer = 0; w.passTarget = null; w.passPoint = null; w.volley = null; w.hold = null;
  if (w.guest) { w.guest.volley = null; w.guest.hold = null; }
  w.scorer = null;
  if (w.ai) startDraw(w, true);
  else for (const p of w.players) Object.assign(p, { x: p.homeX, y: p.homeY, vx: 0, vy: 0 }); // harjoituksessa ei aloitusta
}

/** Maalin jälkeen suoraan aloitukseen: kaikki paikoilleen ja laskuri käyntiin. */
export function skipToDraw(w: World) {
  if (w.goalTimer > 0) {
    if (w.shootout) { nextKick(w); return; }
    if (w.period > MATCH.periods) { w.goalTimer = 0; w.over = true; return; }
    faceoff(w);
  }
  if (w.draw?.stage === 'setup') { toDrawSpots(w); w.draw.stage = 'wait'; w.draw.t = 0; }
}

/** Maalintekijä juoksee kulmaan tuulettamaan ja muut hänen luokseen. Vastustaja palaa jo aloituspaikoilleen. */
function celebrate(w: World, p: Player, i: number) {
  const team = w.event?.type === 'goal' ? w.event.team : p.team, star = w.scorer === null ? null : w.players[w.scorer];
  if (p.role === 'G') { p.vx = p.vy = 0; p.throw = null; return; }
  if (p.team !== team || !star) { if (w.ai || p.team === 'home') walkTo(p, drawSpot(w, i), TUNE.run * 0.7); return; }
  const side = Math.sign(star.x) || 1, spot = { x: side * 6.2, y: attackDir(star) * 11 };
  if (p === star) { if (walkTo(p, spot, TUNE.run * 1.1)) turnTo(p, Math.PI / 2, 6); return; }
  const a = (i % 6) * 1.25 + 0.6;
  if (walkTo(p, { x: spot.x + Math.cos(a) * 1.4, y: spot.y + Math.sin(a) * 1.4 }, TUNE.run * 1.15)) turnTo(p, Math.atan2(star.y - p.y, star.x - p.x), 8);
}

// ---------- Keskialoitus ----------
/** Aloittaja: sentteri, tai jäähyn aikana seuraava kentällä oleva. */
const center = (w: World, team: Team) => [1, 0, 2, 3, 4].map((k) => k + (team === 'home' ? 0 : 6)).find((i) => !w.players[i].out)!;

/** Aloituspaikka: sentterit vastakkain lavat pallon molemmin puolin, muut omilla paikoillaan. */
function drawSpot(w: World, i: number): { x: number; y: number } {
  const p = w.players[i], s = p.team === 'home' ? 1 : -1;
  return i === center(w, p.team) ? { x: -s * CARRY.side * p.hand * (SPRITE.scale / PX), y: s * 1.25 } : { x: p.homeX, y: p.homeY };
}
function toDrawSpots(w: World) {
  w.players.forEach((p, i) => {
    if (!p.out) Object.assign(p, drawSpot(w, i), { vx: 0, vy: 0, stun: 0, down: 0, sprinting: false, facing: attackDir(p) * (Math.PI / 2) });
  });
}

/** run = pelaajat juoksevat ensin paikoilleen, laskuri alkaa vasta sitten. */
function startDraw(w: World, run = false) {
  if (w.guest) for (const p of w.players) { p.stun = 0; p.ai.think = 0; } // kaksinpelissä kumpikaan ei lähde aloitukseen hitaammin
  w.chain = { home: [], away: [] }; w.ball.shot = null;
  const press = (team: Team) => {
    const p = w.players[center(w, team)], f = goalDir(team), r = random(w), from = team === 'away' ? levelOf(w).draw : LEVELS.hard.draw;
    let at = from + random(w) * DRAW.aiSpread + 0.08 * tiredness(p);
    if (random(w) < DRAW.aiEarly) at = -0.1 - random(w) * 0.4;
    if (at > 0 && at < DRAW.forward && random(w) < DRAW.aiForward * 3) return { at, x: 0, y: f };
    return r < 0.6 ? { at, x: r < 0.3 ? -0.5 : 0.5, y: -f } : { at, x: r < 0.8 ? -1 : 1, y: 0 };
  };
  w.draw = { stage: run ? 'setup' : 'wait', t: 0, whistle: w.rules.draw, aim: { x: 0, y: 1 }, foeAim: { x: 0, y: -1 }, ai: { home: press('home'), away: press('away') } };
  w.controlled = center(w, 'home');
  if (w.guest) w.guest.controlled = center(w, 'away');
  if (!run) toDrawSpots(w);
}

/** Aloituksen kohde suunnan mukaan: oma pelaaja, tai null kun pallo vedetään itselle eteenpäin. */
export function drawTarget(w: World, team: Team = 'home', aim = team === 'home' ? w.draw!.aim : w.draw!.foeAim): number | null {
  if (aim.y * goalDir(team) > 0.5 && Math.abs(aim.x) < 0.3) return null;
  const from = center(w, team), dir = Math.atan2(aim.y, aim.x);
  let best = 9, pick: number | null = null;
  w.players.forEach((p, i) => {
    if (p.team !== team || p.role === 'G' || p.out || i === from) return;
    const d = Math.abs(angleDiff(Math.atan2(p.homeY, p.homeX), dir));
    if (d < best - 1e-6) { best = d; pick = i; }
  });
  return pick;
}

function stepDraw(w: World, inputs: Inputs) {
  const d = w.draw!, teams = humans(w);
  const seen = () => { w.prev = { ...inputs.home }; if (w.guest) w.guest.prev = { ...inputs.away }; };
  for (const team of teams) {
    const input = inputs[team], prev = padOf(w, team)!.prev;
    // Uusi nuoli valitsee suunnan. Nuolen nosto ei muuta sitä, joten valinta pysyy.
    const sx = Math.sign(input.x), sy = Math.sign(input.y);
    if ((sx && sx !== Math.sign(prev.x ?? 0)) || (sy && sy !== Math.sign(prev.y ?? 0))) d[team === 'home' ? 'aim' : 'foeAim'] = { x: input.x, y: input.y };
    if (input.change && !prev.change) {
      // Erän alussa vaihtuu koko kentällinen, maalin jälkeen yksi pelaaja. Katkolla vaihto on heti valmis.
      if (w.clock >= MATCH.length) callChange(w, team, SKATERS); else if (!d.swapped?.includes(team)) { askChange(w, team); d.swapped = [...(d.swapped ?? []), team]; }
      finishChanges(w, team);
    }
  }
  if (d.stage === 'setup') {
    d.t += DT;
    let ready = true;
    w.players.forEach((p, i) => { if (!p.out && !walkTo(p, drawSpot(w, i), TUNE.run * 1.1)) ready = false; });
    if ((ready || d.t > DRAW.run) && !w.holdDraw) { toDrawSpots(w); d.stage = 'wait'; d.t = 0; }
    seen();
    return;
  }
  d.t += realDT(w);
  if (d.stage === 'wait' && d.t >= d.whistle) d.stage = 'live';
  const late = d.t - d.whistle; // negatiivinen = pilli ei ole vielä soinut

  const presses: { team: Team; x: number; y: number }[] = [];
  // Painalluksen pitää olla uusi. Selvästi ennen pilliä painettu ei vielä haittaa.
  for (const team of teams) if (inputs[team].passLow && !padOf(w, team)!.prev.passLow && late > -DRAW.early) presses.push({ team, ...(team === 'home' ? d.aim : d.foeAim) });
  for (const team of ['home', 'away'] as Team[])
    if (!teams.includes(team) && late >= d.ai[team].at) presses.push({ team, x: d.ai[team].x, y: d.ai[team].y });
  seen();
  if (!presses.length) return;

  // Samalla hetkellä painaneista arvotaan
  const p = presses[presses.length > 1 && random(w) < 0.5 ? 1 : 0], foe: Team = p.team === 'home' ? 'away' : 'home';
  const forward = p.y * goalDir(p.team) > 0.5 && Math.abs(p.x) < 0.3;
  if (d.stage === 'wait') winDraw(w, foe, 0, -goalDir(foe), 'early');
  else if (forward && late > DRAW.forward) winDraw(w, foe, 0, -goalDir(foe), 'draw');
  else winDraw(w, p.team, p.x, p.y, forward ? 'through' : 'draw');
}

function winDraw(w: World, team: Team, x: number, y: number, how: 'draw' | 'early' | 'through') {
  const i = center(w, team), p = w.players[i], foe = w.players[center(w, team === 'home' ? 'away' : 'home')], f = goalDir(team);
  w.draw = null;
  // early: tapahtuma kuuluu varaslähdön tehneelle
  w.event = { type: how, team: how === 'early' ? foe.team : team, time: w.time };
  take(w, i);
  p.noTouch = 0; foe.noTouch = 0.35; foe.stun = how === 'through' ? DRAW.stun : 0.3;
  if (how === 'through') {
    // Itselle vastustajan jalkojen välistä
    p.facing = (f * Math.PI) / 2;
    p.deke = { type: 'through', t: 0, dir: p.facing, side: -p.hand as 1 | -1, speed: 8 };
    return;
  }
  // Alas pakille, sivulle laiturille: syöttö lähtee samaan kohteeseen, joka näytettiin
  const q = w.players[drawTarget(w, team, { x, y }) ?? i], dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy);
  pass(w, p, 'passLow', l ? { x: dx / l, y: dy / l } : { x: 0, y: -f });
}

// ---------- Kello ----------
function endPeriod(w: World) {
  w.gab.now = null; w.booking = null; w.clock = 0; w.event = null; w.restart = null; w.hold = null; w.volley = null;
  if (w.guest) { w.guest.hold = null; w.guest.volley = null; }
  Object.assign(w.ball, { owner: null, kind: 'loose', z: 0, vx: 0, vy: 0, vz: 0 });
  for (const p of w.players) { p.charge = null; p.deke = null; p.tackle = null; p.block = null; p.swing = null; p.save = null; p.down = 0; p.stun = 0; }
  // Tasatilanteesta jatkoajalle, jossa ensimmäinen maali ratkaisee, ja sen jälkeen rangaistuslaukauksiin
  if (w.period >= MATCH.periods && !(w.knockout && w.score.home === w.score.away)) w.over = true;
  else w.breakTime = DT;
}

/** Erätauolla ja ottelun lopussa pelaajat kerääntyvät oman penkkinsä eteen ja liikehtivät paikoillaan. */
function stepBreak(w: World) {
  w.players.forEach((p, i) => {
    if (p.out) return;
    const k = i % 6, s = p.team === 'home' ? 1 : -1, spot = { x: -8.7 + (k % 2) * 1.2, y: s * (2.6 + k * 1.05) };
    if (Math.hypot(p.x - spot.x, p.y - spot.y) > 1.3) { walkTo(p, spot, TUNE.run); return; }
    const t = w.time + i * 1.7, to = { x: spot.x + Math.sin(t * 0.9) * 0.45, y: spot.y + Math.cos(t * 0.7) * 0.4 };
    walkTo(p, to, 0.9);
    // Katse kiertää penkin, kavereiden ja kentän välillä
    turnTo(p, Math.sin(t * 0.45) > 0.2 ? Math.PI : Math.atan2(s * 5.2 - p.y, -8 - p.x), 5);
  });
}

/** Liike ilman pallopeliä: juoksu paikalle maalin ympäri. Palauttaa true, kun on perillä. */
function walkTo(p: Player, spot: { x: number; y: number }, speed: number): boolean {
  let { x, y } = spot;
  const s = Math.sign(p.y), behind = Math.abs(p.y) > GOAL.line + GOAL.depth / 2 && Math.abs(p.x) < GOAL.halfW + 0.7 && s * y < Math.abs(p.y);
  if (behind) { x = (Math.sign(p.x) || 1) * (GOAL.halfW + 1); y = p.y; }
  const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy), step = speed * DT;
  if (d <= step) { p.x = x; p.y = y; p.vx = p.vy = 0; p.sprinting = false; return !behind; }
  p.vx = (dx / d) * speed; p.vy = (dy / d) * speed; p.sprinting = false;
  p.x += p.vx * DT; p.y += p.vy * DT;
  turnTo(p, Math.atan2(dy, dx), 9);
  p.stride = (p.stride + (step * Math.PI * 2) / 3.1) % (Math.PI * 2);
  return false;
}

/** Seuraava erä alkaa: pelaajat juoksevat aloituspaikoilleen. Pelissä sen käynnistää pelaaja taukovalikosta. */
export function nextPeriod(w: World) {
  if (w.over || w.breakTime <= 0) return;
  const kicks = w.period > MATCH.periods;
  if (!kicks) w.period++;
  w.clock = kicks ? 0 : w.period > MATCH.periods ? MATCH.extra : MATCH.length; w.breakTime = 0;
  for (const p of [...w.players, ...w.bench.home, ...w.bench.away]) { p.energy = Math.min(1, p.energy + MATCH.rest); if (!w.rules.injury) p.hurt = false; }
  for (const team of ['home', 'away'] as Team[]) settle(w, team);
  if (kicks) { startShootout(w); return; }
  faceoff(w, true);
}

const identity = (p: Identity): Identity => ({ number: p.number, hand: p.hand, energy: p.energy, hurt: p.hurt, place: p.place, star: p.star, skill: p.skill });

const SKATERS = [0, 1, 2, 3, 4], isBack = (place: number) => place === 3 || place === 4;
/** Kuinka väärällä pelipaikalla pelaaja on: 0 = omalla, 1 = hyökkääjä puolustajana tai päinvastoin. */
export function misfit(p: Player): number {
  const at = ROLES.indexOf(p.role);
  return p.place === at ? 0 : isBack(p.place) === isBack(at) ? MISFIT.side : 1;
}

/** Tilalle tuleva: saman pelipaikan pelaaja. Loukkaantuneen ja uupuneen (alle floor) paikalle käyvät muutkin, pirtein ja sopivin ensin. */
function substitute(w: World, team: Team, i: number, taken: Set<number>, floor: number = AUTO.red): Identity | null {
  const at = i % 6, free = w.bench[team].filter((q) => !q.hurt && !taken.has(q.number)), own = free.find((q) => q.place === at);
  if (own && own.energy >= floor && !w.bench[team].some((q) => q.hurt && q.place === at)) return own;
  const score = (q: Identity) => q.energy - (q.place === at ? 0 : isBack(q.place) === isBack(at) ? 0.1 : 0.3);
  return free.reduce<Identity | null>((best, q) => (!best || score(q) > score(best) ? q : best), null);
}

/** Lähetä pelaajat vaihtoon väsyneimmästä alkaen, enintään most. Vain energiaa under väsyneemmät, joiden tilalle on gain verran pirteämpi. */
function callChange(w: World, team: Team, slots: number[], under = Infinity, gain = -Infinity, most = 5): number {
  const first = team === 'home' ? 0 : 6, line = w.players.slice(first, first + 5);
  const taken = new Set(line.filter((p) => p.changing && p.next !== null).map((p) => p.next!));
  let n = 0;
  for (const i of [...slots].sort((a, b) => line[a].energy - line[b].energy)) {
    const p = line[i];
    if (n >= most || p.energy >= under) break;
    if (p.out || p.changing) continue;
    const q = substitute(w, team, i, taken);
    if (!q || q.energy < p.energy + (q.place === i ? gain : Math.max(gain, 0))) continue;
    p.changing = true; p.next = q.number; taken.add(q.number); n++;
  }
  return n;
}

function swapWithBench(w: World, i: number) {
  const p = w.players[i], bench = w.bench[p.team];
  let k = bench.findIndex((q) => q.number === p.next && !q.hurt);
  if (k < 0 && !p.out) {
    const q = substitute(w, p.team, i, new Set(w.players.filter((o) => o !== p && o.team === p.team && o.next !== null).map((o) => o.next!)));
    k = q ? bench.indexOf(q) : -1; // tulija ehti lähteä tuuraamaan loukkaantunutta
  }
  p.changing = false; p.next = null;
  if (p.out || k < 0) return;
  const fresh = bench[k];
  bench[k] = identity(p);
  Object.assign(p, fresh);
}
function finishChanges(w: World, team: Team) { w.players.forEach((p, i) => { if (p.team === team && p.changing) swapWithBench(w, i); }); }

/** Loukkaantuneet ovat toipuneet: jokainen palaa omalle pelipaikalleen. */
function settle(w: World, team: Team) {
  const first = team === 'home' ? 0 : 6, line = w.players.slice(first, first + 5), bench = w.bench[team];
  line.forEach((p, i) => {
    if (p.out || p.place === i) return;
    const k = bench.findIndex((q) => q.place === i && !q.hurt), mate = line.find((q) => !q.out && q.place === i), was = identity(p);
    if (k >= 0) { Object.assign(p, bench[k]); bench[k] = was; }
    else if (mate) { Object.assign(p, identity(mate)); Object.assign(mate, was); }
    p.changing = false; p.next = null;
  });
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Satunnaisluku pelin omasta tilasta, jotta sama syöte tuottaa aina saman pelin. */
export function random(w: World) { w.seed = (w.seed * 48271) % 2147483647; return w.seed / 2147483647; }

export function angleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}
function turnTo(p: Player, angle: number, rate: number) {
  const d = angleDiff(angle, p.facing);
  p.facing += Math.sign(d) * Math.min(Math.abs(d), rate * DT);
}

/** Mailan asento harhautuksen vaiheessa. */
export function dekeArm(p: Player): DekeArm | null {
  if (!p.deke || p.deke.type === 'spin') return null;
  const k = p.deke.t / DEKE[p.deke.type].time;
  if (p.deke.type === 'tip') return k > 0.08 && k < 0.92 ? 'tip' : null;
  return k < 0.3 ? 'toe1' : k < 0.65 ? 'toe2' : 'toe3';
}

/** Lavan kohta kentällä. Skaalattu niin, että se osuu piirretyn hahmon lapaan. */
export function bladePoint(p: Player): { x: number; y: number } {
  const c = Math.cos(p.facing), s = Math.sin(p.facing);
  const arm = dekeArm(p), at = arm ? DEKE_BLADE[arm] : CARRY;
  const side = at.side * p.hand;
  return {
    x: p.x + ((c * at.fwd - s * side) * SPRITE.scale) / PX,
    y: p.y + ((s * at.fwd + c * side) * SPRITE.scale * SPRITE.ground) / PY,
  };
}

// ---------- Ilmaveivi ----------
/** Hyökkäyspäässä maalin takana, ei kuitenkaan kulmassa. */
const behindNet = (p: Player) => p.y * attackDir(p) > GOAL.line && Math.abs(p.x) < HOOK.wide;

function startHook(w: World, p: Player, input: { x: number; y: number }) {
  const near = (Math.sign(p.x + p.vx * 0.3) || 1) as 1 | -1, want = Math.abs(input.x) > 0.3 ? (Math.sign(input.x) as 1 | -1) : near;
  const side = Math.abs(p.x - want * 1.75) < HOOK.wide ? want : near, foe = w.players.some((q) => q.team !== p.team && q.role !== 'G' && !q.out && q.down <= 0 && Math.hypot(q.x - p.x, q.y - p.y) < 1.8);
  const risk = HOOK.slip + HOOK.tired * tiredness(p) + (foe ? HOOK.near : 0) - (p.star > 0 ? HOOK.star : 0);
  p.charge = null; p.deke = null; p.swing = null;
  p.hook = { run: 0, t: 0, side, slip: random(w) < risk ? 0.15 + random(w) * 0.75 : 9, from: { x: p.x, y: p.y } }; // slip = kierron vaihe, jossa pallo karkaa
}

/** Juoksu maalin kulmalle pallo lavan päällä, kierto tolpan ympäri ja nosto yläkulmaan. */
function stepHook(w: World, p: Player) {
  const h = p.hook!, b = w.ball, g = attackDir(p), at = { x: h.side * 1.75, y: g * (GOAL.line + 0.4) };
  if (h.t === 0) {
    h.run += DT;
    const to = h.side * p.x < 1.6 ? { x: at.x, y: g * Math.max(p.y * g, GOAL.line + GOAL.depth + TUNE.radius + 0.05) } : at;
    const dx = to.x - p.x, dy = to.y - p.y, d = Math.hypot(dx, dy) || 1e-6, step = HOOK.speed * DT;
    p.vx = (dx / d) * HOOK.speed; p.vy = (dy / d) * HOOK.speed; p.x += (dx / d) * Math.min(d, step); p.y += (dy / d) * Math.min(d, step);
    turnTo(p, Math.atan2(dy, dx), TUNE.turn); p.stride = (p.stride + (step * Math.PI * 2) / 3.1) % (Math.PI * 2);
    const blade = { ...bladePoint(p), vx: 0, vy: 0 }; keepOutOfGoals(blade, TUNE.ballRadius, 0); keepInRink(blade, TUNE.ballRadius, 0);
    const f = 1 - Math.exp(-TUNE.stick * DT);
    b.x += (blade.x - b.x) * f; b.y += (blade.y - b.y) * f; b.z = HOOK.height * Math.min(1, h.run / 0.3); b.vx = p.vx; b.vy = p.vy; b.vz = 0;
    if (to === at && d <= step) { h.t = DT; h.from = { x: b.x, y: b.y }; p.vx = p.vy = 0; }
    else if (h.run > HOOK.limit) loseHook(w, p); // tie tukossa
    return;
  }
  h.t += DT;
  const k = Math.min(1, h.t / HOOK.wrap), post = { x: h.side * (GOAL.halfW + 0.5), y: g * (GOAL.line - 0.35) }, end = { x: h.side * (GOAL.halfW - 0.35), y: g * (GOAL.line - 0.3) }, q = 1 - k;
  b.x = q * q * h.from.x + 2 * q * k * post.x + k * k * end.x; b.y = q * q * h.from.y + 2 * q * k * post.y + k * k * end.y; b.z = HOOK.height; b.vx = b.vy = b.vz = 0;
  turnTo(p, Math.atan2(end.y - p.y, end.x - p.x), 14);
  if (k > h.slip) { loseHook(w, p); return; }
  if (k < 1) return;
  // Pallo on tolpan etupuolella yläkulman korkeudella: maalivahti ehtii väliin tai ei
  const keeper = w.players.find((o) => o.role === 'G' && o.team !== p.team && attackDir(o) !== attackDir(p))!, dir = Math.atan2(g, -h.side * 0.25);
  p.hook = null; p.noTouch = 0.6; p.swing = { move: 'wrist', t: 0, dir };
  w.shots[p.team]++; w.touched[p.team] = w.players.indexOf(p); w.passTarget = null; w.passPoint = null;
  Object.assign(b, { owner: null, kind: 'shot', last: p.team, curve: 0, lob: false, rim: 0, bank: 0, direct: false, fast: 1, fire: false, zone: 1, vx: -h.side * 2, vy: g * 9, vz: 0.5, shot: { team: p.team, number: p.number, counted: false, ease: misfit(p), hook: true } });
  const save = HOOK.save - (keeper.team === 'away' && !w.guest ? levelOf(w).keeper * 1.5 : 0) + 0.1 * misfit(p) - (p.star > 0 ? HOOK.star : 0);
  if (random(w) >= save) { keeper.noTouch = 0.6; return; }
  b.shot!.counted = true; countShot(w, p.team, p.number); credit(w, keeper, 'saves');
  w.event = { type: 'save', team: keeper.team, time: w.time };
  if (random(w) < 0.4) { grab(w, keeper); w.event.grip = true; return; }
  deflect(w); b.last = keeper.team; b.vx = h.side * (3 + random(w) * 3); b.vy = -g * (3 + random(w) * 3); b.vz = 1 + random(w) * 2; keeper.noTouch = 0.4;
}
/** Pallo karkaa lavalta. */
function loseHook(w: World, p: Player) {
  const side = p.hook!.side;
  p.hook = null; p.noTouch = 0.6; p.stun = 0.4;
  knock(w, p.team, Math.atan2(-attackDir(p) * (random(w) - 0.3), side * (0.4 + random(w))), 3 + random(w) * 3);
  w.ball.vz = 1.5; w.event = { type: 'bump', team: p.team === 'home' ? 'away' : 'home', time: w.time };
}

// ---------- Törmäykset ----------
type Body = { x: number; y: number; vx: number; vy: number };

function bounce(b: Body, nx: number, ny: number, restitution: number) {
  const v = b.vx * nx + b.vy * ny; // n osoittaa esteeseen päin
  if (v > 0) { b.vx -= nx * v * (1 + restitution); b.vy -= ny * v * (1 + restitution); }
}

function keepInRink(b: Body, r: number, restitution: number): boolean {
  const over = rinkDistance(b.x, b.y) + r;
  if (over <= 0) return false;
  const [nx, ny] = rinkNormal(b.x, b.y);
  b.x -= nx * over; b.y -= ny * over;
  bounce(b, nx, ny, restitution);
  return true;
}

function keepOutOfGoals(b: Body, r: number, restitution: number): boolean {
  let hit = false;
  for (const side of [-1, 1]) {
    const hw = GOAL.halfW + r, hd = GOAL.depth / 2 + r;
    const dx = b.x, dy = b.y - side * (GOAL.line + GOAL.depth / 2);
    const ox = hw - Math.abs(dx), oy = hd - Math.abs(dy);
    if (ox <= 0 || oy <= 0) continue;
    hit = true;
    if (ox < oy) { const s = Math.sign(dx) || 1; b.x += s * ox; bounce(b, -s, 0, restitution); }
    else { const s = Math.sign(dy) || 1; b.y += s * oy; bounce(b, 0, -s, restitution); }
  }
  return hit;
}

// ---------- Pelaajat ----------
function moveDeke(p: Player) {
  const d = p.deke!, { time, shift } = DEKE[d.type];
  d.t += DT;
  const k = Math.min(1, d.t / time);
  const shape = (Math.PI / 2) * Math.sin(Math.PI * k);
  const lateral = (shift / time) * shape * d.side;
  const c = Math.cos(d.dir), s = Math.sin(d.dir);
  p.vx = c * d.speed - s * lateral; p.vy = s * d.speed + c * lateral;
  const ease = k * k * (3 - 2 * k);
  p.facing = d.dir + d.side * (d.type !== 'through' ? ease * Math.PI * 2 : Math.sin(Math.PI * k) * 0.35);
  if (k >= 1) { p.deke = null; p.facing = d.dir; p.dekeWait = 0.3; p.vx = c * d.speed; p.vy = s * d.speed; }
  p.x += p.vx * DT; p.y += p.vy * DT;
  p.stride = (p.stride + 7 * DT * 2) % (Math.PI * 2);
}

function startDeke(w: World, p: Player, type: 'spin' | 'tip') {
  // Oikealta laukova pyörähtää napautuksella vastapäivään ja kärkiveivissä myötäpäivään
  const side = (type === 'spin' ? -p.hand : p.hand) as 1 | -1;
  p.deke = { type, t: 0, dir: p.facing, side, speed: Math.max(4, p.vx * Math.cos(p.facing) + p.vy * Math.sin(p.facing)) };
  p.charge = null; p.swing = null;
  p.energy = Math.max(0, p.energy - ENERGY.deke);
  // Lähellä oleva puolustaja horjahtaa yleensä harhautukseen
  w.players.forEach((q) => {
    if (q.team === p.team || q.role === 'G' || isHuman(w, q)) return;
    if (Math.hypot(q.x - p.x, q.y - p.y) < 2.6 && random(w) < 0.7) q.stun = Math.max(q.stun, POKE.beaten);
  });
}

function movePlayer(p: Player, input: { x: number; y: number; sprint: boolean }, cost = 1) { // cost = spurtin energiankulutuksen kerroin
  if (p.deke) { moveDeke(p); return; }
  if (p.block) { // liuku polven varassa
    const f = Math.exp(-7 * DT);
    p.vx *= f; p.vy *= f; p.x += p.vx * DT; p.y += p.vy * DT; p.sprinting = false;
    return;
  }
  if (p.charge?.move === 'slap') {
    // Lämäri lyödään paikaltaan: nuolet vain tähtäävät ja pelaaja kääntyy kohti maalia
    input = { x: 0, y: 0, sprint: false };
    turnTo(p, Math.atan2(attackDir(p) * GOAL.line - p.y, -p.x), TUNE.turn);
  }
  if (p.tackle) {
    p.vx = Math.cos(p.tackle.dir) * TACKLE[p.tackle.type].speed; p.vy = Math.sin(p.tackle.dir) * TACKLE[p.tackle.type].speed;
    p.facing = p.tackle.dir;
    p.x += p.vx * DT; p.y += p.vy * DT;
    p.stride = (p.stride + 0.3) % (Math.PI * 2);
    return;
  }
  const len = Math.hypot(input.x, input.y);
  const moving = len > 0.15;
  p.sprinting = moving && input.sprint && !p.charge;
  const k = moving ? Math.min(len, 1) / len : 0;
  const tired = 1 - Math.min(1, p.energy / ENERGY.fresh);
  const max = (p.sprinting ? TUNE.sprint * (p.star > 0 ? STAR.sprint : 1) * (1 - 0.32 * tired) : TUNE.run * (1 - 0.26 * tired)) * (p.charge ? MOVES[p.charge.move].slow : 1) * (p.stun > 0 ? 0.35 : 1) * (1 - MISFIT.speed * misfit(p)) * (1 + EDGE.speed * edge(p, SPEED));
  const fit = EDGE.stamina * edge(p, STAMINA); // kestävä väsyy hitaammin ja palautuu nopeammin
  const dx = input.x * k * max - p.vx, dy = input.y * k * max - p.vy;
  const d = Math.hypot(dx, dy);
  const step = (moving ? TUNE.accel : TUNE.brake) * DT;
  if (d <= step) { p.vx += dx; p.vy += dy; }
  else { p.vx += (dx / d) * step; p.vy += (dy / d) * step; }
  if (p.swing) turnTo(p, p.swing.dir, 22);
  else if (moving) turnTo(p, Math.atan2(input.y, input.x), TUNE.turn);
  p.energy = clamp(p.energy + DT * (p.sprinting ? -ENERGY.sprint * cost * (1 - fit) : moving ? -ENERGY.run * k * len * (1 - fit) : ENERGY.rest * (1 + fit)), 0, 1);
  p.x += p.vx * DT; p.y += p.vy * DT;
  p.stride = (p.stride + (Math.hypot(p.vx, p.vy) * DT * Math.PI * 2) / 3.1) % (Math.PI * 2);
}

/** Juoksulinjat kohtaavat: pallo voi pompata tietokoneen pallolliselta jollekin muulle kentällä. */
function bumpBall(w: World) {
  const b = w.ball, o = b.owner === null ? null : w.players[b.owner];
  if (w.autopilot || !w.ai || !o || o.role === 'G' || w.time < w.bumpAt) return;
  for (const p of w.players) {
    if (p.team === o.team || !padOf(w, p.team) || p.role === 'G' || p.out || p.changing || p.down > 0 || p.tackle || p.stun > 0) continue;
    const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy) || 1e-6;
    if (d > BUMP.near || ((p.vx - o.vx) * dx + (p.vy - o.vy) * dy) / d < BUMP.speed) continue;
    w.bumpAt = w.time + BUMP.wait; // yksi arpa kohtaamista kohti
    if (random(w) > levelOf(w).bump * (isHuman(w, p) ? 1 : BUMP.mate) * (o.deke || o.hook ? 0.3 : 1)) return;
    // Kenelle pallo pomppaa: lähempi todennäköisemmin, oma tai vastustaja
    const others = w.players.filter((q) => q !== p && q !== o && q.role !== 'G' && !q.out && q.down <= 0 && !q.changing);
    const weight = others.map((q) => (q.team === p.team ? levelOf(w).mate : 1) / (Math.hypot(q.x - b.x, q.y - b.y) + 2));
    let r = random(w) * weight.reduce((a, v) => a + v, 0), i = 0;
    while (i < others.length - 1 && (r -= weight[i]) > 0) i++;
    strip(w, o); p.noTouch = Math.max(p.noTouch, 0.4);
    const q = others[i], far = q ? Math.hypot(q.x - b.x, q.y - b.y) : 5, v = clamp(7 + far * 0.7, 8, 15), t = far / v;
    const dir = q ? Math.atan2(q.y + q.vy * t * 0.7 - b.y, q.x + q.vx * t * 0.7 - b.x) : random(w) * 6.28;
    knock(w, p.team, dir + (random(w) - 0.5) * 0.2, v);
    b.vz = 1.5 + random(w) * 1.8;
    w.event = { type: 'bump', team: p.team, time: w.time };
    return;
  }
}

function separate(w: World) {
  const P = w.players;
  const mobile = (p: Player) => !p.out && p.role !== 'G' && (p.team === 'home' || w.ai);
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const a = P[i], b = P[j], ma = mobile(a), mb = mobile(b);
    if (!ma && !mb) continue;
    if (a.out || b.out || a.down > 0 || b.down > 0) continue; // kaatuneen yli pääsee
    if (w.restart?.stage === 'setup' && w.restart.block.length) continue; // asettumisessa ei törmäillä
    if (a.team !== b.team && (a.deke || b.deke || a.hook || b.hook)) continue; // harhautuksella pääsee ohi
    const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || 1e-6;
    const over = TUNE.radius * 2 - d;
    if (over <= 0) continue;
    const nx = dx / d, ny = dy / d, share = ma && mb ? 0.5 : 1;
    if (ma) { a.x += nx * over * share; a.y += ny * over * share; bounce(a, -nx, -ny, 0); }
    if (mb) { b.x -= nx * over * share; b.y -= ny * over * share; bounce(b, nx, ny, 0); }
  }
}

// ---------- Syötöt ja laukaukset ----------
export const chargePower = (c: { move: Shot; t: number }) => Math.min(1, c.t / MOVES[c.move].time);
/** Mittarin vaikutus hajontaan: tarkin 3/4 kohdalla, hyvä myös 1/4 kohdalla, täytenä koko ajan huonompi. */
export function meterSpread(c: { move: Shot; t: number }): number {
  const m = MOVES[c.move], k = chargePower(c);
  if (k >= 1) return SHOT.full + (SHOT.over - SHOT.full) * Math.min(1, (c.t - m.time) / (m.limit - m.time));
  const i = SHOT.meter.findIndex(([at]) => at > k), [a, u] = SHOT.meter[i - 1], [b, v] = SHOT.meter[i];
  return u + ((v - u) * (k - a)) / (b - a);
}
/** Paikaltaan lämäri, liikkeestä ranneveto. */
const chargeMove = (p: Player): Shot => (Math.hypot(p.vx, p.vy) < SHOT.still ? 'slap' : 'wrist');
const shootCharged = (w: World, p: Player, input: { x: number; y: number }) =>
  shoot(w, p, p.charge!.move, chargePower(p.charge!), input, meterSpread(p.charge!));

/** Vaparin syötön saanut seisoo hetken vetovalmiina. Pohjaan jäänyt syöttönuoli ei liikuta häntä. */
function standing(w: World, c: Pad, input: Input): boolean {
  const r = c.ready;
  if (!r || w.ball.owner !== r.slot) return false;
  return w.time - r.at < ONETIMER.still || Math.hypot(input.x - r.hold.x, input.y - r.hold.y) < 0.2;
}

/** Suora laukaus: sivulta tulevasta syötöstä lämäri, muuten ranneveto. Hajonta kulman, vauhdin ja korkeuden mukaan. */
function directShot(w: World, p: Player, from: { vx: number; vy: number; z: number }, pass: boolean, input: { x: number; y: number }) {
  const v = Math.hypot(from.vx, from.vy), gx = -p.x, gy = attackDir(p) * GOAL.line - p.y, g = Math.hypot(gx, gy) || 1;
  const along = v > 2 ? Math.abs(from.vx * gx + from.vy * gy) / (v * g) : 1; // 0 = suoraan sivulta
  const spread = 0.55 + 0.9 * along + (v > 20 ? 0.15 : 0) + (from.z > 0.4 ? 0.2 : 0) + (w.ball.far ? SETPLAY.wild : 0); // koko kentän ilmasyötöstä vaikea osua
  // Vaparista seisovilta jaloilta: kova ja tarkka
  if (pass && !w.ball.far && w.setPlay?.team === p.team && w.setPlay.target === w.players.indexOf(p)) { w.setPlay.t = 0; shoot(w, p, 'slap', ONETIMER.power, input, ONETIMER.spread, true); return; }
  const point = pass && atPoint(w, p); // laitaan nousseelle pakille kulmasta tullut syöttö on helppo lyödä
  shoot(w, p, pass && !w.ball.far && (point || along < SHOT.side) ? 'slap' : 'wrist', 0.6, input, point ? Math.min(spread, 0.9) : spread, true);
}
const goalDir = (team: Team) => (team === 'home' ? -1 : 1);
/** Pelaajan hyökkäyssuunta. Vapaassa harjoituksessa se kääntyy, kun pallo viedään toiseen päähän. */
const attackDir = (p: Player) => goalDir(p.team) * (p.turned ? -1 : 1);

/** Syötöt lähtevät heti painalluksesta. */
/** Pelaajan syöttö eteenpäin on terävä: omalta alueelta täysi (1), muualta osittain. from = etenemisen osuus suunnasta, josta etu alkaa. */
export const CRISP = { from: 0.25, own: 3, rest: 0.6, back: 0.4, speed: 25.5, cone: 0.62, lead: [0.35, 0.7, 1], side: 0.9, steal: 0.24, cut: 0.6 };
function crispness(w: World, p: Player, dir: number, y: number): number {
  if (!padOf(w, w.roam ? 'home' : p.team)) return 0;
  if (Math.sin(dir) * attackDir(p) < CRISP.from) return CRISP.back; // sivulle ja taakse
  return y * -attackDir(p) > CRISP.own ? 1 : CRISP.rest;
}
/** Lähimmän vastustajan etäisyys syöttölinjasta. */
function laneGap(w: World, team: Team, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1e-6;
  let best = 9;
  for (const f of w.players) {
    if (f.team === team || f.role === 'G' || f.out || f.down > 0) continue;
    const t = clamp(((f.x - a.x) * dx + (f.y - a.y) * dy) / l2, 0, 1), k = t * (Math.sqrt(l2) / CRISP.speed) * 0.7; // vastustaja liikkuu syötön aikana
    best = Math.min(best, Math.hypot(f.x + f.vx * k - a.x - dx * t, f.y + f.vy * k - a.y - dy * t));
  }
  return best;
}
/** Paras kohta syöttää juoksevalle: vapain linja pelaajan edestä tai vierestä. */
function openLead(w: World, q: Player, b: { x: number; y: number }, speed: number) {
  const t = Math.hypot(q.x - b.x, q.y - b.y) / speed, a = Math.atan2(q.y - b.y, q.x - b.x);
  let best = -1e9, at = { x: q.x, y: q.y, gap: 0 };
  for (const lead of CRISP.lead) for (const s of [0, -1, 1]) {
    const x = q.x + q.vx * t * lead - Math.sin(a) * s * CRISP.side, y = q.y + q.vy * t * lead + Math.cos(a) * s * CRISP.side;
    if (rinkDistance(x, y) > -0.3) continue;
    const gap = laneGap(w, q.team, b, { x, y }), score = Math.min(gap, 1.6) - Math.abs(s) * 0.25 - Math.abs(lead - 0.7) * 0.3;
    if (score > best) { best = score; at = { x, y, gap }; }
  }
  return at;
}

type PassPlan = {
  dir: number; speed: number; rim: number; direct: boolean; // direct = suoraan omalle
  target: number | null; point: { x: number; y: number } | null; path: { x: number; y: number }[];
};

/** Syötön suunnitelma ilman satunnaisuutta. Sama lasketaan myös ruudulla näkyvää reittiä varten. */
/** Vapaalyöntipaikka: nuolen suunta luetaan siitä, koska pallo siirtyy lavassa, kun lyöjä kääntyy. */
const freeSpot = (w: World) => w.restart?.kind === 'free' ? { x: w.restart.x, y: w.restart.y } : null;

function planPass(w: World, p: Player, input: { x: number; y: number }, held: number, touch = false, free = freeSpot(w)): PassPlan {
  const low = isHuman(w, p) ? PASS.quick : PASS.low, cone = touch ? PASS.touchCone : 0;
  const b = w.ball, steer = Math.hypot(input.x, input.y) > 0.15, long = held >= PASS.tap;
  const aim = steer ? Math.atan2(input.y, input.x) : p.facing;
  const power = clamp((held - PASS.tap) / PASS.full, 0, 1);
  const mates = w.players.map((q, i) => ({ q, i })).filter(({ q }) => q !== p && !q.out && q.team === p.team && q.role !== 'G');
  const X = RINK.halfW - TUNE.ballRadius, Y = RINK.halfL - TUNE.ballRadius;
  const c = Math.cos(aim), s = Math.sin(aim), eye = free ?? b;

  // Laitaa pitkin. Maalin takana vain selvästi sivulle osoitettuna ja päätylaidan vieressä,
  // muualla pitkällä painalluksella sivulaidan suuntaan.
  const behind = Math.abs(b.y) > GOAL.line && Math.abs(c) > 0.9 && RINK.halfL - Math.abs(p.y) < PASS.nearEnd;
  const along = Math.abs(b.y) <= GOAL.line && X - Math.abs(b.x) < PASS.near && Math.abs(s) > 0.9;
  const rim = steer && (behind || (long && along));

  // Kulmapeli: sivulle osoitettu napautus kulkee päätylaitaa pitkin maalin takaa takakulmaan, josta laituri tulee vastaan
  const deepY = b.y * attackDir(p), far = !free && !long && steer && deepY > CORNER_PASS && Math.abs(c) > 0.35 && s * attackDir(p) > -0.3 ? cornerMate(w, p.team, 'far') : null;
  if (far && far !== p && Math.sign(c) === Math.sign(far.x) && Math.sign(b.x) !== Math.sign(far.x) && Math.abs(b.x) > 1.5) {
    const end = attackDir(p), dir = Math.atan2(end * Y - b.y, Math.sign(b.x) * Math.min(2.4, Math.abs(b.x) - 1) - b.x);
    const speed = PASS.around, length = Math.abs(b.x) + 18, path = tracePass(b, Math.cos(dir) * speed, Math.sin(dir) * speed, length);
    const at = path.find((k) => k.x * Math.sign(far.x) > 1.5 && k.v < TUNE.catchSpeed - 1 && Math.hypot(far.x - k.x, far.y - k.y) / 6.5 < k.t + 0.1) ?? path[path.length - 1];
    return { dir, speed, rim: length, direct: false, target: w.players.indexOf(far), point: { x: at.x, y: at.y }, path };
  }

  // Vaparista pitkäkin painallus syöttää nuolen suunnassa olevalle, vain kovempaa
  if (free || (!long && !rim)) {
    const hard = free && long ? PASS.hardMin + (PASS.hardMax - PASS.hardMin) * power : 0;
    // Napautus: suoraan omalle, jos nuolen suunnassa on joku
    let best = 1e9, pick: PassPlan | null = null;
    for (const { q, i } of mates) {
      const crisp = crispness(w, p, Math.atan2(q.y - b.y, q.x - b.x), b.y);
      if (crisp > 0) {
        // Terävä syöttö eteenpäin: lähin vapaalla linjalla oleva, kovempi vauhti ja tarkka ennakko
        const speed = Math.max(hard, low + (CRISP.speed - low) * crisp), at = openLead(w, q, b, speed), a = Math.atan2(at.y - b.y, at.x - b.x), d = Math.hypot(at.x - b.x, at.y - b.y);
        // Vaparissa nuolen suunta ratkaisee (tasatilanteessa kauempi), muuten myös etäisyys ja vapaa linja
        const off = Math.abs(angleDiff(Math.atan2(q.y - eye.y, q.x - eye.x), aim)), score = (free && steer ? off - d * 0.004 : off * 0.8 + d * 0.02 + Math.max(0, 0.9 - at.gap) * 0.5 * crisp) + (q.changing || q.down > 0 ? 0.6 : 0);
        if (off < (steer ? Math.max(cone, CRISP.cone) : PASS.wideCone) && score < best) { best = score; pick = { dir: a, speed, rim: 0, direct: true, target: i, point: null, path: [] }; }
        continue;
      }
      const t = Math.hypot(q.x - b.x, q.y - b.y) / low;
      const a = Math.atan2(q.y + q.vy * t * 0.7 - b.y, q.x + q.vx * t * 0.7 - b.x), off = Math.abs(angleDiff(free ? Math.atan2(q.y - eye.y, q.x - eye.x) : a, aim));
      const score = off + t * low * (free && steer ? -0.004 : 0.015) + (q.changing || q.down > 0 ? 0.4 : 0);
      if (off < (steer ? Math.max(cone, PASS.cone) : PASS.wideCone) && score < best) {
        best = score; pick = { dir: a, speed: low, rim: 0, direct: true, target: i, point: null, path: [] };
      }
    }
    if (pick) return pick;
  }

  let dir = aim, length = 0, speed = long ? PASS.hardMin + (PASS.hardMax - PASS.hardMin) * power : PASS.space;
  if (rim) {
    // Pallo ohjataan loivasti laitaan, jota pitkin se liukuu
    const [wx, wy] = behind ? [0, Math.sign(b.y)] : [Math.sign(b.x), 0];
    dir = Math.atan2(s * (wy ? 0 : 1) + wy * 0.45, c * (wx ? 0 : 1) + wx * 0.45);
    if (long) length = 10 + 22 * power;
    else {
      length = 7 - Math.sign(c) * b.x + (Math.PI / 2) * 3 + 17; // napautus maalin takaa: suunnilleen keskialueelle
      speed = PASS.rimEnd + length * PASS.rimFriction;
    }
  } else {
    // Kimmoke: suunta tarkentuu, jos laidan kautta löytyy oma pelaaja
    const tx = (Math.sign(c) * X - b.x) / (c || 1e-9), ty = (Math.sign(s) * Y - b.y) / (s || 1e-9), side = tx < ty;
    let best: number = PASS.bankCone;
    for (const { q } of mates) {
      if (q.changing || q.down > 0 || Math.abs(side ? s : c) < 0.3) continue; // kohtisuoraan laitaan osoitettu syöttö menee suoraan
      const wall = side ? Math.sign(c) * X : Math.sign(s) * Y;
      const from = side ? b.x : b.y, to = side ? q.x : q.y;
      const across = wall - from + (wall - to) / TUNE.boards; // laita syö osan vauhdista, joten kulma muuttuu
      const a = side ? Math.atan2(q.y - b.y, across) : Math.atan2(across, q.x - b.x);
      const off = Math.abs(angleDiff(a, aim));
      // Päätylaidan kautta ei tähdätä maalin läpi
      const cross = b.x + ((Math.sign(s) * GOAL.line - b.y) * Math.cos(a)) / (Math.sin(a) || 1e-9);
      if (!side && Math.abs(b.y) < GOAL.line && Math.abs(cross) < 1.8) continue;
      if (off < best) { best = off; dir = a; }
    }
  }
  const path = tracePass(b, Math.cos(dir) * speed, Math.sin(dir) * speed, length);
  // Vastaanottaja on se, joka ehtii ensimmäisenä pallon reitille
  let target: number | null = null, point: PassPlan['point'] = null, first = 1e9;
  for (const { q, i } of mates) {
    const slow = q.changing || q.down > 0 ? 3 : 0;
    const at = path.find((k) => k.t > 0.25 && k.v < TUNE.catchSpeed - 1 && Math.hypot(q.x - k.x, q.y - k.y) / 7 + slow < k.t + 0.15);
    if (at && at.t < first) { first = at.t; target = i; point = { x: at.x, y: at.y }; }
  }
  if (rim && !long) {
    // Napautus maalin takaa: sen puolen puolustaja laitaan vastaan, tai laituri jos puolustaja itse syöttää
    const side = Math.sign(c), end = Math.sign(b.y), roles: Role[] = side * -attackDir(p) < 0 ? ['LD', 'LW'] : ['RD', 'RW'];
    const mate = roles.map((r) => mates.find(({ q }) => q.role === r)).find((m) => m);
    if (mate) { target = mate.i; point = { x: side * 9.2, y: end * clamp(mate.q.y * end, 4, 11) }; }
  }
  if (!point) { const end = path[path.length - 1]; point = { x: end.x, y: end.y }; }
  return { dir, speed, rim: length, direct: false, target, point, path };
}

/** Ilmasyöttö: napautus omalle tai lyhyesti nuolen suuntaan, pitkä painallus vähintään puoli kenttää. */
function planLob(w: World, p: Player, input: { x: number; y: number }, held: number, rover: number | null) {
  const b = w.ball, steer = Math.hypot(input.x, input.y) > 0.15, long = held >= PASS.tap;
  const aim = steer ? Math.atan2(input.y, input.x) : p.facing, s = attackDir(p);
  const mates = w.players.map((q, i) => ({ q, i })).filter(({ q }) => q !== p && !q.out && q.team === p.team && q.role !== 'G');
  const over = !long && b.y * s > GOAL.line; // hyökkäysmaalin takaa kohotus maalin yli eteen
  let to: { x: number; y: number }, target: number | null = null, T = 0;
  const flight = (d: number) => clamp(0.62 + d * 0.036, 0.75, 1.65);
  if (over) {
    to = { x: Math.abs(input.x) > 0.35 ? Math.sign(input.x) * 1.8 : 0, y: s * (GOAL.line - 4) }; T = 1.15;
  } else if (long && rover !== null && Math.sin(aim) * s > 0.3) {
    // Puolustuspään vaparista: suoraan eteen maalin edustalle, viistoon hyökkäyspään kulmaan
    const side = Math.abs(Math.cos(aim)) > 0.35 ? Math.sign(Math.cos(aim)) : 0;
    to = side ? { x: side * SETPLAY_ROAM.cx, y: s * SETPLAY_ROAM.cy } : { x: 0, y: s * SETPLAY_ROAM.y }; target = rover;
  } else if (long) {
    // Leveyssuunnassa pysytään kentällä: puuttuva pituus otetaan kentän suunnassa
    const power = clamp((held - PASS.tap) / PASS.full, 0, 1), length = PASS.lobMin + (PASS.lobMax - PASS.lobMin) * power;
    const x = clamp(b.x + Math.cos(aim) * length, -8.2, 8.2), side = Math.abs(Math.sin(aim)) < 0.3;
    const y = side ? b.y : b.y + Math.sign(Math.sin(aim)) * Math.sqrt(Math.max(0, length * length - (x - b.x) ** 2));
    to = { x, y: clamp(y, -17.6, 17.6) };
  } else {
    let best = 1e9; to = { x: clamp(b.x + Math.cos(aim) * PASS.chip, -9, 9), y: clamp(b.y + Math.sin(aim) * PASS.chip, -18.5, 18.5) };
    for (const { q, i } of mates) {
      const d = Math.hypot(q.x - b.x, q.y - b.y), t = flight(d) * 0.7, x = q.x + q.vx * t, y = q.y + q.vy * t;
      const off = Math.abs(angleDiff(Math.atan2(y - b.y, x - b.x), aim));
      const score = off + d * 0.015 + (q.changing || q.down > 0 ? 0.4 : 0);
      if (d < PASS.lobMin && off < (steer ? PASS.cone : PASS.wideCone) && score < best) { best = score; target = i; to = { x: clamp(x, -9.3, 9.3), y: clamp(y, -19, 19) }; }
    }
  }
  if (!over) T = flight(Math.hypot(to.x - b.x, to.y - b.y));
  if (target === null) {
    let best = 1e9;
    for (const { q, i } of mates) {
      const d = Math.hypot(q.x - to.x, q.y - to.y) + (q.changing || q.down > 0 ? 8 : 0);
      if (d < best) { best = d; target = i; }
    }
  }
  const path = Array.from({ length: 25 }, (_, n) => {
    const t = (n / 24) * T;
    return { x: b.x + ((to.x - b.x) * n) / 24, y: b.y + ((to.y - b.y) * n) / 24, z: (TUNE.gravity * t * (T - t)) / 2 };
  });
  return { to, T, target, over, path };
}

/** Pallon reitti maata pitkin samoilla säännöillä kuin pelissä, enintään yksi kimmoke. */
function tracePass(from: { x: number; y: number }, vx: number, vy: number, rim: number) {
  const b = { x: from.x, y: from.y, vx, vy }, path: { x: number; y: number; t: number; v: number }[] = [];
  let bounces = 0;
  for (let n = 1; n <= 132; n++) {
    const f = Math.exp(-(rim > 0 ? PASS.rimFriction : TUNE.ballFriction) * DT);
    b.vx *= f; b.vy *= f; b.x += b.vx * DT; b.y += b.vy * DT;
    const v = Math.hypot(b.vx, b.vy);
    if (keepOutOfGoals(b, TUNE.ballRadius, 0.35)) break;
    if (rim > 0) {
      rim -= v * DT;
      if (keepInRink(b, TUNE.ballRadius, 0)) { const k = v / (Math.hypot(b.vx, b.vy) || 1); b.vx *= k; b.vy *= k; }
    } else if (keepInRink(b, TUNE.ballRadius, TUNE.boards) && ++bounces > 1) break;
    if (n % 3 === 0) path.push({ x: b.x, y: b.y, t: n * DT, v });
  }
  if (!path.length) path.push({ x: b.x, y: b.y, t: DT, v: 0 });
  return path;
}

/** Ruudulla näytettävä syöttö: vastaanottaja ja pitkän painalluksen reitti. */
export function passPreview(w: World, input: { x: number; y: number }, team: Team = 'home') {
  const c = padOf(w, team);
  if (!c) return null;
  const me = w.players[c.controlled];
  if (keeperHolds(w, team)) {
    const k = w.players[w.ball.owner!], g = k.throw, h = c.hold, plan = planThrow(w, k, g ? g.aim : h ? h.aim : input, g ? g.held : h?.t ?? 0, g?.kind);
    return { target: plan.target, path: h || g ? plan.path : [], air: plan.kind === 'over' };
  }
  if (w.ball.owner !== c.controlled || me.charge) return null;
  const h = c.hold;
  if (h?.move === 'passHigh') { const plan = planLob(w, me, h.aim, h.t, w.restart?.rover ?? null); return { target: plan.target, path: plan.path, air: true }; }
  const plan = planPass(w, me, h ? h.aim : input, h?.t ?? 0);
  if (!h) return { target: plan.target, path: [], air: false }; // reitti näkyy vasta, kun nappi on pohjassa
  const mate = plan.direct ? w.players[plan.target!] : null, from = { x: w.ball.x, y: w.ball.y };
  return { target: plan.target, path: [from, ...(mate ? [{ x: mate.x, y: mate.y }] : plan.path)].map((q) => ({ x: q.x, y: q.y, z: 0 })), air: false };
}

function pass(w: World, p: Player, move: 'passLow' | 'passHigh', input: { x: number; y: number }, held = 0, touch = false) {
  const b = w.ball, steer = Math.hypot(input.x, input.y) > 0.15;
  const aim = steer ? Math.atan2(input.y, input.x) : p.facing;
  p.charge = null; p.deke = null; p.noTouch = 0.35;
  b.owner = null; b.curve = 0; b.rim = 0; b.bank = 0; b.crisp = 0; b.far = false; b.last = p.team; b.kind = 'pass'; b.z = Math.max(0.08, b.z); b.vz = 0;
  const free = freeSpot(w), rover = w.restart?.rover ?? null, block = w.restart?.block ?? [], wall = w.restart?.wall ?? [];
  b.direct = w.restart !== null; w.restart = null; // sisäänlyönnistä ei voi tehdä suoraan maalia
  const skill = edge(p, PASSING), tired = tiredness(p) * (1 - EDGE.pass * skill); // hyvä syöttäjä pysyy tarkkana väsyneenäkin
  const c = seat(w, p.team);
  if (c) c.volley = null;
  w.passTarget = null; w.passPoint = null; w.passInput = { x: input.x, y: input.y };
  const mates = w.players.map((q, i) => ({ q, i })).filter(({ q }) => q !== p && !q.out && q.team === p.team && q.role !== 'G');

  let dir = aim;
  if (move === 'passLow') {
    const plan = planPass(w, p, input, held, touch, free);
    b.crisp = plan.rim ? 0 : crispness(w, p, plan.dir, b.y);
    dir = plan.dir + (random(w) - 0.5) * (0.5 * tired + EDGE.noise * Math.max(0, -skill)) * (1 - 0.7 * b.crisp); // väsynyt syöttää epätarkemmin
    b.rim = plan.rim ? Math.max(3, plan.rim + (random(w) - 0.5) * 2 * PASS.rimSpread) : 0;
    b.bank = plan.direct ? 0 : 1;
    if (random(w) < OVER.tiredPass * tired * (1 - 0.7 * b.crisp)) b.vz = 4.5 + random(w) * 2; // ja pallo voi pompata lavasta
    const pace = plan.speed * (1 + EDGE.passSpeed * skill);
    b.vx = Math.cos(dir) * pace; b.vy = Math.sin(dir) * pace;
    w.passTarget = plan.target; w.passPoint = plan.point;
  } else {
    const plan = planLob(w, p, input, held, rover), to = { ...plan.to }, long = held >= PASS.tap;
    // Pitkä pallo karkaa joskus reilusti yli, väsyneeltä useammin
    if (long && random(w) < OVER.lob + OVER.tiredLob * tired) { to.x = b.x + (to.x - b.x) * 1.7; to.y = b.y + (to.y - b.y) * 1.7; }
    const vary = plan.over ? 0.25 : (long ? PASS.lobSpread : PASS.chipSpread) * (1 + tired) * (1 - EDGE.pass * skill);
    to.x += (random(w) - 0.5) * vary; to.y += (random(w) - 0.5) * vary;
    dir = Math.atan2(to.y - b.y, to.x - b.x);
    b.vx = (to.x - b.x) / plan.T; b.vy = (to.y - b.y) / plan.T; b.vz = (TUNE.gravity * plan.T) / 2;
    b.lob = true; b.far = plan.target === rover; w.passTarget = plan.target; w.passPoint = plan.to;
  }
  if (w.passTarget === null && w.passPoint) {
    // Lähin oma pelaaja lähtee juoksemaan pallon tulopaikkaan
    let best = 1e9;
    for (const { q, i } of mates) {
      const d = Math.hypot(q.x - w.passPoint.x, q.y - w.passPoint.y) + (q.changing || q.down > 0 ? 8 : 0);
      if (d < best) { best = d; w.passTarget = i; }
    }
  }
  if (block.length && rover === null && w.passTarget !== null) leaveWall(w, p.team, w.passTarget, wall.length ? wall : block.slice(0, 2), wall, move === 'passLow');
  if (w.passTarget !== null && c) c.controlled = w.passTarget;
  p.swing = { move, t: 0, dir };
}

function shoot(w: World, p: Player, move: Shot, power: number, input: { x: number; y: number }, spread: number, direct = false) {
  const m = MOVES[move], b = w.ball;
  const speed = (m.min + (m.max - m.min) * power) * (1 - MISFIT.power * misfit(p)) * (1 + EDGE.power * edge(p, POWER));
  const aim = Math.hypot(input.x, input.y) > 0.15 ? Math.atan2(input.y, input.x) : p.facing;
  const gy = attackDir(p) * GOAL.line;
  const toGoal = Math.atan2(gy - b.y, -b.x);
  p.charge = null; p.deke = null; p.noTouch = 0.35; b.rim = 0; w.passTarget = null; w.passPoint = null; w.restart = null; b.direct = false;
  const c = seat(w, p.team);
  if (c) c.volley = null;
  b.shot = { team: p.team, number: p.number, counted: false, ease: misfit(p) }; // ease = maalivahdille helpompi
  w.shots[p.team]++; w.touched[p.team] = w.players.indexOf(p);
  b.zone = (b.y * attackDir(p) + RINK.halfL) / (2 * RINK.halfL); // 0 = oma pääty, 1 = vastustajan pääty
  b.owner = null; b.curve = 0; b.lob = false; b.last = p.team; b.kind = 'shot'; b.z = clamp(b.z, 0.08, 1.1);
  // Kaukaa ja terävästä kulmasta on vaikeampi osua
  const place = 1 + Math.max(0, Math.hypot(gy - b.y, b.x) - 9) * 0.04 + Math.max(0, Math.atan2(Math.abs(b.x), Math.abs(gy - b.y)) - 0.8) * 0.6;
  const err = () => (random(w) + random(w) - 1) * m.error * spread * place * (1 + m.tired * tiredness(p)) * (1 + MISFIT.aim * misfit(p)) * (1 - EDGE.aim * edge(p, AIM)) * (p.team === 'away' ? levelOf(w).aim : 1) * (p.star > 0 ? STAR.aim : 1);
  // Noin neljäsosan mittarilla veto menee alas: alakulmaan, jalkojen välistä tai kolmasosan korkeudelle
  const third = GOAL.height / 3, low = !direct && power < SHOT.low;
  const height = low ? (random(w) < 0.65 ? 0.08 : third) : direct ? 0.1 + random(w) * 1.1 : 0.1 + power;
  let dir = aim, dist = 9;
  const tz = height + err() * (low ? 0.6 : 1.6);
  // Maaliin päin laukaistessa sivuohjaus valitsee kulman. Suoraan syötöstä tähdätään aina maaliin.
  if (direct || Math.abs(angleDiff(aim, toGoal)) < 2.6) {
    let tx = clamp(input.x, -1, 1) * 0.85 + err() * 2.1;
    const deep = -b.y * attackDir(p); // metriä keskiviivasta oman maalin suuntaan
    if (deep > 0 && random(w) < (WILD.mid + (WILD.far - WILD.mid) * Math.min(1, deep / WILD.deep)) * (rulesOf(w) === 'easy' && isHuman(w, p) ? WILD.easy : 1) * (p.star > 0 ? STAR.wild : 1))
      tx = (tx + (random(w) - 0.5) * 0.8 < 0 ? -1 : 1) * (GOAL.halfW + 0.8 + random(w) * 1.6); // tolpan ohi sille puolelle, jonne tähdättiin
    dir = Math.atan2(gy - b.y, tx - b.x);
    dist = Math.hypot(gy - b.y, tx - b.x);
  }
  // Arpa luetaan siemenestä sitä kuluttamatta: alkuperäisillä vedoilla peli pysyy ennallaan
  b.fast = w.shotSpeed; b.fire = p.star > 0 ? speed >= STAR.fire && (w.seed % 1000) / 1000 < STAR.chance : b.fast > 1 && speed >= QUICK.fire && (w.seed % 1000) / 1000 < QUICK.chance;
  const T = dist / speed;
  b.vx = Math.cos(dir) * speed; b.vy = Math.sin(dir) * speed;
  b.vz = clamp((Math.max(0.05, tz) - b.z + (TUNE.gravity * T * T) / 2) / T, -5, 7);
  // Kiertolaukaus: ranneveto sivuttaisjuoksusta kaartuu kohti kulmaa
  const run = Math.hypot(p.vx, p.vy), across = -p.vx * Math.sin(dir) + p.vy * Math.cos(dir);
  if (!direct && move === 'wrist' && run > 3 && Math.abs(across) > run * 0.6) {
    b.curve = -Math.sign(across) * 11;
    const lead = (-b.curve * T) / 2;
    b.vx += -Math.sin(dir) * lead; b.vy += Math.cos(dir) * lead;
  }
  if (direct) {
    // Maalivahti ehtii joskus ennakoida suoran laukauksen
    const k = w.players.find((q) => q.role === 'G' && q.team !== p.team && attackDir(q) !== attackDir(p))!;
    if (random(w) < KEEPER.anticipate) k.react = KEEPER.reaction;
  }
  p.swing = { move, t: 0, dir };
}

function control(w: World, team: Team, input: Input) {
  const c = padOf(w, team)!;
  if (input.change && !c.prev.change) askChange(w, team);
  if (w.players[c.controlled].down > 0 || w.players[c.controlled].out) switchPlayer(w, w.players[c.controlled]);
  // Vaihtoon juokseva kulkee itse: ohjaus siirtyy ensimmäiselle kentällä jatkavalle
  if (w.players[c.controlled].changing && w.ball.owner !== c.controlled && w.passTarget !== c.controlled
    && w.players.some((p) => p.team === team && p.role !== 'G' && !p.changing)) switchPlayer(w, w.players[c.controlled]);
  const me = w.players[c.controlled], owns = w.ball.owner === c.controlled;
  const pressed = (m: Button) => !!input[m] && !c.prev[m];
  const incoming = w.passTarget === c.controlled && w.ball.owner === null;
  if (w.restart) { controlRestart(w, c, me, input); return; }
  if (keeperHolds(w, team)) { controlKeeper(w, c, input); return; }
  if (me.hook) { c.prev = { ...input }; return; } // temppu viedään loppuun
  if (!owns) { me.charge = null; c.hold = null; c.spin = null; c.twice = null; } else { c.guard = null; c.kneel = null; }
  const won = c.tackleTap;
  if (won && (won.got === null ? w.time - won.at > TACKLE_LOCK.chase : !owns)) c.tackleTap = null;
  else if (won && owns && won.got === null) { won.got = w.time; won.until = w.time + TACKLE_LOCK.first; }
  const ownHalf = me.y * attackDir(me) < 0;
  if (c.ready && (!owns || c.ready.slot !== c.controlled || w.time - c.ready.at > ONETIMER.window)) c.ready = null;
  if (owns) {
    c.volley = null;
    if (c.ready && pressed('shoot')) {
      const from = c.ready.from; c.ready = null;
      directShot(w, me, from, true, input); c.prev = { ...input }; return;
    }
    if (c.ready && (pressed('passLow') || pressed('passHigh') || (input.deke && !c.prev.deke))) c.ready = null;
    if (c.twice) {
      const { t, until } = c.twice, back = behindNet(me);
      if (back && pressed('shoot')) { c.twice = null; startHook(w, me, input); c.prev = { ...input }; return; }
      if (pressed('passLow') || pressed('passHigh') || (input.deke && !c.prev.deke)) c.twice = null;
      else if (!back || w.time > until) { c.twice = null; me.charge = { move: 'wrist', t }; shootCharged(w, me, input); c.prev = { ...input }; return; } // toista painallusta ei tullut
    }
    if (holdPass(w, c, me, input)) { c.prev = { ...input }; return; }
    // Ladattu veto perutaan syöttämällä tai harhauttamalla
    const feint = me.charge !== null && !!input.deke && !c.prev.deke;
    if (feint || (me.charge && (pressed('passLow') || pressed('passHigh')))) me.charge = null;
    if (!me.charge && !me.swing && !feint) {
      const move = pressed('passLow') ? 'passLow' : pressed('passHigh') ? 'passHigh' : null;
      if (move) c.hold = { move, t: 0, aim: { x: input.x, y: input.y } };
      else if (pressed('shoot') && ownHalf && c.tackleTap?.got != null && w.time < c.tackleTap.until)
        c.tackleTap.until = Math.max(c.tackleTap.until, Math.min(w.time + TACKLE_LOCK.tap, c.tackleTap.got + TACKLE_LOCK.max));
      else if (pressed('shoot')) { me.charge = { move: chargeMove(me), t: 0 }; me.deke = null; c.hold = null; }
    }
    // Harhautus katkaisee myös laukauksen latauksen, eli käy laukausharhautuksesta
    // Napautus on spin-o-rama, pohjassa pitäen kärkiveivi
    // Riistoa naputtaneen painallukset eivät heti riiston jälkeen aloita harhautusta
    const tap = c.stealTap, locked = tap !== null && w.time < tap.until;
    if (input.deke && !c.prev.deke) {
      if (locked && !feint) tap.until = Math.max(tap.until, Math.min(w.time + STEAL_LOCK.tap, tap.at + STEAL_LOCK.max));
      else if (!me.deke && me.dekeWait <= 0) c.spin = 0;
    }
    if (c.spin !== null && w.ball.owner === c.controlled) {
      const long = (c.spin += DT) >= PASS.tap;
      if (long || !input.deke) { startDeke(w, me, long ? 'tip' : 'spin'); c.spin = null; c.hold = null; }
    }
  } else {
    // Vastustajalla on pallo tai sen syöttö on matkalla: S on riisto, ei laukaus
    const foeBall = w.ball.owner !== null ? w.players[w.ball.owner].team !== me.team : w.ball.kind === 'pass' && w.ball.last !== me.team;
    // Palloton: napin painallus muistetaan ja tehdään heti kosketuksesta
    if (c.volley && !input[c.volley.move] && (c.volley.t -= DT) <= 0) c.volley = null;
    for (const move of ['passHigh', 'passLow', 'shoot'] as Button[])
      if (pressed(move) && (incoming || (!foeBall && move === 'shoot' && !(ownHalf && c.tackleTap)))) // irronneeseen palloon ei myöskään jää laukausta odottamaan
        c.volley = { move, t: incoming ? 1.8 : 0.35, aim: { x: 0, y: 0 } };
    // Suunnan voi antaa ennen palloa: viimeisin nuoli jää voimaan
    if (c.volley && Math.hypot(input.x, input.y) > 0.15) c.volley.aim = { x: input.x, y: input.y };
    if (!incoming) controlGuard(w, c, input);
    if (input.deke && !c.prev.deke && !incoming) c.stealTap = { at: w.time, until: w.time + STEAL_LOCK.first };
    if (foeBall && pressed('shoot')) { c.tackleTap = { at: w.time, got: null, until: 0 }; if (c.volley?.move === 'shoot') c.volley = null; startTackle(w, me, 'hard'); }
    else if (input.sprint) sprintTackle(w, me);
    controlBlock(w, c, me, input, foeBall);
  }
  if (me.charge) {
    // Liian pitkään pohjassa: veto lähtee itsestään
    if (input.shoot && me.charge.t < MOVES[me.charge.move].limit) me.charge.t += DT;
    else if (me.charge.t < HOOK.tap && behindNet(me)) { c.twice = { until: w.time + HOOK.gap, t: me.charge.t }; me.charge = null; }
    else shootCharged(w, me, input);
  }
  c.prev = { ...input };
}

/** A tai Q pohjassa: painallus kerää voimaa ja syöttö lähtee, kun nappi nousee. */
function holdPass(w: World, c: Pad, me: Player, input: Input): boolean {
  const h = c.hold;
  if (!h) return false;
  // Nuoli saa nousta samalla hetkellä kuin nappi: viimeisin suunta jää voimaan
  if (Math.hypot(input.x, input.y) > 0.15) h.aim = { x: input.x, y: input.y };
  if (input[h.move]) { h.t += DT; return false; }
  c.hold = null;
  pass(w, me, h.move, h.aim, h.t);
  return true;
}

/** A pallottomana: heti parempaan pelaajaan, napautus seuraavaan, pohjassa pitäen vartiointi. */
function controlGuard(w: World, c: Pad, input: Input) {
  const me = w.players[c.controlled];
  if (input.passLow && !c.prev.passLow) {
    const next = nextPlayer(w, me), better = next !== null && defenderScore(w, me) > defenderScore(w, w.players[next]) + 1.5;
    if (better) { switchPlayer(w, me); c.switched += SWITCH.manual; }
    c.guard = { t: 0, done: better };
  } else if (c.guard) {
    if (input.passLow) c.guard.t += DT;
    else {
      if (c.guard.t < PASS.tap && !c.guard.done) { switchPlayer(w, me); c.switched += SWITCH.manual; } // oma valinta pitää hetken
      c.guard = null;
    }
  }
}

/** Vaihda itsestään, jos joku muu on selvästi paremmin pallollisen, syötön tai irtopallon luona. */
function autoSwitch(w: World, c: Pad) {
  const b = w.ball, o = b.owner === null ? null : w.players[b.owner], me = w.players[c.controlled];
  if (!w.ai || w.passTarget === c.controlled || w.time - c.switched < SWITCH.wait) return;
  if (CHASE.on && stray(w)) return; // irtopallon hakee lähin itse, ja ohjaus siirtyy, kun hän saa pallon
  if (o ? o.team === me.team || o.role === 'G' : b.kind === 'pass' && b.last === me.team) return;
  if (me.tackle || me.swing || me.block || me.cut > 0) return; // kesken olevaa riistoa ei keskeytetä
  const at = threatPoint(w, me.team), far = Math.hypot(me.x - at.x, me.y - at.y);
  if (far < (c.guard && c.guard.t >= PASS.tap ? SWITCH.guardFar : SWITCH.far)) return;
  const next = nextPlayer(w, me);
  if (next !== null && defenderScore(w, w.players[next]) < defenderScore(w, me) - SWITCH.gain) switchPlayer(w, me);
}

/** Kohta, johon pitää ehtiä: pallollinen, vastustajan syötön vastaanottaja tai vapaa pallo hetken päästä. */
function threatPoint(w: World, team: Team): { x: number; y: number } {
  const b = w.ball;
  if (b.owner !== null) return w.players[b.owner];
  if (b.last !== team && b.kind === 'pass' && w.passTarget !== null) return w.players[w.passTarget];
  return { x: clamp(b.x + b.vx * 0.3, -9.5, 9.5), y: clamp(b.y + b.vy * 0.3, -19.5, 19.5) };
}

/** Spurtti päin pallollista on olkapäätaklaus. Suoraan selkään ei taklata itsestään, koska siitä tulisi rike. */
function sprintTackle(w: World, p: Player) {
  const at = onBall(w), o = at === null ? null : w.players[at];
  if (!o || o.team === p.team || o.role === 'G' || p.swing || p.cut > 0) return;
  const dx = o.x - p.x, dy = o.y - p.y, v = Math.hypot(p.vx, p.vy);
  if (Math.hypot(dx, dy) > SHOULDER.near || v < SHOULDER.speed || sideOf(o, p) > SHOULDER.back) return;
  if (Math.abs(angleDiff(Math.atan2(dy, dx), Math.atan2(p.vy, p.vx))) < SHOULDER.cone) startTackle(w, p, 'shoulder');
}

/** Pelaaja on pallon ja oman maalin välissä niin, että voisi blokata vedon. */
function inLane(w: World, p: Player): boolean {
  const b = w.ball, dx = -b.x, dy = -attackDir(p) * GOAL.line - b.y, l = Math.hypot(dx, dy) || 1e-6;
  const along = ((p.x - b.x) * dx + (p.y - b.y) * dy) / l, off = Math.abs((p.x - b.x) * dy - (p.y - b.y) * dx) / l;
  return along > 0 && along < Math.min(l, SWAP.range) && off < SWAP.lane;
}
/** S vaihtaa pelaajaa: joku muu on selvästi lähempänä palloa ja paremmalla paikalla, eikä ohjattava ylety palloon tai ole blokkaamassa. */
function swapFor(w: World, c: Pad, me: Player): boolean {
  const b = w.ball, o = b.owner === null ? null : w.players[b.owner];
  if (!SWAP.on || !w.ai || (o ? o.team === me.team || o.role === 'G' : b.kind === 'pass' && b.last === me.team)) return false;
  if (me.tackle || me.block || me.cut > 0 || Math.hypot(b.x - me.x, b.y - me.y) <= levelOf(w).reach || inLane(w, me)) return false;
  if (!o && b.kind === 'pass') { // syöttö tulossa läheltä ohi: S on katko
    const v2 = b.vx * b.vx + b.vy * b.vy || 1e-6, t = clamp(((me.x - b.x) * b.vx + (me.y - b.y) * b.vy) / v2, 0, POKE.cutTime + 0.1);
    if (Math.hypot(b.x + b.vx * t - me.x, b.y + b.vy * t - me.y) < POKE.cutReach) return false;
  }
  const i = nextPlayer(w, me), at = threatPoint(w, me.team), to = (p: Player) => Math.hypot(p.x - at.x, p.y - at.y);
  return i !== null && to(w.players[i]) < to(me) - SWAP.gain && defenderScore(w, w.players[i]) < defenderScore(w, me);
}

/** S pallottomana: ensin vaihto parempaan pelaajaan, lähellä riisto, syötön aikana katko, laukauksen tiellä tai pohjassa pitäen polviasento. */
function controlBlock(w: World, c: Pad, me: Player, input: Input, foeBall: boolean) {
  const b = w.ball, o = b.owner === null ? null : w.players[b.owner];
  const shot = b.owner === null && b.kind === 'shot' && b.last !== me.team;
  const far = Math.hypot(b.x - me.x, b.y - me.y) > levelOf(w).reach, shooter = foeBall && o !== null && o.role !== 'G';
  if (!input.deke) { c.kneel = null; return; }
  if (!c.prev.deke) {
    c.kneel = 0;
    if (!shot && swapFor(w, c, me)) { switchPlayer(w, me); c.switched += SWITCH.manual; c.kneel = null; return; }
    if (shot || (shooter && o.charge && far)) startBlock(w, me, true);
    else if (foeBall) poke(w, me, levelOf(w).steal);
  } else if (c.kneel !== null && (c.kneel += DT) > BLOCK.hold && far && (shot || shooter)) startBlock(w, me, true);
}

function startBlock(w: World, p: Player, hold: boolean) {
  if (w.restart || p.block || p.tackle || p.stun > 0 || p.down > 0) return;
  p.block = { t: 0, hold }; p.swing = null; p.cut = 0;
  p.facing = Math.atan2(w.ball.y - p.y, w.ball.x - p.x);
  const c = seat(w, p.team);
  if (hold && c) c.kneel = null; // uusi polviasento vaatii uuden painalluksen
}

/**
 * Ketkä saavat nyt vaihtaa. Vapaalyönnissä koko kentällinen (all). Hyökkäysalueella puolustaja kerrallaan ja
 * hyökkääjä kerrallaan, kun pallo on puolustajalla. Oman maalin takana puolustajan pallo päästää kaikki hyökkääjät.
 */
function changeGroup(w: World, team: Team): { slots: number[]; all: boolean } | null {
  const b = w.ball, r = w.restart, first = team === 'home' ? 0 : 6;
  if (w.draw || w.goalTimer > 0) return null;
  if (r?.kind === 'free') return { slots: SKATERS, all: true };
  const at = b.owner ?? (r && r.team === team ? r.taker : null), holder = at === null ? null : w.players[at];
  if (holder ? holder.team !== team : b.kind !== 'pass' || b.last !== team) return null;
  const y = b.y * goalDir(team), back = holder !== null && isBack(ROLES.indexOf(holder.role));
  if (back && y < -GOAL.line) return { slots: [0, 1, 2], all: true };
  const slots = [...(y > AUTO.zone ? [3, 4] : []), ...(back ? [0, 1, 2] : [])].filter((i) => first + i !== at);
  return slots.length ? { slots, all: false } : null;
}
const changingNow = (w: World, team: Team) => w.players.some((p) => p.team === team && p.changing);

/** Vaihtonappi: vapaalyönnissä koko kentällinen, muuten yksi kerrallaan. Tilanteeseen sopivista väsynein, muulloin koko kentällisen väsynein. */
function askChange(w: World, team: Team) {
  if (w.roam) return;
  const g = changeGroup(w, team), first = team === 'home' ? 0 : 6;
  if (g?.all) { if (g.slots.length === 5 || !changingNow(w, team)) callChange(w, team, g.slots); return; }
  if (changingNow(w, team)) return;
  callChange(w, team, g?.slots ?? SKATERS.filter((i) => first + i !== w.ball.owner), Infinity, -Infinity, 1);
}

/** Joukkue ei väsy: oma Helpolla tasolla, vastustaja vain säännön fresh mukaan. */
const tireless = (w: World, team: Team) => !w.autopilot && !w.guest && (team === 'home' ? levelOf(w).energy === 0 : w.rules.fresh === true);
/** Vaihtaako joukkue ketjuja peliajan mukaan? */
const byLines = (w: World, team: Team) => w.ai && !w.drill && !w.roam && !w.solo && tireless(w, team) && (team === 'away' || w.autoLines);
/** Pelikatko: vuoron vaihto, jos sen aika on, ja väärän ketjun pelaajat vaihtoon. keep = pelaaja, joka jää kentälle (sisäänlyöjä). */
function lineBreak(w: World, team: Team, rest = false, keep = -1) {
  const s = w.lines[team], from = team === 'home' ? 0 : 6;
  if (!s || !byLines(w, team)) return;
  const ahead = s.own > s.all * LINES.share;
  if (s.second ? !ahead : ahead && (rest || s.since >= LINES.stint * w.rules.minutes + LINES.extra)) { s.second = !s.second; s.since = 0; }
  for (const i of SKATERS) {
    const p = w.players[from + i];
    if (p.out || p.changing || from + i === keep || s.first.includes(p.number) !== s.second) continue;
    const q = w.bench[team].find((k) => k.place === i && !k.hurt && s.first.includes(k.number) !== s.second);
    if (q) { p.changing = true; p.next = q.number; }
  }
}
/** Ketjujen peliaika, ja vaihto sisäänlyönnissä ja vaparissa. Vaarallisessa paikassa pelataan ensin tilanne. */
function stepLines(w: World, team: Team) {
  if (!byLines(w, team)) return;
  const from = team === 'home' ? 0 : 6, s = (w.lines[team] ??= { first: w.players.slice(from, from + 5).map((p) => p.number), second: false, since: 0, own: 0, all: 0 }), r = w.restart;
  if (w.draw || w.goalTimer > 0) return;
  if (!r) { s.since += DT; s.all += DT; s.own += (DT * SKATERS.filter((i) => s.first.includes(w.players[from + i].number)).length) / 5; return; }
  const y = -r.y * goalDir(team); // oma pää on positiivinen
  if (r.stage === 'setup' && r.injured === null && r.t <= DT * 1.5 && (r.team === team ? y > LINES.top && y < LINES.low : y < LINES.foe)) lineBreak(w, team, false, r.taker);
}

/** Itsestään tapahtuvat vaihdot samoilla säännöillä, kun joku on väsynyt. */
function autoChanges(w: World, team: Team) {
  const first = team === 'home' ? 0 : 6, line = w.players.slice(first, first + 5), g = changeGroup(w, team), o = w.ball.owner;
  if (w.draw || w.restart || (o !== null && w.players[o].team !== team) || w.ball.y * goalDir(team) < AUTO.zone) w.pair[team] = false;
  if (!g || (w.restart && w.restart.stage !== 'setup')) return;
  if (g.all) {
    if (g.slots.length < 5 && line.some((p, i) => p.changing && isBack(i))) return;
    if (g.slots.some((i) => !line[i].out && line[i].energy < AUTO.tired)) callChange(w, team, g.slots, AUTO.rest, AUTO.gain);
    return;
  }
  if (changingNow(w, team)) return;
  // Pallo pysyi puolustajan vaihdon jälkeen omilla: toinenkin puolustaja vaihtaa
  if (w.pair[team] && callChange(w, team, g.slots.filter(isBack), AUTO.rest, AUTO.gain, 1)) return;
  if (callChange(w, team, g.slots, AUTO.tired, AUTO.gain, 1) && line.some((p, i) => p.changing && isBack(i))) w.pair[team] = true;
}

/** Punaisella oleva lähtee vaihtoon heti, kun hänellä ei ole palloa. Enintään kaksi kerralla eikä molempia puolustajia yhtä aikaa. */
function forceChanges(w: World, team: Team) {
  if (w.draw || w.goalTimer > 0 || (w.restart && w.restart.stage !== 'setup')) return;
  const first = team === 'home' ? 0 : 6, line = w.players.slice(first, first + 5);
  for (const i of [...SKATERS].sort((a, b) => line[a].energy - line[b].energy)) {
    const p = line[i], gone = line.filter((q) => q.changing);
    if (p.energy >= AUTO.red || gone.length >= AUTO.most) break;
    if (p.out || p.changing || w.ball.owner === first + i || w.restart?.taker === first + i || (isBack(i) && line[7 - i]?.changing)) continue;
    const q = substitute(w, team, i, new Set(gone.map((g) => g.next!)));
    if (!q || q.energy < Math.max(AUTO.red, p.energy + AUTO.gain)) continue; // koko penkki uupunut: vaihto ei auttaisi
    p.changing = true; p.next = q.number;
  }
  // Tuuraaja väistyy, kun paikan oma pelaaja on levännyt. Pallo omilla, yksi kerrallaan.
  const o = w.ball.owner;
  if (o === null || w.players[o].team !== team || line.some((q) => q.changing)) return;
  for (const i of SKATERS) {
    const p = line[i], q = w.bench[team].find((k) => k.place === i && !k.hurt && k.energy >= AUTO.back);
    if (q && !p.out && p.place !== i && o !== first + i && w.restart?.taker !== first + i) { p.changing = true; p.next = q.number; return; }
  }
}

function stepBench(w: World) {
  for (const team of ['home', 'away'] as Team[]) for (const p of w.bench[team]) p.energy = Math.min(1, p.energy + ENERGY.bench * (1 + EDGE.stamina * edge(p, STAMINA)) * DT);
  if (w.ai) for (const team of ['away', 'home'] as Team[]) if (padOf(w, team)?.autoLines ?? true) autoChanges(w, team);
  for (const team of ['home', 'away'] as Team[]) stepLines(w, team);
  if (w.ai) for (const team of ['away', 'home'] as Team[]) forceChanges(w, team);
  w.players.forEach((p, i) => {
    const door = p.team === 'home' ? BENCH_DOOR.y : -BENCH_DOOR.y;
    if (p.changing && p.down <= 0 && w.ball.owner !== i && Math.hypot(p.x - BENCH_DOOR.x, p.y - door) < 1.3) swapWithBench(w, i);
  });
}

const tiredness = (p: Player) => 1 - Math.min(1, p.energy / ENERGY.fresh);
const nearBoards = (p: Player) => rinkDistance(p.x, p.y) > -1.4;
/** Kulma pallollisen katseen ja puolustajan suunnan välillä: 0 = edessä, PI = takana. */
const sideOf = (o: Player, p: Player) => Math.abs(angleDiff(Math.atan2(p.y - o.y, p.x - o.x), o.facing));

/** S: riisto lavasta, tai syötönkatko kun pallollinen ei ole lähellä. */
function poke(w: World, p: Player, chance: number) {
  if (w.restart || p.pokeWait > 0 || p.stun > 0 || p.down > 0 || p.tackle || p.block) return;
  const b = w.ball, o = b.owner === null ? null : w.players[b.owner];
  if (o && (o.team === p.team || o.role === 'G')) return;
  const toBall = Math.atan2(b.y - p.y, b.x - p.x), d = Math.hypot(b.x - p.x, b.y - p.y);
  p.pokeWait = POKE.wait;
  p.swing = { move: 'poke', t: 0, dir: toBall };
  if (!o || d > 3) { p.cut = POKE.cutTime; return; }
  if (o.deke) chance *= 0.2;
  if (o.hook) chance *= 0.5;
  if (o.charge?.move === 'slap') chance *= 1.35;
  const behind = sideOf(o, p) > 2, mine = isHuman(w, p), lv = levelOf(w); // takaa pallo on vartalon suojassa
  if (behind) chance *= mine ? POKE.behind + (1 - POKE.behind) * 0.35 : POKE.behind;
  chance *= (1 - 0.3 * tiredness(p) + 0.2 * tiredness(o)) * (1 - MISFIT.steal * misfit(p)) * (1 + EDGE.steal * edge(p, READ));
  if (d > (mine ? lv.reach : POKE.reach) || random(w) > chance) { p.stun = mine ? POKE.stun * 0.7 : POKE.stun; judge(w, p, o, behind ? FOUL.poke.behind : FOUL.poke.front, FOUL.poke.penalty); return; }
  w.event = { type: 'steal', team: p.team, time: w.time }; credit(w, p, 'steals');
  const tripped = random(w) < POKE.fall * (behind ? 3 : 1) * (1 + tiredness(o));
  strip(w, o);
  if (tripped) fall(w, o);
  if (random(w) < (mine ? 0.75 : 0.55)) take(w, w.players.indexOf(p));
  else {
    knock(w, p.team, toBall + (random(w) - 0.5) * 2.4, 7);
    // Joskus pallo ponnahtaa ilmaan, laidan lähellä herkemmin yli asti
    if (random(w) < OVER.poke * (nearBoards(o) ? 2 : 1)) { w.ball.vz = 5 + random(w) * 1.5; w.ball.vx *= 1.3; w.ball.vy *= 1.3; }
  }
  judge(w, p, o, tripped ? FOUL.poke.trip : behind ? FOUL.poke.behind : 0, FOUL.poke.penalty);
}

/** Pallollinen menettää pallon. */
function strip(w: World, o: Player) {
  o.charge = null; o.deke = null; o.block = null; o.noTouch = 0.6; o.stun = Math.max(o.stun, 0.35);
  if (w.ball.owner !== null && w.players[w.ball.owner] === o) w.ball.owner = null;
}

function knock(w: World, last: Team, dir: number, speed: number) {
  const b = w.ball;
  b.owner = null; b.last = last; b.direct = false;
  deflect(w);
  b.vx = Math.cos(dir) * speed; b.vy = Math.sin(dir) * speed;
}

/** Vastustajan syöttö menee läheltä katkoa yrittävää: puhdas katko, kimmoke tai huti. */
function tryCut(w: World) {
  const b = w.ball;
  if (b.owner !== null || b.kind !== 'pass' || b.z > 1.1) return;
  for (const [i, p] of w.players.entries()) {
    if (p.cut <= 0 || p.team === b.last || Math.hypot(b.x - p.x, b.y - p.y) > POKE.cutReach) continue;
    p.cut = 0;
    if (random(w) > (isHuman(w, p) ? levelOf(w).cut : p.team === 'away' ? POKE.cut * Math.sqrt(levelOf(w).act) : POKE.cut) * (1 - 0.35 * tiredness(p)) * (1 + EDGE.steal * edge(p, READ)) * (1 - (1 - CRISP.cut) * b.crisp)) { p.stun = 0.25; p.noTouch = 0.35; continue; } // pallo livahtaa ohi
    w.event = { type: 'cut', team: p.team, time: w.time }; credit(w, p, 'cuts');
    if (random(w) < POKE.cutClean) take(w, i);
    else {
      const v = Math.hypot(b.vx, b.vy);
      knock(w, p.team, Math.atan2(b.vy, b.vx) + (random(w) < 0.5 ? -1 : 1) * (0.7 + random(w) * 1.2), v * 0.55);
      b.vz = random(w) * 6.5; b.z = Math.max(b.z, 0.05);
    }
    return;
  }
}

/** Pallollinen tai pelaaja, jolle syöttö on tulossa. Muita ei voi taklata. */
const onBall = (w: World) => w.ball.owner ?? (w.ball.kind === 'pass' ? w.passTarget : null);
/** W: syöksy kohti pallollista tai syötön vastaanottajaa. Jos kumpikaan ei ole lähellä, mitään ei tapahdu. */
export function startTackle(w: World, p: Player, type: Tackle) {
  if (w.restart || p.tackle || p.block || p.tackleWait > 0 || p.stun > 0 || p.down > 0) return;
  const t = TACKLE[type], target = onBall(w), q = target === null ? null : w.players[target];
  if (!q || q.team === p.team || q.role === 'G' || q.down > 0 || q.out || Math.hypot(q.x - p.x, q.y - p.y) - (target === w.ball.owner ? 0.8 : 0) >= t.range) return;
  p.tackle = { type, t: 0, dir: p.facing, target };
  p.tackleWait = t.wait; p.swing = null; p.cut = 0;
  p.energy = Math.max(0, p.energy - t.energy);
  aimTackle(w, p, 1);
}

function aimTackle(w: World, p: Player, rate: number) {
  const k = p.tackle!;
  if (k.target === null) return;
  const o = w.players[k.target], lead = 0.12;
  k.dir += angleDiff(Math.atan2(o.y + o.vy * lead - p.y, o.x + o.vx * lead - p.x), k.dir) * rate;
}

function stepTackles(w: World) {
  const first = w.guest && Math.round(w.time / DT) % 2 ? 6 : 0;
  for (let n = 0; n < 12; n++) {
    const p = w.players[(n + first) % 12], k = p.tackle;
    if (!k) continue;
    const t = TACKLE[k.type];
    k.t += DT;
    aimTackle(w, p, 0.12);
    const o = k.target === null ? null : w.players[k.target];
    if (o && o.down <= 0 && Math.hypot(o.x - p.x, o.y - p.y) < 1.1) { p.tackle = null; hit(w, p, o, k.type, k.dir); }
    else if (k.t > t.time) {
      p.tackle = null; p.stun = t.miss; // huti
      if (random(w) < t.self) fall(w, p);
    }
  }
}

function hit(w: World, p: Player, o: Player, type: Tackle, dir: number) {
  const t = TACKLE[type], a = sideOf(o, p), beside = a > 0.7 && a < 2.3;
  const had = w.ball.owner !== null && w.players[w.ball.owner] === o;
  const speed = Math.hypot(p.vx - o.vx, p.vy - o.vy);
  const shoulder = type === 'shoulder', mine = isHuman(w, p);
  let win = (beside ? t.win : t.wrongWin) * (1 - 0.3 * tiredness(p) + 0.25 * tiredness(o)) * (1 - MISFIT.tackle * misfit(p)) * (1 + EDGE.tackle * edge(p, READ));
  let down = (beside ? t.fall : t.wrongFall) * (0.75 + speed / 24) * (1 + 0.5 * tiredness(o)) * (nearBoards(o) ? 1.25 : 1);
  if (mine) win = Math.min(0.95, win * (shoulder ? SHOULDER.boost : 1) * levelOf(w).win);
  if (o.deke) { win *= 0.45; down *= 0.45; }
  o.block = null; o.vx += Math.cos(dir) * t.push; o.vy += Math.sin(dir) * t.push;
  p.vx *= 0.3; p.vy *= 0.3;
  if (random(w) < win) {
    strip(w, o);
    if (had) credit(w, p, 'steals');
    if (had && shoulder && random(w) < (mine ? SHOULDER.clean : SHOULDER.aiClean)) take(w, w.players.indexOf(p));
    else if (had) {
      knock(w, p.team, dir + (random(w) - 0.5) * 1.6, 4 + random(w) * 4);
      if (shoulder) p.noTouch = Math.max(p.noTouch, 0.4); // irronnut pallo pitää hakea
      if (shoulder && random(w) < SHOULDER.pop) { // pallo pomppii, laidan lähellä joskus yli
        w.ball.vz = 3 + random(w) * 3; w.ball.vx *= 1.3; w.ball.vy *= 1.3;
      }
    }
    if (random(w) < down / win) fall(w, o);
    w.event = { type: 'tackle', team: p.team, time: w.time };
  } else {
    p.stun = t.miss * 0.8;
    if (random(w) < t.self) fall(w, p);
  }
  if (!w.ai) return;
  const f = FOUL[type], hurt = o.down > 0 && w.bench[o.team].some((q) => !q.hurt)
    && random(w) < INJURY[type] * (w.rules.injury ?? 1) * (1 + tiredness(o)) * (nearBoards(o) ? 1.6 : 1);
  // Pelkkä tönäisy vihelletään harvemmin kuin kaato
  const own = HARDHIT[rulesOf(w)];
  const [more, worse] = mine && !shoulder ? (!beside && a > 1.5 ? own.behind : own.clean) : [1, 1];
  judge(w, p, o, (beside ? f.beside : a > 1.5 ? f.behind : f.front) * (type === 'hard' && o.down <= 0 ? FOUL.shove : 1) * more, f.penalty * worse, hurt);
}

// ---------- Rikkeet, jäähyt ja loukkaantumiset ----------
/** Tuomari arvioi tilanteen. Rikkeestä vapaalyönti, pahasta myös jäähy. */
function judge(w: World, p: Player, o: Player, chance: number, severity: number, hurt = false) {
  if (!w.ai || w.restart) return;
  chance *= (1 + FOUL.tired * tiredness(p) + (nearBoards(o) ? FOUL.boards : 0)) * (isHuman(w, p) ? levelOf(w).foul : 1) * (w.rules.foul ?? 1);
  const foul = random(w) < chance;
  if (!foul && !hurt) return;
  // Osa pelaajan rikkeistä tulkitaan puhtaaksi riistoksi
  if (foul && !hurt && isHuman(w, p) && o.down <= 0 && w.ball.owner === w.players.indexOf(o) && random(w) < PENALTY.clean) {
    strip(w, o); p.stun = 0; take(w, w.players.indexOf(p));
    w.event = { type: 'steal', team: p.team, time: w.time }; credit(w, p, 'steals');
    return;
  }
  // Maalipaikan estäminen tuo jäähyn herkemmin
  if (Math.hypot(o.x, o.y + attackDir(p) * GOAL.line) < 9) severity += FOUL.chance;
  if (padOf(w, p.team)) severity *= PENALTY.mine * levelOf(w).strict;
  if (foul) {
    const n = w.fouls[p.team][p.number] ?? 0;
    severity += FOUL.repeat * n; w.fouls[p.team][p.number] = n + 1;
  }
  const penalty = foul && random(w) < severity * (w.rules.strict ?? 1) && w.penalties.filter((k) => k.team === p.team).length < PENALTY.most;
  w.event = foul ? { type: penalty ? 'penalty' : 'foul', team: p.team, time: w.time, who: p.number }
    : { type: 'injury', team: o.team, time: w.time, who: o.number };
  if (penalty) sendOff(w, p);
  if (hurt) o.down = 9; // makaa, kunnes tuuraaja tulee
  startRestart(w, o.team, o.x, o.y, null, 'free', hurt ? w.players.indexOf(o) : null);
  if (penalty) freshLines(w);
  // Kerran tai kaksi ottelussa rikkoja jää kinastelemaan tuomarin kanssa
  const slot = w.players.indexOf(p), at = (w.period - 1 + (1 - w.clock / MATCH.length)) / MATCH.periods;
  if (foul && !penalty && !hurt && w.gab.due.length && at >= w.gab.due[0]) w.gab = { due: w.gab.due.slice(1), now: { slot, number: p.number, t: 0, all: 0 } };
}

/** Suunsoitto: peli odottaa, kunnes tuomari on kuunnellut. Puolet kerroista tuo jäähyn. */
function stepGab(w: World, r: Restart) {
  const n = w.gab.now!, p = w.players[n.slot];
  n.all += DT;
  if (Math.hypot(p.x - w.ref.x, p.y - w.ref.y) < 1.4) { if (n.t === 0) w.event = { type: 'argue', team: p.team, time: w.time, who: p.number }; n.t += DT; }
  if (p.number === n.number && n.t < GAB.time && n.all < GAB.limit) return;
  w.gab.now = null; r.t = 0;
  if (n.t === 0 || p.number !== n.number) return;
  const out = random(w) < GAB.penalty && w.rules.strict !== 0 && w.penalties.filter((k) => k.team === p.team).length < PENALTY.most;
  w.event = { type: out ? 'mouth' : 'calm', team: p.team, time: w.time, who: p.number };
  if (!out) return;
  sendOff(w, p);
  for (const q of w.players) q.block = null;
  Object.assign(r, { spots: {}, wall: [], near: false, block: [], shooters: [], rover: null }); // kuvio uusiksi vajaalla joukkueella
  planSetPlay(w, r); freshLines(w);
}

/** Jäähyn tullessa kumpikin joukkue vaihtaa pelipaikoittain jokaisen, jonka tilalle on pirteämpi. */
function freshLines(w: World) { for (const team of ['home', 'away'] as Team[]) callChange(w, team, SKATERS, Infinity, BOOKING.gain); }

function sendOff(w: World, p: Player) {
  const slot = w.players.indexOf(p);
  Object.assign(p, { out: true, changing: false, next: null, down: 0, stun: 0, charge: null, deke: null, tackle: null, block: null, swing: null, cut: 0, vx: 0, vy: 0 });
  w.penalties.push({ team: p.team, slot, left: w.rules.penalty, mood: w.seed % 3, hit: 0 });
  w.booking = { slot, stage: 'run', t: 0 };
  statOf(w, p.team, p.number).penalties++;
  if (seat(w, p.team)?.controlled === slot) switchPlayer(w, p);
}

/** Jäähyllä oleva juoksee laidan yli kentän toiselle puolelle ja istuu omalle jäähypenkilleen. */
function stepBoxes(w: World) {
  const count = { home: 0, away: 0 };
  for (const k of w.penalties) {
    const p = w.players[k.slot], y = (PENALTY.y + PENALTY.gap * count[k.team]++) * (k.team === 'home' ? 1 : -1);
    if (w.booking?.slot === k.slot && w.booking.stage !== 'go') { // odottaa tuomaria paikallaan
      p.vx = p.vy = 0; turnTo(p, Math.atan2(w.ref.y - p.y, w.ref.x - p.x), 6); continue;
    }
    const speed = k.mood === 0 ? PENALTY.run * 0.75 : PENALTY.run;
    if (k.mood === 2 && (k.hit ?? 0) < BOOKING.hits && p.x < 9.4) { // kiukkuinen lyö mailalla laitaa ennen kuin menee yli
      if (walkTo(p, { x: 9.2, y }, speed)) { k.hit = (k.hit ?? 0) + DT; p.facing = 0; }
    } else if (p.x < 9.4 && Math.abs(p.y - y) > 0.4) walkTo(p, { x: 9.2, y }, speed);
    else if (walkTo(p, { x: PENALTY.x, y }, speed)) p.facing = Math.PI;
  }
}
function stepBooking(w: World) {
  const k = w.booking!, p = w.players[k.slot], r = w.ref;
  k.t += DT;
  if (!p.out) { w.booking = null; return; }
  const next = (stage: Booking['stage']) => { k.stage = stage; k.t = 0; };
  if (k.stage === 'run') { if (k.t > BOOKING.max || (k.t > BOOKING.run && Math.hypot(p.x - r.x, p.y - r.y) < BOOKING.near + 0.4)) next('point'); }
  else if (k.stage === 'point') { if (k.t > BOOKING.point) next('go'); }
  else if (k.t > BOOKING.go || p.x > 9.4) w.booking = null;
}
/** Istuu jo jäähypenkillä. */
export const seated = (p: Player) => p.out && Math.abs(p.x) === PENALTY.x && p.vx === 0 && p.vy === 0;

function endPenalty(w: World, k: Penalty) {
  w.penalties = w.penalties.filter((q) => q !== k);
  Object.assign(w.players[k.slot], { out: false, x: 9.2, y: clamp(w.players[k.slot].y, -PENALTY.y - 2, PENALTY.y + 2), vx: 0, vy: 0, noTouch: 0.2 });
}

/** Loukkaantunut jää penkille erän loppuun, turnauksissa ja sarjoissa ottelun loppuun, ja tuuraaja juoksee kentälle. */
function replaceHurt(w: World, i: number) {
  const p = w.players[i], bench = w.bench[p.team], own = i % 6;
  const others = new Set(w.players.filter((q) => q !== p && q.team === p.team && q.next !== null).map((q) => q.next!));
  const fresh = substitute(w, p.team, own, others) ?? substitute(w, p.team, own, new Set())!, j = bench.indexOf(fresh);
  bench[j] = { ...identity(p), hurt: true };
  Object.assign(p, fresh, { changing: false, next: null, down: 0, stun: 0, vx: 0, vy: 0, x: BENCH_DOOR.x, y: BENCH_DOOR.y * -attackDir(p) });
}

/** Tuomari kulkee pelin mukana pallon sivulla. Ei osu palloon eikä pelaajiin. */
function stepRef(w: World) {
  const r = w.ref, b = w.ball;
  if (b.x * r.side > 2.5) r.side = -r.side as 1 | -1; // aina pallon tyhjemmällä puolella
  const at = w.draw ? { x: 2.6, y: 0 } : { x: clamp(b.x + r.side * (w.restart ? 4 : 6), -8.8, 8.8), y: clamp(b.y * 0.9, -15, 15) };
  if (w.restart?.block.length) at.y = clamp(b.y - goalDir(w.restart.team) * 3.5, -15, 15); // kuvion takana, pois syöttölinjoilta
  const k = w.booking, guilty = k && w.players[k.slot];
  if (guilty) Object.assign(at, k.stage === 'run' ? { x: guilty.x + (guilty.x > 0 ? -BOOKING.near : BOOKING.near), y: guilty.y + 0.2 } : { x: r.x, y: r.y });
  const dx = at.x - r.x, dy = at.y - r.y, d = Math.hypot(dx, dy), v = guilty ? (d < 0.15 ? 0 : Math.min(BOOKING.speed, d * 5)) : d < 0.6 ? 0 : Math.min(6.2, d * 1.6);
  const tx = d ? (dx / d) * v : 0, ty = d ? (dy / d) * v : 0;
  r.vx += (tx - r.vx) * 0.12; r.vy += (ty - r.vy) * 0.12;
  r.x += r.vx * DT; r.y += r.vy * DT;
  if (w.gab.now) { // kuuntelee paikallaan
    const p = w.players[w.gab.now.slot]; r.vx = r.vy = 0;
    r.facing += clamp(angleDiff(Math.atan2(p.y - r.y, p.x - r.x), r.facing), -0.15, 0.15);
    return;
  }
  const speed = Math.hypot(r.vx, r.vy);
  if (guilty && (k.stage !== 'run' || speed < 1)) { // katsoo rikkojaa ja osoittaa sitten jäähypenkkiä
    const to = k.stage === 'run' ? guilty : { x: PENALTY.x, y: PENALTY.y * (guilty.team === 'home' ? 1 : -1) };
    r.facing += clamp(angleDiff(Math.atan2(to.y - r.y, to.x - r.x), r.facing), -0.2, 0.2); r.stride = 0; return;
  }
  r.facing += clamp(angleDiff(speed > 1 ? Math.atan2(r.vy, r.vx) : Math.atan2(b.y - r.y, b.x - r.x), r.facing), -0.15, 0.15);
  r.stride = (r.stride + (speed * DT * Math.PI * 2) / 3.1) % (Math.PI * 2);
}

/** Kaatuminen: pelaaja liukuu hetken ja nousee ylös. */
function fall(w: World, p: Player) {
  const i = w.players.indexOf(p);
  p.down = FALL.min + random(w) * (FALL.max - FALL.min) + 0.4 * tiredness(p); p.fell = w.seed % 15;
  p.charge = null; p.deke = null; p.swing = null; p.tackle = null; p.block = null; p.cut = 0;
  p.noTouch = p.down + 0.1; p.stun = 0;
  if (w.ball.owner === i) { w.ball.owner = null; w.ball.kind = 'loose'; }
  if (w.passTarget === i) { w.passTarget = null; w.passPoint = null; }
  if (isHuman(w, p)) switchPlayer(w, p);
}

/** Pallo pelaajan haltuun. */
/** Pelaajan tilastorivi, luodaan tarvittaessa. */
const statOf = (w: World, team: Team, number: number): Stat => (w.stats[team][number] ??= emptyStat());
/** Pallo tuli pelaajalle: vastustajan syöttöketju katkeaa ja oma jatkuu. */
function touch(w: World, p: Player) {
  const mine = w.chain[p.team];
  w.chain[p.team === 'home' ? 'away' : 'home'] = [];
  if (mine.at(-1) !== p.number) w.chain[p.team] = [...mine, p.number].slice(-3);
  w.ball.shot = null;
}
/** Kirjaa onnistuminen. Harjoitukset ja rankkarit eivät kerrytä tilastoja. */
function credit(w: World, p: Player, what: keyof Stat) { if (!w.drill && !w.shootout) statOf(w, p.team, p.number)[what]++; }
function countShot(w: World, team: Team, number: number) { if (w.shootout) return; w.onGoal[team]++; if (!w.drill) statOf(w, team, number).shots++; }
/** Maali: tekijä, syöttäjä ja laukaus kohti maalia, ellei sitä jo laskettu torjuntana. */
function countGoal(w: World, team: Team) {
  credit(w, w.players.find((p) => p.role === 'G' && p.team !== team)!, 'conceded');
  const shot = w.ball.shot?.team === team ? w.ball.shot : null, by = shot?.number ?? (w.scorer === null ? null : w.players[w.scorer].number);
  if (by === null) return;
  if (w.shootout) { w.goal = { team, by, assist: null }; return; } // rankkarit eivät kerrytä tilastoja
  const assist = w.chain[team].filter((n) => n !== by).at(-1) ?? null;
  if (!shot?.counted) countShot(w, team, by);
  if (w.drill) { w.goal = { team, by, assist: null }; return; }
  statOf(w, team, by).goals++;
  if (assist !== null) statOf(w, team, assist).assists++;
  w.goal = { team, by, assist, ...(shot?.hook && { hook: true }) };
  // Ihmisen joukkueen tekijä ja syöttäjä saavat hetkeksi lisätehot, myös penkille ehtinyt
  if (w.ai && padOf(w, team)) for (const q of [...w.players.filter((p) => p.team === team), ...w.bench[team]]) if (q.number === by || q.number === assist) { q.energy = 1; q.star = STAR.time; }
}
function take(w: World, i: number) {
  const b = w.ball, p = w.players[i];
  touch(w, p);
  b.owner = i; b.hop = 0; b.curve = 0; b.lob = false; b.rim = 0; b.bank = 0; b.last = p.team; b.direct = false; w.touched[p.team] = i;
  p.ai.held = 0; p.ai.think = 0.12; p.ai.stop = 0; p.ai.back = false; p.block = null;
  w.passTarget = null; w.passPoint = null;
  const c = seat(w, p.team), foe = padOf(w, other(p.team));
  if (c) c.controlled = i;
  if (foe) {
    // Vastustaja sai pallon: jos ohjattava on kaukana, ohjaus siirtyy lähimpään omaan
    const me = w.players[foe.controlled];
    if (Math.hypot(me.x - b.x, me.y - b.y) > 6) switchPlayer(w, me);
  }
}

/** Tekoälyn komento: samat syötöt, laukaukset ja harhautukset kuin ihmisellä. */
function obey(w: World, i: number) {
  const p = w.players[i], c = w.roam ? roamCommand(w, i) : aiCommand(w, i), aim = c.aim ?? c, energy = p.energy;
  if (w.restart?.stage === 'ready' && w.restart.taker === i) aimHitIn(p, aim);
  else {
    // Vaikeustason mukainen juoksuvauhti
    const pace = p.team === 'away' && !w.autopilot && !w.guest ? levelOf(w).pace : 1;
    movePlayer(p, pace === 1 ? c : { x: c.x * pace, y: c.y * pace, sprint: c.sprint }, sprintCost(w, p));
  }
  if (w.restart) p.energy = Math.min(1, Math.max(energy, p.energy) + ENERGY.rest * DT); // katkolla ehtii hengähtää
  if (p.charge) p.charge.t += DT;
  if (c.act === 'block') startBlock(w, p, false);
  if (c.act === 'poke') poke(w, p, p.team === 'away' ? levelOf(w).poke : Math.min(0.8, LEVELS.hard.poke * levelOf(w).mate));
  else if (c.act === 'shoulder' || c.act === 'hard') startTackle(w, p, c.act);
  if (w.ball.owner !== i) { p.charge = null; return; }
  if (c.act === 'passLow' || c.act === 'passHigh') pass(w, p, c.act, aim, c.act === 'passHigh' ? 0.4 : 0); // tekoälyn ilmasyöttö on aina pitkä
  else if (c.act === 'deke') startDeke(w, p, random(w) < 0.65 ? 'spin' : 'tip');
  else if (c.act === 'shoot') p.charge = { move: chargeMove(p), t: 0 };
  else if (p.charge && (c.act === 'release' || p.charge.t >= MOVES[p.charge.move].limit)) shootCharged(w, p, aim);
}

// ---------- Sisäänlyönti ----------
export function startRestart(w: World, team: Team, x: number, y: number, fly: Restart['fly'], kind: Restart['kind'] = 'in', injured: number | null = null) {
  if (!w.ai) team = 'home'; // harjoituksessa vastustaja ei lyö sisään
  const side = Math.sign(x) || 1;
  // Päädystä yli: kulmapiste. Muualta ylityskohta samalla etäisyydellä laidasta.
  const spot = { x: side * HITIN.spotX, y: clamp(y, -GOAL.line, GOAL.line) };
  if (kind === 'free' && Math.abs(y) < GOAL.line) {
    // Vapaalyönti rikepaikalta, ei kuitenkaan aivan maalin edestä
    spot.x = clamp(x, -HITIN.spotX, HITIN.spotX);
    const gy = Math.sign(y) * GOAL.line, d = Math.hypot(spot.x, y - gy) || 1e-6;
    if (d < 7) { spot.x *= 7 / d; spot.y = gy + ((y - gy) * 7) / d; } // muuri mahtuu pallon ja maalin väliin
  }
  let taker = 0, best = 1e9;
  w.players.forEach((p, i) => {
    p.charge = null; p.deke = null; p.tackle = null; p.block = null; p.cut = 0;
    if (p.team !== team || p.role === 'G' || p.out || i === injured) return;
    const d = Math.hypot(p.x - spot.x, p.y - spot.y) + p.down * 8;
    if (d < best) { best = d; taker = i; }
  });
  w.restart = { kind, injured, team, ...spot, taker, stage: 'setup', t: 0, fly, spots: {}, wall: [], near: false, block: [], shooters: [], rover: null, roam: { x: 0, y: 0, a: random(w) * 6.28, corner: 0 } };
  w.setPlay = null; w.chain = { home: [], away: [] }; w.ball.shot = null;
  Object.assign(w.ball, { ...spot, z: 0, vx: 0, vy: 0, vz: 0, owner: null, kind: 'loose', last: team, curve: 0, lob: false, rim: 0, direct: false });
  w.passTarget = null; w.passPoint = null; w.volley = null;
  if (w.guest) w.guest.volley = null;
  const c = seat(w, team);
  if (c) c.controlled = taker;
  if (w.ai && kind === 'free') planSetPlay(w, w.restart);
}

/** Sisäänlyöjä seisoo pallon ja laidan välissä, vapaalyöjä pallon takana. */
export const takerSpot = (r: Restart) => (r.kind === 'free' ? { x: r.x, y: r.y - goalDir(r.team) * 1.1 } : { x: Math.sign(r.x) * 9.4, y: r.y });

/** Hyökkäysalueen vapaalyönti: kahden pelaajan muuri, hyökkääjät vetopaikkoihin ja puolustajat kauempien syöttölinjojen viereen. */
function planSetPlay(w: World, r: Restart) {
  const m = -goalDir(r.team), sx = r.x, sy = r.y * m, g = Math.sign(sx) || 1; // hyökkäys kohti y = -GOAL.line
  type Spot = { x: number; y: number };
  const P = (x: number, y: number): Spot => ({ x: clamp(x, -SETPLAY.edge, SETPLAY.edge), y: clamp(y, -15.2, 14) * m });
  const gl = Math.hypot(sx, GOAL.line + sy) || 1, ux = -sx / gl, uy = -(GOAL.line + sy) / gl; // pallosta maalille
  /** Kohta pallosta maalin suuntaan (along) ja linjasta sivuun (side). */
  const L = (along: number, side: number) => P(sx + ux * along - uy * side, sy + uy * along + ux * side);
  const deep = Math.abs(sx) > 6.5 && sy < -9, own = sy > 0; // own = puolustuspään vapari
  r.near = gl < SETPLAY.near || deep;

  // Hyökkäys on leveä timantti: alimpana lyhyen syötön pelaaja lyöjän takaviistossa, kärjet kiinni laidoissa,
  // yksi muurin vieressä tai maalilla. Puolustuspäästä kuvio on pidempi ja kärkipelaaja kiertää maalin edustaa.
  const wide = Math.max(0, Math.abs(sx) - 2);
  const diamond = deep
    ? [P(g * 6.5, clamp(sy + 4.5, -12, -8)), P(g * 1.5, -8), P(-g * 4.5, -7.5), P(-g * 1.9, -13.8)]
    : [P(sx - g * SETPLAY.short, sy + SETPLAY.drop),
      P(-g * SETPLAY.edge, own ? sy - 6 : Math.max(sy - 2, -11.5)), P(g * SETPLAY.edge, own ? sy - 6 : Math.max(sy - 2 - 0.35 * wide, -12)),
      r.near ? L(HITIN.clear + 0.2, g * 1.6) : P(-g * 1.6, -13.9)];

  // Puolustus on kokonaan pallon ja maalin välissä: läheltä muuri ja kolmio, kauempaa noppavitonen
  const big = own ? 0.6 + 0.4 * Math.min(1, sy / 4) : 0; // puolustuspään vaparissa noppa on isompi ja kauempana
  const front = SETPLAY.front + 4 * big, back = Math.min(gl - 3, front + 6 + 2.5 * big), wideF = 2.3 + 1.7 * big, wideB = 1.8 + 1.7 * big;
  let block = [L(front, -wideF), L(front, wideF), L(back, -wideB), L(back, wideB), L((front + back) / 2, 0)];
  if (r.near) {
    const goal = P(0, -GOAL.line), post = (x: number): Spot => ({ x, y: -GOAL.line * m });
    // Syöttö- ja vetolinjat jäävät auki: siirrä puolustaja lähimpään vapaaseen kohtaan
    const lanes = diamond.slice(0, 3).flatMap((q) => [[r, q, 1.5], [q, post(-0.9), 0.65], [q, post(0.9), 0.65], [q, post(0), 0.65]] as [Spot, Spot, number][]);
    const gap = (q: Spot, a: Spot, b: Spot) => {
      const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      return Math.hypot(q.x - a.x - dx * t, q.y - a.y - dy * t);
    };
    const taken: Spot[] = [];
    const open = (q: Spot) => {
      for (const tight of [1, 0.75]) for (let d = 0; d < 3.5; d += 0.5) for (let k = 0; k < 12; k++) {
        const at = { x: q.x + Math.cos(k * 0.5236) * d, y: q.y + Math.sin(k * 0.5236) * d };
        if (at.y * m < sy - 0.5 + (deep ? 9 : 0) && at.y * m > -15.2 && Math.abs(at.x) < 9 && Math.hypot(at.x - r.x, at.y - r.y) > HITIN.clear + 0.5
          && taken.every((o) => Math.hypot(o.x - at.x, o.y - at.y) > 1.4) && lanes.every(([a, b, min]) => gap(at, a, b) > min * tight)) { taken.push(at); return at; }
      }
      taken.push(q); return q;
    };
    const R = HITIN.clear + 0.1;
    const wall = (k: number): Spot => ({ x: sx + ux * R - uy * k, y: (sy + uy * R + ux * k) * m }); // kulmasta myös maalilinjan taakse
    block = [wall(-SETPLAY.gap), wall(SETPLAY.gap), open(P(-3, -12.8)), open(P(3, -12.8)), open({ x: goal.x, y: -13.4 * m })];
  }

  /** Jaa paikat niin, että yhteenlaskettu matka on lyhin. Vajaalla jäävät viimeiset paikat tyhjiksi. */
  const human = (i: number) => isHuman(w, w.players[i]);
  const assign = (team: Team, spots: Spot[], wall: number) => {
    const men = w.players.map((_, i) => i).filter((i) => w.players[i].team === team && w.players[i].role !== 'G' && !w.players[i].out && i !== r.taker);
    const n = Math.min(men.length, spots.length);
    let best = 1e9, pick: number[] = [];
    const go = (k: number, used: number[], cost: number) => {
      if (cost >= best) return;
      if (k === n) { best = cost; pick = [...used]; return; }
      for (const i of men) if (!used.includes(i)) {
        const q = w.players[i], d = Math.hypot(q.x - spots[k].x, q.y - spots[k].y);
        go(k + 1, [...used, i], cost + d * d + (k < wall && human(i) ? 1e4 : 0)); // ihmistä ei panna muuriin
      }
    };
    go(0, [], 0);
    pick.forEach((i, k) => { r.spots[i] = spots[k]; });
    return pick;
  };
  r.block = assign(r.team === 'home' ? 'away' : 'home', block, r.near ? 2 : 0);
  if (r.near) r.wall = r.block.slice(0, 2).filter((i) => !human(i));
  const men = assign(r.team, diamond, 0);
  r.shooters = men.slice(0, 3);
  if (own && men.length > 3) { r.rover = men[3]; r.roam.y = -SETPLAY_ROAM.y * m; delete r.spots[r.rover]; }
}

/** Syöttö lähti: muurista irtoaa lähempi pelaaja peittämään vastaanottajan vetoa. */
/** Kiertävä kärki: soikio maalivahdin alueen edessä ja satunnaisia käyntejä kulmissa. */
const SETPLAY_ROAM = { y: 12.4, rx: 3.6, ry: 1.9, turn: 1.3, corner: 0.4, cx: 7.8, cy: 15.4 };
function stepRoam(w: World, r: Restart) {
  if (r.rover === null) return;
  const p = w.players[r.rover], k = r.roam, s = goalDir(r.team);
  if (k.corner) { if (Math.hypot(p.x - k.x, p.y - k.y) < 1) k.corner = 0; }
  else {
    k.a += SETPLAY_ROAM.turn * DT;
    if (p.y * s > 9 && random(w) < SETPLAY_ROAM.corner * DT) k.corner = random(w) < 0.5 ? -1 : 1;
  }
  k.x = k.corner ? k.corner * SETPLAY_ROAM.cx : Math.cos(k.a) * SETPLAY_ROAM.rx;
  k.y = s * (k.corner ? SETPLAY_ROAM.cy : SETPLAY_ROAM.y + Math.sin(k.a) * SETPLAY_ROAM.ry);
}
function leaveWall(w: World, team: Team, target: number, block: number[], wall: number[], ground: boolean) {
  const q = w.players[target];
  if (Math.hypot(q.x, q.y - goalDir(team) * GOAL.line) > SETPLAY.range) return; // liian kaukana suoraan vetoon
  const gx = -q.x, gy = goalDir(team) * GOAL.line - q.y, l = Math.hypot(gx, gy) || 1;
  const at = { x: q.x + (gx / l) * 2, y: q.y + (gy / l) * 2 };
  const react = ground && Math.hypot(q.x - w.ball.x, q.y - w.ball.y) < ONETIMER.near ? ONETIMER.react : SETPLAY.react;
  let rusher: number | null = null, best = 1e9;
  for (const i of block) {
    const p = w.players[i], d = Math.hypot(p.x - at.x, p.y - at.y);
    if (p.out || p.down > 0 || isHuman(w, p) || d > best) continue;
    best = d; rusher = i;
  }
  if (rusher !== null) { w.players[rusher].block = null; w.players[rusher].stun = react * 0.7; }
  for (const i of wall) w.players[i].noTouch = Math.max(w.players[i].noTouch, 0.25); // syöttö pääsee muurin ohi
  // Pitkän maasyötön linjaa lähin puolustaja lukee joskus syötön
  let cutter: number | null = null, near = ONETIMER.reach;
  if (ground && react < ONETIMER.react && random(w) < ONETIMER.cut) w.players.forEach((p, i) => {
    if (p.team === team || p.role === 'G' || p.out || p.down > 0 || p.block || i === rusher || isHuman(w, p)) return;
    const dx = q.x - w.ball.x, dy = q.y - w.ball.y, t = ((p.x - w.ball.x) * dx + (p.y - w.ball.y) * dy) / (dx * dx + dy * dy || 1);
    const d = Math.hypot(p.x - w.ball.x - dx * t, p.y - w.ball.y - dy * t);
    if (t > 0.25 && t < 0.95 && d < near) { near = d; cutter = i; }
  });
  w.setPlay = { team, target, rusher, t: SETPLAY.time, react, cutter };
}

function stepRestart(w: World) {
  const r = w.restart!, p = w.players[r.taker], at = takerSpot(r);
  const wait = r.y * goalDir(r.team) > 0 ? SETPLAY.wait : SETPLAY.quick; // omalta puolelta peli jatkuu nopeammin
  r.t += DT;
  stepRoam(w, r);
  if (r.fly) {
    r.fly.vz -= TUNE.gravity * DT;
    r.fly.x += r.fly.vx * DT; r.fly.y += r.fly.vy * DT; r.fly.z += r.fly.vz * DT;
    if (r.fly.z < 0 || r.t > 1.5) r.fly = null;
  }
  // Vastustajat pysyvät vähintään HITIN.clear metrin päässä, omalle paikalleen saa asettua lyhintä tietä
  for (const [i, q] of w.players.entries()) {
    if ((r.stage === 'setup' && r.spots[i] && r.t < wait) || q.team === r.team || q.role === 'G' || q.out || q.down > 0 || w.gab.now?.slot === i) continue;
    const dx = q.x - r.x, dy = q.y - r.y, d = Math.hypot(dx, dy) || 1e-6;
    if (d >= HITIN.clear) continue;
    // Lähin kohta kaarella, joka mahtuu kaukaloon: laidan vieressä kierretään sivulle
    const from = Math.atan2(dy, dx);
    for (let n = 0; n <= 32; n++) {
      const a = from + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.2;
      const tx = r.x + Math.cos(a) * (HITIN.clear + 0.1), ty = r.y + Math.sin(a) * (HITIN.clear + 0.1);
      if (rinkDistance(tx, ty) > -TUNE.radius) continue;
      const l = Math.hypot(tx - q.x, ty - q.y) || 1e-6, k = Math.min(0.2, l);
      q.x += ((tx - q.x) / l) * k; q.y += ((ty - q.y) / l) * k;
      break;
    }
  }
  for (const i of r.wall) {
    // Muuri laskeutuu polvelle, kun on paikallaan
    const q = w.players[i], k = r.spots[i];
    if (q.block && Math.hypot(q.x - k.x, q.y - k.y) < 1.5) { q.x += (k.x - q.x) * 0.15; q.y += (k.y - q.y) * 0.15; } // tönäisy ei siirrä muuria
    if (q.block || q.out || q.changing || q.down > 0 || Math.hypot(q.x - k.x, q.y - k.y) > 0.3) continue;
    q.block = { t: 0, hold: false }; q.vx = q.vy = 0; q.facing = Math.atan2(r.y - q.y, r.x - q.x);
  }
  if (r.stage === 'setup') {
    if (r.injured !== null) {
      if (r.t < INJURY.lie) return;
      replaceHurt(w, r.injured); r.injured = null;
    }
    if (w.gab.now) { stepGab(w, r); return; }
    if (w.booking) return; // peli jatkuu vasta, kun jäähy on näytetty
    const there = Math.hypot(p.x - at.x, p.y - at.y) < 0.5 && p.down <= 0;
    const waiting = w.players.some((q) => q.changing
      || (q.team !== r.team && q.role !== 'G' && !q.out && Math.hypot(q.x - r.x, q.y - r.y) < HITIN.clear - 0.3)); // alue vapaaksi
    const scattered = r.t < wait && Object.entries(r.spots).some(([i, k]) => {
      const q = w.players[+i];
      return !q.out && q.down <= 0 && !isHuman(w, q) && (r.wall.includes(+i) ? !q.block : Math.hypot(q.x - k.x, q.y - k.y) > 0.8);
    });
    if (scattered || r.t < HITIN.settle || ((!there || waiting) && r.t < HITIN.max)) return;
    w.players.forEach((q, i) => { if (q.changing) swapWithBench(w, i); });
    p.x = at.x; p.y = at.y; p.vx = p.vy = 0; p.down = 0; p.stun = 0; p.noTouch = 0; p.swing = null;
    p.facing = r.kind === 'free' ? Math.atan2(goalDir(r.team) * GOAL.line - p.y, -p.x) : r.x > 0 ? Math.PI : 0;
    r.stage = 'ready'; r.t = 0; r.fly = null;
    take(w, r.taker);
    Object.assign(w.ball, bladePoint(p));
  } else if (r.t > HITIN.time) {
    // Liian hidas: pallo vastustajalle samasta paikasta
    w.event = { type: 'late', team: r.team, time: w.time };
    startRestart(w, r.team === 'home' ? 'away' : 'home', r.x, r.y, null, r.kind);
  }
}

function controlRestart(w: World, c: Pad, me: Player, input: Input) {
  const r = w.restart!, pressed = (k: Button) => !!input[k] && !c.prev[k];
  if (w.ball.owner !== c.controlled) c.hold = null;
  if (r.team !== me.team) { if (pressed('passLow')) switchPlayer(w, me); }
  else if (r.stage === 'ready' && w.ball.owner === c.controlled) {
    // Vapaalyönnistä saa myös laukoa
    if (me.charge && (pressed('passLow') || pressed('passHigh') || (input.deke && !c.prev.deke))) me.charge = null; // vedon voi perua
    if (me.charge) {
      if (input.shoot && me.charge.t < MOVES[me.charge.move].limit) me.charge.t += DT;
      else shootCharged(w, me, input);
    } else if (c.hold && pressed('shoot') && r.kind === 'free') {
      // W ennen kuin A nousi: syöttö lähtee heti ja vastaanottaja laukoo suoraan
      const h = c.hold, aim = Math.hypot(input.x, input.y) > 0.15 ? { x: input.x, y: input.y } : h.aim;
      c.hold = null; pass(w, me, h.move, aim, h.t);
      c.volley = { move: 'shoot', t: 1.8, aim: { x: 0, y: 0 } };
    } else if (holdPass(w, c, me, input)) { c.prev = { ...input }; return; }
    else if (pressed('passLow') || pressed('passHigh')) c.hold = { move: pressed('passLow') ? 'passLow' : 'passHigh', t: 0, aim: { x: input.x, y: input.y } };
    else if (r.kind === 'free' && pressed('shoot')) me.charge = { move: chargeMove(me), t: 0 };
  }
  c.prev = { ...input };
}

/** Lyöjä seisoo paikallaan ja vain tähtää. */
function aimHitIn(p: Player, input: { x: number; y: number }) {
  p.vx = p.vy = 0;
  if (Math.hypot(input.x, input.y) > 0.15) turnTo(p, Math.atan2(input.y, input.x), TUNE.turn);
}

/** Kuinka sopiva pelaaja on ohjattavaksi (pienempi parempi): lähellä palloa ja sen ja oman maalin välissä. */
function defenderScore(w: World, p: Player): number {
  const b = w.ball, o = b.owner === null ? null : w.players[b.owner], free = b.owner === null && b.kind !== 'pass';
  const at = threatPoint(w, p.team);
  const foe = o ? o.team !== p.team : !free && b.last !== p.team;
  const wrong = foe && (p.y - at.y) * attackDir(p) > 0.3; // jäi pallon taakse
  return Math.hypot(p.x - at.x, p.y - at.y) + (wrong ? SWITCH.wrongSide : 0) + p.stun * 3 + (p.changing || p.down > 0 ? 100 : 0);
}

/** Pelaaja, johon A seuraavaksi vaihtaa. */
export function nextPlayer(w: World, me = w.players[w.controlled]): number | null {
  let best = 1e9, pick: number | null = null;
  w.players.forEach((p, i) => {
    if (p.team !== me.team || p.role === 'G' || p === me || p.out) return;
    const d = defenderScore(w, p);
    if (d < best) { best = d; pick = i; }
  });
  return pick;
}

function switchPlayer(w: World, me: Player) {
  const c = seat(w, me.team), next = nextPlayer(w, me);
  if (!c || next === null) return;
  c.controlled = next; c.switched = w.time;
  // Uusi pelaaja jatkaa hetken omaa juoksuaan, kunnes nuolet muuttuvat
  c.glide = { from: null, t: SWITCH.glide };
}

/** Ohjattavan liike: vaihdon jälkeinen juoksu, vartiointi tai suoraan nuolet. */
function steer(w: World, c: Pad, p: Player, input: Input): Input {
  const len = Math.hypot(input.x, input.y);
  if (w.ball.owner !== null && w.players[w.ball.owner] === p) { c.glide = null; return input; }
  if (c.guard && c.guard.t >= PASS.tap && w.players.indexOf(p) === c.controlled) {
    c.glide = null;
    const g = guard(w, p);
    if (len < 0.15) return { ...g, sprint: g.sprint || input.sprint };
    return { x: g.x * 0.5 + (input.x / len) * 0.7, y: g.y * 0.5 + (input.y / len) * 0.7, sprint: input.sprint }; // nuolilla voi korjata paikkaa
  }
  const g = c.glide;
  if (g) {
    g.from ??= { x: input.x, y: input.y };
    if ((g.t -= DT) <= 0 || Math.hypot(input.x - g.from.x, input.y - g.from.y) > 0.2) c.glide = null;
    else return { x: p.vx / TUNE.run, y: p.vy / TUNE.run, sprint: input.sprint };
  }
  return input;
}

/** Vastaanottaja juoksee itse pallolle. Pelaaja voi ottaa ohjat, kun pallo on maassa vapaassa tilassa. */
function autoRun(w: World, c: Pad, input: Input): boolean {
  if (w.passTarget !== c.controlled || w.ball.owner !== null) return false;
  const changed = Math.hypot(input.x - w.passInput.x, input.y - w.passInput.y) > 0.2;
  if (!changed) w.passInput = { x: input.x, y: input.y };
  if (w.passPoint && !w.ball.lob && !c.volley && changed && Math.hypot(input.x, input.y) > 0.15) { w.passTarget = null; w.passPoint = null; return false; }
  return true;
}

// ---------- Maalivahti ----------
/** Pelaajan oma maalivahti pitää palloa: A syöttää. */
export const keeperHolds = (w: World, team: Team = 'home') => padOf(w, team) !== null && w.ball.owner !== null && w.players[w.ball.owner].role === 'G' && w.players[w.ball.owner].team === team;

/** Kenelle maalivahti heittää: nuolen suunnassa olevalle, ilman nuolta vapaimmalle. */
function throwTarget(w: World, k: Player, aim: { x: number; y: number }): number | null {
  const own: Team = w.roam ? 'home' : k.team, steer = Math.hypot(aim.x, aim.y) > 0.15, foes = w.players.filter((f) => f.team !== own && f.role !== 'G' && !f.out && f.down <= 0);
  let best = 1e9, pick: number | null = null;
  w.players.forEach((q, i) => {
    if (q.team !== own || q.role === 'G' || q.out) return;
    const dx = q.x - k.x, dy = q.y - k.y, d = Math.hypot(dx, dy) || 1e-6;
    let score = q.changing || q.down > 0 ? 10 : 0;
    if (steer) score += Math.abs(angleDiff(Math.atan2(dy, dx), Math.atan2(aim.y, aim.x))) * 4 + d * 0.12; // samassa suunnassa lähempi
    else {
      const open = Math.min(9, ...foes.map((f) => Math.hypot(f.x - q.x, f.y - q.y)));
      const lane = Math.min(9, ...foes.map((f) => {
        const t = clamp(((f.x - k.x) * dx + (f.y - k.y) * dy) / (d * d), 0, 1);
        return Math.hypot(f.x - k.x - dx * t, f.y - k.y - dy * t);
      }));
      score += d * 0.2 - Math.min(open, 4) - Math.min(lane, 2) * 1.5;
    }
    if (score < best) { best = score; pick = i; }
  });
  return pick;
}

type ThrowPlan = { kind: Throw['kind']; target: number | null; point: { x: number; y: number } | null; dir: number; speed: number; vz: number; hop: number; crisp: number; path: { x: number; y: number; z: number }[] };
/** Avauksen suunnitelma ilman satunnaisuutta, sama lasketaan ruudulla näkyvää reittiä varten.
 * Napautus menee nuolen suunnassa olevalle omalle: lähelle polvilta vierittäen, kauemmas seisten. Pitkä painallus heittää suoraan omalle maata pitkin tai yläkautta tyhjään tilaan. */
function planThrow(w: World, k: Player, aim: { x: number; y: number }, held: number, kind?: Throw['kind']): ThrowPlan {
  const b = w.ball, own: Team = w.roam ? 'home' : k.team, long = held >= PASS.tap, fwd = -Math.sign(k.homeY), steer = Math.hypot(aim.x, aim.y) > 0.15;
  const power = clamp((held - PASS.tap) / PASS.full, 0, 1), a = steer ? Math.atan2(aim.y, aim.x) : (fwd * Math.PI) / 2, skill = edge(k, THROW), gap = (q: Player) => Math.hypot(q.x - k.x, q.y - k.y);
  let edgeAt = 2; while (edgeAt < 40 && rinkDistance(k.x + Math.cos(a) * edgeAt, k.y + Math.sin(a) * edgeAt) < -0.2) edgeAt += 0.5;
  const range = Math.min(THROWS.near + (THROWS.far - THROWS.near) * power, edgeAt - 1);
  let target: number | null = null;
  if (!long) target = throwTarget(w, k, aim);
  else if (kind !== 'over') {
    let best = kind ? 2 : THROWS.cone;
    w.players.forEach((q, i) => {
      if (q.team !== own || q.role === 'G' || q.out || q.changing || q.down > 0) return;
      const d = gap(q), off = Math.abs(angleDiff(Math.atan2(q.y - k.y, q.x - k.x), a)) + Math.abs(d - range) * 0.004;
      if (d > 2.5 && off < best && (kind || (range < d + THROWS.past && laneGap(w, own, k, q) > THROWS.lane))) { best = off; target = i; }
    });
  }
  const q = target === null ? null : w.players[target];
  if (q || kind === 'under' || kind === 'roll') {
    const d = q ? Math.hypot(q.x - b.x, q.y - b.y) : 8, crisp = q ? crispness(w, k, Math.atan2(q.y - b.y, q.x - b.x), b.y) : 0;
    const speed = ((long ? clamp(14 + d * 0.5, 16, 21) : clamp(11 + d * 0.5, 12, 19)) + 3 * crisp) * (1 + EDGE.throw * skill), t = d / speed, at = q && crisp ? openLead(w, q, b, speed) : null;
    const dir = at ? Math.atan2(at.y - b.y, at.x - b.x) : q ? Math.atan2(q.y + q.vy * t * 0.7 - b.y, q.x + q.vx * t * 0.7 - b.x) : a;
    return { kind: kind ?? (q && !long && gap(q) < THROWS.short ? 'roll' : 'under'), target, point: null, dir, speed, vz: 0, hop: 0, crisp, path: q ? [{ x: b.x, y: b.y, z: 0 }, { x: q.x, y: q.y, z: 0 }] : [] };
  }
  // Yläkautta: kova pomppu omalle puoliskolle, toinen juuri ennen kohdetta, joten pallo on laidassa jo matalalla
  const from = { x: k.x, y: k.y, z: gloveAt('top', 1)[2] }, speed = (14 + 5 * power) * (1 + EDGE.throw * skill), up = Math.abs(Math.sin(a));
  const first = Math.min(range * THROWS.first, up > 0.2 ? Math.max(3, (Math.abs(k.y) - 0.5) / up) : 99), t1 = first / speed, vz = -from.z / t1 + (TUNE.gravity * t1) / 2, t2 = Math.max(0.1, (range * 0.9 - first) / (speed * 0.93)), hop = (TUNE.gravity * t2) / 2;
  const path: ThrowPlan['path'] = [], X = Math.cos(a), Y = Math.sin(a);
  for (let n = 0; n <= 10; n++) { const t = (t1 * n) / 10; path.push({ x: from.x + X * speed * t, y: from.y + Y * speed * t, z: Math.max(0, from.z + vz * t - (TUNE.gravity * t * t) / 2) }); }
  for (let n = 1; n <= 12; n++) { const t = (t2 * n) / 12, m = first + speed * 0.93 * t; path.push({ x: from.x + X * m, y: from.y + Y * m, z: Math.max(0, hop * t - (TUNE.gravity * t * t) / 2) }); }
  const end = path[path.length - 1], point = { x: end.x, y: end.y };
  // Lähin oma lähtee pallon perään
  let best = 1e9;
  w.players.forEach((m, i) => { if (m.team !== own || m.role === 'G' || m.out) return; const d = Math.hypot(m.x - point.x, m.y - point.y) + (m.changing || m.down > 0 ? 8 : 0); if (d < best) { best = d; target = i; } });
  return { kind: 'over', target, point, dir: a, speed, vz, hop, crisp: 0, path };
}

/** Avaus alkaa: vauhdinotto, ja pallo irtoaa vasta sen lopussa. */
function startThrow(w: World, k: Player, aim: { x: number; y: number }, held: number) {
  const own: Team = w.roam ? 'home' : k.team, c = padOf(w, k.team);
  if (c) c.hold = null;
  else if (w.ai && !w.roam) {
    // Tietokone: jos vapaimmankin omalle on linja poikki, pallo heitetään yläkautta hyökkääjien suuntaan
    const t = throwTarget(w, k, aim), q = t === null ? null : w.players[t];
    if (q && laneGap(w, own, k, q) < THROWS.closed) { const f = w.players.find((m) => m.team === own && m.role !== 'G' && m.role !== 'LD' && m.role !== 'RD' && !m.out && m !== q) ?? q, x = f.x - k.x, y = f.y - k.y, d = Math.hypot(x, y) || 1; aim = { x: x / d, y: y / d }; held = PASS.tap + PASS.full * 0.6; }
  }
  const plan = planThrow(w, k, aim, held);
  k.throw = { kind: plan.kind, t: 0, dir: plan.dir, aim: { x: aim.x, y: aim.y }, held, gone: false }; k.save = null;
}

/** Pallo irtoaa kädestä. */
function throwBall(w: World, k: Player) {
  const b = w.ball, g = k.throw!, plan = planThrow(w, k, g.aim, g.held, g.kind), skill = edge(k, THROW), over = g.kind === 'over';
  const dir = plan.dir + (over ? (random(w) - 0.5) * 0.08 * (1 - 0.6 * skill) : 0) - (skill < 0 ? (random(w) - 0.5) * EDGE.noise * 1.5 * skill : 0); // heikko avaus voi lähteä sivuun
  k.hold = 0; k.noTouch = 1; g.gone = true; g.t = 0; g.dir = dir;
  const own: Team = w.roam ? 'home' : k.team, c = seat(w, own);
  if (c) c.hold = null;
  Object.assign(b, { owner: null, kind: 'pass', last: own, z: over ? gloveAt('top', k.up)[2] : 0.05, vz: plan.vz, vx: Math.cos(dir) * plan.speed, vy: Math.sin(dir) * plan.speed, direct: over, crisp: plan.crisp, hop: plan.hop }); // heitosta ei voi tehdä suoraan maalia
  if (over) { b.x = k.x; b.y = k.y; }
  w.passTarget = plan.target; w.passPoint = plan.point; w.passInput = { x: g.aim.x, y: g.aim.y };
  if (c && plan.target !== null) c.controlled = plan.target;
}

function controlKeeper(w: World, c: Pad, input: Input) {
  const k = w.players[w.ball.owner!], h = c.hold;
  c.volley = null; c.guard = null; c.spin = null;
  if (k.throw) c.hold = null;
  else if (h) {
    if (Math.hypot(input.x, input.y) > 0.15) h.aim = { x: input.x, y: input.y };
    if (input.passLow) h.t += DT; else startThrow(w, k, h.aim, h.t);
  } else if (input.passLow && !c.prev.passLow && k.hold < KEEPER.wait - KEEPER.ready) c.hold = { move: 'passLow', t: 0, aim: { x: input.x, y: input.y } };
  c.prev = { ...input };
}

/** Heittokäden asento avauksen vaiheessa, null = kädet vapaana. */
export function throwArm(k: Player): ThrowArm | null {
  const g = k.throw;
  if (!g) return k.hold > 0 ? 'ball' : null;
  if (g.kind === 'over') return g.gone ? (g.t < 0.05 ? 'top' : 'down') : g.t < 0.3 ? 'high' : 'top';
  return !g.gone && (g.kind === 'roll' || g.t < 0.32) ? 'back' : 'under';
}
/** Pallon paikka maalivahdin kädessä kentän mitoissa: torjunnan jälkeen siinä kädessä, johon veto jäi, sitten heittokädessä. */
export function glovePoint(k: Player): { x: number; y: number; z: number } {
  const v = k.save && !k.throw ? saveBody(k.save, 1).hands[k.save.side || 1] : gloveAt(throwArm(k) ?? 'ball', k.up), c = Math.cos(k.facing), s = Math.sin(k.facing);
  return { x: k.x + ((c * v[0] - s * v[1]) * SPRITE.scale) / PX, y: k.y + ((s * v[0] + c * v[1]) * SPRITE.scale * SPRITE.ground) / PY, z: v[2] };
}
/** Liike kohti paikkaa: vauhti kiihtyy ja hidastuu pehmeästi eikä hypi. */
function glide(k: Player, tx: number, ty: number, speed: number, grip: number) {
  const mx = tx - k.x, my = ty - k.y, d = Math.hypot(mx, my), want = Math.min(speed, d * (grip > 100 ? 60 : 30)), vx = d ? (mx / d) * want : 0, vy = d ? (my / d) * want : 0;
  const ax = vx - k.vx, ay = vy - k.vy, a = Math.hypot(ax, ay), f = a > grip * DT ? (grip * DT) / a : 1;
  k.vx += ax * f; k.vy += ay * f; k.x += k.vx * DT; k.y += k.vy * DT;
  k.stride = (k.stride + Math.hypot(k.vx, k.vy) * DT * (k.up > 0.5 ? 1.9 : 3.4)) % (Math.PI * 2);
}

/** Pallo maalivahdilla: odotus, nousu seisomaan ja avauksen vauhdinotto maalivahdin alueella. */
function stepHolding(w: World, k: Player) {
  const b = w.ball, s = Math.sign(k.homeY), line = s * GOAL.line, c = padOf(w, k.team), h = c?.hold, g = k.throw;
  const stand = g ? g.kind !== 'roll' : !!h && h.t >= PASS.tap;
  k.up = clamp(k.up + (stand ? 6 : -6) * DT, 0, 1);
  if (g) turnTo(k, g.dir, 11); else if (h && Math.hypot(h.aim.x, h.aim.y) > 0.15 && h.aim.y * s < 0.3) turnTo(k, Math.atan2(h.aim.y, h.aim.x), 6); else turnTo(k, (-s * Math.PI) / 2, 4);
  if (g && stand && k.up > 0.6) {
    // Pari askelta vauhtia, mutta alueen reunalla pysähdytään
    const x = clamp(k.x + Math.cos(g.dir), -THROWS.x, THROWS.x), y = line - s * clamp((line - k.y - Math.sin(g.dir)) * s, 0.5, THROWS.y);
    glide(k, x, y, THROWS.step, 22); g.t += DT;
  } else { glide(k, k.x, w.solo ? k.y : line - s * Math.max(THROWS.out, (line - k.y) * s), THROWS.walk, 12); if (g) g.t += DT * (stand ? 0 : 1); }
  const hand = glovePoint(k), f = 1 - Math.exp(-(g ? 30 : 16) * DT);
  b.x += (hand.x - b.x) * f; b.y += (hand.y - b.y) * f; b.z += (hand.z - b.z) * f; b.vx = b.vy = b.vz = 0;
  if (w.solo) return; // yritys on ohi, pallo pysyy maalivahdilla
  if (g) { if (g.t >= THROWS[g.kind]) throwBall(w, k); return; }
  if ((k.hold -= c ? realDT(w) : DT) > 0) return;
  k.hold = 1e-6;
  if (!c || h || !w.ai) { startThrow(w, k, h?.aim ?? { x: 0, y: 0 }, h?.t ?? 0); return; } // syöttönappi ehti jo pohjaan
  k.hold = 0;
  w.event = { type: 'late', team: k.team, time: w.time };
  startRestart(w, other(k.team), b.x || 1, s * GOAL.line, null);
}

/** Torjunnan tapa pallon korkeuden ja etäisyyden mukaan. */
const saveStyle = (high: boolean, far: number): SaveStyle => (high ? (far > 0.85 ? 'reach' : 'glove') : far > 0.95 ? 'wide' : far > 0.5 ? 'leg' : 'hand');

function stepKeeper(w: World, k: Player) {
  const b = w.ball, s = Math.sign(-attackDir(k)); // oman maalin puoli
  const line = s * GOAL.line, base = (-s * Math.PI) / 2, fast = b.kind === 'shot' ? b.fast : 1; // nopeaan vetoon reagoidaan samassa suhteessa nopeammin
  if (k.save && (k.save.t += DT) > SAVING.time) k.save = null;

  if (k.hold > 0 && b.owner !== null && w.players[b.owner] === k) { stepHolding(w, k); return; }
  if (k.throw) { if (!k.throw.gone || (k.throw.t += DT) > THROWS.after) k.throw = null; }

  const rush = w.solo && w.solo.team !== k.team ? clamp((Math.hypot(b.x, b.y - line) - SOLO.close) * SOLO.rush * w.solo.nerve, KEEPER.out, SOLO.out) : KEEPER.out; // rangaistuslaukauksessa tullaan vastaan ja peruutetaan
  const plane = rush !== KEEPER.out || (w.solo && b.owner === null) ? k.y : line - s * KEEPER.out;
  const t = b.vy * s > 0 ? (plane - b.y) / b.vy : -1;
  const px = b.x + b.vx * t;
  const threat = b.owner === null && t > 0 && t < 1.2 && Math.hypot(b.vx, b.vy) > 7 && Math.abs(px) < 1.9;
  let tx: number, ty = plane, speed = (w.solo ? SOLO.walk : KEEPER.walk) * (1 + EDGE.walk * edge(k, PLACING));
  if (threat) {
    if (k.react === 0) k.react = -random(w) * KEEPER.slow; // reagointi vaihtelee
    k.react += DT * fast;
    if (k.react < KEEPER.reaction * (1 - MISFIT.read * (w.ball.shot?.ease ?? 0)) * (1 - EDGE.reflex * edge(k, REFLEX))) tx = k.x;
    else {
      tx = clamp(px, -1.15, 1.15); speed = KEEPER.lunge * fast * (1 + EDGE.lunge * edge(k, REFLEX));
      const dx = px - k.x, z = b.z + b.vz * t - (TUNE.gravity * t * t) / 2;
      if (!k.save?.side && Math.abs(dx) > 0.2 && t < 0.35) k.save = { side: dx * -Math.sin(k.facing) > 0 ? 1 : -1, high: z > 0.55, t: 0, style: saveStyle(z > 0.55, Math.abs(dx)) };
      else if (!k.save && t < 0.22) k.save = { side: 0, high: z > 0.5, t: 0, style: z > 0.5 ? 'chest' : 'drop' };
    }
  } else {
    k.react = 0;
    // Peitä kulma: maalin keskeltä kohti palloa
    const dx = b.x, dy = b.y - line, d = Math.hypot(dx, dy) || 1;
    tx = clamp((dx / d) * 1.05, -0.85, 0.85);
    ty = line - s * Math.max(0.4, (Math.abs(dy) / d) * rush);
  }
  // Avauksen jälkeen juostaan pystyssä takaisin maalille, vedon tullessa laskeudutaan heti
  const away = !w.solo && !threat && (k.throw !== null || Math.hypot(tx - k.x, ty - k.y) > (k.up > 0.5 ? 0.35 : 1.1));
  k.up = clamp(k.up + (away ? 5 : threat ? -12 : -6) * DT, 0, 1);
  if (k.throw) glide(k, k.x, k.y, 0, 12); else glide(k, tx, ty, k.up > 0.5 && !threat ? 4.6 : speed, threat ? 600 : 45); // torjuntaan lähdetään heti täydellä vauhdilla
  if (!k.save?.side) { if (k.throw) turnTo(k, k.throw.dir, 8); else turnTo(k, base + clamp(angleDiff(Math.atan2(b.y - k.y, b.x - k.x), base), -0.9, 0.9), 6); }

  // Hidas irtopallo jalkojen juuressa: ota kiinni
  if (b.owner === null && k.noTouch <= 0 && Math.hypot(b.vx, b.vy) < 5 && b.z < 1 && Math.hypot(b.x - k.x, b.y - k.y) < 0.8) grab(w, k);
}

function grab(w: World, k: Player) {
  touch(w, k);
  k.hold = padOf(w, k.team) ? KEEPER.wait : KEEPER.holdTime; w.ball.owner = w.players.indexOf(k); w.setPlay = null; w.passTarget = null; w.passPoint = null; w.ball.curve = 0; w.ball.lob = false; w.ball.rim = 0;
  w.ball.last = k.team; w.ball.direct = false; w.ball.hop = 0; k.throw = null;
}

function keeperBlocks(w: World, k: Player): boolean {
  const b = w.ball, s = Math.sign(k.homeY);
  if (k.noTouch > 0 || b.vy * s <= 0 || b.z > KEEPER.top) return false;
  const dx = b.x - k.x, ax = Math.abs(dx);
  // Terävästä kulmasta tuleva veto kulkee maalivahdin kyljen ohi: peittää etutolpan
  const sharp = b.kind === 'shot' && Math.abs(b.vx) > 1.5 * Math.abs(b.vy) && ax < KEEPER.body && Math.abs(b.y - k.y) < KEEPER.post;
  if (!sharp && Math.abs(b.y - k.y) > 0.2) return false;
  const armSide = k.save && (dx * -Math.sin(k.facing) > 0 ? 1 : -1) === k.save.side;
  const armZ = k.save && (k.save.high ? b.z > 0.4 : b.z < 0.7);
  const near = b.kind === 'shot' ? clamp((b.zone - 0.72) / 0.08, 0, 1) : 0, far = b.kind === 'shot' && b.zone >= 0.5 ? 1 - near : 0;
  if (!sharp && ax > KEEPER.body + KEEPER.nearBody * near && !(armSide && armZ && ax < KEEPER.arm + KEEPER.nearArm * near)) return false;
  // Matala veto voi mennä jalkojen välistä
  const legs = b.kind === 'shot' && b.z < 0.35 && ax < 0.16;
  const sure = b.kind === 'shot' ? 1 - MISFIT.slip * (b.shot?.ease ?? 0) : 1; // väärällä paikalla pelaavan veto on helpompi torjua
  if (random(w) < sure * ((legs ? KEEPER.legs - (KEEPER.legs - KEEPER.nearLegs) * near : KEEPER.slip - (KEEPER.slip - KEEPER.nearSlip) * near) + KEEPER.farSlip * far + (b.kind === 'shot' ? (k.team === 'away' ? levelOf(w).keeper : levelOf(w).keeper < 0 ? levelOf(w).keeper * 0.5 : -Math.min(KEEPER.own, levelOf(w).keeper * 0.5)) : 0) - (b.kind === 'shot' ? EDGE.slip * edge(k, REFLEX) + EDGE.placed * edge(k, PLACING) : 0))) { k.noTouch = 0.3; return false; } // lipsahtaa läpi
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 10) w.event = { type: 'save', team: k.team, time: w.time };
  if (b.kind === 'shot' && b.shot && !b.shot.counted && b.shot.team !== k.team) { b.shot.counted = true; countShot(w, b.shot.team, b.shot.number); credit(w, k, 'saves'); }
  if (!k.save && speed > 8) k.save = { side: 0, high: b.z > 0.5, t: SAVING.start, style: b.z > 0.5 ? 'chest' : 'drop' };
  // Liimaus: käteen tai syliin tuleva veto jää useammin kiinni, hyvältä torjujalta vielä useammin
  const glove = b.kind === 'shot' && b.z > 0.38, grip = (glove ? (speed < 20 ? KEEPER.gloveSlow : KEEPER.gloveFast) : speed < 20 ? KEEPER.grabSlow : KEEPER.grabFast) * (glove ? 1 + 0.3 * edge(k, REFLEX) : 1);
  if (random(w) < (b.kind !== 'shot' && speed < 12 ? 0.6 : grip)) { const e = w.event; grab(w, k); if (b.kind === 'shot' && speed > 10 && e) e.grip = true; return true; }
  // Kimmoke
  b.vy = -s * speed * (0.18 + random(w) * 0.2);
  b.vx = (Math.sign(dx) || 1) * speed * (0.1 + random(w) * 0.25);
  b.vz = 0.5 + random(w) * 2.8; b.last = k.team; b.direct = false; deflect(w); k.noTouch = 0.4;
  return true;
}

// ---------- Vapaa pallo ----------
/** Kimmoke katkaisee syötön: ohjaus palaa pelaajalle. */
function deflect(w: World) {
  const b = w.ball;
  b.kind = 'loose'; b.curve = 0; b.lob = false; b.rim = 0; b.bank = 0; b.hop = 0; w.passTarget = null; w.passPoint = null;
}

const SUBSTEPS = 6; // kova laukaus ei saa hypätä maalivahdin tai tolpan läpi

function stepFreeBall(w: World) {
  const b = w.ball, fast = b.kind === 'shot' ? b.fast : 1, steps = Math.round(SUBSTEPS * fast);
  for (let n = 0; n < steps && b.owner === null; n++) {
    if (fast > 1 && b.kind !== 'shot' && n >= SUBSTEPS) return; // kimmonnut pallo jatkaa tavallista vauhtia
    const dt = (DT * (b.kind === 'shot' ? fast : 1)) / (b.kind === 'shot' ? steps : SUBSTEPS);
    const fromY = b.y;
    if (b.z > 0 || b.vz > 0) {
      b.vz -= TUNE.gravity * dt; b.z += b.vz * dt;
      if (b.z <= 0) {
        const landed = b.lob;
        if (b.lob) { b.lob = false; b.vx *= 0.4; b.vy *= 0.4; } // pitkä pallo pysähtyy lähelle tulopaikkaa
        b.z = 0; b.vz = b.vz < -1.6 ? (landed ? Math.min(3.2, -b.vz * 0.45) : -b.vz * TUNE.floorBounce) : 0; if (b.hop) { b.vz = b.hop; b.hop = 0; } b.vx *= 0.93; b.vy *= 0.93; }
      if (b.curve) {
        const v = Math.hypot(b.vx, b.vy) || 1, ax = (-b.vy / v) * b.curve * dt, ay = (b.vx / v) * b.curve * dt;
        b.vx += ax; b.vy += ay;
      }
    } else {
      const f = Math.exp(-(b.rim > 0 ? PASS.rimFriction : TUNE.ballFriction) * dt);
      b.vx *= f; b.vy *= f;
    }
    b.x += b.vx * dt; b.y += b.vy * dt;

    // Maaliviivan ylitys edestä
    const s = Math.sign(b.y), post = GOAL.halfW - TUNE.ballRadius * 0.5;
    if (Math.abs(fromY) < GOAL.line && Math.abs(b.y) >= GOAL.line && Math.abs(b.x) < GOAL.halfW + 0.12 && b.z < GOAL.height + 0.08) {
      if (Math.abs(b.x) < post && b.z < GOAL.height - 0.06) {
        const team: Team = s < 0 || w.roam ? 'home' : 'away';
        if (w.solo?.end) { b.y = s * (GOAL.line - 0.02); b.vx = b.vy = 0; return; } // yritys oli jo ohi
        if (b.direct) {
          w.event = { type: 'nogoal', team, time: w.time };
          grab(w, w.players.find((p) => p.role === 'G' && p.team !== team)!);
          return;
        }
        if (!w.shootout) { w.score[team]++; planGoal(w, team); }
        // Maali päättää vastustajan vanhimman jäähyn
        const k = w.penalties.find((q) => q.team !== team);
        if (k) endPenalty(w, k); w.goalTimer = w.shootout ? SHOOTOUT.party : w.roam ? ROAM.goal : 3.2; w.event = { type: 'goal', team, time: w.time };
        // Tekijä on viimeksi palloa pelannut kentällä oleva, muuten lähin
        const can = w.players.map((_, i) => i).filter((i) => w.players[i].team === team && w.players[i].role !== 'G' && !w.players[i].out), last = w.touched[team];
        w.scorer = last !== null && can.includes(last) ? last : can.sort((i, j) => Math.hypot(w.players[i].x - b.x, w.players[i].y - b.y) - Math.hypot(w.players[j].x - b.x, w.players[j].y - b.y))[0] ?? null;
        countGoal(w, team);
        for (const p of w.players) { p.block = null; p.charge = null; p.deke = null; p.tackle = null; }
        return;
      }
      b.y = s * (GOAL.line - 0.02); b.vy *= -0.55; b.vx += (random(w) - 0.5) * 8;
      deflect(w);
      w.event = { type: 'post', team: s < 0 || w.roam ? 'home' : 'away', time: w.time };
    }
    // Maalin takaa eteen nostettu pallo nousee maalin yli, muut kimpoavat verkosta
    const lifted = b.lob && b.vz > 0 && b.vy * Math.sign(b.y) < 0 && Math.abs(b.vy) > Math.abs(b.vx);
    if (b.z < GOAL.height && !lifted && Math.abs(b.y) > GOAL.line && keepOutOfGoals(b, TUNE.ballRadius, 0.35)) deflect(w);
    if (b.rim > 0) {
      // Laitasyöttö liukuu laitaa pitkin eikä kimpoa siitä
      const v = Math.hypot(b.vx, b.vy);
      b.rim -= v * dt;
      if (keepInRink(b, TUNE.ballRadius, 0)) { const n = Math.hypot(b.vx, b.vy) || 1; b.vx *= v / n; b.vy *= v / n; }
    } else if (b.bank > 0 && b.z < OVER.height && keepInRink(b, TUNE.ballRadius, TUNE.boards)) {
      b.bank--; // syöttö laidan kautta jatkuu syöttönä
    } else {
      // Tarpeeksi korkealla laitaan tuleva pallo menee yli, reunaan osuva joskus
      if (b.z > OVER.height && rinkDistance(b.x, b.y) + TUNE.ballRadius > 0 && (b.z > OVER.sure || random(w) < OVER.rim)) {
        if (w.roam) { keepInRink(b, TUNE.ballRadius + 0.3, 0); Object.assign(b, { z: 0, vx: 0, vy: 0, vz: 0 }); deflect(w); return; } // harjoituksessa pallo jää laidan viereen
        const team: Team = b.last === 'home' ? 'away' : 'home';
        w.event = { type: 'out', team, time: w.time };
        startRestart(w, team, b.x, b.y, { x: b.x, y: b.y, z: b.z, vx: b.vx * 0.8, vy: b.vy * 0.8, vz: b.vz });
        return;
      }
      if (keepInRink(b, TUNE.ballRadius, TUNE.boards)) deflect(w);
    }

    for (const p of w.players) {
      if (p.role === 'G') { if (keeperBlocks(w, p)) break; continue; }
      if (p.block && b.kind === 'shot' && p.team !== b.last && p.noTouch <= 0 && b.z < BLOCK.height && Math.hypot(p.x - b.x, p.y - b.y) < BLOCK.width) {
        if (random(w) > BLOCK.chance * (1 - 0.25 * tiredness(p)) * (1 + EDGE.block * edge(p, READ))) { p.noTouch = 0.3; continue; } // menee ohi
        const v = Math.hypot(b.vx, b.vy);
        knock(w, p.team, Math.atan2(-b.vy, -b.vx) + (random(w) - 0.5) * 2.4, v * (0.12 + random(w) * 0.2));
        b.vz = random(w) * 3; p.noTouch = 0.15;
        w.event = { type: 'block', team: p.team, time: w.time }; credit(w, p, 'blocks');
        break;
      }
      // Laukaus osuu vastustajan jalkoihin. Harjoituksessa vastustaja on pelkkä este.
      if (w.ai ? p.team === b.last || b.kind !== 'shot' || p.noTouch > 0 || b.z > 1 : p.team === 'home' || b.z > 1.7) continue;
      const wide = w.ai ? 0.32 : 0.42;
      const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1e-6;
      if (d < wide) {
        b.x = p.x - (dx / d) * wide; b.y = p.y - (dy / d) * wide;
        bounce(b, dx / d, dy / d, 0.35); b.last = p.team; b.direct = false; b.vz += random(w) * 4; deflect(w);
      }
    }
  }
}

/** Maalin jälkeen pallo jää verkkoon. */
function ballInNet(b: Ball) {
  const s = Math.sign(b.y);
  b.vx *= 0.85; b.vy *= 0.85; b.vz -= TUNE.gravity * DT;
  b.x = clamp(b.x + b.vx * DT, -GOAL.halfW + 0.2, GOAL.halfW - 0.2);
  b.y = s * clamp(Math.abs(b.y + b.vy * DT), GOAL.line + 0.1, GOAL.line + GOAL.depth - 0.2);
  b.z = Math.max(0, b.z + b.vz * DT);
}

function tryPickup(w: World, inputs: Inputs) {
  const b = w.ball, speed = Math.hypot(b.vx, b.vy);
  if (b.owner !== null || speed > TUNE.catchSpeed || (b.kind === 'shot' && speed > 9)) return;
  let best = 1e9, pick = -1;
  w.players.forEach((p, i) => {
    if ((p.team === 'away' && !w.ai) || p.role === 'G' || p.noTouch > 0) return;
    if (b.lob && b.vz > 0 && p.team === b.last) return; // oma ei nappaa pitkää palloa heti lähdössä
    // Suoraan ilmasta ylettyy korkeammalle kuin haltuunotossa
    const c = padOf(w, p.team), high = c?.controlled === i ? c.volley !== null : w.passTarget === i;
    if (b.z > (high ? 1.4 : 0.8)) return;
    const blade = bladePoint(p);
    const body = Math.hypot(p.x - b.x, p.y - b.y), d = Math.min(body, Math.hypot(blade.x - b.x, blade.y - b.y));
    // Vastustajan kova syöttö katkeaa vain, jos se tulee melkein lapaan
    if (b.kind === 'pass' && b.last !== p.team && speed > 8 && d > 0.5 - (0.5 - CRISP.steal) * b.crisp) return;
    if ((body < TUNE.reach || d < TUNE.pickup) && d < best) { best = d; pick = i; }
  });
  if (pick < 0) return;
  const p = w.players[pick], c = padOf(w, p.team), input = inputs[p.team], auto = c?.controlled !== pick, fromPass = b.kind === 'pass' && b.last === p.team;
  // Odottava laukaus lähtee, vaikka pallon saisi toinen oma pelaaja kuin aiottu vastaanottaja
  const meant = c !== null && w.passTarget !== null;
  const move = auto && !meant ? undefined : c?.volley?.move, aim = c?.volley?.aim ?? input;
  const touch = move === 'passLow' || move === 'passHigh'; // yhden kosketuksen syöttö ei karkaa lavasta
  // Kova syöttö voi pompata lavasta, väsyneeltä useammin
  const set = fromPass && !b.lob && w.setPlay?.team === p.team && w.setPlay.target === pick; // vaparin syöttö tulee valmiiseen lapaan
  if (!touch && !set && b.kind === 'pass' && speed > 12 + (b.last === p.team ? 5 * b.crisp : 0) && random(w) < (OVER.touch + OVER.tiredTouch * tiredness(p)) * (b.last === p.team ? 1 - 0.7 * b.crisp : 1)) {
    const v = speed * 0.6;
    knock(w, p.team, Math.atan2(b.vy, b.vx) + (random(w) - 0.5) * 1.2, v);
    b.vz = 4 + random(w) * 2.5; b.z = Math.max(b.z, 0.05); p.noTouch = 0.4;
    return;
  }
  const from = { vx: b.vx, vy: b.vy, z: b.z };
  take(w, pick);
  w.ready = null; if (w.guest) w.guest.ready = null;
  if (c) c.volley = null;
  const down = -attackDir(p); // oman maalin suunta
  if (BACK.on && fromPass && !move && from.vy * down > BACK.down * Math.hypot(from.vx, from.vy) && p.y * down < BACK.depth) {
    if (c && input.y * down > 0.3) c.settle = { slot: pick, until: w.time + 0.6, hold: { x: input.x, y: input.y } };
    p.ai.back = p.role === 'LD' || p.role === 'RD';
  }
  if (c) c.ready = set && !move ? { slot: pick, at: w.time, from, hold: { x: input.x, y: input.y } } : null;
  if (move === 'shoot') directShot(w, p, from, fromPass, input);
  else if (touch) pass(w, p, move, aim, 0, true);
  else if (w.ai && auto && fromPass && !c
    && (w.setPlay?.team === p.team ? random(w) < SETPLAY.oneTimer : goodDirectShot(p) ? random(w) < 0.4 : atPoint(w, p) && random(w) < CORNER.slap)) {
    directShot(w, p, from, true, { x: pickCorner(w, p.team), y: attackDir(p) });
  } else b.vz = 0;
}

const goodDirectShot = (p: Player) => {
  const d = GOAL.line - p.y * attackDir(p);
  return d > 1 && d < 8 && Math.abs(p.x) < d;
};

function carry(w: World) {
  const b = w.ball, p = w.players[b.owner!];
  if (p.hook) return; // ilmaveivissä pallo on lavan päällä
  // Lapa ei ulotu laidan tai maalin läpi, joten pallo jää niiden eteen.
  const blade = { ...bladePoint(p), vx: 0, vy: 0 };
  keepOutOfGoals(blade, TUNE.ballRadius, 0);
  keepInRink(blade, TUNE.ballRadius, 0);
  if (Math.hypot(blade.x - b.x, blade.y - b.y) > TUNE.lose) { b.owner = null; b.kind = 'loose'; return; }
  const f = 1 - Math.exp(-TUNE.stick * DT);
  const nx = b.x + p.vx * DT + (blade.x - b.x - p.vx * DT) * f;
  const ny = b.y + p.vy * DT + (blade.y - b.y - p.vy * DT) * f;
  b.vx = (nx - b.x) / DT; b.vy = (ny - b.y) / DT;
  b.x = nx; b.y = ny; b.z *= 0.7; b.vz = 0;
  keepOutOfGoals(b, TUNE.ballRadius, 0.4);
  keepInRink(b, TUNE.ballRadius, 0.7);
}

/** Vapaalyönnissä ohjattavakin juoksee paikalleen, jos nuolia ei paineta. */
const takesSpot = (w: World, c: Pad, input: Input) => !!w.restart?.spots[c.controlled] && Math.hypot(input.x, input.y) < 0.15;
/** Syötön suuntaan pohjaan jäänyt nuoli ei ohjaa vastaanottajaa eikä hänen laukaustaan. Uusi suunta, syöttö tai aikaraja palauttaa ohjauksen heti. */
function settled(w: World, c: Pad, input: Input): Input {
  const q = c.settle;
  if (!q) return input;
  if (w.ball.owner === q.slot && !input.passLow && !input.passHigh && (w.time < q.until || w.players[q.slot].charge) && Math.hypot(input.x - q.hold.x, input.y - q.hold.y) < 0.2) {
    q.hold = { x: input.x, y: input.y }; // tatin hidas ajautuminen ei ole uusi suunta
    return { ...input, x: 0, y: 0 };
  }
  c.settle = null;
  return input;
}
/** Yksi askel. guestInput = vierasjoukkuetta ohjaavan näppäimet, merkitsee vain kaksinpelissä (w.guest). */
// ---------- Rangaistuslaukaus ----------
/** stage: ready = pallo keskipisteessä, laukoja saa lähteä milloin haluaa. best = pisin eteneminen (m), still = aika ilman etenemistä (s), away = aika vedosta (s), nerve = kuinka rohkeasti maalivahti tulee vastaan, plan = tietokoneen aie (0-1). */
export type Solo = { team: Team; slot: number; stage: 'ready' | 'live'; best: number; still: number; away: number; nerve: number; plan: number; end: 'goal' | 'save' | 'miss' | 'halt' | null };
/** back = kuinka paljon laukoja saa palata (m), still = kuinka kauan saa olla etenemättä (s), away = vedon enimmäisaika (s). Maalivahti: out = enintään näin kaukana viivasta (m), rush = osuus pallon etäisyydestä, close = tästä lähempänä viivan tuntumassa (m), walk = jalkojen nopeus (m/s), reach ja poke = pallon pelaaminen laukojan lavalta: etäisyys (m) ja yleisyys sekunnissa vaikealla tasolla. */
export const SOLO = { back: 0.45, still: 1.2, away: 2.5, out: 1.9, rush: 0.22, close: 3, walk: 4, reach: 1.7, poke: 1.8 };

/** Laukoja lähtee keskipisteestä yksin maalivahtia vastaan. Muut siirtyvät omalle puolelle laidoille. */
export function startSolo(w: World, team: Team, slot: number) {
  const g = goalDir(team), p = w.players[slot], c = seat(w, team);
  w.draw = null; w.restart = null; w.setPlay = null; w.goalTimer = 0; w.passTarget = null; w.passPoint = null;
  w.players.forEach((q, i) => {
    Object.assign(q, { vx: 0, vy: 0, charge: null, deke: null, hook: null, swing: null, block: null, tackle: null, save: null, up: 0, throw: null, hold: 0, stun: 0, down: 0, noTouch: 0, react: 0, changing: false, next: null });
    if (q.role === 'G') { q.x = 0; q.y = q.homeY; return; }
    const n = i % 6;
    q.x = i < 6 ? -8.6 : 8.6; q.y = -g * (4 + n * 1.7); q.facing = Math.atan2(-q.y, -q.x);
  });
  Object.assign(p, { x: 0, y: -g * 0.9, facing: Math.atan2(g, 0), noTouch: 0 });
  Object.assign(w.ball, { ...bladePoint(p), z: 0, vx: 0, vy: 0, vz: 0, owner: slot, last: team, kind: 'loose', shot: null, curve: 0, lob: false, rim: 0, bank: 0, direct: false, fire: false });
  if (c) c.controlled = slot;
  w.solo = { team, slot, stage: 'ready', best: p.y * g, still: 0, away: 0, nerve: 0.4 + random(w) * 0.8, plan: random(w), end: null };
}

/** Vain laukoja pelaa, eikä hän voi syöttää eikä harhauttaa napilla. Lähtö: suunta kohti maalia tai veto. */
function soloInput(w: World, team: Team, input: Input): Input {
  const s = w.solo;
  if (!s) return input;
  if (s.team !== team || s.end || w.ball.owner !== s.slot) return IDLE;
  if (s.stage === 'ready') {
    if (input.y * goalDir(team) < 0.3 && !input.shoot) return IDLE;
    s.stage = 'live';
  }
  return { x: input.x, y: input.y, sprint: input.sprint, shoot: input.shoot };
}

/** Yritys päättyy maaliin, torjuntaan, ohi menneeseen vetoon tai siihen, ettei pallo enää etene. Riporia ei pelata. */
function stepSolo(w: World, s: Solo) {
  judgeSolo(w, s);
  const k = w.shootout;
  if (!k || !s.end) return;
  if (k.wait === 0) { k.kicks[s.team].push(s.end === 'goal'); k.wait = SHOOTOUT.wait; }
  else if (w.goalTimer <= 0 && (k.wait -= DT) <= 0) nextKick(w);
}
function judgeSolo(w: World, s: Solo) {
  const b = w.ball, g = goalDir(s.team), ahead = b.y * g;
  if (s.stage === 'ready') { // tietokone lähtee hetken päästä itse
    if (!padOf(w, s.team) && (s.still += DT) > SHOOTOUT.ready) { s.stage = 'live'; s.still = 0; }
    return;
  }
  if (b.owner !== s.slot) w.players[s.slot].noTouch = 1; // ripallo ei ole laukojan, ei myöskään yrityksen jälkeen
  if (s.end) return;
  if (w.goalTimer > 0) { s.end = 'goal'; return; }
  if (b.owner === s.slot) {
    // Eteneminen lasketaan pelaajasta, koska pallo käy harhautuksessa takana
    const p = w.players[s.slot], at = p.y * g, k = w.players.find((q) => q.role === 'G' && q.team !== s.team)!;
    if (at > s.best + 0.01) { s.best = at; s.still = 0; } else s.still += DT;
    if (at < s.best - SOLO.back || s.still > SOLO.still || ahead > GOAL.line) { s.end = 'halt'; return; }
    const rate = SOLO.poke * (k.team === 'away' && !w.guest ? 1 - levelOf(w).keeper * 4 : 1);
    if (Math.hypot(b.x - k.x, b.y - k.y) < SOLO.reach && ahead < GOAL.line - 0.3 && random(w) < rate * DT) {
      const side = Math.sign(b.x - k.x) || 1;
      k.save = { side: (b.x - k.x) * -Math.sin(k.facing) > 0 ? 1 : -1, high: false, t: 0, style: 'hand' }; p.charge = null; p.deke = null; p.noTouch = 1;
      knock(w, s.team, Math.atan2(-g * 0.6, side), 5 + random(w) * 3); b.last = k.team;
      w.event = { type: 'save', team: k.team, time: w.time }; s.end = 'save';
    }
    return;
  }
  s.away += DT;
  if (b.last !== s.team) s.end = 'save';
  else if (b.vy * g <= 0 || Math.hypot(b.vx, b.vy) < 1.5 || ahead > GOAL.line + 0.1 || s.away > SOLO.away) s.end = 'miss';
}

// ---------- Rangaistuslaukauskilpailu ----------
/** order = kunkin joukkueen laukojien numerot, kicks = tulokset järjestyksessä, wait = tauko yrityksen jälkeen (s). */
export type Shootout = { turn: Team; order: Record<Team, number[]>; kicks: Record<Team, boolean[]>; wait: number; winner: Team | null };
/** best = näin monen vedon jälkeen aletaan ratkaista pari kerrallaan. Ajat sekunteina. */
export const SHOOTOUT = { best: 5, wait: 1.5, party: 2.4, ready: 1.2 };
/** Voittaja, kun toinen ei enää voi tavoittaa: ensin paras viidestä, sitten ensimmäinen ero täyden parin jälkeen. */
export function shootoutWinner(kicks: Record<Team, boolean[]>): Team | null {
  const goals = (t: Team) => kicks[t].filter(Boolean).length, target = Math.max(SHOOTOUT.best, kicks.home.length, kicks.away.length), left = (t: Team) => target - kicks[t].length;
  for (const t of ['home', 'away'] as Team[]) if (goals(t) > goals(other(t)) + left(other(t))) return t;
  return null;
}
function startShootout(w: World) {
  for (const k of [...w.penalties]) endPenalty(w, k); // jäähyt päättyvät jatkoaikaan
  for (const team of ['home', 'away'] as Team[]) settle(w, team);
  for (const q of [...w.players, ...w.bench.home, ...w.bench.away]) q.energy = 1;
  // Kaikki kenttäpelaajat vetävät kerran ennen kuin kierros alkaa alusta: hyökkääjät ensin
  const order = (team: Team) => { const all = [...w.players.filter((p) => p.team === team && p.role !== 'G'), ...w.bench[team]]; return [...all.filter((q) => !isBack(q.place)), ...all.filter((q) => isBack(q.place))].map((q) => q.number); };
  w.shootout = { turn: random(w) < 0.5 ? 'home' : 'away', order: { home: order('home'), away: order('away') }, kicks: { home: [], away: [] }, wait: 0, winner: null };
  w.event = null; setKicker(w);
}
function setKicker(w: World) {
  const { turn, order, kicks } = w.shootout!, number = order[turn][kicks[turn].length % order[turn].length], bench = w.bench[turn];
  let slot = w.players.findIndex((p) => p.team === turn && p.number === number);
  if (slot < 0) { // penkiltä omalle paikalleen
    const k = bench.findIndex((q) => q.number === number), q = bench[k], p = w.players[(slot = (turn === 'home' ? 0 : 6) + q.place)];
    bench[k] = identity(p); Object.assign(p, q);
  }
  startSolo(w, turn, slot);
}
function nextKick(w: World) {
  const s = w.shootout!; s.wait = 0; w.goalTimer = 0; w.event = null; w.scorer = null;
  s.winner = shootoutWinner(s.kicks);
  if (!s.winner) { s.turn = other(s.turn); setKicker(w); return; }
  w.score[s.winner]++; w.solo = null; w.over = true; // voittajalle kirjataan yksi maali
  Object.assign(w.ball, { owner: null, kind: 'loose', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
  for (const p of w.players) { p.hold = 0; p.save = null; p.charge = null; }
}

export function step(w: World, input: Input, guestInput: Input = IDLE) {
  const inputs: Inputs = { home: input, away: guestInput };
  const seen = () => { w.prev = { ...input }; if (w.guest) w.guest.prev = { ...guestInput }; };
  w.time += DT;
  if (w.roam) guideRoam(w);
  for (const team of humans(w)) inputs[team] = soloInput(w, team, settled(w, padOf(w, team)!, inputs[team]));
  stepBoxes(w);
  if (w.over) { stepBreak(w); return; }
  if (w.booking) stepBooking(w);
  stepRef(w);
  if (w.breakTime > 0) {
    w.breakTime += DT; stepBreak(w);
    if (w.autopilot && w.breakTime > MATCH.pause) nextPeriod(w);
    seen();
    return;
  }
  if (w.draw) { stepBench(w); stepDraw(w, inputs); return; }
  // Kello käy vain pelin ollessa käynnissä
  if (w.ai && !w.solo && w.goalTimer <= 0 && !w.restart && (w.clock -= realDT(w) * clockRate(w)) <= 0) { endPeriod(w); return; }
  if (w.ai && w.goalTimer <= 0 && !w.restart) for (const k of w.penalties) if ((k.left -= realDT(w)) <= 0) endPenalty(w, k);
  if (w.goalTimer <= 0 && !w.restart) for (const p of w.players) if (p.star > 0 && !p.out) p.star = Math.max(0, p.star - realDT(w)); // katkoilla ja penkillä aika ei kulu
  const celebrating = w.goalTimer > 0;
  if (w.setPlay && ((w.setPlay.t -= DT) <= 0 || celebrating)) w.setPlay = null;
  if (celebrating) {
    if ((w.goalTimer -= DT) <= 0) { if (w.roam) grab(w, w.players.find((p) => p.role === 'G' && p.homeY * w.ball.y > 0)!); else if (w.shootout) nextKick(w); else if (w.period > MATCH.periods) w.over = true; else faceoff(w); return; }
    ballInNet(w.ball);
    for (const team of humans(w)) if (inputs[team].change && !padOf(w, team)!.prev.change) askChange(w, team); // vaihdon voi pyytää myös maalin jälkeen
    seen();
  } else for (const team of humans(w)) control(w, team, inputs[team]);

  const auto = { home: false, away: false }; // pelaaja juoksee itse: nuolet tähtäävät maalivahdin syöttöä, syöttö on tulossa tai paikka vaparissa odottaa
  if (!celebrating) for (const team of humans(w)) { const c = padOf(w, team)!; auto[team] = keeperHolds(w, team) || autoRun(w, c, inputs[team]) || takesSpot(w, c, inputs[team]); }

  const energy = w.autopilot ? null : w.players.map((p) => p.energy);
  // Kaksinpelissä joukkueet liikkuvat ensimmäisenä vuorotellen
  const first = w.guest && Math.round(w.time / DT) % 2 ? 6 : 0;
  w.players.forEach((_, n) => {
    const i = (n + first) % 12, p = w.players[i];
    if (p.hook && w.ball.owner !== i) p.hook = null;
    if (p.out) { p.energy = Math.min(1, p.energy + ENERGY.bench * DT); p.noTouch = 1; return; }
    p.noTouch = Math.max(0, p.noTouch - DT);
    p.dekeWait = Math.max(0, p.dekeWait - DT);
    p.pokeWait = Math.max(0, p.pokeWait - DT);
    p.stun = Math.max(0, p.stun - DT);
    p.cut = Math.max(0, p.cut - DT);
    p.tackleWait = Math.max(0, p.tackleWait - DT);
    if (p.down > 0) {
      const f = Math.exp(-4.5 * DT);
      p.down = Math.max(0, p.down - DT);
      p.vx *= f; p.vy *= f; p.x += p.vx * DT; p.y += p.vy * DT;
      return;
    }
    if (p.swing && (p.swing.t += DT) > 0.28) p.swing = null;
    if (p.block) {
      const k = p.block;
      if (w.restart?.wall.includes(i)) k.t = 0; // muuri pysyy, kunnes pallo lähtee
      k.hold &&= isHuman(w, p) && !!inputs[p.team].deke;
      if ((k.t += DT) > BLOCK.max || (!k.hold && k.t > BLOCK.min)) { p.block = null; p.stun = BLOCK.rise; }
    }
    if (celebrating && w.drill) { if (p.role !== 'G') movePlayer(p, !w.roam ? IDLE : i === w.controlled ? inputs.home : roamCommand(w, i)); return; } // harjoituksessa ei tuuleteta
    if (celebrating) { celebrate(w, p, i); return; }
    if (p.role === 'G') { stepKeeper(w, p); return; }
    if (w.solo && w.solo.slot !== i) { // muut katsovat laidalta
      const a = Math.atan2(w.ball.y - p.y, w.ball.x - p.x); p.noTouch = 1;
      if (Math.abs(angleDiff(a, p.facing)) > 0.25) turnTo(p, a, 4);
      return;
    }
    if (p.hook) { stepHook(w, p); return; }
    if (w.gab.now?.slot === i) {
      const r = w.ref, d = Math.hypot(p.x - r.x, p.y - r.y) || 1e-6;
      p.changing = false; p.next = null; p.block = null;
      if (walkTo(p, { x: r.x + ((p.x - r.x) / d) * 1.1, y: r.y + ((p.y - r.y) / d) * 1.1 }, TUNE.run * 0.9)) p.facing = Math.atan2(r.y - p.y, r.x - p.x);
      return;
    }
    if (p.team === 'away' && !w.ai) { // harjoitus: vastustajat vain seisovat
      const a = Math.atan2(w.ball.y - p.y, w.ball.x - p.x);
      if (Math.abs(angleDiff(a, p.facing)) > 0.25) turnTo(p, a, 4);
      return;
    }
    const c = padOf(w, p.team), mine = c?.controlled === i, taking = w.restart?.taker === i;
    if (mine && taking && w.restart!.stage === 'ready') aimHitIn(p, inputs[p.team]);
    else if (c && mine && !taking && !auto[p.team] && (!p.changing || w.ball.owner === i)) movePlayer(p, standing(w, c, inputs[p.team]) ? IDLE : steer(w, c, p, inputs[p.team]), sprintCost(w, p));
    else obey(w, i);
    if (!mine) {
      if (Math.hypot(p.vx, p.vy) < 0.5 && !p.swing) {
        const a = Math.atan2(w.ball.y - p.y, w.ball.x - p.x);
        if (Math.abs(angleDiff(a, p.facing)) > 0.25) turnTo(p, a, 6);
      }
      return;
    }
  });
  // Helpommilla tasoilla omat väsyvät hitaammin
  if (tireless(w, 'away')) for (const p of [...w.players.slice(6, 11), ...w.bench.away]) p.energy = 1;
  if (energy && levelOf(w).energy === 0) for (const p of [...w.players.slice(0, 5), ...w.bench.home]) p.energy = 1;
  else if (energy) for (let i = 0; i < 5; i++) { const p = w.players[i], lost = energy[i] - p.energy; if (lost > 0) p.energy = Math.max(0, p.energy + lost * (1 - levelOf(w).energy)); }
  if (!celebrating) stepTackles(w);
  if (!celebrating && !w.restart && !w.solo) for (const team of humans(w)) autoSwitch(w, padOf(w, team)!);
  if (!w.solo) stepBench(w);
  if (!celebrating && !w.restart) bumpBall(w);
  separate(w);
  for (const p of w.players) if (p.role !== 'G' && !p.out) {
    keepOutOfGoals(p, TUNE.radius, 0);
    keepInRink(p, TUNE.radius, 0);
  }
  if (celebrating) return;
  stepLinger(w);
  if (w.restart) {
    stepRestart(w);
    if (w.ball.owner === null) return;
  }
  tryCut(w);
  tryPickup(w, inputs);
  if (w.ball.owner === null) stepFreeBall(w);
  else if (w.players[w.ball.owner].role !== 'G') carry(w);
  if (w.solo) stepSolo(w, w.solo);
}
