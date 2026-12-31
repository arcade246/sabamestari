// Ottelun jälkeen: kättelyjono ja ottelun paras pelaaja. Vain näyttämistä varten, joten toimii samoin yksin- ja kaksinpelissä.
import { count, tx } from './lang.ts';
import { GOAL } from './config.ts';
import { emptyStat, type Stat, type Team, type World } from './sim.ts';
import { SEAT_X, seatY, type Walker } from './bench.ts';

export type Best = { team: Team; number: number; keeper: boolean; stat: Stat; saves: number };
const other = (t: Team): Team => (t === 'home' ? 'away' : 'home');

/** Ottelun paras löytyy aina voittajista, tasapelissä kummasta tahansa. Maalit ja syötöt painavat eniten, maalivahdilla torjunnat ja nollapeli. first ratkaisee täysin tasaisen tilanteen, jotta kaksinpelissä molemmat näkevät saman. */
export function bestPlayer(w: World, first: Team = 'home'): Best {
  const all = [first, other(first)].filter((team) => w.score[team] >= w.score[other(team)]).flatMap((team) => {
    const foe = other(team);
    return [...w.players.filter((p) => p.team === team).map((p) => ({ number: p.number, keeper: p.role === 'G' })), ...w.bench[team].map((q) => ({ number: q.number, keeper: false }))].map((q) => {
      const stat = w.stats[team][q.number] ?? emptyStat(), saves = q.keeper ? Math.max(0, w.onGoal[foe] - w.score[foe]) : 0;
      const points = stat.goals * 3 + stat.assists * 2 + stat.shots * 0.4 - stat.penalties + (q.keeper ? saves * 0.55 - w.score[foe] * 0.8 + (w.score[foe] ? 0 : 3) : 0);
      return { points, best: { team, ...q, stat, saves } };
    });
  });
  // Vaihdot muuttavat pelaajien järjestystä, joten tasatilanne ratkeaa maaleista ja numerosta
  return all.reduce((a, b) => (b.points - a.points || b.best.stat.goals - a.best.stat.goals || (a.best.team === b.best.team ? a.best.number - b.best.number : 0)) > 0 ? b : a).best;
}
/** Perustelu tilastoista. */
export function merits(b: Best): string {
  const n = (v: number, forms: string) => (v > 0 ? [count(v, forms)] : []);
  return [...n(b.stat.goals, 'maali|maalia'), ...n(b.stat.assists, 'syöttö|syöttöä'), ...n(b.saves, 'torjunta|torjuntaa'), ...(b.keeper ? [] : n(b.stat.shots, 'laukaus kohti maalia|laukausta kohti maalia'))].join(', ') || tx('Vahvaa työtä koko ottelun');
}

