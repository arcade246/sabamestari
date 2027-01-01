// Pelaajien nimet ja ulkonäkö: kunkin maan nimilistat, joukkueen kansallisuudet sekä ihon ja hiusten väri.
import type { Lang } from './lang.ts';

/** Etunimet ja sukunimet maittain. Nimet ovat keksittyjä yhdistelmiä, eikä listoilla ole tunnettujen huippupelaajien sukunimiä. */
export const NATIONS: Record<Lang, { first: string; last: string }> = {
  fi: {
    first: 'Aleksi Joonas Eetu Ville Antti Mikael Juho Lauri Niko Otto Samuli Tuomas Kalle Henri Arttu Janne Veeti Roope Matias Jere Oskari Elias Tatu Valtteri Risto Miika Jesse Teemu Olli Santeri',
    last: 'Rantala Kivelä Suomela Hakkarainen Lehtola Koskela Vainio Pesonen Saarela Tuominen Ahola Karppinen Mustonen Nurmela Heikura Laaksonen Rautio Kettunen Ojala Partanen Salmela Harju Tiainen Kuusela Poutanen Hietala Vuorela Lampinen Seppälä Jokela ' +
      'Toivola Hämäläinen Niskanen Luoma Karvonen Peltola Rissanen Haapala Kinnunen Vesala Juntunen Koivula Lappalainen Hirvelä Pulkkinen Kangas Moilanen Uotila Honkala Mattila',
  },
  sv: {
    first: 'Oskar Viktor Elias Filip Gustav Anton Ludvig Axel Isak Hugo Albin Melker Nils Jonatan Simon Jesper Marcus Erik Fredrik Mattias Tobias Henrik Joakim Adam Arvid Edvin Sixten Kasper Vilgot Love Sebastian David Samuel Rasmus Olle Pontus Andreas William Theodor Noel',
    last: 'Bergqvist Sandberg Nordahl Wikland Hallgren Åkerholm Fjällström Ekelöf Rosenquist Stenmarker Sjölander Lindqvister Granlund Björkman Åsberg Dahlbom Ekdahl Forsman Grönvall Hagström Holmgren Kjellberg Lindahl Lundholm Malmsten Norling Nyberg Näslund Oldberg Palmgren ' +
      'Rydberg Rönnqvist Sahlin Sandell Skoglund Stenberg Strandberg Sundell Söderlund Tallroth Thorell Törnqvist Uddberg Vallgren Vestberg Vikström Wallander Westerlund Wetterholm Zetterlund Åhlander Åkerlund Åström Älvgren Öberg Österman Almqvist Alsterdal Backman Bergvall ' +
      'Blomgren Bodén Borgström Brolund Carlgren Cederholm Dahlqvist Edlund Ekberg Eklund Ekström Elmgren Engdahl Falkman Flodin Fagerlund Forsberg Fransson Frisk Gustavsson Hallberg Hammarlund Hedberg Hellström Hermansson Hjortsberg Holmqvist Hultgren Håkansson Högberg ' +
      'Isaksson Jakobsson Jernberg Jonasson Karlberg Klingborg Kullberg Källström Lagerqvist Landin Leander Liljegren Lindblad Lindgren Linder Ljungberg Lundell Lövgren Markström Mattsson Melander Moberg Molander Nordin Nordlund Norrby Nygren Nylander Nyström Odelberg Olander ' +
      'Persson Ringqvist Rosell Roslund Sandgren Selander Sjöberg Sjölin Ståhlberg Stålnacke Svanberg Svedlund Söderqvist Tegnér Tornberg Wahlgren Wallin Wennberg Wester Widell Winberg Åberg',
  },
  cs: {
    first: 'Tomáš Ondřej Jakub Pavel Radek Filip Vojtěch Michal Lukáš Petr Martin Jan David Daniel Matěj Adam Marek Jiří Josef Karel Václav Dominik Štěpán Šimon Kryštof Vít Aleš Roman Milan Zdeněk Libor Patrik Robin Richard Antonín Jaroslav Luboš Dušan Kamil Hynek',
    last: 'Hruška Malík Vrbický Doležel Smetánka Stránický Hradil Kopřivka Bezděkov Havelka Bartoš Blažek Brabec Bureš Čapek Čermák Daněk Dlouhý Dostál Drábek Dušek Fiala Fišer Formánek Franěk Hájek Hanák Hanuš Havlíček Hejduk Holeček Holub Horáček Hrdlička Hrubý ' +
      'Janda Janeček Jaroš Javůrek Jedlička Jelínek Ježek Jirásek Kadlec Kalina Kašpar Klíma Kocián Kolář Konečný Kopecký Kořínek Kos Koubek Koutný Kovařík Kozák Krátký Krejčí Kříž Kubát Kubíček Kučera Lacina Liška Louda Macháček Mach Mareš Mašek Matějka Matoušek ' +
      'Michálek Mikeš Moravec Mráz Musil Navrátil Novotný Nedvěd Ondráček Pařízek Pátek Pavlíček Pecha Pelikán Pešek Pilař Plachý Podzimek Pokorný Polák Pospíšil Prokop Přikryl Ptáček Radil Rezek Rybář Říha Sedláček Sedlák Severa Skála Sládek Slavík Sobotka Soukup Souček ' +
      'Staněk Straka Strnad Suchánek Svoboda Sýkora Šafránek Šebesta Šimek Šindelář Škoda Šmíd Špaček Šťastný Šulc Tesař Tichý Toman Trnka Tůma Urban Vacek Valenta Vaněk Vávra Vítek Vlček Vojáček Voráček Vrána Zahradník Zajíček Zelenka Zeman Zíka Žák Želený',
  },
  en: {
    first: 'Liam Noah Callum Ethan Owen Harry Oliver Jack Charlie Thomas George James Alfie Joshua William Daniel Samuel Joseph Archie Lewis Ryan Connor Jamie Dylan Rhys Gareth Ewan Angus Finlay Nathan Toby Elliot Miles Marcus Isaac Reece Aaron Jordan Kieran Theo',
    last: 'Ashcombe Fairbanks Wetherby Marlowe Hartfield Aldridge Appleby Ashworth Atherton Bagshaw Bainbridge Barlow Barrington Beckwith Bellamy Blackwood Blakeley Bramwell Bridger Brierley Brockman Burnside Calloway Cartwright Chadwick Chilton Clayborne Clifton Coldwell Copeland ' +
      'Cranfield Crawley Crossley Dalton Danbury Darnell Davenport Dearing Denholm Dewhurst Drayton Dunmore Eastwick Eccleston Edgerton Ellwood Elsworth Farnham Fenwick Fielding Fletcher Foxley Garside Gladwin Glenister Goodwin Granger Greenhalgh Grimshaw Hadley Haldane Halliwell ' +
      'Hargrove Harwood Haverford Hawthorne Haywood Hepworth Hollis Holroyd Huxley Ingram Jarrett Kendall Kingsley Kirkby Langley Lathbury Lockwood Longden Lowell Lyndon Mallory Marsden Mayfield Merrick Middleton Milburn Millward Moorcroft Nethercott Newcombe Northwood Norwell ' +
      'Oakley Ormerod Osgood Oxley Pemberton Penrose Pickering Prescott Quinlan Radcliffe Radford Ramsden Ravensdale Redfern Ridley Rockwell Rowntree Rushton Rutherford Saxby Selwyn Shackleton Sheffield Sherwood Sinclair Somerby Stanfield Stanhope Stanton Stockdale Stratton Sutcliffe ' +
      'Swinburn Tattersall Templeton Thackeray Thornbury Tilbury Townsend Tremayne Underwood Upton Vickers Wainwright Wakefield Walford Warburton Westbrook Whitaker Whitfield Whitmore Winslow Winterton Woodhouse Woolridge Wycliffe Yardley Yates',
  },
  fr: {
    first: 'Antoine Baptiste Clément Damien Émile Étienne Fabien Florian Gabriel Guillaume Hugo Jérôme Julien Kévin Laurent Léo Louis Lucas Mathieu Maxime Nathan Nicolas Olivier Paul Pierre Quentin Raphaël Rémi Romain Sacha Samuel Simon Théo Thibault Thomas Tristan Valentin Victor Vincent Yann',
    last: 'Aubertin Barbier Beaumont Bellanger Berger Bertrand Besson Blanchard Boisvert Bonneau Bouchet Boulanger Bourdin Bousquet Boyer Bruneau Carpentier Caron Chabert Chambon Charpentier Chartier Chauvin Chevalier Clavel Collet Colombier Cordier Courtois Cousin ' +
      'Dalmasso Daubigny Delacourt Delamare Delaunay Delorme Desbois Descamps Desmoulins Devaux Dubreuil Duchêne Dufour Dumoulin Dupré Durieux Duval Esnault Fabre Faucher Favier Fleury Fontaine Forestier Foucher Fournier Gaillard Garnier Gauthier Gilbert Girardin Godard ' +
      'Grandjean Granger Guérin Guichard Guillot Hamelin Hébert Huguet Jacquemin Jacquet Jolivet Joubert Jourdain Labbé Lacombe Lacroix Lafarge Lambert Langlois Laporte Laroche Lavigne Lebreton Leclerc Lecomte Lefort Legrand Lemaire Lemoine Leroux Lesage Letellier ' +
      'Maillard Mallet Marchand Maréchal Marville Masson Mercier Meunier Michaud Monnier Montagne Moreau Morel Morvan Moulin Navarre Neveu Noblet Pasquier Payet Pelletier Perrin Perrot Picard Pichon Poirier Poulain Prévost Raynaud Renard Renaud Richaud Rivière Rocher Rousseau ' +
      'Roussel Sabatier Salmon Sauvage Seguin Serrano Tessier Texier Thévenet Toussaint Vacher Vallet Vasseur Verdier Vernier Vidal Villard Vincennes Voisin Zimmer',
  },
  de: {
    first: 'Jonas Dominik Lukas Felix Maximilian Paul Leon Finn Tim Jan Niklas Moritz Philipp Tobias Florian Sebastian Fabian Benjamin Alexander Julian Simon Johannes Matthias Christian Stefan Andreas Marcel Kevin Erik Henning Hannes Malte Ole Torben Sven Till Konstantin Oskar Emil Anton',
    last: 'Brunnhofer Wolfsgruber Ackermann Albrecht Arndt Bachmann Baumgart Bergmann Biermann Blumenthal Böttcher Brandt Breuer Brinkmann Buchholz Burkhardt Busch Dietrich Döring Drescher Ebeling Eckert Eggers Ehlers Eichhorn Engelhardt Falkenberg Feldmann Fiedler Fleischer Förster ' +
      'Frank Freitag Friedrich Fröhlich Fuhrmann Gärtner Gebhardt Geiger Gerlach Göbel Götz Grabowski Grünwald Haase Hagedorn Hansen Hartmann Haupt Heidenreich Heinemann Heinrich Henkel Hennig Herbst Herzog Hildebrandt Hinrichs Hoffmann Holzer Hübner Jäger Jahn Janssen ' +
      'Jürgens Kaiser Keil Kellermann Kessler Kirchner Klingenberg Knoll Koch Köhler Kowalski Kramer Kröger Krüger Kühn Kunze Lange Lehmann Lindemann Lorenz Ludwig Lüders Marquardt Martens Maurus Meinhardt Menzel Mertens Michels Möller Naumann Neubauer Neumann Nickel Oppermann ' +
      'Ostermann Pfeiffer Pohl Preuss Quandt Rademacher Radtke Reichelt Reinhardt Renner Richter Riedel Rohde Rosenthal Rothe Rudolph Sander Sauer Schilling Schlüter Schreiber Schröder Schubert Schulte Schumann Schwarz Seidel Seifert Siebert Sommer Stahl Steinbach Steiner Stolz ' +
      'Straub Strauch Thiele Thomsen Trautmann Ulrich Urban Vogel Vogt Volkmann Wagner Walther Weidner Weigel Wendt Werner Wiegand Winkler Wittmann Wolff Wulf Ziegler Zimmermann',
  },
  ch: {
    first: 'Marco Luca Reto Beat Urs Sandro Nico Fabio Silvan Dario Noah Livio Remo Andrin Gian Flurin Yannick Joel Patrick Pascal Michael Roger Thomas Simon Kilian Lars Jan Raphael Severin Cyrill Dominic Janis Elia Nils Loris Mauro Ramon Tobias Valentin Matteo',
    last: 'Zellweger Steinegger Hürlimann Ammersinn Bellinzoni Kaltenbach Abegglen Aebischer Aeschlimann Affolter Ambühl Amstutz Andermatt Anliker Bachofen Balmer Baumberger Baumgartner Berchtold Bieri Bigler Blaser Blattner Blumer Böhlen Bolliger Bosshard Brändli Briner Brügger ' +
      'Brunner Bucher Bühler Bühlmann Burgener Burri Caduff Capaul Cathomas Dätwyler Dubach Egger Eggimann Egli Eichenberger Emmenegger Fankhauser Fässler Felber Flückiger Frauchiger Frischknecht Fuhrer Furrer Gasser Gerber Germann Gfeller Gisler Glauser Gnägi Grossenbacher ' +
      'Gubler Gurtner Gygax Hadorn Häberli Hächler Häfliger Hänni Hauenstein Hauser Hess Hirschi Hodler Hofstetter Hösli Huber Hunziker Imboden Imhof Iseli Jaggi Jenni Joss Kälin Kaufmann Kägi Knecht Kobelt Küng Kunz Küttel Läderach Lanz Lehner Leuenberger Leutwyler Lienhard ' +
      'Liechti Locher Lüscher Lüthi Marti Matter Mettler Michel Moser Mühlemann Näf Niederberger Niggli Nussbaumer Nydegger Oberholzer Odermatt Oswald Pfister Portmann Probst Räber Ramseier Reber Regli Rickli Ritschard Rohner Röthlisberger Rüfenacht Ryser Salzmann Schärer ' +
      'Schläpfer Schneeberger Schnyder Schwander Schwegler Siegenthaler Sprecher Stalder Stämpfli Stauffer Steffen Stettler Streit Strub Stucki Studer Suter Tanner Thommen Trachsel Tschanz Tschudi Uehlinger Vetsch Vonlanthen Wäfler Walser Wehrli Widmer Wüthrich Wyss Zbinden Zeller Zgraggen Zimmerli Zumstein',
  },
};
const lists = new Map<Lang, { first: string[]; last: string[] }>();
const listOf = (l: Lang) => { let q = lists.get(l); if (!q) lists.set(l, (q = { first: NATIONS[l].first.split(' '), last: NATIONS[l].last.split(' ') })); return q; };

