// Aloitusnäkymä ja valikot. Tietää valinnoista ja turnauksista, itse ottelun käynnistää main.ts.
import { BOARDS, FLOORS } from './config.ts';
import { ANCHOR, playerSprite, setKit } from './playerSprites.ts';
import { LEVELS, type Level } from './sim.ts';
import { bracket, winnerOf, FORMATS, createSeason, formatOf, myGame, opponentOf, scorers, simulateMine, table, type Fixture, type Kind, type Season, type Cell } from './season.ts';
import { ACTIONS, DEFAULT_KEYS, bind, helpLines, keyName, type Action } from './keys.ts';
import { Capture, DEADS, bindName, bindPad, defaultSetup, padActions, padKey, padName, pressedNow, type Layout, type PadAction, type Raw } from './pad.ts';
import { pickSeat, seatsFor, type Device, type Seats } from './seats.ts';
import { KEEPER_CARD, PLACES, cleanPlayer, clearStats, defaultRoster, drawNames, setNumber, type Card } from './players.ts';
import { P2P, cleanCode } from './p2p.ts';
import { SHOWN } from './view.ts';
import { TROPHIES, trophySprite } from './trophy.ts';
import { CORNERS, DRILLS, TOTALS } from './drill.ts';
import { FOULS, PENALTIES, VOLUMES, ADS, LEVEL_IDS, SPEED_IDS, SLOW, TIMES, VENUES, cleanName, defaultTimes, type Store, type Strict } from './store.ts';
import type { Lobby, Options } from './room.ts';
import { PATTERNS, PRESETS, STARTERS, RIVALS, SWATCHES, hasWidth, hex, inkOn, type Kit } from './teams.ts';

export type PadInfo = Raw & { index: number };
export type Launch = { kind: 'single' } | { kind: 'local'; seats: Seats; rival: number } | { kind: 'drill' } | { kind: 'duel'; via: 'lan' | 'host' } | { kind: 'duel'; via: 'join'; code: string } | { kind: Kind; party?: true }; // party = pokaalijuhlat ilman ottelua
type Deps = { store: Store; save: () => boolean; apply: () => void; play: (launch: Launch) => void; resume: () => void; shownNow: () => number; pad: () => Raw | null; pads: () => PadInfo[]; online: () => boolean; duo: () => boolean; quit: () => void; lan: boolean; lobbySend: (m: { t: 'set'; options: Partial<Options> } | { t: 'ok'; on: boolean }) => void };
type Screen = 'main' | 'single' | 'drill' | 'cup' | 'league' | 'team' | 'clubs' | 'settings' | 'keys' | 'pad' | 'pause' | 'lobby' | 'start' | 'duel' | 'welcome';

type Child = Node | string | false | null;
function h(tag: string, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'value') (el as HTMLInputElement).value = String(v);
    else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.filter((c): c is Node | string => c !== false && c !== null));
  return el;
}
/** Viimeksi käytetty koodi, jotta sivun päivitys kesken ottelun ei hukkaa sitä. */
function recall(set?: string): string { try { if (set) sessionStorage.setItem('sabamestari-koodi', set); return sessionStorage.getItem('sabamestari-koodi') ?? ''; } catch { return ''; } }
const SHOTS = [{ value: true, name: 'Nopeat' }, { value: false, name: 'Hitaat' }];
const LEVEL_INFO: Record<Level, string> = {
  easy: 'Rauhallinen vauhti. Vastustaja ei karvaa omalla neljännekselläsi ja taklaa harvoin. Omat pelaajat eivät väsy.',
  normal: 'Hieman hitaampi peli ja tasainen vastus. Omat pelaajat väsyvät hitaasti.',
  hard: 'Täysi vauhti ja täysi vastus.',
  extreme: 'Vaikean vauhti, mutta kaikki on kovempaa: tarkat tuomarit, nopea väsyminen, paremmat maalivahdit ja vastustaja, joka karvaa tappiolla joukolla.',
};

/** Ohjaimen napit: omat tai mallin mukaiset oletukset. */
export const padSetup = (store: Store, p: Raw) => store.pads[p.id] ?? defaultSetup(p);

