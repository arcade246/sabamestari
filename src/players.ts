// Pelaajakortit: jokaisen joukkueen 11 pelaajaa nimineen, numeroineen ja tilastoineen.
import { emptyStat, type Stat, type World, type Team } from './sim.ts';

/** games = pelatut ottelut. Muut kertyvät otteluista. */
export type Card = { name: string; number: number; games: number } & Stat;
/** Paikat kortin järjestyksen mukaan: ykköskenttä, maalivahti, kakkoskenttä. */
export const PLACES = ['Laituri', 'Sentteri', 'Laituri', 'Puolustaja', 'Puolustaja', 'Maalivahti', 'Laituri', 'Sentteri', 'Laituri', 'Puolustaja', 'Puolustaja'];
export const KEEPER_CARD = 5;

const FIRST = ('Aleksi Joonas Eetu Ville Antti Mikael Juho Lauri Niko Otto Samuli Tuomas Kalle Henri Arttu Janne Veeti Roope Matias Jere Oskari Elias Sampo Tatu Valtteri Panu Risto Miika Jesse Teemu ' +
  'Konsta Olli Santeri Pekka Rasmus Topi Jaakko Aapo Eino Ilkka Severi').split(' ');
const LAST = ('Rantala Kivelä Suomela Hakkarainen Lehtola Koskela Vainio Pesonen Saarela Tuominen Ahola Karppinen Mustonen Nurmela Heikura Laaksonen Rautio Kettunen Ojala Partanen Salmela Harju Tiainen Kuusela Poutanen ' +
  'Hietala Vuorela Lampinen Seppälä Jokela Mäkinen Kärkkäinen Toivola Hämäläinen Niskanen Luoma Karvonen Alanko Peltola Rissanen Haapala Kinnunen Törmä Vesala Myllylä Juntunen Koivula Lappalainen Sorsa Ruuska ' +
  'Hirvelä Pulkkinen Aaltonen Kangas Moilanen Uotila Raitala Väisänen Honkala Turpeinen Mattila Kokko Silvennoinen Paavola Leppälä Huttunen Eskola Tolvanen Mäenpää Airola Hyvärinen Pitkälä Räsänen Kallio Savola Puustinen ' +
  'Nieminen Autio Tervonen Joutsela Heiskanen Lahtela Vartia Korpela Mononen Ylitalo Kaukola Piirainen Suhonen Anttila Hakala Vilkuna Jääskelä Ronkainen Taipale Melender Kuosmanen Riihelä Sipilä Tanskanen Lindroos Arola ' +
  'Holopainen Pajula Venäläinen Isotalo Kemppainen Rinne Hartikainen Salo Tikka Viitala Parkkinen Merilä Kankkunen Norola Väyrynen Paloheimo Lukkari Kuittinen Hautala Simola Pennanen Ruotsala Jokinen Vihavainen Kauppila ' +
  'Manninen Toropainen Ikola Lipponen Hovila Rekola Sallinen Kotila Matikainen Lepistö Pyykkö Hannula Reinikainen').split(' ');
const ABROAD = ['Linus Bergqvist', 'Tomáš Hruška', 'Marco Zellweger', 'Kristaps Ozolkalns', 'Emil Sandberg', 'Ondřej Malík', 'Jonas Brunnhofer', 'Mats Haugland', 'Rasmus Kjærby', 'Liam Ashcombe', 'Viktor Nordahl', 'Jakub Vrbický',
  'Andris Liepkalns', 'Luca Steinegger', 'Oskar Wikland', 'Piotr Zawilski', 'Noah Fairbanks', 'Kenji Morisaki', 'Matej Kováčik', 'Anton Hallgren', 'Diego Salvatierra', 'Marten Kuusk', 'Lars Hovden', 'Pavel Doležel'];
