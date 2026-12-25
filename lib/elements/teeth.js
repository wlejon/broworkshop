// lib/elements/teeth.js — whether teeth hold: bending at the root by Lewis, with the tooth's own
// drawn shape, and pressure on the flanks by Hertz, over the life that is wanted.

import { gearPair, halfGap } from '../mechanism/gears.js';
import { materialOf } from '../strength/materials.js';
import { above, answer, need, RAD, three } from './say.js';
import { borneFor, bySize, endures, reversed } from './tire.js';

/**
 * What gears are made of: `of` for lib/strength's materials, or its numbers, and `flank`, the
 * pressure in N/mm2 that flanks bear 50 million times, as ISO 6336-5 has it for usual quality.
 * Those of plastics are rough, for a cool room and a little grease.
 */
export const GEARS = {
    C45: { of: 'C45', flank: 530 }, 'C45 hardened': { of: 'C45', flank: 1100 }, '42CrMo4': { of: '42CrMo4', flank: 740 },
    '16MnCr5 case-hardened': { of: { name: '16MnCr5', E: 210000, nu: 0.3, yield: 700, density: 7850, tensile: 1000, endurance: { stress: 500, cycles: 1e6, forever: true } }, flank: 1450 },
    'GJL-250': { of: 'grey iron GJL-250', flank: 350 }, 'GJS-400': { of: 'ductile iron GJS-400', flank: 440 }, brass: { of: 'brass', flank: 250 },
    POM: { of: { name: 'POM', E: 2800, nu: 0.37, yield: 65, density: 1410, tensile: 65, endurance: { stress: 25, cycles: 1e7, forever: false } }, flank: 60 },
    PA66: { of: { name: 'PA66', E: 1800, nu: 0.39, yield: 55, density: 1140, tensile: 60, endurance: { stress: 20, cycles: 1e7, forever: false } }, flank: 45 },
};
const madeOf = (m) => { const g = typeof m === 'string' ? need(GEARS, m, 'gears') : m; if (!(g && g.of && g.flank > 0)) throw new TypeError(`elements: a gear is of ${Object.keys(GEARS).join(', ')}, or { of, flank }`); return { ...materialOf(g.of), flank: g.flank, said: typeof m === 'string' ? m : materialOf(g.of).name }; };

/** How much more teeth bear than what turns them asks, by how they are made and how fast they go (m/s). */
export const QUALITY = { cast: (v) => (3.05 + v) / 3.05, cut: (v) => (6.1 + v) / 6.1, hobbed: (v) => (3.56 + Math.sqrt(v)) / 3.56, ground: (v) => Math.sqrt((5.56 + Math.sqrt(v)) / 5.56) };

/**
 * Lewis's number for a tooth that is loaded at its tip, from its drawn outline: { form, thick
 * and high (of the weakest place, in modules), notch }. `teeth` may be no whole number (a helical or bevel
 * gear's virtual ones).
 */
export function lewis(teeth, options = {}) {
    const g = halfGap(teeth, { ...options, module: 1, virtual: true }), half = Math.PI / teeth, at = ([R, f]) => [R * Math.sin(half - f), R * Math.cos(half - f)];
    // The force at the tip is square to the flank and meets the tooth's middle here.
    const tip = g.flanks[g.flanks.length - 1], slope = Math.acos(g.rb / tip[0]) - (half - tip[1]), apex = g.rb / Math.cos(slope);
    let form = Infinity, thick = 0, high = 0;
    for (const p of [...g.roots, ...g.flanks]) {
        const [x, y] = at(p), h = apex - y, v = (2 * x) ** 2 / (6 * h);
        if (h > 0 && v < form) { form = v; thick = 2 * x; high = h; }
    }
    // The corner at the root raises the stress (Dolan and Broghamer).
    const a = g.a, notch = 0.34 - 0.458366 * a + (thick / Math.max(0.05, g.round)) ** (0.316 - 0.458366 * a) * (thick / high) ** (0.29 + 0.458366 * a);
    return { form, thick, high, notch };
}

/** How stiff two flanks are against each other, in the root of N/mm2 (191 for steel on steel). */
const stiff = (a, b) => Math.sqrt(1 / (Math.PI * ((1 - a.nu ** 2) / a.E + (1 - b.nu ** 2) / b.E)));

/**
 * What all kinds of gears come down to: a pair whose teeth are like those of spur gears of
 * `virtual` teeth. `load` is the force along the pitch circle (N), `speed` in m/s, `turns` how
 * often each tooth is loaded.
 */
