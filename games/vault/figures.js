// figures.js — what stands in the room: the four kinds of piece, each on a foot,
// the warden, the people and their sacks, the benches, the door of the lock.
// All stand on y = 0 and look to +z. Colours over 1 shine.
import { ball, block, blend, carve, clamp, ease, egg, len, limb, melt, mix, noise, rough, shape } from '/lib/together/forms.js';

const side = Math.abs, TAU = Math.PI * 2;
const BRASS = [0.62, 0.38, 0.11], IRON = [0.1, 0.105, 0.115], DARK = [0.028, 0.026, 0.03];
/** A drum about the y axis, its edge rounded. */
const drum = (x, y, z, c, r, h, soft = 0.015) => { const a = Math.hypot(x - c[0], z - c[2]) - r + soft, b = side(y - c[1]) - h + soft; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - soft; };
const ring = (x, y, z, c, r, thick) => Math.hypot(Math.hypot(x - c[0], z - c[2]) - r, y - c[1]) - thick;
const worn = (c, x, y, z, k = 0.3) => blend(c, DARK, clamp(k * (0.5 + 0.7 * rough(x * 14, y * 14, z * 14))));

// --- the pieces, 0.62 wide, by their kinds' numbers ----------------------------------------------
const foot = (x, y, z) => block(x, y, z, [0, 0.045, 0], [0.29, 0.045, 0.2], 0.03);
const cut = (f, paint) => shape((x, y, z) => Math.min(f(x, y, z), foot(x, y, z)), { from: [-0.34, -0.03, -0.27], to: [0.34, 0.72, 0.27], cell: 0.017, paint: ([x, y, z], n) => (foot(x, y, z) < 0.006 && y < 0.1 ? worn(blend(IRON, BRASS, ease(0.075, 0.085, y) * ease(0.26, 0.28, Math.max(side(x), side(z) * 1.4))), x, y, z) : paint(x, y, z, n)) });

