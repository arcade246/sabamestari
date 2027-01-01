import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, createWorld, defaultRules, drawTarget, keeperHolds, newGame, nextPlayer, passPreview, startRestart, step, type Input, type Team, type World } from '../src/sim.ts';
import { createDuel, doneWatching, leaveDuel, pauseDuel, readyDuel, resumeDuel, returnDuel, stepDuel, turnWorld, turned, type Side } from '../src/duel.ts';
import { HOME_KIT, clash } from '../src/teams.ts';

const idle: Input = { x: 0, y: 0, sprint: false }, TEAMS: Team[] = ['home', 'away'];
const side = (name: string, from: number): Side => ({ name, kit: { ...HOME_KIT }, numbers: Array.from({ length: 11 }, (_, i) => from + i), autoLines: true });
const duel = (seed = 5, setup = {}) => createDuel(side('Koti', 1), side('Vieras', 41), { rules: defaultRules(1), ...setup }, seed * 7919);
/** Kaksinpeli ilman aloitusta, pallo vapaana keskellä. */
function open(seed = 5) { const w = createWorld(); w.seed = seed * 7919; newGame(w, true, { guest: { autoLines: true } }); w.draw = null; return w; }
const run = (w: World, home: Input, away: Input, n: number) => { for (let k = 0; k < n; k++) step(w, home, away); };
const pad = (w: World, t: Team) => (t === 'home' ? w : w.guest!);
const both = (t: Team, i: Input): [Input, Input] => (t === 'home' ? [i, idle] : [idle, turned(i)]);
/** Anna pallo joukkueen t sentterille. Paikka on pelaajan omassa suunnassa (hyökkäys ylös). */
function give(w: World, t: Team, x: number, y: number) {
  const s = t === 'home' ? 1 : -1, i = t === 'home' ? 1 : 7, p = w.players[i];
  Object.assign(p, { x: x * s, y: y * s, vx: 0, vy: 0, facing: (-s * Math.PI) / 2 }); Object.assign(w.ball, { x: x * s, y: (y - 0.7) * s, z: 0, vx: 0, vy: 0, vz: 0, owner: i, kind: 'loose', last: t });
  pad(w, t).controlled = i;
  return p;
}

test('kumpikin ohjaa omaa pelaajaansa omilla näppäimillään', () => {
  const w = open(); w.ball.y = 5; w.ball.x = 8;
  const a = w.players[w.controlled], b = w.players[w.guest!.controlled]; assert.equal(a.team, 'home'); assert.equal(b.team, 'away');
  const ax = a.x, bx = b.x; run(w, { ...idle, x: -1 }, { ...idle, x: 1 }, 20);
  assert.ok(a.x < ax - 0.5 && b.x > bx + 0.5);
});

for (const t of TEAMS) test(`${t}: syöttö, veto, harhautus, riisto ja vaihto toimivat`, () => {
  const s = t === 'home' ? 1 : -1;
  { const w = open(), p = give(w, t, 0, 4); run(w, ...both(t, idle), 5);
    run(w, ...both(t, { ...idle, x: -1, y: -1, passLow: true }), 4); run(w, ...both(t, { ...idle, x: -1, y: -1 }), 1);
    assert.equal(w.ball.kind, 'pass'); assert.equal(w.ball.last, t); assert.ok(w.ball.crisp > 0, 'ihmisen terävä syöttö'); assert.equal(pad(w, t).controlled, w.passTarget); assert.ok(w.players[w.passTarget!].x * s < p.x * s); }
  { const w = open(); give(w, t, 0, -8); run(w, ...both(t, { ...idle, shoot: true }), 25); run(w, ...both(t, idle), 1);
    assert.equal(w.ball.kind, 'shot'); assert.equal(w.shots[t], 1); assert.ok(w.ball.vy * s < -5, 'kohti vastustajan maalia'); }
  { const w = open(), p = give(w, t, 0, 4); run(w, ...both(t, { ...idle, deke: true }), 3); run(w, ...both(t, idle), 1); assert.equal(p.deke?.type, 'spin'); }
  { let won = 0; for (let k = 1; k <= 40; k++) { const w = open(k), foe: Team = t === 'home' ? 'away' : 'home', o = give(w, foe, 0, -2), me = w.players[t === 'home' ? 1 : 7];
      Object.assign(me, { x: o.x + 0.3, y: o.y + (foe === 'home' ? -1.5 : 1.5) }); pad(w, t).controlled = w.players.indexOf(me); run(w, idle, idle, 1);
      run(w, ...both(t, { ...idle, deke: true }), 1); if (w.event?.type === 'steal' && w.event.team === t) won++; } assert.ok(won > 25, `riistoja ${won}/40`); }
  { const w = open(), p = give(w, t, 0, 4); assert.equal(w.ball.owner, w.players.indexOf(p)); run(w, ...both(t, { ...idle, change: true }), 1); assert.ok(w.players.some((q) => q.team === t && q.changing)); assert.ok(w.players.every((q) => q.team === t || !q.changing)); }
});

