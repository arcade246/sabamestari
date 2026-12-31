import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, DT, HITIN, type Input, type World } from '../src/sim.ts';
import { CORNERS, FREE_SPOTS, cleanDrill, createDrill, drillSpots, isDone, stepDrill, summary, type Drill, type DrillSetup } from '../src/drill.ts';
import { cleanStore } from '../src/store.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
const setup = (s: Partial<DrillSetup>): DrillSetup => ({ kind: 'free', corner: 0, mixed: false, total: 10, ...s });
/** Pelaa sarjan läpi. each saa toiston alussa tilanteen, act antaa ohjauksen toiston ruudulle t. */
function play(s: Partial<DrillSetup>, act: (w: World, t: number) => Input, each: (w: World, d: Drill) => void = () => {}, seed = 5) {
  const w = createWorld(); w.seed = seed * 7919;
  const d = createDrill(w, setup(s), { level: 'normal' }, () => 0.4); let n = 0, t = 0, total = 0, longest = 0;
  while (!isDone(d) && total++ < 200000) {
    if (d.n !== n) { n = d.n; t = 0; each(w, d); }
    stepDrill(w, d, act(w, t++)); longest = Math.max(longest, t);
  }
  assert.ok(isDone(d), 'sarja päättyy'); assert.equal(d.results.length, d.setup.total);
  return { w, d, longest: longest * DT };
}
/** A kohti lähintä laukojaa ja heti W. */
const shootNow = (w: World, t: number): Input => {
  const r = w.restart, near = r?.shooters.length ? w.players[r.shooters[0]] : null, l = near && r ? Math.hypot(near.x - r.x, near.y - r.y) : 1;
  return { ...idle, x: near && r ? (near.x - r.x) / l : 0, y: near && r ? (near.y - r.y) / l : 0, passLow: t >= 20 && t < 25, shoot: t >= 30 && t < 36 };
};

test('vaparisarja: enimmäkseen hyökkäysalueelta, toisella kierroksella peilikuvana, arvottuna samat paikat', () => {
  assert.ok(FREE_SPOTS.filter((p) => p.y < -4).length >= 7); assert.ok(FREE_SPOTS.some((p) => p.y > 0));
  const two = drillSpots(setup({ total: 20 })); assert.equal(two.length, 20);
  for (let i = 0; i < 10; i++) assert.equal(two[i + 10].x + two[i].x, 0);
  const key = (l: { x: number; y: number }[]) => l.map((p) => `${p.x},${p.y}`).sort().join(' ');
  let k = 0; const mixed = drillSpots(setup({ mixed: true }), () => (k = (k * 0.7 + 0.37) % 1));
  assert.equal(key(mixed), key(FREE_SPOTS)); assert.notDeepEqual(mixed, FREE_SPOTS);
});

test('vaparit: jokainen toisto alkaa heti valmiina oikeasta paikasta, laukaukset ja maalit lasketaan', () => {
  let goals = 0, shots = 0;
  for (let s = 1; s <= 4; s++) {
    const { d, w, longest } = play({}, shootNow, (w, d) => {
      const r = w.restart!, at = d.spots[d.n - 1];
      assert.equal(r.stage, 'ready'); assert.equal(r.team, 'home'); assert.equal(w.controlled, r.taker); assert.equal(w.ball.owner, r.taker);
      assert.ok(Math.hypot(r.x - at.x, r.y - at.y) < 0.6, `${r.x} ${r.y} / ${at.x} ${at.y}`);
      assert.ok(w.players.every((p) => p.energy === 1 && !p.out)); assert.equal(w.penalties.length, 0);
    }, s);
    goals += d.score.home; shots += w.onGoal.home; assert.equal(d.score.home, d.results.filter((r) => r === 'goal').length);
    assert.ok(longest < 20, String(longest)); assert.ok(summary(d).head === `${d.score.home}/10`);
  }
  console.log('harjoitusvaparit', goals, 'maalia', shots, 'kohti / 40'); assert.ok(goals >= 3 && shots > 15);
});

test('sisäänlyönnit: valittu kulmapiste tai kaikki vuorotellen, ei aikarajaa', () => {
  for (let corner = 1; corner <= 4; corner++) assert.ok(drillSpots(setup({ kind: 'in', corner })).every((p) => p === CORNERS[corner - 1]));
  const seen = new Set<string>();
  play({ kind: 'in' }, (_, t) => ({ ...idle, y: -0.6, passLow: t >= 40 && t < 45 }), (w) => { const r = w.restart!; assert.equal(r.kind, 'in'); assert.equal(r.stage, 'ready'); seen.add(`${r.x},${r.y}`); });
  assert.equal(seen.size, 4);
  const w = createWorld(), d = createDrill(w, setup({ kind: 'in', corner: 2 })), wait = Math.ceil((HITIN.time * 4) / DT);
  for (let i = 0; i < wait; i++) stepDrill(w, d, idle);
  assert.equal(d.n, 1); assert.equal(d.results.length, 0); assert.equal(w.restart!.team, 'home'); assert.equal(w.restart!.stage, 'ready');
});

test('keskialoitukset: voitot ja häviöt lasketaan, pohjaan jäänyt nappi ei ole varaslähtö', () => {
  const quick = play({ kind: 'draw' }, (w) => ({ ...idle, y: 1, passLow: w.draw?.stage === 'live' }), (w) => assert.ok(w.draw && w.draw.stage === 'wait'));
  assert.ok(quick.d.score.home >= 8, JSON.stringify(quick.d.results)); assert.equal(quick.d.score.home + quick.d.score.away, 10);
  const never = play({ kind: 'draw' }, () => idle); assert.ok(never.d.score.away >= 8);
  const held = play({ kind: 'draw' }, () => ({ ...idle, passLow: true })); assert.ok(held.d.score.away >= 7);
  const early = play({ kind: 'draw' }, (w) => ({ ...idle, passLow: !!w.draw && w.draw.whistle - w.draw.t < 0.2 })); assert.ok(early.d.score.home <= 2, 'varaslähtö häviää, ellei vastustaja hätäile vielä aiemmin (noin 4 %)');
});

test('harjoituksen valinnat tallentuvat, vialliset korjataan', () => {
  assert.deepEqual(cleanDrill({ kind: 'in', corner: 3, mixed: true, total: 20, men: 3, flip: 10 }), { kind: 'in', corner: 3, mixed: true, total: 20, men: 3, flip: 10 });
  assert.deepEqual(cleanDrill({ kind: 'x', corner: 9, total: 7 }), { kind: 'free', corner: 0, mixed: false, total: 10, men: 3, flip: 10 });
  assert.equal(cleanStore({}).drill.kind, 'free');
});
