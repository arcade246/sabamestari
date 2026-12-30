import test from 'node:test';
import assert from 'node:assert/strict';
import { Capture, PadReader, bindName, bindPad, cleanPads, defaultSetup, direction, padActions, padKey, padName, pressedNow, type Raw } from '../src/pad.ts';
import { cleanStore } from '../src/store.ts';
import { pickSeat, seatsFor } from '../src/seats.ts';

const X360 = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', BIT = '8BitDo SN30 Pro (Vendor: 2dc8 Product: 6001)', OLD = 'USB Gamepad (Vendor: 0079 Product: 0006)';
function raw(id: string, down: number[] = [], axes: number[] = [0, 0, 0, 0]): Raw {
  const std = id === X360, a = std ? axes : [...axes, 0, 0, 0, 0, 0, 9 / 7].slice(0, 10);
  if (!std && a.length === 10 && axes.length < 10) a[9] = 9 / 7;
  return { id, mapping: std ? 'standard' : '', axes: a, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: +down.includes(i) })) };
}
const hatAt = (id: string, v: number) => { const r = raw(id); return { ...r, axes: [...r.axes.slice(0, 9), v] }; };
const read = (p: PadReader, r: Raw, t: number, s = defaultSetup(r)) => { p.update(r, s, t); return [...p.held].sort().join(); };

test('oletusnapit: Xbox 360, 8BitDo ja vanha USB-ohjain saavat kaikki toiminnot ilman päällekkäisyyksiä', () => {
  for (const id of [X360, BIT, OLD]) for (const layout of ['full', 'two'] as const) {
    const s = defaultSetup(raw(id), layout), used = padActions(layout).flatMap((a) => s.binds[a.id]);
    assert.equal(new Set(used).size, used.length); 
    for (const { id: a } of padActions(layout)) if (!['up', 'down', 'left', 'right'].includes(a)) assert.ok(s.binds[a].length, `${id} ${layout} ${a}`);
  }
  assert.equal(read(new PadReader(), raw(X360, [0, 7]), 0), 'pass,sprint');
  assert.equal(read(new PadReader(), raw(BIT, [0, 11]), 0), 'pause,shoot');
});

test('tatti: keskialue, tasainen vauhti, täysi viisto kuten nuolilla. Risti toimii napeista ja yhdestä akselista', () => {
  const s = defaultSetup(raw(X360)), at = (x: number, y: number) => direction(raw(X360, [], [x, y, 0, 0]), s);
  assert.deepEqual(at(0.15, -0.1), { x: 0, y: 0 }); assert.deepEqual(at(0, -1), { x: 0, y: -1 }); assert.deepEqual(at(0.1, -1), { x: 0, y: -1 });
  const d = at(0.707, -0.707); assert.ok(Math.abs(d.x - 1) < 1e-6 && Math.abs(d.y + 1) < 1e-6);
  const half = at(0.55, 0); assert.ok(half.x > 0.3 && half.x < 0.6);
  assert.deepEqual(direction(raw(X360, [12, 15]), s), { x: 1, y: -1 });
  const b = defaultSetup(raw(BIT));
  for (const [v, x, y] of [[-1, 0, -1], [-5 / 7, 1, -1], [-3 / 7, 1, 0], [1 / 7, 0, 1], [5 / 7, -1, 0], [1, -1, -1], [9 / 7, 0, 0], [0, 0, 0]]) assert.deepEqual(direction(hatAt(BIT, v), b), { x, y }, String(v));
  assert.deepEqual(direction(raw(BIT, [], [-1, 0]), b), { x: -1, y: 0 }); // NES-ohjaimen risti näkyy tattina
});

test('painallus huomataan kerran, eikä valikon sulkenut nappi vaikuta pelissä ennen nostoa', () => {
  const p = new PadReader(), s = defaultSetup(raw(X360));
  p.update(raw(X360, [0]), s, 0); assert.ok(p.pressed.has('pass')); p.update(raw(X360, [0]), s, 0.02); assert.equal(p.pressed.size, 0); assert.ok(p.held.has('pass'));
  p.release(); p.update(raw(X360, [0]), s, 0.04); assert.equal(p.held.size, 0);
  p.update(raw(X360), s, 0.06); p.update(raw(X360, [0]), s, 0.08); assert.ok(p.pressed.has('pass'));
});

