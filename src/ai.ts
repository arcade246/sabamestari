// Tekoäly: päättää, mitä yksi kenttäpelaaja tekee. Ei muuta pelin tilaa muuten kuin
// pelaajan oman ai-muistin osalta; sim.ts toteuttaa komennot samoilla säännöillä kuin ihmiselle.
import { EDGE, READ, edge } from './skills.ts';
import { GOAL } from './config.ts';
import { CORNER, atPoint, boxPlay, cornerMate, cornerPlay, midPlay, midRetreat, midRunner, openPlay, opening, runner } from './tactics.ts';
import { hunting, netRoute, planAttack, planDefend, planHunters, planStay, planStyle, planWaits } from './plans.ts';
import { BENCH_DOOR, DT, MATCH, MOVES, SETPLAY, levelOf, padOf, random, type Player, type Tackle, type Team, type World, takerSpot } from './sim.ts';

export type Act = 'passLow' | 'passHigh' | 'shoot' | Tackle | 'deke' | 'poke' | 'block' | 'release';
export type Command = { x: number; y: number; sprint: boolean; act?: Act; aim?: { x: number; y: number } };

export const AI = {
  pace: 0.95,        // vastustajan juoksuvauhti suhteessa pelaajaan
  think: 0.15,       // päätösten väli (s)
  pokeRate: 1.7,     // riistoyrityksiä sekunnissa, kun pallo on ulottuvilla
  matePokeRate: 0.7, // sama omille, ei-ohjattaville pelaajille
  shootRange: 15,
  cutRate: 2.2,      // syötönkatkon yrityksiä sekunnissa, kun syöttö kulkee läheltä
  shoulderRate: 0.55, mateShoulderRate: 0.3, // olkapäätaklauksia sekunnissa pallollisen rinnalla
  blockRate: 3, mateBlockRate: 2, // polviasentoon menoja sekunnissa, kun vastustaja lataa vetoa ja itse on linjalla
  pass: { pressed: 0.45, held: 0.16, free: 0.04 }, // syöttöalttius päätöstä kohti: ahtaalla, vastustaja lähestyy, pitkään pidetty, vapaana
  build: { pressed: 0.25, ahead: 0.2, held: 0.08, free: 0.01, lane: 1.6, flee: 0.3, safe: 0.2 },  // sama avauspelissä
  chase: 4,          // vastustajan arvioitu juoksu syöttölinjalle (m/s)
  openRate: 0.08,    // pitkä avaus karkaavalle laiturille, kun linja tai tila on auki (päätöstä kohti)
  hardRate: 0.05,    // kovia taklauksia; omat tekoälypelaajat eivät tee niitä omin päin
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** Joukkueen oma koordinaatisto: hyökkäyssuunta on aina -y. */
const flip = (t: Team) => (t === 'home' ? 1 : -1);
/** Ihmisen ohjaama pelaaja, tai -1 jos sellaista ei ole (vaihtoon juokseva kulkee itse). */
const human = (w: World, team: Team): number => {
  const c = padOf(w, team);
  return !c || (w.players[c.controlled].changing && w.ball.owner !== c.controlled) ? -1 : c.controlled;
};
const humanIn = (w: World, team: Team) => w.players[human(w, team)] ?? null;

/** Kuinka usein yritetään riistoja, katkoja, taklauksia ja blokkeja vaikeustasolla. */
const drive = (w: World, p: Player) => (p.team === 'away' ? levelOf(w).act : levelOf(w).mate);
const squad = (w: World, team: Team) => w.players.filter((p) => p.team === team && p.role !== 'G');
const skaters = (w: World, team: Team) => squad(w, team).filter((p) => !p.out);
const other = (t: Team): Team => (t === 'home' ? 'away' : 'home');

/** Juokse kohteeseen (kentän koordinaatit), hidasta perillä. */
export function goTo(p: Player, x: number, y: number, sprintFrom = 99, stop = 0.4, brake = 1.6): Command {
  const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
  if (d < stop) return { x: 0, y: 0, sprint: false };
  const k = (Math.min(1, d / brake) * (p.team === 'away' ? AI.pace : 1)) / d;
  return { x: dx * k, y: dy * k, sprint: d > sprintFrom && p.energy > 0.15 };
}

/** Lyhin etäisyys vastustajista syöttö- tai laukauslinjaan. */
export function clearance(foes: { x: number; y: number }[], a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
  let best = 9;
  for (const f of foes) {
    const t = ((f.x - a.x) * dx + (f.y - a.y) * dy) / l2;
    if (t < 0.04 || t > 1) continue;
    best = Math.min(best, Math.hypot(f.x - a.x - dx * t, f.y - a.y - dy * t));
  }
  return best;
}

/** Syötön varmuus: kuinka kauas (m) syöttölinjasta lähin vastustaja jää, vaikka se juoksisi kohti palloa koko ajan. */
export function safety(foes: Player[], a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, time = Math.sqrt(l2) / 20;
  let best = 9;
  for (const f of foes) {
    const t = clamp(((f.x - a.x) * dx + (f.y - a.y) * dy) / l2, 0, 1);
    if (t > 0.02) best = Math.min(best, Math.hypot(f.x - a.x - dx * t, f.y - a.y - dy * t) - AI.chase * time * t);
  }
  return best;
}

export function aiCommand(w: World, i: number): Command {
  const p = w.players[i], b = w.ball, owner = b.owner === null ? null : w.players[b.owner];
  if (w.solo) return soloRun(w, p);
  const r = w.restart;
  if (r) {
    if (p.changing) return goTo(p, BENCH_DOOR.x, BENCH_DOOR.y * flip(p.team), 2);
    if (r.taker === i) {
      if (r.stage === 'ready') return hitIn(w, p, r.t);
      const at = takerSpot(r);
      return goTo(p, at.x, at.y, 2, 0.25, 0.8);
    }
    if (r.rover === i) return goTo(p, r.roam.x, r.roam.y, 5, 0.2, 0.8);
    if (r.spots[i]) return goTo(p, r.spots[i].x, r.spots[i].y, 2, 0.12, 0.6);
    return r.team === p.team || !w.ai ? attackShape(w, p) : defend(w, p, null);
  }
  if (owner === p) return carrier(w, p);
  const calm = yielded(w, p);
  if (calm) return screen(w, p, calm);
  if (w.setPlay?.rusher === i && (!owner || owner.team !== p.team) && (b.kind !== 'loose' || owner)) return rush(w, p, w.players[w.setPlay.target]);
  if (w.setPlay?.cutter === i && !owner && b.kind === 'pass') {
    // Syötön lukenut puolustaja: suorinta tietä syöttölinjalle ja riisto, kun pallo tulee kohdalle
    const v = Math.hypot(b.vx, b.vy) || 1, along = Math.max(0, ((p.x - b.x) * b.vx + (p.y - b.y) * b.vy) / v);
    const cmd = goTo(p, b.x + (b.vx / v) * along, b.y + (b.vy / v) * along, 0, 0.05, 0.3);
    if (dist(p, b) < 2.6 && p.pokeWait <= 0) cmd.act = 'poke';
    return cmd;
  }
  if (CHASE.on && w.ai && !p.changing && fetcher(w, p.team) === p) return fetch(w, p);
  if (w.passTarget === i && !owner) return receive(w, p);
  if (p.changing) return goTo(p, BENCH_DOOR.x, BENCH_DOOR.y * flip(p.team), 2);
  if (!w.ai) return attackShape(w, p);
  const side = owner ? owner.team : b.kind === 'loose' ? null : b.last;
  const cut = !owner && b.kind === 'pass' && side !== p.team && dist(p, b) < 2.6 && p.pokeWait <= 0 && random(w) < AI.cutRate * drive(w, p) * DT;
  // Vapaalyönnin syöttö juuri lähtenyt: vartijat ehtivät vain katkoa läheltä menevän
  if (w.setPlay && w.setPlay.team !== p.team && w.setPlay.t > SETPLAY.time - w.setPlay.react && dist(p, b) > 1)
    return { x: 0, y: 0, sprint: false, act: cut ? 'poke' : undefined };
  if (!owner && side !== p.team && !(b.kind === 'pass' && planWaits(w, p.team, b)) && chasers(w, p.team, hunters(w, p.team)).includes(p)) {
    const lead = Math.min(0.5, dist(p, b) / 14);
    const cmd = goTo(p, b.x + b.vx * lead, b.y + b.vy * lead, 1.5, 0.1, 0.5);
    if (cut) cmd.act = 'poke';
    return cmd;
  }
  if (cut) return { ...defend(w, p, owner), act: 'poke' };
  return side === p.team ? attackShape(w, p) : midRetreat(w, p) ?? defend(w, p, owner);
}

/** Helpolla tasolla vastustaja antaa pelata pallon rauhassa ylös omalta neljännekseltä. Palauttaa pallollisen (tai syötön saajan), jota ei saa lähestyä. */
export const QUARTER = 10;
function yielded(w: World, p: Player): Player | null {
  const b = w.ball;
  if (p.team !== 'away' || !w.ai || p.changing || padOf(w, 'away') || !levelOf(w).room || b.y < QUARTER || hunting(w, 'away') || stray(w)) return null;
  const i = b.owner ?? (b.kind === 'pass' && b.last === 'home' ? w.passTarget : null), o = i === null ? null : w.players[i];
  return o && o.team === 'home' && o.y > QUARTER - 1 ? o : null;
}
/** Etäisyyden päästä: kaksi lähintä peittää syöttölinjoja, muut pitävät puolustusmuodon. */
function screen(w: World, p: Player, foe: Player): Command {
  const b = w.ball, room = levelOf(w).room + 0.4, d = dist(p, foe) || 1e-6;
  const cut = b.owner === null && dist(p, b) < 2.6 && p.pokeWait <= 0 && random(w) < AI.cutRate * drive(w, p) * DT;
  let cmd: Command;
  if (d < room) { // liian lähellä: poispäin ja kohti omaa päätä
    const to = unit({ x: (p.x - foe.x) / d, y: (p.y - foe.y) / d - 0.7 });
    cmd = goTo(p, clamp(foe.x + to.x * (room + 1), -9, 9), foe.y + to.y * (room + 1), 99, 0.1, 1);
  } else {
    const near = skaters(w, p.team).filter((q) => !q.changing && q.down <= 0).sort((a, c) => dist(a, foe) - dist(c, foe)), rank = near.indexOf(p);
    // Linjat kahteen lähimpään syöttökohteeseen
    const lanes = skaters(w, 'home').filter((q) => q !== foe && !q.changing && dist(q, foe) > room && q.y < foe.y + 1).sort((a, c) => dist(a, foe) - dist(c, foe)).slice(0, 2)
      .map((q) => { const u = unit({ x: q.x - foe.x, y: q.y - foe.y }), l = Math.min(room + 0.6, dist(q, foe) * 0.8 + 0.6); return { x: foe.x + u.x * Math.max(room, l), y: foe.y + u.y * Math.max(room, l) }; });
    if (rank >= 0 && rank < lanes.length) {
      const swap = lanes.length > 1 && dist(near[0], lanes[1]) + dist(near[1], lanes[0]) < dist(near[0], lanes[0]) + dist(near[1], lanes[1]);
      const at = lanes[swap ? 1 - rank : rank];
      cmd = goTo(p, at.x, at.y, 5, 0.2, 1);
    } else cmd = midRetreat(w, p) ?? defend(w, p, null);
    // Ei kohti pallollista rajan yli
    const ux = (foe.x - p.x) / d, uy = (foe.y - p.y) / d, into = cmd.x * ux + cmd.y * uy;
    if (d < room + 0.8 && into > 0) { cmd.x -= ux * into; cmd.y -= uy * into; }
  }
  cmd.act = cut ? 'poke' : undefined;
  return cmd;
}

/** Tietokoneen rangaistuslaukaus: suora veto, siirto sivulle tai veto kaukaa. */
function soloRun(w: World, p: Player): Command {
  const s = w.solo!, m = flip(p.team), left = GOAL.line + p.y * m, side = Math.floor(s.plan * 1000) % 2 ? 1 : -1, plan = s.plan;
  if (s.stage === 'ready' || s.end || w.ball.owner !== s.slot) return { x: 0, y: 0, sprint: false };
  const [from, until] = plan < 0.25 ? [8, 5] : plan < 0.45 ? [13, 9.5] : [4.8, 3];
  const x = plan < 0.25 ? (left < 9 ? side * 0.4 : 0) : plan < 0.45 ? 0 : left < 8 && left > 4.8 ? side : left <= 4.8 ? -side : 0;
  const cmd: Command = { x: x * m, y: -m, sprint: plan >= 0.25 && plan < 0.45 };
  if (!p.charge && left < from) cmd.act = 'shoot';
  else if (p.charge && left < until) { cmd.act = 'release'; cmd.aim = { x: (x || side * 0.5) * m, y: -m }; }
  return cmd;
}

/** Muurista irronnut: vastaanottajan ja maalin väliin ja polvelle, kun veto on tulossa. */
function rush(w: World, p: Player, foe: Player): Command {
  const goal = { x: 0, y: GOAL.line * flip(p.team) }, to = unit({ x: goal.x - foe.x, y: goal.y - foe.y });
  const cmd = goTo(p, foe.x + to.x * 1.7, foe.y + to.y * 1.7, 0.6, 0.1, 0.5);
  if (dist(w.ball, foe) < 2.5 && dist(p, foe) < 5 && clearance([p], foe, goal) < 0.7 && random(w) < 14 * DT) cmd.act = 'block';
  return cmd;
}

// ---------- Ilman palloa ----------
/** Alas pakille syötetty pallo. on = false palauttaa entisen vastaanoton. down = pallon suunta (1 = suoraan alas), depth = ei enää lähellä omaa maalia, meet = matka palloa vastaan (m), slap = pakki pysähtyy lämäriin. */
export const BACK = { on: true, down: 0.3, depth: 9, meet: 2.5, slap: 0.35 };
/** Syötön vastaanottaja tulee palloa vastaan. */
export function receive(w: World, p: Player): Command {
  const b = w.ball, away = dist(p, b), lead = 0.25;
  if (w.setPlay?.target === w.players.indexOf(p) && !b.lob) {
    // Vaparin syöttö tulee lapaan: vastaanottaja odottaa paikallaan, jos pallo kulkee ulottuvilta
    const v = Math.hypot(b.vx, b.vy) || 1, dx = p.x - b.x, dy = p.y - b.y, along = (dx * b.vx + dy * b.vy) / v;
    if (along > 0 && Math.abs(dx * b.vy - dy * b.vx) / v < 0.6) return { x: 0, y: 0, sprint: false };
  }
  const v = Math.hypot(b.vx, b.vy), m = flip(p.team);
  if (BACK.on && !b.lob && v > 4 && b.vy * m > BACK.down * v && p.y * m < BACK.depth) {
    // Alaspäin tuleva syöttö: syöttölinjalle ja palloa vastaan, jolloin vauhti on haltuunotossa valmiiksi ylöspäin
    const dx = b.vx / v, dy = b.vy / v, along = (p.x - b.x) * dx + (p.y - b.y) * dy, off = Math.abs((p.x - b.x) * dy - (p.y - b.y) * dx);
    const still = atPoint(w, p) && padOf(w, p.team)?.volley?.move === 'shoot'; // suora lämäri odotetaan paikallaan
    const meet = still ? 0 : clamp((along / v) * 6 - off, 0, BACK.meet);
    if (along > 0.3) return goTo(p, b.x + dx * Math.max(0, along - meet), b.y + dy * Math.max(0, along - meet), 99, 0.1, 0.6);
  }
  if (w.passPoint && (b.lob || away > 4)) return goTo(p, w.passPoint.x, w.passPoint.y - (b.lob ? 0.5 * -flip(p.team) : 0), 1.5, 0.15, 0.8);
  if (!w.passPoint && away > 6) return { x: 0, y: 0, sprint: false };
  return goTo(p, b.x + b.vx * lead, b.y + b.vy * lead, 1.5, 0.15, 0.8);
}

/** Irtopallo: lähin oma pelaaja hakee sen aina itse. on = false palauttaa entisen. calm = laukaus on tätä hitaampana irtopallo (m/s), near = ohjattava on jo pallolla (m). */
export const CHASE = { on: true, calm: 9, near: 1.3, closing: 1.5, gain: 1.5 };
/** Onko pallo irti niin, ettei se ole menossa kenellekään? Koskee myös kimmonneita laukauksia ja ohi menneitä syöttöjä. */
export function stray(w: World): boolean {
  const b = w.ball;
  if (b.owner !== null || w.restart || w.draw || w.goalTimer > 0) return false;
  if (b.kind === 'loose') return true;
  const v = Math.hypot(b.vx, b.vy);
  if (b.kind === 'shot') return v < CHASE.calm || b.vy * flip(b.last) > 0; // hidastunut tai kimmonnut poispäin maalista
  if (b.lob || b.rim > 0) return false;
  if (w.passTarget === null) return true;
  const q = w.players[w.passTarget], d = dist(q, b);
  return d > 1.5 && (v < 3 || (b.vx * (q.x - b.x) + b.vy * (q.y - b.y)) / d < 0);
}
/** Missä pallo on, kun pelaaja ehtii sen luo. */
function meetBall(w: World, p: Player) {
  const b = w.ball;
  let at = { x: b.x, y: b.y };
  for (let n = 0; n < 3; n++) { const t = Math.min(1.5, dist(p, at) / 7), k = (1 - Math.exp(-0.9 * t)) / 0.9; at = { x: clamp(b.x + b.vx * k, -9.7, 9.7), y: clamp(b.y + b.vy * k, -19.7, 19.7) }; }
  return at;
}
/** Irtopallon hakija: lähin oma. Ihmisen ohjaama kelpaa vain, jos hän on lähempänä ja jo menossa pallolle. */
function fetcher(w: World, team: Team): Player | null {
  if (!stray(w)) return null;
  const c = human(w, team), reach = (p: Player) => dist(p, meetBall(w, p)), aimed = w.passTarget;
  let best = 1e9, pick: Player | null = null;
  for (const p of skaters(w, team)) {
    const i = w.players.indexOf(p);
    if (p.changing || p.stun > 0 || p.down > 0 || p.tackle || (i === c && i !== aimed)) continue;
    const d = reach(p) - (i === aimed ? CHASE.gain : 0); // syötön saaja jatkaa, ellei joku ole selvästi lähempänä
    if (d < best) { best = d; pick = p; }
  }
  const me = c >= 0 && c !== aimed ? w.players[c] : null;
  if (me && me.down <= 0 && me.stun <= 0 && !me.changing && reach(me) < best) {
    const b = w.ball, d = dist(me, b) || 1e-6, closing = ((me.vx - b.vx) * (b.x - me.x) + (me.vy - b.vy) * (b.y - me.y)) / d;
    if (d < CHASE.near || (closing > CHASE.closing && (me.vx * (b.x - me.x) + me.vy * (b.y - me.y)) / d > 0.5)) return null;
  }
  return pick;
}
/** Juoksu irtopallolle. Maalin ympäri, ei läpi. */
function fetch(w: World, p: Player): Command {
  let to = meetBall(w, p);
  const s = Math.sign(to.y), deep = (q: { y: number }) => q.y * s > GOAL.line + 0.2;
  if (deep(to) !== deep(p) && Math.abs(p.y - to.y) > 0.5) {
    const x = p.x + ((to.x - p.x) * (s * (GOAL.line + 0.4) - p.y)) / (to.y - p.y), side = Math.sign(x) || 1;
    if (Math.abs(x) < GOAL.halfW + 0.5 && Math.abs(p.y) > GOAL.line - 6) to = { x: side * (GOAL.halfW + 1), y: s * (GOAL.line + 0.4) };
  }
  return goTo(p, to.x, to.y, 2.5, 0.05, 0.3);
}

/** Pallon hakijat lähimmästä alkaen. Ihminen hakee pallon, jos on suunnilleen lähin. */
function chasers(w: World, team: Team, n: number): Player[] {
  const b = w.ball, at = { x: b.x + b.vx * 0.25, y: b.y + b.vy * 0.25 }, me = humanIn(w, team), most = me ? dist(me, at) - 1.5 : 1e9;
  return skaters(w, team).filter((p) => p !== me && !p.changing && p.stun <= 0 && p.down <= 0 && dist(p, at) < most).sort((p, q) => dist(p, at) - dist(q, at)).slice(0, n);
}

function attackShape(w: World, p: Player): Command {
  const plan = planAttack(w, p);
  if (plan) return plan;
  const open = openPlay(w, p);
  if (open) return open;
  const corner = cornerPlay(w, p);
  if (corner) return corner;
  const run = midPlay(w, p);
  if (run) return run;
  const m = flip(p.team), by = w.ball.y * m, team = squad(w, p.team), k = team.indexOf(p);
  const fx = p.homeX * m, back = p.role === 'LD' || p.role === 'RD';
  if (by < -GOAL.line && w.passTarget === null) {
    // Pallo vastustajan maalin takana: sentteri tai vastakkainen laituri maalin eteen
    const free = [1, w.ball.x * m < 0 ? 2 : 0];
    const runner = free.find((n) => !team[n].out && w.players.indexOf(team[n]) !== human(w, p.team) && w.players[w.ball.owner ?? -1] !== team[n]);
    if (runner === k) return goTo(p, 0, (-GOAL.line + 3.6) * m);
  }
  let y = back ? clamp(by * 0.7 + 6, -7, 11) : clamp(by * 0.85 + (p.role === 'C' ? 0 : -0.8), -12, 9);
  let x = fx;
  if (w.ai) {
    // Pientä liikettä, jotta syöttölinjoja aukeaa
    const t = w.time * 0.7 + k * 2.1;
    if (!back) y = clamp(y - 1.6, -13, 9);
    x += Math.sin(t) * 1.3; y += Math.cos(t * 1.3) * 1.2;
  }
  return goTo(p, x * m, y * m, 6);
}

function defend(w: World, p: Player, owner: Player | null): Command {
  const m = flip(p.team), b = w.ball, by = b.y * m, bx = b.x * m;
  const carrierFoe = owner && owner.role !== 'G' ? owner : null;
  if (carrierFoe?.charge && p.stun <= 0 && !p.block && dist(p, carrierFoe) > 1.7 && dist(p, carrierFoe) < 8
    && clearance([p], b, { x: 0, y: GOAL.line * m }) < 0.7 && random(w) < (!padOf(w, p.team) ? AI.blockRate : AI.mateBlockRate) * drive(w, p) * DT)
    return { x: 0, y: 0, sprint: false, act: 'block' };
  const pack = carrierFoe && !planWaits(w, p.team, carrierFoe) ? pressers(w, p.team, carrierFoe, hunters(w, p.team)) : [], rank = pack.indexOf(p);
  if (carrierFoe && rank >= 0) {
    // Prässääjä pysyy pallollisen ja oman maalin välissä ja yrittää riistoa
    const gx = -carrierFoe.x, gy = GOAL.line * m - carrierFoe.y, gl = Math.hypot(gx, gy) || 1;
    const near = dist(p, carrierFoe), gap = near < 2.2 ? 0.7 : 1.4;
    const slow = Math.hypot(carrierFoe.vx, carrierFoe.vy) < 2.5;
    // Hitaan pallollisen luona mennään suoraan pallolle, muuten katkaistaan juoksulinja
    let tx = slow ? b.x : carrierFoe.x + carrierFoe.vx * 0.22 + (gx / gl) * gap;
    let ty = slow ? b.y : carrierFoe.y + carrierFoe.vy * 0.22 + (gy / gl) * gap;
    // Toinen ja kolmas karvaaja tulevat pallolle eri sivuilta, eivät samaan jonoon
    if (rank > 0) { const side = (rank === 1) === (p.x > pack[0].x) ? 1 : -1, off = near < 2.4 ? 0.3 : 1.2; tx = b.x + carrierFoe.vx * 0.2 + side * off; ty = b.y + carrierFoe.vy * 0.2; }
    // Kellon laukaisema karvaus menee maalin taakse verkon ympäri, ei juokse sitä päin
    const way = hunting(w, p.team) ? netRoute(p, { x: tx, y: ty }) : { x: tx, y: ty }, detour = Math.hypot(way.x - tx, way.y - ty) > 1;
    if (detour) { tx = way.x; ty = way.y; }
    else if (near < 1.8 && clearance([carrierFoe], p, { x: tx, y: ty }) < 0.8) {
      // Pallollinen on edessä: kierrä se lyhyempää kautta
      const ox = p.x - carrierFoe.x, oy = p.y - carrierFoe.y, turn = ox * (ty - carrierFoe.y) - oy * (tx - carrierFoe.x) > 0 ? 1 : -1;
      const go = (t: number) => ({ x: p.x - (oy / near) * t * 1.5 + (ox / near) * 0.4, y: p.y + (ox / near) * t * 1.5 + (oy / near) * 0.4 });
      let to = go(turn);
      if (hunting(w, p.team)) { const q = netRoute(p, to); if (Math.hypot(q.x - to.x, q.y - to.y) > 0.3) to = go(-turn); } // verkko tiellä: toiselta puolelta
      tx = to.x; ty = to.y;
    }
    const cmd = goTo(p, tx, ty, 2.6, 0.15, detour ? 0.2 : 0.7);
    const rate = (!padOf(w, p.team) ? AI.pokeRate : AI.matePokeRate) * drive(w, p);
    if (dist(p, b) < 1.5 && p.pokeWait <= 0 && p.stun <= 0 && random(w) < rate * DT) cmd.act = 'poke';
    else if (near < 2.1 && p.tackleWait <= 0 && p.stun <= 0 && !carrierFoe.deke) {
      const away = !padOf(w, p.team), side = Math.abs(Math.sin(Math.atan2(p.y - carrierFoe.y, p.x - carrierFoe.x) - carrierFoe.facing));
      if (side > 0.7 && random(w) < (away ? AI.shoulderRate * levelOf(w).tackle : AI.mateShoulderRate) * drive(w, p) * DT) cmd.act = 'shoulder';
      else if (away && random(w) < AI.hardRate * levelOf(w).tackle * drive(w, p) * (carrierFoe.y * m > 8 ? 2 : 1) * DT) cmd.act = 'hard';
    }
    return cmd;
  }
  if (carrierFoe && carrierFoe.y * m > 6 && cover(w, p.team, carrierFoe) === p) {
    // Varmistava pelaaja asettuu laukauslinjalle
    return goTo(p, carrierFoe.x * 0.55, carrierFoe.y + (GOAL.line * m - carrierFoe.y) * 0.45, 2, 0.15, 0.8);
  }
  const head = carrierFoe && (presser(w, p.team, carrierFoe) ?? humanIn(w, p.team));
  const plan = planDefend(w, p, !carrierFoe || planWaits(w, p.team, carrierFoe) ? [] : pack.length ? [...pack, ...closing(w, p.team, carrierFoe)] : head ? [head] : []);
  if (plan) return plan;
  const box = boxPlay(w, p, head);
  if (box) return box;
  // Muut: puolustusmuoto pallon mukaan ja lähin vastustaja vartioon maalin puolelta
  const fx = p.homeX * m, back = p.role === 'LD' || p.role === 'RD';
  let x = back ? fx * 0.75 + bx * 0.3 : p.role === 'C' ? bx * 0.45 : fx * 0.85 + bx * 0.15;
  let y = back ? clamp(by * 0.6 + 7, 1, 13) : p.role === 'C' ? clamp(by * 0.7 + 3.5, -4, 11) : clamp(by * 0.7 + 2.5, -6, 9.5);
  let mark: Player | null = null, best = 4.5;
  for (const f of skaters(w, other(p.team))) {
    if (f === carrierFoe) continue;
    const d = Math.hypot(f.x * m - x, f.y * m - y);
    if (d < best) { best = d; mark = f; }
  }
  if (mark) { x += (mark.x * m * 0.92 - x) * 0.6; y += (mark.y * m + 0.9 - y) * 0.6; }
  return goTo(p, x * m, y * m, 5);
}

/** Vartiointi (A pohjassa): pallollisen ja oman maalin väliin, irtopallolle suoraan. */
export function guard(w: World, p: Player): Command {
  const b = w.ball, m = flip(p.team), o = b.owner === null ? null : w.players[b.owner];
  if (!o && (b.kind === 'loose' || b.last === p.team)) return goTo(p, b.x + b.vx * 0.2, b.y + b.vy * 0.2, 1.5, 0.1, 0.5);
  const at = o ?? b, lead = o ? 0.25 : 0.3;
  const x = at.x + at.vx * lead, y = at.y + at.vy * lead;
  const gx = -x, gy = GOAL.line * m - y, l = Math.hypot(gx, gy) || 1, gap = Math.min(1.5, l * 0.5);
  return goTo(p, x + (gx / l) * gap, y + (gy / l) * gap, 2, 0.15, 0.8);
}

function cover(w: World, team: Team, foe: Player): Player | null {
  const m = flip(team), first = pressers(w, team, foe, hunters(w, team)), me = humanIn(w, team);
  let best = 1e9, pick: Player | null = null;
  for (const p of skaters(w, team)) {
    if (first.includes(p) || p === me || p.changing || p.down > 0) continue;
    const d = Math.hypot(p.x - foe.x * 0.55, p.y - (foe.y + GOAL.line * m) / 2);
    if (d < best) { best = d; pick = p; }
  }
  return pick;
}

/** Ohjattava pelaaja, jos hän on jo pallollisen kimpussa. */
const closing = (w: World, team: Team, foe: Player) => { const me = humanIn(w, team); return me && dist(me, foe) < 3.5 ? [me] : []; };
function presser(w: World, team: Team, foe: Player): Player | null { return pressers(w, team, foe, 1)[0] ?? null; }

/** Montako pelaajaa hakee palloa. Äärimmäisellä tasolla tappiolla oleva vastustaja tulee kahdella, kahden maalin tappiolla tai viimeisessä erässä kolmella. */
export function hunters(w: World, team: Team): number {
  const n = w.plan[team] ? planHunters(w, team, w.ball) : 1;
  if (team !== 'away' || padOf(w, team) || w.autopilot || !levelOf(w).gang) return n;
  const behind = w.score.home - w.score.away;
  return behind <= 0 ? n : behind >= 2 || w.period >= MATCH.periods ? 3 : 2;
}

/** Pallollista lähimmät n karvaajaa parhaasta alkaen. */
function pressers(w: World, team: Team, foe: Player, n: number): Player[] {
  const m = flip(team), me = humanIn(w, team);
  if (me && dist(me, foe) < 3.5 && (n -= w.plan[team] ? 1 : n) <= 0) return [];
  const list: { p: Player; d: number }[] = [];
  for (const p of skaters(w, team)) {
    if (p === me || p.changing || p.down > 0) continue;
    const beaten = p.y * m < foe.y * m ? 2.5 : 0; // jäi pallollisen taakse
    // Taktiikassa 1 vastustajan päässä karvaa hyökkääjä, puolustajat pysyvät neliön pohjalla
    const stay = w.plan[team] ? planStay(w, p, foe) : w.defence[team] === 1 ? (foe.y * m < 0 && (p.role === 'LD' || p.role === 'RD') ? 5 : 0) - (w.players.indexOf(p) === w.box[team].head ? 1 : 0) : 0;
    list.push({ p, d: dist(p, foe) + beaten + p.stun * 4 + stay });
  }
  return list.sort((a, b) => a.d - b.d).slice(0, n).map((q) => q.p);
}

/** Sisäänlyönti: syöttö vapaalle, hädässä pitkä pallo. */
function hitIn(w: World, p: Player, t: number): Command {
  const still: Command = { x: 0, y: 0, sprint: false };
  if (t < 0.6) return still;
  const foes = skaters(w, other(p.team)).filter((f) => f.down <= 0), o = passOption(w, p, foes);
  if (w.restart!.kind === 'free') {
    // Läheltä ja vapaasta linjasta laukaus
    const m = flip(p.team), goal = { x: 0, y: -GOAL.line * m };
    if (p.charge) return p.charge.t >= p.ai.charge ? { ...still, act: 'release', aim: { x: p.ai.aim, y: -0.6 * m } } : still;
    if (!w.restart!.wall.length && dist(p, goal) < 13 && clearance(foes, w.ball, goal) > (w.restart!.block.length ? 0.8 : 0.4) && random(w) < 2.5 * DT) {
      p.ai.charge = meter(w, MOVES.slap.time); p.ai.aim = pickCorner(w, p.team);
      return { ...still, act: 'shoot' };
    }
  }
  const r = w.restart!, goal = { x: 0, y: -GOAL.line * flip(p.team) };
  if (r.shooters.length && t > 0.7 && random(w) < 3 * DT) {
    // Kuviosta: syöttö laukojalle, jolla on vapain syöttö- ja vetolinja. Muurin yli harvoin suoraan.
    if (r.near && random(w) < SETPLAY.shoot) { p.ai.charge = meter(w, MOVES.slap.time); p.ai.aim = pickCorner(w, p.team); return { ...still, act: 'shoot' }; }
    // Puolustuspäästä joskus pitkä ilmasyöttö kiertävälle kärjelle: maalille tai kulmaan
    const far = r.rover === null ? null : w.players[r.rover];
    if (far && !far.out && far.y * -flip(p.team) > 8 && random(w) < SETPLAY.long)
      return { ...still, act: 'passHigh', aim: Math.abs(far.x) > 4.5 ? unit({ x: Math.sign(far.x), y: -flip(p.team) }) : { x: 0, y: -flip(p.team) } };
    let best = -1e9, pick: Player | null = null;
    for (const i of r.shooters) {
      const q = w.players[i];
      if (q.out || q.down > 0) continue;
      const lane = clearance(foes, w.ball, q), near = Math.min(...foes.map((f) => dist(f, q)));
      // Kaukaa ei vedetä suoraan, joten siellä ratkaisee vastaanottajan tila
      const score = dist(r, goal) > 17 ? Math.min(3, lane) + Math.min(5, near) * 0.6 + random(w) * 0.6
        : Math.min(1.5, lane) * 1.5 + Math.min(1, clearance(foes, q, goal)) - dist(q, goal) * 0.04 + random(w) * 1.5;
      if (score > best) { best = score; pick = q; }
    }
    if (pick) return { ...still, act: 'passLow', aim: unit({ x: pick.x - w.ball.x, y: pick.y - w.ball.y }) };
  }
  if (!r.shooters.length && o && random(w) < 3 * DT) return { ...still, act: 'passLow', aim: unit({ x: o.mate.x - p.x, y: o.mate.y - p.y }) };
  if (t > 2.2) return o ? { ...still, act: 'passLow', aim: unit({ x: o.mate.x - p.x, y: o.mate.y - p.y }) } : { ...still, act: 'passHigh', aim: { x: 0, y: -flip(p.team) } };
  return still;
}

// ---------- Pallollinen ----------
function passOption(w: World, p: Player, foes: Player[]) {
  const m = flip(p.team);
  let best = 1.6, pick: Player | null = null;
  const build = opening(w, p.team), style = planStyle(w, p.team);
  for (const q of skaters(w, p.team)) {
    const d = dist(p, q);
    if (q === p || q.changing || q.down > 0 || d < 2.5 || d > (build ? 19 : style ? style.reach : 16)) continue;
    // Avauksessa linja tarkistetaan siihen, missä juoksija on syötön tullessa, ja vaaditaan väljempi linja
    const t = build ? d / 24 : 0, at = { x: q.x + q.vx * t, y: q.y + q.vy * t };
    const safe = build ? safety(foes, w.ball, at) : 0;
    if (build ? safe < AI.build.lane : clearance(foes, w.ball, q) < 1) continue;
    const open = Math.min(3, ...foes.map((f) => dist(f, at)));
    const flee = build ? Math.max(0, ((q.vx * (q.x - p.x) + q.vy * (q.y - p.y)) / d) - 3) * AI.build.flee : 0; // karkuun juoksevalle vaikea syöttää
    const score = open + (p.y * m - q.y * m) * 0.12 - Math.abs(d - 7) * (build ? 0.05 : 0.1) - flee + Math.min(1.5, safe) * AI.build.safe + (style ? Math.abs(q.x - p.x) * style.turn : 0);
    if (score > best) { best = score; pick = q; }
  }
  return pick && { mate: pick, score: best };
}

/** Tästä ylempää sivulle osoitettu syöttö kulkee maalin takaa (m keskiviivasta). */
export const CORNER_PASS = 14;
/** Kulma, jossa maalivahti ei ole. */
export function pickCorner(w: World, team: Team): number {
  const k = w.players.find((q) => q.role === 'G' && q.team !== team)!, r = random(w);
  const open = Math.abs(k.x) < 0.12 ? (r < 0.5 ? -1 : 1) : -Math.sign(k.x);
  return random(w) < 0.7 ? open : random(w) < 0.5 ? 0 : -open;
}

/** Tekoälyn painallus (s): tähtää mittarin tarkkoihin kohtiin, mutta ei osu niihin täydellisesti. */
const meter = (w: World, time: number) => time * ((random(w) < 0.45 ? 0.25 : 0.72) + (random(w) - 0.5) * 0.5);

function carrier(w: World, p: Player): Command {
  const m = flip(p.team), a = p.ai, foes = skaters(w, other(p.team)).filter((f) => f.down <= 0), goal = { x: 0, y: -GOAL.line * m };
  const x = p.x * m, y = p.y * m;
  a.held += DT; a.think -= DT;

  // Liike: omaa kaistaa ylös, lopuksi keskustaan, vastustajia väistäen
  let tx = y > -8 ? x * 0.85 : x * 0.4, ty = y > -8 ? y - 5 : -13;
  if (y < -14) ty = -12.5;
  let dx = tx - x, dy = ty - y;
  const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  let near = 9, ahead = 9;
  for (const f of foes) {
    const fx = f.x * m - x, fy = f.y * m - y, d = Math.hypot(fx, fy) || 1e-6;
    near = Math.min(near, d);
    if (d > 3.4 || (fx * dx + fy * dy) / d < 0.1) continue;
    ahead = Math.min(ahead, d);
    const side = fx * -dy + fy * dx > 0 ? -1 : 1, push = ((3.4 - d) / 3.4) * 1.5;
    const px = -dy * side * push, py = dx * side * push;
    dx += px; dy += py * 0.4;
  }
  if (Math.abs(x) > 8.2) dx -= Math.sign(x) * 0.8;
  const n = Math.hypot(dx, dy) || 1, pace = p.team === 'away' ? AI.pace : 1;
  const cmd: Command = { x: (dx / n) * m * pace, y: (dy / n) * m * pace, sprint: ahead > 4 && p.energy > 0.4 && y > -9 };

  if (p.charge) {
    if (p.charge.t >= a.charge) { cmd.act = 'release'; cmd.aim = { x: a.aim, y: -0.6 * m }; }
    return cmd;
  }
  if (a.stop > 0) {
    // Pysähtyy lämäriä varten, ellei joku ehdi iholle
    a.stop -= DT;
    if (near < 1.6) a.stop = 0;
    else {
      if (Math.hypot(p.vx, p.vy) < 0.9) { a.stop = 0; a.charge = meter(w, MOVES.slap.time); return { x: 0, y: 0, sprint: false, act: 'shoot' }; }
      return { x: 0, y: 0, sprint: false };
    }
  }
  if (a.think > 0 || p.swing || p.deke) return cmd;
  a.think = AI.think * (p.team === 'away' ? levelOf(w).think : 1) * (1 - EDGE.think * edge(p, READ));
  const r = random(w), d = Math.hypot(p.x, p.y - goal.y);

  // Alas syötetty pallo vapaana olevalle pakille: lämäri paikaltaan
  if (a.back) {
    a.back = false;
    if (y < -1 && d < 17 && near > 3 && clearance(foes, w.ball, goal) > 0.42 && random(w) < BACK.slap) { a.aim = pickCorner(w, p.team); a.stop = 0.7; return cmd; }
  }

  // Laukaus
  const angle = Math.atan2(Math.abs(x), y + GOAL.line);
  if (d < AI.shootRange && angle < 1.15 && clearance(foes, w.ball, goal) > 0.42 && r < (d < 6 ? 0.42 : d < 11 ? 0.2 : 0.08)) {
    a.aim = pickCorner(w, p.team);
    if (near > 3.2 && d > 6 && random(w) < 0.5) { a.stop = 0.7; return cmd; }
    a.charge = meter(w, MOVES.wrist.time);
    cmd.act = 'shoot';
    return cmd;
  }
  const style = planStyle(w, p.team), long = AI.openRate * (style ? style.long : 1), eager = style ? style.pass : 1;
  // Avaus karkaavalle laiturille: kova maasyöttö vapaata linjaa, muuten pitkä ilmasyöttö
  const far = y > 1 ? runner(w, p.team) : null, away = far ? dist(p, far) : 0;
  if (far && away > 12 && random(w) < long && Math.min(...foes.map((f) => dist(f, far))) > 2.2) {
    const free = safety(foes, w.ball, far) > 0.5;
    if (free || (away > 18 && Math.min(...foes.map((f) => dist(f, far))) > 4)) { cmd.act = free ? 'passLow' : 'passHigh'; cmd.aim = unit({ x: far.x - w.ball.x, y: far.y - w.ball.y }); return cmd; }
  }
  // Keskialueelta juoksuun lähteneelle laiturille
  const deep = midRunner(w, p.team), reach = deep ? dist(p, deep) : 0, room = deep ? Math.min(...foes.map((f) => dist(f, deep))) : 0;
  if (deep && reach > 6 && room > 1.8 && random(w) < long) {
    const free = safety(foes, w.ball, deep) > 0.5;
    if (free || (reach > 9 && room > 3)) { cmd.act = free ? 'passLow' : 'passHigh'; cmd.aim = unit({ x: deep.x - w.ball.x, y: deep.y - w.ball.y }); return cmd; }
  }
  // Kulmasta: laitaan nousseelle pakille, maalin eteen tai maalin takaa takakulmaan
  if (CORNER.on && w.open[p.team].corner.on && random(w) < CORNER.pass * (near < 2.5 ? 2 : 1)) for (const job of ['front', 'point', 'far'] as const) {
    const mate = cornerMate(w, p.team, job);
    if (!mate || mate === p || Math.min(...foes.map((f) => dist(f, mate))) < 1.5) continue;
    if (job === 'far' && y < -CORNER_PASS) { cmd.act = 'passLow'; cmd.aim = { x: Math.sign(mate.x - p.x), y: 0 }; return cmd; }
    if (job !== 'far' && dist(p, mate) > 2.5 && clearance(foes, w.ball, mate) > 0.9) { cmd.act = 'passLow'; cmd.aim = unit({ x: mate.x - w.ball.x, y: mate.y - w.ball.y }); return cmd; }
  }
  const option = passOption(w, p, foes), q = random(w), pressed = near < 1.9;
  const toMate = option && { x: option.mate.x - p.x, y: option.mate.y - p.y };
  const build = opening(w, p.team), rate = build ? AI.build : { ...AI.pass, ahead: 0 }; // avauksessa pallo liikkuu nopeammin kolmiossa
  if (toMate && q < (pressed ? rate.pressed : build && near < 3.4 ? rate.ahead : a.held > 1.4 ? rate.held * eager : rate.free * eager)) { cmd.act = 'passLow'; cmd.aim = unit(toMate); return cmd; }
  if (ahead < 2.1 && p.dekeWait <= 0 && p.energy > 0.2 && random(w) < 0.22) { cmd.act = 'deke'; return cmd; }
  // Ahtaalla omassa päässä: purku pitkällä pallolla, tai laitaa pitkin maalin takaa
  if (pressed && y > 5 && random(w) < 0.2) {
    cmd.act = y > GOAL.line ? 'passLow' : 'passHigh';
    cmd.aim = y > GOAL.line ? { x: Math.sign(p.x) || 1, y: 0 } : unit({ x: Math.sign(p.x) * 0.35, y: -m });
  }
  return cmd;
}

function unit(v: { x: number; y: number }) { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; }
