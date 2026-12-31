import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { GROUPS } from '../src/clips.ts';
import { BOARDS, FLOORS } from '../src/config.ts';
import { CORNERS, DRILLS, VERDICTS } from '../src/drill.ts';
import { ACTIONS, DEFAULT_KEYS, helpLines, keyName, setLetters } from '../src/keys.ts';
import { LANGS, WORDS, count, dec, guessLang, lang, low, setLang, tx, type Lang } from '../src/lang.ts';
import { drawTeamName, isDrawn, isUgly } from '../src/names.ts';
import { DEADS, bindName } from '../src/pad.ts';
import { ATTACKS, DEFENCES, PICKS, planHint } from '../src/plans.ts';
import { PLACES } from '../src/players.ts';
import { FORMATS, roundName } from '../src/season.ts';
import { LEVELS } from '../src/sim.ts';
import { KEEPER_SKILLS, SKILLS } from '../src/skills.ts';
import { POWER_NAMES } from '../src/special.ts';
import { FOULS, PENALTIES, TIMES, VENUES, cleanStore } from '../src/store.ts';
import { DIVISIONS, PATTERNS, PRESETS } from '../src/teams.ts';
import { TROPHIES } from '../src/trophy.ts';

const speak = (l: Lang, run: () => void) => { setLang(l); try { run(); } finally { setLang('fi'); } };
const slots = (s: string) => [...new Set(s.match(/\{\d\}/g) ?? [])].sort().join();
/** Lähdekoodin tekstit: käännettäväksi merkityt ja kaikki muut. */
const marked = new Set<string>(), all = new Set<string>();
for (const f of readdirSync('src').filter((n) => n.endsWith('.ts') && n !== 'lang.ts')) {
  const visit = (n: ts.Node) => {
    if (ts.isTemplateExpression(n) || ts.isStringLiteralLike(n)) {
      const key = ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join('') : n.text, p = n.parent; all.add(key);
      if ((ts.isTaggedTemplateExpression(p) && p.tag.getText() === 'tx') || (ts.isCallExpression(p) && p.expression.getText() === 'tx' && p.arguments[0] === n)) marked.add(key);
    }
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile(f, readFileSync(`src/${f}`, 'utf8'), ts.ScriptTarget.Latest, true));
}

test('jokaisella tekstillä on seitsemän kieltä ja samat aukot', () => {
  const lines = readdirSync('src/lang').flatMap((f) => readFileSync(`src/lang/${f}`, 'utf8').split('\n')).filter((l) => l.includes(' ¦ ') && !l.startsWith('//'));
  assert.ok(WORDS.size > 700); assert.equal(WORDS.size, lines.length, 'sama teksti kahdesti');
  for (const [key, row] of WORDS) {
    assert.equal(row.length, 7, key); assert.ok(row.every((q) => q.length > 0), key);
    for (const q of row) { assert.equal(slots(q), slots(key), q); assert.equal(q.startsWith(' '), key.startsWith(' '), q); assert.equal(q.endsWith(' '), key.endsWith(' '), q); }
    if (key.includes('|')) assert.deepEqual(row.map((q) => q.split('|').length), [2, 2, 2, 2, 3, 2, 2], key);
    assert.ok(!row[3].includes('ß'), row[3]); assert.ok(!/chiess|chliess|[Gg]ross|\b[Aa]ussen|[Ww]eiss|Resultat|Rang|[Nn]ochmals|Final\b/.test(row[6]), row[6]);
  }
});

test('kaikki pelin tekstit löytyvät sanakirjasta, eikä siellä ole turhia', () => {
  assert.ok(marked.size > 400);
  for (const k of marked) if (/[a-zäö]{2}/i.test(k.replace(/\{\d\}/g, '')) && !k.startsWith('{0} {1}')) assert.ok(WORDS.has(k), `puuttuu: ${k}`);
  const lists = [GROUPS, BOARDS, FLOORS, CORNERS, DRILLS, ACTIONS, DEADS, PICKS, FORMATS, SKILLS, KEEPER_SKILLS, FOULS, PENALTIES, TIMES, VENUES, DIVISIONS, PATTERNS, PRESETS].flat() as { name: string; info?: string; one?: string }[];
  const data = [...lists.flatMap((o) => [o.name, o.info, o.one]), ...[ATTACKS, DEFENCES, LEVELS, TROPHIES].flatMap((r) => (Object.values(r) as { name: string; info?: string }[]).flatMap((o) => [o.name, o.info])), ...Object.values(VERDICTS), ...Object.values(POWER_NAMES), ...PLACES];
  for (const k of data) if (k && /[a-zäö]{2}/i.test(k)) assert.ok(WORDS.has(k), `puuttuu: ${k}`);
  const names = new Set([...all, ...['alhaalla', 'oikealla', 'vasemmalla', 'ylhäällä'].map((w) => `{0} (${w})`)]);
  for (const k of WORDS.keys()) assert.ok(names.has(k), `turha: ${k}`);
});