type Dice = () => number;
const pick = <T>(list: readonly T[], random: Dice): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
/** Arvo indeksi painojen mukaan. */
const weigh = (weights: readonly number[], random: Dice) => { let r = random() * weights.reduce((a, b) => a + b, 0); const i = weights.findIndex((w) => (r -= w) < 0); return i < 0 ? weights.length - 1 : i; };
const LINEUP = 11, ABROAD_MAX = 3;

/** Joukkueen kansallisuudet: 8-10 pelaajaa on kielen omasta maasta. Joukossa on 1-2 suomalaista, 1-2 ruotsalaista ja enintään yksi muu. Varapelaajat ovat omasta maasta. */
export function drawNations(home: Lang, random: Dice, size = LINEUP): Lang[] {
  const guests: Lang[] = [];
  for (const l of ['fi', 'sv'] as Lang[]) if (l !== home) guests.push(l);
  if (random() < 0.4) guests.push(pick(guests, random)); // toinen suomalainen tai ruotsalainen
  if (guests.length < ABROAD_MAX && random() < 0.5) guests.push(pick((['en', 'cs', 'fr', 'de', 'ch'] as Lang[]).filter((l) => l !== home), random));
  const out = Array<Lang>(size).fill(home), free = Array.from({ length: LINEUP }, (_, i) => i);
  for (const g of guests) out[free.splice(Math.min(free.length - 1, Math.floor(random() * free.length)), 1)[0]] = g;
  return out;
}
/** Nimet kansallisuuksille: joukkueessa eri sukunimet, eikä yksikään nimi ole joukossa taken. */
export function drawNamesFor(from: Lang[], random: Dice, taken: Set<string> = new Set()): string[] {
  const used = new Set<string>();
  return from.map((l) => {
    const { first, last } = listOf(l); let name = '', family = '';
    for (let k = 0; k < 200; k++) { family = pick(last, random); name = `${pick(first, random)} ${family}`; if (!used.has(family) && !taken.has(name)) break; }
    used.add(family); taken.add(name); return name;
  });
}

