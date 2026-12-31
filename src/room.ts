// Kaksinpelin ottelu palvelimella: kaksi paikkaa, näppäimet sisään ja pelin tilanne ulos. Ei tiedä yhteyden toteutuksesta.
import { DT, LEVELS, defaultRules, type Input, type Level, type Team, type World } from './sim.ts';
import { createDuel, doneWatching, leaveDuel, pauseDuel, readyDuel, resumeDuel, returnDuel, running, stepDuel, turned, type Duel } from './duel.ts';
import { cleanRoster, type Card } from './players.ts';
import { SPEED_IDS, SLOW, calls, isStrict, type Strict } from './store.ts';
import { FLOORS } from './config.ts';
import { cleanPlan, type Plan } from './plans.ts';
import { awayKit, cleanKit, type Kit } from './teams.ts';

/** Yhden selaimen yhteys. backlog = lähettämättä olevat tavut. */
export type Link = { send: (text: string) => void; backlog: () => number; close: () => void };
export type ClientMsg = { t: 'join'; token: string | null; name: string; kit: Kit; cards: Card[]; floor: number; autoLines: boolean; plan: Plan | null; options: Options } | { t: 'plan'; plan: Plan | null } | { t: 'set'; options: Partial<Options> } | { t: 'ok'; on: boolean } | { t: 'lobby' } | { t: 'in'; i: Input } | { t: 'lines'; on: boolean }
  | { t: 'pause' } | { t: 'resume' } | { t: 'ready' } | { t: 'watched'; skip: boolean } | { t: 'quit' };
/** Ottelun luojan valinnat. level muuttaa vain nopeutta, slow = maalin hidastus prosentteina (0 = pois), fast = nopeat vedot. */
export type Options = { level: Level; minutes: number; slow: number; fast: boolean; foul: Strict; strict: Strict; extra: boolean };
type Person = { name: string; kit: Kit; ok: boolean };
/** Aula yhden pelaajan silmin. host = saa muuttaa asetuksia, left = toinen juuri lopetti ottelun. */
export type Lobby = { host: boolean; me: Person; foe: Person | null; options: Options; urls: string[]; left: boolean };
export type Status = { paused: Team | null; gone: Record<Team, boolean>; ready: Record<Team, boolean> };
export type ServerMsg = { t: 'hello'; team: Team; token: string } | ({ t: 'lobby' } & Lobby)
  | { t: 'match'; names: Record<Team, string>; kits: Record<Team, Kit>; cards: Record<Team, Card[]>; slow: number; floor: number }
  | ({ t: 'state'; w: World } & Status) | { t: 'full' };

/** free = paikan voi ottaa uusi pelaaja, kun yhteys on ollut poikki näin kauan, empty = tyhjä huone nollataan, beat = lepotilan lähetysväli (s). */
export const ROOM = { free: 20, empty: 30, beat: 0.5, backlog: 100_000, queue: 30 };
const IDLE: Input = { x: 0, y: 0, sprint: false };
type Seat = { token: string; link: Link | null; name: string; kit: Kit; cards: Card[]; floor: number; autoLines: boolean; plan: Plan | null; ok: boolean; queue: Input[]; last: Input; away: number };
const TEAMS: Team[] = ['home', 'away'];
const other = (t: Team): Team => (t === 'home' ? 'away' : 'home');

const axis = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
/** Toiselta koneelta tullut tieto tarkistetaan aina. */
export function cleanInput(v: unknown): Input {
  const i = (typeof v === 'object' && v ? v : {}) as Record<string, unknown>, on = (k: string) => i[k] === true;
  return { x: axis(i.x), y: axis(i.y), sprint: on('sprint'), passLow: on('passLow'), passHigh: on('passHigh'), shoot: on('shoot'), deke: on('deke'), change: on('change') };
}
const title = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 20) : '') || 'Oma joukkue';

/** Tilanne tekstiksi: joukkueiden taktiikat, tekoälyn muisti ja satunnaisluvut jäävät palvelimelle, luvut pyöristetään. */
const HIDDEN = new Set(['seed', 'open', 'box', 'tactic', 'defence', 'pair']);
export const pack = (v: unknown) => JSON.stringify(v, (k, x) => (HIDDEN.has(k) || (k === 'plan' && typeof x === 'object') || (k === 'ai' && x?.think !== undefined) ? undefined : typeof x === 'number' && !Number.isInteger(x) ? Math.round(x * 1e4) / 1e4 : x));

/** Pelaajan taktiikka. null = ilman kuvioita, puuttuva tai viallinen = perustaktiikka. */
const choicePlan = (v: unknown) => (v === null ? null : cleanPlan(v));
/** Vain sallitut arvot, muuten entinen. */
export function cleanOptions(v: unknown, or: Options): Options {
  const o = (typeof v === 'object' && v ? v : {}) as Partial<Options>;
  return { level: SPEED_IDS.includes(o.level!) ? o.level! : or.level, minutes: [1, 2, 3].includes(o.minutes!) ? o.minutes! : or.minutes, slow: SLOW.includes(o.slow!) ? o.slow! : or.slow, fast: typeof o.fast === 'boolean' ? o.fast : or.fast, foul: isStrict(o.foul) ? o.foul : or.foul, strict: isStrict(o.strict) ? o.strict : or.strict, extra: typeof o.extra === 'boolean' ? o.extra : or.extra };
}

