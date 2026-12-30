import test from 'node:test';
import assert from 'node:assert/strict';
import { MATCH, SHOOTOUT, createWorld, defaultRules, newGame, nextPeriod, shootoutWinner, step, type Input, type Team, type World } from '../src/sim.ts';
import { createDuel, readyDuel, stepDuel, turnWorld } from '../src/duel.ts';
import { cleanOptions, type Options } from '../src/room.ts';
import { cleanStore } from '../src/store.ts';
import { cleanSeason, createSeason, inPlay, lastGame, myGame, recordGame } from '../src/season.ts';
import { HOME_KIT } from '../src/teams.ts';

const BASE: Options = { level: 'normal', minutes: 1, slow: 0, fast: true, foul: 'low', strict: 'low', extra: true };
const idle: Input = { x: 0, y: 0, sprint: false };
/** Jatkoaika juuri päättymässä tasan. */
function late(seed: number, options: Parameters<typeof newGame>[2] = {}, auto = true) {
  const w = createWorld(); w.autopilot = auto; newGame(w, true, { rules: defaultRules(1), knockout: true, ...options }); w.seed = seed * 7919;
  w.period = MATCH.periods + 1; w.clock = 0.01; w.draw = null; return w;
}
const goals = (w: World, t: Team) => w.shootout!.kicks[t].filter(Boolean).length;

test('paras viidestä päättyy heti ratkettuaan, sitten pari kerrallaan', () => {
  const k = (home: string, away: string) => shootoutWinner({ home: [...home].map((c) => c === 'x'), away: [...away].map((c) => c === 'x') });
  assert.equal(k('', ''), null); assert.equal(k('xxx', '--'), null); assert.equal(k('xxx', '---'), 'home'); assert.equal(k('---', 'xx'), null); assert.equal(k('----', 'xx'), 'away');
  assert.equal(k('x-x--', 'xx---'), null); assert.equal(k('x-x--x', 'xx---'), null); assert.equal(k('x-x--x', 'xx----'), 'home'); assert.equal(k('x-x--x', 'xx---x'), null); assert.equal(k('-----', '----x'), 'away');
});

test('jatkoaika kestää minuutin ja tasatilanteesta mennään rankkareihin, jotka ratkaisevat aina', () => {
  let long = 0, first = { home: 0, away: 0 };
  for (let s = 1; s <= 30; s++) {
    const w = late(s); let turn: Team | null = null; const order: Team[] = [], shooters: Record<Team, number[]> = { home: [], away: [] }; let solo: World['solo'] = null;
    for (let k = 0; k < 60 * 60 * 15 && !w.over; k++) { step(w, idle); if (w.solo && w.solo !== solo) { solo = w.solo; assert.equal(solo.stage, 'ready'); order.push(solo.team); shooters[solo.team].push(w.players[solo.slot].number); turn ??= solo.team; } }
    assert.ok(w.over, `siemen ${s}`); assert.ok(w.shootout); first[turn!]++;
    order.forEach((t, i) => assert.ok(i === 0 || t !== order[i - 1], 'vuorotellen'));
    for (const t of ['home', 'away'] as Team[]) { const list = shooters[t]; assert.equal(new Set(list.slice(0, 10)).size, Math.min(10, list.length), 'jokainen vetää kerran ennen toista kierrosta'); if (list.length > 10) assert.equal(list[10], list[0]); }
    const win = w.shootout!.winner!; assert.equal(win, goals(w, 'home') > goals(w, 'away') ? 'home' : 'away'); assert.deepEqual([w.score[win], w.score.home + w.score.away], [1, 1]);
    assert.ok(Object.values(w.stats).every((t) => Object.values(t).every((q) => q.goals === 0)), 'rankkarit eivät kerrytä tilastoja');
    if (w.shootout!.kicks.home.length > SHOOTOUT.best) long++;
    const all = [...w.players, ...w.bench.home, ...w.bench.away]; assert.equal(new Set(all.map((p) => `${'team' in p ? p.team : w.bench.home.includes(p) ? 'home' : 'away'}${p.number}`)).size, 22);
  }
  console.log('jatkokierroksille', long, '/ 30, aloittaja', first); assert.ok(first.home > 5 && first.away > 5);
});