test('aloitus: molemmat valitsevat suunnan ja nopeampi voittaa, tekoäly ei paina', () => {
  for (const t of TEAMS) {
    const w = createWorld(); newGame(w, true, { guest: { autoLines: true } }); run(w, idle, idle, 30);
    run(w, ...both(t, { ...idle, x: 1 }), 1); run(w, idle, idle, 200); assert.equal(w.draw?.stage, 'live', 'odottaa ihmistä');
    const target = drawTarget(w, t)!; assert.ok(w.players[target].team === t && w.players[target].x * (t === 'home' ? 1 : -1) > 3);
    run(w, ...both(t, { ...idle, passLow: true }), 1); assert.equal(w.draw, null); assert.deepEqual([w.event!.type, w.event!.team], ['draw', t]); assert.equal(w.passTarget, target);
  }
});

test('vapari ja maalivahti: vieraskin lyö, syöttää suoraan vetoon ja avaa maalivahdilla', () => {
  for (const t of TEAMS) {
    const s = t === 'home' ? 1 : -1, w = open(3); startRestart(w, t, -4.6 * s, -8 * s, null, 'free'); let k = 0; while (w.restart?.stage !== 'ready' && k++ < 700) step(w, idle, idle);
    assert.equal(pad(w, t).controlled, w.restart!.taker); run(w, idle, idle, 60); assert.ok(w.restart, 'tekoäly ei lyö ihmisen puolesta');
    run(w, ...both(t, { ...idle, x: 1, y: 1 }), 4); run(w, ...both(t, { ...idle, x: 1, y: 1, passLow: true }), 5); run(w, ...both(t, idle), 3); run(w, ...both(t, { ...idle, shoot: true }), 6); run(w, idle, idle, 30);
    assert.equal(w.shots[t], 1, `${t} suora veto`);
    const g = open(), i = t === 'home' ? 5 : 11; g.ball.owner = i; g.ball.last = t; g.players[i].hold = 1; assert.ok(keeperHolds(g, t));
    run(g, ...both(t, { ...idle, x: 1, y: -1, passLow: true }), 2); run(g, ...both(t, idle), 45); assert.notEqual(g.ball.owner, i); if (g.passTarget !== null) assert.equal(pad(g, t).controlled, g.passTarget);
  }
});

