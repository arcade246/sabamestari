import { BOARDS, FLOORS, GOAL, PX, PY, RINK, SPRITE, VIEW_H } from './config.ts';
import { STAFF_X, STAFF_Y, ARENA, GOAL_ANCHOR, buildArena, buildGoal, type Arena } from './rink.ts';
import { ANCHOR, DIRS, RUN_FRAMES, playerSprite, setFaces, setKit, type Arm, type Pose } from './playerSprites.ts';
import { BenchView, hop, type Walker } from './bench.ts';
import { PAD, PadReader, padKey, type Raw } from './pad.ts';
import { createMenu, padSetup, type Launch, type PadInfo } from './menu.ts';
import type { Seats } from './seats.ts';
import { formatOf, verdict, lastGame, myGame, opponentOf, recordGame, type Lines, type Season } from './season.ts';
import { helpLines, keyName, setLetters } from './keys.ts';
import { Buf, textWidth } from './raster.ts';
import { REPLAY, Replay, type Scene } from './replay.ts';
import { led } from './led.ts';
import { Netting, sway } from './netting.ts';
import { addMatch, shortName, type Card, renameRivals } from './players.ts';
import { VERDICTS, createDrill, drillName, stepDrill, summary, isDone, type Drill } from './drill.ts';
import { JANITOR, Janitor } from './janitor.ts';
import { LANGS, setLang, tx } from './lang.ts';
import { Fire, puffLook } from './fire.ts';
import { Ears, mood } from './cues.ts';
import { Sound } from './sound.ts';
import { partyMove } from './party.ts';
import { Smooth } from './smooth.ts';
import { Ceremony, MEDALS, PARTY, bestPlayer, merits, type Actor, type Prize } from './ceremony.ts';
import { Net, type Phase } from './net.ts';
import { GuestTable, HostTable, type Reason } from './p2p.ts';
import type { Lobby, ServerMsg, Status } from './room.ts';
import { shownNow, viewSize } from './view.ts';
import { syncCareer } from './career.ts';
import { freshFoes } from './career.ts';
import { INJURIES, fieldSkills, fielded } from './growth.ts';
import { TROPHIES, trophySprite } from './trophy.ts';
import { planHint, planOf, rethink, setPlan, type Plan } from './plans.ts';
import { HOME_NET, OWN_STAR } from './extras.ts';
import { type Mode, calls, callsFor, seasonCalls, loadStore, rulesFor, saveStore } from './store.ts';
import { refereeKit, RIVALS, awayKit, hex, inkOn, type Club } from './teams.ts';
import type { Stance } from './keeper.ts';
import { BOOKING, DT, SHOOTOUT, QUICK, FALL, HITIN, LEVELS, MATCH, PASS, PENALTY, defaultRules, drawTarget, emptyStat, nextPeriod, seated, skipToDraw, chargePower, meterSpread, createWorld, dekeArm, keeperHolds, throwArm, misfit, newGame, nextPlayer, passPreview, step, type Input, type Player, type Team, type World } from './sim.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
let ctx = canvas.getContext('2d', { alpha: false })!; // vaihtuu hetkeksi hidastuksen ruutuun
const world = createWorld();

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;

// ---------- Asetukset ----------
const store = loadStore(OWN_STAR);
const sound = new Sound(), ears = new Ears();
/** Äänet kuuluvat vain omassa pelissä, eivät valikon taustaottelussa. */
const hear = () => { if (launch) for (const c of ears.hear(world)) sound.play(local && c.id === 'groan' ? { ...c, id: 'cheer' } : c); }; // samalla koneella kumpikin maali on jonkun oma
const goals = { far: buildGoal(true), near: buildGoal(false) };
let shown = store.shown; // näkymä on mitoitettu tälle valinnalle
let arena: Arena, lineColor = '#fff', arenaKey = '';
/** Sivun kiinteät tekstit valitulla kielellä. */
const fullButton = $('#full');
let spoken = '', statsKey = '';
// Kirjainnäppäinten nimet käyttäjän omasta näppäimistöstä. Osa selaimista ei kerro niitä.
(navigator as Navigator & { keyboard?: { getLayoutMap?(): Promise<Map<string, string>> } }).keyboard?.getLayoutMap?.().then((map) => { if (map.get('KeyA')) setLetters(map); }).catch(() => {});
function speak() {
  setLang(store.lang);
  if (spoken === store.lang) return;
  spoken = store.lang; statsKey = ''; renameRivals(store.rivals);
  document.documentElement.lang = LANGS.find((l) => l.id === store.lang)!.tag; document.title = tx('Säbämestari');
  $('#game').setAttribute('aria-label', tx('Säbämestari, pelikenttä')); $('#pause').textContent = tx('Tauko'); $('#rotate').textContent = tx('Käännä puhelin');
  const shots = $('.shots'); shots.title = tx('Laukaukset kohti maalia'); shots.firstChild!.textContent = tx('Kohti maalia ');
  document.querySelectorAll('.energy .cols>div>span').forEach((q, i) => { q.textContent = i % 2 ? tx('Penkillä') : tx('Kentällä'); });
  $('#replay span').textContent = tx('Ohita millä tahansa näppäimellä'); $('#unfull .stay').textContent = tx('Jatka');
  $('#off').title = tx('Lopeta ja palaa päävalikkoon'); $('#off').setAttribute('aria-label', $('#off').title);
  showMore(); showFull();
}
function showMute() {
  const b = $('#mute'), text = store.muted ? tx('Äänet päälle') : tx('Mykistä äänet');
  b.setAttribute('aria-pressed', String(store.muted)); b.setAttribute('aria-label', text); b.title = text;
}
const nowSeason = (): Season | null => { const kind = seasonKind(); return kind ? store.seasons[kind] : null; };
/** Tuomarin linja: kaksinpelin ja muiden ottelujen omat asetukset, turnauksessa ja sarjassa sen alussa valittu tai sarjatason mukainen. */
function refereeing() {
  if (local) return calls(store.duoFoul, store.duoStrict);
  const season = nowSeason(), c = season ? seasonCalls(season) : launch?.kind === 'single' ? callsFor(store.single.level, store.single) : callsFor(store.level, store);
  return calls(c.foul, c.strict);
}
function applySettings() {
  speak();
  const at = foe ? foe.floor : away ? rival.floor : store.floor, floor = FLOORS[at], board = BOARDS[store.board], key = `${at}|${store.board}|${store.ads}|${bench.flip}`;
  if (key !== arenaKey) {
    arenaKey = key;
    // Syöttöviiva on vaaleampi sävy kentän väristä
    lineColor = `rgb(${[16, 8, 0].map((k) => { const v = (floor.color >> k) & 255; return Math.round(v + (255 - v) * 0.58); }).join()})`;
    arena = buildArena(floor.color, board.color, store.ads, bench.flip);
  }
  if (net) net.send({ t: 'lines', on: store.autoLines }); else { world.autoLines = store.autoLines; if (world.guest) world.guest.autoLines = store.autoLines; if (launch) Object.assign(world.rules, refereeing()); world.shotSpeed = store.fast ? QUICK.speed : 1; }
  sound.set(store.muted ? 0 : store.volume / 100, store.mix); showMute();
  if (shown !== store.shown) { shown = store.shown; resize(); }
  $('.help').hidden = !store.help || local !== null;
  $('.help').replaceChildren(...helpLines(store.keys).map((t) => Object.assign(document.createElement('div'), { textContent: t })));
  dressTeams();
}

// ---------- Ottelun kulku ----------
const bench = new BenchView(), replay = new Replay(), smooth = new Smooth(), ceremony = new Ceremony();
let scene: Scene = { w: world, walkers: [], offsets: [] }, view = world; // piirrettävä tilanne: peli tai hidastus
let breakShown = false, replayed = 0; // erätaukovalikko näytetty, viimeksi hidastetun maalin aika
const names: Record<Team, string> = { home: '', away: '' };
let away = false; // pelataan vastustajan hallissa
let launch: Launch | null = null; // null = valikko, taustalla tekoälyottelu
let local: Seats | null = null; // kaksi pelaajaa samalla koneella: kummankin ohjain
let drill: Drill | null = null; // käynnissä oleva harjoitus
let net: Net | null = null, foe: Extract<ServerMsg, { t: 'match' }> | null = null; // kaksinpelin yhteys ja joukkueet, itse aina "home"
/** Käynnissä oleva turnaus tai sarja. */
const seasonKind = () => (launch?.kind === 'cup' || launch?.kind === 'league' || launch?.kind === 'career' ? launch.kind : undefined);
let rival: Club = RIVALS[0], rivalId = 0, cards: Record<Team, Card[]> = { home: store.roster, away: store.rivals[0] }, reported = false, paused = false;
function face(i: number) { rivalId = i; rival = RIVALS[i]; }
/** Pelaajan nimi numeron perusteella. */
const who = (team: Team, number: number | null | undefined) => { const c = cards[team].find((q) => q.number === number); return c ? shortName(c.name).toUpperCase() : String(number ?? ''); };
const randomRival = () => Math.floor(Math.random() * RIVALS.length);

