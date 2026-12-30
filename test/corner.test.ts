import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, newGame, step, type Input, type Team, type World } from '../src/sim.ts';
import { CORNER, cornerJob } from '../src/tactics.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
/** Pallo pysyy kulmassa pelaajalla me (0-4) annetun ajan, vastustajat neliössä. Koordinaatit joukkueen omia (hyökkäys -y). */
function hold(seed: number, me: number, px: number, py: number, seconds: number, team: Team = 'home', bad: number[] = []): World {
  const w = createWorld(); newGame(w, true, { level: 'normal' }); w.draw = null; w.seed = seed * 7919; w.autoLines = false;
  const m = team === 'home' ? 1 : -1, off = team === 'home' ? 0 : 6, foe = 6 - off, i = off + me, sd = Math.sign(px);
  if (team === 'home') w.controlled = me;
  bad.forEach((n) => { w.players[off + n].changing = true; });
  w.players.slice(off, off + 5).forEach((p) => Object.assign(p, { y: p.homeY - 8 * m }));
  const box = [[5, -12.6], [3.4, -14.6], [-2.6, -14.4], [-3.2, -9.6], [3.6, -9]];
  for (let k = 0; k < seconds * 60; k++) {
    Object.assign(w.players[i], { x: px * m, y: py * m, vx: 0, vy: 0, down: 0, stun: 0, charge: null, swing: null, deke: null, noTouch: 0, facing: (-Math.PI / 2) * m });
    w.players[i].ai.think = 9; w.restart = null; w.draw = null;
    Object.assign(w.ball, { owner: i, x: (px - sd * 0.4) * m, y: (py - 0.3) * m, z: 0, vx: 0, vy: 0, kind: 'loose', last: team });
    box.forEach(([x, y], n) => Object.assign(w.players[foe + n], { x: (sd * x + ((seed * (n + 3)) % 7) / 7 - 0.5) * m, y: (y + ((seed * (n + 5)) % 9) / 9 - 0.5) * m, vx: 0, vy: 0, pokeWait: 1, tackleWait: 1 }));
    step(w, idle);
  }
  return w;
}
const own = (w: World, team: Team) => w.players.slice(team === 'home' ? 0 : 6, team === 'home' ? 5 : 11).map((p) => ({ x: p.x * (team === 'home' ? 1 : -1), y: p.y * (team === 'home' ? 1 : -1) }));

test('kulmapeli: laituri takakulmaan, yksi maalin eteen, pallon puolen pakki laitaan ja toinen alimmaksi keskelle', () => {
  for (const team of ['home', 'away'] as const) for (const [me, side, far, front, point, low] of [[0, -1, 2, 1, 3, 4], [2, 1, 0, 1, 4, 3], [1, 1, 0, 2, 4, 3], [1, -1, 2, 0, 3, 4]]) {
    const p = own(hold(3, me, side * 7.5, -15, 4, team), team), at = `${team} ${me} ${side}`;
    assert.ok(p[far].x * -side > 6 && p[far].y < -14.5, `takakulma ${at}`);
    const goal = Math.hypot(p[front].x, p[front].y + 16.5); assert.ok(goal > 2.6 && goal < 5.3, `maalin edessä ${goal} ${at}`);
    assert.ok(p[point].x * side > 8.4 && p[point].y > -8 && p[point].y < -5.5, `laidassa ${at}`);
    assert.ok(Math.abs(p[low].x) < 2 && p.every((q, i) => i === low || q.y < p[low].y), `alin ${at}`);
  }
});

test('syöttö maalin takaa löytää takakulman laiturin, joka tulee vastaan', () => {
  for (const [me, x, y, far] of [[0, -7.5, -15, 2], [2, 6.5, -18.3, 0]]) {
    let ok = 0;
    for (let s = 1; s <= 12; s++) {
      const w = hold(s, me, x, y, 3.5), from = w.players[far].x, a: Input = { x: -Math.sign(x), y: 0, sprint: false };
      step(w, { ...a, passLow: true }); step(w, a);
      let back = false;
      for (let k = 0; k < 150 && w.ball.owner === null; k++) { step(w, idle); if (Math.abs(w.ball.x) < 1.1) back = w.ball.y < -17.4; }
      if (w.ball.owner === far) { ok++; assert.ok(back, 'pallo kiersi maalin takaa'); assert.ok(Math.abs(w.players[far].x) < Math.abs(from) + 0.5); }
    }
    assert.ok(ok >= 10, `${ok}/12`);
  }
});

test('laitaan nousseelle pakille syötetty pallo: W vetää suoraan lämärin kohti maalia', () => {
  let slaps = 0, n = 0;
  for (let s = 1; s <= 15; s++) {
    const w = hold(s, 0, -7.5, -15, 3.5), a: Input = { x: 0, y: 1, sprint: false }, before = w.shots.home;
    step(w, { ...a, passLow: true }); step(w, a); step(w, { ...a, shoot: true });
    for (let k = 0; k < 60 && w.shots.home === before; k++) step(w, { ...a, shoot: true });
    if (w.shots.home === before) continue;
    n++; if (w.players[3].swing?.move === 'slap') slaps++;
    assert.ok(w.ball.vy < 0);
  }
  assert.ok(n >= 11 && slaps === n, `${slaps}/${n}`);
});

test('pallon menetys purkaa kulmapelin, ja vaihtoon juoksevan tehtävän ottaa toinen', () => {
  const w = hold(4, 0, -7.5, -15, 3); assert.equal(cornerJob(w, w.players[3]), 'point');
  Object.assign(w.ball, { owner: 6, last: 'away' }); for (let k = 0; k < 60; k++) step(w, idle);
  if (w.ball.last === 'away') assert.equal(cornerJob(w, w.players[3]), null);
  const c = hold(4, 0, -7.5, -15, 1, 'home', [4]); // pakki 4 vaihdossa: alimmaksi jää silti joku
  assert.ok([1, 2, 3].some((i) => cornerJob(c, c.players[i]) === 'low'));
});

test('kytkin palauttaa entisen sijoittumisen', () => {
  CORNER.on = false;
  try { const p = own(hold(3, 0, -7.5, -15, 4), 'home'); assert.ok(p[2].x < 7 && p[3].x > -6); } finally { CORNER.on = true; }
});