export type Actor = { team: Team | 'ref' | 'lady' | 'gent'; number: number; hand: 1 | -1; keeper: boolean; x: number; y: number; vx: number; vy: number; facing: number; stride: number; medal?: boolean; act: 'none' | 'shake' | 'cheer' | 'lift' | 'arms' | 'bench' | 'give' | 'bring' | 'clap' | Grief }; // bench = istuu vaihtopenkillä
/** Hävinneiden asennot: pää painuksissa, istuen kyyryssä tai käsiin nojaten. */
export type Grief = 'slump' | 'sit' | 'rest';
/** sad = vastustaja hävisi ratkaisevan ottelun. */
export type Prize = { sad: boolean };
/** x = jonon etäisyys keskilinjasta, gap = väli jonossa, lead = ensimmäisen etäisyys keskiviivasta (m). Ajat sekunteina. */
export const CEREMONY = { x: 0.95, gap: 1.45, lead: 1.4, walk: 2.4, run: 5.2, gather: 5, best: 9, spot: { x: 0, y: -1.5 } };
/** Pokaalijuhlat (s ja m): nostaja pitää pokaalia (hold), ojentaa sen seuraavalle (hand) ja valikko aukeaa (time); sure = ohituksen vahvistusaika. ring ja lap = nostajat ja kunniakierroksen juoksijat. */
export const PARTY = { hold: 2.6, hand: 0.45, reach: 0.75, time: 32, sure: 5, center: { x: 0, y: 0.5 }, ring: { x: 2.3, y: 1.9 }, lap: { x: 5.4, y: 4 }, speed: 0.95, walk: 2.6 };
/** Mitalit: voittajat rivissä (gap), jakajat kulkevat rivin edessä (front). Yksi mitali vie give sekuntia. stand = pokaalin pöytä kentän laidalla. */
export const MEDALS = { gap: 1.35, front: 0.95, give: 0.75, walk: 3.4, line: 4, stand: { x: 8.2, y: 2.4 }, head: 1.78, chest: 1.05, table: 0.8 };
/** Hävinneet istuvat pokaalijuhlissa laitaa vasten tai lattialla, jokainen omalla paikallaan. */
const GRIEF: { x: number; y: number; act: Grief; face: number }[] = [
  { x: 9.5, y: -2.4, act: 'sit', face: Math.PI }, { x: 9.5, y: -4.1, act: 'rest', face: Math.PI }, { x: 9.5, y: -5.8, act: 'sit', face: Math.PI }, { x: 9.4, y: -7.5, act: 'rest', face: 2.8 },
  { x: -9.5, y: -2.2, act: 'rest', face: 0 }, { x: -9.5, y: -4.1, act: 'sit', face: 0 }, { x: -9.4, y: -6, act: 'sit', face: 0.3 },
  { x: -5.6, y: -6.4, act: 'rest', face: 1.1 }, { x: -2.4, y: -7.2, act: 'sit', face: 1.4 }, { x: 2.8, y: -7.3, act: 'rest', face: 1.8 }, { x: 6, y: -6.2, act: 'sit', face: 2.1 },
];
const C = CEREMONY, SIDES: Team[] = ['home', 'away'];

export class Ceremony {
  /** shake = kättely, best = parhaan pelaajan palkitseminen, medals = mitalit ja pokaalin tuonti, trophy = pokaalin nostajaiset, menu = juhla jatkuu valikon takana. */
  stage: 'off' | 'shake' | 'best' | 'medals' | 'trophy' | 'menu' = 'off';
  /** Ensimmäinen ohituspyyntö pokaalijuhlissa odottaa vahvistusta. */
  asking = false;
  lifting = -1; // monesko nostaja, -1 = pokaalia ei ole vielä nostettu
  private prize: Prize | null = null; private party = false; private askedAt = 0;
  private lifters: Actor[] = []; private runners: Actor[] = [];
  actors: Actor[] = [];
  best: Best | null = null;
  time = 0;
  private t = 0;
  private walking = false;
  private side: 1 | -1 = 1; private loser: Team | null = null; private hurtAt: { team: Team; y: number }[] = []; // side = -1, kun penkit ovat oikealla
  private phase: 'line' | 'give' | 'bring' | 'hold' | 'walk' | 'hand' = 'line'; private since = 0; // mitalien ja pokaalin vaihe ja sen kesto
  private rounds: { by: Actor; list: Actor[]; t: number }[] = []; private stands: Actor[] = [];
  private goals = new Map<Actor, { x: number; y: number }>();

  /** Näytetään kättelyä tai palkitsemista, valikko ei ole vielä auki. */
  get busy() { return this.stage === 'shake' || this.stage === 'best' || this.stage === 'medals' || this.stage === 'trophy'; }
  /** Pokaalijuhlat käynnissä, myös valikon takana. */
  get cup() { return this.party && this.on; }
  get on() { return this.stage !== 'off'; }
  reset() { this.stage = 'off'; this.actors = []; this.best = null; this.goals.clear(); this.prize = null; this.party = this.asking = false; this.lifting = -1; this.lifters = []; this.runners = []; this.rounds = []; this.stands = []; this.hurtAt = []; }

