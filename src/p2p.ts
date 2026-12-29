// Kaksinpeli selaimesta selaimeen: ottelun luojan selain pyörittää huonetta ja kaveri liittyy lyhyellä koodilla.
// PeerJS:n julkinen palvelu vain esittelee selaimet toisilleen, itse peli kulkee suoraan niiden välillä.
import { Packer, Unpacker } from './delta.ts';
import { Room, type Link } from './room.ts';

/** Samat osat kuin WebSocketissa, joten Net ei tiedä, kumpaa pitkin peli kulkee. */
export type Wire = { readyState: number; onopen: (() => void) | null; onmessage: ((e: { data: unknown }) => void) | null; onclose: (() => void) | null; send: (text: string) => void; close: () => void };
/** code = koodilla ei löydy peliä, blocked = verkko estää, service = esittelypalvelu ei vastaa, bye = luoja lopetti, lost = yhteys ei palannut, full = paikat täynnä. */
export type Reason = 'code' | 'blocked' | 'service' | 'bye' | 'lost' | 'full';
type On = { on: (event: string, f: (v: any) => void) => unknown };
export type Conn = On & { send: (text: string) => void; close: () => void; dataChannel?: { bufferedAmount: number } | null };
export type PeerLike = On & { connect: (id: string, options: object) => Conn; destroy: () => void; reconnect: () => void; disconnected: boolean; destroyed: boolean };
export type MakePeer = (id?: string) => Promise<PeerLike>;

export const P2P = { prefix: 'sabamestari-1-', letters: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', length: 5, beat: 1000, silent: 6000, open: 16_000, again: 5000, lost: 45_000, size: 16_384, guests: 6 };
const BEAT = '.', BYE = '{"t":"bye"}';
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
/** Koodissa ei ole helposti sekoittuvia merkkejä (0 ja O, 1, I ja L). */
export const newCode = () => { let s = ''; while (s.length < P2P.length) for (const b of random(8)) if (b < P2P.letters.length * 8 && s.length < P2P.length) s += P2P.letters[b % P2P.letters.length]; return s; };
/** Käsin kirjoitettu koodi: pienet kirjaimet, välit ja viivat kelpaavat. null = ei voi olla koodi. */
export function cleanCode(v: string): string | null {
  const s = v.toUpperCase().replace(/[\s-]/g, '');
  return s.length === P2P.length && [...s].every((c) => P2P.letters.includes(c)) ? s : null;
}
const realPeer: MakePeer = async (id) => { const { Peer } = await import('peerjs'); return (id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 })) as unknown as PeerLike; };

/** Tasainen kello, joka käy myös, kun välilehti on taustalla. */
function worker(f: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),5)'], { type: 'text/javascript' })), w = new Worker(url);
    w.onmessage = f; return () => { w.terminate(); URL.revokeObjectURL(url); };
  } catch { const t = setInterval(f, 5); return () => clearInterval(t); }
}
const wire = (): Wire => ({ readyState: 0, onopen: null, onmessage: null, onclose: null, send: () => {}, close: () => {} });
const shut = (w: Wire) => { if (w.readyState === 3) return; w.readyState = 3; w.onclose?.(); };

/** Ottelun luoja: huone ja kello tässä selaimessa. */
export class HostTable {
  code = ''; readonly room = new Room([], () => [...random(16)].map((b) => b.toString(16).padStart(2, '0')).join(''));
  private peer: PeerLike | null = null; private ready = false; private closed = false; private waiting: (() => void)[] = [];
  private guests = new Set<{ conn: Conn; link: Link; heard: number; open: boolean }>(); private stop: () => void; private last = performance.now(); private beat = 0;
  private fail: (r: Reason) => void; private make: MakePeer;
  constructor(fail: (r: Reason) => void, make: MakePeer = realPeer, clock: (f: () => void) => () => void = worker) { this.fail = fail; this.make = make; this.stop = clock(() => this.tick()); void this.start(); }

