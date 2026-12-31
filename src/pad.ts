// Peliohjaimet: raakatiedon luku, oletusnapit ja nappien asetus. Ei tiedä selaimesta eikä pelistä, joten kaiken voi testata.
import { tx } from './lang.ts';
import { ACTIONS, type Action } from './keys.ts';

/** alt = toinen taso kahden napin ohjaimelle: pohjassa syöttö on ilmasyöttö ja veto harhautus. */
export type PadAction = Action | 'alt';
export type Raw = { id: string; mapping: string; buttons: readonly { pressed: boolean; value: number }[]; axes: readonly number[] };
export type Layout = 'full' | 'two';
/** Kullakin toiminnolla on yksi tai useampi lähde: b3 = nappi, a1- = akseli, h9u = ristiohjain yhtenä akselina. */
export type PadSetup = { layout: Layout; kind: PadKind | 'auto'; dead: number; binds: Record<PadAction, string[]> };

export const PAD = { tap: 0.25, press: 0.5, snap: 0.18, still: 0.04, far: 0.6, first: 0.38, again: 0.13 }; // kaksoisnäpäys (s), painettu, suunnan suoristus, tärinän raja, asetuksessa vaadittu liike, valikon toisto (s)
export const DEADS = [{ value: 12, name: 'Herkkä' }, { value: 22, name: 'Normaali' }, { value: 35, name: 'Jäykkä' }];
const DIRS = ['up', 'down', 'left', 'right'] as const;
const ALL: PadAction[] = [...ACTIONS.map((a) => a.id), 'alt'];
export const padActions = (layout: Layout): { id: PadAction; name: string }[] => (layout === 'full' ? ACTIONS : [
  ...ACTIONS.filter((a) => (DIRS as readonly string[]).includes(a.id)), { id: 'pass', name: 'Maasyöttö, pelaajan vaihto, aloitus' }, { id: 'shoot', name: 'Veto, kova taklaus' },
  { id: 'alt', name: 'Toinen taso (pidä pohjassa)' }, { id: 'pause', name: 'Tauko' }]);

/** Valmistaja ja malli tunnisteesta, esimerkiksi 2dc8. Chrome ja Firefox kirjoittavat sen eri tavoin. */
export const vendor = (id: string) => (id.match(/Vendor:\s*([0-9a-f]{4})/i)?.[1] ?? id.match(/^([0-9a-f]{4})-[0-9a-f]{4}-/i)?.[1] ?? '').toLowerCase();
const is8bitdo = (id: string) => vendor(id) === '2dc8' || /8bitdo/i.test(id);

/** Ohjaimen malli: määrää nappien nimet ja tuntemattoman ohjaimen oletusnapit. auto = tunnisteen mukaan. */
export type PadKind = 'xbox' | 'ps' | 'usb';
export const PAD_KINDS: { value: PadKind | 'auto'; name: string }[] = [{ value: 'auto', name: 'Automaattinen' }, { value: 'xbox', name: 'Xbox' }, { value: 'ps', name: 'PlayStation' }, { value: 'usb', name: 'USB / muu' }];
type Known = { id: string; mapping: string };
export function padKind(p: Known, chosen: PadKind | 'auto' = 'auto'): PadKind {
  if (chosen !== 'auto') return chosen;
  return vendor(p.id) === '054c' || /playstation|dualshock|dualsense|wireless controller/i.test(p.id.replace(/xbox wireless controller/i, '')) ? 'ps' : p.mapping === 'standard' ? 'xbox' : 'usb';
}
export const kindName = (k: PadKind) => ({ xbox: 'Xbox-ohjain', ps: 'PlayStation-ohjain', usb: 'USB-ohjain' })[k];