  /** walkers = penkillä olevat. Loukkaantuneet jäävät penkille istumaan. */
  start(w: World, walkers: Walker[], offsets: { x: number; y: number }[], best: Best, prize: Prize | null = null, flip = false) {
    this.reset(); this.side = flip ? -1 : 1; this.loser = w.score.home === w.score.away ? null : w.score.home > w.score.away ? 'away' : 'home';
    this.hurtAt = walkers.filter((q) => q.hurt).map((q) => ({ team: q.team, y: q.y })); this.prize = prize; this.stage = 'shake'; this.best = best; this.t = this.time = 0; this.walking = false;
    const rest = { vx: 0, vy: 0, act: 'none' as const };
    this.actors = [
      ...w.players.map((p, i): Actor => ({ ...rest, team: p.team, number: p.number, hand: p.hand, keeper: p.role === 'G', x: p.x + (offsets[i]?.x ?? 0), y: p.y + (offsets[i]?.y ?? 0), facing: p.facing, stride: p.stride })),
      ...walkers.filter((q) => !q.hurt).map((q): Actor => ({ ...rest, team: q.team, number: q.number, hand: q.hand, keeper: false, x: q.x, y: q.y, facing: q.x > 0 ? Math.PI : 0, stride: 0 })),
      { ...rest, team: 'ref', number: 7, hand: 1, keeper: false, x: w.ref.x, y: w.ref.y, facing: w.ref.facing, stride: 0 },
    ];
    for (const team of SIDES) {
      const s = team === 'home' ? 1 : -1; // koti on alhaalla ja kulkee ylös, oikeat kädet kohtaavat keskellä
      this.team(team).sort((a, b) => a.y * s - b.y * s).forEach((a, k) => this.goals.set(a, { x: -s * C.x, y: s * (C.lead + k * C.gap) }));
    }
    this.goals.set(this.ref, { x: 3.4, y: 0 });
  }
  private get ref() { return this.actors.find((a) => a.team === 'ref')!; }
  private team(t: Team) { return this.actors.filter((a) => a.team === t); }

