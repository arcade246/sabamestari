import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step, newGame, nextPeriod, drawTarget, defaultRules, clockRate, seated, skipToDraw, startTackle, DRAW, DT, MATCH, type Input, type World } from '../src/sim.ts';

const idle: Input = { x: 0, y: 0, sprint: false };

/** Pelaaja valitsee suunnan (x, y) ja painaa maasyöttöä hetkellä late suhteessa pilliin. Vastustajan reaktio foeAt. */
function draw(seed: number, late: number, x: number, y: number, foeAt?: number) {
  const w = createWorld(false); w.seed = seed * 7717;
  newGame(w, true);
  if (foeAt !== undefined) w.draw!.ai.away = { at: foeAt, x: 0, y: -1 };
  const at = w.draw!.whistle + late;
  for (let k = 0; k < 400 && w.draw; k++) step(w, { ...idle, ...(k > 5 && k < 20 ? { x, y } : {}), passLow: w.draw.t + DT >= at });
  assert.equal(w.draw, null);
  return w;
}
const won = (w: World) => (w.event!.type === 'early' ? w.event!.team === 'away' : w.event!.team === 'home');

test('nopeampi painallus pillin jälkeen voittaa, liian aikainen häviää', () => {
  assert.ok(won(draw(1, 0.15, 0, 1, 0.3)));
  assert.ok(!won(draw(1, 0.4, 0, 1, 0.3)));
  const early = draw(1, -0.2, 0, 1, 0.3);
  assert.equal(early.event!.type, 'early');
  assert.equal(early.event!.team, 'home');
  assert.equal(early.ball.last, 'away');
  assert.ok(won(draw(1, 0.4, 0, 1, -0.2)), 'vastustajan varaslähtö');
});

test('pohjassa pidetty nappi ei kelpaa eikä nuoli aloita', () => {
  const a = createWorld(); a.draw!.ai.away.at = 9;
  for (let k = 0; k < 400; k++) step(a, { ...idle, x: k % 20 < 10 ? 1 : 0 });
  assert.ok(a.draw && a.draw.stage === 'live' && a.draw.aim.x === 1);
  const w = createWorld();
  for (let k = 0; k < 400 && w.draw; k++) step(w, { ...idle, passLow: true });
  assert.ok(!won(w) || w.event!.type === 'early');
});

test('alas pakille, sivulle laiturille, eteenpäin itselle', () => {
  const role = (w: World) => w.players[w.passTarget!].role;
  assert.match(role(draw(2, 0.15, 0, 1, 0.3)), /^[LR]D$/);
  assert.equal(role(draw(2, 0.15, -1, 0, 0.3)), 'LW');
  assert.equal(role(draw(2, 0.15, 1, 0, 0.3)), 'RW');
  const w = draw(2, 0.15, 0, -1, 0.4);
  assert.equal(w.event!.type, 'through');
  for (let k = 0; k < 40; k++) { step(w, { ...idle, y: -1 }); }
  assert.equal(w.ball.owner, 1);
  assert.ok(w.players[1].y < -2.5, 'sentteri pääsi läpi');
  assert.ok(!won(draw(2, DRAW.forward + 0.05, 0, -1, 0.4)), 'myöhäinen eteenpäin veto epäonnistuu');
});

test('aloituksen voittoprosentti riippuu reaktiosta', () => {
  const pct = (late: number) => { let n = 0; for (let s = 1; s <= 200; s++) if (won(draw(s, late, 0, 1))) n++; return n / 2; };
  const r = { nopea: pct(0.15), keski: pct(0.27), hidas: pct(0.4) };
  console.log('aloitukset %', r);
  assert.ok(r.nopea > 88 && r.keski > 40 && r.keski < 75 && r.hidas < 20);
});

test('kokonainen ottelu: kolme erää, kello pysähtyy katkoilla, loppu ja uusi peli', () => {
  const w = createWorld(); w.autopilot = true; w.seed = 4242;
  let steps = 0, breaks = 0, live = 0, calm = 0;
  while (!w.over && steps++ < 60 * 60 * 30) {
    const clock = w.clock, period = w.period, stopped = w.draw !== null || w.restart !== null || w.goalTimer > 0 || w.breakTime > 0;
    step(w, idle);
    if (w.period !== period) breaks++;
    else if (stopped) assert.equal(w.clock, clock);
    else { live++; if (!w.penalties.length) calm++; }
  }
  assert.ok(w.over);
  assert.equal(breaks, MATCH.periods - 1);
  // Jäähyt hidastavat kelloa, joten ne voivat vain pidentää peliä
  const planned = MATCH.periods * w.rules.minutes * 60;
  assert.ok(live * DT > planned - 1 && live * DT < planned + 120 && calm * DT <= planned + 1, `${live * DT}`);
  console.log('ottelu', w.score, 'kesto min', ((steps * DT) / 60).toFixed(1));
  assert.ok(steps * DT < 18 * 60);
  const score = { ...w.score };
  step(w, idle);
  assert.deepEqual(w.score, score);
  newGame(w, true);
  assert.ok(!w.over && w.period === 1 && w.score.home === 0 && w.draw !== null);
});

