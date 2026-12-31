import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocket as Ws } from 'ws';
import { DT, createWorld, passPreview, type Input, type World } from '../src/sim.ts';
import { ROOM, Room, cleanInput, type Link } from '../src/room.ts';
import { Net, type Phase } from '../src/net.ts';
import { HOME_KIT } from '../src/teams.ts';
import { defaultRoster } from '../src/players.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
type Got = { t: string; [k: string]: any };
function client(room: Room, name: string, token: string | null = null, options = {}) {
  const got: Got[] = [], c = { got, closed: false, full: 0, link: null as unknown as Link, send: (m: unknown) => room.message(c.link, typeof m === 'string' ? m : JSON.stringify(m)), last: (t: string) => got.findLast((m) => m.t === t) };
  c.link = { send: (s) => { got.push(JSON.parse(s)); }, backlog: () => c.full, close: () => { c.closed = true; } };
  c.send({ t: 'join', token, name, kit: HOME_KIT, cards: defaultRoster(-1), floor: (room as any).seats.home ? 3 : 4, // luojalla violetti
    autoLines: true, options });
  return c;
}
let n = 0;
const room = () => new Room([], () => `avain${++n}`);
const ok = (...cs: { send: (m: unknown) => void }[]) => { for (const c of cs) c.send({ t: 'ok', on: true }); };
/** Huone, jossa kaksi pelaajaa on kuitannut ja ottelu käy. */
function pair() { const r = room(), a = client(r, 'A'), b = client(r, 'B'); ok(a, b); return { r, a, b }; }
const go = (r: Room, s: number) => { for (let k = 0; k < s / DT; k++) r.tick(DT); };

test('kaksi pelaajaa: ottelu alkaa kun molemmat ovat valmiita, kolmas ei mahdu, tilanne kulkee molemmille', () => {
  const r = room(), a = client(r, 'Koti'); assert.equal(a.last('hello')!.team, 'home'); assert.equal(a.last('lobby')!.foe, null); ok(a); go(r, 1); assert.equal(a.last('state'), undefined);
  const b = client(r, 'Koti'), c = client(r, 'Kolmas'); assert.equal(b.last('hello')!.team, 'away'); assert.ok(c.last('full')); assert.ok(c.closed); go(r, 1); assert.equal(r.duel, null);
  assert.deepEqual([a.last('lobby')!.me.ok, a.last('lobby')!.foe.ok], [false, false], 'yksin kuittaus ei jää voimaan'); ok(b); assert.equal(r.duel, null); ok(a);
  assert.deepEqual([a.last('match')!.floor, b.last('match')!.floor], [4, 4], 'pelataan luojan hallissa'); assert.notEqual(a.last('match')!.names.home, a.last('match')!.names.away); assert.notDeepEqual(a.last('match')!.kits.home, a.last('match')!.kits.away);
  go(r, 1); assert.deepEqual(a.last('state'), b.last('state')); const s = a.got.filter((m) => m.t === 'state').length; assert.ok(s > 50 && s <= 62, `${s}`);
  assert.equal(JSON.stringify(a.got).includes('seed'), false); assert.ok(!JSON.stringify(b.got).includes(a.last('hello')!.token), 'toisen avain ei vuoda');
  const size = JSON.stringify(a.last('state')).length; console.log('tilanteen koko', size); assert.ok(size < 12000);
  a.full = ROOM.backlog + 1; const had = a.got.length, bh = b.got.length; go(r, 0.5); assert.equal(a.got.length, had); assert.ok(b.got.length > bh);
});

test('näppäimet: kumpikin liikuttaa omaansa, nopea näpäys ehtii mukaan ja vieraan suunta käännetään', () => {
  const { r, a, b } = pair(), w = r.duel!.world; w.draw = null; w.ball.x = 8; w.ball.y = 0;
  const p = w.players[w.controlled], q = w.players[w.guest!.controlled], py = p.y, qy = q.y;
  a.send({ t: 'in', i: { ...idle, y: 1 } }); b.send({ t: 'in', i: { ...idle, y: 1 } }); go(r, 0.4); assert.ok(p.y > py + 0.3); assert.ok(q.y < qy - 0.3, 'vieraan alas on kentällä ylös');
  a.send({ t: 'pause' }); let t = w.time; go(r, 1); assert.equal(w.time, t); assert.equal(b.last('state')!.paused, 'home'); b.send({ t: 'resume' }); r.tick(DT * 3); assert.ok(w.time > t);
  const i = w.controlled; Object.assign(w.ball, { owner: i, kind: 'loose', z: 0 }); a.send({ t: 'in', i: idle }); go(r, 0.1);
  a.send({ t: 'in', i: { ...idle, y: -1, passLow: true } }); a.send({ t: 'in', i: idle }); go(r, 0.1); assert.equal(w.ball.kind, 'pass', 'painallus ja nosto samassa askeleessa');
});

