import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, emptyStat, type Team, type World } from '../src/sim.ts';
import { BenchView } from '../src/bench.ts';
import { CEREMONY, Ceremony, PARTY, bestPlayer, merits } from '../src/ceremony.ts';
import { turnWorld } from '../src/duel.ts';
import { FLOORS, rinkDistance } from '../src/config.ts';
import { FORMATS } from '../src/season.ts';
import { TROPHIES, trophyParts } from '../src/trophy.ts';
import { RIVALS } from '../src/teams.ts';
import { cleanStore } from '../src/store.ts';

const stat = (w: World, team: Team, n: number, s: Partial<ReturnType<typeof emptyStat>>) => { w.stats[team][n] = { ...emptyStat(), ...s }; };
function begin(change: (w: World) => void = () => {}) {
  const w = createWorld(), bench = new BenchView(), c = new Ceremony(); w.draw = null; w.over = true; change(w); bench.update(w);
  c.start(w, bench.list(), w.players.map(() => ({ x: 0, y: 0 })), bestPlayer(w)); return { w, c };
}

test('paras pelaaja: tehopisteet, maalivahdin torjunnat ja sama valinta molemmille kaksinpelissä', () => {
  const w = createWorld(), n = (i: number) => w.players[i].number; w.score = { home: 3, away: 1 }; w.onGoal = { home: 8, away: 5 };
  stat(w, 'home', n(1), { goals: 2, assists: 1, shots: 4 }); stat(w, 'away', n(7), { goals: 1, shots: 3 });
  let b = bestPlayer(w); assert.deepEqual([b.team, b.number], ['home', n(1)]); assert.equal(merits(b), '2 maalia, 1 syöttö, 4 laukausta kohti maalia');
  const bench = w.bench.away[0].number; stat(w, 'away', bench, { goals: 4, shots: 5 }); b = bestPlayer(w); assert.deepEqual([b.team, b.number], ['away', bench], 'penkillä oleva ja hävinneen pelaajakin käy');
  w.stats = { home: {}, away: {} }; w.score = { home: 1, away: 0 }; w.onGoal = { home: 3, away: 14 }; stat(w, 'home', n(1), { goals: 1, shots: 1 });
  b = bestPlayer(w); assert.ok(b.keeper && b.team === 'home'); assert.equal(merits(b), '14 torjuntaa');
  // Täysin tasainen ottelu: vieraan käännetty tilanne antaa saman pelaajan
  const even = createWorld(); for (const t of ['home', 'away'] as Team[]) stat(even, t, even.players[t === 'home' ? 1 : 7].number, { goals: 5, shots: 5 }); even.score = { home: 5, away: 5 }; even.onGoal = { home: 5, away: 5 };
  const host = bestPlayer(even, 'home'), guest = bestPlayer(turnWorld(even), 'away'); assert.notEqual(host.team, guest.team); assert.equal(host.number, guest.number);
  assert.equal(merits({ ...host, stat: emptyStat() }), 'Vahvaa työtä koko ottelun');
});

test('kättelyjono: jokainen kättelee jokaisen vastustajan ja sitten palkitaan paras', () => {
  const { w, c } = begin((q) => { q.players[2].y = 18; q.players[2].x = 0.3; }); assert.equal(c.actors.length, 23); assert.ok(c.busy);
  const met = new Map(c.actors.map((a) => [a, new Set<number>()])); let t = 0;
  while (c.stage === 'shake' && t < 30) {
    assert.equal(c.update(1 / 60), false); t += 1 / 60;
    for (const a of c.actors) if (a.act === 'shake') { met.get(a)!.add(c.actors.filter((f) => f.team !== a.team && f.team !== 'ref').sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))[0].number); assert.ok(rinkDistance(a.x, a.y) < 0.2); }
  }
  console.log('kättely kesti', t.toFixed(1), 's'); assert.ok(t > 6 && t < 14);
  for (const [a, s] of met) assert.equal(s.size, a.team === 'ref' ? 0 : 11, `${a.team} ${a.number}`);
  let opened = 0, clock = 0; while (clock < 15) { if (c.update(1 / 60)) opened = clock; clock += 1 / 60; }
  assert.ok(Math.abs(opened - CEREMONY.best) < 0.1); assert.equal(c.stage, 'menu');
  const star = c.star()!; assert.ok(Math.hypot(star.x - CEREMONY.spot.x, star.y - CEREMONY.spot.y) < 0.01); assert.equal(star.act, 'cheer');
  assert.ok(c.actors.every((a) => (a.act === 'cheer') === (a.team === star.team)), 'oma joukkue juhlii'); assert.equal(w.score.home, 0);
});

