import test from 'node:test';
import assert from 'node:assert/strict';
import { callsFor, callsLocked, cleanStore, defaultSingle, pickCup, seasonCalls, setSingleLevel, type Single } from '../src/store.ts';
import { createSeason } from '../src/season.ts';
import { RIVALS } from '../src/teams.ts';

const singleLocked = (s: Single) => callsLocked(s.level), singleCalls = (s: Single) => callsFor(s.level, s);

test('yksittäisen ottelun oletukset ja omat valinnat', () => {
  const s = cleanStore({}); assert.deepEqual(s.single, { level: 'extreme', minutes: 1, foul: 'low', strict: 'low', extra: true });
  assert.equal(RIVALS[s.rival].name, 'Tervalammen Tuli'); assert.equal(s.venue, 'home'); assert.deepEqual([s.level, s.minutes], ['normal', 2], 'turnausten oletus ei muutu');
  assert.equal(cleanStore({ rival: -1 }).rival, -1, 'arvonta säilyy'); assert.deepEqual(cleanStore(JSON.parse(JSON.stringify(s))), s);
  s.single = { level: 'easy', minutes: 3, foul: 'off', strict: 'high', extra: false }; assert.deepEqual(cleanStore(JSON.parse(JSON.stringify(s))).single, s.single);
  assert.deepEqual(cleanStore({ single: { level: 'x', minutes: 9, foul: 1, strict: null } as never }).single, defaultSingle());
  assert.deepEqual(cleanStore({ version: 5, level: 'hard', minutes: 3, foul: 'off', strict: 'high' }).single, { level: 'hard', minutes: 3, foul: 'off', strict: 'high', extra: true }, 'vanhat valinnat siirtyvät');
});

test('äärimmäinen lukitsee rikkeet ja jäähyt Paljoon, vaikea siirtää ne Normaaliin', () => {
  const s = defaultSingle(); assert.ok(singleLocked(s)); assert.deepEqual(singleCalls(s), { foul: 'high', strict: 'high' });
  setSingleLevel(s, 'normal'); assert.ok(!singleLocked(s)); assert.deepEqual(singleCalls(s), { foul: 'low', strict: 'low' }, 'oma valinta säilyi');
  setSingleLevel(s, 'hard'); assert.deepEqual(singleCalls(s), { foul: 'normal', strict: 'normal' }); s.foul = 'off'; setSingleLevel(s, 'hard'); assert.deepEqual(singleCalls(s), { foul: 'off', strict: 'normal' });
  setSingleLevel(s, 'extreme'); assert.deepEqual(singleCalls(s), { foul: 'high', strict: 'high' });
});

test('turnaus muistaa omat rikkeensä ja jäähynsä, äärimmäinen lukitsee ne ja sarjataso määrää omansa', () => {
  const st = cleanStore({}), a = createSeason('cup8', 'normal', 2, 1), b = createSeason('cup8', 'extreme', 2, 2); a.calls = { foul: 'off', strict: 'high' }; b.calls = { foul: 'low', strict: 'low' };
  assert.deepEqual(seasonCalls(a), { foul: 'off', strict: 'high' }); assert.deepEqual(seasonCalls(b), { foul: 'high', strict: 'high' });
  pickCup(st, a); pickCup(st, b); const now = cleanStore(JSON.parse(JSON.stringify(st))); assert.deepEqual([now.seasons.cup!.calls, now.cups[0].calls], [b.calls, a.calls]);
  const old = JSON.parse(JSON.stringify(st)); old.foul = 'normal'; delete old.seasons.cup.calls; old.cups[0].calls = { foul: 'x' }; const kept = cleanStore(old);
  assert.deepEqual([kept.seasons.cup!.calls, kept.cups[0].calls], [{ foul: 'normal', strict: 'low' }, { foul: 'normal', strict: 'low' }], 'vanha turnaus jatkuu entisillä asetuksilla');
  assert.deepEqual([seasonCalls(createSeason('liiga', 'extreme', 2, 3)), seasonCalls(createSeason('cup8', 'easy', 2, 3))], [{ foul: 'normal', strict: 'normal' }, { foul: 'low', strict: 'low' }]);
});
