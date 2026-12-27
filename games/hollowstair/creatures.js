// creatures.js — the four kinds. Each stands about one high on y = 0 and looks to +z;
// its outline is that of its sign: Ember a triangle, Tide a ball, Stone a block, Dusk a
// diamond. A kind is a few meshes: `body`, `glow` (what shines) and `eyes`.
import { ball, block, blend, carve, clamp, ease, egg, limb, melt, noise, rough, shape } from '/lib/together/forms.js';

const side = (x) => Math.abs(x);
const eyes = (at, r, tall = 1.15) => shape((x, y, z) => egg(side(x), y, z, at, [r, r * tall, r * 0.8]), { from: [-0.42, at[1] - 0.2, at[2] - 0.2], to: [0.42, at[1] + 0.2, at[2] + 0.2], cell: 0.014,
    // A spark in each, up and to the left, so that they look at one.
    paint: ([x, y, z]) => { const c = x > 0 ? at[0] : -at[0], s = Math.hypot(x - c + r * 0.32, y - at[1] - r * 0.42) / r; return s < 0.34 && z > at[2] ? [6, 6, 6.4] : [0.008, 0.007, 0.012]; } });

/** A charcoal kit with fire inside it: it shows at the cracks, in the ears and in a tail that is a flame. */
function ember() {
    const trunk = (x, y, z) => {
        const s = side(x);
        let d = melt(egg(x, y, z, [0, 0.26, 0], [0.33, 0.27, 0.29]), egg(x, y, z, [0, 0.52, 0.05], [0.24, 0.21, 0.21]), 0.12);
        d = melt(d, limb(s, y, z, [0.13, 0.62, 0.03], [0.215, 0.92, -0.02], 0.085, 0.012), 0.05);
        d = melt(d, limb(s, y, z, [0.15, 0.07, 0.16], [0.155, 0.045, 0.24], 0.075, 0.062), 0.05);
        d = melt(d, egg(x, y, z, [0, 0.475, 0.245], [0.075, 0.055, 0.06]), 0.04);
        return d;
    };
    const crack = (x, y, z) => Math.abs(noise(x * 5.2 + 3, y * 5.2, z * 5.2 + 1) + 0.35 * noise(x * 11, y * 11 + 5, z * 11));
    const body = shape((x, y, z) => trunk(x, y, z) + 0.018 * ease(0.09, 0, crack(x, y, z)) * ease(0.62, 0.3, y) + 0.008 * rough(x * 9, y * 9, z * 9), { from: [-0.42, -0.04, -0.4], to: [0.42, 1.0, 0.42], cell: 0.0165,
        paint: ([x, y, z], n) => {
            const hot = ease(0.1, 0.0, crack(x, y, z)) * ease(0.6, 0.25, y), ear = ease(0.66, 0.8, y) * ease(0.1, 0.7, n[2]);
            let c = blend([0.075, 0.05, 0.05], [0.2, 0.085, 0.05], ease(0.35, 0.75, y));
            c = blend(c, [0.62, 0.3, 0.16], ease(0.2, 0.32, z) * ease(0.56, 0.44, y) * ease(0.36, 0.44, y));
            c = blend(c, [1.6, 0.34, 0.05], ear * 0.9);
            return blend(c, [5.5, 1.35, 0.16], hot);
        } });
    const flame = (x, y, z) => {
        const w = 0.05 * Math.sin(y * 9);
        let d = limb(x - w, y, z, [0, 0.2, -0.27], [0, 0.46, -0.42], 0.075, 0.13);
        d = melt(d, limb(x - w, y, z, [0, 0.46, -0.42], [0.02, 0.86, -0.36], 0.125, 0.012), 0.06);
        return melt(d, limb(x - w, y, z, [0, 0.46, -0.42], [-0.11, 0.68, -0.4], 0.09, 0.01), 0.04);
    };
    return { body, eyes: eyes([0.105, 0.545, 0.235], 0.045), glow: shape(flame, { from: [-0.26, 0.08, -0.62], to: [0.26, 0.92, -0.14], cell: 0.0165, paint: ([, y]) => blend([1.0, 0.72, 0.28], [1.0, 0.2, 0.03], ease(0.32, 0.8, y)) }) };
}

