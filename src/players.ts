// Pelaajakortit: jokaisen joukkueen 11 pelaajaa nimineen, numeroineen ja tilastoineen.
import { lang, type Lang } from './lang.ts';
import { drawFaces, drawSquad, validLook, type Person } from './people.ts';
import { emptyStat, type Stat, type World, type Team } from './sim.ts';
import { diceOf, drawOwnSkills, drawSkills, drawSubSkills, levelFor, validSkill } from './skills.ts';
import { RIVALS } from './teams.ts';

/** Kaikki tilastot tallennetaan korttiin samoilla nimillä kuin ottelussa. */
const STATS = Object.keys(emptyStat()) as (keyof Stat)[];
/** games = pelatut ottelut. Muut kertyvät otteluista. skill = ominaisuudet tähtinä (skills.ts), look = iho ja hiukset (people.ts). */
export type Card = { name: string; number: number; games: number; skill: number[]; look: number } & Stat;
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
  'Manninen Toropainen Ikola Lipponen Hovila Rekola Sallinen Kotila Matikainen Lepistö Pyykkö Hannula Reinikainen ' +
  'Ahlgren Ahonen Alhainen Ansamaa Auvinen Eronen Halonen Hankala Harjunpää Haukkala Heinonen Hiltula Hirsimäki Hokkanen Huovila Hurskainen Hyytiä Häyrinen Ikonen Isokangas Jaatinen Jalkanen ' +
  'Jormakka Jurvala Kaipainen Kallunki Kananen Karjula Karvala Kauranen Kekäläinen Kerttula Kettula Kilpiä Kivistö Koistila Kontio Korteniemi Koskiluoma Kotilainen Kukkola Kumpula Kurkela Kyllönen ' +
  'Käpylä Laakkola Laitila Lammela Lankinen Lehtovaara Leinola Lepola Liukkonen Lohikoski Luhtala Lyytikkä Malmivaara Markkula Mikkonen Muhola Mustajärvi Myllyniemi Mäkelin Männistö Naukkala Nevala ' +
  'Niinimaa Nokela Nummela Nuutila Ollikka Orava Oravala Paananen Pakkala Palosaari Parviala Pellikka Perttula Petäjä Pihkala Pirttilä Poikola Puhakka Puranen Pyhälä Pääkkö Raappana').split(' ');
const ABROAD = ['Linus Bergqvist', 'Tomáš Hruška', 'Marco Zellweger', 'Kristaps Ozolkalns', 'Emil Sandberg', 'Ondřej Malík', 'Jonas Brunnhofer', 'Mats Haugland', 'Rasmus Kjærby', 'Liam Ashcombe', 'Viktor Nordahl', 'Jakub Vrbický',
  'Andris Liepkalns', 'Luca Steinegger', 'Oskar Wikland', 'Piotr Zawilski', 'Noah Fairbanks', 'Kenji Morisaki', 'Matej Kováčik', 'Anton Hallgren', 'Diego Salvatierra', 'Marten Kuusk', 'Lars Hovden', 'Pavel Doležel',
  'Nils Åkerholm', 'Radek Smetánka', 'Beat Hürlimann', 'Edgars Vītolnieks', 'Henrik Solbakk', 'Filip Stránický', 'Reto Ammersinn', 'Magnus Tveitdal', 'Søren Lykkegård', 'Callum Wetherby', 'Isak Fjällström', 'Vojtěch Hradil',
  'Raivis Kalnbērzs', 'Sandro Bellinzoni', 'Gustav Ekelöf', 'Tomasz Brzeziak', 'Ethan Marlowe', 'Haruto Shimokawa', 'Juraj Hornáček', 'Axel Rosenquist', 'Mateo Villafranca', 'Priit Tammsalu', 'Sindre Haugstad', 'Michal Kopřivka',
  'Ludvig Stenmarker', 'Aksel Dybvik', 'Urs Kaltenbach', 'Gints Priedkalns', 'Dominik Wolfsgruber', 'Owen Hartfield', 'Melker Sjölander', 'Lukáš Bezděkov', 'Bence Szalontai', 'Joris Vandermeer', 'Siim Raudkivi', 'Theo Lindqvister'];
