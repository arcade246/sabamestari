import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, LINES, createWorld, defaultRules, faceoff, newGame, nextPeriod, startRestart, step, type Input, type Level, type World } from '../src/sim.ts';
import { freshFoes, startCareer } from '../src/career.ts';
import { drawTeam } from '../src/players.ts';
import { diceOf } from '../src/skills.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
const line = (w: World) => w.players.slice(0, 5).map((p) => p.number);
function game(level: Level = 'easy', auto = true) {
  const w = createWorld(); w.autoLines = auto; w.seed = 77; newGame(w, true, { level, rules: defaultRules(2) }); w.draw = null; step(w, idle);
  return { w, first: line(w), second: [...w.bench.home].filter((q) => q.place < 5).sort((a, b) => a.place - b.place).map((q) => q.number) };
}
/** Peliaikaa on kulunut own sekuntia 1. ketjulla ja rest sekuntia toisella, ja vuoro on kestänyt since. */
const played = (w: World, own: number, rest: number, since = 99) => Object.assign(w.lines.home!, { own, all: own + rest, since });
/** Pelikatko loppuun asti. */
function stop(w: World, team: 'home' | 'away', y: number, kind: 'in' | 'free' = 'in') { startRestart(w, team, 9, y, null, kind); const taker = w.players[w.restart!.taker].number; for (let k = 0; k < 600 && w.restart?.stage === 'setup'; k++) step(w, idle); return taker; }

test('helpolla ketju vaihtuu maalin jälkeen, kun 1. ketju on pelannut osuutensa, ja palaa vuorollaan', () => {
  const { w, first, second } = game(); assert.equal(second.length, 5);
  played(w, 10, 0, 10); faceoff(w); assert.deepEqual(line(w), first, 'vuoro on vielä kesken');
  played(w, 40, 0); faceoff(w); assert.deepEqual(line(w), second);
  played(w, 40, 10); faceoff(w); assert.deepEqual(line(w), second);
  played(w, 40, 25); faceoff(w); assert.deepEqual(line(w), first); assert.equal(LINES.share, 2 / 3);
});
test('helpolla vaihdetaan sisäänlyönnissä ja vaparissa, lyöjä jää kentälle, mutta ei vaarallisessa paikassa eikä pelin aikana', () => {
  for (const kind of ['in', 'free'] as const) for (const [team, y, count] of [['home', 0, 4], ['away', -5, 5], ['home', -15, 0], ['away', 12, 0]] as const) {
    const { w, first } = game(); played(w, 40, 0); const taker = stop(w, team, y, kind), now = line(w), gone = first.filter((n) => !now.includes(n)).length;
    assert.equal(gone, count, `${kind} ${team} ${y}`); if (team === 'home') assert.ok(now.includes(taker));
  }
  const { w, first } = game(); played(w, 80, 0); for (let k = 0; k < 300 && !w.restart && w.goalTimer <= 0; k++) step(w, idle); if (!w.restart) assert.deepEqual(line(w), first);
});
test('muilla tasoilla ja manuaalisilla vaihdoilla ketjut eivät vaihdu peliajan mukaan', () => {
  const n = game('normal'); assert.equal(n.w.lines.home, null);
  const m = game('easy', false); assert.equal(m.w.lines.home, null); faceoff(m.w); assert.deepEqual(line(m.w), m.first);
});
test('uran 3. divisioonassa vastustajakaan ei väsy ja sen ketjut vaihtuvat katkoilla', () => {
  const start = (fresh: boolean) => { const w = createWorld(); w.seed = 99; newGame(w, true, { level: 'easy', rules: { ...defaultRules(2), ...(fresh && { fresh }) } }); return w; };
  const away = (w: World) => w.players.slice(6, 11).map((p) => p.number), low = (w: World) => Math.min(...[...w.players.slice(6, 11), ...w.bench.away].map((p) => p.energy));
  const run = (w: World) => { let min = 1; for (let k = 0; k * DT < 60; k++) { if (w.breakTime > 0.1) nextPeriod(w); step(w, { ...idle, passLow: k % 40 < 5 }); if (!w.draw && w.goalTimer <= 0 && !w.restart && !w.breakTime) min = Math.min(min, low(w)); } return min; };
  const w = start(true); assert.equal(run(w), 1); assert.ok(run(start(false)) < 0.9, 'muualla vastustaja väsyy');
  const s = w.lines.away!; Object.assign(s, { second: false, own: 60, all: 60, since: 99 }); faceoff(w); assert.ok(away(w).every((n) => !s.first.includes(n)));
  Object.assign(s, { own: 30, all: 60 }); faceoff(w); assert.ok(away(w).every((n) => s.first.includes(n)));
  const c = startCareer(drawTeam(diceOf('v')).map((q) => q.skill), 2, 3).career; assert.ok(freshFoes(c) && !freshFoes({ ...c, at: 2 }) && !freshFoes(null));
});