  private async start() {
    const code = newCode(); let peer: PeerLike;
    try { peer = await this.make(P2P.prefix + code); } catch { if (!this.closed) this.fail('service'); return; }
    if (this.closed) { peer.destroy(); return; }
    this.peer = peer;
    peer.on('open', () => { if (this.closed || this.ready) return; this.code = code; this.ready = true; for (const f of this.waiting.splice(0)) f(); });
    peer.on('connection', (c: Conn) => this.accept(c));
    peer.on('error', (e: { type?: string }) => {
      if (this.closed || this.ready || peer !== this.peer) return;
      peer.destroy();
      if (e?.type === 'unavailable-id') void this.start(); else this.fail('service'); // koodi oli jo jollakulla
    });
    // Käynnissä oleva peli ei tarvitse esittelypalvelua, mutta kaverin paluu tarvitsee
    peer.on('disconnected', () => { if (this.ready) setTimeout(() => { if (!this.closed && peer.disconnected && !peer.destroyed) try { peer.reconnect(); } catch { /* yritetään seuraavalla kerralla */ } }, 3000); });
  }
  private accept(conn: Conn) {
    if (this.closed || this.guests.size >= P2P.guests) { conn.close(); return; }
    const packer = new Packer(); let gone = false;
    const drop = () => { if (gone) return; gone = true; this.guests.delete(g); this.room.drop(link); conn.close(); };
    const say = (text: string) => { if (!gone) try { conn.send(text); } catch { drop(); } };
    // Netissä jono pidetään lyhyenä: vanhentunut tilanne on turha
    const link: Link = { send: (text) => say(packer.pack(text)), backlog: () => (conn.dataChannel?.bufferedAmount ?? 0) * 6, close: () => { setTimeout(drop, 300); } };
    const g = { conn, link, heard: performance.now(), open: false }; this.guests.add(g);
    conn.on('open', () => { g.open = true; g.heard = performance.now(); });
    conn.on('data', (d: unknown) => { g.heard = performance.now(); if (!gone && typeof d === 'string' && d !== BEAT && d.length <= P2P.size) this.room.message(link, d); });
    conn.on('close', drop); conn.on('error', drop);
  }
  private tick() {
    if (this.closed) return;
    const now = performance.now(); this.room.tick(Math.min(0.25, (now - this.last) / 1000)); this.last = now;
    if (now - this.beat < P2P.beat) return;
    this.beat = now;
    // Avautumassa olevalle ei saa lähettää mitään: PeerJS pitää sitä virheenä ja yhteys katkeaisi
    for (const g of [...this.guests]) if (now - g.heard > (g.open ? P2P.silent : P2P.open)) { g.conn.close(); this.guests.delete(g); this.room.drop(g.link); } else if (g.open) try { g.conn.send(BEAT); } catch { /* sulkeutumassa */ }
  }
  /** Luojan oma yhteys huoneeseen: ei verkkoa välissä. */
  wire(): Wire {
    const w = wire(), link: Link = { send: (data) => { if (w.readyState === 1) w.onmessage?.({ data }); }, backlog: () => 0, close: () => shut(w) };
    w.send = (text) => { if (w.readyState === 1 && !this.closed) this.room.message(link, text); };
    w.close = () => shut(w);
    const open = () => { if (w.readyState === 0) { w.readyState = 1; w.onopen?.(); } };
    if (this.ready) setTimeout(open, 0); else this.waiting.push(open);
    return w;
  }
  close() {
    if (this.closed) return;
    this.closed = true; this.stop();
    for (const g of this.guests) if (g.open) try { g.conn.send(BYE); } catch { /* jo poikki */ }
    setTimeout(() => this.peer?.destroy(), 300); // hyvästit ehtivät perille
  }
  /** Sivu suljetaan: ei aikaa odottaa. */
  leave() { this.close(); this.peer?.destroy(); }
}

