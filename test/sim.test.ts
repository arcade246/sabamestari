import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step, bladePoint, TUNE, DT, MOVES, type Input, type Shot, type World } from '../src/sim.ts';
import { GOAL, rinkDistance } from '../src/config.ts';

const run = (w: World, i: Input, n: number) => { for (let k = 0; k < n; k++) step(w, i); };
/** A-napautus: syöttö lähtee, kun nappi nousee. */
const tap = (w: World, i: Input) => { step(w, i); step(w, { ...i, passLow: false }); };

test('pelaaja kiihtyy juoksu- ja spurttinopeuteen ja pysähtyy', () => {
  const w = createWorld(false); const p = w.players[1];
  p.x = 8; p.y = 12;
  run(w, { x: 0, y: -1, sprint: false }, 40);
  assert.ok(Math.abs(Math.hypot(p.vx, p.vy) - TUNE.run) < 0.01);
  run(w, { x: 0, y: -1, sprint: true }, 30);
  assert.ok(Math.abs(Math.hypot(p.vx, p.vy) - TUNE.sprint) < 0.01);
  run(w, { x: 0, y: 0, sprint: false }, 60);
  assert.equal(Math.hypot(p.vx, p.vy), 0);
});

test('vino juoksu ei ole suoraa nopeampi', () => {
  const w = createWorld(false); const p = w.players[1];
  p.x = -8; p.y = 14;
  run(w, { x: 1, y: -1, sprint: false }, 40);
  assert.ok(Math.hypot(p.vx, p.vy) <= TUNE.run + 1e-6);
});

test('pallo tarttuu lapaan ja seuraa', () => {
  const w = createWorld(false);
  run(w, { x: 0, y: -1, sprint: false }, 20);
  assert.equal(w.ball.owner, 1);
  const b = bladePoint(w.players[1]);
  assert.ok(Math.hypot(b.x - w.ball.x, b.y - w.ball.y) < 0.5);
});

test('satunnainen ohjaus: pelaaja ja pallo pysyvät kaukalossa ja maalien ulkopuolella', () => {
  const w = createWorld(false);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 3000; k++) {
    const a = rnd() * 7, i = { x: Math.cos(a), y: Math.sin(a) * 1.5, sprint: rnd() > 0.4, shoot: rnd() < 0.3, passLow: rnd() < 0.2, passHigh: rnd() < 0.2, deke: rnd() < 0.2, change: rnd() < 0.05 };
    for (let j = 0; j < 25; j++) {
      step(w, i);
      for (const o of [...w.players, w.ball]) {
        if (o === w.ball && w.goalTimer > 0) continue;
        assert.ok(Number.isFinite(o.x + o.y));
        assert.ok(rinkDistance(o.x, o.y) < 0.001);
        const inGoal = Math.abs(o.x) < GOAL.halfW - 0.01 && Math.abs(o.y) > GOAL.line + 0.01 && Math.abs(o.y) < GOAL.line + GOAL.depth - 0.01;
        const over = o === w.ball && (w.ball.z >= GOAL.height - 0.01 || (w.ball.lob && w.ball.vz > 0 && Math.abs(w.ball.vy) > Math.abs(w.ball.vx))); // pallo saa lentää maalin yli
        assert.ok(!inGoal || over, JSON.stringify(o));
      }
    }
  }
});

test('pallo ei irtoa, kun juostaan laitaa päin', () => {
  const w = createWorld(false); const p = w.players[1];
  p.x = 7; p.y = 5; w.ball.x = 7; w.ball.y = 4.5;
  run(w, { x: 0, y: 0, sprint: false }, 5);
  assert.equal(w.ball.owner, 1);
  for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    run(w, { x, y, sprint: true }, 240);
    assert.equal(w.ball.owner, 1);
  }
});