test('käännös, lukumäärät, luvut ja kierrokset', () => {
  assert.equal(lang(), 'fi'); assert.equal(tx('Jatka'), 'Jatka'); assert.equal(tx('K#koti'), 'K'); assert.equal(count(2, 'maali|maalia'), '2 maalia'); assert.equal(dec(2.5), '2,5');
  speak('en', () => {
    const n = 3; assert.equal(tx`Pelaaja ${n}`, 'Player 3'); assert.equal(tx('Oma nimi'), 'Oma nimi'); assert.equal(dec(2.5), '2.5'); assert.equal(count(1, 'maali|maalia'), '1 goal');
    assert.equal(roundName('4. kierros'), 'Round 4'); assert.equal(roundName('Loppuottelu'), 'Final'); assert.equal(tx`Pelaaja 1: ${'{0} Boys'}`, 'Player 1: {0} Boys');
    assert.match(planHint({ attack: 'wide', defence: '122' }, { attack: 'direct', defence: '221' }), /^The opponent changed tactics and is now pressing .* and looking/);
    assert.equal(bindName({ id: '', mapping: 'standard' }, 'b0'), 'A (bottom)'); assert.equal(bindName({ id: '', mapping: 'standard' }, 'b12'), 'D-pad ↑'); assert.equal(keyName('Space'), 'Space');
    assert.ok(helpLines(DEFAULT_KEYS).every((l) => !/[äö]/.test(l)));
  });
  speak('cs', () => { assert.deepEqual([1, 2, 4, 5, 0].map((v) => count(v, 'ottelu|ottelua')), ['1 zápas', '2 zápasy', '4 zápasy', '5 zápasů', '0 zápasů']); assert.equal(dec(2.5), '2,5'); });
  speak('ch', () => { assert.equal(dec(2.5), '2.5'); assert.equal(low('Final'), 'Final'); assert.equal(tx('SÄBÄMESTARI'), 'UNIHOCKEY-MEISTER'); });
  speak('de', () => { assert.equal(dec(2.5), '2,5'); assert.equal(low('Tor'), 'Tor');  assert.ok(![...WORDS.values()].some((r) => /\d\.\d/.test(r[6]))); assert.equal(tx('SÄBÄMESTARI'), 'FLOORBALL-MEISTER'); assert.equal(roundName('Loppuottelu'), 'Finale'); });
  speak('fr', () => { assert.deepEqual([0, 1, 2].map((v) => count(v, 'maali|maalia')), ['0 but', '1 but', '2 buts']); assert.equal(tx('SÄBÄMESTARI'), 'CHAMPION DE FLOORBALL'); assert.equal(keyName('KeyA'), 'Q'); });
});

test('kieli tallentuu, ja uusi pelaaja saa selaimensa kielen', () => {
  assert.equal(cleanStore({}).lang, 'fi'); assert.equal(cleanStore({ lang: 'cs' }).lang, 'cs'); assert.equal(cleanStore({ lang: 'xx' }).lang, 'fi');
  assert.equal(guessLang(['de-CH', 'fr']), 'ch'); assert.equal(guessLang(['de-AT']), 'de'); assert.equal(guessLang(['de']), 'de'); assert.equal(guessLang(['fr-CH', 'sv-SE']), 'fr'); assert.equal(guessLang(['sk']), 'cs'); assert.equal(guessLang(['ja']), 'en'); assert.equal(guessLang([]), 'en');
});

test('joukkueen nimiehdotukset omalla kielellä', () => {
  for (const { id } of LANGS) speak(id, () => {
    const got = new Set(Array.from({ length: 1500 }, () => drawTeamName())); assert.equal(got.size, id === 'fi' ? 40 : 20);
    for (const n of got) { assert.ok(n.length <= 20, n); assert.ok(!isUgly(n), n); assert.ok(isDrawn(n)); }
  });
  assert.ok(!isDrawn('Oma joukkue'));
});

test('kirjainnäppäimet näkyvät pelaajan oman näppäimistön mukaan', () => {
  assert.equal(keyName('KeyA'), 'A'); setLetters(new Map([['KeyA', 'q'], ['KeyY', 'z'], ['Semicolon', 'm'], ['Comma', ';']]));
  try { assert.equal(keyName('KeyA'), 'Q'); assert.equal(keyName('KeyY'), 'Z'); assert.equal(keyName('Semicolon'), 'M'); assert.equal(keyName('Comma'), ','); assert.equal(keyName('KeyB'), 'B'); } finally { setLetters(null); }
});
