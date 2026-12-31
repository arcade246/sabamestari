import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, defaultRules, newGame, step, type Team } from '../src/sim.ts';
import { diceOf, drawOwnSkills, levelFor, playerStars, starText, teamLevel, teamStars, validSkill } from '../src/skills.ts';
import { KEEPER_CARD, bestOf, cleanRoster, defaultRoster } from '../src/players.ts';
import { cleanStore } from '../src/store.ts';
import { DIVISIONS, RIVALS, clubsIn } from '../src/teams.ts';
import { createSeason } from '../src/season.ts';

const TULI = RIVALS.findIndex((r) => r.name === 'Tervalammen Tuli');
const flat = (v: number) => Array.from({ length: 11 }, (_, i) => Array<number>(i === KEEPER_CARD ? 3 : 6).fill(v));
const avg = (a: number[]) => a.reduce((t, v) => t + v, 0) / a.length;

test('oma joukkue arvotaan aina 3,0-3,2 tähden tasolle, taidot puolen tähden välein', () => {
  const seen = new Set<string>();
  for (let n = 0; n < 300; n++) {
    const s = drawOwnSkills(diceOf(`arvonta ${n}`)), level = teamLevel(s); seen.add(JSON.stringify(s));
    assert.ok(level >= 3 && level <= 3.2, String(level)); assert.equal(teamStars(s), 3); assert.ok(s.every(validSkill));
  }
  assert.equal(seen.size, 300); assert.equal(starText(3.5), '★★★⯪'); assert.equal(playerStars([3, 3, 3, 3.5, 4, 4]), 3.5);
});

test('vastustajien tähdet vastaavat vahvuutta, pysyvät samoina ja pörssitähdet ovat parhaat', () => {
  RIVALS.forEach((r, c) => {
    const cards = defaultRoster(c), skills = cards.map((q) => q.skill), means = skills.map(avg);
    assert.ok(Math.abs(teamLevel(skills) - levelFor(r.rating)) < 0.05, r.name); assert.deepEqual(defaultRoster(c), cards);
    const [a, b] = bestOf(c); means.forEach((m, i) => { if (i !== KEEPER_CARD && i !== a) { assert.ok(means[a] >= m); if (i !== b) assert.ok(means[b] >= m); } });
    assert.deepEqual(cleanRoster([{ skill: [5, 5, 5, 5, 5, 5] }], c)[0].skill, cards[0].skill); // tallennus ei muuta vastustajia
  });
  assert.equal(teamStars(defaultRoster(0).map((c) => c.skill)), 4.5); assert.equal(teamStars(defaultRoster(14).map((c) => c.skill)), 2.5);
});

test('vanha tallennus saa taidot, nimet ja tilastot säilyvät, vialliset taidot arvotaan uudelleen', () => {
  const old = defaultRoster(-1).map(({ skill, ...c }, i) => ({ ...c, name: `Pelaaja ${i}`, goals: i })), a = cleanStore({ roster: old as never }), b = cleanStore({ roster: old as never });
  assert.deepEqual(a, b); assert.equal(a.roster[3].name, 'Pelaaja 3'); assert.equal(a.roster[3].goals, 3); assert.equal(teamStars(a.roster.map((c) => c.skill)), 3);
  a.roster[2].name = 'Uusi Nimi'; assert.deepEqual(cleanStore(JSON.parse(JSON.stringify(a))).roster, a.roster); // nimen vaihto ei muuta taitoja
  const bad = structuredClone(a.roster); bad[0].skill = [9, 1, 1, 1, 1, 1]; assert.ok(cleanRoster(bad, -1).every((c, i) => validSkill(c.skill, i)));
});

const play = (seed: number, skills?: Record<Team, number[][]>) => {
  const w = createWorld(); w.autopilot = true; w.seed = seed * 7919; newGame(w, true, { level: 'hard', rules: defaultRules(1), ...(skills && { skills }) });
  for (let k = 0; k < 60000 && !w.over; k++) step(w, { x: 0, y: 0, sprint: false });
  return w;
};
test('kolme tähteä on täsmälleen peruspeli, taidot kulkevat pelaajan mukana vaihdoissa', () => {
  const base = play(3), same = play(3, { home: flat(3), away: flat(3) });
  assert.deepEqual([same.score, same.shots, same.seed, same.ball.x], [base.score, base.shots, base.seed, base.ball.x]);
  const home = drawOwnSkills(diceOf('koti')), w = play(4, { home, away: flat(2) }), slot = new Map([9, 10, 17, 4, 6, 1, 22, 8, 13, 5, 3].map((n, i) => [n, i]));
  for (const p of [...w.players.slice(0, 6), ...w.bench.home]) assert.deepEqual(p.skill, home[slot.get(p.number)!]);
});
test('viiden tähden joukkue voittaa yhden tähden joukkueen selvästi', () => {
  let strong = 0, weak = 0;
  for (let s = 1; s <= 4; s++) for (const home of [true, false]) { const w = play(s, { home: flat(home ? 5 : 1), away: flat(home ? 1 : 5) }); strong += w.score[home ? 'home' : 'away']; weak += w.score[home ? 'away' : 'home']; }
  assert.ok(strong > weak * 2, `${strong}-${weak}`);
});

test('39 joukkuetta neljässä sarjassa: keskiarvot 4, 3, 2,5 ja 1,5, vanhat joukkueet samoilla paikoilla', () => {
  assert.equal(RIVALS.length, 39); assert.equal(new Set(RIVALS.map((r) => r.name)).size, 39); assert.equal(new Set(RIVALS.map((r) => JSON.stringify(r.kit))).size, 39);
  assert.deepEqual(DIVISIONS.map((_, d) => clubsIn(d).length), [10, 10, 10, 9]);
  DIVISIONS.forEach((d, n) => {
    const levels = clubsIn(n).map((c) => teamLevel(defaultRoster(c).map((q) => q.skill)));
    console.log(d.name, levels.map((v) => v.toFixed(2)).join(' '), 'ka', avg(levels).toFixed(2));
    assert.ok(Math.abs(avg(levels) - d.stars) < 0.05, d.name); assert.ok(levels.every((v) => Math.abs(v - d.stars) < 0.55), d.name);
  });
  assert.deepEqual([RIVALS[0].name, RIVALS[14].name], ['Kuusiniemen Karhut', 'Hiekkaharjun Hurjat']); // tallennukset viittaavat indekseihin
  assert.ok(RIVALS.every((r) => r.name.length <= 20));
  assert.deepEqual([cleanStore({ rival: 38 }).rival, cleanStore({ rival: 39 }).rival, cleanStore({ mate: 38 }).mate], [38, TULI, 38]);
  for (let seed = 0; seed < 50; seed++) assert.ok(createSeason('cup16', 'normal', 2, seed).teams.slice(1).every((c) => RIVALS[c].division < 3));
});