/** Kahdensadan pelaajan lista, josta uuden pelaajan oma joukkue arvotaan. */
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
  'Karri Suvanto, Sebastian Takala, Asko Tammela, Miro Tiihonen, Toni Tuomela, Iiro Uusitalo, Pasi Vahtera, Vesa Vanhala, Jukka Virkki, Saku Ylönen, ' +
  'Aapeli Aarnikoivu, Aatos Aavikko, Akusti Ahomäki, Anton Ahtila, Armas Alasaari, Artturi Annila, Asser Arponen, Aulis Asikka, Eemil Auranen, Eevert Backlund, ' +
  'Eliel Eklöf, Elmo Eloranta, Emil Erola, Ensio Etelämäki, Erno Haapaniemi, Esko Haarala, Frans Hakamäki, Hannes Halla, Harri Halttula, Heimo Harjanne, ' +
  'Hugo Harmaala, Iivari Hautamaa, Ismo Heikkerö, Jalmari Heinämäki, Jami Helminen, Jari Hietaranta, Jesper Hiidenmaa, Jimi Hilpinen, Jori Hirvikoski, Jouko Hollola, ' +
  'Julius Honkavaara, Jyri Horttana, Kaapo Hukkala, Kari Huttula, Kauko Hyppölä, Kerkko Iivonen, Kosti Ilmola, Kyösti Isoaho, Lari Itkola, Lenni Jaakola, ' +
  'Leo Jauhola, Luukas Jokiranta, Marko Joutsen, Max Junnila, Miska Juurikka, Mitja Jylhä, Nuutti Kaakkola, Oliver Kaarela, Olavi Kaarna, Otto Kaitala, ' +
  'Paavali Kalliomaa, Peetu Kanto, Pekko Kaskela, Rauno Katajala, Reijo Kaunisto, Roni Kellosalo, Ruben Keskinarkaus, Samu Kiiveri, Santtu Kiviniitty, Seppo Koivuranta, ' +
  'Silvo Kolkka, Sisu Korpiaho, Taisto Koskenniemi, Tapani Kotamäki, Tatu Kuisma, Teijo Kultala, Terho Kuusiluoma, Timo Kytölä, Toni Lahdenmäki, Touko Lakkala, ' +
  'Tuomo Latvala, Ukko Lehmusvaara, Unto Leppäaho, Usko Lintula, Valde Louhela, Valtteri Lounasmeri, Verneri Lumiaho, Viki Maijala, Viljar Mannila, Vilpas Metsäranta, ' +
  'Voitto Mustakallio, Väinämö Muurinen, Aki Männikkö, Alpo Nevanperä, Arto Niittylä, Arho Nurmikko, Dani Oksala, Eetu Onnela, Eikka Palokangas, Esa Peltoniemi, ' +
  'Hemmo Pirhonen, Ilari Pohjanpelto, Jirka Puhtila, Joni Rajamäki, Jooa Rantasalo, Kalevi Rautajoki, Karo Riihimäki, Kaius Ristimäki, Lauri Rönkkö, Matti Saukkola').split(', ');
const NUMBERS = [9, 10, 17, 4, 6, 1, 22, 8, 13, 5, 3];