export function defaultSetup(p: Known, layout: Layout = 'full', kind: PadKind | 'auto' = 'auto'): PadSetup {
  const std = p.mapping === 'standard', bit = !std && kind === 'auto' && is8bitdo(p.id), xbox = !std && kind === 'xbox';
  const dirs = std ? { up: ['b12'], down: ['b13'], left: ['b14'], right: ['b15'] } : { up: [], down: [], left: [], right: [] }; // muilla suunnat tulevat tatista ja ristiohjaimen akselista
  // Alin nappi syöttää, vasen nostaa, oikea vetää. Ylin on harhautuksen varanappi ohjaimissa, joiden liipaisimista ei ole varmuutta
  const binds: Record<PadAction, string[]> = std ? { ...dirs, pass: ['b0'], lob: ['b2'], shoot: ['b1'], deke: ['b6'], sprint: ['b7', 'b5'], change: ['b4'], pause: ['b9'], alt: [] }
    : bit ? { ...dirs, pass: ['b1'], lob: ['b4'], shoot: ['b0'], deke: ['b8', 'b3'], sprint: ['b7', 'b9'], change: ['b6'], pause: ['b11'], alt: [] }
      : xbox ? { ...dirs, pass: ['b0'], lob: ['b2'], shoot: ['b1'], deke: ['b3'], sprint: ['b5'], change: ['b4'], pause: ['b7'], alt: [] }
        : { ...dirs, pass: ['b1'], lob: ['b0'], shoot: ['b2'], deke: ['b6', 'b3'], sprint: ['b5', 'b7'], change: ['b4'], pause: ['b9'], alt: [] };
  // Kaksi nappia: B syöttää ja A vetää, Select on toinen taso
  if (layout === 'two') Object.assign(binds, { lob: [], deke: [], sprint: [], change: [], alt: [bit ? 'b10' : xbox ? 'b6' : 'b8'] });
  return { layout, kind, dead: 22, binds };
}

const BIND = /^(?:b\d{1,2}|a\d{1,2}[+-]|h\d{1,2}[udlr])$/;
export function cleanPads(v: unknown): Record<string, PadSetup> {
  const out: Record<string, PadSetup> = {};
  if (typeof v !== 'object' || !v) return out;
  for (const [id, s] of Object.entries(v as Record<string, Partial<PadSetup> | null>).slice(-12)) {
    if (!s || typeof s !== 'object' || !s.binds || typeof s.binds !== 'object') continue;
    const b = s.binds as Record<string, unknown>;
    out[id] = { layout: s.layout === 'two' ? 'two' : 'full', kind: PAD_KINDS.some((k) => k.value === s.kind) ? s.kind! : 'auto', dead: DEADS.some((d) => d.value === s.dead) ? s.dead! : 22,
      binds: Object.fromEntries(ALL.map((a) => [a, Array.isArray(b[a]) ? (b[a] as unknown[]).filter((k): k is string => typeof k === 'string' && BIND.test(k)).slice(0, 4) : []])) as PadSetup['binds'] };
  }
  return out;
}

const num = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
/** Ristiohjain yhtenä akselina: kahdeksan suuntaa tasavälein, levossa arvo on yli yhden. */
function hat(v: number | undefined): string {
  if (typeof v !== 'number' || v < -1.02 || v > 1.02) return '';
  const n = Math.round((v + 1) * 3.5);
  return Math.abs((v + 1) * 3.5 - n) < 0.12 ? ['u', 'ur', 'r', 'dr', 'd', 'dl', 'l', 'ul'][n] ?? '' : '';
}
export function isDown(raw: Raw, bind: string): boolean {
  const n = Number(bind.slice(1).replace(/\D/g, ''));
  if (bind[0] === 'b') { const b = raw.buttons[n]; return !!b && (b.pressed || b.value > PAD.press); }
  if (bind[0] === 'a') return num(raw.axes[n]) * (bind.endsWith('-') ? -1 : 1) > PAD.press;
  return hat(raw.axes[n]).includes(bind.slice(-1));
}
const HAT = 9; // Windowsin selaimet antavat ristiohjaimen tällä akselilla, kun ohjain on tuntematon

/** Suunta tatista ja ristiohjaimesta. Täysi viisto on (1, 1) kuten nuolilla. */
export function direction(raw: Raw, s: PadSetup): { x: number; y: number } {
  const on = (d: (typeof DIRS)[number]) => s.binds[d].some((b) => isDown(raw, b)) || (raw.mapping !== 'standard' && isDown(raw, `h${HAT}${d[0]}`));
  const dx = +on('right') - +on('left'), dy = +on('down') - +on('up');
  if (dx || dy) return { x: dx, y: dy };
  const ax = num(raw.axes[0]), ay = num(raw.axes[1]), len = Math.hypot(ax, ay), dead = s.dead / 100;
  if (len <= dead) return { x: 0, y: 0 };
  const k = Math.min(1, (len - dead) / (0.92 - dead)) / Math.max(Math.abs(ax), Math.abs(ay));
  const snap = (v: number) => (Math.abs(v) < PAD.snap * Math.max(Math.abs(ax * k), Math.abs(ay * k)) ? 0 : Math.max(-1, Math.min(1, v)));
  return { x: snap(ax * k), y: snap(ay * k) };
}