test('virheelliset viestit eivät kaada eivätkä pääse peliin', () => {
  const { r, a, b } = pair();
  for (const m of ['', 'x', 'null', '5', '[]', '{}', '{"t":"in"}', '{"t":"in","i":7}', '{"t":"in","i":{"x":1e999,"y":"9","shoot":"joo"}}', '{"t":"__proto__"}', '{"t":"join"}', '{"t":"lines"}', '{"t":"set","options":{"minutes":3}}', '{"t":"ok","on":true}', '{"t":"lobby"}']) { a.send(m); go(r, 0.05); }
  assert.deepEqual(cleanInput({ x: 50, y: NaN, shoot: 1, sprint: true }), { x: 1, y: 0, sprint: true, passLow: false, passHigh: false, shoot: false, deke: false, change: false });
  for (let k = 0; k < 500; k++) a.send({ t: 'in', i: { ...idle, x: k % 2 } });
  go(r, 1); for (const p of r.duel!.world.players) assert.ok(Number.isFinite(p.x + p.y)); assert.ok(b.last('state'));
  const s = room(), x = client(s, 'X'); s.message(x.link, '{"t":"in","i":{}}'); const link: Link = { send: () => {}, backlog: () => 0, close: () => {} };
  s.message(link, '{"t":"join","name":{"a":1},"kit":"zz","cards":[null,5],"token":{}}'); for (const m of ['{"t":"set"}', '{"t":"ok"}', '{"t":"set","options":{"minutes":1}}']) s.message(link, m);
  assert.equal(x.last('lobby')!.options.minutes, 2, 'vain luoja säätää'); s.message(link, '{"t":"ok","on":true}'); ok(x); go(s, 0.5); assert.ok(s.duel);
});

test('katkos: ottelu odottaa, oma avain palauttaa paikan, muuten paikka vapautuu; lopetus kertoo toiselle', () => {
  const { r, a, b } = pair(), w = r.duel!.world, key = b.last('hello')!.token; go(r, 0.5); w.score.home = 3;
  r.drop(b.link); const t = w.time; go(r, 5); assert.equal(w.time, t); assert.equal(a.last('state')!.gone.away, true); a.send({ t: 'resume' }); go(r, 1); assert.equal(w.time, t);
  const c = client(r, 'C'); assert.ok(c.last('full'), 'paikka on vielä varattu');
  const b2 = client(r, 'B', key); assert.equal(b2.last('hello')!.team, 'away'); assert.ok(b2.last('match')); go(r, 1); assert.equal(w.time, t); assert.equal(a.last('state')!.gone.away, false); assert.equal(b2.last('state')!.w.score.home, 3);
  a.send({ t: 'resume' }); go(r, 0.2); assert.ok(w.time > t);
  r.drop(b2.link); go(r, ROOM.free + 1); const d = client(r, 'D'); assert.equal(d.last('hello')!.team, 'away'); assert.equal(r.duel, null, 'uusi vastustaja: takaisin aulaan'); ok(a, d); assert.equal(r.duel!.world.score.home, 0);
  a.send({ t: 'quit' }); assert.deepEqual([d.last('lobby')!.left, d.last('lobby')!.host, d.last('lobby')!.foe, d.last('hello')!.team], [true, true, null, 'home']); assert.ok(a.closed && !d.closed); assert.equal(r.duel, null); r.drop(a.link); r.drop(d.link); assert.equal(client(r, 'E').last('hello')!.team, 'home');
  const e = room(), x = client(e, 'X'), y = client(e, 'Y'); ok(x, y); e.drop(x.link); e.drop(y.link); go(e, ROOM.empty + 1); assert.equal(e.duel, null);
});

