import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, newGame, step, type Input, type World } from '../src/sim.ts';
import { opening } from '../src/tactics.ts';
import { safety } from '../src/ai.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
/** Kotijoukkueen pelaaja `owner` pitää palloa paikassa (x, y) `seconds` sekuntia. Vastustajat vain kaukana, ellei toisin sanota. */
function hold(owner: number, x: number, y: number, seconds: number, each: (w: World, t: number) => void = () => {}, w = createWorld()) {
  w.draw = null; w.controlled = owner;
  for (let k = 0; k < seconds * 60; k++) {
    w.players.slice(6, 11).forEach((p, i) => Object.assign(p, { x: (i - 2) * 2, y: -1.5, vx: 0, vy: 0, noTouch: 9, energy: 1 }));
    Object.assign(w.players[owner], { x, y, vx: 0, vy: 0 }); w.players.forEach((p) => { p.energy = 1; });
    Object.assign(w.ball, { owner, x, y: y - 0.7, z: 0, last: 'home' });
    step(w, idle); each(w, k / 60);
  }
  return w;
}
const [LW, C, RW, LD, RD] = [0, 1, 2, 3, 4];

test('pallo puolustajalla laidassa: toinen puolustaja alimmaksi, vastakkainen laituri toiseen laitaan', () => {
  for (const [owner, x, low, wing, t] of [[LD, -8.5, RD, RW, 1], [RD, 8.5, LD, LW, -1]] as const) {
    const w = hold(owner, x, 8, 5), p = w.players;
    assert.ok(opening(w, 'home'));
    assert.ok(p[low].y > 10 && p.slice(0, 5).every((q, i) => i === low || q.y < p[low].y), `alin ${p[low].y}`);
    assert.ok(p[wing].x * t > 8 && p[wing].y > 2 && p[wing].y < 13, `laita ${p[wing].x} ${p[wing].y}`);
    const foes = p.slice(6, 11);
    assert.ok(safety(foes, w.ball, p[low]) > 0.5 && safety(foes, p[low], p[wing]) > 0.5, 'kierto alimman kautta on auki');
  }
});
test('puolustaja keskellä on itse alin: toinen puolustaja omaan laitaan, toisen puolen laituri vastakkaiseen', () => {
  for (const [owner, back, bx, wing] of [[LD, RD, 1, LW], [RD, LD, -1, RW]] as const) {
    const p = hold(owner, 0, 12, 5).players;
    assert.ok(p[back].x * bx > 8 && p[wing].x * bx < -8);
    assert.ok(p[back].y < 12 && p[wing].y < 12 && p[back].y > 2 && p[wing].y > 2);
  }
});
test('jako vaihtuu, kun puolustaja kuljettaa laidasta keskelle', () => {
  const w = hold(LD, -8.5, 9, 3); assert.equal(w.open.home.low, RD);
  hold(LD, 0, 12, 3, undefined, w); assert.equal(w.open.home.low, LD);
  assert.ok(w.players[RD].x > 8);
});
test('karkaava laituri juoksee pallon puolen kulmaan ja palaa laitaa pitkin uuteen juoksuun', () => {
  let deep = 0, turns = 0, back = 9, was = true;
  hold(LD, -8.5, 8, 16, (w) => {
    const q = w.players[LW], up = w.open.home.run.up;
    if (q.y < -12.5) { deep++; assert.ok(q.x < -4, `kulma ${q.x}`); }
    if (up && !was) { turns++; back = q.y; assert.ok(Math.abs(q.x) > 7 && q.y > -6 && q.y < -1, `käännös ${q.x} ${q.y}`); }
    was = up;
  });
  assert.ok(deep > 0 && turns >= 2 && back < 0); // ei jää kulmaan eikä laske keskiviivan yli
  let goal = false; hold(LD, 0, 12, 6, (w) => { const q = w.players[RW]; goal ||= q.y < -10.5 && Math.abs(q.x) < 3.5; });
  assert.ok(goal, 'alimman pallolla juoksu maalille');
});
test('sentteri kiertää laidasta laitaan ja käy vapaassa tilassa kolmion välissä', () => {
  let l = 9, r = -9, down = 0, up = 9;
  hold(LD, -8.5, 10, 25, (w) => { const c = w.players[C]; l = Math.min(l, c.x); r = Math.max(r, c.x); up = Math.min(up, c.y); if (c.y > 5) down++; });
  console.log('sentteri', JSON.stringify({ l, r, up, down }));
  assert.ok(l < -6.5 && r > 6.5 && up < 0 && down > 30);
});
test('sentteri paikkaa jäähyllä olevan kolmiossa, taktiikka säilyy uuteen otteluun ja sen voi vaihtaa pois', () => {
  const w = createWorld(); w.players[RD].out = true; w.penalties = [{ team: 'home', slot: RD, left: 99 }] as World['penalties'];
  hold(LD, -8.5, 8, 5, undefined, w); assert.ok(w.players[C].y > 9.5, `${w.players[C].y}`);
  w.tactic.home = 0; newGame(w, true); assert.deepEqual(w.tactic, { home: 0, away: 1 });
  hold(LD, -8.5, 8, 1, undefined, w); assert.equal(opening(w, 'home'), false);
});