/** Laukaus tyhjältä paikalta: palauttaa lopputuloksen. */
export function shoot(move: Shot, x: number, y: number, hold: number, ix: number, seed: number, run = 0) {
  const w = createWorld(false); w.seed = seed;
  for (const q of w.players) if (q.team === 'away' && q.role !== 'G') { q.x = 9; q.y = 15; }
  const p = w.players[1]; p.x = x; p.y = y; w.ball.x = x; w.ball.y = y - 1;
  // Lämäri lähtee paikaltaan, ranneveto liikkeestä
  const none = { x: run ? Math.sign(ix) : 0, y: run || move === 'slap' ? 0 : -0.3, sprint: false };
  for (let k = 0; k < 20; k++) step(w, none);
  for (let t = 0; t < hold; t += DT) step(w, { x: ix, y: run ? 0 : -0.3, sprint: false, shoot: true });
  assert.equal(p.charge?.move ?? move, move);
  step(w, { x: ix, y: run ? 0 : -0.3, sprint: false });
  const curve = w.ball.curve;
  for (let k = 0; k < 90; k++) {
    step(w, { x: 0, y: 0, sprint: false });
    if (w.event) return { result: w.event.type === 'out' ? 'miss' : w.event.type, curve };
  }
  return { result: 'miss', curve };
}

const idle: Input = { x: 0, y: 0, sprint: false };
/** Pallo pelaajalle i kohtaan (x, y); vastustajan kenttäpelaajat pois tieltä. */
function setup(i: number, x: number, y: number, seed = 1) {
  const w = createWorld(false); w.seed = seed;
  for (const q of w.players) if (q.team === 'away' && q.role !== 'G') { q.x = 9; q.y = 18; }
  w.controlled = i; w.players[i].x = x; w.players[i].y = y; w.ball.x = x; w.ball.y = y;
  run(w, idle, 25);
  assert.equal(w.ball.owner, i);
  return w;
}

test('maasyöttö lähtee heti kovaa ja hakeutuu omalle', () => {
  const w = setup(1, 0, 1);
  tap(w, { ...idle, x: 1, passLow: true });
  assert.ok(Math.hypot(w.ball.vx, w.ball.vy) > 18);
  assert.equal(w.passTarget, 2);
  run(w, { ...idle, x: 1 }, 60);
  assert.equal(w.ball.owner, 2);
  assert.equal(w.controlled, 2);
});

test('maasyöttö selvästi tyhjään suuntaan menee sinne minne osoitetaan', () => {
  const w = setup(1, 0, -4);
  tap(w, { ...idle, y: -1, passLow: true });
  assert.ok(w.passPoint);
  assert.ok(Math.abs(w.ball.vx) < 0.01 && w.ball.vy < -13);
});

test('kohosyöttö maalin takaa ja laukaus suoraan ilmasta', () => {
  const c = { goal: 0, save: 0, post: 0, none: 0 };
  for (const x of [-3, -0.5, 2]) for (let seed = 1; seed < 41; seed++) {
    const w = setup(0, x, -18.6, seed * 977);
    run(w, idle, 60);
    step(w, { ...idle, passHigh: true });
    run(w, idle, 21);
    let shot = false, z = 0;
    for (let k = 0; k < 120 && !w.event; k++) {
      step(w, { ...idle, x: seed % 2 ? 1 : -1, shoot: k < 5 });
      if (!shot && w.ball.kind === 'shot') { shot = true; z = w.ball.z; }
    }
    assert.ok(shot, 'suora laukaus lähtee');
    assert.ok(z > 0.3, 'pallo on ilmassa');
    c[w.event && w.event.type !== 'out' ? w.event.type as 'goal' : 'none']++;
  }
  console.log('kohosyötöt', JSON.stringify(c));
  assert.ok(c.goal > 12 && c.goal < 60); // 120 vetoa
});

test('laukaus suoraan maasyötöstä', () => {
  const w = setup(0, -5, -9);
  run(w, idle, 60);
  tap(w, { ...idle, x: 1, passLow: true });
  assert.notEqual(w.passTarget, null);
  let shot = false;
  for (let k = 0; k < 80; k++) { step(w, { ...idle, shoot: k > 3 && k < 8 }); if (!shot && w.ball.kind === 'shot') assert.equal(w.players.find((p) => p.swing)?.swing?.move, 'slap'); shot ||= w.ball.kind === 'shot'; }
  assert.ok(shot);
});

test('ranneveto sivuttaisjuoksusta on kiertolaukaus', () => {
  assert.notEqual(shoot('wrist', -3, -9, 0.2, 1, 5, 1).curve, 0);
  assert.equal(shoot('wrist', 0, -8, 0.2, 0, 5).curve, 0);
});