export function createMenu({ store, save, apply, play, resume, shownNow, pad, pads, online, duo, quit, lan, lobbySend }: Deps) {
  const root = document.querySelector<HTMLElement>('#menu')!;
  let screen: Screen = 'main', picking = false, confirm = false, club = 0, tab: 'players' | 'kit' = 'players', chosen: Record<Kind, string> = { cup: 'cup8', league: 'sarja6' };
  let sure = false, news = '', board: 'games' | 'points' = 'games', mineOnly = false, league: 'state' | 'mine' | 'games' = 'state'; // simuloinnin vahvistus ja tulos, turnauksen näkymä, pörssin rajaus, sarjan näkymä
  let stored = true, home: 'main' | 'pause' | 'lobby' = 'main', lobby: Lobby | null = null, title = '', detail = '', leave = '';
  let code = '', typed = recall(), trouble = ''; // kaksinpelin koodi: oma ja kaverilta saatu
  let where: 'local' | 'net' | 'lan' = 'local', seats: Seats | null = null, padList = ''; // kaksinpelin välilehti, itse valitut ohjaimet ja viimeksi nähdyt peliohjaimet
  let part: 'match' | 'view' = 'match'; // asetusten välilehti
  let answer: (on: boolean) => void = () => {};
  let waiting: Action | null = null; // toiminto, jolle odotetaan uutta näppäintä
  let asking: { list: PadAction[]; at: number; used: string[]; cap: Capture; note: string } | null = null, padWas = ''; // ohjaimen nappien asetus kesken
  const commit = () => { stored = save(); apply(); };

  function go(next: Screen) {
    screen = next === 'main' && !store.setup ? 'welcome' : next; // ensimmäisellä kerralla tehdään ensin oma joukkue
    picking = false; confirm = false; sure = false; news = ''; league = 'state'; waiting = null; asking = null; render(false); }
  const button = (text: string, onclick: () => void, cls = '') => h('button', { onclick, class: cls, type: 'button' }, text);
  /** Rivi vaihtoehtoja, joista yksi on valittuna. */
  function choice<T>(label: string, options: { value: T; name: string }[], value: T, set: (v: T) => void, locked = false) {
    return h('div', { class: 'row', role: 'group', 'aria-label': label }, h('span', {}, label),
      h('div', { class: 'opts' }, ...options.map((o) => h('button', { type: 'button', disabled: locked, 'aria-pressed': o.value === value ? 'true' : 'false',
        onclick: () => { set(o.value); commit(); render(true); } }, o.name))));
  }
  const levelRow = () => choice('Vaikeustaso', LEVEL_IDS.map((l) => ({ value: l, name: LEVELS[l].name })), store.level, (v) => { store.level = v; });
  const minutesRow = () => choice('Erän pituus', [1, 2, 3].map((m) => ({ value: m, name: `${m} min` })), store.minutes, (v) => { store.minutes = v; });
  const slowRow = () => choice('Maalin hidastus', SLOW.map((v) => ({ value: v, name: v ? `${v} %` : 'Pois' })), store.slow, (v) => { store.slow = v; });
  const EXTRA = [{ value: true, name: 'Jatkoaika ja rankkarit' }, { value: false, name: 'Jää tasan' }], EXTRA_INFO = 'Jatkoaika on 1 minuutti ja ensimmäinen maali voittaa. Jos ottelu on yhä tasan, ratkaisevat rangaistuslaukaukset: paras viidestä, sitten pari kerrallaan.';
  /** Turnauksen tai sarjan pokaalin kuva. */
  const trophy = (id: string, size = 3) => { const p = trophySprite(id), c = h('canvas', { width: p.width, height: p.height, class: 'trophy', style: `width:${p.width * size}px`, 'aria-hidden': 'true' }) as HTMLCanvasElement; c.getContext('2d')!.drawImage(p, 0, 0); return c; };
  /** two = kaksinpelin omat valinnat. */
  const strictRows = (two: boolean) => { const f = two ? 'duoFoul' : 'foul', s = two ? 'duoStrict' : 'strict'; return [choice('Rikkeet', FOULS, store[f], (v) => { store[f] = v; }), choice('Jäähyt', PENALTIES, store[s], (v) => { store[s] = v; }), h('p', {}, strictInfo(store[f]))]; };
  const strictInfo = (foul: Strict) => (foul === 'off' ? 'Rikkeitä ei vihelletä, joten jäähyjäkään ei tule.' : 'Rikkeet: kuinka herkästi tuomari viheltää. Jäähyt: kuinka herkästi rikkeestä joutuu jäähylle.');
  /** Välilehdet näkymän yläreunassa. */
  function tabs<T>(label: string, options: { value: T; name: string }[], value: T, set: (v: T) => void) {
    return h('div', { class: 'tabs', role: 'group', 'aria-label': label }, ...options.map((o) => h('button', { type: 'button', 'aria-pressed': o.value === value ? 'true' : 'false', onclick: () => { set(o.value); } }, o.name)));
  }
  /** Manuaalivaihdon napit: näppäimistö ja liitetty ohjain. */
  const manual = () => { const p = pad(); return `Manuaalivaihto (${keyName(store.keys.change)}${p ? `, ohjaimella ${padKey(p, padSetup(store, p), 'change')}` : ''}) toimii aina, myös automaattisten vaihtojen aikana. Sillä saat väsyneen pois ennen kuin hän hidastuu.`; };
  const controls = () => [button('Näppäinasetukset', () => go('keys')), button('Ohjainasetukset', () => go('pad'))];
  const shownRow = () => choice('Kentästä näkyy', SHOWN.map((v) => ({ value: v, name: v === 0 ? 'Automaattinen' : v === 100 ? 'Koko kenttä' : `${v} %` })), store.shown, (v) => { store.shown = v; });
  const floorRow = () => choice('Kotihallin lattia', FLOORS.map((f, i) => ({ value: i, name: f.name })), store.floor, (v) => { store.floor = v; });
  const yesNo = [{ value: true, name: 'Päällä' }, { value: false, name: 'Pois' }];
  const back = () => button('Takaisin', () => go(home), 'back');
  function stepper(label: string, value: number, text: string, min: number, max: number, step: number, set: (v: number) => void) {
    const by = (d: number) => () => { set(Math.max(min, Math.min(max, value + d))); commit(); render(true); };
    return h('div', { class: 'row', role: 'group', 'aria-label': label }, h('span', {}, label), h('div', { class: 'opts step' },
      h('button', { type: 'button', 'aria-label': `${label}: vähennä`, 'aria-disabled': value <= min, onclick: by(-step) }, '-'), h('output', {}, text),
      h('button', { type: 'button', 'aria-label': `${label}: lisää`, 'aria-disabled': value >= max, onclick: by(step) }, '+')));
  }

  // ---------- Näkymät ----------
  const views: Record<Screen, () => Child[]> = {
    main: () => [
      h('h1', {}, 'SÄBÄMESTARI'),
      h('div', { class: 'list' },
        button('Yksittäinen ottelu', () => go('single'), 'big'),
        button('Kaksinpeli', () => { trouble = ''; go('duel'); }, 'big'),
        button(store.seasons.cup && store.seasons.cup.winner === null ? 'Jatka turnausta' : 'Turnaus', () => go('cup'), 'big'),
        button(store.seasons.league && store.seasons.league.winner === null ? 'Jatka sarjaa' : 'Sarja', () => go('league'), 'big'),
        button('Harjoittelu', () => go('drill'), 'big'),
        button('Oma joukkue', () => go('team')), button('Joukkueet ja pelaajat', () => go('clubs')), button('Asetukset', () => go('settings')), ...controls()),
      !stored && h('p', { class: 'warn' }, 'Selain ei salli tallennusta: valinnat unohtuvat, kun suljet sivun.'),
    ],
    single: () => [
      h('h2', {}, 'Yksittäinen ottelu'),
      choice('Vastustaja', [{ value: false, name: 'Pelaa' }, { value: true, name: 'Seisoo (harjoitus)' }], store.practice, (v) => { store.practice = v; }),
      ...(store.practice ? [] : [
        h('label', { class: 'row' }, h('span', {}, 'Joukkue'), h('select', { onchange: (e: Event) => { store.rival = Number((e.target as HTMLSelectElement).value); commit(); } },
          h('option', { value: -1, selected: store.rival < 0 }, 'Arvotaan'),
          ...RIVALS.map((r, i) => h('option', { value: i, selected: store.rival === i }, `${r.name} ${stars(r.rating)}`)))),
        choice('Pelipaikka', VENUES, store.venue, (v) => { store.venue = v; }), levelRow(), h('p', {}, LEVEL_INFO[store.level]), minutesRow()]),
      h('div', { class: 'foot' }, back(), button('Aloita ottelu', () => play({ kind: 'single' }), 'go')),
    ],
    drill: () => {
      const d = store.drill;
      return [
        h('h2', {}, 'Harjoittelu'),
        h('div', { class: 'cards' }, ...DRILLS.map((k) => h('button', { type: 'button', 'aria-pressed': d.kind === k.kind ? 'true' : 'false',
          onclick: () => { d.kind = k.kind; commit(); render(true); } }, h('b', {}, k.name), h('small', {}, k.info)))),
        d.kind === 'in' && choice('Kulmapiste', [{ value: 0, name: 'Vuorotellen' }, ...CORNERS.map((c, i) => ({ value: i + 1, name: c.name }))], d.corner, (v) => { d.corner = v; }),
        d.kind === 'free' && choice('Paikat', [{ value: false, name: 'Vakiojärjestys' }, { value: true, name: 'Arvottu järjestys' }], d.mixed, (v) => { d.mixed = v; }),
        choice('Toistoja', TOTALS.map((n) => ({ value: n, name: String(n) })), d.total, (v) => { d.total = v; }),
        levelRow(), h('p', {}, LEVEL_INFO[store.level]),
        h('div', { class: 'foot' }, back(), button('Aloita harjoitus', () => play({ kind: 'drill' }), 'go')),
      ];
    },
    cup: () => seasonView('cup'),
    league: () => seasonView('league'),
    team: teamView,
    lobby: lobbyView,
    duel: duelView,
    start: () => {
      const pick = (on: boolean) => () => { answer(on); go('main'); };
      return [h('h1', {}, 'SÄBÄMESTARI'), h('p', { class: 'mid' }, 'Pelataanko koko näytöllä?'),
        h('div', { class: 'list' }, button('Koko näyttö', pick(true), 'big go'), button('Ikkunassa', pick(false), 'big')),
        h('p', { class: 'mid' }, 'Voit vaihtaa milloin tahansa oikean yläkulman napista.')];
    },
    welcome: welcomeView,
    clubs: clubsView,
    pause: () => [
      h('h1', {}, title), detail !== '' && h('p', { class: 'mid' }, detail),
      h('div', { class: 'list' }, button('Jatka peliä', resume, 'big go'), button('Asetukset', () => go('settings')), ...controls(), button(leave, quit)),
    ],
    settings: () => {
      const main = home === 'main';
      return [
        h('h2', {}, 'Asetukset'), tabs('Asetukset', [{ value: 'match' as const, name: 'Ottelu' }, { value: 'view' as const, name: 'Näkymä ja äänet' }], part, (v) => { part = v; render(true); }),
        ...(part === 'match' ? [
          ...(main ? [levelRow(), h('p', {}, LEVEL_INFO[store.level]), minutesRow()] : []),
          ...(online() ? [] : strictRows(!main && duo())),
          choice('Vedot', SHOTS, store.fast, (v) => { store.fast = v; }),
          choice('Vaihdot', [{ value: true, name: 'Automaattinen' }, { value: false, name: 'Vain manuaalinen' }], store.autoLines, (v) => { store.autoLines = v; }),
          h('p', {}, manual()),
          ...(main ? [...TIMES.map((t) => stepper(t.name, store.times[t.id], store.times[t.id] ? `${store.times[t.id]} s` : 'Pois', t.min, t.max, t.step, (v) => { store.times[t.id] = v; })),
            h('div', { class: 'row' }, h('span', {}), h('div', { class: 'opts' }, button('Palauta oletusajat', () => { store.times = defaultTimes(); commit(); render(true); })))] : []),
          h('p', {}, main ? 'Jäähy ja loppuaika ovat todellisia sekunteja. Kesken olevassa turnauksessa ja sarjassa säilyvät niiden alussa valitut vaikeustaso ja erän pituus.'
            : online() ? 'Rikkeiden ja jäähyjen herkkyyden valitsee ottelun luoja aulassa.' : duo() ? 'Rikkeet ja jäähyt koskevat tässä vain kaksinpeliä.' : 'Vaikeustason ja ajat voi vaihtaa vain päävalikossa.'),
        ] : [
          shownRow(),
          h('p', {}, `Osuus kentän pituudesta. Tässä ikkunassa näkyy nyt noin ${shownNow()} %.${store.shown && shownNow() > store.shown + 3 ? ' Lähemmäs ei pääse, koska kentän on mahduttava leveyteen.' : ''}`),
          choice('Äänet', [0, ...VOLUMES].map((v) => ({ value: v, name: v ? `${v} %` : 'Pois' })), store.muted ? 0 : store.volume, (v) => { store.muted = v === 0; if (v) store.volume = v; }),
          slowRow(), floorRow(),
          choice('Laita', BOARDS.map((f, i) => ({ value: i, name: f.name })), store.board, (v) => { store.board = v; }),
          choice('Mainokset', yesNo, store.ads, (v) => { store.ads = v; }, !ADS),
          choice('Näppäinohje pelissä', yesNo, store.help, (v) => { store.help = v; }),
        ]),
        h('div', { class: 'foot' }, back()),
      ];
    },
    keys: () => [
      h('h2', {}, 'Näppäinasetukset'), h('p', {}, 'Valitse toiminto ja paina uutta näppäintä. Jos näppäin on jo käytössä, toiminnot vaihtavat paikkaa.'),
      h('div', { class: 'binds' }, ...ACTIONS.map((a) => h('button', { type: 'button', class: waiting === a.id ? 'wait' : '', onclick: () => { waiting = a.id; render(true); } },
        h('span', {}, a.name), h('b', {}, waiting === a.id ? 'Paina näppäintä...' : keyName(store.keys[a.id])!)))),
      h('div', { class: 'keys' }, ...helpLines(store.keys).map((t) => h('div', {}, t))),
      h('div', { class: 'foot' }, back(), button('Palauta oletukset', () => { store.keys = { ...DEFAULT_KEYS }; waiting = null; commit(); render(true); })),
    ],
    pad: () => padView(),
  };

  // ---------- Kaksinpeli ----------
  function duelView(): Child[] {
    const join = () => { const c = cleanCode(typed); if (c) { recall(c); play({ kind: 'duel', via: 'join', code: c }); } else { trouble = `Koodissa on ${P2P.length} merkkiä. Tarkista se kaverilta.`; render(true); } };
    return [
      h('h2', {}, 'Kaksinpeli'),
      tabs('Missä pelataan', [{ value: 'local' as const, name: 'Samalla koneella' }, { value: 'net' as const, name: 'Netin yli' }, ...(lan ? [{ value: 'lan' as const, name: 'Kotiverkossa' }] : [])], where, (v) => { where = v; trouble = ''; render(true); }),
      trouble !== '' && h('p', { class: 'warn', role: 'alert' }, trouble),
      ...(where === 'local' ? localView() : where === 'lan' ? [
        h('p', {}, 'Kaksi konetta samassa verkossa, ei koodia. Toinen kone avaa tämän koneen osoitteen, joka näkyy aulassa.'),
        h('div', { class: 'foot' }, back(), button('Mene aulaan', () => play({ kind: 'duel', via: 'lan' }), 'go')),
      ] : [
        h('p', {}, 'Kumpikin pelaa omalla koneellaan. Toinen luo pelin ja kertoo koodin, toinen liittyy sillä.'),
        h('div', { class: 'list' }, button('Luo peli', () => play({ kind: 'duel', via: 'host' }), 'big go')),
        h('form', { class: 'join', onsubmit: (e: Event) => { e.preventDefault(); join(); } },
          h('label', { for: 'code' }, 'Kaverin koodi'),
          h('input', { type: 'text', id: 'code', value: typed, maxlength: 9, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', oninput: (e: Event) => { typed = (e.target as HTMLInputElement).value; } }),
          h('button', { type: 'submit' }, 'Liity peliin')),
        h('p', {}, 'Koneiden välille avataan suora yhteys, joten jaa koodi vain tutulle.'),
        h('div', { class: 'foot' }, back()),
      ]),
    ];
  }
  /** Samalla koneella: kumpi pelaa milläkin. Ohjaimet tulevat näkyviin, kun niiden nappia painetaan. */
  function localView(): Child[] {
    const found = pads(), now = seatsFor(found, seats);
    const devices: { value: Device; name: string }[] = [{ value: 'keys', name: 'Näppäimistö' }, ...found.map((p, i) => ({ value: p.index, name: found.length > 1 ? `Ohjain ${i + 1}` : 'Peliohjain' }))];
    const seat = (side: keyof Seats, title: string, info: string) => h('div', { class: `player ${side}`, role: 'group', 'aria-label': title }, h('b', {}, title), h('small', {}, info),
      h('div', { class: 'opts' }, ...devices.map((d) => h('button', { type: 'button', 'data-device': String(d.value), 'aria-pressed': now?.[side] === d.value ? 'true' : 'false',
        onclick: () => { if (now) { seats = pickSeat(now, side, d.value); render(true); } } }, d.name))));
    return [
      found.length ? h('p', {}, found.length > 1 ? 'Valitse, kumpi pelaa milläkin. Ohjain vilahtaa vihreänä, kun painat sen nappia.' : 'Toinen pelaa näppäimistöllä ja toinen ohjaimella. Jos liität toisenkin ohjaimen, paina sen nappia.')
        : h('p', { class: 'warn', role: 'status' }, 'Tarvitaan vähintään yksi peliohjain. Liitä se ja paina jotain sen nappia.'),
      h('div', { class: 'players' }, seat('home', `Pelaaja 1: ${store.name}`, 'Keltainen rengas, hyökkää ylös'), seat('away', `Pelaaja 2: ${store.mate < 0 ? 'arvottu joukkue' : RIVALS[store.mate].name}`, 'Sininen rengas, hyökkää alas')),
      h('label', { class: 'row' }, h('span', {}, 'Pelaajan 2 joukkue'), h('select', { onchange: (e: Event) => { store.mate = Number((e.target as HTMLSelectElement).value); commit(); render(true); } },
        h('option', { value: -1, selected: store.mate < 0 }, 'Arvotaan'), ...RIVALS.map((r, i) => h('option', { value: i, selected: store.mate === i }, r.name)))),
      minutesRow(), choice('Pelin nopeus', SPEED_IDS.map((v) => ({ value: v, name: SPEEDS[v] })), store.speed, (v) => { store.speed = v; }), choice('Tasapeli', EXTRA, store.duoExtra, (v) => { store.duoExtra = v; }), h('p', {}, EXTRA_INFO), ...strictRows(true), shownRow(),
      h('p', {}, 'Molemmat joukkueet ovat yhtä vahvoja. Ottelu ei kerry pelaajien tilastoihin.'),
      h('div', { class: 'foot' }, back(), h('button', { type: 'button', class: 'go', disabled: !now, onclick: () => { if (now) play({ kind: 'local', seats: now, rival: store.mate }); } }, 'Aloita ottelu')),
    ];
  }

  // ---------- Peliohjain ----------
  const setups = (p: Raw) => (store.pads[p.id] = structuredClone(padSetup(store, p)));
  function ask(p: Raw, list: PadAction[]) { asking = { list, at: 0, used: [], cap: new Capture(), note: '' }; setups(p); render(true); }
  /** Seuraava kysyttävä nappi. bind = null ohittaa. */
  function answerPad(p: Raw, bind: string | null) {
    const a = asking!, s = setups(p), id = a.list[a.at];
    if (bind && a.used.includes(bind)) { a.note = `${bindName(p, bind)} on jo valittu. Paina toista nappia.`; a.cap = new Capture(); render(true); return; }
    if (bind) { bindPad(s, id, bind); a.used.push(bind); }
    a.note = ''; a.cap = new Capture();
    if (++a.at >= a.list.length) asking = null;
    commit(); render(true);
  }
  function padView(): Child[] {
    const p = pad();
    if (!p) return [
      h('h2', {}, 'Ohjainasetukset'), h('p', { class: 'mid' }, 'Ohjainta ei ole vielä löytynyt. Liitä se USB-johdolla tai Bluetoothilla ja paina jotain sen nappia.'),
      h('div', { class: 'keys' }, ...['Bluetooth: muodosta laitepari ensin Windowsin asetuksissa.', '8BitDo: käynnistä ohjain X-input-tilaan (SN30 Pro: Start + X), niin se näkyy Xbox-ohjaimena.',
        'Langaton Xbox 360 -ohjain tarvitsee oman vastaanottimensa. Pelkkä latausjohto ei riitä.', 'Napit voi asettaa tässä näkymässä heti, kun ohjain löytyy.'].map((t) => h('div', {}, t))),
      h('div', { class: 'foot' }, back()),
    ];
    const s = padSetup(store, p), list = padActions(s.layout), a = asking, now = a && list.find((x) => x.id === a.list[a.at]);
    const layout = (v: Layout) => { store.pads[p.id] = { ...defaultSetup(p, v), dead: s.dead }; asking = null; };
    return [
      h('h2', {}, 'Ohjainasetukset'), pads().length > 1 && h('p', {}, 'Säädettävä ohjain vaihtuu, kun painat toisen ohjaimen nappia. Kaksi samanmallista ohjainta käyttää samoja asetuksia.'), h('p', {}, h('b', {}, padName(p.id)), '. ', h('span', { class: 'live' }, 'Paina nappeja: ne syttyvät alla.')),
      now ? h('div', { class: 'asking' }, h('small', {}, a.list.length > 1 ? `${a.at + 1} / ${a.list.length}` : 'Uusi nappi'), h('b', {}, `Paina nappia: ${now.name}`), a.note !== '' && h('small', { class: 'warn' }, a.note),
        h('div', { class: 'opts' }, a.list.length > 1 && button('Ohita (hiirellä)', () => answerPad(p, null)), button('Lopeta (Esc)', () => { asking = null; render(true); })))
        : h('div', { class: 'opts' }, button('Aseta kaikki yksi kerrallaan', () => ask(p, list.map((x) => x.id)), 'go'), button('Palauta oletukset', () => { delete store.pads[p.id]; commit(); render(true); })),
      choice('Ohjaimen napit', [{ value: 'full' as Layout, name: 'Tavallinen' }, { value: 'two' as Layout, name: 'Kaksi nappia' }], s.layout, layout),
      choice('Tatti', DEADS, s.dead, (v) => { setups(p).dead = v; }),
      h('div', { class: 'binds' }, ...list.map((x) => h('button', { type: 'button', 'data-pad': x.id, class: now?.id === x.id ? 'wait' : '', onclick: () => ask(p, [x.id]) },
        h('span', {}, x.name), h('b', {}, now?.id === x.id ? 'Paina nappia...' : s.binds[x.id].map((k) => bindName(p, k)).join(' tai ') || (['up', 'down', 'left', 'right'].includes(x.id) ? 'Tatti tai risti' : '-'))))),
      h('div', { class: 'keys' }, ...(s.layout === 'two' ? ['Toinen taso pohjassa: syöttö = ilmasyöttö, veto = harhautus ja riisto, tauko = vaihto', 'Spurtti: näpäytä samaa suuntaa kahdesti ja pidä pohjassa']
        : ['Tatti ja ristiohjain toimivat aina rinnakkain', ...(s.binds.sprint.length ? [] : ['Spurtti: näpäytä samaa suuntaa kahdesti ja pidä pohjassa'])]).map((t) => h('div', {}, t)),
        h('div', {}, 'Valikoissa: syöttönappi valitsee, vetonappi palaa')),
      h('div', { class: 'foot' }, back()),
    ];
  }

  const SPEEDS: Record<Level, string> = { easy: 'Rauhallinen', normal: 'Normaali', hard: 'Nopea', extreme: 'Nopea' };
  /** Kaksinpelin aula: joukkueet, luojan asetukset ja kuittaus. Tiedot tulevat palvelimelta. */
  function lobbyView(): Child[] {
    const l = lobby!, o = l.options;
    const seat = (who: string, p: Lobby['foe']) => h('div', { class: `seat${p?.ok ? ' ok' : ''}`, style: p ? `--shirt:${hex(p.kit.jersey)};--second:${hex(p.kit.second)}` : '' },
      h('i', {}), h('div', {}, h('small', {}, who), h('b', {}, p ? p.name : 'Odotetaan pelaajaa...'), h('small', {}, !p ? '' : p.ok ? 'Valmis' : 'Ei vielä valmis')));
    const row = <T>(label: string, options: { value: T; name: string }[], value: T, set: (v: T) => Partial<Options>) => (l.host ? choice(label, options, value, (v) => { if (v !== value) lobbySend({ t: 'set', options: set(v) }); })
      : h('div', { class: 'row' }, h('span', {}, label), h('b', {}, options.find((x) => x.value === value)?.name ?? '')));
    return [
      h('h2', {}, 'Kaksinpeli'), l.left && h('p', { class: 'warn' }, 'Toinen pelaaja lopetti ottelun.'),
      h('div', { class: 'seats' }, seat('Sinä', l.me), seat('Vastustaja', l.foe)),
      !l.foe && code !== '' && h('p', {}, 'Kerro kaverille tämä koodi. Hän avaa pelin, valitsee Kaksinpeli, Netin yli ja kirjoittaa koodin:'),
      !l.foe && code !== '' && h('p', { class: 'url code' }, code),
      !l.foe && code === '' && h('p', {}, l.urls.length ? 'Avaa toisella koneella tämä osoite ja valitse Kaksinpeli, Kotiverkossa:' : 'Avaa peli toisessa ikkunassa ja valitse Kaksinpeli, Kotiverkossa.'),
      !l.foe && l.urls.length > 0 && h('p', { class: 'url' }, l.urls.join('  tai  ')),
      row('Erän pituus', [1, 2, 3].map((m) => ({ value: m, name: `${m} min` })), o.minutes, (minutes) => ({ minutes })),
      row('Pelin nopeus', SPEED_IDS.map((v) => ({ value: v, name: SPEEDS[v] })), o.level, (level) => ({ level })),
      row('Vedot', SHOTS, o.fast, (fast) => ({ fast })),
      row('Maalin hidastus', SLOW.map((v) => ({ value: v, name: v ? `${v} %` : 'Pois' })), o.slow, (slow) => ({ slow })),
      row('Tasapeli', EXTRA, o.extra ?? false, (extra) => ({ extra })), h('p', {}, EXTRA_INFO),
      row('Rikkeet', FOULS, o.foul ?? 'normal', (foul) => ({ foul })), row('Jäähyt', PENALTIES, o.strict ?? 'normal', (strict) => ({ strict })),
      h('p', {}, l.host ? 'Sinä valitset asetukset. Muutos peruu molempien kuittaukset.' : 'Ottelun luoja valitsee asetukset.'),
      shownRow(), h('p', {}, 'Kentästä näkyy koskee vain omaa näyttöäsi, joten kumpikin valitsee sen itse.'),
      h('div', { class: 'foot' }, button('Päävalikko', quit, 'back'), button('Asetukset', () => go('settings')), ...controls(),
        l.foe && button(l.me.ok ? 'Peru valmius' : 'Valmis', () => lobbySend({ t: 'ok', on: !l.me.ok }), l.me.ok ? '' : 'go')),
    ];
  }

  const stars = (r: number) => '★'.repeat(Math.max(1, Math.round(r * 5)));
  const teamName = (s: Season, team: number) => (s.teams[team] < 0 ? store.name : RIVALS[s.teams[team]].name);

  function seasonView(kind: Kind): Child[] {
    const s = store.seasons[kind], word = kind === 'cup' ? 'turnaus' : 'sarja';
    if (!s || picking) {
      return [
        h('h2', {}, kind === 'cup' ? 'Uusi turnaus' : 'Uusi sarja'),
        h('div', { class: 'cards prizes' }, ...FORMATS.filter((f) => f.kind === kind).map((f) =>
          h('button', { type: 'button', 'aria-pressed': chosen[kind] === f.id ? 'true' : 'false', onclick: () => { chosen[kind] = f.id; render(true); } }, trophy(f.id, 2), h('div', {}, h('b', {}, f.name), h('small', {}, f.info), h('small', { class: 'prize' }, TROPHIES[f.id].name))))),
        levelRow(), minutesRow(),
        h('div', { class: 'foot' }, button('Takaisin', () => (s ? go(kind) : go('main')), 'back'),
          button(`Aloita ${word}`, () => { store.seasons[kind] = createSeason(chosen[kind], store.level, store.minutes, Math.floor(Math.random() * 2147483000)); commit(); go(kind); }, 'go')),
      ];
    }
    const f = formatOf(s), game = myGame(s), round = s.rounds[s.round], done = s.winner !== null;
    const next = game ? h('div', { class: 'next hot' }, h('small', { class: 'tag' }, 'Seuraava ottelu'), h('small', {}, round.name), h('b', {}, `${teamName(s, game.a)} - ${teamName(s, game.b)}`),
      h('small', {}, `${game.a === 0 ? 'Kotiottelu' : 'Vierasottelu'}. Vastustajan taso ${stars(RIVALS[s.teams[opponentOf(game)]].rating)}`), kind === 'cup' && h('small', { class: 'then' }, afterThis(s)))
      : h('div', { class: 'next' }, kind === 'league' && trophy(f.id, 4), h('small', {}, TROPHIES[f.id].name), h('small', {}, done && s.winner === 0 ? 'Voitit mestaruuden!' : 'Mestari'), h('b', {}, done ? teamName(s, s.winner!) : ''), bestScorer(s));
    const views = choice('Näytä', [{ value: 'games' as const, name: 'Ottelut' }, { value: 'points' as const, name: 'Pistepörssi' }], board, (v) => { board = v; });
    const how = (g: Fixture) => (g.pens ? ' rangaistuslaukauksilla' : g.extra ? ' jatkoajalla' : '');
    const simulate = () => {
      if (!sure) { sure = true; confirm = false; render(true); return; }
      const g = simulateMine(s)!; sure = false; news = `Simuloitu: ${teamName(s, g.a)} ${g.ga} - ${g.gb} ${teamName(s, g.b)}${how(g)}`;
      commit(); if (s.winner === 0) play({ kind, party: true }); else render(true);
    };
    const foot = h('div', { class: 'foot' }, button('Takaisin', () => go('main'), 'back'),
      done ? null : button(confirm ? 'Vahvista: tulokset poistuvat' : `Lopeta ${word}`, () => {
        if (!confirm) { confirm = true; sure = false; render(true); return; }
        store.seasons[kind] = null; commit(); go(kind);
      }, confirm ? 'danger' : ''),
      game && button(sure ? 'Simuloidaanko varmasti?' : 'Simuloi', simulate, sure ? 'danger' : ''),
      done && s.winner === 0 && button('Pokaalijuhlat', () => play({ kind, party: true })),
      done ? button(kind === 'cup' ? 'Uusi turnaus' : 'Uusi sarja', () => { picking = true; render(false); }, 'go') : button('Pelaa ottelu', () => play({ kind }), 'go'));
    const marks = s.rounds.some((r) => r.games.some((q) => q.extra || q.sim)) && h('p', {}, 'ja = jatkoajalla, rl = rangaistuslaukauksilla, sim = simuloitu.');
    const head = h('div', { class: 'cuptop' }, h('div', {}, h('h2', {}, f.name), h('p', {}, `${f.info}. ${LEVELS[s.level].name}, erä ${s.minutes} min.`), news !== '' && h('p', { class: 'news', role: 'status' }, news), kind === 'cup' && views), next);
    // Valikot ylhäällä, alla turnauksen kaavio tai sarjan tilanne
    if (kind === 'cup') return [head, foot, ...(board === 'points' ? pointsView(s) : [h('p', { class: 'legend' }, !done && h('span', {}, h('i', {}), 'Seuraava ottelu'), h('span', {}, h('i', { class: 'way' }), 'Kuljettu reitti'), !done && h('span', {}, h('i', { class: 'far' }), 'Reitti, jos voitot jatkuvat')), bracketView(s), marks])];
    return [head, foot, tabs('Sarjan tiedot', [{ value: 'state' as const, name: 'Sarjatilanne' }, { value: 'mine' as const, name: 'Oma pistepörssi' }, { value: 'games' as const, name: 'Ottelulista' }], league, (v) => { league = v; render(true); }),
      ...leagueView(s), league !== 'mine' && (league === 'games' || s.rounds.some((q) => q.knockout)) && marks];
  }
  /** Sarja: taulukko ja koko sarjan pistepörssi rinnakkain, oman joukkueen pörssi tai kaikki ottelut kierroksittain. */
  function leagueView(s: Season): Child[] {
    const since = pointsNote(s);
    if (league === 'mine') return [scorerTable(s, scorers(s, 0), 'Oma joukkue', false), h('p', {}, since)];
    if (league === 'games') return [h('div', { class: 'tables' }, ...s.rounds.map((_, i) => roundView(s, i)))];
    const best = scorers(s).filter((q) => q.points > 0).slice(0, Math.max(10, s.teams.length)), finals = s.rounds.map((r, i) => (r.knockout ? roundView(s, i) : null)).filter((q) => q !== null).reverse();
    return [
      finals.length > 0 && h('div', { class: 'tables' }, ...finals),
      h('div', { class: 'side' }, tableView(s, 0), best.length ? scorerTable(s, best, 'Pistepörssi', true) : h('div', {}, h('p', { class: 'cap' }, 'Pistepörssi'), h('p', {}, 'Alkaa ensimmäisestä pelatusta kierroksesta.'))),
      h('p', {}, `${myGame(s) ? 'Keltainen sijanumero = seuraava vastustaja. ' : ''}${since}`),
    ];
  }
  const cardOf = (s: Season, team: number, slot: number) => (s.teams[team] < 0 ? store.roster : store.rivals[s.teams[team]])[slot];
  function bestScorer(s: Season): Child {
    const [q] = scorers(s);
    return q && q.points > 0 && h('small', {}, `Pistepörssin voittaja: ${cardOf(s, q.team, q.slot).name} (${teamName(s, q.team)}) ${q.goals}+${q.assists}=${q.points}`);
  }
  /** Pistepörssi: koko sarjan 20 parasta tai koko oma joukkue. */
  function pointsView(s: Season): Child[] {
    const rows = mineOnly ? scorers(s, 0) : scorers(s).filter((q) => q.points > 0).slice(0, 20);
    return [
      choice('Pelaajat', [{ value: false, name: 'Koko turnaus' }, { value: true, name: 'Oma joukkue' }], mineOnly, (v) => { mineOnly = v; }),
      rows.length ? scorerTable(s, rows, '', !mineOnly) : h('p', {}, 'Pistepörssi alkaa ensimmäisestä pelatusta kierroksesta.'), h('p', {}, pointsNote(s)),
    ];
  }
  const pointsNote = (s: Season) => `Pistepörssi: O = ottelut, M = maalit, S = syötöt, P = pisteet.${formatOf(s).kind === 'league' && formatOf(s).knockout ? ' Mukana on vain runkosarja.' : ''}${s.since ? ` Laskettu ${s.since + 1}. kierroksesta alkaen, koska aiempien otteluiden tekijät eivät ole tallessa.` : ''}`;
  /** all = mukana kaikkien joukkueiden pelaajia: joukkue näkyy ja omat pelaajat korostetaan. */
  function scorerTable(s: Season, rows: ReturnType<typeof scorers>, caption: string, all: boolean) {
    const heads = [['', 'Sija'], ['Pelaaja', ''], ...(all ? [['Joukkue', '']] : []), ['O', 'Ottelut'], ['M', 'Maalit'], ['S', 'Syötöt'], ['P', 'Pisteet']];
    return h('table', { class: `scorers${all ? ' all' : ''}` }, caption !== '' && h('caption', {}, caption), h('thead', {}, h('tr', {}, ...heads.map(([t, title]) => h('th', { scope: 'col', title: title || false }, t)))),
      h('tbody', {}, ...rows.map((q, i) => h('tr', { class: all && q.team === 0 ? 'mine' : '' },
        ...[`${i + 1}.`, cardOf(s, q.team, q.slot).name, ...(all ? [teamName(s, q.team)] : []), q.games, q.goals, q.assists, q.points].map((v) => h('td', {}, String(v)))))));
  }
  /** Mitä seuraavan ottelun jälkeen tapahtuu. */
  function afterThis(s: Season): string {
    const f = formatOf(s), tree = bracket(s), r = tree.findIndex((q) => q.cells.some((c) => c.mine === 'next'));
    if (r < 0) { const place = 1 + Math.max(...s.groups.map((_, g) => table(s, g).findIndex((q) => q.team === 0))); return s.round ? `Olet nyt lohkon sijalla ${place}. Kaksi parasta jatkaa.` : `Lohkon kaksi parasta pääsee jatkoon: ${tree[0].name.toLowerCase()}.`; }
    if (r === tree.length - 1) return `Voittaja saa pokaalin: ${TROPHIES[f.id].name}.`;
    const side = tree[r].cells[tree[r].cells.findIndex((c) => c.mine === 'next') ^ 1].game!;
    return `Voittaja kohtaa: ${teamName(s, side.a)} tai ${teamName(s, side.b)}.`;
  }
  /** Turnauskaavio: vasemmalla lohkot, sitten pudotuspelit pokaaliin asti. Oma reitti on keltaisella ja seuraava ottelu kehystetty. */
  function bracketView(s: Season) {
    const f = formatOf(s), tree = bracket(s);
    const side = (c: Cell, k: 'a' | 'b') => {
      const p = c[k], g = c.game, over = g !== null && g.ga !== null, won = over && winnerOf(g) === p.team, own = c.mine === 'ahead' && !p.from && k === 'a';
      const name = p.team !== null ? teamName(s, p.team) : p.from ? `Lohko ${'ABCD'[p.from[0]]}, ${p.from[1] + 1}. sija` : own ? `${store.name}?` : '';
      return h('div', { class: `${p.team === 0 ? 'me' : ''}${over ? (won ? ' won' : ' lost') : ''}${p.team === null ? ' open' : ''}` }, h('span', { title: name || false }, name),
        over && h('b', {}, `${k === 'a' ? g.ga : g.gb}`));
    };
    const cell = (c: Cell, r: number) => {
      const g = c.game, how = g && g.ga !== null ? [g.pens ? 'rl' : g.extra ? 'ja' : '', g.sim ? 'sim' : ''].filter(Boolean).join(' ') : '';
      return h('li', { class: `${c.mine ? (c.mine === 'next' ? 'now' : c.mine) : ''}${c.mine && g && g.ga !== null && winnerOf(g) !== 0 ? ' out' : ''}${r === 0 ? ' first' : ''}` },
        h('div', { class: 'tie', 'aria-current': c.mine === 'next' ? 'step' : false }, side(c, 'a'), side(c, 'b'), how !== '' && h('i', {}, how)));
    };
    const groups = s.groups.map((ids, g) => h('div', { class: `group${ids.includes(0) ? ' own' : ''}` },
      h('table', {}, h('caption', {}, `Lohko ${'ABCD'[g]}`), h('tbody', {}, ...table(s, g).map((q, i) => h('tr', { class: `${q.team === 0 ? 'mine' : ''}${i === f.knockout / f.groups - 1 ? ' cut' : ''}` },
        h('td', {}, `${i + 1}.`), h('td', {}, teamName(s, q.team)), h('td', {}, `${q.gf}-${q.ga}`), h('td', { title: 'Pisteet' }, String(q.points)))))),
      ids.includes(0) && h('ol', {}, ...s.rounds.filter((r) => !r.knockout).map((r) => {
        const q = r.games.find((x) => x.a === 0 || x.b === 0)!, now = q === myGame(s), home = q.a === 0;
        return h('li', { class: now ? 'now' : q.ga === null ? '' : 'played', 'aria-current': now ? 'step' : false }, h('span', {}, `${home ? 'K' : 'V'} ${teamName(s, opponentOf(q))}`), h('b', {}, now ? 'Seuraava' : q.ga === null ? '' : `${home ? q.ga : q.gb}-${home ? q.gb : q.ga}`));
      }))));
    const champ = s.winner !== null;
    return h('div', { class: 'bracket', role: 'group', 'aria-label': 'Turnauskaavio' },
      groups.length > 0 && h('section', { class: 'groups' }, h('h3', {}, 'Lohkot'), h('div', {}, ...groups)),
      ...tree.map((r, i) => h('section', {}, h('h3', {}, r.name), h('ol', {}, ...r.cells.map((c) => cell(c, i))))),
      h('section', { class: 'cup' }, h('h3', {}, 'Mestari'), h('div', { class: s.winner === 0 ? 'mine' : '' }, trophy(f.id, 3), h('small', {}, TROPHIES[f.id].name), h('b', {}, champ ? teamName(s, s.winner!) : '?'))));
  }
  function tableView(s: Season, g: number) {
    const game = myGame(s), foe = game && opponentOf(game); // seuraava vastustaja merkitään taulukkoon
    const f = formatOf(s), through = f.knockout ? f.knockout / f.groups : 0;
    return h('table', {}, h('caption', {}, s.groups.length > 1 ? `Lohko ${'ABCD'[g]}` : 'Sarjataulukko'),
      h('thead', {}, h('tr', {}, ...['', 'Joukkue', 'O', 'V', 'T', 'H', 'Maalit', 'P'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...table(s, g).map((r, i) => h('tr', { class: `${r.team === 0 ? 'mine' : ''}${r.team === foe ? 'foe' : ''}${through && i === through - 1 ? ' cut' : ''}`, title: r.team === foe ? 'Seuraava vastustaja' : false },
        ...[`${i + 1}.`, teamName(s, r.team), r.played, r.won, r.drawn, r.lost, `${r.gf}-${r.ga}`, r.points].map((v) => h('td', {}, String(v)))))));
  }
  function roundView(s: Season, i: number) {
    const r = s.rounds[i];
    return h('table', { class: 'games' }, h('caption', {}, r.name), h('tbody', {}, ...r.games.map((f) => h('tr', { class: f === myGame(s) ? 'mine now' : f.a === 0 || f.b === 0 ? 'mine' : '', 'aria-current': f === myGame(s) ? 'step' : false },
      h('td', {}, `${teamName(s, f.a)} - ${teamName(s, f.b)}`), h('td', {}, f.ga === null ? (f === myGame(s) ? 'Seuraava' : '') : `${f.ga}-${f.gb}${f.pens ? ' rl' : f.extra ? ' ja' : ''}${f.sim ? ' sim' : ''}`)))));
  }

  /** Pelaajakortti: numero paidan väreissä, nimi, paikka ja tilastot. Oman joukkueen korteissa nimeä ja numeroa voi muokata. */
  function cardList(cards: Card[], kit: Kit, edit: boolean) {
    const numbers: HTMLInputElement[] = [];
    return h('div', { class: 'roster', style: `--shirt:${hex(kit.jersey)};--ink:${hex(inkOn(kit.jersey))}` }, ...cards.map((c, i) => {
      const no = edit ? h('input', { type: 'text', class: 'no', inputmode: 'numeric', maxlength: 2, value: c.number, 'aria-label': `${c.name}, numero`, onchange: () => {
        setNumber(cards, i, Number(numbers[i].value)); cards.forEach((q, k) => { numbers[k].value = String(q.number); }); commit(); // varattu numero vaihtaa paikkaa
      } }) as HTMLInputElement : h('div', { class: 'no' }, String(c.number));
      if (edit) numbers.push(no as HTMLInputElement);
      const place = `${PLACES[i]}${i === KEEPER_CARD ? '' : i < KEEPER_CARD ? ', 1. kenttä' : ', 2. kenttä'}`;
      return h('div', { class: 'card' }, no, h('div', {}, edit ? h('input', { type: 'text', class: 'name', maxlength: 22, value: c.name, 'aria-label': `Pelaajan ${c.number} nimi`,
        onchange: (e: Event) => { const t = e.target as HTMLInputElement; c.name = cleanPlayer(t.value, c.name); t.value = c.name; commit(); } }) : h('b', {}, c.name), h('small', {}, place)),
        h('dl', {}, ...([['Ott', c.games, 'Ottelut'], ['M', c.goals, 'Maalit'], ['S', c.assists, 'Syötöt'], ['L', c.shots, 'Laukaukset kohti maalia'], ['J', c.penalties, 'Jäähyt']] as const)
          .map(([t, v, title]) => h('div', { title }, h('dt', {}, t), h('dd', {}, String(v))))));
    }));
  }
  const legend = 'Ott = ottelut, M = maalit, S = syötöt, L = laukaukset kohti maalia, J = jäähyt.';
  function clubsView(): Child[] {
    return [
      h('h2', {}, 'Joukkueet ja pelaajat'),
      h('label', { class: 'row' }, h('span', {}, 'Joukkue'), h('select', { onchange: (e: Event) => { club = Number((e.target as HTMLSelectElement).value); render(true); } },
        ...RIVALS.map((r, i) => h('option', { value: i, selected: club === i }, `${r.name} ${stars(r.rating)}`)))),
      h('p', {}, `${legend} Vastustajien tilastot kertyvät otteluista sinua vastaan.`),
      h('p', {}, `Kotihallin lattia: ${FLOORS[RIVALS[club].floor].name.toLowerCase()}.`),
      cardList(store.rivals[club], RIVALS[club].kit, false),
      h('div', { class: 'foot' }, back()),
    ];
  }
  /** Ensimmäinen käynnistys: joukkueen nimi, peliasu ja arvotut pelaajat. Tallentuu vasta aloitusnapista. */
  let draft: { name: string; look: number; names: string[] } | null = null;
  function welcomeView(): Child[] {
    const d = (draft ??= { name: '', look: 0, names: drawNames() }), numbers = defaultRoster(-1).map((c) => c.number);
    const views = STARTERS.map((s) => h('canvas', { width: 100, height: 70, 'aria-hidden': 'true' }) as HTMLCanvasElement);
    queueMicrotask(() => {
      STARTERS.forEach((s, i) => {
        const c = views[i].getContext('2d')!; setKit('home', s.kit);
        ([[4, 'idle', 0], [2, 'run', 2]] as const).forEach(([dir, pose, frame], k) => c.drawImage(playerSprite({ team: 'home', hand: 1, number: 10, pose, dir, frame }), 28 + k * 46 - ANCHOR.x, 58 - ANCHOR.y));
      });
      setKit('home', store.kit); // taustalla pelaava joukkue säilyy ennallaan
    });
    const done = () => {
      store.name = cleanName(d.name); Object.assign(store.kit, STARTERS[d.look].kit); d.names.forEach((n, i) => { store.roster[i].name = n; });
      store.setup = true; draft = null; commit(); go('main');
    };
    return [
      h('h2', {}, 'Tervetuloa! Perusta oma joukkue'),
      h('form', { class: 'row', onsubmit: (e: Event) => { e.preventDefault(); done(); } }, h('label', { for: 'club' }, 'Joukkueen nimi'), h('input', { type: 'text', id: 'club', maxlength: 20, value: d.name, placeholder: 'Oma joukkue', autocomplete: 'off',
        oninput: (e: Event) => { d.name = (e.target as HTMLInputElement).value; } })),
      h('div', { class: 'looks', role: 'group', 'aria-label': 'Peliasu' }, ...STARTERS.map((s, i) => h('button', { type: 'button', 'aria-pressed': d.look === i ? 'true' : 'false', onclick: () => { d.look = i; render(true); } }, views[i], s.name))),
      h('p', {}, 'Asun värit ja kuviot voit myöhemmin muokata täysin mieleisiksesi: Oma joukkue, Peliasu.'),
      h('div', { class: 'names' }, ...d.names.map((n, i) => h('span', {}, h('b', {}, String(numbers[i])), ` ${n}${i === KEEPER_CARD ? ' (mv)' : ''}`))),
      h('p', {}, 'Pelaajat arvottiin sinulle. Nimiä ja numeroita voit muokata kohdassa Oma joukkue, Pelaajat.'),
      !stored && h('p', { class: 'warn' }, 'Selain ei salli tallennusta: valinnat unohtuvat, kun suljet sivun.'),
      h('div', { class: 'foot' }, button('Arvo uudet pelaajat', () => { d.names = drawNames(); render(true); }), button('Valmis', done, 'done')),
    ];
  }
  function teamView(): Child[] {
    const kit = store.kit, canvas = h('canvas', { class: 'kit', width: 272, height: 74, role: 'img', 'aria-label': 'Asun esikatselu' }) as HTMLCanvasElement;
    const paint = () => {
      const c = canvas.getContext('2d')!; c.clearRect(0, 0, canvas.width, canvas.height);
      const poses = [[4, 'idle', 0], [12, 'idle', 0], [2, 'run', 2], [15, 'sprint', 6]] as const;
      poses.forEach(([dir, pose, frame], i) => c.drawImage(playerSprite({ team: 'home', hand: 1, number: 10, pose, dir, frame }), 34 + i * 66 - ANCHOR.x, 60 - ANCHOR.y));
    };
    const change = () => {
      commit(); paint();
    };
    const part = (name: string, key: 'jersey' | 'second' | 'sleeves' | 'shorts' | 'socks') => {
      const input = h('input', { type: 'color', value: hex(kit[key]), 'aria-label': `${name}, oma väri`, oninput: (e: Event) => { kit[key] = parseInt((e.target as HTMLInputElement).value.slice(1), 16); mark(); change(); } }) as HTMLInputElement;
      const dots = SWATCHES.map((c) => h('button', { type: 'button', class: 'dot', style: `background:${hex(c)}`, 'aria-label': `${name} ${hex(c)}`, onclick: () => { kit[key] = c; input.value = hex(c); mark(); change(); } }));
      const mark = () => dots.forEach((d, i) => d.setAttribute('aria-pressed', SWATCHES[i] === kit[key] ? 'true' : 'false'));
      mark();
      return h('div', { class: 'row' }, h('span', {}, name), h('div', { class: 'opts' }, ...dots, input));
    };
    const use = (k: Kit) => { Object.assign(kit, k); };
    const players = tab === 'players';
    if (!players) queueMicrotask(paint);
    return [
      h('h2', {}, 'Oma joukkue'),
      h('label', { class: 'row' }, h('span', {}, 'Nimi'), h('input', { type: 'text', maxlength: 20, value: store.name, onchange: (e: Event) => { const t = e.target as HTMLInputElement; store.name = cleanName(t.value); t.value = store.name; commit(); } })),
      floorRow(),
      choice('Muokkaa', [{ value: 'players' as const, name: 'Pelaajat' }, { value: 'kit' as const, name: 'Peliasu' }], tab, (v) => { tab = v; confirm = false; }),
      ...(players ? [] : [canvas,
      h('div', { class: 'row' }, h('span', {}, 'Valmiit asut'), h('div', { class: 'opts' }, ...PRESETS.map((p) => button(p.name, () => { use(p.kit); commit(); render(true); })))),
      choice('Kuvio', PATTERNS.map((p) => ({ value: p.id, name: p.name })), kit.pattern, (v) => { kit.pattern = v; }),
      hasWidth(kit.pattern) && choice('Raidat', [{ value: false, name: 'Kapeat' }, { value: true, name: 'Leveät' }], kit.wide, (v) => { kit.wide = v; }),
      part('Paita', 'jersey'), part(kit.pattern === 'plain' ? 'Hihansuut' : 'Kuvion väri', 'second'), part('Hihat', 'sleeves'), part('Housut', 'shorts'), part('Sukat', 'socks')]),
      players && h('p', {}, `Nimeä ja numeroa voi muokata. ${legend}`),
      players && cardList(store.roster, kit, true),
      h('div', { class: 'foot' }, back(),
        players && button('Arvo uudet nimet', () => { drawNames().forEach((n, i) => { store.roster[i].name = n; }); commit(); render(true); }),
        players && button(confirm ? 'Vahvista: tilastot nollataan' : 'Nollaa tilastot', () => { if (confirm) { clearStats(store.roster); commit(); } confirm = !confirm; render(true); }, confirm ? 'danger' : '')),
    ];
  }

  // ---------- Piirto ja ohjaus ----------
  const items = () => Array.from(root.querySelectorAll<HTMLElement>('button:enabled,select,input'));
  function render(keep: boolean) {
    const at = keep ? items().indexOf(document.activeElement as HTMLElement) : -1, top = keep ? root.scrollTop : 0;
    root.replaceChildren(h('div', { class: `panel ${screen}` }, ...views[screen]()));
    root.scrollTop = top;
    const tree = root.querySelector('.bracket'), now = tree?.querySelector('[aria-current]'); // kapealla ruudulla oma ottelu näkyviin
    if (tree && now) tree.scrollLeft += now.getBoundingClientRect().right - tree.getBoundingClientRect().right + 24;
    (at >= 0 ? items()[at] : root.querySelector<HTMLElement>('.cuptop ~ .foot .go') ?? root.querySelector<HTMLElement>('.tabs [aria-pressed=true]') ?? root.querySelector<HTMLElement>('.go:enabled') ?? items()[0])?.focus({ preventScroll: true });
  }
  addEventListener('keydown', (e) => {
    if (root.hidden) return;
    if (waiting) {
      // Seuraava näppäin tulee toiminnolle, Esc peruu
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') waiting = null;
      else if (bind(store.keys, waiting, e.code)) { waiting = null; commit(); }
      render(true);
      return;
    }
    if (asking && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); asking = null; render(true); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text';
    if (screen === 'pause' && !e.repeat && (e.code === 'Escape' || e.code === store.keys.pause)) { e.preventDefault(); e.stopImmediatePropagation(); resume(); return; }
    if (e.key === 'Escape' && screen !== home && !typing) { e.preventDefault(); e.stopImmediatePropagation(); go(home); return; }
    const el = document.activeElement as HTMLElement, text = el instanceof HTMLInputElement || el instanceof HTMLSelectElement;
    const by = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!by || (text && !(el instanceof HTMLInputElement && e.key.match(/Up|Down/)))) return;
    e.preventDefault();
    move(e.key, by);
  });
  /** Kohdistus seuraavaan nappiin tai riviin. */
  function move(key: string, by: number) {
    const list = items();
    let i = list.indexOf(document.activeElement as HTMLElement);
    if (i < 0 && by < 0) i = 0;
    const row = (n: number) => list[n]?.closest('.opts,.tabs') ?? list[n];
    // Kaavio ja taulukot ovat nappien alla: viimeiseltä nappiriviltä alas vierittää sen näkyviin ja ylös palaa takaisin
    if (root.querySelector('.cuptop') && list[i]?.closest('.foot,.tabs') && (key === 'ArrowDown' ? row(i) === row(list.length - 1) && root.scrollTop + root.clientHeight < root.scrollHeight - 2 : key === 'ArrowUp' && root.scrollTop > 0)) { root.scrollTop += by * 150; return; }
    if (key === 'ArrowDown' || key === 'ArrowUp') { const from = row(i); do i += by; while (list[i] && row(i) === from); } // seuraava rivi
    else i += by;
    list[(i + list.length) % list.length]?.focus();
  }

  root.addEventListener('pointerdown', () => { if (waiting) { waiting = null; render(true); } });
  return {
    open(next: Screen = 'main') { home = 'main'; root.hidden = false; document.body.classList.add('menu'); document.body.classList.remove('pausing'); go(next); },
    /** Piirrä valikko uudelleen, jos asetus muuttui muualta. */
    refresh() { if (screen === 'settings' && !root.hidden) render(true); },
    /** Kaksinpelin valinta. text = miksi edellinen yritys ei onnistunut. */
    friend(text: string) { trouble = text; where = 'net'; go('duel'); },
    /** Avauskysymys: koko näyttö vai ikkuna. */
    askFull(then: (on: boolean) => void) { answer = then; go('start'); },
    /** Läpinäkyvä valikko pelin päälle: tauko tai erätauko. */
    pause(head: string, text = '', end = 'Lopeta ottelu') { home = 'pause'; title = head; detail = text; leave = end; root.hidden = false; document.body.classList.remove('menu'); document.body.classList.add('pausing'); go('pause'); },
    /** Kaksinpelin aula tai sen uusi tilanne. Asetuksissa käyvä pelaaja jää sinne. */
    lobby(l: Lobby, own = '') {
      code = own;
      const fresh = root.hidden || home !== 'lobby', came = !lobby?.foe && l.foe; lobby = l; home = 'lobby'; root.hidden = false; document.body.classList.add('menu'); document.body.classList.remove('pausing');
      if (fresh) go('lobby'); else if (screen === 'lobby') render(!came);
    },
    /** Ohjaimen askel valikossa: suunta, valinta tai paluu. */
    padMove(dir: 'up' | 'down' | 'left' | 'right') {
      if (waiting || asking) return;
      const el = document.activeElement, by = dir === 'up' || dir === 'left' ? -1 : 1;
      if (el instanceof HTMLSelectElement && by && (dir === 'left' || dir === 'right')) {
        const n = Math.max(0, Math.min(el.options.length - 1, el.selectedIndex + by));
        if (n !== el.selectedIndex) { el.selectedIndex = n; el.dispatchEvent(new Event('change', { bubbles: true })); }
        return;
      }
      move({ up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[dir], by);
    },
    padOk() {
      if (waiting || asking) return;
      const el = document.activeElement as HTMLElement, list = items();
      if (!list.includes(el)) list[0]?.focus(); else if (el instanceof HTMLButtonElement) el.click();
    },
    padBack() {
      if (asking) return;
      if (waiting) { waiting = null; render(true); } else if (screen === 'pause') resume(); else if (screen !== home) go(home);
    },
    /** Joka ruudunpäivityksellä: ohjaimen löytyminen, painetut napit ja asetuksen eteneminen. */
    padLive(p: Raw | null) {
      if (root.hidden) return;
      if (screen === 'duel' && where === 'local') {
        const found = pads(), list = found.map((q) => `${q.index}${q.id}`).join();
        if (list !== padList) { padList = list; render(true); }
        for (const q of found) root.querySelectorAll(`[data-device="${q.index}"]`).forEach((b) => b.classList.toggle('lit', q.buttons.some((k) => k.pressed)));
        return;
      }
      if (screen !== 'pad') return;
      if ((p?.id ?? '') !== padWas) { padWas = p?.id ?? ''; asking = null; render(true); }
      if (!p) return;
      if (asking) { const got = asking.cap.next(p); if (got) { answerPad(p, got); return; } }
      const now = pressedNow(p), s = padSetup(store, p), line = root.querySelector('.live'), text = now.length ? `Painettuna: ${now.map((k) => bindName(p, k)).join(', ')}` : 'Paina nappeja: ne syttyvät alla.';
      if (line && line.textContent !== text) line.textContent = text;
      root.querySelectorAll<HTMLElement>('[data-pad]').forEach((b) => b.classList.toggle('lit', s.binds[b.dataset.pad as PadAction].some((k) => now.includes(k))));
    },
    get isAsking() { return asking !== null; },
    close() { root.hidden = true; waiting = null; asking = null; document.body.classList.remove('menu', 'pausing'); },
    get isOpen() { return !root.hidden; },
  };
}