test('maalin jälkeen tulee keskialoitus', () => {
  const w = createWorld(); w.draw = null; w.goalTimer = 0.1; w.ball.y = -17;
  for (let k = 0; k < 10; k++) step(w, idle);
  assert.ok(w.draw);
});

test('väsynyt vaihtuu itsestään, asetuksella pois', () => {
  const play = (auto: boolean, energy: number, ballY: number, owner = 7) => {
    const w = createWorld(); w.draw = null; w.autoLines = auto; w.seed = 77;
    for (const p of w.players.slice(0, 5)) p.energy = energy;
    Object.assign(w.players[owner], { x: 0, y: ballY }); Object.assign(w.ball, { owner, x: 0, y: ballY, last: w.players[owner].team });
    step(w, { x: 0, y: 0, sprint: false });
    return w.players.slice(0, 5).filter((p) => p.changing).length;
  };
  assert.equal(play(true, 0.4, -10), 0); // vastustajan pallolla ei vaihdeta
  assert.equal(play(true, 0.4, -10, 1), 1);
  assert.equal(play(false, 0.4, -10, 1), 0);
  assert.equal(play(true, 0.9, -10, 1), 0);
  assert.equal(play(true, 0.4, 10), 0); // ei oman pään puolustuksessa
});

test('automaattivaihto pitää kentällisen pirteämpänä kuin pelkkä pakkovaihto', () => {
  const low = (auto: boolean) => {
    const w = createWorld(); w.autoLines = auto; w.seed = 4242; let t = 0, n = 0, swaps = 0, was = w.players[0].number;
    for (let k = 0; k < 3 * 3600 && !w.over; k++) {
      const p = w.players[w.controlled], a = Math.atan2(w.ball.y - p.y, w.ball.x - p.x), hurt = w.restart?.injured;
      step(w, { x: Math.cos(a), y: Math.sin(a), sprint: k % 120 < 70 });
      if (hurt === 0) was = w.players[0].number; // loukkaantuneen tilalle tuleva ei ole kentällisen vaihto
      t += w.players.slice(0, 5).reduce((e, q) => e + q.energy, 0) / 5; n++;
      if (w.players[0].number !== was) { swaps++; was = w.players[0].number; }
    }
    return { mean: t / n, swaps };
  };
  const on = low(true), off = low(false);
  console.log('vaihdot', JSON.stringify({ on, off }));
  assert.ok(on.swaps >= 2 && on.mean > off.mean + 0.02);
  assert.ok(off.swaps >= 1 && off.swaps < on.swaps); // itse vaihdettaessa vain punaisella olevat pakotetaan vaihtoon
});

test('aloituksen laskuri alkaa vasta, kun kaikki ovat juosseet paikoilleen', () => {
  const w = createWorld(); w.draw = null; w.goalTimer = 0.01; w.ball.y = -17;
  w.players.forEach((p, i) => { if (p.role !== 'G') { p.x = (i % 6) - 2.5; p.y = -13 - (i % 3); } });
  let k = 0, jump = 0, was = w.players.map((p) => ({ x: p.x, y: p.y }));
  step(w, idle); assert.equal(w.draw!.stage, 'setup');
  for (; k < 600 && w.draw!.stage === 'setup'; k++) { step(w, idle); w.players.forEach((p, i) => { jump = Math.max(jump, Math.hypot(p.x - was[i].x, p.y - was[i].y)); }); was = w.players.map((p) => ({ x: p.x, y: p.y })); }
  assert.equal(w.draw!.stage, 'wait'); assert.ok(k > 60 && k < 420, `${k}`); assert.ok(jump < 0.3, `hyppäys ${jump}`);
  let wait = 0; while (w.draw?.stage === 'wait' && wait < 900) { step(w, idle); wait++; }
  assert.ok(Math.abs(wait * DT - 2) < 0.6, `${wait * DT}`); // vastustajan varaslähtö voi lyhentää
});

test('valittu kohde näkyy ja syöttö lähtee samalle pelaajalle', () => {
  for (const [x, y] of [[-1, 0], [1, 0], [-1, 1], [1, 1], [0, 1]]) {
    const w = createWorld(); w.draw!.ai.away.at = 9; w.seed = 99;
    step(w, idle); step(w, { ...idle, x, y }); for (let k = 0; k < 330; k++) step(w, idle);
    const t = drawTarget(w); assert.equal(w.draw!.stage, 'live'); assert.notEqual(t, null);
    step(w, { ...idle, passLow: true });
    assert.equal(w.passTarget, t, `${x} ${y}`);
  }
  const w = createWorld(); step(w, { ...idle, y: -1 }); assert.equal(drawTarget(w), null);
});