const teamName = (team: Team) => foe?.names[team] ?? (team === 'home' ? store.name : rival.name);
let dressed = '';
function dressTeams() {
  const home = foe?.kits.home ?? store.kit, away = foe?.kits.away ?? awayKit(store.kit, rival.kit), key = JSON.stringify([home, away]);
  names.home = teamName('home').toUpperCase(); names.away = teamName('away').toUpperCase();
  if (key === dressed) return;
  dressed = key;
  setFaces('home', cards.home); setFaces('away', cards.away); setKit('home', home); setKit('away', away); setKit('ref', refereeKit(home, away));
  for (const [team, kit] of [['home', home], ['away', away]] as const) {
    document.body.style.setProperty(`--${team}`, hex(kit.jersey));
    document.body.style.setProperty(`--${team}-ink`, hex(inkOn(kit.jersey)));
  }
}
/** Oma kokoonpano: turnauksessa ja sarjassa loukkaantuneiden tilalla ovat varapelaajat. Kopio, joten kokoonpanon vaihto ei sotke käynnissä olevaa ottelua. */
function ownCards() { const kind = seasonKind(), season = kind ? store.seasons[kind] : null, all = [...store.roster, ...store.subs]; return season ? fielded(season.squad).map((i) => all[i]) : [...store.roster]; }
/** Omat taidot: turnauksessa ja sarjassa sen oma kehitys ja vire, muuten joukkueen perustaso. */
function ownSkills() { const kind = seasonKind(), season = kind ? store.seasons[kind] : null; return season ? fieldSkills(season.squad) : cards.home.map((c) => c.skill); }
function begin(ai: boolean, options: Parameters<typeof newGame>[2]) {
  world.seed = 1 + Math.floor(Math.random() * 2147483000); // joka ottelu on erilainen
  cards = { home: ownCards(), away: store.rivals[rivalId] };
  const all = { ...options, numbers: { home: cards.home.map((c) => c.number), away: cards.away.map((c) => c.number) },
    ...(launch?.kind !== 'local' && { skills: { home: ownSkills(), away: cards.away.map((c) => c.skill) } }) }; // kaksinpelissä kaikki ovat tasavahvoja
  newGame(world, ai, all);
  drill = launch?.kind === 'drill' ? createDrill(world, { ...store.drill }, all) : null;
  bench.reset(); replay.reset(); smooth.reset(); janitor.reset(); ceremony.reset(); reported = false; breakShown = false; paused = false; keys.clear();
  applySettings();
}
/** Valikon tausta: tekoäly pelaa itseään vastaan. */
function background() { away = false; face(randomRival()); world.autopilot = true; begin(true, { level: 'hard', rules: defaultRules(3) }); }
function showMenu(screen?: Mode | 'drill') {
  leaveNet();
  launch = null; local = null; background();
  menu.open(screen);
}
function play(next: Launch) {
  if (next.kind === 'duel') { joinDuel(next); return; } // valinnat tehdään aulassa
  if (next.kind === 'local') {
    const mate = next.rival < 0 ? randomRival() : next.rival;
    launch = { ...next, rival: mate }; local = { ...next.seats }; world.autopilot = false; away = false; face(mate); menu.close(); // uusintaottelu samoilla joukkueilla
    begin(true, { level: store.speed, rules: rulesFor(store.minutes, store.times), knockout: store.duoExtra, guest: { autoLines: store.autoLines }, plans: { home: planOf(store.tactic), away: planOf(store.mateTactic) } });
    return;
  }
  if ('party' in next && next.party) { playParty(next.kind); return; }
  const own = next.kind === 'single' || next.kind === 'drill', season = own ? null : store.seasons[next.kind], game = season && myGame(season);
  if (!own && !game) return;
  launch = next; world.autopilot = false;
  face(season && game ? season.teams[opponentOf(game)] : store.rival < 0 ? randomRival() : store.rival);
  away = season && game ? game.a !== 0 : next.kind === 'single' && (store.venue === 'any' ? Math.random() < 0.5 : store.venue === 'away');
  menu.close();
  const setup = season ?? (next.kind === 'single' ? store.single : store);
  begin(true, {
    level: setup.level, rules: { ...rulesFor(setup.minutes, store.times), ...(season && { injury: INJURIES.rate }), ...(seasonKind() === 'career' && freshFoes(store.career) && { fresh: true }) },
    knockout: season ? season.rounds[season.round].knockout : next.kind === 'single' && store.single.extra,
    ...(next.kind !== 'drill' && { plans: { home: planOf(store.tactic), away: { ...rival.style } } }),
  });
}
/** Pokaalijuhlat ilman ottelua: simuloitu voitto tai uusinta valikosta. Vastassa viimeisin vastustaja. */
function playParty(kind: Mode) {
  const season = store.seasons[kind], game = season && lastGame(season);
  if (!season || !game || season.winner !== 0) return;
  launch = { kind, party: true }; world.autopilot = false; away = game.a !== 0; face(season.teams[opponentOf(game)]); menu.close();
  begin(true, { level: season.level, rules: defaultRules(season.minutes) });
  const [own, foes] = game.a === 0 ? [game.ga!, game.gb!] : [game.gb!, game.ga!];
  world.draw = null; world.over = true; reported = true; world.score = { home: own, away: foes }; world.period = MATCH.periods; world.clock = 0;
  bench.update(world); // penkkipelaajatkin mukaan juhliin
  celebrate(prizeOf(season)); ceremony.award(); championText(season);
}
/** Oma joukkue voitti koko turnauksen tai sarjan: pokaalijuhlat. */
const prizeOf = (s: Season | null): Prize | null => {
  if (s?.winner !== 0) return null;
  const g = lastGame(s)!; return { sad: g.a === 0 ? g.ga! >= g.gb! : g.gb! >= g.ga! };
};
function championText(s: Season) {
  setText($('#verdict'), tx('MESTARUUS!')); setText($('#final'), tx`${store.name} voitti: ${tx(formatOf(s).name)}. ${tx(TROPHIES[s.format].name)} on teidän.${verdict(s)?.rose ? ` ${menu.seasonEnd(s)}` : ''}`);
  setText($('#again'), tx('Jatka')); $('#leave').hidden = true;
}
/** Miten tasapeli ratkesi. */
const settledBy = () => { const k = world.shootout?.kicks, n = (t: Team) => k![t].filter(Boolean).length; return k ? tx` rangaistuslaukauksilla (${n('home')} - ${n('away')})` : world.period > MATCH.periods ? tx(' jatkoajalla') : ''; };
/** Voiko taktiikkaa vaihtaa tällä erätauolla? Rangaistuslaukauksiin sitä ei tarvita. */
const canSwap = () => world.period <= MATCH.periods && (net !== null || (world.ai && !drill));
/** Erätauko: vastustaja miettii taktiikkansa heti, jotta vihje ehtii taukovalikkoon. Uudet taktiikat tulevat voimaan erän alkaessa. */
let foePlan: Plan | null = null;
function breakPlans(): string {
  const was = world.plan.away;
  foePlan = was && !local && canSwap() ? rethink(world, 'away', rival.style, Math.random) : null;
  const hint = was && foePlan ? planHint(was, foePlan) : '';
  return hint && ` ${hint}`;
}
/** Erätauon otsikko ja selitys. */
const breakHead = () => tx`${world.period > MATCH.periods ? tx('JATKOAIKA') : tx`${world.period}. ERÄ`} PÄÄTTYI`;
const breakInfo = () => (world.period > MATCH.periods ? tx(' Yhä tasan: ratkaisu rangaistuslaukauksilla, paras viidestä.') : world.period === MATCH.periods ? tx(' Jatkoaika on 1 minuutti, ja ensimmäinen maali voittaa.') : '');
/** Ottelu päättyi: turnauksen tulos tallentuu heti, ennen kuin pelaaja painaa mitään. */
function finish() {
  reported = true;
  const { home, away } = world.score, kind = seasonKind(), season = kind ? store.seasons[kind] : null;
  if (local) { // kahden pelaajan ottelu ei kerry tilastoihin
    tell(home === away ? tx('TASAPELI') : tx`${names[home > away ? 'home' : 'away']} VOITTI!`, tx`${scoreLine()}${settledBy()}. Laukaukset kohti maalia ${world.onGoal.home} - ${world.onGoal.away}`, tx('Uusi ottelu'));
    celebrate(); showBest();
    return;
  }
  const lines = (team: Team): Lines => cards[team].map((c) => { const q = world.stats[team][c.number]; return [q?.goals ?? 0, q?.assists ?? 0]; });
  if (season) recordGame(season, home, away, world.period > MATCH.periods, { mine: lines('home'), theirs: lines('away'), stats: cards.home.map((c) => world.stats.home[c.number] ?? emptyStat()), hurt: cards.home.flatMap((c, i) => (world.bench.home.some((q) => q.hurt && q.number === c.number) ? [i] : [])) }, world.shootout !== null);
  if (season && kind === 'career') syncCareer(store.career!, season);
  addMatch(cards.home, world, 'home'); addMatch(cards.away, world, 'away');
  saveStore(store);
  setText($('#verdict'), home > away ? tx('VOITIT!') : home < away ? tx('HÄVISIT') : tx('TASAPELI'));
  setText($('#final'), tx`${store.name} ${home} - ${away} ${rival.name}${settledBy()}. Laukaukset kohti maalia ${world.onGoal.home} - ${world.onGoal.away}`);
  const prize = prizeOf(season);
  celebrate(prize);
  if (prize) { championText(season!); return; }
  showBest();
  const hurt = season && season.winner === null && menu.hurtText(season);
  if (hurt) setText($('#final'), `${$('#final').textContent}. ${hurt}`);
  const end = season && menu.seasonEnd(season);
  if (end) setText($('#final'), `${$('#final').textContent}. ${end}`);
  setText($('#again'), season ? tx('Jatka') : tx('Uusi ottelu'));
  setText($('#leave'), tx('Päävalikko')); $('#leave').hidden = season !== null;
}
/** Kättely ja ottelun paras pelaaja. Tulosnäyttö odottaa niiden loppua tai ohitusta. */
function celebrate(prize: Prize | null = null) {
  const b = bestPlayer(world, net?.team === 'away' ? 'away' : 'home'), name = cards[b.team].find((c) => c.number === b.number)?.name ?? '';
  keys.clear(); ceremony.start(world, bench.list(), world.players.map((_, i) => bench.offset(i)), b, prize, bench.flip);
  praise = { name: `${b.number} ${name}`, team: teamName(b.team), why: merits(b) };
}
const showBest = () => setText($('#final'), tx`${$('#final').textContent}. Paras pelaaja: ${praise.name}`);
let praise = { name: '', team: '', why: '' };
/** Valikko auki, palkitseminen jatkuu taustalla. */
function openResult() { $('#result').hidden = false; $('#again').focus(); }
/** Pelin loppupainallukset eivät saa ohittaa kättelyä vahingossa. */
function skipCeremony() { if (ceremony.stage === 'shake' && ceremony.time < 1.5) return; if (ceremony.next()) openResult(); }
/** Harjoitussarja päättyi: tulos näkyviin. Harjoitukset eivät kerry pelaajien tilastoihin. */
function finishDrill(d: Drill) {
  reported = true; keys.clear();
  const { head, text } = summary(d);
  setText($('#verdict'), head); setText($('#final'), text); setText($('#again'), tx('Uudelleen')); setText($('#leave'), tx('Vaihda harjoitusta'));
  $('#leave').hidden = false; $('#result').hidden = false;
  $('#again').focus();
}
// ---------- Kaksinpeli ----------
let notice = false, netMenu = ''; // ilmoitus pelin päällä, avoinna olevan taukovalikon aihe
/** Ilmoitus tulosnäytön paikalla. again = null piilottaa ylemmän napin. */
function tell(head: string, text: string, again: string | null, leave = tx('Päävalikko')) {
  setText($('#verdict'), head); setText($('#final'), text); setText($('#again'), again ?? ''); $('#again').hidden = again === null;
  setText($('#leave'), leave); $('#leave').hidden = false;
}
function leaveNet() {
  if (!net) return;
  table?.close(); net.close(); net = null; table = null; foe = null; notice = false; netMenu = ''; bench.flip = false; $('#again').hidden = false;
  if (location.hash === HASH) history.replaceState(null, '', location.pathname + location.search);
}
const HASH = '#kaksinpeli', DUEL_PORT = 5200;
/** Kotiverkon peli toimii vain, kun sivu tulee kaksinpelin palvelimelta tai kehityspalvelimelta. */
const LAN = location.protocol === 'http:' && /^(localhost$|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
let table: HostTable | GuestTable | null = null; // selaimesta selaimeen kulkeva yhteys
const PROBLEMS: Record<Reason, string> = {
  code: 'Koodilla ei löytynyt peliä. Tarkista koodi ja että kaverin peli on yhä auki.',
  blocked: 'Yhteyttä kaveriin ei saatu. Jommankumman verkko voi estää suorat yhteydet: kokeilkaa toista verkkoa, esimerkiksi puhelimen jakamaa.',
  service: 'Yhteyspalvelu ei vastaa. Tarkista nettiyhteys ja yritä hetken päästä uudelleen.',
  bye: 'Kaveri lopetti pelin.', lost: 'Yhteys kaveriin katkesi eikä palannut.', full: 'Pelissä on jo kaksi pelaajaa.',
};
function problem(r: Reason) { showMenu(); menu.friend(tx(PROBLEMS[r])); }
addEventListener('pagehide', () => table?.leave());
function joinDuel(how: Extract<Launch, { kind: 'duel' }>) {
  if (net) return;
  showMenu(); menu.close(); launch = how;
  if (how.via === 'lan') history.replaceState(null, '', HASH); // sivun päivitys palaa samaan otteluun
  const host = import.meta.env.DEV ? `${location.hostname}:${DUEL_PORT}` : location.host;
  table = how.via === 'host' ? new HostTable(problem) : how.via === 'join' ? new GuestTable(how.code, problem) : null;
  net = new Net(table ? () => table!.wire() : `ws://${host}/ws`, () => ({ name: store.name, kit: store.kit, cards: store.roster, floor: store.floor, autoLines: store.autoLines, plan: planOf(store.tactic), options: { level: store.level === 'extreme' ? 'hard' : store.level, minutes: store.minutes, slow: store.slow, fast: store.fast, foul: store.duoFoul, strict: store.duoStrict, extra: store.duoExtra } }), createWorld(), { phase: netPhase, match: netMatch, state: netState,
    lobby: netLobby, full: () => { if (table) { problem('full'); return; } notice = true; tell(tx('OTTELU ON TÄYNNÄ'), tx('Kaksi pelaajaa on jo mukana. Pääset mukaan, kun paikka vapautuu.'), null); } });
  netPhase('connecting');
}
function netPhase(p: Phase) {
  keys.clear(); notice = p === 'lost' || p === 'connecting';
  if (p === 'lost') { menu.close(); netMenu = ''; replay.reset(); tell(tx('YHTEYS KATKESI'), tx('Yhdistetään uudelleen...'), null); }
  else if (p === 'connecting' && table) { menu.close(); if (table instanceof HostTable) tell(tx('LUODAAN PELIÄ'), tx('Haetaan koodia...'), null); else tell(tx('YHDISTETÄÄN'), tx('Etsitään kaverin peliä...'), null); }
  else if (p === 'connecting') { menu.close(); tell(tx('YHDISTETÄÄN'), tx('Jos tämä ei häviä, tarkista että kaksinpelin palvelin on käynnissä.'), null); }
}
/** Aula. Ottelusta palatessa taustalle tulee taas tekoälyn peli. */
function netLobby(l: Lobby) {
  ceremony.reset();
  if (foe) { foe = null; bench.flip = false; netMenu = ''; background(); }
  $('#again').hidden = false; menu.lobby(l, table instanceof HostTable ? table.code : '');
}
/** Uusi ottelu tai paluu kesken olevaan. */
function netMatch(m: NonNullable<typeof foe>) {
  foe = m; cards = m.cards; bench.flip = net!.team === 'away'; drill = null; $('#again').hidden = false;
  bench.reset(); replay.reset(); ceremony.reset(); trails.game.length = 0; keys.clear(); tapped.clear(); reported = false; paused = false; notice = false; netMenu = ''; menu.close(); replayed = -1;
  world.time = -1; applySettings();
}
function netState(w: World, s: Status) {
  const first = world.time < 0, steps = first ? 1 : Math.max(0, Math.min(8, Math.round((w.time - world.time) / DT)));
  Object.assign(world, w); hear();
  if (first) replayed = w.event?.type === 'goal' ? w.event.time : -1; // paluun jälkeen vanhaa maalia ei hidasteta
  for (let k = 0; k < steps; k++) bench.update(world);
  if (steps && foe!.slow) replay.record(world, bench);
  const e = world.event;
  if (foe!.slow && !world.shootout && e?.type === 'goal' && replayed !== e.time && world.time - e.time > REPLAY.wait) { startReplay(e.time); if (!replay.on) net!.send({ t: 'watched', skip: false }); }
  if (world.over && !reported && !replay.on) {
    reported = true; keys.clear();
    const { home, away } = world.score;
    tell(home > away ? tx('VOITIT!') : home < away ? tx('HÄVISIT') : tx('TASAPELI'), tx`${scoreLine()}${settledBy()}. Laukaukset kohti maalia ${world.onGoal.home} - ${world.onGoal.away}`, tx('Uusi ottelu'), tx('Aula'));
    if (first) $('#again').focus(); else { celebrate(); showBest(); } // paluun jälkeen suoraan tulokseen
  }
  if (world.over && reported && s.ready.away && !s.ready.home) setText($('#final'), tx`${scoreLine()}. ${teamName('away')} haluaa uuden ottelun.`);
  // Taukovalikko seuraa palvelimen tilaa, joten se on molemmilla sama
  const topic = world.over ? '' : s.gone.away ? 'gone' : s.paused ? 'pause' : world.breakTime > 1.6 ? (s.ready.home ? 'ready' : 'break') : '';
  if (topic === netMenu) return;
  netMenu = topic; keys.clear();
  if (topic === 'gone') menu.pause(tx('YHTEYS KATKESI'), tx`Odotetaan, että ${teamName('away')} palaa.${table instanceof HostTable ? tx` Pelin koodi on ${table.code}.` : ''}`);
  else if (topic === 'pause') menu.pause(tx('TAUKO'), s.paused === 'home' ? scoreLine() : tx`${teamName('away')} pysäytti pelin. ${scoreLine()}`);
  else if (topic === 'break') menu.pause(breakHead(), tx`${scoreLine()}.${breakInfo()} Peli jatkuu, kun molemmat jatkavat.`, undefined, canSwap());
  else if (topic === 'ready') menu.pause(tx('ODOTETAAN'), tx`${teamName('away')} ei ole vielä valmis.`);
  else { menu.close(); (document.activeElement as HTMLElement | null)?.blur(); }
}
/** Taukovalikon Jatka-nappi: palvelin päättää, milloin peli jatkuu. */
const netResume = () => net!.send({ t: netMenu === 'pause' ? 'resume' : 'ready' });
const menu = createMenu({ hearGroup: (g) => sound.preview(g), store, save: () => saveStore(store), apply: applySettings, play, resume, shownNow: () => shownNow(vh), pad: () => padRaw, pads: () => padList, online: () => net !== null, duo: () => local !== null, single: () => launch?.kind === 'single', season: nowSeason,
  lan: LAN && HOME_NET, quit: () => showMenu(drill ? 'drill' : seasonKind()), lobbySend: (m) => net?.send(m) });

// ---------- Näppäimistö ----------
const keys = new Set<string>(), tapped = new Set<string>(); // tapped = painettu edellisen askeleen jälkeen: nopeakin näpäys ehtii mukaan
const scoreLine = () => `${teamName('home')} ${world.score.home} - ${world.score.away} ${teamName('away')}`;
function pause() {
  if (!launch || paused || world.over || drill?.stage === 'done' || menu.isOpen) return;
  if (net) { if (net.live) net.send({ t: 'pause' }); return; }
  paused = true; keys.clear();
  if (local && missing()) { menu.pause(tx('OHJAIN PUUTTUU'), tx('Liitä ohjain takaisin ja paina sen nappia. Jatka sitten peliä.')); return; }
  if (drill) menu.pause(tx('TAUKO'), drillName(drill), tx('Lopeta harjoitus')); else menu.pause(tx('TAUKO'), scoreLine());
}
/** Taukovalikosta takaisin peliin. Erätauolla sama nappi aloittaa seuraavan erän. */
function resume() {
  if (net) { netResume(); return; }
  menu.close(); keys.clear();
  (document.activeElement as HTMLElement | null)?.blur();
  if (paused) paused = false;
  else {
    if (canSwap()) { setPlan(world, 'home', planOf(store.tactic)); setPlan(world, 'away', local ? planOf(store.mateTactic) : foePlan); foePlan = null; }
    breakShown = false; nextPeriod(world);
  }
}
$('#pause').onclick = pause;
$('#leave').onclick = () => {
  if (net?.live && world.over && !notice) { net.send({ t: 'lobby' }); return; }
  showMenu(drill ? 'drill' : undefined);
};
$('#again').onclick = () => {
  if (net?.live && world.over && !notice) { net.send({ t: 'ready' }); tell($('#verdict').textContent!, tx('Odotetaan toista pelaajaa.'), null, tx('Aula')); return; }
  if (seasonKind()) showMenu(seasonKind()); else if (launch) play(launch); };
/** Tulosnäytön napit nuolilla tai omilla liikkumisnäppäimillä. Toimii, vaikka hiiren klikkaus olisi vienyt kohdistuksen muualle. */
function resultKey(e: KeyboardEvent) {
  const k = store.keys, back = ['ArrowUp', 'ArrowLeft', k.up, k.left].includes(e.code), on = ['ArrowDown', 'ArrowRight', k.down, k.right].includes(e.code), enter = e.code === 'Enter' || e.code === 'NumpadEnter';
  const list = [$('#again'), $('#leave')].filter((b) => !b.hidden), at = list.indexOf(document.activeElement as HTMLElement);
  if (!list.length || !(back || on || (enter && at < 0))) return;
  e.preventDefault();
  if (!e.repeat) moveResult(on);
}
function moveResult(on: boolean) {
  const list = [$('#again'), $('#leave')].filter((b) => !b.hidden), at = list.indexOf(document.activeElement as HTMLElement);
  list[at < 0 ? 0 : (at + (on ? 1 : list.length - 1)) % list.length]?.focus();
}
addEventListener('keydown', (e) => {
  // Enter ohittaa kättelyn ja palkitsemisen yksi kerrallaan. Pohjassa pidetty Enter ei saa painaa avautuvan valikon nappia
  if (e.code === 'Enter' || e.code === 'NumpadEnter') {
    if (ceremony.busy && !notice) { e.preventDefault(); if (!e.repeat) skipCeremony(); return; }
    if (ceremony.on && e.repeat) { e.preventDefault(); return; }
  }
  if (!$('#result').hidden && !menu.isOpen && !e.ctrlKey && !e.metaKey && !e.altKey) { resultKey(e); return; }
  if (ceremony.asking && e.code === 'Escape') { e.preventDefault(); ceremony.stay(); return; }
  if (!launch || notice || menu.isOpen || drill?.stage === 'done' || e.ctrlKey || e.metaKey || e.altKey) return;
  const bound = Object.values(store.keys).includes(e.code);
  if (bound) e.preventDefault();
  if (replay.on) { if (!e.repeat) skipReplay(); return; }
  if (world.over || (e.repeat && !keys.has(e.code))) return;
  if ((e.code === store.keys.pause || e.code === 'Escape') && !e.repeat) { pause(); return; }
  if (bound) { keys.add(e.code); tapped.add(e.code); padTalk = false; }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
canvas.addEventListener('pointerdown', () => { if (replay.on) skipReplay(); else if (ceremony.busy && !notice) skipCeremony(); });
/** Mikä tahansa näppäin: hidastus pois ja suoraan aloitukseen. */
function skipReplay() { if (replay.skip()) { keys.clear(); tapped.clear(); if (net) net.send({ t: 'watched', skip: true }); else skipToDraw(world); } }
// ---------- Peliohjain ----------
let padRaw: Raw | null = null, padIndex = -1, padPlace = '', navDir = '', navAt = 0, padPlays = false;
let padList: PadInfo[] = [], padTalk = false; // liitetyt ohjaimet, viimeksi pelattiin ohjaimella: ohjeissa sen nappien nimet
const readers = new Map<number, PadReader>(); // jokaisella ohjaimella oma lukija
const reader = (i: number) => { let r = readers.get(i); if (!r) readers.set(i, r = new PadReader()); return r; };
/** Kahden pelaajan ottelusta puuttuu jommankumman ohjain. */
const missing = () => local !== null && [local.home, local.away].some((d) => d !== 'keys' && !padList.some((p) => p.index === d));
/** Ohjain voi palata eri paikalle kuin mistä se irtosi: vapaa ohjain korvaa puuttuvan. */
function mendSeats() {
  for (const t of ['home', 'away'] as const) {
    if (!local || local[t] === 'keys' || padList.some((p) => p.index === local![t])) continue;
    const spare = padList.find((p) => p.index !== local!.home && p.index !== local!.away);
    if (spare) local[t] = spare.index;
  }
  if (local && launch?.kind === 'local') launch.seats = { ...local };
}
function findPad(): Raw | null {
  let list: Gamepad[] = [];
  if (!document.hasFocus()) return null; // toinen ikkuna on edessä
  try { list = [...(navigator.getGamepads?.() ?? [])].filter((p): p is Gamepad => !!p?.connected); } catch { return null; }
  padList = list;
  for (const i of readers.keys()) if (!list.some((p) => p.index === i)) readers.delete(i);
  if (missing()) { mendSeats(); if (missing()) pause(); }
  // Viimeksi käytetty ohjain ohjaa
  const busy = list.find((p) => p.buttons.some((b) => b.pressed) || Math.hypot(p.axes[0] ?? 0, p.axes[1] ?? 0) > PAD.press), mine = list.find((p) => p.index === padIndex);
  const idle = !mine || !mine.buttons.some((b) => b.pressed);
  const next = busy && idle ? busy : mine;
  if (!mine && padIndex >= 0) { padIndex = -1; if (!next && !local) pause(); } // ohjain irtosi kesken pelin
  if (next) padIndex = next.index;
  return next ?? null;
}
/** Lue ohjaimet kerran ruudunpäivityksessä ja ohjaa painallukset sinne, missä pelaaja on. */
function stepPad(now: number) {
  padRaw = findPad(); padPlays = false;
  if (leaving && padRaw) { const r = reader(padIndex); r.update(padRaw, padSetup(store, padRaw), now / 1000); if (r.pressed.has('pass')) leaveFull(true); else if (r.pressed.size) leaveFull(false); padPlace = ''; return; }
  menu.padLive(padRaw);
  if (!padRaw) return;
  const result = !$('#result').hidden && !menu.isOpen, place = menu.isAsking ? 'asking' : menu.isOpen ? 'menu' : result ? 'result' : ceremony.busy && !notice ? 'ceremony' : replay.on ? 'replay' : launch ? 'play' : '';
  for (const p of padList) reader(p.index).update(p, padSetup(store, p), now / 1000);
  if (place !== padPlace) { padPlace = place; for (const r of readers.values()) r.release(); navDir = '?'; } // sama painallus ei vaikuta kahdessa paikassa
  const { x, y, pressed } = reader(padIndex), ok = pressed.has('pass'), home = pressed.has('pause');
  if (pressed.size) { sound.wake(); padTalk = true; document.body.classList.add('padded'); }
  if (place === 'play') {
    padPlays = true;
    for (const [i, r] of readers) {
      if (local ? local.home !== i && local.away !== i : i !== padIndex) continue;
      if (r.pressed.has('pause')) { pause(); return; }
      for (const a of r.pressed) tapped.add(`pad${i}:${a}`);
    }
    return;
  }
  if (place === 'ceremony') { if (ok || home) skipCeremony(); else if (pressed.has('shoot')) ceremony.stay(); return; }
  if (place === 'replay') { if (pressed.size) skipReplay(); return; }
  if (place !== 'menu' && place !== 'result') return;
  // Suunta siirtää kohdistusta ja toistuu pohjassa pidettäessä
  const dir = Math.max(Math.abs(x), Math.abs(y)) < 0.5 ? '' : Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up', t = now / 1000;
  if (dir !== '') document.body.classList.add('padded'); // valinnan reunus näkyviin myös hiiren käytön jälkeen
  if (dir === '' || navDir !== '?') if (dir !== navDir || (dir !== '' && t >= navAt)) {
    const fresh = dir !== navDir; navDir = dir; navAt = t + (fresh ? PAD.first : PAD.again);
    if (dir !== '') { if (place === 'menu') menu.padMove(dir as 'up'); else moveResult(dir === 'down' || dir === 'right'); }
  }
  if (place === 'menu') { if (ok) menu.padOk(); else if (pressed.has('shoot') || home) menu.padBack(); }
  else if (ok) { const el = document.activeElement as HTMLElement; if (el === $('#again') || el === $('#leave')) el.click(); else $('#again').hidden ? $('#leave').focus() : $('#again').focus(); }
}
addEventListener('pointerdown', () => document.body.classList.remove('padded'), true);
/** Pelaajan näppäimet. Yksin pelatessa käyvät sekä näppäimistö että viimeksi käytetty ohjain, kaksin kummankin oma. */
function readInput(team: Team = 'home'): Input {
  const device = local ? local[team] : null, i = device === null ? padIndex : device === 'keys' ? -1 : device, board = device === null || device === 'keys';
  const pad = padPlays && i >= 0 ? readers.get(i) : undefined, k = store.keys;
  const on = (a: keyof typeof k) => (board && (keys.has(k[a]) || tapped.has(k[a]))) || !!pad?.held.has(a) || (i >= 0 && tapped.has(`pad${i}:${a}`)), n = (a: keyof typeof k) => (on(a) ? 1 : 0);
  let x = n('right') - n('left'), y = n('down') - n('up');
  if (pad && !x && !y) { x = pad.x; y = pad.y; if (world.draw) { x = Math.abs(x) > 0.38 ? Math.sign(x) : 0; y = Math.abs(y) > 0.38 ? Math.sign(y) : 0; } } // aloituksessa kahdeksan selvää suuntaa
  return { x, y, sprint: on('sprint'),
    passLow: on('pass'), passHigh: on('lob'), shoot: on('shoot'), deke: on('deke'), change: on('change') };
}

// ---------- Näkymä: kokonaislukuskaalaus pitää pikselit terävinä ----------
let vw = 480, vh = VIEW_H, camX = 0, camY = 0, zoom = 1, fine = 1;
function resize() {
  const dpr = devicePixelRatio || 1;
  const dw = Math.max(1, innerWidth * dpr), dh = Math.max(1, innerHeight * dpr);
  const size = viewSize(dw, dh, store.shown), { scale } = size;
  zoom = scale / dpr; fine = size.fine; vw = size.vw; vh = size.vh;
  canvas.width = vw * fine; canvas.height = vh * fine;
  canvas.style.width = `${(vw * scale) / dpr}px`; canvas.style.height = `${(vh * scale) / dpr}px`;
  canvas.style.imageRendering = fine > 1 ? 'auto' : ''; // murtoluvulla piirretään tarkempana ja pienennetään tasaisesti
  ctx.setTransform(fine, 0, 0, fine, 0, 0); ctx.imageSmoothingEnabled = false;
}
addEventListener('resize', resize);
resize();

// ---------- Piirto ----------
function ellipse(cx: number, cy: number, rx: number, ry: number) {
  for (let y = -ry; y <= ry; y++) {
    const w = Math.round(rx * Math.sqrt(1 - (y * y) / ((ry + 0.5) * (ry + 0.5))));
    ctx.fillRect(cx - w, cy + y, w * 2 + 1, 1);
  }
}

/** Maalivahdin suunta vaihtuu vasta, kun se on selvästi lähempänä seuraavaa, joten hahmo ei väpätä kahden kuvan välillä. */
const kept = new Map<string, number>();
function keeperDir(p: Player, i: number): number {
  const key = `${ctx === pipCtx}${i}`, old = kept.get(key), at = (p.facing / (Math.PI * 2)) * DIRS;
  if (old !== undefined && Math.abs(((at - old + DIRS * 20.5) % DIRS) - DIRS / 2) < 0.72) return old;
  kept.set(key, dirOf(p.facing)); return dirOf(p.facing);
}
/** Maalivahdin perusasento: pallo kaukana, lähellä, sivulla tai maalin takana. */
function stanceOf(p: Player): Stance {
  if (Math.hypot(p.vx, p.vy) > 0.55) return 'step';
  const b = view.ball, s = Math.sign(p.homeY), dy = GOAL.line - b.y * s, d = Math.hypot(b.x - p.x, b.y - p.y);
  if (dy < 1.6 && Math.abs(b.x) > 1.3 && d < 11) return Math.sign(b.x) * -Math.sin(p.facing) > 0 ? 'right' : 'left';
  return d > 17 ? 'rest' : d < 7 ? 'low' : 'ready';
}
const dirOf = (a: number) => ((Math.round((a / (Math.PI * 2)) * DIRS) % DIRS) + DIRS) % DIRS;

function drawPlayer(p: Player, i: number, sx: number, sy: number, entering: boolean) {
  const party = partyMove(view, p, i);
  if (party) { sx += Math.round(party.dx * PX); sy += Math.round(party.dy * PY); }
  const speed = entering ? 8 : Math.hypot(p.vx, p.vy);
  const happy = !view.drill && view.goalTimer > 0 && view.goalTimer < 2.9 && view.event?.type === 'goal' && view.event.team === p.team && p.down <= 0;
  // Erätauolla ja aloitukseen juostessa maalivahti on pystyssä
  const arms = p.role === 'G' ? throwArm(p) : null;
  const upright = p.role === 'G' && (p.up >= 0.3 || happy || view.breakTime > 0 || view.over || (view.draw?.stage === 'setup' && Math.hypot(p.x - p.homeX, p.y - p.homeY) > 0.2));
  let pose: Pose = 'idle', frame = Math.floor(view.time * 1.6 + i * 0.37) % 2;
  const stance = p.role === 'G' && !upright ? stanceOf(p) : undefined;
  if (stance) { pose = 'goalie'; if (stance === 'step') frame = Math.floor((p.stride / (Math.PI * 2)) * 4) % 4; }
  else if (upright && p.up >= 0.3 && p.up < 0.75) { pose = 'kneel'; frame = 0; } // nousee tai laskeutuu
  else if (p.down > 0) {
    // Vatsalleen, selälleen tai istualleen. Selältä noustaan istumaan ja istualta polvelle
    const lying = p.down > FALL.rise, way = p.fell % 3;
    pose = way === 1 ? (lying ? 'back' : 'bum') : way === 2 ? (lying ? 'bum' : 'kneel') : 'down';
    frame = pose === 'down' ? (lying ? 0 : 1) : pose === 'bum' && lying ? Math.floor(view.time * 3) % 2 : 0;
  }
  else if (p.block) { pose = 'kneel'; frame = 0; }
  else if (p.tackle) { pose = 'tackle'; frame = Math.floor((p.stride / (Math.PI * 2)) * RUN_FRAMES) % RUN_FRAMES; }
  else if (speed > 0.6) {
    pose = p.sprinting ? 'sprint' : 'run';
    frame = Math.floor((p.stride / (Math.PI * 2)) * RUN_FRAMES) % RUN_FRAMES;
  }
  let arm: Arm = 'carry';
  const box = p.out ? view.penalties.find((k) => k.slot === i) : undefined;
  const fake = dekeArm(p), arguing = view.gab.now?.slot === i && view.gab.now.t > 0;
  if (fake) arm = fake;
  else if (p.hook) arm = p.hook.t > 0 ? 'wrist' : 'tip';
  else if (box && (box.hit ?? 0) > 0 && (box.hit ?? 0) < BOOKING.hits) arm = Math.floor(box.hit! / 0.18) % 2 ? 'load2' : 'press'; // lyö laitaa
  else if (box && box.mood === 0) arm = 'slump';
  else if (box && box.mood === 2 && view.booking?.slot === i && view.booking.stage !== 'go') { arm = 'cheer'; frame = Math.floor(view.time * 6) % 2; }
  else if (arguing) { arm = Math.floor(view.time * 3) % 3 ? 'cheer' : 'carry'; frame = Math.floor(view.time * 7) % 2; }
  else if (p.charge) {
    const c = chargePower(p.charge);
    if (p.charge.move === 'slap') arm = c < 0.2 ? 'load1' : c < 0.45 ? 'load2' : 'load3';
    else if (p.charge.move === 'wrist') arm = 'press';
  } else if (p.swing) arm = p.swing.move === 'slap' || p.swing.move === 'wrist' || p.swing.move === 'poke' ? p.swing.move : 'pass';
  if (arms) arm = arms;
  if (happy) {
    // Tuuletus: kädet ylhäällä, paikallaan hypitään
    arm = 'cheer';
    if (speed <= 0.6) { frame = Math.floor(view.time * 5 + i) % 2; }
  }
  if (party?.act === 'slide') { pose = 'kneel'; frame = 0; }
  if (party?.act === 'guitar') { arm = 'guitar'; pose = 'idle'; frame = Math.floor(view.time * 9) % 2; }
  if (party?.act === 'under') { pose = 'back'; frame = 0; }
  if (party?.act === 'on') { pose = 'down'; frame = 0; arm = 'carry'; }
  const jump = party && party.act !== 'jump' && party.act !== 'run' ? party.lift + (party.act === 'on' ? Math.floor(view.time * 6 + i) % 2 : 0) : happy && speed <= 0.6 ? Math.round(Math.abs(Math.sin(view.time * 7 + i * 1.3)) * 7) : 0;
  ctx.fillStyle = 'rgba(8,12,40,.32)';
  ellipse(sx + 1, sy, p.role === 'G' ? 13 : 10, 4);
  ctx.drawImage(playerSprite({ team: p.team, hand: p.hand, number: p.number, pose, dir: p.role === 'G' ? keeperDir(p, i) : dirOf(p.facing), frame, arm, save: upright ? null : p.save, stance, keeper: upright }), sx - ANCHOR.x, sy - jump - ANCHOR.y);
  if (arguing) drawTag(['#!&', '!?#', '&#!'][Math.floor(view.time * 2.5) % 3], sx, sy - 54);
  if (p.star > 0 && !arguing) drawStar(sx, sy - 52 - jump, p.star);
  if (p.down > FALL.rise) {
    // Tähdet tai pikkulinnut pyörivät kaatuneen yllä
    if (p.fell % 5 < 2) { drawBirds(sx, sy - (p.fell % 3 === 2 ? 29 : 20), i); return; }
    ctx.fillStyle = '#ffe14a';
    for (let k = 0; k < 3; k++) {
      const t = view.time * 6 + (k * Math.PI * 2) / 3;
      ctx.fillRect(Math.round(sx + Math.cos(t) * 8), Math.round(sy - 17 + Math.sin(t) * 3), 2, 2);
    }
  }
}

/** Pyörivä tähti tehojen saaneen pelaajan yllä. Lopussa se vilkkuu. */
const STAR_ROWS = [[0, 0], [0, 0], [1, 0], [1, 0], [7, 0], [6, 0], [4, 0], [3, 0], [3, 0], [4, 0], [4, 2], [5, 4]]; // riveittäin: puolikkaan leveys ja sakaroiden välin puolikas
function drawStar(sx: number, sy: number, left: number) {
  if (left < 3 && Math.floor(view.time * 6) % 2) return;
  const turn = Math.cos(view.time * 5), k = 0.4 + 0.6 * Math.abs(turn), y0 = sy - 8 + Math.round(Math.sin(view.time * 4));
  for (const [grow, color] of [[1, '#14172b'], [0, turn > 0 ? '#ffe14a' : '#ffb52a']] as const) {
    ctx.fillStyle = color;
    STAR_ROWS.forEach(([half, gap], r) => {
      const w = Math.round(half * k), g = Math.round(gap * k), y = y0 + r - grow, tall = 1 + grow * 2;
      if (!g) ctx.fillRect(sx - w - grow, y, (w + grow) * 2 + 1, tall);
      else for (const x of [sx - w, sx + g]) ctx.fillRect(x - grow, y, w - g + 1 + grow * 2, tall);
    });
  }
}
const BIRDS = [['#ffd83a', '#c98a12'], ['#7fe0ff', '#2f8fc0'], ['#ff9ac0', '#c04a78']];
/** Kolme siipiään räpyttävää pikkulintua kiertää päätä. */
function drawBirds(sx: number, sy: number, seed: number) {
  const birds = BIRDS.map(([body, wing], k) => ({ body, wing, k, t: view.time * 3.6 + seed + (k * Math.PI * 2) / 3 })).sort((a, b) => Math.sin(a.t) - Math.sin(b.t));
  for (const { body, wing, k, t } of birds) {
    const x = Math.round(sx + Math.cos(t) * 13), y = Math.round(sy + Math.sin(t) * 5 + Math.sin(t * 2.3) * 1.5), d = Math.sin(t) > 0 ? -1 : 1; // nokka lentosuuntaan
    const px = (dx: number, dy: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(d > 0 ? x + dx : x - dx - w + 1, y + dy, w, h); };
    px(-4, -2, 8, 5, '#14172b'); px(1, -3, 4, 5, '#14172b');
    px(-3, -1, 5, 3, body); px(2, -2, 2, 3, body); px(3, -1, 1, 1, '#14172b'); px(4, 0, 2, 1, '#ff7a1c'); px(-4, -1, 1, 1, wing);
    if (Math.floor(view.time * 11 + k) % 2) { px(-2, -5, 3, 4, '#14172b'); px(-1, -4, 1, 3, wing); } else px(-2, 1, 3, 2, wing);
  }
}

/** Paikallaan olevan asento ja kädet. */
const ACTS: Record<Actor['act'], [Pose, Arm]> = { none: ['idle', 'carry'], shake: ['idle', 'shake'], cheer: ['idle', 'cheer'], arms: ['idle', 'cheer'], lift: ['idle', 'lift'], bench: ['sit', 'carry'], give: ['idle', 'give'], bring: ['idle', 'bring'], clap: ['idle', 'clap'], slump: ['idle', 'slump'], sit: ['bum', 'slump'], rest: ['bum', 'carry'] };
/** Kädet kävellessä. */
const WALKING: Partial<Record<Actor['act'], Arm>> = { arms: 'cheer', cheer: 'cheer', shake: 'shake', slump: 'slump', lift: 'lift', bring: 'bring' };
/** Hyppy pokaalia nostaessa: sama pelaajalla ja pokaalilla. */
const liftHop = (a: Actor) => (a.act === 'lift' && Math.hypot(a.vx, a.vy) <= 0.6 ? Math.round(Math.abs(Math.sin(ceremony.time * 6)) * 4) : 0);
/** Pokaali: pöydällä, herran sylissä tai pelaajan käsissä. z = pohjan korkeus metreinä. */
function drawTrophy(x: number, y: number, z: number, by: Actor | null) {
  const c = trophySprite(store.seasons[seasonKind()!]!.format), up = Math.round(z * SPRITE.scale * SPRITE.up) + (by ? liftHop(by) : 0);
  if (by?.act === 'bring') { x += Math.round(Math.cos(by.facing) * 10); y += Math.round(Math.sin(by.facing) * 6); }
  ctx.drawImage(c, x - Math.floor(c.width / 2), y - up - c.height);
  // Kiilto kiertää pokaalin pinnalla
  const k = Math.floor(ceremony.time * 5) % 8, gx = x - 4 + ((k * 5) % 9), gy = y - up - c.height + 3 + ((k * 3) % 8);
  if (k % 2) { ctx.fillStyle = '#ffffff'; ctx.fillRect(gx - 2, gy, 5, 1); ctx.fillRect(gx, gy - 2, 1, 5); }
}
function drawPodium(x: number, y: number) {
  ctx.fillStyle = 'rgba(8,12,40,.32)'; ellipse(x + 1, y + 1, 15, 5);
  ctx.fillStyle = '#14172b'; ctx.fillRect(x - 13, y - 17, 27, 20); ctx.fillStyle = '#d82f38'; ctx.fillRect(x - 12, y - 16, 25, 5); ctx.fillStyle = '#8a1626'; ctx.fillRect(x - 12, y - 11, 25, 13); ctx.fillStyle = '#ffc62e'; ctx.fillRect(x - 12, y - 11, 25, 1);
}
/** Kättelijä tai palkittava ottelun jälkeen. */
function drawActor(a: Actor, i: number, sx: number, sy: number) {
  const speed = Math.hypot(a.vx, a.vy), run = Math.floor((a.stride / (Math.PI * 2)) * RUN_FRAMES) % RUN_FRAMES, moving = speed > 0.6, cheer = a.act === 'cheer' || (a.act === 'arms' && !moving), star = cheer && !ceremony.cup && a === ceremony.star(), t = ceremony.time;
  const jump = cheer ? Math.round(Math.abs(Math.sin(t * (star ? 5 : 7) + i * 1.3)) * (star || ceremony.cup ? 9 : 5)) : a.act === 'lift' ? liftHop(a) : lift(a.x);
  const [pose, arm] = moving ? ['run' as Pose, WALKING[a.act] ?? 'carry'] : ACTS[a.act];
  if (star) { ctx.fillStyle = '#ffe14a'; for (let k = 0; k < 48; k++) if (k % 4 < 3) { const q = (k / 48) * Math.PI * 2 + t; ctx.fillRect(Math.round(sx + Math.cos(q) * 20), Math.round(sy + Math.sin(q) * 10), 2, 2); } }
  ctx.fillStyle = 'rgba(8,12,40,.32)'; ellipse(sx + 1, sy, 10, 4);
  ctx.drawImage(playerSprite({ team: a.team, hand: a.hand, number: a.number, pose, dir: dirOf(a.facing), frame: moving ? run : pose === 'bum' ? 0 : Math.floor(t * (cheer ? 5 : a.act === 'clap' ? 7 : 1.6) + i * 0.37) % 2,
    arm: arm === 'carry' && (a.team === 'ref' || a.team === 'lady' || a.team === 'gent') ? 'hang' : arm, keeper: a.keeper, medal: a.medal }), sx - ANCHOR.x, sy - jump - ANCHOR.y);
}
/** Paperisilppu parhaan pelaajan yllä. */
const PAPER = ['#ffe14a', '#ff5a3c', '#6fe06a', '#7fe0ff', '#ffffff'];
function drawPaper(cx: number, cy: number, wide = 120, tall = 95, count = 46) {
  for (let k = 0; k < count; k++) {
    const life = (ceremony.time * (0.22 + (k % 7) * 0.02) + k * 0.137) % 1, x = Math.round(cx + ((k * 53) % wide) - wide / 2 + Math.sin(ceremony.time * 3 + k) * 4), y = Math.round(cy - tall + life * tall);
    ctx.fillStyle = PAPER[k % PAPER.length]; ctx.fillRect(x, y, Math.sin(ceremony.time * 8 + k) > 0 ? 2 : 1, 2);
  }
}

/** Huoltomies ja mopin märkä jälki. */
const janitor = new Janitor();
function drawJanitor(sx: number, sy: number) {
  const m = janitor.man!;
  ctx.fillStyle = 'rgba(8,12,40,.32)'; ellipse(sx + 1, sy, 10, 4);
  ctx.drawImage(playerSprite({ team: 'janitor', hand: 1, number: 3, pose: 'run', dir: dirOf(m.facing), frame: Math.floor((m.stride / (Math.PI * 2)) * RUN_FRAMES) % RUN_FRAMES, arm: 'mop' }), sx - ANCHOR.x, sy - lift(m.x) - ANCHOR.y);
}
/** Peli seisoo: erätauko, oma tauko tai kaksinpelin tauko. */
const resting = () => world.breakTime > 0 || (launch !== null && !world.over && (paused || (net !== null && (netMenu === 'pause' || netMenu === 'gone'))));

/** Tuomari: käsi ylös rikkeestä ja aloituksen pillissä. */
function drawRef(sx: number, sy: number) {
  const r = view.ref, e = view.event, moving = Math.hypot(r.vx, r.vy) > 0.6;
  const up = view.draw ? view.draw.stage === 'live' : e !== null && e.type === 'foul' && view.time - e.time < 1.8, k = view.booking;
  const arm: Arm = k ? (k.stage === 'run' ? 'whistle' : k.stage === 'point' || k.t < 0.5 ? 'point' : 'hang') : up ? 'up' : 'hang';
  ctx.fillStyle = 'rgba(8,12,40,.32)';
  ellipse(sx + 1, sy, 10, 4);
  ctx.drawImage(playerSprite({ team: 'ref', hand: 1, number: 7, pose: moving ? 'run' : 'idle', dir: dirOf(r.facing),
    frame: moving ? Math.floor((r.stride / (Math.PI * 2)) * RUN_FRAMES) % RUN_FRAMES : Math.floor(view.time * 1.6) % 2, arm }), sx - ANCHOR.x, sy - ANCHOR.y);
}

/** Iso nuoli ruudun reunassa: mihin päähän hyökätään. Suunnan vaihtuessa se vilkkuu hetken isompana, ja maalin näkyessä se siirtyy maalin viereen. */
function drawWay(down: boolean, since: number) {
  const fresh = since < 1.2, size = fresh ? 20 : 14, bob = Math.round(Math.abs(Math.sin(view.time * (fresh ? 8 : 3))) * 5), goal = (down ? 1 : -1) * GOAL.line * PY - camY, x = Math.round(vw / 2) + (Math.abs(goal) < vh / 2 + 20 ? 95 : 0), tip = down ? vh - 8 - bob : 8 + bob;
  const row = (y: number, half: number) => ctx.fillRect(x - half, down ? tip - y : tip + y, half * 2 + 1, 1);
  const shape = (grow: number) => { for (let y = -grow; y < size * 2 + grow; y++) row(y, y < size + grow ? Math.max(0, Math.round((y + grow) * 0.95)) : Math.round(size * 0.42) + grow); };
  ctx.globalAlpha = fresh ? 1 : 0.65; ctx.fillStyle = '#14172b'; shape(2); ctx.fillStyle = fresh && Math.floor(since * 8) % 2 ? '#ffffff' : '#ffe14a'; shape(0); ctx.globalAlpha = 1;
}

/** Pelaajien värit: toinen on käytössä vain, kun samalla koneella pelaa kaksi. */
const TINT: Record<Team, string> = { home: '#ffe14a', away: '#5fe3ff' };
const humans = (): Team[] => (local ? ['home', 'away'] : ['home']);
const padIn = (team: Team) => (team === 'away' && view.guest ? view.guest : view);
function drawMarker(sx: number, sy: number, color: string) {
  ctx.fillStyle = color;
  for (let k = 0; k < 40; k++) {
    if (k % 10 > 6) continue;
    const a = (k / 40) * Math.PI * 2 + view.time * 1.5;
    ctx.fillRect(Math.round(sx + Math.cos(a) * 15), Math.round(sy + Math.sin(a) * 8), 2, 1);
  }
}

/** Yhtenäinen kahden pikselin viiva pisteiden kautta. */
function drawLine(points: { x: number; y: number }[], color: string) {
  ctx.fillStyle = color;
  let last = '';
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], n = Math.max(1, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    for (let k = 0; k <= n; k++) {
      const x = Math.round(a.x + ((b.x - a.x) * k) / n), y = Math.round(a.y + ((b.y - a.y) * k) / n), key = `${x},${y}`;
      if (key !== last) ctx.fillRect(x, y, 2, 2);
      last = key;
    }
  }
}

function drawHint(sx: number, sy: number, color: string) {
  ctx.fillStyle = color;
  for (let k = 0; k < 24; k += 2) {
    const a = (k / 24) * Math.PI * 2;
    ctx.fillRect(Math.round(sx + Math.cos(a) * 13), Math.round(sy + Math.sin(a) * 7), 2, 1);
  }
}

const tags = new Map<string, HTMLCanvasElement>();
/** Pieni lappu pelaajan yläpuolella: jäähyn jäljellä olevat sekunnit. */
function drawTag(text: string, x: number, y: number) {
  let tag = tags.get(text);
  if (!tag) {
    const b = new Buf(textWidth(text, 2) + 6, 16);
    b.rect(0, 0, b.w, b.h, 0x14172b); b.rect(1, 1, b.w - 2, b.h - 2, 0xffe14a); b.text(text, 3, 3, 0x14172b, 2);
    tags.set(text, tag = b.toCanvas());
  }
  ctx.drawImage(tag, Math.round(x - tag.width / 2), y - 8);
}

/** Aloituksen valittu kohde: viiva ja rengas kentällä. */
const aimPoint = (team: Team) => {
  const t = drawTarget(view, team), c = view.players[padIn(team).controlled];
  return t === null ? { x: c.x, y: c.y + (team === 'home' ? -5 : 5), self: true } : { x: view.players[t].x, y: view.players[t].y, self: false };
};
function drawAim(X: (x: number) => number, Y: (y: number) => number, team: Team) {
  const t = aimPoint(team), from = { x: X(0), y: Y(0) }, to = { x: X(t.x), y: Y(t.y) };
  drawLine([from, to], TINT[team]);
  ctx.fillStyle = TINT[team];
  const r = 15 + Math.sin(view.time * 7) * 2;
  if (!t.self) for (let k = 0; k < 44; k++) ctx.fillRect(Math.round(to.x + Math.cos((k / 22) * Math.PI) * r), Math.round(to.y + Math.sin((k / 22) * Math.PI) * r * 0.55), 2, 2);
}
/** Nuoli kohdepelaajan pään päällä tai itselle vedettäessä viivan päässä. */
function drawAimMark(X: (x: number) => number, Y: (y: number) => number, team: Team) {
  const t = aimPoint(team), up = t.self && team === 'home', x = X(t.x), bob = Math.round(Math.sin(view.time * 7) * 2), y = t.self ? Y(t.y) : Y(t.y) - 48 + bob;
  for (let k = 0; k < 7; k++) {
    const w = up ? k : 6 - k; // itselle vedettäessä kärki osoittaa eteenpäin
    ctx.fillStyle = '#14172b'; ctx.fillRect(x - w - 1, y + k - 1, w * 2 + 3, 3);
  }
  for (let k = 0; k < 7; k++) { const w = up ? k : 6 - k; ctx.fillStyle = TINT[team]; ctx.fillRect(x - w, y + k, w * 2 + 1, 1); }
}

/** Voimamittari ohjattavan pelaajan alla. */
function drawPower(p: Player, sx: number, sy: number, held: World['hold']) {
  const hold = held && held.t >= PASS.tap ? Math.min(1, (held.t - PASS.tap) / PASS.full) : null;
  if (!p.charge && hold === null) return;
  const k = p.charge ? chargePower(p.charge) : hold!, w = 24;
  ctx.fillStyle = '#14172b'; ctx.fillRect(sx - w / 2 - 1, sy + 11, w + 2, 5);
  // Vedossa väri kertoo tarkkuuden, syötössä pituuden
  const s = p.charge ? meterSpread(p.charge) : 0;
  ctx.fillStyle = p.charge ? (s < 0.6 ? '#6fe06a' : s < 1.1 ? '#ffe14a' : s < 1.8 ? '#ff5a3c' : '#a81e2e') : k < 0.5 ? '#6fe06a' : k < 0.85 ? '#ffe14a' : '#ff5a3c';
  ctx.fillRect(sx - w / 2, sy + 12, Math.max(1, Math.round(w * k)), 3);
  // Tarkat kohdat: neljäsosa (alas) ja kolme neljäsosaa
  if (p.charge) { ctx.fillStyle = '#ffffff'; for (const at of [0.25, 0.75]) ctx.fillRect(sx - w / 2 + w * at, sy + 10, 1, 7); }
}

/** Sisäänlyöjän jäljellä oleva aika. */
function drawHitInClock(X: (x: number) => number, Y: (y: number) => number) {
  const r = view.restart;
  if (r?.stage !== 'ready' || drill) return; // harjoituksessa ei ole aikarajaa
  const p = view.players[r.taker], k = Math.max(0, 1 - r.t / HITIN.time), x = X(p.x), y = Y(p.y) - 46;
  ctx.fillStyle = '#14172b'; ctx.fillRect(x - 14, y, 28, 6);
  ctx.fillStyle = k > 0.35 ? '#ffffff' : '#ff5a3c'; ctx.fillRect(x - 13, y + 1, Math.round(26 * k), 4);
}

function drawBall(x: number, ground: number, z: number) {
  const y = ground - Math.round(z * SPRITE.scale * SPRITE.up);
  ctx.fillStyle = 'rgba(8,12,40,.45)'; ctx.fillRect(x - 1, ground + 1, 4, 2);
  ctx.fillStyle = '#14172b'; ctx.fillRect(x - 2, y - 3, 5, 5);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 1, y - 3, 3, 5); ctx.fillRect(x - 2, y - 2, 5, 3);
  ctx.fillStyle = '#aeb6c8'; ctx.fillRect(x - 1, y + 1, 3, 1); ctx.fillRect(x, y - 1, 1, 1);
}

/** Lyhyt vana kovan laukauksen perään. */
type Trail = { x: number; y: number; z: number }[];
const trails: { game: Trail; replay: Trail } = { game: [], replay: [] };
const fires = { game: new Fire(), replay: new Fire() };
const nets = { game: new Netting(), replay: new Netting() };
/** Maalin kuva: paikallaan valmis, heiluessa piirretään uudelleen. */
function goalImage(s: -1 | 1, net: Netting) {
  const hits = net.of(s, view.time);
  return hits.length ? buildGoal(s < 0, (x, y, v) => sway(hits, view.time, x, y, v)) : s < 0 ? goals.far : goals.near;
}

/** Laidan yli hyppäävän korkeus pikseleinä. */
const lift = (x: number) => Math.round(hop(x) * SPRITE.scale * SPRITE.up);
/** Penkille menevä tai kentälle nouseva pelaaja. */
function drawWalker(q: Walker, sx: number, sy: number) {
  const walk = q.pose === 'walk';
  ctx.fillStyle = 'rgba(8,12,40,.32)'; ellipse(sx + 1, sy, 10, 4);
  ctx.drawImage(playerSprite({ team: q.team, hand: q.hand, number: q.number, pose: walk ? 'run' : 'idle', dir: walk ? dirOf(Math.atan2(q.vy, q.vx)) : q.x > 0 ? 8 : 0,
    frame: walk ? Math.floor((q.stride / (Math.PI * 2)) * RUN_FRAMES) % RUN_FRAMES : Math.floor(view.time * 1.6) % 2 }), sx - ANCHOR.x, sy - ANCHOR.y);
}

/** Kiukkuinen huitoo jäähypenkillä välillä käsillään. */
function angry(p: Player): { arm?: Arm; frame: number } {
  const k = view.penalties.find((q) => view.players[q.slot] === p);
  return k?.mood === 2 && k.left % 7 > 3.5 ? { arm: 'rage', frame: Math.floor(view.time * 5) % 2 } : { frame: 0 };
}
function drawBench(ox: number, oy: number) {
  for (const q of scene.walkers) {
    if (ceremony.on && !q.hurt) continue; // kentällä kättelemässä
    const x = Math.round(ox + q.x * PX), y = Math.round(oy + q.y * PY);
    if (q.pose === 'sit') ctx.drawImage(playerSprite({ team: q.team, hand: q.hand, number: q.number, pose: 'sit', dir: q.x > 0 ? 8 : 0, frame: 0 }), x - ANCHOR.x, y - ANCHOR.y);
    if (q.hurt) {
      // Loukkaantuneen merkki
      const cx = x + 15, cy = y - 14;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - 4, cy - 4, 9, 9);
      ctx.fillStyle = '#d82f38'; ctx.fillRect(cx - 1, cy - 3, 3, 7); ctx.fillRect(cx - 3, cy - 1, 7, 3);
    }
  }
  if (ceremony.on) for (const a of [...ceremony.actors].sort((p, q) => p.y - q.y)) if (a.act === 'bench' && (a.team === 'home' || a.team === 'away'))
    ctx.drawImage(playerSprite({ team: a.team, hand: a.hand, number: a.number, pose: 'sit', dir: a.x > 0 ? 8 : 0, frame: 0 }), Math.round(ox + a.x * PX) - ANCHOR.x, Math.round(oy + a.y * PY) - ANCHOR.y);
  // Toimitsijat seuraavat palloa pöytänsä takana
  STAFF_Y.forEach((py, k) => {
    const s = bench.flip ? -1 : 1, x = ox + s * STAFF_X, y = oy + py, a = Math.atan2(view.ball.y * PY - py, s * (STAFF_X - view.ball.x * PX * s)), turn = Math.max(-2, Math.min(2, Math.round((a / (Math.PI * 2)) * DIRS)));
    ctx.drawImage(playerSprite({ team: 'staff', hand: 1, number: [4, 6][k], pose: 'sit', dir: s > 0 ? 8 - turn : (turn + DIRS) % DIRS, frame: 0 }), x - ANCHOR.x, y + 4 - ANCHOR.y);
  });
  // Jäähypenkit toimitsijapöydän molemmin puolin
  for (const s of [-1, 1]) {
    const x = Math.round(ox + (bench.flip ? -1 : 1) * PENALTY.x * PX), y = Math.round(oy + s * (PENALTY.y + PENALTY.gap / 2) * PY);
    ctx.fillStyle = '#1a1e30'; ctx.fillRect(x - 6, y - 20, 14, 36);
    ctx.fillStyle = '#9a6b3c'; ctx.fillRect(x - 5, y - 19, 12, 34);
  }
  if (!ceremony.on) for (const p of view.players.filter(seated).sort((a, b) => a.y - b.y))
    ctx.drawImage(playerSprite({ team: p.team, hand: p.hand, number: p.number, pose: 'sit', dir: p.x > 0 ? 8 : 0, ...angry(p) }), Math.round(ox + p.x * PX) - ANCHOR.x, Math.round(oy + p.y * PY) + 4 - ANCHOR.y);
}

