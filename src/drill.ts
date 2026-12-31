// Harjoittelu: samaa erikoistilannetta toistetaan sarjana. Joka toisto alkaa valmiista asetelmasta ja päättyy tulokseen.
import { tx } from './lang.ts';
import { GOAL } from './config.ts';
import { ROAM, startRoam } from './roam.ts';
import { DT, HITIN, MATCH, newGame, startRestart, startSolo, step, type Input, type Stat, type Team, type World } from './sim.ts';

export type DrillKind = 'draw' | 'in' | 'free' | 'solo' | 'roam';
export type DrillSetup = { kind: DrillKind; corner: number; mixed: boolean; total: number; men: number; flip: number }; // flip = suunnan vaihtumisen aika vapaassa harjoituksessa (s, 0 = ei), men = omia pelaajia vapaassa harjoituksessa, corner 0 = vuorotellen, mixed = vaparit arvotussa järjestyksessä
export const DRILLS: { kind: DrillKind; name: string; one: string; info: string }[] = [
  { kind: 'roam', name: 'Vapaa harjoitus', one: 'Vapaa harjoitus', info: 'Syöttöjä ja laukauksia 1-3 omalla pelaajalla. Nuoli näyttää suunnan, joka vaihtuu maalista ja torjunnasta.' },
  { kind: 'draw', name: 'Keskialoitukset', one: 'Aloitus', info: 'Valitse suunta ja paina pillistä. Tulos on voitetut aloitukset.' },
  { kind: 'in', name: 'Sisäänlyönnit', one: 'Sisäänlyönti', info: 'Lyö sisään valitusta kulmapisteestä ja hae maalia.' },
  { kind: 'solo', name: 'Rangaistuslaukaukset', one: 'Rangaistuslaukaus', info: 'Yksin maalivahtia vastaan keskipisteestä. Pallon pitää edetä koko ajan, eikä riporia pelata.' },
  { kind: 'free', name: 'Vapaalyönnit', one: 'Vapari', info: 'Sarja vapareita eri kohdista, enimmäkseen hyökkäysalueelta.' },
];
export const TOTALS = [10, 20, 30];
/** Kulmapisteet. Oma joukkue hyökkää ylöspäin (y pienenee). */
export const CORNERS = [
  { name: 'Hyökkäyspää, vasen', x: -HITIN.spotX, y: -GOAL.line }, { name: 'Hyökkäyspää, oikea', x: HITIN.spotX, y: -GOAL.line },
  { name: 'Oma pää, vasen', x: -HITIN.spotX, y: GOAL.line }, { name: 'Oma pää, oikea', x: HITIN.spotX, y: GOAL.line },
];
/** Vaparien paikat: kahdeksan hyökkäysalueelta, yksi keskialueelta ja yksi omasta päästä. */
export const FREE_SPOTS = [
  { x: 0, y: -8 }, { x: -5, y: -8 }, { x: 5, y: -9 }, { x: -7.5, y: -12 }, { x: 3.5, y: -10 },
  { x: 6, y: -2 }, { x: 7.5, y: -13 }, { x: -3.5, y: -10 }, { x: -2, y: -5 }, { x: 4, y: 8 },
];
/** time = toiston enimmäiskesto, lost = vastustaja hallinnut palloa näin kauan, show = tuloksen näyttöaika, draw = peliä aloituksen jälkeen (s). */
export const DRILL = { time: 12, lost: 0.7, show: 1.4, goal: 2.2, draw: 2 };

export type Outcome = 'goal' | 'save' | 'miss' | 'lost' | 'kept' | 'halt' | 'won' | 'beaten';
export type Drill = {
  setup: DrillSetup; options: Parameters<typeof newGame>[2]; spots: { x: number; y: number }[];
  n: number; stage: 'play' | 'after' | 'done'; t: number; against: number; // n = käynnissä oleva toisto alkaen 1:stä, against = vastustajan hallinta
  start: { shots: number; onGoal: number }; result: Outcome | null; results: Outcome[]; score: Record<Team, number>;
};