/** A drop with a seal's face, clear as glass at its rim, a light swimming in it. */
function tide() {
    const f = (x, y, z) => {
        const s = side(x);
        let d = egg(x, y, z, [0, 0.38, 0], [0.385, 0.37, 0.36]);
        d = melt(d, limb(x, y, z, [0, 0.66, -0.02], [0.05, 0.88, -0.1], 0.1, 0.012), 0.12);
        d = melt(d, egg(s, y, z, [0.36, 0.2, 0.06], [0.13, 0.05, 0.1]), 0.07);
        d = melt(d, egg(s, y, z, [0.055, 0.34, 0.345], [0.065, 0.045, 0.04]), 0.03);
        d = melt(d, egg(x, y, z, [0, 0.05, -0.33], [0.17, 0.035, 0.14]), 0.09);
        return Math.max(d, 0.012 - y);
    };
    return { eyes: eyes([0.135, 0.43, 0.315], 0.05), body: shape(f, { from: [-0.54, -0.02, -0.52], to: [0.54, 0.94, 0.44], cell: 0.0165, paint: ([x, y, z], n) => {
        const belly = ease(0.0, 0.8, n[2]) * ease(0.5, 0.15, y), spots = ease(0.32, 0.5, noise(x * 7 + 4, y * 7, z * 7)) * ease(0.35, 0.6, y);
        let c = blend([0.02, 0.17, 0.42], [0.05, 0.42, 0.72], ease(0.1, 0.8, y));
        c = blend(c, [0.55, 0.85, 0.95], belly * 0.75);
        c = blend(c, [0.35, 0.95, 1.25], spots * 0.8);
        return blend(c, [0.04, 0.09, 0.17], ease(0.03, 0.0, Math.hypot(x, (y - 0.37) * 1.3) - 0.022) * ease(0.3, 0.36, z));
    } }), glow: shape((x, y, z) => limb(x, y, z, [0.05, 0.875, -0.1], [0.055, 0.9, -0.105], 0.035, 0.03), { from: [-0.04, 0.8, -0.2], to: [0.16, 0.98, 0], cell: 0.012, paint: () => [0.45, 0.95, 1] }) };
}

/** A boulder that got up: squared, cracked, with moss and three mushrooms on its back. */
function stone() {
    const trunk = (x, y, z) => {
        const s = side(x);
        let d = block(x, y, z, [0, 0.43, 0], [0.36, 0.3, 0.3], 0.1);
        d = melt(d, block(s, y, z, [0.23, 0.1, 0.13], [0.115, 0.115, 0.12], 0.05), 0.03);
        d = melt(d, block(s, y, z, [0.23, 0.1, -0.15], [0.115, 0.115, 0.12], 0.05), 0.03);
        d = melt(d, block(x, y, z, [0, 0.575, 0.29], [0.25, 0.045, 0.05], 0.03), 0.03);
        d = melt(d, block(x, y, z, [0, 0.4, 0.31], [0.08, 0.06, 0.045], 0.03), 0.03);
        return d;
    };
    const joint = (x, y, z) => Math.min(Math.abs(y - 0.34 + 0.05 * noise(x * 3, 1, z * 3)), Math.abs(x + 0.09 + 0.05 * noise(2, y * 4, z * 3)) + (y > 0.34 ? 0 : 1), Math.abs(x - 0.13) + (y < 0.34 ? 0 : 1));
    const mossy = (x, y, z) => ease(0.6, 0.7, y + 0.1 * rough(x * 5, 2, z * 5));
    const caps = [[-0.17, 0.79, -0.1, 0.085], [-0.05, 0.765, -0.19, 0.06], [0.19, 0.75, -0.02, 0.05]];
    const cap = (x, y, z) => Math.min(...caps.map(([a, b, c, r]) => carve(egg(x, y, z, [a, b + 0.045, c], [r, r * 0.72, r]), y - b - 0.03, 0.015)));
    const stem = (x, y, z) => Math.min(...caps.map(([a, b, c, r]) => limb(x, y, z, [a, 0.68, c], [a, b + 0.045, c], r * 0.33, r * 0.26)));
    return { eyes: eyes([0.145, 0.5, 0.297], 0.042, 1), body: shape((x, y, z) => Math.min(trunk(x, y, z) + 0.022 * ease(0.03, 0.0, joint(x, y, z)) + 0.02 * rough(x * 6, y * 6, z * 6) - 0.035 * mossy(x, y, z) * (0.6 + 0.6 * noise(x * 16, y * 16, z * 16)), stem(x, y, z)), { from: [-0.45, -0.04, -0.42], to: [0.45, 0.92, 0.42], cell: 0.0165, paint: ([x, y, z], n) => {
        if (stem(x, y, z) < 0.012) return [0.72, 0.66, 0.5];
        const g = 0.5 + 0.5 * rough(x * 8, y * 8, z * 8);
        let c = blend([0.2, 0.21, 0.19], [0.44, 0.42, 0.36], g);
        c = blend(c, [0.06, 0.06, 0.055], ease(0.035, 0.0, joint(x, y, z)) * 0.85);
        return blend(c, blend([0.1, 0.23, 0.05], [0.36, 0.52, 0.12], g), Math.max(mossy(x, y, z), ease(0.55, 0.95, n[1]) * ease(0.1, 0.3, y) * 0.5));
    } }), glow: shape(cap, { from: [-0.32, 0.72, -0.32], to: [0.32, 0.94, 0.12], cell: 0.0125, paint: ([x, y, z], n) => (n[1] < -0.2 ? [0.9, 1, 0.6] : blend([0.75, 1, 0.32], [0.28, 0.75, 0.2], ease(0, 1, n[1]))) }) };
}

