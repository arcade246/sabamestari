import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step, startTackle, DT, HITIN, PENALTY, type EventType, type Input, type Level, type World } from '../src/sim.ts';

const idle: Input = { x: 0, y: 0, sprint: false };

/** Tekoälyottelu, kunnes ehto täyttyy. */
function until(seed: number, ok: (w: World) => boolean, minutes = 12) {
  const w = createWorld(); w.autopilot = true; w.seed = seed * 7919;
  for (let k = 0; k < minutes * 3600 && !w.over; k++) { step(w, idle); if (ok(w)) return w; }
  return null;
}
const some = (ok: (w: World) => boolean) => { for (let s = 1; s < 60; s++) { const w = until(s, ok); if (w) return w; } throw new Error('tilannetta ei syntynyt'); };
const type = (w: World): EventType | undefined => w.event?.type;

/** Oma sentteri taklaa pallollista kohdasta (dx, dy); vastustaja menee alaspäin. */
function fouls(dx: number, dy: number, input: Partial<Input> | 'shoulder', level: Level = 'hard') {
  let n = 0, pen = 0;
  for (let s = 1; s <= 400; s++) {
    const w = createWorld(); w.draw = null; w.level = level; w.seed = s * 3557;
    w.players.forEach((p, i) => { p.ai.think = 9; if (p.role !== 'G' && i !== 1 && i !== 7) { p.x = i < 6 ? -8 : 8; p.y = i < 6 ? 12 + (i % 3) : -12 - (i % 3); } });
    const foe = w.players[7], me = w.players[1];
    foe.x = 0; foe.y = 0; foe.facing = Math.PI / 2; me.x = dx; me.y = dy; me.facing = Math.atan2(-dy, -dx);
    Object.assign(w.ball, { x: 0, y: 1.4, owner: 7, last: 'away' }); w.controlled = 1;
    for (let k = 0; k < 30 && !w.restart; k++) { if (k === 0 && input === 'shoulder') startTackle(w, me, 'shoulder'); step(w, { ...idle, ...(k === 0 && input !== 'shoulder' ? input : {}) }); }
    if (type(w) === 'foul' || type(w) === 'penalty') n++;
    if (type(w) === 'penalty') { pen++; assert.ok(me.out); }
  }
  return { foul: n / 400, penalty: pen / 400 };
}

test('riketodennäköisyys riippuu keinosta ja suunnasta', () => {
  const r = { hardBeside: fouls(1.6, 0, { shoot: true }), hardBehind: fouls(0, -1.7, { shoot: true }), shoulderBeside: fouls(1.6, 0, 'shoulder'), pokeFront: fouls(0, 2.6, { deke: true }) };
  console.log('rikkeet', r);
  assert.ok(r.hardBehind.foul > r.hardBeside.foul + 0.1);
  assert.ok(r.hardBeside.foul > r.shoulderBeside.foul + 0.04);
  assert.ok(r.shoulderBeside.foul < 0.12 && r.pokeFront.foul < 0.08);
  assert.ok(r.hardBehind.penalty > 0.02 && r.hardBehind.penalty < 0.2);
  const easy = fouls(0, -1.7, { shoot: true }, 'easy').foul, normal = fouls(0, -1.7, { shoot: true }, 'normal').foul;
  assert.ok(easy < normal && normal < r.hardBehind.foul, `${easy} ${normal}`);
});

test('jäähy kestää 30 sekuntia peliaikaa ja joukkue pelaa vajaalla', () => {
  let checked = 0;
  for (let s = 1; s < 40 && checked < 3; s++) {
    const w = until(s, (v) => type(v) === 'penalty');
    if (!w) continue;
    const k = w.penalties[0], p = w.players[k.slot], goals = w.score.home + w.score.away;
    assert.ok(p.out && k.left === w.rules.penalty);
    assert.equal(w.restart?.kind, 'free');
    assert.notEqual(w.restart?.team, k.team);
    let live = 0;
    while (w.penalties.includes(k) && w.score.home + w.score.away === goals) { const c = w.clock; assert.ok(w.players[k.slot].out); assert.notEqual(w.ball.owner, k.slot); step(w, idle); if (w.clock < c) live++; }
    if (w.score.home + w.score.away !== goals) continue;
    assert.ok(Math.abs(live * DT - w.rules.penalty) < 0.1);
    assert.ok(!w.players[k.slot].out && Math.abs(w.players[k.slot].x) < 10);
    checked++;
  }
  assert.equal(checked, 3);
});

