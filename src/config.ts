// Mitat metreinä. Kenttä on pystyssä: x = leveys, y = pituus, origo keskipisteessä.
export const RINK = { halfW: 10, halfL: 20, corner: 3 };
export const GOAL = { line: 16.5, halfW: 1.1, depth: 0.9, height: 1.25 };

// Maailman metri -> pikseli. Pituussuunta on litistetty hieman (viisto kuvakulma).
export const PX = 16;
export const PY = 13.6;

// Hahmot piirretään isompina kuin kenttä (retrotyyli).
export const SPRITE = { scale: 24, ground: 0.6, up: 0.8 };

// Pallon paikka lavassa hahmon mitoissa: eteen / kätisyyden puolelle.
export const CARRY = { fwd: 1.0, side: 0.34 };

/** Lavan paikka harhautusten vaiheissa (kätisyyden puoli = +). */
export const DEKE_BLADE = {
  toe1: { fwd: 0.95, side: 0.6 }, toe2: { fwd: 0.6, side: 0.12 }, toe3: { fwd: 0.85, side: -0.38 },
  tip: { fwd: 1.4, side: 0.12 }, // kärkiveivi: pallo lavan kärjessä kauempana
};
export type DekeArm = keyof typeof DEKE_BLADE;

export const VIEW_H = 270; // tavoitekorkeus pikseleinä

export type Theme = { name: string; color: number };
export const FLOORS: Theme[] = [
  { name: 'Sininen', color: 0x2467b8 },
  { name: 'Vihreä', color: 0x2c8a57 },
  { name: 'Harmaa', color: 0x66707f },
  { name: 'Oranssi', color: 0xc9682c },
  { name: 'Violetti', color: 0x6446a8 },
];
export const BOARDS: Theme[] = [
  { name: 'Valkoinen', color: 0xf2f4f7 },
  { name: 'Keltainen', color: 0xf4c832 },
  { name: 'Punainen', color: 0xd13b3b },
  { name: 'Musta', color: 0x363b48 },
];

/** Etäisyys laidasta: negatiivinen kentän sisällä. */
export function rinkDistance(x: number, y: number): number {
  const qx = Math.abs(x) - (RINK.halfW - RINK.corner);
  const qy = Math.abs(y) - (RINK.halfL - RINK.corner);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - RINK.corner;
}

/** Laidan ulospäin osoittava normaali. */
export function rinkNormal(x: number, y: number): [number, number] {
  const qx = Math.abs(x) - (RINK.halfW - RINK.corner);
  const qy = Math.abs(y) - (RINK.halfL - RINK.corner);
  const sx = Math.sign(x) || 1, sy = Math.sign(y) || 1;
  if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); return [(sx * qx) / l, (sy * qy) / l]; }
  return qx > qy ? [sx, 0] : [0, sy];
}
