import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Packer, Unpacker, diff, patch } from '../src/delta.ts';
import { GuestTable, HostTable, P2P, cleanCode, newCode, type MakePeer, type Reason } from '../src/p2p.ts';
import { Net, type Phase } from '../src/net.ts';
import { createWorld, type World } from '../src/sim.ts';
import { HOME_KIT } from '../src/teams.ts';
import { defaultRoster } from '../src/players.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(f: () => unknown, what: string) { for (let k = 0; k < 400; k++) { if (f()) return; await wait(10); } assert.fail(`ei tapahtunut: ${what}`); }
class Bus { fs: Record<string, ((v?: any) => void)[]> = {}; on(e: string, f: (v: any) => void) { (this.fs[e] ??= []).push(f); } emit(e: string, v?: unknown) { for (const f of this.fs[e] ?? []) f(v); } }
/** Verkko muistissa: sama rajapinta kuin PeerJS:ssä, viestit viiveellä mutta järjestyksessä. */
function network(delay = 5, shake = 5) {
  const peers = new Map<string, Fake>(), conns: Pipe[] = [], sent = { bytes: 0, n: 0 }; let id = 0;
  class Pipe extends Bus { other!: Pipe; open = false; shut = false; dataChannel = { bufferedAmount: 0 };
    send(d: string) { if (this.shut) throw new Error('kiinni'); if (!this.open) { this.emit('error', { type: 'not-open-yet' }); return; } sent.bytes += d.length; sent.n++; setTimeout(() => { if (this.other.open) this.other.emit('data', d); }, delay); }
    close() { if (this.shut) return; this.shut = true; const was = this.open; this.open = false; if (was) this.emit('close'); setTimeout(() => this.other.close(), delay); } }
  class Fake extends Bus { disconnected = false; destroyed = false; id: string; own: Pipe[] = [];
    constructor(want?: string) { super(); this.id = want ?? `x${++id}`; setTimeout(() => { if (peers.has(this.id)) this.emit('error', { type: 'unavailable-id' }); else { peers.set(this.id, this); this.emit('open', this.id); } }, 1); }
    connect(to: string) { const a = new Pipe(), b = new Pipe(); a.other = b; b.other = a; this.own.push(a); conns.push(a);
      setTimeout(() => { const p = peers.get(to); if (!p) { this.emit('error', { type: 'peer-unavailable' }); return; } p.own.push(b); p.emit('connection', b); setTimeout(() => { if (a.shut || b.shut) return; a.open = b.open = true; b.emit('open'); a.emit('open'); }, shake); }, delay); return a; }
    reconnect() { this.disconnected = false; } destroy() { this.destroyed = true; if (peers.get(this.id) === this) peers.delete(this.id); for (const c of this.own) c.close(); } }
  return { make: (async (want?: string) => new Fake(want)) as unknown as MakePeer, conns, sent, peers };
}
/** Kesken jäänyt testi ei saa jättää yhteyksiä yrittämään ikuisesti. */
const all: { leave: () => void }[] = [];
afterEach(() => { for (const p of all.splice(0)) p.leave(); });
const clock = (f: () => void) => { const t = setInterval(f, 5); return () => clearInterval(t); };
function player(table: HostTable | GuestTable, name: string) {
  const got = { phases: [] as Phase[], lobby: null as any, match: null as any, state: null as World | null, states: 0, full: 0, name };
  const net = new Net(() => table.wire(), () => ({ name, kit: HOME_KIT, cards: defaultRoster(-1), autoLines: true, options: { level: 'normal', minutes: 2, slow: 40, fast: true } }), createWorld(),
    { phase: (p) => got.phases.push(p), match: (m) => { got.match = m; }, state: (w) => { got.state = w; got.states++; }, lobby: (l) => { got.lobby = l; }, full: () => { got.full++; } });
  const p = Object.assign(got, { net, table, leave() { table.close(); net.close(); } }); all.push(p); return p;
}
(globalThis as any).window ??= globalThis;

test('koodi: luettavat merkit, pienet kirjaimet ja välit kelpaavat', () => {
  const all = new Set(Array.from({ length: 500 }, newCode)); assert.ok(all.size > 495);
  for (const c of all) { assert.match(c, /^[A-HJKMNP-Z2-9]{5}$/); assert.equal(cleanCode(` ${c.slice(0, 2).toLowerCase()}-${c.slice(2)} `), c); }
  for (const c of ['', 'ABCD', 'ABCDEF', 'ABC0E', 'ÄBCDE', '<b>ab']) assert.equal(cleanCode(c), null);
});

test('muutospaketti palauttaa tilanteen täsmälleen eikä muuta vanhaa', () => {
  const a = { x: 1, p: [{ a: 1, b: null }, { a: 2, b: { c: 3 } }], gone: 4, list: [1, 2], z: 0 }, b = { x: 1, p: [{ a: 1, b: { d: 1 } }, { a: 5, b: null }], list: [1], z: 0, extra: [] }, keep = structuredClone(a);
  assert.deepEqual(patch(a, JSON.parse(JSON.stringify(diff(a, b)))), b); assert.deepEqual(a, keep); assert.equal(diff(a, keep), undefined);
  assert.throws(() => patch(null, { a: [1] })); assert.equal(({} as any).bad, undefined); patch({}, JSON.parse('{"__proto__":{"bad":[1]}}')); assert.equal(({} as any).bad, undefined);
  const p = new Packer(), u = new Unpacker(); for (const w of [a, b, b, a]) assert.deepEqual(u.unpack(p.pack(JSON.stringify({ t: 'state', w }))), { t: 'state', w });
  assert.deepEqual(u.unpack(p.pack('{"t":"lobby","left":true}')), { t: 'lobby', left: true });
});