function shuffled<T>(list: T[], random: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** Sarjan paikat. Joka toinen kierros vapareita on peilikuva, joten molemmat puolet tulevat harjoiteltua. */
export function drillSpots(s: DrillSetup, random: () => number = Math.random): { x: number; y: number }[] {
  if (s.kind === 'roam' || s.kind === 'draw' || s.kind === 'solo') return [];
  if (s.kind === 'in') return Array.from({ length: s.total }, (_, i) => CORNERS[s.corner ? s.corner - 1 : i % CORNERS.length]);
  const out: { x: number; y: number }[] = [];
  for (let round = 0; out.length < s.total; round++) {
    const list = FREE_SPOTS.map((p) => ({ x: round % 2 ? -p.x : p.x, y: p.y }));
    out.push(...(s.mixed ? shuffled(list, random) : list));
  }
  return out.slice(0, s.total);
}

export function createDrill(w: World, setup: DrillSetup, options: Drill['options'] = {}, random?: () => number): Drill {
  const d: Drill = { setup, options, spots: drillSpots(setup, random), n: 0, stage: 'play', t: 0, against: 0, start: { shots: 0, onGoal: 0 }, result: null, results: [], score: { home: 0, away: 0 } };
  if (setup.kind === 'roam') { newGame(w, false, options); w.drill = true; startRoam(w, setup.men, setup.flip); return d; }
  newGame(w, true, options);
  nextRep(w, d, { x: 0, y: 0, sprint: false });
  return d;
}

/** Uusi toisto puhtaalta pöydältä: energiat täynnä, ei jäähyjä, pelaajat valmiina paikoillaan. */
function nextRep(w: World, d: Drill, input: Input) {
  const keep = { drill: true, shots: w.shots, onGoal: w.onGoal, stats: w.stats as Record<Team, Record<number, Stat>> };
  newGame(w, true, d.options);
  Object.assign(w, keep);
  const spot = d.spots[d.n++];
  if (spot) {
    w.draw = null;
    // Pelaajat aloittavat läheltä ja asettuminen ajetaan kerralla läpi
    w.players.forEach((p, i) => { if (p.role !== 'G') { p.x = (i % 6) * 3 - 6; p.y = Math.max(-13, Math.min(13, spot.y + (p.team === 'home' ? 5 : -5))); } });
    startRestart(w, 'home', spot.x, spot.y, null, d.setup.kind === 'in' ? 'in' : 'free');
    const limit = Math.ceil((HITIN.max + 1) / DT);
    for (let k = 0; k < limit && w.restart?.stage === 'setup'; k++) step(w, { x: 0, y: 0, sprint: false });
    for (const p of w.players) p.energy = 1;
    w.event = null;
  }
  if (d.setup.kind === 'solo') { startSolo(w, 'home', (d.n - 1) % 5); w.event = null; } // kenttäpelaajat laukovat vuorotellen
  w.prev = { ...input }; // pohjaan jäänyt nappi ei laukaise mitään
  d.stage = 'play'; d.t = 0; d.against = 0; d.result = null;
  d.start = { shots: w.shots.home, onGoal: w.onGoal.home };
}

/** Miten toisto päättyi, null = peli jatkuu. */
function outcome(w: World, d: Drill): Outcome | null {
  const e = w.event;
  if (d.setup.kind === 'draw') {
    if (w.draw || !e) return null;
    // Varaslähdössä tapahtuma kuuluu häviäjälle
    return (e.team === 'home') === (e.type !== 'early') ? 'won' : 'beaten';
  }
  if (d.setup.kind === 'solo') return w.solo?.end ?? null;
  if (w.goalTimer > 0) return e?.team === 'home' ? 'goal' : 'lost';
  if (d.t === 0) return null; // lyöntiä odotetaan
  const owner = w.ball.owner === null ? null : w.players[w.ball.owner];
  d.against = owner?.team === 'away' ? d.against + DT : 0;
  if (!w.restart && d.against < DRILL.lost && d.t < DRILL.time) return null;
  if (w.onGoal.home > d.start.onGoal) return 'save';
  if (w.shots.home > d.start.shots) return 'miss';
  return d.against >= DRILL.lost || w.restart?.team === 'away' ? 'lost' : 'kept';
}

/** Yksi askel harjoitusta. Peli jatkuu tuloksen näytön ajan, sitten alkaa seuraava toisto. */
export function stepDrill(w: World, d: Drill, input: Input) {
  if (d.stage === 'done') return;
  if (d.setup.kind === 'roam') { step(w, input); d.score = w.score; return; } // jatkuu, kunnes pelaaja lopettaa
  w.clock = MATCH.length; // kello ei käy
  if (w.restart?.stage === 'ready' && w.restart.team === 'home' && d.stage === 'play') w.restart.t = 0; // ei aikarajaa
  step(w, input);
  if (d.stage === 'after') {
    if ((d.t -= DT) > 0) return;
    if (d.n >= d.setup.total) d.stage = 'done'; else nextRep(w, d, input);
    return;
  }
  if (!w.draw && !(w.restart && d.t === 0)) d.t += DT;
  const r = outcome(w, d);
  if (!r) return;
  d.result = r; d.results.push(r); d.stage = 'after';
  d.t = r === 'goal' ? DRILL.goal : d.setup.kind === 'draw' ? DRILL.draw : DRILL.show;
  if (r === 'goal' || r === 'won') d.score.home++;
  else if (r === 'beaten' || (w.goalTimer > 0 && w.event?.team === 'away')) d.score.away++;
}

export const isDone = (d: Drill) => d.stage === 'done';
export const drillName = (d: Drill) => d.setup.kind === 'roam' ? tx('Vapaa harjoitus') : `${tx(DRILLS.find((k) => k.kind === d.setup.kind)!.one)} ${d.n}/${d.setup.total}`;
export const VERDICTS: Record<Outcome, string> = { goal: 'MAALI!', save: 'TORJUTTU', miss: 'EI MAALIA', lost: 'PALLO MENETETTY', kept: 'EI VETOA', halt: 'PALLO EI EDENNYT', won: 'ALOITUS VOITETTU!', beaten: 'VASTUSTAJA VEI ALOITUKSEN' };
/** Sarjan yhteenveto tulosnäyttöön. */
export function summary(d: Drill): { head: string; text: string } {
  const count = (o: Outcome) => d.results.filter((r) => r === o).length, good = count(d.setup.kind === 'draw' ? 'won' : 'goal');
  if (d.setup.kind === 'draw') return { head: `${good}/${d.setup.total}`, text: tx`Aloituksia voitettu ${good}, hävitty ${count('beaten')}` };
  if (d.setup.kind === 'solo') return { head: `${good}/${d.setup.total}`, text: tx`Maaleja ${good}, torjuttu ${count('save')}, ohi tai tolppaan ${count('miss')}, pallo ei edennyt ${count('halt')}` };
  return { head: `${good}/${d.setup.total}`, text: tx`Maaleja ${good}, torjuttu ${count('save')}, ohi, tolppaan tai blokkiin ${count('miss')}, pallo menetetty ${count('lost')}, ei vetoa ${count('kept')}` };
}
export function cleanDrill(v: unknown): DrillSetup {
  const s = (typeof v === 'object' && v ? v : {}) as Partial<DrillSetup>;
  return { kind: DRILLS.some((k) => k.kind === s.kind) ? s.kind! : 'free', corner: [0, 1, 2, 3, 4].includes(s.corner!) ? s.corner! : 0, mixed: s.mixed === true, total: TOTALS.includes(s.total!) ? s.total! : 10, men: [1, 2, 3].includes(s.men!) ? s.men! : 3, flip: ROAM.flips.includes(s.flip!) ? s.flip! : 10 };
}
