// lib/chem/elements.js: the elements and their weights.
//
// Standard atomic weights as IUPAC abridges them (g/mol). In brackets: the mass number of the longest-lived isotope, for
// elements that have no standard weight.

import { Q } from '/lib/algebra/num.js';

const LIST = `H Hydrogen 1.008|He Helium 4.0026|Li Lithium 6.94|Be Beryllium 9.0122|B Boron 10.81|C Carbon 12.011|N Nitrogen 14.007|O Oxygen 15.999|F Fluorine 18.998|Ne Neon 20.180
Na Sodium 22.990|Mg Magnesium 24.305|Al Aluminium 26.982|Si Silicon 28.085|P Phosphorus 30.974|S Sulfur 32.06|Cl Chlorine 35.45|Ar Argon 39.95|K Potassium 39.098|Ca Calcium 40.078
Sc Scandium 44.956|Ti Titanium 47.867|V Vanadium 50.942|Cr Chromium 51.996|Mn Manganese 54.938|Fe Iron 55.845|Co Cobalt 58.933|Ni Nickel 58.693|Cu Copper 63.546|Zn Zinc 65.38
Ga Gallium 69.723|Ge Germanium 72.630|As Arsenic 74.922|Se Selenium 78.971|Br Bromine 79.904|Kr Krypton 83.798|Rb Rubidium 85.468|Sr Strontium 87.62|Y Yttrium 88.906|Zr Zirconium 91.224
Nb Niobium 92.906|Mo Molybdenum 95.95|Tc Technetium [97]|Ru Ruthenium 101.07|Rh Rhodium 102.91|Pd Palladium 106.42|Ag Silver 107.87|Cd Cadmium 112.41|In Indium 114.82|Sn Tin 118.71
Sb Antimony 121.76|Te Tellurium 127.60|I Iodine 126.90|Xe Xenon 131.29|Cs Caesium 132.91|Ba Barium 137.33|La Lanthanum 138.91|Ce Cerium 140.12|Pr Praseodymium 140.91|Nd Neodymium 144.24
Pm Promethium [145]|Sm Samarium 150.36|Eu Europium 151.96|Gd Gadolinium 157.25|Tb Terbium 158.93|Dy Dysprosium 162.50|Ho Holmium 164.93|Er Erbium 167.26|Tm Thulium 168.93|Yb Ytterbium 173.05
Lu Lutetium 174.97|Hf Hafnium 178.49|Ta Tantalum 180.95|W Tungsten 183.84|Re Rhenium 186.21|Os Osmium 190.23|Ir Iridium 192.22|Pt Platinum 195.08|Au Gold 196.97|Hg Mercury 200.59
Tl Thallium 204.38|Pb Lead 207.2|Bi Bismuth 208.98|Po Polonium [209]|At Astatine [210]|Rn Radon [222]|Fr Francium [223]|Ra Radium [226]|Ac Actinium [227]|Th Thorium 232.04
Pa Protactinium 231.04|U Uranium 238.03|Np Neptunium [237]|Pu Plutonium [244]|Am Americium [243]|Cm Curium [247]|Bk Berkelium [247]|Cf Californium [251]|Es Einsteinium [252]|Fm Fermium [257]
Md Mendelevium [258]|No Nobelium [259]|Lr Lawrencium [262]|Rf Rutherfordium [267]|Db Dubnium [268]|Sg Seaborgium [269]|Bh Bohrium [270]|Hs Hassium [269]|Mt Meitnerium [277]|Ds Darmstadtium [281]
Rg Roentgenium [282]|Cn Copernicium [285]|Nh Nihonium [286]|Fl Flerovium [290]|Mc Moscovium [290]|Lv Livermorium [293]|Ts Tennessine [294]|Og Oganesson [294]`;

/** By symbol: { symbol, name, number, weight (an exact fraction), rough (it is only a mass number) }. */
export const ELEMENTS = new Map(LIST.split(/[|\n]/).map((s, i) => {
    const [symbol, name, w] = s.trim().split(' '), rough = w[0] === '[';
    return [symbol, { symbol, name, number: i + 1, weight: Q.from(rough ? w.slice(1, -1) : w), rough }];
}));

const MASSES = new Map(`1H 1.007825 2H 2.014102 3H 3.016049 3He 3.016029 4He 4.002603 6Li 6.015123 7Li 7.016003 10B 10.012937 11B 11.009305 12C 12 13C 13.003355 14C 14.003242 14N 14.003074
15N 15.000109 16O 15.994915 17O 16.999132 18O 17.999160 18F 18.000937 19F 18.998403 23Na 22.989769 31P 30.973762 32P 31.973908 32S 31.972071 34S 33.967867 35S 34.969032 35Cl 34.968853
37Cl 36.965903 40K 39.963998 57Fe 56.935393 60Co 59.933816 79Br 78.918338 81Br 80.916290 90Sr 89.907730 99Tc 98.906251 127I 126.904472 131I 130.906126 137Cs 136.907089 235U 235.043930
238U 238.050788 239Pu 239.052164`.split(/\s+/).reduce((list, w, i, all) => (i % 2 ? [...list, [all[i - 1], Q.from(w)]] : list), []));

/** The weight of an atom, of one isotope where `iso` is its mass number: { weight, rough }. Isotopes not listed here weigh their mass number. */
export function weightOf(symbol, iso = 0) {
    const e = ELEMENTS.get(symbol);
    if (!iso) return { weight: e.weight, rough: e.rough };
    const m = MASSES.get(`${iso}${symbol}`);
    return { weight: m || Q.of(BigInt(iso)), rough: !m };
}

const set = (s) => new Set(s.split(' '));
export const HALOGENS = set('F Cl Br I At'), ALKALI = set('Li Na K Rb Cs Fr'), EARTHS = set('Be Mg Ca Sr Ba Ra');
export const NONMETALS = set('H He B C N O F Ne Si P S Cl Ar As Se Br Kr Te I Xe At Rn');
