import test from 'node:test';
import assert from 'node:assert/strict';
import { GOAL } from '../src/config.ts';
import { DT, GAB, STAR, createWorld, newGame, nextPeriod, step, type Input, type Level, type World } from '../src/sim.ts';
import { turnWorld } from '../src/duel.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
function scene(seed = 1, level: Level = 'normal'): World {
  const w = createWorld(); w.draw = null; w.level = level; w.seed = seed * 104729; w.controlled = 1;
  w.players.forEach((p, i) => { p.ai.think = 99; if (p.role !== 'G') Object.assign(p, { x: i < 6 ? -9 : 9, y: (i % 6) * 2 - 4 }); });
  return w;
}
const S = { ...idle, deke: true };

test('S vaihtaa pelaajaa vain, kun ohjattava ei ole lähin eikä blokkaamassa', () => {
  const go = (me: [number, number], mate: [number, number], set: (w: World) => void = () => {}) => {
    const w = scene(); Object.assign(w.players[1], { x: me[0], y: me[1] }); Object.assign(w.players[0], { x: mate[0], y: mate[1] });
    Object.assign(w.players[7], { x: 0, y: 0, facing: Math.PI / 2 }); Object.assign(w.ball, { x: 0, y: 1, owner: 7, last: 'away' }); w.switched = w.time; set(w);
    step(w, S); return w;
  };
  assert.equal(go([8, -8], [2, 4]).controlled, 0, 'kaukana: lähempi mukaan');
  assert.equal(go([1, 2.2], [0.5, 2]).controlled, 1, 'lähellä: riisto'); assert.ok(go([1, 2.2], [0.5, 2]).players[1].pokeWait > 0);
  assert.equal(go([0.3, 7], [3, 2]).controlled, 1, 'vetolinjalla: blokki säilyy');
  assert.equal(go([5, 2], [-8, 9]).controlled, 1, 'ohjattava on lähin');
  assert.equal(go([8, -8], [2, 4], (w) => { w.ball.owner = 0; w.ball.last = 'home'; }).controlled, 1, 'oma pallo: S ei vaihda');
  const w = go([8, -8], [2, 4]); for (let k = 0; k < 20; k++) step(w, S); assert.equal(w.controlled, 0); assert.equal(w.players[0].block, null, 'pohjaan jäänyt S ei polvistu');
});

/** Pallollinen maalin takana. taps = W:n painallusten alut askelina. */
function behind(seed: number, taps: number[], x = 1.5, star = 0, y = -(GOAL.line + 1.6)) {
  const w = scene(seed); Object.assign(w.players[1], { x, y, facing: Math.PI, star }); Object.assign(w.ball, { x, y, owner: 1, last: 'home' });
  let tried = false;
  for (let k = 0; k < 150; k++) { step(w, { ...idle, shoot: taps.some((t) => k >= t && k < t + 4) }); tried ||= w.players[1].hook !== null; if (w.goalTimer > 0) break; }
  return { w, tried };
}
test('ilmaveivi: vain kahdella nopealla painalluksella maalin takana', (t) => {
  assert.equal(behind(1, [0, 10]).tried, true); assert.equal(behind(1, [0]).tried, false); assert.equal(behind(1, [0]).w.shots.home, 1, 'yksi painallus on tavallinen veto');
  assert.equal(behind(1, [0, 60]).tried, false); assert.equal(behind(1, [0, 10], 0, 0, -12).tried, false, 'maalin edessä ei');
  const rate = (star: number) => { let goal = 0, save = 0, hook = 0; const N = 500; for (let s = 1; s <= N; s++) { const { w } = behind(s, [0, 10], s % 2 ? 1.5 : -1, star); if (w.score.home) { goal++; if (w.goal?.hook) hook++; } else if (w.onGoal.home) save++; } return { goal: goal / N, save: save / N, lost: 1 - (goal + save) / N, hook: hook / Math.max(1, goal) }; };
  const plain = rate(0), star = rate(10); t.diagnostic(JSON.stringify({ plain, star }));
  assert.ok(plain.goal > 0.2 && plain.goal < 0.45 && plain.save > 0.2 && plain.lost > 0.2 && plain.hook > 0.95); assert.ok(star.goal > plain.goal + 0.08);
});

