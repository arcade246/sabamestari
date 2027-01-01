import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step, startRestart, KEEPER, LEVELS, DT, type Input, type Team, type World } from '../src/sim.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
const run = (w: World, i: Input, n: number) => { for (let k = 0; k < n; k++) step(w, i); };

/** Tekoäly vetää kohdasta y (hyökkäyssuunnassa), palauttaa maalien osuuden kaikista vedoista. */
function goalRate(y: number, tune: Partial<typeof KEEPER> = {}) {
  const old = { ...KEEPER }; Object.assign(KEEPER, tune);
  let goals = 0, n = 0, saves = 0, rebounds = 0;
  for (const x of [-3, 0, 3]) for (const hold of [0.18, 0.5]) for (const ix of [-1, 1]) for (let s = 1; s <= 30; s++) {
    const w = createWorld(false); w.seed = s * 7919 + n * 31;
    for (const q of w.players) if (q.team === 'away' && q.role !== 'G') { q.x = 9; q.y = 18; }
    for (const q of w.players.slice(0, 5)) if (q !== w.players[1]) { q.x = -9; q.y = 18; }
    const p = w.players[1]; Object.assign(p, { x, y: y + 1 }); Object.assign(w.ball, { x, y });
    run(w, { ...idle, y: -0.3 }, 20);
    for (let t = 0; t < hold; t += DT) step(w, { ...idle, x: ix * 0.6, y: -0.3, shoot: true });
    step(w, { ...idle, x: ix * 0.6, y: -0.3 }); n++;
    for (let k = 0; k < 90; k++) { step(w, idle); if (w.event) break; }
    if (w.event?.type === 'goal') goals++;
    if (w.event?.type === 'save') { saves++; if (w.ball.owner === null) rebounds++; }
  }
  Object.assign(KEEPER, old);
  return { goal: goals / n, rebound: rebounds / saves };
}

test('kolmannelta neljännekseltä maali useammin, läheltä harvemmin kuin ennen; torjunnat ovat yleensä reboundeja', () => {
  const before = { farSlip: 0, nearSlip: KEEPER.slip, nearLegs: KEEPER.legs, nearBody: 0, nearArm: 0, grabSlow: 0.55, grabFast: 0.25 };
  const r = { mid: goalRate(-5), midOld: goalRate(-5, before), near: goalRate(-12), nearOld: goalRate(-12, before) };
  console.log('paikat', JSON.stringify(r));
  assert.ok(r.mid.goal > r.midOld.goal * 1.3 && r.near.goal < r.nearOld.goal * 0.85);
  assert.ok(r.mid.rebound > 0.7);
});

function freeHit(team: Team, x: number, y: number, seed: number, autopilot = true) {
  const w = createWorld(); w.draw = null; w.autopilot = autopilot; w.seed = seed * 7919;
  w.players.forEach((p, i) => { if (p.role !== 'G') { p.x = ((i * 37) % 13) - 6; p.y = (team === 'home' ? -1 : 1) * (2 + ((i * 53) % 9)); } });
  startRestart(w, team, x, y, null, 'free');
  let n = 0; while (w.restart?.stage === 'setup' && n++ < 600) step(w, idle);
  return { w, n };
}

/** Etäisyys linjasta pallosta (a) pelaajaan (b). */
const off = (p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
};
const sides = (w: World, team: Team, taker: number) => ({
  mates: w.players.filter((p, i) => p.team === team && p.role !== 'G' && i !== taker), foes: w.players.filter((p) => p.team !== team && p.role !== 'G'),
});

test('lähivapari: kahden pelaajan polviasentomuuri, muut pallon alapuolella ja laukojille vapaat linjat', () => {
  for (const team of ['home', 'away'] as Team[]) for (const [x, y] of [[0, 8], [5, 9], [-4, 10], [8.5, 16.5]]) {
    const d = team === 'home' ? -1 : 1, { w, n } = freeHit(team, x, y * d, 3), r = w.restart!, goal = { x: 0, y: d * 16.5 };
    assert.ok(n < 400, `asettuminen ${n}`); assert.ok(r.near); assert.equal(r.wall.length, 2);
    for (const i of r.wall) {
      const p = w.players[i]; assert.ok(p.block, 'polvella'); assert.notEqual(p.team, team);
      assert.ok(off(p, r, goal) < 0.9 && Math.hypot(p.x - r.x, p.y - r.y) > 3.9);
    }
    const { mates, foes } = sides(w, team, r.taker);
    if (y < 16) for (const f of foes) assert.ok(f.y * d > y, `pallon alapuolella ${f.y}`);
    for (const i of r.shooters) for (const f of foes) assert.ok(off(f, r, w.players[i]) > 1, `syöttölinja ${off(f, r, w.players[i])}`);
    // Yksi oma on muurin vieressä tai kulmasta maalin edessä
    const at = y < 16 ? w.players[r.wall[0]] : goal;
    assert.ok(mates.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < 3.6));
  }
});

