// Huoltomies moppaa kenttää erätauolla ja tauolla. Vain näyttämistä varten, kulkee omassa ajassaan myös pelin seistessä.
type Spot = { x: number; y: number };
export type Area = { top: number; bottom: number; side: 1 | -1 }; // näkyvä osa kentästä (m) ja laita, josta tullaan
export const JANITOR = { walk: 2.7, run: 7.5, wait: 0.35, row: 1.7, wide: 8.6, end: 14.5, door: 11.4, near: 1.35, wet: 6, mop: 0.95 };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Janitor {
  man: (Spot & { facing: number; stride: number; mopping: boolean }) | null = null;
  wet: (Spot & { at: number })[] = []; // märkä jälki mopin perässä
  clock = 0;
  private rest = 0; private to: Spot = { x: 0, y: 0 }; private down: 1 | -1 = 1; private side: 1 | -1 = 1; private inside = false;
  reset() { this.man = null; this.wet = []; this.rest = 0; }

  /** resting = peli on tauolla. others = pelaajat, tuomari ja pallo, jotka kierretään. */
  update(dt: number, resting: boolean, area: Area, others: Spot[]) {
    this.clock += dt;
    this.wet = this.wet.filter((q) => this.clock - q.at < JANITOR.wet);
    this.rest = resting ? this.rest + dt : 0;
    const top = clamp(area.top + 1.5, -JANITOR.end, JANITOR.end - 4), bottom = clamp(area.bottom - 1, top + 4, JANITOR.end);
    let m = this.man;
    if (!m) {
      if (this.rest < JANITOR.wait) return;
      // Sisään ylhäältä, toimitsijapöydän ja jäähypenkkien ohi
      let y = top + 1; if (Math.abs(y) < 6.5) y = -6.5 >= top ? -6.5 : Math.min(6.5, bottom);
      this.side = area.side; this.down = 1; this.inside = false;
      m = this.man = { x: JANITOR.door * area.side, y, facing: area.side > 0 ? Math.PI : 0, stride: 0, mopping: false };
      this.to = { x: -JANITOR.wide * area.side, y };
    }
    if (!resting) this.to = { x: JANITOR.door * this.side, y: m.y }; // kiire pois, peli jatkuu
    else if (this.inside && Math.abs(this.to.x) > JANITOR.wide) this.to = { x: -JANITOR.wide * this.side, y: m.y }; // tauko alkoi uudelleen
    let dx = this.to.x - m.x, dy = this.to.y - m.y; const d = Math.hypot(dx, dy), speed = resting ? JANITOR.walk : JANITOR.run;
    // Pelaajien väliin jäänyt kääntyy takaisin ja vaihtaa riviä
    this.seen.t += dt;
    if (this.seen.t > 1) {
      const stuck = resting && this.inside && Math.hypot(m.x - this.seen.x, m.y - this.seen.y) < 0.8;
      this.seen = { x: m.x, y: m.y, t: 0 };
      if (stuck) {
        if (m.y + this.down * JANITOR.row > bottom || m.y + this.down * JANITOR.row < top) this.down = this.down > 0 ? -1 : 1;
        this.to = { x: (this.to.x > m.x ? -1 : 1) * JANITOR.wide, y: clamp(m.y + this.down * JANITOR.row, -JANITOR.end, JANITOR.end) }; this.turned = false;
        return;
      }
    }
    if (d < 0.25) {
      if (!resting) { this.man = null; return; }
      if (m.y + this.down * JANITOR.row > bottom) this.down = -1; else if (m.y + this.down * JANITOR.row < top) this.down = 1;
      // Vuorotellen riviltä seuraavalle ja kentän poikki
      this.to = Math.abs(this.to.y - m.y) < 0.3 && Math.abs(m.x) > JANITOR.wide - 0.6 && !this.turned ? { x: m.x, y: clamp(m.y + this.down * JANITOR.row, -JANITOR.end, JANITOR.end) } : { x: -Math.sign(m.x || 1) * JANITOR.wide, y: m.y };
      this.turned = !this.turned;
      return;
    }
    dx /= d; dy /= d;
    if (Math.abs(m.x) < 9.6) for (const o of others) {
      const ox = m.x - o.x, oy = m.y - o.y, l = Math.hypot(ox, oy) || 0.01;
      if (l > JANITOR.near) continue;
      const k = (JANITOR.near - l) / JANITOR.near * 2.4, s = dx * oy - dy * ox >= 0 ? 1 : -1; // pois päin ja ohi siltä puolelta, jolla jo ollaan
      const ax = (ox / l) * k - dy * s * k, ay = (oy / l) * k + dx * s * k;
      dx += ax; dy += ay;
    }
    const l = Math.hypot(dx, dy) || 1, vx = (dx / l) * speed, vy = (dy / l) * speed;
    m.x += vx * dt; m.y = clamp(m.y + vy * dt, -JANITOR.end - 2, JANITOR.end + 2);
    if (Math.abs(m.x) < 9.4) this.inside = true;
    if (this.inside && resting) m.x = clamp(m.x, -9.4, 9.4);
    const want = Math.atan2(vy, vx); let turn = want - m.facing; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    m.facing += clamp(turn, -8 * dt, 8 * dt);
    m.stride = (m.stride + speed * dt * (resting ? 2.6 : 2)) % (Math.PI * 2);
    m.mopping = resting && Math.abs(m.x) < 9.4;
    if (!m.mopping) return;
    const sway = Math.sin(m.stride) * 0.35, at = { x: m.x + Math.cos(m.facing) * JANITOR.mop - Math.sin(m.facing) * sway, y: m.y + Math.sin(m.facing) * JANITOR.mop + Math.cos(m.facing) * sway }, last = this.wet[this.wet.length - 1];
    if (!last || Math.hypot(last.x - at.x, last.y - at.y) > 0.16) this.wet.push({ ...at, at: this.clock });
  }
  private turned = false; private seen: Spot & { t: number } = { x: 0, y: 0, t: 0 };
}
