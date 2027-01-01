import test from 'node:test';
import assert from 'node:assert/strict';
import { GOAL } from '../src/config.ts';
import { THROWS, createWorld, glovePoint, newGame, passPreview, step, type Input, type Player, type World } from '../src/sim.ts';
import { turnWorld } from '../src/duel.ts';

const idle: Input = { x: 0, y: 0, sprint: false }, long = (n: number) => 12 + n;
/** Oma maalivahti pitää palloa, puolustajat ovat sivuilla ja laiturit kaukana. Vastustajat seisovat omassa päässään, ellei block siirrä yhtä keskelle. */
function hold(seed = 5): { w: World; k: Player } {
  const w = createWorld(); newGame(w, true, { level: 'hard' }); w.draw = null; w.seed = seed; const k = w.players[5];
  w.players.slice(6, 11).forEach((p, i) => { p.x = -8 + i * 4; p.y = -13; });
  for (const [i, x, y] of [[0, -7, -4], [1, 0, 1], [2, 7, -4], [3, -5, 9], [4, 5, 9]]) Object.assign(w.players[i], { x, y });
  Object.assign(w.ball, { owner: 5, last: 'home', x: k.x, y: k.y, z: 0.6 }); k.hold = 2.7;
  return { w, k };
}
const press = (w: World, n: number, x: number, y: number) => { for (let i = 0; i < n; i++) step(w, { ...idle, x, y, passLow: true }); step(w, { ...idle, x, y }); };
/** Kunnes pallo on irti. */
function release(w: World, k: Player) { let n = 0, up = k.up; while (w.ball.owner === 5 && n++ < 120) { step(w, idle); up = Math.max(up, k.up); } assert.ok(n < 120); return up; }

test('pallo on maalivahdin kädessä eikä mahan kohdalla', () => {
  const { w, k } = hold(); for (let i = 0; i < 40; i++) step(w, idle);
  const g = glovePoint(k); assert.ok(Math.hypot(w.ball.x - g.x, w.ball.y - g.y) < 0.05 && Math.abs(w.ball.z - g.z) < 0.05); assert.ok(Math.abs(w.ball.x - k.x) > 0.4, 'sivulla kädessä');
});

test('napautus lähelle: vierittää polviltaan, pallo kulkee maata pitkin omalle', () => {
  for (const side of [-1, 1]) {
    const { w, k } = hold(); press(w, 4, side, -0.4); assert.equal(k.throw!.kind, 'roll'); assert.equal(release(w, k), 0, 'ei nouse');
    assert.ok(w.players[w.passTarget!].x * side > 2); assert.ok(w.ball.z < 0.1);
  }
});

test('pitkä painallus omaa kohti: nousee, ottaa vauhtia alueellaan ja heittää kovan maasyötön', () => {
  const { w, k } = hold(), y = k.y; press(w, long(12), 0, -1); assert.equal(k.throw!.kind, 'under'); assert.ok(release(w, k) > 0.6, 'nousee seisomaan');
  assert.ok(y - k.y > 0.5, 'askelia eteen'); assert.ok(GOAL.line - k.y < THROWS.y + 0.1); assert.equal(w.passTarget, 1); assert.ok(Math.hypot(w.ball.vx, w.ball.vy) > 17);
  let z = 0, n = 0; while (w.ball.owner === null && n++ < 120) { step(w, idle); z = Math.max(z, w.ball.z); } assert.ok(z < 0.1, 'ei pompi'); assert.equal(w.ball.owner, 1);
});