/** Ihon sävyt vaaleasta tummaan: kaksi ensimmäistä ovat vaaleita. */
export const SKINS = [0xf2bf98, 0xe3a77f, 0x9a6440, 0x6f4429];
export const HAIRS = [0x4a2f1c, 0xd9a94e, 0x1f1b22, 0x7b4a24, 0xa8442a, 0xefd28a];
export const DARK = 2, BLOND = [1, 5];
/** Ulkonäkö yhtenä lukuna: iho ja hiukset. */
export const lookOf = (skin: number, hair: number) => skin * HAIRS.length + hair;
export const skinOf = (look: number) => Math.floor(look / HAIRS.length), hairOf = (look: number) => look % HAIRS.length;
export const validLook = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < SKINS.length * HAIRS.length;
/** Montako tummaihoista joukkueessa on kunkin kielen pelissä: painot luvuille 0, 1, 2 ja 3. */
const DARKS: Record<Lang, number[]> = { fi: [6, 4], sv: [6, 4], cs: [7, 3], en: [2, 5, 2, 1], de: [2, 5, 2, 1], ch: [2, 5, 2, 1], fr: [2, 5, 2, 1] };
/** Hiusten värien painot HAIRS-järjestyksessä muunkielisissä peleissä: suomalaisista ja ruotsalaisista noin puolet on vaaleita, muista noin viidennes. */
const NORTH = [18, 30, 7, 19, 5, 21], SOUTH = [33, 15, 20, 22, 5, 5];
/** Suomen- ja ruotsinkielisessä pelissä vaaleiden määrä arvotaan joukkueelle: painot luvuille 0, 1, 2, 3 ja 4. Suomessa 1-3, ruotsissa 2-4. Muiden väri on REST-painoista, joissa punaruskeita on noin yksi joukkueessa. */
const BLONDS: Partial<Record<Lang, number[]>> = { fi: [0, 1, 2, 1, 0], sv: [0, 0, 1, 2, 1] }, REST = [36, 0, 24, 28, 12, 0];
/** Ulkonäkö pelaajille. limit = vaaleiden määrän painot, null = ei rajaa. Tummaihoisuus arvotaan erikseen, eikä se riipu nimestä, paikasta tai tähdistä. */
export function drawFaces(home: Lang, from: Lang[], random: Dice, limit = BLONDS[home] ?? null): number[] {
  const dark = new Set<number>(), free = from.map((_, i) => i);
  for (let n = weigh(DARKS[home], random); n > 0; n--) dark.add(free.splice(Math.min(free.length - 1, Math.floor(random() * free.length)), 1)[0]);
  const weights = (l: Lang) => (limit ? REST : l === 'fi' || l === 'sv' ? NORTH : SOUTH);
  const faces = from.map((l, i) => (dark.has(i) ? lookOf(DARK + weigh([1, 1], random), weigh([1, 0, 4], random)) : lookOf(weigh([2, 1], random), weigh(weights(l), random))));
  if (limit) for (let n = weigh(limit, random); n > 0; n--) { // free = vaaleaihoiset, joita ei ole vielä valittu
    const [i] = free.splice(Math.min(free.length - 1, Math.floor(random() * free.length)), 1); faces[i] = lookOf(skinOf(faces[i]), BLOND[weigh([3, 2], random)]);
  }
  return faces;
}

export type Person = { name: string; look: number };
/** Uusi pelaajajoukko valitulla kielellä. Suomenkieliset nimet tulevat pelaajalistalta (players.ts). */
export function drawSquad(home: Lang, random: Dice, size = LINEUP, taken?: Set<string>): Person[] {
  const from = drawNations(home, random, size), names = drawNamesFor(from, random, taken), faces = drawFaces(home, from, random);
  return names.map((name, i) => ({ name, look: faces[i] }));
}
