// lib/figure/color.js — colours: reading them, mixing them in OKLab, the
// schemes, contrast, and how a colour-blind reader or a grey print sees them.

let probe = null;
const read = new Map();

/** A CSS colour as [r, g, b, a] (0-255, alpha 0-1), or null for what is none. */
export function parse(css) {
    if (Array.isArray(css)) return css.length > 3 ? css : [css[0], css[1], css[2], 1];
    if (typeof css !== 'string' || !css) return null;
    let got = read.get(css);
    if (got !== undefined) return got;
    got = hex(css) || viaCanvas(css);
    if (read.size > 5000) read.clear();
    read.set(css, got);
    return got;
}

function hex(s) {
    const m = /^#([0-9a-f]{3,8})$/i.exec(s);
    if (!m) return null;
    const h = m[1];
    if (h.length === 3 || h.length === 4) {
        const v = [...h].map((c) => parseInt(c + c, 16));
        return [v[0], v[1], v[2], h.length === 4 ? v[3] / 255 : 1];
    }
    if (h.length !== 6 && h.length !== 8) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16),
        h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
}

// Everything else CSS knows: a context ignores what is no colour, so one that
// leaves both of two starting colours standing is none.
function viaCanvas(s) {
    if (!probe) probe = document.createElement('canvas').getContext('2d');
    probe.fillStyle = '#010203'; probe.fillStyle = s;
    const a = String(probe.fillStyle);
    probe.fillStyle = '#040506'; probe.fillStyle = s;
    if (String(probe.fillStyle) !== a) return null;
    if (a[0] === '#') return hex(a);
    const n = (a.match(/[\d.]+/g) || []).map(Number);
    return n.length >= 3 ? [n[0], n[1], n[2], n.length > 3 ? n[3] : 1] : null;
}

export const isColor = (s) => parse(s) !== null;

const two = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
export function toHex(c) { return '#' + two(c[0]) + two(c[1]) + two(c[2]) + (c[3] != null && c[3] < 1 ? two(c[3] * 255) : ''); }

/** The colour with its alpha times `a`. */
export function fade(css, a) {
    const c = parse(css);
    return c ? toHex([c[0], c[1], c[2], c[3] * a]) : css;
}

// --- OKLab ----------------------------------------------------------------------

const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const gam = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055);

function linToLab(r, g, b) {
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

export function toLab(css) { const c = parse(css); return linToLab(lin(c[0]), lin(c[1]), lin(c[2])); }

export function fromLab([L, a, b]) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
        gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
        gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s), 1];
}

/** `t` of the way from one colour to another, as the eye goes. */
export function mix(a, b, t) {
    const p = toLab(a), q = toLab(b);
    return toHex(fromLab(p.map((v, i) => v + (q[i] - v) * t)));
}

/** A function of 0..1 through evenly spaced colours, looked up in 256 steps. */
export function ramp(stops) {
    const labs = stops.map(toLab), lut = [];
    for (let i = 0; i < 256; i++) {
        const u = (i / 255) * (labs.length - 1), k = Math.min(labs.length - 2, Math.floor(u)), f = u - k;
        lut.push(labs.length === 1 ? stops[0] : toHex(fromLab(labs[k].map((v, j) => v + (labs[k + 1][j] - v) * f))));
    }
    const at = (t) => lut[Math.max(0, Math.min(255, Math.round((t || 0) * 255)))];
    at.lut = lut;
    return at;
}

// --- seeing -----------------------------------------------------------------------

export function luminance(css) { const c = parse(css); return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }

/** One colour with alpha laid over another. */
export function over(top, under) {
    const a = parse(top), b = parse(under), t = a[3];
    return toHex([a[0] * t + b[0] * (1 - t), a[1] * t + b[1] * (1 - t), a[2] * t + b[2] * (1 - t), 1]);
}

/** WCAG's contrast, 1 to 21. */
export function contrast(a, b) {
    const p = luminance(a), q = luminance(b);
    return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05);
}

/** Whichever of dark and light ink reads better on `bg`. */
export function inkOn(bg, dark = '#16181d', light = '#ffffff') { return contrast(dark, bg) >= contrast(light, bg) ? dark : light; }

// Machado, Oliveira and Fernandes 2009, at full severity, on linear light.
const CVD = {
    protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
    deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
    tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};
export const VISIONS = Object.keys(CVD);

