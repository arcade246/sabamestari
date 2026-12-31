// Pelin kielet. Suomenkielinen teksti on avain, joten puuttuva käännös näkyy suomeksi. Tekstit ovat kansiossa lang.
import clubs from './lang/clubs.ts';
import data from './lang/data.ts';
import game from './lang/game.ts';
import menu from './lang/menu.ts';

export type Lang = 'fi' | 'en' | 'sv' | 'ch' | 'cs' | 'fr' | 'de';
/** Kielet lippujen järjestyksessä. ch = Sveitsin saksa: ss eikä ß. tag = sivun kielitunnus. */
export const LANGS: { id: Lang; name: string; tag: string }[] = [
  { id: 'fi', name: 'Suomi', tag: 'fi' }, { id: 'sv', name: 'Svenska', tag: 'sv' }, { id: 'cs', name: 'Čeština', tag: 'cs' }, { id: 'ch', name: 'Deutsch (CH)', tag: 'de-CH' }, { id: 'de', name: 'Deutsch', tag: 'de' }, { id: 'fr', name: 'Français', tag: 'fr' }, { id: 'en', name: 'English', tag: 'en' },
];
export const isLang = (v: unknown): v is Lang => LANGS.some((l) => l.id === v);
const ORDER: Lang[] = ['fi', 'en', 'sv', 'ch', 'cs', 'fr', 'de'];
/** Sveitsin saksasta Saksan saksaa: ß ja sanat, jotka maissa eroavat. */
const GERMAN: [RegExp, string][] = [
  [/chiess/g, 'chieß'], [/chliess/g, 'chließ'], [/([Gg])ross/g, '$1roß'], [/\b([Aa])ussen/g, '$1ußen'], [/([Ww])eiss/g, '$1eiß'], [/UNIHOCKEY/g, 'FLOORBALL'], [/Unihockey/g, 'Floorball'],
  [/(Halb|Viertel|Achtel)finals?\b/g, '$1finale'], [/\bFinal\b/g, 'Finale'], [/Schlussrang/g, 'Endplatzierung'], [/Rangnummer/g, 'Platznummer'], [/\bRang\b/g, 'Platz'], [/Das Resultat sind/g, 'Das Ergebnis sind'], [/Resultat/g, 'Ergebnis'], [/Ergebnise/g, 'Ergebnisse'],
  [/Nochmals/g, 'Noch einmal'], [/nochmals/g, 'noch einmal'], [/Unterbrüchen/g, 'Unterbrechungen'], [/Ball und Stöcke/g, 'Ball und Schläger'], [/Quartier/g, 'Viertel'], [/(\d)\.(?=\d)/g, '$1,'],
];
export const german = (text: string) => GERMAN.reduce((t, [a, b]) => t.replace(a, b), text);
/** Sanakirja: suomenkielinen teksti ja sen käännökset järjestyksessä ORDER. */
export const WORDS = new Map<string, string[]>();
for (const line of [menu, game, data, clubs].join('\n').split('\n')) if (line) { const row = line.split(' ¦ ').map((q) => q.replace(/^·|·$/g, ' ')); row.push(german(row[3])); WORDS.set(row[0], row); }

let now: Lang = 'fi';
export const lang = (): Lang => now;
export const setLang = (l: Lang) => { now = l; };
const find = (key: string) => (now === 'fi' ? key : WORDS.get(key)?.[ORDER.indexOf(now)] ?? key).replace(/#[a-z]+$/, '');
/** Käännä teksti valitulle kielelle: tx('Jatka') tai tx`Pelaaja ${n}`. */
export function tx(text: string | TemplateStringsArray, ...values: unknown[]): string {
  const key = typeof text === 'string' ? text : text.reduce((all, part, i) => `${all}{${i - 1}}${part}`);
  return find(key).replace(/\{(\d)\}/g, (_, i) => String(values[Number(i)] ?? ''));
}
/** Lukumäärä ja sana oikeassa muodossa: count(2, 'maali|maalia') = 2 maalia. */
export function count(n: number, forms: string): string {
  const all = find(forms).split('|');
  return `${n} ${n === 1 || (now === 'fr' && n < 2) ? all[0] : all.length > 2 && (n < 2 || n > 4) ? all[2] : all[1]}`;
}
/** Nimet vaihtoehtoriville: arvot säilyvät, nimet kääntyvät. */
export const named = <T extends { name: string }>(list: readonly T[]): T[] => list.map((o) => ({ ...o, name: tx(o.name) }));
/** Pieni alkukirjain lauseen sisällä. Saksan substantiivit pitävät isonsa. */
export const low = (text: string) => (now === 'de' || now === 'ch' ? text : text.toLowerCase());
/** Desimaaliluku: englannissa ja Sveitsissä piste, muuten pilkku. */
export const dec = (n: number | string) => (now === 'en' || now === 'ch' ? String(n) : String(n).replace('.', ','));
/** Uuden pelaajan kieli selaimen kielistä. Muunkielinen saa englannin. */
export function guessLang(wanted: readonly string[]): Lang {
  for (const w of wanted) { const [id, ...rest] = w.toLowerCase().split('-'), l = id === 'sk' ? 'cs' : id === 'de' && (rest.includes('ch') || rest.includes('li')) ? 'ch' : id === 'ch' ? '' : id; if (isLang(l)) return l; }
  return 'en';
}
