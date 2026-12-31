// Aloitusnäkymä ja valikot. Tietää valinnoista ja turnauksista, itse ottelun käynnistää main.ts.
import { BOARDS, FLOORS } from './config.ts';
import { ANCHOR, playerSprite, setKit } from './playerSprites.ts';
import { LEVELS, type Level } from './sim.ts';
import { bracket, movesOf, verdict, whistleOf, winnerOf, FOE_STARS, FORMATS, createCup, createSeason, formatOf, myGame, opponentOf, scorers, simulateMine, swapScorers, table, type Fixture, type Kind, type Season, type Cell, roundName } from './season.ts';
import { ACTIONS, DEFAULT_KEYS, bind, helpLines, keyName, type Action } from './keys.ts';
import { Capture, DEADS, PAD_KINDS, kindName, padKind, bindName, bindPad, defaultSetup, padActions, padKey, pressedNow, type Layout, type PadKind, type PadAction, type Raw } from './pad.ts';
import { pickSeat, seatsFor, type Device, type Seats } from './seats.ts';
import { KEEPER_SKILLS, SKILLS, playerStars, skillText, starText, teamStars } from './skills.ts';
import { KEEPER_CARD, PLACES, cleanPlayer, clearStats, drawPeople, drawTeam, setNumber, swapCards, type Card } from './players.ts';
import { P2P, cleanCode } from './p2p.ts';
import { HAIRS, SKINS, hairOf, lookOf, skinOf } from './people.ts';
import { drawTeamName, isDrawn, isUgly } from './names.ts';
import { SHOWN } from './view.ts';
import { CAREER, careerMoves, nextSeason, squadLevel, startCareer, syncCareer } from './career.ts';
import { LANGS, count, dec, lang, low, named, setLang, tx, type Lang } from './lang.ts';
import { ratedSkills, fielded, gained, type Squad } from './growth.ts';
import { TROPHIES, trophySprite } from './trophy.ts';
import { CORNERS, DRILLS, TOTALS } from './drill.ts';
import { ROAM } from './roam.ts';
import { LEAGUE } from './extras.ts';
import { GROUPS, MIX, defaultMix, type GroupId } from './clips.ts';
import { setSingleLevel, callsFor, callsLocked, seasonCalls, type Calls, CUPS, allCups, pickCup, dropCup, FOULS, PENALTIES, VOLUMES, ADS, LEVEL_IDS, SPEED_IDS, SLOW, TIMES, VENUES, cleanName, defaultTimes, type Mode, type Store, type Strict } from './store.ts';
import { ATTACKS, ATTACK_IDS, DEFENCES, DEFENCE_IDS, PICKS, planName, planOf, tacticName } from './plans.ts';
import type { Plan } from './plans.ts';
import { PlanDemo } from './planDemo.ts';
import { POWER_NAMES, powerKind } from './special.ts';
import type { Lobby, Options } from './room.ts';
import { DIVISIONS, PATTERNS, PRESETS, RIVALS, drawLooks, clubsIn, SWATCHES, hasWidth, hex, inkOn, type Kit } from './teams.ts';

export type PadInfo = Raw & { index: number };
export type Launch = { kind: 'single' } | { kind: 'local'; seats: Seats; rival: number } | { kind: 'drill' } | { kind: 'duel'; via: 'lan' | 'host' } | { kind: 'duel'; via: 'join'; code: string } | { kind: Mode; party?: true }; // party = pokaalijuhlat ilman ottelua
type Deps = { hearGroup: (id: GroupId) => void; store: Store; save: () => boolean; apply: () => void; play: (launch: Launch) => void; resume: () => void; shownNow: () => number; pad: () => Raw | null; pads: () => PadInfo[]; online: () => boolean; duo: () => boolean; single: () => boolean; season: () => Season | null; quit: () => void; lan: boolean; lobbySend: (m: { t: 'set'; options: Partial<Options> } | { t: 'ok'; on: boolean } | { t: 'plan'; plan: Plan | null }) => void };
type Screen = 'main' | 'single' | 'drill' | 'cups' | 'cup' | 'league' | 'career' | 'team' | 'clubs' | 'settings' | 'keys' | 'pad' | 'pause' | 'lobby' | 'start' | 'duel' | 'welcome' | 'tactics';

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
const CAREER_NAME = 'Ura: Pohjalta huipulle';
/** Uuden turnauksen, sarjan ja uran aloitussivulla: missä tallennus on ja milloin se katoaa. */
const saveNote = (what: string) => h('p', { class: 'note' }, h('b', {}, tx('Tallennus: ')), tx`${what} tallentuu itsestään vain tämän selaimen muistiin. Se katoaa, jos poistat selaimen evästeet ja sivustotiedot, esimerkiksi selaushistorian tyhjennyksen yhteydessä, tai pelaat yksityisessä ikkunassa.`);
const SHOTS = [{ value: true, name: 'Nopeat' }, { value: false, name: 'Hitaat' }];
const LEVEL_INFO: Record<Level, string> = {
  easy: 'Rauhallinen vauhti. Vastustaja karvaa omalla neljännekselläsi vasta hetken päästä ja taklaa harvoin. Omat pelaajat eivät väsy, ja ketjut vaihtuvat pelikatkoilla.',
  normal: 'Hieman hitaampi peli ja tasainen vastus. Omat pelaajat väsyvät hitaasti.',
  hard: 'Täysi vauhti ja täysi vastus.',
  extreme: 'Vaikean vauhti, mutta kaikki on kovempaa: tarkat tuomarit, nopea väsyminen, paremmat maalivahdit ja vastustaja, joka karvaa tappiolla joukolla.',
};

/** Ohjaimen napit: omat tai mallin mukaiset oletukset. */
export const padSetup = (store: Store, p: Raw) => store.pads[p.id] ?? defaultSetup(p);

/** Liput 24 x 16. Saksan kohdalla on Sveitsin lippu, koska saksankielinen salibandy on siellä suurinta. */
const flag = (inside: string) => `<svg viewBox="0 0 24 16">${inside}</svg>`, box = (color: string, x = 0, y = 0, w = 24, h = 16) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}"/>`;
const FLAGS: Record<Lang, string> = {
  fi: flag(box('#fff') + box('#002f6c', 6.5, 0, 4.4) + box('#002f6c', 0, 5.8, 24, 4.4)),
  sv: flag(box('#006aa7') + box('#fecc02', 7.5, 0, 3) + box('#fecc02', 0, 6.5, 24, 3)),
  cs: flag(box('#fff', 0, 0, 24, 8) + box('#d7141a', 0, 8, 24, 8) + '<path d="M0 0l12 8-12 8z" fill="#11457e"/>'),
  ch: flag(box('#da291c') + box('#fff', 10.4, 3, 3.2, 10) + box('#fff', 7, 6.4, 10, 3.2)),
  de: flag(box('#000') + box('#d00', 0, 5.33, 24, 5.34) + box('#ffce00', 0, 10.67, 24, 5.33)),
  fr: flag(box('#fff') + box('#0055a4', 0, 0, 8) + box('#ef4135', 16, 0, 8)),
  en: flag(box('#012169') + '<path d="M0 0l24 16M24 0L0 16" stroke="#fff" stroke-width="3.2"/><path d="M0 0l24 16M24 0L0 16" stroke="#c8102e" stroke-width="1.2"/><path d="M12 0v16M0 8h24" stroke="#fff" stroke-width="5.4"/><path d="M12 0v16M0 8h24" stroke="#c8102e" stroke-width="3"/>'),
};

