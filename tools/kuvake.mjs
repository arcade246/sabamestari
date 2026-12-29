// Piirtää liekehtivän sählypallon: public/komeetta.png (aloitusnäyttö) ja public/komeetta.ico (välilehti ja työpöydän kuvake).
// Käyttö: node tools/kuvake.mjs
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const EDGE = '14172b', RED = 'd8341c', ORANGE = 'ff7a1c', YELLOW = 'ffc02e', CORE = 'fff3b0';
// Mitat 32 pikselin ruudukossa: pallo lentää oikealle ja hieman ylös, pyrstö jää taakse.
const BALL = { x: 21.6, y: 13, r: 7.6 }, TILT = 0.42;
// Pyrstön kielet: [sivusiirtymä pallon keskeltä, puolileveys, pituus, käyristys]
const TONGUES = [[0, 6.6, 22.5, 0], [-6, 3.4, 16.5, -1], [6, 3.4, 17.5, 1.2], [-3.2, 3.2, 20, 0.8], [3.4, 3.2, 20.5, -0.6]];
const HOLES = [[0, 0], [-5, -1.2], [5, 1.2], [-1.6, -5], [1.8, 5], [-3.6, 4], [3.9, -3.8]];

/** Onko piste liekissä, kun liekkiä on kutistettu palloa kohti (1 = koko liekki). */
function flame(x, y, k) {
  const dx = x - BALL.x, dy = y - BALL.y;
  const back = -dx * Math.cos(TILT) + dy * Math.sin(TILT), side = dx * Math.sin(TILT) + dy * Math.cos(TILT); // matka taaksepäin ja sivulle
  // Edessä vain ohut hehku, takana leveämpi
  if (Math.hypot(dx, dy) < BALL.r + (back > 0 ? 2.4 : 1.7) * k) return true;
  return TONGUES.some(([off, w, length, bend]) => {
    const t = back / (length * k);
    if (t < 0 || t > 1) return false;
    return Math.abs(side - (off * (0.6 + 0.4 * k) + bend * Math.sin(t * 4))) < w * (0.35 + 0.65 * k) * (1 - t) ** 0.8;
  });
}

/** n × n pikselin kuva; pieni koko piirretään omassa ruudukossaan, jotta se pysyy terävänä. */
function draw(n) {
  const s = 32 / n, px = Array.from({ length: n * n }, () => null), at = (i, j) => (i < 0 || j < 0 || i >= n || j >= n ? null : px[j * n + i]);
  const holes = n < 24 ? [[-2.5, -3.5], [3.5, -3.5], [-2.5, 2.5], [3.5, 2.5]] : HOLES, size = n < 24 ? 0.9 : 1.25;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * s, y = (j + 0.5) * s, dx = x - BALL.x, dy = y - BALL.y, d = Math.hypot(dx, dy);
    let c = null;
    if (d < BALL.r) {
      const shade = dx * 0.6 + dy * 0.8;
      c = holes.some(([hx, hy]) => Math.max(Math.abs(dx - hx), Math.abs(dy - hy)) < size) ? '39405f' : shade > 5 ? 'b9c1d9' : shade > 2.4 ? 'dde2ef' : 'ffffff';
    } else if (d < BALL.r + Math.max(1, s * 0.8)) c = '7a2a1e';
    else if (flame(x, y, 0.42)) c = CORE;
    else if (flame(x, y, 0.62)) c = YELLOW;
    else if (flame(x, y, 0.82)) c = ORANGE;
    else if (flame(x, y, 1)) c = RED;
    px[j * n + i] = c;
  }
  // Yksittäiset aukot umpeen, jotta liekki pysyy selkeänä
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!at(i, j) && [at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)].filter(Boolean).length >= 3) px[j * n + i] = RED;
  // Tumma ääriviiva, jotta kuva erottuu vaalealta ja tummalta pohjalta
  if (n >= 24) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!at(i, j) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const c = at(i + a, j + b); return c && c !== EDGE; })) px[j * n + i] = EDGE;
  return px;
}

function png(n, times) {
  const px = draw(n), size = n * times, raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const c = px[Math.floor(y / times) * n + Math.floor(x / times)];
    if (c) raw.writeUInt32BE(((parseInt(c, 16) << 8) | 255) >>> 0, y * (size * 4 + 1) + 1 + x * 4);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(size); head.writeUInt32BE(size, 4); head.set([8, 6], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function ico(images) {
  const head = Buffer.alloc(6 + images.length * 16); head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  let from = head.length;
  images.forEach(([size, data], k) => {
    const o = 6 + k * 16; head[o] = head[o + 1] = size % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(data.length, o + 8); head.writeUInt32LE(from, o + 12); from += data.length;
  });
  return Buffer.concat([head, ...images.map(([, data]) => data)]);
}

mkdirSync(`${root}public`, { recursive: true });
writeFileSync(`${root}public/komeetta.png`, png(32, 6));
writeFileSync(`${root}public/komeetta.ico`, ico([[16, 1], [24, 1], [32, 1], [24, 2], [32, 2], [32, 4], [32, 8]].map(([n, t]) => [n * t, png(n, t)])));
if (process.argv[2]) for (const n of [16, 24, 32]) writeFileSync(`${process.argv[2]}/pallo${n}.png`, png(n, 1)); // tarkistusta varten
