import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, defaultRules, newGame, step, type Team } from '../src/sim.ts';
import { ATTACK_IDS, type Plan } from '../src/plans.ts';
import { edge, killShape, killSpots, killWaits, powerKind, powerOn, powerSpots } from '../src/special.ts';

const idle = { x: 0, y: 0, sprint: false };
const match = (seed: number, attack: Plan['attack'] | null) => {
  const w = createWorld(false), plan: Plan = { attack: attack ?? 'rotate', defence: '212' };
  w.seed = seed; w.autopilot = true;
  newGame(w, true, { level: 'hard', rules: { ...defaultRules(1), foul: 0, strict: 0 }, ...(attack && { plans: { home: plan, away: plan } }) });
  return w;
};

test('kuvioiden paikat ovat kentällä ja erillään toisistaan', () => {
  const apart = (at: { x: number; y: number }[], n: number, least: number) => {
    assert.equal(at.length, n);
    at.forEach((a, i) => { assert.ok(Math.abs(a.x) < 9.5 && Math.abs(a.y) < 19); at.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > least)); });
  };
  for (const k of ['point', 'wide'] as const) for (const s of [1, -1] as const) apart(powerSpots(k, s), 5, 2.5);
  for (let x = -9; x <= 9; x += 3) for (let y = -5; y <= 17; y += 2) {
    apart(killSpots('diamond', { x, y }), 4, 2); apart(killSpots('box', { x, y }), 4, 2); apart(killSpots('triangle', { x, y }), 3, 2);
  }
  assert.deepEqual(ATTACK_IDS.filter((a) => powerKind(a) === 'wide').length, 2);
});

test('muoto valitaan pelaajamäärän ja ylivoimakuvion mukaan', () => {
  const w = match(3, 'rotate');
  assert.equal(edge(w, 'home'), 0); assert.equal(killWaits(w, 'away', { x: 0, y: -15 }), false);
  w.players[7].out = true;
  assert.deepEqual([edge(w, 'home'), edge(w, 'away'), killShape(w, 'away')], [1, -1, 'box']);
  w.plan.home!.special.on = 'point'; assert.equal(killShape(w, 'away'), 'diamond');
  w.players[9].out = true; assert.equal(killShape(w, 'away'), 'triangle');
  assert.equal(killWaits(w, 'away', { x: 0, y: 15 }), true, 'pallo kaukana: odotetaan'); assert.equal(killWaits(w, 'away', { x: 0, y: -15 }), false);
  const off = match(3, null); off.players[7].out = true; assert.equal(killWaits(off, 'away', { x: 0, y: 15 }), false, 'ilman taktiikoita ei muutosta');
});

test('kuvio syntyy ylivoimalla molemmille joukkueille ja purkautuu tasavoimin', () => {
  for (const [team, slots] of [['home', [7]], ['away', [1]], ['home', [7, 9]]] as [Team, number[]][]) for (const attack of ['rotate', 'wide'] as const) {
    const w = match(11, attack); let on = 0, wrong = 0;
    for (let k = 0; k < 6000 && !w.over; k++) {
      for (const s of slots) Object.assign(w.players[s], { out: true, x: -13, y: 0 });
      step(w, idle);
      const kind = powerOn(w, team);
      if (kind) { on++; if (kind !== (slots.length > 1 ? 'wide' : powerKind(attack))) wrong++; }
      assert.equal(powerOn(w, team === 'home' ? 'away' : 'home'), null);
    }
    assert.ok(on > 100, `${team} ${attack}: ${on}`); assert.equal(wrong, 0);
    for (const s of slots) Object.assign(w.players[s], { out: false, x: 0, y: 0 });
    for (let k = 0; k < 1200 && !w.over; k++) { step(w, idle); if (k > 3) assert.equal(powerOn(w, team), null); }
  }
});