const pip = $<HTMLCanvasElement>('#replay canvas'), pipCtx = pip.getContext('2d', { alpha: false })!;
const pipCam = { x: 0, y: 0 };
/** Hidastus omassa pienessä ruudussa: sama piirto pienemmälle kankaalle, kamera seuraa palloa. */
function drawReplay() {
  const main = { ctx, vw, vh, camX, camY, scene, view }, w = Math.round(Math.min(250, vw * 0.42)), h = Math.round(w * 0.74);
  if (pip.width !== w || pip.height !== h) { pip.width = w; pip.height = h; }
  pip.style.width = `${w * zoom}px`; pip.style.height = `${h * zoom}px`;
  scene = replay.scene(); view = scene.w;
  ctx = pipCtx; vw = w; vh = h; camX = pipCam.x; camY = pipCam.y;
  drawScene(true);
  ({ ctx, vw, vh, camX, camY, scene, view } = main);
}
let acc = 0, camWas = 0; // seuraavaan askeleeseen kertynyt aika, kamera ennen viimeisintä askelta
function draw(seconds = 0) {
  const w = net?.live && net.view(seconds), t = acc / DT, cam = camY;
  scene = w ? { w, walkers: bench.list(), offsets: world.players.map((_, i) => bench.offset(i)) } : smooth.scene(world, bench, t);
  view = scene.w;
  camY = camWas + (camY - camWas) * t;
  drawScene(false);
  camY = cam;
  if (replay.on) drawReplay();
}
/** Numerot 0-9 kentän pintaan: 5 x 7 ruutua, rivit ylhäältä alas. */
const DIGITS = ['01110 11011 11011 11011 11011 11011 01110', '00110 01110 00110 00110 00110 00110 01111', '01110 11011 00011 00110 01100 11000 11111', '11110 00011 00011 01110 00011 00011 11110', '00011 00111 01111 11011 11111 00011 00011',
  '11111 11000 11110 00011 00011 11011 01110', '01110 11000 11000 11110 11011 11011 01110', '11111 00011 00011 00110 00110 01100 01100', '01110 11011 11011 01110 11011 11011 01110', '01110 11011 11011 01111 00011 00011 01110'].map((d) => d.split(' '));