test('tasapuoliset säännöt: vaikeustaso muuttaa vain nopeutta, puolet ovat samanarvoiset', () => {
  // Kaksi samanlaista pelaajabottia: hakee pallon, juoksee maalia kohti, syöttää ja laukoo
  const bot = (w: World, t: Team, k: number, lag = [0, 0]): Input => {
    const v = t === 'home' ? w : turnWorld(w), me = v.players[v.controlled], b = v.ball, own = b.owner === v.controlled, kk = (k + (t === 'home' ? lag[0] : lag[1])) % 90;
    if (v.draw) return { ...idle, passLow: v.draw.stage === 'live' };
    if (v.restart) return { ...idle, y: -1, passLow: v.restart.team === 'home' && kk % 30 < 5 };
    if (own) return { ...idle, x: Math.sign(-me.x) * (Math.abs(me.x) > 3 ? 1 : 0), y: -1, shoot: me.y < -8 && kk % 30 < 18, passLow: me.y > -8 && kk < 5 };
    const dx = b.x - me.x, dy = b.y - me.y, l = Math.hypot(dx, dy) || 1; return { x: dx / l, y: dy / l, sprint: l > 5, deke: l < 1.8 && kk % 20 < 2 };
  };
  const sum = { home: 0, away: 0 }, shots = { home: 0, away: 0 }, hold = { home: 0, away: 0 };
  for (let s = 1; s <= 8; s++) {
    const d = duel(s, { slow: 0 }), w = d.world, lag = s % 2 ? [0, 17] : [17, 0]; let k = 0; // ajoitusetu vuorotellen kummallekin
    while (!w.over && k++ < 40000) { if (w.breakTime > 0) for (const t of TEAMS) readyDuel(d, t); stepDuel(d, { home: bot(w, 'home', k, lag), away: turned(bot(w, 'away', k, lag)) }); if (w.ball.owner !== null) hold[w.players[w.ball.owner].team]++; }
    assert.ok(w.over, 'ottelu päättyy'); for (const t of TEAMS) { sum[t] += w.score[t]; shots[t] += w.shots[t]; }
    for (const p of w.players) assert.ok(Number.isFinite(p.x + p.y));
  }
  console.log('kaksinpeli', JSON.stringify({ sum, shots, hold }));
  const even = (a: number, b: number, lim: number) => Math.abs(a - b) / (a + b) < lim;
  assert.ok(even(hold.home, hold.away, 0.08)); assert.ok(even(shots.home, shots.away, 0.3)); // 8 ottelussa sattuma heiluttaa vetoja noin 20 %, 72 ottelussa ero oli 2 %
  for (const level of ['easy', 'hard'] as const) { const a = duel(4, { level }).world, b = duel(4, { level: 'normal' }).world; a.draw = b.draw = null; for (const w of [a, b]) run(w, { ...idle, y: -1 }, { ...idle, y: 1 }, 400); assert.deepEqual(a.players, b.players); assert.equal(a.seed, b.seed); }
});

test('käännetty näkymä: vieras on alhaalla ja hyökkää ylös, kaksi käännöstä palauttaa tilanteen', () => {
  const same = (a: unknown, b: unknown, path = ''): void => {
    if (typeof a === 'number' && typeof b === 'number') { const d = Math.abs(a - b); assert.ok(d < 1e-9 || (/facing|dir/.test(path) && Math.abs(d - 2 * Math.PI) < 1e-9), `${path} ${a} ${b}`); return; }
    if (a && typeof a === 'object') { assert.deepEqual(Object.keys(a).sort(), Object.keys(b as object).sort(), path); for (const k of Object.keys(a)) same((a as never)[k], (b as never)[k], `${path}.${k}`); return; }
    assert.equal(a, b, path);
  };
  const d = duel(7), w = d.world; let seen = 0;
  for (let k = 0; k < 9000; k++) {
    const i = (n: number): Input => ({ x: Math.sin(k / 40 + n) > 0 ? 1 : -1, y: Math.cos(k / 55 + n) > 0 ? 1 : -1, sprint: k % 200 < 80, passLow: k % 70 < 6, shoot: (k + 30) % 110 < 20, deke: (k + n * 9) % 90 < 3 });
    stepDuel(d, { home: i(0), away: i(2) }); for (const t of TEAMS) { doneWatching(d, t, true); readyDuel(d, t); }
    if (k % 37) continue;
    const v = turnWorld(w); same(turnWorld(v), w); seen++;
    assert.equal(v.players[v.controlled].team, 'home'); assert.equal(v.players[v.controlled].number, w.players[w.guest!.controlled].number);
    assert.ok(v.players[5].homeY > 15 && v.players[5].role === 'G'); assert.deepEqual([v.score.home, v.score.away], [w.score.away, w.score.home]);
    const n = nextPlayer(v), real = nextPlayer(w, w.players[w.guest!.controlled]); assert.equal(n, real === null ? null : real - 6);
    const a = passPreview(v, { x: 0, y: -1 }), b = passPreview(w, { x: 0, y: 1 }, 'away'); assert.equal(a?.target ?? null, b?.target == null ? null : b.target - 6);
  }
  assert.ok(seen > 200);
});