/** Half moth, half small owl: wings folded to a diamond, a mask, two feathered feelers. */
function dusk() {
    const f = (x, y, z) => {
        const s = side(x);
        let d = melt(egg(x, y, z, [0, 0.36, 0], [0.19, 0.27, 0.19]), egg(x, y, z, [0, 0.63, 0.04], [0.2, 0.17, 0.17]), 0.07);
        // The wings: a flat diamond behind, widest in the middle.
        const w = Math.max(s / 0.43 + Math.abs(y - 0.46) / 0.46 - 1, 0) * 0.31 + Math.min(s / 0.43 + Math.abs(y - 0.46) / 0.46 - 1, 0) * 0.31, plate = Math.abs(z + 0.12 + 0.22 * s - 0.05 * Math.cos(s * 6)) - 0.03 - 0.014 * Math.abs(Math.sin((s * 1.2 + (0.95 - y) * 0.5) * 24));
        d = melt(d, Math.max(w, plate), 0.035);
        for (let i = 0; i < 4; i++) d = melt(d, limb(s, y, z, [0.07 + 0.035 * i, 0.775 + 0.04 * i, 0.06], [0.105 + 0.035 * i, 0.815 + 0.035 * i, 0.06], 0.02 - 0.003 * i, 0.017 - 0.003 * i), 0.012);
        d = melt(d, limb(x, y, z, [0, 0.585, 0.2], [0, 0.53, 0.225], 0.028, 0.008), 0.02);
        return Math.min(d, limb(s, y, z, [0.07, 0.1, 0.05], [0.075, 0.02, 0.09], 0.03, 0.035));
    };
    const ring = (x, y) => Math.hypot((side(x) - 0.27) * 1.05, y - 0.5);
    return { eyes: eyes([0.088, 0.645, 0.18], 0.056, 1.05), body: shape(f, { from: [-0.5, -0.03, -0.34], to: [0.5, 0.98, 0.32], cell: 0.0165, paint: ([x, y, z], n) => {
        const s = side(x), wing = ease(0.02, -0.06, z);
        const mask = ease(0.17, 0.13, Math.hypot((s - 0.075) * 1.1, y - 0.635)) * ease(0.05, 0.12, z);
        let c = blend([0.16, 0.08, 0.3], [0.34, 0.2, 0.55], ease(0.1, 0.8, y) * 0.6 + 0.2 * noise(x * 14, y * 14, z * 14) + 0.2);
        c = blend(c, blend([0.1, 0.04, 0.24], [0.42, 0.16, 0.62], ease(0.05, 0.45, s)), wing);
        const r = ring(x, y);
        c = blend(c, [0.02, 0.01, 0.05], wing * ease(0.105, 0.095, r) * ease(0.0, 0.3, n[2] + 1));
        c = blend(c, [1.5, 0.75, 2.4], wing * ease(0.075, 0.065, r) * ease(0.03, 0.04, r));
        c = blend(c, [0.86, 0.78, 0.92], mask);
        c = blend(c, [0.75, 0.65, 0.85], ease(0.08, 0.17, z) * ease(0.5, 0.4, y) * 0.55 * (0.6 + 0.4 * Math.sin(y * 70 + Math.abs(x) * 40)));
        return z > 0.19 && s < 0.03 && y < 0.6 && y > 0.5 ? [0.85, 0.5, 0.14] : c;
    } }), glow: shape((x, y, z) => ball(side(x), y, z, [0.215, 0.95, 0.06], 0.026), { from: [-0.27, 0.9, 0], to: [0.27, 1, 0.12], cell: 0.011, paint: () => [0.85, 0.55, 1] }) };
}

/** How each kind's body and light take the light, and how strongly it shines. */
export const LOOKS = [
    { body: { roughness: 0.62 }, shine: 5.5, light: [1, 0.42, 0.12] },
    { body: { roughness: 0.12, subsurface: 0.6 }, shine: 5, light: [0.3, 0.75, 1] },
    { body: { roughness: 0.88 }, shine: 1.7, light: [0.6, 1, 0.3] },
    { body: { roughness: 0.7, subsurface: 0.3 }, shine: 5, light: [0.7, 0.4, 1] },
];
export const makeKinds = () => [ember(), tide(), stone(), dusk()];
export { clamp };