test('kaveripeli: koodi, aula, ottelu, katkos ja paluu, kolmas ei mahdu, luojan lähtö kerrotaan', async () => {
  const nw = network(), fails: Reason[] = [], ht = new HostTable((r) => fails.push(r), nw.make, clock), a = player(ht, 'Luoja');
  await until(() => a.lobby, 'aula'); assert.match(ht.code, /^.{5}$/); assert.equal(a.lobby.host, true);
  const gf: Reason[] = [], gt = new GuestTable(ht.code, (r) => gf.push(r), nw.make), b = player(gt, 'Kaveri'), third = player(new GuestTable(ht.code, () => {}, nw.make), 'Kolmas');
  await until(() => a.lobby.foe && b.lobby, 'kaveri aulassa'); await until(() => third.full || b.full, 'täynnä');
  const [real, extra] = b.full ? [third, b] : [b, third]; extra.leave();
  a.net.send({ t: 'ok', on: true }); real.net.send({ t: 'ok', on: true }); await until(() => a.state && real.state, 'ottelu alkoi');
  assert.equal(real.match.names.home, real.name); assert.equal(real.net.team, 'away');
  const from = { ...nw.sent }, t0 = performance.now(), s0 = real.states; await wait(1500); const sec = (performance.now() - t0) / 1000, kb = (nw.sent.bytes - from.bytes) / 1024 / sec;
  console.log(`liikenne ${kb.toFixed(0)} kt/s, ${((real.states - s0) / sec).toFixed(0)} tilannetta/s`); assert.ok(kb < 150 && real.states - s0 > 40);
  // Molemmilla sama tilanne omasta suunnastaan
  a.net.send({ t: 'pause' }); await wait(120); const [w, v] = [a.state!, real.state!]; assert.equal(w.time, v.time); assert.ok(Math.abs(w.ball.x + v.ball.x) < 1e-9);
  w.players.forEach((p, i) => { const q = v.players[(i + 6) % 12]; assert.ok(Math.abs(p.x + q.x) < 1e-9 && Math.abs(p.y + q.y) < 1e-9 && p.energy === q.energy); });
  // Yhteys katkeaa ja palaa samaan otteluun
  a.net.send({ t: 'resume' }); await wait(60); nw.conns.findLast((c) => c.open)!.close(); await until(() => real.phases.at(-1) === 'lost', 'katkos'); await until(() => real.phases.at(-1) === 'live', 'paluu'); assert.equal(real.net.team, 'away');
  a.leave(); await until(() => [...gf].includes('bye') || real !== b, 'hyvästit'); real.leave(); assert.deepEqual(fails, []);
  await wait(450); assert.equal(nw.peers.size, 0, 'koodi vapautuu');
});

test('elonmerkki ei katkaise avautumassa olevaa yhteyttä', async () => {
  const nw = network(5, 250), keep = P2P.beat; P2P.beat = 20;
  try { const ht = new HostTable(() => assert.fail(), nw.make, clock), a = player(ht, 'A'); await until(() => a.lobby, 'aula'); const b = player(new GuestTable(ht.code, () => assert.fail(), nw.make), 'B'); await until(() => b.lobby && a.lobby.foe, 'yhteys'); assert.equal(nw.conns.length, 1); } finally { P2P.beat = keep; }
});

test('jumiin jäänyt kättely yritetään itse uudelleen', async () => {
  const nw = network(), ht = new HostTable(() => assert.fail(), nw.make, clock), a = player(ht, 'A'); await until(() => a.lobby, 'aula');
  let calls = 0; const keep = P2P.again; P2P.again = 60;
  const flaky: MakePeer = async (id) => { const p = await nw.make(id), real = p.connect.bind(p); p.connect = (to, o) => (++calls < 3 ? { on: () => {}, send: () => {}, close: () => {} } : real(to, o)); return p; };
  try { const b = player(new GuestTable(ht.code, () => assert.fail(), flaky), 'B'); await until(() => b.lobby && a.lobby.foe, 'yhteys'); assert.equal(calls, 3); await wait(150); assert.equal(calls, 3, 'yritykset loppuvat'); } finally { P2P.again = keep; }
});

test('väärä koodi, varattu koodi ja kaverin lähtö aulasta', async () => {
  const nw = network(), why: Reason[] = [], lone = player(new GuestTable('ABCDE', (r) => why.push(r), nw.make), 'Yksin'); await until(() => why.length, 'virhe'); assert.deepEqual(why, ['code']); lone.leave();
  let first = true; const busy: MakePeer = async (id) => { if (first) { first = false; await nw.make(id); await wait(5); } return nw.make(id); };
  const ht = new HostTable(() => assert.fail(), busy, clock), a = player(ht, 'A'); await until(() => a.lobby, 'uusi koodi');
  const b = player(new GuestTable(ht.code, () => {}, nw.make), 'B'); await until(() => a.lobby.foe, 'kaveri'); b.leave(); await until(() => !a.lobby.foe, 'kaveri poistui'); assert.ok(a.lobby.host);
  const c = player(new GuestTable(ht.code, () => {}, nw.make), 'C'); await until(() => a.lobby.foe?.name === 'C', 'uusi kaveri samalla koodilla'); c.leave(); a.leave();
  const no: Reason[] = []; const dead = player(new HostTable((r) => no.push(r), async () => { throw new Error('ei verkkoa'); }, clock), 'D'); await until(() => no.length, 'ei palvelua'); assert.deepEqual(no, ['service']); dead.leave();
});
