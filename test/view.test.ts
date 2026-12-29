import test from 'node:test';
import assert from 'node:assert/strict';
import { SHOWN, shownNow, viewSize } from '../src/view.ts';
import { cleanStore } from '../src/store.ts';

test('kentästä näkyy valittu osuus, ja leveys mahtuu aina', () => {
  for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080], [2560, 1440], [3840, 2160]]) for (const s of SHOWN.slice(1)) {
    const v = viewSize(w, h, s);
    assert.ok(Math.abs(shownNow(v.vh) - s) <= 4, `${w}x${h} ${s} -> ${shownNow(v.vh)}`); assert.ok(v.vw >= 340);
    if (s === 100) assert.ok(v.vh >= 544);
  }
  const narrow = viewSize(778, 1296, 50); assert.ok(narrow.vw >= 340 && shownNow(narrow.vh) === 100);
});
test('automaattinen näkymä on ennallaan: kokonaisluku, noin 270 pikseliä', () => {
  for (const [w, h, scale] of [[1920, 1080, 4], [1280, 720, 3], [778, 1296, 2]]) assert.deepEqual(viewSize(w, h, 0), { scale, fine: 1, vw: Math.ceil(w / scale), vh: Math.ceil(h / scale) });
  assert.equal(cleanStore({}).shown, 0); assert.equal(cleanStore({ shown: 65 }).shown, 65); assert.equal(cleanStore({ shown: 66 }).shown, 0);
});
