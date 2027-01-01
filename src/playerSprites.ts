// Hahmot: yksinkertainen 3D-luuranko piirretään kapseleina pieneen pikselikuvaan.
// Näin sama animaatio saadaan 16 suuntaan ja molemmille kätisyyksille.
import { CARRY, DEKE_BLADE, SPRITE, type DekeArm } from './config.ts';
import { gloveAt, saveBody, saveStage, stanceBody, type Save, type Stance, type ThrowArm, type V } from './keeper.ts';
import { HAIRS, SKINS, hairOf, skinOf } from './people.ts';
import { Buf, shade, type Canvas } from './raster.ts';
import type { Team } from './sim.ts';
import { AWAY_KIT, HOME_KIT, REF_KITS, inkOn, type Kit } from './teams.ts';

export const DIRS = 16, RUN_FRAMES = 10;
export const ANCHOR = { x: 38, y: 50 };
const W = 76, H = 74, OUTLINE = 0x14172b;

export type Pose = 'idle' | 'run' | 'sprint' | 'sit' | 'goalie' | 'tackle' | 'down' | 'back' | 'bum' | 'kneel'; // down, back ja bum = kaatuneena vatsallaan, selällään ja istuallaan
/** Mailan liike: kuljetus, lämärin nosto kolmessa vaiheessa ja saattoliikkeet. */
export type Arm = 'carry' | 'load1' | 'load2' | 'load3' | 'press' | 'slap' | 'wrist' | 'pass' | 'poke' | 'hang' | 'up' | 'cheer' | 'guitar' | 'mop' | 'shake' | 'lift' | 'slump' | 'whistle' | 'point' | 'give' | 'bring' | 'clap' | 'rage' | ThrowArm | DekeArm; // whistle = käsi ylhäällä ja pilli suussa, point = osoittaa eteen, give = ojentaa mitalin, bring = pokaali sylissä, rage = huitoo penkillä, lift = pokaali pään päällä, slump = pää painuksissa. // shake = oikea käsi kättelyyn, maila vasemmassa.
// // hang ja up = ilman mailaa, cheer = tuuletus kädet ylhäällä
/** staff = toimitsija, janitor = huoltomies, lady ja gent = palkintojen jakajat. */
export type Who = Team | 'ref' | 'staff' | 'janitor' | 'lady' | 'gent';
export type SpriteSpec = { keeper?: boolean; /* maalivahti pystyssä: juoksu, seisominen, tuuletus */ team: Who; hand: 1 | -1; number: number; pose: Pose; dir: number; frame: number; arm?: Arm; save?: Save | null; stance?: Stance; /* maalivahti polvillaan: torjunta tai perusasento */ medal?: boolean };