  /** Seuraava vaihe. Palauttaa true, kun valikko avataan. */
  next(): boolean {
    if (this.stage === 'shake') { this.praise(); return false; }
    if (this.stage === 'best' && this.prize) { this.award(); return false; }
    if (this.stage === 'medals') { this.raise(); return false; }
    if (this.stage === 'trophy' && !this.asking) { this.asking = true; this.askedAt = this.time; return false; }
    if (this.stage !== 'best' && this.stage !== 'trophy') return false;
    this.stage = 'menu'; this.asking = false;
    return true;
  }
  /** Mitalit: voittajat (koti) riviin, hävinneet istumaan. Nainen ja herra jakavat mitalit ja tuovat sitten pokaalin. */
  award() {
    this.stage = 'medals'; this.party = true; this.t = 0; this.lifting = -1; this.enter('line');
    for (const a of this.actors) a.act = 'none';
    this.cast();
    const row = [...this.lifters, ...this.runners], first = row.shift()!, line: Actor[] = []; // ensimmäinen nostaja keskelle
    row.forEach((a, k) => (k % 2 ? line.unshift(a) : line.push(a))); line.splice(Math.floor(line.length / 2), 0, first);
    line.forEach((a, k) => this.goals.set(a, { x: PARTY.center.x + (k - (line.length - 1) / 2) * MEDALS.gap, y: PARTY.center.y }));
    const guest = (team: 'lady' | 'gent', y: number): Actor => ({ team, number: team === 'lady' ? 5 : 4, hand: 1, keeper: false, x: 10.6, y, vx: 0, vy: 0, facing: Math.PI, stride: 0, act: 'none' });
    const gent = guest('gent', 2.6), lady = guest('lady', 3.6), half = Math.ceil(line.length / 2);
    this.actors.push(gent, lady); this.goals.set(gent, { x: 7.2, y: 3.2 }); this.goals.set(lady, { x: 5.8, y: 3.4 });
    this.rounds = [{ by: gent, list: line.slice(half).reverse(), t: 0 }, { by: lady, list: line.slice(0, half).reverse(), t: 0 }];
    if (this.prize?.sad) this.sulk(); else if (this.loser === 'away') this.toBench('away'); else this.watch();
    this.goals.set(this.ref, { x: -7.4, y: 3.5 });
  }
  /** Nostajat ja kunniakierroksen juoksijat: paras pelaaja nostaa ensin. */
  private cast() {
    const mine = this.team('home').sort((a, b) => a.number - b.number), star = this.star(), first = star?.team === 'home' && !star.keeper ? star : mine.find((a) => !a.keeper)!, rest = mine.filter((a) => a !== first);
    this.lifters = [first, ...rest.slice(0, 5)]; this.runners = rest.slice(5);
  }
  private sulk() { this.stands = []; this.team('away').forEach((a, k) => { const g = GRIEF[k % GRIEF.length]; this.goals.set(a, { x: g.x, y: g.y }); }); }
  private watch() { this.stands = []; this.team('away').forEach((a, k) => this.goals.set(a, { x: -8 + k * 1.5, y: -5.5 - (k % 2) * 0.8 })); }
  /** Hävinneet omalle penkilleen kuten erätauolla: viisi istumaan ja muut seisomaan penkin eteen. */
  private toBench(team: Team) {
    const s = team === 'home' ? 1 : -1, list = this.team(team), seats = [0, 1, 2, 3, 4].map((k) => seatY(team, k)).filter((y) => !this.hurtAt.some((q) => q.team === team && Math.abs(q.y - y) < 0.5));
    const sit = list.filter((a) => !a.keeper).sort((a, b) => a.y - b.y).slice(0, seats.length); this.stands = list.filter((a) => !sit.includes(a));
    sit.forEach((a, k) => this.goals.set(a, { x: this.side * SEAT_X, y: seats[k] }));
    this.stands.forEach((a, k) => this.goals.set(a, { x: this.side * (-8.7 + (k % 2) * 1.2), y: s * (2.6 + k * 1.05) }));
  }
  /** Hävinneiden asennot paikoillaan. */
  private mourn(dt: number) {
    const losers = this.party ? this.team('away') : this.loser ? this.team(this.loser) : [], floor = this.party && !!this.prize?.sad;
    losers.forEach((a, k) => {
      const stand = this.stands.indexOf(a), still = Math.hypot(a.vx, a.vy) < 0.1;
      if (!still) { a.act = k % 2 ? 'slump' : 'none'; return; }
      if (floor) { const g = GRIEF[k % GRIEF.length]; a.act = a.keeper && g.act === 'rest' ? 'sit' : g.act; turn(a, g.face, dt); return; }
      if (Math.abs(a.x) > 11) { a.act = 'bench'; a.facing = a.x > 0 ? Math.PI : 0; return; }
      a.act = stand % 2 ? 'slump' : 'none';
      turn(a, Math.sin(this.time * 0.45 + k * 1.7) > 0.2 ? (this.side > 0 ? Math.PI : 0) : Math.atan2(-a.y, -a.x), dt);
    });
  }
  private enter(phase: Ceremony['phase']) { this.phase = phase; this.since = 0; }
  private ceremonyLine(dt: number) {
    const still = (a: Actor) => Math.hypot(a.vx, a.vy) < 0.1, winners = this.team('home'), [gent, lady] = this.rounds.map((r) => r.by);
    if (this.phase === 'line' && (this.since > MEDALS.line || (this.since > 0.5 && winners.every(still)))) this.enter('give');
    if (this.phase === 'give') for (const r of this.rounds) {
      const to = r.list[0]; if (!to) { r.by.act = 'none'; if (r.by === lady) this.goals.set(lady, { x: -2.4, y: 3 }); continue; }
      const at = this.goals.get(to)!; this.goals.set(r.by, { x: at.x + 0.35, y: at.y + MEDALS.front });
      if (!still(r.by) || Math.hypot(r.by.x - at.x - 0.35, r.by.y - at.y - MEDALS.front) > 0.1) { r.by.act = 'none'; continue; }
      r.by.act = 'give'; turn(r.by, Math.atan2(to.y - r.by.y, to.x - r.by.x), dt); r.t += dt;
      if (r.t > MEDALS.give * 0.6) to.medal = true;
      if (r.t > MEDALS.give) { r.t = 0; r.list.shift(); }
    }
    if (this.phase === 'give' && this.rounds.every((r) => !r.list.length)) { this.enter('bring'); this.goals.set(gent, { x: MEDALS.stand.x - 0.3, y: MEDALS.stand.y + 0.4 }); this.fetched = false; }
    if (this.phase === 'bring') {
      const cap = this.goals.get(this.lifters[0])!;
      if (!this.fetched) { gent.act = 'none'; if (still(gent) && Math.hypot(gent.x - MEDALS.stand.x, gent.y - MEDALS.stand.y) < 0.8) { this.fetched = true; this.goals.set(gent, { x: cap.x + 0.3, y: cap.y + MEDALS.front }); } }
      else { gent.act = 'bring'; if (still(gent) && Math.hypot(gent.x - cap.x, gent.y - cap.y) < 1.2) { turn(gent, -Math.PI / 2, dt); this.enter('hand'); } }
      if (still(lady)) { lady.act = 'clap'; turn(lady, Math.atan2(cap.y - lady.y, cap.x - lady.x), dt); }
    }
    for (const a of winners) { a.act = still(a) && a.medal && this.phase !== 'hand' ? 'cheer' : 'none'; if (still(a)) turn(a, Math.PI / 2, dt); }
    if (this.phase === 'hand') { this.lifters[0].act = 'lift'; if (this.since > PARTY.hand) this.raise(); }
  }
  private fetched = false;
  /** Pokaalin nostajaiset: pokaali on koko ajan jonkun käsissä. Loput voittajat juoksevat kunniakierrosta. */
  raise() {
    if (!this.party) this.award();
    this.stage = 'trophy'; this.t = 0; this.lifting = 0; this.enter('hold');
    for (const a of this.team('home')) { a.medal = true; a.act = 'none'; }
    this.lifters.forEach((a, k) => this.goals.set(a, this.ringAt(k)));
    for (const r of this.rounds) { r.by.act = 'none'; this.goals.set(r.by, r.by.team === 'lady' ? { x: 7, y: 3.3 } : { x: 8.2, y: 4 }); }
  }
  private ringAt(k: number) { const n = this.lifters.length, at = ((k % n) / n) * Math.PI * 2 + Math.PI / 2; return { x: PARTY.center.x + Math.cos(at) * PARTY.ring.x, y: PARTY.center.y + Math.sin(at) * PARTY.ring.y }; }
  /** Pokaalia pitelevä pelaaja, null = pokaalia ei ole vielä annettu. */
  get holder(): Actor | null { return this.lifting < 0 ? null : this.lifters[this.lifting % this.lifters.length]; }
  /** Pokaalin paikka: pöydällä, herran sylissä tai pelaajan käsissä. z = pohjan korkeus (m), by = pitelijä. */
  get trophy(): { x: number; y: number; z: number; by: Actor | null } | null {
    if (!this.party) return null;
    const k = this.phase === 'hand' ? Math.min(1, this.since / PARTY.hand) : 0, h = this.holder;
    if (h) { const to = this.lifters[(this.lifting + 1) % this.lifters.length]; return { x: h.x + (to.x - h.x) * k, y: h.y + (to.y - h.y) * k, z: MEDALS.head, by: k < 0.5 ? h : to }; }
    const gent = this.rounds[0].by, cap = this.lifters[0];
    if (this.phase === 'hand') return { x: gent.x + (cap.x - gent.x) * k, y: gent.y + (cap.y - gent.y) * k, z: MEDALS.chest + (MEDALS.head - MEDALS.chest) * k, by: k < 0.5 ? gent : cap };
    return this.phase === 'bring' && this.fetched ? { x: gent.x, y: gent.y, z: MEDALS.chest, by: gent } : { ...MEDALS.stand, z: MEDALS.table, by: null };
  }
  private celebrate(dt: number): boolean {
    if (this.asking && this.time - this.askedAt > PARTY.sure) this.asking = false;
    const { center, lap } = PARTY, still = (a: Actor) => Math.hypot(a.vx, a.vy) < 0.1, n = this.lifters.length;
    const h = this.holder!, next = this.lifters[(this.lifting + 1) % n];
    if (this.phase === 'hold' && this.since > PARTY.hold && n > 1 && still(h) && still(next)) {
      // Nostaja kävelee seuraavan luokse ja ojentaa pokaalin käsistä käsiin
      const d = Math.hypot(h.x - next.x, h.y - next.y) || 1; this.goals.set(h, { x: next.x + ((h.x - next.x) / d) * PARTY.reach, y: next.y + ((h.y - next.y) / d) * PARTY.reach }); this.enter('walk');
    } else if (this.phase === 'walk' && this.since > 0.1 && still(h)) this.enter('hand');
    else if (this.phase === 'hand' && this.since > PARTY.hand) { this.goals.set(h, this.ringAt(this.lifting)); this.lifting++; this.enter('hold'); }
    const up = this.holder!;
    for (const a of this.lifters) {
      const holds = a === up || (this.phase === 'hand' && a === next);
      a.act = holds ? 'lift' : still(a) ? 'cheer' : 'arms';
      if (still(a)) turn(a, holds && this.phase !== 'hand' ? Math.PI / 2 : a === up ? Math.atan2(next.y - a.y, next.x - a.x) : Math.atan2(up.y - a.y, up.x - a.x), dt);
    }
    // Kunniakierros kädet ylhäällä: tavoite karkaa ellipsillä edellä, ja välillä joku pysähtyy hyppimään
    this.runners.forEach((a, k) => {
      const beat = (this.t * 0.13 + k * 0.29) % 1, at = this.t * PARTY.speed + (k / this.runners.length) * Math.PI * 2; a.act = 'arms';
      if (this.t > 2 && beat > 0.84) { this.goals.set(a, { x: a.x, y: a.y }); if (still(a)) turn(a, Math.atan2(center.y - a.y, center.x - a.x), dt); return; }
      this.goals.set(a, { x: center.x + Math.cos(at) * lap.x, y: center.y + Math.sin(at) * lap.y });
    });
    for (const { by } of this.rounds) if (still(by)) { by.act = 'clap'; turn(by, Math.atan2(center.y - by.y, center.x - by.x), dt); }
    if (this.stage === 'trophy' && this.t > PARTY.time) { this.stage = 'menu'; this.asking = false; return true; }
    return false;
  }
  /** Peru ohituspyyntö. */
  stay() { this.asking = false; }
  private praise() {
    this.stage = 'best'; this.t = 0;
    const b = this.best!, star = this.star()!;
    this.goals.set(star, { ...C.spot });
    // Voittajat kaareen parhaan taakse, hävinneet penkille. Tasapelissä vastustajat jäävät kentälle ulommaksi
    const arc = (list: Actor[], rx: number, ry: number) => list.sort((p, q) => p.x - q.x).forEach((a, i) => {
      const at = Math.PI * (1 + (i + 0.5) / list.length);
      this.goals.set(a, { x: C.spot.x + Math.cos(at) * rx, y: C.spot.y + Math.sin(at) * ry });
    });
    arc(this.team(b.team).filter((a) => a !== star), 3.9, 2.9);
    if (this.loser) this.toBench(this.loser); else arc(this.team(other(b.team)), 7.6, 5.6);
    this.goals.set(this.ref, { x: 6.5, y: 1 });
    for (const a of this.actors) a.act = 'none';
  }
  star() { const b = this.best; return b && this.actors.find((a) => a.team === b.team && a.number === b.number); }