/** Ohjaimen tila pelille: suunta, pohjassa olevat ja juuri painetut toiminnot. */
export class PadReader {
  x = 0; y = 0; held = new Set<Action>(); pressed = new Set<Action>();
  private was = new Set<string>(); private blocked = new Set<string>(); private flick = { dir: '', at: -9, up: true, run: false };
  /** Pohjassa olevat napit eivät vaikuta ennen kuin ne on nostettu, esimerkiksi valikon sulkeneen napin jälkeen. */
  release() { for (const a of this.was) this.blocked.add(a); this.held.clear(); this.pressed.clear(); }
  update(raw: Raw, s: PadSetup, now: number) {
    const to = direction(raw, s), gone = !to.x && !to.y;
    // Tatin pieni värinä ei muuta suuntaa
    if (gone || Math.hypot(to.x - this.x, to.y - this.y) > PAD.still) { this.x = to.x; this.y = to.y; }
    const down = new Set<string>(), alt = s.binds.alt.some((b) => isDown(raw, b));
    for (const a of ALL) if (a !== 'alt' && !(DIRS as readonly string[]).includes(a) && s.binds[a].some((b) => isDown(raw, b))) down.add(a);
    // Toinen taso valitaan painalluksen alussa ja pysyy, kunnes nappi nousee
    const map: [string, Action][] = [['pass', 'lob'], ['shoot', 'deke'], ['pause', 'change']];
    const real = new Set<string>();
    for (const a of down) { const m = map.find(([from]) => from === a); real.add(m && s.binds.alt.length && (this.was.has(m[1]) || (alt && !this.was.has(a))) ? m[1] : a); }
    // Ilman spurttinappia sama suunta kahdesti nopeasti = spurtti
    if (!s.binds.sprint.length && this.dash(gone, now)) real.add('sprint');
    for (const a of [...this.blocked]) if (!real.has(a)) this.blocked.delete(a);
    this.held = new Set([...real].filter((a) => !this.blocked.has(a)) as Action[]);
    this.pressed = new Set([...this.held].filter((a) => !this.was.has(a)));
    this.was = real;
  }
  private dash(gone: boolean, now: number): boolean {
    const f = this.flick, dir = gone ? '' : `${Math.abs(this.x) > 0.5 ? Math.sign(this.x) : 0},${Math.abs(this.y) > 0.5 ? Math.sign(this.y) : 0}`;
    if (gone) { if (!f.up) { f.up = true; f.run = false; } return false; }
    if (dir === '0,0') return f.run;
    if (f.up) { f.run = f.dir === dir && now - f.at < PAD.tap; f.dir = dir; f.at = now; f.up = false; }
    return f.run;
  }
}

/** Odottaa yhden napin tai suunnan painallusta. Ensin kaikki pitää päästää irti. */
export class Capture {
  private base: number[] | null = null; private idle = false;
  next(raw: Raw): string | null {
    const b = raw.buttons.findIndex((k) => k.pressed || k.value > PAD.press);
    // Lepoasento luetaan vasta, kun napit ovat ylhäällä: liipaisin voi olla levossa -1
    if (!this.idle) {
      const rest = this.base !== null && raw.axes.every((v, i) => Math.abs(num(v) - this.base![i]) < 0.1);
      this.base = raw.axes.map(num); this.idle = b < 0 && rest && !raw.axes.slice(0, 2).some((v) => Math.abs(num(v)) > PAD.press) && !(raw.mapping !== 'standard' && hat(raw.axes[HAT]) && raw.axes[HAT] !== 0);
      return null;
    }
    if (b >= 0) return `b${b}`;
    if (raw.mapping !== 'standard' && raw.axes.length > HAT) { const d = hat(raw.axes[HAT]); if (d.length === 1) return `h${HAT}${d}`; if (d) return null; }
    const a = raw.axes.findIndex((v, i) => !(i === HAT && raw.mapping !== 'standard') && Math.abs(num(v) - this.base![i]) > PAD.far);
    return a < 0 ? null : `a${a}${num(raw.axes[a]) > this.base![a] ? '+' : '-'}`;
  }
}
/** Aseta toiminnolle nappi. Jos nappi oli toisella toiminnolla, tämä saa vaihdossa entisen. */
export function bindPad(s: PadSetup, action: PadAction, bind: string) {
  const mine = s.binds[action];
  for (const { id } of padActions(s.layout)) if (id !== action && s.binds[id].includes(bind)) { const left = s.binds[id].filter((b) => b !== bind); s.binds[id] = left.length ? left : mine.filter((b) => b !== bind); }
  s.binds[action] = [bind];
}

