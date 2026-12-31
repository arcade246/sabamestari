import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, seated, step, DT, type Input, type World } from '../src/sim.ts';
import { turnWorld } from '../src/duel.ts';
import { Ears } from '../src/cues.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
/** Pelaa, kunnes joku saa jäähyn. */
function booked(seed: number, before: (w: World) => void = () => {}): World | null {
  const w = createWorld(); w.autopilot = true; w.seed = seed * 7919; w.rules.strict = 3;
  for (let k = 0; k < 30000 && !w.over; k++) { before(w); step(w, idle); if (w.booking) return w; }
  return null;
}

test('jäähy: tuomari juoksee luo, osoittaa penkkiä ja vasta sitten pelaaja lähtee, noin 5 sekuntia', () => {
  const moods = new Set<number>(), times: number[] = [];
  for (let s = 1; s <= 40; s++) {
    const w = booked(s); if (!w) continue;
    const slot = w.booking!.slot, k = w.penalties.find((q) => q.slot === slot)!, from = { ...w.players[slot] }, stages: string[] = []; let t = 0, near = 99, hits = 0; moods.add(k.mood!);
    const ears = new Ears(); ears.hear(w);
    while (w.booking && t < 10) {
      const b = w.booking, p = w.players[slot]; if (stages.at(-1) !== b.stage) stages.push(b.stage);
      if (b.stage !== 'go') assert.ok(Math.hypot(p.x - from.x, p.y - from.y) < 0.2, 'odottaa tuomaria');
      if (b.stage === 'point') near = Math.min(near, Math.hypot(w.ref.x - p.x, w.ref.y - p.y));
      assert.notEqual(w.restart?.stage, 'ready'); step(w, idle); t += DT; hits += ears.hear(w).filter((c) => c.id === 'board').length;
    }
    times.push(t); assert.deepEqual(stages, ['run', 'point', 'go']); assert.ok(near < 2.5, `tuomari ${near}`);
    for (let n = 0; n < 600 && w.penalties.includes(k) && !seated(w.players[slot]); n++) { step(w, idle); hits += ears.hear(w).filter((c) => c.id === 'board').length; }
    if (w.penalties.includes(k)) assert.ok(seated(w.players[slot]));
    if (k.mood === 2 && w.penalties.includes(k)) assert.ok(hits >= 3, `laitaan ${hits}`);
  }
  console.log('jäähyn näyttäminen (s)', Math.min(...times).toFixed(1), Math.max(...times).toFixed(1), 'kpl', times.length);
  assert.ok(times.length > 10 && Math.max(...times) <= 5 && Math.min(...times) > 2); assert.equal(moods.size, 3);
});

test('jäähyn tullessa molemmat vaihtavat pelipaikoittain ne, joiden tilalle on pirteämpi', () => {
  let n = 0;
  for (let s = 1; s <= 12; s++) {
    // Kotona kaikki kentällä väsyneempiä, vieraissa vain laiturit
    const w = booked(s, (v) => { v.autoLines = true; v.players.forEach((p, i) => { p.energy = p.role === 'G' ? 1 : i < 6 ? 0.7 : i % 6 === 0 || i % 6 === 2 ? 0.7 : 1; }); for (const t of ['home', 'away'] as const) for (const q of v.bench[t]) q.energy = 0.9; });
    if (!w || w.penalties.length > 1) continue;
    n++; const out = w.booking!.slot;
    for (let i = 0; i < 5; i++) if (i !== out && w.players[i].down <= 0) assert.ok(w.players[i].changing, `koti ${i}`);
    for (const i of [6, 8]) if (i !== out) assert.ok(w.players[i].changing, `vieras ${i}`);
    for (const i of [7, 9, 10]) assert.ok(!w.players[i].changing, `pirteä ${i} jää kentälle`);
  }
  assert.ok(n > 4);
});

test('vieras näkee jäähyn saajan oikein', () => {
  const w = booked(3) ?? booked(4)!, t = turnWorld(w), p = w.players[w.booking!.slot], q = t.players[t.booking!.slot];
  assert.equal(q.number, p.number); assert.notEqual(q.team, p.team);
});
