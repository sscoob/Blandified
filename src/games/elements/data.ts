// All 118 IUPAC-confirmed chemical elements.
// Mass: IUPAC abridged standard atomic weight; [n] = mass number of the longest-lived isotope.
// Category follows the common periodic-table classification used in classrooms.

export type ElementCategory =
  | 'alkali-metal'
  | 'alkaline-earth-metal'
  | 'transition-metal'
  | 'post-transition-metal'
  | 'metalloid'
  | 'reactive-nonmetal'
  | 'noble-gas'
  | 'lanthanide'
  | 'actinide'
  | 'unknown';

export type ElementPhase = 'Solid' | 'Liquid' | 'Gas' | 'Unknown';

export interface ChemElement {
  id: string; // lowercase symbol
  number: number;
  symbol: string;
  name: string;
  mass: string;
  category: ElementCategory;
  period: number; // 1..7
  group: number | null; // 1..18, null for the f-block (lanthanides/actinides)
  phase: ElementPhase; // at room temperature (about 20 °C) and 1 atm
  level: 1 | 2 | 3;
  aliases?: readonly string[];
}

export const CATEGORY_LABEL: Record<ElementCategory, string> = {
  'alkali-metal': 'Alkali metal',
  'alkaline-earth-metal': 'Alkaline earth metal',
  'transition-metal': 'Transition metal',
  'post-transition-metal': 'Post-transition metal',
  metalloid: 'Metalloid',
  'reactive-nonmetal': 'Reactive nonmetal',
  'noble-gas': 'Noble gas',
  lanthanide: 'Lanthanide',
  actinide: 'Actinide',
  unknown: 'Unknown properties',
};

// number|symbol|name|mass
const RAW = `1|H|Hydrogen|1.008
2|He|Helium|4.0026
3|Li|Lithium|6.94
4|Be|Beryllium|9.0122
5|B|Boron|10.81
6|C|Carbon|12.011
7|N|Nitrogen|14.007
8|O|Oxygen|15.999
9|F|Fluorine|18.998
10|Ne|Neon|20.180
11|Na|Sodium|22.990
12|Mg|Magnesium|24.305
13|Al|Aluminium|26.982
14|Si|Silicon|28.085
15|P|Phosphorus|30.974
16|S|Sulfur|32.06
17|Cl|Chlorine|35.45
18|Ar|Argon|39.95
19|K|Potassium|39.098
20|Ca|Calcium|40.078
21|Sc|Scandium|44.956
22|Ti|Titanium|47.867
23|V|Vanadium|50.942
24|Cr|Chromium|51.996
25|Mn|Manganese|54.938
26|Fe|Iron|55.845
27|Co|Cobalt|58.933
28|Ni|Nickel|58.693
29|Cu|Copper|63.546
30|Zn|Zinc|65.38
31|Ga|Gallium|69.723
32|Ge|Germanium|72.630
33|As|Arsenic|74.922
34|Se|Selenium|78.971
35|Br|Bromine|79.904
36|Kr|Krypton|83.798
37|Rb|Rubidium|85.468
38|Sr|Strontium|87.62
39|Y|Yttrium|88.906
40|Zr|Zirconium|91.224
41|Nb|Niobium|92.906
42|Mo|Molybdenum|95.95
43|Tc|Technetium|[98]
44|Ru|Ruthenium|101.07
45|Rh|Rhodium|102.91
46|Pd|Palladium|106.42
47|Ag|Silver|107.87
48|Cd|Cadmium|112.41
49|In|Indium|114.82
50|Sn|Tin|118.71
51|Sb|Antimony|121.76
52|Te|Tellurium|127.60
53|I|Iodine|126.90
54|Xe|Xenon|131.29
55|Cs|Caesium|132.91
56|Ba|Barium|137.33
57|La|Lanthanum|138.91
58|Ce|Cerium|140.12
59|Pr|Praseodymium|140.91
60|Nd|Neodymium|144.24
61|Pm|Promethium|[145]
62|Sm|Samarium|150.36
63|Eu|Europium|151.96
64|Gd|Gadolinium|157.25
65|Tb|Terbium|158.93
66|Dy|Dysprosium|162.50
67|Ho|Holmium|164.93
68|Er|Erbium|167.26
69|Tm|Thulium|168.93
70|Yb|Ytterbium|173.05
71|Lu|Lutetium|174.97
72|Hf|Hafnium|178.49
73|Ta|Tantalum|180.95
74|W|Tungsten|183.84
75|Re|Rhenium|186.21
76|Os|Osmium|190.23
77|Ir|Iridium|192.22
78|Pt|Platinum|195.08
79|Au|Gold|196.97
80|Hg|Mercury|200.59
81|Tl|Thallium|204.38
82|Pb|Lead|207.2
83|Bi|Bismuth|208.98
84|Po|Polonium|[209]
85|At|Astatine|[210]
86|Rn|Radon|[222]
87|Fr|Francium|[223]
88|Ra|Radium|[226]
89|Ac|Actinium|[227]
90|Th|Thorium|232.04
91|Pa|Protactinium|231.04
92|U|Uranium|238.03
93|Np|Neptunium|[237]
94|Pu|Plutonium|[244]
95|Am|Americium|[243]
96|Cm|Curium|[247]
97|Bk|Berkelium|[247]
98|Cf|Californium|[251]
99|Es|Einsteinium|[252]
100|Fm|Fermium|[257]
101|Md|Mendelevium|[258]
102|No|Nobelium|[259]
103|Lr|Lawrencium|[266]
104|Rf|Rutherfordium|[267]
105|Db|Dubnium|[268]
106|Sg|Seaborgium|[269]
107|Bh|Bohrium|[270]
108|Hs|Hassium|[269]
109|Mt|Meitnerium|[278]
110|Ds|Darmstadtium|[281]
111|Rg|Roentgenium|[282]
112|Cn|Copernicium|[285]
113|Nh|Nihonium|[286]
114|Fl|Flerovium|[289]
115|Mc|Moscovium|[290]
116|Lv|Livermorium|[293]
117|Ts|Tennessine|[294]
118|Og|Oganesson|[294]`;

