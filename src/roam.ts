// Vapaa harjoitus: 1-3 omaa pelaajaa ja maalivahti molemmissa päissä. Hyökkäyssuunta vaihtuu harjoituksen aikana.
import { GOAL } from './config.ts';
import { goTo, type Command } from './ai.ts';
import { around } from './plans.ts';
import { DT, random, type Player, type World } from './sim.ts';

type Spot = { x: number; y: number };
/** jobs[pelaaja] = lähellä syötettävissä vai kaukana, side = lähemmän pelaajan puoli pallollisesta, had = viimeisin pallollinen.
 * down = hyökätään alas, at = suunnan alkuhetki, live = peliaika tähän suuntaan ja flip = vaihto näin monen sekunnin jälkeen, 0 = vain maalista ja torjunnasta. */
export type RoamState = { men: number; jobs: Record<number, 'near' | 'far'>; side: 1 | -1; far: Spot; had: number; until: number; down: boolean; at: number; live: number; flip: number };

export const ROAM = {
  slots: [1, 0, 2],                 // sentteri ja laiturit
  flips: [5, 10, 15, 0], close: 8, finish: 3, // suunnanvaihdon valinnat (s). Näin lähellä maalia (m) vaihto odottaa enintään näin kauan (s)
  goal: 1.6, hold: 0.9,             // maalin jälkeen peli jatkuu nopeasti: tauko ja maalivahdin pito (s)
  near: { x: 4.6, y: 1.8 },         // lähempi pelaaja: sivulla ja hieman edellä (m)
  far: [9, 13], deep: 7,            // kauempi: näin paljon edellä. Kun pallo on tätä lähempänä päätyä, hän menee takatolpalle tai nousee ylös
  every: [3, 5],                    // paikat vaihtuvat viimeistään näin usein (s)
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const sign = (v: number): 1 | -1 => (v < 0 ? -1 : 1);

/** Kentälle vain valitut pelaajat. Molemmat maalivahdit ovat vastustajia, joten kumpikin torjuu omien vedot. */
export function startRoam(w: World, men: number, flip = 0) {
  const on = ROAM.slots.slice(0, men);
  w.players.forEach((p, i) => {
    if (p.role === 'G') { if (i === 5) Object.assign(p, { team: 'away', turned: true, number: w.players[11].number, skill: w.players[11].skill }); return; }
    const k = on.indexOf(i);
    Object.assign(p, k < 0 ? { out: true, x: 40, y: 0 } : { x: [0, -5, 5][k], y: k ? -2 : 1, energy: 1 });
  });
  w.roam = { men, jobs: {}, side: 1, far: { x: 0, y: 0 }, had: -1, until: 0, down: false, at: w.time, live: 0, flip };
  w.draw = null; w.controlled = on[0]; w.ball.owner = on[0]; w.touched.home = on[0];
}

/** Uusi hyökkäyssuunta kaikille. Vapaat pelaajat saavat heti uudet paikat. */
export function turnRoam(w: World, down: boolean) {
  const s = w.roam!;
  for (const p of w.players) if (p.role !== 'G') p.turned = down;
  s.down = down; s.at = w.time; s.live = 0; s.until = 0;
}
/** Suunta vaihtuu maalista, maalivahdin saadessa pallon ja asetuksen mukaan myös ajan kuluttua. Vetoa ei keskeytetä. */
function face(w: World) {
  const s = w.roam!, b = w.ball, o = b.owner === null ? null : w.players[b.owner], d = s.down ? 1 : -1;
  if (w.goalTimer > 0 || o?.role === 'G') { const away = (o ?? b).y < 0; if (away !== s.down) turnRoam(w, away); return; } // pois siitä päästä, jossa pallo on
  s.live += DT;
  if (!s.flip || s.live < s.flip || !o || o.charge || o.hook || o.swing) return;
  if (s.live < s.flip + ROAM.finish && o.y * d > GOAL.line - ROAM.close) return; // maalin edessä ehtii vielä vetää
  turnRoam(w, !s.down);
}
const active = (w: World) => ROAM.slots.slice(0, w.roam!.men);

/** Joka askeleella: suunta, voimat ja vapaiden pelaajien uudet paikat. */
export function guideRoam(w: World) {
  const s = w.roam!, o = w.ball.owner;
  for (const i of active(w)) w.players[i].energy = 1; // harjoituksessa ei väsytä
  face(w);
  if (o === null || s.men < 2) return;
  if (o === s.had && w.time < s.until) return;
  const f = w.players[o], free = active(w).filter((i) => i !== o), passer = s.had, d = s.down ? 1 : -1;
  // Syöttäjä juoksee kauemmas ja toinen tulee lähelle. Muuten tehtävät vaihtuvat päikseen
  const far = o !== s.had && free.includes(passer) ? passer : free.find((i) => s.jobs[i] !== 'far') ?? free[0];
  s.jobs = Object.fromEntries(free.map((i) => [i, i === far ? 'far' : 'near']));
  s.side = Math.abs(f.x) > 3.5 ? sign(-f.x) : s.side === 1 ? -1 : 1;
  const across = random(w) < 0.7 ? -s.side : s.side, ahead = ROAM.far[0] + random(w) * (ROAM.far[1] - ROAM.far[0]);
  s.far = f.y * d < ROAM.deep ? { x: across * (2 + random(w) * 5), y: clamp(f.y + d * ahead, -14, 14) }
    : random(w) < 0.6 ? { x: -sign(f.x) * 2.6, y: d * (GOAL.line - 2) } : { x: -sign(f.x) * (2 + random(w) * 4), y: f.y - d * ROAM.far[0] };
  s.had = o; s.until = w.time + ROAM.every[0] + random(w) * (ROAM.every[1] - ROAM.every[0]);
}

/** Juoksu paikkaan, tarvittaessa maalin ympäri. */
function run(p: Player, x: number, y: number, sprint: number, stop: number, brake: number): Command {
  const to = around(p, { x, y }); return goTo(p, to.x, to.y, sprint, stop, brake);
}
/** Vapaan oman pelaajan liike. */
export function roamCommand(w: World, i: number): Command {
  const s = w.roam!, p = w.players[i], b = w.ball, rest: Command = { x: 0, y: 0, sprint: false };
  if (w.goalTimer > 0) { const k = ROAM.slots.indexOf(i), d = s.down ? 1 : -1; return run(p, [0, -4.5, 4.5][k], d * [-9, -8, -3][k], 5, 0.5, 1.6); } // maalin jälkeen maalivahdin syötettäviksi
  if (b.owner === null) {
    const at = w.passTarget === i && w.passPoint && Math.hypot(b.vx, b.vy) > 4 ? w.passPoint : { x: b.x + b.vx * 0.35, y: b.y + b.vy * 0.35 };
    const reach = (q: Player) => Math.hypot(q.x - at.x, q.y - at.y), mine = w.passTarget === null && b.kind !== 'shot' && active(w).every((n) => n === i || reach(w.players[n]) >= reach(p));
    if (w.passTarget === i || mine) return run(p, clamp(at.x, -9.4, 9.4), clamp(at.y, -19.3, 19.3), 3, 0.15, 0.6); // irtopallon hakee lähin
  }
  const job = s.jobs[i];
  if (!job) return rest;
  const f = b.owner === null ? b : w.players[b.owner], d = p.turned ? 1 : -1;
  if (job === 'far') return run(p, s.far.x, s.far.y, 5, 0.5, 1.6);
  // Laidassa ja päädyssä lähempi pelaaja jää kentän puolelle
  const x = f.x + s.side * ROAM.near.x, y = f.y * d > 11 ? d * 10.5 : f.y + d * ROAM.near.y;
  return run(p, Math.abs(x) > 8.8 ? f.x - s.side * ROAM.near.x : x, clamp(y, -15, 15), 5, 0.6, 1.8);
}
