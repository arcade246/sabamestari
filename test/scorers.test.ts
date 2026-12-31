import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMATS, cleanSeason, createSeason, formatOf, myGame, opponentOf, recordGame, scorers, simulateMine, starsOf, winChance, type Lines, type Season, inPlay } from '../src/season.ts';
import { RIVALS } from '../src/teams.ts';

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0), mean = (a: number[]) => sum(a) / a.length;
const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };
const goalsOf = (s: Season, team: number, all: boolean) => sum(s.rounds.filter((r) => all || !r.knockout).flatMap((r) => r.games.map((g) => (g.ga !== null && (g.a === team || g.b === team) ? inPlay(g, team) : 0))));

test('muut ottelut: keskimäärin 8 maalia ja reilu hajonta', () => {
  const total: number[] = []; let draws = 0, big = 0;
  for (let k = 1; k <= 400; k++) { const s = createSeason('sarja12', 'normal', 2, k * 7919); while (myGame(s)) recordGame(s, 3, 3);
    for (const r of s.rounds) for (const g of r.games) if (g.a && g.b) { total.push(g.ga! + g.gb!); if (g.ga === g.gb) draws++; if (Math.abs(g.ga! - g.gb!) >= 5) big++; } }
  const q = [...total].sort((a, b) => a - b), n = total.length;
  console.log('maaleja', mean(total).toFixed(2), '±', sd(total).toFixed(2), '5-95 %', q[n * 0.05 | 0], q[n * 0.95 | 0], 'tasan', (draws / n).toFixed(3), 'ero ≥5', (big / n).toFixed(3));
  assert.ok(Math.abs(mean(total) - 8) < 0.2); assert.ok(sd(total) > 3.6 && sd(total) < 4.6);
});

test('pörssin maalit täsmäävät otteluihin kaikissa muodoissa, myös simuloiden ja tallennuksen yli', () => {
  for (const f of FORMATS) for (let seed = 1; seed <= 12; seed++) {
    let s = createSeason(f.id, 'normal', 2, seed * 313);
    while (myGame(s)) { if (seed % 2) simulateMine(s); else recordGame(s, 4, 1); s = cleanSeason(JSON.parse(JSON.stringify(s)))!; }
    assert.notEqual(s.winner, null); const all = formatOf(s).kind === 'cup';
    s.teams.forEach((_, t) => {
      const rows = scorers(s, t); assert.equal(rows.length, t ? 11 : 13); assert.equal(sum(rows.map((q) => q.goals)), goalsOf(s, t, all));
      assert.ok(sum(rows.map((q) => q.assists)) <= sum(rows.map((q) => q.goals))); if (t) assert.equal(new Set(rows.map((q) => q.games)).size, 1); else assert.equal(sum(rows.map((q) => q.games)) % 11, 0, 'joka ottelussa pelaa 11');
    });
    const list = scorers(s); assert.ok(list.every((q, i) => !i || list[i - 1].points >= q.points)); assert.equal(s.since, 0);
  }
});

test('pelatun ottelun tekijät tulevat pelistä', () => {
  const s = createSeason('sarja6', 'normal', 2, 5), foe = opponentOf(myGame(s)!), none = (): Lines => Array.from({ length: 11 }, () => [0, 0]);
  const mine = none(), theirs = none(); mine[3] = [3, 0]; mine[5] = [0, 1]; theirs[8] = [1, 0]; recordGame(s, 3, 1, false, { mine, theirs });
  assert.deepEqual(s.scorers[0][3], [1, 3, 0]); assert.deepEqual(s.scorers[0][5], [1, 0, 1]); assert.deepEqual(s.scorers[0][0], [1, 0, 0]); assert.deepEqual(s.scorers[foe][8], [1, 1, 0]);
  assert.equal(starsOf(s, 0)[0], 3, 'oman joukkueen paras on simuloinnin tähti');
});

