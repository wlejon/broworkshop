// color.js — colours in OKLCH, where equal steps look equal, and the contrast of
// WCAG 2.2. A colour here is `[r, g, b, a]` in 0..1 of sRGB.

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

/** Oklab from sRGB: [L, a, b]. */
function labOf([r, g, b]) {
    const R = toLinear(r), G = toLinear(g), B = toLinear(b);
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function linearOf(L, a, b) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

/** A colour's [lightness 0..1, chroma, hue in degrees]. */
export function toOklch(rgb) {
    const [L, a, b] = labOf(rgb), h = Math.atan2(b, a) * 180 / Math.PI;
    return [L, Math.hypot(a, b), h < 0 ? h + 360 : h];
}

/** The sRGB colour of a lightness, chroma and hue; where a screen has no such colour, the same with less chroma. */
export function fromOklch(L, C, H) {
    const at = (c) => linearOf(L, c * Math.cos(H * Math.PI / 180), c * Math.sin(H * Math.PI / 180)), fits = (c) => at(c).every((v) => v >= -0.0005 && v <= 1.0005);
    let c = C;
    if (!fits(c)) {
        let lo = 0, hi = C;
        for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
        c = lo;
    }
    return [...at(c).map((v) => clamp(toGamma(clamp(v)))), 1];
}

export const hexOf = (c) => `#${c.slice(0, 3).map((v) => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('')}`;

const NAMED = { white: '#ffffff', black: '#000000', transparent: [0, 0, 0, 0] };

/** A colour as CSS or getComputedStyle writes it, or null for one that is not understood. */
export function parseColor(text) {
    const s = String(text).trim().toLowerCase();
    if (NAMED[s]) return typeof NAMED[s] === 'string' ? parseColor(NAMED[s]) : NAMED[s];
    let m = s.match(/^#([0-9a-f]{3,8})$/);
    if (m && [3, 4, 6, 8].includes(m[1].length)) {
        const hex = m[1].length < 6 ? [...m[1]].map((c) => c + c).join('') : m[1];
        return [0, 2, 4, 6].map((i) => (i < hex.length ? parseInt(hex.slice(i, i + 2), 16) / 255 : 1));
    }
    m = s.match(/^(rgba?|oklch|color)\((.*)\)$/);
    if (!m) return null;
    const parts = m[2].split(/[\s,/]+/).filter(Boolean), num = (v, whole = 1) => (v === 'none' ? 0 : v.endsWith('%') ? parseFloat(v) / 100 : parseFloat(v) / whole);
    if (m[1] === 'color') {
        if (parts.shift() !== 'srgb') return null;
        return [0, 1, 2, 3].map((i) => (parts[i] === undefined ? 1 : num(parts[i])));
    }
    if (parts.length < 3) return null;
    const alpha = parts[3] === undefined ? 1 : num(parts[3]);
    if (m[1] === 'oklch') return [...fromOklch(num(parts[0]), parts[1].endsWith('%') ? num(parts[1]) * 0.4 : num(parts[1]), parseFloat(parts[2]) || 0).slice(0, 3), alpha];
    const c = [0, 1, 2].map((i) => num(parts[i], 255));
    return c.some(Number.isNaN) ? null : [...c, alpha];
}

const colour = (c) => (typeof c === 'string' ? parseColor(c) : c);

/** `top` over `under`, which is opaque. */
export const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);

export const luminance = ([r, g, b]) => 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

/** WCAG 2.2's contrast of two opaque colours, 1 to 21. */
export function contrast(a, b) {
    const x = luminance(colour(a)), y = luminance(colour(b));
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * The colour of a hue and chroma that has at least `ratio` against each of
 * `grounds`, going no further from them than it must. It goes darker where
 * `darker` is set, else lighter. The answer holds after rounding to 8 bits.
 */
export function solve({ hue, chroma, grounds, ratio, darker, from }) {
    const all = [grounds].flat().map(colour), good = (L) => { const c = parseColor(hexOf(fromOklch(L, chroma, hue))); return all.every((g) => contrast(c, g) >= ratio); };
    const end = darker ? 0 : 1;
    let far = end, near = from ?? (darker ? 1 : 0);
    if (good(near)) return hexOf(fromOklch(near, chroma, hue));
    if (!good(far)) return darker ? '#000000' : '#ffffff';
    for (let i = 0; i < 20; i++) { const mid = (far + near) / 2; if (good(mid)) far = mid; else near = mid; }
    return hexOf(fromOklch(far, chroma, hue));
}

/** The nearest colour of the same hue that has `ratio` against `ground`: what to write in place of one that has not. */
export function nearest(ink, ground, ratio) {
    const [L, C, H] = toOklch(colour(ink)), ways = [true, false].map((darker) => solve({ hue: H, chroma: C, grounds: [ground], ratio, darker, from: L })).filter((c) => contrast(c, ground) >= ratio);
    return ways.sort((a, b) => Math.abs(toOklch(parseColor(a))[0] - L) - Math.abs(toOklch(parseColor(b))[0] - L))[0] || null;
}