function seenLab(css, vision) {
    const c = parse(css), r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
    const m = CVD[vision];
    if (vision === 'grey') return [linToLab(...Array(3).fill(0.2126 * r + 0.7152 * g + 0.0722 * b))[0], 0, 0];
    if (!m) return linToLab(r, g, b);
    const k = (v) => Math.max(0, Math.min(1, v));
    return linToLab(k(m[0] * r + m[1] * g + m[2] * b), k(m[3] * r + m[4] * g + m[5] * b), k(m[6] * r + m[7] * g + m[8] * b));
}

/** How far apart two colours look (OKLab, 1 is black to white) to normal sight, to one of `VISIONS`, or in 'grey'. */
export function distance(a, b, vision) {
    const p = seenLab(a, vision), q = seenLab(b, vision);
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

// --- schemes ----------------------------------------------------------------------

/** Categories, in an order whose neighbours differ in lightness as well as hue. */
export const CATEGORICAL = {
    light: ['#0072b2', '#d55e00', '#009e73', '#c0609a', '#5d3a9b', '#7a5200', '#3a9bdc', '#404040'],
    dark: ['#4da3e0', '#ff8a3d', '#35c99a', '#f0a0cc', '#8b5cf6', '#e6c35c', '#9adcff', '#8a8a8a'],
};

export const SEQUENTIAL = {
    blues: ['#e4eff9', '#c3daee', '#97bfe0', '#649fce', '#3b7cb8', '#1d5795', '#0b3566'],
    greens: ['#e6f4e8', '#c2e3c6', '#92cc9c', '#5aae70', '#2f8c50', '#126737', '#024022'],
    oranges: ['#fdeee0', '#fbd4b0', '#f7b077', '#ec8641', '#cf611c', '#9f430d', '#6b2b06'],
    greys: ['#ededed', '#d0d0d0', '#aeaeae', '#888888', '#636363', '#3f3f3f', '#1c1c1c'],
    viridis: ['#440154', '#482475', '#414487', '#355f8d', '#2a788e', '#21918c', '#22a884', '#44bf70', '#7ad151', '#bddf26', '#fde725'],
    cividis: ['#00224e', '#123570', '#3b496c', '#575d6d', '#707173', '#8a8678', '#a59c74', '#c3b369', '#e1cc55', '#fee838'],
    magma: ['#000004', '#180f3d', '#440f76', '#721f81', '#9e2f7f', '#cd4071', '#f1605d', '#fd9668', '#feca8d', '#fcfdbf'],
    inferno: ['#000004', '#1b0c41', '#4a0c6b', '#781c6d', '#a52c60', '#cf4446', '#ed6925', '#fb9b06', '#f7d13d', '#fcffa4'],
};

export const DIVERGING = {
    'blue-red': ['#053061', '#2166ac', '#4393c3', '#92c5de', '#d1e5f0', '#f7f7f7', '#fddbc7', '#f4a582', '#d6604d', '#b2182b', '#67001f'],
    'purple-orange': ['#2d004b', '#542788', '#8073ac', '#b2abd2', '#d8daeb', '#f7f7f7', '#fee0b6', '#fdb863', '#e08214', '#b35806', '#7f3b08'],
    'teal-brown': ['#003c30', '#01665e', '#35978f', '#80cdc1', '#c7eae5', '#f5f5f5', '#f6e8c3', '#dfc27d', '#bf812d', '#8c510a', '#543005'],
};

const HUES = new Set(['blues', 'greens', 'oranges', 'greys']);
const DARK_MIDDLE = '#2b2f38';

/**
 * A continuous scheme by name, or from a list of colours, as `ramp`. Low
 * values sit near the background: a one-hue scheme is turned round on dark,
 * and a diverging one gets a dark middle. `reverse` turns it.
 */
export function scheme(name, dark = false, reverse = false) {
    let stops = Array.isArray(name) ? name : SEQUENTIAL[name] || DIVERGING[name];
    if (!stops) throw new Error(`figure: no colour scheme "${name}"; there are ${[...Object.keys(SEQUENTIAL), ...Object.keys(DIVERGING)].join(', ')}`);
    if (dark && HUES.has(name)) stops = stops.slice().reverse();
    if (dark && DIVERGING[name]) {
        const s = stops, mid = (s.length - 1) / 2;
        stops = [s[3], s[2], s[1], mix(s[1], DARK_MIDDLE, 0.6), DARK_MIDDLE, mix(s[mid + 4], DARK_MIDDLE, 0.6), s[mid + 4], s[mid + 3], s[mid + 2]];
    }
    return ramp(reverse ? stops.slice().reverse() : stops);
}
