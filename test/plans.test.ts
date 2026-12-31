import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, defaultRules, newGame, step, type Input, type Team, type World } from '../src/sim.ts';
import { ATTACK_IDS, BASIC, DEFENCES, DEFENCE_IDS, PICKS, addFree, planOf, REACT, cleanPlan, planGoal, planHint, planHunters, rethink, setPlan, planWaits, posts, stations, type Plan } from '../src/plans.ts';
import { PlanDemo } from '../src/planDemo.ts';
import { RIVALS } from '../src/teams.ts';
import { hunters } from '../src/ai.ts';
import { turnWorld } from '../src/duel.ts';
import { cleanStore } from '../src/store.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
const both = { home: BASIC, away: BASIC };
function match(seed: number, plans?: Record<Team, Plan | null>) {
  const w = createWorld(false); w.seed = seed; w.autopilot = true;
  newGame(w, true, { level: 'hard', rules: defaultRules(1), plans });
  return w;
}
/** Koti pitää palloa pelaajalla `owner`, vastustajat seisovat kaukana. */
function hold(w: World, owner: number, x: number, y: number, seconds: number, each: (w: World) => void = () => {}) {
  w.draw = null; w.autopilot = false; w.controlled = owner;
  for (let k = 0; k < seconds * 60; k++) {
    w.players.slice(6, 11).forEach((p, i) => Object.assign(p, { x: (i - 2) * 2, y: -1.5, vx: 0, vy: 0, noTouch: 9 }));
    Object.assign(w.players[owner], { x, y, vx: 0, vy: 0 }); w.players.forEach((p) => { p.energy = 1; });
    Object.assign(w.ball, { owner, x, y: y - 0.7, z: 0, last: 'home' });
    step(w, idle); each(w);
  }
  return w;
}

test('oletus on Tasapaino, vanha valinta säilyy ja uusi ottelu tyhjentää taktiikat', () => {
  const pick = (v: unknown) => cleanStore(v).tactic; assert.deepEqual([pick({}).pick, cleanStore({}).mateTactic.pick, pick({ tactic: { pick: 'x' } }).pick, pick({ tactics: false, plan: { attack: 'wide', defence: '221' } }).pick], ['balance', 'balance', 'balance', 'balance']);
  assert.equal(pick({ tactics: true, plan: { attack: 'direct', defence: '122' } }).pick, 'wall', 'vanha valinta säilyy');
  const own = pick({ tactics: true, plan: { attack: 'overload', defence: '221' } }); assert.deepEqual([own.pick, planOf(own)], ['own', { attack: 'overload', defence: '221' }]);
  assert.equal(planOf({ pick: 'free', own: BASIC }), null); assert.deepEqual(planOf(cleanStore({}).tactic), BASIC); assert.deepEqual(pick({ tactic: { pick: 'free', own: own.own } }), { pick: 'balance', own: own.own }, 'julkaistussa pelissä ei ole paikallista taktiikkaa');
  addFree('Lisä', 'x'); assert.equal(PICKS.at(-1)!.id, 'own'); assert.equal(pick({ tactic: { pick: 'free', own } }).pick, 'free'); PICKS.splice(PICKS.findIndex((p) => p.id === 'free'), 1);
  const w = match(5, both);
  assert.ok(w.plan.home && w.plan.away);
  newGame(w, true); assert.deepEqual(w.plan, { home: null, away: null });
});

test('ilman kuvioita peli kulkee täsmälleen samoin kuin ilman valintaa', () => {
  const a = match(77), b = match(77, { home: null, away: null });
  for (let k = 0; k < 2400; k++) { step(a, idle); step(b, idle); }
  assert.deepEqual([a.seed, a.ball, a.players.map((p) => [p.x, p.y])], [b.seed, b.ball, b.players.map((p) => [p.x, p.y])]);
});

test('sama siemen antaa saman ottelun myös taktiikoilla', () => {
  const a = match(31, both), b = match(31, both);
  for (let k = 0; k < 2400; k++) { step(a, idle); step(b, idle); }
  assert.deepEqual([a.seed, a.ball.x, a.score], [b.seed, b.ball.x, b.score]);
});

test('Kierto: enintään kaksi juoksee, tehtävät ovat eri pelaajilla ja joku varmistaa', () => {
  for (const [owner, x, y] of [[3, -7, 9], [1, 2, 0], [2, 8, -14]]) {
    let runs = 0, most = 0;
    const w = hold(match(9, both), owner, x, y, 8, (q) => {
      const s = q.plan.home!, jobs = Object.values(s.jobs);
      runs += s.runs.length > 0 ? 1 : 0; most = Math.max(most, s.runs.length);
      assert.equal(new Set(jobs).size, jobs.length); assert.ok(jobs.includes('last'));
      assert.ok(!s.runs.some((r) => r.by === owner));
    });
    assert.ok(most >= 1 && most <= 2, `juoksuja ${most}`); assert.ok(runs > 60);
    assert.ok(Math.max(...w.players.slice(0, 5).map((p) => p.y)) > y + 2, 'joku on palloa alempana');
  }
});

