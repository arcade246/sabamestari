import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, newGame, step, clockRate, defaultRules, LEVELS, DT, MATCH, type Input, type Level } from '../src/sim.ts';
import { BenchView } from '../src/bench.ts';

const idle: Input = { x: 0, y: 0, sprint: false };

/** Oma sentteri juoksee pallollista päin: irtoaako pallo ja kenelle. */
function bumps(level: Level) {
  const n = { loose: 0, home: 0, away: 0 };
  for (let s = 1; s <= 300; s++) {
    const w = createWorld(); w.draw = null; w.level = level; w.seed = s * 3557;
    w.players.forEach((p) => { p.ai.think = 9; });
    const foe = w.players[7], me = w.players[1];
    foe.x = 0; foe.y = 0; foe.facing = Math.PI / 2; me.x = 0.3; me.y = 2.4; me.vy = -6; foe.vy = 4;
    Object.assign(w.ball, { x: 0, y: 0.8, owner: 7, last: 'away' }); w.controlled = 1;
    let hit = false;
    for (let k = 0; k < 150; k++) {
      step(w, { ...idle, y: hit ? 0 : -1 });
      if (!hit && w.event?.type === 'bump') { hit = true; n.loose++; }
      if (hit && w.ball.owner !== null) { n[w.players[w.ball.owner].team]++; break; }
      if (!hit && k > 30) break;
    }
  }
  return n;
}
test('pallo pomppaa törmäyksessä pois tietokoneelta, helpolla useimmin', () => {
  const r = { easy: bumps('easy'), normal: bumps('normal'), hard: bumps('hard') };
  console.log('törmäykset', JSON.stringify(r));
  assert.ok(r.easy.loose > r.normal.loose && r.normal.loose > r.hard.loose && r.hard.loose > 50);
  for (const q of Object.values(r)) assert.ok(q.home > 15 && q.away > 15);
});

test('erän pituus on todellisia minuutteja tason nopeudesta riippumatta', () => {
  for (const level of ['easy', 'normal', 'hard'] as Level[]) for (const minutes of [1, 2, 3]) {
    const w = createWorld(); newGame(w, true, { level, rules: defaultRules(minutes) });
    assert.equal(w.level, level);
    let real = 0; while (w.clock > 0) { w.clock -= clockRate(w) * 0.01; real += 0.01; }
    assert.ok(Math.abs(real - minutes * 60) < 0.5);
    newGame(w, true); assert.equal(w.level, level); // asetukset säilyvät uudessa ottelussa
  }
});

test('pudotuspeli jatkuu ensimmäiseen maaliin, tavallinen päättyy tasan', () => {
  for (const knockout of [true, false]) {
    const w = createWorld(); w.autopilot = true; newGame(w, true, { rules: defaultRules(1), knockout }); w.seed = 77;
    w.period = MATCH.periods; w.clock = 0.01; w.draw = null;
    for (let i = 0; i < 1800 && w.period === MATCH.periods && !w.over; i++) step(w, idle);
    if (!knockout) { assert.ok(w.over); continue; }
    assert.equal(w.period, MATCH.periods + 1); assert.ok(!w.over && w.clock > MATCH.extra - 1);
    for (let i = 0; i < 60 * 60 * 20 && !w.over; i++) step(w, idle);
    assert.ok(w.over); assert.equal(w.score.home + w.score.away, 1); assert.equal(w.period, MATCH.periods + 1);
  }
});

test('vaihdossa pelaaja kävelee penkille istumaan ja uusi tulee laidan yli', () => {
  const w = createWorld(); w.autopilot = true; w.seed = 4242;
  const view = new BenchView(); view.update(w);
  const at = new Map<string, { x: number; y: number }>(); let entered = 0, sat = 0, walked = new Set<number | string>();
  for (let i = 0; i < 60 * 90; i++) {
    step(w, idle); view.update(w);
    const list = view.list();
    assert.equal(list.length, 10);
    for (const q of list) {
      const id = q.team + q.number, was = at.get(id);
      if (was && !w.goalTimer && !w.draw && !w.restart) assert.ok(Math.hypot(q.x - was.x, q.y - was.y) < 1.2, `hyppäys ${id}`);
      at.set(id, { x: q.x, y: q.y });
      if (q.pose === 'walk' && q.vx < 0) walked.add(id);
      if (q.pose === 'sit' && walked.delete(id)) sat++;
    }
    w.players.forEach((p, k) => { const o = view.offset(k); if (o.x < -0.3) entered++; if (!list.some((q) => q.team + q.number === p.team + p.number)) at.delete(p.team + p.number); });
  }
  assert.ok(sat >= 5 && entered > 20, `${sat} ${entered}`);
  assert.ok(DT > 0);
});
