import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, LEVELS, createWorld, newGame, step, type Input, type Level, type World } from '../src/sim.ts';
import { hunters } from '../src/ai.ts';
import { cleanStore } from '../src/store.ts';
import { cleanOptions } from '../src/room.ts';
import { cleanSeason, createSeason } from '../src/season.ts';

const idle: Input = { x: 0, y: 0, sprint: false };

test('spurtti väsyttää: helpolla ei lainkaan, normaalilla puolet vaikeasta tai vähemmän, äärimmäisellä eniten', () => {
  const lost = (level: Level) => {
    const w = createWorld(); w.draw = null; w.level = level; w.autoLines = false; w.players.forEach((p) => { p.ai.think = 99; });
    const me = w.players[1]; Object.assign(me, { x: 0, y: 12 }); w.controlled = 1; Object.assign(w.ball, { x: 8, y: 14, owner: null });
    for (let t = 0; t < 1 - DT / 2; t += DT) step(w, { ...idle, y: -1, sprint: true });
    return 1 - me.energy;
  };
  const r = Object.fromEntries((Object.keys(LEVELS) as Level[]).map((l) => [l, lost(l)])); console.log('sekunnin spurtti', r);
  assert.equal(r.easy, 0);
  // Suhteessa vaikeaan: tason energiakerroin × spurttikerroin
  for (const [l, v] of [['normal', 0.5], ['extreme', 1.5 * 1.15]] as const) assert.ok(Math.abs(r[l] / r.hard - v / 1.25) < 0.05, `${l} ${r[l] / r.hard}`);
});

/** Pallollinen kotipelaaja seisoo keskellä: montako vastustajaa tulee iholle kahdessa sekunnissa. */
function close(level: Level, home: number, period = 1) {
  let most = 0; const N = 40;
  for (let s = 1; s <= N; s++) {
    const w = createWorld(); w.draw = null; w.level = level; w.seed = s * 3557; w.score.home = home; w.period = period; w.controlled = 0;
    Object.assign(w.players[0], { x: -9, y: 14 }); Object.assign(w.players[1], { x: 0, y: 0, facing: 0 }); Object.assign(w.ball, { x: 0.8, y: 0, owner: 1, last: 'home' });
    let n = 0;
    for (let k = 0; k < 120; k++) {
      const p = w.players[1]; p.x = 0; p.y = 0; p.vx = p.vy = 0; p.down = 0; p.charge = null; p.ai.think = 9; if (w.restart || w.goalTimer > 0) break;
      Object.assign(w.ball, { owner: 1, kind: 'loose', last: 'home' }); step(w, idle);
      n = Math.max(n, w.players.filter((q) => q.team === 'away' && q.role !== 'G' && Math.hypot(q.x - p.x, q.y - p.y) < 2.6).length);
    }
    most += n;
  }
  return most / N;
}
test('tappiolla oleva vastustaja karvaa kahdella tai kolmella vain äärimmäisellä tasolla', () => {
  const at = (level: Level, home: number, away: number, period = 1, change: (w: World) => void = () => {}) => { const w = createWorld(); newGame(w, true, { level }); w.score = { home, away }; w.period = period; change(w); return hunters(w, 'away'); };
  assert.equal(at('extreme', 0, 0), 1); assert.equal(at('extreme', 0, 1), 1); assert.equal(at('extreme', 1, 0), 2); assert.equal(at('extreme', 2, 0), 3); assert.equal(at('extreme', 1, 0, 3), 3);
  for (const l of ['easy', 'normal', 'hard'] as Level[]) assert.equal(at(l, 3, 0, 3), 1);
  assert.equal(at('extreme', 2, 0, 1, (w) => { w.autopilot = true; }), 1);
  const r = { hard: close('hard', 2), even: close('extreme', 0), one: close('extreme', 1), two: close('extreme', 2) }; console.log('vastustajia iholla', r);
  assert.ok(r.one > r.even + 0.4 && r.two > r.one + 0.4, JSON.stringify(r)); assert.ok(r.one >= 1.8 && r.two >= 2.6, JSON.stringify(r));
});

test('äärimmäinen tallentuu asetuksiin ja turnaukseen, kaksinpelissä nopeuksia on kolme', () => {
  assert.equal(cleanStore({ level: 'extreme' }).level, 'extreme'); assert.equal(cleanSeason(createSeason('cup8', 'extreme', 1, 3))?.level, 'extreme');
  assert.equal(LEVELS.extreme.speed, LEVELS.hard.speed);
  const or = { level: 'hard' as Level, minutes: 2, slow: 40, fast: true }; assert.equal(cleanOptions({ level: 'extreme' }, or).level, 'hard');
});
