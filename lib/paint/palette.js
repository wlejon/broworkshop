// palette.js — colours as a limited palette can make them, by numbers before any is laid.
//
//   const mix = mixer(['lemon', 'vermilion', 'ultramarine', 'white']);
//   mix.near('#7d8f5a')     // { paint: { lemon: 0.4, ... }, recipe: '4 parts lemon, 2 ultramarine, a touch of vermilion', color, off }
//   mix.color({ lemon: 0.5, ultramarine: 0.3 })                        // what it dries to, '#rrggbb'
//   mix.string('#c8803c', 5)                                          // that colour, dark to light, as five mixtures
//
// Mixing is Kubelka and Munk's, in the same twelve bands as on the page (lay.bk), so what
// is told here is what the page shows, but for the grain and the evenness of the hand.
import { eyeTable, lightOf, paperBands } from '/lib/paint/pigments.js';

const BANDS = 12, eye = eyeTable();
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), toSrgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** '#rrggbb', [r, g, b] of 0 to 255 or { L, a, b } as linear light. */
export function linear(c) {
    if (typeof c === 'string') { const m = /^#?([0-9a-f]{6})$/i.exec(c); if (!m) throw new TypeError(`a colour is '#rrggbb' or [r, g, b], not '${c}'`); c = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)); }
    if (Array.isArray(c)) return c.slice(0, 3).map((v) => toLinear(v / 255));
    throw new TypeError(`a colour is '#rrggbb' or [r, g, b], not ${JSON.stringify(c)}`);
}
const hex = (rgb) => '#' + rgb.map((v) => Math.round(Math.min(1, Math.max(0, toSrgb(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('');

/** Oklab of linear light: [lightness 0 to 1, toward red, toward yellow]. Even steps look even. */
function lab([r, g, b]) {
    const l = Math.cbrt(Math.max(0, 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)), m = Math.cbrt(Math.max(0, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)), s = Math.cbrt(Math.max(0, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b));
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function unlab([L, a, b]) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
/** Any colour as Oklab, and back as '#rrggbb'. */
export const labOf = (c) => lab(linear(c));
export const colorOf = (l) => hex(unlab(l));
/** How light a colour looks, 0 black to 1 white: what a painter calls its value. */
export const valueOf = (c) => labOf(c)[0];
const apart = (p, q, light = 1) => Math.hypot((p[0] - q[0]) * light, (p[1] - q[1]) * 1.6, (p[2] - q[2]) * 1.6);

/** Light back from a layer (lay.bk's own sum): `k` taken up, `s` thrown back, over `under`. */
function layered(under, k, s) {
    if (k + s < 1e-5) return under;
    const sc = Math.max(s, 1e-4), a = 1 + k / sc, b = Math.sqrt(Math.max(a * a - 1, 1e-8)), e = Math.exp(-2 * Math.min(b * sc, 12)), sh = 0.5 * (1 - e), c = a * sh + b * 0.5 * (1 + e), r = sh / c, t = b * Math.exp(-Math.min(b * sc, 12)) / c;
    return r + t * t * under / Math.max(1 - r * under, 1e-4);
}

/**
 * What a palette can do. `body` for oil, gouache or pastel, false for washes; `on` the colours already
 * there, the first at the bottom (paints, each a layer; `on: []` is bare paper); `color` the paper's own, if it is not white.
 */
export function mixer(names, { body = true, warmth = 0.5, color = null, on = [], most = 3 } = {}) {
    const lights = Object.fromEntries(names.map((n) => [n, lightOf(n, body)])), order = [...names];
    const over = (under, paint) => {
        const out = new Float64Array(BANDS);
        for (let j = 0; j < BANDS; j++) {
            let k = 0, s = 0;
            for (const [name, much] of Object.entries(paint)) { const l = lights[name]; if (!l) throw new Error(`'${name}' is not on this palette (${order.join(', ')})`); k += l[j * 2] * much; s += l[j * 2 + 1] * much; }
            out[j] = layered(under[j], k, s);
        }
        return out;
    };
    const seen = (back) => { const s = [0, 0, 0]; for (let j = 0; j < BANDS; j++) for (let c = 0; c < 3; c++) s[c] += eye[j * 4 + c] * back[j]; return s.map((v) => 0.022 + 0.978 * v); };
    const ground = on.reduce(over, paperBands(warmth, color && linear(color))), look = (paint) => lab(seen(over(ground, paint)));

    /** Amounts turned step by step toward a colour: the best step of each, smaller and smaller. */
    function settle(list, want, total) {
        // (Tried some thousands of times for one colour, so by plain numbers and not through `over`.)
        const n = list.length, ls = list.map((m) => lights[m]), v = new Float64Array(n), most = body ? 2 : 1.6;
        for (let i = 0; i < n; i++) v[i] = total * (i ? 0.6 : 1) / n;
        const fit = () => {
            let r = 0, g = 0, b = 0, sum = 0;
            for (let i = 0; i < n; i++) sum += v[i];
            // Body paint is judged as a whole film of it (amounts that come to 1), which looks the same
            // over a dark ground as over white; a wash is made lighter by water, so its amounts are its own.
            const film = body ? 1 / sum : 1;
            for (let j = 0; j < BANDS; j++) {
                let k = 0, s = 0;
                for (let i = 0; i < n; i++) { k += ls[i][j * 2] * v[i]; s += ls[i][j * 2 + 1] * v[i]; }
                k *= film; s *= film;
                const back = layered(ground[j], k, s);
                r += eye[j * 4] * back; g += eye[j * 4 + 1] * back; b += eye[j * 4 + 2] * back;
            }
            return apart(lab([0.022 + 0.978 * r, 0.022 + 0.978 * g, 0.022 + 0.978 * b]), want, 1.5) + (body ? 0 : 0.002 * sum);
        };
        let best = fit();
        for (let step = 2.2; step > 1.03; step = 1 + (step - 1) * 0.68) for (let turn = 0; turn < 2; turn++) for (let i = 0; i < n; i++) for (let way = 0; way < 2; way++) {
            const was = v[i];
            v[i] = Math.min(most, Math.max(0.002, way ? was / step : was * step));
            const now = fit();
            if (now < best) best = now; else v[i] = was;
        }
        const whole = body ? v.reduce((a, b) => a + b, 0) : 1, paint = Object.fromEntries(list.map((m, i) => [m, v[i] / whole]));
        return { paint, off: apart(look(paint), want) };
    }

    const me = {
        names: order, body,
        /** What a paint dries to over the ground, '#rrggbb'. */
        color: (paint) => hex(seen(over(ground, paint))),
        /** How light, 0 to 1. */
        value: (paint) => look(paint)[0],
        /** The same laid over another, dry. */
        glazed: (...paints) => hex(seen(paints.reduce(over, ground))),
        /**
         * The nearest mixture to a colour, of at most `most` pigments: { paint, recipe, color, off }, `off` how
         * far it falls short (0.02 is hardly seen, over 0.08 the palette has not got it). `among` some of the palette.
         */
        near(color, { among = order, count = most } = {}) {
            const want = labOf(color), one = among.map((n) => ({ list: [n], ...settle([n], want, body ? 1 : 0.4) })).sort((a, b) => a.off - b.off);
            let beam = one.slice(0, 5), best = one[0];
            // Body paint without white hardly makes a light: it is tried with every one.
            if (body && among.includes('white') && !beam.some((o) => o.list[0] === 'white')) beam.push(one.find((o) => o.list[0] === 'white'));
            for (let n = 2; n <= Math.min(count, among.length); n++) {
                const tried = new Set(), next = [];
                for (const { list } of beam) for (const m of among) {
                    if (list.includes(m)) continue;
                    const now = [...list, m].sort(), key = now.join();
                    if (tried.has(key)) continue;
                    tried.add(key);
                    next.push({ list: now, ...settle(now, want, body ? 1 : 0.5) });
                }
                next.sort((a, b) => a.off - b.off);
                beam = next.slice(0, 4);
                // Another pigment has to be worth its place.
                if (next.length && next[0].off < best.off - 0.006) best = next[0];
            }
            const paint = tidy(best.paint, body);
            return { paint, recipe: recipe(paint), color: me.color(paint), off: +apart(look(paint), want).toFixed(4) };
        },
        /** A colour from dark to light in `n` even steps of value, each a mixture. */
        string(color, n = 5, { from = 0.25, to = 0.9 } = {}) {
            const [, a, b] = labOf(color);
            return Array.from({ length: n }, (_, i) => { const L = from + (to - from) * i / Math.max(1, n - 1), rich = 1 - 0.5 * Math.abs(L - 0.55); return me.near(colorOf([L, a * rich, b * rich])); });
        },
    };
    return me;
}

/** Amounts rounded as a hand measures them, what is too little to see left out. */
function tidy(paint, body) {
    const least = body ? 0.003 : 0.006;     // (a very little of a strong blue is seen in white)
    const kept = Object.entries(paint).filter(([, v]) => v > least).sort((a, b) => b[1] - a[1]);
    return Object.fromEntries((kept.length ? kept : Object.entries(paint).slice(0, 1)).map(([n, v]) => [n, +v.toPrecision(2)]));
}

/** A mixture in words, most first: '5 parts white, 2 ochre, a touch of umber'. */
export function recipe(paint) {
    const list = Object.entries(paint).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    if (!list.length) return 'clean water';
    if (list.length === 1) return `${list[0][0]} alone`;
    const parts = list.map(([n, v]) => [n, v / list[0][1]]), unit = parts.filter(([, v]) => v > 0.12).reduce((m, [, v]) => Math.min(m, v), 1), scale = Math.max(1, Math.min(8, Math.round(1 / unit)));
    return parts.map(([n, v], i) => {
        const much = Math.round(v * scale);
        return v <= 0.12 ? (v < 0.03 ? `the least of ${n}` : `a touch of ${n}`) : `${much || 'half a'} ${i ? '' : much === 1 ? 'part ' : 'parts '}${n}`;
    }).join(', ');
}

/** The colour at `t` (0 to 1) along a list of them, evenly spaced, mixed so that the steps look even. */
export function between(colors, t) {
    const e = Math.min(1, Math.max(0, t)) * (colors.length - 1), i = Math.min(colors.length - 2, Math.floor(e)), a = labOf(colors[i]), b = labOf(colors[i + 1]);
    return colorOf(a.map((v, k) => v + (b[k] - v) * (e - i)));
}

/** A colour as five, from its darkest to its lightest, as `dark` (the colour of the shade it stands in) and `light` make it. */
export const tonesOf = (color, { dark = '#241a22', light = '#fff1d6', deep = 0.8, high = 0.7 } = {}) => [between([color, dark], deep), between([color, dark], deep * 0.5), color, between([color, light], high * 0.5), between([color, light], high)];

/** Skin as five tones: its shade warm and red, its light side paler and pinker, not yellower. */
export const skinOf = (color, o = {}) => tonesOf(color, { dark: '#3f1f1e', light: '#ffeae2', deep: 0.78, high: 0.82, ...o });

/** Two paints brought together, `t` of the way to the second; or one made `much` as strong. */
export function mixed(p, q, t = 0.5) {
    const out = {};
    for (const n of new Set([...Object.keys(p), ...Object.keys(q)])) { const v = (p[n] ?? 0) * (1 - t) + (q[n] ?? 0) * t; if (v > 0) out[n] = +v.toFixed(4); }
    return out;
}
export const thinned = (paint, much) => Object.fromEntries(Object.entries(paint).map(([n, v]) => [n, +(v * much).toFixed(4)]));
