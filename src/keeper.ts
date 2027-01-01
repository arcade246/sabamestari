// Maalivahdin asennot hahmon mitoissa: eteen (f), oikealle (s), ylös (z). Samoista luvuista piirretään hahmo ja lasketaan, missä kädessä oleva pallo on.
export type V = [f: number, s: number, z: number];

/** Torjunnan tapa: hand = käsi alas, leg = potku sivulle, wide = heittäytyminen, glove = koppikäsi ylös, reach = kurotus ylös sivulle, drop = jalat kiinni, chest = syliin rinnalle. */
export type SaveStyle = 'hand' | 'leg' | 'wide' | 'glove' | 'reach' | 'drop' | 'chest';
/** side = torjunnan puoli (1 = oikea), 0 = keskeltä, jolloin liike on vain näkyvä eikä kasvata ulottuvuutta. */
export type Save = { side: 1 | -1 | 0; high: boolean; t: number; style: SaveStyle };
/** Perusasento: ready = valmiina, rest = pallo kaukana, low = pallo lähellä, right ja left = etutolpalla, step = siirtyy sivulle. */
export type Stance = 'ready' | 'rest' | 'low' | 'right' | 'left' | 'step';
/** Pallon käsi avauksessa: ball = pallo kädessä, back = vauhti alakautta, under = saatto alakautta, high, top ja down = heitto yläkautta. */
export type ThrowArm = 'ball' | 'back' | 'under' | 'high' | 'top' | 'down';
export const SAVING = { time: 0.55, start: 0.05, end: 0.42 };

/** Heittokäsi (oikea) polvillaan ja seisten. */
const GLOVE: Record<ThrowArm, [V, V]> = {
  ball: [[0.28, 0.52, 1.04], [0.28, 0.46, 1.36]],
  back: [[-0.22, 0.5, 0.36], [-0.44, 0.38, 0.66]],
  under: [[0.58, 0.36, 0.2], [0.58, 0.26, 0.5]],
  high: [[-0.3, 0.36, 1.1], [-0.36, 0.34, 1.5]],
  top: [[0.06, 0.34, 1.4], [0.06, 0.32, 1.9]],
  down: [[0.56, 0.1, 0.5], [0.6, 0.06, 0.84]],
};
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Heittokäden paikka, up = 0 polvillaan ja 1 seisten. */
export const gloveAt = (arm: ThrowArm, up: number): V => mix(GLOVE[arm][0], GLOVE[arm][1], up);

export type Body = { hip: V; lean: number; chest: number; head: number; drop: number; legs: Record<1 | -1, [knee: V, foot: V, toe: V]>; hands: Record<1 | -1, V> }; // chest ja head = kallistus sivulle, drop = pää alempana
const leg = (s: number, wide = 0.25): [V, V, V] => [[0.16, s * wide, 0.12], [-0.3, s * (wide + 0.11), 0.09], [-0.42, s * (wide + 0.15), 0.07]];
const base = (hip: number, lean: number, hands: V, wide = 0.25): Body => ({ hip: [0, 0, hip], lean, chest: 0, head: 0, drop: 0, legs: { 1: leg(1, wide), [-1]: leg(-1, wide) } as Body['legs'], hands: { 1: hands, [-1]: [hands[0], -hands[1], hands[2]] } as Body['hands'] });