const blank = (name: string, number: number): Card => ({ name, number, games: 0, skill: [], look: 0, ...emptyStat() });
/** Taidot nimistä: vastustajilla aina samat, vanhan tallennuksen oma joukkue saa omansa ilman uutta arvontaa joka latauksella. */
function withSkills(cards: Card[], club: number): Card[] {
  const dice = diceOf(cards.map((c) => c.name).join()), all = club < 0 ? drawOwnSkills(dice) : drawSkills(levelFor(RIVALS[club].rating), bestOf(club), dice);
  cards.forEach((c, i) => { c.skill = all[i]; });
  return cards;
}
/** Vastustajan kaksi parasta pelaajaa: samat kuin pistepörssin tähdet. */
export const bestOf = (club: number): [number, number] => [club % 3, [(club + 1) % 3, 6 + (club % 3)][club % 2]];
/** Sukunimet: ensimmäiset 15 vastustajaa käyttävät listan 140 ensimmäistä nimeä kuten ennenkin, seuraavat uusia ja lopuksi sekoitettuna koko listaa. */
const surname = (t: number, k: number) => LAST[t <= 15 ? k % 140 : k - 36 < LAST.length ? k - 36 : (k * 13 + 120) % LAST.length];
/** Vastustajien pelaajat valitulla kielellä. Suomeksi nimet ovat aina samat kuin ennenkin. */
const leagues = new Map<Lang, Person[][]>();
function people(l: Lang, names: (club: number) => string[]): Person[][] {
  let all = leagues.get(l);
  if (!all) {
    const taken = new Set<string>();
    all = RIVALS.map((_, c) => {
      const dice = diceOf(`${l}${c}`); if (l !== 'fi') return drawSquad(l, dice, NUMBERS.length, taken);
      const own = names(c), looks = drawFaces('fi', own.map((n) => (ABROAD.includes(n) ? 'en' : 'fi')), dice); return own.map((name, i) => ({ name, look: looks[i] }));
    });
    leagues.set(l, all);
  }
  return all;
}
/** Ulkonäkö oman joukkueen vanhalle tallennukselle: aina sama samoista nimistä. Ei vaaleiden rajaa, jotta jo nähty joukkue ei muutu. */
export function giveFaces(cards: Card[]) {
  if (cards.every((c) => validLook(c.look))) return;
  drawFaces('fi', cards.map(() => 'fi'), diceOf(`ulkonäkö${cards.map((c) => c.name).join()}`), null).forEach((v, i) => { cards[i].look = v; });
}
/** Vastustajien nimet ja ulkonäkö valitulle kielelle. Numerot, tähdet ja tilastot säilyvät. */
export const renameRivals = (rivals: Card[][]) => rivals.forEach((cards, c) => { defaultRoster(c).forEach((d, i) => { cards[i].name = d.name; cards[i].look = d.look; }); });
/** Joukkueen alkuperäiset pelaajat. club -1 on oma joukkue, muut RIVALS-listan indeksejä. */
export function defaultRoster(club: number): Card[] {
  const cards = finnish(club); // tähdet lasketaan aina suomenkielisistä nimistä, joten kieli ei muuta tasoa
  if (club < 0) { cards.forEach((c) => { c.look = -1; }); giveFaces(cards); } else people(lang(), (c) => finnish(c).map((q) => q.name))[club].forEach((p, i) => Object.assign(cards[i], p));
  return cards;
}
function finnish(club: number): Card[] {
  const t = club + 1, first = t + Math.floor(t / 2), foreign = new Map([[(t * 3 + 1) % 5, first]]);
  if (t % 2) foreign.set(6 + (t * 2) % 5, first + 1); // joka toisessa joukkueessa kaksi ulkomaalaista
  return withSkills(NUMBERS.map((n, i) => {
    const k = t * 11 + i, abroad = foreign.get(i);
    // Joukkueilla on eri numeroita, maalivahti on aina 1, 30 tai 35
    const number = club < 0 ? n : i === KEEPER_CARD ? [1, 30, 35][t % 3] : n + (((t * 5 + i * 7) % 6) * 10) % 60;
    return blank(abroad === undefined ? `${FIRST[(k * 7 + t) % FIRST.length]} ${surname(t, k)}` : ABROAD[abroad], number);
  }), club);
}

/** Oman joukkueen varapelaajat: eivät pelaa, ellei heitä vaihda kokoonpanoon. Kokoonpano on 11 korttia, joten varapelaajien paikat ovat 11 ja 12. */
export const SUBS = 2;
const SUB_NUMBERS = [19, 27];
/** Arvo listalta eri nimet kokoonpanolle ja varapelaajille. random antaa luvun 0-1. */
export function drawNames(random: () => number = Math.random): string[] {
  const left = [...POOL];
  return [...NUMBERS, ...SUB_NUMBERS].map(() => left.splice(Math.min(left.length - 1, Math.floor(random() * left.length)), 1)[0]);
}

