import test from 'node:test';
import assert from 'node:assert/strict';
import { bladePoint, createWorld, nextPlayer, passPreview, step, DT, PASS, SWITCH, type Input, type World } from '../src/sim.ts';
import { GOAL } from '../src/config.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
const run = (w: World, i: Input, n: number) => { for (let k = 0; k < n; k++) step(w, i); };

/** Oma sentteri (1) pallossa kohdassa (x, y), harjoituksessa. */
function own(x: number, y: number) {
  const w = createWorld(false), p = w.players[1];
  p.x = x; p.y = y; p.facing = -Math.PI / 2;
  Object.assign(w.ball, bladePoint(p), { owner: 1 }); w.controlled = 1;
  return w;
}
/** Pidä A pohjassa seconds sekuntia ja päästä. */
function hold(w: World, dir: { x: number; y: number }, seconds: number) {
  run(w, { ...idle, ...dir, passLow: true }, Math.round(seconds / DT));
  assert.equal(w.ball.owner, 1, 'syöttö lähtee vasta kun nappi nousee');
  step(w, { ...idle, ...dir });
  assert.equal(w.ball.kind, 'pass');
  return Math.hypot(w.ball.vx, w.ball.vy);
}

test('mitä pidempi painallus, sitä kovempi syöttö, ja pitkä on aina kova', () => {
  const v = [0.25, 0.5, 0.9].map((t) => hold(own(0, 5), { x: 0, y: -1 }, t));
  console.log('vauhdit', v.map((x) => x.toFixed(1)));
  assert.ok(v[0] < v[1] && v[1] < v[2]);
  assert.ok(v[0] > PASS.low - 0.5);
});

test('napautus menee suoraan omalle', () => {
  const w = own(0, 3);
  w.players[2].x = 6; w.players[2].y = 3;
  hold(w, { x: 1, y: 0 }, 0.08);
  assert.equal(w.passTarget, 2);
  assert.equal(w.ball.bank, 0);
});

test('pitkä painallus laidan vieressä kulkee laitaa pitkin', () => {
  const w = own(8.6, 8);
  for (const q of w.players) if (q !== w.players[1]) q.noTouch = 99;
  hold(w, { x: 0, y: -1 }, 0.5);
  assert.ok(w.ball.rim > 0);
  let along = 0;
  for (let k = 0; k < 45; k++) { step(w, idle); if (w.ball.x > 9.6) along++; }
  assert.ok(along > 20 && w.ball.y < 0, `${along} ${w.ball.y}`);
});

test('kimmoke laidan kautta osuu omalle, sekä pitkällä että napautuksella', () => {
  for (const seconds of [0.4, 0.08]) {
    const w = own(4, 6);
    // Laituri on laidan kautta saavutettavissa, suoraan nuolen suunnassa ei ole ketään
    w.players.forEach((p, i) => { if (i !== 1 && p.role !== 'G') { p.x = -8; p.y = 14 - (i % 6); } });
    Object.assign(w.players[2], { x: 5, y: -3.4, homeX: 5, homeY: -3.4, vx: 0, vy: 0 });
    hold(w, { x: 1, y: -1 }, seconds);
    assert.equal(w.passTarget, 2);
    let bounced = false;
    for (let k = 0; k < 150 && w.ball.owner === null; k++) { const vx = w.ball.vx; step(w, idle); if (vx > 0 && w.ball.vx < 0) { bounced = true; assert.equal(w.ball.kind, 'pass'); } }
    assert.ok(bounced, 'pallo kimposi laidasta');
    assert.equal(w.ball.owner, 2);
  }
});

