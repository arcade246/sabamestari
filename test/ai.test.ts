import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step, type Input, type World } from '../src/sim.ts';
import { rinkDistance } from '../src/config.ts';

const idle: Input = { x: 0, y: 0, sprint: false };

// ---------- Tekoäly ----------
function aiMatch(seed: number, seconds: number, input: (w: World, k: number) => Input, autopilot = false) {
  const w = createWorld(); w.seed = seed; w.autopilot = autopilot;
  const seen = { steal: 0, save: 0, goal: 0, post: 0 }, passes = { home: 0, away: 0 };
  let ev = w.event, kind = w.ball.kind;
  for (let k = 0; k < seconds * 60; k++) {
    step(w, input(w, k));
    if (w.event && w.event !== ev) { ev = w.event; seen[ev.type]++; }
    if (w.ball.owner === null && w.ball.kind === 'pass' && kind !== 'pass') passes[w.ball.last]++;
    kind = w.ball.owner === null ? w.ball.kind : 'loose';
    for (const p of w.players) assert.ok(Number.isFinite(p.x + p.y) && p.out || rinkDistance(p.x, p.y) < 0.001);
  }
  return { w, seen, passes };
}

test('tekoäly riistää, syöttää, laukoo ja tekee maaleja', () => {
  let steals = 0, shots = 0, goals = 0, passes = 0;
  for (let s = 1; s <= 8; s++) {
    const { w, seen, passes: p } = aiMatch(s * 7919, 180, () => idle, true);
    steals += seen.steal; passes += p.away; shots += w.shots.away; goals += w.score.away + w.score.home;
  }
  console.log('8 x 3 min:', { steals, passes, shots, goals });
  assert.ok(steals > 40 && passes > 200 && shots > 50);
  assert.ok(goals > 12 && goals < 60);
});

test('peli kestää satunnaisen ohjauksen, myös vaihdot', () => {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let cmd: Input = idle;
  for (let s = 1; s <= 10; s++) aiMatch(s * 131, 120, (_, k) => {
    if (k % 15 === 0) { const a = rnd() * 7; cmd = { x: Math.cos(a), y: Math.sin(a), sprint: rnd() > 0.5, shoot: rnd() < 0.3, passLow: rnd() < 0.2, passHigh: rnd() < 0.1, deke: rnd() < 0.3, change: rnd() < 0.1 }; }
    return cmd;
  });
});