/** Sadan pelaajan lista, josta uuden pelaajan oma joukkue arvotaan. */
export const POOL = (
  'Aaro Aarnio, Luka Alatalo, Timi Eerola, Erkka Einola, Oiva Erkkilä, Urpo Forsell, Johannes Haavisto, Raimo Haikala, Alvar Halmela, Kristian Harjula, ' +
  'Taavi Heinola, Eemeli Helenius, Nestori Hietanen, Touko Hiltunen, Jarkko Hirvonen, Perttu Hongisto, Vilho Huhtala, Kai Hyppönen, Sauli Häkli, Arvo Ihalainen, ' +
  'Mauri Ilvonen, Tomi Immonen, Hermanni Inkinen, Paavo Järvelä, Veikko Kaartinen, Juhani Kaivola, Robin Kalliola, Eliel Kanerva, Leevi Kannisto, Tero Karhula, ' +
  'Ensio Karjala, Nooa Kaski, Urho Kemppi, Joel Kerola, Pyry Keskitalo, Yrjö Ketola, Kimmo Kiiskinen, Sulo Kivimaa, Daniel Kokkola, Miko Korhola, ' +
  'Topias Koskimäki, Jani Kotka, Pentti Kujala, Viljo Kulmala, Kaarlo Kurki, Sami Kuuskoski, Anssi Laakso, Martti Lahtinen, Toivo Laine, Heikki Lampela, ' +
  'Otso Lappi, Valto Lauronen, Jouni Lehmusto, Riku Leino, Eelis Leskelä, Lassi Liimatta, Tarmo Linna, Elmeri Loikkanen, Niklas Lumme, Tuure Luukkonen, ' +
  'Joakim Majava, Petteri Malinen, Werneri Marjola, Kasper Metsola, Simo Miettunen, Atte Mikkola, Mikko Mäkelä, Tommi Naukkarinen, Ilmari Niemelä, Patrik Niittymaa, ' +
  'Viljami Norri, Juuso Oinas, Sakari Ollila, Akseli Palola, Markus Peltonen, Tino Perälä, Hannes Pihlaja, Onni Piippo, Uuno Pohjola, Joona Purola, ' +
  'Reino Pöyry, Benjamin Raatikainen, Lasse Rajala, Tapio Rantanen, Eero Ristola, Niilo Ruokola, Tuukka Saarnio, Jarno Saastamo, Petri Sirola, Väinö Sorvali, ' +
  'Karri Suvanto, Sebastian Takala, Asko Tammela, Miro Tiihonen, Toni Tuomela, Iiro Uusitalo, Pasi Vahtera, Vesa Vanhala, Jukka Virkki, Saku Ylönen').split(', ');
const NUMBERS = [9, 10, 17, 4, 6, 1, 22, 8, 13, 5, 3];

const blank = (name: string, number: number): Card => ({ name, number, games: 0, ...emptyStat() });
/** Joukkueen alkuperäiset pelaajat. club -1 on oma joukkue, muut RIVALS-listan indeksejä. */
export function defaultRoster(club: number): Card[] {
  const t = club + 1, first = t + Math.floor(t / 2), foreign = new Map([[(t * 3 + 1) % 5, first]]);
  if (t % 2) foreign.set(6 + (t * 2) % 5, first + 1); // joka toisessa joukkueessa kaksi ulkomaalaista
  return NUMBERS.map((n, i) => {
    const k = t * 11 + i, abroad = foreign.get(i);
    // Joukkueilla on eri numeroita, maalivahti on aina 1, 30 tai 35
    const number = club < 0 ? n : i === KEEPER_CARD ? [1, 30, 35][t % 3] : n + (((t * 5 + i * 7) % 6) * 10) % 60;
    return blank(abroad === undefined ? `${FIRST[(k * 7 + t) % FIRST.length]} ${LAST[k % LAST.length]}` : ABROAD[abroad], number);
  });
}

/** Arvo listalta 11 eri nimeä. random antaa luvun 0-1. */
export function drawNames(random: () => number = Math.random): string[] {
  const left = [...POOL];
  return NUMBERS.map(() => left.splice(Math.min(left.length - 1, Math.floor(random() * left.length)), 1)[0]);
}

export const cleanPlayer = (v: unknown, or: string) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 22) : '') || or;
/** Tallennettujen korttien tarkistus: puuttuvat ja vialliset kohdat alkuperäisistä, numerot aina eri. */
export function cleanRoster(v: unknown, club: number): Card[] {
  const saved = Array.isArray(v) ? v : [], base = defaultRoster(club), count = (n: unknown) => (Number.isInteger(n) && (n as number) >= 0 ? (n as number) : 0), used = new Set<number>();
  return base.map((d, i) => {
    const s = (typeof saved[i] === 'object' && saved[i] ? saved[i] : {}) as Partial<Card>;
    let number = Number.isInteger(s.number) && s.number! >= 1 && s.number! <= 99 ? s.number! : d.number;
    while (used.has(number)) number = (number % 99) + 1;
    used.add(number);
    return { name: cleanPlayer(s.name, d.name), number, games: count(s.games), goals: count(s.goals), assists: count(s.assists), shots: count(s.shots), penalties: count(s.penalties) };
  });
}
/** Vaihda numero. Jos se on jo toisella, numerot vaihtavat paikkaa; palauttaa sen toisen. */
export function setNumber(cards: Card[], i: number, number: number): number | null {
  if (!Number.isInteger(number) || number < 1 || number > 99) return null;
  const j = cards.findIndex((c, k) => k !== i && c.number === number);
  if (j >= 0) cards[j].number = cards[i].number;
  cards[i].number = number;
  return j >= 0 ? j : null;
}
/** Ottelun tilastot kortteihin. */
export function addMatch(cards: Card[], w: World, team: Team) {
  for (const c of cards) {
    const s = w.stats[team][c.number];
    c.games++;
    if (s) { c.goals += s.goals; c.assists += s.assists; c.shots += s.shots; c.penalties += s.penalties; }
  }
}
export function clearStats(cards: Card[]) { for (const c of cards) Object.assign(c, { games: 0 }, emptyStat()); }
/** Sukunimi tulostaululle. */
export const shortName = (name: string) => name.split(' ').at(-1)!;
