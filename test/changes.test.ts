import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, createWorld, faceoff, misfit, nextPeriod, startRestart, step, type Input, type Team, type World } from '../src/sim.ts';
import { GOAL } from '../src/config.ts';
const GOAL_LINE = GOAL.line;

const idle: Input = { x: 0, y: 0, sprint: false };
const line = (w: World, t: Team = 'home') => w.players.filter((p) => p.team === t && p.role !== 'G');
const going = (w: World, t: Team = 'home') => line(w, t).map((p, i) => (p.changing ? i : -1)).filter((i) => i >= 0);
/** Kotijoukkueella pallo pelaajalla `owner` korkeudella y. */
function own(owner: number | null, y: number, energy: number[], auto = true) {
  const w = createWorld(); w.draw = null; w.autoLines = auto; w.seed = 77;
  line(w).forEach((p, i) => { p.energy = energy[i]; });
  for (const p of line(w, 'away')) { p.x = 9; p.y = p.y > 0 ? 18 : -18; p.noTouch = 99; }
  if (owner !== null) { Object.assign(w.players[owner], { x: 3, y }); Object.assign(w.ball, { owner, x: 3, y, last: w.players[owner].team }); w.controlled = owner < 6 ? owner : 1; }
  return w;
}

test('hyökkäysalueella vaihtuu yksi puolustaja, väsyneempi ensin, ja toinenkin jos pallo pysyy omilla', () => {
  const w = own(1, -8, [0.6, 0.6, 0.6, 0.5, 0.4]), was = line(w).map((p) => p.number);
  step(w, idle); assert.deepEqual(going(w), [4]);
  let second = false;
  for (let k = 0; k < 900 && line(w)[3].number === was[3]; k++) {
    Object.assign(w.players[1], { x: 3, y: -8, vx: 0, vy: 0 }); Object.assign(w.ball, { owner: 1, x: 3, y: -8.5 });
    step(w, idle); assert.ok(going(w).length <= 1); second ||= going(w)[0] === 3;
    if (second) assert.notEqual(line(w)[4].number, was[4]);
  }
  assert.ok(second); assert.deepEqual(line(w).map((p, i) => p.number === was[i]), [true, true, true, false, false]);
});
test('toinen puolustaja ei lähde, jos vastustaja sai pallon', () => {
  const w = own(1, -8, [0.9, 0.9, 0.9, 0.75, 0.4]);
  step(w, idle); assert.deepEqual(going(w), [4]);
  w.players[4].x = -9.4; w.players[4].y = 5.4; step(w, idle);
  assert.ok(w.pair.home);
  Object.assign(w.ball, { owner: 7, last: 'away' }); step(w, idle); step(w, idle);
  assert.equal(w.pair.home, false); assert.deepEqual(going(w), []);
});
test('hyökkääjä kerrallaan puolustajan pallolla, kaikki kolme vain oman maalin takana', () => {
  const tired = [0.4, 0.35, 0.5, 0.9, 0.9];
  let w = own(3, 8, tired); step(w, idle); assert.deepEqual(going(w), [1]);
  w = own(3, GOAL_LINE + 1.8, tired); step(w, idle); assert.deepEqual(going(w), [0, 1, 2]);
  w = own(1, 8, tired); step(w, idle); assert.deepEqual(going(w), []); // hyökkääjän pallo omalla puoliskolla
  w = own(7, 8, tired); step(w, idle); assert.deepEqual(going(w), []);
  w = own(7, -12, tired); step(w, idle); assert.deepEqual(going(w), []); // vastustajan pallo
  w = own(3, 8, tired, false); step(w, idle); assert.deepEqual(going(w), []); // itse vaihdettaessa ei automaattia
});
test('vapaalyönnissä vaihtuu koko kentällinen, sisäänlyönnissä ei', () => {
  for (const kind of ['free', 'hitin'] as const) {
    const w = own(null, 0, [0.35, 0.35, 0.35, 0.35, 0.35]);
    startRestart(w, 'home', 9, -4, null, kind); step(w, idle);
    assert.equal(going(w).length, kind === 'free' ? 5 : 1, kind);
  }
});
test('maalin jälkeen kentällinen jatkaa, erätauolla vaihtuu', () => {
  const w = own(null, 0, [0.3, 0.3, 0.3, 0.3, 0.3]), was = line(w).map((p) => p.number); w.clock -= 100;
  const kept = () => line(w).filter((p, i) => p.number === was[i]).length;
  faceoff(w); assert.equal(kept(), 5);
  step(w, { ...idle, change: true }); assert.equal(kept(), 4); // nappi vaihtaa yhden aloitusta kohti
  step(w, idle); step(w, { ...idle, change: true }); assert.equal(kept(), 4);
  for (const p of line(w)) p.energy = 0.1;
  w.breakTime = 1; const now = line(w).map((p) => p.number); nextPeriod(w);
  assert.ok(line(w).every((p, i) => p.number !== now[i]));
});
test('kenttäpelaajat vaihtuvat omalla pelipaikallaan, loukkaantuneen paikalla kiertää muitakin', () => {
  let odd = 0, most = 0, low = 0, n = 0, swaps = 0, early = 0;
  for (let s = 1; s <= 4; s++) {
    const w = createWorld(); w.autopilot = true; w.seed = s * 5501;
    let was = w.players.map((p) => p.number);
    for (let k = 0; k < 80000 && !w.over; k++) {
      if (s > 2 && k === 2000) for (const t of ['home', 'away'] as Team[]) w.bench[t][1].hurt = true;
      step(w, idle);
      const anyHurt = [...w.bench.home, ...w.bench.away].some((q) => q.hurt) || w.period > 1;
      for (const t of ['home', 'away'] as Team[]) {
        const c = going(w, t);
        if (!w.restart) most = Math.max(most, c.length);
      }
      w.players.forEach((p, i) => {
        assert.equal(new Set(w.players.filter((q) => q.team === p.team).map((q) => q.number)).size, 6);
        if (misfit(p) > 0) { odd++;
          // Muun pelipaikan pelaaja tulee, jos oma on loukkaantunut, uupunut tai jo kentällä muualla. Harvoin myös jäähyn paikkaajana tai tuuraajana, joka valittiin ennen kuin oma lepäsi
          const mate = w.bench[p.team].find((q) => q.place === i % 6);
          if (p.number !== was[i] && !anyHurt && mate && mate.energy >= 0.31 + 0.35) early++;
          assert.notEqual(ROLES[p.place], p.role); }
        if (p.number !== was[i]) swaps++;
        if (p.role !== 'G' && !p.out) { low += p.energy < 0.2 ? 1 : 0; n++; }
      });
      was = w.players.map((p) => p.number);
    }
    assert.ok(w.over);
  }
  assert.ok(early < swaps * 0.05, `muun paikan pelaaja turhaan ${early} / ${swaps}`); console.log('turhia', early, '/', swaps);
  console.log('vaihdot', JSON.stringify({ perMatch: swaps / 4, tired: +(low / n).toFixed(3), oddShare: +(odd / n).toFixed(3), most }));
  assert.ok(odd > 0 && odd / n < 0.2);
});
test('väärällä pelipaikalla laukaukset ovat huonompia', () => {
  const rate = (place: number) => {
    let goals = 0; const n = 1500;
    for (let s = 1; s <= n; s++) {
      const w = createWorld(false); w.seed = s * 7717;
      for (const p of w.players) if (p.role !== 'G' && p !== w.players[1]) { p.x = p.team === 'home' ? -8 : 8; p.y = 14; }
      Object.assign(w.players[1], { x: (s % 9) - 4, y: -9, facing: -Math.PI / 2, place });
      Object.assign(w.ball, { owner: 1, x: (s % 9) - 4, y: -9.6, last: 'home' }); w.controlled = 1;
      const x = s % 2 ? 0.7 : -0.7;
      for (let k = 0; k < 70 && w.goalTimer <= 0; k++) step(w, { x: k < 20 ? x * 0.5 : 0, y: -1, sprint: false, shoot: k > 2 && k < 14 });
      if (w.goalTimer > 0) goals++;
    }
    return goals / n;
  };
  const c = rate(1), wing = rate(0), back = rate(3);
  console.log('maaliprosentti', JSON.stringify({ oma: c, laita: wing, pakki: back }));
  assert.ok(back < c * 0.85 && wing < c);
});
