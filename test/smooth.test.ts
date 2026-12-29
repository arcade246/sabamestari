import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, LEVELS, createWorld, defaultRules, newGame, step, type Level } from '../src/sim.ts';
import { BenchView } from '../src/bench.ts';
import { Smooth } from '../src/smooth.ts';

const input = (k: number) => ({ x: Math.sin(k / 50) > 0 ? 1 : -1, y: Math.cos(k / 70) > 0 ? 1 : -1, sprint: k % 300 < 100, passLow: k % 90 < 6, shoot: k % 170 < 20 });
/** Pelaa kuvina kuten selain. Palauttaa toistuneiden kuvien osuuden ja liikkeen epätasaisuuden (peräkkäisten kuvien matkojen ero / keskimatka). */
function play(level: Level, hz: number, on: boolean) {
  const w = createWorld(), bench = new BenchView(), smooth = new Smooth(); w.seed = 4242; newGame(w, true, { level, rules: defaultRules(2) }); w.draw = null;
  let acc = 0, k = 0, n = 0, still = 0, diff = 0, sum = 0; let last: { x: number; y: number }[] = [], was: number[] = [];
  for (let f = 0; f < hz * 40; f++) {
    acc += LEVELS[level].speed / hz;
    while (acc >= DT) { acc -= DT; smooth.reset(); if (on) smooth.keep(w, bench); step(w, input(k++)); bench.update(w); }
    const s = smooth.scene(w, bench, acc / DT), at = s.w.players.map((p) => ({ x: p.x, y: p.y }));
    const d = at.map((p, i) => (last[i] ? Math.hypot(p.x - last[i].x, p.y - last[i].y) : 0));
    d.forEach((v, i) => { const q = w.players[i]; if (Math.hypot(q.vx, q.vy) < 2 || v > 1 || !was.length || was[i] > 1) return; n++; if (v < 1e-9) still++; diff += Math.abs(v - was[i]); sum += v; });
    last = at; was = d;
  }
  return { still: still / n, rough: diff / sum, w };
}

test('liike on tasaista kaikilla nopeuksilla ja näytöillä, eikä piirtäminen muuta peliä', () => {
  for (const level of ['easy', 'normal', 'hard'] as const) for (const hz of [60, 144]) {
    const old = play(level, hz, false), now = play(level, hz, true);
    console.log('tasaisuus', level, hz, 'toistuvia kuvia', old.still.toFixed(3), '->', now.still.toFixed(3), 'epätasaisuus', old.rough.toFixed(3), '->', now.rough.toFixed(3));
    assert.ok(now.still < 0.005); assert.ok(now.rough < 0.12, `${level} ${hz} ${now.rough}`); assert.deepEqual(now.w, old.w);
  }
});

test('siirto uuteen paikkaan ei liu\'u, ja nollauksen jälkeen näkyy tilanne sellaisenaan', () => {
  const w = createWorld(), bench = new BenchView(), s = new Smooth(); newGame(w, true); w.ball.x = 0; s.keep(w, bench);
  w.players[0].x += 5; w.players[1].x += 0.2; w.ball.x = 0.4;
  const v = s.scene(w, bench, 0.5).w; assert.equal(v.players[0].x, w.players[0].x); assert.ok(Math.abs(v.players[1].x - (w.players[1].x - 0.1)) < 1e-9); assert.ok(Math.abs(v.ball.x - 0.2) < 1e-9);
  w.players[2].number = 77; w.players[2].x += 0.5; assert.equal(s.scene(w, bench, 0.5).w.players[2].x, w.players[2].x, 'vaihdettu pelaaja ei liu\'u toisen paikalta');
  s.reset(); assert.equal(s.scene(w, bench, 0.5).w, w);
});
