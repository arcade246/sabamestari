// Kuuntelee pelitilannetta ja kertoo, mitä ääniä siitä kuuluu. Ei muuta peliä, joten toimii samoin yksin- ja kaksinpelissä.
import type { ClipId, LoopId } from './clips.ts';
import { rinkDistance } from './config.ts';
import { partyOf, starGap } from './party.ts';
import type { World } from './sim.ts';

export type CueId = Exclude<ClipId, LoopId>;
export type Cue = { id: CueId; vol: number; x: number; wait?: number }; // x = -1 vasen, 1 oikea, wait = viive sekunteina
type Seen = { time: number; owner: number | null; kind: string; vx: number; vy: number; vz: number; down: boolean[]; run: [number, number][]; event: string; stage: string; hits: number; rest: boolean; over: boolean; party: number; squeak: number; goal: number };
/** Lämäriksi kuulostaa laukaus, jonka vauhti on vähintään slap. big = torjunta, johon yleisö reagoi. turn = jarrutus tai käännös (m/s askeleessa), joka vinkaisee kengässä enintään gap sekunnin välein. */
const HEAR = { slap: 25, big: 21, turn: 0.55, gap: 3.5 };
const clamp = (v: number) => Math.max(0, Math.min(1, v));

export class Ears {
  private was: Seen | null = null;
  reset() { this.was = null; }
  /** Kutsutaan jokaisen askeleen jälkeen. */
  hear(w: World): Cue[] {
    const b = w.ball, e = w.event, a = this.was, out: Cue[] = [], pan = Math.max(-1, Math.min(1, b.x / 12));
    const now: Seen = { time: w.time, owner: b.owner, kind: b.kind, vx: b.vx, vy: b.vy, vz: b.vz, down: w.players.map((p) => p.down > 0), run: w.players.map((p) => [p.vx, p.vy]), event: e ? `${e.type}${e.time}` : '', stage: w.draw?.stage ?? '', hits: w.penalties.reduce((n, k) => n + Math.ceil((k.hit ?? 0) / 0.36), 0),
      rest: w.breakTime > 0, over: w.over, party: a?.party ?? -1, squeak: a?.squeak ?? -9, goal: a?.goal ?? -9 };
    this.was = now;
    if (!a || w.time < a.time || w.time - a.time > 0.5) return out; // uusi ottelu tai hyppy ajassa
    const add = (id: CueId, vol = 1, x = pan, wait = 0) => { out.push({ id, vol: clamp(vol), x, ...(wait && { wait }) }); };
    const speed = Math.hypot(b.vx, b.vy), came = Math.hypot(a.vx, a.vy);
    const fresh = e !== null && now.event !== a.event;
    // Pallo: syöttö, nosto, ranne- ja lyöntilaukaus kuulostavat erilaisilta
    if (b.owner === null && b.kind === 'shot' && (a.kind !== 'shot' || a.owner !== null)) {
      if (b.fire) add('fire');
      if (speed >= HEAR.slap) add('slap', 0.4 + speed / 55); else add('wrist', 0.35 + speed / 40);
    } else if (b.owner === null && b.kind === 'pass' && (a.kind !== 'pass' || a.owner !== null)) add(b.lob ? 'lift' : 'pass', 0.35 + speed / 32);
    else if (b.owner !== null && a.owner === null) add('touch', 0.25 + came / 32);
    else if (b.owner === null && a.owner === null && w.goalTimer <= 0) {
      if (Math.hypot(b.vx - a.vx, b.vy - a.vy) > 4 && rinkDistance(b.x, b.y) > -0.6) add('board', 0.1 + came / 28);
      if (a.vz < -1.6 && b.vz > 0) add('floor', -a.vz / 9);
    }
    // Tapahtumat
    if (fresh) switch (e.type) {
      case 'goal': now.goal = w.time; add('goal', 1, 0); add('horn', 1, 0, 0.35); add(e.team === 'home' ? 'cheer' : 'groan', 1, 0, 0.1); break;
      case 'post': add('post'); add('ooh', 1, 0, 0.12); break;
      case 'save': add('save', 0.4 + came / 40); if (came >= HEAR.big) add(e.team === 'home' ? 'clap' : 'ooh', 0.7, 0, 0.18); // oman maalivahdin torjunnalle taputetaan break;
      case 'block': add('block'); break;
      case 'tackle': case 'bump': add(e.type === 'tackle' && rinkDistance(b.x, b.y) > -1.3 ? 'crash' : 'tackle', e.type === 'bump' ? 0.5 : 1); break;
      case 'steal': case 'cut': add('steal'); break;
      case 'out': add('out', 1, 0); break;
      case 'nogoal': add('foul', 1, 0); add('groan', 0.7, 0, 0.5); break;
      case 'late': case 'early': case 'foul': case 'injury': add('foul', 1, 0); break;
      case 'penalty': case 'mouth': add('card', 1, 0); add(e.team === 'home' ? 'boo' : 'clap', 1, 0, 0.9); break; // oman joukkueen jäähylle buuataan
    }
    if (now.hits > a.hits) add('board', 0.9, 0.8); // jäähylle menevä lyö laitaa
    if (now.stage === 'live' && a.stage !== 'live') add('start', 1, 0);
    if ((now.rest && !a.rest) || (now.over && !a.over)) {
      const late = w.time - now.goal < 5; // maali ratkaisi ottelun: torvi ja yleisö soivat jo
      if (!late) add('buzzer', 1, 0);
      add(now.over ? 'final' : 'period', 1, 0, late ? 0 : 0.5);
      if (now.over) { if (!late) add(w.score.home > w.score.away ? 'cheer' : 'clap', 0.85, 0, 1.4); } else { add('clap', 0.7, 0, 1.6); add('chant', 0.8, 0, 5); }
    }
    // Kaatumiset
    w.players.forEach((p, i) => { if (now.down[i] && !a.down[i]) add('fall', 0.8, p.x / 12); });
    // Tuuletukset
    const party = partyOf(w);
    if (party && e && now.party !== e.time && starGap(w) < (party === 'slide' ? 3.4 : 0.4)) {
      now.party = e.time;
      if (party !== 'jump') add(party === 'slide' ? 'slide' : party === 'guitar' ? 'riff' : 'heap', 1, 0);
    }
    // Kengät vinkaisevat silloin tällöin, kun joku jarruttaa tai kääntyy jyrkästi
    if (w.time - now.squeak > HEAR.gap && !now.rest && !now.over) {
      const i = w.players.findIndex((p, k) => a.run[k] && !now.down[k] && Math.hypot(...a.run[k]) > 4 && Math.hypot(p.vx - a.run[k][0], p.vy - a.run[k][1]) > HEAR.turn);
      if (i >= 0) { now.squeak = w.time; add('squeak', 0.7, w.players[i].x / 12); }
    }
    return out;
  }
}

/** Yleisön innostus 0-1: nousee, kun pallo lähestyy maalia, ja räjähtää maalista. */
export function mood(w: World): number {
  if (w.over || w.breakTime > 0) return 0.25;
  if (w.goalTimer > 0) return w.event?.type === 'goal' && w.event.team === 'home' ? 1 : 0.55;
  if (w.draw || w.restart) return 0.28;
  return clamp(0.25 + clamp((Math.abs(w.ball.y) - 7) / 9) * 0.3 + (w.ball.kind === 'shot' && w.ball.owner === null ? 0.2 : 0));
}