test('näytetty reitti vastaa pallon todellista reittiä', () => {
  const w = own(3, 4), dir = { x: 1, y: -1 };
  for (const q of w.players) if (q !== w.players[1]) q.noTouch = 99;
  run(w, { ...idle, ...dir, passLow: true }, 30);
  w.players[1].vx = w.players[1].vy = 0;
  const path = passPreview(w, { ...idle, ...dir })!.path;
  step(w, { ...idle, ...dir });
  let worst = 0;
  for (let k = 0; k < 40; k++) { worst = Math.max(worst, Math.min(...path.map((q) => Math.hypot(q.x - w.ball.x, q.y - w.ball.y)))); step(w, idle); }
  assert.ok(worst < 1.2, String(worst));
});

/** Vastustajan laituri (6) pallossa omassa päässä, kaikki pelaavat. */
function defending() {
  const w = createWorld(); w.draw = null;
  w.players.forEach((p, i) => { p.stun = 0; if (p.role !== 'G') { p.x = i < 6 ? -6 + i * 3 : 8; p.y = i < 6 ? -10 : -12 + (i - 6); } });
  Object.assign(w.players[6], { x: 0, y: 4 });
  Object.assign(w.ball, { x: 0, y: 5, owner: 6, last: 'away' });
  w.prev = {}; w.switched = w.time;
  return w;
}

test('A valitsee ensin pelaajan pallon ja oman maalin välistä', () => {
  const w = defending();
  Object.assign(w.players[0], { x: 0, y: 1.8 }); // lähempänä, mutta jo ohitettu
  Object.assign(w.players[3], { x: 0, y: 8 });
  w.controlled = 2;
  assert.equal(nextPlayer(w), 3);
  step(w, { ...idle, passLow: true });
  assert.equal(w.controlled, 3);
  step(w, idle);
  assert.equal(w.controlled, 3, 'sama painallus ei vaihda kahdesti');
});

test('A pohjassa vartioi: pelaaja asettuu pallollisen ja maalin väliin', () => {
  const w = defending();
  Object.assign(w.players[3], { x: 4, y: 8 }); w.controlled = 3;
  let between = 0, n = 0;
  for (let k = 0; k < 120 && w.ball.owner === 6 && !w.restart; k++) {
    step(w, { ...idle, passLow: true });
    if (k > 45) { n++; if (w.players[3].y > w.players[6].y && Math.hypot(w.players[3].x - w.players[6].x, w.players[3].y - w.players[6].y) < 3) between++; }
  }
  assert.equal(w.controlled, 3);
  assert.ok(n > 10 && between / n > 0.7, `${between}/${n}`);
});

test('kaukana oleva ohjattava vaihtuu itsestään, lähellä oleva ei', () => {
  const far = defending();
  Object.assign(far.players[3], { x: 1, y: 8 }); far.controlled = 0;
  run(far, idle, Math.ceil(SWITCH.wait / DT) + 3);
  assert.equal(far.controlled, 3);
  const near = defending();
  Object.assign(near.players[3], { x: 1, y: 8 }); Object.assign(near.players[2], { x: 3, y: 5 }); near.controlled = 2;
  run(near, idle, 30);
  assert.equal(near.controlled, 2);
});

test('vaihdon jälkeen uusi pelaaja jatkaa juoksuaan, kunnes nuoli muuttuu', () => {
  const setup = () => { const w = defending(); Object.assign(w.players[3], { x: 0, y: 9, vx: 5, vy: 0 }); w.controlled = 0; step(w, { ...idle, y: -1, passLow: true }); assert.equal(w.controlled, 3); return w; };
  const a = setup(); run(a, { ...idle, y: -1 }, 10);
  assert.ok(a.players[3].vx > 3 && Math.abs(a.players[3].vy) < 1);
  const b = setup(); run(b, { ...idle, y: 1 }, 10);
  assert.ok(b.players[3].vy > 2);
});