/** Erän viimeiset 10 sekuntia kentän pinnassa molempien puoliskojen keskellä lattian vaaleana sävynä. Pelaajat ja pallo piirtyvät päälle. */
const LAST = { from: 10, cell: 0.8, tone: 0.28, flash: 0.17 }; // cell = numeron ruudun sivu (m), tone = kuinka paljon numero erottuu lattiasta (0-1), flash = lisä sekunnin vaihtuessa
function drawLast(X: (x: number) => number, Y: (y: number) => number) {
  const left = Math.ceil(world.clock);
  if (launch === null && !net || !world.ai || drill || world.shootout || world.over || world.breakTime > 0 || left < 1 || left > LAST.from) return;
  const text = [...String(left)].map(Number), wide = text.length * 6 - 1, c = LAST.cell;
  ctx.fillStyle = lineColor; ctx.globalAlpha = LAST.tone + LAST.flash * Math.max(0, 1 - (left - world.clock) * 3); // kirkastuu sekunnin vaihtuessa
  for (const side of [-1, 1]) text.forEach((d, n) => DIGITS[d].forEach((row, j) => {
    for (let i = 0; i < 5; i++) if (row[i] === '1') {
      const x = (n * 6 + i - wide / 2) * c, y = side * RINK.halfL / 2 + (j - 3.5) * c, l = X(x), top = Y(y);
      ctx.fillRect(l, top, X(x + c) - l, Y(y + c) - top);
    }
  }));
  ctx.globalAlpha = 1;
}
function drawScene(slow: boolean) {
  const trail = slow ? trails.replay : trails.game;
  const ball = view.ball;
  const limit = !slow && store.shown === 100 ? 0 : Math.max(0, RINK.halfL * PY + 72 - vh / 2); // koko kentän näkymä pysyy paikallaan
  const cam = Math.round(Math.max(-limit, Math.min(limit, camY)));
  const wide = Math.max(0, RINK.halfW * PX + 24 - vw / 2);
  const ox = Math.floor(vw / 2) - Math.round(Math.max(-wide, Math.min(wide, camX))), oy = Math.floor(vh / 2) - cam; // kentän keskipiste ruudulla
  const X = (x: number) => Math.round(ox + x * PX), Y = (y: number) => Math.round(oy + y * PY);
  const ax = ox - ARENA.w / 2, ay = oy - ARENA.h / 2;

  ctx.fillStyle = '#1f2338';
  ctx.fillRect(0, 0, vw, vh);
  ctx.drawImage(arena.back[Math.floor(view.time * (view.goalTimer > 0 ? 8 : 3.2)) % 4], ax, ay);
  if (!slow) drawLast(X, Y);
  drawBench(ox, oy);
  const demo = view.autopilot || slow || view.breakTime > 0 || view.over, shift = scene.offsets;
  const PX_ = (i: number) => X(view.players[i].x + shift[i].x), PY_ = (i: number) => Y(view.players[i].y + shift[i].y);

  const items: { y: number; draw: () => void }[] = ceremony.on ? ceremony.actors.flatMap((a, i) => (a.act === 'bench' ? [] : [{ y: a.y, draw: () => drawActor(a, i, X(a.x), Y(a.y)) }])) : view.players.flatMap((p, i) => (seated(p) ? [] : [{ y: p.y + shift[i].y, draw: () => {
    const moving = shift[i].x !== 0 || shift[i].y !== 0;
    drawPlayer(p, i, PX_(i), PY_(i) - (moving || p.out ? lift(p.x + shift[i].x) : 0), moving);
  } }]));
  for (const q of scene.walkers) if (q.pose !== 'sit' && (!ceremony.on || q.hurt)) items.push({ y: q.y, draw: () => drawWalker(q, X(q.x), Y(q.y) - lift(q.x)) });
  if (!ceremony.on) items.push({ y: view.ref.y, draw: () => drawRef(X(view.ref.x), Y(view.ref.y)) });
  // Maalissa oleva pallo piirretään verkon oikealle puolelle
  const held = ball.owner !== null && view.players[ball.owner].role === 'G' ? view.players[ball.owner] : null; // kädessä oleva pallo piirretään hahmon päälle
  const inNet = held ? held.y + 0.01 : view.goalTimer > 0 ? Math.sign(ball.y) * GOAL.line : ball.y;
  if (ball.kind === 'shot' && ball.owner === null && view.goalTimer <= 0) trail.push({ x: ball.x, y: ball.y, z: ball.z });
  else trail.length = 0;
  if (trail.length > 6) trail.shift();
  const fire = slow ? fires.replay : fires.game;
  fire.update(view);
  for (const p of fire.puffs) items.push({ y: p.y, draw: () => {
    const k = puffLook(p, view.time);
    ctx.globalAlpha = k.alpha; ctx.fillStyle = k.color;
    ctx.fillRect(X(p.x) + Math.round(k.dx - k.size / 2), Y(p.y) - Math.round(p.z * SPRITE.scale * SPRITE.up + k.up + k.size / 2) - 1, k.size, k.size);
    ctx.globalAlpha = 1;
  } });
  items.push({ y: inNet, draw: () => {
    trail.forEach((t, i) => {
      ctx.fillStyle = `rgba(255,255,255,${0.08 + i * 0.07})`;
      ctx.fillRect(X(t.x) - 1, Y(t.y) - Math.round(t.z * SPRITE.scale * SPRITE.up) - 2, 3, 3);
    });
    if (!view.restart?.fly) drawBall(X(ball.x), Y(ball.y), ball.z);
  } });
  const netting = slow ? nets.replay : nets.game;
  netting.update(view);
  for (const s of [-1, 1] as const) items.push({ y: s * GOAL.line + (s > 0 ? 0.05 : -0.05), draw: () =>
    ctx.drawImage(goalImage(s, netting), X(0) - GOAL_ANCHOR.x, Y(s * GOAL.line) - GOAL_ANCHOR.y) });
  // Etulaita peittää kaiken takanaan: mailat eivät saa näkyä sen alapuolella.
  const r = RINK.corner, side = RINK.halfW, end = RINK.halfL - 0.3;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(X(-side) - 40, -10);
  ctx.lineTo(X(-side) - 40, Y(end - r));
  ctx.lineTo(X(-side), Y(end - r));
  ctx.ellipse(X(-side + r), Y(end - r), r * PX, r * PY, 0, Math.PI, Math.PI / 2, true);
  ctx.ellipse(X(side - r), Y(end - r), r * PX, r * PY, 0, Math.PI / 2, 0, true);
  ctx.lineTo(X(side) + 40, Y(end - r));
  ctx.lineTo(X(side) + 40, -10);
  ctx.clip();
  if (!demo && view.goalTimer <= 0) for (const t of humans()) { const i = padIn(t).controlled; drawMarker(PX_(i), PY_(i), TINT[t]); }
  // Himmeä rengas: syötön vastaanottaja tai pelaaja, johon A vaihtaa
  const plans = demo ? [] : humans().map((t) => ({ t, preview: view.goalTimer > 0 || view.draw ? null : passPreview(view, readInput(t), t) })), previews = plans.flatMap((q) => q.preview ?? []);
  for (const { t, preview } of plans) {
    const foeBall = ball.owner !== null ? view.players[ball.owner].team !== t : ball.last !== t || ball.kind === 'loose';
    const mark = preview ? preview.target : foeBall && view.ai && view.goalTimer <= 0 && !view.draw && !view.solo ? nextPlayer(view, view.players[padIn(t).controlled]) : null;
    if (mark !== null) drawHint(X(view.players[mark].x), Y(view.players[mark].y), local ? TINT[t] : 'rgba(255,255,255,.8)');
  }
  for (const preview of previews) {
    const ground = preview.path.map((q) => ({ x: X(q.x), y: Y(q.y) }));
    if (preview.air && ground.length) {
      // Ilmasyöttö: varjo maassa ja putoamispaikka, itse kaari piirretään pelaajien päälle
      drawLine(ground, 'rgba(8,12,40,.3)');
      const end = ground[ground.length - 1];
      ctx.fillStyle = lineColor;
      for (let k = 0; k < 28; k++) ctx.fillRect(Math.round(end.x + Math.cos((k / 14) * Math.PI) * 9), Math.round(end.y + Math.sin((k / 14) * Math.PI) * 5), 2, 1);
    } else drawLine(ground, lineColor);
  }
  if (view.draw && !demo && !replay.on) for (const t of humans()) drawAim(X, Y, t);
  if (!slow) {
    for (const q of janitor.wet) { const k = 1 - (janitor.clock - q.at) / JANITOR.wet; ctx.fillStyle = `rgba(225,240,255,${(0.2 * k).toFixed(3)})`; ctx.fillRect(X(q.x) - 5, Y(q.y) - 2, 10, 5); }
    const m = janitor.man;
    if (m) items.push({ y: m.y, draw: () => drawJanitor(X(m.x), Y(m.y)) });
  }
  const cup = ceremony.trophy;
  if (cup) {
    const { stand } = MEDALS, by = cup.by; // käsissä oleva pokaali jää käsien taakse, jotta ote näkyy
    items.push({ y: stand.y, draw: () => drawPodium(X(stand.x), Y(stand.y)) });
    items.push({ y: !by ? cup.y + 0.01 : by.act === 'bring' && Math.sin(by.facing) > -0.4 ? by.y + 0.01 : by.y - 0.01, draw: () => drawTrophy(X(cup.x), Y(cup.y), cup.z, by) });
  }
  items.sort((a, b) => a.y - b.y).forEach((i) => i.draw());
  const star = ceremony.star();
  if (ceremony.lifting >= 0) drawPaper(X(PARTY.center.x), Y(PARTY.center.y + 4), 420, 300, 170);
  else if (!ceremony.cup && star?.act === 'cheer') drawPaper(X(star.x), Y(star.y));
  for (const preview of previews) if (preview.air) drawLine(preview.path.map((q) => ({ x: X(q.x), y: Y(q.y) - Math.round(q.z * SPRITE.scale * SPRITE.up) })), lineColor);
  if (view.draw && !demo && !replay.on) for (const t of humans()) drawAimMark(X, Y, t);
  if (!demo) for (const t of humans()) { const c = padIn(t), me = view.players[keeperHolds(view, t) ? ball.owner! : c.controlled]; drawPower(me, X(me.x), Y(me.y), c.hold); }
  drawHitInClock(X, Y);
  ctx.restore();
  ctx.drawImage(arena.front, ax, ay);
  if (view.ai) for (const k of view.penalties) { const p = view.players[k.slot]; drawTag(String(Math.ceil(k.left)), X(p.x), Y(p.y) - 46 - (seated(p) ? 0 : lift(p.x))); }
  const fly = view.restart?.fly;
  if (fly) drawBall(X(fly.x), Y(fly.y), fly.z);
  if (view.roam && !view.autopilot) drawWay(view.roam.down, view.time - view.roam.at);
}

