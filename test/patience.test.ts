import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, LEVELS, createWorld, defaultRules, newGame, step, type Input, type Level, type World } from '../src/sim.ts';
import { LINGER, netRoute, planWaits, type Defence } from '../src/plans.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
function game(level: Level, defence: Defence, seed = 1): World {
  const w = createWorld(); newGame(w, true, { level, rules: defaultRules(2), plans: { home: { attack: 'rotate', defence: '212' }, away: { attack: 'rotate', defence } } });
  w.seed = seed * 3557; w.draw = null; w.controlled = 3; w.autoLines = false; return w;
}
/** Kotipakki pitää palloa kohdassa at(t); palauttaa hetket, jolloin karvaus alkoi ja vastustaja oli 2 metrin päässä. */
function keep(w: World, at: (t: number) => { x: number; y: number; by?: number }, seconds = 12) {
  let hunt = 99, near = 99;
  for (let k = 0; k < seconds * 60 && near === 99; k++) {
    const { x, y, by = 3 } = at(k * DT), me = w.players[by];
    Object.assign(me, { x, y, vx: 0, vy: 0 }); Object.assign(w.ball, { owner: by, last: 'home', x, y: y - 0.8, z: 0, vx: 0, vy: 0, kind: 'loose' });
    step(w, idle);
    if (w.linger.hunt) hunt = Math.min(hunt, k * DT);
    if (Math.min(...w.players.slice(6, 11).map((p) => Math.hypot(p.x - x, p.y - y))) < 2) near = k * DT;
  }
  return { hunt, near };
}

test('muuri lähtee riistämään, kun palloa pidetään paikallaan tason ajan', () => {
  assert.deepEqual((['easy', 'normal', 'hard', 'extreme'] as Level[]).map((l) => LEVELS[l].calm), [3.5, 2.5, 2.5, 1.5]);
  for (const level of ['easy', 'normal', 'hard', 'extreme'] as Level[]) for (const y of [9, 13]) {
    const r = keep(game(level, '122'), () => ({ x: 4, y }));
    assert.ok(Math.abs(r.hunt - LEVELS[level].calm) < 0.05, `${level} ${y}: ${r.hunt}`); assert.ok(r.near < LEVELS[level].calm + 2.5, `${level} ${y}: ${r.near}`);
  }
});

test('pieni liike ei nollaa kelloa, ja pitkä syöttely omalla puoliskolla lopettaa odotuksen', () => {
  const sway = keep(game('hard', '122'), (t) => ({ x: -5 + Math.sin(t * 3) * 1.3, y: 12 + Math.cos(t * 3) * 1.3 })); assert.ok(sway.hunt < 2.7, `${sway.hunt}`);
  const pass = keep(game('hard', '122'), (t) => (Math.floor(t / 1.8) % 2 ? { x: 6, y: 12, by: 4 } : { x: -6, y: 12 })); assert.ok(Math.abs(pass.hunt - LINGER.kept) < 0.1, `${pass.hunt}`);
});

test('karvaus jatkuu askeleen jälkeen ja loppuu, kun pallo vaihtaa omistajaa tai nousee muurin rajalle', () => {
  const start = () => { const w = game('hard', '122'); for (let k = 0; k < 160; k++) { Object.assign(w.players[3], { x: 0, y: 12, vx: 0, vy: 0 }); Object.assign(w.ball, { owner: 3, last: 'home', x: 0, y: 11.2 }); step(w, idle); } assert.ok(w.linger.hunt && !planWaits(w, 'away', w.ball)); return w; };
  const put = (w: World, i: number, x: number, y: number) => { Object.assign(w.players[i], { x, y, vx: 0, vy: 0 }); Object.assign(w.ball, { owner: i, last: w.players[i].team, x, y: y - 0.8, z: 0 }); step(w, idle); };
  const a = start(); put(a, 3, 5, 12); assert.ok(a.linger.hunt, 'pallo siirtyi 5 m');
  const b = start(); put(b, 3, 0, 3); assert.ok(!b.linger.hunt, 'rajan yli');
  const c = start(); put(c, 7, 0, 12); assert.ok(!c.linger.hunt, 'riisto');
});

test('alivoimalla odotetaan kaksi sekuntia pidempään', () => {
  const w = game('hard', '122'), out = w.players[9]; out.out = true; w.penalties.push({ slot: 9, team: 'away', left: 60 } as World['penalties'][number]);
  const r = keep(w, () => ({ x: 4, y: 10 })); assert.ok(Math.abs(r.hunt - LEVELS.hard.calm - LINGER.kill) < 0.1, `${r.hunt}`);
});

test('myös maalin taakse tullaan, kierretään verkko', () => {
  for (const d of ['212', '122'] as Defence[]) for (const x of [-1.8, 0, 1, 6]) for (let s = 1; s <= 3; s++) { const r = keep(game('hard', d, s), () => ({ x, y: 18.4 })); assert.ok(r.near < 6, `${d} ${x} ${s}: ${r.near}`); }
  assert.deepEqual(netRoute({ x: 5, y: 10 }, { x: 5, y: 18 }), { x: 5, y: 18 });
  for (const s of [1, -1]) { const p = netRoute({ x: -0.3, y: 15 * s }, { x: -0.2, y: 18.5 * s }); assert.ok(p.x < -1.6 && Math.abs(p.y) < 16.5); }
});