const ALKALI = new Set([3, 11, 19, 37, 55, 87]);
const ALKALINE = new Set([4, 12, 20, 38, 56, 88]);
const NONMETAL = new Set([1, 6, 7, 8, 9, 15, 16, 17, 34, 35, 53]);
const NOBLE = new Set([2, 10, 18, 36, 54, 86]);
const METALLOID = new Set([5, 14, 32, 33, 51, 52, 85]);
const POST_TRANSITION = new Set([13, 31, 49, 50, 81, 82, 83, 84]);
const GASES = new Set([1, 2, 7, 8, 9, 10, 17, 18, 36, 54, 86]);
const LIQUIDS = new Set([35, 80]);
// Common elements most people meet in school, plus famous metals.
const LEVEL_ONE_EXTRA = new Set([47, 50, 53, 54, 78, 79, 80, 82, 86, 92]);

const ALIASES: Record<number, readonly string[]> = {
  13: ['Aluminum'],
  16: ['Sulphur'],
  55: ['Cesium'],
};

function categoryOf(n: number): ElementCategory {
  if (ALKALI.has(n)) return 'alkali-metal';
  if (ALKALINE.has(n)) return 'alkaline-earth-metal';
  if (NONMETAL.has(n)) return 'reactive-nonmetal';
  if (NOBLE.has(n)) return 'noble-gas';
  if (METALLOID.has(n)) return 'metalloid';
  if (POST_TRANSITION.has(n)) return 'post-transition-metal';
  if (n >= 57 && n <= 71) return 'lanthanide';
  if (n >= 89 && n <= 103) return 'actinide';
  if (n >= 109) return 'unknown';
  return 'transition-metal';
}

export function positionOf(n: number): { period: number; group: number | null } {
  if (n === 1) return { period: 1, group: 1 };
  if (n === 2) return { period: 1, group: 18 };
  const blocks: Array<[number, number, number]> = [
    // [first, last, period]
    [3, 10, 2],
    [11, 18, 3],
    [19, 36, 4],
    [37, 54, 5],
    [55, 86, 6],
    [87, 118, 7],
  ];
  for (const [first, last, period] of blocks) {
    if (n < first || n > last) continue;
    const offset = n - first;
    if (period <= 3) {
      return { period, group: offset < 2 ? offset + 1 : offset + 11 };
    }
    if (period <= 5) return { period, group: offset + 1 };
    // Periods 6-7: s-block (2), f-block (15, incl. La/Ac), then groups 4..18
    if (offset < 2) return { period, group: offset + 1 };
    if (offset < 17) return { period, group: null };
    return { period, group: offset - 17 + 4 };
  }
  throw new Error(`Invalid atomic number ${n}`);
}

export const ELEMENTS: readonly ChemElement[] = RAW.split('\n').map((line) => {
  const [num, symbol, name, mass] = line.split('|') as [string, string, string, string];
  const number = Number(num);
  const { period, group } = positionOf(number);
  const level: 1 | 2 | 3 =
    number <= 36 || LEVEL_ONE_EXTRA.has(number)
      ? 1
      : (number >= 57 && number <= 71) || number >= 89
        ? 3
        : 2;
  const element: ChemElement = {
    id: symbol.toLowerCase(),
    number,
    symbol,
    name,
    mass,
    category: categoryOf(number),
    period,
    group,
    phase: GASES.has(number) ? 'Gas' : LIQUIDS.has(number) ? 'Liquid' : number >= 100 ? 'Unknown' : 'Solid',
    level,
  };
  const aliases = ALIASES[number];
  if (aliases) element.aliases = aliases;
  return element;
});

export const ELEMENT_BY_ID = new Map(ELEMENTS.map((e) => [e.id, e]));

/** Grid position for an 18-column table with the f-block in two rows below (rows 9 and 10). */
export function tableCell(e: ChemElement): { row: number; col: number } {
  if (e.group !== null) return { row: e.period, col: e.group };
  const first = e.period === 6 ? 57 : 89;
  return { row: e.period === 6 ? 9 : 10, col: 3 + (e.number - first) };
}