test('ylivoimamaali päättää jäähyn', () => {
  const w = some((v) => type(v) === 'penalty'), k = w.penalties[0], sign = k.team === 'home' ? 1 : -1;
  w.restart = null;
  const keeper = w.players[k.team === 'home' ? 5 : 11]; keeper.x = 5; keeper.noTouch = 9;
  Object.assign(w.ball, { owner: null, x: 0, y: 15.5 * sign, vx: 0, vy: 25 * sign, z: 0.1, vz: 0, kind: 'shot', last: k.team === 'home' ? 'away' : 'home', direct: false });
  for (let i = 0; i < 6 && w.goalTimer <= 0; i++) step(w, idle);
  assert.equal(type(w), 'goal');
  assert.ok(!w.players[k.slot].out);
});

test('aloitus onnistuu, vaikka sentteri on jäähyllä', () => {
  const w = createWorld(); w.players[1].out = true; w.penalties.push({ team: 'home', slot: 1, left: 100 });
  w.draw = null; w.goalTimer = 0.01;
  step(w, idle);
  assert.ok(w.draw);
  assert.notEqual(w.controlled, 1);
  for (let k = 0; k < 600 && w.draw.stage === 'setup'; k++) step(w, idle);
  assert.ok(Math.abs(w.players[w.controlled].x) < 1.5 && w.players[1].out);
  for (let k = 0; k < 900 && w.draw; k++) step(w, idle);
  assert.equal(w.draw, null);
});

test('vapaalyönnistä saa laukoa suoraan maaliin, vastustajat 3 metrin päässä', () => {
  let goals = 0, shots = 0;
  for (let s = 1; s <= 30; s++) {
    const w = until(s, (v) => v.restart?.kind === 'free' && v.restart.team === 'home' && v.restart.stage === 'ready');
    if (!w) continue;
    const r = w.restart!; w.autopilot = false; w.controlled = r.taker; w.players[r.taker].charge = null;
    for (const p of w.players) if (p.team === 'away' && p.role !== 'G' && !p.out && p.down <= 0) assert.ok(Math.hypot(p.x - r.x, p.y - r.y) > HITIN.clear - 0.4);
    step(w, idle);
    for (let k = 0; k < 20; k++) step(w, { ...idle, shoot: true });
    assert.equal(w.players[r.taker].charge?.move, 'slap');
    step(w, idle);
    assert.equal(w.restart, null); assert.equal(w.ball.direct, false);
    shots++; for (let k = 0; k < 90 && !w.restart; k++) { step(w, idle); if (type(w) === 'goal') { goals++; break; } }
  }
  console.log('vapaalyöntilaukauksia', shots, 'maaleja', goals);
  assert.ok(shots > 10);
});

test('loukkaantunut on poissa erän loppuun ja tuuraaja pelaa', () => {
  const w = some((v) => v.restart?.injured != null), i = w.restart!.injured!, p = w.players[i], hurt = p.number, period = w.period;
  while (w.restart && w.restart.injured !== null) step(w, idle);
  assert.notEqual(p.number, hurt);
  assert.ok(w.bench[p.team].some((q) => q.number === hurt && q.hurt));
  while (w.period === period && !w.over) { step(w, idle); if (w.period === period) assert.ok(w.players.every((q) => q.number !== hurt || q.team !== p.team)); }
  if (!w.over) assert.ok(w.bench[p.team].every((q) => !q.hurt));
});

