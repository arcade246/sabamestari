import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGS, setLang, type Lang } from '../src/lang.ts';
import { isUgly } from '../src/names.ts';
import { BLOND, DARK, NATIONS, drawNations, drawSquad, hairOf, lookOf, skinOf, validLook } from '../src/people.ts';
import { cleanRoster, defaultRoster, drawTeam, renameRivals } from '../src/players.ts';
import { diceOf } from '../src/skills.ts';
import { cleanStore } from '../src/store.ts';
import { RIVALS } from '../src/teams.ts';

const speak = (l: Lang, run: () => void) => { setLang(l); try { run(); } finally { setLang('fi'); } };
const ALL = LANGS.map((l) => l.id), CAP: Record<Lang, number> = { fi: 1, sv: 1, cs: 1, en: 3, de: 3, ch: 3, fr: 3 };
const BLONDS: Partial<Record<Lang, [number, number]>> = { fi: [1, 3], sv: [2, 4] }; // vaaleatukkaisia joukkueessa
const blonds = (cards: { look: number }[]) => cards.filter((c) => BLOND.includes(hairOf(c.look))).length;
const fair = (l: Lang, cards: { look: number }[]) => { const [a, b] = BLONDS[l] ?? [0, 99]; return blonds(cards) >= a && blonds(cards) <= b; };
const darks = (cards: { look: number }[]) => cards.filter((c) => skinOf(c.look) >= DARK).length;

test('kansallisuudet: 8-10 omasta maasta, suomalaisia ja ruotsalaisia 1-2, muita enintään yksi', () => {
  for (const l of ALL) if (l !== 'fi') {
    const seen = new Set<number>(), random = diceOf(`koe${l}`);
    for (let k = 0; k < 2000; k++) {
      const from = drawNations(l, random), of = (n: Lang) => from.filter((q) => q === n).length; seen.add(of(l));
      assert.equal(from.length, 11); assert.ok(of(l) >= 8 && of(l) <= (l === 'sv' ? 10 : 9), `${l} ${of(l)}`);
      for (const n of ['fi', 'sv'] as Lang[]) if (n !== l) assert.ok(of(n) >= 1 && of(n) <= 2);
      assert.ok((['en', 'cs', 'fr', 'de', 'ch'] as Lang[]).filter((n) => n !== l).reduce((a, n) => a + of(n), 0) <= 1);
    }
    assert.equal(seen.size, l === 'sv' ? 3 : 2);
    const own = drawNations(l, random, 13); assert.ok(own.slice(11).every((n) => n === l));
  }
});

test('vastustajien nimet ja tummaihoisten raja joka kielellä', () => {
  const clubs = new Set<string>(), skills = RIVALS.map((_, c) => defaultRoster(c).map((p) => [p.number, ...p.skill]));
  for (const l of ALL) speak(l, () => {
    const names = new Set<string>(); let blond = 0, dark = 0;
    RIVALS.forEach((r, c) => {
      const cards = defaultRoster(c); clubs.add(r.name); assert.ok(r.name.length <= 20, r.name); assert.ok(!isUgly(r.name), r.name);
      assert.deepEqual(cards.map((p) => [p.number, ...p.skill]), skills[c], 'kieli ei muuta numeroita eikä tähtiä'); assert.deepEqual(defaultRoster(c), cards);
      assert.equal(new Set(cards.map((p) => p.name.split(' ')[1])).size, 11);
      for (const p of cards) { names.add(p.name); assert.ok(p.name.length <= 22 && /^\S+ \S+$/.test(p.name) && !isUgly(p.name) && validLook(p.look), p.name); if (BLOND.includes(hairOf(p.look))) blond++; if (skinOf(p.look) >= DARK) assert.ok(!BLOND.includes(hairOf(p.look))); }
      assert.ok(fair(l, cards), `${l} ${r.name}: vaaleita ${blonds(cards)}`); assert.ok(darks(cards) <= CAP[l]); dark += darks(cards);
    });
    const share = blond / (RIVALS.length * 11); console.log(l, 'vaaleita', share.toFixed(2), 'tummaihoisia joukkueessa', (dark / RIVALS.length).toFixed(2));
    assert.equal(names.size, RIVALS.length * 11, 'eri nimet'); assert.ok(dark > 0);
    if (l === 'fi') assert.ok(share > 0.14 && share < 0.22); else if (l === 'sv') assert.ok(share > 0.22 && share < 0.32); else assert.ok(share > 0.12 && share < 0.35);
  });
  assert.ok(clubs.size >= RIVALS.length * 6);
});

test('oma joukkue: uusi valitulla kielellä, tallennettu ei muutu kielen mukana', () => {
  for (const l of ALL) speak(l, () => { for (let k = 0; k < 40; k++) { const all = drawTeam(diceOf(`${l}oma${k}`)); assert.equal(new Set(all.map((c) => c.name)).size, 13); assert.ok(darks(all) <= CAP[l] && fair(l, all)); } });
  const s = cleanStore({}); s.roster[0].name = 'Oma Nimi'; s.roster[0].look = lookOf(3, 2); s.rivals[4][2].goals = 7;
  const was = JSON.stringify([s.roster, s.subs]), finnish = JSON.stringify(s.rivals);
  speak('fr', () => { renameRivals(s.rivals); assert.notEqual(JSON.stringify(s.rivals), finnish); assert.equal(s.rivals[4][2].goals, 7); const t = cleanStore(JSON.parse(JSON.stringify(s))); assert.equal(JSON.stringify([t.roster, t.subs]), was); assert.deepEqual(t.rivals, s.rivals); });
  renameRivals(s.rivals); assert.equal(JSON.stringify(s.rivals), finnish);
  const old = JSON.parse(JSON.stringify(s.roster)); old.forEach((c: { look?: number }) => { delete c.look; });
  const a = cleanRoster(old, -1); assert.deepEqual(cleanRoster(old, -1), a); assert.ok(a.every((c) => validLook(c.look)) && darks(a) <= 1);
});

test('nimilistoilla ei ole tunnettujen huippupelaajien sukunimiä eikä toistoa', () => {
  const stars = 'Nilsson Nilsberth Johansson Enström Jihde Ahrén Edling Hedlund Lundmark Palmén Samuelsson Nordgren Kohonen Tiitu Savonen Kainulainen Pylsy Astala Mäkinen Delong Beneš Němeček Bauer Ondrušek Jendrišák Langer Garčar Meier Hofbauer Zaugg Maurer Graf Bischofberger Braillard Riedi Mendelin Känzig Bürki'.split(' ');
  for (const l of ALL) for (const list of [NATIONS[l].first.split(' '), NATIONS[l].last.split(' ')]) { assert.equal(new Set(list).size, list.length, `${l}: ${list.filter((n, i) => list.indexOf(n) !== i)}`); assert.ok(list.length >= 30); }
  for (const l of ALL) for (const n of NATIONS[l].last.split(' ')) assert.ok(!stars.includes(n), n);
  assert.equal(drawSquad('en', () => 0.999999).length, 11);
});