test('ohitus yksi kerrallaan: kättely, palkitseminen, valikko; animaatio jatkuu', () => {
  const { c } = begin(); for (let k = 0; k < 30; k++) c.update(1 / 60);
  assert.equal(c.next(), false); assert.equal(c.stage, 'best'); assert.ok(c.busy); assert.equal(c.next(), true); assert.equal(c.stage, 'menu'); assert.ok(!c.busy && c.on);
  const y = c.star()!.y; c.update(0.1); assert.notEqual(c.star()!.y, y); assert.equal(c.next(), false); c.reset(); assert.ok(!c.on);
});

test('loukkaantunut jää penkille ja vajaa jono toimii', () => {
  const { c } = begin((w) => { w.bench.home[0].hurt = true; w.bench.home[1].hurt = true; }); assert.equal(c.actors.length, 21);
  for (let k = 0; k < 60 * 14; k++) c.update(1 / 60); assert.equal(c.stage, 'best');
});

test('hallit: yksi oranssi, yksi violetti, muutama harmaa, loput sinisiä; oman hallin saa valita', () => {
  const count = (name: string) => RIVALS.filter((r) => FLOORS[r.floor].name === name).length;
  assert.deepEqual(['Oranssi', 'Violetti', 'Harmaa', 'Sininen'].map(count), [1, 1, 3, 10]);
  assert.equal(cleanStore({ floor: 4 }).floor, 4); assert.equal(cleanStore({}).venue, 'any'); assert.equal(cleanStore({ venue: 'away' }).venue, 'away'); assert.equal(cleanStore({ venue: 'x' }).venue, 'any');
});

test('pokaalijuhlat: pokaali kiertää, hävinneet lysähtävät, ohitus kysyy varmistuksen', () => {
  const w = createWorld(), bench = new BenchView(), c = new Ceremony(); w.draw = null; w.over = true; w.score.home = 1; bench.update(w);
  c.start(w, bench.list(), w.players.map(() => ({ x: 0, y: 0 })), bestPlayer(w), { sad: true });
  assert.equal(c.trophy, null); c.next(); c.next(); assert.equal(c.stage, 'trophy'); assert.ok(c.busy && c.cup);
  assert.equal(c.next(), false); assert.ok(c.asking); assert.equal(c.stage, 'trophy'); for (let k = 0; k < 60 * (PARTY.sure + 0.2); k++) c.update(1 / 60); assert.ok(!c.asking, 'kysymys vanhenee');
  c.next(); c.stay(); assert.ok(!c.asking);
  const lifted = new Set<number>(), acts = new Set<string>(); let ended = 0;
  for (let k = 0; k < 60 * 40; k++) {
    if (c.update(1 / 60)) ended++;
    for (const a of c.actors) { assert.ok(rinkDistance(a.x, a.y) < 0.6 || k < 600); if (a.act === 'lift') { assert.equal(a.team, 'home'); lifted.add(a.number); } if (k === 900 && a.team === 'away') acts.add(a.act); }
    assert.ok(c.actors.filter((a) => a.act === 'lift').length <= 1);
  }
  assert.equal(ended, 1); assert.equal(c.stage, 'menu'); assert.ok(lifted.size >= 5); assert.deepEqual([...acts].sort(), ['face', 'lean', 'lie', 'sit', 'slump']);
  c.start(w, bench.list(), w.players.map(() => ({ x: 0, y: 0 })), bestPlayer(w), { sad: false }); c.raise(); c.next(); assert.equal(c.next(), true); assert.equal(c.stage, 'menu'); assert.ok(!c.busy);
});

test('jokaisella turnauksella ja sarjalla on oma pokaali', () => {
  const looks = FORMATS.map((f) => { assert.ok(TROPHIES[f.id], f.id); const p = trophyParts(f.id); assert.ok(p.parts.every(([x, y]) => x >= 0 && y >= 0 && x < p.w && y < p.h), f.id); return JSON.stringify(p.parts); });
  assert.equal(new Set(looks).size, FORMATS.length); assert.equal(new Set(Object.values(TROPHIES).map((t) => t.name)).size, FORMATS.length);
});
