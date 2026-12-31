import test from 'node:test';
import assert from 'node:assert/strict';
import { GOAL } from '../src/config.ts';
import { createWorld, type Input, type World } from '../src/sim.ts';
import { turnRoam } from '../src/roam.ts';
import { partyOf } from '../src/party.ts';
import { cleanDrill, createDrill, drillName, isDone, stepDrill, type Drill } from '../src/drill.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
function start(men: number, seed = 5, flip = 0): [World, Drill] {
  const w = createWorld(); w.seed = seed * 7919;
  return [w, createDrill(w, { kind: 'roam', corner: 0, mixed: false, total: 10, men, flip }, { level: 'normal' })];
}
const free = (w: World) => w.players.filter((p) => !p.out && p.role !== 'G');

test('kentällä on valittu määrä omia ja maalivahti kummassakin päässä, eikä harjoitus lopu itsestään', () => {
  for (const men of [1, 2, 3]) {
    const [w, d] = start(men);
    for (let k = 0; k < 60 * 60; k++) stepDrill(w, d, idle);
    assert.equal(free(w).length, men); assert.ok(free(w).every((p) => p.team === 'home' && p.energy > 0.99));
    const keepers = w.players.filter((p) => p.role === 'G').map((p) => Math.sign(p.y)).sort(); assert.deepEqual(keepers, [-1, 1]);
    assert.ok(!isDone(d) && !w.draw && !w.restart && !w.over && w.breakTime === 0 && w.period === 1); assert.equal(drillName(d), 'Vapaa harjoitus');
  }
  assert.equal(cleanDrill({ kind: 'roam', men: 2 }).men, 2); assert.equal(cleanDrill({ men: 9 }).men, 3);
});

for (const end of [-1, 1]) test(`maalin voi tehdä ${end < 0 ? 'yläpäähän' : 'alapäähän'}, ja maalivahti syöttää pallon takaisin peliin`, () => {
  let goals = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const [w, d] = start(1, seed), me = w.players[1]; turnRoam(w, end > 0);
    Object.assign(me, { x: 1.5, y: end * 9, vx: 0, vy: 0, facing: (end * Math.PI) / 2 }); Object.assign(w.ball, { x: 1.5, y: end * 9.6 });
    for (let k = 0; k < 130 && !w.goalTimer; k++) stepDrill(w, d, { ...idle, y: end * 0.3, shoot: k > 5 && k < 40 });
    assert.equal(w.shots.home, 1);
    if (!w.goalTimer) continue;
    goals++; stepDrill(w, d, idle); assert.equal(w.roam!.down, end < 0, 'suunta vaihtuu maalista'); assert.equal(partyOf(w), null); assert.deepEqual(w.stats, { home: {}, away: {} }); assert.ok(w.players.every((p) => !(p.star > 0)));
    assert.equal(Math.sign(w.ball.y), end); assert.deepEqual(d.score, { home: 1, away: 0 });
    let k = 0; while (w.ball.owner !== 1 && k++ < 600) stepDrill(w, d, idle);
    assert.ok(k < 600, 'pallo palaa pelaajalle'); assert.ok(Math.abs(w.ball.y) < GOAL.line);
  }
  assert.ok(goals >= 1 && goals < 29, `maaleja ${goals}/30`);
});

test('kolmella pelaajalla toinen vapaista on lähellä ja toinen kauempana, ja tehtävät vaihtuvat', () => {
  const [w, d] = start(3), seen = new Set<string>(); let near = 0, far = 0, n = 0;
  for (let k = 0; k < 60 * 40; k++) {
    const me = w.players[w.controlled]; stepDrill(w, d, { ...idle, x: Math.sin(k / 200) * 0.5, y: Math.sin(k / 300) * 0.6 });
    if (w.ball.owner !== w.controlled || k < 120) continue;
    const gaps = free(w).filter((p) => p !== me).map((p) => Math.hypot(p.x - me.x, p.y - me.y)).sort((a, b) => a - b); near += gaps[0]; far += gaps[1]; n++;
    seen.add(JSON.stringify(w.roam!.jobs));
  }
  assert.ok(n > 1000); assert.ok(near / n < 7.5 && far / n > near / n + 2.5, `${near / n} ${far / n}`); assert.ok(seen.size >= 2, 'paikat vaihtuvat');
});

test('syöttö siirtää ohjauksen vastaanottajalle, ja syöttäjä juoksee kauemmas', () => {
  const [w, d] = start(3); for (let k = 0; k < 90; k++) stepDrill(w, d, idle);
  const from = w.controlled, to = Object.entries(w.roam!.jobs).find(([, j]) => j === 'near')![0], q = w.players[+to], me = w.players[from], l = Math.hypot(q.x - me.x, q.y - me.y), aim = { x: (q.x - me.x) / l, y: (q.y - me.y) / l };
  for (let k = 0; k < 8; k++) stepDrill(w, d, { ...idle, ...aim, passLow: k > 0 && k < 5 });
  let k = 0; while (w.ball.owner === null && k++ < 180) stepDrill(w, d, idle);
  stepDrill(w, d, idle); assert.equal(w.ball.owner, +to); assert.equal(w.controlled, +to); assert.equal(w.roam!.jobs[from], 'far');
});

test('suunta vaihtuu maalivahdin kiinniotosta ja asetuksen ajan jälkeen, ei muuten', () => {
  assert.equal(cleanDrill({ flip: 5 }).flip, 5); assert.equal(cleanDrill({ flip: 0 }).flip, 0); assert.equal(cleanDrill({ flip: 7 }).flip, 10);
  for (const flip of [5, 10, 15, 0]) {
    const [w, d] = start(3, 5, flip), turns: number[] = []; let was = w.roam!.down;
    for (let k = 0; k < 60 * 40; k++) { stepDrill(w, d, idle); if (w.roam!.down !== was) { was = w.roam!.down; turns.push(k / 60); assert.ok(w.players.every((p) => p.role === 'G' || p.turned === was)); } }
    if (!flip) assert.equal(turns.length, 0); else { assert.ok(turns.length >= 2); turns.forEach((t, i) => { const gap = t - (turns[i - 1] ?? 0); assert.ok(gap >= flip - 0.05 && gap < flip + 3.2, `${flip}: ${gap}`); }); }
  }
  const [w, d] = start(2); w.ball.owner = 11; w.players[11].hold = 0.9; Object.assign(w.ball, { x: 0, y: -15.5 }); stepDrill(w, d, idle); assert.equal(w.roam!.down, true, 'ylämaalivahti otti kiinni: alas');
});