test('vapari kauempaa: noppavitonen pallon ja maalin välissä, timantin laukojat sen ulkopuolella', () => {
  for (const team of ['home', 'away'] as Team[]) for (const [x, y] of [[0, 3], [-6, 6], [4, 5], [3, -6]]) {
    const d = team === 'home' ? -1 : 1, { w } = freeHit(team, x, y * d, 3), r = w.restart!, goal = { x: 0, y: d * 16.5 };
    assert.ok(!r.near); assert.equal(r.wall.length, 0); assert.equal(r.block.length, 5);
    const { mates, foes } = sides(w, team, r.taker);
    for (const f of foes) { assert.ok(!f.block && f.y * d > y + 1); assert.ok(Math.hypot(f.x - r.x, f.y - r.y) > 4.8, 'kaukana pallosta'); assert.ok(off(f, r, goal) < (y > 0 ? 3.2 : 4.8)); }
    for (const i of r.shooters) for (const f of foes) assert.ok(off(f, r, w.players[i]) > 1.2, `syöttölinja ${off(f, r, w.players[i])}`);
    const short = Math.min(...mates.map((p) => Math.hypot(p.x - r.x, p.y - r.y))); assert.ok(short > 4.5 && short < 6, `lyhyt syöttö ${short}`);
    // Lyhyen syötön pelaaja on alimpana, kärjet molemmissa laidoissa
    const [low, a, b] = r.shooters.map((i) => w.players[i]);
    assert.ok([...mates, w.players[r.taker]].every((p) => p === low || p.y * d > low.y * d + 0.3), 'alin pelaaja');
    assert.ok(a.x * b.x < 0 && Math.abs(a.x) > 8.6 && Math.abs(b.x) > 8.6, 'laidoissa');
    if (y < 0) for (const f of foes) assert.ok(Math.hypot(f.x - r.x, f.y - r.y) > 6.5, 'puolustuspäässä enemmän väliä');
    if (y > 0) assert.ok(mates.some((p) => Math.hypot(p.x - goal.x, p.y - goal.y) < 4), 'yksi maalilla');
  }
});

test('ohjattava puolustaja juoksee itse paikalleen, nuolilla sitä voi liikuttaa', () => {
  const spread = (input: Input) => {
    const w = createWorld(); w.draw = null; w.seed = 5; w.controlled = 1;
    startRestart(w, 'away', 0, 3, null, 'free'); run(w, input, 100);
    const p = w.players[w.controlled], s = w.restart!.spots[w.controlled]; return Math.hypot(p.x - s.x, p.y - s.y);
  };
  assert.ok(spread(idle) < 0.5); assert.ok(spread({ ...idle, x: 1 }) > 2);
  const w = createWorld(); w.draw = null; w.seed = 5; w.controlled = 1; Object.assign(w.players[1], { x: 0, y: 11 });
  startRestart(w, 'away', 0, 8, null, 'free'); assert.ok(!w.restart!.wall.includes(1)); assert.equal(w.restart!.wall.length, 2);
});

test('lähivaparin lopputulos: suora veto yleensä blokataan, syötöstä usein maali tai rebound', () => {
  const count = { shot: {} as Record<string, number>, pass: {} as Record<string, number> }, tot = { shot: 0, pass: 0 }; let rush = 0;
  for (const [x, y] of [[0, 8], [5, 9], [-4, 10], [8.5, 16.5]]) for (let s = 1; s <= 60; s++) {
    const { w } = freeHit(s % 2 ? 'home' : 'away', x, y * (s % 2 ? -1 : 1), s), team = w.restart!.team, was = w.event;
    let k = 0; while (w.restart && k++ < 240) step(w, idle);
    const kind = w.ball.kind === 'shot' ? 'shot' : 'pass'; tot[kind]++;
    if (w.setPlay?.rusher != null) rush++;
    let end = 'muu';
    for (let t = 0; t < 180; t++) {
      step(w, idle);
      const e = w.event;
      if (e && e !== was && ['goal', 'save', 'post', 'block', 'cut', 'out', 'steal', 'foul', 'penalty'].includes(e.type)) { end = e.type === 'save' ? (w.ball.owner === null ? 'rebound' : 'kiinni') : e.type; break; }
    }
    count[kind][end] = (count[kind][end] ?? 0) + 1;
  }
  console.log('vapaalyönnit', JSON.stringify({ tot, count, rush }));
  const c = count.pass, good = ((c.goal ?? 0) + (c.rebound ?? 0)) / tot.pass;
  assert.ok(rush > tot.pass * 0.8);
  assert.ok(good > 0.4, String(good)); assert.ok((c.cut ?? 0) > 0);
  assert.ok((count.shot.block ?? 0) > tot.shot * 0.5);
});

