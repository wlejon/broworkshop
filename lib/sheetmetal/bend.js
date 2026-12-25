// lib/sheetmetal/bend.js — how a sheet bends: how much of it goes into a bend, how tight
// it may be, and what the press needs.

const RAD = Math.PI / 180;

/** kg/m3, tensile strength in N/mm2, and the tightest inner radius as a share of the thickness. */
export const MATERIALS = {
    'steel': { density: 7850, tensile: 330, tightest: 0.5 },
    'galvanised steel': { density: 7850, tensile: 330, tightest: 1 },
    'stainless steel': { density: 7900, tensile: 600, tightest: 1 },
    'aluminium 5754': { density: 2670, tensile: 220, tightest: 1 },
    'aluminium 6061-T6': { density: 2700, tensile: 310, tightest: 3 },
    'copper': { density: 8940, tensile: 240, tightest: 0.5 },
    'brass': { density: 8500, tensile: 370, tightest: 0.5 },
};

export function materialOf(m) {
    if (typeof m === 'string') {
        if (!MATERIALS[m]) throw new RangeError(`sheetmetal: '${m}' is not a material that is known: ${Object.keys(MATERIALS).join(', ')}, or { density, tensile, tightest }`);
        return { name: m, ...MATERIALS[m] };
    }
    return { name: 'sheet', ...MATERIALS.steel, ...m };
}

/** Where in the thickness the sheet keeps its length, from the inside, as a share of it: DIN 6935 for a bend in the open die. */
export const kFactor = (radius, thickness) => Math.max(0, Math.min(0.5, (0.65 + 0.5 * Math.log10(radius / thickness)) / 2));

/** The length of sheet in a bend. */
export const allowanceOf = (angle, radius, thickness, k) => angle * RAD * (radius + k * thickness);

/** From where the outer faces would meet to where the bend begins; past a right angle, from the bend's furthest reach. */
export const setbackOf = (angle, radius, thickness) => (radius + thickness) * (angle < 90 ? Math.tan(angle * RAD / 2) : 1);

/**
 * What a shop's own table says: rows of { radius, angle, thickness (any when left out), and
 * allowance or deduction }. Between two angles, and from none, it is in proportion; null
 * where the table has no such radius or does not go so far.
 */
export function fromTable(table, angle, radius, thickness) {
    const rows = (table || []).filter((r) => Math.abs(r.radius - radius) < 1e-6 && (r.thickness === undefined || Math.abs(r.thickness - thickness) < 1e-6))
        .map((r) => ({ angle: r.angle, value: r.allowance !== undefined ? r.allowance : 2 * setbackOf(r.angle, radius, thickness) - r.deduction })).sort((a, b) => a.angle - b.angle);
    rows.unshift({ angle: 0, value: 0 });
    const i = rows.findIndex((r) => r.angle >= angle - 1e-9);
    if (i < 1) return null;
    const a = rows[i - 1], b = rows[i];
    return a.value + (b.value - a.value) * (angle - a.angle) / (b.angle - a.angle);
}

const DIES = [4, 5, 6, 8, 10, 12, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200];
/** The opening of the die for a thickness: eight times it, or the nearest there is. */
export const dieFor = (thickness) => DIES.reduce((b, v) => (Math.abs(v - 8 * thickness) < Math.abs(b - 8 * thickness) ? v : b));

/** The force of a bend in the open die, kN. */
export const forceOf = (tensile, thickness, length, die) => 1.42 * tensile * thickness ** 2 * length / die / 1000;

/** How far from the bend line the sheet has to reach to lie on the die until it is bent. */
export const reachFor = (angle, die) => die / 2 / Math.cos(Math.min(angle, 120) * RAD / 2);