function drill() {
    // A steel bit with two flutes that wind steeply up it, in a red motor with ribs.
    const flute = (x, y, z) => Math.sin(2 * Math.atan2(x, z) + y * 46), bit = (x, y, z) => { const wide = 0.108 * clamp((0.715 - y) / 0.11); return Math.max((Math.hypot(x, z) - wide * (0.86 + 0.16 * flute(x, y, z))) * 0.7, y - 0.71, 0.2 - y); };
    const motor = (x, y, z) => drum(x, y, z, [0, 0.15, 0], 0.215 - 0.016 * ease(0.3, 0.9, Math.sin(y * 105)), 0.09, 0.02) * 0.8, collar = (x, y, z) => drum(x, y, z, [0, 0.26, 0], 0.135, 0.035);
    return cut((x, y, z) => Math.min(bit(x, y, z), motor(x, y, z), collar(x, y, z)), (x, y, z) => {
        if (collar(x, y, z) < 0.006) return worn(BRASS, x, y, z);
        if (motor(x, y, z) < 0.006) return worn([0.66, 0.07, 0.025], x, y, z, 0.25);
        return blend([0.07, 0.065, 0.07], [0.74, 0.7, 0.66], ease(-0.4, 0.4, flute(x, y, z)));
    });
}
function brace() {
    const jack = (x, y, z) => { const s = side(x); return Math.min(block(x, y, z, [0, 0.5, 0], [0.24, 0.06, 0.16], 0.02), block(x, y, z, [0, 0.15, 0], [0.24, 0.065, 0.16], 0.02), limb(s, y, z, [0.17, 0.18, 0], [0.17, 0.48, 0], 0.045, 0.045), limb(x, y, z, [-0.14, 0.2, 0.06], [0.14, 0.45, 0.06], 0.026, 0.026), limb(x, y, z, [0.14, 0.2, 0.06], [-0.14, 0.45, 0.06], 0.026, 0.026)); };
    const bolt = (x, y, z) => ball(side(x), y, z, [0.17, y > 0.32 ? 0.5 : 0.15, 0.165], 0.026);
    return cut((x, y, z) => Math.min(jack(x, y, z), bolt(x, y, z)), (x, y, z) => (bolt(x, y, z) < 0.006 ? BRASS : worn(blend([0.03, 0.12, 0.34], [0.12, 0.36, 0.8], ease(0.1, 0.56, y)), x, y, z, 0.25)));
}
function lure() {
    const glass = (x, y, z) => egg(x, y, z, [0, 0.4, 0], [0.18, 0.19, 0.18]), claw = (x, y, z) => { const a = Math.atan2(x, z), k = Math.round(a * 4 / TAU) * TAU / 4, c = Math.cos(k), s = Math.sin(k), out = x * s + z * c, over = x * c - z * s; return Math.min(limb(out, y, over, [0.12, 0.1, 0], [0.215, 0.32, 0], 0.03, 0.022), limb(out, y, over, [0.215, 0.32, 0], [0.12, 0.57, 0], 0.022, 0.014)); }, tip = (x, y, z) => ball(x, y, z, [0, 0.62, 0], 0.035);
    return cut((x, y, z) => Math.min(glass(x, y, z), claw(x, y, z), tip(x, y, z), drum(x, y, z, [0, 0.12, 0], 0.17, 0.04)), (x, y, z) => {
        if (glass(x, y, z) < 0.006) { const heart = ease(0.17, 0.0, Math.hypot(x, y - 0.4)); return blend([0.42, 0.05, 0.5], [1.9, 0.5, 2.0], clamp(0.35 + 0.5 * rough(x * 9, y * 9, z * 9) + heart)); }
        return worn(BRASS, x, y, z);
    });
}
function coil() {
    const wire = (x, y, z) => { let d = 1; for (let i = 0; i < 5; i++) d = Math.min(d, ring(x, y, z, [0, 0.17 + i * 0.078, 0], 0.17, 0.037)); return d; }, core = (x, y, z) => Math.min(drum(x, y, z, [0, 0.32, 0], 0.075, 0.24), ball(x, y, z, [0, 0.6, 0], 0.095));
    return cut((x, y, z) => Math.min(wire(x, y, z), core(x, y, z)), (x, y, z) => {
        if (core(x, y, z) < 0.006) return y > 0.5 ? [0.35, 1.5, 0.75] : IRON;
        return blend([0.02, 0.17, 0.09], [0.12, 0.62, 0.3], 0.5 + 0.5 * Math.cos((y - 0.17) / 0.078 * TAU));
    });
}
export const PARTS = [drill, brace, lure, coil];

