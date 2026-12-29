import test from 'node:test';
import assert from 'node:assert/strict';
import { Ears, mood, type CueId } from '../src/cues.ts';
import { VOICES } from '../src/sound.ts';
import { PARTIES, partyMove, partyOf, starGap } from '../src/party.ts';
import { cleanStore } from '../src/store.ts';
import { DT, createWorld, defaultRules, newGame, step } from '../src/sim.ts';

const idle = { x: 0, y: 0, sprint: false };
function match(seed: number, seconds: number) {
  const w = createWorld(); w.seed = seed * 104729; w.autopilot = true; newGame(w, true, { rules: defaultRules(1) }); return { w, steps: Math.round(seconds / DT) };
}

test('ottelusta kuuluu monipuolisesti ääniä, ja maalin ja pillin äänet tulevat kerran tapahtumaa kohti', () => {
  const heard: Partial<Record<CueId, number>> = {}; let goals = 0, live = 0, count = 0, time = 0;
  for (const seed of [1, 2, 3]) {
    const { w, steps } = match(seed, 150), ears = new Ears(); let score = 0, stage = '';
    for (let k = 0; k < steps && !w.over; k++) {
      step(w, idle); time += DT;
      if (w.score.home + w.score.away !== score) { score = w.score.home + w.score.away; goals++; }
      if (w.draw?.stage === 'live' && stage !== 'live') live++; stage = w.draw?.stage ?? '';
      for (const c of ears.hear(w)) { heard[c.id] = (heard[c.id] ?? 0) + 1; count++; assert.ok(c.vol >= 0 && c.vol <= 1 && Math.abs(c.x) <= 1.1 && VOICES[c.id], c.id); }
      const m = mood(w); assert.ok(m >= 0 && m <= 1);
    }
  }
  console.log('äänet', JSON.stringify(heard), (count / time).toFixed(1), '/s');
  assert.ok(goals > 0); assert.equal(heard.horn, goals); assert.equal((heard.roar ?? 0) + (heard.groan ?? 0), goals); assert.ok(heard.whistle! >= live);
  for (const id of ['touch', 'board', 'save', 'steal', 'tackle'] as const) assert.ok(heard[id]! > 3, `${id} ${heard[id]}`);
  assert.ok(count / time < 6, 'ei jatkuvaa rätinää');
});

test('kuuntelu ei muuta peliä, eikä aikahyppy soita mitään', () => {
  const a = match(5, 20), b = match(5, 20), ears = new Ears();
  for (let k = 0; k < a.steps; k++) { step(a.w, idle); step(b.w, idle); ears.hear(b.w); mood(b.w); b.w.players.forEach((p, i) => partyMove(b.w, p, i)); }
  assert.deepEqual(a.w, b.w);
  b.w.time += 5; b.w.event = { type: 'goal', team: 'home', time: b.w.time }; assert.deepEqual(ears.hear(b.w), []);
  b.w.time = 0; assert.deepEqual(ears.hear(b.w), []);
});

/** Maali, jonka jälkeen tuuletetaan. */
function celebrate(n: number) {
  const { w } = match(n + 1, 1); w.draw = null; w.time = 10 + n / 60; w.scorer = 1; w.score.home = 1;
  Object.assign(w.players[1], { x: 4, y: -8 }); w.goalTimer = 3.2; w.event = { type: 'goal', team: 'home', time: w.time }; return w;
}
test('tuuletuksia on neljä, kaikki nähdään ennen hidastusta ja vain maalin tehnyt joukkue tuulettaa', () => {
  const seen = new Set<string>(), acts = new Set<string>(), cues = new Set<string>();
  for (let n = 0; n < 60; n++) {
    const w = celebrate(n), ears = new Ears(); ears.hear(w); let special = 0;
    for (let k = 0; k < 130; k++) {
      step(w, idle); for (const c of ears.hear(w)) cues.add(c.id);
      const kind = partyOf(w); if (kind) seen.add(kind);
      w.players.forEach((p, i) => { const m = partyMove(w, p, i); if (p.team === 'away') assert.equal(m, null); else if (m) { acts.add(m.act); if (i === 1 && !['run', 'jump'].includes(m.act)) special++; } });
    }
    if (partyOf(w) !== 'jump') assert.ok(special > 20, `${partyOf(w)} näkyi ${special} kuvaa, etäisyys ${starGap(w)}`);
  }
  assert.deepEqual([...seen].sort(), [...PARTIES].sort()); assert.deepEqual([...acts].sort(), ['guitar', 'jump', 'on', 'run', 'slide', 'under']);
  for (const id of ['riff', 'slide', 'heap']) assert.ok(cues.has(id), id);
});

test('ääniasetukset: oletus 50 %, mykistys muistaa voimakkuuden', () => {
  assert.deepEqual([cleanStore({}).volume, cleanStore({}).muted], [50, false]);
  const s = cleanStore({ volume: 75, muted: true }); assert.deepEqual([s.volume, s.muted], [75, true]); assert.equal(cleanStore({ volume: 33 }).volume, 50);
});