test('tähtipelaaja: tekijä ja syöttäjä saavat 15 s tehot, tietokone ei, eikä aika kulu katkolla', () => {
  const score = (team: 'home' | 'away') => {
    const w = scene(3, 'hard'), i = team === 'home' ? 1 : 7, m = team === 'home' ? -1 : 1, mate = w.players[i - 1]; for (const p of w.players) p.energy = 0.4;
    w.chain[team] = [mate.number, w.players[i].number]; w.touched[team] = i; Object.assign(w.ball, { x: 0, y: m * (GOAL.line - 0.2), vy: m * 20, z: 0.3, owner: null, kind: 'shot', last: team, shot: { team, number: w.players[i].number, counted: false, ease: 0 } });
    for (const p of w.players) if (p.role === 'G') p.noTouch = 1;
    step(w, idle); assert.equal(w.score[team], 1); return { w, i, mate: w.players[i - 1] };
  };
  const { w, i, mate } = score('home');
  assert.deepEqual([w.players[i].star, mate.star, w.players[i].energy > 0.99, w.players[3].star], [STAR.time, STAR.time, true, 0]);
  const foe = score('away'); assert.equal(foe.w.players[foe.i].star, 0);
  while (w.goalTimer > 0 || w.draw) { step(w, { ...idle, passLow: w.draw?.stage === 'live' }); if (w.goalTimer > 0) assert.equal(w.players[i].star, STAR.time); }
  assert.ok(w.players[i].star > STAR.time - 0.1, 'aloituksen aikana aika seisoo');
  let live = 0; const n = w.players[i].number, find = () => w.players.find((p) => p.team === 'home' && p.number === n);
  while ((find()?.star ?? 0) > 0 && live < 40) { const on = !w.restart && w.goalTimer <= 0 && !w.draw; step(w, idle); if (on) live += DT; }
  assert.ok(Math.abs(live - STAR.time) < 1, `${live}`);
});

test('tähden veto on tarkempi ja useammin liekeissä', () => {
  const shots = (star: number, y: number) => { let fire = 0, on = 0; for (let s = 1; s <= 300; s++) { const w = scene(s, 'hard'); Object.assign(w.players[1], { x: 2, y, facing: -Math.PI / 2, star, vy: -5 }); Object.assign(w.ball, { x: 2, y: y - 1, owner: 1, last: 'home' }); w.shotSpeed = 1.4; w.players[11].noTouch = 9;
    for (let k = 0; k < 90 && w.goalTimer <= 0; k++) { step(w, { ...idle, y: -1, shoot: k < 30 }); if (w.ball.kind === 'shot' && w.ball.fire && k > 28 && k < 34) { fire++; k = Math.max(k, 34); } } if (w.score.home) on++; } return { fire: fire / 300, on: on / 300 }; };
  const near = [shots(0, -6), shots(20, -6)], own = [shots(0, 5), shots(20, 5)]; console.log('vedot', JSON.stringify({ near, own }));
  assert.ok(near[1].fire > near[0].fire + 0.4); assert.ok(own[1].on > own[0].on + 0.1, 'omalta alueelta tarkempi');
});

test('suunsoitto: kerran tai kaksi ottelussa, noin puolet johtaa jäähyyn, ja peli jatkuu', () => {
  const per: number[] = []; let argue = 0, mouth = 0, fouls = 0, both = 0;
  for (let s = 1; s <= 24; s++) {
    const w = createWorld(); w.autopilot = true; w.seed = s * 7919 * 1301; newGame(w, true, { rules: { minutes: 1, draw: 0.2, penalty: 20, final: 15, foul: 1.7 } });
    let n = 0, seen = -1, hold = 0;
    for (let k = 0; k < 25000 && !w.over; k++) {
      step(w, idle); if (w.breakTime > 0.1) nextPeriod(w);
      hold = w.restart ? hold + DT : 0; assert.ok(hold < 25, 'vapari jäi jumiin');
      const e = w.event; if (!e || e.time === seen) continue; seen = e.time;
      if (e.type === 'argue') { n++; const g = w.gab.now!; assert.equal(turnWorld(w).gab.now!.slot, (g.slot + 6) % 12); }
      if (e.type === 'mouth') { mouth++; assert.ok(w.penalties.some((q) => w.players[q.slot].number === e.who)); }
      if (['foul', 'penalty'].includes(e.type)) fouls++;
    }
    argue += n; per.push(n); if (n) both++;
  }
  console.log('suunsoitot otteluittain', per.join(' '), { argue, mouth, fouls });
  assert.ok(per.every((n) => n <= 2)); assert.ok(both >= 17, `${both}/24`); assert.ok(mouth / argue > 0.25 && mouth / argue < 0.75); assert.equal(GAB.penalty, 0.5);
});