/** frame: paikallaan 0-1 hengitys, step-asennossa 0-3 askelen vaihe. */
export function stanceBody(stance: Stance, frame: number): Body {
  const air = (frame % 2) * 0.025;
  if (stance === 'rest') return base(0.58 - air, 0.08, [0.27, 0.25, 0.5 - air]);
  if (stance === 'low') return base(0.42 - air, 0.22, [0.32, 0.6, 0.4 + air], 0.32);
  if (stance === 'step') {
    // Polvet siirtyvät vuorotellen: toinen työntää ja toinen ottaa vastaan
    const k = [1, 0, -1, 0][frame % 4], b = base(0.47 + (frame % 2) * 0.05, 0.15, [0.3, 0.5, 0.58], 0.27 + (k ? 0.06 : -0.06));
    for (const s of [1, -1] as const) { if (s === k) { b.legs[s][0][2] += 0.12; b.legs[s][1][2] += 0.05; } b.hands[s][2] += s * k * 0.06; }
    b.chest = k * 0.05; b.head = k * 0.07; return b;
  }
  if (stance === 'right' || stance === 'left') {
    // Etutolpalla: tolpan puoleinen jalka pystyssä ja käsi sen vieressä
    const s = stance === 'right' ? 1 : -1, b = base(0.54 - air, 0.1, [0.34, 0.3, 0.6]);
    b.legs[s] = [[0.3, s * 0.24, 0.44], [0.16, s * 0.3, 0.1], [0.3, s * 0.32, 0.08]]; b.hands[s] = [0.2, s * 0.5, 0.4]; b.chest = s * 0.06; b.head = s * 0.08; return b;
  }
  return base(0.46 - air, 0.13, [0.3, 0.46, 0.62 + air]);
}
function saveShape({ side, style }: Save): Body {
  const s = (side || 1) as 1 | -1, o = -s as 1 | -1, b = base(0.46, 0.13, [0.3, 0.36, 0.62]);
  if (style === 'drop') { const d = base(0.38, 0.3, [0.38, 0.2, 0.26], 0.13); for (const k of [1, -1] as const) { d.legs[k][1] = [-0.16, k * 0.5, 0.08]; d.legs[k][2] = [-0.2, k * 0.62, 0.07]; } return d; }
  if (style === 'chest') return base(0.52, 0.02, [0.34, 0.1, 0.78]);
  if (style === 'hand') { b.lean = 0.26; b.chest = s * 0.12; b.head = s * 0.2; b.hands[s] = [0.36, s * 0.56, 0.18]; b.legs[s] = leg(s, 0.36); return b; }
  if (style === 'glove') {
    b.hip[2] = 0.56; b.chest = s * 0.14; b.head = s * 0.2; b.hands[s] = [0.24, s * 0.66, 1.2]; b.hands[o] = [0.28, o * 0.44, 0.5];
    b.legs[s] = [[0.18, s * 0.42, 0.32], [0.06, s * 0.6, 0.09], [0.16, s * 0.68, 0.08]]; return b;
  }
  if (style === 'reach') {
    b.hip = [0, s * 0.12, 0.5]; b.chest = s * 0.34; b.head = s * 0.5; b.drop = 0.08; b.hands[s] = [0.2, s * 0.98, 1.06]; b.hands[o] = [0.2, o * 0.3, 0.8];
    b.legs[s] = [[0.12, s * 0.5, 0.22], [0.1, s * 0.84, 0.1], [0.16, s * 0.94, 0.09]]; return b;
  }
  if (style === 'wide') {
    b.hip = [0, s * 0.14, 0.26]; b.lean = 0.1; b.chest = s * 0.46; b.head = s * 0.74; b.drop = 0.3; b.hands[s] = [0.26, s * 1.1, 0.16]; b.hands[o] = [0.34, s * 0.5, 0.3];
    b.legs[s] = [[0.2, s * 0.5, 0.16], [0.08, s * 0.86, 0.09], [0.12, s * 0.97, 0.09]]; b.legs[o] = [[0.02, o * 0.34, 0.14], [-0.22, o * 0.66, 0.1], [-0.28, o * 0.78, 0.09]]; return b;
  }
  b.chest = s * 0.2; b.head = s * 0.34; b.drop = 0.05; b.hands[s] = [0.25, s * 0.82, 0.3];
  b.legs[s] = [[0.12, s * 0.42, 0.2], [0.12, s * 0.86, 0.09], [0.18, s * 0.96, 0.09]]; return b;
}
/** Torjunta kolmessa vaiheessa: lähtö, täysi ojennus ja paluu. */
export function saveBody(save: Save, stage: number): Body {
  const to = saveShape(save);
  if (stage === 1) return to;
  const from = stanceBody('ready', 0), t = stage === 0 ? 0.55 : 0.45, n = (a: number, b: number) => a + (b - a) * t;
  const limb = (s: 1 | -1) => from.legs[s].map((v, i) => mix(v, to.legs[s][i], t)) as [V, V, V];
  return { hip: mix(from.hip, to.hip, t), lean: n(from.lean, to.lean), chest: n(from.chest, to.chest), head: n(from.head, to.head), drop: n(from.drop, to.drop), legs: { 1: limb(1), [-1]: limb(-1) } as Body['legs'], hands: { 1: mix(from.hands[1], to.hands[1], t), [-1]: mix(from.hands[-1], to.hands[-1], t) } as Body['hands'] };
}
export const saveStage = (t: number) => (t < SAVING.start ? 0 : t < SAVING.end ? 1 : 2);