export function createMenu({ hearGroup, store, save, apply, play, resume, shownNow, pad, pads, online, duo, single, season, quit, lan, lobbySend }: Deps) {
  const root = document.querySelector<HTMLElement>('#menu')!;
  let screen: Screen = 'main', picking = false, confirm = false, club = 0, tab: 'players' | 'kit' = 'players', chosen: Record<Kind, string> = { cup: 'cup8', league: 'liiga' };
  let from: Screen = 'single', mate = false, mid = false, plans = false; // mid = uuden turnauksen valinta jäi kesken; mate = taktiikkanäkymä on kaksinpelin pelaajan 2; mistä taktiikkanäkymään tultiin, voiko taktiikkaa vaihtaa tällä tauolla
  let sure = false, news = '', board: 'games' | 'points' | 'team' = 'games', mineOnly = false, league: 'state' | 'mine' | 'games' | 'team' | 'others' | 'past' = 'state'; // simuloinnin vahvistus ja tulos, turnauksen näkymä, pörssin rajaus, sarjan näkymä
  let stored = true, home: 'main' | 'pause' | 'lobby' = 'main', lobby: Lobby | null = null, title = '', detail = '', leave = '';
  let code = '', typed = recall(), trouble = ''; // kaksinpelin koodi: oma ja kaverilta saatu
  let where: 'local' | 'net' | 'lan' = 'local', seats: Seats | null = null, padList = ''; // kaksinpelin välilehti, itse valitut ohjaimet ja viimeksi nähdyt peliohjaimet
  let part: 'match' | 'view' | 'sound' = 'match'; // asetusten välilehti
  let asked = false; // avauskysymys näytettiin, joten liput olivat jo siinä
  let answer: (on: boolean) => void = () => {};
  let waiting: Action | null = null; // toiminto, jolle odotetaan uutta näppäintä
  let asking: { list: PadAction[]; at: number; used: string[]; cap: Capture; note: string } | null = null, padWas = ''; // ohjaimen nappien asetus kesken
  const commit = () => { stored = save(); apply(); };

  function go(next: Screen) {
    screen = next === 'main' && !store.setup ? 'welcome' : next; // ensimmäisellä kerralla tehdään ensin oma joukkue
    picking = false; confirm = false; moving = -1;  refused = false; sure = false; news = ''; league = 'state'; waiting = null; asking = null; render(false); }
  /** Mihin Takaisin, Esc ja ohjaimen paluunappi vievät. */
  function target(): Screen {
    if (screen === 'tactics') return from;
    if (picking && screen === 'league' && store.seasons.league) return 'league';
    return screen === 'cup' && allCups(store).length ? 'cups' : home;
  }
  function goBack() { if (screen === 'tactics') leaveTactics(); else go(target()); }
  const button = (text: string, onclick: () => void, cls = '') => h('button', { onclick, class: cls, type: 'button' }, text);
  /** Rivi vaihtoehtoja, joista yksi on valittuna. */
  function choice<T>(label: string, options: { value: T; name: string }[], value: T, set: (v: T) => void, locked = false) {
    return h('div', { class: 'row', role: 'group', 'aria-label': label }, h('span', {}, label),
      h('div', { class: 'opts' }, ...options.map((o) => h('button', { type: 'button', disabled: locked, 'aria-pressed': o.value === value ? 'true' : 'false',
        onclick: () => { set(o.value); commit(); render(true); } }, o.name))));
  }
  const levelRow = () => choice(tx('Vaikeustaso'), LEVEL_IDS.map((l) => ({ value: l, name: tx(LEVELS[l].name) })), store.level, (v) => { store.level = v; });
  const minutesRow = () => choice(tx('Erän pituus'), MINUTES, store.minutes, (v) => { store.minutes = v; });
  const slowRow = () => choice(tx('Maalin hidastus'), SLOW.map((v) => ({ value: v, name: v ? `${v} %` : tx('Pois') })), store.slow, (v) => { store.slow = v; });
  const MINUTES = [1, 2, 3].map((m) => ({ value: m, name: `${m} min` }));
  const EXTRA = [{ value: true, name: 'Jatkoaika ja rankkarit' }, { value: false, name: 'Jää tasan' }], EXTRA_INFO = 'Jatkoaika on 1 minuutti ja ensimmäinen maali voittaa. Jos ottelu on yhä tasan, ratkaisevat rangaistuslaukaukset: paras viidestä, sitten pari kerrallaan.';
  /** Turnauksen tai sarjan pokaalin kuva. */
  const trophy = (id: string, size = 3) => { const p = trophySprite(id), c = h('canvas', { width: p.width, height: p.height, class: 'trophy', style: `width:${p.width * size}px`, 'aria-hidden': 'true' }) as HTMLCanvasElement; c.getContext('2d')!.drawImage(p, 0, 0); return c; };
  /** two = kaksinpelin omat valinnat. */
  const duoRows = () => [choice(tx('Rikkeet'), named(FOULS), store.duoFoul, (v) => { store.duoFoul = v; }), choice(tx('Jäähyt'), named(PENALTIES), store.duoStrict, (v) => { store.duoStrict = v; }), h('p', {}, strictInfo(store.duoFoul))];
  /** Rikkeet ja jäähyt tietokonetta vastaan. Äärimmäisellä tasolla ne on lukittu. */
  const callRows = (o: Calls, level: Level) => { const c = callsFor(level, o), locked = callsLocked(level); return [choice(tx('Rikkeet'), named(FOULS), c.foul, (v) => { o.foul = v; }, locked), choice(tx('Jäähyt'), named(PENALTIES), c.strict, (v) => { o.strict = v; }, locked), h('p', {}, locked ? tx('Äärimmäisellä tasolla rikkeitä ja jäähyjä vihelletään aina paljon.') : strictInfo(c.foul))]; };
  /** Kesken olevan ottelun linja taukovalikossa. */
  const nowRows = (): Child[] => { const s = season(); return duo() ? duoRows() : single() ? callRows(store.single, store.single.level) : !s ? callRows(store, store.level) : s.calls ? callRows(s.calls, s.level) : [h('p', {}, whistleText(formatOf(s)))]; };
  const strictInfo = (foul: Strict) => (foul === 'off' ? tx('Rikkeitä ei vihelletä, joten jäähyjäkään ei tule.') : tx('Rikkeet: kuinka herkästi tuomari viheltää. Jäähyt: kuinka herkästi rikkeestä joutuu jäähylle.'));
  /** Välilehdet näkymän yläreunassa. */
  function tabs<T>(label: string, options: { value: T; name: string }[], value: T, set: (v: T) => void) {
    return h('div', { class: 'tabs', role: 'group', 'aria-label': label }, ...options.map((o) => h('button', { type: 'button', 'aria-pressed': o.value === value ? 'true' : 'false', onclick: () => { set(o.value); } }, o.name)));
  }
  /** Manuaalivaihdon napit: näppäimistö ja liitetty ohjain. */
  const manual = () => { const p = pad(); return tx`Manuaalivaihto (${keyName(store.keys.change)}${p ? tx`, ohjaimella ${padKey(p, padSetup(store, p), 'change')}` : ''}) toimii aina, myös automaattisten vaihtojen aikana. Sillä saat väsyneen pois ennen kuin hän hidastuu.`; };
  const controls = () => [button(tx('Näppäinasetukset'), () => go('keys')), button(tx('Ohjainasetukset'), () => go('pad'))];
  const shownRow = () => choice(tx('Kentästä näkyy'), SHOWN.map((v) => ({ value: v, name: v === 0 ? tx('Automaattinen') : v === 100 ? tx('Koko kenttä') : `${v} %` })), store.shown, (v) => { store.shown = v; });
  const floorRow = () => choice(tx('Kotihallin lattia'), FLOORS.map((f, i) => ({ value: i, name: tx(f.name) })), store.floor, (v) => { store.floor = v; });
  const yesNo = [{ value: true, name: 'Päällä' }, { value: false, name: 'Pois' }];
  /** Pelin nimi: pisin sana mahtuu aina valikon leveyteen. */
  const logo = () => { const name = tx('SÄBÄMESTARI'), n = Math.max(...name.split(/[ -]/).map((q) => q.length + 1)); return h('h1', { style: `font-size:min(44px,calc((min(360px,100vw - 48px) - 50px)/${(n * 0.66).toFixed(1)}))` }, name); };
  /** Kielivalinta lippuina. names = kielen nimi lipun vieressä. */
  const flags = (names = false) => h('div', { class: `flags${names ? ' opts' : ''}`, role: 'group', 'aria-label': tx('Kieli') }, ...LANGS.map((l) => {
    const flag = h('i', { 'aria-hidden': 'true' }); flag.innerHTML = FLAGS[l.id];
    return h('button', { type: 'button', lang: l.tag, title: l.name, 'aria-label': l.name, 'aria-pressed': lang() === l.id ? 'true' : 'false', onclick: () => {
      store.lang = l.id; setLang(l.id); if (draft && isDrawn(draft.name)) draft.name = drawTeamName(); if (draft) { Object.assign(draft, drawMen()); moving = -1; } commit(); render(true);
    } }, flag, names && l.name);
  }));
  const back = () => button(tx('Takaisin'), goBack, 'back');
  function stepper(label: string, value: number, text: string, min: number, max: number, step: number, set: (v: number) => void) {
    const by = (d: number) => () => { set(Math.max(min, Math.min(max, value + d))); commit(); render(true); };
    return h('div', { class: 'row', role: 'group', 'aria-label': label }, h('span', {}, label), h('div', { class: 'opts step' },
      h('button', { type: 'button', 'aria-label': tx`${label}: vähennä`, 'aria-disabled': value <= min, onclick: by(-step) }, '-'), h('output', {}, text),
      h('button', { type: 'button', 'aria-label': tx`${label}: lisää`, 'aria-disabled': value >= max, onclick: by(step) }, '+')));
  }

  /** Äänten kokonaisvoimakkuus ja jokainen ääniryhmä erikseen. */
  const soundRows = (): Child[] => [
    choice(tx('Kaikki äänet'), [0, ...VOLUMES].map((v) => ({ value: v, name: v ? `${v} %` : tx('Pois') })), store.muted ? 0 : store.volume, (v) => { store.muted = v === 0; if (v) store.volume = v; }),
    h('p', {}, tx('Säädä kunkin äänen voimakkuus tai laske se kokonaan pois. Kokeile soittaa näytteen, ja uusi painallus voi soittaa eri tilanteen.')),
    ...GROUPS.map((g) => {
      const row = stepper(tx(g.name), store.mix[g.id], store.mix[g.id] ? `${store.mix[g.id]} %` : tx('Pois'), 0, MIX.max, MIX.step, (v) => { store.mix[g.id] = v; });
      row.lastElementChild!.append(h('button', { type: 'button', class: 'try', 'aria-label': tx`${tx(g.name)}: kokeile`, disabled: store.muted || !store.mix[g.id], onclick: () => hearGroup(g.id) }, tx('Kokeile')));
      return row;
    }),
    h('div', { class: 'row' }, h('span', {}), h('div', { class: 'opts' }, button(tx('Palauta oletukset'), () => { store.mix = defaultMix(); commit(); render(true); }))),
  ];

  // ---------- Näkymät ----------
  const views: Record<Screen, () => Child[]> = {
    main: () => [
      logo(),
      !asked && flags(),
      h('div', { class: 'list' },
        button(tx('Yksittäinen ottelu'), () => go('single'), 'big play'),
        button(tx('Kaksinpeli'), () => { trouble = ''; go('duel'); }, 'big play'),
        button(allCups(store).some((c) => c.winner === null) ? tx('Jatka turnausta') : tx('Turnaus'), () => go(allCups(store).length ? 'cups' : 'cup'), 'big play'),
        LEAGUE && button(store.seasons.league && store.seasons.league.winner === null ? tx('Jatka sarjaa') : tx('Sarja'), () => go('league'), 'big play'),
        button(store.career ? tx('Jatka uraa') : tx(CAREER_NAME), () => go('career'), 'big play'),
        button(tx('Harjoittelu'), () => go('drill'), 'big play'),
        button(tx('Oma joukkue'), () => go('team')), button(tx('Joukkueet ja pelaajat'), () => go('clubs')), button(tx('Asetukset'), () => go('settings')), ...controls()),
      !stored && h('p', { class: 'warn' }, tx('Selain ei salli tallennusta: valinnat unohtuvat, kun suljet sivun.')),
    ],
    single: () => [
      h('h2', {}, tx('Yksittäinen ottelu')),
        h('div', { class: 'row' }, h('span', {}, tx('Vastustaja')), h('div', { class: 'opts pick' }, h('select', { 'aria-label': tx('Vastustaja'), onchange: (e: Event) => { store.rival = Number((e.target as HTMLSelectElement).value); commit(); } },
          h('option', { value: -1, selected: store.rival < 0 }, tx('Arvotaan ottelun alkaessa')),
          ...clubOptions(store.rival)),
          button(tx('Arvo vastustaja'), () => { const was = store.rival; do store.rival = Math.floor(Math.random() * RIVALS.length); while (store.rival === was); commit(); render(true); }))),
        choice(tx('Pelipaikka'), named(VENUES), store.venue, (v) => { store.venue = v; }),
        choice(tx('Vaikeustaso'), LEVEL_IDS.map((l) => ({ value: l, name: tx(LEVELS[l].name) })), store.single.level, (v) => setSingleLevel(store.single, v)), h('p', {}, tx(LEVEL_INFO[store.single.level])),
        choice(tx('Erän pituus'), MINUTES, store.single.minutes, (v) => { store.single.minutes = v; }), choice(tx('Tasapeli'), named(EXTRA), store.single.extra, (v) => { store.single.extra = v; }), store.single.extra && h('p', {}, tx(EXTRA_INFO)), ...callRows(store.single, store.single.level),
        ...tacticRow('single'),
      h('div', { class: 'foot' }, back(), button(tx('Aloita ottelu'), () => play({ kind: 'single' }), 'go')),
    ],
    drill: () => {
      const d = store.drill;
      return [
        h('h2', {}, tx('Harjoittelu')),
        h('div', { class: 'cards' }, ...DRILLS.map((k) => h('button', { type: 'button', 'aria-pressed': d.kind === k.kind ? 'true' : 'false',
          onclick: () => { d.kind = k.kind; commit(); render(true); } }, h('b', {}, tx(k.name)), h('small', {}, tx(k.info))))),
        d.kind === 'in' && choice(tx('Kulmapiste'), [{ value: 0, name: tx('Vuorotellen') }, ...CORNERS.map((c, i) => ({ value: i + 1, name: tx(c.name) }))], d.corner, (v) => { d.corner = v; }),
        d.kind === 'free' && choice(tx('Paikat'), [{ value: false, name: tx('Vakiojärjestys') }, { value: true, name: tx('Arvottu järjestys') }], d.mixed, (v) => { d.mixed = v; }),
        d.kind === 'roam' && choice(tx('Suunta vaihtuu'), ROAM.flips.map((n) => ({ value: n, name: n ? `${n} s` : tx('Ei') })), d.flip, (v) => { d.flip = v; }),
        d.kind === 'roam' && h('p', {}, d.flip ? tx`Suunta vaihtuu maalista, maalivahdin kiinniotosta ja viimeistään noin ${d.flip} sekunnin jälkeen.` : tx('Suunta vaihtuu vain maalista ja maalivahdin kiinniotosta.')),
        d.kind === 'roam' ? choice(tx('Omia pelaajia'), [1, 2, 3].map((n) => ({ value: n, name: String(n) })), d.men, (v) => { d.men = v; }) : choice(tx('Toistoja'), TOTALS.map((n) => ({ value: n, name: String(n) })), d.total, (v) => { d.total = v; }),
        levelRow(), h('p', {}, d.kind === 'roam' ? tx('Taso vaikuttaa maalivahteihin ja pelin nopeuteen. Harjoitus jatkuu, kunnes lopetat sen tauolta.') : tx(LEVEL_INFO[store.level])),
        h('div', { class: 'foot' }, back(), button(tx('Aloita harjoitus'), () => play({ kind: 'drill' }), 'go')),
      ];
    },
    cups: cupsView,
    cup: () => seasonView('cup'),
    league: () => seasonView('league'),
    career: () => (store.career ? seasonView('career') : careerStart()),
    team: teamView,
    lobby: lobbyView,
    duel: duelView,
    start: () => {
      const pick = (on: boolean) => () => { answer(on); go('main'); };
      return [logo(), flags(), h('p', { class: 'mid' }, tx('Pelataanko koko näytöllä?')),
        h('div', { class: 'list' }, button(tx('Koko näyttö'), pick(true), 'big go'), button(tx('Ikkunassa'), pick(false), 'big')),
        h('p', { class: 'mid' }, tx('Voit vaihtaa milloin tahansa oikean yläkulman napista.'))];
    },
    welcome: welcomeView,
    tactics: tacticsView,
    clubs: clubsView,
    pause: () => [
      h('h1', {}, title), detail !== '' && h('p', { class: 'mid' }, detail),
      h('div', { class: 'list' }, button(tx('Jatka peliä'), resume, 'big go'), plans && planButton('pause'), plans && duo() && planButton('pause', true), button(tx('Asetukset'), () => go('settings')), ...controls(), button(leave, quit, 'back')),
    ],
    settings: () => {
      const main = home === 'main';
      return [
        h('h2', {}, tx('Asetukset')), main && h('div', { class: 'row' }, h('span', {}, tx('Kieli')), flags(true)), tabs(tx('Asetukset'), [{ value: 'match' as const, name: tx('Ottelu') }, { value: 'view' as const, name: tx('Näkymä') }, { value: 'sound' as const, name: tx('Äänet') }], part, (v) => { part = v; render(true); }),
        ...(part === 'match' ? [
          ...(main ? [levelRow(), h('p', {}, tx(LEVEL_INFO[store.level])), minutesRow()] : []),
          ...(online() ? [] : main ? callRows(store, store.level) : nowRows()),
          choice(tx('Vedot'), named(SHOTS), store.fast, (v) => { store.fast = v; }),
          choice(tx('Vaihdot'), [{ value: true, name: tx('Automaattinen') }, { value: false, name: tx('Vain manuaalinen') }], store.autoLines, (v) => { store.autoLines = v; }),
          h('p', {}, manual()),
          ...(main ? [...TIMES.map((t) => stepper(tx(t.name), store.times[t.id], store.times[t.id] ? `${store.times[t.id]} s` : tx('Pois'), t.min, t.max, t.step, (v) => { store.times[t.id] = v; })),
            h('div', { class: 'row' }, h('span', {}), h('div', { class: 'opts' }, button(tx('Palauta oletusajat'), () => { store.times = defaultTimes(); commit(); render(true); })))] : []),
          h('p', {}, main ? tx`Vaikeustaso, erän pituus, rikkeet ja jäähyt koskevat ${LEAGUE ? tx('uusia turnauksia ja sarjoja sekä') : tx('uusia turnauksia ja')} harjoittelua. Yksittäisellä ottelulla on omat valintansa. Jäähy ja loppuaika ovat todellisia sekunteja. Kesken olevassa turnauksessa ja ${LEAGUE ? tx('sarjassa') : tx('uran kaudessa')} säilyvät niiden alussa valitut vaikeustaso, erän pituus, rikkeet ja jäähyt.`
            : online() ? tx('Rikkeiden ja jäähyjen herkkyyden valitsee ottelun luoja aulassa.') : duo() ? tx('Rikkeet ja jäähyt koskevat tässä vain kaksinpeliä.') : tx('Vaikeustason ja ajat voi vaihtaa vain päävalikossa.')),
        ] : part === 'sound' ? soundRows() : [
          shownRow(),
          h('p', {}, tx`Osuus kentän pituudesta. Tässä ikkunassa näkyy nyt noin ${shownNow()} %.${store.shown && shownNow() > store.shown + 3 ? tx(' Lähemmäs ei pääse, koska kentän on mahduttava leveyteen.') : ''}`),
          slowRow(), floorRow(),
          choice(tx('Laita'), BOARDS.map((f, i) => ({ value: i, name: tx(f.name) })), store.board, (v) => { store.board = v; }),
          choice(tx('Mainokset'), named(yesNo), store.ads, (v) => { store.ads = v; }, !ADS),
          choice(tx('Näppäinohje pelissä'), named(yesNo), store.help, (v) => { store.help = v; }),
        ]),
        h('div', { class: 'foot' }, back()),
      ];
    },
    keys: () => [
      h('h2', {}, tx('Näppäinasetukset')), h('p', {}, tx('Valitse toiminto ja paina uutta näppäintä. Jos näppäin on jo käytössä, toiminnot vaihtavat paikkaa.')),
      h('div', { class: 'binds' }, ...ACTIONS.map((a) => h('button', { type: 'button', class: waiting === a.id ? 'wait' : '', onclick: () => { waiting = a.id; render(true); } },
        h('span', {}, tx(a.name)), h('b', {}, waiting === a.id ? tx('Paina näppäintä...') : keyName(store.keys[a.id])!)))),
      h('div', { class: 'keys' }, ...helpLines(store.keys).map((t) => h('div', {}, t))),
      h('div', { class: 'foot' }, back(), button(tx('Palauta oletukset'), () => { store.keys = { ...DEFAULT_KEYS }; waiting = null; commit(); render(true); })),
    ],
    pad: () => padView(),
  };

  // ---------- Taktiikat ----------
  const tacticOf = (second: boolean) => (second ? store.mateTactic : store.tactic);
  const openTactics = (at: Screen, second = false) => { const was = picking; from = at; mate = second; demos = []; go('tactics'); mid = was; };
  /** Taktiikkanäkymästä sinne, mistä tultiin. */
  const leaveTactics = () => { const was = mid; go(from); if (was) { picking = true; render(false); } };
  const planButton = (at: Screen, second = false) => button(`${at === 'pause' && duo() ? tx`Pelaaja ${second ? 2 : 1}` : tx('Taktiikka')}: ${tacticName(tacticOf(second))}`, () => openTactics(at, second));
  /** Taktiikan valinta. Oman kokoaminen avaa taktiikkanäkymän. */
  function tacticRow(at: Screen, second = false): Child[] {
    const t = tacticOf(second);
    return [choice(tx('Taktiikka'), PICKS.map((p) => ({ value: p.id, name: tx(p.name) })), t.pick, (v) => {
      t.pick = v; demos = [];
      if (online()) lobbySend({ t: 'plan', plan: planOf(store.tactic) });
      if (v === 'own' && screen !== 'tactics') openTactics(at, second);
    }), h('p', {}, t.pick === 'own' && screen !== 'tactics' ? tx`Oma: ${planName(t.own)}.` : tx(PICKS.find((p) => p.id === t.pick)!.info))];
  }
  /** Seuraavan vastustajan oma tyyli, jos vastustaja on tiedossa. Tauolla kerrotaan vain vihje taukovalikossa. */
  function foeStyle(): string {
    const s = from === 'cup' || from === 'league' || from === 'career' ? store.seasons[from] : null, g = s && myGame(s), i = g ? s!.teams[opponentOf(g)] : from === 'single' ? store.rival : -1;
    if (from === 'lobby') return tx('Vastustaja ei näe valintaasi. Voit vaihtaa taktiikkaa erätauoilla.');
    if (from === 'duel') return tx('Kumpikin voi vaihtaa taktiikkaansa erätauoilla.');
    return from === 'pause' ? tx('Vaihto tulee voimaan, kun seuraava erä alkaa.') : i >= 0 ? tx`Vastustajan tyyli: ${RIVALS[i].name}, ${planName(RIVALS[i].style)}. Se voi vaihtaa taktiikkaa erätauoilla.` : tx('Jokaisella vastustajalla on oma tyylinsä. Se voi vaihtaa taktiikkaa erätauoilla.');
  }
  let demos: PlanDemo[] = [], drawn = 0;
  function tacticsView(): Child[] {
    const t = tacticOf(mate), p = planOf(t), two = from === 'duel' || (from === 'pause' && duo());
    const head = h('h2', {}, two ? tx`Taktiikka: pelaaja ${mate ? 2 : 1}` : tx('Taktiikka')), foot = h('div', { class: 'foot' }, back());
    if (!p) return [head, ...tacticRow(from, mate), h('p', {}, foeStyle()), foot];
    if (!demos.length) demos = [new PlanDemo(true, p), new PlanDemo(false, p)];
    const field = (name: string) => h('canvas', { width: 126, height: 246, role: 'img', 'aria-label': tx`${name}: liike kentällä` }) as HTMLCanvasElement, fields = [field(tx('Hyökkäys')), field(tx('Puolustus'))];
    animate(fields);
    const set = () => { demos = []; if (online()) lobbySend({ t: 'plan', plan: planOf(store.tactic) }); }, own = t.pick === 'own', part = (label: string, name: string) => h('div', { class: 'row' }, h('span', {}, label), h('b', {}, name));
    return [head,
      h('div', { class: 'plan' }, h('div', {}, ...tacticRow(from, mate),
        own ? choice(tx('Hyökkäys'), ATTACK_IDS.map((v) => ({ value: v, name: tx(ATTACKS[v].name) })), p.attack, (v) => { t.own.attack = v; set(); }) : part(tx('Hyökkäys'), tx(ATTACKS[p.attack].name)), h('p', {}, tx(ATTACKS[p.attack].info)),
        own ? choice(tx('Puolustus'), DEFENCE_IDS.map((v) => ({ value: v, name: tx(DEFENCES[v].name) })), p.defence, (v) => { t.own.defence = v; set(); }) : part(tx('Puolustus'), tx(DEFENCES[p.defence].name)), h('p', {}, tx(DEFENCES[p.defence].info))),
        ...fields.map((c, i) => h('figure', {}, h('figcaption', {}, i ? tx('Puolustus') : tx('Hyökkäys')), c))),
      h('p', {}, tx`Jäähyn aikana kuvio vaihtuu itsestään. Ylivoimalla: ${tx(POWER_NAMES[powerKind(p.attack)])}. Alivoimalla joukkue puolustaa tiiviisti maalin edessä.${mate ? tx(' Kuvassa hyökätään ylöspäin, kentällä alas.') : ''}`),
      h('p', {}, tx`${foeStyle()} Valinta tallentuu heti.`), foot];
  }
  /** Piirtää kenttäkuvia niin kauan kuin ne ovat näkyvissä. */
  function animate(fields: HTMLCanvasElement[]) {
    const id = ++drawn, list = demos, jersey = !mate ? store.kit.jersey : store.mate < 0 ? 0xe8e8e8 : RIVALS[store.mate].kit.jersey, shirt = hex(jersey), ink = hex(inkOn(jersey));
    let last = 0;
    const frame = (t: number) => {
      if (id !== drawn || (last && !fields[0].isConnected) || root.hidden) return;
      list.forEach((d, i) => { d.step(last ? Math.min(0.05, (t - last) / 1000) : 0); d.draw(fields[i].getContext('2d')!, shirt, ink); });
      last = t; requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  // ---------- Kaksinpeli ----------
  function duelView(): Child[] {
    const join = () => { const c = cleanCode(typed); if (c) { recall(c); play({ kind: 'duel', via: 'join', code: c }); } else { trouble = tx`Koodissa on ${P2P.length} merkkiä. Tarkista se kaverilta.`; render(true); } };
    return [
      h('h2', {}, tx('Kaksinpeli')),
      tabs(tx('Missä pelataan'), [{ value: 'local' as const, name: tx('Samalla koneella') }, { value: 'net' as const, name: tx('Netin yli') }, ...(lan ? [{ value: 'lan' as const, name: tx('Kotiverkossa') }] : [])], where, (v) => { where = v; trouble = ''; render(true); }),
      trouble !== '' && h('p', { class: 'warn', role: 'alert' }, trouble),
      ...(where === 'local' ? localView() : where === 'lan' ? [
        h('p', {}, tx('Kaksi konetta samassa verkossa, ei koodia. Toinen kone avaa tämän koneen osoitteen, joka näkyy aulassa.')),
        h('div', { class: 'foot' }, back(), button(tx('Mene aulaan'), () => play({ kind: 'duel', via: 'lan' }), 'go')),
      ] : [
        h('p', {}, tx('Kumpikin pelaa omalla koneellaan. Toinen luo pelin ja kertoo koodin, toinen liittyy sillä.')),
        h('div', { class: 'list' }, button(tx('Luo peli'), () => play({ kind: 'duel', via: 'host' }), 'big go')),
        h('form', { class: 'join', onsubmit: (e: Event) => { e.preventDefault(); join(); } },
          h('label', { for: 'code' }, tx('Kaverin koodi')),
          h('input', { type: 'text', id: 'code', value: typed, maxlength: 9, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', oninput: (e: Event) => { typed = (e.target as HTMLInputElement).value; } }),
          h('button', { type: 'submit' }, tx('Liity peliin'))),
        h('p', {}, tx('Koneiden välille avataan suora yhteys, joten jaa koodi vain tutulle.')),
        h('div', { class: 'foot' }, back()),
      ]),
    ];
  }
  /** Samalla koneella: kumpi pelaa milläkin. Ohjaimet tulevat näkyviin, kun niiden nappia painetaan. */
  function localView(): Child[] {
    const found = pads(), now = seatsFor(found, seats);
    const devices: { value: Device; name: string }[] = [{ value: 'keys', name: tx('Näppäimistö') }, ...found.map((p, i) => ({ value: p.index, name: found.length > 1 ? tx`Ohjain ${i + 1}` : tx('Peliohjain') }))];
    const seat = (side: keyof Seats, title: string, info: string) => h('div', { class: `player ${side}`, role: 'group', 'aria-label': title }, h('b', {}, title), h('small', {}, info),
      h('div', { class: 'opts' }, ...devices.map((d) => h('button', { type: 'button', 'data-device': String(d.value), 'aria-pressed': now?.[side] === d.value ? 'true' : 'false',
        onclick: () => { if (now) { seats = pickSeat(now, side, d.value); render(true); } } }, d.name))),
      planButton('duel', side === 'away'));
    return [
      found.length ? h('p', {}, found.length > 1 ? tx('Valitse, kumpi pelaa milläkin. Ohjain vilahtaa vihreänä, kun painat sen nappia.') : tx('Toinen pelaa näppäimistöllä ja toinen ohjaimella. Jos liität toisenkin ohjaimen, paina sen nappia.'))
        : h('p', { class: 'warn', role: 'status' }, tx('Tarvitaan vähintään yksi peliohjain. Liitä se ja paina jotain sen nappia.')),
      h('div', { class: 'players' }, seat('home', tx`Pelaaja 1: ${store.name}`, tx('Keltainen rengas, hyökkää ylös')), seat('away', tx`Pelaaja 2: ${store.mate < 0 ? tx('arvottu joukkue') : RIVALS[store.mate].name}`, tx('Sininen rengas, hyökkää alas'))),
      h('label', { class: 'row' }, h('span', {}, tx('Pelaajan 2 joukkue')), h('select', { onchange: (e: Event) => { store.mate = Number((e.target as HTMLSelectElement).value); commit(); render(true); } },
        h('option', { value: -1, selected: store.mate < 0 }, tx('Arvotaan')), ...clubOptions(store.mate, false))),
      minutesRow(), choice(tx('Pelin nopeus'), SPEED_IDS.map((v) => ({ value: v, name: tx(SPEEDS[v]) })), store.speed, (v) => { store.speed = v; }), choice(tx('Tasapeli'), named(EXTRA), store.duoExtra, (v) => { store.duoExtra = v; }), h('p', {}, tx(EXTRA_INFO)), ...duoRows(), shownRow(),
      h('p', {}, tx('Molemmat joukkueet ovat yhtä vahvoja. Ottelu ei kerry pelaajien tilastoihin.')),
      h('div', { class: 'foot' }, back(), h('button', { type: 'button', class: 'go', disabled: !now, onclick: () => { if (now) play({ kind: 'local', seats: now, rival: store.mate }); } }, tx('Aloita ottelu'))),
    ];
  }

  // ---------- Peliohjain ----------
  const setups = (p: Raw) => (store.pads[p.id] = structuredClone(padSetup(store, p)));
  function ask(p: Raw, list: PadAction[]) { asking = { list, at: 0, used: [], cap: new Capture(), note: '' }; setups(p); render(true); }
  /** Seuraava kysyttävä nappi. bind = null ohittaa. */
  function answerPad(p: Raw, bind: string | null) {
    const a = asking!, s = setups(p), id = a.list[a.at];
    if (bind && a.used.includes(bind)) { a.note = tx`${bindName(p, bind, s.kind)} on jo valittu. Paina toista nappia.`; a.cap = new Capture(); render(true); return; }
    if (bind) { bindPad(s, id, bind); a.used.push(bind); }
    a.note = ''; a.cap = new Capture();
    if (++a.at >= a.list.length) asking = null;
    commit(); render(true);
  }
  /** Peruslista: yleisimmät ohjaimet, niiden liittäminen ja oletusnapit. */
  function padGuide(now?: PadKind) {
    const rows = [['Xbox', 'xbox', tx('USB-johto tai Bluetooth. Pariliitos: pidä pariliitosnappia pohjassa, kunnes Xbox-nappi vilkkuu nopeasti.')],
      ['PlayStation', 'ps', tx('USB-johto tai Bluetooth. Pariliitos: pidä PS- ja Share-nappia (PS5: Create) pohjassa, kunnes valo vilkkuu.')],
      [tx('USB / muu'), 'usb', tx('Liitä johto tai vastaanotin. Jos ohjaimessa on tilakytkin, valitse X-input.')]] as const;
    return h('div', { class: 'guide' }, ...rows.map(([name, kind, text]) => {
      const p = { id: '', mapping: kind === 'usb' ? '' : 'standard' }, s = defaultSetup(p, 'full', kind);
      return h('section', { class: now === kind ? 'on' : '' }, h('h3', {}, name), h('p', {}, text),
        h('dl', {}, ...([[tx('Syöttö'), 'pass'], [tx('Nosto'), 'lob'], [tx('Veto'), 'shoot'], [tx('Harhautus'), 'deke'], [tx('Spurtti'), 'sprint'], [tx('Vaihto'), 'change'], [tx('Tauko'), 'pause']] as const).map(([t, a]) => h('div', {}, h('dt', {}, t), h('dd', {}, padKey(p, s, a))))));
    }));
  }
  function padView(): Child[] {
    const p = pad();
    if (!p) return [
      h('h2', {}, tx('Ohjainasetukset')), h('p', { class: 'mid' }, tx('Ohjainta ei ole vielä löytynyt. Liitä se USB-johdolla tai Bluetoothilla ja paina jotain sen nappia.')),
      padGuide(), h('p', {}, tx('Bluetooth-ohjain liitetään ensin Windowsin asetuksissa. Napit voi asettaa tässä näkymässä heti, kun ohjain löytyy.')),
      h('div', { class: 'foot' }, back()),
    ];
    const s = padSetup(store, p), list = padActions(s.layout), kind = padKind(p, s.kind), a = asking, now = a && list.find((x) => x.id === a.list[a.at]);
    const layout = (v: Layout) => { store.pads[p.id] = { ...defaultSetup(p, v, s.kind), dead: s.dead }; asking = null; };
    // Tunnetulla nappijärjestyksellä vain nimet vaihtuvat, muuten mallin omat oletusnapit
    const model = (v: PadKind | 'auto') => { if (p.mapping === 'standard') setups(p).kind = v; else store.pads[p.id] = { ...defaultSetup(p, s.layout, v), dead: s.dead }; asking = null; };
    return [
      h('h2', {}, tx('Ohjainasetukset')), pads().length > 1 && h('p', {}, tx('Säädettävä ohjain vaihtuu, kun painat toisen ohjaimen nappia. Kaksi samanmallista ohjainta käyttää samoja asetuksia.')), h('p', {}, h('b', {}, tx(kindName(kind))), '. ', h('span', { class: 'live' }, tx('Paina nappeja: ne syttyvät alla.'))),
      now ? h('div', { class: 'asking' }, h('small', {}, a.list.length > 1 ? `${a.at + 1} / ${a.list.length}` : tx('Uusi nappi')), h('b', {}, tx`Paina nappia: ${tx(now.name)}`), a.note !== '' && h('small', { class: 'warn' }, a.note),
        h('div', { class: 'opts' }, a.list.length > 1 && button(tx('Ohita (hiirellä)'), () => answerPad(p, null)), button(tx('Lopeta (Esc)'), () => { asking = null; render(true); })))
        : h('div', { class: 'opts' }, button(tx('Aseta kaikki yksi kerrallaan'), () => ask(p, list.map((x) => x.id))), button(tx('Palauta oletukset'), () => { delete store.pads[p.id]; commit(); render(true); })),
      choice(tx('Ohjaimen malli'), named(PAD_KINDS), s.kind, model),
      choice(tx('Ohjaimen napit'), [{ value: 'full' as Layout, name: tx('Tavallinen') }, { value: 'two' as Layout, name: tx('Kaksi nappia') }], s.layout, layout),
      choice(tx('Tatti'), named(DEADS), s.dead, (v) => { setups(p).dead = v; }),
      h('div', { class: 'binds' }, ...list.map((x) => h('button', { type: 'button', 'data-pad': x.id, class: now?.id === x.id ? 'wait' : '', onclick: () => ask(p, [x.id]) },
        h('span', {}, tx(x.name)), h('b', {}, now?.id === x.id ? tx('Paina nappia...') : s.binds[x.id].map((k) => bindName(p, k, s.kind)).join(tx(' tai ')) || (['up', 'down', 'left', 'right'].includes(x.id) ? tx('Tatti tai risti') : '-'))))),
      h('div', { class: 'keys' }, ...(s.layout === 'two' ? [tx('Toinen taso pohjassa: syöttö = ilmasyöttö, veto = harhautus ja riisto, tauko = vaihto'), tx('Spurtti: näpäytä samaa suuntaa kahdesti ja pidä pohjassa')]
        : [tx('Tatti ja ristiohjain toimivat aina rinnakkain'), ...(s.binds.sprint.length ? [] : [tx('Spurtti: näpäytä samaa suuntaa kahdesti ja pidä pohjassa')])]).map((t) => h('div', {}, t)),
        h('div', {}, tx('Valikoissa: syöttönappi valitsee, vetonappi palaa'))),
      padGuide(kind),
      h('div', { class: 'foot' }, back()),
    ];
  }

  const SPEEDS: Record<Level, string> = { easy: 'Rauhallinen', normal: 'Normaali', hard: 'Nopea', extreme: 'Nopea' };
  /** Kaksinpelin aula: joukkueet, luojan asetukset ja kuittaus. Tiedot tulevat palvelimelta. */
  function lobbyView(): Child[] {
    const l = lobby!, o = l.options;
    const seat = (who: string, p: Lobby['foe']) => h('div', { class: `seat${p?.ok ? ' ok' : ''}`, style: p ? `--shirt:${hex(p.kit.jersey)};--second:${hex(p.kit.second)}` : '' },
      h('i', {}), h('div', {}, h('small', {}, who), h('b', {}, p ? p.name : tx('Odotetaan pelaajaa...')), h('small', {}, !p ? '' : p.ok ? tx('Valmis') : tx('Ei vielä valmis'))));
    const row = <T>(label: string, options: { value: T; name: string }[], value: T, set: (v: T) => Partial<Options>) => (l.host ? choice(label, options, value, (v) => { if (v !== value) lobbySend({ t: 'set', options: set(v) }); })
      : h('div', { class: 'row' }, h('span', {}, label), h('b', {}, options.find((x) => x.value === value)?.name ?? '')));
    return [
      h('h2', {}, tx('Kaksinpeli')), l.left && h('p', { class: 'warn' }, tx('Toinen pelaaja lopetti ottelun.')),
      h('div', { class: 'seats' }, seat(tx('Sinä'), l.me), seat(tx('Vastustaja'), l.foe)),
      !l.foe && code !== '' && h('p', {}, tx('Kerro kaverille tämä koodi. Hän avaa pelin, valitsee Kaksinpeli, Netin yli ja kirjoittaa koodin:')),
      !l.foe && code !== '' && h('p', { class: 'url code' }, code),
      !l.foe && code === '' && h('p', {}, l.urls.length ? tx('Avaa toisella koneella tämä osoite ja valitse Kaksinpeli, Kotiverkossa:') : tx('Avaa peli toisessa ikkunassa ja valitse Kaksinpeli, Kotiverkossa.')),
      !l.foe && l.urls.length > 0 && h('p', { class: 'url' }, l.urls.join('  tai  ')),
      row(tx('Erän pituus'), [1, 2, 3].map((m) => ({ value: m, name: `${m} min` })), o.minutes, (minutes) => ({ minutes })),
      row(tx('Pelin nopeus'), SPEED_IDS.map((v) => ({ value: v, name: tx(SPEEDS[v]) })), o.level, (level) => ({ level })),
      row(tx('Vedot'), named(SHOTS), o.fast, (fast) => ({ fast })),
      row(tx('Maalin hidastus'), SLOW.map((v) => ({ value: v, name: v ? `${v} %` : tx('Pois') })), o.slow, (slow) => ({ slow })),
      row(tx('Tasapeli'), named(EXTRA), o.extra ?? false, (extra) => ({ extra })), h('p', {}, tx(EXTRA_INFO)),
      row(tx('Rikkeet'), named(FOULS), o.foul ?? 'normal', (foul) => ({ foul })), row(tx('Jäähyt'), named(PENALTIES), o.strict ?? 'normal', (strict) => ({ strict })),
      h('p', {}, l.host ? tx('Sinä valitset asetukset. Muutos peruu molempien kuittaukset.') : tx('Ottelun luoja valitsee asetukset.')),
      ...tacticRow('lobby'), h('p', {}, tx('Kumpikin valitsee oman taktiikkansa. Vastustaja ei näe valintaasi.')),
      shownRow(), h('p', {}, tx('Kentästä näkyy koskee vain omaa näyttöäsi, joten kumpikin valitsee sen itse.')),
      h('div', { class: 'foot' }, button(tx('Päävalikko'), quit, 'back'), button(tx('Asetukset'), () => go('settings')), ...controls(),
        l.foe && button(l.me.ok ? tx('Peru valmius') : tx('Valmis'), () => lobbySend({ t: 'ok', on: !l.me.ok }), l.me.ok ? '' : 'go')),
    ];
  }

  const starsOf = (cards: Card[]) => starText(teamStars(cards.map((c) => c.skill)));
  /** Joukkueet sarjoittain vahvimmasta alkaen. */
  const clubOptions = (chosen: number, stars = true) => DIVISIONS.map((d, n) => h('optgroup', { label: tx(d.name) },
    ...clubsIn(n).map((i) => h('option', { value: i, selected: chosen === i }, stars ? `${RIVALS[i].name} ${starsOf(store.rivals[i])}` : RIVALS[i].name))));
  const teamName = (s: Season, team: number) => (s.teams[team] < 0 ? store.name : RIVALS[s.teams[team]].name);

  /** Tuomarin linja sarjakaudella. */
  const whistleText = (f: (typeof FORMATS)[number]) => { const by = whistleOf(f); return by === 'low' ? tx('Rikkeitä ja jäähyjä vihelletään vähän.') : by ? tx('Rikkeitä ja jäähyjä vihelletään normaalisti.') : ''; };
  /** Turnauksen tai sarjan linja lyhyesti. */
  const callsText = (s: Season) => { const c = seasonCalls(s), name = (v: Strict) => low(tx(FOULS.find((q) => q.value === v)!.name)); return s.calls ? tx`Rikkeet ${name(c.foul)}, jäähyt ${name(c.strict)}.` : whistleText(formatOf(s)); };
  /** Sarjakauden loppu omalle joukkueelle, muuten tyhjä. */
  function seasonEnd(s: Season): string {
    const v = verdict(s), at = formatOf(s).division!;
    if (!v) return '';
    return tx`Sijoitus ${v.place}. ${v.rose ? tx`Nousu: ${tx(DIVISIONS[at - 1].name)}!` : v.move === 'down' ? tx`Putoaminen: ${tx(DIVISIONS[at + 1].name)}.` : v.move === 'champion' ? tx('Mestaruus!') : tx('Paikka sarjassa säilyi.')}`;
  }
  const seed = () => Math.floor(Math.random() * 2147483000), ownSkills = () => [...store.roster, ...store.subs].map((c) => c.skill);
  const one = (v: number) => dec(v.toFixed(1));
  /** Uran aloitus. */
  function careerStart(): Child[] {
    return [
      h('h2', {}, tx(CAREER_NAME)),
      h('p', {}, tx`Tavoite on nousta 3. divisioonasta Liigan mestariksi. Joukkueesi pelaajat aloittavat ${one(CAREER.start)} tähden tasolta ja kehittyvät peliesityksistään. Kehitys säilyy kaudesta toiseen, ja nopeasti noussut joukkue on uuden sarjan heikoimpia.`),
      h('ul', { class: 'steps' }, ...[3, 2, 1, 0].map((d) => h('li', {}, h('b', {}, tx(DIVISIONS[d].name)), tx` vastustajat ${starText(DIVISIONS[d].stars)}, vaikeus ${tx(LEVELS[CAREER.levels[d]].name)}`))),
      h('p', {}, tx('Joka sarjassa on 10 joukkuetta ja 9 ottelua. Kaksi nousee ja kaksi putoaa, myös muissa sarjoissa. Joukkueesi ei kuitenkaan aloita kautta sarjan heikoimpana. Pudotessa tähdet säilyvät.')),
      minutesRow(), ...tacticRow('career'), saveNote(tx('Ura')),
      h('div', { class: 'foot' }, back(), button(tx('Aloita ura'), () => { const n = startCareer(ownSkills(), store.minutes, seed()); store.career = n.career; store.seasons.career = n.season; commit(); go('career'); }, 'go')),
    ];
  }
  /** Muut sarjat: taulukot samalta kierrokselta. */
  function othersView(): Child[] {
    return [h('div', { class: 'tables' }, ...store.career!.others.map((o) => (o ? tableView(o, 0) : null)))];
  }
  /** Uran kaudet uusimmasta alkaen. */
  function pastView(): Child[] {
    const c = store.career!, titles = c.past.filter((p) => p.place === 1).length;
    if (!c.past.length) return [h('p', {}, tx('Ensimmäinen kausi on kesken. Päättyneet kaudet näkyvät täällä.'))];
    return [h('table', { class: 'scorers' }, h('caption', {}, tx('Päättyneet kaudet')), h('thead', {}, h('tr', {}, ...[tx('Kausi'), tx('Sarja'), tx('Sija'), tx('Taso'), tx('Mestari')].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...c.past.map((p, i) => h('tr', { class: p.place === 1 ? 'mine' : '' }, ...[`${i + 1}.`, tx(DIVISIONS[p.division].name), `${p.place}.`, one(p.level), p.champion < 0 ? store.name : RIVALS[p.champion].name].map((v) => h('td', {}, v)))).reverse())),
      h('p', {}, tx`Mestaruuksia ${titles}, Liigan mestaruuksia ${c.past.filter((p) => p.place === 1 && p.division === 0).length}. Taso on joukkueen tähdet kauden lopussa.`)];
  }
  /** Kauden jälkeen: ketkä vaihtavat sarjaa. */
  function movesView(s: Season): Child {
    const list = careerMoves(store.career!, s), name = (id: number) => (id < 0 ? store.name : RIVALS[id].name);
    return h('div', { class: 'moves' }, ...[0, 1, 2].map((d) => h('p', {}, h('b', {}, `${tx(DIVISIONS[d].name)}: `), tx`nousevat ${list.filter((m) => m.to === d && m.from > d).map((m) => name(m.club)).join(tx(' ja '))}, putoavat ${list.filter((m) => m.from === d && m.to > d).map((m) => name(m.club)).join(tx(' ja '))}.`)));
  }
  /** Kaikki turnaukset: jatka, poista tai aloita uusi. */
  let dropping: Season | null = null;
  function cupsView(): Child[] {
    const list = allCups(store), fresh = () => { go('cup'); picking = true; render(false); };
    return [
      h('h2', {}, tx('Turnaukset')),
      h('div', { class: 'cuplist' }, ...list.map((s) => {
        const f = formatOf(s), g = myGame(s), done = s.winner !== null, sure = dropping === s;
        return h('div', { class: `cupcard${done ? ' done' : ''}`, role: 'group', 'aria-label': tx(f.name) }, trophy(f.id, 2),
          h('div', {}, h('b', {}, tx(f.name)), h('small', {}, tx`${tx(LEVELS[s.level].name)}, vastustajat ${s.foes ? starText(s.foes) : tx('vaihtelevat')}, erä ${s.minutes} min`),
            h('small', { class: 'state' }, done ? (s.winner === 0 ? tx('Voitit mestaruuden!') : tx`Päättynyt. Mestari: ${teamName(s, s.winner!)}`) : g ? `${roundName(s.rounds[s.round].name)}: ${teamName(s, g.a)} - ${teamName(s, g.b)}` : roundName(s.rounds[s.round].name))),
          h('div', { class: 'opts' }, button(done ? tx('Katso') : tx('Jatka'), () => { dropping = null; pickCup(store, s); commit(); go('cup'); }, done ? '' : 'play'),
            button(sure ? tx('Vahvista poisto') : tx('Poista'), () => { if (sure) { dropCup(store, s); dropping = null; commit(); if (!allCups(store).length) { go('main'); return; } } else dropping = s; render(true); }, sure ? 'danger' : '')));
      })),
      h('p', {}, list.length < CUPS ? tx('Turnauksia voi olla kesken monta yhtä aikaa. Jokaisessa joukkueesi kehittyy erikseen.') : tx`Turnauksia voi olla ${CUPS}. Poista jokin, jos haluat aloittaa uuden.`),
      h('div', { class: 'foot' }, back(), list.length < CUPS && button(tx('Uusi turnaus'), fresh, 'go')),
    ];
  }
  function seasonView(kind: Mode): Child[] {
    const s = store.seasons[kind], word = kind === 'cup' ? tx('turnaus') : kind === 'league' ? tx('sarja') : tx('ura'), career = kind === 'career' ? store.career : null;
    if (kind !== 'career' && (!s || picking)) {
      const full = kind === 'cup' && allCups(store).length >= CUPS;
      return [
        h('h2', {}, kind === 'cup' ? tx('Uusi turnaus') : tx('Uusi sarja')),
        ...(kind === 'cup' ? [FORMATS.filter((f) => f.kind === kind)] : [FORMATS.filter((f) => f.division !== undefined), FORMATS.filter((f) => f.kind === kind && f.division === undefined)]).flatMap((list, n) => [
        kind === 'league' && h('h3', {}, n ? tx('Muut sarjat: joukkueet arvotaan') : tx('Sarjakausi: valitse sarjataso')),
        h('div', { class: `cards prizes${kind === 'league' ? ' pairs' : ''}` }, ...list.map((f) =>
          h('button', { type: 'button', 'aria-pressed': chosen[kind] === f.id ? 'true' : 'false', onclick: () => { chosen[kind] = f.id; render(true); } }, trophy(f.id, 2), h('div', {}, h('b', {}, tx(f.name)), h('small', {}, tx(f.info)), f.division !== undefined && h('small', {}, tx`Vastustajat keskimäärin ${starText(DIVISIONS[f.division].stars)}`), h('small', { class: 'prize' }, tx(TROPHIES[f.id].name))))))]),
        kind === 'league' && h('p', {}, tx`Oma joukkueesi: ${starsOf(store.roster)}. ${whistleText(FORMATS.find((f) => f.id === chosen.league)!)}`),
        levelRow(), kind === 'cup' && choice(tx('Vastustajien taso'), FOE_STARS.map((v) => ({ value: v, name: v ? starText(v) : tx('Vaihtelee') })), store.foeStars, (v) => { store.foeStars = v; }),
        minutesRow(), ...(kind === 'cup' || !whistleOf(FORMATS.find((f) => f.id === chosen.league)!) ? callRows(store, store.level) : []), ...tacticRow(kind), saveNote(kind === 'cup' ? tx('Turnaus') : tx('Sarja')), full && h('p', { class: 'warn' }, tx`Turnauksia voi olla ${CUPS}. Poista ensin jokin vanha.`),
        h('div', { class: 'foot' }, back(),
          !full && button(tx`Aloita ${word}`, () => {
            if (kind === 'cup') pickCup(store, createCup(chosen.cup, store.level, store.minutes, seed(), ownSkills(), store.foeStars)); else store.seasons[kind] = createSeason(chosen[kind], store.level, store.minutes, seed(), ownSkills());
            const made = store.seasons[kind]!; if (!whistleOf(formatOf(made))) made.calls = callsFor(store.level, store);
            commit(); go(kind);
          }, 'go')),
      ];
    }
    if (!s) return careerStart();
    const f = formatOf(s), game = myGame(s), round = s.rounds[s.round], done = s.winner !== null;
    const next = game ? h('div', { class: 'next hot' }, h('small', { class: 'tag' }, tx('Seuraava ottelu')), h('small', {}, roundName(round.name)), h('b', {}, `${teamName(s, game.a)} - ${teamName(s, game.b)}`),
      h('small', {}, tx`${game.a === 0 ? tx('Kotiottelu') : tx('Vierasottelu')}. Vastustajan taso ${starsOf(store.rivals[s.teams[opponentOf(game)]])}${f.division === undefined ? `, ${tx(DIVISIONS[RIVALS[s.teams[opponentOf(game)]].division].name)}` : ''}`), h('small', {}, tx`Oma taso vireen kanssa ${starText(teamStars(ratedSkills(s.squad)))}`), kind === 'cup' && h('small', { class: 'then' }, afterThis(s)))
      : h('div', { class: 'next' }, kind !== 'cup' && trophy(f.id, 4), h('small', {}, tx(TROPHIES[f.id].name)), h('small', {}, done && s.winner === 0 ? tx('Voitit mestaruuden!') : tx('Mestari')), h('b', {}, done ? teamName(s, s.winner!) : ''), seasonEnd(s) !== '' && h('small', { class: 'tag' }, seasonEnd(s)), bestScorer(s));
    const views = choice(tx('Näytä'), [{ value: 'games' as const, name: tx('Ottelut') }, { value: 'points' as const, name: tx('Pistepörssi') }, { value: 'team' as const, name: tx('Oma joukkue') }], board, (v) => { board = v; moving = -1; });
    const how = (g: Fixture) => (g.pens ? tx(' rangaistuslaukauksilla') : g.extra ? tx(' jatkoajalla') : '');
    const simulate = () => {
      if (!sure) { sure = true; confirm = false; render(true); return; }
      const g = simulateMine(s)!; sure = false; if (career) syncCareer(career, s); news = tx`Simuloitu: ${teamName(s, g.a)} ${g.ga} - ${g.gb} ${teamName(s, g.b)}${how(g)}`;
      commit(); if (s.winner === 0) play({ kind, party: true }); else render(true);
    };
    const foot = h('div', { class: 'foot' }, back(),
      done && kind === 'league' ? null : button(confirm ? (career ? tx('Vahvista: koko ura poistuu') : kind === 'cup' ? tx('Vahvista: turnaus poistuu') : tx('Vahvista: tulokset poistuvat')) : kind === 'cup' ? tx('Poista turnaus') : tx`Lopeta ${word}`, () => {
        if (!confirm) { confirm = true; sure = false; render(true); return; }
        if (kind === 'cup') { dropCup(store, s); commit(); go(allCups(store).length ? 'cups' : 'cup'); return; }
        store.seasons[kind] = null; if (career) store.career = null; commit(); go(kind);
      }, confirm ? 'danger' : ''),
      game && planButton(kind),
      game && button(sure ? tx('Simuloidaanko varmasti?') : tx('Simuloi'), simulate, sure ? 'danger' : ''),
      done && s.winner === 0 && button(tx('Pokaalijuhlat'), () => play({ kind, party: true })),
      done && career ? button(tx('Seuraava kausi'), () => {
        const n = nextSeason(career, s, store.minutes, seed()); store.career = n.career; store.seasons.career = n.season; commit(); go('career');
        if (n.raised) { news = tx`Joukkue vahvistui kauden alla, jottei se aloita sarjan heikoimpana: taso ${one(n.raised[0])} → ${one(n.raised[1])} tähteä.`; render(true); }
      }, 'go') : done ? button(kind === 'cup' ? tx('Uusi turnaus') : tx('Uusi sarja'), () => { picking = true; render(false); }, 'go') : button(tx('Pelaa ottelu'), () => play({ kind }), 'go'));
    const marks = s.rounds.some((r) => r.games.some((q) => q.extra || q.sim)) && h('p', {}, tx('ja = jatkoajalla, rl = rangaistuslaukauksilla, sim = simuloitu.'));
    const head = h('div', { class: 'cuptop' }, h('div', {}, h('h2', {}, career ? tx`Ura, ${career.past.length + 1}. kausi: ${tx(f.name)}` : tx(f.name)), h('p', {}, tx`${tx(f.info)}. ${tx(LEVELS[s.level].name)}, erä ${s.minutes} min.${s.foes ? tx` Vastustajat noin ${starText(s.foes)}.` : ''} ${callsText(s)}`), news !== '' && h('p', { class: 'news', role: 'status' }, news), grew(s) !== '' && h('p', { class: 'grew' }, grew(s)), !done && hurtText(s) !== '' && h('p', { class: 'warn' }, hurtText(s)), kind === 'cup' && views), next);
    // Valikot ylhäällä, alla turnauksen kaavio tai sarjan tilanne
    if (kind === 'cup') return [head, foot, ...(board === 'team' ? squadView(s) : board === 'points' ? pointsView(s) : [h('p', { class: 'legend' }, !done && h('span', {}, h('i', {}), tx('Seuraava ottelu')), h('span', {}, h('i', { class: 'way' }), tx('Kuljettu reitti')), !done && h('span', {}, h('i', { class: 'far' }), tx('Reitti, jos voitot jatkuvat'))), bracketView(s), marks])];
    return [head, foot, career && done && movesView(s), career && done && minutesRow(), tabs(career ? tx('Uran tiedot') : tx('Sarjan tiedot'), [{ value: 'state' as const, name: tx('Sarjatilanne') }, { value: 'mine' as const, name: tx('Oma pistepörssi') }, { value: 'games' as const, name: tx('Ottelulista') }, { value: 'team' as const, name: tx('Joukkue ja vire') }, ...(career ? [{ value: 'others' as const, name: tx('Muut sarjat') }, { value: 'past' as const, name: tx('Historia') }] : [])], league, (v) => { league = v; moving = -1; render(true); }),
      ...(career && league === 'others' ? othersView() : career && league === 'past' ? pastView() : leagueView(s)), !['mine', 'team', 'others', 'past'].includes(league) && (league === 'games' || s.rounds.some((q) => q.knockout)) && marks];
  }
  /** Pelaajien kortit tämän turnauksen tai sarjan omilla tähdillä. */
  const seasonCards = (s: Season): Card[] => [...store.roster, ...store.subs].map((c, i) => ({ ...c, skill: s.squad.skill[i] }));
  /** Viime ottelun pysyvät muutokset. */
  function grew(s: Season): string {
    const all = [...store.roster, ...store.subs], list = s.squad.changes.map((c) => `${all[c.slot].name} ${low(tx((c.slot === KEEPER_CARD ? KEEPER_SKILLS : SKILLS)[c.skill].name))} ${c.up ? '+' : '-'}${dec(0.5)}`);
    return list.length ? tx`Kehitys viime ottelussa: ${list.join(', ')}.` : '';
  }
  /** Loukkaantuneet, heidän tuuraajansa ja juuri parantuneet seuraavassa ottelussa. */
  function hurtText(s: Season): string {
    const q = s.squad, all = [...store.roster, ...store.subs], field = fielded(q), out = q.out.flatMap((n, i) => (n ? [`${all[i].name} (${count(n, 'ottelu|ottelua')}${field[i] !== undefined && field[i] !== i ? tx`, tilalla ${all[field[i]].name}` : ''})`] : [])), weak = q.weak.flatMap((w, i) => (w ? [all[i].name] : []));
    return [out.length ? tx`Loukkaantuneena: ${out.join(', ')}.` : '', weak.length ? tx`Toipuu vielä ja on tähden heikompi seuraavassa ottelussa: ${weak.join(', ')}.` : ''].filter((t) => t).join(' ');
  }
  /** Pelaajan tila kokoonpanossa: loukkaantuminen, tuuraus tai toipuminen ohittaa vireen. */
  function stateText(q: Squad, i: number): string { return q.out[i] ? tx`✚ ${q.out[i]} ott` : q.weak[i] ? '✚ -1' : i >= PLACES.length && fielded(q).includes(i) ? tx('pelaa') : ''; }
  const formText = (q: Squad, i: number) => ({ '1': '▲▲', '0.5': '▲', '-0.5': '▼' })[String(q.form[i])] ?? '';
  function squadView(s: Season): Child[] {
    const all = seasonCards(s);
    return [
      h('p', {}, tx`${s === store.seasons.career ? tx`Joukkueen taso on ${one(squadLevel(s.squad.skill))} tähteä ilman varapelaajia. Kehitys säilyy uran kaudesta toiseen.` : tx`Tähdet, vire ja kehitys koskevat vain tätä ${s === store.seasons.league ? tx('sarjaa') : tx('turnausta')}.`} Vire: ▲▲ loistava (+1 tähti), ▲ hyvä (+0,5), ▼ heikko (-0,5) vain seuraavassa ottelussa. Luku kertoo muutoksen kauden alusta.`),
      h('p', {}, tx('Loukkaantuminen (✚) kestää 1-5 ottelua, ja varapelaaja nousee tilalle itsestään. Parantunut pelaaja on yhden ottelun ajan tähden heikompi (✚ -1).')),
      lineup(all, swapOwn, (i) => { const d = gained(s.squad, i), state = stateText(s.squad, i), form = [state, formText(s.squad, i)].filter((t) => t).join(' '); return h('em', { class: d < -0.04 || state.startsWith('✚') ? 'less' : '' }, `${form}${form && Math.abs(d) >= 0.04 ? ' ' : ''}${Math.abs(d) >= 0.04 ? `${d > 0 ? '+' : '-'}${dec(Math.abs(d).toFixed(1))}` : ''}`); }), swapHint(),
      h('p', {}, tx(legend)), cardList(all, store.kit, false),
    ];
  }
  /** Sarja: taulukko ja koko sarjan pistepörssi rinnakkain, oman joukkueen pörssi tai kaikki ottelut kierroksittain. */
  function leagueView(s: Season): Child[] {
    const since = pointsNote(s);
    if (league === 'team') return squadView(s);
    if (league === 'mine') return [scorerTable(s, ownScorers(s), tx('Oma joukkue'), false), h('p', {}, since)];
    if (league === 'games') return [h('div', { class: 'tables' }, ...s.rounds.map((_, i) => roundView(s, i)))];
    const best = scorers(s).filter((q) => q.points > 0).slice(0, Math.max(10, s.teams.length)), finals = s.rounds.map((r, i) => (r.knockout ? roundView(s, i) : null)).filter((q) => q !== null).reverse();
    return [
      finals.length > 0 && h('div', { class: 'tables' }, ...finals),
      h('div', { class: 'side' }, tableView(s, 0), best.length ? scorerTable(s, best, tx('Pistepörssi'), true) : h('div', {}, h('p', { class: 'cap' }, tx('Pistepörssi')), h('p', {}, tx('Alkaa ensimmäisestä pelatusta kierroksesta.')))),
      h('p', {}, `${myGame(s) ? tx('Keltainen sijanumero = seuraava vastustaja. ') : ''}${lines(s)}${since}`),
    ];
  }
  const lines = (s: Season) => { const { up, down } = movesOf(formatOf(s)); return `${up ? tx('Vihreän viivan yläpuolelta noustaan. ') : ''}${down ? tx('Punaisen viivan alapuolelta pudotaan. ') : ''}`; };
  const cardOf = (s: Season, team: number, slot: number) => (s.teams[team] < 0 ? [...store.roster, ...store.subs] : store.rivals[s.teams[team]])[slot];
  function bestScorer(s: Season): Child {
    const [q] = scorers(s);
    return q && q.points > 0 && h('small', {}, tx`Pistepörssin voittaja: ${cardOf(s, q.team, q.slot).name} (${teamName(s, q.team)}) ${q.goals}+${q.assists}=${q.points}`);
  }
  /** Pistepörssi: koko sarjan 20 parasta tai koko oma joukkue. */
  function pointsView(s: Season): Child[] {
    const rows = mineOnly ? ownScorers(s) : scorers(s).filter((q) => q.points > 0).slice(0, 20);
    return [
      choice(tx('Pelaajat'), [{ value: false, name: tx('Koko turnaus') }, { value: true, name: tx('Oma joukkue') }], mineOnly, (v) => { mineOnly = v; }),
      rows.length ? scorerTable(s, rows, '', !mineOnly) : h('p', {}, tx('Pistepörssi alkaa ensimmäisestä pelatusta kierroksesta.')), h('p', {}, pointsNote(s)),
    ];
  }
  const pointsNote = (s: Season) => tx`Pistepörssi: O = ottelut, M = maalit, S = syötöt, P = pisteet.${formatOf(s).kind === 'league' && formatOf(s).knockout ? tx(' Mukana on vain runkosarja.') : ''}${s.since ? tx` Laskettu ${s.since + 1}. kierroksesta alkaen, koska aiempien otteluiden tekijät eivät ole tallessa.` : ''}`;
  /** Omat pelaajat: varapelaaja vasta, kun on pelannut. */
  const ownScorers = (s: Season) => scorers(s, 0).filter((q) => q.slot < 11 || q.games > 0);
  /** all = mukana kaikkien joukkueiden pelaajia: joukkue näkyy ja omat pelaajat korostetaan. */
  function scorerTable(s: Season, rows: ReturnType<typeof scorers>, caption: string, all: boolean) {
    const heads = [['', tx('Sija')], [tx('Pelaaja'), ''], ...(all ? [[tx('Joukkue'), '']] : []), [tx('O'), tx('Ottelut')], [tx('M'), tx('Maalit')], [tx('S'), tx('Syötöt')], [tx('P'), tx('Pisteet')]];
    return h('table', { class: `scorers${all ? ' all' : ''}` }, caption !== '' && h('caption', {}, caption), h('thead', {}, h('tr', {}, ...heads.map(([t, title]) => h('th', { scope: 'col', title: title || false }, t)))),
      h('tbody', {}, ...rows.map((q, i) => h('tr', { class: all && q.team === 0 ? 'mine' : '' },
        ...[`${i + 1}.`, cardOf(s, q.team, q.slot).name, ...(all ? [teamName(s, q.team)] : []), q.games, q.goals, q.assists, q.points].map((v) => h('td', {}, String(v)))))));
  }
  /** Mitä seuraavan ottelun jälkeen tapahtuu. */
  function afterThis(s: Season): string {
    const f = formatOf(s), tree = bracket(s), r = tree.findIndex((q) => q.cells.some((c) => c.mine === 'next'));
    if (r < 0) { const place = 1 + Math.max(...s.groups.map((_, g) => table(s, g).findIndex((q) => q.team === 0))); return s.round ? tx`Olet nyt lohkon sijalla ${place}. Kaksi parasta jatkaa.` : tx`Lohkon kaksi parasta pääsee jatkoon: ${low(roundName(tree[0].name))}.`; }
    if (r === tree.length - 1) return tx`Voittaja saa pokaalin: ${tx(TROPHIES[f.id].name)}.`;
    const side = tree[r].cells[tree[r].cells.findIndex((c) => c.mine === 'next') ^ 1].game!;
    return tx`Voittaja kohtaa: ${teamName(s, side.a)} tai ${teamName(s, side.b)}.`;
  }
  /** Turnauskaavio: vasemmalla lohkot, sitten pudotuspelit pokaaliin asti. Oma reitti on keltaisella ja seuraava ottelu kehystetty. */
  function bracketView(s: Season) {
    const f = formatOf(s), tree = bracket(s);
    const side = (c: Cell, k: 'a' | 'b') => {
      const p = c[k], g = c.game, over = g !== null && g.ga !== null, won = over && winnerOf(g) === p.team, own = c.mine === 'ahead' && !p.from && k === 'a';
      const name = p.team !== null ? teamName(s, p.team) : p.from ? tx`Lohko ${'ABCD'[p.from[0]]}, ${p.from[1] + 1}. sija` : own ? `${store.name}?` : '';
      return h('div', { class: `${p.team === 0 ? 'me' : ''}${over ? (won ? ' won' : ' lost') : ''}${p.team === null ? ' open' : ''}` }, h('span', { title: name || false }, name),
        over && h('b', {}, `${k === 'a' ? g.ga : g.gb}`));
    };
    const cell = (c: Cell, r: number) => {
      const g = c.game, how = g && g.ga !== null ? [g.pens ? tx('rl') : g.extra ? tx('ja') : '', g.sim ? 'sim' : ''].filter(Boolean).join(' ') : '';
      return h('li', { class: `${c.mine ? (c.mine === 'next' ? 'now' : c.mine) : ''}${c.mine && g && g.ga !== null && winnerOf(g) !== 0 ? ' out' : ''}${r === 0 ? ' first' : ''}` },
        h('div', { class: 'tie', 'aria-current': c.mine === 'next' ? 'step' : false }, side(c, 'a'), side(c, 'b'), how !== '' && h('i', {}, how)));
    };
    const groups = s.groups.map((ids, g) => h('div', { class: `group${ids.includes(0) ? ' own' : ''}` },
      h('table', {}, h('caption', {}, tx`Lohko ${'ABCD'[g]}`), h('tbody', {}, ...table(s, g).map((q, i) => h('tr', { class: `${q.team === 0 ? 'mine' : ''}${i === f.knockout / f.groups - 1 ? ' cut' : ''}` },
        h('td', {}, `${i + 1}.`), h('td', {}, teamName(s, q.team)), h('td', {}, `${q.gf}-${q.ga}`), h('td', { title: tx('Pisteet') }, String(q.points)))))),
      ids.includes(0) && h('ol', {}, ...s.rounds.filter((r) => !r.knockout).map((r) => {
        const q = r.games.find((x) => x.a === 0 || x.b === 0)!, now = q === myGame(s), home = q.a === 0;
        return h('li', { class: now ? 'now' : q.ga === null ? '' : 'played', 'aria-current': now ? 'step' : false }, h('span', {}, `${tx(home ? 'K#koti' : 'V#vieras')} ${teamName(s, opponentOf(q))}`), h('b', {}, now ? tx('Seuraava') : q.ga === null ? '' : `${home ? q.ga : q.gb}-${home ? q.gb : q.ga}`));
      }))));
    const champ = s.winner !== null;
    return h('div', { class: 'bracket', role: 'group', 'aria-label': tx('Turnauskaavio') },
      groups.length > 0 && h('section', { class: 'groups' }, h('h3', {}, tx('Lohkot')), h('div', {}, ...groups)),
      ...tree.map((r, i) => h('section', {}, h('h3', {}, roundName(r.name)), h('ol', {}, ...r.cells.map((c) => cell(c, i))))),
      h('section', { class: 'cup' }, h('h3', {}, tx('Mestari')), h('div', { class: s.winner === 0 ? 'mine' : '' }, trophy(f.id, 3), h('small', {}, tx(TROPHIES[f.id].name)), h('b', {}, champ ? teamName(s, s.winner!) : '?'))));
  }
  function tableView(s: Season, g: number) {
    const own = s.teams[0] < 0, game = own ? myGame(s) : null, foe = game && opponentOf(game); // seuraava vastustaja merkitään taulukkoon
    const f = formatOf(s), { up, down } = movesOf(f), through = f.knockout ? f.knockout / f.groups : up;
    return h('table', {}, h('caption', {}, !own ? tx(f.name) : s.groups.length > 1 ? tx`Lohko ${'ABCD'[g]}` : tx('Sarjataulukko')),
      h('thead', {}, h('tr', {}, ...['', tx('Joukkue'), tx('O'), tx('V'), tx('T'), tx('H'), tx('Maalit'), tx('P')].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...table(s, g).map((r, i) => h('tr', { class: `${own && r.team === 0 ? 'mine' : ''}${r.team === foe ? 'foe' : ''}${through && i === through - 1 ? ' cut' : ''}${down && i === f.size - down - 1 ? ' drop' : ''}`, title: r.team === foe ? tx('Seuraava vastustaja') : false },
        ...[`${i + 1}.`, teamName(s, r.team), r.played, r.won, r.drawn, r.lost, `${r.gf}-${r.ga}`, r.points].map((v) => h('td', {}, String(v)))))));
  }
  function roundView(s: Season, i: number) {
    const r = s.rounds[i];
    return h('table', { class: 'games' }, h('caption', {}, roundName(r.name)), h('tbody', {}, ...r.games.map((f) => h('tr', { class: f === myGame(s) ? 'mine now' : f.a === 0 || f.b === 0 ? 'mine' : '', 'aria-current': f === myGame(s) ? 'step' : false },
      h('td', {}, `${teamName(s, f.a)} - ${teamName(s, f.b)}`), h('td', {}, f.ga === null ? (f === myGame(s) ? tx('Seuraava') : '') : `${f.ga}-${f.gb}${f.pens ? ' rl' : f.extra ? ' ja' : ''}${f.sim ? ' sim' : ''}`)))));
  }

  /** Ihon ja hiusten väri: painallus vaihtaa seuraavaan. */
  function faceButtons(c: Card) {
    const one = (label: string, color: () => number, next: () => number) => {
      const b = h('button', { type: 'button', class: 'swatch', title: label, 'aria-label': label, style: `background:${hex(color())}`, onclick: () => { c.look = next(); b.style.background = hex(color()); commit(); } }); return b;
    };
    return h('span', { class: 'face' }, one(tx`Ihon väri: ${c.name}`, () => SKINS[skinOf(c.look)], () => lookOf((skinOf(c.look) + 1) % SKINS.length, hairOf(c.look))), one(tx`Hiusten väri: ${c.name}`, () => HAIRS[hairOf(c.look)], () => lookOf(skinOf(c.look), (hairOf(c.look) + 1) % HAIRS.length)));
  }
  /** Pelaajakortti: numero paidan väreissä, nimi, paikka ja tilastot. Oman joukkueen korteissa nimeä ja numeroa voi muokata. */
  function cardList(cards: Card[], kit: Kit, edit: boolean) {
    const numbers: HTMLInputElement[] = [];
    return h('div', { class: 'roster', style: `--shirt:${hex(kit.jersey)};--ink:${hex(inkOn(kit.jersey))}` }, ...cards.map((c, i) => {
      const no = edit ? h('input', { type: 'text', class: 'no', inputmode: 'numeric', maxlength: 2, value: c.number, 'aria-label': tx`${c.name}, numero`, onchange: () => {
        setNumber(cards, i, Number(numbers[i].value)); cards.forEach((q, k) => { numbers[k].value = String(q.number); }); commit(); // varattu numero vaihtaa paikkaa
      } }) as HTMLInputElement : h('div', { class: 'no' }, String(c.number));
      if (edit) numbers.push(no as HTMLInputElement);
      const place = i >= PLACES.length ? tx('Varapelaaja') : `${tx(PLACES[i])}${i === KEEPER_CARD ? '' : i < KEEPER_CARD ? tx(', 1. kenttä') : tx(', 2. kenttä')}`;
      return h('div', { class: 'card' }, no, h('div', {}, edit ? h('input', { type: 'text', class: 'name', maxlength: 22, value: c.name, 'aria-label': tx`Pelaajan ${c.number} nimi`,
        onchange: (e: Event) => { const t = e.target as HTMLInputElement; c.name = cleanPlayer(t.value, c.name); t.value = c.name; commit(); } }) : h('b', {}, c.name), h('small', {}, place, edit && faceButtons(c))),
        h('div', { class: 'stars', role: 'img', 'aria-label': tx`${skillText(playerStars(c.skill))} tähteä` }, starText(playerStars(c.skill))),
        h('dl', { class: 'skills' }, ...(i === KEEPER_CARD ? KEEPER_SKILLS : SKILLS).map((s, k) => h('div', { title: tx(s.info) }, h('dt', {}, tx(s.name)), h('dd', {}, skillText(c.skill[k]))))),
        h('dl', {}, ...((i === KEEPER_CARD ? [[tx('Ott'), c.games, tx('Ottelut')], [tx('T#torjunnat'), c.saves, tx('Torjunnat')], [tx('PM'), c.conceded, tx('Päästetyt maalit')], [tx('T%'), c.saves + c.conceded ? Math.round((100 * c.saves) / (c.saves + c.conceded)) : '-', tx('Torjuntaprosentti')]]
          : [[tx('Ott'), c.games, tx('Ottelut')], [tx('M'), c.goals, tx('Maalit')], [tx('S'), c.assists, tx('Syötöt')], [tx('L'), c.shots, tx('Laukaukset kohti maalia')], [tx('R'), c.steals, tx('Riistot')], [tx('K'), c.cuts, tx('Syötönkatkot')], [tx('B'), c.blocks, tx('Blokatut vedot')], [tx('J'), c.penalties, tx('Jäähyt')]]) as [string, string | number, string][])
          .map(([t, v, title]) => h('div', { title }, h('dt', {}, t), h('dd', {}, String(v))))));
    }));
  }
  const skillLegend = 'Tähdet ovat ominaisuuksien keskiarvo, 3 on perustaso.';
  const legend = 'Ott = ottelut, M = maalit, S = syötöt, L = laukaukset kohti maalia, R = riistot, K = syötönkatkot, B = blokit, J = jäähyt. Maalivahdilla T = torjunnat ja PM = päästetyt maalit.';
  function clubsView(): Child[] {
    return [
      h('h2', {}, tx('Joukkueet ja pelaajat')),
      h('label', { class: 'row' }, h('span', {}, tx('Joukkue')), h('select', { onchange: (e: Event) => { club = Number((e.target as HTMLSelectElement).value); render(true); } },
        ...clubOptions(club))),
      h('p', {}, tx`${tx(legend)} Vastustajien tilastot kertyvät otteluista sinua vastaan.`),
      h('p', {}, tx`Sarjataso: ${tx(DIVISIONS[RIVALS[club].division].name)}. Kotihallin lattia: ${low(tx(FLOORS[RIVALS[club].floor].name))}. Pelityyli: ${planName(RIVALS[club].style)}.`),
      h('p', {}, tx`Joukkueen tähdet: ${starsOf(store.rivals[club])}. ${tx(skillLegend)}`),
      cardList(store.rivals[club], RIVALS[club].kit, false),
      h('div', { class: 'foot' }, back()),
    ];
  }
  /** Kentälliset ja varapelaajat. Kaksi pelaajaa vaihtaa paikkaa, kun valitsee ensin toisen ja sitten toisen. */
  let moving = -1;
  function lineup(all: Card[], swap: (a: number, b: number) => void, extra?: (i: number) => Child) {
    const man = (i: number) => {
      const c = all[i], place = i >= PLACES.length ? tx('Vara') : tx(PLACES[i]), text = [h('b', {}, String(c.number)), h('span', {}, c.name, h('small', {}, place)), extra ? extra(i) : h('em', {}), h('i', { role: 'img', 'aria-label': tx`${skillText(playerStars(c.skill))} tähteä` }, starText(playerStars(c.skill)))];
      if (i === KEEPER_CARD) return h('div', { class: 'man' }, ...text);
      return h('button', { type: 'button', class: 'man', 'aria-pressed': moving === i ? 'true' : 'false', onclick: () => {
        if (moving < 0) moving = i; else { if (moving !== i) swap(moving, i); moving = -1; }
        render(true);
      } }, ...text);
    };
    return h('div', { class: 'lineup' }, ...([[tx('1. kenttä'), [0, 1, 2, 3, 4]], [tx('2. kenttä'), [6, 7, 8, 9, 10]], [tx('Maalivahti'), [KEEPER_CARD]], [tx('Varapelaajat'), all.map((_, i) => i).slice(PLACES.length)]] as const)
      .map(([name, slots]) => h('section', {}, h('h3', {}, name), ...slots.map(man))));
  }
  const swapOwn = (a: number, b: number) => { if (swapCards(store.roster, store.subs, a, b)) { for (const c of allCups(store)) swapScorers(c, a, b); swapScorers(store.seasons.league, a, b); swapScorers(store.seasons.career, a, b); commit(); } };
  const swapHint = () => h('p', { role: 'status' }, moving < 0 ? tx`Vaihda paikkoja valitsemalla kaksi pelaajaa peräkkäin. Varapelaajat pelaavat, jos vaihdat heidät kentälliseen tai joku loukkaantuu turnauksessa${LEAGUE ? tx(', sarjassa') : ''} tai uralla.` : tx('Valitse, kenen kanssa pelaaja vaihtaa paikkaa. Sama pelaaja uudelleen peruu.'));
  const UGLY = 'Tämä nimi ei käy, koska siinä on ruma sana. Keksi toinen nimi.';
  /** Ensimmäinen käynnistys: joukkueen nimi, peliasu ja arvotut pelaajat. Tallentuu vasta aloitusnapista. */
  let draft: { name: string; ugly: boolean; look: number; looks: typeof PRESETS; roster: Card[]; subs: Card[] } | null = null;
  const drawMen = () => { const all = drawTeam(); return { roster: all.slice(0, PLACES.length), subs: all.slice(PLACES.length) }; };
  function welcomeView(): Child[] {
    const d = (draft ??= { name: drawTeamName(), ugly: false, look: 0, looks: drawLooks(), ...drawMen() });
    const views = d.looks.map((s) => h('canvas', { width: 100, height: 70, 'aria-hidden': 'true' }) as HTMLCanvasElement);
    queueMicrotask(() => {
      d.looks.forEach((s, i) => {
        const c = views[i].getContext('2d')!; setKit('home', s.kit);
        ([[4, 'idle', 0], [2, 'run', 2]] as const).forEach(([dir, pose, frame], k) => c.drawImage(playerSprite({ team: 'home', hand: 1, number: 10, pose, dir, frame }), 28 + k * 46 - ANCHOR.x, 58 - ANCHOR.y));
      });
      setKit('home', store.kit); // taustalla pelaava joukkue säilyy ennallaan
    });
    const done = () => {
      d.ugly = isUgly(d.name);
      if (d.ugly) { render(true); root.querySelector<HTMLElement>('#club')?.focus(); return; }
      store.name = cleanName(d.name); Object.assign(store.kit, d.looks[d.look].kit); store.roster.splice(0, PLACES.length, ...d.roster); store.subs.splice(0, store.subs.length, ...d.subs);
      store.setup = true; draft = null; moving = -1; commit(); go('main');
    };
    return [
      h('h2', {}, tx('Tervetuloa! Perusta oma joukkue')), flags(),
      h('form', { class: 'row', onsubmit: (e: Event) => { e.preventDefault(); done(); } }, h('label', { for: 'club' }, tx('Joukkueen nimi')), h('div', { class: 'opts' }, h('input', { type: 'text', id: 'club', maxlength: 20, value: d.name, placeholder: tx('Oma joukkue'), autocomplete: 'off',
        oninput: (e: Event) => { d.name = (e.target as HTMLInputElement).value; } }), button(tx('Arvo nimi'), () => { d.name = drawTeamName(d.name); d.ugly = false; render(true); }))),
      d.ugly && h('p', { class: 'warn', role: 'alert' }, tx(UGLY)),
      h('div', { class: 'looks', role: 'group', 'aria-label': tx('Peliasu') }, ...d.looks.map((s, i) => h('button', { type: 'button', 'aria-pressed': d.look === i ? 'true' : 'false', onclick: () => { d.look = i; render(true); } }, views[i], tx(s.name)))),
      h('p', {}, tx('Asun värit ja kuviot voit myöhemmin muokata mieleisiksesi: Oma joukkue, Peliasu. Siellä on myös 16 muuta valmista asua.')),
      h('p', {}, tx`Joukkueen tähdet: ${starsOf(d.roster)}. Nimiä ja numeroita voit muokata myöhemmin kohdassa Oma joukkue.`),
      lineup([...d.roster, ...d.subs], (a, b) => swapCards(d.roster, d.subs, a, b)), swapHint(),
      !stored && h('p', { class: 'warn' }, tx('Selain ei salli tallennusta: valinnat unohtuvat, kun suljet sivun.')),
      h('div', { class: 'foot' }, button(tx('Arvo uudet pelaajat'), () => { Object.assign(d, drawMen()); moving = -1; render(true); }), button(tx('Valmis'), done, 'go')),
    ];
  }
  let refused = false; // rumaa nimeä ei otettu käyttöön
  function teamView(): Child[] {
    const kit = store.kit, canvas = h('canvas', { class: 'kit', width: 272, height: 74, role: 'img', 'aria-label': tx('Asun esikatselu') }) as HTMLCanvasElement;
    const paint = () => {
      const c = canvas.getContext('2d')!; c.clearRect(0, 0, canvas.width, canvas.height);
      const poses = [[4, 'idle', 0], [12, 'idle', 0], [2, 'run', 2], [15, 'sprint', 6]] as const;
      poses.forEach(([dir, pose, frame], i) => c.drawImage(playerSprite({ team: 'home', hand: 1, number: 10, pose, dir, frame }), 34 + i * 66 - ANCHOR.x, 60 - ANCHOR.y));
    };
    const change = () => {
      commit(); paint();
    };
    const part = (name: string, key: 'jersey' | 'second' | 'sleeves' | 'shorts' | 'socks') => {
      const input = h('input', { type: 'color', value: hex(kit[key]), 'aria-label': tx`${name}, oma väri`, oninput: (e: Event) => { kit[key] = parseInt((e.target as HTMLInputElement).value.slice(1), 16); mark(); change(); } }) as HTMLInputElement;
      const dots = SWATCHES.map((c) => h('button', { type: 'button', class: 'dot', style: `background:${hex(c)}`, 'aria-label': `${name} ${hex(c)}`, onclick: () => { kit[key] = c; input.value = hex(c); mark(); change(); } }));
      const mark = () => dots.forEach((d, i) => d.setAttribute('aria-pressed', SWATCHES[i] === kit[key] ? 'true' : 'false'));
      mark();
      return h('div', { class: 'row' }, h('span', {}, name), h('div', { class: 'opts' }, ...dots, input));
    };
    const use = (k: Kit) => { Object.assign(kit, k); };
    const players = tab === 'players';
    if (!players) queueMicrotask(paint);
    return [
      h('h2', {}, tx('Oma joukkue')),
      h('label', { class: 'row' }, h('span', {}, tx('Nimi')), h('input', { type: 'text', maxlength: 20, value: store.name, onchange: (e: Event) => { const t = e.target as HTMLInputElement; refused = isUgly(t.value); if (!refused) store.name = cleanName(t.value); t.value = store.name; commit(); render(true); } })),
      refused && h('p', { class: 'warn', role: 'alert' }, tx(UGLY)),
      floorRow(),
      choice(tx('Muokkaa'), [{ value: 'players' as const, name: tx('Pelaajat') }, { value: 'kit' as const, name: tx('Peliasu') }], tab, (v) => { tab = v; confirm = false; moving = -1; refused = false; }),
      ...(players ? [] : [canvas,
      h('div', { class: 'row' }, h('span', {}, tx('Valmiit asut')), h('div', { class: 'opts' }, ...PRESETS.map((p) => button(tx(p.name), () => { use(p.kit); commit(); render(true); })))),
      choice(tx('Kuvio'), PATTERNS.map((p) => ({ value: p.id, name: tx(p.name) })), kit.pattern, (v) => { kit.pattern = v; }),
      hasWidth(kit.pattern) && choice(tx('Raidat'), [{ value: false, name: tx('Kapeat') }, { value: true, name: tx('Leveät') }], kit.wide, (v) => { kit.wide = v; }),
      part(tx('Paita'), 'jersey'), part(kit.pattern === 'plain' ? tx('Hihansuut') : tx('Kuvion väri'), 'second'), part(tx('Hihat'), 'sleeves'), part(tx('Housut'), 'shorts'), part(tx('Sukat'), 'socks')]),
      players && h('p', {}, tx`Nimeä ja numeroa voi muokata. ${tx(legend)}`),
      players && h('p', {}, tx`Joukkueen perustaso: ${starsOf(store.roster)} (varapelaajia ei lasketa). ${tx(skillLegend)} ${LEAGUE ? tx('Uusi turnaus ja sarja alkavat perustasolta, ja pelaajat kehittyvät niiden aikana.') : tx('Uusi turnaus alkaa perustasolta, ja pelaajat kehittyvät sen aikana.')} Uralla on oma tasonsa.`),
      players && lineup([...store.roster, ...store.subs], swapOwn), players && swapHint(),
      players && cardList([...store.roster, ...store.subs], kit, true),
      h('div', { class: 'foot' }, back(),
        players && button(tx('Arvo uudet nimet'), () => { const all = [...store.roster, ...store.subs]; drawPeople().forEach((p, i) => { Object.assign(all[i], p); }); commit(); render(true); }),
        players && button(confirm ? tx('Vahvista: tilastot nollataan') : tx('Nollaa tilastot'), () => { if (confirm) { clearStats(store.roster); clearStats(store.subs); commit(); } confirm = !confirm; render(true); }, confirm ? 'danger' : '')),
    ];
  }

  // ---------- Piirto ja ohjaus ----------
  const items = () => Array.from(root.querySelectorAll<HTMLElement>('button:enabled,select,input'));
  /** Näkymä vierii ruudun keskellä. Takaisin- ja aloitusnapit ovat aina samassa paikassa valikon oikealla puolella, kapeassa ikkunassa sen yläpuolella. */
  let pane = h('div', { class: 'pane' });
  function render(keep: boolean) {
    // Kohdistus säilyy samassa kohdassa. Yläpuolen nappien määrä voi muuttua, joten näkymän napit lasketaan erikseen
    const had = document.activeElement as HTMLElement, docked = !!had?.closest('.dock'), group = () => items().filter((q) => !!q.closest('.dock') === docked);
    const at = keep ? group().indexOf(had) : -1, top = keep ? pane.scrollTop : 0;
    if (!keep) dropping = null;
    const parts = views[screen](), foot = parts.find((c): c is HTMLElement => c instanceof HTMLElement && c.classList.contains('foot'));
    if (foot && home === 'main' && target() !== 'main') foot.querySelector('.back')?.after(button(tx('Päävalikko'), () => go('main'), 'back'));
    if (foot) { // Takaisin ylimpänä, sen alla eteenpäin vievä ja sitten muut. Puuttuvan paikka jää tyhjäksi, jotta toinen ei siirry
      const all = Array.from(foot.children), first = foot.querySelector('.back'), go = foot.querySelector('.go'), gap = (cls: string) => h('span', { class: `gap ${cls}` });
      foot.replaceChildren(first ?? gap('one'), go ?? gap('two'), ...all.filter((c) => c !== first && c !== go));
    }
    pane = h('div', { class: 'pane' }, h('div', { class: `panel ${screen}` }, ...parts.filter((c) => c !== foot)));
    root.replaceChildren(...(foot ? [h('div', { class: 'dock' }, foot)] : []), pane);
    pane.scrollTop = top;
    const tree = root.querySelector('.bracket'), now = tree?.querySelector('[aria-current]'); // kapealla ruudulla oma ottelu näkyviin
    if (tree && now) tree.scrollLeft += now.getBoundingClientRect().right - tree.getBoundingClientRect().right + 24;
    ((at >= 0 && group()[at]) || root.querySelector<HTMLElement>('.cuplist .play') || (root.querySelector('.cuptop,.cuplist') && root.querySelector<HTMLElement>('.dock .go')) || (root.querySelector<HTMLElement>('.tabs [aria-pressed=true]') ?? root.querySelector<HTMLElement>('.go:enabled') ?? items().find((q) => pane.contains(q)) ?? items()[0]))?.focus({ preventScroll: true });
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
    if (e.key === 'Escape' && screen !== home && !typing) { e.preventDefault(); e.stopImmediatePropagation(); goBack(); return; }
    const el = document.activeElement as HTMLElement, text = el instanceof HTMLInputElement || el instanceof HTMLSelectElement;
    const by = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!by || (text && !(e.key.match(/Up|Down/) && (el instanceof HTMLInputElement || closed(el))))) return;
    e.preventDefault();
    move(e.key, by);
  });
  // Rulla vierittää valikkoa myös sen vieressä
  root.addEventListener('wheel', (e) => { if (!pane.contains(e.target as Node)) pane.scrollTop += e.deltaY; }, { passive: true });
  let left: HTMLElement | null = null; // näkymän viimeksi valittu nappi, johon vieressä olevista napeista palataan
  /** Kiinni oleva lista: ylös ja alas siirtyvät ohi, sivunuolet vaihtavat valintaa. Avattua listaa nuolet selaavat, samoin selaimessa, joka ei kerro tilaa. */
  const closed = (el: HTMLElement) => { try { return !el.matches(':open'); } catch { return false; } };
  /** Kohdistus seuraavaan nappiin tai riviin. */
  function move(key: string, by: number) {
    const list = items();
    let i = list.indexOf(document.activeElement as HTMLElement);
    if (i < 0 && by < 0) i = 0;
    const row = (n: number) => list[n]?.closest('.opts,.tabs') ?? list[n], was = list[i], dock = root.querySelector<HTMLElement>('.dock');
    if (was && !was.closest('.dock')) left = was;
    // Napit ovat valikon oikealla puolella: rivin lopusta oikealle niihin ja vasemmalle takaisin
    if (was && dock && dock.getBoundingClientRect().left >= pane.getBoundingClientRect().right - 2) {
      const box = was.getBoundingClientRect(), near = list[i + 1]?.getBoundingClientRect(), beside = near && near.left > box.left && near.top < box.bottom && near.bottom > box.top;
      if (was.closest('.dock')) {
        if (key === 'ArrowRight') return;
        if (key === 'ArrowLeft') { (left && pane.contains(left) ? left : list.find((q) => pane.contains(q)))?.focus(); return; }
      } else if (key === 'ArrowRight' && !beside) { (dock.querySelector<HTMLElement>('.go:enabled') ?? dock.querySelector<HTMLElement>('button:enabled'))?.focus(); return; }
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') { const from = row(i); do i += by; while (list[i] && row(i) === from); } // seuraava rivi
    else i += by;
    // Pitkä teksti tai taulukko ilman nappeja: nuolet vierittävät näkymää, ennen kuin kohdistus siirtyy sen ohi
    const above = !!was?.closest('.dock') || (!!was && was.getBoundingClientRect().bottom < pane.getBoundingClientRect().top);
    if (key === 'ArrowDown' && !list[i] && pane.scrollTop + pane.clientHeight < pane.scrollHeight - 2) { pane.scrollTop += 150; return; }
    if (key === 'ArrowUp' && above && !(was?.closest('.dock') && list[i]) && pane.scrollTop > 0) { pane.scrollTop -= 150; return; }
    if (key === 'ArrowUp' && list[i]?.closest('.dock') && !was?.closest('.dock')) pane.scrollTop = 0;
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
    askFull(then: (on: boolean) => void) { answer = then; asked = true; go('start'); },
    /** Läpinäkyvä valikko pelin päälle: tauko tai erätauko. */
    pause(head: string, text = '', end = tx('Lopeta ottelu'), tactics = false) { home = 'pause'; plans = tactics; title = head; detail = text; leave = end; root.hidden = false; document.body.classList.remove('menu'); document.body.classList.add('pausing'); go('pause'); },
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
      if (waiting) { waiting = null; render(true); } else if (screen === 'pause') resume(); else if (screen !== home) goBack();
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
      const now = pressedNow(p), s = padSetup(store, p), line = root.querySelector('.live'), text = now.length ? tx`Painettuna: ${now.map((k) => bindName(p, k, s.kind)).join(', ')}` : tx('Paina nappeja: ne syttyvät alla.');
      if (line && line.textContent !== text) line.textContent = text;
      root.querySelectorAll<HTMLElement>('[data-pad]').forEach((b) => b.classList.toggle('lit', s.binds[b.dataset.pad as PadAction].some((k) => now.includes(k))));
    },
    get isAsking() { return asking !== null; },
    /** Odottaa uutta näppäintä: Esc peruu sen. */
    get isBinding() { return waiting !== null; },
    close() { root.hidden = true; waiting = null; asking = null; document.body.classList.remove('menu', 'pausing'); },
    seasonEnd, hurtText,
    get isOpen() { return !root.hidden; },
  };
}