test('pitkä syöttö ei korvaa laukausta maalipaikassa', () => {
  let goals = 0;
  for (let s = 1; s <= 60; s++) {
    const w = own(((s * 7) % 9) - 4, -9); w.seed = s * 977;
    w.players.forEach((p, i) => { if (i !== 1 && p.role !== 'G') { p.x = -9; p.y = 10; } });
    const at = { x: w.players[1].x < -1 ? 1 : w.players[1].x > 1 ? -1 : 0, y: -1 };
    run(w, { ...idle, ...at, passLow: true }, 50); step(w, { ...idle, ...at });
    for (let k = 0; k < 60; k++) step(w, idle);
    goals += w.score.home;
  }
  console.log('maaleja 60 pitkästä syötöstä maalia kohti', goals, GOAL.line);
  assert.ok(goals < 20);
});

test('maalin takaa pallo kiertää laitaa vain sivulle osoitettuna ja laidan vieressä', () => {
  const rim = (y: number, dir: { x: number; y: number }, seconds: number) => {
    const w = own(4 * (dir.x || 1), y), p = w.players[1], at = { x: p.x, y: p.y, vx: 0, vy: 0 };
    for (let t = 0; t < seconds; t += DT) { step(w, { ...idle, ...dir, passLow: true }); Object.assign(p, at); }
    step(w, { ...idle, ...dir });
    assert.equal(w.ball.owner, null);
    return w.ball.rim > 0;
  };
  for (const end of [-1, 1]) for (const seconds of [0.08, 0.5]) for (const side of [-1, 1]) {
    assert.ok(rim(end * 19, { x: side, y: 0 }, seconds), 'laidan vieressä sivulle');
    assert.ok(!rim(end * 17.6, { x: side, y: 0 }, seconds), 'kauempana laidasta');
    for (const y of [-1, 1]) assert.ok(!rim(end * 19, { x: side, y }, seconds), 'vinoon');
    assert.ok(!rim(end * 19, { x: 0, y: -end }, seconds), 'kentälle päin');
  }
});

test('ohjaus siirtyy itsestään myös irtopallon ja vastustajan syötön luo', () => {
  const loose = defending();
  Object.assign(loose.players[3], { x: 1, y: 8 }); loose.controlled = 0;
  Object.assign(loose.ball, { owner: null, kind: 'loose', x: 2, y: 9, vx: 0, vy: 0 });
  Object.assign(loose.players[6], { x: 0, y: -12 });
  for (let k = 0; k < 40 && loose.controlled !== 3; k++) step(loose, idle);
  assert.equal(loose.controlled, 3);
  const passed = defending();
  Object.assign(passed.players[7], { x: -6, y: 9 }); Object.assign(passed.players[4], { x: -5, y: 11 }); passed.controlled = 2;
  Object.assign(passed.ball, { owner: null, kind: 'pass', last: 'away', vx: -10, vy: 8 }); passed.passTarget = 7;
  for (let k = 0; k < 40 && passed.controlled !== 4; k++) step(passed, idle);
  assert.equal(passed.controlled, 4);
});

test('A:lla tehty oma valinta pitää hetken, eikä vaihto poukkoile', () => {
  const w = defending();
  Object.assign(w.players[3], { x: 1, y: 7 }); Object.assign(w.players[4], { x: 6, y: 9 }); w.controlled = 3;
  step(w, { ...idle, passLow: true }); step(w, idle);
  const chosen = w.controlled;
  assert.notEqual(chosen, 3);
  run(w, idle, 40);
  assert.equal(w.controlled, chosen);
  // Kokonaisessa pelissä vaihtoja ei tule jatkuvasti
  let n = 0, t = 0;
  for (let s = 1; s <= 6; s++) {
    const g = createWorld(); g.seed = s * 7919; let last = g.controlled;
    for (let k = 0; k < 3600; k++) { const own = g.ball.owner !== null && g.players[g.ball.owner].team === 'home'; step(g, idle); if (!own && g.controlled !== last) n++; last = g.controlled; t += DT; }
  }
  console.log('vaihtoja minuutissa', (n / t * 60).toFixed(1));
  assert.ok(n / t * 60 < 50);
});
