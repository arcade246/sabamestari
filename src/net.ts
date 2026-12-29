// Selaimen yhteys kaksinpelin huoneeseen (palvelimella tai kaverin selaimessa): näppäimet ulos, tilanteet sisään ja pehmeä liike niiden välillä.
import { DT, LEVELS, type Input, type Team, type World } from './sim.ts';
import { turnWorld } from './duel.ts';
import { blend } from './replay.ts';
import type { Wire } from './p2p.ts';
import type { ClientMsg, Lobby, ServerMsg, Status } from './room.ts';

/** delay = kuvan viive uusimmasta tilanteesta (s): tasaa verkon ja kellon nykimisen. */
export const NET = { delay: 0.028, jump: 0.2, pull: 0.08, retry: 1000, most: 0.15 };
const TOKEN = 'salibandy-paikka';
type Match = Extract<ServerMsg, { t: 'match' }>;
type Handlers = { phase: (p: Phase) => void; match: (m: Match) => void; state: (w: World, s: Status) => void; lobby: (l: Lobby) => void; full: () => void };
export type Phase = 'connecting' | 'lobby' | 'live' | 'lost';
const swap = <T>(r: Record<Team, T>): Record<Team, T> => ({ home: r.away, away: r.home });

export class Net {
  phase: Phase = 'connecting'; team: Team = 'home';
  private ws: Wire | null = null; private closed = false; private timer = 0;
  private frames: World[] = []; private clock = 0; private sent = '';
  private token: string | null = null; // oma paikka, vaikka selain ei sallisi tallennusta
  private slack = NET.delay; private heard = 0;
  private dial: () => Wire; private net: boolean; private join: () => Omit<Extract<ClientMsg, { t: 'join' }>, 't' | 'token'>; private base: World; private on: Handlers;
  /** to = palvelimen osoite tai valmis yhteys. base = maailma, josta otetaan kentät, joita ei lähetetä. */
  constructor(to: string | (() => Wire), join: Net['join'], base: World, on: Handlers) { this.net = typeof to !== 'string'; this.dial = typeof to === 'string' ? () => new WebSocket(to) as unknown as Wire : to; this.join = join; this.base = base; this.on = on; this.open(); }

  get live() { return this.phase === 'live'; }
  private set(p: Phase) { if (this.phase !== p) { this.phase = p; this.on.phase(p); } }
  private open() {
    const ws = this.ws = this.dial();
    ws.onopen = () => { let token = this.token; if (!token) try { token = sessionStorage.getItem(TOKEN); } catch { /* ei tallennusta */ } this.send({ t: 'join', token, ...this.join() }); this.sent = ''; };
    ws.onmessage = (e) => { if (!this.closed && ws === this.ws) this.receive((typeof e.data === 'string' ? JSON.parse(e.data) : e.data) as ServerMsg); };
    ws.onclose = () => {
      if (this.closed || ws !== this.ws) return;
      this.set(this.phase === 'live' || this.phase === 'lost' ? 'lost' : 'connecting');
      this.timer = window.setTimeout(() => this.open(), NET.retry);
    };
  }
  send(m: ClientMsg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  /** Lähetetään vain muutokset. Palvelin käyttää jokaisen vähintään yhden askeleen, joten nopeakin näpäys ehtii mukaan. */
  input(i: Input) { const s = JSON.stringify(i); if (s !== this.sent) { this.sent = s; this.send({ t: 'in', i }); } }
  close() { if (this.closed) return; this.closed = true; this.send({ t: 'quit' }); clearTimeout(this.timer); this.ws?.close(); try { sessionStorage.removeItem(TOKEN); } catch { /* ei tallennusta */ } }

  private receive(m: ServerMsg) {
    const away = this.team === 'away';
    if (m.t === 'hello') { this.team = m.team; this.token = m.token; try { sessionStorage.setItem(TOKEN, m.token); } catch { /* ei tallennusta */ } }
    else if (m.t === 'lobby') { this.set('lobby'); this.on.lobby(m); }
    else if (m.t === 'match') { this.frames = []; this.on.match(away ? { ...m, names: swap(m.names), kits: swap(m.kits), cards: swap(m.cards) } : m); this.set('live'); }
    else if (m.t === 'full') this.on.full(); // paikka voi vapautua: yhteys yritetään uudelleen
    else if (m.t === 'state' && this.live) {
      const full = { ...this.base, ...m.w }, w = away ? turnWorld(full) : full;
      // Netissä tilanteet tulevat epätasaisesti: kuvan viive kasvaa pahimman välin mukaan ja lyhenee hitaasti takaisin
      if (this.net) { const now = performance.now(), gap = (now - this.heard) / 1000; this.heard = now; this.slack = Math.max(NET.delay, gap < 0.4 ? Math.min(NET.most, gap * 1.25) : 0, this.slack * 0.995); }
      this.frames.push(w); if (this.frames.length > 20) this.frames.shift();
      this.on.state(w, away ? { paused: m.paused && (m.paused === 'home' ? 'away' : 'home'), gone: swap(m.gone), ready: swap(m.ready) } : m);
    }
  }

  /** Piirrettävä tilanne: kahden viimeisimmän väliltä, hieman uusinta jäljessä. seconds = edellisestä kuvasta kulunut aika. */
  view(seconds: number): World | null {
    const f = this.frames, end = f.at(-1);
    if (!end) return null;
    const want = end.time - this.slack;
    this.clock += seconds * LEVELS[end.level].speed;
    if (Math.abs(want - this.clock) > NET.jump) this.clock = want; else this.clock += (want - this.clock) * NET.pull;
    this.clock = Math.min(this.clock, end.time);
    let i = f.length - 1;
    while (i > 0 && f[i - 1].time > this.clock) i--;
    const b = f[i], a = f[i - 1];
    return !a || b.time - a.time < DT / 2 || b.time < this.clock ? b : blend(a, b, Math.max(0, (this.clock - a.time) / (b.time - a.time)));
  }
}
