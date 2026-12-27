// figures.js — who stands on the court: nine masks, carved and lacquered, each on a
// robe with nobody in it, and shaped as it strikes; the people, the lanterns, the
// bell. All stand on y = 0 and look to +z, about one high.
import { ball, block, blend, carve, clamp, ease, egg, len, limb, melt, mix, noise, shape } from '/lib/together/forms.js';

const side = Math.abs, TAU = Math.PI * 2;
const GOLD = [0.75, 0.47, 0.13], DARK = [0.03, 0.024, 0.024], BONE = [0.74, 0.68, 0.55], EYE = [5, 2.6, 0.9];

/** A robe that hangs from nothing: `low` wide at the ground, `top` at height `h`, in folds. */
function robe(x, y, z, low, top, h) {
    const r = Math.hypot(x, z), a = Math.atan2(x, z), t = clamp(y / h), fold = 0.028 * Math.sin(a * 11 + 1.4 * Math.sin(a * 3)) * (1 - t);
    return Math.max((r - mix(low, top, Math.pow(t, 0.7)) - fold) * 0.86, y - h, 0.015 - y);
}
const cloth = (dark, light, x, y, z, h) => {
    const a = Math.atan2(x, z), fold = 0.5 + 0.5 * Math.sin(a * 11 + 1.4 * Math.sin(a * 3)), hem = ease(0.1, 0.08, y) * ease(0.035, 0.05, y);
    return blend(blend(dark, light, 0.2 + 0.5 * fold + 0.2 * ease(0, h, y) + 0.06 * noise(x * 30, y * 30, z * 30)), GOLD, hem * 0.9);
};

/** A face leaning back a little, so that one sees it from above. Gives its own place: across, up, and out of it. */
const LEAN = 0.42, C = Math.cos(LEAN), S = Math.sin(LEAN);
const onFace = (y, z, at) => { const b = y - at[0], c = z - at[1]; return [b * C - c * S, b * S + c * C]; };
/** The carved face: a bowl with a brow, a nose's root, cheeks, slits for eyes and a mouth. */
function face(x, y, z, at, w = 0.25, tall = 0.31) {
    const s = side(x), [v, o] = onFace(y, z, at);
    let d = egg(x, v, o, [0, 0, 0], [w, tall, 0.12]);
    d = melt(d, limb(s, v, o, [0.03, 0.09, 0.1], [w * 0.72, 0.15, 0.055], 0.032, 0.018), 0.03);
    d = melt(d, egg(s, v, o, [w * 0.52, -0.06, 0.075], [0.07, 0.06, 0.045]), 0.04);
    d = carve(d, egg(s, v, o, [w * 0.45, 0.055, 0.115], [0.066, 0.024, 0.05]), 0.012);
    return carve(d, egg(x, v, o, [0, -0.175, 0.095], [w * 0.4, 0.03, 0.05]), 0.012);
}
/** Lacquer of `base`, with gold brows, shining eyes and a dark mouth. */
function lacquer(x, y, z, at, base, w = 0.25, line = GOLD) {
    const s = side(x), [v, o] = onFace(y, z, at);
    if (o < 0) return DARK;
    if (Math.hypot((s - w * 0.45) / 0.07, (v - 0.055) / 0.027) < 1) return EYE;
    if (Math.hypot(x / (w * 0.42), (v + 0.175) / 0.034) < 1) return DARK;
    const brow = ease(0.02, 0.012, side(v - 0.105 - (s - 0.03) * 0.34)) * ease(0.02, 0.05, s) * ease(w * 0.85, w * 0.7, s), rim = ease(0.86, 0.93, Math.hypot(x / w, v / 0.31));
    return blend(blend(base, line, Math.max(brow, rim)), DARK, 0.12 + 0.12 * noise(x * 25, y * 25, z * 25));
}
/** A shape and its paint, made into a mesh: `paint` gets the face's paint wherever the face is nearest. */
const cut = (f, paint, wide = 0.56, high = 1.3, front = 0.62, back = 0.5, cell = 0.0185) => shape(f, { from: [-wide, -0.03, -back], to: [wide, high, front], cell, paint: ([x, y, z], n) => paint(x, y, z, n) });