test('maalivahti torjuu suurimman osan, mutta ei kaikkea', () => {
  let n = 0; const all = { goal: 0, save: 0, post: 0, miss: 0 };
  for (const move of ['wrist', 'slap'] as Shot[]) for (const y of [-12, -9, -5]) for (const ix of [-1, 0, 1]) {
    const c = { goal: 0, save: 0, post: 0, miss: 0 };
    for (const x of [-4, -1.5, 0, 1.5, 4]) for (const hold of [0.1, 0.4, 0.8]) for (let s = 1; s < 11; s++) {
      const r = shoot(move, x, y, hold, ix, s * 7919 + n++).result as keyof typeof c; c[r]++; all[r]++;
    }
    console.log(move, 'y', y, 'ohjaus', ix, JSON.stringify(c));
  }
  const pct = all.save / (all.save + all.goal);
  console.log('yhteensä', JSON.stringify(all), 'torjunta-%', (pct * 100).toFixed(0));
  assert.ok(pct > 0.55 && pct < 0.85);
});

test('laitasyöttö maalin takaa kiertää kulman keskialueelle, pituus vaihtelee', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    const ys: number[] = [];
    for (let seed = 1; seed < 15; seed++) {
      const w = setup(1, 0, end * 18.7, seed * 3331);
      tap(w, { ...idle, x: side, passLow: true });
      assert.ok(w.ball.rim > 0);
      const t = w.players[w.passTarget!];
      assert.equal(t.role, side < 0 ? 'LD' : 'RD');
      // kaverit pois, jotta nähdään pallon koko matka
      for (const q of w.players) q.noTouch = 99;
      let corner = false;
      for (let k = 0; k < 400 && w.ball.rim > 0; k++) { step(w, idle); if (Math.abs(w.ball.y) < 16 && w.ball.x * side > 9.7) corner = true; }
      assert.ok(corner, 'pallo kulkee laitaa pitkin');
      ys.push(w.ball.y);
    }
    assert.ok(Math.max(...ys.map(Math.abs)) < 5, String(ys));
    assert.ok(Math.max(...ys) - Math.min(...ys) > 1.5);
  }
});

test('puolustaja saa laitasyötön kiinni', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    const w = setup(1, 0, end * 18.7);
    run(w, idle, 90);
    tap(w, { ...idle, x: side, passLow: true });
    const target = w.passTarget;
    run(w, { ...idle, x: side }, 150);
    assert.equal(w.ball.owner, target, `pääty ${end} puoli ${side}`);
  }
});

/** Vetojen hajonta: maaliviivan ylityskohdat ja vauhdit. */
function spread(k: number, opts: { still?: boolean; energy?: number; ix?: number; over?: number } = {}) {
  const xs: number[] = [], zs: number[] = [], vs: number[] = []; let move = '';
  for (let s = 1; s <= 150; s++) {
    const w = setup(1, 0, -7, s * 3557), p = w.players[1]; p.energy = opts.energy ?? 1; w.players[11].x = 9; w.players[11].noTouch = 99; w.players[11].y = 0;
    if (!opts.still) run(w, { ...idle, y: -1 }, 12);
    const m = MOVES[opts.still ? 'slap' : 'wrist'], n = Math.round((k * m.time + (opts.over ?? 0)) / DT), i = { ...idle, x: opts.ix ?? 0.5, y: opts.still ? 0 : -1 };
    for (let t = 0; t <= n && w.ball.owner === 1; t++) { step(w, { ...i, shoot: true }); if (p.charge) move = p.charge.move; p.energy = opts.energy ?? 1; w.players[11].x = 9; }
    if (w.ball.owner === 1) step(w, i);
    assert.equal(w.ball.kind, 'shot'); vs.push(Math.hypot(w.ball.vx, w.ball.vy));
    let last = { ...w.ball };
    for (let t = 0; t < 60 && w.ball.y > -16.4 && !w.event; t++) { last = { ...w.ball }; step(w, idle); w.players[11].x = 9; }
    xs.push(last.x + (last.vx / last.vy) * (-16.5 - last.y)); zs.push(last.z);
  }
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length, mx = mean(xs);
  return { move, sd: Math.sqrt(mean(xs.map((x) => (x - mx) ** 2))), z: mean(zs), v: mean(vs), vMin: Math.min(...vs) };
}

test('mittari: tarkin 3/4 kohdalla, hyvä 1/4 kohdalla (matala veto), täytenä huononee', () => {
  const r = { quarter: spread(0.25), half: spread(0.5), best: spread(0.75), full: spread(1.02), over: spread(1, { over: 0.35 }) };
  console.log('mittari', JSON.stringify(r));
  assert.ok(r.best.sd < r.quarter.sd && r.quarter.sd < r.half.sd && r.half.sd < r.full.sd && r.full.sd < r.over.sd);
  assert.ok(r.quarter.z < 0.45 && r.best.z > 0.6);
});