export function judge({ load, speed, module: m, width, virtual, turns, diameter, ratio, zone, slant = 1, share = 1, angle, shift, addendum, materials, quality, shock, spread, both, target, survival, names }) {
    const kinds = materials.map(madeOf), by = need(QUALITY, quality, 'gears')(speed) * shock * spread, faults = [];
    const flank = stiff(...kinds) * zone * Math.sqrt(load * by * share / (width * diameter) * ratio);
    const gears = kinds.map((k, i) => {
        const l = lewis(virtual[i], { angle, shift: shift[i], ...(addendum ? { addendum } : {}) }), stress = load * by * slant / (width * m * l.form);
        const size = bySize(0.808 * Math.sqrt(width * l.thick * m)), limit = endures(k, { survival, size }), bears = borneFor(turns[i], k.tensile, limit, { at: k.endurance.cycles, forever: k.endurance.forever });
        // Loaded one way it swings from nothing to all; a gear between two is bent both ways.
        const full = both && both[i] ? stress * l.notch : reversed(stress * l.notch / 2, stress / 2, k.tensile), root = Math.min(bears / full, k.yield / stress);
        const wears = k.flank * Math.min(1.6, (5e7 / Math.max(turns[i], 1)) ** (1 / 13.2)), side = (wears / flank) ** 2;
        if (root < target) faults.push(`${names[i]}: its teeth are too weak at the root, which holds ${three(root)} times over and ${target} is wanted: a larger module, wider, or stronger stuff than ${k.said}`);
        if (side < 1) faults.push(`${names[i]}: its flanks pit, ${three(flank)} N/mm2 on them and ${k.said} bears ${three(wears)}: wider, a larger gear, or harder flanks`);
        return { form: l.form, notch: l.notch, bending: stress, root, flank: side, wears };
    });
    return { load, speed, factor: by, pressure: flank, gears, safety: Math.min(...gears.map((g) => Math.min(g.root, g.flank))), faults };
}

/**
 * Whether a pair of spur or helical gears holds. `torque` is on the first in N mm, at `rpm`;
 * `hours` how long; `helix` in degrees, `module` across the teeth; `materials` for the first and the
 * second out of GEARS. `quality` 'cast', 'cut', 'hobbed' or 'ground'; `shock` 1 for a motor on a
 * fan to 2 for a hammer; `spread` how much more the load is at one end of the teeth.
 *
 *   { gears: [{ form, bending (N/mm2), root (times over), flank (times over) }, ...], pressure (N/mm2), load (N),
 *     speed (m/s), forces: { along, apart, thrust }, center, contact, overlap, safety, faults, ok, text }
 */
export function gearStrength(z1, z2, { module: m, width, torque, rpm, hours = 10000, angle = 20, shift = [0, 0], helix = 0, ring = false, materials = ['C45', 'C45'], quality = 'hobbed', shock = 1.25, spread = 1.3, both = null, target = 1.4, survival = 0.99 }) {
    [[m, 'the module'], [width, 'the width'], [torque, 'the torque'], [rpm, 'rpm']].forEach(([v, what]) => above(v, what));
    const b = helix * RAD, cos = Math.cos(b), mt = m / cos, at = Math.atan(Math.tan(angle * RAD) / cos), pair = gearPair(z1, z2, { module: mt, angle: at / RAD, shift: shift.map((x) => x * cos), ring, addendum: cos });
    const d1 = 2 * pair.radii[0], load = 2 * torque / d1, speed = Math.PI * d1 * rpm / 60000, run = pair.angle * RAD, overlap = width * Math.sin(Math.abs(b)) / (Math.PI * m), over = Math.min(1, overlap);
    const base = Math.atan(Math.tan(Math.abs(b)) * Math.cos(at)), zone = Math.sqrt(2 * Math.cos(base) * Math.cos(run) / (Math.cos(at) ** 2 * Math.sin(run))), u = z2 / z1;
    // Slanted teeth come in one after another, and as many as are in mesh share the load.
    const got = judge({ load, speed, module: m, width, virtual: [z1, ring ? Math.max(200, z2 / cos ** 3) : z2 / cos ** 3].map((z, i) => (i ? z : z / cos ** 3)), turns: [60 * rpm * hours, 60 * rpm * hours / u], diameter: d1, ratio: ring ? (u - 1) / u : (u + 1) / u, zone,
        slant: 1 - over * Math.min(30, Math.abs(helix)) / 120, share: helix ? 1 - over + over / pair.contact : 1, angle, shift, materials, quality, shock, spread, both, target, survival, names: [`the gear of ${z1}`, `the gear of ${z2}`] });
    if (pair.contact + overlap < 1.2) got.faults.push(`only ${three(pair.contact + overlap)} teeth are in mesh: more teeth, or slanted ones`);
    const forces = { along: load, apart: load * Math.tan(run), thrust: load * Math.tan(b) }, g = got.gears;
    return answer({ ...got, forces, center: pair.center, contact: pair.contact, overlap }, [`${z1} and ${z2} teeth of module ${m}${helix ? `, slanted by ${helix} degrees` : ''}, ${width} wide, ${three(pair.center)} mm apart: ${three(load)} N at ${three(speed)} m/s, taken ${three(got.factor)} times.`,
        `Bending holds ${three(g[0].root)} and ${three(g[1].root)} times over, the flanks (${three(got.pressure)} N/mm2) ${three(g[0].flank)} and ${three(g[1].flank)}, for ${hours} hours.`, `The shafts are pushed ${three(forces.apart)} N apart${helix ? ` and ${three(Math.abs(forces.thrust))} N along` : ''}.`], got.faults);
}

/** The usual modules (ISO 54, the first row). */
export const MODULES = [0.5, 0.6, 0.8, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12];
/** The least module that holds, `wide` times as wide as it is; with the pair's own answer, `module` and `width`. */
export function gearsFor(z1, z2, { wide = 10, width, modules = MODULES, ...load }) {
    let last = null;
    for (const m of modules) { const w = width || wide * m; last = { ...gearStrength(z1, z2, { ...load, module: m, width: w }), module: m, width: w }; if (last.ok) break; }
    return last;
}
