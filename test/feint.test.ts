import test from 'node:test';
import assert from 'node:assert/strict';
import { CRISP, PASS, bladePoint, createWorld, step, type Input, type World } from '../src/sim.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
function own(y = 5, vy = 0) {
  const w = createWorld(false), p = w.players[1];
  Object.assign(p, { x: 0, y, vy, facing: -Math.PI / 2 });
  Object.assign(w.ball, bladePoint(p), { owner: 1 }); w.controlled = 1;
  return w;
}
const run = (w: World, i: Partial<Input>, n: number) => { for (let k = 0; k < n; k++) step(w, { ...idle, ...i }); };

test('ladatun vedon voi perua syötöllä, vaikka vetonappi on yhä pohjassa', () => {
  for (const [y, button] of [[5, 'passLow'], [-8, 'passLow'], [-8, 'passHigh']] as const) {
    const w = own(y); run(w, { shoot: true }, 25); assert.ok(w.players[1].charge);
    run(w, { shoot: true, [button]: true }, 4); assert.equal(w.players[1].charge, null);
    run(w, { shoot: true }, 1);
    assert.equal(w.ball.kind, 'pass'); assert.equal(w.shots.home, 0);
    run(w, { shoot: true }, 10); assert.equal(w.shots.home, 0);
  }
});

test('ladatun vedon voi perua harhautuksella myös heti riiston jälkeen', () => {
  for (const locked of [false, true]) {
    const w = own(-8, -4); if (locked) w.stealTap = { at: w.time, until: w.time + 5 };
    run(w, { shoot: true, y: -1 }, 20); assert.ok(w.players[1].charge);
    run(w, { shoot: true, deke: true, y: -1 }, 3); assert.equal(w.players[1].charge, null);
    run(w, { shoot: true, y: -1 }, 2);
    assert.equal(w.players[1].deke?.type, 'spin'); assert.equal(w.ball.owner, 1);
    run(w, { y: -1 }, 40); assert.equal(w.shots.home, 0); assert.equal(w.ball.owner, 1);
  }
});

test('ilman perumista veto lähtee kuten ennenkin', () => {
  const w = own(-8); run(w, { shoot: true }, 20); run(w, {}, 1); assert.equal(w.shots.home, 1);
});

test('syöttö eteenpäin on terävämpi kuin taaksepäin, omalta alueelta eniten', () => {
  const speed = (y: number, dir: number) => {
    const w = own(y); w.players.forEach((p, i) => { if (i !== 1 && p.team === 'home' && p.role !== 'G') Object.assign(p, { x: 9, y: y > 0 ? -15 : 15 }); });
    Object.assign(w.players[0], { x: 0, y: y + dir * 6, vx: 0, vy: 0 });
    run(w, { y: dir, passLow: true }, 3); run(w, { y: dir }, 1);
    assert.equal(w.passTarget, 0);
    return { v: Math.hypot(w.ball.vx, w.ball.vy), crisp: w.ball.crisp };
  };
  const breakout = speed(9, -1), middle = speed(0, -1), back = speed(0, 1);
  assert.equal(breakout.crisp, 1); assert.equal(middle.crisp, CRISP.rest); assert.equal(back.crisp, CRISP.back);
  assert.ok(breakout.v > middle.v && middle.v > back.v && back.v > PASS.low + 2);
});

test('yhden kosketuksen syöttö: suunta ja napautus annetaan ennen palloa', () => {
  for (const early of [true, false]) {
    const w = own(5);
    w.players.forEach((p, i) => { if (i !== 1 && p.role !== 'G') Object.assign(p, { x: -9, y: 18, vx: 0, vy: 0 }); });
    Object.assign(w.players[0], { x: 0, y: -4, homeX: 0, homeY: -4 }); Object.assign(w.players[2], { x: 7, y: -5 });
    run(w, { y: -1, passLow: true }, 3); run(w, { y: -1 }, 2); assert.equal(w.passTarget, 0);
    // Nuoli ja napautus kummassa järjestyksessä vain, molemmat irti ennen kuin pallo tulee
    if (early) { run(w, { x: 1 }, 2); run(w, { x: 1, passLow: true }, 2); } else { run(w, { passLow: true }, 2); run(w, { x: 1 }, 3); }
    Object.assign(w.players[2], { x: 7, y: -4, vx: 0, vy: 0 });
    let held = 0, k = 0;
    while (w.passTarget !== 2 && k++ < 60) { step(w, idle); if (w.ball.owner === 0) held++; }
    assert.equal(w.passTarget, 2, 'jatkosyöttö lähti'); assert.equal(held, 0, 'yhdellä kosketuksella');
    assert.ok(w.ball.vx > PASS.quick - 1);
  }
});