// ---------- Tulostaulu ja tekstit ----------
const hud = { score: $('#score'), clock: $('#clock'), pens: $('#pens'), stats: $('#stats'), call: document.querySelector<HTMLElement>('#call')! };
const CALLS = { goal: 'MAALI!', save: 'TORJUNTA!', post: 'TOLPPA!', block: 'BLOKKI!', bump: 'PALLO IRTI!', steal: 'RIISTO!', cut: 'KATKO!', tackle: 'TAKLAUS!', out: 'YLI LAIDAN!', late: 'LIIAN HIDAS!', nogoal: 'EI MAALIA!',
  draw: '', early: '', through: 'LÄPI!', foul: '', penalty: '', injury: '', argue: '', mouth: '', calm: 'TUOMARI EI LÄMMENNYT' };

// Energiat: kentällä olevat ylhäällä, vaihtopenkki pienempänä alla
const makeRows = (id: string) => Array.from({ length: 5 }, () => {
  const row = document.createElement('div'), num = document.createElement('b'), bar = document.createElement('i'), fill = document.createElement('u');
  bar.append(fill); row.append(num, bar); document.querySelector(id)!.append(row);
  return { row, num, fill, last: '' };
});
const rows = { home: { line: makeRows('#line'), bench: makeRows('#bench') }, away: { line: makeRows('#line2'), bench: makeRows('#bench2') } };
function drawEnergy() {
  $('.energy').hidden = world.roam !== null; $('#foes').hidden = !local; document.body.classList.toggle('two', local !== null);
  const show = (r: (typeof rows.home.line)[number], p: { number: number; energy: number }, cls: string, odd = false) => {
    const pct = Math.round(p.energy * 50) * 2, key = `${p.number}|${pct}|${cls}|${odd}`;
    if (r.last === key) return;
    r.last = key; r.num.textContent = `${p.number}${odd ? '*' : ''}`; r.row.className = cls;
    r.fill.style.width = `${pct}%`; r.fill.style.background = pct > 60 ? '#6fe06a' : pct > 30 ? '#ffe14a' : '#ff5a3c';
  };
  for (const t of humans()) {
    const from = t === 'home' ? 0 : 6, me = t === 'away' && world.guest ? world.guest.controlled : world.controlled;
    rows[t].line.forEach((r, i) => { const p = world.players[from + i]; show(r, p, (from + i === me ? 'me' : '') + (p.changing ? ' out' : '') + (p.out ? ' pen' : ''), misfit(p) > 0); }); // tähti = pelaa väärällä pelipaikalla
    rows[t].bench.forEach((r, i) => show(r, world.bench[t][i], world.bench[t][i].hurt ? 'hurt' : ''));
  }
}
const setText = (el: Element, s: string) => { if (el.textContent !== s) el.textContent = s; };
const minutes = (t: number, pad: number) => { const s = Math.ceil(t); return `${String(Math.floor(s / 60)).padStart(pad, '0')}:${String(s % 60).padStart(2, '0')}`; };
/** Rangaistuslaukauskilpailun tulokset: yksi ruutu jokaisesta vedosta. */
let kicksKey = '';
function drawKicks() {
  const s = world.shootout, box = $('#kicks'), now = s ? JSON.stringify([s.kicks, s.turn, s.winner]) : '';
  if (now === kicksKey) return;
  kicksKey = now; box.hidden = !s;
  if (!s) return;
  const size = Math.max(SHOOTOUT.best, s.kicks.home.length, s.kicks.away.length), from = Math.max(0, size - 10); // pitkästä kilpailusta viimeiset kymmenen
  box.replaceChildren(...(['home', 'away'] as Team[]).map((t) => {
    const row = document.createElement('div'), sum = document.createElement('b'), goals = s.kicks[t].filter(Boolean).length;
    row.className = t + (s.turn === t && !s.winner ? ' turn' : ''); sum.textContent = String(goals); row.append(sum);
    row.setAttribute('role', 'img'); row.setAttribute('aria-label', tx`${teamName(t)}: ${goals} maalia, ${s.kicks[t].length} vetoa`);
    for (let k = from; k < size; k++) { const i = document.createElement('i'), r = s.kicks[t][k]; i.className = r === undefined ? '' : r ? 'in' : 'no'; i.textContent = r === undefined ? '' : r ? '●' : '×'; row.append(i); }
    return row;
  }));
}
/** Jäähykellot kellon alla: numero, nimi ja jäljellä oleva aika. */
let pensKey = '';
function drawPens() {
  const list = world.penalties.map((k) => ({ team: k.team, number: world.players[k.slot].number, left: k.left })), now = list.map((k) => `${k.team}${k.number}`).join();
  if (now !== pensKey) {
    pensKey = now;
    hud.pens.replaceChildren(...list.map((k) => {
      const row = document.createElement('div'), time = document.createElement('span'), name = document.createElement('span');
      row.className = k.team; time.className = 'led'; time.setAttribute('role', 'timer'); name.textContent = `${k.number} ${who(k.team, k.number)}`;
      row.append(time, name);
      return row;
    }));
  }
  list.forEach((k, i) => led(hud.pens.children[i].firstElementChild as HTMLElement, minutes(k.left, 1)));
}
/** Oman joukkueen pelaajatilastot: näkyvissä, ellei pelaaja piilota niitä. Valinta muistetaan. */
function drawStats() {
  hud.stats.hidden = !store.stats || local !== null || drill !== null || !world.ai; // harjoitukset eivät kerrytä tilastoja
  $('#more').hidden = local !== null || drill !== null || !world.ai;
  if (hud.stats.hidden) return;
  const on = new Set(world.players.slice(0, 6).map((p) => p.number));
  const rows = cards.home.map((c) => ({ n: c.number, name: shortName(c.name), on: on.has(c.number), s: world.stats.home[c.number] ?? emptyStat() })), now = JSON.stringify(rows);
  if (now === statsKey) return;
  statsKey = now;
  const line = (tag: string, cells: (string | number)[], cls = '') => {
    const tr = document.createElement('tr'); tr.className = cls;
    tr.append(...cells.map((c) => Object.assign(document.createElement(tag), { textContent: String(c), className: c === 0 ? 'zero' : '' })));
    return tr;
  };
  const table = document.createElement('table'), head = line('th', ['#', tx('Pelaaja'), tx('M'), tx('S'), tx('L'), tx('J')]);
  [tx('Numero'), '', tx('Maalit'), tx('Syötöt'), tx('Laukaukset kohti maalia'), tx('Jäähyt')].forEach((t, i) => { (head.children[i] as HTMLElement).title = t; });
  table.append(head, ...rows.map((r) => line('td', [r.n, r.name, r.s.goals, r.s.assists, r.s.shots, r.s.penalties], r.on ? 'on' : '')));
  hud.stats.replaceChildren(table);
}
$('#more').addEventListener('pointerdown', (e) => e.preventDefault()); // näppäimistö jää pelille
$('#more').onclick = () => {
  store.stats = !store.stats; saveStore(store); showMore(); $('#more').blur();
};
function showMore() {
  $('#more').setAttribute('aria-expanded', String(store.stats)); $('#more').textContent = store.stats ? '-' : '+';
  $('#more').title = store.stats ? tx('Piilota pelaajatilastot') : tx('Näytä pelaajatilastot'); $('#more').setAttribute('aria-label', $('#more').title);
}
/** Napin nimi sille, millä pelaaja pelaa. */
function key(a: keyof typeof store.keys, team: Team = 'home') {
  const d = local ? local[team] : padTalk && padIndex >= 0 ? padIndex : 'keys', p = d === 'keys' ? undefined : padList.find((q) => q.index === d);
  return p ? padKey(p, padSetup(store, p), a) : keyName(store.keys[a])!.toUpperCase();
}
function drawHud() {
  $('#replay').hidden = $('#dim').hidden = !replay.on; fullButton.hidden = !canFull || replay.on; $('#mute').hidden = $('#off').hidden = replay.on; $('.bar').hidden = replay.on || menu.isOpen;
  drawEnergy();
  led(hud.clock, world.ai && !drill && !world.shootout ? minutes(world.clock, 2) : '--:--');
  setText($('#period'), drill ? drillName(drill) : world.shootout ? tx('Rankkarit') : world.period > MATCH.periods ? tx('Jatkoaika') : tx`${world.period}. erä`);
  setText($('#shots'), world.roam ? String(world.onGoal.home) : `${world.onGoal.home} - ${world.onGoal.away}`);
  drawPens(); drawKicks(); drawStats();
  $('#result').hidden = !notice && !(launch && (world.over || drill?.stage === 'done') && reported && !ceremony.busy);
  $('#result').classList.toggle('show', ceremony.on && !notice);
  drawAfter();
  const score = drill ? drill.score : world.score;
  led(hud.score, world.roam ? String(score.home) : `${score.home}-${score.away}`);
  const e = world.event, show = e !== null && !((e.type === 'steal' || e.type === 'cut') && e.team === 'away' && !local) && world.time - e.time < (e.type === 'goal' || e.type === 'penalty' || e.type === 'injury' || e.type === 'mouth' || e.type === 'argue' ? 2.2 : e.type === 'foul' ? 1.4 : 0.8);
  const r = world.restart, side: Team = r?.team ?? 'home', mine = r !== null && (side === 'home' || local !== null), whose = local ? `${names[side]}: ` : '';
  const hint = r ? (r.stage === 'ready' && mine ? whose + (r.kind === 'free' ? tx`SYÖTÄ (${key('pass', side)}, ${key('lob', side)}) TAI LAUO (${key('shoot', side)})` : tx`SYÖTÄ: ${key('pass', side)} tai ${key('lob', side)}`) : `${r.kind === 'free' ? tx('VAPAALYÖNTI') : tx('SISÄÄNLYÖNTI')}: ${names[r.team]}`) : keeperHolds(world) ? tx`SYÖTÄ MAALIVAHDILLA: ${key('pass')}` : '';
  let text = show ? tx(CALLS[e.type]) : hint, cls: string = show ? e.type : hint ? 'hint' : '';
  if (show && e.type === 'save' && e.grip) text = tx('LIIMAUS!');
  if (show && e.type === 'draw') text = local ? tx`${names[e.team]} VOITTI ALOITUKSEN!` : e.team === 'home' ? tx('ALOITUS VOITETTU!') : tx('VASTUSTAJA VEI ALOITUKSEN');
  if (show && e.type === 'early') text = local ? tx`${names[e.team]} HÄTÄILI!` : e.team === 'home' ? tx('LIIAN AIKAISIN!') : tx('VASTUSTAJA HÄTÄILI!');
  if (show && e.type === 'foul') { const n = world.fouls[e.team][e.who!] ?? 1; text = tx`${n > 1 ? `${n}. ` : ''}RIKE! ${e.who} ${who(e.team, e.who)}`; }
  if (show && e.type === 'penalty') text = tx`JÄÄHY ${world.rules.penalty} S! ${e.who} ${who(e.team, e.who)}`;
  if (show && e.type === 'argue') text = tx`${e.who} ${who(e.team, e.who)} KINASTELEE TUOMARIN KANSSA`;
  if (show && e.type === 'mouth') text = tx`JÄÄHY SUUNSOITOSTA! ${e.who} ${who(e.team, e.who)}`;
  if (show && e.type === 'injury') text = tx`LOUKKAANTUMINEN! ${e.who} ${who(e.team, e.who)}`;
  const way = world.roam && tx`HYÖKKÄÄ ${world.roam.down ? tx('ALAS') : tx('YLÖS')}`;
  if (way && !show && world.time - world.roam!.at < 1.5) { text = way; cls = 'hint'; }
  if (show && e.type === 'goal' && world.drill) text = way ? `${tx('MAALI!')}\n${way}` : tx('MAALI!');
  else if (show && e.type === 'goal' && world.goal) text = `${world.goal.hook ? tx('ILMAVEIVI!') : tx('MAALI!')}\n${world.goal.by} ${who(e.team, world.goal.by)}${world.goal.assist === null ? '' : ` (${who(e.team, world.goal.assist)})`}`;
  if (world.solo?.stage === 'ready') { cls = 'hint'; text = tx`LÄHDE YLÖS, VETO ${key('shoot')}`; }
  const d = world.draw;
  if (d) {
    cls = d.stage === 'live' ? 'now' : d.stage === 'wait' ? 'count' : 'hint';
    text = d.stage === 'live' ? tx('NYT!') : d.stage === 'wait' ? `${Math.ceil(d.whistle - d.t)}\n${tx`VALITSE SUUNTA, PILLISTÄ ${local ? tx('SYÖTTÖ') : key('pass')}`}` : replay.on ? '' : tx('ALOITUS');
  }
  // Maalivahdin aika syöttää: iso laskuri, joka on tärkeämpi kuin torjunnasta kertova teksti
  const team = keeperHolds(world) ? 'home' : keeperHolds(world, 'away') ? 'away' : null;
  if (team && world.ai && !d && !r && !world.players[world.ball.owner!].throw && !(show && e.grip)) {
    const left = Math.ceil(world.players[world.ball.owner!].hold);
    cls = left > 1 ? 'count big' : 'count big last'; text = `${left}\n${local ? tx`${names[team]}: SYÖTÄ MAALIVAHDILLA (${key('pass', team)})` : team === 'home' ? tx`SYÖTÄ MAALIVAHDILLA: ${key('pass')}` : tx('VASTUSTAJAN MAALIVAHTI')}`;
  }
  if (world.breakTime > 0) { cls = 'goal'; text = menu.isOpen ? '' : breakHead(); }
  if (world.solo && world.shootout) {
    const s = world.solo, number = world.players[s.slot].number, name = `${number} ${who(s.team, number)}`, own = s.team === 'home' || local !== null;
    cls = s.end === 'goal' ? 'goal' : 'hint';
    text = s.end ? (s.end === 'goal' ? `${tx('MAALI!')}\n${name}` : s.end === 'save' ? tx('TORJUNTA!') : s.end === 'miss' ? tx('OHI!') : tx('PALLO PYSÄHTYI!'))
      : s.stage === 'live' ? '' : `${names[s.team]}: ${name}${own ? `\n${tx`LÄHDE ${s.team === 'home' ? tx('YLÖS') : tx('ALAS')}, VETO ${key('shoot', s.team)}`}` : ''}`;
  }
  if (drill?.stage === 'after' && drill.result && !show) { text = tx(VERDICTS[drill.result]); cls = 'hint'; }
  if (world.over || notice || drill?.stage === 'done') text = '';
  setText(hud.call, text);
  hud.call.className = cls;
}