// --- who is in the room ----------------------------------------------------------------------------
/** An iron watchman with one eye, wide as a stove. Its arm with the hammer is a mesh of its own. */
export function warden() {
    const body = (x, y, z) => { const s = side(x); return Math.min(melt(egg(x, y, z, [0, 0.78, 0], [0.42, 0.46, 0.34]), egg(x, y, z, [0, 0.42, 0], [0.33, 0.24, 0.28]), 0.12), limb(s, y, z, [0.17, 0.4, 0], [0.19, 0.06, 0.03], 0.1, 0.12)); };
    const head = (x, y, z) => drum(x, y, z, [0, 1.25, 0.04], 0.24, 0.17, 0.05), brow = (x, y, z) => ring(x, y, z, [0, 1.36, 0.04], 0.25, 0.03), door = (x, y, z) => Math.max(Math.hypot(x, y - 0.76) - 0.2, side(z - 0.33) - 0.045), belt = (x, y, z) => Math.max(side(y - 0.56) - 0.035, egg(x, y, z, [0, 0.78, 0], [0.445, 0.485, 0.365])), arm = (x, y, z) => Math.min(limb(x, y, z, [-0.42, 0.98, 0], [-0.6, 0.62, 0.12], 0.1, 0.08), ball(x, y, z, [-0.61, 0.54, 0.16], 0.115)), pad = (x, y, z) => egg(side(x), y, z, [0.42, 1.04, 0], [0.18, 0.13, 0.17]), pipe = (x, y, z) => limb(x, y, z, [-0.17, 1.05, -0.22], [-0.17, 1.6, -0.27], 0.055, 0.07);
    const eye = (x, y, z) => Math.hypot(x, (y - 1.25) * 1.35), plates = (x, y, z) => 0.007 * ease(0.02, 0.0, side(side(x) - 0.2)) + 0.006 * ease(0.02, 0, side(y - 0.92));
    return shape((x, y, z) => Math.min(body(x, y, z) + plates(x, y, z), carve(head(x, y, z), Math.max(eye(x, y, z) - 0.1, 0.18 - z), 0.02), brow(x, y, z), door(x, y, z), belt(x, y, z), arm(x, y, z), pad(x, y, z), pipe(x, y, z)), { from: [-0.8, -0.08, -0.45], to: [0.68, 1.68, 0.45], cell: 0.022, paint: ([x, y, z]) => {
        if (z > 0.08 && eye(x, y, z) < 0.105 && y > 1.1) return [7, 1.1, 0.35];
        if (door(x, y, z) < 0.01) { const r = Math.hypot(x, y - 0.76), slit = side((((y - 0.76) / 0.07) % 1 + 1) % 1 - 0.5) < 0.24 && r < 0.14; return slit ? [3.2, 0.75, 0.14] : BRASS; }
        if (belt(x, y, z) < 0.01 || brow(x, y, z) < 0.01 || pipe(x, y, z) < 0.01 && y > 1.52) return worn(BRASS, x, y, z);
        const rivet = ease(0.028, 0.02, Math.hypot(side((x * 9 % 1 + 1) % 1 - 0.5), side((y * 9 % 1 + 1) % 1 - 0.5)) / 9 * 3);
        return worn(blend(pad(x, y, z) < 0.01 ? [0.24, 0.04, 0.03] : [0.12, 0.115, 0.125], [0.3, 0.29, 0.29], rivet * 0.5), x, y, z, 0.35);
    } });
}
/** The hammer in its right hand; the shoulder is at the middle, the hammer hangs before it. */
export function hammer() {
    const arm = (x, y, z) => Math.min(limb(x, y, z, [0, 0, 0], [0.12, -0.3, 0.16], 0.1, 0.085), ball(x, y, z, [0.13, -0.36, 0.2], 0.12)), shaft = (x, y, z) => limb(x, y, z, [0.13, -0.62, 0.02], [0.13, 0.28, 0.62], 0.034, 0.034), head = (x, y, z) => { const b = (y - 0.28) * 0.545 + (z - 0.62) * 0.838, c = (y - 0.28) * 0.838 - (z - 0.62) * 0.545; return block(x, b, c, [0.13, 0, 0], [0.27, 0.14, 0.14], 0.03); };
    return shape((x, y, z) => Math.min(arm(x, y, z), shaft(x, y, z), head(x, y, z)), { from: [-0.2, -0.7, -0.15], to: [0.46, 0.52, 0.85], cell: 0.022, paint: ([x, y, z]) => (head(x, y, z) < 0.01 ? worn(blend([0.17, 0.165, 0.17], BRASS, ease(0.2, 0.22, side(x - 0.13))), x, y, z) : shaft(x, y, z) < 0.01 ? [0.2, 0.09, 0.035] : worn([0.12, 0.115, 0.125], x, y, z)) });
}
/** Somebody after the gold: a cloak and a hood of `colour`, a mask, light eyes. */
export function thief(colour) {
    const cloak = (x, y, z) => { const r = Math.hypot(x, z), a = Math.atan2(x, z), t = clamp(y / 0.56), fold = 0.018 * Math.sin(a * 9) * (1 - t); return Math.max((r - mix(0.27, 0.12, Math.pow(t, 0.8)) - fold) * 0.86, y - 0.56, 0.02 - y); };
    const hood = (x, y, z) => melt(egg(x, y, z, [0, 0.64, 0], [0.2, 0.21, 0.2]), limb(x, y, z, [0, 0.76, -0.06], [0, 0.9, -0.2], 0.09, 0.02), 0.06), hole = (x, y, z) => egg(x, y, z, [0, 0.62, 0.17], [0.125, 0.12, 0.09]), face = (x, y, z) => egg(x, y, z, [0, 0.62, 0.05], [0.135, 0.14, 0.12]), hand = (x, y, z) => ball(side(x), y, z, [0.21, 0.36, 0.14], 0.055);
    return shape((x, y, z) => Math.min(melt(cloak(x, y, z), carve(hood(x, y, z), hole(x, y, z), 0.02), 0.05), face(x, y, z), hand(x, y, z)), { from: [-0.34, -0.03, -0.34], to: [0.34, 0.95, 0.34], cell: 0.016, paint: ([x, y, z]) => {
        const s = side(x);
        if (face(x, y, z) < 0.01 && z > 0.05 && hole(x, y, z) < 0.05) return Math.hypot((s - 0.052) / 0.034, (y - 0.635) / 0.03) < 1 ? [2.6, 2.4, 1.9] : side(y - 0.635) < 0.052 ? DARK : [0.5, 0.32, 0.2];
        if (hand(x, y, z) < 0.01) return [0.14, 0.09, 0.05];
        const hem = Math.max(ease(0.09, 0.07, y) * ease(0.03, 0.045, y), ease(0.02, 0.008, side(hole(x, y, z))) * ease(0.5, 0.52, y));
        return blend(blend(colour.map((v) => v * 0.42), colour, clamp(0.45 + 0.4 * Math.sin(Math.atan2(x, z) * 9) + 0.5 * ease(0.3, 0.8, y))), [0.85, 0.72, 0.45], hem * 0.8);
    } });
}
/** The sack on somebody's back, its neck at the shoulder. */
export const sack = () => shape((x, y, z) => melt(egg(x, y, z, [0, -0.18, -0.12], [0.2, 0.2, 0.18]) + 0.012 * rough(x * 9, y * 9, z * 9), limb(x, y, z, [0, 0.02, -0.02], [0, 0.1, 0.05], 0.05, 0.07), 0.07), { from: [-0.25, -0.42, -0.34], to: [0.25, 0.2, 0.16], cell: 0.02, paint: ([x, y, z]) => (ring(x, y * 0.6, z, [0, 0.01, -0.02], 0.06, 0.04) < 0 ? [0.5, 0.05, 0.03] : blend([0.17, 0.11, 0.05], [0.4, 0.28, 0.14], 0.5 + 0.5 * rough(x * 11, y * 11, z * 11))) });

