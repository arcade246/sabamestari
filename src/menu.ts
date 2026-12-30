// Aloitusnäkymä ja valikot. Tietää valinnoista ja turnauksista, itse ottelun käynnistää main.ts.
import { BOARDS, FLOORS } from './config.ts';
import { ANCHOR, playerSprite, setKit } from './playerSprites.ts';
import { LEVELS, type Level } from './sim.ts';
import { FORMATS, createSeason, formatOf, myGame, opponentOf, scorers, simulateMine, table, winChance, type Kind, type Season } from './season.ts';
import { ACTIONS, DEFAULT_KEYS, bind, helpLines, keyName, type Action } from './keys.ts';
import { KEEPER_CARD, PLACES, cleanPlayer, clearStats, defaultRoster, drawNames, setNumber, type Card } from './players.ts';
import { P2P, cleanCode } from './p2p.ts';
import { SHOWN } from './view.ts';
import { CORNERS, DRILLS, TOTALS } from './drill.ts';
import { VOLUMES, ADS, LEVEL_IDS, SPEED_IDS, SLOW, TIMES, VENUES, cleanName, defaultTimes, type Store } from './store.ts';
import type { Lobby, Options } from './room.ts';
import { PATTERNS, PRESETS, STARTERS, RIVALS, SWATCHES, hasWidth, hex, inkOn, type Kit } from './teams.ts';

export type Launch = { kind: 'single' } | { kind: 'drill' } | { kind: 'duel'; via: 'lan' | 'host' } | { kind: 'duel'; via: 'join'; code: string } | { kind: Kind };
type Deps = { store: Store; save: () => boolean; apply: () => void; play: (launch: Launch) => void; resume: () => void; shownNow: () => number; quit: () => void; lan: boolean; lobbySend: (m: { t: 'set'; options: Partial<Options> } | { t: 'ok'; on: boolean }) => void };
type Screen = 'main' | 'single' | 'drill' | 'cup' | 'league' | 'team' | 'clubs' | 'settings' | 'keys' | 'pause' | 'lobby' | 'start' | 'friend' | 'welcome';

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
  easy: 'Rauhallinen vauhti, vastustaja antaa tilaa ja pallo on helppo riistää.',
  normal: 'Hieman hitaampi peli ja tasainen vastus.',
  hard: 'Täysi vauhti ja täysi vastus.',
  extreme: 'Vaikean vauhti, mutta kaikki on kovempaa: tarkat tuomarit, nopea väsyminen, paremmat maalivahdit ja vastustaja, joka karvaa tappiolla joukolla.',
};

