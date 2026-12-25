// lib/assembly/profiles.js — bars, tubes and slotted frames by their sizes, cut to length,
// and how to cut what is needed from the bars that are sold.

import { material } from './bought.js';

const mm = (v) => String(+v.toFixed(1));

/**
 * What a dealer has on the shelf, in mm, and the material that is taken unless one is given:
 * tubes with their wall last, an angle's two legs and its thickness, a channel's height, width
 * and thickness, a slotted frame's side.
 */
export const STOCK = {
    'square tube': { of: 'steel', sizes: [[15, 1.5], [20, 1.5], [20, 2], [25, 2], [30, 2], [30, 3], [40, 2], [40, 3], [50, 3], [60, 3], [80, 4]] },
    'rectangular tube': { of: 'steel', sizes: [[30, 20, 2], [40, 20, 2], [50, 30, 2], [50, 30, 3], [60, 40, 3], [80, 40, 3], [100, 50, 4]] },
    'round tube': { of: 'steel', sizes: [[10, 1], [12, 1], [15, 1.5], [16, 1.5], [20, 1.5], [20, 2], [25, 2], [30, 2], [35, 2], [42.4, 2.6], [48.3, 3.2]] },
    'round bar': { of: 'steel', sizes: [[5], [6], [8], [10], [12], [16], [20], [25], [30], [40], [50]] },
    'square bar': { of: 'steel', sizes: [[8], [10], [12], [16], [20], [25], [30], [40]] },
    flat: { of: 'steel', sizes: [[15, 3], [20, 3], [20, 5], [25, 5], [30, 5], [40, 5], [40, 8], [40, 10], [50, 5], [50, 10], [60, 10], [80, 10], [100, 10]] },
    angle: { of: 'steel', sizes: [[20, 20, 3], [25, 25, 3], [30, 30, 3], [40, 40, 4], [50, 50, 5], [60, 40, 5], [60, 60, 6]] },
    channel: { of: 'steel', sizes: [[30, 15, 3], [40, 20, 3], [50, 25, 4], [60, 30, 4], [80, 45, 5]] },
    frame: { of: 'aluminium', sizes: [[20], [30], [40]] },
};
// Slotted frames: the slot's width, its lip's thickness, how wide it is behind the lip, how far that is straight, how deep the slot is, the core's bore; and the screw its nuts take.
const SLOTS = { 20: [6.2, 1.8, 11, 1.7, 6.1, 4.2, 'M5'], 30: [8.2, 2.2, 16.5, 2.9, 8.7, 6.8, 'M6'], 40: [8.2, 4.5, 20, 3.5, 12.5, 6.8, 'M8'] };

function frameOutline(a) {
    const [b, lip, wide, straight, deep, bore] = SLOTS[a], { cad } = bro, h = a / 2, slope = deep - lip - straight, floor = wide / 2 - slope;
    // One side, seen as [across it, inward from it], and then the other three.
    const side = [[-h, 0, 'left'], [-b / 2, 0, 'out'], [-b / 2, lip, 'slot'], [-wide / 2, lip, 'slot'], [-wide / 2, lip + straight, 'slot'], [-floor, deep, 'slot'], [floor, deep, 'slot'], [wide / 2, lip + straight, 'slot'], [wide / 2, lip, 'slot'], [b / 2, lip, 'slot'], [b / 2, 0, 'slot']];
    const names = ['front', 'right', 'back', 'left'], turned = [([x, y]) => [x, -h + y], ([x, y]) => [h - y, x], ([x, y]) => [-x, h - y], ([x, y]) => [-h + y, -x]];
    const path = cad.path([-h, -h]);
    for (let k = 0; k < 4; k++) side.forEach((p, i) => { if (i || k) path.line(turned[k](p), i === 0 ? names[k - 1] : i === 1 ? names[k] : 'slot'); });
    return path.close('left').with(cad.circle(bore / 2).named('core'));
}
function outlineOf(kind, z) {
    const { cad } = bro, [a, b, c] = z, tube = (w, h, t) => cad.rect(w, h, { radius: 1.5 * t }).with(cad.rect(w - 2 * t, h - 2 * t, { radius: 0.5 * t }).named('inside'));
    switch (kind) {
    case 'square tube': return tube(a, a, b);
    case 'rectangular tube': return tube(a, b, c);
    case 'round tube': return cad.circle(a / 2).named('round').with(cad.circle(a / 2 - b).named('inside'));
    case 'round bar': return cad.circle(a / 2).named('round');
    case 'square bar': return cad.rect(a, a);
    case 'flat': return cad.rect(a, b);
    // Both stand with their back on the axes' left and lower side, the corner at 0, 0.
    case 'angle': return cad.path([0, 0]).line([a, 0], 'front').line([a, c], 'end').line([c, c], 'inside').line([c, b], 'inside').line([0, b], 'end').close('left');
    case 'channel': return cad.path([0, -a / 2]).line([b, -a / 2], 'front').line([b, -a / 2 + c], 'end').line([c, -a / 2 + c], 'inside').line([c, a / 2 - c], 'inside').line([b, a / 2 - c], 'end').line([b, a / 2], 'end').line([0, a / 2], 'back').close('left');
    default: return frameOutline(a);
    }
}

