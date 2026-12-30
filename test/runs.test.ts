import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, newGame, step, type Input, type World } from '../src/sim.ts';
import { RUNS } from '../src/tactics.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
/** Ihmisen sentteri (1) pitää palloa keskialueella, kukaan ei riistä. vy = sentterin eteneminen. */
function hold(seconds: number, seed: number, each: (w: World, t: number) => void = () => {}, vy = 0, at = { x: 0, y: -2 }) {
  const w = createWorld(); newGame(w, true, { level: 'normal' }); w.draw = null; w.seed = seed; w.controlled = 1;
  for (let k = 0; k < seconds * 60; k++) {
    w.restart = null; w.draw = null; w.goalTimer = 0;
    Object.assign(w.players[1], { ...at, vx: 0, vy, down: 0, stun: 0, charge: null }); Object.assign(w.ball, { owner: 1, x: at.x, y: at.y - 0.7, z: 0, vx: 0, vy: 0, kind: 'loose', last: 'home' });
    w.players.forEach((q, i) => { q.energy = 1; q.noTouch = i === 1 ? 0 : 9; if (i > 5) { q.pokeWait = 9; q.tackleWait = 9; } });
    step(w, idle); each(w, k / 60);
  }
  return w;
}

test('pallollinen pysähtyy keskialueelle: laiturit juoksevat vuorotellen kulmiin ja maalille ja palaavat laitaa pitkin', () => {
  const targets = new Set<string>(), runners = new Set<number>(); let deep = 0, n = 0, back = 0, wide = 0, widest = 0;
  for (let s = 1; s <= 12; s++) hold(14, s * 77, (w, t) => {
    const m = w.open.home.mid; if (t < 1) return; n++;
    if (w.players.slice(0, 5).some((p) => p.y < -11)) deep++;
    if (m.by >= 0) { assert.ok(m.by === 0 || m.by === 2); runners.add(m.by); const own = m.by === 0 ? -1 : 1; targets.add(Math.abs(m.to.x) < 3 ? 'maali' : Math.sign(m.to.x) === own ? 'oma kulma' : 'ristikulma');
      const p = w.players[m.by]; if (!m.up && p.y < -8 && p.y > -12) { back++; if (Math.abs(p.x) > 6.5) wide++; }
      widest = Math.max(widest, Math.abs(w.players[2 - m.by].x)); }
  });
  console.log('joku syvällä', (deep / n).toFixed(2), 'paluu laidassa', (wide / back).toFixed(2), [...targets].join(', '));
  assert.deepEqual([...targets].sort(), ['maali', 'oma kulma', 'ristikulma']); assert.equal(runners.size, 2); assert.ok(deep / n > 0.3); assert.ok(wide / back > 0.7); assert.ok(widest > 8);
});

test('juoksu ei ala etenevästä pallollisesta, mutta alkaa syötöstä sivulle tai taakse', () => {
  hold(1.5, 5, (w) => { assert.equal(w.open.home.mid.by, -1); w.players[1].vy = -4; }, -4);
  for (const [vx, vy, runs] of [[14, 1, true], [3, 14, true], [2, -14, false]] as const) {
    const w = createWorld(); newGame(w, true, { level: 'normal' }); w.draw = null; w.controlled = 1; w.seed = 9; w.players.slice(6, 11).forEach((p, i) => Object.assign(p, { x: (i - 2) * 3, y: -13 }));
    Object.assign(w.players[1], { x: -4, y: -2 }); Object.assign(w.players[4], { x: 4, y: vy < 0 ? -4 : -0.5 }); w.passTarget = 4; w.passPoint = null;
    Object.assign(w.ball, { owner: null, kind: 'pass', last: 'home', x: -2, y: -2, vx, vy, z: 0 }); step(w, idle); step(w, idle);
    assert.equal(w.open.home.mid.by >= 0, runs, `${vx} ${vy}`);
  }
});

test('pallo menetetään: juoksija katkaisee juoksunsa ja palaa alemmas laitaa pitkin', () => {
  let tried = 0;
  for (let s = 1; s <= 10; s++) {
    const w = hold(2.6, s * 31), by = w.open.home.mid.by; if (by < 0) continue;
    const p = w.players[by]; if (p.y > -9) continue; tried++;
    const start = p.y; let side = 0, path = 0;
    for (let k = 0; k < 75; k++) { Object.assign(w.players[10], { x: 0, y: 4, vx: 0, vy: 0 }); Object.assign(w.ball, { owner: 10, x: 0, y: 4.7, z: 0, last: 'away', kind: 'loose' }); w.players.slice(0, 5).forEach((q) => { q.pokeWait = 9; q.tackleWait = 9; }); step(w, idle); if (p.y > -9 && p.y < -5.5) { path++; if (Math.abs(p.x) > 6) side++; } }
    assert.ok(p.y > start + 2.5, `${start} ${p.y}`); if (path) assert.ok(side / path > 0.6, `${side}/${path}`);
  }
  console.log('menetyksiä kesken juoksun', tried); assert.ok(tried >= 3);
});

test('kytkin palauttaa entisen pelin', () => {
  RUNS.on = false;
  try { hold(6, 3, (w) => { assert.equal(w.open.home.mid.by, -1); assert.ok(w.players.slice(0, 5).every((p) => p.y > -9)); }); } finally { RUNS.on = true; }
});
