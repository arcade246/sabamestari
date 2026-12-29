import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, QUICK, createWorld, newGame, step, type Input } from '../src/sim.ts';
import { FIRE, Fire, puffLook } from '../src/fire.ts';
import { cleanStore } from '../src/store.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
/** Yksi veto tyhjällä kentällä: lähtönopeus ja rata hetkittäin. */
function shot(seed: number, speed: number, hold = 40, x = 0) {
  const w = createWorld(); w.seed = seed * 7919; w.shotSpeed = speed; newGame(w, true); w.draw = null;
  w.players.forEach((p, i) => { if (i !== 1) { p.out = true; p.x = 30 + i; p.y = 0; } });
  Object.assign(w.players[1], { x, y: -4, facing: -Math.PI / 2 }); Object.assign(w.ball, { x, y: -4.7, owner: 1 }); w.controlled = 1;
  for (let k = 0; k < hold; k++) step(w, { ...idle, y: -1, x: 0, shoot: true });
  step(w, { ...idle, y: -1 }); const path: number[][] = [], b = w.ball, start = b.kind === 'shot'; const { fire } = b, v = Math.hypot(b.vx, b.vy);
  for (let k = 0; k < 90 && b.kind === 'shot' && w.goalTimer <= 0; k++) { path.push([b.x, b.y, b.z]); step(w, idle); }
  return { path, start, fire, v, score: w.score.home };
}

test('nopea veto kulkee saman radan kuin alkuperäinen, mutta perillä nopeammin', () => {
  let n = 0;
  for (let s = 1; s <= 30; s++) for (const hold of [12, 25, 40]) {
    const a = shot(s, 1, hold, (s % 7) - 3), b = shot(s, QUICK.speed, hold, (s % 7) - 3); assert.ok(a.start && b.start); assert.equal(a.fire, false);
    // Jokainen nopean radan piste löytyy hitaan radan viivalta
    for (const p of b.path) {
      let best = 9;
      for (let i = 1; i < a.path.length; i++) { const u = a.path[i - 1], q = a.path[i], d = q.map((c, k) => c - u[k]), l = d.reduce((t, c) => t + c * c, 0) || 1, t = Math.max(0, Math.min(1, d.reduce((t, c, k) => t + c * (p[k] - u[k]), 0) / l)); best = Math.min(best, Math.hypot(...p.map((c, k) => c - u[k] - d[k] * t))); }
      if (p[1] > a.path.at(-1)![1] && p[1] < a.path[0][1]) { assert.ok(best < 0.12, `poikkeama ${best.toFixed(3)} m`); n++; }
    }
    const ratio = a.path.length / b.path.length; assert.ok(ratio > 1.2 && ratio < 1.6, `nopeutus ${ratio}`);
  }
  assert.ok(n > 500);
});

test('liekkivana tulee vain kovimpiin nopeisiin vetoihin ja vain osaan niistä', () => {
  let hard = 0, fire = 0;
  for (let s = 1; s <= 200; s++) { const a = shot(s, QUICK.speed, 44); if (a.v >= QUICK.fire) { hard++; if (a.fire) fire++; } else assert.ok(!a.fire); assert.ok(!shot(s, QUICK.speed, 8).fire || a.v > 0); }
  console.log('liekki', fire, '/', hard); assert.ok(hard > 60 && fire > hard * 0.4 && fire < hard * 0.8);
});

test('vana syntyy tasavälein pallon reitille, haihtuu ja pysyy paikallaan tauolla', () => {
  const w = createWorld(), f = new Fire(); newGame(w, true); Object.assign(w.ball, { owner: null, kind: 'shot', fire: true, x: 0, y: 0, z: 0.5 });
  for (let k = 0; k < 12; k++) { f.update(w); w.ball.y -= 0.7; w.time += DT; }
  const n = f.puffs.length; assert.ok(n >= 33 && n <= 36, `${n}`); for (let i = 1; i < n; i++) assert.ok(Math.abs(f.puffs[i - 1].y - f.puffs[i].y - FIRE.gap) < 1e-6);
  const t = w.time; w.ball.fire = false; f.update(w); f.update(w); assert.equal(f.puffs.length, n); assert.deepEqual(puffLook(f.puffs[3], t), puffLook(f.puffs[3], t));
  w.time += FIRE.life; f.update(w); assert.equal(f.puffs.length, 0);
  Object.assign(w.ball, { fire: true, kind: 'loose' }); f.update(w); w.ball.y += 1; f.update(w); assert.equal(f.puffs.length, 0, 'kimmokkeessa ei vanaa');
});

test('nopeat vedot ovat oletus, alkuperäiset saa asetuksista', () => {
  assert.equal(cleanStore({}).fast, true); assert.equal(cleanStore({ fast: false }).fast, false); assert.equal(cleanStore({ fast: 'x' as never }).fast, true);
});

test('omalta puolelta veto menee usein ohi, hyökkäyspuolelta tarkkuus on ennallaan', () => {
  const onGoal = (y: number) => {
    let n = 0;
    for (let s = 1; s <= 300; s++) {
      const w = createWorld(); w.draw = null; w.level = 'normal'; w.seed = s * 3557; const me = w.players[1];
      w.players.forEach((p, i) => { p.ai.think = 99; if (p.role !== 'G' && i !== 1) { p.x = i < 6 ? -9.3 : 9.3; p.y = 14 - (i % 6) * 0.3; p.stun = 9; } });
      Object.assign(me, { x: 0, y, facing: -Math.PI / 2 }); Object.assign(w.ball, { x: 0, y: y - 0.8, owner: 1, last: 'home' }); w.controlled = 1;
      for (let k = 0; k < 30; k++) step(w, { x: 0, y: -1, sprint: false, shoot: true });
      for (let k = 0; k < 130 && w.goalTimer <= 0 && !w.restart; k++) step(w, { x: 0, y: -1, sprint: false });
      if (w.onGoal.home > 0) n++;
    }
    return n / 300;
  };
  const r = [onGoal(-4), onGoal(5), onGoal(11)]; console.log('vedoista kohti maalia', r);
  assert.ok(r[0] > 0.95); assert.ok(r[1] > 0.45 && r[1] < 0.75); assert.ok(r[2] > 0.3 && r[2] < 0.55 && r[2] < r[1]);
});
