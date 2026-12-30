// Näppäimet: toiminnot, oletukset, nimet ja ohje. Näppäin tallennetaan paikkana (code), joten asettelu ei vaikuta.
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
/** Näppäimen nimi, tai null jos sitä ei voi valita (Esc, Ctrl, Alt, F-näppäimet). */
export function keyName(code: string): string | null {
  return NAMES[code] ?? code.match(/^(?:Key|Digit)(.)$/)?.[1] ?? code.match(/^Numpad(\d)$/)?.[1].replace(/^/, 'Num ') ?? null;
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
  const n = (a: Action) => keyName(keys[a])!, move = ['up', 'down', 'left', 'right'].every((a) => keys[a as Action].startsWith('Arrow')) ? 'Nuolet' : `${n('up')} ${n('down')} ${n('left')} ${n('right')}`;
  return [
    `${move}: liiku ja tähtää, ${n('sprint')}: spurtti`, `${n('sprint')} pallollista päin: olkapäätaklaus`,
    `${n('pass')}: syöttö omalle, pitkä: laitaan tai tilaan`, `${n('pass')} ilman palloa: vaihda, pohjassa: vartioi`, `${n('pass')}, kun maalivahdilla on pallo: syöttö`,
    `${n('lob')}: ilmasyöttö omalle, pitkä: yli puoli kenttää`, `${n('shoot')}: veto, tarkin merkkiviivojen kohdalla`, `${n('shoot')} paikaltaan tai sivulta tulevaan syöttöön: lämäri`, `Vedon peruminen: ${n('pass')} syöttää, ${n('deke')} harhauttaa`,
    `${n('shoot')} ilman palloa: kova taklaus pallolliseen`, `${n('shoot')} kahdesti maalin takana: ilmaveivi`, `${n('deke')}: spin-o-rama, pitkä: kärkiveivi`, `${n('deke')} ilman palloa: riisto ja syötönkatko, kaukana vaihto`, `${n('deke')} pohjassa kauempana: blokkaa veto polvi maassa`,
    `${n('change')}: manuaalivaihto, väsynein pois, vaparissa koko kentällinen`, `${n('pause')} / Esc: tauko`, `Aloitus: valitse suunta, ${n('pass')} heti pillistä`,
  ];
}
