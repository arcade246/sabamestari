import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step, SHOULDER, startTackle, BLOCK, DT, FALL, TACKLE, TACKLE_LOCK, type Input, type World } from '../src/sim.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
const run = (w: World, i: Input, n: number) => { for (let k = 0; k < n; k++) step(w, i); };

/** Vastustajan sentteri (7) kuljettaa palloa alas, oma sentteri (1) kohdassa (dx, dy) siitä. */
function duel(seed: number, dx: number, dy: number) {
  const w = createWorld(false); w.seed = seed * 3557;
  w.players.forEach((p, i) => { if (p.role !== 'G' && i !== 1 && i !== 7) { p.x = i < 6 ? -8 : 8; p.y = i < 6 ? 12 + i : -12 - (i - 6); } });
  const foe = w.players[7], me = w.players[1];
  foe.x = 0; foe.y = 0; foe.facing = Math.PI / 2; me.x = dx; me.y = dy; me.facing = Math.atan2(-dy, -dx);
  w.ball.x = 0; w.ball.y = 1.4; w.ball.owner = 7; w.ball.last = 'away';
  return { w, foe, me };
}
function rates(n: number, dx: number, dy: number, input: Partial<Input> | 'shoulder', prep: (d: ReturnType<typeof duel>) => void = () => {}) {
  const c = { win: 0, foeDown: 0, meDown: 0 };
  for (let s = 1; s <= n; s++) {
    const d = duel(s, dx, dy); prep(d);
    let foeDown = false, meDown = false, lost = false;
    for (let k = 0; k < 40; k++) {
      if (k === 0 && input === 'shoulder') startTackle(d.w, d.me, 'shoulder');
      step(d.w, { ...idle, ...(k === 0 && input !== 'shoulder' ? input : {}) });
      foeDown ||= d.foe.down > 0; meDown ||= d.me.down > 0; lost ||= d.w.ball.owner !== 7;
    }
    if (lost) c.win++; if (foeDown) c.foeDown++; if (meDown) c.meDown++;
  }
  return { win: c.win / n, foeDown: c.foeDown / n, meDown: c.meDown / n };
}

test('olkapää toimii rinnalta paremmin kuin edestä, kova taklaus kaataa useammin', () => {
  const beside = rates(400, 1.6, 0, 'shoulder'), front = rates(400, 0, 1.9, 'shoulder'), hard = rates(400, 1.6, 0, { shoot: true });
  console.log({ beside, front, hard });
  assert.ok(beside.win > front.win + 0.12);
  assert.ok(hard.foeDown > beside.foeDown + 0.2);
  assert.ok(hard.win > beside.win);
});

test('väsynyt taklaaja onnistuu huonommin ja harhautus suojaa', () => {
  const fresh = rates(400, 1.6, 0, 'shoulder');
  const tired = rates(400, 1.6, 0, 'shoulder', ({ me }) => { me.energy = 0.05; });
  const deke = rates(400, 1.6, 0, 'shoulder', ({ foe }) => { foe.deke = { type: 'spin', t: 0, dir: foe.facing, side: 1, speed: 0 }; });
  assert.ok(tired.win < fresh.win - 0.05, `${tired.win} ${fresh.win}`);
  assert.ok(deke.win < fresh.win - 0.1, `${deke.win} ${fresh.win}`);
});

test('huti kovassa taklauksessa jättää pois pelistä', () => {
  const { w, me, foe } = duel(1, 3.8, 0);
  step(w, { ...idle, shoot: true });
  assert.ok(me.tackle); foe.y = -6; // väistää alta
  run(w, idle, Math.ceil(TACKLE.hard.time / DT) + 2);
  assert.equal(me.tackle, null);
  assert.ok(me.stun > 0.6 || me.down > 0);
});

test('kaatunut menettää pallon, ei liiku ohjaten, ohjaus vaihtuu ja hän nousee', () => {
  let seen = false;
  for (let s = 1; s < 60 && !seen; s++) {
    const { w, foe } = duel(s, 1.6, 0);
    step(w, { ...idle, shoot: true });
    run(w, idle, 30);
    if (foe.down <= 0) continue;
    seen = true;
    assert.notEqual(w.ball.owner, 7);
    run(w, idle, Math.ceil((FALL.max + 0.5) / DT));
    assert.equal(foe.down, 0);
  }
  assert.ok(seen);
  const { w, me } = duel(3, 5, 5);
  me.down = 1.5;
  step(w, idle);
  assert.notEqual(w.controlled, 1);
  const y = me.y;
  run(w, { ...idle, y: -1 }, 30);
  assert.ok(Math.abs(me.y - y) < 0.2);
});

