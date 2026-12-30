import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO, createWorld, newGame, step, type Input, type Team, type World } from '../src/sim.ts';
import { stray } from '../src/ai.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
/** Kotijoukkue omissa paikoissaan, vastustajat kaukana ja kädettöminä. Automaattivaihdot pois. */
function scene(owner: number | null = 7): World {
  const w = createWorld(); newGame(w, true, { level: 'normal' }); w.draw = null; w.autoLines = false; w.seed = 4242;
  w.players.slice(6, 11).forEach((p, i) => Object.assign(p, { x: (i - 2) * 3, y: -17, noTouch: 99, pokeWait: 99, tackleWait: 99 }));
  if (owner !== null) Object.assign(w.ball, { owner, x: w.players[owner].x, y: w.players[owner].y, z: 0, last: w.players[owner].team });
  return w;
}
const going = (w: World, t: Team = 'home') => w.players.slice(t === 'home' ? 0 : 6, t === 'home' ? 5 : 11).flatMap((p, i) => (p.changing ? [i] : []));

test('punaisella oleva lähtee vaihtoon myös itse vaihdettaessa ja vastustajan pallolla, keltaisella oleva ei', () => {
  const w = scene(); w.players[1].energy = 0.29; w.players[2].energy = 0.33; w.controlled = 1;
  step(w, idle); assert.deepEqual(going(w), [1]);
  step(w, idle); assert.notEqual(w.controlled, 1, 'ohjaus siirtyy kentälle jäävälle');
  const was = w.players[1].number; for (let k = 0; k < 600 && w.players[1].number === was; k++) { w.draw = null; step(w, idle); }
  assert.notEqual(w.players[1].number, was); assert.ok(w.players[1].energy > 0.9);
});

test('pallollinen saa jatkaa, mutta lähtee heti pallosta luovuttuaan', () => {
  const w = scene(1); w.controlled = 1; w.players[1].energy = 0.2;
  for (let k = 0; k < 30; k++) { step(w, idle); assert.deepEqual(going(w), []); }
  Object.assign(w.ball, { owner: 0, x: w.players[0].x, y: w.players[0].y }); w.controlled = 0;
  step(w, idle); assert.deepEqual(going(w), [1]);
});

test('uupuneen vaihtomiehen tilalle tulee toisen pelipaikan pelaaja', () => {
  const w = scene(); w.players[1].energy = 0.2; const c = w.bench.home.find((q) => q.place === 1)!; c.energy = 0.1;
  step(w, idle); assert.deepEqual(going(w), [1]);
  const next = w.bench.home.find((q) => q.number === w.players[1].next)!; assert.notEqual(next.place, 1); assert.ok(next.energy > AUTO.red);
  const d = scene(); d.players[1].energy = 0.2; d.bench.home.forEach((q) => { q.energy = 0.15; });
  step(d, idle); assert.deepEqual(going(d), []); // koko penkki uupunut
});

test('kaikki punaisella: enintään kaksi kerralla eikä molempia puolustajia, molemmat joukkueet', () => {
  for (const t of ['home', 'away'] as const) {
    const w = scene(t === 'home' ? 7 : 1); w.guest = null; const off = t === 'home' ? 0 : 6;
    w.players.slice(off, off + 5).forEach((p) => { p.energy = 0.2; }); let changed = 0; const was = w.players.map((p) => p.number);
    for (let k = 0; k < 1500; k++) { step(w, idle); if (w.restart || w.draw) break; const g = going(w, t); assert.ok(g.length <= 2 && !(g.includes(3) && g.includes(4))); changed = w.players.slice(off, off + 5).filter((p, i) => p.number !== was[off + i]).length; }
    assert.ok(changed >= 2, `${t} ${changed}`);
  }
});

/** Pallo irti keskellä, ohjattava kaukana ja ohjaimet vapaana. */
function loose(kind: 'loose' | 'shot' | 'pass', vx = 0, vy = 0): World {
  const w = scene(null); w.controlled = 0; Object.assign(w.players[0], { x: -8, y: -12, vx: 0, vy: 0 });
  Object.assign(w.players[4], { x: 4, y: 6 }); Object.assign(w.players[3], { x: -6, y: 9 }); Object.assign(w.players[1], { x: 0, y: -10 }); Object.assign(w.players[2], { x: 8, y: -9 });
  Object.assign(w.ball, { owner: null, x: 3, y: 0, z: 0, vx, vy, kind, last: 'home' }); w.passTarget = null; w.passPoint = null;
  return w;
}
test('lähin oma hakee irtopallon, kimmonneen laukauksen ja ohi menneen syötön. Ohjaus siirtyy vasta, kun hän saa pallon', () => {
  for (const [kind, vx, vy] of [['loose', 0, 0], ['shot', 1, 6], ['pass', 0, 2]] as const) {
    const w = loose(kind, vx, vy); assert.ok(stray(w), kind);
    let k = 0; for (; k < 150 && w.ball.owner === null; k++) { step(w, idle); if (w.ball.owner === null) assert.equal(w.controlled, 0, kind); }
    assert.equal(w.ball.owner, 4, kind); assert.equal(w.controlled, 4, kind); assert.ok(k < 90, `${kind} ${k}`);
  }
});

test('ohjattava hakee itse, jos hän on lähin ja menossa pallolle, muuten seuraava auttaa', () => {
  const w = loose('loose'); w.controlled = 4; Object.assign(w.players[3], { x: 0, y: 6 });
  for (let k = 0; k < 120 && w.ball.owner === null; k++) { const p = w.players[4], l = Math.hypot(w.ball.x - p.x, w.ball.y - p.y) || 1; step(w, { x: (w.ball.x - p.x) / l, y: (w.ball.y - p.y) / l, sprint: false }); }
  assert.equal(w.ball.owner, 4);
  const v = loose('loose'); v.controlled = 4; Object.assign(v.players[3], { x: 0, y: 6 }); // ohjattava seisoo
  for (let k = 0; k < 120 && v.ball.owner === null; k++) step(v, idle);
  assert.equal(v.ball.owner, 3); assert.equal(v.controlled, 3);
});

test('laukaus matkalla maalille ja syöttö matkalla vastaanottajalle eivät ole irtopalloja', () => {
  const w = loose('shot', 0, -20); assert.equal(stray(w), false);
  const p = loose('pass', 3, 18); p.passTarget = 4; assert.equal(stray(p), false);
});
