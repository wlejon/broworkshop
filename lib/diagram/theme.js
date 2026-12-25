// lib/diagram/theme.js — colours of light and dark. A node, group or edge says
// what it is with `tone`; `fill`, `stroke` and `ink` override it with any CSS colour.

const LIGHT = {
    dark: false, bg: '#ffffff', ink: '#1b1e25', muted: '#5b6270', line: '#5f6776', edge: '#5f6776', grid: '#e6e8ed', accent: '#2563eb', shadow: '#0f172a',
    group: { fill: '#f5f6f9', stroke: '#c9ced8', ink: '#4a5160' },
    tones: {
        plain: ['#ffffff', '#8b94a5', '#1b1e25'], grey: ['#eceef2', '#8b94a5', '#1b1e25'], blue: ['#e3edfd', '#4b7fd6', '#16305e'], green: ['#dff3e6', '#3f9a62', '#143f26'],
        amber: ['#fdf0d2', '#c08a1e', '#4d3505'], red: ['#fce4e2', '#cf5148', '#5c1712'], purple: ['#ece6fb', '#7f62cc', '#33215f'], teal: ['#dbf2f2', '#2f8f93', '#0f3e40'], pink: ['#fbe4f0', '#c2578f', '#551b3a'],
        solid: ['#2563eb', '#2563eb', '#ffffff'], dark: ['#2b313d', '#2b313d', '#ffffff'], note: ['#fff8d6', '#cdb75a', '#443a0d'],
    },
};
const DARK = {
    dark: true, bg: '#15171c', ink: '#eceef3', muted: '#a4abb9', line: '#99a1b1', edge: '#99a1b1', grid: '#2a2e38', accent: '#6ea0ff', shadow: '#000000',
    group: { fill: '#1c1f27', stroke: '#434a59', ink: '#b9c0cd' },
    tones: {
        plain: ['#232731', '#6e778a', '#eceef3'], grey: ['#2f3440', '#7b8496', '#eceef3'], blue: ['#1d3154', '#5b8de0', '#dbe7ff'], green: ['#183a27', '#4fae75', '#d3f3df'],
        amber: ['#433211', '#cf9d37', '#fdeccb'], red: ['#4a1f1d', '#d9675e', '#ffdedb'], purple: ['#32275a', '#9479e0', '#e9e1ff'], teal: ['#143b3e', '#45a8ac', '#d2f4f4'], pink: ['#47203a', '#cf6ba0', '#ffdcee'],
        solid: ['#3b74ee', '#3b74ee', '#ffffff'], dark: ['#dfe3ea', '#dfe3ea', '#15171c'], note: ['#423c1c', '#a8964a', '#f8efc6'],
    },
};

export const TONES = Object.keys(LIGHT.tones);
/** Tones given in turn to lanes, sections and branches that have none. */
export const TURN = ['blue', 'green', 'amber', 'purple', 'teal', 'red', 'pink', 'grey'];

/** 'light', 'dark', or an object over either: `{ base: 'dark', accent: '#0f0', tones: { mine: [fill, stroke, ink] } }`. */
export function themeOf(theme = 'light') {
    const name = typeof theme === 'string' ? theme : theme.base || 'light', base = name === 'dark' ? DARK : name === 'light' ? LIGHT : null;
    if (!base) throw new Error(`diagram: no theme "${name}"; there are light and dark`);
    if (typeof theme === 'string') return base;
    return { ...base, ...theme, group: { ...base.group, ...theme.group }, tones: { ...base.tones, ...theme.tones } };
}

let ctx = null;
const parsed = new Map();
/** Any CSS colour as [r, g, b, a], each 0 to 255 but a; null for what is none. */
export function rgb(color) {
    if (parsed.has(color)) return parsed.get(color);
    if (!ctx) ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = '#010203'; ctx.fillStyle = String(color);
    const s = String(ctx.fillStyle);
    let out = null;
    if (/^#[0-9a-f]{6}/i.test(s)) out = [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)).concat(s.length > 7 ? parseInt(s.slice(7, 9), 16) / 255 : 1);
    else { const m = s.match(/[\d.]+/g); if (m && m.length >= 3) out = [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]]; }
    if (out && out[0] === 1 && out[1] === 2 && out[2] === 3 && !/^#010203$/i.test(color)) out = null;
    parsed.set(color, out);
    return out;
}

const light = (c) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };

/** The contrast of two colours, 1 to 21, or null when one cannot be read. */
export function contrast(a, b) {
    const p = rgb(a), q = rgb(b);
    if (!p || !q) return null;
    const x = light(p), y = light(q);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** What a thing is painted with: `{ fill, stroke, ink }` from its tone and its own colours. */
export function paintOf(it, theme, tone = 'plain') {
    const name = it.tone || tone, t = theme.tones[name];
    if (!t) throw new Error(`diagram: no tone "${name}"; there are ${Object.keys(theme.tones).join(', ')}`);
    const fill = it.fill || t[0], own = it.fill && rgb(it.fill);
    // Letters on a colour of the author's own are whichever of black and white shows.
    const ink = !it.fill ? t[2] : !own || own[3] < 0.5 ? theme.ink : contrast(fill, '#ffffff') > 4.5 ? '#ffffff' : '#15171c';
    return { fill, stroke: it.stroke || (own ? fill : t[1]), ink: it.ink || ink };
}
