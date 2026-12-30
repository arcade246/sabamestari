// Pieni pikselipiirturi: kaikki grafiikka tehdään koodilla ilman kuvatiedostoja.
export type Canvas = HTMLCanvasElement;

export function mix(a: number, b: number, t: number): number {
  const f = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (f(16) << 16) | (f(8) << 8) | f(0);
}
export const shade = (c: number, k: number) => (k <= 1 ? mix(0x0a0c1c, c, k) : mix(c, 0xffffff, k - 1));

export class Buf {
  data: Uint8ClampedArray<ArrayBuffer>;
  constructor(public w: number, public h: number) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }
  set(x: number, y: number, c: number, a = 1) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4, d = this.data;
    if (a < 1 && d[i + 3]) c = mix((d[i] << 16) | (d[i + 1] << 8) | d[i + 2], c, a);
    const alpha = a < 1 && !d[i + 3] ? a * 255 : 255;
    d[i] = c >> 16; d[i + 1] = (c >> 8) & 255; d[i + 2] = c & 255; d[i + 3] = alpha;
  }
  filled(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h && this.data[(y * this.w + x) * 4 + 3] > 0;
  }
  rect(x: number, y: number, w: number, h: number, c: number, a = 1) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, a);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: number, thick = 1) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++)
      this.rect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), thick, thick, c);
  }
  text(s: string, x: number, y: number, c: number, scale = 1, a = 1) {
    for (const ch of s.toUpperCase()) {
      const base = ch === 'Ä' ? 'A' : ch === 'Ö' ? 'O' : ch;
      const g = FONT[base] ?? '00000';
      for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++)
        if ((+g[r] >> (2 - k)) & 1) this.rect(x + k * scale, y + r * scale, scale, scale, c, a);
      if (base !== ch) for (const k of [0, 2]) this.rect(x + k * scale, y - 2 * scale, scale, scale, c, a);
      x += 4 * scale;
    }
  }
  toCanvas(): Canvas {
    const cv = document.createElement('canvas');
    cv.width = this.w; cv.height = this.h;
    cv.getContext('2d')!.putImageData(new ImageData(this.data, this.w, this.h), 0, 0);
    return cv;
  }
}

export const textWidth = (s: string, scale = 1) => (s.length * 4 - 1) * scale;

const FONT: Record<string, string> = {
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755',
  I: '72227', J: '11152', K: '55655', L: '44447', M: '57755', N: '65555', O: '25552', P: '65644',
  Q: '25563', R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255',
  Y: '55222', Z: '71247', '0': '75557', '1': '26227', '2': '71747', '3': '71717', '4': '55711',
  '5': '74717', '6': '74757', '7': '71122', '8': '75757', '9': '75717', '-': '00700', '!': '22202', '+': '02720', '#': '57575', '?': '71202', '&': '25256',
};

export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