test('oman ottelun simulointi: voitto tähtien eron mukaan, sarjassa tasapeli 20 %, pudotuspelissä ei koskaan', () => {
  const seen = new Map<number, number[]>(), ko: number[] = [], total: number[] = []; let draws = 0, n = 0;
  for (let k = 1; k <= 6000; k++) {
    const s = createSeason('sarja12', 'normal', 2, k * 101), g = myGame(s)!, id = s.teams[opponentOf(g)], f = simulateMine(s)!, d = f.a === 0 ? f.ga! - f.gb! : f.gb! - f.ga!;
    assert.equal(f.sim, true); seen.set(id, [...(seen.get(id) ?? []), d > 0 ? 1 : 0]); if (!d) draws++; n++; total.push(f.ga! + f.gb!);
    if (k % 3 === 0) { const c = createSeason('cup16', 'normal', 2, k * 77), q = simulateMine(c)!; assert.notEqual(q.ga, q.gb); ko.push((q.a === 0) === (q.ga! > q.gb!) ? 1 : 0); }
  }
  const all = mean([...seen.values()].flat()); console.log('simuloitu voitto', all.toFixed(3), 'tasan', (draws / n).toFixed(3), 'pudotuspeli', mean(ko).toFixed(3), 'maaleja', mean(total).toFixed(2), '±', sd(total).toFixed(2), 'paras/heikoin', mean(seen.get(0)!).toFixed(2), mean(seen.get(14)!).toFixed(2));
  assert.ok(all > 0.48 && all < 0.6); assert.ok(Math.abs(draws / n - 0.2) < 0.02); assert.ok(Math.abs(mean(ko) - all - 0.1) < 0.04);
  assert.ok(mean(seen.get(14)!) - mean(seen.get(0)!) > 0.3);
  const s = createSeason('sarja12', 'normal', 2, 1), g = myGame(s)!; for (const [i, p] of [[0, 0.27], [14, 0.65]]) { s.teams[opponentOf(g)] = i; assert.ok(Math.abs(winChance(s, g) - p) < 0.01, RIVALS[i].name); }
  const was = winChance(s, g); s.squad.form.fill(1); assert.ok(winChance(s, g) > was, 'vire auttaa');
  const a = createSeason('sarja6', 'normal', 2, 9), b = cleanSeason(JSON.parse(JSON.stringify(a)))!; simulateMine(a); simulateMine(b); assert.deepEqual(a, b, 'sivun päivitys ei anna uutta arvontaa');
});

test('kärki erottuu: 11 ottelun sarjassa paras saa noin 20 pistettä', () => {
  const top: number[] = [], share: number[] = [];
  for (let k = 1; k <= 200; k++) { const s = createSeason('sarja12', 'normal', 2, k * 37); while (myGame(s)) simulateMine(s); const [q] = scorers(s); top.push(q.points); share.push(Math.max(...scorers(s, 1).map((p) => p.goals)) / goalsOf(s, 1, true)); }
  console.log('pörssin voittaja', mean(top).toFixed(1), '±', sd(top).toFixed(1), 'joukkueen parhaan osuus maaleista', mean(share).toFixed(2)); assert.ok(mean(top) > 16 && mean(top) < 28);
});

test('vanha tallennus ilman tekijöitä jatkuu ja pörssi alkaa seuraavasta kierroksesta', () => {
  const s = createSeason('sarja6', 'normal', 2, 5); recordGame(s, 2, 1); recordGame(s, 2, 1);
  const old = JSON.parse(JSON.stringify(s)); delete old.scorers; delete old.since; const c = cleanSeason(old)!;
  assert.equal(c.since, 2); assert.equal(sum(scorers(c).map((q) => q.points)), 0); recordGame(c, 3, 0); assert.ok(scorers(c, 0)[0].games === 1); assert.deepEqual(c.rounds.slice(0, 2), s.rounds.slice(0, 2));
});