// --- what the room is made of ------------------------------------------------------------------------
export const coin = () => shape((x, y, z) => { const r = Math.hypot(x, z); return Math.min(drum(x, y, z, [0, 0, 0], 0.5, 0.075, 0.03), ring(x, y, z, [0, 0.06, 0], 0.43, 0.045)); }, { from: [-0.56, -0.16, -0.56], to: [0.56, 0.16, 0.56], cell: 0.045, paint: ([x, , z]) => blend([1.0, 0.7, 0.13], [0.66, 0.38, 0.05],ease(0.05, 0.0, side(Math.max(side(x), side(z)) - 0.17))) });
/** A square of the floor, 1 by 1 before it is stretched, `dark` or light. */
export const marble = (seed, dark) => shape((x, y, z) => block(x, y, z, [0, -0.1, 0], [0.496, 0.1, 0.496], 0.014), { from: [-0.532, -0.076, -0.532], to: [0.532, 0.038, 0.532], cell: 0.038,paint: ([x, , z]) => {
    const vein = Math.pow(1 - clamp(side(rough(x * 1.1 + z * 0.7 + seed, seed * 3.3, z * 1.4 - x * 0.6 + seed)) * 9), 2) * clamp(0.5 + rough(x * 2 + seed * 9, 2, z * 2)), cloud = 0.5 + 0.5 * rough(x * 2.6 + seed * 5, 1, z * 2.6);
    return dark ? blend(blend([0.012, 0.022, 0.022], [0.035, 0.055, 0.05], cloud), [0.2, 0.2, 0.17], vein * 0.55) : blend(blend([0.075, 0.095, 0.085], [0.13, 0.15, 0.13], cloud), [0.3, 0.28, 0.22], vein * 0.6);
} });
/** A bench `w` by `d`: walnut, a brass band about a green cloth. */
export const bench = (w, d) => { const inner = (x, z) => Math.max(side(x) - w / 2 + 0.09, side(z) - d / 2 + 0.09); return shape((x, y, z) => Math.max(block(x, y, z, [0, 0, 0], [w / 2, 0.1, d / 2], 0.05), -Math.max(inner(x, z), 0.075 - y)), { from: [-w / 2 - 0.06, -0.12, -d / 2 - 0.06], to: [w / 2 + 0.06, 0.14, d / 2 + 0.06], cell: 0.024, paint: ([x, , z]) => { const i = inner(x, z); return i < -0.02 ? blend([0.014, 0.05, 0.036], [0.028, 0.085, 0.06], 0.5 + 0.5 * noise(x * 30, 0, z * 30)) : i < 0.014 ? BRASS : blend([0.06, 0.026, 0.012], [0.16, 0.072, 0.032], 0.5 + 0.5 * noise(x * 2, 3, z * 26)); } }); };
/** The hatch of the bank in the floor, 1 in radius. */
export const hatch = () => shape((x, y, z) => { const r = Math.hypot(x, z), a = Math.atan2(x, z); return Math.min(Math.max(r - 0.86, side(y) - 0.035 - 0.012 * ease(0.9, 1, Math.cos(a * 12)) * ease(0.6, 0.66, r)), Math.hypot(Math.max(side(r - 0.94) - 0.05, 0), Math.max(side(y) - 0.05, 0)) - 0.015); }, { from: [-1.03, -0.08, -1.03], to: [1.03, 0.1, 1.03], cell: 0.022, paint: ([x, y, z]) => { const r = Math.hypot(x, z), a = Math.atan2(x, z); return r > 0.87 ? worn(BRASS, x, y, z) : side(r - 0.58) < 0.014 || side(r - 0.8) < 0.012 ? BRASS : blend([0.05, 0.055, 0.06], [0.12, 0.125, 0.13], 0.5 + 0.3 * Math.sin(r * 90) + 0.3 * noise(a * 4, r * 9, 0)); } });
/** The round door of the lock, 1 in radius, looking to +z; and the wheel on it. */
export const door = () => shape((x, y, z) => { const r = Math.hypot(x, y), a = Math.atan2(x, y); return Math.min(Math.max(r - 0.92, side(z) - 0.1) + 0.02 * ease(0.03, 0, side(r - 0.62)), len(Math.max(r - 0.95, 0), 0, 0) + Math.max(side(z + 0.02) - 0.07, 0.78 - r), Math.max(Math.hypot((((a * 12 / TAU) % 1 + 1) % 1 - 0.5) * TAU / 12 * 0.78, r - 0.78) - 0.045, side(z - 0.1) - 0.05)); }, { from: [-1, -1, -0.14], to: [1, 1, 0.2], cell: 0.026, paint: ([x, y, z]) => { const r = Math.hypot(x, y); return z > 0.115 || side(r - 0.62) < 0.02 || r > 0.9 ? worn(BRASS, x, y, z) : worn(blend([0.13, 0.14, 0.15], [0.25, 0.26, 0.27], 0.5 + 0.3 * Math.sin(r * 120)), x, y, z, 0.3); } });
export const wheel = () => shape((x, y, z) => { const r = Math.hypot(x, y), a = Math.atan2(x, y), k = Math.round(a * 5 / TAU) * TAU / 5, out = x * Math.sin(k) + y * Math.cos(k), over = x * Math.cos(k) - y * Math.sin(k); return Math.min(Math.hypot(r - 0.36, z - 0.1) - 0.04, limb(out, over, z, [0.04, 0, 0.08], [0.47, 0, 0.1], 0.036, 0.03), ball(out, over, z, [0.49, 0, 0.1], 0.055), ball(x, y, z, [0, 0, 0.08], 0.11)); }, { from: [-0.58, -0.58, -0.05], to: [0.58, 0.58, 0.2], cell: 0.02, paint: ([x, y, z]) => worn([0.85, 0.52, 0.15], x, y, z, 0.2) });
