import test from 'node:test';
import assert from 'node:assert/strict';
import { GOAL } from '../src/config.ts';
import { createWorld, newGame, startSolo, step, type Input, type Level, type World } from '../src/sim.ts';
import { createDrill, isDone, stepDrill, summary, cleanDrill } from '../src/drill.ts';
import { turnWorld } from '../src/duel.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
const left = (w: World) => GOAL.line + w.players[w.solo!.slot].y; // matka maaliviivaan
type Plan = (w: World, k: number, s: number) => Input;
const straight: Plan = (w) => ({ ...idle, y: -1, shoot: left(w) < 8 && left(w) > 5 });
const fake: Plan = (w, _, s) => { const m = left(w); return { ...idle, x: m < 6 ? (s % 2 ? 0.7 : -0.7) : 0, y: -1, deke: m < 6 && m > 5.7, shoot: m < 4.2 && m > 2.6 }; };
function attempt(seed: number, plan: Plan, level: Level = 'normal') {
  const w = createWorld(); newGame(w, true, { level }); w.seed = seed * 3557; startSolo(w, 'home', seed % 5); let k = 0;
  for (; k < 900 && !w.solo!.end; k++) step(w, plan(w, k, seed));
  return { w, k, end: w.solo!.end };
}

test('laukoja odottaa keskipisteessä, muut pysyvät laidoilla, eikä syöttö onnistu', () => {
  const w = createWorld(); newGame(w, true); startSolo(w, 'home', 1); const clock = w.clock, at = w.players.map((p) => `${p.x},${p.y}`);
  for (let k = 0; k < 300; k++) step(w, { ...idle, y: k % 2 ? 1 : 0, passLow: k % 20 < 5 });
  assert.equal(w.solo!.stage, 'ready'); assert.equal(w.ball.owner, 1); assert.ok(Math.abs(w.ball.x) < 0.7 && Math.abs(w.ball.y) < 0.7); assert.equal(w.clock, clock);
  for (let k = 0; k < 60; k++) step(w, { ...idle, y: -1, passLow: k % 20 < 5, passHigh: k % 20 > 10, change: true });
  assert.equal(w.solo!.stage, 'live'); assert.equal(w.ball.owner, 1); assert.ok(w.players[1].y < -2);
  w.players.forEach((p, i) => { if (p.role !== 'G' && i !== 1) assert.equal(`${p.x},${p.y}`, at[i]); });
  const t = turnWorld(w).solo!; assert.deepEqual([t.team, t.slot], ['away', 7]);
});

test('yritys päättyy pysähtymiseen ja kääntymiseen, harhautus on sallittu', () => {
  assert.equal(attempt(1, (_, k) => ({ ...idle, y: k < 60 ? -1 : 0 })).end, 'halt'); assert.equal(attempt(1, (_, k) => ({ ...idle, y: k < 60 ? -1 : 1 })).end, 'halt');
  for (let s = 1; s <= 60; s++) assert.notEqual(attempt(s, fake).end, 'halt', `harhautus ${s}`);
});

test('riporia ei pelata: yksi veto, ja tilastot täsmäävät', () => {
  for (let s = 1; s <= 80; s++) {
    const { w, end } = attempt(s, s % 2 ? straight : fake), score = w.score.home; assert.ok(end); assert.equal(score, end === 'goal' ? 1 : 0);
    if (end !== 'goal') for (let k = 0; k < 120; k++) { step(w, { ...idle, y: -1, shoot: k % 20 < 10 }); assert.equal(w.score.home, 0); assert.notEqual(w.ball.owner, w.solo!.slot); }
    assert.ok(w.shots.home <= 1);
  }
});

test('harhautus kannattaa, suora veto harvoin, ja helpolla maaleja tulee eniten', () => {
  const rate = (plan: Plan, level: Level) => { let n = 0; for (let s = 1; s <= 250; s++) if (attempt(s, plan, level).end === 'goal') n++; return n / 250; };
  const r = { easy: [rate(straight, 'easy'), rate(fake, 'easy')], normal: [rate(straight, 'normal'), rate(fake, 'normal')], hard: [rate(straight, 'hard'), rate(fake, 'hard')] }; console.log('rangaistuslaukaukset', JSON.stringify(r));
  for (const [a, b] of Object.values(r)) { assert.ok(b > a + 0.1); assert.ok(b > 0.2 && b < 0.55); } assert.ok(r.easy[0] > r.normal[0] + 0.05);
});

test('harjoitussarja: laukojat vuorotellen, tulokset täsmäävät', () => {
  const w = createWorld(); w.seed = 99; const d = createDrill(w, { kind: 'solo', corner: 0, mixed: false, total: 10 }, { level: 'easy' }), who: number[] = []; let n = 0;
  for (let k = 0; k < 20000 && !isDone(d); k++) { if (d.n !== n) { n = d.n; who.push(w.solo!.slot); assert.equal(w.solo!.stage, 'ready'); } stepDrill(w, d, w.solo!.end ? idle : fake(w, k, n)); }
  assert.ok(isDone(d)); assert.deepEqual(who, [0, 1, 2, 3, 4, 0, 1, 2, 3, 4]); assert.equal(d.results.length, 10); assert.equal(d.score.home, d.results.filter((r) => r === 'goal').length);
  assert.match(summary(d).text, /torjuttu/); assert.equal(cleanDrill({ kind: 'solo' }).kind, 'solo');
});

test('helpolla vastustajan maalivahti päästää enemmän kuin normaalilla', () => {
  const rate = (level: Level) => { let g = 0, on = 0; for (let s = 1; s <= 800; s++) {
    const w = createWorld(); w.draw = null; w.level = level; w.seed = s * 3557; w.controlled = 1; w.players.forEach((p, i) => { p.ai.think = 99; if (p.role !== 'G') { p.x = i < 6 ? -9 : 9; p.y = 5 + (i % 6); } });
    const x = (s % 9) - 4, y = -8 - (s % 5); Object.assign(w.players[1], { x, y, facing: -Math.PI / 2 }); Object.assign(w.ball, { x, y: y - 0.8, owner: 1, last: 'home' });
    for (let k = 0; k < 110 && w.goalTimer <= 0; k++) step(w, { ...idle, x: Math.sign(-x) * (s % 2) * 0.5, y: -1, shoot: k < 6 + (s % 22) }); g += w.score.home; on += w.onGoal.home ? 1 : 0; } return g / on; };
  const easy = rate('easy'), normal = rate('normal'); console.log('maaleja kohti menneistä', { easy, normal }); assert.ok(easy > normal + 0.07 && easy < 0.42);
});
