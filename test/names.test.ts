import test from 'node:test';
import assert from 'node:assert/strict';
import { TEAM_NAMES, drawTeamName, isUgly } from '../src/names.ts';
import { POOL, cleanSubs, defaultRoster, drawTeam, swapCards } from '../src/players.ts';
import { createSeason, cleanSeason, myGame, recordGame, scorers, simulateMine, swapScorers } from '../src/season.ts';
import { teamLevel, validSkill } from '../src/skills.ts';
import { cleanStore } from '../src/store.ts';
import { RIVALS } from '../src/teams.ts';

test('joukkueen nimi arvotaan neljästäkymmenestä', () => {
  assert.equal(TEAM_NAMES.length, 40); assert.equal(new Set([...TEAM_NAMES, ...RIVALS.map((r) => r.name)]).size, 79);
  assert.ok(TEAM_NAMES.every((n) => n.length <= 20)); assert.notEqual(drawTeamName(TEAM_NAMES[0], () => 0), TEAM_NAMES[0]);
  assert.equal(new Set(Array.from({ length: 2000 }, () => drawTeamName())).size, 40);
});

test('rumat sanat estetään taivutettuina ja muunneltuina', () => {
  const bad = 'Vittu|vitun hyvät|VITUT|v1ttu|v!ttu|v*ttu|v i t t u|v.i.t.t.u|vit-tu|vit tu|viiiittu|wittu|Perkeleet|p3rkele|Perse|perseen|Läskiperse|Saatanan pojat|s44tana|Paska|p@ska|P.A.S.K.A|Hevonpaska|paaaska|Kusi|kuset|Kusipäät|kuuusi|Huorat|Kyrpä|kyrvän|Mulkut|Pillu|Runkkarit|Nussijat|Natsit|fuck|f u c k|sh1t|Neekerit|Ryssät|Äpärät|Helvetin hyvät|Kullit|Pornoa';
  for (const n of bad.split('|')) assert.ok(isUgly(n), n);
});

test('tavalliset sanat ja kaikki pelin nimet kelpaavat', () => {
  const good = 'Kuusi|Kuusi Kovaa|Kolmekuusi|Kivitunturi|Lovitunturi|Superset|Kauhuoravat|Ripaska|Persepolis|Kakkonen|Päivänkakkara|Kultainen|Kullervo|Viitta|Hirvit Tunturit|Hirvittävät|Kivit Tuulessa|Pääskyset|Aparaatti|Helsinki|Oma joukkue|FC 07|Äijät|Horisontti|Homeros|Sekstetti|Peacock|Shiitake|Rapeat|Manner|Mankeli|Kustaa|Kusti|Persikat|Persilja|Pillit|Mulkoilijat|Runkosarja|Pantterit|A B C|Penikat|Kukot|Vitamiini|Ässät|Sata Nakkia|Helvetia|Satanen||123';
  for (const n of [...good.split('|'), ...TEAM_NAMES, ...POOL, ...RIVALS.flatMap((r, i) => [r.name, ...defaultRoster(i).map((c) => c.name)])]) assert.ok(!isUgly(n), n);
});

test('arvottu joukkue: 11 pelaajaa ja 2 varapelaajaa, kokoonpanon taso 3,8-4,2', () => {
  for (let k = 0; k < 300; k++) {
    const all = drawTeam(), level = teamLevel(all.slice(0, 11).map((c) => c.skill)); assert.equal(all.length, 13);
    assert.equal(new Set(all.map((c) => c.number)).size, 13); assert.equal(new Set(all.map((c) => c.name)).size, 13); assert.ok(all.every((c, i) => validSkill(c.skill, i))); assert.ok(level >= 3 && level <= 3.2, String(level));
  }
});

test('varapelaajan vaihto kokoonpanoon, maalivahti pysyy ja tallennus säilyy', () => {
  const s = cleanStore({ name: 'Vanha' }); assert.equal(s.subs.length, 2); assert.deepEqual(cleanStore({ name: 'Vanha' }).subs, s.subs);
  const [a, b] = [s.roster[1], s.subs[0]], list = s.roster;
  assert.equal(swapCards(s.roster, s.subs, 1, 11), true); assert.equal(s.roster, list); assert.equal(s.roster[1], b); assert.equal(s.subs[0], a); assert.equal(s.roster.length, 11); assert.equal(s.subs.length, 2);
  for (const [x, y] of [[5, 0], [11, 5], [3, 3], [0, 13]]) assert.equal(swapCards(s.roster, s.subs, x, y), false);
  assert.deepEqual(cleanStore(JSON.parse(JSON.stringify(s))), s);
  const same = cleanSubs([{ number: s.roster[0].number, name: 'X Y', skill: [9] }, 'x'], s.roster); assert.equal(new Set([...s.roster, ...same].map((c) => c.number)).size, 13); assert.ok(same.every((c) => validSkill(c.skill, 0)));
});

test('pistepörssi seuraa pelaajaa vaihdossa, varapelaaja ei saa otteluita ilman loukkaantumisia', () => {
  const s = createSeason('sarja12', 'normal', 2, 4), lines = Array.from({ length: 11 }, (_, i): [number, number] => (i === 1 ? [3, 1] : [0, 0]));
  recordGame(s, 3, 1, false, { mine: lines, theirs: [] }); assert.deepEqual(s.scorers[0][1], [1, 3, 1]); assert.deepEqual(s.scorers[0][11], [0, 0, 0]);
  swapScorers(s, 1, 11); assert.deepEqual(s.scorers[0][11], [1, 3, 1]); assert.deepEqual(s.scorers[0][1], [0, 0, 0]);
  while (myGame(s)) { s.squad.out.fill(0); simulateMine(s); } // kukaan ei ole loukkaantuneena
  assert.deepEqual(s.scorers[0][11], [1, 3, 1]); assert.equal(s.scorers[0][1][0], 10); assert.equal(scorers(s, 0).length, 13);
  const old = JSON.parse(JSON.stringify(s)); old.scorers[0].length = 11; const c = cleanSeason(old)!; assert.equal(c.scorers[0].length, 13); assert.deepEqual(c.scorers[0].slice(0, 11), s.scorers[0].slice(0, 11));
});