test('Kierto: puolustajan juostua ylös toinen täyttää alimman paikan', () => {
  const w = match(4, both);
  hold(w, 3, -6, 5, 3);
  const s = w.plan.home!;
  s.runs = [{ by: 4, to: { x: 7.8, y: -15 }, t: 0, wait: 0 }]; s.key = ''; s.next = w.time + 9;
  hold(w, 3, -6, 5, 2.5);
  const last = Number(Object.keys(s.jobs).find((n) => s.jobs[+n] === 'last'));
  assert.ok(last !== 4 && last < 3, `alin on ${last}`);
  assert.ok(w.players[last].y > w.players[4].y + 6, 'hyökkääjä varmistaa ja pakki on ylhäällä');
});

test('paikat pysyvät kentällä ja peilautuvat puolen mukaan', () => {
  for (const at of ATTACK_IDS) for (const df of DEFENCE_IDS) for (let x = -9; x <= 9; x += 3) for (let y = -18; y <= 18; y += 3) for (const s of [1, -1] as const) {
    const a = stations({ x, y }, s, at), b = stations({ x: -x, y }, -s as 1 | -1, at), c = posts({ x, y }, s, df), d = posts({ x: -x, y }, -s as 1 | -1, df);
    for (const [p, q] of [...Object.keys(a).map((k) => [a, b].map((o) => o[k as keyof typeof o])), ...Object.keys(c).map((k) => [c, d].map((o) => o[k as keyof typeof o]))]) {
      assert.ok(Math.abs(p.x) <= 9.5 && Math.abs(p.y) <= 16, `${x},${y}: ${p.x},${p.y}`);
      assert.ok(Math.abs(p.x + q.x) < 1e-9 && Math.abs(p.y - q.y) < 1e-9);
    }
  }
});

test('2-1-2: syvällä olevaa palloa ei karvata, paitsi heti menetyksen jälkeen', () => {
  const w = match(3, both); w.time = 50;
  assert.ok(planWaits(w, 'home', { x: 0, y: DEFENCES['212'].press - 1 })); assert.ok(!planWaits(w, 'home', { x: 0, y: DEFENCES['212'].press + 1 }));
  assert.ok(planWaits(w, 'away', { x: 0, y: -DEFENCES['212'].press + 1 }));
  w.plan.home!.d.lost = 49; assert.ok(!planWaits(w, 'home', { x: 0, y: DEFENCES['212'].press - 1 }));
  w.plan.home = null; assert.ok(!planWaits(w, 'home', { x: 0, y: -16 }));
});

test('1-2-2 odottaa keskialueella, 2-2-1 karvaa kahdella vain ylhäällä', () => {
  const w = match(3, { home: { attack: 'direct', defence: '122' }, away: { attack: 'wide', defence: '221' } }); w.time = 50;
  assert.ok(planWaits(w, 'home', { x: 0, y: -8 }) && !planWaits(w, 'home', { x: 0, y: -2 }));
  assert.ok(!planWaits(w, 'away', { x: 0, y: 18 }));
  assert.equal(planHunters(w, 'away', { x: 0, y: 14 }), 2); assert.equal(planHunters(w, 'away', { x: 0, y: 0 }), 1);
  w.players[8].out = true; assert.equal(planHunters(w, 'away', { x: 0, y: 14 }), 1, 'vajaalla ei karvata kahdella');
  w.plan.away = null; assert.equal(hunters(w, 'away'), 1);
});

test('Leveä käyttää molemmat laidat, Ylikuorma kokoaa kolme samalle puolelle, Suorassa kaksi on kaukana ylhäällä', () => {
  const ball = { x: 6, y: 1 };
  const wide = Object.values(stations(ball, 1, 'wide')), over = Object.values(stations(ball, 1, 'overload')), direct = Object.values(stations(ball, 1, 'direct'));
  assert.ok(Math.max(...wide.map((q) => q.x), ball.x) - Math.min(...wide.map((q) => q.x)) > 14);
  assert.ok(over.filter((q) => q.x > 2).length >= 2 && over.some((q) => q.x < -7));
  assert.ok(direct.filter((q) => q.y < ball.y - 9).length >= 2);
});

