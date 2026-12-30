import test from 'node:test';
import assert from 'node:assert/strict';
import { JANITOR, Janitor } from '../src/janitor.ts';
import { createWorld, newGame, startTackle, step } from '../src/sim.ts';

const DT = 1 / 60, area = { top: -9, bottom: 9, side: 1 as const };

test('huoltomies tulee tauolla, moppaa eri rivejä ja poistuu nopeasti pelin jatkuessa', () => {
  const j = new Janitor(); let wet = 0; const rows = new Set<number>();
  for (let k = 0; k < 60 * 60; k++) {
    j.update(DT, true, area, []); wet = Math.max(wet, j.wet.length);
    if (j.man && Math.abs(j.man.x) < 5) rows.add(Math.round(j.man.y / JANITOR.row));
    if (j.man) assert.ok(Math.abs(j.man.x) <= JANITOR.door + 0.01 && Math.abs(j.man.y) <= JANITOR.end + 2 && Number.isFinite(j.man.x + j.man.y));
  }
  assert.ok(j.man && wet > 40 && rows.size >= 4, `rivejä ${rows.size}, jälkiä ${wet}`);
  let t = 0; while (j.man && t < 10) { j.update(DT, false, area, []); t += DT; }
  assert.ok(!j.man && t < 4, `poistui ${t.toFixed(1)} s`);
});

test('huoltomies kiertää seisovat pelaajat eikä jää jumiin', () => {
  for (let s = 1; s <= 12; s++) {
    const w = createWorld(); w.seed = s * 7919; w.autopilot = true; newGame(w, true);
    for (let k = 0; k < 900; k++) step(w, { x: 0, y: 0, sprint: false });
    const others = w.players.filter((p) => !p.out), j = new Janitor(); let near = 9, moved = 0, last = { x: 0, y: 0 }, still = 0, worst = 0;
    for (let k = 0; k < 60 * 40; k++) {
      j.update(DT, true, area, others); const m = j.man; if (!m) continue;
      if (Math.abs(m.x) < 9) for (const o of others) near = Math.min(near, Math.hypot(o.x - m.x, o.y - m.y));
      if (k % 60 === 0) { const d = Math.hypot(m.x - last.x, m.y - last.y); moved += d; still = d < 0.4 ? still + 1 : 0; worst = Math.max(worst, still); last = { x: m.x, y: m.y }; }
    }
    assert.ok(moved > 50 && worst < 4 && near > 0.35, `siemen ${s}: matka ${moved.toFixed(0)}, paikallaan ${worst} s, lähin ${near.toFixed(2)}`);
  }
});

test('lyhyt tauko ei kutsu huoltomiestä', () => {
  const j = new Janitor(); for (let k = 0; k < 15; k++) j.update(DT, true, area, []); j.update(DT, false, area, []); assert.equal(j.man, null);
});

test('kaatumistapoja on useita ja osa näkee lintuja', () => {
  const ways = [0, 0, 0]; let birds = 0, n = 0;
  for (let s = 1; s <= 1500; s++) {
    const w = createWorld(); newGame(w, true); w.seed = s * 104729; w.draw = null; w.ai = false;
    const [p, o] = [w.players[1], w.players[7]];
    Object.assign(p, { x: 0, y: 0 }); Object.assign(o, { x: 0.9, y: 0, facing: Math.PI / 2 }); w.ball.owner = 7;
    startTackle(w, p, 'shoulder');
    for (let k = 0; k < 20; k++) step(w, { x: 0, y: 0, sprint: false });
    for (const q of [p, o]) if (q.down > 0) { n++; ways[q.fell % 3]++; if (q.fell % 5 < 2) birds++; }
  }
  assert.ok(n > 150, `kaatumisia ${n}`);
  for (const k of ways) assert.ok(k / n > 0.2 && k / n < 0.47, `${ways}`);
  assert.ok(birds / n > 0.25 && birds / n < 0.55, `linnut ${birds}/${n}`);
});
