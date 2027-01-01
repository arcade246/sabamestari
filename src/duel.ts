// Kaksinpeli: kaksi ihmistä samassa ottelussa. Ei tiedä verkosta mitään, joten sama toimii palvelimella ja testeissä.
import { DT, QUICK, defaultRules, newGame, createWorld, nextPeriod, skipToDraw, step, type Input, type Level, type Pad, type Player, type Rules, type Team, type World } from './sim.ts';
import { setPlan, type Plan } from './plans.ts';
import { REPLAY } from './replay.ts';
import { awayKit, type Kit } from './teams.ts';

export type Side = { name: string; kit: Kit; numbers: number[]; autoLines: boolean; plan?: Plan | null }; // plan = taktiikka, ilman sitä ei kuvioita
/** level muuttaa vain pelin nopeutta, slow = maalin hidastus prosentteina (0 = ei hidastusta). */
export type DuelSetup = { level: Level; rules: Rules; slow: number; fast: boolean; extra: boolean }; // extra = tasapelistä jatkoaika ja rangaistuslaukaukset
export type Duel = {
  world: World; setup: DuelSetup; sides: Record<Team, Side>; kits: Record<Team, Kit>;
  paused: Team | null;              // kumpi pysäytti pelin
  gone: Record<Team, boolean>;      // yhteys poikki: peli seisoo, kunnes pelaaja palaa
  ready: Record<Team, boolean>;     // valmis seuraavaan erään tai uuteen otteluun
  watching: Record<Team, boolean>; skipped: Record<Team, boolean>; watched: number; seenGoal: number; // hidastus kesken, ohitettu, kesto ja viimeksi näytetty maali
};
const TEAMS: Team[] = ['home', 'away'];
const both = (v: boolean): Record<Team, boolean> => ({ home: v, away: v });
/** Hidastuksen odotus loppuu viimeistään tässä ajassa (s), vaikka toisesta koneesta ei kuuluisi mitään. */
export const DUEL = { watch: 15 };

export function createDuel(home: Side, away: Side, setup: Partial<DuelSetup> = {}, seed = 1 + Math.floor(Math.random() * 2147483000)): Duel {
  const d: Duel = { world: createWorld(), setup: { level: 'hard', rules: defaultRules(2), slow: 40, fast: true, extra: true, ...setup }, sides: { home, away }, kits: { home: home.kit, away: awayKit(home.kit, away.kit) },
    paused: null, gone: both(false), ready: both(false), watching: both(false), skipped: both(false), watched: 0, seenGoal: -1 };
  d.world.seed = seed;
  startMatch(d);
  return d;
}
function startMatch(d: Duel) {
  const { home, away } = d.sides;
  d.world.autopilot = false; d.world.autoLines = home.autoLines; d.world.shotSpeed = d.setup.fast ? QUICK.speed : 1;
  newGame(d.world, true, { level: d.setup.level, rules: d.setup.rules, knockout: d.setup.extra, numbers: { home: home.numbers, away: away.numbers }, guest: { autoLines: away.autoLines }, plans: { home: home.plan ?? null, away: away.plan ?? null } });
  d.paused = null; d.ready = both(false); d.watching = both(false); d.skipped = both(false); d.seenGoal = -1;
}

export const running = (d: Duel) => !d.paused && !d.gone.home && !d.gone.away;
/** Yksi askel. Kummankin nuolet ovat kentän suunnassa: vieraan näytöltä tulevat käännetään ensin (turned). */
export function stepDuel(d: Duel, inputs: Record<Team, Input>) {
  if (!running(d)) return;
  const w = d.world;
  if (d.watching.home || d.watching.away) { if ((d.watched += DT) > DUEL.watch) d.watching = both(false); }
  w.holdDraw = d.watching.home || d.watching.away;
  step(w, inputs.home, inputs.away);
  const e = w.event;
  if (d.setup.slow && !w.shootout && e?.type === 'goal' && d.seenGoal !== e.time && w.time - e.time > REPLAY.wait) { d.seenGoal = e.time; d.watching = both(true); d.skipped = both(false); d.watched = 0; }
}

/** Kumpikin saa pysäyttää pelin ja jatkaa sitä. */
export function pauseDuel(d: Duel, team: Team) { if (!d.world.over && d.world.breakTime <= 0) d.paused ??= team; }
export function resumeDuel(d: Duel) { d.paused = null; }
/** Hidastus loppui toisen ruudulla tai hän ohitti sen. Aloitukseen mennään suoraan vasta, kun molemmat ohittivat. */
export function doneWatching(d: Duel, team: Team, skip: boolean) {
  if (!d.watching[team]) return;
  d.watching[team] = false; d.skipped[team] = skip;
  if (!d.watching.home && !d.watching.away && d.skipped.home && d.skipped.away) skipToDraw(d.world);
}
/** Erätauolla ja ottelun jälkeen: peli jatkuu, kun molemmat ovat valmiita. */
export function readyDuel(d: Duel, team: Team) {
  const w = d.world;
  if (w.breakTime <= 0 && !w.over) return;
  d.ready[team] = true;
  if (!TEAMS.every((t) => d.ready[t])) return;
  if (w.over) { startMatch(d); return; }
  for (const t of TEAMS) setPlan(w, t, d.sides[t].plan ?? null); // tauolla vaihdetut taktiikat
  d.ready = both(false); nextPeriod(w);
}
/** Yhteys katkesi tai palasi. Paluun jälkeen peli jää tauolle, jotta kumpikin ehtii mukaan. */
export function leaveDuel(d: Duel, team: Team) { d.gone[team] = true; }
export function returnDuel(d: Duel, team: Team) { if (d.gone[team]) { d.gone[team] = false; pauseDuel(d, team); } }

