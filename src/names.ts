// Oman joukkueen nimiehdotukset ja rumien sanojen esto.

import { LANGS, german, lang, type Lang } from './lang.ts';

/** Nimet, joista ensimmäinen käynnistys arpoo joukkueelle nimen. Enintään 20 merkkiä. */
export const TEAM_NAMES = (
  'Vauhtivintiöt, Reikäpallo Rangers, Lapaluut, Kulman Kuninkaat, Mailamestarit, Salin Salamat, Hikinauhat, Yläkulma, Pallohukat, Kentän Kettu, ' +
  'Räväkät Reppanat, Lättysiivet, Parketin Pelko, Tuplapallo, Ristikulma, Laitavyöry, Vintin Vilperit, Kiitäjät, Kovat Kaarteet, Jyrähdys, ' +
  'Pomppupallo, Naapurin Nopeat, Takapihan Taika, Kipinä, Rannelaukaus, Hallin Haamut, Sählyveljet, Liukkaat Lahnat, Pikkujätit, Ukkosrintama, ' +
  'Vesipullot, Kellarin Kolina, Muovipallo United, Torstaivuoro, Vapaavuoro, Rystypojat, Mahtava Mylly, Tuulispäät, Korttelin Kovikset, Viimeinen Vaihto').split(', ');
/** Muiden kielten nimiehdotukset. */
const POOLS: Partial<Record<Lang, string>> = {
  en: 'Turbo Turtles, Corner Kings, Hall Heroes, Lucky Lobsters, Rebound Rebels, Net Ninjas, Flying Foxes, Thunder Thursday, Slippery Eels, Wobbly Wizards, Top Shelf United, Sweaty Socks, Parquet Pirates, Midnight Movers, Rapid Rabbits, Plastic Fantastic, Bouncing Bears, Second Wind, Broken Shoelaces, Last Line',
  sv: 'Turbotomtarna, Hörnets Hjältar, Sargens Stjärnor, Snabba Sniglar, Krysset IBK, Svettbanden, Parkettens Pirater, Flygande Fiskar, Hallens Härskare, Studsbollarna, Torsdagsgänget, Blixtbytet, Trötta Tigrar, Plastbollen United, Kvarterets Kometer, Målvrålet, Vattenflaskorna, Glada Grävlingar, Sista Bytet, Dunder IBK',
  ch: 'Turbo Murmeli, Hallenhelden, Flinke Füchse, Eckenkönige, Bandenbande, Parkettpiraten, Schnelle Schnecken, Lattenknaller, Donnerstagsteam, Müde Marder, Wilde Wiesel, Plastikball United, Schweissbänder, Blitzwechsel, Quartierkometen, Trinkflaschen, Lochball Rangers, Stürmische Steine, Letzter Block, Flotte Gämsen',
  cs: 'Rychlí šneci, Haloví hrdinové, Králové rohů, Piráti z parket, Turbo ježci, Létající lišky, Bouřliví bobři, Čtvrteční parta, Děravý míček, Unavení tygři, Blesková střída, Sousedské komety, Horní roh, Skákající zajíci, Propocená trička, Divoké veverky, Poslední pětka, Hbití jezevci, Plastová střela, Hromy a blesky',
  fr: 'Tortues Turbo, Rois du Corner, Renards Volants, Lapins Rapides, Héros du Gymnase, Escargots Express, Balle Perdue, Chaussettes Folles, Tigres Fatigués, Pirates du Parquet, Lucarne FC, Jeudi Soir United, Ours Bondissants, Blaireaux Joyeux, Dernière Ligne, Comètes du Coin, Plastique Party, Second Souffle, Lacets Défaits, Tonnerre Tranquille',
};
POOLS.de = german(POOLS.ch!);
const pool = (l: Lang) => POOLS[l]?.split(', ') ?? TEAM_NAMES;
/** Onko nimi jokin arvottavista ehdotuksista. */
export const isDrawn = (name: string) => LANGS.some((l) => pool(l.id).includes(name));
export const drawTeamName = (not = '', random: () => number = Math.random) => { const left = pool(lang()).filter((n) => n !== not); return left[Math.min(left.length - 1, Math.floor(random() * left.length))]; };

