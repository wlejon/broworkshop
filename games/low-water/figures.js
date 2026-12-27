// figures.js — who and what is on the shore, made of melted shapes (lib/together/forms.js). Sizes are in units of a hundred map pixels; all stand on
// y = 0 and look to +x, but for the people, who look to +z.
import { ball, block, blend, clamp, ease, egg, limb, melt, mix, noise, rough, shape } from '/lib/together/forms.js';

/** '#rrggbb' as linear light. */
export const linear = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const side = Math.abs;

/** The four kinds of pieces, in the outline of their signs, flat and rounded like glass from the sea: they lie with their face to the eye. */
export function pieceShape(kind, hue) {
    const flat = (x, z) => { if (kind === 1) return Math.hypot(x, z) - 0.158; if (kind === 2) return Math.max(side(x), side(z)) - 0.140; if (kind === 3) return (side(x) + side(z)) * 0.7071 - 0.136; const k = 1.732; return Math.max(side(x) * k / 2 + (-z) * 0.5, z) - 0.105; };
    return shape((x, y, z) => { const d = flat(x, z) + 0.03, h = side(y - 0.045) - 0.045 + 0.03; return Math.min(Math.max(d, h), 0) + Math.hypot(Math.max(d, 0), Math.max(h, 0)) - 0.03; }, { from: [-0.24, -0.02, -0.24], to: [0.24, 0.12, 0.24], cell: 0.0125, paint: ([x, y, z]) => { const rim = ease(-0.045, -0.018, flat(x, z)); return y > 0.07 ? blend(blend(hue, [1, 0.96, 0.86], 0.12), hue.map((v) => v * 0.45), rim) : hue.map((v) => v * 0.3); } });
}
/** A person in oilskins and a wide hat, all in one's colour, with what one's role needs. */
export function person(role, hex) {
    const own = linear(hex), coat = own.map((v) => v * 0.55), skin = [0.62, 0.38, 0.25];
    const f = (x, y, z) => {
        let d = limb(x, y, z, [0, 0.14, 0], [0, 0.38, 0], 0.155, 0.095); d = melt(d, limb(side(x), y, z, [0.115, 0.37, 0], [0.175, 0.2, 0.07], 0.045, 0.035), 0.03); d = Math.min(d, limb(side(x), y, z, [0.065, 0.02, 0.03], [0.06, 0.16, 0], 0.05, 0.05));
        d = Math.min(d, ball(x, y, z, [0, 0.505, 0.01], 0.092)); const brim = Math.max(Math.hypot(x, z + 0.01) - 0.185 + (y - 0.56) * 0.25, side(y - 0.565 - 0.12 * (x * x + z * z)) - 0.012); d = Math.min(d, brim, egg(x, y, z, [0, 0.585, -0.005], [0.105, 0.085, 0.105]));
        if (role === 0) d = Math.min(d, limb(x, y, z, [0.02, 0.4, -0.08], [0.1, 0.36, -0.34], 0.035, 0.05), limb(x, y, z, [-0.02, 0.4, -0.08], [-0.03, 0.3, -0.33], 0.03, 0.04));
        if (role === 1) d = Math.min(d, block(x, y, z, [0, 0.33, -0.2], [0.15, 0.15, 0.09], 0.04)); if (role === 2) d = Math.min(d, limb(x, y, z, [0.17, 0.24, 0.1], [0.24, 0.42, 0.28], 0.02, 0.07));
        if (role === 3) d = Math.min(d, block(x * 0.94 + y * 0.34, y * 0.94 - x * 0.34, z, [0.11, 0.33, -0.16], [0.07, 0.36, 0.018], 0.012)); return d;
    };
    return shape(f, { from: [-0.42, -0.04, -0.42], to: [0.42, 0.78, 0.4], cell: 0.019, paint: ([x, y, z]) => {
        const gear = role === 0 ? z < -0.1 && y > 0.22 : role === 1 ? z < -0.115 && y > 0.16 : role === 2 ? z > 0.09 && x > 0.12 && y > 0.22 : z < -0.13;
        if (gear && y < 0.72) return role === 0 ? [0.8, 0.1, 0.07] : role === 1 ? blend([0.32, 0.2, 0.09], [0.5, 0.33, 0.16], ease(-0.3, 0.3, Math.sin(y * 90) * Math.sin(x * 70))) : role === 2 ? [0.85, 0.6, 0.18] : blend([0.36, 0.22, 0.11], [0.5, 0.33, 0.18], ease(-0.2, 0.4, noise(x * 30, y * 4, 1)));
        if (y > 0.55 || (y > 0.53 && Math.hypot(x, z) > 0.1)) return own; if (y > 0.42 && Math.hypot(x, z) < 0.1) return z > 0.03 && y < 0.53 ? (Math.hypot(side(x) - 0.034, y - 0.505) < 0.013 ? [0.02, 0.02, 0.03] : skin) : blend(coat, skin, 0.5); return y < 0.09 ? [0.05, 0.05, 0.06] : coat;
    } });
}
/** A heron, its head down among the shallows or up and looking. */
export function heron(up) {
    const neck = up ? [[0.2, 0.62, 0], [0.33, 0.8, 0], [0.22, 0.98, 0], [0.3, 1.16, 0]] : [[0.2, 0.62, 0], [0.4, 0.7, 0], [0.5, 0.46, 0], [0.56, 0.24, 0]], head = neck[3], beak = up ? [head[0] + 0.36, head[1] - 0.03, 0] : [head[0] + 0.12, 0.0, 0];
    const f = (x, y, z) => {
        let d = egg(x, y - x * 0.18, z, [-0.02, 0.55, 0], [0.3, 0.145, 0.135]); d = melt(d, limb(x, y, z, [-0.2, 0.5, 0], [-0.46, 0.4, 0], 0.09, 0.02), 0.08);
        for (let i = 0; i < 3; i++) d = melt(d, limb(x, y, z, neck[i], neck[i + 1], 0.06 - i * 0.012, 0.048 - i * 0.012), 0.04); d = melt(d, egg(x, y, z, head, [0.075, 0.05, 0.045]), 0.02); d = Math.min(d, limb(x, y, z, head, beak, 0.026, 0.006), limb(x, y, z, head, [head[0] - 0.17, head[1] + (up ? 0.03 : 0.09), 0], 0.016, 0.006));
        return Math.min(d, limb(x, y, side(z), [0, 0.46, 0.05], [0.03, 0, 0.06], 0.017, 0.015), limb(x, y, side(z), [0.02, 0.012, 0.06], [0.1, 0.01, 0.07], 0.014, 0.01));
    };
    return shape(f, { from: [-0.52, -0.02, -0.2], to: [0.78, 1.3, 0.2], cell: 0.0185, paint: ([x, y, z]) => {
        const h = Math.hypot(x - head[0], y - head[1]), toBeak = up ? x > head[0] + 0.06 && y > 1 : y < head[1] - 0.05 && x > 0.5; if (toBeak) return [0.95, 0.42, 0.06]; if (h < 0.09) return Math.hypot(x - head[0] - (up ? 0.03 : 0.02), y - head[1] - 0.012) < 0.018 ? [1.0, 0.75, 0.05] : up && y > head[1] + 0.02 ? [0.05, 0.06, 0.09] : [0.8, 0.82, 0.84];
        if (y < 0.42 && x < 0.2) return [0.24, 0.2, 0.12]; if (x < 0.18 && y > 0.4) return blend([0.19, 0.25, 0.33], [0.42, 0.5, 0.58], ease(0.45, 0.68, y) * (0.7 + 0.3 * Math.sin(x * 60))); return [0.72, 0.75, 0.78];
    } });
}
/** A seal, lying; it looks to +x. */
export function seal() {
    const f = (x, y, z) => { let d = egg(x, y, z, [-0.02, 0.13, 0], [0.36, 0.14, 0.17]); d = melt(d, egg(x, y, z, [0.3, 0.21, 0], [0.14, 0.115, 0.115]), 0.12); d = melt(d, egg(x, y, side(z), [0.415, 0.18, 0.03], [0.045, 0.035, 0.035]), 0.03); d = melt(d, egg(x, y, side(z), [0.1, 0.04, 0.2], [0.1, 0.025, 0.07]), 0.05); return Math.max(melt(d, egg(x, y, side(z), [-0.42, 0.05, 0.06], [0.12, 0.025, 0.05]), 0.07), -y); };
    return shape(f, { from: [-0.58, -0.01, -0.3], to: [0.5, 0.36, 0.3], cell: 0.0175, paint: ([x, y, z]) => { if (Math.hypot(x - 0.39, y - 0.245, side(z) - 0.06) < 0.032) return [0.01, 0.01, 0.012]; if (x > 0.44 && y > 0.18) return [0.02, 0.018, 0.02]; const s = ease(0.15, 0.4, noise(x * 9, y * 9, z * 9)); return blend(blend([0.2, 0.2, 0.21], [0.075, 0.08, 0.09], s), [0.5, 0.48, 0.44], ease(0.1, 0.02, y)); } });
}
/** The grey one: a broad head as big as a boat, eyes that shine, old scars. It looks to +z. */
export function greyOne() {
    const f = (x, y, z) => { let d = egg(x, y, z, [0, 0.2, -0.12], [0.62, 0.46, 0.72]); d = melt(d, egg(x, y, z, [0, 0.08, 0.36], [0.5, 0.22, 0.34]), 0.2); d = melt(d, ball(side(x), y, z, [0.3, 0.46, 0.22], 0.12), 0.1); d = melt(d, limb(side(x), y, z, [0.5, 0.08, -0.1], [0.95, 0.0, 0.12], 0.13, 0.05), 0.12); for (let i = 0; i < 4; i++) d = melt(d, ball(x, y, z, [0, 0.62 - i * 0.05, -0.1 - i * 0.2], 0.075), 0.08); const mouth = Math.max(side(y - 0.1 - 0.12 * x * x) - 0.022, 0.3 - z); return Math.max(d + 0.02 * rough(x * 5, y * 5, z * 5), -mouth, -y - 0.12); };
    return shape(f, { from: [-1.05, -0.12, -0.95], to: [1.05, 0.82, 0.78], cell: 0.036, paint: ([x, y, z], n) => { if (Math.hypot(side(x) - 0.31, y - 0.49, z - 0.32) < 0.07) return [6, 4.4, 0.9]; if (z > 0.3 && side(y - 0.1 - 0.12 * x * x) < 0.045) return [0.25, 0.03, 0.03]; const c = blend([0.07, 0.095, 0.115], [0.2, 0.245, 0.27], clamp(0.5 + rough(x * 3, y * 3, z * 3))); return blend(c, [0.42, 0.45, 0.42], ease(0.12, 0.0, y) * 0.7 + ease(0.4, 0.55, noise(x * 11, y * 3, z * 3)) * 0.35); } });
}
export const chest = () => shape((x, y, z) => { let d = block(x, y, z, [0, 0.12, 0], [0.22, 0.12, 0.15], 0.02); d = Math.min(d, Math.max(Math.hypot(y - 0.22, z) - 0.15, side(x) - 0.22)); const band = Math.min(side(side(x) - 0.15) - 0.022, side(y - 0.225) - 0.013); return Math.min(d, Math.max(d - 0.014, band), block(x, y, z, [0, 0.21, 0.155], [0.04, 0.05, 0.02], 0.01)); }, { from: [-0.26, -0.01, -0.2], to: [0.26, 0.42, 0.22], cell: 0.014, paint: ([x, y, z]) => (Math.min(side(side(x) - 0.15) - 0.022, side(y - 0.225) - 0.013) < 0.004 || (z > 0.155 && side(x) < 0.045) ? [0.85, 0.56, 0.15] : blend([0.2, 0.095, 0.04], [0.36, 0.19, 0.085], clamp(0.5 + noise(x * 5, y * 40, z * 40)))) });
export const post = () => shape((x, y, z) => Math.min(limb(x, y, z, [0, 0, 0], [0.02, 0.62, 0], 0.055, 0.045) + 0.008 * noise(x * 40, y * 5, z * 40), limb(x, y, z, [0.02, 0.6, 0], [0.02, 0.66, 0], 0.075, 0.075)), { from: [-0.12, -0.02, -0.12], to: [0.14, 0.8, 0.12], cell: 0.0165, paint: ([x, y, z]) => (y > 0.59 ? [0.2, 0.2, 0.22] : blend([0.1, 0.12, 0.06], [0.3, 0.23, 0.16], ease(0.1, 0.35, y))) });
export const flame = () => shape((x, y, z) => limb(x, y, z, [0, 0.09, 0], [0, 0.3, 0], 0.085, 0.008), { from: [-0.12, -0.02, -0.12], to: [0.12, 0.34, 0.12], cell: 0.015, paint: ([, y]) => blend([1, 0.72, 0.3], [1, 0.3, 0.06], ease(0.1, 0.28, y)) });
export const plank = () => shape((x, y, z) => { let d = 9; for (let i = -1; i <= 1; i++) d = Math.min(d, block(x, y, z, [i * 0.155, 0.02, 0], [0.07, 0.022, 0.6 - 0.02 * i * i], 0.01)); return Math.min(d, block(x, y, side(z), [0, 0.0, 0.4], [0.24, 0.02, 0.05], 0.01)); }, { from: [-0.27, -0.04, -0.64], to: [0.27, 0.07, 0.64], cell: 0.018, paint: ([x, y, z]) => blend([0.3, 0.18, 0.085], [0.52, 0.34, 0.18], clamp(0.5 + noise(x * 40, 3, z * 4))) });
export const stoneBlock = (seed) => shape((x, y, z) => block(x, y, z, [0, 0, 0], [0.39, 0.22, 0.21], 0.06) + 0.03 * rough(x * 4 + seed, y * 4, z * 4), { from: [-0.45, -0.27, -0.26], to: [0.45, 0.27, 0.26], cell: 0.032, paint: ([x, y, z], n) => blend(blend([0.12, 0.125, 0.135], [0.32, 0.31, 0.29], clamp(0.5 + 0.7 * rough(x * 4 + seed, y * 4, z * 4))), [0.1, 0.15, 0.06], ease(0.15, 0.7, noise(x * 4 + seed, y * 4, z * 4)) * ease(0.4, 0.9, n[1]) * 0.45) });
export const lantern = () => shape((x, y, z) => { let d = block(x, y, z, [0, 0.03, 0], [0.09, 0.03, 0.09], 0.015); d = Math.min(d, block(x, y, z, [0, 0.31, 0], [0.1, 0.02, 0.1], 0.012), limb(x, y, z, [0, 0.33, 0], [0, 0.38, 0], 0.05, 0.02)); return Math.min(d, limb(side(x), y, side(z), [0.075, 0.03, 0.075], [0.075, 0.31, 0.075], 0.012, 0.012)); }, { from: [-0.13, -0.02, -0.13], to: [0.13, 0.42, 0.13], cell: 0.0125, paint: () => [0.09, 0.085, 0.08] });
