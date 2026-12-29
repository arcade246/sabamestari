// Näkymän koko: kuinka monta pelin pikseliä ruudulle mahtuu ja kuinka isoina ne piirretään.
import { PX, PY, RINK, VIEW_H } from './config.ts';

/** Näkyvä osuus kentän pituudesta prosentteina, 0 = automaattinen. */
export const SHOWN = [0, 50, 65, 80, 100];
const LENGTH = RINK.halfL * 2 * PY, WIDTH = RINK.halfW * 2 * PX + 20, EDGE = 28; // EDGE = laidat näkyviin, kun koko kenttä näkyy

/** dw, dh = ruutu laitepikseleinä. scale = pelin pikselin koko, fine = piirtotarkkuus, jolla murtolukukin pysyy terävänä. */
export function viewSize(dw: number, dh: number, shown: number) {
  const fit = dw / WIDTH; // kentän on aina mahduttava leveyteen
  let scale = Math.max(1, Math.min(Math.round(dh / VIEW_H), Math.floor(fit)));
  if (shown) {
    scale = Math.max(0.5, Math.min(dh / (shown === 100 ? LENGTH + EDGE * 2 : (LENGTH * shown) / 100), fit));
    const whole = Math.round(scale);
    if (whole >= 1 && whole <= fit && Math.abs(scale - whole) < 0.05) scale = whole;
  }
  return { scale, fine: Math.min(4, Math.ceil(scale)) === scale ? 1 : Math.min(4, Math.ceil(scale)), vw: Math.ceil(dw / scale), vh: Math.ceil(dh / scale) };
}
/** Montako prosenttia kentän pituudesta ruudulla näkyy. */
export const shownNow = (vh: number) => Math.min(100, Math.round((vh / LENGTH) * 100));