/** Kättelyn ja palkitsemisen teksti ruudun alareunassa. */
function drawAfter() {
  const box = $('#after'), shake = ceremony.stage === 'shake';
  box.hidden = !ceremony.busy || notice;
  if (box.hidden) return;
  const skip = padTalk ? key('pass') : 'Enter';
  box.classList.toggle('ask', ceremony.asking);
  if (ceremony.stage === 'trophy') {
    const s = store.seasons[seasonKind()!]!, h = ceremony.holder, name = h && cards.home.find((c) => c.number === h.number)?.name;
    (ceremony.asking ? ['', tx('Ohitetaanko varmasti?'), '', tx`${skip}: kyllä, ohita   ${padTalk ? key('shoot') : 'Esc'}: jatka juhlia`]
      : [tx(formatOf(s).name), tx`${names.home} VOITTI!`, h ? `${tx(TROPHIES[s.format].name)}: ${h.number} ${name ?? ''}` : tx(TROPHIES[s.format].name), tx`${skip}: ohita`]).forEach((t, i) => setText(box.children[i], t));
    return;
  }
  if (ceremony.stage === 'medals') { const s = store.seasons[seasonKind()!]!; [tx(formatOf(s).name), tx('MITALIEN JAKO'), names.home, tx`${skip}: ohita`].forEach((t, i) => setText(box.children[i], t)); return; }
  [shake ? tx('KIITOS PELISTÄ!') : tx('OTTELUN PARAS PELAAJA'), shake ? scoreLine() : praise.name, shake ? '' : `${praise.team}: ${praise.why}`, tx`${padTalk ? key('pass') : 'Enter'}: ohita`].forEach((t, i) => setText(box.children[i], t));
}