// ---------- Pallottomana: karvaaja ja neliö ----------
/** Vastustajan pelaaja `owner` pitää palloa, kotijoukkue puolustaa. Vastustajat eivät menetä palloa. */
function press(owner: number, x: number, y: number, seconds: number, w = createWorld(), each: (w: World) => void = () => {}) {
  w.draw = null; w.autopilot = true; w.autoLines = false;
  for (let k = 0; k < seconds * 60; k++) {
    Object.assign(w.players[owner], { x, y, vx: 0, vy: 0, stun: 0, down: 0 }); w.players.forEach((p) => { p.energy = 1; p.changing = false; });
    w.players.slice(0, 5).forEach((p) => { p.noTouch = 9; p.pokeWait = 9; p.tackleWait = 9; p.stun = 0; p.down = 0; });
    Object.assign(w.ball, { owner, x, y: y + 0.7, z: 0, last: 'away' }); w.restart = null; w.penalties = [];
    step(w, idle); each(w);
  }
  return w;
}
const square = (w: World) => {
  const s = w.box.home, by = (c: number) => w.players[+Object.keys(s.corner).find((i) => s.corner[+i] === c)!];
  return { head: w.players[s.head], corners: [0, 1, 2, 3].map(by) };
};

test('vastustajan päässä yksi karvaaja ja neliö, jonka yläkulmat ovat 2 m kolmion yläpelaajista maalin puolella', () => {
  // Vastustaja hyökkää +y: sen puolustajat 9 (LD) ja 10 (RD), laiturit 6 ja 8
  for (const [owner, x] of [[9, 0], [10, 0], [9, 8.5]] as const) {
    const w = press(owner, x, x ? -8 : -12, 6), { head, corners: [hl, hr, ll, lr] } = square(w), foe = w.players[owner];
    assert.ok(Math.hypot(head.x - foe.x, head.y - foe.y) < 2.6, 'karvaaja pallollisessa'); assert.ok(!['LD', 'RD'].includes(head.role));
    assert.equal(w.players.slice(0, 5).filter((p) => Math.hypot(p.x - foe.x, p.y - foe.y) < 3).length, 1, 'vain yksi karvaa');
    for (const q of [hl, hr]) {
      const top = w.players.slice(6, 11).filter((f) => f !== foe && f === w.players[owner === 9 ? 10 : 9] || f === w.players[owner === 9 ? 8 : 6]).find((f) => f.x * q.x > 0 && Math.abs(f.x) > 7);
      if (!top) continue; // pallollisen puolella yläkulma varmistaa karvaajan takana
      const d = Math.hypot(q.x - top.x, q.y - top.y);
      assert.ok(d > 1.2 && d < 3, `etäisyys ${d}`); assert.ok(q.y > top.y + 0.8, 'maalin puolella');
    }
    assert.ok(hl.x < -3 && hr.x > 3 && ll.x < 0 && lr.x > 0); assert.ok(Math.min(ll.y, lr.y) > Math.max(hl.y, hr.y) + 2.5);
    assert.ok([ll, lr].every((p) => ['LD', 'RD'].includes(p.role)), 'puolustajat neliön pohjalla');
  }
});
test('omalla alueella neliö on pienempi ja pallon ja maalin välissä', () => {
  const area = (w: World) => { const c = square(w).corners; return (c[1].x - c[0].x + c[3].x - c[2].x) / 2 * ((c[2].y + c[3].y - c[0].y - c[1].y) / 2); };
  const big = press(9, 0, -12, 6), small = press(7, 0, 6, 6);
  console.log('neliö m2', area(big).toFixed(0), area(small).toFixed(0));
  assert.ok(area(small) < area(big) * 0.6);
  for (const p of square(small).corners) assert.ok(p.y > 5 && p.y < 15 && Math.abs(p.x) < 6.5);
});
test('neliö toimii vajaalla, ja vanha puolustus on yhä valittavissa', () => {
  const w = createWorld(); w.players[2].out = true;
  press(9, 0, -12, 5, w, () => { w.players[2].out = true; });
  assert.equal(Object.keys(w.box.home.corner).length, 3); assert.ok(Object.values(w.box.home.corner).includes(2) && Object.values(w.box.home.corner).includes(3));
  w.defence.home = 0; newGame(w, true); assert.deepEqual(w.defence, { home: 0, away: 1 }); assert.equal(w.box.home.head, -1);
  press(9, 0, -12, 1, w); assert.equal(w.box.home.head, -1);
});
