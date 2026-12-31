import test from 'node:test';
import assert from 'node:assert/strict';
import { INJURIES, cleanSquad, fieldSkills, fielded, heal, matchSkills, newSquad, swapSquad } from '../src/growth.ts';
import { cleanSeason, createSeason, myGame, recordGame, simulateMine, type Lines } from '../src/season.ts';
import { diceOf, drawOwnSkills, drawSubSkills, teamLevel } from '../src/skills.ts';
import { cleanStore } from '../src/store.ts';
import { createWorld, defaultRules, newGame, nextPeriod, step } from '../src/sim.ts';

const avg = (a: number[]) => a.reduce((t, v) => t + v, 0) / a.length;
const own = (n: number) => [...drawOwnSkills(diceOf(`oma ${n}`)), ...drawSubSkills(diceOf(`vara ${n}`))];
const none = (): Lines => Array.from({ length: 11 }, () => [0, 0]);

test('omassa joukkueessa on aina kaksi neljän tähden pelaajaa ykköskentässä ja kaksi kahden tähden varapelaajaa', () => {
  const places = new Set<number>();
  for (let n = 0; n < 300; n++) {
    const s = own(n), m = s.map(avg), top = m.flatMap((v, i) => (Math.abs(v - 4) < 1e-9 ? [i] : [])); top.forEach((i) => places.add(i));
    assert.equal(top.length, 2); assert.ok(top[0] <= 2 && [3, 4].includes(top[1]), top.join()); assert.deepEqual(m.slice(11), [2, 2]);
    const rest = m.slice(0, 11).filter((_, i) => !top.includes(i)), n35 = rest.filter((v) => v === 3.5).length, n25 = rest.filter((v) => v === 2.5).length;
    assert.ok(n35 >= 3 && n25 >= 3 && n35 + n25 + rest.filter((v) => v === 3).length === 9, m.join());
    for (const level of [teamLevel(s.slice(0, 11)), avg(m)]) assert.ok(level >= 3 && level <= 3.2, String(level));
  }
  assert.equal(places.size, 5);
  const saved = JSON.parse(JSON.stringify(cleanStore({}))); saved.version = 5; const tops = (q: typeof saved) => q.roster.flatMap((c: { skill: number[] }, i: number) => (avg(c.skill) === 4 ? [i] : []));
  assert.deepEqual(tops(cleanStore(saved)), tops(saved), 'neljän tähden pelaajat säilyvät'); for (const k of [0, 1, 2]) assert.deepEqual(tops(cleanStore(saved, k)), [k, tops(saved)[1]]);
  const old = cleanStore({ version: 4 }), m = [...old.roster, ...old.subs].map((c) => avg(c.skill)); assert.equal(m.filter((v) => v === 4).length, 2); assert.deepEqual(m.slice(11), [2, 2]);
});

test('loukkaantuminen kestää 1-5 ottelua, ja sen jälkeen pelaaja on yhden ottelun tähden heikompi', () => {
  const seen = new Set<number>(), random = diceOf('kesto');
  for (let n = 0; n < 200; n++) {
    const q = newSquad(own(1)), was = matchSkills(q)[0]; heal(q, fielded(q), [0], random);
    let games = 1; while (q.out[0]) { assert.equal(fielded(q)[0], 11); assert.deepEqual(fieldSkills(q)[0], matchSkills(q)[11]); heal(q, fielded(q), [], random); games++; }
    seen.add(games); assert.equal(fielded(q)[0], 0); assert.deepEqual(matchSkills(q)[0], was.map((v) => Math.max(1, v - INJURIES.weaker)));
    heal(q, fielded(q), [], random); assert.deepEqual(matchSkills(q)[0], was);
  }
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5]);
});

test('poissa on enintään kaksi, tuuraajat ovat eri pelaajia ja vaihto kokoonpanossa siirtää loukkaantumisen', () => {
  const random = diceOf('monta');
  for (let n = 0; n < 200; n++) {
    const q = newSquad(own(2)); for (let k = 0; k < 8; k++) {
      heal(q, fielded(q), [k % 5, 6 + (k % 4)], random); assert.ok(q.out.filter((v) => v > 0).length <= 2);
      const f = fielded(q); assert.equal(new Set(f).size, 11); assert.ok(f.every((i) => !q.out[i])); assert.equal(f[5], 5);
    }
  }
  const q = newSquad(own(3)); q.out[3] = 2; assert.equal(fielded(q)[3], 12, 'puolustajan tilalle puolustaja'); q.out[4] = 1; assert.deepEqual([fielded(q)[3], fielded(q)[4]], [12, 11]);
  q.out[4] = 0; swapSquad(q, 3, 11); assert.deepEqual([q.out[3], q.out[11]], [0, 2]); assert.deepEqual(fielded(q), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('kausi: pelatun ottelun loukkaantuminen jää talteen, tuuraaja saa ottelut ja vanha tallennus kelpaa', () => {
  let s = createSeason('sarja12', 'normal', 2, 7), k = 0; const at = () => s.squad.out.findIndex((v) => v > 0);
  while (at() < 0) { s = createSeason('sarja12', 'normal', 2, 7 + ++k * 31); recordGame(s, 2, 1, false, { mine: none(), theirs: none(), hurt: [2] }); }
  assert.equal(at(), 2); assert.deepEqual(cleanSeason(JSON.parse(JSON.stringify(s)))!.squad.out, s.squad.out);
  const mine = none(); mine[2] = [1, 0]; recordGame(s, 1, 1, false, { mine, theirs: none() }); assert.deepEqual([s.scorers[0][2], s.scorers[0][11]], [[1, 0, 0], [1, 1, 0]]);
  const old = JSON.parse(JSON.stringify(s)); delete old.squad.out; delete old.squad.weak; const c = cleanSeason(old)!; assert.deepEqual(c.squad.skill, s.squad.skill); assert.ok(c.squad.out.every((v) => v === 0));
  const bad = JSON.parse(JSON.stringify(s.squad)); bad.out = bad.out.map(() => 1); assert.ok(cleanSquad(bad, own(1)).out.every((v) => v === 0));
  let hurt = 0; for (let n = 1; n <= 1000; n++) { const g = createSeason('sarja12', 'normal', 2, n * 97); assert.ok(myGame(g)); simulateMine(g); if (g.squad.out.some((v) => v) || g.squad.weak.some((v) => v)) hurt++; }
  assert.ok(Math.abs(hurt / 1000 - INJURIES.sim) < 0.04, String(hurt));
});

test('turnauksissa ja sarjoissa loukkaantunut ei palaa kentälle samassa ottelussa', () => {
  const idle = { x: 0, y: 0, sprint: false } as never; let found = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const w = createWorld(); w.autopilot = true; w.seed = seed * 7919; newGame(w, true, { level: 'normal', rules: { ...defaultRules(1), injury: 40 } });
    const out = new Set<string>();
    for (let k = 0; k < 80000 && !w.over; k++) {
      step(w, idle); if (w.breakTime > 0) nextPeriod(w);
      for (const t of ['home', 'away'] as const) for (const q of w.bench[t]) if (q.hurt) out.add(t + q.number);
      if (k % 20 === 0) for (const p of w.players) assert.ok(!out.has(p.team + p.number), 'loukkaantunut kentällä');
    }
    assert.ok(w.over); found += out.size;
  }
  assert.ok(found > 3, String(found));
});