test('aula: luoja valitsee asetukset, muutos peruu kuittaukset ja luojan lähtiessä toinen jatkaa', () => {
  const r = room(), a = client(r, 'A', null, { level: 'hard', minutes: 3, slow: 0, fast: false }), b = client(r, 'B', null, { level: 'easy', minutes: 1, slow: 60 });
  assert.deepEqual(b.last('lobby')!.options, { level: 'hard', minutes: 3, slow: 0, fast: false, foul: 'low', strict: 'low', extra: true }); assert.deepEqual([a.last('lobby')!.host, b.last('lobby')!.host, b.last('lobby')!.foe.name], [true, false, 'A']);
  assert.notDeepEqual(a.last('lobby')!.me.kit, a.last('lobby')!.foe.kit, 'aulassa näkyvät ottelun asut');
  ok(b); assert.equal(a.last('lobby')!.foe.ok, true); a.send({ t: 'set', options: { minutes: 1, level: 'x', slow: 7 } }); assert.deepEqual(b.last('lobby')!.options, { level: 'hard', minutes: 1, slow: 0, fast: false, foul: 'low', strict: 'low', extra: true }); assert.equal(b.last('lobby')!.me.ok, false);
  ok(a); a.send({ t: 'ok', on: false }); ok(b); assert.equal(r.duel, null); ok(a); const w = r.duel!.world; assert.deepEqual([w.level, w.rules.minutes, a.last('match')!.slow], ['hard', 1, 0]);
  // Ottelun jälkeen uusi ottelu tai aula
  a.send({ t: 'lobby' }); assert.ok(r.duel, 'kesken pelin ei aulaan'); w.over = true; a.send({ t: 'ready' }); go(r, 0.1); assert.equal(b.last('state')!.ready.home, true); b.send({ t: 'lobby' }); assert.equal(r.duel, null); assert.equal(a.last('lobby')!.left, false); assert.equal(a.last('lobby')!.me.ok, false);
  a.send({ t: 'quit' }); assert.deepEqual([b.last('hello')!.team, b.last('lobby')!.host, b.last('lobby')!.left], ['home', true, false]);
  b.send({ t: 'set', options: { minutes: 2, foul: 'off', strict: 'high' } }); const c = client(r, 'C'); ok(b, c); assert.deepEqual([r.duel!.sides.home.name, r.duel!.world.rules.minutes, r.duel!.world.rules.foul, r.duel!.world.rules.strict], ['B', 2, 0, 2]);
});

test('selaimen yhteys: molemmat näkevät itsensä alhaalla, liike on tasaista ja katkoksesta palataan', () => {
  // Kaksi yhteyttä suoraan huoneeseen ilman verkkoa
  const socks: any[] = [], timers: (() => void)[] = [], stores = [new Map<string, string>(), new Map<string, string>()]; let who = 0;
  const r = room(), g = globalThis as any, keep = { WebSocket: g.WebSocket, window: g.window, sessionStorage: Object.getOwnPropertyDescriptor(g, 'sessionStorage') };
  class Fake { static OPEN = 1; readyState = 1; onopen: any; onmessage: any; onclose: any; who = who; link: Link = { send: (s) => { who = this.who; this.onmessage?.({ data: s }); }, backlog: () => 0, close: () => this.cut() };
    constructor() { socks.push(this); } send(s: string) { r.message(this.link, s); } close() { this.cut(); } cut() { if (this.readyState !== 1) return; this.readyState = 3; r.drop(this.link); who = this.who; this.onclose?.(); } }
  g.WebSocket = Fake; g.window = { setTimeout: (f: () => void) => timers.push(f) };
  Object.defineProperty(g, 'sessionStorage', { configurable: true, value: { getItem: (k: string) => stores[who].get(k) ?? null, setItem: (k: string, v: string) => stores[who].set(k, v), removeItem: (k: string) => stores[who].delete(k) } });
  try {
    const phases: Phase[][] = [[], []], lobbies: any[] = [], state: World[] = [], kits: any[] = [];
    const nets = [0, 1].map((i) => { who = i; const net = new Net('ws://x', () => ({ name: `P${i}`, kit: HOME_KIT, cards: defaultRoster(-1), floor: 0, autoLines: true, options: { level: 'normal', minutes: 2, slow: 40 } }), createWorld(), { phase: (p) => phases[i].push(p), match: (m) => { kits[i] = m; }, state: (w) => { state[i] = w; }, lobby: (l) => { lobbies[i] = l; }, full: () => assert.fail('täynnä') }); socks[i].onopen(); return net; });
    for (const x of nets) x.send({ t: 'ok', on: true });
    assert.deepEqual(phases, [['lobby', 'live'], ['lobby', 'live']]); assert.equal(kits[0].names.home, 'P0'); assert.equal(kits[1].names.home, 'P1'); assert.deepEqual(kits[0].kits.home, kits[1].kits.away);
    const w = r.duel!.world; w.draw = null; w.ball.x = 6; w.ball.y = 3;
    for (const x of nets) x.input({ ...idle, y: -1 });
    const seen: number[][] = [[], []];
    for (let k = 0; k < 90; k++) { r.tick(k % 3 === 1 ? 0 : k % 3 === 2 ? DT * 2 : DT); for (const i of [0, 1]) { const v = nets[i].view(DT)!; seen[i].push(v.players[1].y); passPreview(v, { x: 0, y: -1 }); } } // palvelin nykii, kuva ei
    for (const i of [0, 1]) { assert.equal(state[i].players[state[i].controlled].team, 'home'); assert.ok(state[i].players[5].homeY > 15); }
    assert.ok(Math.abs(state[0].ball.y + state[1].ball.y) < 1e-9);
    const all = [0, 1].flatMap((i) => seen[i].slice(41).map((y, k) => Math.abs(y - seen[i][k + 40]))); assert.ok(Math.max(...all) < 0.25, `suurin hyppy ${Math.max(...all)}`);
    socks[1].cut(); assert.equal(phases[1].at(-1), 'lost'); who = 1; timers.pop()!(); socks.at(-1).onopen(); assert.equal(phases[1].at(-1), 'live'); assert.equal(nets[1].team, 'away');
    nets[0].close(); assert.equal(phases[1].at(-1), 'lobby'); assert.ok(lobbies[1].left && lobbies[1].host); assert.equal(nets[1].team, 'home'); assert.equal(stores[0].size, 0); assert.equal(timers.length, 0, 'lopetettu ottelu ei yhdistä uudelleen');
  } finally { g.WebSocket = keep.WebSocket; g.window = keep.window; if (keep.sessionStorage) Object.defineProperty(g, 'sessionStorage', keep.sessionStorage); else delete g.sessionStorage; }
});

