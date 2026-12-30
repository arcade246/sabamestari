import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, newGame, step, type Input, type World } from '../src/sim.ts';
import { BACK } from '../src/ai.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
/** Laituri syöttää alas pakille, joka on peruuttamassa. Palauttaa tilanteen haltuunoton hetkellä. */
function back(seed: number, after: Input, seconds = 0.6, ai = false): { w: World; d: number; caught: { y: number; vy: number } | null } {
  const w = createWorld(); newGame(w, true, { level: 'normal' }); w.draw = null; w.seed = seed * 7919; w.autoLines = false; w.autopilot = ai;
  const d = 3, me = 0; w.controlled = me;
  w.players.slice(6, 11).forEach((p, i) => Object.assign(p, { x: 1 + i * 2, y: -13 + (i % 2) })); Object.assign(w.players[4], { x: 6, y: 5 }); Object.assign(w.players[1], { x: 3, y: -12 });
  Object.assign(w.players[me], { x: -7, y: -11, vx: 0, vy: 0, facing: Math.PI / 2 }); Object.assign(w.players[d], { x: -4, y: -4, vx: 0, vy: 3.5, energy: 1 });
  Object.assign(w.ball, { owner: me, x: -7, y: -10.3, z: 0, vx: 0, vy: 0, last: 'home', kind: 'loose' });
  const l = Math.hypot(3, 7), aim: Input = { x: 3 / l, y: 7 / l, sprint: false };
  step(w, aim); step(w, { ...aim, passLow: true }); step(w, aim);
  for (let k = 0; k < 90 && w.ball.owner !== d; k++) step(w, aim);
  if (w.ball.owner !== d) return { w, d, caught: null };
  const caught = { y: w.players[d].y, vy: w.players[d].vy }, still = after === idle;
  for (let k = 0; k < seconds * 60; k++) step(w, still ? { ...aim, shoot: after.shoot } : { ...after, shoot: after.shoot && k < 25 });
  return { w, d, caught };
}

test('alas syötetty pallo: pakki tulee palloa vastaan ja jatkaa heti ylöspäin', () => {
  let n = 0;
  for (let s = 1; s <= 25; s++) { const { w, d, caught } = back(s, { x: 0, y: -1, sprint: false }); if (!caught) continue; n++; assert.ok(caught.vy < 0, `vauhti ${caught.vy}`); if (w.ball.owner === d) assert.ok(caught.y - w.players[d].y > 2.5); }
  assert.ok(n >= 22, String(n));
});

test('syötön suuntaan pohjaan jäänyt nuoli ei vie pakkia alas, uusi suunta tottelee heti ja pitkä painallus lopulta', () => {
  const { w, d, caught } = back(2, idle, 0.5); assert.ok(caught && w.players[d].y <= caught.y + 0.1); assert.ok(w.settle);
  const l = Math.hypot(3, 7); for (let k = 0; k < 45; k++) step(w, { x: 3 / l, y: 7 / l, sprint: false }); assert.ok(w.players[d].y > caught.y + 1, 'oma tahto alas toteutuu'); assert.equal(w.settle, null);
  const b = back(2, { x: 1, y: 0, sprint: false }, 0.4); assert.ok(b.caught && b.w.players[b.d].x > -3); assert.equal(b.w.settle, null);
});

test('laukaus heti haltuunoton jälkeen lähtee kohti vastustajan maalia, vaikka nuoli on yhä alhaalla', () => {
  let shots = 0;
  for (let s = 1; s <= 12; s++) {
    const { w, d, caught } = back(s, idle, 0); if (!caught) continue;
    const l = Math.hypot(3, 7), aim = { x: 3 / l, y: 7 / l, sprint: false };
    for (let k = 0; k < 70 && w.ball.owner === d; k++) step(w, { ...aim, shoot: k > 2 && k < 45 });
    if (w.ball.kind === 'shot' && w.ball.owner === null) { shots++; assert.ok(w.ball.vy < 0, `vy ${w.ball.vy}`); }
  }
  assert.ok(shots >= 8, String(shots));
});

test('tekoälyn pakki vetää alas syötetystä pallosta välillä lämärin paikaltaan, kytkin palauttaa entisen vastaanoton', () => {
  let slaps = 0, n = 0;
  for (let s = 1; s <= 40; s++) { const { w, d, caught } = back(s, idle, 0); if (!caught) continue; n++; w.autopilot = true;
    for (let k = 0; k < 110; k++) { step(w, idle); if (w.players[d].charge?.move === 'slap') { slaps++; break; } if (w.ball.owner !== d) break; } }
  console.log('lämäreitä', slaps, '/', n); assert.ok(slaps / n > 0.12 && slaps / n < 0.7);
  BACK.on = false; try { const { caught } = back(2, idle, 0); assert.ok(caught && caught.vy > 5); } finally { BACK.on = true; }
});