test('S katkoo läheltä menevän syötön, ilman painallusta se menee ohi', () => {
  const cut = (press: boolean) => {
    let ok = 0;
    for (let s = 1; s <= 200; s++) {
      const { w, me } = duel(s, 1.3, 4);
      me.facing = 0; // lapa poispäin syöttölinjasta
      Object.assign(w.ball, { owner: null, kind: 'pass', last: 'away', x: 0, y: 1.5, vx: 0, vy: 17 });
      let hit = false;
      for (let k = 0; k < 25; k++) { step(w, { ...idle, deke: press && k === 2 }); hit ||= w.event?.type === 'cut' || w.ball.owner === 1; }
      if (hit) ok++;
    }
    return ok / 200;
  };
  const pressed = cut(true), none = cut(false);
  console.log({ pressed, none });
  assert.ok(pressed > 0.7 && pressed < 0.97);
  assert.ok(none < 0.1);
});

test('W-taklaus: useimmiten pallo irtoaa, mutta vain osa kaatuu', () => {
  const r = rates(600, 1.6, 0, { shoot: true });
  console.log('W-taklaus', r);
  assert.ok(r.win > 0.6);
  assert.ok(r.foeDown > 0.2 && r.foeDown < r.win - 0.2);
});

test('S: polviasento blokkaa vedon, seisova päästää useammin läpi', () => {
  const rate = (block: boolean, dx: number) => {
    let ok = 0;
    for (let s = 1; s <= 200; s++) {
      const w = createWorld(); w.draw = null; w.seed = s * 3557;
      w.players.forEach((p, i) => { p.ai.think = 9; if (p.role !== 'G' && i !== 1) { p.x = i < 6 ? -8 : 8; p.y = -10; } });
      const me = w.players[1]; w.controlled = 1;
      Object.assign(me, { x: dx, y: 6, vx: 0, vy: 0 });
      Object.assign(w.ball, { owner: null, kind: 'shot', last: 'away', x: 0, y: 0, z: 0.1, vx: 0, vy: 21, vz: 2 });
      let hit = false;
      for (let k = 0; k < 25; k++) { step(w, { ...idle, deke: block }); hit ||= w.event?.type === 'block'; }
      if (hit) ok++;
      if (block) assert.ok(me.block);
    }
    return ok / 200;
  };
  const near = rate(true, 0.5), wide = rate(true, 1.5), none = rate(false, 0.5);
  console.log('blokki', { near, wide, none });
  assert.ok(near > 0.75 && near < 0.97); assert.ok(wide < 0.05); assert.equal(none, 0);
});

test('S pohjassa kaukana pallollisesta menee polvelle, pysyy paikallaan ja nousee', () => {
  const { w, me } = duel(1, 0, 6);
  step(w, { ...idle, deke: true }); assert.equal(me.block, null);
  run(w, { ...idle, deke: true }, 15); assert.ok(me.block);
  const y = me.y; run(w, { ...idle, y: -1, deke: true }, 30);
  assert.ok(me.block && Math.abs(me.y - y) < 0.3);
  run(w, { ...idle, y: -1 }, 5); assert.equal(me.block, null);
  // Pohjassa pitäminenkään ei jatku loputtomiin
  run(w, idle, 60); run(w, { ...idle, deke: true }, Math.ceil((BLOCK.max + BLOCK.hold) / DT) + 30);
  assert.equal(me.block, null);
  // Lähellä S on yhä riisto
  const d = duel(2, 0, 2.6); step(d.w, { ...idle, deke: true });
  assert.equal(d.me.block, null); assert.ok(d.me.pokeWait > 0 || d.w.ball.owner !== 7);
});

/** Oma sentteri spurttaa pallollista kohti; palauttaa, mitä pallolle ja pelaajille kävi. */
function sprintAt(dx: number, dy: number, sprint: boolean, away = false) {
  const c = { tackle: 0, win: 0, mine: 0, loose: 0, air: 0, down: 0 }, n = 400;
  for (let s = 1; s <= n; s++) {
    const { w, foe, me } = duel(s, dx, dy), l = Math.hypot(dx, dy), k = away ? 1 : -1;
    me.vx = (k * dx / l) * 8; me.vy = (k * dy / l) * 8;
    let tackled = false, mine = false, lost = false, air = false, down = false;
    for (let j = 0; j < 40; j++) {
      step(w, { ...idle, x: (k * dx) / l, y: (k * dy) / l, sprint });
      tackled ||= me.tackle !== null; down ||= foe.down > 0;
      if (!lost && w.ball.owner !== 7) { lost = true; mine = w.ball.owner === 1; }
      air ||= w.ball.z > 0.3;
    }
    if (tackled) c.tackle++; if (lost) c.win++; if (mine) c.mine++; if (lost && !mine) c.loose++; if (air) c.air++; if (down) c.down++;
  }
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v / n])) as typeof c;
}