// ---------- Silmukka ----------
function startReplay(goal: number) { sound.play({ id: 'slowmo', vol: 0.8, x: 0 }); replayed = goal; replay.start(goal); trails.replay.length = 0; fires.replay.reset(); nets.replay.reset(); pipCam.x = world.ball.x * PX; pipCam.y = world.ball.y * PY * 0.75; }
function moveCamera() {
  if (world.breakTime > 0 || world.over) { camY += ((ceremony.cup ? -32 : 0) - camY) * (1 - Math.exp(-3 * DT)); return; } // penkit näkyviin
  if (world.solo) { camY += (world.ball.y * PY - 8 - camY) * (1 - Math.exp(-5 * DT)); return; }
  const me = world.players[world.controlled];
  const free = world.ball.owner !== world.controlled;
  const guest = local && world.guest ? world.players[world.guest.controlled] : null;
  // Yhteisellä ruudulla kamera seuraa palloa ja pitää kummankin pelaajan mahdollisimman hyvin näkyvissä
  const target = (guest ? world.ball.y * 0.8 + (me.y + guest.y) * 0.1 : world.autopilot ? world.ball.y : free ? me.y * 0.3 + world.ball.y * 0.7 : me.y + me.vy * 0.28) * PY - 8;
  camY += (target - camY) * (1 - Math.exp(-5 * DT));
}
let last = performance.now();
let leaving: false | 'full' | 'off' = false; // kysytään, poistutaanko koko näytöltä tai lopetetaanko ottelu
let mopWas = 0, stageWas = '', liftWas = -1;
function tick(now: number) {
  const passed = Math.min(0.1, (now - last) / 1000);
  stepPad(now);
  const was = replay.on;
  replay.advance(passed, (foe?.slow ?? store.slow) / 100);
  if (net && was && !replay.on) net.send({ t: 'watched', skip: false });
  acc += passed * (world.autopilot ? 1 : LEVELS[world.level].speed);
  last = now;
  const portrait = matchMedia('(orientation: portrait) and (pointer: coarse)').matches;
  while (acc >= DT) {
    acc -= DT; camWas = camY; smooth.reset();
    if (portrait || paused || (leaving && !net) || drill?.stage === 'done') continue;
    if (net && foe) { // peli etenee palvelimella, tästä lähtevät vain näppäimet
      if (net.live && !menu.isOpen && !world.over) net.input(readInput());
      tapped.clear(); moveCamera(); continue;
    }
    world.holdDraw = replay.on;
    smooth.keep(world, bench);
    if (drill) {
      const n = drill.n;
      stepDrill(world, drill, readInput());
      if (drill.n !== n) { bench.reset(); smooth.reset(); trails.game.length = 0; } // uusi toisto alkaa suoraan paikoiltaan
    } else step(world, readInput(), local ? readInput('away') : undefined);
    hear();
    tapped.clear();
    bench.update(world);
    if (drill && isDone(drill)) { finishDrill(drill); continue; }
    const own = launch !== null && !net, slow = own && !drill && !world.shootout && store.slow; // harjoituksessa ei hidastuksia, seuraava toisto alkaa heti
    if (slow) replay.record(world, bench);
    const e = world.event;
    if (slow && e?.type === 'goal' && replayed !== e.time && world.time - e.time > REPLAY.wait) startReplay(e.time);
    if (own && world.breakTime > 1.6 && !breakShown) {
      breakShown = true;
      menu.pause(breakHead(), `${scoreLine()}.${breakInfo()}${breakPlans()}`, undefined, canSwap());
    }
    if (world.over && !own) begin(true, { level: 'hard', rules: defaultRules(3) });
    else if (world.over && !reported && !replay.on) finish();
    moveCamera();
  }
  if (replay.on) {
    const b = replay.scene().w.ball, k = 1 - Math.exp(-4 * passed);
    pipCam.x += (b.x * PX - pipCam.x) * k; pipCam.y += (b.y * PY - 8 - pipCam.y) * k;
  }
  if (!portrait && !leaving && ceremony.update(passed)) openResult();
  if (ceremony.stage === 'best' && stageWas === 'shake') sound.play({ id: 'clap', vol: 1, x: 0 });
  if (ceremony.lifting !== liftWas) { liftWas = ceremony.lifting; if (liftWas >= 0 && ceremony.stage === 'trophy') { sound.play({ id: 'cheer', vol: liftWas ? 0.8 : 1, x: 0 }); if (!liftWas) { sound.play({ id: 'horn', vol: 0.9, x: 0, wait: 0.2 }); sound.play({ id: 'chant', vol: 1, x: 0, wait: 6 }); } } }
  stageWas = ceremony.stage;
  janitor.update(passed, resting(), { top: (camY - vh / 2) / PY, bottom: (camY + vh / 2) / PY, side: bench.flip ? -1 : 1 }, [...world.players.filter((p) => !p.out), world.ref, world.ball]);
  const mop = Math.sign(Math.sin(janitor.man?.stride ?? 0));
  if (launch && janitor.man?.mopping && mop !== mopWas) sound.play({ id: 'mop', vol: 0.7, x: janitor.man.x / 12 });
  mopWas = mop;
  sound.crowd(launch === null ? 0 : replay.on ? 0.45 : resting() ? 0.22 : drill ? 0.18 : ceremony.stage === 'trophy' ? 1 : ceremony.stage === 'medals' ? 0.75 : ceremony.stage === 'best' ? 0.6 : mood(world));
  draw(passed);
  drawHud();
  requestAnimationFrame(tick);
}
showMenu();
// ---------- Koko näyttö ----------
const muteButton = $('#mute');
muteButton.addEventListener('pointerdown', (e) => e.preventDefault());
muteButton.onclick = () => { store.muted = !store.muted; saveStore(store); applySettings(); menu.refresh(); muteButton.blur(); };
for (const type of ['pointerdown', 'keydown', 'click']) addEventListener(type, () => sound.wake(), true);
addEventListener('click', (e) => { if ((e.target as Element | null)?.closest?.('button:not(.try)')) sound.play({ id: 'click', vol: 1, x: 0 }); });
document.addEventListener('visibilitychange', () => (document.hidden ? sound.sleep() : sound.wake()));
const canFull = document.fullscreenEnabled === true;
async function setFull(on: boolean) {
  try {
    if (!on) { if (document.fullscreenElement) await document.exitFullscreen(); return; }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    // Esc tulee pelille, joka kysyy ennen poistumista. Pitkä painallus poistuu heti. Kaikki selaimet eivät tue tätä.
    await (navigator as { keyboard?: { lock?: (k: string[]) => Promise<void> } }).keyboard?.lock?.(['Escape']);
  } catch { /* selain ei salli: peli jatkuu ikkunassa */ }
}
/** Esc koko näytöllä: kysytään ensin. Esc, Enter ja välilyönti poistuvat, muu näppäin jatkaa. */
function askLeave(what: 'full' | 'off' = 'full') { leaving = what; setText($('#unfulltext'), what === 'off' ? tx('Lopetetaanko ottelu ja palataan päävalikkoon?') : tx('Poistutaanko koko näytöltä?')); setText($('#unfull .go'), what === 'off' ? tx('Lopeta') : tx('Poistu')); keys.clear(); tapped.clear(); $('#unfull').hidden = false; setText($('#unfull small'), padTalk ? tx`${key('pass')}: ${what === 'off' ? tx('lopeta') : tx('poistu')}   Muu nappi: jatka` : tx`Esc, Enter tai välilyönti: ${what === 'off' ? tx('lopeta') : tx('poistu')}   Muu näppäin: jatka`); }
/** Sammutusnappi: koko näyttö pois ja päävalikkoon. Kesken olevassa ottelussa kysytään ensin. */
function shutDown() { void setFull(false); showMenu(); }
$('#off').addEventListener('pointerdown', (e) => e.preventDefault());
$('#off').onclick = () => { $('#off').blur(); if (leaving) return; if (launch && !(world.over && reported) && drill?.stage !== 'done' && !(net && !net.live)) askLeave('off'); else shutDown(); };
function leaveFull(yes: boolean) {
  if (!leaving) return;
  const off = leaving === 'off'; leaving = false; $('#unfull').hidden = true; keys.clear(); tapped.clear();
  if (!yes) return;
  if (off) { shutDown(); return; }
  void setFull(false);
  if (!net && !replay.on) pause(); // peli ei jatku yllättäen ikkunan koon vaihtuessa
}
$('#unfull .go').onclick = () => leaveFull(true); $('#unfull .stay').onclick = () => leaveFull(false);
addEventListener('keydown', (e) => {
  if (leaving) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) leaveFull(['Escape', 'Enter', 'NumpadEnter', 'Space'].includes(e.code));
  } else if (e.code === 'Escape' && !e.repeat && document.fullscreenElement && !menu.isBinding && !ceremony.asking) { e.preventDefault(); e.stopImmediatePropagation(); askLeave(); }
}, true);
fullButton.hidden = !canFull;
fullButton.addEventListener('pointerdown', (e) => e.preventDefault()); // näppäimistö jää pelille
fullButton.onclick = () => { void setFull(!document.fullscreenElement); fullButton.blur(); };
addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && leaving === 'full') leaveFull(false); // selain poistui itse
  showFull();
});
function showFull() {
  const on = document.fullscreenElement !== null, text = on ? tx('Poistu koko näytöltä') : tx('Koko näyttö');
  fullButton.setAttribute('aria-pressed', String(on)); fullButton.setAttribute('aria-label', text); fullButton.title = text;
}
/** Osoitteen lopussa #kaksinpeli: suoraan lähiverkon otteluun. */
const byHash = () => { if (location.hash === HASH && LAN && HOME_NET) joinDuel({ kind: 'duel', via: 'lan' }); };
addEventListener('hashchange', byHash);
if (canFull && !document.fullscreenElement && location.hash !== HASH) menu.askFull((on) => { if (on) void setFull(true); }); // selain vaatii klikkauksen, joten kysytään
byHash();
requestAnimationFrame(tick);

if (import.meta.env.DEV) Object.assign(window, { __game: { world, keys, draw, store, bench, play, showMenu, replay, shown: () => ({ x: view.players.map((p) => p.x), y: view.players.map((p) => p.y), camY }) } });
