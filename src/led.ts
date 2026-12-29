// Seitsensegmenttinäyttö: pimeät segmentit näkyvät himmeinä kuten oikeassa tulostaulussa.
const SEGMENTS = ['3,1 13,1 11,4 5,4', '14,2 14,13 11,11 11,5', '14,15 14,26 11,23 11,17', '3,27 13,27 11,24 5,24', '2,15 2,26 5,23 5,17', '2,2 2,13 5,11 5,5', '4,14 6,12.5 10,12.5 12,14 10,15.5 6,15.5'];
const DIGITS: Record<string, number[]> = {
  0: [0, 1, 2, 3, 4, 5], 1: [1, 2], 2: [0, 1, 6, 4, 3], 3: [0, 1, 6, 2, 3], 4: [5, 6, 1, 2], 5: [0, 5, 6, 2, 3], 6: [0, 5, 6, 2, 3, 4], 7: [0, 1, 2], 8: [0, 1, 2, 3, 4, 5, 6], 9: [0, 1, 2, 3, 5, 6], ' ': [],
};
/** Näytä teksti (numerot, kaksoispiste, viiva, väli) elementissä. Piirtää vain muuttuneen. */
export function led(el: HTMLElement, text: string) {
  if (el.dataset.led === text) return;
  el.dataset.led = text;
  let x = 0, body = '';
  for (const c of text) {
    if (c === ':') { body += `<rect class="on" x="${x + 2}" y="8" width="3" height="3"/><rect class="on" x="${x + 2}" y="17" width="3" height="3"/>`; x += 7; continue; }
    if (c === '-') { body += `<polygon class="on" points="${x + 1},14 ${x + 3},12.5 ${x + 8},12.5 ${x + 10},14 ${x + 8},15.5 ${x + 3},15.5"/>`; x += 12; continue; }
    const on = DIGITS[c] ?? [];
    body += `<g transform="translate(${x})">${SEGMENTS.map((p, i) => `<polygon${on.includes(i) ? ' class="on"' : ''} points="${p}"/>`).join('')}</g>`;
    x += 17;
  }
  el.innerHTML = `<svg viewBox="0 0 ${x} 28" aria-hidden="true">${body}</svg>`;
  el.setAttribute('aria-label', text);
}
