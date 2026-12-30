// Ottelun jälkeen: kättelyjono ja ottelun paras pelaaja. Vain näyttämistä varten, joten toimii samoin yksin- ja kaksinpelissä.
import { GOAL } from './config.ts';
import { emptyStat, type Stat, type Team, type World } from './sim.ts';
import type { Walker } from './bench.ts';

export type Best = { team: Team; number: number; keeper: boolean; stat: Stat; saves: number };
const other = (t: Team): Team => (t === 'home' ? 'away' : 'home');

/** Ottelun paras: maalit ja syötöt painavat eniten, maalivahdilla torjunnat ja nollapeli. first ratkaisee täysin tasaisen tilanteen, jotta kaksinpelissä molemmat näkevät saman. */
export function bestPlayer(w: World, first: Team = 'home'): Best {
  const all = [first, other(first)].flatMap((team) => {
    const foe = other(team), won = w.score[team] > w.score[foe] ? 1.5 : 0;
    return [...w.players.filter((p) => p.team === team).map((p) => ({ number: p.number, keeper: p.role === 'G' })), ...w.bench[team].map((q) => ({ number: q.number, keeper: false }))].map((q) => {
      const stat = w.stats[team][q.number] ?? emptyStat(), saves = q.keeper ? Math.max(0, w.onGoal[foe] - w.score[foe]) : 0;
      const points = won + stat.goals * 3 + stat.assists * 2 + stat.shots * 0.4 - stat.penalties + (q.keeper ? saves * 0.55 - w.score[foe] * 0.8 + (w.score[foe] ? 0 : 3) : 0);
      return { points, best: { team, ...q, stat, saves } };
    });
  });
  // Vaihdot muuttavat pelaajien järjestystä, joten tasatilanne ratkeaa maaleista ja numerosta
  return all.reduce((a, b) => (b.points - a.points || b.best.stat.goals - a.best.stat.goals || (a.best.team === b.best.team ? a.best.number - b.best.number : 0)) > 0 ? b : a).best;
}
/** Perustelu tilastoista. */
export function merits(b: Best): string {
  const n = (v: number, one: string, many: string) => (v > 0 ? [`${v} ${v === 1 ? one : many}`] : []);
  return [...n(b.stat.goals, 'maali', 'maalia'), ...n(b.stat.assists, 'syöttö', 'syöttöä'), ...n(b.saves, 'torjunta', 'torjuntaa'), ...(b.keeper ? [] : n(b.stat.shots, 'laukaus kohti maalia', 'laukausta kohti maalia'))].join(', ') || 'Vahvaa työtä koko ottelun';
}

export type Actor = { team: Team | 'ref'; number: number; hand: 1 | -1; keeper: boolean; x: number; y: number; vx: number; vy: number; facing: number; stride: number; act: 'none' | 'shake' | 'cheer' | 'lift' | 'arms' | 'roll' | Grief };
/** Hävinneiden asennot pokaalijuhlissa: mailaan nojaten, pää painuksissa, istuen, selällään tai vatsallaan. */
export type Grief = 'lean' | 'slump' | 'sit' | 'lie' | 'face';
/** sad = vastustaja hävisi ratkaisevan ottelun. */
export type Prize = { sad: boolean };
/** x = jonon etäisyys keskilinjasta, gap = väli jonossa, lead = ensimmäisen etäisyys keskiviivasta (m). Ajat sekunteina. */
export const CEREMONY = { x: 0.95, gap: 1.45, lead: 1.4, walk: 2.4, run: 5.2, gather: 5, best: 9, spot: { x: 0, y: -1.5 } };
/** Pokaalijuhlat: pokaali nousee ensi kerran (rise), kiertää seuraavalle (pass), lentää (fly) ja valikko aukeaa (time); sure = ohituksen vahvistusaika (s). ring ja lap = kiertävät nostajat ja kunniakierroksen juoksijat (m). */
export const PARTY = { rise: 3.2, pass: 3.4, fly: 0.6, time: 32, sure: 5, center: { x: 0, y: 0.5 }, ring: { x: 2.3, y: 1.9 }, lap: { x: 5.4, y: 4 }, speed: 0.95 };
/** Hävinneiden paikat ja asennot kentän yläosassa. Peräkkäiset slump-parit nojaavat toisiinsa. */
const GRIEF: { x: number; y: number; act: Grief; face: number }[] = [
  { x: 1.1, y: -6.3, act: 'slump', face: 0 }, { x: 1.95, y: -6.3, act: 'slump', face: Math.PI }, { x: -2.2, y: -5.7, act: 'sit', face: 1.9 }, { x: 5, y: -5.3, act: 'lean', face: 2.2 }, { x: -0.6, y: -7.9, act: 'lie', face: 0.4 },
  { x: 7.2, y: -3.7, act: 'sit', face: 2.6 }, { x: 5.6, y: -7.5, act: 'slump', face: 0 }, { x: 6.45, y: -7.5, act: 'slump', face: Math.PI }, { x: 3.4, y: -7.6, act: 'face', face: 2.8 }, { x: -4.4, y: -6.1, act: 'lean', face: 0.9 }, { x: 8, y: -6, act: 'sit', face: 2 },
];
const C = CEREMONY, SIDES: Team[] = ['home', 'away'];