test('kierros alkaa alusta kymmenen laukojan jälkeen', () => {
  const w = late(3); for (let k = 0; k < 6000 && !w.shootout; k++) step(w, idle);
  const { order, kicks } = w.shootout!; assert.equal(new Set(order.home).size, 10); const seen: number[] = [];
  for (const t of ['home', 'away'] as Team[]) kicks[t].push(...Array.from({ length: 9 }, () => false)); // yhdeksän paria ilman maalia
  let solo: World['solo'] = null; for (let k = 0; k < 60 * 90 && seen.length < 3 && !w.over; k++) { step(w, idle); if (w.solo !== solo) { solo = w.solo; if (solo?.team === 'home') seen.push(w.players[solo.slot].number); } if (w.solo?.end === 'goal') { w.solo.end = 'miss'; } for (const t of ['home', 'away'] as Team[]) kicks[t].fill(false); }
  assert.ok(seen.length >= 2); assert.equal(seen[0], order.home[9]); assert.equal(seen[1], order.home[0]);
});

test('jatkoajan kesto on yksi minuutti otteluajan pituudesta riippumatta', () => {
  for (const minutes of [1, 5]) { const w = late(2, { rules: defaultRules(minutes) }); w.period = MATCH.periods; w.breakTime = 1; nextPeriod(w); w.draw = null; let played = 0;
    assert.equal(w.clock, 60); for (let k = 0; k < 60 * 60 * 6 && !w.breakTime && !w.over; k++) { const c = w.clock; step(w, idle); if (w.clock < c) played++; } if (!w.over) assert.ok(Math.abs(played / 60 - 60) < 1, `${played / 60}`); }
});

test('kahden pelaajan rankkarit: kumpikin ohjaa vain omaansa, käännetty tilanne täsmää, valinta pois jää tasan', () => {
  const w = late(4, { guest: { autoLines: true } }, false); for (let k = 0; k < 3000 && !w.shootout; k++) { step(w, idle, idle); if (w.breakTime > 0) nextPeriod(w); }
  assert.ok(w.shootout); const seen = new Set<Team>();
  for (let k = 0; k < 60 * 120 && seen.size < 2; k++) {
    const s = w.solo!, other = s.team === 'home' ? [idle, { ...idle, y: 1 }] : [{ ...idle, y: -1 }, idle], own = s.team === 'home' ? [{ ...idle, y: -1 }, idle] : [idle, { ...idle, y: 1 }];
    if (s.stage === 'ready' && !seen.has(s.team)) { for (let j = 0; j < 150; j++) step(w, other[0], other[1]); assert.equal(w.solo!.stage, 'ready', 'odottaa ihmistä'); step(w, own[0], own[1]); assert.equal(w.solo!.stage, 'live'); seen.add(s.team);
      const t = turnWorld(w); assert.equal(t.shootout!.turn, s.team === 'home' ? 'away' : 'home'); assert.deepEqual(t.shootout!.kicks.home, w.shootout!.kicks.away); assert.equal(t.players[t.solo!.slot].number, w.players[s.slot].number); }
    else step(w, own[0], own[1]);
  }
  assert.equal(seen.size, 2);
  const side = (name: string) => ({ name, kit: { ...HOME_KIT }, numbers: Array.from({ length: 11 }, (_, i) => i + 1), autoLines: true });
  for (const extra of [true, false]) { const d = createDuel(side('A'), side('B'), { rules: defaultRules(1), extra }, 5); d.world.draw = null; d.world.period = MATCH.periods; d.world.clock = 0.01; for (let k = 0; k < 1200 && !d.world.over && !d.world.breakTime; k++) stepDuel(d, { home: idle, away: idle }); assert.equal(d.world.over, !extra);
    if (extra) { for (let k = 0; k < 200; k++) stepDuel(d, { home: idle, away: idle }); readyDuel(d, 'home'); readyDuel(d, 'away'); stepDuel(d, { home: idle, away: idle }); assert.equal(d.world.period, MATCH.periods + 1); } }
  assert.equal(cleanOptions({}, BASE).extra, true); assert.equal(cleanOptions({ extra: false }, BASE).extra, false); assert.equal(cleanStore({}).duoExtra, true); assert.equal(cleanStore({ duoExtra: false }).duoExtra, false);
});

test('turnauksen tulos rankkareilla: voittaja jatkaa eikä ratkaisumaalilla ole tekijää', () => {
  let s = createSeason('pikacup', 'normal', 2, 7); recordGame(s, 3, 2, true, undefined, true); const f = lastGame(s)!;
  assert.equal(f.pens, true); assert.equal(inPlay(f, 0), 2); s = cleanSeason(JSON.parse(JSON.stringify(s)))!; assert.equal(lastGame(s)!.pens, true); assert.ok(myGame(s));
});
