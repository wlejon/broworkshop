// apps/tailor/prints.js: what is printed on a cloth: tiles that repeat, drawn evenly about their corner, so that where a
// piece is laid with its match point on a corner its neighbour's stripes meet it.

import { FABRICS } from '/lib/tailor/index.js';

/** `repeat` [across, along] in cm, 0 for none. `draw(c, w, h, base, pale)` fills a tile of so many pixels. */
export const PRINTS = {
    plain: { repeat: null },
    stripes: { repeat: [2.4, 0], draw: (c, w, h, base, pale) => { bars(c, w, h, pale, base); } },
    'wide stripes': { repeat: [8, 0], draw: (c, w, h, base, pale) => { bars(c, w, h, pale, base); } },
    'cross stripes': { repeat: [0, 3], draw: (c, w, h, base, pale) => { c.fillStyle = pale; c.fillRect(0, 0, w, h); c.fillStyle = base; c.fillRect(0, 0, w, h / 4); c.fillRect(0, h * 0.75, w, h / 4); } },
    gingham: { repeat: [1.6, 1.6], draw: (c, w, h, base, pale) => { bars(c, w, h, pale, mix(base, pale, 0.5)); c.globalAlpha = 0.5; c.fillStyle = base; c.fillRect(0, 0, w, h / 4); c.fillRect(0, h * 0.75, w, h / 4); c.globalAlpha = 1; } },
    check: { repeat: [10, 10], draw: (c, w, h, base) => {
        const dark = mix(base, '#101418', 0.45), light = mix(base, '#f4efe6', 0.75);
        c.fillStyle = base; c.fillRect(0, 0, w, h);
        for (const [at, wide, colour, alpha] of [[0, 0.3, dark, 0.45], [0.5, 0.035, light, 0.8], [0.4, 0.02, dark, 0.6], [0.6, 0.02, dark, 0.6]]) { c.globalAlpha = alpha; c.fillStyle = colour; for (const k of [0, 1]) { c.fillRect((at + k - wide / 2) * w, 0, wide * w, h); c.fillRect(0, (at + k - wide / 2) * h, w, wide * h); } }
        c.globalAlpha = 1;
    } },
    dots: { repeat: [3, 3], draw: (c, w, h, base, pale) => { c.fillStyle = base; c.fillRect(0, 0, w, h); c.fillStyle = pale; for (const [x, y] of FIVE) { c.beginPath(); c.arc(x * w, y * h, w * 0.13, 0, 7); c.fill(); } } },
    sprigs: { repeat: [6, 6], draw: (c, w, h, base, pale) => {
        c.fillStyle = pale; c.fillRect(0, 0, w, h);
        // A flower on its stalk with two leaves: it has an upper end, so all pieces lie one way.
        for (const [x, y] of FIVE) {
            const X = x * w, Y = y * h, r = w * 0.055;
            c.strokeStyle = c.fillStyle = '#5f7a4c'; c.lineWidth = w * 0.014; c.beginPath(); c.moveTo(X, Y); c.lineTo(X, Y + 4.2 * r); c.stroke();
            for (const s of [-1, 1]) { c.beginPath(); c.moveTo(X, Y + 3.4 * r); c.quadraticCurveTo(X + s * 2.4 * r, Y + 2.8 * r, X + s * 2.2 * r, Y + 1.6 * r); c.quadraticCurveTo(X + s * 0.6 * r, Y + 1.9 * r, X, Y + 3.4 * r); c.fill(); }
            c.fillStyle = base; for (let i = 0; i < 5; i++) { const a = (i / 5 - 0.25) * 2 * Math.PI; c.beginPath(); c.arc(X + r * 1.05 * Math.cos(a), Y + r * 1.05 * Math.sin(a), r * 0.8, 0, 7); c.fill(); }
            c.fillStyle = '#e8c75a'; c.beginPath(); c.arc(X, Y, r * 0.55, 0, 7); c.fill();
        }
    } },
};
const FIVE = [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]];
const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const mix = (a, b, t) => { const p = parts(a), q = parts(b); return `#${p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
function bars(c, w, h, back, front) { c.fillStyle = back; c.fillRect(0, 0, w, h); c.fillStyle = front; c.fillRect(0, 0, w / 4, h); c.fillRect(w * 0.75, 0, w / 4, h); }

export const COLOURS = { white: '#ece8df', cream: '#e2d6bd', sand: '#c4ae88', yellow: '#d9ab3b', orange: '#c96f35', red: '#b13a37', pink: '#cf8a96', purple: '#6f4a7d', navy: '#2b3a5c', blue: '#4574a4', turquoise: '#3f8f92', green: '#53794d', olive: '#77753f', brown: '#74513a', grey: '#7d8287', black: '#2c2d31' };

/** What cloths there are to choose from; lining and interfacing are not for the outside. */
export const CLOTHS = Object.keys(FABRICS).filter((n) => !['lining', 'interfacing'].includes(n));
const OWN = { 'striped cotton': 'stripes', 'cotton gingham': 'gingham' };
/** A cloth for lib/tailor by name, colour, print and width in cm. `chosen`: the colour is one that was asked for, and stays when the cloth changes. */
export function clothOf(name, { color = null, print = null, width = null, chosen = !!color } = {}) {
    if (!FABRICS[name]) throw new RangeError(`There is no cloth "${name}"; there are ${CLOTHS.join(', ')}`);
    const p = print || OWN[name] || 'plain';
    if (!PRINTS[p]) throw new RangeError(`There is no print "${p}"; there are ${Object.keys(PRINTS).join(', ')}`);
    return { name, ...(width ? { width } : {}), color: color || FABRICS[name].color, print: p, repeat: p === OWN[name] ? FABRICS[name].repeat : PRINTS[p].repeat, chosen };
}
/** The same for any cloth a plan has. */
export const lookOf = (fabric) => { const f = typeof fabric === 'string' ? { name: fabric } : fabric || { name: 'cotton poplin' }; return f.print ? f : { ...clothOf(f.name in FABRICS ? f.name : 'cotton poplin'), ...f, print: OWN[f.name] || 'plain' }; };

const kept = new Map();
/** The tile of a cloth: { canvas, size: [cm, cm], px } with `px` pixels to a cm; null for a plain one. */
export function tileOf(fabric) {
    const f = lookOf(fabric), { draw } = PRINTS[f.print] || PRINTS.plain, [rx, ry] = f.repeat || [0, 0];
    if (!draw || (!rx && !ry)) return null;
    const key = `${f.print} ${f.color} ${rx} ${ry}`;
    if (kept.has(key)) return kept.get(key);
    // Stripes go on for ever one way: there a tile is as long as it is wide.
    const size = [rx || ry, ry || rx], px = Math.min(64, Math.round(256 / Math.max(...size))), canvas = document.createElement('canvas');
    canvas.width = Math.round(size[0] * px);
    canvas.height = Math.round(size[1] * px);
    draw(canvas.getContext('2d'), canvas.width, canvas.height, f.color, mix(f.color, '#f4efe6', 0.86));
    const tile = { canvas, size, key };
    if (kept.size > 60) kept.clear();
    kept.set(key, tile);
    return tile;
}
/** The cloth as a fill of a canvas; `at` takes cm on the cloth [across, along] to where they are drawn. */
export function fillOf(c, fabric, at) {
    const t = tileOf(fabric);
    if (!t) return lookOf(fabric).color;
    const p = c.createPattern(t.canvas, 'repeat'), o = at([0, 0]), x = at([t.size[0], 0]), y = at([0, -t.size[1]]), { width: w, height: H } = t.canvas;
    p.setTransform({ a: (x[0] - o[0]) / w, b: (x[1] - o[1]) / w, c: (y[0] - o[0]) / H, d: (y[1] - o[1]) / H, e: o[0], f: o[1] });
    return p;
}
