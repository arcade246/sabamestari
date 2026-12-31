import test from 'node:test';
import assert from 'node:assert/strict';
import { CAREER, careerMoves, cleanCareer, nextSeason, starRank, shiftTo, squadLevel, startCareer, syncCareer, type Career } from '../src/career.ts';
import { formatOf, myGame, recordGame, simulateMine, table, type Season } from '../src/season.ts';
import { diceOf, validSkill } from '../src/skills.ts';
import { ratedSkills } from '../src/growth.ts';
import { drawTeam } from '../src/players.ts';
import { cleanStore } from '../src/store.ts';
import { RIVALS } from '../src/teams.ts';

const skills = (seed: string) => drawTeam(diceOf(seed)).map((c) => c.skill);
const play = (c: Career, s: Season, how: 'win' | 'lose' | 'sim') => { while (myGame(s)) { if (how === 'sim') simulateMine(s); else recordGame(s, how === 'win' ? 6 : 1, how === 'win' ? 1 : 6); syncCareer(c, s); } };

test('tason siirto on tasainen: vahvuudet säilyvät ja taidot pysyvät asteikolla', () => {
  for (let k = 0; k < 100; k++) for (const to of [2.5, 3, 4, 4.5]) {
    const a = skills(`s${k}`), b = shiftTo(a, to), d = b.map((s, i) => s.reduce((t, v, j) => t + v - a[i][j], 0) / s.length); assert.ok(b.every(validSkill));
    assert.ok(Math.abs(squadLevel(b) - to) < 0.13, `${to} ${squadLevel(b)}`); if (to === 3) assert.ok(Math.max(...d) - Math.min(...d) < 0.45, d.map((v) => v.toFixed(2)).join());
  }
});

test('ura alkaa 3. divisioonasta kahdella tähdellä ja muut sarjat etenevät samaa tahtia', () => {
  const { career: c, season: s } = startCareer(skills('a'), 2, 7); assert.equal(c.at, 3); assert.equal(formatOf(s).division, 3); assert.equal(s.level, 'easy'); assert.equal(CAREER.start, 2); assert.ok(Math.abs(squadLevel(s.squad.skill) - CAREER.start) < 0.13);
  for (let r = 1; r <= 9; r++) { simulateMine(s); syncCareer(c, s); for (const o of c.others) if (o) { assert.equal(o.round, r); assert.ok(table(o, 0).every((q) => q.played === r)); } }
  assert.ok(c.others.every((o, d) => (d === 3 ? o === null : o!.winner !== null)));
});

test('uran alussa kokoonpano on tasan 2 tähteä, varapelaajat ovat sen alle eivätkä vaikuta tasoon', () => {
  for (let k = 0; k < 200; k++) {
    const q = startCareer(skills(`u${k}`), 2, k).season.squad, mean = (s: number[]) => s.reduce((a, b) => a + b, 0) / s.length;
    assert.ok(Math.abs(squadLevel(q.skill) - 2) < 0.02, String(squadLevel(q.skill))); assert.ok(q.skill.every(validSkill)); assert.equal(q.skill.length, 13);
    assert.ok(q.skill.slice(11).every((s) => mean(s) < 2)); assert.equal(squadLevel(q.skill), squadLevel([...q.skill.slice(0, 11), Array(6).fill(5), Array(6).fill(5)]));
    q.out[1] = 2; assert.equal(ratedSkills(q).length, 10); assert.deepEqual(ratedSkills(q)[1], q.skill[2]); // tuuraaja ei tule lukuun
  }
});

test('voittaja nousee Liigaan ja on uudessa sarjassa heikoimpia muttei heikoin, häviäjä putoaa ja pitää tähtensä', () => {
  let { career: c, season: s } = startCareer(skills('b'), 2, 9); const levels: string[] = [s.level];
  for (let k = 0; k < 3; k++) {
    play(c, s, 'win'); assert.equal(careerMoves(c, s).length, 12); assert.throws(() => nextSeason(c, startCareer(skills('x'), 2, 1).season, 2, 1));
    const n = nextSeason(c, s, 2, 50 + k); assert.equal(n.career.at, 2 - k); const rank = starRank(squadLevel(n.season.squad.skill), n.season.teams.slice(1)); assert.ok(rank >= 5 && rank <= 9, `${k}: ${rank}`); assert.ok(squadLevel(n.season.squad.skill) >= squadLevel(s.squad.skill) - 1e-9);
    c = n.career; s = n.season; levels.push(s.level);
  }
  assert.deepEqual(levels, ['easy', 'normal', 'hard', 'extreme']); assert.deepEqual(c.past.map((p) => p.place), [1, 1, 1]);
  play(c, s, 'win'); let n = nextSeason(c, s, 1, 3); assert.equal(n.career.at, 0); assert.equal(n.season.minutes, 1); assert.equal(n.career.past.at(-1)!.champion, -1);
  play(n.career, n.season, 'lose'); const was = n.season.squad.skill.map((q) => [...q]); n = nextSeason(n.career, n.season, 2, 4); assert.equal(n.career.at, 1); assert.equal(n.raised, null); assert.deepEqual(n.season.squad.skill, was);
});

test('sarjojen koot säilyvät ja jokainen joukkue on aina yhdessä sarjassa, tallennus säilyttää uran', () => {
  const base = skills('c'); let { career: c, season: s } = startCareer(base, 2, 11); const seen = new Set<string>();
  for (let k = 0; k < 40; k++) {
    if (k % 4 === 0) { const back = cleanCareer(JSON.parse(JSON.stringify(c)), JSON.parse(JSON.stringify(s)), base)!; assert.deepEqual(back, { career: c, season: s }); }
    play(c, s, k % 7 === 3 ? 'win' : 'sim'); const moves = careerMoves(c, s); assert.equal(new Set(moves.map((m) => m.club)).size, 12); for (const m of moves) seen.add(`${m.from}${m.to}`);
    const n = nextSeason(c, s, 2, k * 31); c = n.career; s = n.season;
    assert.ok(starRank(squadLevel(s.squad.skill), s.teams.slice(1)) <= 9, 'kausi ei ala sarjan heikoimpana');
    assert.deepEqual([...c.clubs.flat()].sort((a, b) => a - b), RIVALS.map((_, i) => i)); c.clubs.forEach((a, d) => assert.equal(a.length, d === c.at ? 9 : 10)); assert.equal(s.teams.length, 10);
  }
  assert.equal(c.past.length, 40); assert.equal(seen.size, 6);
});

test('viallinen ura hylätään, muu tallennus säilyy', () => {
  const st = cleanStore({ name: 'Omat' }), n = startCareer([...st.roster, ...st.subs].map((c) => c.skill), 2, 5); st.career = n.career; st.seasons.career = n.season;
  const copy = () => JSON.parse(JSON.stringify(st)); assert.deepEqual(cleanStore(copy()), st);
  for (const spoil of [(q: any) => { q.career.at = 1; }, (q: any) => { q.career.clubs[0][0] = q.career.clubs[1][0]; }, (q: any) => { q.career.others[0] = null; }, (q: any) => { q.seasons.career = null; }, (q: any) => { q.career.past = [{ place: 99 }]; }, (q: any) => { delete q.career; }]) {
    const q = copy(); spoil(q); const r = cleanStore(q); assert.equal(r.career, null); assert.equal(r.seasons.career, null); assert.equal(r.name, 'Omat');
  }
});
