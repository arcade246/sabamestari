import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSquad, develop, gained, matchSkills, newSquad, performance, swapSquad, type Played } from '../src/growth.ts';
import { emptyStat, type Stat } from '../src/sim.ts';
import { cleanSeason, createSeason, myGame, ownLevel, recordGame, simulateMine, swapScorers } from '../src/season.ts';
import { diceOf, levelFor, ratingFor, validSkill } from '../src/skills.ts';

const flat = (v: number) => Array.from({ length: 13 }, (_, i) => Array<number>(i === 5 ? 3 : 6).fill(v));
const line = (s: Partial<Stat> = {}): Stat => ({ ...emptyStat(), ...s });
const PAR = [line({ steals: 3, cuts: 1, shots: 2, goals: 1 }), line({ goals: 1, assists: 1, shots: 3, steals: 4, cuts: 1 }), line({ steals: 3, cuts: 1, shots: 2, goals: 1 }), line({ steals: 2, blocks: 1 }), line({ steals: 2, blocks: 1 }), line({ saves: 9, conceded: 3 })];
const match = (over: Record<number, Stat> = {}, more: Partial<Played> = {}): Played => ({ stats: Array.from({ length: 11 }, (_, i) => over[i] ?? PAR[i] ?? PAR[i - 6]), minutes: 2, own: 3, against: 3, foe: 4, sim: false, ...more });
const star = line({ goals: 4, assists: 2, shots: 6, steals: 5, cuts: 2 });

test('suoritus verrataan paikkaan ja tasoon', () => {
  for (let i = 0; i < 11; i++) assert.ok(Math.abs(performance(i, 4, match())) < 0.6, `${i}: ${performance(i, 4, match())}`);
  assert.equal(performance(0, 4, match({ 0: star })), 1.5); assert.ok(performance(0, 4, match({ 0: line({ penalties: 2 }) })) < -0.7);
  assert.ok(performance(0, 4, match({}, { foe: 1.5 })) < performance(0, 4, match())); // heikkoa vastaan vaaditaan enemmän
  assert.ok(performance(5, 4, match({ 5: line({ saves: 15, conceded: 1 }) })) > 0.7); assert.ok(performance(5, 4, match({ 5: line({ saves: 5, conceded: 6 }) })) < -0.6);
  const two = line({ goals: 2 }); assert.ok(performance(3, 4, match({ 3: two })) > performance(0, 4, match({ 0: two }))); // puolustajan maalit ovat harvinaisempia
});

test('yksi loistava ottelu näkyy vireenä vain seuraavassa pelissä, pysyvä muutos on pieni', () => {
  const q = newSquad(flat(4)), dice = diceOf('a'); develop(q, match({ 0: star }), 'league', dice);
  assert.equal(q.form[0], 1); assert.equal(matchSkills(q)[0][0], 5); assert.ok(gained(q, 0) <= 0.17); assert.equal(q.form[11], 0);
  develop(q, match(), 'league', dice); assert.ok(q.form[0] < 1); assert.ok(gained(q, 0) < 0.2);
});

test('pitkään jatkuva hyvä peli nostaa pysyvästi, lasku on selvästi hitaampaa, turnauksessa nopeampaa', () => {
  const run = (kind: 'cup' | 'league', s: Stat, n: number) => { const q = newSquad(flat(3.5)), dice = diceOf(kind + n); for (let k = 0; k < n; k++) develop(q, match({ 0: s }), kind, dice); assert.ok(q.skill.every(validSkill)); return gained(q, 0); };
  const up = run('league', star, 9), down = run('league', line({ penalties: 3 }), 9), cup = run('cup', star, 4);
  console.log('9 ottelun sarja, paras mahdollinen', up.toFixed(2), 'huonoin', down.toFixed(2), 'neljän ottelun cup', cup.toFixed(2));
  assert.ok(up > 0.6 && up < 1.5); assert.ok(down < -0.1 && down > -up * 0.45); assert.ok(cup / 4 > up / 9);
  const top = newSquad(flat(5)); for (let k = 0; k < 50; k++) develop(top, match({ 0: star }), 'cup', diceOf('t')); assert.ok(top.skill.flat().every((v) => v <= 5));
  const low = newSquad(flat(1)); for (let k = 0; k < 50; k++) develop(low, match({ 0: line({ penalties: 9 }) }), 'cup', diceOf('t')); assert.ok(low.skill.flat().every((v) => v >= 1));
});

test('kehitys kuuluu yhteen kauteen, seuraa pelaajaa vaihdossa ja säilyy tallennuksessa', () => {
  const base = flat(4), s = createSeason('div2', 'normal', 2, 5, base); assert.ok(Math.abs(ownLevel(s) - 4) < 1e-9); assert.ok(Math.abs(levelFor(ratingFor(3.2)) - 3.2) < 1e-9);
  const m = match({ 0: star }); recordGame(s, 6, 1, false, { mine: m.stats.map((q) => [q.goals, q.assists]), theirs: [], stats: m.stats });
  assert.equal(s.squad.form[0], 1); assert.deepEqual(base, flat(4), 'perustaso ei muutu');
  const was = s.squad.skill[0]; swapScorers(s, 0, 11); assert.equal(s.squad.skill[11], was); assert.equal(s.squad.form[11], 1);
  assert.deepEqual(cleanSeason(JSON.parse(JSON.stringify(s))), s); while (myGame(s)) simulateMine(s);
  assert.ok(s.squad.skill.every(validSkill)); assert.equal(s.squad.form[11], 0);
  const old = JSON.parse(JSON.stringify(s)); delete old.squad; assert.deepEqual(cleanSeason(old, flat(3))!.squad, newSquad(flat(3)));
  const q = newSquad(flat(4)); q.skill[2][1] = 9; assert.deepEqual(cleanSquad(q, flat(4)), newSquad(flat(4))); swapSquad(q, 2, 3); assert.equal(q.skill[3][1], 9);
});