/** Koti on aina ottelun luoja: huoneeseen ensin tullut tai sinne yksin jäänyt. */
export class Room {
  private seats: Record<Team, Seat | null> = { home: null, away: null };
  duel: Duel | null = null;
  private acc = 0; private quiet = 0; private dirty = false;
  private options: Options = { level: 'normal', minutes: 2, slow: 40, fast: true, foul: 'low', strict: 'low', extra: true };
  private urls: string[];
  private newToken: () => string;
  /** urls = osoitteet, joista toinen kone pääsee mukaan. */
  constructor(urls: string[] = [], newToken: () => string = () => crypto.randomUUID()) { this.urls = urls; this.newToken = newToken; }

  private say(team: Team, m: ServerMsg) { this.seats[team]?.link?.send(pack(m)); }
  private of(link: Link): Team | null { return TEAMS.find((t) => this.seats[t]?.link === link) ?? null; }

  message(link: Link, text: string) {
    let m: Partial<Record<string, unknown>>;
    try { m = JSON.parse(text); } catch { return; }
    if (typeof m !== 'object' || m === null) return;
    const team = this.of(link), d = this.duel;
    if (m.t === 'join') { if (!team) this.join(link, m); return; }
    if (!team) return;
    const seat = this.seats[team]!;
    if (m.t === 'quit') { this.quit(team); return; }
    if (m.t === 'lines') { seat.autoLines = m.on === true; if (d) { d.sides[team].autoLines = seat.autoLines; (team === 'home' ? d.world : d.world.guest!).autoLines = seat.autoLines; } return; }
    // Taktiikka jää vain huoneen tietoon. Kesken ottelun vaihdettu tulee voimaan seuraavan erän alussa
    if (m.t === 'plan') { seat.plan = choicePlan(m.plan); if (d) d.sides[team].plan = seat.plan; return; }
    if (!d) {
      // Aulassa: luoja säätää, molemmat kuittaavat. Muutos peruu kuittaukset, jotta kumpikin näkee mihin suostuu
      if (m.t === 'set' && team === 'home') { this.options = cleanOptions(m.options, this.options); for (const t of TEAMS) if (this.seats[t]) this.seats[t]!.ok = false; this.lobby(); }
      else if (m.t === 'ok' && this.seats[other(team)]) { seat.ok = m.on === true; if (this.seats.home!.ok && this.seats.away!.ok) this.start(); else this.lobby(); }
      return;
    }
    if (m.t === 'lobby') { if (d.world.over) { this.duel = null; if (this.seats[other(team)]?.link) this.lobby(); else { this.seats[other(team)] = null; this.settle(); this.lobby(); } } return; }
    if (m.t === 'in') { seat.queue.push(cleanInput(m.i)); if (seat.queue.length > ROOM.queue) seat.queue.shift(); return; }
    // Tauolla näppäimet nollataan, ettei mikään jää pohjaan
    if (m.t === 'pause' || m.t === 'ready') for (const t of TEAMS) Object.assign(this.seats[t]!, { queue: [], last: IDLE });
    if (m.t === 'pause') pauseDuel(d, team);
    else if (m.t === 'resume') resumeDuel(d);
    else if (m.t === 'watched') doneWatching(d, team, m.skip === true);
    else if (m.t === 'ready') { const over = d.world.over; readyDuel(d, team); if (over && !d.world.over) this.announce(); }
    this.dirty = true;
  }

