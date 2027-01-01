// Näppäimet: toiminnot, oletukset, nimet ja ohje. Näppäin tallennetaan paikkana (code), joten asettelu ei vaikuta.
import { lang, tx } from './lang.ts';
export type Action = 'up' | 'down' | 'left' | 'right' | 'pass' | 'lob' | 'shoot' | 'deke' | 'sprint' | 'change' | 'pause';
export type Keys = Record<Action, string>;
export const DEFAULT_KEYS: Keys = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', pass: 'KeyA', lob: 'KeyQ', shoot: 'KeyW', deke: 'KeyS', sprint: 'KeyD', change: 'Tab', pause: 'KeyP' };
export const ACTIONS: { id: Action; name: string }[] = [
  { id: 'up', name: 'Ylös' }, { id: 'down', name: 'Alas' }, { id: 'left', name: 'Vasemmalle' }, { id: 'right', name: 'Oikealle' },
  { id: 'pass', name: 'Maasyöttö, pelaajan vaihto, aloitus' }, { id: 'lob', name: 'Ilmasyöttö' }, { id: 'shoot', name: 'Veto, kova taklaus' },
  { id: 'deke', name: 'Harhautus, riisto, blokki, pelaajan vaihto' }, { id: 'sprint', name: 'Spurtti, olkapäätaklaus' }, { id: 'change', name: 'Manuaalivaihto penkiltä' }, { id: 'pause', name: 'Tauko' },
];
const NAMES: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Tab: 'Tab', Space: 'Välilyönti', Enter: 'Enter', Backspace: 'Askelpalautin', CapsLock: 'Caps Lock',
  ShiftLeft: 'Vasen Shift', ShiftRight: 'Oikea Shift', Comma: ',', Period: '.', Slash: '-', Minus: '+', Equal: '´', Semicolon: 'Ö', Quote: 'Ä', BracketLeft: 'Å', BracketRight: '¨',
  Backslash: "'", IntlBackslash: '<', Backquote: '§', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num ,', NumpadEnter: 'Num Enter',
};
/** Näppäimistön omat kirjaimet: esimerkiksi ranskalaisessa A ja Q ovat vaihtaneet paikkaa. */
let letters: { get(code: string): string | undefined } | null = null;
export const setLetters = (map: typeof letters) => { letters = map; };
const AZERTY = new Map([['KeyA', 'q'], ['KeyQ', 'a'], ['KeyW', 'z'], ['KeyZ', 'w'], ['KeyM', ',']]);
const letter = (code: string) => { const c = (letters ?? (lang() === 'fr' ? AZERTY : null))?.get(code); return c && (code.startsWith('Key') || /^\p{L}$/u.test(c)) ? c.toUpperCase() : undefined; };
/** Näppäimen nimi, tai null jos sitä ei voi valita (Esc, Ctrl, Alt, F-näppäimet). */
export function keyName(code: string): string | null {
  return letter(code) ?? (NAMES[code] && tx(NAMES[code])) ?? code.match(/^(?:Key|Digit)(.)$/)?.[1] ?? code.match(/^Numpad(\d)$/)?.[1].replace(/^/, 'Num ') ?? null;
}
/** Vaihda toiminnon näppäin. Jos näppäin on jo käytössä, toiminnot vaihtavat näppäimiä keskenään. */
export function bind(keys: Keys, action: Action, code: string): boolean {
  if (keyName(code) === null) return false;
  const other = ACTIONS.find((a) => a.id !== action && keys[a.id] === code);
  if (other) keys[other.id] = keys[action];
  keys[action] = code;
  return true;
}
export function cleanKeys(v: unknown): Keys {
  const k = { ...DEFAULT_KEYS, ...(typeof v === 'object' && v ? v : {}) } as Keys, codes = ACTIONS.map((a) => k[a.id]);
  const ok = codes.every((c) => typeof c === 'string' && keyName(c) !== null) && new Set(codes).size === codes.length;
  return ok ? (Object.fromEntries(ACTIONS.map((a) => [a.id, k[a.id]])) as Keys) : { ...DEFAULT_KEYS };
}
/** Pelin ohje nykyisillä näppäimillä. */
export function helpLines(keys: Keys): string[] {
  const n = (a: Action) => keyName(keys[a])!, move = ['up', 'down', 'left', 'right'].every((a) => keys[a as Action].startsWith('Arrow')) ? tx('Nuolet') : `${n('up')} ${n('down')} ${n('left')} ${n('right')}`;
  return [
    tx`${move}: liiku ja tähtää, ${n('sprint')}: spurtti`, tx`${n('sprint')} pallollista päin: olkapäätaklaus`,
    tx`${n('pass')}: syöttö omalle, pitkä: laitaan tai tilaan`, tx`${n('pass')} ilman palloa: vaihda, pohjassa: vartioi`, tx`${n('pass')}, kun maalivahdilla on pallo: avaus, pitkä: pitkä heitto`,
    tx`${n('lob')}: ilmasyöttö omalle, pitkä: yli puoli kenttää`, tx`${n('shoot')}: veto, tarkin merkkiviivojen kohdalla`, tx`${n('shoot')} paikaltaan tai sivulta tulevaan syöttöön: lämäri`, tx`Vedon peruminen: ${n('pass')} syöttää, ${n('deke')} harhauttaa`,
    tx`${n('shoot')} ilman palloa: kova taklaus pallolliseen`, tx`${n('shoot')} kahdesti maalin takana: ilmaveivi`, tx`${n('deke')}: spin-o-rama, pitkä: kärkiveivi`, tx`${n('deke')} ilman palloa: riisto ja syötönkatko, kaukana vaihto`, tx`${n('deke')} pohjassa kauempana: blokkaa veto polvi maassa`,
    tx`${n('change')}: manuaalivaihto, väsynein pois, vaparissa koko kentällinen`, tx`${n('pause')} / Esc: tauko`, tx`Aloitus: valitse suunta, ${n('pass')} heti pillistä`,
  ];
}
