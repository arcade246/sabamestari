import { BOARDS, FLOORS, GOAL, PX, PY, RINK, SPRITE, VIEW_H } from './config.ts';
import { STAFF_X, STAFF_Y, ARENA, GOAL_ANCHOR, buildArena, buildGoal, type Arena } from './rink.ts';
import { ANCHOR, DIRS, RUN_FRAMES, playerSprite, setKit, type Arm, type Pose } from './playerSprites.ts';
import { BenchView, hop, type Walker } from './bench.ts';
import { createMenu, type Launch } from './menu.ts';
import { myGame, opponentOf, recordGame, type Lines } from './season.ts';
import { helpLines, keyName } from './keys.ts';
import { Buf, textWidth } from './raster.ts';
import { REPLAY, Replay, type Scene } from './replay.ts';
import { led } from './led.ts';
import { addMatch, shortName, type Card } from './players.ts';
import { VERDICTS, createDrill, drillName, stepDrill, summary, isDone, type Drill } from './drill.ts';
import { JANITOR, Janitor } from './janitor.ts';
import { Fire, puffLook } from './fire.ts';
import { Ears, mood } from './cues.ts';
import { Sound } from './sound.ts';
import { partyMove } from './party.ts';
import { Smooth } from './smooth.ts';
import { Ceremony, bestPlayer, merits, type Actor } from './ceremony.ts';
import { Net, type Phase } from './net.ts';
import { GuestTable, HostTable, type Reason } from './p2p.ts';
import type { Lobby, ServerMsg, Status } from './room.ts';
import { shownNow, viewSize } from './view.ts';
import { loadStore, rulesFor, saveStore } from './store.ts';
import { refereeKit, RIVALS, awayKit, hex, inkOn, type Club } from './teams.ts';
import { DT, QUICK, FALL, HITIN, LEVELS, MATCH, PASS, PENALTY, defaultRules, drawTarget, emptyStat, nextPeriod, seated, skipToDraw, chargePower, meterSpread, createWorld, dekeArm, keeperHolds, misfit, newGame, nextPlayer, passPreview, step, type Input, type Player, type Team, type World } from './sim.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
let ctx = canvas.getContext('2d', { alpha: false })!; // vaihtuu hetkeksi hidastuksen ruutuun
const world = createWorld();

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;