test('paikaltaan lämäri: aina kova, väsyneenä epätarkka; liikkeestä ranneveto', () => {
  const soft = spread(0.1, { still: true }), slap = spread(0.75, { still: true }), tired = spread(0.75, { still: true, energy: 0.05 }), wrist = spread(0.75);
  console.log('lämäri', JSON.stringify({ soft, slap, tired, wrist }));
  assert.equal(slap.move, 'slap'); assert.equal(wrist.move, 'wrist');
  assert.ok(soft.vMin > 26 && slap.v > wrist.v + 5);
  assert.ok(tired.sd > slap.sd * 1.7);
});

test('liian pitkään pohjassa: veto lähtee itsestään', () => {
  for (const still of [true, false]) {
    const w = setup(1, 0, 4), move: Shot = still ? 'slap' : 'wrist'; let n = 0;
    if (!still) run(w, { ...idle, y: -1 }, 12);
    while (w.ball.owner === 1 && n++ < 300) step(w, { ...idle, y: -1, shoot: true });
    assert.equal(w.ball.kind, 'shot');
    assert.ok(Math.abs(n * DT - MOVES[move].limit) < 0.06, `${move} ${n * DT}`);
    run(w, { ...idle, shoot: true }, 5); assert.equal(w.players[1].charge, null);
  }
});

test('suora veto: sivulta lämäri, edestä ja takaa ranneveto, sivulta tarkin', () => {
  const from = (bx: number, by: number, press = true) => {
    const kinds = new Set<string>(), xs: number[] = [];
    for (let s = 1; s <= 80; s++) {
      const w = setup(1, 0, -9, s * 3557), p = w.players[1]; w.players[11].noTouch = 99;
      const l = Math.hypot(bx, by); p.noTouch = 0;
      Object.assign(w.ball, { owner: null, kind: 'pass', last: 'home', x: bx, y: -9 + by, z: 0, vx: (-bx / l) * 16, vy: (-by / l) * 16 });
      w.passTarget = 1; w.controlled = 1; w.volley = null;
      for (let k = 0; k < 40 && w.ball.kind !== 'shot'; k++) step(w, { ...idle, shoot: press && k >= 2 });
      if (w.ball.kind === 'shot') { kinds.add(p.swing!.move); xs.push(w.ball.x + (w.ball.vx / w.ball.vy) * (-16.5 - w.ball.y)); }
    }
    return { kinds: [...kinds].join(), sd: Math.sqrt(xs.reduce((a, x) => a + x * x, 0) / (xs.length || 1)) };
  };
  const side = from(5, 0), front = from(0.3, -4), back = from(0.3, 5), none = from(5, 0, false);
  console.log('suora', JSON.stringify({ side, front, back }));
  assert.equal(side.kinds, 'slap'); assert.equal(front.kinds, 'wrist'); assert.equal(back.kinds, 'wrist'); assert.equal(none.kinds, '');
});

test('spurtti väsyttää nopeammin, väsynyt on hitaampi ja penkillä palautuu', () => {
  const tire = (sprint: boolean) => {
    const w = createWorld(false); const p = w.players[1];
    for (let k = 0; k < 8; k++) run(w, { ...idle, x: k % 2 ? 1 : -1, sprint }, 45);
    return p.energy;
  };
  assert.ok(tire(true) < 0.5 && tire(true) > 0.3 && tire(false) > 0.88);
  const w = createWorld(false); const p = w.players[1];
  p.energy = 0; p.x = 8; p.y = 14;
  run(w, { ...idle, y: -1, sprint: true }, 60);
  assert.ok(Math.hypot(p.vx, p.vy) < TUNE.sprint * 0.72);
  w.bench.home[0].energy = 0.2;
  run(w, idle, 60);
  assert.ok(w.bench.home[0].energy > 0.22);
});