/**
 * A length of a profile, up from z = 0 and about the z axis (an angle and a channel with the
 * outer corner, or the back, on it). `size` as in STOCK, a number where there is one. Its
 * sides are 'profile:side:front', 'right', 'back', 'left' and 'inside'; of a slotted frame
 * each is in two halves, and `side('right', z)` gives the plane of them for a mate.
 *
 *   { solid, note, kgm (kg a metre), mass (kg), stock: { name, length, bar }, usual, side }
 */
export function profile(kind, size, length, { of, bar = 6000 } = {}) {
    const row = STOCK[kind], z = [].concat(size);
    if (!row) throw new RangeError(`assembly.profile: '${kind}' is not one of ${Object.keys(STOCK).join(', ')}`);
    if (!(length > 0)) throw new RangeError('assembly.profile: a length above nothing');
    if (z.length !== row.sizes[0].length || !z.every((v) => v > 0)) throw new RangeError(`assembly.profile: a ${kind} is given as [${row.sizes[0].join(', ')}], say, and not as [${z.join(', ')}]`);
    if (kind === 'frame' && !SLOTS[z[0]]) throw new RangeError(`assembly.profile: a frame of ${Object.keys(SLOTS).join(', ')} mm, and not ${z[0]}`);
    const what = of || row.of, { density } = material(what), solid = bro.cad.extrude(outlineOf(kind, z), length, { name: 'profile' }), kgm = solid.volume / length * density * 1e-6;
    const sizes = kind === 'frame' ? `${z[0]}x${z[0]}` : kind === 'square tube' ? [z[0], ...z].join('x') : z.join('x'), name = `${kind} ${sizes} ${what}`, half = [z[0] / 2, (kind === 'rectangular tube' || kind === 'flat' ? z[1] : z[0]) / 2];
    return {
        solid, kind, size: z, length, kgm, mass: kgm * length / 1000, note: `${name}, ${mm(length)} long`, options: { density }, bought: true, what: 'profile', material: what,
        stock: { name, length, bar }, usual: row.sizes.some((s) => s.every((v, i) => v === z[i])),
        nuts: kind === 'frame' ? SLOTS[z[0]][6] : undefined,
        side: (name, at = length / 2) => {
            const way = { front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] }[name];
            if (!way || kind === 'angle' || kind === 'channel' || kind.startsWith('round')) throw new RangeError(`assembly.profile: a ${kind} has no plane side '${name}' about its middle; pick a face`);
            return { origin: [way[0] * half[0], way[1] * half[1], at], normal: [...way, 0] };
        },
    };
}

/** The size on the shelf that is nearest to one that is not. */
export function nearestStock(kind, size) {
    const z = [].concat(size), far = (s) => s.reduce((n, v, i) => n + Math.abs(Math.log(v / z[i])), 0);
    return STOCK[kind].sizes.reduce((b, s) => (far(s) < far(b) ? s : b));
}

/**
 * What is cut from which bar: `pieces` are [{ name, stock: { name, length, bar } }]. The longest
 * first, each from the first bar with room, a saw's cut of `kerf` mm between:
 * [{ stock, bars: [{ length, cuts: [{ name, length }], left }], used }]. Throws for a piece
 * longer than its bar.
 */
export function cutting(pieces, { kerf = 3 } = {}) {
    const by = new Map();
    for (const p of pieces) { const k = `${p.stock.name} ${p.stock.bar}`; if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
    return [...by.values()].map((list) => {
        const { name, bar } = list[0].stock, bars = [];
        for (const p of [...list].sort((a, b) => b.stock.length - a.stock.length)) {
            const l = p.stock.length;
            if (l > bar) throw new RangeError(`assembly.cutting: '${p.name}' is ${mm(l)} mm long, and a bar of ${name} ${bar}`);
            let b = bars.find((q) => q.left >= l);
            if (!b) bars.push(b = { length: bar, cuts: [], left: bar });
            b.cuts.push({ name: p.name, length: l });
            b.left = Math.max(0, b.left - l - kerf);
        }
        return { stock: name, bars, used: list.reduce((n, p) => n + p.stock.length, 0) / (bars.length * bar) };
    });
}
