import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMATS, bracket, winnerOf, cleanSeason, createSeason, formatOf, myGame, recordGame, table } from '../src/season.ts';
import { cleanStore, defaultTimes, rulesFor } from '../src/store.ts';
import { DEFAULT_KEYS, bind, cleanKeys } from '../src/keys.ts';
import { defaultRules } from '../src/sim.ts';
import { HOME_KIT, PRESETS, RIVALS, awayKit, clash, type Kit } from '../src/teams.ts';

for (const f of FORMATS) test(`${f.name}: kausi päättyy ja mestari löytyy`, () => {
  for (let seed = 1; seed <= 25; seed++) for (const win of [true, false]) {
    const s = createSeason(f.id, 'normal', 2, seed * 991);
    assert.equal(new Set(s.teams).size, Math.max(1, f.groups) * f.size);
    let mine = 0;
    while (myGame(s)) {
      const back = cleanSeason(JSON.parse(JSON.stringify(s))); assert.deepEqual(back, s); // tallennus säilyttää kaiken
      if (win) recordGame(s, 5, 2); else recordGame(s, 1, 4);
      assert.ok(++mine < 20);
    }
    assert.notEqual(s.winner, null);
    if (win) { assert.equal(s.winner, 0); assert.equal(mine, (f.groups ? (f.size - 1) * f.legs : 0) + Math.log2(f.knockout || 1)); }
    else assert.notEqual(s.winner, 0);
    for (const r of s.rounds) { // kukaan ei pelaa kahdesti samalla kierroksella
      const ids = r.games.flatMap((g) => [g.a, g.b]); assert.equal(new Set(ids).size, ids.length);
      for (const g of r.games) { assert.notEqual(g.ga, null); if (r.knockout) assert.notEqual(g.ga, g.gb); }
    }
    s.groups.forEach((_, g) => { const t = table(s, g); assert.ok(t.every((q) => q.played === (f.size - 1) * f.legs)); assert.equal(t.reduce((a, q) => a + q.gf - q.ga, 0), 0); });
    assert.equal(formatOf(s), f);
  }
});

test('pudotuspeliin ei kelpaa tasapeli', () => assert.throws(() => recordGame(createSeason('cup8', 'easy', 1, 5), 2, 2)));

test('viallinen tallennus korvautuu oletuksilla', () => {
  for (const bad of [null, 5, 'x', {}, { floor: 99, level: 'x', minutes: 9, kit: 3, seasons: { cup: { format: 'cup8' }, league: 7 }, name: '   ' }]) {
    const s = cleanStore(bad);
    assert.equal(s.floor, 0); assert.equal(s.level, 'normal'); assert.equal(s.minutes, 2); assert.equal(s.name, 'Oma joukkue');
    assert.deepEqual(s.kit, HOME_KIT); assert.deepEqual(s.seasons, { cup: null, league: null, career: null });
  }
  const s = cleanStore({ floor: 2, level: 'hard', seasons: { cup: createSeason('cup8', 'easy', 1, 3) } });
  assert.deepEqual(cleanStore(JSON.parse(JSON.stringify(s))), s);
});

test('vastustajan asu erottuu aina omasta', () => {
  const plain: Kit[] = RIVALS.map((r) => r.kit);
  for (const home of [...PRESETS.map((p) => p.kit), ...plain]) for (const r of RIVALS) assert.ok(!clash(home, awayKit(home, r.kit)), `${home.jersey.toString(16)} ${r.name}`);
});

test('näppäimet: vaihto, päällekkäisyys ja viallinen tallennus', () => {
  const k = { ...DEFAULT_KEYS };
  assert.ok(bind(k, 'pass', 'KeyL')); assert.equal(k.pass, 'KeyL');
  assert.ok(bind(k, 'shoot', 'KeyL')); assert.equal(k.pass, 'KeyW'); // vaihtavat paikkaa
  assert.ok(!bind(k, 'lob', 'Escape')); assert.deepEqual(cleanKeys(k), k);
  assert.deepEqual(cleanKeys({ pass: 'KeyQ' }), DEFAULT_KEYS); assert.deepEqual(cleanKeys(7), DEFAULT_KEYS);
});
test('aikojen oletukset ovat samat asetuksissa ja säännöissä', () => {
  for (const m of [1, 2, 3]) assert.deepEqual(rulesFor(m, defaultTimes()), defaultRules(m));
});