test('palvelin: jakaa vain pelin tiedostot ja hyväksyy vain oman sivun yhteydet', async () => {
  const port = 5291, base = `127.0.0.1:${port}`, p = spawn(process.execPath, [fileURLToPath(new URL('../server/server.ts', import.meta.url)), `--portti=${port}`, '--osoite=127.0.0.1'], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise((ok, no) => { p.stdout.once('data', ok); p.once('exit', no); });
    for (const path of ['/package.json', '/%2e%2e/package.json', '/..%2f..%2fpackage.json', '/..%5cpackage.json', '/%zz', '/ei.js']) assert.ok([400, 404].includes((await fetch(`http://${base}${path}`)).status), path);
    assert.equal((await fetch(`http://${base}/`, { method: 'POST' })).status, 405);
    const open = (origin?: string) => new Promise<Ws | null>((ok) => { const s = new Ws(`ws://${base}/ws`, { origin }); s.on('open', () => ok(s)); s.on('error', () => ok(null)); });
    assert.equal(await open('http://paha.example'), null); assert.equal(await open(), null);
    const a = (await open(`http://${base}`))!, b = (await open('http://localhost:5199'))!; let states = 0;
    for (const s of [a, b]) s.on('message', (m) => { const v = JSON.parse(m.toString()); if (v.t === 'lobby' && v.foe && !v.me.ok) s.send('{"t":"ok","on":true}'); if (s === b && v.t === 'state') states++; });
    for (const s of [a, b]) s.send(JSON.stringify({ t: 'join', token: null, name: 'X', kit: HOME_KIT, cards: defaultRoster(-1), autoLines: true }));
    await new Promise((ok) => setTimeout(ok, 1500)); assert.ok(states > 40, `tilanteita ${states}`); a.close(); b.close();
  } finally { p.kill(); }
});

test('taktiikat: kumpikin valitsee salassa ja vaihtaa tauolla', () => {
  const r = room(), a = client(r, 'A'), b = client(r, 'B'), plan = (t: 'home' | 'away') => { const p = r.duel!.world.plan[t]; return p && `${p.attack}+${p.defence}`; };
  a.send({ t: 'plan', plan: { attack: 'wide', defence: '122' } }); ok(a); b.send({ t: 'plan', plan: { attack: 'overload', defence: '221' } }); assert.equal(b.last('lobby')!.foe.ok, true, 'oma valinta ei peru kuittausta'); ok(b);
  assert.deepEqual([plan('home'), plan('away')], ['wide+122', 'overload+221']); go(r, 1);
  for (const c of [a, b]) for (const word of ['"plan"', '"attack"', 'overload', '"221"', '"122"']) assert.equal(JSON.stringify(c.got).includes(word), false, `toisen taktiikka ei vuoda: ${word}`);
  b.send({ t: 'plan', plan: { attack: 'x', defence: 7 } }); r.duel!.world.breakTime = 2; for (const c of [a, b]) c.send({ t: 'ready' });
  assert.deepEqual([r.duel!.world.period, plan('home'), plan('away')], [2, 'wide+122', 'rotate+212'], 'viallinen valinta on perustaktiikka');
  a.send({ t: 'plan', plan: null }); r.duel!.world.breakTime = 2; for (const c of [a, b]) c.send({ t: 'ready' }); assert.deepEqual([r.duel!.world.period, plan('home')], [3, null], 'ilman kuvioita');
});