test('tyhjään tilaan yläkautta: kova pomppu omalla puoliskolla, ei yli laidan eikä ulos alueelta', () => {
  for (const [x, y] of [[0.5, -1], [-0.5, -1], [1, -0.3], [-1, 0], [0, -1]]) for (const n of [6, 20, 40]) {
    const { w, k } = hold(n * 77), len = Math.hypot(x, y); if (!x) for (const i of [0, 1, 2, 6, 7, 8, 9, 10]) w.players[i].out = true;
    press(w, long(n), x / len, y / len); if (k.throw!.kind !== 'over') { assert.ok(n < 40 || x); continue; }
    const plan = passPreview(w, idle)!; assert.ok(plan.air && plan.path.length > 10); release(w, k); assert.ok(w.ball.z > 1, 'irtoaa ylhäältä'); assert.ok(w.ball.direct, 'suoraan maaliin ei kelpaa');
    assert.ok(Math.abs(k.x) <= THROWS.x + 0.1 && GOAL.line - k.y < THROWS.y + 0.1);
    let first: number | null = null, top = 0, t = 0; while (w.ball.owner === null && !w.restart && t++ < 200) { const before = w.ball.vz; step(w, idle); if (first === null && before < 0 && w.ball.vz > 0) first = w.ball.y; if (first !== null) top = Math.max(top, w.ball.z); }
    assert.notEqual(w.event?.type, 'out', `${x},${y} ${n}`); if (first !== null) assert.ok(first > -0.2, `ensimmäinen pomppu ${first}`);
    if (n === 40 && !x) assert.ok(top > 0.5, `pomppu ${top}`);
  }
});

test('pidempi painallus heittää pidemmälle', () => {
  const end = (n: number) => { const { w, k } = hold(); for (const i of [0, 1, 2]) w.players[i].out = true; press(w, long(n), 0, -1); assert.equal(k.throw!.kind, 'over'); return passPreview(w, idle)!.path.at(-1)!.y; };
  assert.ok(end(4) - end(18) > 5 && end(18) - end(36) > 5, `${end(4)} ${end(18)} ${end(36)}`);
});

test('avauksen jälkeen maalivahti palaa maalille polvilleen', () => {
  const { w, k } = hold(); press(w, long(30), 0, -1); release(w, k); let n = 0;
  while ((k.up > 0 || GOAL.line - k.y > 1.3) && n++ < 180) step(w, idle); assert.ok(n < 120, `paluu ${n}`);
});

test('käteen tuleva veto jää joskus kiinni, ja pallo on torjuneessa kädessä', () => {
  let grips = 0, saves = 0;
  for (let s = 1; s <= 300; s++) {
    const w = createWorld(); newGame(w, true, { level: 'hard' }); w.draw = null; w.seed = s * 7919; w.players.forEach((p, i) => { p.ai.think = 99; if (p.role !== 'G') { p.x = i < 6 ? -9 : 9; p.y = 5 + (i % 6); } });
    const x = (s % 7) - 3, me = w.players[1]; w.controlled = 1; Object.assign(me, { x, y: -9, facing: -Math.PI / 2 }); Object.assign(w.ball, { x, y: -10, owner: 1, last: 'home' });
    for (let k = 0; k < 120 && w.goalTimer <= 0 && w.event?.type !== 'save'; k++) step(w, { ...idle, x: (s % 3) - 1, y: -1, shoot: k < 38 });
    if (w.event?.type !== 'save') continue; saves++; assert.ok(w.players[11].save, 'torjunta näkyy');
    if (!w.event.grip) continue; grips++; assert.equal(w.ball.owner, 11); for (let k = 0; k < 8; k++) step(w, idle);
    const g = glovePoint(w.players[11]); assert.ok(Math.hypot(g.x - w.ball.x, g.y - w.ball.y) < 0.5);
  }
  console.log('liimaukset', grips, '/', saves); assert.ok(grips / saves > 0.08 && grips / saves < 0.35);
});

test('vieras näkee maalivahtinsa heiton oikein päin', () => {
  const { w, k } = hold(); press(w, long(12), 0, -1); const t = turnWorld(w).players[11]; assert.equal(t.throw!.kind, k.throw!.kind); assert.ok(Math.abs(t.throw!.aim.y - 1) < 1e-9); assert.ok(Math.abs(Math.sin(t.throw!.dir) + Math.sin(k.throw!.dir)) < 1e-9);
});