test('kahden napin ohjain: toinen taso ja spurtti kaksoisnäpäyksellä', () => {
  const s = defaultSetup(raw(X360), 'two'), p = new PadReader(), go = (down: number[], t: number) => { p.update(raw(X360, down), s, t); return [...p.held].sort().join(); };
  assert.equal(go([0], 0), 'pass'); assert.equal(go([0, 8], 0.05), 'pass', 'kesken oleva syöttö ei vaihdu'); go([], 0.1);
  assert.equal(go([8], 0.2), ''); assert.equal(go([8, 0], 0.25), 'lob'); assert.equal(go([0], 0.3), 'lob'); go([], 0.35);
  assert.equal(go([8, 1], 0.4), 'deke'); go([], 0.45); assert.equal(go([1], 0.5), 'shoot'); go([], 0.55); assert.equal(go([8, 9], 0.6), 'change'); go([], 0.65);
  assert.equal(go([12], 1), ''); go([], 1.1); assert.equal(go([12], 1.2), 'sprint'); assert.equal(go([12], 2.5), 'sprint'); go([], 2.6);
  assert.equal(go([12], 3.5), ''); go([], 3.6); assert.equal(go([13], 3.65), '', 'eri suunta ei ole spurtti');
});

test('napin asetus: odottaa nostoa, tunnistaa napin, akselin ja ristin, liipaisimen lepoasento ei häiritse', () => {
  const c = new Capture(); assert.equal(c.next(raw(OLD, [3])), null); assert.equal(c.next(raw(OLD, [3])), null);
  for (let k = 0; k < 3; k++) assert.equal(c.next(raw(OLD)), null); assert.equal(c.next(raw(OLD, [3])), 'b3');
  const t = new Capture(), rest = raw(OLD, [], [0, 0, -1, 0]); for (let k = 0; k < 3; k++) assert.equal(t.next(rest), null); assert.equal(t.next(raw(OLD, [], [0, 0, 1, 0])), 'a2+');
  const h = new Capture(); for (let k = 0; k < 3; k++) h.next(raw(OLD)); assert.equal(h.next(hatAt(OLD, -1)), 'h9u');
  const s = defaultSetup(raw(OLD)); bindPad(s, 'pass', 'b0'); assert.deepEqual([s.binds.pass, s.binds.shoot], [['b0'], ['b2']]); assert.deepEqual(s.binds.lob, ['b1']); // vaihtavat paikkaa
  assert.equal(bindName(raw(X360), 'b0'), 'A (alhaalla)'); assert.equal(bindName(raw(OLD), 'b4'), 'Nappi 5'); assert.equal(bindName(raw(OLD), 'h9u'), 'Risti ↑');
  assert.deepEqual(pressedNow(raw(X360, [2], [0, -1, 0, 0])), ['b2', 'a1-']);
  assert.equal(padName(X360), 'Xbox 360 Controller'); assert.equal(padName(BIT), '8BitDo SN30 Pro');
});

test('tallennus: omat napit säilyvät, vialliset karsitaan', () => {
  const s = defaultSetup(raw(OLD)); s.dead = 35; bindPad(s, 'shoot', 'a2+');
  const back = cleanStore(JSON.parse(JSON.stringify({ pads: { [OLD]: s, rikki: 5, x: { binds: { pass: ['<b>', 'b1', 7] }, dead: 900 } } }))).pads;
  assert.deepEqual(back[OLD], s); assert.equal(back.rikki, undefined); assert.deepEqual(back.x.binds.pass, ['b1']); assert.equal(back.x.dead, 22);
  assert.deepEqual(cleanStore({}).pads, {}); assert.deepEqual(cleanPads(null), {});
});

test('oletukset tavalliselle ohjaimelle ja nappien lyhyet nimet ohjeissa', () => {
  const p = raw(X360), s = defaultSetup(p), two = defaultSetup(p, 'two');
  assert.deepEqual(s.binds, { up: ['b12'], down: ['b13'], left: ['b14'], right: ['b15'], pass: ['b0'], lob: ['b2'], shoot: ['b1'], deke: ['b6'], sprint: ['b7', 'b5'], change: ['b4'], pause: ['b9'], alt: [] });
  assert.deepEqual((['pass', 'lob', 'shoot', 'deke', 'change', 'pause'] as const).map((a) => padKey(p, s, a)), ['A', 'X', 'B', 'LT', 'LB', 'START']);
  assert.deepEqual([padKey(p, two, 'shoot'), padKey(p, two, 'lob')], ['B', 'SELECT + A']);
});

test('samalla koneella: ohjaimet jaetaan pelaajille, eikä kahdella ole koskaan samaa', () => {
  const one = [{ index: 1 }], pair = [{ index: 0 }, { index: 2 }];
  assert.equal(seatsFor([], null), null); assert.deepEqual(seatsFor(one, null), { home: 'keys', away: 1 }); assert.deepEqual(seatsFor(pair, null), { home: 0, away: 2 });
  assert.deepEqual(pickSeat({ home: 'keys', away: 1 }, 'home', 1), { home: 1, away: 'keys' }); assert.deepEqual(pickSeat({ home: 0, away: 2 }, 'away', 'keys'), { home: 0, away: 'keys' });
  assert.deepEqual(seatsFor(pair, { home: 2, away: 'keys' }), { home: 2, away: 'keys' }); assert.deepEqual(seatsFor(one, { home: 0, away: 2 }), { home: 'keys', away: 1 }, 'irronnut ohjain ei jää valituksi');
});