test('tauko, yhteyden katkeaminen, erätauko ja hidastus koskevat molempia', () => {
  const d = duel(), w = d.world, go = (n: number) => { for (let k = 0; k < n; k++) stepDuel(d, { home: idle, away: idle }); };
  go(5); pauseDuel(d, 'away'); let t = w.time; go(50); assert.equal(w.time, t); resumeDuel(d); go(5); assert.ok(w.time > t);
  leaveDuel(d, 'home'); t = w.time; go(50); resumeDuel(d); go(50); assert.equal(w.time, t, 'ei jatku ilman toista'); returnDuel(d, 'home'); go(5); assert.equal(w.time, t); assert.equal(d.paused, 'home'); resumeDuel(d); go(5); assert.ok(w.time > t);
  w.draw = null; w.clock = 0.001; go(3); assert.ok(w.breakTime > 0); go(600); assert.equal(w.period, 1); readyDuel(d, 'home'); go(5); assert.equal(w.period, 1); readyDuel(d, 'away'); assert.equal(w.period, 2);
  // Maali: hidastus odottaa molempia
  w.draw = null; w.goalTimer = 0; Object.assign(w.ball, { owner: null, x: 0, y: -16.3, vx: 0, vy: -20, z: 0.3, vz: 0, kind: 'shot', last: 'home' }); w.players[11].x = 5; w.players[11].noTouch = 2; go(5); assert.equal(w.event?.type, 'goal');
  go(Math.ceil(9 / DT)); assert.ok(d.watching.home && d.watching.away); assert.equal(w.draw?.stage, 'setup'); doneWatching(d, 'home', true); go(60); assert.equal(w.draw?.stage, 'setup', 'toinen katsoo vielä'); doneWatching(d, 'away', false); go(5); assert.equal(w.draw?.stage, 'wait');
  assert.ok(!clash(d.kits.home, d.kits.away), 'samanlaiset asut erottuvat');
  w.over = true; const score = w.score.home; assert.ok(score > 0); readyDuel(d, 'home'); assert.ok(w.over); readyDuel(d, 'away'); assert.ok(!w.over && w.score.home === 0 && w.guest !== null);
});

test('taktiikat: kumpikin pelaa omallaan, vaihto tulee voimaan vasta erän alussa ja uusinta käyttää viimeisintä', () => {
  const plan = (t: Team, d: ReturnType<typeof duel>) => { const p = d.world.plan[t]; return p && `${p.attack}+${p.defence}`; };
  const off = duel(); assert.deepEqual([off.world.plan.home, off.world.plan.away], [null, null], 'ilman valintaa ei kuvioita');
  const d = createDuel({ ...side('Koti', 1), plan: { attack: 'wide', defence: '122' } }, { ...side('Vieras', 41), plan: { attack: 'direct', defence: '221' } }, { rules: defaultRules(1) }, 99);
  assert.deepEqual([plan('home', d), plan('away', d)], ['wide+122', 'direct+221']);
  const seen = turnWorld(d.world).plan; assert.equal(seen.home!.attack, 'direct', 'vieras näkee omansa kotina');
  d.sides.away.plan = { attack: 'overload', defence: '212' }; for (let k = 0; k < 60; k++) stepDuel(d, { home: idle, away: idle });
  assert.equal(plan('away', d), 'direct+221', 'ei vaihdu kesken erän');
  d.world.draw = null; d.world.breakTime = 2; readyDuel(d, 'home'); assert.equal(plan('away', d), 'direct+221'); readyDuel(d, 'away');
  assert.deepEqual([d.world.period, plan('home', d), plan('away', d)], [2, 'wide+122', 'overload+212']);
  d.sides.home.plan = null; d.world.breakTime = 2; readyDuel(d, 'home'); readyDuel(d, 'away'); assert.deepEqual([d.world.period, plan('home', d)], [3, null], 'tauolla pois kuvioista');
  d.world.over = true; d.sides.home.plan = { attack: 'rotate', defence: '221' }; readyDuel(d, 'home'); readyDuel(d, 'away');
  assert.deepEqual([d.world.over, plan('home', d), plan('away', d)], [false, 'rotate+221', 'overload+212']);
});