test('Tab vaihtaa väsyneimmän, myös ohjattavan, yksi kerrallaan ja energiarajasta riippumatta', () => {
  const w = createWorld(false), line = () => w.players.slice(0, 5).map((p) => p.number), before = line(), sub = w.bench.home[1].number;
  w.players[1].energy = 0.9; w.ball.x = 8; w.ball.y = 14;
  step(w, { ...idle, change: true }); step(w, idle); step(w, { ...idle, change: true });
  assert.deepEqual(w.players.filter((p) => p.changing), [w.players[1]]);
  assert.notEqual(w.controlled, 1);
  let n = 0;
  while (w.players[1].changing && n++ < 400) { step(w, idle); if (w.players[1].changing) assert.ok(!w.players[w.controlled].changing, 'ohjaus on kentällä jatkavalla'); }
  assert.deepEqual(line(), [before[0], sub, ...before.slice(2)]);
  assert.equal(w.bench.home[1].number, before[1]);
});

test('pallollinen ei lähde vaihtoon Tabilla', () => {
  const w = setup(1, 0, 4); w.players[1].energy = 0.1;
  step(w, { ...idle, change: true });
  assert.equal(w.ball.owner, 1); assert.equal(w.players[1].changing, false);
  assert.equal(w.players.filter((p) => p.changing).length, 1);
});

test('kesken jäänyt vaihto valmistuu maalin jälkeen', () => {
  const w = createWorld(false), sub = w.bench.home[2].number;
  w.goalTimer = 0.5; w.ball.y = -16.8; w.players[2].energy = 0.5;
  step(w, { ...idle, change: true });
  run(w, idle, 60);
  assert.equal(w.players[2].number, sub);
});

test('S: napautus on spin-o-rama kämmenen puolelle, pitkä painallus kärkiveivi toiseen suuntaan', () => {
  for (const type of ['spin', 'tip'] as const) for (const hand of [1, -1] as const) {
    const w = setup(1, 0, 6), p = w.players[1]; p.hand = hand;
    run(w, { ...idle, y: -1 }, 20);
    const S = (deke: boolean) => ({ ...idle, y: -1, deke });
    for (let k = 0; k < (type === 'spin' ? 4 : 13) && !p.deke; k++) step(w, S(true));
    if (type === 'spin') { assert.equal(p.deke, null); step(w, S(false)); }
    assert.equal(p.deke!.type, type);
    const wall = w.players[7]; wall.x = p.x; wall.y = p.y - 2;
    const x = p.x, y = p.y; let side = 0, turned = 0, last = p.facing, reach = 0;
    while (p.deke) {
      step(w, S(type === 'tip')); // pohjassa pitäminen ei aloita uutta
      turned += Math.atan2(Math.sin(p.facing - last), Math.cos(p.facing - last)); last = p.facing;
      side = Math.max(side, Math.abs(p.x - x)); reach = Math.max(reach, Math.hypot(w.ball.x - p.x, w.ball.y - p.y));
      assert.equal(w.ball.owner, 1);
    }
    // y osoittaa ruudulla alas: pienenevä kulma on vastapäivään
    const ccw = type === 'spin' ? hand === 1 : hand === -1;
    assert.ok(Math.abs(Math.abs(turned) - Math.PI * 2) < 0.4, `${turned}`);
    assert.equal(turned < 0, ccw, `${type} ${hand}`);
    assert.ok(side > 0.8, `${type} ${side}`);
    console.log(type, hand, 'sivulle', side.toFixed(2), 'pallo enintään', reach.toFixed(2));
    for (let k = 0; k < 20; k++) step(w, S(type === 'tip'));
    assert.equal(p.deke, null); assert.equal(w.ball.owner, 1);
    assert.ok(p.y < y - 3, `${type} ohi`);
  }
});

test('pelaajan riisto onnistuu usein, harhautus suojaa', () => {
  const rate = (deke: boolean) => {
    let ok = 0;
    for (let s = 1; s <= 200; s++) {
      const w = createWorld(false); w.seed = s * 3557;
      const foe = w.players[7], me = w.players[1];
      foe.x = 0; foe.y = 0; foe.facing = Math.PI / 2; me.x = 0; me.y = 2.4;
      w.ball.y = 1.4; w.ball.owner = 7; me.noTouch = 0;
      if (deke) foe.deke = { type: 'spin', t: 0, dir: foe.facing, side: 1, speed: 0 };
      step(w, { ...idle, deke: true });
      if (w.ball.owner !== 7) ok++;
    }
    return ok / 200;
  };
  const plain = rate(false), faked = rate(true);
  assert.ok(plain > 0.65 && plain < 0.9, String(plain));
  assert.ok(faked < 0.25, String(faked));
});