const cache = new Map<string, Canvas>();
type Look = Kit & { trim: number; digit: number; keeper: number; stick: number; blade: number; long?: boolean; cap?: number; gown?: boolean; hair?: number }; // gown = pitkä mekko, long = pitkät housut
const dress = (k: Kit, keeper: number, stick: number, blade: number): Look => ({ ...k, trim: k.pattern === 'plain' ? k.second : k.sleeves, digit: inkOn(k.jersey), keeper, stick, blade });
const KIT: Record<Who, Look> = {
  home: dress(HOME_KIT, 0xf0a020, 0xf5d23c, 0x23262f),
  away: dress(AWAY_KIT, 0x34b06a, 0x2b2f3a, 0xf04a3a),
  ref: dress(REF_KITS[0], 0, 0, 0),
  staff: { ...dress({ pattern: 'band', wide: false, jersey: 0x3a4a86, second: 0xf3f5fa, sleeves: 0x3a4a86, shorts: 0x23283a, socks: 0x23283a }, 0, 0, 0), long: true },
  lady: { ...dress({ pattern: 'plain', wide: false, jersey: 0xd3202f, second: 0xd3202f, sleeves: 0xd3202f, shorts: 0xb51626, socks: 0xf2bf98 }, 0, 0, 0), gown: true, hair: 0xf6d470 },
  gent: { ...dress({ pattern: 'plain', wide: false, jersey: 0x262b3d, second: 0x262b3d, sleeves: 0x262b3d, shorts: 0x1f2333, socks: 0x1f2333 }, 0, 0, 0), long: true, hair: 0x2a1d16 },
  janitor: { ...dress({ pattern: 'plain', wide: true, jersey: 0x3f8f6a, second: 0x2f6f52, sleeves: 0xe8ebf2, shorts: 0x3f8f6a, socks: 0x3f8f6a }, 0, 0xc99a5a, 0xe9eef8), long: true, cap: 0xf07a28 },
};
/** Vaihda joukkueen tai tuomarin asu ja piirrä sen hahmot uudelleen. */
export function setKit(team: Team | 'ref', kit: Kit) {
  const old = KIT[team];
  KIT[team] = dress(kit, old.keeper, old.stick, old.blade);
  for (const key of cache.keys()) if (key.startsWith(`${team}|`)) cache.delete(key);
}
/** Pelaajien ulkonäkö pelinumeroittain. */
const faces: Record<Team, Map<number, number>> = { home: new Map(), away: new Map() };
export function setFaces(team: Team, cards: { number: number; look: number }[]) {
  const old = faces[team], now = new Map(cards.map((c) => [c.number, c.look]));
  if (old.size === now.size && [...now].every(([n, v]) => old.get(n) === v)) return;
  faces[team] = now;
  for (const key of cache.keys()) if (key.startsWith(`${team}|`)) cache.delete(key);
}
/** Paidan kuvio pikseleinä rinnan keskikohdasta. */
function fabric(k: Kit, x: number, y: number): number {
  const period = k.wide ? 6 : 3, on = k.wide ? 3 : 1, mod = (v: number) => ((v % period) + period) % period;
  const second = k.pattern === 'hoops' ? mod(y) < on
    : k.pattern === 'stripes' ? mod(x + (k.wide ? 1 : 0)) < on
    : k.pattern === 'band' ? Math.abs(y + 1) <= (k.wide ? 2 : 1)
    : k.pattern === 'sash' ? Math.abs(x - y) <= (k.wide ? 2 : 1)
    : k.pattern === 'halves' ? x >= 0
    : k.pattern === 'quarters' ? x >= 0 !== y >= -1 : false;
  return second ? k.second : k.jersey;
}

const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Kaksiosaisen raajan nivel (polvi/kyynärpää), taipuu suuntaan hint. */
function joint(a: V, b: V, len: number, hint: V): V {
  const m = lerp(a, b, 0.5);
  const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const k = Math.sqrt(Math.max(0, len * len - (d * d) / 4)), hl = Math.hypot(...hint);
  return [m[0] + (hint[0] / hl) * k, m[1] + (hint[1] / hl) * k, m[2] + (hint[2] / hl) * k];
}

export function playerSprite(s: SpriteSpec): Canvas {
  const key = `${s.team}|${s.hand}|${s.number}|${s.pose}|${s.dir}|${s.frame}|${s.arm ?? 'carry'}|${s.keeper ? 'k' : ''}${s.medal ? 'm' : ''}${s.pose === 'goalie' ? (s.save ? `${s.save.style}${s.save.side}${saveStage(s.save.t)}` : s.stance ?? 'ready') : ''}`;
  let c = cache.get(key);
  if (!c) cache.set(key, (c = render(s)));
  return c;
}