  /** Palauttaa true, kun valikko avataan itsestään. */
  update(dt: number): boolean {
    if (!this.on) return false;
    this.t += dt; this.time += dt; this.since += dt;
    let moving = 0;
    for (const a of this.actors) if (this.move(a, dt)) moving++;
    if (this.stage === 'shake') {
      if (!this.walking) {
        if (!moving || this.t > C.gather) {
          this.walking = true;
          const longest = Math.max(...SIDES.map((t) => this.team(t).length));
          for (const team of SIDES) for (const a of this.team(team)) this.goals.get(a)!.y -= (team === 'home' ? 1 : -1) * (2 * C.lead + (longest - 1) * C.gap);
        }
      } else {
        for (const a of this.actors) if (a.team !== 'ref') {
          const foes = this.team(other(a.team as Team));
          a.act = Math.abs(a.x) < C.x + 0.3 && foes.some((f) => Math.abs(f.y - a.y) < C.gap * 0.36 && Math.abs(f.x - a.x) < C.x * 2 + 0.4) ? 'shake' : 'none';
        }
        if (!moving) this.praise();
      }
      return false;
    }
    if (this.party) { this.mourn(dt); if (this.stage === 'medals') { this.ceremonyLine(dt); return false; } return this.celebrate(dt); }
    const star = this.star()!, there = Math.hypot(star.x - C.spot.x, star.y - C.spot.y) < 0.1;
    for (const a of this.actors) {
      if (a.team === this.loser) continue;
      const still = Math.hypot(a.vx, a.vy) < 0.1;
      a.act = there && a.team === star.team && still ? 'cheer' : 'none';
      if (still) turn(a, a === star ? Math.PI / 2 : Math.atan2(star.y - a.y, star.x - a.x), dt);
    }
    this.mourn(dt);
    if (this.stage === 'best' && this.t > C.best) { if (this.prize) { this.award(); return false; } this.stage = 'menu'; return true; }
    return false;
  }