export class Ceremony {
  /** shake = kättely, best = parhaan pelaajan palkitseminen, trophy = pokaalin nostajaiset, menu = juhla jatkuu valikon takana. */
  stage: 'off' | 'shake' | 'best' | 'trophy' | 'menu' = 'off';
  /** Ensimmäinen ohituspyyntö pokaalijuhlissa odottaa vahvistusta. */
  asking = false;
  lifting = -1; // monesko nostaja, -1 = pokaali vielä pöydällä
  private prize: Prize | null = null; private party = false; private askedAt = 0;
  private lifters: Actor[] = []; private runners: Actor[] = [];
  actors: Actor[] = [];
  best: Best | null = null;
  time = 0;
  private t = 0;
  private walking = false;
  private goals = new Map<Actor, { x: number; y: number }>();

  /** Näytetään kättelyä tai palkitsemista, valikko ei ole vielä auki. */
  get busy() { return this.stage === 'shake' || this.stage === 'best' || this.stage === 'trophy'; }
  /** Pokaalijuhlat käynnissä, myös valikon takana. */
  get cup() { return this.party && this.on; }
  get on() { return this.stage !== 'off'; }
  reset() { this.stage = 'off'; this.actors = []; this.best = null; this.goals.clear(); this.prize = null; this.party = this.asking = false; this.lifting = -1; this.lifters = []; this.runners = []; }

  /** walkers = penkillä olevat. Loukkaantuneet jäävät penkille istumaan. */
  start(w: World, walkers: Walker[], offsets: { x: number; y: number }[], best: Best, prize: Prize | null = null) {
    this.reset(); this.prize = prize; this.stage = 'shake'; this.best = best; this.t = this.time = 0; this.walking = false;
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
    this.goals.set(this.actors.at(-1)!, { x: 3.4, y: 0 });
  }
  private team(t: Team) { return this.actors.filter((a) => a.team === t); }

