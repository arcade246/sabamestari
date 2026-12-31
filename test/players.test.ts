import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyStat, createWorld, newGame, defaultRules, step, startRestart, type Input, type Team } from '../src/sim.ts';
import { KEEPER_CARD, addMatch, cleanRoster, defaultRoster, setNumber } from '../src/players.ts';
import { cleanStore } from '../src/store.ts';
import { RIVALS } from '../src/teams.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
const sum = (a: { [k: string]: any }[], k: string) => a.reduce((t, s) => t + s[k], 0);

test('jokaisella joukkueella on 11 eri numeroista pelaajaa ja 1-2 ulkomaalaista, nimet eivät toistu', () => {
  const all: string[] = [];
  for (let c = -1; c < RIVALS.length; c++) {
    const r = defaultRoster(c); all.push(...r.map((p) => p.name));
    assert.equal(r.length, 11); assert.equal(new Set(r.map((p) => p.number)).size, 11);
    assert.ok(r.every((p) => p.number >= 1 && p.number <= 99 && /^\S+ \S+$/.test(p.name)), r.map((p) => p.name).join());
  }
  assert.equal(new Set(all).size, all.length);
});

test('numero vaihtaa paikkaa varatun kanssa, vialliset tallennukset korjautuvat', () => {
  const r = defaultRoster(-1), [a, b] = [r[0].number, r[1].number];
  assert.equal(setNumber(r, 0, b), 1); assert.deepEqual([r[0].number, r[1].number], [b, a]);
  for (const bad of [0, 100, 1.5, NaN]) setNumber(r, 0, bad);
  assert.equal(r[0].number, b);
  const c = cleanRoster([{ name: '  Uusi   Nimi ', number: 77, goals: 4, games: -1 }, { name: '', number: 77 }, 'x'], -1);
  assert.equal(c[0].name, 'Uusi Nimi'); assert.equal(c[0].number, 77); assert.equal(c[0].goals, 4); assert.equal(c[0].games, 0);
  assert.equal(new Set(c.map((p) => p.number)).size, 11); assert.equal(c[1].name, defaultRoster(-1)[1].name);
  const s = cleanStore({ name: 'Vanha' }); assert.equal(s.roster.length, 11); assert.equal(s.rivals.length, RIVALS.length);
  assert.deepEqual(cleanStore(JSON.parse(JSON.stringify(s))), s);
});

test('ottelun tilastot täsmäävät tuloksiin ja siirtyvät kortteihin', () => {
  let goals = 0, assists = 0, onGoal = 0, tries = 0, pens = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const cards = { home: defaultRoster(-1), away: defaultRoster(seed) }, w = createWorld(); w.autopilot = true; w.seed = seed * 7919;
    newGame(w, true, { rules: defaultRules(1), numbers: { home: cards.home.map((c) => c.number), away: cards.away.map((c) => c.number) } });
    assert.equal(w.players[KEEPER_CARD + 6].number, cards.away[KEEPER_CARD].number);
    let had = 0, seen = new Set<unknown>(), was = 0;
    for (let k = 0; k < 60000 && !w.over; k++) {
      step(w, idle);
      for (const p of w.penalties) if (!seen.has(p)) { seen.add(p); had++; }
      const now = w.score.home + w.score.away;
      if (now > was) { was = now; assert.ok(w.goal && w.goal.assist !== w.goal.by); assert.equal(w.goal!.team, w.event!.team); }
    }
    assert.ok(w.over); let p = 0;
    for (const team of ['home', 'away'] as Team[]) {
      const st = Object.values(w.stats[team]);
      assert.equal(sum(st, 'goals'), w.score[team]); assert.equal(sum(st, 'shots'), w.onGoal[team]);
      const foe = team === 'home' ? 'away' : 'home', g = w.stats[team][w.players[KEEPER_CARD + (team === 'home' ? 0 : 6)].number]; assert.deepEqual([g?.conceded ?? 0, (g?.saves ?? 0) + (g?.conceded ?? 0)], [w.score[foe], w.onGoal[foe]], 'maalivahdin torjunnat ja päästetyt');
      assert.ok(w.onGoal[team] >= w.score[team] && st.every((s) => s.shots >= s.goals));
      assert.ok(Object.keys(w.stats[team]).every((n) => cards[team].some((c) => c.number === Number(n))));
      addMatch(cards[team], w, team);
      assert.equal(sum(cards[team], 'goals'), w.score[team]); assert.ok(cards[team].every((c) => c.games === 1));
      goals += w.score[team]; assists += sum(st, 'assists'); onGoal += w.onGoal[team]; tries += w.shots[team]; p += sum(st, 'penalties');
    }
    assert.equal(p, had); pens += p;
  }
  console.log('tilastot', JSON.stringify({ goals, assists, onGoal, tries, pens }));
  assert.ok(assists > goals * 0.3 && assists <= goals && onGoal < tries);
});

