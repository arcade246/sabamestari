// Kuuntelee pelitilannetta ja kertoo, mitä ääniä siitä kuuluu. Ei muuta peliä, joten toimii samoin yksin- ja kaksinpelissä.
import { rinkDistance } from './config.ts';
import { partyOf, starGap } from './party.ts';
import type { World } from './sim.ts';

export type CueId = 'fire' | 'touch' | 'board' | 'floor' | 'post' | 'save' | 'block' | 'tackle' | 'steal' | 'fall' | 'birds' | 'whistle' | 'long' | 'card' | 'horn' | 'end' | 'roar' | 'groan' | 'ooh'
  | 'riff' | 'fanfare' | 'slide' | 'heap' | 'mop' | 'slowmo' | 'click';
export type Cue = { id: CueId; vol: number; x: number }; // x = -1 vasen, 1 oikea
type Seen = { time: number; owner: number | null; kind: string; vx: number; vy: number; vz: number; down: boolean[]; event: string; stage: string; hits: number; rest: boolean; over: boolean; party: number };
const clamp = (v: number) => Math.max(0, Math.min(1, v));

export class Ears {
  private was: Seen | null = null;
  reset() { this.was = null; }
  /** Kutsutaan jokaisen askeleen jälkeen. */
  hear(w: World): Cue[] {
    const b = w.ball, e = w.event, a = this.was, out: Cue[] = [], pan = Math.max(-1, Math.min(1, b.x / 12));
    const now: Seen = { time: w.time, owner: b.owner, kind: b.kind, vx: b.vx, vy: b.vy, vz: b.vz, down: w.players.map((p) => p.down > 0), event: e ? `${e.type}${e.time}` : '', stage: w.draw?.stage ?? '', hits: w.penalties.reduce((n, k) => n + Math.ceil((k.hit ?? 0) / 0.36), 0),
      rest: w.breakTime > 0, over: w.over, party: a?.party ?? -1 };
    this.was = now;
    if (!a || w.time < a.time || w.time - a.time > 0.5) return out; // uusi ottelu tai hyppy ajassa
    const add = (id: CueId, vol = 1, x = pan) => { out.push({ id, vol: clamp(vol), x }); };
    const fresh = e !== null && now.event !== a.event;
    // Pallo. Vedoilla ja syötöillä ei ole omaa ääntä, vain liekkivana humahtaa
    if (b.owner === null && b.kind === 'shot' && (a.kind !== 'shot' || a.owner !== null)) { if (b.fire) add('fire'); }
    else if (b.owner !== null && a.owner === null) add('touch', 0.25 + Math.hypot(a.vx, a.vy) / 40);
    else if (b.owner === null && a.owner === null && w.goalTimer <= 0) {
      if (Math.hypot(b.vx - a.vx, b.vy - a.vy) > 4 && rinkDistance(b.x, b.y) > -0.6) add('board', Math.hypot(a.vx, a.vy) / 26);
      if (a.vz < -1.6 && b.vz > 0) add('floor', -a.vz / 9);
    }
    // Tapahtumat
    if (fresh) switch (e.type) {
      case 'goal': add('horn', 1, 0); add(e.team === 'home' ? 'roar' : 'groan', 1, 0); break;
      case 'post': add('post'); add('ooh', 1, 0); break;
      case 'save': add('save'); add('ooh', 0.6, 0); break;
      case 'block': add('block'); break;
      case 'tackle': case 'bump': add('tackle', e.type === 'bump' ? 0.5 : 1); break;
      case 'steal': case 'cut': add('steal'); break;
      case 'out': case 'late': case 'early': case 'nogoal': case 'foul': case 'injury': add('whistle', 0.8, 0); break;
      case 'penalty': case 'mouth': add('card', 0.9, 0); break;
    }
    if (now.hits > a.hits) add('board', 0.9, 0.8); // jäähylle menevä lyö laitaa
    if (now.stage === 'live' && a.stage !== 'live') add('whistle', 0.9, 0);
    if ((now.rest && !a.rest) || (now.over && !a.over)) add('end', 1, 0);
    // Kaatumiset
    w.players.forEach((p, i) => { if (now.down[i] && !a.down[i]) { add('fall', 0.8, p.x / 12); if (p.fell % 5 < 2) add('birds', 0.7, p.x / 12); } });
    // Tuuletukset
    const party = partyOf(w);
    if (party && e && now.party !== e.time && starGap(w) < (party === 'slide' ? 3.4 : 0.4)) {
      now.party = e.time;
      if (party !== 'jump') add(party === 'slide' ? 'slide' : party === 'guitar' ? 'riff' : 'heap', 1, 0);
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