  private join(link: Link, m: Partial<Record<string, unknown>>) {
    // Sama selain palaa omalle paikalleen, muuten ensimmäinen vapaa paikka
    const mine = typeof m.token === 'string' ? TEAMS.find((t) => this.seats[t]?.token === m.token && !this.seats[t]!.link) : undefined;
    if (!mine && this.seats.home && this.seats.away) {
      const stale = TEAMS.find((t) => !this.seats[t]!.link && this.seats[t]!.away > ROOM.free);
      if (!stale) { link.send(pack({ t: 'full' })); link.close(); return; }
      this.seats[stale] = null; this.duel = null; this.settle();
    }
    if (!this.seats.home && !this.seats.away) this.options = cleanOptions(m.options, this.options);
    const team = mine ?? TEAMS.find((t) => !this.seats[t])!;
    if (mine) this.seats[mine]!.link = link;
    else this.seats[team] = { token: this.newToken(), link, name: title(m.name), kit: cleanKit(m.kit), cards: cleanRoster(m.cards, -1), floor: FLOORS[m.floor as number] ? (m.floor as number) : 0, autoLines: m.autoLines !== false, plan: choicePlan(m.plan), ok: false, queue: [], last: IDLE, away: 0 };
    const seat = this.seats[team]!; seat.away = 0;
    this.say(team, { t: 'hello', team, token: seat.token });
    if (this.duel) { returnDuel(this.duel, team); this.announce(team); this.dirty = true; } else this.lobby();
  }
  /** Yksin jäänyt siirtyy kotipaikalle ja ottelun luojaksi. */
  private settle() {
    if (this.seats.home || !this.seats.away) return;
    this.seats = { home: this.seats.away, away: null };
    this.say('home', { t: 'hello', team: 'home', token: this.seats.home!.token });
  }
  private lobby(left = false) {
    const { home, away } = this.seats, kits = { home: home?.kit, away: home && away ? awayKit(home.kit, away.kit) : away?.kit };
    const person = (t: Team): Person | null => { const s = this.seats[t]; return s && { name: s.name, kit: kits[t]!, ok: s.ok }; };
    for (const t of TEAMS) if (this.seats[t]) this.say(t, { t: 'lobby', host: t === 'home', me: person(t)!, foe: person(other(t)), options: this.options, urls: this.urls, left });
  }
  private start() {
    const side = (t: Team) => { const s = this.seats[t]!; s.queue = []; s.last = IDLE; s.ok = false; return { name: s.name, kit: s.kit, numbers: s.cards.map((c) => c.number), autoLines: s.autoLines, plan: s.plan }; };
    this.duel = createDuel(side('home'), side('away'), { level: this.options.level, rules: { ...defaultRules(this.options.minutes), ...calls(this.options.foul, this.options.strict) }, slow: this.options.slow, fast: this.options.fast, extra: this.options.extra });
    this.acc = 0; this.announce(); this.dirty = true;
  }
  /** Joukkueiden tiedot ottelun alussa ja palaavalle pelaajalle. */
  private announce(only?: Team) {
    const d = this.duel!, { home, away } = this.seats, same = home!.name === away!.name;
    // Samannimiset joukkueet: kumpikin näkee toisen vastustajana
    for (const t of only ? [only] : TEAMS) this.say(t, { t: 'match', kits: d.kits, cards: { home: home!.cards, away: away!.cards }, slow: this.options.slow, floor: home!.floor, // pelataan ottelun luojan hallissa
      names: { home: same && t === 'away' ? 'Vastustaja' : home!.name, away: same && t === 'home' ? 'Vastustaja' : away!.name } });
  }

  /** Yhteys katkesi: paikka odottaa. */
  drop(link: Link) {
    const team = this.of(link);
    if (!team) return;
    if (!this.duel) { this.leave(team, false); return; }
    Object.assign(this.seats[team]!, { link: null, queue: [], last: IDLE, away: 0 });
    leaveDuel(this.duel, team); this.dirty = true;
  }
  /** Paikka vapautuu ja jäljelle jäänyt palaa aulaan. */
  private leave(team: Team, left: boolean) {
    this.duel = null; this.seats[team] = null;
    const rest = this.seats[other(team)];
    if (rest && !rest.link) this.seats[other(team)] = null; else if (rest) rest.ok = false;
    this.settle(); this.lobby(left);
  }
  private quit(team: Team) { const { link } = this.seats[team]!; this.leave(team, this.duel !== null); link?.close(); }

  /** Aikaa kului seconds. Palauttaa otettujen askelten määrän. */
  tick(seconds: number): number {
    for (const t of TEAMS) { const s = this.seats[t]; if (s && !s.link) s.away += seconds; }
    const d = this.duel;
    if (!d) return 0;
    if (TEAMS.every((t) => !this.seats[t]?.link && (this.seats[t]?.away ?? 0) > ROOM.empty)) { this.seats = { home: null, away: null }; this.duel = null; return 0; }
    let n = 0;
    if (running(d)) {
      this.acc = Math.min(0.1, this.acc + seconds * LEVELS[d.setup.level].speed);
      while (this.acc >= DT) {
        this.acc -= DT; n++;
        for (const t of TEAMS) { const s = this.seats[t]!; s.last = s.queue.shift() ?? s.last; }
        stepDuel(d, { home: this.seats.home!.last, away: turned(this.seats.away!.last) });
      }
    } else this.acc = 0;
    this.quiet += seconds;
    if (!n && !this.dirty && this.quiet < ROOM.beat) return 0;
    this.quiet = 0; this.dirty = false;
    // Tukkeutuneelle yhteydelle ei jonoteta vanhoja tilanteita: seuraava kertoo kaiken
    const text = pack({ t: 'state', w: d.world, paused: d.paused, gone: d.gone, ready: d.ready });
    for (const t of TEAMS) { const l = this.seats[t]?.link; if (l && l.backlog() < ROOM.backlog) l.send(text); }
    return n;
  }
}