const count = (n: unknown) => (Number.isInteger(n) && (n as number) >= 0 ? (n as number) : 0);
const statsOf = (s: Partial<Card>): Stat => { const out = emptyStat(); for (const k of STATS) out[k] = count(s[k]); return out; };
export const cleanPlayer = (v: unknown, or: string) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 22) : '') || or;
/** Tallennettujen korttien tarkistus: puuttuvat ja vialliset kohdat alkuperäisistä, numerot aina eri. */
export function cleanRoster(v: unknown, club: number): Card[] {
  const saved = Array.isArray(v) ? v : [], base = defaultRoster(club), used = new Set<number>();
  const cards = base.map((d, i) => {
    const s = (typeof saved[i] === 'object' && saved[i] ? saved[i] : {}) as Partial<Card>;
    let number = Number.isInteger(s.number) && s.number! >= 1 && s.number! <= 99 ? s.number! : d.number;
    while (used.has(number)) number = (number % 99) + 1;
    used.add(number);
    return { name: club < 0 ? cleanPlayer(s.name, d.name) : d.name, number, games: count(s.games), skill: d.skill, look: club < 0 ? (validLook(s.look) ? s.look : -1) : d.look, ...statsOf(s) };
  });
  if (club >= 0) return cards; // tietokonejoukkueiden taidot eivät muutu
  giveFaces(cards);
  const kept = cards.map((_, i) => (saved[i] as Partial<Card> | null | undefined)?.skill);
  if (kept.every(validSkill)) { cards.forEach((c, i) => { c.skill = [...kept[i]!]; }); return cards; }
  return withSkills(cards, club);
}
/** Uudet pelaajat omaan joukkueeseen valitulla kielellä: kokoonpano ja varapelaajat. */
export function drawPeople(random: () => number = Math.random): Person[] {
  const size = NUMBERS.length + SUBS;
  if (lang() !== 'fi') return drawSquad(lang(), random, size, new Set(RIVALS.flatMap((_, c) => defaultRoster(c).map((q) => q.name))));
  const names = drawNames(random), looks = drawFaces('fi', names.map(() => 'fi'), random); return names.map((name, i) => ({ name, look: looks[i] }));
}
/** Uusi oma joukkue: 11 pelaajaa ja varapelaajat peräkkäin. */
export function drawTeam(random: () => number = Math.random): Card[] {
  const skills = [...drawOwnSkills(random), ...drawSubSkills(random)], numbers = [...NUMBERS, ...SUB_NUMBERS];
  return drawPeople(random).map((p, i) => ({ ...blank(p.name, numbers[i]), skill: skills[i], look: p.look }));
}
/** Arvo oman joukkueen tähdet uudelleen nimistä: nimet, numerot ja tilastot säilyvät, samoin neljän tähden pelaajat, jos heitä on. forward = neljän tähden hyökkääjän paikka, jos se on määrätty. */
export function redraw(roster: Card[], subs: Card[], forward?: number) {
  const names = roster.map((c) => c.name).join(), top = (from: number, to: number) => { const i = roster.findIndex((c, k) => k >= from && k <= to && c.skill.reduce((a, b) => a + b, 0) === 24); return i < 0 ? undefined : i; };
  const all = [...drawOwnSkills(diceOf(names), forward ?? top(0, 2), top(3, 4)), ...drawSubSkills(diceOf(`vara${names}`))];
  [...roster, ...subs].forEach((c, i) => { c.skill = all[i]; });
}
/** Varapelaajien ulkonäkö vanhaan tallennukseen: vaaleaihoisia, joten joukkueen raja ei ylity. */
const giveSubs = (roster: Card[]) => { const dice = diceOf(`varat${roster.map((c) => c.name).join()}`); return SUB_NUMBERS.map(() => Math.floor(dice() * 2) * 6 + Math.floor(dice() * 6)); };
/** Varapelaajien tarkistus: puuttuvat arvotaan kokoonpanon nimistä, joten vanha tallennus saa aina samat. Numerot eroavat kokoonpanosta. */
export function cleanSubs(v: unknown, roster: Card[]): Card[] {
  const looks = giveSubs(roster), saved = Array.isArray(v) ? v : [], dice = diceOf(`vara${roster.map((c) => c.name).join()}`), names = drawNames(dice).filter((n) => !roster.some((c) => c.name === n)), skills = drawSubSkills(dice), used = new Set(roster.map((c) => c.number));
  return SUB_NUMBERS.map((d, i) => {
    const s = (typeof saved[i] === 'object' && saved[i] ? saved[i] : {}) as Partial<Card>;
    let number = Number.isInteger(s.number) && s.number! >= 1 && s.number! <= 99 ? s.number! : d;
    while (used.has(number)) number = (number % 99) + 1;
    used.add(number);
    return { name: cleanPlayer(s.name, names[i]), number, games: count(s.games), skill: validSkill(s.skill, 11 + i) ? [...s.skill] : skills[i], look: validLook(s.look) ? s.look : looks[i], ...statsOf(s) };
  });
}
/** Vaihda kahden kenttäpelaajan paikat. Paikat 0-10 ovat kokoonpano ja siitä eteenpäin varapelaajat. Maalivahti ei vaihda paikkaa. */
export function swapCards(roster: Card[], subs: Card[], a: number, b: number): boolean {
  if (a === b || a === KEEPER_CARD || b === KEEPER_CARD) return false;
  const all = [...roster, ...subs];
  if (!all[a] || !all[b]) return false;
  [all[a], all[b]] = [all[b], all[a]];
  roster.splice(0, roster.length, ...all.slice(0, roster.length)); subs.splice(0, subs.length, ...all.slice(roster.length));
  return true;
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
    if (s) for (const k of STATS) c[k] += s[k];
  }
}
export function clearStats(cards: Card[]) { for (const c of cards) Object.assign(c, { games: 0 }, emptyStat()); }
/** Sukunimi tulostaululle. */
export const shortName = (name: string) => name.split(' ').at(-1)!;