test('A: maalivahti syöttää maata pitkin nuolen suuntaan, muuten odottaa', () => {
  const hold = (seed: number) => {
    const w = createWorld(); w.draw = null; w.seed = seed; const k = w.players[5];
    w.players.slice(6, 11).forEach((p, i) => { p.x = -8 + i * 4; p.y = -12; });
    Object.assign(w.players[3], { x: -5, y: 9 }); Object.assign(w.players[4], { x: 5, y: 9 });
    w.ball.owner = 5; w.ball.last = 'home'; k.hold = KEEPER.wait;
    return w;
  };
  for (const side of [-1, 1]) {
    const w = hold(5); run(w, idle, 90); assert.equal(w.ball.owner, 5); // ei heitä itsestään heti
    step(w, { ...idle, x: side, y: -0.7, passLow: true }); assert.equal(w.ball.owner, 5);
    step(w, idle); assert.ok(w.players[5].throw); for (let n = 0; w.ball.owner === 5 && n < 45; n++) step(w, idle); // suunta jää voimaan, vaikka nuoli nousee samalla
    assert.equal(w.ball.owner, null);
    const to = w.passTarget!; assert.ok(w.players[to].x * side > 1); assert.equal(w.controlled, to);
    let z = 0, k = 0; while (w.ball.owner === null && k++ < 120) { step(w, idle); z = Math.max(z, w.ball.z); }
    assert.ok(z < 0.1, 'maata pitkin'); assert.equal(w.players[w.ball.owner!].team, 'home');
  }
  const w = hold(9); run(w, idle, Math.ceil(KEEPER.wait / DT) - 3); assert.equal(w.ball.owner, 5); run(w, idle, 5); // aika loppui: vastustajan sisäänlyönti kulmasta
  assert.equal(w.event?.type, 'late'); assert.equal(w.restart?.team, 'away'); assert.equal(w.restart?.kind, 'in'); assert.ok(w.restart!.y > 15 && Math.abs(w.restart!.x) > 8);
  const slow = hold(9); slow.level = 'easy'; run(slow, idle, Math.ceil((KEEPER.wait * LEVELS.easy.speed) / DT) - 3); assert.equal(slow.ball.owner, 5); run(slow, idle, 5); assert.ok(slow.restart, 'kolme todellista sekuntia myös helpolla');
  const late = hold(9); run(late, idle, 120); run(late, { ...idle, x: 1, y: -0.7, passLow: true }, 75); run(late, idle, 40); assert.equal(late.restart, null); assert.notEqual(late.ball.owner, 5); // nappi pohjassa: syöttö lähtee
});

test('puolustuspään vapari: yksi pelaaja kiertää maalin edustalla ja käy kulmissa, Q syöttää hänelle', () => {
  let corners = 0, middle = 0;
  for (let s = 1; s <= 12; s++) {
    const { w } = freeHit('home', 3, 8, s, false), r = w.restart!, p = w.players[r.rover!];
    assert.ok(r.rover !== null && !r.shooters.includes(r.rover) && r.rover !== r.taker);
    r.t = -20; // aikaa kiertää
    for (let k = 0; k < 900; k++) {
      step(w, idle);
      if (k < 240) continue;
      assert.ok(p.y < -8, `hyökkäyspäässä ${p.y}`);
      if (Math.abs(p.x) > 6 && p.y < -14) corners++; else if (Math.abs(p.x) < 4.5) middle++;
    }
  }
  assert.ok(corners > 100 && middle > corners, `${corners} ${middle}`);
  for (const x of [-0.7, 0, 0.7]) {
    const { w } = freeHit('home', 2, 8, 4, false), rover = w.restart!.rover;
    run(w, { ...idle, x, y: -1, passHigh: true }, 20); step(w, { ...idle, x, y: -1 });
    assert.equal(w.passTarget, rover); assert.equal(w.controlled, rover); assert.ok(w.ball.lob);
    const to = w.passPoint!; assert.ok(to.y < -10 && (x ? to.x * x > 4 : Math.abs(to.x) < 2), `${to.x} ${to.y}`);
  }
});

