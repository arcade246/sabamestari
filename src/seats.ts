// Kaksinpeli samalla koneella: kumpi pelaaja käyttää mitäkin ohjainta.
/** Kaksinpeli samalla koneella: kummankin ohjain. Numero on peliohjaimen paikka selaimen luettelossa. */
export type Device = 'keys' | number;
export type Seats = { home: Device; away: Device };

/** Kummankin ohjain: entinen valinta, jos se kelpaa yhä. Muuten kaksi ohjainta tai näppäimistö ja ohjain. */
export function seatsFor(found: { index: number }[], was: Seats | null): Seats | null {
  const ok = (d: Device) => d === 'keys' || found.some((p) => p.index === d);
  if (!found.length) return null;
  if (was && ok(was.home) && ok(was.away)) return was;
  return found.length > 1 ? { home: found[0].index, away: found[1].index } : { home: 'keys', away: found[0].index };
}
/** Jos toinen pelaaja käytti samaa, ohjaimet vaihtavat paikkaa. */
export const pickSeat = (s: Seats, side: keyof Seats, d: Device): Seats => {
  const other = side === 'home' ? 'away' : 'home';
  return { [side]: d, [other]: s[other] === d ? s[side] : s[other] } as Seats;
};