function render(spec: SpriteSpec): Canvas {
  const { pose, hand, frame, number } = spec;
  const arm = spec.arm ?? 'carry';
  const kit = KIT[spec.team];
  const look = spec.team === 'home' || spec.team === 'away' ? faces[spec.team].get(number) ?? 0 : (number % 2) * HAIRS.length + (number % 4);
  const skin = SKINS[skinOf(look)], hair = kit.hair ?? HAIRS[hairOf(look)];
  const buf = new Buf(W, H), zbuf = new Float32Array(W * H).fill(-1e9);
  const ang = (spec.dir / DIRS) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
  const { scale: S, ground: G, up: U } = SPRITE;

  // Kaatunut: koko hahmo kallistetaan eteenpäin. frame 0 = maassa, 1 = nousemassa.
  const flat = pose === 'back', floor = pose === 'bum', pitch = flat ? -1.38 : pose === 'down' ? (frame === 0 ? 1.42 : 0.75) : 0, cp = Math.cos(pitch), sp = Math.sin(pitch);
  const project = ([f, s, z]: V): V => {
    if (pitch) { const f0 = f; f = f0 * cp + z * sp - 0.75 * sp; z = Math.max(0.05, z * cp - f0 * sp * (flat ? 0.9 : 0.35) + 0.1); }
    const x = ca * f - sa * s, y = sa * f + ca * s;
    return [ANCHOR.x + x * S, ANCHOR.y + (y * G - z * U) * S, (y * U + z * G) * S];
  };
  const limb = (a: V, b: V, r0: number, r1: number, color: number | ((x: number, y: number) => number)) => {
    const p = project(a), q = project(b), R = Math.max(r0, r1) * S;
    r0 *= S; r1 *= S;
    const dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy || 1e-6;
    for (let y = Math.floor(Math.min(p[1], q[1]) - R); y <= Math.max(p[1], q[1]) + R; y++)
      for (let x = Math.floor(Math.min(p[0], q[0]) - R); x <= Math.max(p[0], q[0]) + R; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const t = Math.min(1, Math.max(0, ((x - p[0]) * dx + (y - p[1]) * dy) / l2));
        const r = r0 + (r1 - r0) * t;
        const ex = x - p[0] - dx * t, ey = y - p[1] - dy * t, e2 = ex * ex + ey * ey;
        if (e2 > r * r) continue;
        const ez = Math.sqrt(r * r - e2), z = p[2] + (q[2] - p[2]) * t + ez;
        if (z <= zbuf[y * W + x]) continue;
        zbuf[y * W + x] = z;
        const light = (-ex * 0.45 - ey * 0.65 + ez * 0.6) / Math.max(r, 0.8);
        buf.set(x, y, shade(typeof color === 'number' ? color : color(x, y), light > 0.72 ? 1.16 : light > 0.12 ? 1 : 0.72));
      }
  };

  const keeper = pose === 'goalie', gear = keeper || !!spec.keeper, sit = pose === 'sit', moving = pose === 'run' || pose === 'sprint' || pose === 'tackle';
  const ph = (frame / RUN_FRAMES) * Math.PI * 2;
  const body = keeper ? (spec.save ? saveBody(spec.save, saveStage(spec.save.t)) : stanceBody(spec.stance ?? 'ready', frame)) : null, throwing = arm === 'ball' || arm === 'back' || arm === 'under' || arm === 'high' || arm === 'top' || arm === 'down' ? arm : null;
  const breathe = pose === 'idle' ? (frame % 2) * 0.025 : 0;
  const kneel = pose === 'kneel';
  const lean = body ? body.lean + (throwing === 'under' ? 0.1 : 0) : throwing ? { ball: 0.08, back: 0.3, under: 0.36, high: -0.12, top: 0.06, down: 0.4 }[throwing] : arm === 'slump' ? 0.3 : kit.gown || kit.long && spec.team === 'gent' ? 0.04 : kneel ? 0.16 : pose === 'tackle' ? 0.46 : pose === 'down' ? 0.05 : flat ? 0.02 : floor ? -0.1 + (frame % 2) * 0.05 : pose === 'sprint' ? 0.27 : pose === 'run' ? 0.17 : sit ? 0.08 : 0.13;
  const jersey = gear ? kit.keeper : kit.jersey, sleeve = gear ? kit.keeper : kit.sleeves;

  // Lantio, rinta, pää
  const hipZ = body ? body.hip[2] : sit ? 0.45 : floor ? 0.14 : kneel ? 0.5 : moving ? 0.8 + 0.05 * Math.abs(Math.sin(ph)) : 0.78 - breathe;
  const twist = moving ? Math.cos(ph) * 0.07 : 0;
  const hs = body?.hip[1] ?? 0, cs = body?.chest ?? 0, drop = body?.drop ?? 0;
  const chest: V = [lean, cs, hipZ + 0.45 - Math.abs(cs) * 0.25 - drop * 0.5], head: V = [lean * 1.35 + 0.03, body?.head ?? 0, hipZ + 0.84 - Math.abs(body?.head ?? 0) * 0.25 - drop];
  limb([0, hs, hipZ + 0.05], [lean * 0.4, hs + (cs - hs) * 0.4, hipZ + 0.2], 0.19, 0.2, gear ? jersey : kit.shorts);
  const mid = project([lean * 0.8, 0, hipZ + 0.36]), mx = Math.round(mid[0]), my = Math.round(mid[1]);
  const shirt = gear || kit.pattern === 'plain' ? jersey : (x: number, y: number) => fabric(kit, x - mx, y - my);
  limb([lean * 0.35, hs + (cs - hs) * 0.35, hipZ + 0.2], chest, 0.19, 0.2, shirt);
  limb([chest[0] + twist, chest[1] - 0.13, chest[2] + 0.02], [chest[0] - twist, chest[1] + 0.13, chest[2] + 0.02], 0.155, 0.155, shirt);
  limb([lean, chest[1], chest[2] + 0.07], head, 0.08, 0.08, skin);
  limb(head, head, 0.175, 0.175, gear ? 0xe9edf5 : skin);
  if (gear) {
    const m: V = [head[0] + 0.06, head[1], head[2] - 0.03];
    limb(m, m, 0.15, 0.15, 0x3a4052);
    for (const z of [-0.07, 0.02]) limb([head[0] + 0.19, head[1] - 0.09, head[2] + z], [head[0] + 0.19, head[1] + 0.09, head[2] + z], 0.022, 0.022, 0xd5dbe8);
  } else {
    limb([head[0] - 0.05, 0, head[2] + 0.055], [head[0] - 0.06, 0, head[2] + 0.02], 0.17, 0.165, kit.cap ?? hair);
    if (kit.cap) limb([head[0] + 0.1, -0.06, head[2] + 0.07], [head[0] + 0.2, 0.06, head[2] + 0.05], 0.06, 0.05, kit.cap);
    for (const s of [-0.075, 0.075]) limb([head[0] + 0.165, s, head[2] - 0.01], [head[0] + 0.165, s, head[2] - 0.03], 0.022, 0.022, 0x1c1c2c);
  }

  if (kit.gown) {
    // Pitkät hiukset selässä ja lattiaan ulottuva mekko
    limb([head[0] - 0.1, 0, head[2] + 0.04], [head[0] - 0.19, 0, hipZ + 0.4], 0.15, 0.11, hair);
    for (const s of [-1, 1]) limb([head[0] - 0.02, s * 0.13, head[2] + 0.03], [head[0] - 0.1, s * 0.15, hipZ + 0.52], 0.07, 0.06, hair);
    const sway = moving ? Math.sin(ph) * 0.06 : 0;
    limb([0, 0, hipZ + 0.1], [-0.03, sway, 0.24], 0.18, 0.29, kit.shorts); limb([lean * 0.4, 0, hipZ + 0.12], [lean * 0.4, 0, hipZ + 0.17], 0.18, 0.17, 0xf0c54a);
  }
  if (spec.team === 'gent') { // valkoinen paidanrinta ja solmio
    limb([lean + 0.15, 0, hipZ + 0.52], [lean + 0.13, 0, hipZ + 0.26], 0.075, 0.03, 0xf5f7fc); limb([lean + 0.22, 0, hipZ + 0.5], [lean + 0.18, 0, hipZ + 0.28], 0.025, 0.03, 0xb01c2c);
  }
  if (spec.medal && !floor && !flat) {
    // Mitali nauhassa rinnalla
    for (const s of [-1, 1]) limb([chest[0] + 0.1, chest[1] + s * 0.12, chest[2] + 0.12], [chest[0] + 0.21, chest[1], chest[2] - 0.13], 0.028, 0.028, 0x2f6fe0);
    limb([chest[0] + 0.2, chest[1], chest[2] - 0.18], [chest[0] + 0.22, chest[1], chest[2] - 0.18], 0.075, 0.075, 0xffcf3a);
  }

  // Jalat
  for (const side of [-1, 1]) {
    const hip: V = [0, side * 0.1, hipZ];
    if (body) {
      const [knee, foot, toe] = body.legs[side as 1 | -1];
      limb([0, hs + side * 0.1, hipZ], knee, 0.15, 0.13, 0x30364a); limb(knee, foot, 0.12, 0.09, 0x30364a); limb(foot, toe, 0.08, 0.07, 0xf5f5f5);
      continue;
    }
    if (kneel) {
      // Toinen polvi maassa, toinen jalka edessä
      const down = side === hand, knee: V = down ? [0.04, side * 0.2, 0.1] : [0.4, side * 0.2, 0.46], foot: V = down ? [-0.4, side * 0.22, 0.09] : [0.4, side * 0.22, 0.07];
      limb(hip, lerp(hip, knee, 0.75), 0.13, 0.125, gear ? 0x30364a : kit.shorts);
      limb(lerp(hip, knee, 0.75), knee, gear ? 0.125 : 0.09, gear ? 0.12 : 0.09, gear ? 0x30364a : skin);
      limb(knee, foot, gear ? 0.12 : 0.09, gear ? 0.09 : 0.07, gear ? 0x30364a : kit.socks);
      limb(foot, [foot[0] + (down ? -0.1 : 0.14), foot[1], 0.06], 0.07, 0.06, gear ? 0xf5f5f5 : 0x2a2e3c);
      continue;
    }
    if (kit.gown) { limb([0.05 + (moving ? Math.cos(ph + (side > 0 ? 0 : Math.PI)) * 0.16 : 0), side * 0.09, 0.06], [0.2 + (moving ? Math.cos(ph + (side > 0 ? 0 : Math.PI)) * 0.16 : 0), side * 0.09, 0.05], 0.06, 0.05, 0x8f0f1c); continue; }
    if (spec.team === 'staff') continue; // jalat ovat pöydän alla
    if (floor || flat) {
      // Istuallaan jalat levällään tai selällään toinen polvi koukussa
      const bent = flat && side === hand, knee: V = floor ? [0.42, side * 0.24, 0.3] : bent ? [0.4, side * 0.14, 0.62] : [0.02, side * 0.17, 0.42], foot: V = floor ? [0.82, side * 0.36, 0.09] : bent ? [0.2, side * 0.16, 0.24] : [0.03, side * 0.26, 0.07];
      limb(hip, lerp(hip, knee, 0.75), 0.13, 0.125, kit.shorts);
      limb(lerp(hip, knee, 0.75), knee, 0.09, 0.08, skin);
      limb(lerp(knee, foot, 0.2), foot, 0.085, 0.07, kit.socks);
      limb(foot, floor ? [foot[0] + 0.03, foot[1], 0.2] : [foot[0] + 0.14, foot[1], foot[2]], 0.07, 0.06, 0x2a2e3c);
      continue;
    }
    const p = ph + (side > 0 ? 0 : Math.PI), reach = pose === 'sprint' ? 0.5 : 0.4;
    const foot: V = sit ? [0.42, side * 0.13, 0.07]
      : moving ? [Math.cos(p) * reach - 0.04, side * 0.09, 0.08 + Math.max(0, -Math.sin(p)) * 0.3]
      : [side * hand * (arm === 'carry' ? -0.12 : -0.28), side * 0.21, 0.07];
    const knee: V = sit ? [0.42, side * 0.13, 0.47] : joint(hip, foot, 0.42, [1, side * 0.15, 0.1]);
    limb(hip, lerp(hip, knee, 0.75), 0.13, 0.125, gear ? 0x30364a : kit.shorts);
    limb(lerp(hip, knee, 0.75), knee, gear ? 0.125 : 0.09, gear ? 0.12 : 0.08, gear ? 0x30364a : kit.long ? kit.shorts : skin);
    limb(lerp(knee, foot, 0.2), foot, gear ? 0.12 : 0.085, gear ? 0.09 : 0.07, gear ? 0x30364a : kit.socks);
    limb([foot[0] - 0.04, foot[1], foot[2] - 0.01], [foot[0] + 0.13, foot[1], foot[2] - 0.02], 0.07, 0.06, gear ? 0xf5f5f5 : 0x2a2e3c);
  }

  // Kädet ja maila
  const hands: Record<string, V> = {};
  if (body) { hands[1] = body.hands[1]; hands[-1] = body.hands[-1]; if (throwing && !spec.save) { hands[1] = gloveAt(throwing, 0); hands[-1] = throwing === 'ball' ? [0.34, -0.3, 0.6] : [0.34, -0.42, 0.44]; } }
  else if (sit && arm === 'rage') for (const s of [-1, 1]) hands[s] = [0.34, s * 0.4, hipZ + (s > 0 === (frame % 2 > 0) ? 1.05 : 0.5)];
  else if (sit) for (const s of [-1, 1]) hands[s] = spec.team === 'staff' ? [0.44, s * 0.17, 0.72] : [0.36, s * 0.13, 0.57]; // toimitsijan kädet ovat pöydällä
  else if (floor) {
    // Kädet lattialla tukena, maila vieressä
    limb([0.05, 0.55 * hand, 0.05], [0.95, 0.68 * hand, 0.05], 0.034, 0.034, kit.stick);
    limb([0.95, 0.68 * hand, 0.05], [1.2, 0.58 * hand, 0.06], 0.055, 0.05, kit.blade);
    for (const s of [-1, 1]) hands[s] = arm === 'slump' ? [0.42, s * 0.22, 0.36] : [-0.24, s * 0.4, 0.08];
  } else if (arm === 'lift') {
    for (const s of [-1, 1]) hands[s] = [0.06, s * 0.17, hipZ + 1.18];
  } else if (arm === 'slump') {
    for (const s of [-1, 1]) hands[s] = [0.2, s * 0.24, hipZ - 0.02];
  } else if (arm === 'whistle' || arm === 'point') {
    // Pilli suussa vasen käsi sen vieressä, oikea ylhäällä tai osoittamassa
    limb([head[0] + 0.16, 0, head[2] - 0.08], [head[0] + 0.24, 0, head[2] - 0.08], 0.03, 0.035, 0xffd94a);
    hands[-1] = arm === 'whistle' ? [head[0] + 0.24, -0.05, head[2] - 0.12] : [0.05, -0.3, hipZ + 0.12]; hands[1] = arm === 'whistle' ? [0.08, 0.26, hipZ + 1.14] : [0.68, 0.12, hipZ + 0.52];
  } else if (arm === 'give') {
    for (const s of [-1, 1]) hands[s] = [0.56, s * 0.13, hipZ + 0.6 + (frame % 2) * 0.03];
    limb([0.58, -0.12, hipZ + 0.58], [0.6, 0, hipZ + 0.38], 0.028, 0.028, 0x2f6fe0); limb([0.58, 0.12, hipZ + 0.58], [0.6, 0, hipZ + 0.38], 0.028, 0.028, 0x2f6fe0); limb([0.6, 0, hipZ + 0.33], [0.62, 0, hipZ + 0.33], 0.07, 0.07, 0xffcf3a);
  } else if (arm === 'bring') {
    for (const s of [-1, 1]) hands[s] = [0.4, s * 0.15, hipZ + 0.3];
  } else if (arm === 'clap') {
    for (const s of [-1, 1]) hands[s] = [0.36, s * (frame % 2 ? 0.05 : 0.2), hipZ + 0.46];
  } else if (arm === 'mop') {
    // Moppi pyyhkii puolelta toiselle askelten tahdissa
    const side = Math.sin(ph) * 0.35, top: V = [0.2, 0.08, hipZ + 0.5], end: V = [0.95, side, 0.08];
    limb(top, end, 0.032, 0.032, kit.stick);
    limb([0.95, side - 0.24, 0.06], [0.95, side + 0.24, 0.06], 0.085, 0.085, kit.blade);
    hands[-1] = lerp(top, end, 0.12); hands[1] = lerp(top, end, 0.42);
  }
  else if (arm === 'hang' || arm === 'up') {
    for (const s of [-1, 1]) hands[s] = arm === 'up' && s === 1 ? [0.1, 0.34, hipZ + 1.12] : [moving ? -s * Math.cos(ph) * 0.3 + 0.1 : 0.08, s * 0.32, hipZ + 0.02];
  } else if (arm === 'shake') {
    const pump = Math.sin(ph * 2) * 0.05;
    if (!gear) { limb([0.05, -0.36, hipZ + 0.3], [0.7, -0.44, 0.08], 0.034, 0.034, kit.stick); limb([0.7, -0.44, 0.06], [0.95, -0.4, 0.06], 0.055, 0.05, kit.blade); }
    hands[-1] = [0.12, -0.37, hipZ + 0.14]; hands[1] = [0.22, 0.62, hipZ + 0.32 + pump];
  } else if (gear && throwing) {
    // Avaus: pallo oikeassa kädessä, vasen osoittaa heiton suuntaan tai on tukena edessä
    hands[1] = gloveAt(throwing, kneel ? 0.5 : 1);
    hands[-1] = throwing === 'high' ? [0.5, -0.2, hipZ + 0.72] : throwing === 'top' ? [0.3, -0.34, hipZ + 0.3] : throwing === 'ball' ? [0.34, -0.2, hipZ + 0.2] : [-0.1, -0.42, hipZ + 0.16];
  } else if (gear) {
    // Maalivahdilla ei ole mailaa
    for (const s of [-1, 1]) hands[s] = arm === 'cheer' ? [0.1, s * 0.36, hipZ + 1.1 + (frame % 2) * 0.05] : [moving ? -s * Math.cos(ph) * 0.3 + 0.12 : 0.1, s * 0.34, hipZ + 0.02];
  } else {
    const sway = moving ? Math.sin(ph) * 0.05 : 0;
    let butt: V = [0.2 + lean * 0.6, -0.14 * hand, hipZ + 0.24];
    let heel: V = [CARRY.fwd - 0.2, (CARRY.side + 0.06) * hand + sway, 0.05];
    let toe: V = [CARRY.fwd + 0.08, (CARRY.side - 0.02) * hand + sway, 0.06];
    const h = hand;
    if (arm === 'load1') { butt = [0.3, -0.1 * h, 1.02]; heel = [0.25, 0.75 * h, 0.3]; toe = [0.45, 0.85 * h, 0.3]; }
    if (arm === 'load2') { butt = [0.32, 0, 1.05]; heel = [-0.35, 0.78 * h, 0.85]; toe = [-0.3, 0.95 * h, 1.02]; }
    if (arm === 'load3') { butt = [0.32, 0.05 * h, 1.1]; heel = [-0.45, 0.5 * h, 1.55]; toe = [-0.42, 0.42 * h, 1.78]; }
    if (arm in DEKE_BLADE) {
      const at = DEKE_BLADE[arm as DekeArm];
      heel = [at.fwd - 0.2, (at.side + 0.06) * h, 0.05]; toe = [at.fwd + 0.06, (at.side - 0.05) * h, 0.06];
      if (at.side < 0) butt = [0.25, 0.1 * h, hipZ + 0.26];
    }
    if (arm === 'cheer') { const up = hipZ + (frame % 2) * 0.05; butt = [0.1, 0.3 * h, up + 0.85]; heel = [0.12, 0.62 * h, up + 1.22]; toe = [0.14, 0.86 * h, up + 1.28]; }
    if (arm === 'poke') { butt = [0.45, 0, hipZ + 0.1]; heel = [1.2, 0.12 * h, 0.05]; toe = [1.46, 0.04 * h, 0.06]; }
    if (pose === 'down' || flat) { butt = [0.35, 0.3 * h, 1.15]; heel = [0.4, 0.62 * h, 1.95]; toe = [0.4, 0.8 * h, 2.1]; }
    if (arm === 'guitar') { butt = [0.3, -0.42 * h, hipZ + 0.14]; heel = [0.26, 0.5 * h, hipZ + 0.62]; toe = [0.26, 0.74 * h, hipZ + 0.7]; }
    if (arm === 'press') { heel = [0.45, 0.55 * h, 0.05]; toe = [0.72, 0.5 * h, 0.06]; }
    if (arm === 'pass') { heel = [1.0, 0.02 * h, 0.2]; toe = [1.22, -0.12 * h, 0.26]; }
    if (arm === 'wrist') { heel = [1.05, -0.2 * h, 0.55]; toe = [1.2, -0.4 * h, 0.68]; }
    if (arm === 'slap') { butt = [0.35, 0.05 * h, 1.0]; heel = [0.85, -0.65 * h, 1.3]; toe = [0.85, -0.86 * h, 1.45]; }
    limb(butt, lerp(butt, heel, 0.4), 0.036, 0.036, 0x1b1e28);
    limb(lerp(butt, heel, 0.4), heel, 0.034, 0.034, kit.stick);
    limb(heel, toe, 0.055, 0.05, kit.blade);
    hands[-hand] = lerp(butt, heel, 0.06); // ylempi käsi
    hands[hand] = lerp(butt, heel, 0.42);  // alempi käsi = kätisyys
    if (arm === 'guitar') { hands[-hand] = lerp(butt, heel, 0.3); hands[-hand][2] += frame % 2 ? 0.1 : -0.08; hands[hand] = lerp(butt, heel, 0.78); }
    if (arm === 'cheer') { hands[hand] = lerp(butt, heel, 0.25); hands[-hand] = [0.12, -0.36 * hand, hipZ + 1.1]; }
  }
  for (const s of [-1, 1]) {
    const shoulder: V = [chest[0] - twist * s, chest[1] + s * 0.24, chest[2] + 0.03], h = hands[s];
    const elbow = joint(shoulder, h, 0.32, [-0.5, s * 0.8, -0.4]);
    limb(shoulder, elbow, kit.gown ? 0.07 : 0.1, kit.gown ? 0.065 : 0.09, kit.gown ? skin : sleeve);
    limb(elbow, lerp(elbow, h, gear ? 0.85 : 0.25), 0.085, 0.075, gear ? jersey : kit.gown ? skin : kit.trim);
    limb(lerp(elbow, h, 0.25), h, 0.06, 0.065, gear ? jersey : spec.team === 'gent' ? sleeve : skin);
    limb(h, h, gear ? 0.09 : 0.07, gear ? 0.09 : 0.07, gear ? 0xf5f5f5 : skin);
  }

  // Selkänumero, kun selkä on katsojaan päin
  if ((spec.team === 'home' || spec.team === 'away') && !sit && pose !== 'down' && !flat && !floor && sa < -0.6) {
    const p = project([lean - 0.2, cs, hipZ + 0.42]), t = String(number), tx = Math.round(p[0] - (t.length * 4 - 1) / 2), ty = Math.round(p[1] - 2);
    // Kuviollisessa paidassa numero on yksivärisellä pohjalla
    if (!gear && kit.pattern !== 'plain') buf.rect(tx - 1, ty - 1, t.length * 4 + 1, 7, kit.jersey);
    if (!body || Math.abs(cs) < 0.3) buf.text(t, tx, ty, gear ? 0x1c2030 : kit.digit);
  }

  // Tumma ääriviiva
  const edge: [number, number][] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (!buf.filled(x, y) && (buf.filled(x + 1, y) || buf.filled(x - 1, y) || buf.filled(x, y + 1) || buf.filled(x, y - 1))) edge.push([x, y]);
  for (const [x, y] of edge) buf.set(x, y, OUTLINE);
  return buf.toCanvas();
}