const STD = ['A (alhaalla)', 'B (oikealla)', 'X (vasemmalla)', 'Y (ylhäällä)', 'LB', 'RB', 'LT', 'RT', 'Back / Select', 'Start', 'Vasen tatti', 'Oikea tatti', 'Risti ↑', 'Risti ↓', 'Risti ←', 'Risti →', 'Koti'];
const PS = ['✕ (alhaalla)', '◯ (oikealla)', '□ (vasemmalla)', '△ (ylhäällä)', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', 'Risti ↑', 'Risti ↓', 'Risti ←', 'Risti →', 'PS', 'Kosketuslevy'];
// Samat ohjaimet silloin, kun selain ei tunnista nappijärjestystä
const PS_RAW = [PS[2], PS[0], PS[1], PS[3], ...PS.slice(4, 12), 'PS', 'Kosketuslevy'], XBOX_RAW = [...STD.slice(0, 6), 'Back / Select', 'Start', 'Vasen tatti', 'Oikea tatti'];
const BIT = ['A (oikealla)', 'B (alhaalla)', '', 'X (ylhäällä)', 'Y (vasemmalla)', '', 'L', 'R', 'L2', 'R2', 'Select', 'Start'];
/** Napin nimi valitulla kielellä: A (alhaalla), Risti ↑. */
const label = (name: string) => { const m = name.match(/^(\S+) (\(.+\))$/), d = name.match(/^Risti (.)$/); return m ? tx(`{0} ${m[2]}`, m[1]) : d ? tx('Risti {0}', d[1]) : tx(name); };
export function bindName(p: Known, bind: string, chosen: PadKind | 'auto' = 'auto'): string {
  const n = Number(bind.slice(1).replace(/\D/g, '')), std = p.mapping === 'standard', kind = padKind(p, chosen);
  const names = kind === 'ps' ? (std ? PS : PS_RAW) : kind === 'xbox' ? (std ? STD : XBOX_RAW) : chosen === 'auto' && is8bitdo(p.id) ? BIT : std ? STD.map((q, i) => (i > 11 && i < 16 ? q : '')) : [];
  if (bind[0] === 'b') return label(names[n] ?? '') || tx`Nappi ${n + 1}`;
  if (bind[0] === 'h') return tx`Risti ${{ u: '↑', d: '↓', l: '←', r: '→' }[bind.slice(-1)]}`;
  const plus = bind.endsWith('+');
  return n === 0 ? tx`Tatti ${plus ? '→' : '←'}` : n === 1 ? tx`Tatti ${plus ? '↓' : '↑'}` : tx`Akseli ${n + 1}${plus ? '+' : '-'}`;
}
/** Napin lyhyt nimi pelin ohjeisiin: A, LT, SELECT + A. */
export function padKey(p: { id: string; mapping: string }, s: PadSetup, action: PadAction): string {
  const name = (a: PadAction) => (s.binds[a][0] ? bindName(p, s.binds[a][0], s.kind).replace(/\s*\(.*\)|^Back \/ /g, '') : '');
  const base = ({ lob: 'pass', deke: 'shoot', change: 'pause' } as Partial<Record<PadAction, PadAction>>)[action];
  return (name(action) || (base && s.binds.alt.length ? `${name('alt')} + ${name(base)}` : '-')).toUpperCase();
}
/** Kaikki juuri nyt painettu, asetusnäkymää varten. */
export function pressedNow(raw: Raw): string[] {
  const out = raw.buttons.flatMap((b, i) => (b.pressed || b.value > PAD.press ? [`b${i}`] : []));
  if (raw.mapping !== 'standard') for (const d of hat(raw.axes[HAT])) out.push(`h${HAT}${d}`);
  for (const i of [0, 1]) if (Math.abs(num(raw.axes[i])) > PAD.press) out.push(`a${i}${raw.axes[i] > 0 ? '+' : '-'}`);
  return out;
}