const FACE = [0.79, 0.17];
/** The one with the long nose: a pike, as long as two squares are far. */
function pike() {
    const nose = (x, y, z) => limb(x, y, z, [0, 0.82, 0.27], [0, 0.9, 0.98], 0.062, 0.016), robes = (x, y, z) => robe(x, y, z, 0.35, 0.14, 0.86), hood = (x, y, z) => egg(x, y, z, [0, 0.82, 0.02], [0.25, 0.27, 0.21]), crest = (x, y, z) => Math.max(limb(x, y, z, [0, 0.95, 0.02], [0, 1.27, -0.16], 0.1, 0.02), side(x) - 0.035);
    return cut((x, y, z) => Math.min(melt(robes(x, y, z), hood(x, y, z), 0.06), melt(face(x, y, z, FACE), nose(x, y, z), 0.04), crest(x, y, z)), (x, y, z) => {
        if (nose(x, y, z) < 0.012) return z > 0.76 ? GOLD : blend([0.52, 0.035, 0.025], DARK, 0.25 * ease(-0.2, 0.6, Math.sin(z * 60)));
        if (crest(x, y, z) < 0.012) return [0.05, 0.04, 0.045];
        return face(x, y, z, FACE) < 0.014 ? lacquer(x, y, z, FACE, [0.55, 0.035, 0.025]) : cloth([0.075, 0.014, 0.016], [0.25, 0.035, 0.03], x, y, z, 0.86);
    }, 0.42, 1.3, 1.02);
}
/** The one with an open fan before it, that covers three squares. */
function fan() {
    const leaf = (x, y, z) => { const r = Math.hypot(x, z - 0.02), a = Math.atan2(x, z - 0.02), pleat = 0.018 * side(((a * 12 / Math.PI) % 1 + 1) % 1 - 0.5); return Math.max(side(y - 0.47 - 0.12 * r) - 0.02 - pleat, r - 0.72, 0.2 - r, (side(a) - 1.02) * r); }, robes = (x, y, z) => robe(x, y, z, 0.35, 0.14, 0.86), hood = (x, y, z) => egg(x, y, z, [0, 0.82, 0.02], [0.27, 0.25, 0.22]), bun = (x, y, z) => ball(side(x), y, z, [0.13, 1.08, -0.05], 0.1);
    return cut((x, y, z) => Math.min(melt(robes(x, y, z), hood(x, y, z), 0.06), face(x, y, z, FACE, 0.23, 0.28), melt(bun(x, y, z), hood(x, y, z), 0.04), leaf(x, y, z)), (x, y, z) => {
        if (leaf(x, y, z) < 0.012) { const r = Math.hypot(x, z - 0.02), sun = ease(0.15, 0.14, Math.hypot(x, z - 0.52)); return blend(blend([0.82, 0.56, 0.17], [0.62, 0.05, 0.035], Math.max(sun, ease(0.66, 0.68, r))), DARK, ease(0.36, 0.28, r) * 0.8); }
        return face(x, y, z, FACE, 0.23, 0.28) < 0.014 ? lacquer(x, y, z, FACE, BONE, 0.23, [0.5, 0.04, 0.03]) : y > 0.93 ? DARK : cloth([0.02, 0.03, 0.1], [0.07, 0.1, 0.32], x, y, z, 0.86);
    }, 0.72, 1.22, 0.78);
}
/** All mouth: what it spits flies as far as there is room. */
function sling() {
    const tube = (x, y, z) => { const r = Math.hypot(x, y - 0.74); return Math.max(side(r - 0.15 - 0.05 * ease(0.4, 0.62, z)) - 0.035, side(z - 0.4) - 0.2); }, shot = (x, y, z) => ball(x, y, z, [0, 0.74, 0.5], 0.12), robes = (x, y, z) => robe(x, y, z, 0.35, 0.16, 0.84), hood = (x, y, z) => egg(x, y, z, [0, 0.8, 0.03], [0.29, 0.29, 0.25]), eye = (x, y, z) => ball(side(x), y, z, [0.13, 1.0, 0.17], 0.062);
    return cut((x, y, z) => Math.min(melt(robes(x, y, z), hood(x, y, z), 0.06), melt(tube(x, y, z), hood(x, y, z), 0.03), shot(x, y, z), eye(x, y, z)), (x, y, z) => {
        if (shot(x, y, z) < 0.01) return [3.2, 1.35, 0.35];
        if (eye(x, y, z) < 0.01) return Math.hypot(side(x) - 0.13, y - 1.02) < 0.03 ? EYE : BONE;
        if (z > 0.22 && Math.hypot(x, y - 0.74) < 0.27) return z > 0.53 ? GOLD : [0.07, 0.3, 0.22];
        return y > 0.62 ? blend([0.07, 0.3, 0.22], GOLD, ease(0.02, 0.012, side(side(x) - 0.2)) * ease(0, 0.1, z)) : cloth([0.012, 0.055, 0.045], [0.05, 0.2, 0.15], x, y, z, 0.84);
    }, 0.42, 1.12, 0.64);
}
/** Horns and a brow of bronze, heavier than the others. */
function ram() {
    const horn = (x, y, z) => { const s = side(x); let d = 9; for (let i = 0; i < 9; i++) { const a = 1.9 - i * 0.62, b = a - 0.62, r = 0.21 - i * 0.012, q = r - 0.012, p = (g, k) => [0.27 + 0.02 * i, 0.83 + Math.sin(g) * k, 0.05 + Math.cos(g) * k]; d = melt(d, limb(s, y, z, p(a, r), p(b, q), 0.088 - i * 0.008, 0.08 - i * 0.008), 0.015); } return d; };
    const robes = (x, y, z) => robe(x, y, z, 0.42, 0.24, 0.8), brow = (x, y, z) => block(x, y, z, [0, 0.8, 0.26], [0.17, 0.17, 0.12], 0.09), plate = (x, y, z) => melt(brow(x, y, z), egg(x, y, z, [0, 0.62, 0.33], [0.13, 0.13, 0.13]), 0.06);
    const eye = (x, y, z) => egg(side(x), y, z, [0.105, 0.77, 0.375], [0.045, 0.022, 0.03]), hood = (x, y, z) => egg(x, y, z, [0, 0.8, 0.0], [0.28, 0.25, 0.27]);
    return cut((x, y, z) => Math.min(melt(robes(x, y, z), hood(x, y, z), 0.08), plate(x, y, z), horn(x, y, z), eye(x, y, z)), (x, y, z) => {
        if (eye(x, y, z) < 0.01) return EYE;
        if (horn(x, y, z) < 0.012) return blend([0.5, 0.41, 0.27], [0.13, 0.09, 0.06], 0.5 + 0.5 * Math.sin(Math.atan2(y - 0.83, z - 0.05) * 22));
        if (plate(x, y, z) < 0.012) return blend([0.36, 0.17, 0.055], GOLD, Math.max(ease(0.03, 0.02, side(x)), ease(0.88, 0.92, y)));
        return cloth([0.05, 0.028, 0.015], [0.19, 0.105, 0.05], x, y, z, 0.8);
    }, 0.52, 1.18, 0.52);
}
/** A bell that looks every way: a star of eight blades. */
function ringer() {
    const star = (x, y, z) => { const r = Math.hypot(x, z), a = Math.atan2(x, z), w = side(((a / TAU * 8 + 0.5) % 1 + 1) % 1 - 0.5) * 2; return Math.max((r - mix(0.62, 0.3, w)) * 0.55, side(y - 0.4) - 0.03 * ease(0.64, 0.3, r) - 0.008); };
    const bell = (x, y, z) => { const r = Math.hypot(x, z), t = clamp(y / 1.05); return Math.max((r - 0.36 + 0.16 * ease(0, 0.45, t) + 0.17 * Math.pow(t, 6) - 0.02 * ease(0.06, 0.02, side(y - 0.07))) * 0.8, y - 1.05, 0.015 - y); }, knob = (x, y, z) => ball(x, y, z, [0, 1.11, 0], 0.075);
    return cut((x, y, z) => Math.min(bell(x, y, z), knob(x, y, z), star(x, y, z)), (x, y, z) => {
        const a = Math.atan2(x, z), q = ((a / TAU * 4) % 1 + 1.5) % 1 - 0.5, u = q * TAU / 4 * 0.21;
        if (star(x, y, z) < 0.012) return Math.hypot(x, z) > 0.45 ? [0.8, 0.12, 0.05] : GOLD;
        // Four faces, one to each side.
        if (Math.hypot((side(u) - 0.055) / 0.034, (y - 0.75) / 0.022) < 1) return EYE;
        if (Math.hypot(u / 0.05, (y - 0.62) / 0.02) < 1) return DARK;
        return blend([0.35, 0.22, 0.06], [0.1, 0.16, 0.11], 0.5 + 0.5 * noise(x * 9, y * 9, z * 9) + 0.3 * ease(0.02, 0.0, side(side(y - 0.52) - 0.04)));
    }, 0.66, 1.2, 0.66, 0.66);
}
/** A drum on legs, with somebody else's anger painted on it. */
function drum() {
    const body = (x, y, z) => { const r = Math.hypot(x, z), v = y - 0.52; return Math.max(r - 0.36 + 0.42 * v * v, side(v) - 0.33) - 0.012; }, legs = (x, y, z) => limb(side(x), y, side(z), [0.2, 0.3, 0.2], [0.29, 0.03, 0.29], 0.045, 0.05);
    return cut((x, y, z) => Math.min(body(x, y, z), legs(x, y, z)), (x, y, z, n) => {
        if (legs(x, y, z) < 0.01 && y < 0.25) return DARK;
        const r = Math.hypot(x, z), a = Math.atan2(x, z);
        if (n[1] > 0.7) { const swirl = Math.sin(a * 3 + r * 16); return r > 0.3 ? DARK : blend(BONE, [0.5, 0.05, 0.035], ease(-0.1, 0.1, swirl) * ease(0.25, 0.23, r) * ease(0.03, 0.05, r)); }
        const nail = side(side(y - 0.52) - 0.27), stud = Math.hypot((((a / TAU * 20) % 1 + 1) % 1 - 0.5) * 0.11, nail);
        return stud < 0.022 ? GOLD : blend([0.34, 0.03, 0.022], [0.12, 0.012, 0.01], 0.5 + 0.5 * noise(x * 4, y * 22, z * 4));
    }, 0.45, 0.95, 0.45, 0.45);
}
/** Two faces on one neck, each with a blade three squares long in mind. */
function twice() {
    const half = [0.83, 0.2], nose = (x, y, z) => { const q = side(z); return Math.max(limb(x, y, q, [0, 0.86, 0.3], [0, 0.93, 1.02], 0.08, 0.02), side(x) - 0.04); }, robes = (x, y, z) => robe(x, y, z, 0.42, 0.2, 0.92), horn = (x, y, z) => limb(side(x), y, z, [0.13, 1.03, 0], [0.34, 1.36, 0], 0.07, 0.012);
    return cut((x, y, z) => Math.min(robes(x, y, z), face(x, y, side(z), half, 0.27, 0.33), nose(x, y, z), horn(x, y, z)), (x, y, z) => {
        if (nose(x, y, z) < 0.012) return side(z) > 0.62 ? GOLD : [0.62, 0.55, 0.42];
        if (horn(x, y, z) < 0.012) return GOLD;
        if (face(x, y, side(z), half, 0.27, 0.33) < 0.014) return lacquer(x, y, side(z), half, z > 0 ? [0.6, 0.54, 0.42] : [0.09, 0.07, 0.085], 0.27, z > 0 ? [0.5, 0.04, 0.03] : GOLD);
        return cloth([0.045, 0.014, 0.065], [0.19, 0.06, 0.26], x, y, z, 0.92);
    }, 0.46, 1.4, 1.06, 1.06, 0.022);
}
/** Four faces and four blades, turning. */
function wheel() {
    const quarter = (x, z) => (side(x) > side(z) ? [z * Math.sign(x), side(x)] : [-x * Math.sign(z), side(z)]), half = [0.86, 0.24], robes = (x, y, z) => robe(x, y, z, 0.44, 0.24, 0.92);
    const blade = (x, y, z) => { const [a, b] = quarter(x, z); return Math.max(side(y - 0.46) - 0.028, side(a) - 0.17 * ease(1.0, 0.45, b), b - 0.98, 0.2 - b); }, crown = (x, y, z) => { const r = Math.hypot(x, z); return len(Math.max(side(r - 0.36) - 0.02, 0), Math.max(side(y - 1.2) - 0.02, 0), 0) - 0.03; }, spoke = (x, y, z) => { const [a, b] = quarter(x, z); return limb(a, y, b, [0, 1.2, 0.0], [0, 1.2, 0.38], 0.03, 0.03); };
    const f = (x, y, z) => { const [a, b] = quarter(x, z); return face(a, y, b, half, 0.22, 0.3); };
    return cut((x, y, z) => Math.min(robes(x, y, z), f(x, y, z), blade(x, y, z), crown(x, y, z), spoke(x, y, z), limb(x, y, z, [0, 0.8, 0], [0, 1.2, 0], 0.1, 0.05)), (x, y, z) => {
        const [a, b] = quarter(x, z);
        if (y > 1.12) return GOLD;
        if (blade(x, y, z) < 0.012) return blend([0.42, 0.43, 0.46], [0.62, 0.05, 0.03], ease(0.8, 0.86, b));
        return f(x, y, z) < 0.014 ? lacquer(a, y, b, half, [0.1, 0.2, 0.42], 0.22) : cloth([0.05, 0.035, 0.012], [0.2, 0.14, 0.05], x, y, z, 0.92);
    }, 1.02, 1.3, 1.02, 1.02, 0.024);
}
/** A wave about to break, a face in it. */
function tide() {
    const at = [0.76, 0.2];
    const wave = (x, y, z) => { const s = x / 0.98, top = 1.22 - 0.42 * s * s + 0.05 * Math.sin(x * 9), lean = 0.34 * ease(0.45, 1.2, y), t = clamp(y / top), body = Math.max(side(z + 0.1 - lean) - mix(0.27, 0.07, t), y - top, side(x) - 0.98, 0.015 - y) * 0.75; return carve(body, limb(x, y, z, [-1.1, 0.88, 0.42], [1.1, 0.88, 0.42], 0.2, 0.2), 0.05); };
    const foam = (x, y, z) => { let d = 9; for (let i = 0; i < 9; i++) { const u = (i - 4) / 4.4, top = 1.22 - 0.42 * u * u; d = Math.min(d, ball(x, y, z, [u * 0.96, top - 0.05, -0.02 + 0.34 * ease(0.45, 1.2, top) + 0.03 * Math.sin(i * 2.3)], 0.085 + 0.02 * Math.sin(i * 5))); } return d; };
    const front = (x, y, z) => Math.max(face(x, y, z, at, 0.27, 0.32), 0.1 - z);
    return cut((x, y, z) => Math.min(melt(wave(x, y, z), foam(x, y, z), 0.05), front(x, y, z)), (x, y, z) => {
        if (front(x, y, z) < 0.014) return lacquer(x, y, z, at, [0.72, 0.7, 0.62], 0.27, [0.05, 0.12, 0.35]);
        const line = ease(0.25, 0.6, Math.sin((y * 1.0 + 0.32 * x * x) * 44)), low = blend([0.012, 0.045, 0.14], [0.05, 0.22, 0.42], ease(0, 1.1, y));
        return foam(x, y, z) < 0.04 ? [0.72, 0.78, 0.8] : blend(low, [0.42, 0.6, 0.68], line * 0.45 * ease(0.1, 0.5, y));
    }, 1.08, 1.36, 0.72, 0.52, 0.025);
}
export const MAKERS = [pike, fan, sling, ram, ringer, drum, twice, wheel, tide];

