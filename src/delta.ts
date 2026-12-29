// Pelitilanteen muutokset pieneen tilaan: netin yli lähetetään vain se, mikä muuttui edellisestä.
// Muutos: 0 = kenttä poistui, [arvo] = uusi arvo, {avain: muutos} = sisempiä muutoksia. undefined = sama kuin ennen.
export type Patch = 0 | [unknown] | { [k: string]: Patch };
type Box = Record<string, unknown>;
const boxed = (v: unknown): v is Box => typeof v === 'object' && v !== null;

export function diff(a: unknown, b: unknown): Patch | undefined {
  if (a === b) return undefined;
  if (!boxed(a) || !boxed(b) || Array.isArray(a) !== Array.isArray(b) || (Array.isArray(a) && a.length !== (b as unknown as unknown[]).length)) return [b];
  const out: { [k: string]: Patch } = {}; let any = false;
  for (const k of Object.keys(b)) { const p = Object.hasOwn(a, k) ? diff(a[k], b[k]) : ([b[k]] as [unknown]); if (p !== undefined) { out[k] = p; any = true; } }
  for (const k of Object.keys(a)) if (!Object.hasOwn(b, k)) { out[k] = 0; any = true; }
  return any ? out : undefined;
}
/** Uusi tilanne. Vanhaa ei muuteta, koska sitä käytetään vielä liikkeen pehmentämiseen. */
export function patch(a: unknown, p: Patch | undefined): unknown {
  if (p === undefined) return a;
  if (Array.isArray(p)) return p[0];
  if (!boxed(a) || p === 0) throw new Error('muutos ei sovi tilanteeseen');
  const out = (Array.isArray(a) ? [...a] : { ...a }) as Box;
  for (const [k, q] of Object.entries(p)) { if (k === '__proto__') continue; if (q === 0) delete out[k]; else out[k] = patch(out[k], q); }
  return out;
}

const STATE = '{"t":"state"';
/** Lähettäjän ja vastaanottajan pari. Viestien pitää tulla perille järjestyksessä. */
export class Packer {
  private last: unknown = null;
  pack(text: string): string {
    if (!text.startsWith(STATE)) return text;
    const now = JSON.parse(text), p = this.last ? diff(this.last, now) : [now]; this.last = now;
    return `{"t":"d","p":${JSON.stringify(p ?? {})}}`;
  }
}
export class Unpacker {
  private last: unknown = null;
  unpack(text: string): { t: string } {
    const m = JSON.parse(text);
    return m?.t === 'd' ? (this.last = patch(this.last, m.p)) as { t: string } : m;
  }
}