  /** Kävely kohti omaa paikkaa. Palauttaa true, jos matka jatkuu. */
  private move(a: Actor, dt: number): boolean {
    const goal = this.goals.get(a)!, s = Math.sign(a.y) || 1, behind = Math.abs(a.y) > GOAL.line - 0.2 && Math.abs(a.x) < GOAL.halfW + 0.7;
    const to = behind ? { x: (Math.sign(a.x) || 1) * (GOAL.halfW + 1), y: a.y - s * 0.01 } : goal;
    const dx = to.x - a.x, dy = to.y - a.y, d = Math.hypot(dx, dy), speed = this.stage === 'shake' && this.walking && a.team !== 'ref' ? C.walk : a.team === 'lady' || a.team === 'gent' ? MEDALS.walk : a === this.holder ? PARTY.walk : a.team === this.loser && this.stage !== 'shake' ? 3.4 : C.run, step = speed * dt;
    if (d <= step) {
      a.x = to.x; a.y = to.y; a.vx = a.vy = 0;
      if (this.stage === 'shake' && !behind) turn(a, a.team === 'ref' ? Math.PI : a.team === 'home' ? -Math.PI / 2 : Math.PI / 2, dt);
      return behind;
    }
    a.vx = (dx / d) * speed; a.vy = (dy / d) * speed;
    a.x += a.vx * dt; a.y += a.vy * dt;
    turn(a, Math.atan2(dy, dx), dt);
    a.stride = (a.stride + (step * Math.PI * 2) / (speed < 3 ? 2 : 3.1)) % (Math.PI * 2);
    return true;
  }
}
function turn(a: Actor, to: number, dt: number) {
  const d = Math.atan2(Math.sin(to - a.facing), Math.cos(to - a.facing));
  a.facing += Math.sign(d) * Math.min(Math.abs(d), 9 * dt);
}