export function createMenu({ store, save, apply, play, resume, shownNow, quit, lan, lobbySend }: Deps) {
  const root = document.querySelector<HTMLElement>('#menu')!;
  let screen: Screen = 'main', picking = false, confirm = false, club = 0, tab: 'players' | 'kit' = 'players', chosen: Record<Kind, string> = { cup: 'cup8', league: 'sarja6' };
  let sure = false, news = '', board: 'games' | 'points' = 'games', mineOnly = false; // simuloinnin vahvistus ja tulos, turnauksen näkymä, pörssin rajaus
  let stored = true, home: 'main' | 'pause' | 'lobby' = 'main', lobby: Lobby | null = null, title = '', detail = '', leave = '';
  let code = '', typed = recall(), trouble = ''; // kaksinpelin koodi: oma ja kaverilta saatu
  let answer: (on: boolean) => void = () => {};
  let waiting: Action | null = null; // toiminto, jolle odotetaan uutta näppäintä
  const commit = () => { stored = save(); apply(); };

  function go(next: Screen) {
    screen = next === 'main' && !store.setup ? 'welcome' : next; // ensimmäisellä kerralla tehdään ensin oma joukkue
    picking = false; confirm = false; sure = false; news = ''; waiting = null; render(false); }
  const button = (text: string, onclick: () => void, cls = '') => h('button', { onclick, class: cls, type: 'button' }, text);
  /** Rivi vaihtoehtoja, joista yksi on valittuna. */
  function choice<T>(label: string, options: { value: T; name: string }[], value: T, set: (v: T) => void, locked = false) {
    return h('div', { class: 'row', role: 'group', 'aria-label': label }, h('span', {}, label),
      h('div', { class: 'opts' }, ...options.map((o) => h('button', { type: 'button', disabled: locked, 'aria-pressed': o.value === value ? 'true' : 'false',
        onclick: () => { set(o.value); commit(); render(true); } }, o.name))));
  }
  const levelRow = () => choice('Vaikeustaso', LEVEL_IDS.map((l) => ({ value: l, name: LEVELS[l].name })), store.level, (v) => { store.level = v; });
  const minutesRow = () => choice('Erän pituus', [1, 2, 3].map((m) => ({ value: m, name: `${m} min` })), store.minutes, (v) => { store.minutes = v; });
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
        button(store.seasons.cup && store.seasons.cup.winner === null ? 'Jatka turnausta' : 'Turnaus', () => go('cup'), 'big'),
        button(store.seasons.league && store.seasons.league.winner === null ? 'Jatka sarjaa' : 'Sarja', () => go('league'), 'big'),
        button('Kaksinpeli', () => { trouble = ''; go('friend'); }, 'big'),
        button('Harjoittelu', () => go('drill'), 'big'),
        button('Oma joukkue', () => go('team')), button('Joukkueet ja pelaajat', () => go('clubs')), button('Asetukset', () => go('settings')), button('Näppäimet', () => go('keys'))),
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
    friend: () => {
      const join = () => { const c = cleanCode(typed); if (c) { recall(c); play({ kind: 'duel', via: 'join', code: c }); } else { trouble = `Koodissa on ${P2P.length} merkkiä. Tarkista se kaverilta.`; render(true); } };
      return [
        h('h2', {}, 'Kaksinpeli'), trouble !== '' && h('p', { class: 'warn', role: 'alert' }, trouble),
        h('p', {}, 'Pelaa kaverin kanssa netin yli, kumpikin omalla koneellaan. Toinen luo pelin ja kertoo koodin, toinen liittyy sillä.'),
        h('div', { class: 'list' }, button('Luo peli', () => play({ kind: 'duel', via: 'host' }), 'big go')),
        h('form', { class: 'join', onsubmit: (e: Event) => { e.preventDefault(); join(); } },
          h('label', { for: 'code' }, 'Kaverin koodi'),
          h('input', { type: 'text', id: 'code', value: typed, maxlength: 9, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', oninput: (e: Event) => { typed = (e.target as HTMLInputElement).value; } }),
          h('button', { type: 'submit' }, 'Liity peliin')),
        lan && h('div', { class: 'list' }, button('Kotiverkossa ilman koodia', () => play({ kind: 'duel', via: 'lan' }))),
        h('p', {}, 'Koneiden välille avataan suora yhteys, joten jaa koodi vain tutulle.'),
        h('div', { class: 'foot' }, back()),
      ];
    },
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
      h('div', { class: 'list' }, button('Jatka peliä', resume, 'big go'), button('Asetukset', () => go('settings')), button('Näppäimet', () => go('keys')), button(leave, quit)),
    ],
    settings: () => [
      h('h2', {}, 'Asetukset'), ...(home === 'main' ? [levelRow(), h('p', {}, LEVEL_INFO[store.level]), minutesRow(),
        ...TIMES.map((t) => stepper(t.name, store.times[t.id], store.times[t.id] ? `${store.times[t.id]} s` : 'Pois', t.min, t.max, t.step, (v) => { store.times[t.id] = v; })),
        h('div', { class: 'row' }, h('span', {}), h('div', { class: 'opts' }, button('Palauta oletusajat', () => { store.times = defaultTimes(); commit(); render(true); })))] : []),
      shownRow(),
      h('p', {}, `Osuus kentän pituudesta. Tässä ikkunassa näkyy nyt noin ${shownNow()} %.${store.shown && shownNow() > store.shown + 3 ? ' Lähemmäs ei pääse, koska kentän on mahduttava leveyteen.' : ''}`),
      choice('Äänet', [0, ...VOLUMES].map((v) => ({ value: v, name: v ? `${v} %` : 'Pois' })), store.muted ? 0 : store.volume, (v) => { store.muted = v === 0; if (v) store.volume = v; }),
      choice('Vedot', SHOTS, store.fast, (v) => { store.fast = v; }),
      choice('Maalin hidastus', SLOW.map((v) => ({ value: v, name: v ? `${v} %` : 'Pois' })), store.slow, (v) => { store.slow = v; }),
      choice('Vaihdot', [{ value: true, name: 'Automaattinen' }, { value: false, name: `Itse (${keyName(store.keys.change)})` }], store.autoLines, (v) => { store.autoLines = v; }),
      floorRow(),
      choice('Laita', BOARDS.map((f, i) => ({ value: i, name: f.name })), store.board, (v) => { store.board = v; }),
      choice('Mainokset', yesNo, store.ads, (v) => { store.ads = v; }, !ADS),
      choice('Näppäinohje pelissä', yesNo, store.help, (v) => { store.help = v; }),
      h('p', {}, home === 'main' ? 'Jäähy ja loppuaika ovat todellisia sekunteja. Kesken olevassa turnauksessa ja sarjassa säilyvät niiden alussa valitut vaikeustaso ja erän pituus.' : 'Vaikeustason ja ajat voi vaihtaa vain päävalikossa.'),
      h('div', { class: 'foot' }, back()),
    ],
    keys: () => [
      h('h2', {}, 'Näppäimet'), h('p', {}, 'Valitse toiminto ja paina uutta näppäintä. Jos näppäin on jo käytössä, toiminnot vaihtavat paikkaa.'),
      h('div', { class: 'binds' }, ...ACTIONS.map((a) => h('button', { type: 'button', class: waiting === a.id ? 'wait' : '', onclick: () => { waiting = a.id; render(true); } },
        h('span', {}, a.name), h('b', {}, waiting === a.id ? 'Paina näppäintä...' : keyName(store.keys[a.id])!)))),
      h('div', { class: 'keys' }, ...helpLines(store.keys).map((t) => h('div', {}, t))),
      h('div', { class: 'foot' }, back(), button('Palauta oletukset', () => { store.keys = { ...DEFAULT_KEYS }; waiting = null; commit(); render(true); })),
    ],
  };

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
      !l.foe && code !== '' && h('p', {}, 'Kerro kaverille tämä koodi. Hän avaa pelin, valitsee Kaksinpeli ja kirjoittaa koodin:'),
      !l.foe && code !== '' && h('p', { class: 'url code' }, code),
      !l.foe && code === '' && h('p', {}, l.urls.length ? 'Avaa toisella koneella tämä osoite ja valitse päävalikosta Kaksinpeli:' : 'Avaa peli toisessa ikkunassa ja valitse päävalikosta Kaksinpeli.'),
      !l.foe && l.urls.length > 0 && h('p', { class: 'url' }, l.urls.join('  tai  ')),
      row('Erän pituus', [1, 2, 3].map((m) => ({ value: m, name: `${m} min` })), o.minutes, (minutes) => ({ minutes })),
      row('Pelin nopeus', SPEED_IDS.map((v) => ({ value: v, name: SPEEDS[v] })), o.level, (level) => ({ level })),
      row('Vedot', SHOTS, o.fast, (fast) => ({ fast })),
      row('Maalin hidastus', SLOW.map((v) => ({ value: v, name: v ? `${v} %` : 'Pois' })), o.slow, (slow) => ({ slow })),
      h('p', {}, l.host ? 'Sinä valitset asetukset. Muutos peruu molempien kuittaukset.' : 'Ottelun luoja valitsee asetukset.'),
      shownRow(), h('p', {}, 'Kentästä näkyy koskee vain omaa näyttöäsi, joten kumpikin valitsee sen itse.'),
      h('div', { class: 'foot' }, button('Päävalikko', quit, 'back'), button('Asetukset', () => go('settings')), button('Näppäimet', () => go('keys')),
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
        h('div', { class: 'cards' }, ...FORMATS.filter((f) => f.kind === kind).map((f) =>
          h('button', { type: 'button', 'aria-pressed': chosen[kind] === f.id ? 'true' : 'false', onclick: () => { chosen[kind] = f.id; render(true); } }, h('b', {}, f.name), h('small', {}, f.info)))),
        levelRow(), minutesRow(),
        h('div', { class: 'foot' }, button('Takaisin', () => (s ? go(kind) : go('main')), 'back'),
          button(`Aloita ${word}`, () => { store.seasons[kind] = createSeason(chosen[kind], store.level, store.minutes, Math.floor(Math.random() * 2147483000)); commit(); go(kind); }, 'go')),
      ];
    }
    const f = formatOf(s), game = myGame(s), round = s.rounds[s.round], done = s.winner !== null;
    const next = game ? h('div', { class: 'next' }, h('small', {}, round.name), h('b', {}, `${teamName(s, game.a)} - ${teamName(s, game.b)}`),
      h('small', {}, `${game.a === 0 ? 'Kotiottelu' : 'Vierasottelu'}. Vastustajan taso ${stars(RIVALS[s.teams[opponentOf(game)]].rating)}`))
      : h('div', { class: 'next' }, h('small', {}, done && s.winner === 0 ? 'Voitit mestaruuden!' : 'Mestari'), h('b', {}, done ? teamName(s, s.winner!) : ''), bestScorer(s));
    const views = choice('Näytä', [{ value: 'games' as const, name: 'Ottelut' }, { value: 'points' as const, name: 'Pistepörssi' }], board, (v) => { board = v; });
    const simulate = () => {
      if (!sure) { sure = true; confirm = false; render(true); return; }
      const g = simulateMine(s)!; sure = false; news = `Simuloitu: ${teamName(s, g.a)} ${g.ga} - ${g.gb} ${teamName(s, g.b)}${g.extra ? ' jatkoajalla' : ''}`;
      commit(); render(true);
    };
    return [
      h('h2', {}, f.name), h('p', {}, `${f.info}. ${LEVELS[s.level].name}, erä ${s.minutes} min.`), news !== '' && h('p', { class: 'mid', role: 'status' }, news), next, views,
      ...(board === 'points' ? pointsView(s) : [h('div', { class: 'tables' }, ...s.groups.map((_, g) => tableView(s, g)), ...s.rounds.map((r, i) => (i <= s.round && (r.knockout || i >= s.round - 1) ? roundView(s, i) : null)).reverse())]),
      h('div', { class: 'foot' }, button('Takaisin', () => go('main'), 'back'),
        done ? null : button(confirm ? 'Vahvista: tulokset poistuvat' : `Lopeta ${word}`, () => {
          if (!confirm) { confirm = true; sure = false; render(true); return; }
          store.seasons[kind] = null; commit(); go(kind);
        }, confirm ? 'danger' : ''),
        game && button(sure ? `Vahvista simulointi: voitto ${Math.round(winChance(s, game) * 100)} %` : 'Simuloi', simulate, sure ? 'danger' : ''),
        done ? button(kind === 'cup' ? 'Uusi turnaus' : 'Uusi sarja', () => { picking = true; render(false); }, 'go') : button('Pelaa ottelu', () => play({ kind }), 'go')),
    ];
  }
  const cardOf = (s: Season, team: number, slot: number) => (s.teams[team] < 0 ? store.roster : store.rivals[s.teams[team]])[slot];
  function bestScorer(s: Season): Child {
    const [q] = scorers(s);
    return q && q.points > 0 && h('small', {}, `Pistepörssin voittaja: ${cardOf(s, q.team, q.slot).name} (${teamName(s, q.team)}) ${q.goals}+${q.assists}=${q.points}`);
  }
  /** Pistepörssi: koko sarjan 20 parasta tai koko oma joukkue. */
  function pointsView(s: Season): Child[] {
    const f = formatOf(s), rows = (mineOnly ? scorers(s, 0) : scorers(s).filter((q) => q.points > 0).slice(0, 20)), league = f.kind === 'league';
    return [
      choice('Pelaajat', [{ value: false, name: league ? 'Koko sarja' : 'Koko turnaus' }, { value: true, name: 'Oma joukkue' }], mineOnly, (v) => { mineOnly = v; }),
      rows.length ? h('table', { class: 'scorers' }, h('thead', {}, h('tr', {}, ...[['', 'Sija'], ['Pelaaja', ''], ['Joukkue', ''], ['O', 'Ottelut'], ['M', 'Maalit'], ['S', 'Syötöt'], ['P', 'Pisteet']].map(([t, title]) => h('th', { scope: 'col', title: title || false }, t)))),
        h('tbody', {}, ...rows.map((q, i) => h('tr', { class: q.team === 0 && !mineOnly ? 'mine' : '' },
          ...[`${i + 1}.`, cardOf(s, q.team, q.slot).name, teamName(s, q.team), q.games, q.goals, q.assists, q.points].map((v) => h('td', {}, String(v))))))) : h('p', {}, 'Pistepörssi alkaa ensimmäisestä pelatusta kierroksesta.'),
      h('p', {}, `O = ottelut, M = maalit, S = syötöt, P = pisteet.${league && f.knockout ? ' Mukana on vain runkosarja.' : ''}${s.since ? ` Laskettu ${s.since + 1}. kierroksesta alkaen, koska aiempien otteluiden tekijät eivät ole tallessa.` : ''}`),
    ];
  }
  function tableView(s: Season, g: number) {
    const f = formatOf(s), through = f.knockout ? f.knockout / f.groups : 0;
    return h('table', {}, h('caption', {}, s.groups.length > 1 ? `Lohko ${'ABCD'[g]}` : 'Sarjataulukko'),
      h('thead', {}, h('tr', {}, ...['', 'Joukkue', 'O', 'V', 'T', 'H', 'Maalit', 'P'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...table(s, g).map((r, i) => h('tr', { class: `${r.team === 0 ? 'mine' : ''}${through && i === through - 1 ? ' cut' : ''}` },
        ...[`${i + 1}.`, teamName(s, r.team), r.played, r.won, r.drawn, r.lost, `${r.gf}-${r.ga}`, r.points].map((v) => h('td', {}, String(v)))))));
  }
  function roundView(s: Season, i: number) {
    const r = s.rounds[i];
    return h('table', { class: 'games' }, h('caption', {}, r.name), h('tbody', {}, ...r.games.map((f) => h('tr', { class: f.a === 0 || f.b === 0 ? 'mine' : '' },
      h('td', {}, `${teamName(s, f.a)} - ${teamName(s, f.b)}`), h('td', {}, f.ga === null ? '' : `${f.ga}-${f.gb}${f.extra ? ' ja' : ''}${f.sim ? ' sim' : ''}`)))));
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
    (at >= 0 ? items()[at] : root.querySelector<HTMLElement>('.go') ?? items()[0])?.focus({ preventScroll: true });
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
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text';
    if (screen === 'pause' && !e.repeat && (e.code === 'Escape' || e.code === store.keys.pause)) { e.preventDefault(); e.stopImmediatePropagation(); resume(); return; }
    if (e.key === 'Escape' && screen !== home && !typing) { e.preventDefault(); e.stopImmediatePropagation(); go(home); return; }
    const el = document.activeElement as HTMLElement, list = items(), text = el instanceof HTMLInputElement || el instanceof HTMLSelectElement;
    const by = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!by || (text && !(el instanceof HTMLInputElement && e.key.match(/Up|Down/)))) return;
    e.preventDefault();
    let i = list.indexOf(el);
    const row = (n: number) => list[n]?.closest('.opts') ?? list[n];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const from = row(i); do i += by; while (list[i] && row(i) === from); } // seuraava rivi
    else i += by;
    list[(i + list.length) % list.length]?.focus();
  });

  root.addEventListener('pointerdown', () => { if (waiting) { waiting = null; render(true); } });
  return {
    open(next: Screen = 'main') { home = 'main'; root.hidden = false; document.body.classList.add('menu'); document.body.classList.remove('pausing'); go(next); },
    /** Piirrä valikko uudelleen, jos asetus muuttui muualta. */
    refresh() { if (screen === 'settings' && !root.hidden) render(true); },
    /** Kaksinpelin valinta. text = miksi edellinen yritys ei onnistunut. */
    friend(text: string) { trouble = text; go('friend'); },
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
    close() { root.hidden = true; waiting = null; document.body.classList.remove('menu', 'pausing'); },
    get isOpen() { return !root.hidden; },
  };
}