// ---------- Vieraan näkymä ----------
/** Vieraan nuolet kentän suuntaan, koska hänen ruutunsa on käännetty puoli kierrosta. */
export const turned = (i: Input): Input => ({ ...i, x: -i.x || 0, y: -i.y || 0 });
const half = (a: number) => (a > 0 ? a - Math.PI : a + Math.PI);
const at = <T extends { x: number; y: number }>(p: T): T => ({ ...p, x: -p.x, y: -p.y });
const slot = <T extends number | null>(i: T): T => (i === null ? i : (i + 6) % 12) as T;
const foe = (t: Team): Team => (t === 'home' ? 'away' : 'home');
const swap = <T>(r: Record<Team, T>): Record<Team, T> => ({ home: r.away, away: r.home });

function turnPlayer(p: Player): Player {
  return { ...at(p), team: foe(p.team), homeX: -p.homeX, homeY: -p.homeY, vx: -p.vx, vy: -p.vy, facing: half(p.facing),
    swing: p.swing && { ...p.swing, dir: half(p.swing.dir) }, hook: p.hook && { ...p.hook, side: -p.hook.side as 1 | -1, from: at(p.hook.from) }, deke: p.deke && { ...p.deke, dir: half(p.deke.dir) },
    throw: p.throw && { ...p.throw, dir: half(p.throw.dir), aim: at(p.throw.aim) },
    tackle: p.tackle && { ...p.tackle, dir: half(p.tackle.dir), target: slot(p.tackle.target) } };
}
const turnPad = (c: Pad): Pad => ({
  twice: c.twice, controlled: slot(c.controlled), autoLines: c.autoLines, prev: { ...c.prev, x: -(c.prev.x ?? 0), y: -(c.prev.y ?? 0) }, spin: c.spin, stealTap: c.stealTap, tackleTap: c.tackleTap, kneel: c.kneel, guard: c.guard, switched: c.switched,
  hold: c.hold && { ...c.hold, aim: at(c.hold.aim) }, volley: c.volley && { ...c.volley, aim: at(c.volley.aim) }, glide: c.glide && { ...c.glide, from: c.glide.from && at(c.glide.from) },
  ready: c.ready && { ...c.ready, slot: slot(c.ready.slot), from: { ...c.ready.from, vx: -c.ready.from.vx, vy: -c.ready.from.vy }, hold: at(c.ready.hold) },
  settle: c.settle && { ...c.settle, slot: slot(c.settle.slot), hold: at(c.settle.hold) },
});
/** Tilanne vieraan silmin: kenttä puoli kierrosta ympäri ja joukkueet päikseen. Hänkin on "koti" ja hyökkää ylöspäin. Vain piirtämistä varten. */
export function turnWorld(w: World): World {
  const r = w.restart, s = w.setPlay, d = w.draw, b = w.ball;
  return { ...w, ...turnPad(w.guest ?? w), guest: turnPad(w),
    players: [...w.players.slice(6), ...w.players.slice(0, 6)].map(turnPlayer), bench: swap(w.bench), score: swap(w.score), shots: swap(w.shots), onGoal: swap(w.onGoal), stats: swap(w.stats), fouls: swap(w.fouls), shootout: w.shootout && { ...w.shootout, turn: foe(w.shootout.turn), order: swap(w.shootout.order), kicks: swap(w.shootout.kicks), winner: w.shootout.winner && foe(w.shootout.winner) }, solo: w.solo && { ...w.solo, team: foe(w.solo.team), slot: slot(w.solo.slot) }, gab: { ...w.gab, now: w.gab.now && { ...w.gab.now, slot: slot(w.gab.now.slot) } },
    chain: swap(w.chain), pair: swap(w.pair), tactic: swap(w.tactic), plan: swap(w.plan), lines: swap(w.lines), defence: swap(w.defence), open: swap(w.open), box: swap(w.box),
    ball: { ...at(b), vx: -b.vx, vy: -b.vy, last: foe(b.last), owner: slot(b.owner), shot: b.shot && { ...b.shot, team: foe(b.shot.team) } },
    ref: { ...at(w.ref), vx: -w.ref.vx, vy: -w.ref.vy, facing: half(w.ref.facing), side: -w.ref.side as 1 | -1 },
    booking: w.booking && { ...w.booking, slot: slot(w.booking.slot) },
    penalties: w.penalties.map((k) => ({ ...k, team: foe(k.team), slot: slot(k.slot) })),
    event: w.event && { ...w.event, team: foe(w.event.team) }, goal: w.goal && { ...w.goal, team: foe(w.goal.team) },
    touched: { home: slot(w.touched.away), away: slot(w.touched.home) }, scorer: slot(w.scorer),
    passTarget: slot(w.passTarget), passPoint: w.passPoint && at(w.passPoint), passInput: at(w.passInput),
    draw: d && { ...d, aim: at(d.foeAim), foeAim: at(d.aim), ...(d.swapped && { swapped: d.swapped.map(foe) }), ai: { home: at(d.ai.away), away: at(d.ai.home) } },
    setPlay: s && { ...s, team: foe(s.team), target: slot(s.target), rusher: slot(s.rusher), cutter: slot(s.cutter) },
    restart: r && { ...at(r), team: foe(r.team), taker: slot(r.taker), injured: slot(r.injured), rover: slot(r.rover), roam: { ...at(r.roam), corner: -r.roam.corner },
      spots: Object.fromEntries(Object.entries(r.spots).map(([i, k]) => [slot(+i), at(k)])), wall: r.wall.map((i) => slot(i)), block: r.block.map((i) => slot(i)), shooters: r.shooters.map((i) => slot(i)),
      fly: r.fly && { ...at(r.fly), vx: -r.fly.vx, vy: -r.fly.vy } },
  };
}