test('erätauolla pelaajat menevät penkin luo ja peli jatkuu vasta luvalla', () => {
  const w = createWorld(); w.draw = null; w.clock = 0.01; w.seed = 5;
  for (let k = 0; k < 10 && !w.breakTime; k++) step(w, idle);
  for (let k = 0; k < 60 * 12; k++) step(w, idle);
  assert.equal(w.period, 1); assert.ok(w.breakTime > 10);
  for (const p of w.players) assert.ok(p.x < -6 && (p.team === 'home' ? p.y > 1 : p.y < -1), `${p.team} ${p.role} ${p.x} ${p.y}`);
  const at = w.players.map((p) => p.x + p.y); for (let k = 0; k < 60; k++) step(w, idle);
  assert.ok(w.players.some((p, i) => Math.abs(p.x + p.y - at[i]) > 0.1), 'liikehtivät');
  nextPeriod(w); assert.equal(w.period, 2); assert.equal(w.draw!.stage, 'setup');
  for (let k = 0; k < 420 && w.draw!.stage === 'setup'; k++) step(w, idle);
  assert.equal(w.draw!.stage, 'wait'); assert.equal(w.clock, MATCH.length);
});

test('jäähyllä oleva juoksee vastakkaisen laidan penkille ja takaisin', () => {
  let n = 0;
  for (let s = 1; s < 60 && n < 3; s++) {
    const w = createWorld(); w.autopilot = true; w.seed = s * 7919; let jump = 0;
    for (let k = 0; k < 40000 && !w.over && !w.penalties.length; k++) step(w, idle);
    const k = w.penalties[0]; if (!k) continue; n++;
    let p = w.players[k.slot], x = p.x, y = p.y;
    for (let i = 0; i < 300 && !seated(p); i++) { step(w, idle); p = w.players[k.slot]; if (!w.penalties.includes(k)) break; jump = Math.max(jump, Math.hypot(p.x - x, p.y - y)); x = p.x; y = p.y; }
    if (w.penalties.includes(k)) assert.ok(seated(p) && p.x > 10);
    assert.ok(jump < 0.2, `${jump}`);
  }
  assert.equal(n, 3); assert.equal(typeof startTackle, 'function');
});

test('lopussa kello käy todellisia sekunteja ja jäähy hidastaa kelloa', () => {
  for (const minutes of [1, 2, 3]) {
    const w = createWorld(); newGame(w, true, { level: 'easy', rules: defaultRules(minutes) });
    assert.equal(w.rules.penalty, minutes === 1 ? 20 : 30); assert.equal(w.rules.final, minutes === 1 ? 15 : 25);
    const base = clockRate(w); w.penalties.push({ team: 'away', slot: 7, left: 9 });
    assert.ok(clockRate(w) < base); w.clock = w.rules.final; assert.equal(clockRate(w), 1);
  }
});

test('maalin tehnyt joukkue tuulettaa tekijän luona ja vastustaja palaa jo omalle puolelleen', () => {
  const w = createWorld(); w.draw = null; w.seed = 3;
  w.players[11].x = 5; w.players[11].noTouch = 9; w.players[1].y = -10; w.touched.home = 1;
  Object.assign(w.ball, { owner: null, x: 0, y: -15.5, vx: 0, vy: -25, z: 0.1, vz: 0, kind: 'shot', last: 'home', direct: false });
  for (let k = 0; k < 10 && w.goalTimer <= 0; k++) step(w, idle);
  assert.equal(w.score.home, 1); assert.equal(w.scorer, 1);
  w.holdDraw = true;
  for (let k = 0; k < 170; k++) step(w, idle);
  const star = w.players[1]; assert.ok(Math.abs(star.x) > 5 && star.y < -10);
  assert.ok(w.players.slice(0, 5).filter((p) => Math.hypot(p.x - star.x, p.y - star.y) < 3.5).length >= 3);
  // Aloitus odottaa hidastuksen ajan, ohitus siirtää heti paikoilleen
  for (let k = 0; k < 60 * 12; k++) step(w, idle);
  assert.equal(w.draw!.stage, 'setup');
  skipToDraw(w); assert.equal(w.draw!.stage, 'wait'); assert.equal(w.draw!.whistle, 2);
  for (const i of [0, 2, 3, 4]) assert.equal(w.players[i].x, w.players[i].homeX);
});

test('hidastuksen ohitus kesken tuuletuksen ja jatkoajalla', () => {
  const w = createWorld(); w.draw = null; w.goalTimer = 2; skipToDraw(w);
  assert.equal(w.goalTimer, 0); assert.equal(w.draw!.stage, 'wait');
  const o = createWorld(); o.draw = null; o.goalTimer = 2; o.period = MATCH.periods + 1; skipToDraw(o); assert.ok(o.over);
});