test('valinta puhdistetaan, ja valmiit parit ja vastustajien tyylit ovat kelvollisia ja vaihtelevat', () => {
  assert.deepEqual(cleanPlan(undefined), BASIC); assert.deepEqual(cleanPlan({ attack: 'xx', defence: '221' }), { attack: 'rotate', defence: '221' });
  assert.deepEqual(cleanStore({ tactic: { pick: 'own', own: { attack: 'wide', defence: '122' } } }).tactic.own, { attack: 'wide', defence: '122' });
  for (const p of [...PICKS.flatMap((q) => q.plan ?? []), ...RIVALS.map((r) => r.style)]) assert.deepEqual(cleanPlan(p), { attack: p.attack, defence: p.defence });
  assert.deepEqual([new Set(RIVALS.map((r) => r.style.attack)).size, new Set(RIVALS.map((r) => r.style.defence)).size], [4, 3]);
});

test('tietokone vaihtaa tauolla tilanteen mukaan', () => {
  const like: Plan = { attack: 'overload', defence: '212' }, sure = () => 0;
  const at = (home: number, away: number, period: number) => { const w = match(5, { home: BASIC, away: like }); w.level = 'extreme'; w.period = period; w.score = { home, away }; return w; };
  assert.deepEqual(rethink(at(2, 0, 1), 'away', like, sure), { attack: 'direct', defence: '221' });
  assert.equal(rethink(at(0, 1, 2), 'away', like, sure).defence, '122');
  assert.deepEqual(rethink(at(1, 1, 1), 'away', like, sure), like);
  const w = at(1, 1, 1); w.plan.away!.hurt = { fast: 1, set: 0 }; assert.equal(rethink(w, 'away', like, sure).defence, '122');
  w.plan.away!.hurt = { fast: 0, set: 1 }; assert.equal(rethink(w, 'away', like, sure).defence, '221');
  w.plan.away!.hurt = { fast: 0, set: 0 }; w.shots = { home: 9, away: 1 }; assert.notEqual(rethink(w, 'away', like, sure).attack, 'overload');
  w.level = 'easy'; assert.deepEqual(rethink(w, 'away', like, () => REACT.easy), like, 'helpolla usein ennallaan');
});

test('maalin syntytapa muistetaan ja vihje kertoo vain muutoksesta', () => {
  const w = match(5, both); w.time = 100;
  w.plan.home!.won = 97; planGoal(w, 'home'); w.plan.home!.won = 80; planGoal(w, 'home');
  assert.deepEqual(w.plan.away!.hurt, { fast: 1, set: 1 }); assert.deepEqual(w.plan.home!.hurt, { fast: 0, set: 0 });
  w.shots = { home: 7, away: 3 }; setPlan(w, 'away', PICKS[1].plan!); assert.deepEqual([w.plan.away!.shots, w.plan.away!.hurt.fast], [[3, 7], 0]);
  assert.equal(planHint(BASIC, BASIC), ''); assert.match(planHint(BASIC, { attack: 'direct', defence: '221' }), /karvaa kahdella ylhäällä ja hakee nopeita/);
});

test('kenttäkuva: kaikki pysyvät kentällä ja liikkuvat jokaisessa taktiikassa', () => {
  for (const attack of ATTACK_IDS) for (const defence of DEFENCE_IDS) for (const own of [true, false]) {
    const d = new PlanDemo(own, { attack, defence }), from = d.men.map((p) => ({ ...p })); let far = 0;
    for (let k = 0; k < 900; k++) {
      d.step(1 / 60); d.men.forEach((p, n) => { assert.ok(Math.abs(p.x) <= 10 && Math.abs(p.y) <= 19); far = Math.max(far, Math.hypot(p.x - from[n].x, p.y - from[n].y)); });
    }
    assert.ok(far > 5);
  }
});

test('vieraan näkymä vaihtaa taktiikat päikseen', () => {
  const w = match(3, { home: BASIC, away: null }), v = turnWorld(w);
  assert.equal(v.plan.home, null); assert.equal(v.plan.away, w.plan.home);
});

test('kokonaiset ottelut taktiikoilla: pelaajat pysyvät kentällä ja molemmat pääsevät vetämään', () => {
  let shots = [0, 0];
  for (const [n, attack] of ATTACK_IDS.entries()) {
    const w = match(11 + n, { home: { attack, defence: DEFENCE_IDS[n % 3] }, away: { attack: ATTACK_IDS[(n + 1) % 4], defence: DEFENCE_IDS[(n + 1) % 3] } });
    for (let k = 0; k < 40000 && !w.over; k++) {
      step(w, idle);
      if (k % 30 === 0) for (const p of w.players) assert.ok(Number.isFinite(p.x) && Math.abs(p.y) < 20.5);
    }
    assert.ok(w.over); shots = [shots[0] + w.shots.home, shots[1] + w.shots.away];
  }
  assert.ok(shots[0] > 8 && shots[1] > 8, String(shots));
});