/** Ihminen lyö vaparin: nuoli kahdeksaan suuntaan, A pohjassa `hold` ruutua, W `gap` ruutua A:n nousun jälkeen (negatiivinen = ennen). */
function oneTimer(which: 'short' | 'wide', x: number, y: number, seed: number, hold: number, gap: number, keep = false) {
  const { w } = freeHit('home', x, y, seed, false), r = w.restart!; if (r?.stage !== 'ready') return null;
  const by = r.shooters.map((i) => ({ i, d: Math.hypot(w.players[i].x - x, w.players[i].y - y) })).sort((a, b) => a.d - b.d);
  const slot = by[which === 'short' ? 0 : by.length - 1].i, q = w.players[slot], at = Math.round(Math.atan2(q.y - w.ball.y, q.x - w.ball.x) / (Math.PI / 4)) * (Math.PI / 4);
  const arrow = { x: Math.round(Math.cos(at)), y: Math.round(Math.sin(at)) }, from = { x: q.x, y: q.y }, was = w.onGoal.home; let target = -1;
  for (let t = 0; t < 110; t++) {
    const on = t < hold || keep, press = t >= hold + gap && t < hold + gap + 6;
    step(w, { ...idle, ...(on ? arrow : {}), passLow: t < hold, shoot: press });
    if (target < 0 && w.passTarget !== null) target = w.passTarget;
    if (w.ball.owner === null && w.ball.kind === 'shot') {
      const v = Math.hypot(w.ball.vx, w.ball.vy), by = w.ball.shot!.number, moved = Math.hypot(q.x - from.x, q.y - from.y);
      run(w, idle, 60);
      return { ok: by === q.number, target: target === slot, v, moved, t, on: w.onGoal.home > was };
    }
  }
  return { ok: false, target: target === slot, v: 0, moved: 0, t: 0, on: false };
}
test('A ja W peräkkäin: lähin pelaaja laukoo aina suoraan syötöstä seisaaltaan, kovaa ja melko tarkasti', () => {
  let n = 0, on = 0;
  for (const [x, y] of [[-4.6, -8], [0, -8], [5, -9], [3, -5], [-6, -3]]) for (const [hold, gap] of [[4, 2], [6, -3], [5, 12], [5, 28], [20, 3], [16, -4], [24, 7], [40, 5]]) for (let s = 1; s <= 6; s++) {
    const r = oneTimer('short', x, y, s, hold, gap, s % 2 === 0); if (!r) continue;
    n++; assert.ok(r.target, `kohde ${x} ${y} ${hold}`); assert.ok(r.ok, `veto ${x} ${y} ${hold} ${gap}`); assert.ok(r.v > 26, `vauhti ${r.v}`); assert.ok(r.moved < 0.3, `liikkui ${r.moved}`); if (r.on) on++;
  }
  console.log('suora veto lähimmältä', n, 'kohti', (on / n).toFixed(2));
  assert.ok(n > 150 && on / n > 0.6);
});
test('kova syöttö vapaalle laitaan: suora veto useimmiten, joskus puolustus katkaisee', () => {
  let n = 0, ok = 0, still = 0;
  for (const [x, y] of [[-4.6, -8], [5, -9], [3, -5], [-6, -3], [4, -7]]) for (const [hold, gap] of [[20, 4], [30, 10], [5, 6]]) for (let s = 1; s <= 16; s++) {
    const r = oneTimer('wide', x, y, s, hold, gap); if (!r) continue;
    n++; if (r.ok) { ok++; if (r.moved < 0.4) still++; }
  }
  console.log('suora veto laidasta', n, JSON.stringify({ ok: ok / n, still: still / ok }));
  assert.ok(ok / n > 0.75 && ok / n < 1 && still / ok > 0.9);
});
test('vapari: nuoli suoraan sivulle syöttää laitaan, viistoon lähimmälle, painalluksen pituudesta riippumatta', () => {
  for (const [ay, far] of [[0, true], [1, false]] as const) for (const hold of [3, 8, 18, 24, 40]) for (let s = 1; s <= 15; s++) {
    const { w } = freeHit('home', -4.6, -8, s, false), r = w.restart!;
    const by = r.shooters.slice().sort((a, b) => Math.hypot(w.players[a].x + 4.6, w.players[a].y + 8) - Math.hypot(w.players[b].x + 4.6, w.players[b].y + 8));
    run(w, { ...idle, x: 1, y: ay }, 4); run(w, { ...idle, x: 1, y: ay, passLow: true }, hold); step(w, { ...idle, x: 1, y: ay });
    assert.equal(w.passTarget, by[far ? by.length - 1 : 0], `${ay} ${hold} ${s}`);
  }
});