test('vanha 5 sekunnin oletuslaskuri lyhenee kerran, itse valittu säilyy', () => {
  assert.equal(cleanStore({ times: { ...defaultTimes(), draw: 5 } }).times.draw, 2);
  assert.equal(cleanStore({ version: 2, times: { ...defaultTimes(), draw: 5 } }).times.draw, 5);
});

test('tuomarin asu erottuu molemmista joukkueista ja on tavallisesti keltainen', async () => {
  const { REF_KITS, refereeKit, SWATCHES } = await import('../src/teams.ts');
  const used = new Map<number, number>();
  for (const home of [...PRESETS.map((p) => p.kit), ...SWATCHES.map((c) => ({ ...HOME_KIT, jersey: c, sleeves: c, socks: c }))]) for (const r of RIVALS) {
    const away = awayKit(home, r.kit), ref = refereeKit(home, away); used.set(ref.jersey, (used.get(ref.jersey) ?? 0) + 1);
    for (const k of [home, away]) assert.ok([k.jersey, k.sleeves, ...(['hoops', 'stripes', 'halves', 'quarters'].includes(k.pattern) ? [k.second] : [])].every((c) => !clash(ref, { ...HOME_KIT, jersey: c })), `${r.name} ${ref.jersey.toString(16)} ${k.jersey.toString(16)}`);
  }
  console.log('tuomarin asut', JSON.stringify([...used].map(([c, n]) => [c.toString(16), n])));
  assert.equal(refereeKit(HOME_KIT, RIVALS[0].kit), REF_KITS[0]);
  for (const name of ['Kivikosken Kiri', 'Hiekkaharjun Hurjat']) assert.notEqual(refereeKit(HOME_KIT, RIVALS.find((r) => r.name === name)!.kit), REF_KITS[0]);
});

test('turnauskaavio: ottelut jatkuvat oikeaan paikkaan ja oma reitti kulkee katkeamatta loppuun', () => {
  for (const f of FORMATS.filter((q) => q.kind === 'cup')) for (let seed = 1; seed <= 20; seed++) {
    const s = createSeason(f.id, 'normal', 2, seed * 577), size = f.knockout / 2, wins = seed % 5; let n = 0;
    for (;;) {
      const tree = bracket(s), game = myGame(s); assert.deepEqual(tree.map((r) => r.cells.length), Array.from({ length: Math.log2(f.knockout) }, (_, i) => size >> i)); assert.equal(tree.at(-1)!.name, 'Loppuottelu');
      tree.forEach((r, i) => { assert.ok(r.cells.filter((c) => c.mine).length <= 1);
        r.cells.forEach((c, k) => { if (i && c.game) assert.deepEqual([c.a.team, c.b.team], [k * 2, k * 2 + 1].map((q) => winnerOf(tree[i - 1].cells[q].game!))); if (!i && !c.game) assert.ok(c.a.from && c.b.from && c.a.from[0] !== c.b.from[0]); }); });
      const way = tree.map((r) => r.cells.find((c) => c.mine)?.mine ?? null), at = tree.map((r) => r.cells.findIndex((c) => c.mine));
      at.forEach((k, i) => { if (i && k >= 0 && at[i - 1] >= 0) assert.equal(k, at[i - 1] >> 1); });
      if (game && s.rounds[s.round].knockout) { assert.equal(way.filter((q) => q === 'next').length, 1); assert.ok(!way.includes(null)); assert.equal(tree.flatMap((r) => r.cells).find((c) => c.mine === 'next')!.game, game); }
      else if (game) assert.ok(way.every((q) => q === null) || way.every((q) => q === 'ahead'));
      if (!game) { assert.ok(!way.includes('ahead') && !way.includes('next')); if (s.winner === 0) assert.ok(way.every((q) => q === 'past')); break; }
      if (n++ < wins + (f.groups ? 2 : 0)) recordGame(s, 6, 1); else recordGame(s, 1, 6);
    }
  }
});