test('spurtti pallollista päin on olkapäätaklaus, joka vie pallon usein', () => {
  const beside = sprintAt(2.6, 0, true), front = sprintAt(0, 3.2, true), jog = sprintAt(2.6, 0, false), past = sprintAt(2, 0, true, true), back = sprintAt(0, -2.4, true);
  console.log('spurttitaklaus', JSON.stringify({ beside, front, back }));
  assert.equal(beside.tackle, 1); assert.ok(front.tackle > 0.9);
  assert.equal(jog.tackle, 0); assert.equal(past.tackle, 0); assert.equal(back.tackle, 0);
  assert.ok(beside.win > 0.65 && beside.win < 0.95);
  assert.ok(beside.mine > 0.2 && beside.loose > 0.2 && beside.air > 0.05 && beside.down > 0.05 && beside.down < 0.4);
  assert.ok(SHOULDER.near < 2.6);
});

test('S:n naputus riiston jälkeen ei tee harhautusta, tauon jälkeen tekee', () => {
  let seen = 0;
  for (let s = 1; s <= 80; s++) {
    const { w, me, foe } = duel(s, 0, 2.6);
    let since = -1;
    for (let k = 0; k < 90; k++) {
      step(w, { ...idle, deke: k % 8 < 3 }); // noin 7 painallusta sekunnissa
      if (w.ball.owner === 1 && since < 0) { since = k; foe.x = 9; foe.y = -15; }
      if (since >= 0 && k - since < 50) assert.equal(me.deke, null, `siemen ${s}`);
    }
    if (since < 0 || w.ball.owner !== 1) continue;
    seen++;
    run(w, idle, 60);
    if (w.ball.owner !== 1) continue;
    step(w, { ...idle, deke: true }); step(w, idle);
    assert.equal(me.deke?.type, 'spin');
  }
  assert.ok(seen > 20, String(seen));
});

/** W:tä naputetaan (väli 9 ruutua) taklauksesta alkaen; y = pelipaikka, oma puolisko on y > 0. */
function mash(y: number) {
  const c = { won: 0, shots: 0 };
  for (let s = 1; s <= 150; s++) {
    const { w, foe, me } = duel(s, 1.6, 0);
    foe.y += y; me.y += y; w.ball.y += y;
    let got = -1;
    for (let k = 0; k < 110; k++) {
      const had = w.ball.owner !== null && w.players[w.ball.owner].team === 'home';
      if (had && got < 0) { got = k; c.won++; }
      if (got >= 0 && k > got + 40) break;
      step(w, { ...idle, shoot: k % 9 < 3 });
      if (w.ball.kind === 'shot' && w.ball.owner === null && w.ball.last === 'home' && Math.hypot(w.ball.vx, w.ball.vy) > 12) { c.shots++; break; }
    }
  }
  return c;
}
test('W:n naputus ei laukaise taklauksella voitettua palloa omalla puoliskolla, hyökkäysalueella laukaisee', () => {
  const own = mash(9), attack = mash(-9);
  console.log('W-naputus', JSON.stringify({ own, attack }));
  assert.ok(own.won > 40); assert.equal(own.shots, 0); assert.ok(attack.shots > 30);
});
test('taklauksen jälkeen W laukaisee omaltakin puoliskolta, kun naputus on loppunut', () => {
  const { w, foe, me } = duel(1, 1.6, 0);
  foe.y += 9; me.y += 9; w.ball.y += 9;
  step(w, { ...idle, shoot: true }); assert.ok(w.tackleTap);
  me.tackle = null; w.ball.owner = 1; w.ball.last = 'home';
  step(w, idle); step(w, { ...idle, shoot: true }); assert.equal(me.charge, null);
  run(w, idle, Math.ceil(TACKLE_LOCK.first / DT) + 2);
  assert.equal(w.ball.owner, 1); step(w, { ...idle, shoot: true }); assert.ok(me.charge);
});