// ---------- Asetukset ----------
const store = loadStore();
const sound = new Sound(), ears = new Ears();
/** Äänet kuuluvat vain omassa pelissä, eivät valikon taustaottelussa. */
const hear = () => { if (launch) for (const c of ears.hear(world)) sound.play(c); };
const goals = { far: buildGoal(true), near: buildGoal(false) };
let shown = store.shown; // näkymä on mitoitettu tälle valinnalle
let arena: Arena, lineColor = '#fff', arenaKey = '';
function showMute() {
  const b = $('#mute'), text = store.muted ? 'Äänet päälle' : 'Mykistä äänet';
  b.setAttribute('aria-pressed', String(store.muted)); b.setAttribute('aria-label', text); b.title = text;
}
function applySettings() {
  const at = foe ? foe.floor : away ? rival.floor : store.floor, floor = FLOORS[at], board = BOARDS[store.board], key = `${at}|${store.board}|${store.ads}|${bench.flip}`;
  if (key !== arenaKey) {
    arenaKey = key;
    // Syöttöviiva on vaaleampi sävy kentän väristä
    lineColor = `rgb(${[16, 8, 0].map((k) => { const v = (floor.color >> k) & 255; return Math.round(v + (255 - v) * 0.58); }).join()})`;
    arena = buildArena(floor.color, board.color, store.ads, bench.flip);
  }
  if (net) net.send({ t: 'lines', on: store.autoLines }); else { world.autoLines = store.autoLines; world.shotSpeed = store.fast ? QUICK.speed : 1; }
  sound.set(store.muted ? 0 : store.volume / 100); showMute();
  if (shown !== store.shown) { shown = store.shown; resize(); }
  $('.help').hidden = !store.help;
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
let drill: Drill | null = null; // käynnissä oleva harjoitus
let net: Net | null = null, foe: Extract<ServerMsg, { t: 'match' }> | null = null; // kaksinpelin yhteys ja joukkueet, itse aina "home"
/** Käynnissä oleva turnaus tai sarja. */
const seasonKind = () => (launch?.kind === 'cup' || launch?.kind === 'league' ? launch.kind : undefined);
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
  setKit('home', home); setKit('away', away); setKit('ref', refereeKit(home, away));
  for (const [team, kit] of [['home', home], ['away', away]] as const) {
    document.body.style.setProperty(`--${team}`, hex(kit.jersey));
    document.body.style.setProperty(`--${team}-ink`, hex(inkOn(kit.jersey)));
  }
}
function begin(ai: boolean, options: Parameters<typeof newGame>[2]) {
  world.seed = 1 + Math.floor(Math.random() * 2147483000); // joka ottelu on erilainen
  cards = { home: store.roster, away: store.rivals[rivalId] };
  const all = { ...options, numbers: { home: cards.home.map((c) => c.number), away: cards.away.map((c) => c.number) } };
  newGame(world, ai, all);
  drill = launch?.kind === 'drill' ? createDrill(world, { ...store.drill }, all) : null;
  bench.reset(); replay.reset(); smooth.reset(); janitor.reset(); ceremony.reset(); reported = false; breakShown = false; paused = false; keys.clear();
  applySettings();
}
/** Valikon tausta: tekoäly pelaa itseään vastaan. */
function background() { away = false; face(randomRival()); world.autopilot = true; begin(true, { level: 'hard', rules: defaultRules(3) }); }
function showMenu(screen?: 'cup' | 'league' | 'drill') {
  leaveNet();
  launch = null; background();
  menu.open(screen);
}
function play(next: Launch) {
  if (next.kind === 'duel') { joinDuel(next); return; } // valinnat tehdään aulassa
  const own = next.kind === 'single' || next.kind === 'drill', season = own ? null : store.seasons[next.kind], game = season && myGame(season);
  if (!own && !game) return;
  launch = next; world.autopilot = false;
  face(season && game ? season.teams[opponentOf(game)] : store.rival < 0 ? randomRival() : store.rival);
  away = season && game ? game.a !== 0 : next.kind === 'single' && !store.practice && (store.venue === 'any' ? Math.random() < 0.5 : store.venue === 'away');
  menu.close();
  begin(season || next.kind === 'drill' ? true : !store.practice, {
    level: season ? season.level : store.level, rules: rulesFor(season ? season.minutes : store.minutes, store.times), rival: rival.rating,
    knockout: season !== null && season.rounds[season.round].knockout,
  });
}
/** Ottelu päättyi: turnauksen tulos tallentuu heti, ennen kuin pelaaja painaa mitään. */
function finish() {
  reported = true;
  const { home, away } = world.score, kind = seasonKind(), season = kind ? store.seasons[kind] : null;
  const lines = (team: Team): Lines => cards[team].map((c) => { const q = world.stats[team][c.number]; return [q?.goals ?? 0, q?.assists ?? 0]; });
  if (season) recordGame(season, home, away, world.period > MATCH.periods, { mine: lines('home'), theirs: lines('away') });
  addMatch(cards.home, world, 'home'); addMatch(cards.away, world, 'away');
  saveStore(store);
  setText($('#verdict'), home > away ? 'VOITIT!' : home < away ? 'HÄVISIT' : 'TASAPELI');
  setText($('#final'), `${store.name} ${home} - ${away} ${rival.name}${world.period > MATCH.periods ? ' jatkoajalla' : ''}. Laukaukset kohti maalia ${world.onGoal.home} - ${world.onGoal.away}`);
  celebrate(); showBest();
  setText($('#again'), season ? 'Jatka' : 'Uusi ottelu');
  setText($('#leave'), 'Päävalikko'); $('#leave').hidden = season !== null;
}
/** Kättely ja ottelun paras pelaaja. Tulosnäyttö odottaa niiden loppua tai ohitusta. */
function celebrate() {
  const b = bestPlayer(world, net?.team === 'away' ? 'away' : 'home'), name = cards[b.team].find((c) => c.number === b.number)?.name ?? '';
  keys.clear(); ceremony.start(world, bench.list(), world.players.map((_, i) => bench.offset(i)), b);
  praise = { name: `${b.number} ${name}`, team: teamName(b.team), why: merits(b) };
}
const showBest = () => setText($('#final'), `${$('#final').textContent}. Paras pelaaja: ${praise.name}`);
let praise = { name: '', team: '', why: '' };
/** Valikko auki, palkitseminen jatkuu taustalla. */
function openResult() { $('#result').hidden = false; $('#again').focus(); }
function skipCeremony() { if (ceremony.next()) openResult(); }
/** Harjoitussarja päättyi: tulos näkyviin. Harjoitukset eivät kerry pelaajien tilastoihin. */
function finishDrill(d: Drill) {
  reported = true; keys.clear();
  const { head, text } = summary(d);
  setText($('#verdict'), head); setText($('#final'), text); setText($('#again'), 'Uudelleen'); setText($('#leave'), 'Vaihda harjoitusta');
  $('#leave').hidden = false; $('#result').hidden = false;
  $('#again').focus();
}
// ---------- Kaksinpeli ----------
let notice = false, netMenu = ''; // ilmoitus pelin päällä, avoinna olevan taukovalikon aihe
/** Ilmoitus tulosnäytön paikalla. again = null piilottaa ylemmän napin. */
function tell(head: string, text: string, again: string | null, leave = 'Päävalikko') {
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
function problem(r: Reason) { showMenu(); menu.friend(PROBLEMS[r]); }
addEventListener('pagehide', () => table?.leave());
function joinDuel(how: Extract<Launch, { kind: 'duel' }>) {
  if (net) return;
  showMenu(); menu.close(); launch = how;
  if (how.via === 'lan') history.replaceState(null, '', HASH); // sivun päivitys palaa samaan otteluun
  const host = import.meta.env.DEV ? `${location.hostname}:${DUEL_PORT}` : location.host;
  table = how.via === 'host' ? new HostTable(problem) : how.via === 'join' ? new GuestTable(how.code, problem) : null;
  net = new Net(table ? () => table!.wire() : `ws://${host}/ws`, () => ({ name: store.name, kit: store.kit, cards: store.roster, floor: store.floor, autoLines: store.autoLines, options: { level: store.level === 'extreme' ? 'hard' : store.level, minutes: store.minutes, slow: store.slow, fast: store.fast } }), createWorld(), { phase: netPhase, match: netMatch, state: netState,
    lobby: netLobby, full: () => { if (table) { problem('full'); return; } notice = true; tell('OTTELU ON TÄYNNÄ', 'Kaksi pelaajaa on jo mukana. Pääset mukaan, kun paikka vapautuu.', null); } });
  netPhase('connecting');
}
function netPhase(p: Phase) {
  keys.clear(); notice = p === 'lost' || p === 'connecting';
  if (p === 'lost') { menu.close(); netMenu = ''; replay.reset(); tell('YHTEYS KATKESI', 'Yhdistetään uudelleen...', null); }
  else if (p === 'connecting' && table) { menu.close(); if (table instanceof HostTable) tell('LUODAAN PELIÄ', 'Haetaan koodia...', null); else tell('YHDISTETÄÄN', 'Etsitään kaverin peliä...', null); }
  else if (p === 'connecting') { menu.close(); tell('YHDISTETÄÄN', 'Jos tämä ei häviä, tarkista että kaksinpelin palvelin on käynnissä.', null); }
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
  if (foe!.slow && e?.type === 'goal' && replayed !== e.time && world.time - e.time > REPLAY.wait) { startReplay(e.time); if (!replay.on) net!.send({ t: 'watched', skip: false }); }
  if (world.over && !reported && !replay.on) {
    reported = true; keys.clear();
    const { home, away } = world.score;
    tell(home > away ? 'VOITIT!' : home < away ? 'HÄVISIT' : 'TASAPELI', `${scoreLine()}. Laukaukset kohti maalia ${world.onGoal.home} - ${world.onGoal.away}`, 'Uusi ottelu', 'Aula');
    if (first) $('#again').focus(); else { celebrate(); showBest(); } // paluun jälkeen suoraan tulokseen
  }
  if (world.over && reported && s.ready.away && !s.ready.home) setText($('#final'), `${scoreLine()}. ${teamName('away')} haluaa uuden ottelun.`);
  // Taukovalikko seuraa palvelimen tilaa, joten se on molemmilla sama
  const topic = world.over ? '' : s.gone.away ? 'gone' : s.paused ? 'pause' : world.breakTime > 1.6 ? (s.ready.home ? 'ready' : 'break') : '';
  if (topic === netMenu) return;
  netMenu = topic; keys.clear();
  if (topic === 'gone') menu.pause('YHTEYS KATKESI', `Odotetaan, että ${teamName('away')} palaa.${table instanceof HostTable ? ` Pelin koodi on ${table.code}.` : ''}`);
  else if (topic === 'pause') menu.pause('TAUKO', s.paused === 'home' ? scoreLine() : `${teamName('away')} pysäytti pelin. ${scoreLine()}`);
  else if (topic === 'break') menu.pause(`${world.period}. ERÄ PÄÄTTYI`, `${scoreLine()}. Seuraava erä alkaa, kun molemmat jatkavat.`);
  else if (topic === 'ready') menu.pause('ODOTETAAN', `${teamName('away')} ei ole vielä valmis.`);
  else { menu.close(); (document.activeElement as HTMLElement | null)?.blur(); }
}
/** Taukovalikon Jatka-nappi: palvelin päättää, milloin peli jatkuu. */
const netResume = () => net!.send({ t: netMenu === 'pause' ? 'resume' : 'ready' });
const menu = createMenu({ store, save: () => saveStore(store), apply: applySettings, play, resume, shownNow: () => shownNow(vh),
  lan: LAN, quit: () => showMenu(drill ? 'drill' : seasonKind()), lobbySend: (m) => net?.send(m) });

// ---------- Näppäimistö ----------
const keys = new Set<string>(), tapped = new Set<string>(); // tapped = painettu edellisen askeleen jälkeen: nopeakin näpäys ehtii mukaan
const scoreLine = () => `${teamName('home')} ${world.score.home} - ${world.score.away} ${teamName('away')}`;
function pause() {
  if (!launch || paused || world.over || drill?.stage === 'done' || menu.isOpen) return;
  if (net) { if (net.live) net.send({ t: 'pause' }); return; }
  paused = true; keys.clear();
  if (drill) menu.pause('TAUKO', drillName(drill), 'Lopeta harjoitus'); else menu.pause('TAUKO', scoreLine());
}
/** Taukovalikosta takaisin peliin. Erätauolla sama nappi aloittaa seuraavan erän. */
function resume() {
  if (net) { netResume(); return; }
  menu.close(); keys.clear();
  (document.activeElement as HTMLElement | null)?.blur();
  if (paused) paused = false;
  else { breakShown = false; nextPeriod(world); }
}
$('#pause').onclick = pause;
$('#leave').onclick = () => {
  if (net?.live && world.over && !notice) { net.send({ t: 'lobby' }); return; }
  showMenu(drill ? 'drill' : undefined);
};
$('#again').onclick = () => {
  if (net?.live && world.over && !notice) { net.send({ t: 'ready' }); tell($('#verdict').textContent!, 'Odotetaan toista pelaajaa.', null, 'Aula'); return; }
  if (seasonKind()) showMenu(seasonKind()); else if (launch) play(launch); };
addEventListener('keydown', (e) => {
  // Enter ohittaa kättelyn ja palkitsemisen yksi kerrallaan. Pohjassa pidetty Enter ei saa painaa avautuvan valikon nappia
  if (e.code === 'Enter' || e.code === 'NumpadEnter') {
    if (ceremony.busy && !notice) { e.preventDefault(); if (!e.repeat) skipCeremony(); return; }
    if (ceremony.on && e.repeat) { e.preventDefault(); return; }
  }
  if (!launch || notice || menu.isOpen || drill?.stage === 'done' || e.ctrlKey || e.metaKey || e.altKey) return;
  const bound = Object.values(store.keys).includes(e.code);
  if (bound) e.preventDefault();
  if (replay.on) { if (!e.repeat) skipReplay(); return; }
  if (world.over || (e.repeat && !keys.has(e.code))) return;
  if ((e.code === store.keys.pause || e.code === 'Escape') && !e.repeat) { pause(); return; }
  if (bound) { keys.add(e.code); tapped.add(e.code); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
canvas.addEventListener('pointerdown', () => { if (replay.on) skipReplay(); else if (ceremony.busy && !notice) skipCeremony(); });
/** Mikä tahansa näppäin: hidastus pois ja suoraan aloitukseen. */
function skipReplay() { if (replay.skip()) { keys.clear(); tapped.clear(); if (net) net.send({ t: 'watched', skip: true }); else skipToDraw(world); } }
function readInput(): Input {
  const k = store.keys, on = (a: keyof typeof k) => keys.has(k[a]) || tapped.has(k[a]), n = (a: keyof typeof k) => (on(a) ? 1 : 0);
  return { x: n('right') - n('left'), y: n('down') - n('up'), sprint: on('sprint'),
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

const dirOf = (a: number) => ((Math.round((a / (Math.PI * 2)) * DIRS) % DIRS) + DIRS) % DIRS;

function drawPlayer(p: Player, i: number, sx: number, sy: number, entering: boolean) {
  const party = partyMove(view, p, i);
  if (party) { sx += Math.round(party.dx * PX); sy += Math.round(party.dy * PY); }
  const speed = entering ? 8 : Math.hypot(p.vx, p.vy);
  const happy = view.goalTimer > 0 && view.goalTimer < 2.9 && view.event?.type === 'goal' && view.event.team === p.team && p.down <= 0;
  // Erätauolla ja aloitukseen juostessa maalivahti on pystyssä
  const upright = p.role === 'G' && (happy || view.breakTime > 0 || view.over || (view.draw?.stage === 'setup' && Math.hypot(p.x - p.homeX, p.y - p.homeY) > 0.2));
  let pose: Pose = 'idle', frame = Math.floor(view.time * 1.6 + i * 0.37) % 2;
  if (p.role === 'G' && !upright) pose = 'goalie';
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
  const fake = dekeArm(p);
  if (fake) arm = fake;
  else if (p.charge) {
    const c = chargePower(p.charge);
    if (p.charge.move === 'slap') arm = c < 0.2 ? 'load1' : c < 0.45 ? 'load2' : 'load3';
    else if (p.charge.move === 'wrist') arm = 'press';
  } else if (p.swing) arm = p.swing.move === 'slap' || p.swing.move === 'wrist' || p.swing.move === 'poke' ? p.swing.move : 'pass';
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
  ctx.drawImage(playerSprite({ team: p.team, hand: p.hand, number: p.number, pose, dir: dirOf(p.facing), frame, arm, dive: upright ? null : p.save, keeper: upright }), sx - ANCHOR.x, sy - jump - ANCHOR.y);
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

/** Kättelijä tai palkittava ottelun jälkeen. */
function drawActor(a: Actor, i: number, sx: number, sy: number) {
  const speed = Math.hypot(a.vx, a.vy), run = Math.floor((a.stride / (Math.PI * 2)) * RUN_FRAMES) % RUN_FRAMES, cheer = a.act === 'cheer', star = cheer && a === ceremony.star(), t = ceremony.time;
  const jump = cheer ? Math.round(Math.abs(Math.sin(t * (star ? 5 : 7) + i * 1.3)) * (star ? 9 : 5)) : lift(a.x);
  if (star) { ctx.fillStyle = '#ffe14a'; for (let k = 0; k < 48; k++) if (k % 4 < 3) { const q = (k / 48) * Math.PI * 2 + t; ctx.fillRect(Math.round(sx + Math.cos(q) * 20), Math.round(sy + Math.sin(q) * 10), 2, 2); } }
  ctx.fillStyle = 'rgba(8,12,40,.32)'; ellipse(sx + 1, sy, 10, 4);
  ctx.drawImage(playerSprite({ team: a.team, hand: a.hand, number: a.number, pose: speed > 0.6 ? 'run' : 'idle', dir: dirOf(a.facing), frame: speed > 0.6 ? run : Math.floor(t * (cheer ? 5 : 1.6) + i * 0.37) % 2,
    arm: a.team === 'ref' ? 'hang' : a.act === 'none' ? 'carry' : a.act, keeper: a.keeper }), sx - ANCHOR.x, sy - jump - ANCHOR.y);
}
/** Paperisilppu parhaan pelaajan yllä. */
const PAPER = ['#ffe14a', '#ff5a3c', '#6fe06a', '#7fe0ff', '#ffffff'];
function drawPaper(cx: number, cy: number) {
  for (let k = 0; k < 46; k++) {
    const life = (ceremony.time * (0.22 + (k % 7) * 0.02) + k * 0.137) % 1, x = Math.round(cx + ((k * 53) % 120) - 60 + Math.sin(ceremony.time * 3 + k) * 4), y = Math.round(cy - 95 + life * 95);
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
  const up = view.draw ? view.draw.stage === 'live' : e !== null && (e.type === 'foul' || e.type === 'penalty') && view.time - e.time < 1.8;
  ctx.fillStyle = 'rgba(8,12,40,.32)';
  ellipse(sx + 1, sy, 10, 4);
  ctx.drawImage(playerSprite({ team: 'ref', hand: 1, number: 7, pose: moving ? 'run' : 'idle', dir: dirOf(r.facing),
    frame: moving ? Math.floor((r.stride / (Math.PI * 2)) * RUN_FRAMES) % RUN_FRAMES : Math.floor(view.time * 1.6) % 2, arm: up ? 'up' : 'hang' }), sx - ANCHOR.x, sy - ANCHOR.y);
}

function drawMarker(sx: number, sy: number) {
  ctx.fillStyle = '#ffe14a';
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

function drawHint(sx: number, sy: number) {
  ctx.fillStyle = 'rgba(255,255,255,.8)';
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
const aimPoint = () => {
  const t = drawTarget(view), c = view.players[view.controlled];
  return t === null ? { x: c.x, y: c.y - 5, self: true } : { x: view.players[t].x, y: view.players[t].y, self: false };
};
function drawAim(X: (x: number) => number, Y: (y: number) => number) {
  const t = aimPoint(), from = { x: X(0), y: Y(0) }, to = { x: X(t.x), y: Y(t.y) };
  drawLine([from, to], '#ffe14a');
  ctx.fillStyle = '#ffe14a';
  const r = 15 + Math.sin(view.time * 7) * 2;
  if (!t.self) for (let k = 0; k < 44; k++) ctx.fillRect(Math.round(to.x + Math.cos((k / 22) * Math.PI) * r), Math.round(to.y + Math.sin((k / 22) * Math.PI) * r * 0.55), 2, 2);
}
/** Nuoli kohdepelaajan pään päällä tai itselle vedettäessä viivan päässä. */
function drawAimMark(X: (x: number) => number, Y: (y: number) => number) {
  const t = aimPoint(), x = X(t.x), bob = Math.round(Math.sin(view.time * 7) * 2), y = t.self ? Y(t.y) : Y(t.y) - 48 + bob;
  for (let k = 0; k < 7; k++) {
    const w = t.self ? k : 6 - k; // itselle vedettäessä kärki osoittaa eteenpäin
    ctx.fillStyle = '#14172b'; ctx.fillRect(x - w - 1, y + k - 1, w * 2 + 3, 3);
  }
  for (let k = 0; k < 7; k++) { const w = t.self ? k : 6 - k; ctx.fillStyle = '#ffe14a'; ctx.fillRect(x - w, y + k, w * 2 + 1, 1); }
}

/** Voimamittari ohjattavan pelaajan alla. */
function drawPower(p: Player, sx: number, sy: number) {
  const hold = view.hold && view.hold.t >= PASS.tap ? Math.min(1, (view.hold.t - PASS.tap) / PASS.full) : null;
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

/** Laidan yli hyppäävän korkeus pikseleinä. */
const lift = (x: number) => Math.round(hop(x) * SPRITE.scale * SPRITE.up);
/** Penkille menevä tai kentälle nouseva pelaaja. */
function drawWalker(q: Walker, sx: number, sy: number) {
  const walk = q.pose === 'walk';
  ctx.fillStyle = 'rgba(8,12,40,.32)'; ellipse(sx + 1, sy, 10, 4);
  ctx.drawImage(playerSprite({ team: q.team, hand: q.hand, number: q.number, pose: walk ? 'run' : 'idle', dir: walk ? dirOf(Math.atan2(q.vy, q.vx)) : q.x > 0 ? 8 : 0,
    frame: walk ? Math.floor((q.stride / (Math.PI * 2)) * RUN_FRAMES) % RUN_FRAMES : Math.floor(view.time * 1.6) % 2 }), sx - ANCHOR.x, sy - ANCHOR.y);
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
    ctx.drawImage(playerSprite({ team: p.team, hand: p.hand, number: p.number, pose: 'sit', dir: p.x > 0 ? 8 : 0, frame: 0 }), Math.round(ox + p.x * PX) - ANCHOR.x, Math.round(oy + p.y * PY) + 4 - ANCHOR.y);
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
function drawScene(slow: boolean) {
  const trail = slow ? trails.replay : trails.game;
  const me = view.players[view.controlled], ball = view.ball;
  const limit = !slow && store.shown === 100 ? 0 : Math.max(0, RINK.halfL * PY + 72 - vh / 2); // koko kentän näkymä pysyy paikallaan
  const cam = Math.round(Math.max(-limit, Math.min(limit, camY)));
  const wide = Math.max(0, RINK.halfW * PX + 24 - vw / 2);
  const ox = Math.floor(vw / 2) - Math.round(Math.max(-wide, Math.min(wide, camX))), oy = Math.floor(vh / 2) - cam; // kentän keskipiste ruudulla
  const X = (x: number) => Math.round(ox + x * PX), Y = (y: number) => Math.round(oy + y * PY);
  const ax = ox - ARENA.w / 2, ay = oy - ARENA.h / 2;

  ctx.fillStyle = '#1f2338';
  ctx.fillRect(0, 0, vw, vh);
  ctx.drawImage(arena.back[Math.floor(view.time * (view.goalTimer > 0 ? 8 : 3.2)) % 4], ax, ay);
  drawBench(ox, oy);
  const demo = view.autopilot || slow || view.breakTime > 0 || view.over, shift = scene.offsets;
  const PX_ = (i: number) => X(view.players[i].x + shift[i].x), PY_ = (i: number) => Y(view.players[i].y + shift[i].y);

  const items: { y: number; draw: () => void }[] = ceremony.on ? ceremony.actors.map((a, i) => ({ y: a.y, draw: () => drawActor(a, i, X(a.x), Y(a.y)) })) : view.players.flatMap((p, i) => (seated(p) ? [] : [{ y: p.y + shift[i].y, draw: () => {
    const moving = shift[i].x !== 0 || shift[i].y !== 0;
    drawPlayer(p, i, PX_(i), PY_(i) - (moving || p.out ? lift(p.x + shift[i].x) : 0), moving);
  } }]));
  for (const q of scene.walkers) if (q.pose !== 'sit' && (!ceremony.on || q.hurt)) items.push({ y: q.y, draw: () => drawWalker(q, X(q.x), Y(q.y) - lift(q.x)) });
  if (!ceremony.on) items.push({ y: view.ref.y, draw: () => drawRef(X(view.ref.x), Y(view.ref.y)) });
  // Maalissa oleva pallo piirretään verkon oikealle puolelle
  const inNet = view.goalTimer > 0 ? Math.sign(ball.y) * GOAL.line : ball.y;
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
  for (const s of [-1, 1]) items.push({ y: s * GOAL.line + (s > 0 ? 0.05 : -0.05), draw: () =>
    ctx.drawImage(s < 0 ? goals.far : goals.near, X(0) - GOAL_ANCHOR.x, Y(s * GOAL.line) - GOAL_ANCHOR.y) });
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
  if (!demo && view.goalTimer <= 0) drawMarker(PX_(view.controlled), PY_(view.controlled));
  // Himmeä rengas: syötön vastaanottaja tai pelaaja, johon A vaihtaa
  const preview = demo || view.goalTimer > 0 || view.draw ? null : passPreview(view, readInput());
  const foeBall = ball.owner !== null ? view.players[ball.owner].team === 'away' : ball.last === 'away' || ball.kind === 'loose';
  const mark = demo ? null : preview ? preview.target : foeBall && view.ai && view.goalTimer <= 0 && !view.draw ? nextPlayer(view) : null;
  if (mark !== null) drawHint(X(view.players[mark].x), Y(view.players[mark].y));
  if (preview) {
    const ground = preview.path.map((q) => ({ x: X(q.x), y: Y(q.y) }));
    if (preview.air && ground.length) {
      // Ilmasyöttö: varjo maassa ja putoamispaikka, itse kaari piirretään pelaajien päälle
      drawLine(ground, 'rgba(8,12,40,.3)');
      const end = ground[ground.length - 1];
      ctx.fillStyle = lineColor;
      for (let k = 0; k < 28; k++) ctx.fillRect(Math.round(end.x + Math.cos((k / 14) * Math.PI) * 9), Math.round(end.y + Math.sin((k / 14) * Math.PI) * 5), 2, 1);
    } else drawLine(ground, lineColor);
  }
  if (view.draw && !demo && !replay.on) drawAim(X, Y);
  if (!slow) {
    for (const q of janitor.wet) { const k = 1 - (janitor.clock - q.at) / JANITOR.wet; ctx.fillStyle = `rgba(225,240,255,${(0.2 * k).toFixed(3)})`; ctx.fillRect(X(q.x) - 5, Y(q.y) - 2, 10, 5); }
    const m = janitor.man;
    if (m) items.push({ y: m.y, draw: () => drawJanitor(X(m.x), Y(m.y)) });
  }
  items.sort((a, b) => a.y - b.y).forEach((i) => i.draw());
  const star = ceremony.star();
  if (star?.act === 'cheer') drawPaper(X(star.x), Y(star.y));
  if (preview?.air) drawLine(preview.path.map((q) => ({ x: X(q.x), y: Y(q.y) - Math.round(q.z * SPRITE.scale * SPRITE.up) })), lineColor);
  if (view.draw && !demo && !replay.on) drawAimMark(X, Y);
  if (!demo) drawPower(me, X(me.x), Y(me.y));
  drawHitInClock(X, Y);
  ctx.restore();
  ctx.drawImage(arena.front, ax, ay);
  if (view.ai) for (const k of view.penalties) { const p = view.players[k.slot]; drawTag(String(Math.ceil(k.left)), X(p.x), Y(p.y) - 46 - (seated(p) ? 0 : lift(p.x))); }
  const fly = view.restart?.fly;
  if (fly) drawBall(X(fly.x), Y(fly.y), fly.z);
}

// ---------- Tulostaulu ja tekstit ----------
const hud = { score: $('#score'), clock: $('#clock'), pens: $('#pens'), stats: $('#stats'), call: document.querySelector<HTMLElement>('#call')! };
const CALLS = { goal: 'MAALI!', save: 'TORJUNTA!', post: 'TOLPPA!', block: 'BLOKKI!', bump: 'PALLO IRTI!', steal: 'RIISTO!', cut: 'KATKO!', tackle: 'TAKLAUS!', out: 'YLI LAIDAN!', late: 'LIIAN HIDAS!', nogoal: 'EI MAALIA!',
  draw: '', early: '', through: 'LÄPI!', foul: '', penalty: '', injury: '' };

// Energiat: kentällä olevat ylhäällä, vaihtopenkki pienempänä alla
const makeRows = (id: string) => Array.from({ length: 5 }, () => {
  const row = document.createElement('div'), num = document.createElement('b'), bar = document.createElement('i'), fill = document.createElement('u');
  bar.append(fill); row.append(num, bar); document.querySelector(id)!.append(row);
  return { row, num, fill, last: '' };
});
const rows = { line: makeRows('#line'), bench: makeRows('#bench') };
function drawEnergy() {
  const show = (r: (typeof rows.line)[number], p: { number: number; energy: number }, cls: string, odd = false) => {
    const pct = Math.round(p.energy * 50) * 2, key = `${p.number}|${pct}|${cls}|${odd}`;
    if (r.last === key) return;
    r.last = key; r.num.textContent = `${p.number}${odd ? '*' : ''}`; r.row.className = cls;
    r.fill.style.width = `${pct}%`; r.fill.style.background = pct > 60 ? '#6fe06a' : pct > 30 ? '#ffe14a' : '#ff5a3c';
  };
  rows.line.forEach((r, i) => { const p = world.players[i]; show(r, p, (i === world.controlled ? 'me' : '') + (p.changing ? ' out' : '') + (p.out ? ' pen' : ''), misfit(p) > 0); }); // tähti = pelaa väärällä pelipaikalla
  rows.bench.forEach((r, i) => show(r, world.bench.home[i], world.bench.home[i].hurt ? 'hurt' : ''));
}
const setText = (el: Element, s: string) => { if (el.textContent !== s) el.textContent = s; };
const minutes = (t: number, pad: number) => { const s = Math.ceil(t); return `${String(Math.floor(s / 60)).padStart(pad, '0')}:${String(s % 60).padStart(2, '0')}`; };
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
let statsKey = '';
function drawStats() {
  hud.stats.hidden = !store.stats || drill !== null || !world.ai; // harjoitukset eivät kerrytä tilastoja
  $('#more').hidden = drill !== null || !world.ai;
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
  const table = document.createElement('table'), head = line('th', ['#', 'Pelaaja', 'M', 'S', 'L', 'J']);
  ['Numero', '', 'Maalit', 'Syötöt', 'Laukaukset kohti maalia', 'Jäähyt'].forEach((t, i) => { (head.children[i] as HTMLElement).title = t; });
  table.append(head, ...rows.map((r) => line('td', [r.n, r.name, r.s.goals, r.s.assists, r.s.shots, r.s.penalties], r.on ? 'on' : '')));
  hud.stats.replaceChildren(table);
}
$('#more').addEventListener('pointerdown', (e) => e.preventDefault()); // näppäimistö jää pelille
$('#more').onclick = () => {
  store.stats = !store.stats; saveStore(store); showMore(); $('#more').blur();
};
function showMore() {
  $('#more').setAttribute('aria-expanded', String(store.stats)); $('#more').textContent = store.stats ? '-' : '+';
  $('#more').title = store.stats ? 'Piilota pelaajatilastot' : 'Näytä pelaajatilastot'; $('#more').setAttribute('aria-label', $('#more').title);
}
showMore();
const key = (a: keyof typeof store.keys) => keyName(store.keys[a])!.toUpperCase();
function drawHud() {
  $('#replay').hidden = $('#dim').hidden = !replay.on; fullButton.hidden = !canFull || replay.on; $('#mute').hidden = replay.on; $('.bar').hidden = replay.on || menu.isOpen;
  drawEnergy();
  led(hud.clock, world.ai && !drill ? minutes(world.clock, 2) : '--:--');
  setText($('#period'), drill ? drillName(drill) : !world.ai ? 'Harjoitus' : world.period > MATCH.periods ? 'Jatkoaika' : `${world.period}. erä`);
  setText($('#shots'), `${world.onGoal.home} - ${world.onGoal.away}`);
  drawPens(); drawStats();
  $('#result').hidden = !notice && !(launch && (world.over || drill?.stage === 'done') && reported && !ceremony.busy);
  $('#result').classList.toggle('show', ceremony.on && !notice);
  drawAfter();
  const score = drill ? drill.score : world.score;
  led(hud.score, `${score.home}-${score.away}`);
  const e = world.event, show = e !== null && !((e.type === 'steal' || e.type === 'cut') && e.team === 'away') && world.time - e.time < (e.type === 'goal' || e.type === 'penalty' || e.type === 'injury' ? 2.2 : e.type === 'foul' ? 1.4 : 0.8);
  const r = world.restart, mine = r?.team === 'home';
  const hint = r ? (r.stage === 'ready' && mine ? (r.kind === 'free' ? `SYÖTÄ (${key('pass')}, ${key('lob')}) TAI LAUO (${key('shoot')})` : `SYÖTÄ: ${key('pass')} tai ${key('lob')}`) : `${r.kind === 'free' ? 'VAPAALYÖNTI' : 'SISÄÄNLYÖNTI'}: ${names[r.team]}`) : keeperHolds(world) ? `SYÖTÄ MAALIVAHDILLA: ${key('pass')}` : '';
  let text = show ? CALLS[e.type] : hint, cls: string = show ? e.type : hint ? 'hint' : '';
  if (show && e.type === 'draw') text = e.team === 'home' ? 'ALOITUS VOITETTU!' : 'VASTUSTAJA VEI ALOITUKSEN';
  if (show && e.type === 'early') text = e.team === 'home' ? 'LIIAN AIKAISIN!' : 'VASTUSTAJA HÄTÄILI!';
  if (show && e.type === 'foul') { const n = world.fouls[e.team][e.who!] ?? 1; text = `${n > 1 ? `${n}. ` : ''}RIKE! ${e.who} ${who(e.team, e.who)}`; }
  if (show && e.type === 'penalty') text = `JÄÄHY ${world.rules.penalty} S! ${e.who} ${who(e.team, e.who)}`;
  if (show && e.type === 'injury') text = `LOUKKAANTUMINEN! ${e.who} ${who(e.team, e.who)}`;
  if (show && e.type === 'goal' && world.goal) text = `MAALI!\n${world.goal.by} ${who(e.team, world.goal.by)}${world.goal.assist === null ? '' : ` (${who(e.team, world.goal.assist)})`}`;
  const d = world.draw;
  if (d) {
    cls = d.stage === 'live' ? 'now' : d.stage === 'wait' ? 'count' : 'hint';
    text = d.stage === 'live' ? 'NYT!' : d.stage === 'wait' ? `${Math.ceil(d.whistle - d.t)}\nVALITSE SUUNTA, PILLISTÄ ${key('pass')}` : replay.on ? '' : 'ALOITUS';
  }
  // Maalivahdin aika syöttää: iso laskuri, joka on tärkeämpi kuin torjunnasta kertova teksti
  const team = keeperHolds(world) ? 'home' : keeperHolds(world, 'away') ? 'away' : null;
  if (team && world.ai && !d && !r) {
    const left = Math.ceil(world.players[world.ball.owner!].hold);
    cls = left > 1 ? 'count big' : 'count big last'; text = `${left}\n${team === 'home' ? `SYÖTÄ MAALIVAHDILLA: ${key('pass')}` : 'VASTUSTAJAN MAALIVAHTI'}`;
  }
  if (world.breakTime > 0) { cls = 'goal'; text = menu.isOpen ? '' : `${world.period > MATCH.periods ? 'JATKOAIKA' : `${world.period}. ERÄ`} PÄÄTTYI`; }
  if (drill?.stage === 'after' && drill.result && !show) { text = VERDICTS[drill.result]; cls = 'hint'; }
  if (world.over || notice || drill?.stage === 'done') text = '';
  setText(hud.call, text);
  hud.call.className = cls;
}

/** Kättelyn ja palkitsemisen teksti ruudun alareunassa. */
function drawAfter() {
  const box = $('#after'), shake = ceremony.stage === 'shake';
  box.hidden = !ceremony.busy || notice;
  if (box.hidden) return;
  [shake ? 'KIITOS PELISTÄ!' : 'OTTELUN PARAS PELAAJA', shake ? scoreLine() : praise.name, shake ? '' : `${praise.team}: ${praise.why}`, 'Enter: ohita'].forEach((t, i) => setText(box.children[i], t));
}

// ---------- Silmukka ----------
function startReplay(goal: number) { sound.play({ id: 'slowmo', vol: 0.8, x: 0 }); replayed = goal; replay.start(goal); trails.replay.length = 0; fires.replay.reset(); pipCam.x = world.ball.x * PX; pipCam.y = world.ball.y * PY * 0.75; }
function moveCamera() {
  if (world.breakTime > 0 || world.over) { camY += (0 - camY) * (1 - Math.exp(-3 * DT)); return; } // penkit näkyviin
  const me = world.players[world.controlled];
  const free = world.ball.owner !== world.controlled;
  const target = (world.autopilot ? world.ball.y : free ? me.y * 0.3 + world.ball.y * 0.7 : me.y + me.vy * 0.28) * PY - 8;
  camY += (target - camY) * (1 - Math.exp(-5 * DT));
}
let last = performance.now();
let mopWas = 0, stageWas = '';
function tick(now: number) {
  const passed = Math.min(0.1, (now - last) / 1000);
  const was = replay.on;
  replay.advance(passed, (foe?.slow ?? store.slow) / 100);
  if (net && was && !replay.on) net.send({ t: 'watched', skip: false });
  acc += passed * (world.autopilot ? 1 : LEVELS[world.level].speed);
  last = now;
  const portrait = matchMedia('(orientation: portrait) and (pointer: coarse)').matches;
  while (acc >= DT) {
    acc -= DT; camWas = camY; smooth.reset();
    if (portrait || paused || drill?.stage === 'done') continue;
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
    } else step(world, readInput());
    hear();
    tapped.clear();
    bench.update(world);
    if (drill && isDone(drill)) { finishDrill(drill); continue; }
    const own = launch !== null && !net, slow = own && !drill && store.slow; // harjoituksessa ei hidastuksia, seuraava toisto alkaa heti
    if (slow) replay.record(world, bench);
    const e = world.event;
    if (slow && e?.type === 'goal' && replayed !== e.time && world.time - e.time > REPLAY.wait) startReplay(e.time);
    if (own && world.breakTime > 1.6 && !breakShown) {
      breakShown = true;
      menu.pause(`${world.period > MATCH.periods ? 'JATKOAIKA' : `${world.period}. ERÄ`} PÄÄTTYI`, `${scoreLine()}${world.period >= MATCH.periods ? '. Jatkoajalla ensimmäinen maali voittaa.' : ''}`);
    }
    if (world.over && !own) begin(true, { level: 'hard', rules: defaultRules(3) });
    else if (world.over && !reported && !replay.on) finish();
    moveCamera();
  }
  if (replay.on) {
    const b = replay.scene().w.ball, k = 1 - Math.exp(-4 * passed);
    pipCam.x += (b.x * PX - pipCam.x) * k; pipCam.y += (b.y * PY - 8 - pipCam.y) * k;
  }
  if (!portrait && ceremony.update(passed)) openResult();
  if (ceremony.stage === 'best' && stageWas === 'shake') sound.play({ id: 'roar', vol: 0.8, x: 0 });
  stageWas = ceremony.stage;
  janitor.update(passed, resting(), { top: (camY - vh / 2) / PY, bottom: (camY + vh / 2) / PY, side: bench.flip ? -1 : 1 }, [...world.players.filter((p) => !p.out), world.ref, world.ball]);
  const mop = Math.sign(Math.sin(janitor.man?.stride ?? 0));
  if (launch && janitor.man?.mopping && mop !== mopWas) sound.play({ id: 'mop', vol: 0.7, x: janitor.man.x / 12 });
  mopWas = mop;
  sound.crowd(launch === null ? 0 : replay.on ? 0.45 : resting() ? 0.22 : drill ? 0.18 : ceremony.stage === 'best' ? 0.6 : mood(world));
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
addEventListener('click', (e) => { if ((e.target as Element | null)?.closest?.('button')) sound.play({ id: 'click', vol: 1, x: 0 }); });
document.addEventListener('visibilitychange', () => (document.hidden ? sound.sleep() : sound.wake()));
const canFull = document.fullscreenEnabled === true;
async function setFull(on: boolean) {
  try {
    if (!on) { if (document.fullscreenElement) await document.exitFullscreen(); return; }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    // Esc jää pelin taukonapiksi, pitkä painallus poistuu. Kaikki selaimet eivät tue tätä.
    await (navigator as { keyboard?: { lock?: (k: string[]) => Promise<void> } }).keyboard?.lock?.(['Escape']);
  } catch { /* selain ei salli: peli jatkuu ikkunassa */ }
}
const fullButton = $('#full');
fullButton.hidden = !canFull;
fullButton.addEventListener('pointerdown', (e) => e.preventDefault()); // näppäimistö jää pelille
fullButton.onclick = () => { void setFull(!document.fullscreenElement); fullButton.blur(); };
addEventListener('fullscreenchange', () => {
  const on = document.fullscreenElement !== null, text = on ? 'Poistu koko näytöltä' : 'Koko näyttö';
  fullButton.setAttribute('aria-pressed', String(on)); fullButton.setAttribute('aria-label', text); fullButton.title = text;
});
/** Osoitteen lopussa #kaksinpeli: suoraan lähiverkon otteluun. */
const byHash = () => { if (location.hash === HASH && LAN) joinDuel({ kind: 'duel', via: 'lan' }); };
addEventListener('hashchange', byHash);
if (canFull && !document.fullscreenElement && location.hash !== HASH) menu.askFull((on) => { if (on) void setFull(true); }); // selain vaatii klikkauksen, joten kysytään
byHash();
requestAnimationFrame(tick);

if (import.meta.env.DEV) Object.assign(window, { __game: { world, keys, draw, store, bench, play, showMenu, replay, shown: () => ({ x: view.players.map((p) => p.x), y: view.players.map((p) => p.y), camY }) } });