test('syöttö ja maali kirjataan oikeille, torjuttu laukaus lasketaan kerran', () => {
  const w = createWorld(false), [passer, scorer] = [w.players[0], w.players[1]];
  Object.assign(passer, { x: -4, y: -9 }); Object.assign(scorer, { x: 1, y: -10, facing: -Math.PI / 2 });
  w.players[11].x = 6; w.players[11].noTouch = 99;
  Object.assign(w.ball, { x: -4, y: -9.6, owner: 0, last: 'home' }); w.chain.home = [passer.number]; w.controlled = 0;
  for (let k = 0; k < 3; k++) step(w, { ...idle, x: 1, y: -0.2, passLow: true });
  step(w, { ...idle, x: 1, y: -0.2 });
  for (let k = 0; k < 60 && w.ball.owner !== 1; k++) step(w, idle);
  assert.equal(w.ball.owner, 1);
  for (let k = 0; k < 12; k++) step(w, { ...idle, y: -1, shoot: true });
  for (let k = 0; k < 60 && w.goalTimer <= 0; k++) step(w, { ...idle, y: -1 });
  assert.deepEqual(w.goal, { team: 'home', by: scorer.number, assist: passer.number });
  assert.deepEqual(w.stats.home[scorer.number], { ...emptyStat(), goals: 1, shots: 1 });
  assert.equal(w.onGoal.home, 1);
  startRestart(w, 'home', 5, 0, null, 'free'); assert.deepEqual(w.chain.home, []);
});

test('mainokset ovat pois ja lukittu, vaikka vanha tallennus sanoisi muuta', async () => {
  const { ADS, cleanStore } = await import('../src/store.ts');
  assert.equal(ADS, false); assert.equal(cleanStore({}).ads, false); assert.equal(cleanStore({ ads: true }).ads, false);
});

test('oma joukkue arvotaan kahdensadan pelaajan listalta', async () => {
  const { POOL, drawNames } = await import('../src/players.ts');
  assert.equal(POOL.length, 200); assert.equal(new Set(POOL).size, 200); assert.equal(new Set(POOL.map((n) => n.split(' ').at(-1))).size, 200, 'eri sukunimet tulostauluun');
  const rivals = new Set(RIVALS.flatMap((_, i) => defaultRoster(i).map((c) => c.name)));
  for (const n of POOL) { assert.ok(/^\S+ \S+$/.test(n) && n.length <= 22, n); assert.ok(!rivals.has(n), n); }
  const seen = new Set<string>();
  for (let k = 0; k < 300; k++) { const r = drawNames(); assert.equal(new Set(r).size, 13); r.forEach((n) => seen.add(n)); }
  assert.equal(seen.size, 200, 'kaikki voivat tulla'); assert.equal(drawNames(() => 0.999999).length, 13);
});

test('ensimmäinen käynnistys: uusi pelaaja valitsee joukkueen, vanha tallennus säilyy', async () => {
  const { PRESETS, drawLooks } = await import('../src/teams.ts'), looks = new Set<string>();
  assert.equal(PRESETS.length, 20); assert.equal(new Set(PRESETS.map((p) => p.name)).size, 20);
  for (let k = 0; k < 500; k++) { const l = drawLooks(); assert.equal(new Set(l.map((s) => s.kit.pattern)).size, 4); assert.equal(new Set(l.map((s) => s.kit.jersey)).size, 4); l.forEach((a) => looks.add(a.name)); }
  assert.equal(looks.size, 20, 'jokainen asu voi tulla');
  assert.equal(cleanStore({}).setup, false); assert.equal(cleanStore({}).stats, true); assert.equal(cleanStore({ stats: false }).stats, false);
  assert.equal(cleanStore({ level: 'easy' }).setup, false); assert.equal(cleanStore({ setup: true }).setup, true);
  assert.equal(cleanStore({ name: 'Omat' }).setup, true); assert.equal(cleanStore({ kit: PRESETS[1].kit }).setup, true);
  const roster = defaultRoster(-1); roster[0].games = 1; assert.equal(cleanStore({ roster }).setup, true);
  assert.deepEqual(cleanStore(JSON.parse(JSON.stringify(cleanStore({})))), cleanStore({}));
});
