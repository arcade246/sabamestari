import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, LEVELS, createWorld, defaultRules, newGame, nextPeriod, step, type Input, type Level, type World } from '../src/sim.ts';

const idle: Input = { x: 0, y: 0, sprint: false };

test('helppo on hieman aiempaa nopeampi mutta hitaampi kuin normaali', () => {
  assert.ok(LEVELS.easy.speed > 0.78 && LEVELS.easy.speed < LEVELS.normal.speed);
});

/** Oma pakki pitää palloa omalla neljänneksellä; vastustajat alkavat eri paikoista, yksi vierestä. */
function hold(level: Level, seed: number, y = 14, move = 0, seconds = 8) {
  const w = createWorld(); w.draw = null; w.level = level; w.seed = seed * 3557; w.controlled = 3; w.autoLines = false;
  const me = w.players[3]; Object.assign(me, { x: (seed % 7) * 2 - 6, y }); Object.assign(w.ball, { x: me.x, y: y - 0.8, owner: 3, last: 'home' });
  Object.assign(w.players[7], { x: me.x + 1.5, y: y - 2.5 });
  let min = 99, kept = 0, near = 0, lanes = 0, n = 0;
  for (let k = 0; k < seconds * 60; k++) {
    step(w, { ...idle, x: move * (Math.floor(k / 60) % 2 ? 1 : -1) * 0.6 });
    if (w.ball.owner !== 3) break; kept = (k + 1) * DT;
    if (k < 120) continue;
    const d = Math.min(...w.players.slice(6, 11).map((p) => Math.hypot(p.x - me.x, p.y - me.y))); min = Math.min(min, d); near += d; n++;
    // Peitetty syöttölinja: vastustaja alle 1,2 m linjasta pallollisesta kenttäpelaajaan
    if (w.players.slice(0, 5).some((q) => q !== me && w.players.slice(6, 11).some((p) => { const dx = q.x - me.x, dy = q.y - me.y, l = Math.hypot(dx, dy), t = ((p.x - me.x) * dx + (p.y - me.y) * dy) / l; return t > 3 && t < l + 0.5 && Math.abs((p.x - me.x) * dy - (p.y - me.y) * dx) / l < 1.2; }))) lanes++;
  }
  return { min, kept, near: near / Math.max(1, n), lanes: lanes / Math.max(1, n) };
}
test('helpolla vastustaja ei tule heti riistämään omalla neljänneksellä, vaan peittää syöttölinjoja noin 5 metristä', () => {
  const run = (level: Level, move: number, seconds = LEVELS.easy.calm) => { const all = Array.from({ length: 30 }, (_, s) => hold(level, s + 1, 14, move, seconds)); return { kept: all.filter((r) => r.kept > seconds - 0.1).length / 30, min: Math.min(...all.map((r) => r.min)), near: all.reduce((a, r) => a + r.near, 0) / 30, lanes: all.reduce((a, r) => a + r.lanes, 0) / 30 }; };
  const still = run('easy', 0), moving = run('easy', 1), normal = run('normal', 0, 8); console.log('oma neljännes', JSON.stringify({ still, moving, normal }));
  assert.equal(still.kept, 1); assert.ok(still.min > 4.5, `${still.min}`); assert.ok(still.near < 7.5, 'tulee kuitenkin lähelle'); assert.ok(still.lanes > 0.6);
  assert.equal(moving.kept, 1); assert.ok(moving.min > 3.5, `${moving.min}`); assert.ok(normal.kept < 0.5, 'normaalilla karvataan');
});
test('helpolla riistäjä tulee omallekin neljännekselle, kun palloa on pidetty liian kauan', () => {
  let close = 0; for (let s = 1; s <= 20; s++) { const r = hold('easy', s, 14); if (r.kept < 7.9 || r.min < 2) close++; } assert.equal(close, 20);
});
test('helpolla karvataan heti, kun pallo on neljänneksen ulkopuolella', () => {
  let close = 0; for (let s = 1; s <= 20; s++) { const r = hold('easy', s, 4); if (r.kept < 7.9 || r.min < 2.5) close++; } assert.ok(close >= 17, `${close}`);
});

test('helpolla vastustaja riistää, olkapäätaklaa harvoin ja taklaa kovaa vielä harvemmin', () => {
  const play = (level: Level) => {
    const c = { poke: 0, shoulder: 0, hard: 0, goals: [0, 0] };
    for (let s = 1; s <= 12; s++) {
      const w: World = createWorld(); w.seed = s * 7919; newGame(w, true, { level, rules: defaultRules(1) }); const was = w.players.map(() => ({ t: false, p: false }));
      for (let k = 0; k < 30000 && !w.over; k++) {
        if (w.breakTime > 0.1) nextPeriod(w);
        const me = w.players[w.controlled], b = w.ball, own = b.owner === w.controlled, dx = b.x - me.x, dy = b.y - me.y, l = Math.hypot(dx, dy) || 1;
        step(w, w.draw ? { ...idle, passLow: w.draw.stage === 'live' } : w.restart ? { ...idle, y: -1, passLow: w.restart.team === 'home' && k % 30 < 5 } : own ? { ...idle, x: Math.sin(k / 50), y: -0.7, shoot: me.y < -9 && k % 30 < 18, passLow: me.y > -8 && k % 150 < 5 } : { x: dx / l, y: dy / l, sprint: false, deke: l < 1.8 && k % 20 < 2 });
        w.players.forEach((p, i) => { if (i < 6 || i > 10) return; const t = p.tackle !== null, q = p.pokeWait > 0; if (t && !was[i].t) c[p.tackle!.type]++; if (q && !was[i].p) c.poke++; was[i] = { t, p: q }; });
      }
      c.goals[0] += w.score.home; c.goals[1] += w.score.away;
    }
    return c;
  };
  const easy = play('easy'), normal = play('normal'); console.log('vastustajan keinot 12 ottelussa', JSON.stringify({ easy, normal }));
  assert.ok(easy.poke > easy.shoulder * 5 && easy.shoulder > easy.hard && easy.shoulder + easy.hard < (normal.shoulder + normal.hard) * 0.6);
});