/*
 * Vartalot ilman ääkkösten pisteitä. Ruma sana löytyy myös taivutettuna, venytettynä (viiittu), numeroilla (v1ttu), tähdillä (v*ttu) ja väleillä (v i t t u) kirjoitettuna.
 * ANY osuu myös sanan keskelle, START vain sanan alkuun ja WHOLE vain koko sanaan, jotta tavalliset sanat kuten Kuusi, Kivitunturi, Superset ja Kauhuoravat kelpaavat.
 */
const ANY = ('vittu perkele saatana paska pillu kyrpa mulkku mulkvist runkkar runkku runkka jumalauta raiska neekeri nekru pedofiil porno retardi hinttari kusipa ' +
  'fuck bitch asshole whore arschloch hurensohn fotze nigger nigga faggot motherf connard connasse putain encule merde').split(' ');
const START = 'vitu huora nussi nusia nusin perse persau kulli lutka narttu apara ryssa natsi hitler tissi penis vagina klitor ematti emattim anaali seksi pissa pieru kyrva mulku helvett helveti kusen kuses fitta knull javla shit cunt slut pussy dildo cumshot'.split(' ');
const WHOLE = 'kusi kuset kusta kakka kakan kakat kakkaa ematin horo horot hora hintti hintit satana manne mannet prkl vtt vitt dick dicks cock cocks kuk rape rapist cum anal anus sex porn scheisse scheiss kurva kurvy pica kokot kokoti hovno mrdka salope salopes pute putes'.split(' ');
const END = ['perse', 'perseet', 'huora', 'huorat'];
/** Tavalliset sanat, joiden sisällä on ruma vartalo. */
const FINE = ['ripaska', 'persepol', 'perseus', 'persea', 'perseid', 'aparaat', 'helvetia', 'shitak', 'kullio'];

const LOOKS: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i', '|': 'i', '€': 'e', w: 'v', q: 'k', z: 's', а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', і: 'i', к: 'k', т: 't', н: 'h', в: 'v', 'ø': 'o', 'æ': 'a' };
/** loose = kirjaimen saa toistaa (paaaska, paaska). Muuten kahdennus on eri sana (kusi, kuusi), mutta venytys kolmesta alkaen osuu. */
function pattern(stem: string, loose: boolean): string {
  return (stem.match(/(.)\1*/g) ?? []).map((run, i) => {
    const c = run[0], any = i ? `[${c}*]` : c;
    return run.length > 1 ? `${any}{${run.length},}` : loose || !i ? `${any}+` : `(?:${any}|${any}{3,})`;
  }).join('');
}
const join = (stems: string[], loose: boolean) => stems.map((s) => pattern(s, loose)).join('|');
const inside = new RegExp(join(ANY, true)), opens = new RegExp(`^(?:${join(START, false)})`), whole = new RegExp(`^(?:${join(WHOLE, false)})$`), ends = new RegExp(`(?:${join(END, false)})$`), starts = new RegExp(`^(?:${join(ANY, true)})`);

/** Onko tekstissä ruma sana. */
export function isUgly(text: string): boolean {
  const flat = text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
  const words = flat.split(/\s+/).filter((q) => !/^\d{2,}$/.test(q)) // vuosiluvut ja muut numerot eivät ole kirjaimia
    .flatMap((q) => [...q].map((c) => LOOKS[c] ?? c).join('').split(/[^\p{L}*]+/u)).filter(Boolean);
  // Yksittäiset kirjaimet peräkkäin ovat yksi sana
  const spelled: string[] = [];
  let run = '';
  for (const q of [...words, '--']) { if ([...q].length === 1) run += q; else { if (run.length > 2) spelled.push(run); run = ''; } }
  for (const q of [...words, ...spelled]) if (!FINE.some((f) => q.includes(f)) && [inside, opens, whole, ends].some((r) => r.test(q))) return true;
  // Välillä tai pisteellä katkaistu sana: alkaa aina jonkin osan alusta
  return words.some((_, i) => i < words.length - 1 && !starts.test(words[i]) && [...words[i]].length < 7 && starts.test(words.slice(i).join('')) && !FINE.some((f) => words.slice(i).join('').startsWith(f)));
}
