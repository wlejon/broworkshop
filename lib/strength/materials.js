// lib/strength/materials.js — what parts are made of: usual values from data sheets. A
// batch, a heat treatment or the way a print was laid can change them much; give your own
// where it matters.
//
//   materialOf('S235'); materialOf('steel'); materialOf({ from: 'PLA', yield: 30 });

// A polished bar bent to and fro: the stress it bears for so many cycles. Steels bear it for ever.
const steel = (tensile) => ({ tensile, endurance: { stress: tensile / 2, cycles: 1e6, forever: true } }), bears = (tensile, stress, cycles) => ({ tensile, endurance: { stress, cycles, forever: false } });

/**
 * E and nu, the stress it stretches for good at (or, where `brittle`, breaks at when pulled) in
 * N/mm2, kg/m3; `also` is what else it is called. For loads that repeat: `tensile`, at which it
 * breaks, and `endurance`; plastics have none here, as theirs goes by heat and speed.
 * Wood and boards are as they are along the grain and indoors: `yield` is what they stand for
 * years, and `creep` how much further they sag by then, as a share of the first sag. `crush` is what
 * a brittle material stands when it is pressed; without it that is taken to be far more than it meets.
 */
export const MATERIALS = {
    'S235': { E: 210000, nu: 0.3, yield: 235, density: 7850, ...steel(360), also: ['steel', 'mild steel', 'structural steel'] },
    'S355': { E: 210000, nu: 0.3, yield: 355, density: 7850, ...steel(490), also: ['high strength steel'] },
    'C45': { E: 210000, nu: 0.3, yield: 340, density: 7850, ...steel(620) },
    '42CrMo4': { E: 210000, nu: 0.3, yield: 650, density: 7850, ...steel(900), also: ['alloy steel'] },
    'stainless 304': { E: 200000, nu: 0.3, yield: 210, density: 7900, ...bears(520, 240, 1e7), also: ['stainless steel', 'stainless', '304 stainless steel'] },
    'aluminium 6061-T6': { E: 69000, nu: 0.33, yield: 240, density: 2700, ...bears(290, 97, 5e8), also: ['aluminium', 'aluminum', 'aluminium 6061', 'aluminum 6061', '6061 aluminium', '6061 aluminum', 'aluminum 6061 t6'] },
    'aluminium 7075-T6': { E: 71000, nu: 0.33, yield: 430, density: 2810, ...bears(500, 159, 5e8), also: ['aluminium 7075', 'aluminum 7075', '7075 aluminium', '7075 aluminum', 'aluminum 7075 t6'] },
    'titanium Ti-6Al-4V': { E: 114000, nu: 0.34, yield: 830, density: 4430, ...bears(900, 500, 1e7), also: ['titanium'] },
    'ductile iron GJS-400': { E: 169000, nu: 0.275, yield: 250, density: 7100, ...bears(400, 195, 1e7), also: ['ductile iron'] },
    'grey iron GJL-250': { E: 110000, nu: 0.26, yield: 165, density: 7200, brittle: true, ...bears(250, 110, 1e7), also: ['cast iron', 'grey iron', 'gray iron'] },
    'brass': { E: 97000, nu: 0.34, yield: 200, density: 8500, ...bears(380, 120, 1e8) },
    'PLA': { E: 3300, nu: 0.36, yield: 45, density: 1240 },
    'PETG': { E: 2100, nu: 0.38, yield: 45, density: 1270 },
    'ABS': { E: 2200, nu: 0.37, yield: 38, density: 1040 },
    'PA12': { E: 1700, nu: 0.39, yield: 45, density: 1010, also: ['nylon', 'polyamide'] },
    'polycarbonate': { E: 2350, nu: 0.37, yield: 62, density: 1200 },
    'acrylic': { E: 3100, nu: 0.37, yield: 65, density: 1190, brittle: true, also: ['pmma', 'plexiglass'] },
    'pine': { E: 11000, nu: 0.3, yield: 16, crush: 16, density: 420, brittle: true, creep: 0.6, also: ['wood', 'wooden', 'timber', 'softwood', 'spruce', 'fir', 'pine wood'] },
    'oak': { E: 11000, nu: 0.3, yield: 21, crush: 21, density: 640, brittle: true, creep: 0.6, also: ['hardwood', 'beech', 'ash wood', 'oak wood'] },
    'plywood': { E: 9000, nu: 0.3, yield: 20, crush: 20, density: 650, brittle: true, creep: 0.8, also: ['ply'] },
    'MDF': { E: 2500, nu: 0.3, yield: 9, crush: 9, density: 740, brittle: true, creep: 2.25, also: ['fibreboard', 'fiberboard'] },
    'chipboard': { E: 1600, nu: 0.3, yield: 5, crush: 5, density: 650, brittle: true, creep: 2.25, also: ['particle board', 'particleboard'] },
};
const plain = (s) => s.toLowerCase().replace(/[-\s]+/g, ' ').trim();

/** Every name a material goes by, as it is said, and the one it has here; the longest first. */
export const SAID = Object.entries(MATERIALS).flatMap(([name, m]) => [name, ...(m.also || [])].map((s) => [plain(s), name])).sort((a, b) => b[0].length - a[0].length);

/** By a name, or { E, nu, yield, density, brittle, tensile, endurance }, or { from: a name, ... } with some of it changed. */
export function materialOf(m) {
    const named = (s) => { const at = SAID.find(([said]) => said === plain(String(s))); if (!at) throw new RangeError(`strength: '${s}' is not one of ${Object.keys(MATERIALS).join(', ')}; or give { E, nu, yield, density }`); const { also, ...k } = MATERIALS[at[1]]; return { name: at[1], ...k }; };
    if (typeof m === 'string') return named(m);
    const { from, ...own } = m || {}, k = { name: 'material', density: 7850, ...(from ? named(from) : {}), ...own };
    if (!(k.E > 0) || !(k.nu >= 0 && k.nu <= 0.45)) throw new RangeError('strength: a material has E above nothing and nu from 0 to 0.45');
    return k;
}
