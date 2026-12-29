import test from 'node:test';
import assert from 'node:assert/strict';
import { bladePoint, createWorld, passPreview, step, DT, PASS, type Input, type World } from '../src/sim.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
const run = (w: World, i: Input, n: number) => { for (let k = 0; k < n; k++) step(w, i); };
type Dir = { x: number; y: number };

function own(x: number, y: number, seed = 1) {
  const w = createWorld(false), p = w.players[1]; w.seed = seed * 104729;
  p.x = x; p.y = y; p.facing = -Math.PI / 2;
  for (const q of w.players) if (q.team === 'away' && q.role !== 'G') { q.x = -9; q.y = -14; } // eivät ole pallon tiellä
  Object.assign(w.ball, bladePoint(p), { owner: 1 }); w.controlled = 1;
  return w;
}
/** Pidä Q pohjassa ja päästä. Palauttaa lentomatkan, tai null jos pallo meni laidan yli. */
function lob(w: World, dir: Dir, seconds: number) {
  const p = w.players[1], x = p.x, y = p.y;
  for (let k = 0; k < Math.max(1, Math.round(seconds / DT)); k++) { step(w, { ...idle, ...dir, passHigh: true }); Object.assign(p, { x, y, vx: 0, vy: 0 }); }
  assert.equal(w.ball.owner, 1, 'lähtee vasta kun nappi nousee');
  step(w, { ...idle, ...dir });
  assert.ok(w.ball.lob, JSON.stringify([dir, seconds, w.ball, w.restart?.kind, w.event]));
  const from = { x: w.ball.x, y: w.ball.y }; let top = 0, n = 0;
  for (const q of w.players) q.noTouch = 99;
  let at = from;
  while (w.ball.lob && !w.restart && n++ < 200) { step(w, { ...idle, ...dir }); top = Math.max(top, w.ball.z); at = { x: w.ball.x, y: w.ball.y }; }
  return { top, out: w.restart !== null, dx: at.x - from.x, dy: at.y - from.y, length: Math.hypot(at.x - from.x, at.y - from.y) };
}

test('pitkä ilmasyöttö lentää vähintään puoli kenttää nuolen suuntaan', () => {
  let over = 0, n = 0;
  for (const [x, y, dir] of [[0, 14, { x: 0, y: -1 }], [4, 12, { x: 1, y: -1 }], [4, 12, { x: -1, y: -1 }], [0, -9, { x: 0, y: 1 }]] as [number, number, Dir][])
    for (const seconds of [0.25, 0.8]) for (let s = 1; s <= 50; s++) {
      const r = lob(own(x, y, s), dir, seconds); n++;
      if (r.out) { over++; continue; }
      assert.ok(r.length > 19.5, `${x},${y} ${JSON.stringify(dir)} ${r.length}`);
      assert.ok(Math.sign(r.dy) === dir.y && (dir.x === 0 || r.dx * dir.x > 0));
      assert.ok(r.top > 2);
    }
  console.log('pitkistä ilmasyötöistä yli', over, '/', n);
  assert.ok(over > 0 && over < n * 0.15);
});

test('pidempi painallus lentää pidemmälle', () => {
  const mean = (t: number) => { let sum = 0, n = 0; for (let s = 1; s <= 20; s++) { const r = lob(own(0, 15, s), { x: 0, y: -1 }, t); if (!r.out) { sum += r.length; n++; } } return sum / n; };
  const a = mean(0.25), b = mean(0.5), c = mean(0.8);
  console.log('lentomatkat', a.toFixed(1), b.toFixed(1), c.toFixed(1));
  assert.ok(a < b && b < c);
});

test('napautus nousee vastustajan yli omalle', () => {
  const w = own(0, 5);
  w.players.forEach((p, i) => { if (i !== 1 && p.role !== 'G') { p.x = -9; p.y = 12; } });
  Object.assign(w.players[2], { x: 1, y: -5, homeX: 1, homeY: -5 });
  Object.assign(w.players[7], { x: 0.6, y: 0 }); // vastustaja suoraan syöttölinjalla
  step(w, { ...idle, y: -1, passHigh: true }); step(w, { ...idle, y: -1 });
  assert.equal(w.passTarget, 2);
  run(w, { ...idle, y: -1 }, 90);
  assert.equal(w.ball.owner, 2);
});

test('napautus tyhjään suuntaan on lyhyt', () => {
  const w = own(0, 5);
  w.players.forEach((p, i) => { if (i !== 1 && p.role !== 'G') { p.x = -9; p.y = 12; } });
  const r = lob(w, { x: 1, y: -1 }, 0.05);
  assert.ok(Math.abs(r.length - PASS.chip) < 1 && r.dx > 0 && r.dy < 0);
});

test('reitti näkyy vain, kun A tai Q on pohjassa', () => {
  const w = own(0, 5);
  assert.equal(passPreview(w, { ...idle, y: -1 })!.path.length, 0);
  for (const key of ['passLow', 'passHigh'] as const) {
    const v = own(0, 5); run(v, { ...idle, y: -1, [key]: true }, 20);
    const p = passPreview(v, idle)!;
    assert.ok(p.path.length > 5);
    assert.equal(p.air, key === 'passHigh');
    assert.equal(Math.max(...p.path.map((q) => q.z)) > 1, key === 'passHigh');
  }
});
