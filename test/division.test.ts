import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMATS, createSeason, formatOf, movesOf, myGame, opponentOf, recordGame, simulateMine, table, verdict, whistleOf } from '../src/season.ts';
import { DIVISIONS, clubsIn } from '../src/teams.ts';

const KINDS = FORMATS.filter((f) => f.division !== undefined);

test('sarjakausi: jokaisella tasolla on oma sarja, oma joukkue korvaa heikoimman', () => {
  assert.deepEqual(KINDS.map((f) => f.name), DIVISIONS.map((d) => d.name));
  for (const f of KINDS) {
    const s = createSeason(f.id, 'normal', 2, 7), clubs = clubsIn(f.division!);
    assert.deepEqual(s.teams, [-1, ...clubs.slice(0, 9)]); assert.equal(s.rounds.length, 9);
    const foes: number[] = []; while (myGame(s)) { foes.push(opponentOf(myGame(s)!)); recordGame(s, 3, 3); }
    assert.equal(new Set(foes).size, 9, 'jokainen kohdataan kerran');
  }
  assert.deepEqual(KINDS.map(movesOf), [{ up: 0, down: 2 }, { up: 2, down: 2 }, { up: 2, down: 2 }, { up: 2, down: 0 }]);
  assert.deepEqual(KINDS.map(whistleOf), ['normal', 'normal', 'low', 'low']); assert.equal(whistleOf(FORMATS.find((f) => f.id === 'cup8')!), null);
});

test('sarjakauden päätös: mestaruus, nousu, säilyminen ja putoaminen sijoituksen mukaan', () => {
  for (const f of KINDS) {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 150; seed++) {
      const s = createSeason(f.id, 'normal', 2, seed * 77); assert.equal(verdict(s), null);
      while (myGame(s)) { if (seed % 5 === 0) recordGame(s, 6, 1); else if (seed % 5 === 1) recordGame(s, 1, 6); else if (seed % 5 === 2 && s.round > 1) recordGame(s, 4, 3); else simulateMine(s); }
      const v = verdict(s)!, order = table(s, 0); seen.add(v.move);
      assert.equal(order[v.place - 1].team, 0); assert.equal(v.move === 'champion', s.winner === 0);
      assert.equal(v.rose, f.division! > 0 && v.place <= 2); assert.equal(v.move === 'down', f.division! < 3 && v.place > 8);
    }
    assert.deepEqual([...seen].sort(), ['champion', ...(f.division! < 3 ? ['down'] : []), 'stay', ...(f.division ? ['up'] : [])], f.name);
  }
  const other = createSeason('sarja6', 'normal', 2, 3); while (myGame(other)) recordGame(other, 3, 1); assert.equal(verdict(other), null); assert.equal(formatOf(other).division, undefined);
});