test('joukkueissa on aina samat 10 kenttäpelaajaa ja enintään kaksi jäähyllä', () => {
  let hurt = 0;
  for (let s = 1; s <= 6; s++) {
    const w = createWorld(); w.autopilot = true; w.seed = s * 131071;
    const roster = (t: 'home' | 'away') => [...w.players.filter((p) => p.team === t && p.role !== 'G'), ...w.bench[t]].map((p) => p.number).sort((a, b) => a - b).join();
    const home = roster('home'), away = roster('away');
    let was: number | null = null;
    for (let k = 0; k < 80000 && !w.over; k++) {
      step(w, idle);
      const now = w.restart?.injured ?? null; if (now !== null && was === null) hurt++; was = now;
      if (k % 30 === 0) { assert.equal(roster('home'), home); assert.equal(roster('away'), away); }
      for (const t of ['home', 'away']) assert.ok(w.players.filter((p) => p.out && p.team === t).length <= PENALTY.most);
      assert.equal(w.players.filter((p) => p.out).length, w.penalties.length);
    }
    assert.ok(w.over);
  }
  console.log('loukkaantumisia 6 ottelussa', hurt);
});

test('jokainen aiheutettu vapaalyönti kasvattaa pelaajan jäähyriskiä', () => {
  const rate = (before: number) => {
    let n = 0, pen = 0;
    for (let s = 1; s <= 700; s++) {
      const w = createWorld(); w.draw = null; w.seed = s * 3557; if (before) w.fouls.home[w.players[1].number] = before;
      w.players.forEach((p, i) => { p.ai.think = 9; if (p.role !== 'G' && i !== 1 && i !== 7) { p.x = i < 6 ? -8 : 8; p.y = i < 6 ? 12 + (i % 3) : -12 - (i % 3); } });
      Object.assign(w.players[7], { x: 0, y: 0, facing: Math.PI / 2 }); Object.assign(w.players[1], { x: 0, y: -1.7, facing: Math.PI / 2 });
      Object.assign(w.ball, { x: 0, y: 1.4, owner: 7, last: 'away' }); w.controlled = 1;
      for (let k = 0; k < 30 && !w.restart; k++) step(w, { ...idle, shoot: k === 0 });
      if (type(w) !== 'foul' && type(w) !== 'penalty') continue;
      n++; assert.equal(w.fouls.home[w.players[1].number], before + 1);
      if (type(w) === 'penalty') pen++;
    }
    return pen / n;
  };
  const r = [0, 2, 5].map(rate); console.log('jäähyn todennäköisyys rikkeestä, kun aiempia on 0, 2 ja 5', r);
  assert.ok(r[1] > r[0] + 0.1 && r[2] > r[1] + 0.15);
});

test('pallottoman taklaaminen on selvästi suurempi riski kuin puhdas taklaus', () => {
  const rate = (own: boolean, level: Level, away = 8) => {
    let foul = 0, pen = 0;
    for (let s = 1; s <= 500; s++) {
      const w = createWorld(); w.draw = null; w.level = level; w.seed = s * 3557;
      w.players.forEach((p, i) => { p.ai.think = 99; if (p.role !== 'G' && i !== 1 && i !== 7) { p.x = i < 6 ? -9 : 9; p.y = (i % 6) * 2 - 4; } });
      Object.assign(w.players[7], { x: 0, y: 0, facing: Math.PI / 2 }); Object.assign(w.players[1], { x: 1.6, y: 0, facing: Math.PI }); w.controlled = 1;
      if (own) Object.assign(w.ball, { x: 0, y: 1.4, owner: 7, last: 'away' }); else { Object.assign(w.players[9], { x: away, y: -10 }); Object.assign(w.ball, { x: away, y: -9, owner: 9, last: 'away' }); }
      for (let k = 0; k < 30 && !w.restart; k++) step(w, { ...idle, shoot: k === 0 });
      if (type(w) === 'foul' || type(w) === 'penalty') foul++;
      if (type(w) === 'penalty') pen++;
    }
    return { foul: foul / 500, pen: pen / 500 };
  };
  const clean = rate(true, 'normal'), off = rate(false, 'normal'), easy = rate(false, 'easy'); console.log('W-taklaus', { clean, off, easy });
  assert.ok(clean.foul < 0.2 && clean.pen < 0.06); assert.ok(off.foul > 0.35 && off.foul < 0.55 && off.pen > 0.1 && off.pen < 0.22);
  assert.ok(easy.foul < off.foul - 0.15);
});
