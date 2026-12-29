import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step, DT, HITIN, type Input, type Team, type World } from '../src/sim.ts';
import { GOAL, rinkDistance } from '../src/config.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
const run = (w: World, i: Input, n: number) => { for (let k = 0; k < n; k++) step(w, i); };

/** Pallo lentää yli kohdasta (x, y) suuntaan (vx, vy). */
function over(x: number, y: number, vx: number, vy: number, last: Team, ai = true) {
  const w = createWorld(ai); w.draw = null;
  Object.assign(w.ball, { x, y, vx, vy, z: 1.3, vz: 3, kind: 'loose', last });
  for (let k = 0; k < 60 && !w.restart; k++) step(w, idle);
  assert.ok(w.restart, 'pallo meni yli');
  return w;
}
function untilReady(w: World) {
  let n = 0;
  while (w.restart?.stage === 'setup' && n++ < 600) step(w, idle);
  assert.equal(w.restart?.stage, 'ready');
  return n * DT;
}

test('sivusta yli: vastustaja lyö ylityskohdasta, kulmapisteen etäisyydeltä laidasta', () => {
  const w = over(8, 3, 14, 0, 'away'), r = w.restart!;
  assert.equal(r.team, 'home');
  assert.equal(r.x, HITIN.spotX);
  assert.ok(Math.abs(r.y - 3) < 0.6);
  assert.equal(over(-8, 3, -14, 0, 'home').restart!.team, 'away');
});

test('päädystä yli: lyönti lähimmästä kulmapisteestä', () => {
  for (const [x, y] of [[4, -18.5], [-3, 18.5]]) {
    const r = over(x, y, 0, Math.sign(y) * 14, 'away').restart!;
    assert.equal(r.x, Math.sign(x) * HITIN.spotX);
    assert.equal(r.y, Math.sign(y) * GOAL.line);
  }
});

test('matala pallo ei mene yli', () => {
  const w = createWorld(false);
  Object.assign(w.ball, { x: 8, y: 3, vx: 20, vy: 0, z: 0.1, vz: 0, last: 'away' });
  run(w, idle, 40);
  assert.equal(w.restart, null);
});

test('lyöjä asettuu, vastustajat pysyvät 3 metrin päässä ja A syöttää', () => {
  const w = over(8, 3, 14, 0, 'away');
  const t = untilReady(w);
  assert.ok(t < HITIN.max + 0.1);
  assert.equal(w.ball.owner, w.restart!.taker);
  assert.equal(w.controlled, w.restart!.taker);
  run(w, { ...idle, x: -1, shoot: true }, 20); // laukoa tai liikkua ei voi
  assert.equal(w.ball.owner, w.restart!.taker);
  for (const p of w.players) if (p.team === 'away' && p.role !== 'G') assert.ok(Math.hypot(p.x - w.restart!.x, p.y - w.restart!.y) > HITIN.clear - 0.3);
  step(w, { ...idle, x: -1, passLow: true });
  step(w, { ...idle, x: -1 });
  assert.equal(w.restart, null);
  assert.equal(w.ball.kind, 'pass');
  assert.equal(w.ball.direct, true);
});

test('kolmen sekunnin jälkeen lyönti siirtyy vastustajalle', () => {
  const w = over(8, 3, 14, 0, 'away');
  untilReady(w);
  run(w, idle, Math.ceil(HITIN.time / DT) - 3);
  assert.equal(w.restart!.team, 'home');
  run(w, idle, 6);
  assert.equal(w.restart!.team, 'away');
  assert.equal(w.event?.type, 'late');
});

test('sisäänlyönnistä suoraan maaliin ei kelpaa, kosketuksen jälkeen kelpaa', () => {
  for (const direct of [true, false]) {
    const w = createWorld(false);
    w.players[11].x = 5; w.players[11].noTouch = 9; // maalivahti pois tieltä
    Object.assign(w.ball, { x: 0, y: -14, vx: 0, vy: -20, z: 0.1, vz: 0, kind: 'pass', last: 'home', direct });
    run(w, idle, 12);
    assert.equal(w.score.home, direct ? 0 : 1);
    if (direct) assert.equal(w.event?.type, 'nogoal');
  }
});

test('Tab sisäänlyönnissä vaihtaa yhden, vaparissa koko kentällisen ennen lyöntiä', () => {
  for (const kind of ['hitin', 'free'] as const) {
    const w = over(8, 3, 14, 0, 'away'), bench = w.bench.home.map((p) => p.number);
    w.autoLines = false; w.restart!.kind = kind;
    step(w, { ...idle, change: true });
    untilReady(w);
    assert.equal(w.players.slice(0, 5).filter((p, i) => p.number === bench[i]).length, kind === 'free' ? 5 : 1);
  }
});

test('väsynyt joukkue lyö pallon useammin yli', () => {
  const outs = (energy: number) => {
    let n = 0;
    for (let s = 1; s <= 18; s++) {
      const w = createWorld(); w.autopilot = true; w.seed = s * 991;
      let ev = w.event;
      for (let k = 0; k < 120 * 60; k++) {
        for (const p of [...w.players, ...w.bench.home, ...w.bench.away]) p.energy = energy;
        step(w, idle);
        if (w.event !== ev) { ev = w.event; if (ev?.type === 'out') n++; }
        assert.ok(w.players.every((p) => p.out || rinkDistance(p.x, p.y) < 0.35));
      }
    }
    return n;
  };
  const fresh = outs(1), tired = outs(0.05);
  console.log('ylityksiä 36 min: pirteä', fresh, 'väsynyt', tired);
  assert.ok(tired > fresh * 1.3);
});
