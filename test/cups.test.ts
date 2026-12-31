import test from 'node:test';
import assert from 'node:assert/strict';
import { createCup, FOE_STARS, FORMATS, myGame, simulateMine } from '../src/season.ts';
import { CUPS, allCups, cleanStore, dropCup, pickCup } from '../src/store.ts';
import { levelFor, teamLevel } from '../src/skills.ts';
import { RIVALS } from '../src/teams.ts';
import { drawTeam } from '../src/players.ts';
import { bindName, cleanPads, defaultSetup, kindName, padActions, padKey, padKind } from '../src/pad.ts';

const skills = drawTeam().map((c) => c.skill);
test('vastustajien tähtitaso: joukkueet ovat valitun tason lähellä ja arpa vaihtelee', () => {
  for (const f of FORMATS.filter((q) => q.kind === 'cup')) for (const stars of FOE_STARS) for (let seed = 0; seed < 20; seed++) {
    const s = createCup(f.id, 'normal', 2, seed, skills, stars), foes = s.teams.slice(1); assert.equal(s.teams[0], -1); assert.equal(new Set(foes).size, foes.length); assert.equal(foes.length, Math.max(1, f.groups) * f.size - 1);
    if (stars) { const mean = foes.reduce((t, i) => t + levelFor(RIVALS[i].rating), 0) / foes.length; assert.ok(Math.abs(mean - stars) < 0.45, `${f.id} ${stars} ${mean}`); assert.equal(s.foes, stars); } else assert.equal(s.foes, undefined);
    while (myGame(s)) simulateMine(s); assert.notEqual(s.winner, null);
  }
  assert.notDeepEqual(createCup('cup8', 'normal', 2, 1, skills, 3).teams, createCup('cup8', 'normal', 2, 2, skills, 3).teams);
});

test('monta turnausta: valinta, poisto ja tallennus', () => {
  const st = cleanStore({}), [a, b, c] = [1, 2, 3].map((n) => createCup('pikacup', 'normal', 2, n, skills, 0)); for (const s of [a, b, c]) { s.calls = { foul: 'low', strict: 'low' }; pickCup(st, s); }
  assert.equal(st.seasons.cup, c); assert.equal(allCups(st).length, 3); pickCup(st, a); assert.equal(st.seasons.cup, a); assert.equal(allCups(st).length, 3);
  const back = cleanStore(JSON.parse(JSON.stringify(st))); assert.deepEqual(back.cups, st.cups); assert.deepEqual(back.seasons.cup, a);
  dropCup(st, b); assert.deepEqual(allCups(st), [a, c]); dropCup(st, a); assert.equal(st.seasons.cup, c); dropCup(st, c); assert.equal(st.seasons.cup, null); assert.deepEqual(st.cups, []);
  assert.equal(cleanStore({ cups: [5, null, { format: 'x' }] }).cups.length, 0); assert.equal(cleanStore(JSON.parse(JSON.stringify({ cups: Array(20).fill(a) }))).cups.length, CUPS - 1);
});

test('vanhan tallennuksen neljän tähden joukkue arvotaan kerran uudelleen kolmeen tähteen', () => {
  const st = cleanStore({}); [...st.roster, ...st.subs].forEach((q) => { q.skill = q.skill.map(() => 4); });
  const old = { ...JSON.parse(JSON.stringify(st)), version: 3 }, now = cleanStore(old), level = teamLevel(now.roster.map((q) => q.skill));
  assert.ok(level >= 3 && level <= 3.2, String(level)); assert.deepEqual(cleanStore(JSON.parse(JSON.stringify(now))), now);
  assert.equal(teamLevel(cleanStore({ ...old, version: 6 }).roster.map((q) => q.skill)), 4, 'uutta tallennusta ei arvota uudelleen');
});

test('ohjaimen malli: tunnistus, nimet ja oletusnapit', () => {
  const x = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)', mapping: 'standard' }, ps = { id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', mapping: 'standard' }, five = { id: 'DualSense Wireless Controller', mapping: '' }, usb = { id: 'USB Gamepad (Vendor: 0079 Product: 0006)', mapping: '' };
  assert.deepEqual([x, ps, five, usb].map((p) => padKind(p)), ['xbox', 'ps', 'ps', 'usb']); assert.equal(kindName('ps'), 'PlayStation-ohjain');
  assert.deepEqual([padKey(ps, defaultSetup(ps), 'pass'), padKey(five, defaultSetup(five), 'pass'), padKey(x, defaultSetup(x), 'pass')], ['✕', '✕', 'A']);
  assert.deepEqual([padKey(ps, defaultSetup(ps), 'pause'), padKey(five, defaultSetup(five), 'pause'), bindName(x, 'b0', 'ps'), bindName(ps, 'b0', 'usb')], ['OPTIONS', 'OPTIONS', '✕ (alhaalla)', 'Nappi 1']);
  for (const p of [x, usb]) for (const kind of ['xbox', 'ps', 'usb'] as const) for (const layout of ['full', 'two'] as const) { const s = defaultSetup(p, layout, kind), used = padActions(layout).flatMap((a) => s.binds[a.id]); assert.equal(new Set(used).size, used.length); assert.deepEqual(cleanPads({ a: s }).a, s); }
});