  /** Seuraava vaihe. Palauttaa true, kun valikko avataan. */
  next(): boolean {
    if (this.stage === 'shake') { this.praise(); return false; }
    if (this.stage === 'best' && this.prize) { this.raise(); return false; }
    if (this.stage === 'trophy' && !this.asking) { this.asking = true; this.askedAt = this.time; return false; }
    if (this.stage !== 'best' && this.stage !== 'trophy') return false;
    this.stage = 'menu'; this.asking = false;
    return true;
  }
  /** Pokaalijuhlat: oma joukkue (koti) nostaa ja juoksee kunniakierrosta, vastustaja jää sivummalle. */
  raise() {
    this.stage = 'trophy'; this.party = true; this.t = 0; this.lifting = -1;
    const mine = this.team('home').sort((a, b) => a.number - b.number), star = this.star(), first = star?.team === 'home' && !star.keeper ? star : mine.find((a) => !a.keeper)!;
    const rest = mine.filter((a) => a !== first);
    this.lifters = [first, ...rest.slice(0, 5)]; this.runners = rest.slice(5);
    this.lifters.forEach((a, k) => { const at = (k / this.lifters.length) * Math.PI * 2 + Math.PI / 2; this.goals.set(a, { x: PARTY.center.x + Math.cos(at) * PARTY.ring.x, y: PARTY.center.y + Math.sin(at) * PARTY.ring.y }); });
    this.team('away').forEach((a, k) => { const g = GRIEF[k % GRIEF.length]; this.goals.set(a, { x: g.x, y: g.y }); });
    this.goals.set(this.actors.at(-1)!, { x: -7.4, y: -3.5 });
    for (const a of this.actors) a.act = 'none';
  }
  /** Pokaalia pitelevä pelaaja, null = pöydällä tai ilmassa. */
  get holder(): Actor | null { return this.lifting < 0 ? null : this.lifters[this.lifting % this.lifters.length]; }
  /** Pokaalin paikka: alussa pöydällä, sitten nostajalla tai lennossa seuraavalle. air = lennon vaihe 0-1. */
  get trophy(): { x: number; y: number; air: number } | null {
    if (!this.party) return null;
    const to = this.holder;
    if (!to) return { ...PARTY.center, air: 0 };
    const k = Math.min(1, ((this.t - PARTY.rise) % PARTY.pass) / PARTY.fly), from = this.lifting === 0 ? PARTY.center : this.lifters[(this.lifting - 1) % this.lifters.length];
    return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, air: k };
  }
  private celebrate(dt: number): boolean {
    if (this.asking && this.time - this.askedAt > PARTY.sure) this.asking = false;
    this.lifting = this.t < PARTY.rise ? -1 : Math.floor((this.t - PARTY.rise) / PARTY.pass);
    const { center, lap } = PARTY, still = (a: Actor) => Math.hypot(a.vx, a.vy) < 0.1, up = this.trophy!;
    this.lifters.forEach((a) => {
      const mine = a === this.holder && up.air >= 1;
      a.act = mine ? 'lift' : still(a) ? (this.lifting < 0 ? 'none' : 'cheer') : 'none';
      if (still(a)) turn(a, mine ? Math.PI / 2 : Math.atan2(up.y - a.y, up.x - a.x), dt);
    });
    // Kunniakierros: tavoite karkaa ellipsillä edellä, ja välillä joku heittäytyy selälleen riemusta
    this.runners.forEach((a, k) => {
      const beat = (this.t * 0.13 + k * 0.29) % 1, roll = this.t > PARTY.rise + 1 && beat > 0.84, at = this.t * PARTY.speed + (k / this.runners.length) * Math.PI * 2;
      if (roll) { this.goals.set(a, { x: a.x, y: a.y }); a.act = 'roll'; return; }
      a.act = 'arms'; this.goals.set(a, { x: center.x + Math.cos(at) * lap.x, y: center.y + Math.sin(at) * lap.y });
    });
    this.team('away').forEach((a, k) => {
      if (!still(a)) { a.act = this.prize?.sad ? 'slump' : 'none'; return; }
      const g = GRIEF[k % GRIEF.length]; a.act = this.prize?.sad ? (a.keeper && g.act === 'lean' ? 'sit' : g.act) : 'none';
      turn(a, this.prize?.sad ? g.face : Math.atan2(center.y - a.y, center.x - a.x), dt);
    });
    if (this.stage === 'trophy' && this.t > PARTY.time) { this.stage = 'menu'; this.asking = false; return true; }
    return false;
  }
  /** Peru ohituspyyntö. */
  stay() { this.asking = false; }
  private praise() {
    this.stage = 'best'; this.t = 0;
    const b = this.best!, star = this.star()!;
    this.goals.set(star, { ...C.spot });
    // Omat kaareen parhaan taakse, vastustajat ulommaksi
    const arc = (list: Actor[], rx: number, ry: number) => list.sort((p, q) => p.x - q.x).forEach((a, i) => {
      const at = Math.PI * (1 + (i + 0.5) / list.length);
      this.goals.set(a, { x: C.spot.x + Math.cos(at) * rx, y: C.spot.y + Math.sin(at) * ry });
    });
    arc(this.team(b.team).filter((a) => a !== star), 3.9, 2.9); arc(this.team(other(b.team)), 7.6, 5.6);
    this.goals.set(this.actors.at(-1)!, { x: 6.5, y: 1 });
    for (const a of this.actors) a.act = 'none';
  }
  star() { const b = this.best; return b && this.actors.find((a) => a.team === b.team && a.number === b.number); }

  /** Palauttaa true, kun valikko avataan itsestään. */
  update(dt: number): boolean {
    if (!this.on) return false;
    this.t += dt; this.time += dt;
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
          const foes = this.team(other(a.team));
          a.act = Math.abs(a.x) < C.x + 0.3 && foes.some((f) => Math.abs(f.y - a.y) < C.gap * 0.36 && Math.abs(f.x - a.x) < C.x * 2 + 0.4) ? 'shake' : 'none';
        }
        if (!moving) this.praise();
      }
      return false;
    }
    if (this.party) return this.celebrate(dt);
    const star = this.star()!, there = Math.hypot(star.x - C.spot.x, star.y - C.spot.y) < 0.1;
    for (const a of this.actors) {
      const still = Math.hypot(a.vx, a.vy) < 0.1;
      a.act = there && a.team === star.team && still ? 'cheer' : 'none';
      if (still) turn(a, a === star ? Math.PI / 2 : Math.atan2(star.y - a.y, star.x - a.x), dt);
    }
    if (this.stage === 'best' && this.t > C.best) { if (this.prize) { this.raise(); return false; } this.stage = 'menu'; return true; }
    return false;
  }

  /** Kävely kohti omaa paikkaa. Palauttaa true, jos matka jatkuu. */
  private move(a: Actor, dt: number): boolean {
    const goal = this.goals.get(a)!, s = Math.sign(a.y) || 1, behind = Math.abs(a.y) > GOAL.line - 0.2 && Math.abs(a.x) < GOAL.halfW + 0.7;
    const to = behind ? { x: (Math.sign(a.x) || 1) * (GOAL.halfW + 1), y: a.y - s * 0.01 } : goal;
    const dx = to.x - a.x, dy = to.y - a.y, d = Math.hypot(dx, dy), speed = this.stage === 'shake' && this.walking && a.team !== 'ref' ? C.walk : this.party && a.team === 'away' && this.prize?.sad ? 2.6 : C.run, step = speed * dt;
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
