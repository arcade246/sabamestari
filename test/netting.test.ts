import test from 'node:test';
import assert from 'node:assert/strict';
import { GOAL } from '../src/config.ts';
import { DT, createWorld, newGame, step, type World } from '../src/sim.ts';
import { NET, Netting, sway, type Hit } from '../src/netting.ts';

const idle = { x: 0, y: 0, sprint: false };
/** Irtopallo liikkeelle tyhjällä kentällä, skip = piirretään joka skip:s askel. */
function roll(ball: Partial<World['ball']>, steps = 40, skip = 1) {
  const w = createWorld(); newGame(w, true, { level: 'hard' }); w.draw = null; w.players.forEach((p, i) => { p.x = i < 6 ? -9 : 9; p.y = i % 6; p.ai.think = 99; if (p.role === 'G') p.out = true; });
  Object.assign(w.ball, { owner: null, kind: 'shot', last: 'home', direct: false, z: 0.3, vz: 0 }, ball); const net = new Netting(), hits: Hit[] = []; net.update(w);
  for (let k = 0; k < steps; k++) { step(w, idle); if (k % skip === 0) { net.update(w); for (const h of net.hits) if (!hits.includes(h)) hits.push(h); } }
  return { w, net, hits };
}
const depth = (h: Hit, t: number) => { const [x, y] = sway([h], h.at + t, h.x, h.y, 1); return x * h.dx + y * h.dy; };

test('maali heilauttaa verkkoa kerran, kova veto enemmän kuin hiljainen', () => {
  for (const s of [-1, 1]) for (const skip of [1, 2]) {
    const hard = roll({ x: 0.3, y: s * 15, vx: 0, vy: s * 24 }, 40, skip), soft = roll({ x: 0.3, y: s * 15, vx: 0, vy: s * 11 }, 40, skip);
    assert.ok(hard.w.goalTimer > 0 && soft.w.goalTimer > 0); assert.equal(hard.hits.length, 1); assert.equal(soft.hits.length, 1);
    assert.equal(hard.hits[0].goal, s); assert.ok(hard.hits[0].dy * s > 0.9, 'pussi taaksepäin'); assert.ok(hard.hits[0].size > soft.hits[0].size * 1.5);
  }
});
test('ulkoa osuva pallo liikauttaa verkkoa, ohi menevä ja tolppa eivät', () => {
  const back = roll({ x: 0.4, y: -18.6, vx: 0, vy: 12 }), side = roll({ x: 3, y: -17, vx: -14, vy: 0 });
  assert.equal(back.hits.length, 1); assert.ok(back.hits[0].dy > 0.9); assert.equal(side.hits.length, 1); assert.ok(side.hits[0].dx < -0.9);
  assert.equal(roll({ x: 2, y: -14, vx: 0, vy: -20 }).hits.length, 0); assert.equal(roll({ x: GOAL.halfW, y: -15, vx: 0, vy: -20 }, 12).hits.length, 0);
});
test('heiluminen syntyy heti, vaimenee ja loppuu, suulla verkko on kiinni', () => {
  const [h] = roll({ x: 0, y: -15, vx: 0, vy: -26 }).hits; assert.ok(h.size <= NET.most);
  assert.ok(depth(h, NET.rise) > h.size * 0.9); assert.ok(depth(h, NET.rise + Math.PI / NET.beat) < -1, 'heilahtaa takaisin');
  for (let t = 0.9; t < 2; t += 0.05) assert.ok(Math.abs(depth(h, t)) < 1); assert.deepEqual(sway([h], h.at + NET.life + DT, h.x, h.y, 1), [0, 0]);
  const [x, y] = sway([h], h.at + NET.rise, h.x, h.y, 0); assert.ok(Math.abs(x) + Math.abs(y) === 0);
});
test('uusi ottelu tai hidastus alkaa tyynellä verkolla', () => {
  const { net, w } = roll({ x: 0, y: -15, vx: 0, vy: -26 }); assert.equal(net.of(-1, w.time).length, 1); net.update({ ...w, time: 0 }); assert.equal(net.hits.length, 0);
});
