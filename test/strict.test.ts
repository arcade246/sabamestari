import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, defaultRules, newGame, step, type Input, type Rules } from '../src/sim.ts';
import { FOULS, PENALTIES, calls, cleanStore } from '../src/store.ts';

const idle: Input = { x: 0, y: 0, sprint: false };
/** Rikkeet ja jäähyt tekoälyotteluissa samoilla siemenillä. */
function count(extra: Partial<Rules>, games = 5) {
  let fouls = 0, pens = 0, end = '';
  for (let s = 1; s <= games; s++) {
    const w = createWorld(); w.autopilot = true; newGame(w, true, { rules: { ...defaultRules(1), ...extra } }); w.seed = s * 7919;
    let seen = -1;
    for (let k = 0; k < 12000 && !w.over; k++) { step(w, idle); const e = w.event; if (e && (e.type === 'foul' || e.type === 'penalty') && e.time !== seen) { seen = e.time; fouls++; if (e.type === 'penalty') pens++; } }
    end += `${w.seed} ${w.ball.x} `;
  }
  return { fouls, pens, end };
}

test('rikkeiden ja jäähyjen herkkyys: normaali ei muuta peliä, pois poistaa, paljon lisää', (t) => {
  const plain = count({}), normal = count(calls('normal', 'normal')), none = count(calls('off', 'high')), kind = count(calls('normal', 'off')), few = count(calls('low', 'normal')), many = count(calls('high', 'high'));
  t.diagnostic(JSON.stringify({ normal, none, kind, few, many }));
  assert.deepEqual(normal, plain); assert.ok(normal.fouls > 0);
  assert.equal(none.fouls, 0); assert.equal(kind.pens, 0); assert.ok(kind.fouls > 0);
  assert.ok(few.fouls < normal.fouls && many.fouls > normal.fouls && many.pens > normal.pens);
});

test('kaksinpelin oletus on Vähän ja muiden Normaali', () => {
  const s = cleanStore({}); assert.deepEqual([s.foul, s.strict, s.duoFoul, s.duoStrict], ['low', 'low', 'low', 'low']);
  assert.equal(cleanStore({ duoFoul: 'high' }).duoFoul, 'high');
});

test('herkkyys tallentuu, vialliset ja puuttuvat ovat normaaleja', () => {
  const s = cleanStore({ foul: 'high', strict: 'off', speed: 'hard', mate: 3 }); assert.deepEqual([s.foul, s.strict, s.speed, s.mate], ['high', 'off', 'hard', 3]);
  const o = cleanStore({ version: 2, foul: 'normal', strict: 'high' }), n = cleanStore({ version: 3, foul: 'normal' }); assert.deepEqual([o.foul, o.strict, n.foul, o.version], ['low', 'high', 'normal', 6], 'vanha oletus vaihtuu kerran');
  const d = cleanStore({ foul: 'x', strict: 7, speed: 'extreme', mate: 99 }); assert.deepEqual([d.foul, d.strict, d.speed, d.mate], ['low', 'low', 'normal', -1]);
  assert.deepEqual(calls('normal', 'normal'), { foul: 1, strict: 1 }); assert.deepEqual(FOULS.map((f) => f.value), PENALTIES.map((f) => f.value));
});