/** Koodilla liittyvä kaveri. */
export class GuestTable {
  readonly code: string; private peer: PeerLike | null = null; private closed = false; private joined = false; private lost = 0; private trouble: ((r: Reason) => void) | null = null;
  private fail: (r: Reason) => void; private make: MakePeer;
  constructor(code: string, fail: (r: Reason) => void, make: MakePeer = realPeer) { this.code = code; this.fail = fail; this.make = make; }

  private async meet(): Promise<PeerLike> {
    if (this.peer && !this.peer.disconnected && !this.peer.destroyed) return this.peer;
    this.peer?.destroy();
    const peer = this.peer = await this.make();
    peer.on('error', (e: { type?: string }) => this.trouble?.(e?.type === 'peer-unavailable' ? 'code' : e?.type === 'webrtc' || e?.type === 'browser-incompatible' ? 'blocked' : 'service'));
    await new Promise<void>((ok) => { peer.on('open', () => ok()); });
    return peer;
  }
  wire(): Wire {
    const w = wire(), unpacker = new Unpacker(); let conn: Conn | null = null, heard = performance.now(), beat: ReturnType<typeof setInterval> | undefined, done = false, again: ReturnType<typeof setTimeout> | undefined; const tries: Conn[] = [];
    const end = () => { if (done) return; done = true; clearTimeout(limit); clearInterval(beat); clearTimeout(again); if (this.trouble === stop) this.trouble = null; for (const c of tries) c.close(); shut(w); };
    /** Ensimmäinen yritys kertoo syyn, katkennutta yhteyttä yritetään hetki uudelleen. */
    const stop = (r: Reason) => {
      if (done || w.readyState === 3 || (w.readyState === 1 && r !== 'bye')) return; // auki oleva peli ei tarvitse esittelypalvelua
      const over = r === 'bye' || !this.joined || (this.lost > 0 && performance.now() - this.lost > P2P.lost);
      if (!over) { end(); return; }
      w.onclose = null; end(); if (!this.closed) this.fail(this.joined && r !== 'bye' ? 'lost' : r);
    };
    const limit = setTimeout(() => stop(this.peer && !this.peer.disconnected ? 'blocked' : 'service'), P2P.open);
    this.trouble = stop;
    w.send = (text) => { if (w.readyState === 1) try { conn!.send(text); } catch { end(); } };
    w.close = () => setTimeout(end, 100); // lopetusviesti ehtii perille
    this.meet().then((peer) => {
      // Kättely jää joskus jumiin. Uusi yritys käynnistyy vanhan rinnalle, ja ensimmäisenä auennut voittaa.
      const call = () => {
        if (done || this.closed || w.readyState !== 0) return;
        again = setTimeout(call, P2P.again);
        const c = peer.connect(P2P.prefix + this.code, { serialization: 'raw', reliable: true }); tries.push(c);
        const broken = () => { if (conn === c) { this.lost ||= performance.now(); end(); } };
        c.on('open', () => {
          if (done || conn) { c.close(); return; }
          conn = c; clearTimeout(limit); clearTimeout(again); for (const o of tries) if (o !== c) o.close();
          this.joined = true; this.lost = 0; heard = performance.now(); w.readyState = 1; w.onopen?.();
          beat = setInterval(() => { if (performance.now() - heard > P2P.silent) broken(); else w.send(BEAT); }, P2P.beat);
        });
        c.on('data', (d: unknown) => {
          if (conn !== c) return;
          heard = performance.now();
          if (typeof d !== 'string' || d === BEAT || w.readyState !== 1) return;
          if (d === BYE) { stop('bye'); return; }
          let data; try { data = unpacker.unpack(d); } catch { broken(); return; } // epätahti: uusi yhteys aloittaa koko tilanteesta
          w.onmessage?.({ data });
        });
        c.on('close', broken); c.on('error', broken);
      };
      call();
    }).catch(() => stop('service'));
    return w;
  }
  close() { if (this.closed) return; this.closed = true; this.trouble = null; setTimeout(() => this.peer?.destroy(), 400); }
  leave() { this.closed = true; this.peer?.destroy(); }
}