/** Somebody who looks after the lanterns: a straw hat, a robe of their colour, a small light on a stick. */
export function keeper([r, g, b]) {
    const robes = (x, y, z) => robe(x, y, z, 0.27, 0.13, 0.55), head = (x, y, z) => ball(x, y, z, [0, 0.63, 0.03], 0.155), hat = (x, y, z) => { const q = Math.hypot(x, z + 0.01); return Math.max((side(y - 0.93 + q * 0.62) - 0.022) * 0.85, q - 0.36); }, stick = (x, y, z) => limb(x, y, z, [0.2, 0.3, 0.16], [0.27, 0.62, 0.3], 0.016, 0.014), light = (x, y, z) => egg(x, y, z, [0.27, 0.5, 0.32], [0.06, 0.075, 0.06]), arm = (x, y, z) => limb(side(x), y, z, [0.1, 0.46, 0.02], [0.2, 0.33, 0.14], 0.06, 0.045);
    return cut((x, y, z) => Math.min(melt(melt(robes(x, y, z), arm(x, y, z), 0.04), head(x, y, z), 0.03), hat(x, y, z), stick(x, y, z), light(x, y, z)), (x, y, z) => {
        if (light(x, y, z) < 0.01) return [3.4, 1.9, 0.7];
        if (stick(x, y, z) < 0.008) return DARK;
        const q = Math.hypot(x, z + 0.01);
        if (hat(x, y, z) < 0.01) return q > 0.31 ? [r, g, b] : q < 0.07 ? [r, g, b] : blend([0.62, 0.47, 0.22], [0.36, 0.25, 0.1], 0.5 + 0.5 * Math.sin(q * 130));
        if (head(x, y, z) < 0.01) return z > 0.12 && Math.hypot(side(x) - 0.055, y - 0.64) < 0.02 ? DARK : [0.62, 0.42, 0.29];
        return cloth([r * 0.35, g * 0.35, b * 0.35], [r, g, b], x, y, z, 0.55);
    }, 0.4, 1.0, 0.42, 0.42, 0.016);
}
/** A lantern of the court: its frame, and the paper that shines. */
export function lantern() {
    const post = (x, y, z) => Math.min(block(x, y, z, [0, 0.07, 0], [0.27, 0.08, 0.27], 0.03), block(x, y, z, [0, 0.22, 0], [0.12, 0.14, 0.12], 0.03), block(x, y, z, [0, 0.38, 0], [0.24, 0.045, 0.24], 0.02)), roof = (x, y, z) => { const q = Math.max(side(x), side(z)), t = clamp((y - 0.86) / 0.24); return Math.max((q - mix(0.36, 0.07, Math.pow(t, 0.6))) * 0.7, side(y - 0.98) - 0.12); }, bars = (x, y, z) => Math.max(Math.min(block(side(x), y, side(z), [0.195, 0.64, 0.195], [0.022, 0.24, 0.022], 0.006), Math.max(side(side(y - 0.64) - 0.08) - 0.011, side(Math.max(side(x), side(z)) - 0.197) - 0.011), Math.max(side(Math.min(side(x), side(z))) - 0.011, side(Math.max(side(x), side(z)) - 0.197) - 0.011)), side(y - 0.64) - 0.24);
    return { frame: cut((x, y, z) => Math.min(post(x, y, z), roof(x, y, z), bars(x, y, z), ball(x, y, z, [0, 1.13, 0], 0.05)), (x, y, z) => (y < 0.44 ? blend([0.13, 0.13, 0.125], [0.27, 0.26, 0.235], 0.5 + 0.5 * noise(x * 14, y * 14, z * 14)) : y > 0.84 ? blend([0.05, 0.028, 0.02], GOLD, ease(1.08, 1.1, y)) : [0.045, 0.026, 0.018]), 0.4, 1.22, 0.4, 0.4, 0.016),
        paper: shape((x, y, z) => block(x, y, z, [0, 0.64, 0], [0.18, 0.22, 0.18], 0.02), { from: [-0.24, 0.38, -0.24], to: [0.24, 0.9, 0.24], cell: 0.03, paint: ([, y]) => blend([1, 0.62, 0.24], [1, 0.36, 0.1], ease(0.55, 0.85, y)) }) };
}
/** The bell itself, 2 high, hanging from y = 0 down. */
export function greatBell() {
    const f = (x, y, z) => { const r = Math.hypot(x, z), t = clamp(-y / 2), out = 0.52 + 0.3 * ease(0, 0.25, t) + 0.1 * t + 0.09 * ease(0.86, 1, t) + 0.016 * ease(0.02, 0.0, side(side(t - 0.5) - 0.2)); return Math.max((r - out) * 0.9, -(r - out + 0.12), -y - 2); };
    return shape((x, y, z) => Math.min(Math.max(f(x, y, z), y), Math.max(Math.hypot(x, z) - 0.55, side(y + 0.03) - 0.05), Math.max(side(Math.hypot(x, y - 0.1) - 0.17) - 0.05, side(z) - 0.06)), { from: [-1.1, -2.1, -1.1], to: [1.1, 0.4, 1.1], cell: 0.045, paint: ([x, y, z]) => {
        const a = Math.atan2(x, z), t = -y / 2, knob = t > 0.08 && t < 0.27 ? ease(0.35, 0.2, Math.hypot(((a / TAU * 16) % 1 + 1) % 1 - 0.5, ((t * 16) % 1 + 1) % 1 - 0.5)) : 0;
        return blend(blend([0.2, 0.13, 0.045], [0.055, 0.12, 0.09], clamp(0.45 + 0.7 * noise(x * 3, y * 3, z * 3))), [0.5, 0.33, 0.1], Math.max(knob, ease(0.02, 0.01, side(side(t - 0.5) - 0.2))));
    } });
}
