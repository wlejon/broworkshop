// signs.js — small drawings that stand inside a line of text, so that rules are shown and
// not told. In a string {coin} is a coin, {5d} the Drill 5, {5d?} its empty place, {d} a
// Drill's mark, {_} a place for any piece, {p1} the second player; the rest is written as it is.
import { DRILL, BRACE, LURE, isCircuit, kindOf, numberOf, sorted } from "./sets.js";

export const KIND = [
    { ink: '#c8452a', glow: '#ff8a5c' }, { ink: '#2567b8', glow: '#6fb2ff' }, { ink: '#9a3fa8', glow: '#e79af2' }, { ink: '#23804a', glow: '#74dc98' },
];
export const PEOPLE = ['#ffd166', '#6fd3e8', '#ff9fb2', '#b6e36b'];
const FONT = 'system-ui, "Helvetica Neue", sans-serif', TAU = 2 * Math.PI, DARK = '#12181b', GOLD = '#ffcf5c', LIGHT = '#f3eee2', RED = '#ff8a78', GREEN = '#9ad8a6', STEEL = '#aebcc2', LETTERS = 'dblc';

/** A kind's own shape, so that colour is never alone. */
export function mark(g, kind, x, y, r) {
    g.beginPath();
    if (kind === DRILL) { g.moveTo(x, y - r); g.lineTo(x + r * 0.95, y + r * 0.75); g.lineTo(x - r * 0.95, y + r * 0.75); }
    else if (kind === BRACE) g.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
    else if (kind === LURE) g.arc(x, y, r * 0.92, 0, TAU);
    else { const a = r * 0.34, b = r * 0.98; g.moveTo(x - a, y - b); for (const [u, v] of [[a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]]) g.lineTo(x + u, y + v); }
    g.closePath(); g.fill();
}

// --- the drawings: each in a square from -1 to 1 ---------------------------------------------------

const line = (g, c, w, ...pts) => { g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = DARK; g.lineWidth = w + 0.2; g.stroke(); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
const fill = (g, c, ...pts) => { g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.lineJoin = 'round'; g.strokeStyle = DARK; g.lineWidth = 0.2; g.stroke(); g.fillStyle = c; g.fill(); };
const disc = (g, c, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.strokeStyle = DARK; g.lineWidth = 0.2; g.stroke(); g.fillStyle = c; g.fill(); };
const box = (g, c, x, y, w, h, r = 0.12) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.strokeStyle = DARK; g.lineWidth = 0.2; g.stroke(); g.fillStyle = c; g.fill(); };
const ring = (g, c, x, y, r, w, from = 0, to = TAU) => { g.beginPath(); g.arc(x, y, r, from, to); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
const coin = (g, x, y, r) => { disc(g, '#b47b1d', x, y, r); g.beginPath(); g.arc(x, y - r * 0.08, r * 0.88, 0, TAU); g.fillStyle = GOLD; g.fill(); ring(g, '#b47b1d', x, y - r * 0.08, r * 0.52, r * 0.15); };
const hood = (g, c, x = 0, y = 0, k = 1) => { g.save(); g.translate(x, y); g.scale(k, k); g.beginPath(); g.moveTo(0, -0.95); g.bezierCurveTo(0.55, -0.6, 0.5, -0.25, 0.42, -0.1); g.lineTo(0.72, 0.9); g.lineTo(-0.72, 0.9); g.lineTo(-0.42, -0.1); g.bezierCurveTo(-0.5, -0.25, -0.55, -0.6, 0, -0.95); g.closePath(); g.strokeStyle = DARK; g.lineWidth = 0.2; g.stroke(); g.fillStyle = c; g.fill(); g.beginPath(); g.ellipse(0, -0.3, 0.3, 0.22, 0, 0, TAU); g.fillStyle = '#20262a'; g.fill(); g.fillStyle = '#fff'; for (const d of [-0.12, 0.12]) { g.beginPath(); g.arc(d, -0.3, 0.07, 0, TAU); g.fill(); } g.restore(); };
const padlock = (g, c, open) => { ring(g, DARK, open ? 0.42 : 0, -0.28, 0.4, 0.42, Math.PI, TAU); ring(g, c, open ? 0.42 : 0, -0.28, 0.4, 0.2, Math.PI, TAU); if (!open) for (const d of [-0.4, 0.4]) line(g, c, 0.2, [d, -0.28], [d, 0]); else line(g, c, 0.2, [0.02, -0.28], [0.02, 0]); box(g, c, -0.68, -0.08, 1.36, 0.98); disc(g, '#3a2d12', 0, 0.32, 0.12); g.fillStyle = '#3a2d12'; g.fillRect(-0.07, 0.34, 0.14, 0.28); };
const wheel = (g, c, inner) => { disc(g, c, 0, 0, 0.92); disc(g, inner, 0, 0, 0.62); for (let k = 0; k < 3; k++) { const a = k * TAU / 6 + 0.26; line(g, c, 0.13, [-0.5 * Math.cos(a), -0.5 * Math.sin(a)], [0.5 * Math.cos(a), 0.5 * Math.sin(a)]); } disc(g, c, 0, 0, 0.2); };
const star = (g) => { g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * TAU / 10, r = k % 2 ? 0.42 : 0.96; g.lineTo(r * Math.cos(a), 0.06 + r * Math.sin(a)); } g.closePath(); g.lineJoin = 'round'; };
const dashed = (g, w, h, c = '#d8d2c3') => { g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 0.2); g.fillStyle = '#12181b90'; g.fill(); g.setLineDash([0.3, 0.2]); g.strokeStyle = c; g.lineWidth = 0.15; g.stroke(); g.setLineDash([]); };
const bench = (g, x, y, n, c = '#f4efe2') => { for (let k = 0; k < n; k++) box(g, c, x + k * 0.62, y, 0.46, 1, 0.1); };

/** Each: how wide it is, of its height, and how it is drawn. */
const SIGNS = {
    coin: [0.9, (g) => coin(g, 0, 0, 0.78)],
    half: [0.9, (g) => { ring(g, '#e2cf9a', 0, 0, 0.74, 0.14); g.save(); g.beginPath(); g.rect(-1, -1, 1, 2); g.clip(); coin(g, 0, 0, 0.8); g.restore(); line(g, '#e2cf9a', 0.1, [0, -0.74], [0, 0.74]); }],
    coins: [1.1, (g) => { coin(g, -0.42, 0.4, 0.5); coin(g, 0.42, 0.4, 0.5); coin(g, 0, -0.36, 0.5); }],
    lock: [0.85, (g) => padlock(g, GOLD)], late: [0.85, (g) => padlock(g, RED)], shut: [0.85, (g) => padlock(g, '#8fa0a6')], open: [1, (g) => padlock(g, GREEN, true)],
    vault: [1, (g) => wheel(g, STEEL, '#4b5a61')], goldvault: [1, (g) => wheel(g, GOLD, '#7a5a1c')], openvault: [1, (g) => wheel(g, GREEN, '#2f5a3c')],
    bell: [0.95, (g) => { g.beginPath(); g.moveTo(-0.8, 0.5); g.quadraticCurveTo(-0.5, 0.25, -0.5, -0.15); g.arc(0, -0.2, 0.5, Math.PI, 0); g.quadraticCurveTo(0.5, 0.25, 0.8, 0.5); g.closePath(); g.strokeStyle = DARK; g.lineWidth = 0.2; g.stroke(); g.fillStyle = GOLD; g.fill(); disc(g, GOLD, 0, 0.7, 0.18); disc(g, GOLD, 0, -0.8, 0.12); }],
    dawn: [1.1, (g) => { for (let k = 0; k < 5; k++) { const a = Math.PI + (k + 0.5) * Math.PI / 5; line(g, '#ffb45c', 0.14, [0.62 * Math.cos(a), 0.4 + 0.62 * Math.sin(a)], [0.98 * Math.cos(a), 0.4 + 0.98 * Math.sin(a)]); } g.beginPath(); g.arc(0, 0.4, 0.44, Math.PI, 0); g.closePath(); g.fillStyle = '#ffb45c'; g.fill(); line(g, '#ffb45c', 0.14, [-0.95, 0.5], [0.95, 0.5]); }],
    bank: [1.05, (g) => { box(g, '#a36a2c', -0.85, -0.1, 1.7, 0.9); g.beginPath(); g.moveTo(-0.85, -0.14); g.bezierCurveTo(-0.85, -0.95, 0.85, -0.95, 0.85, -0.14); g.closePath(); g.strokeStyle = DARK; g.lineWidth = 0.2; g.stroke(); g.fillStyle = '#c4873d'; g.fill(); for (const d of [-0.58, 0.42]) { g.fillStyle = GOLD; g.fillRect(d, -0.62, 0.16, 1.42); } box(g, GOLD, -0.17, -0.22, 0.34, 0.42, 0.06); }],
    hammer: [1.05, (g) => { g.save(); g.rotate(-0.6); line(g, '#c99a6a', 0.2, [0, -0.2], [0, 0.95]); box(g, RED, -0.72, -0.8, 1.44, 0.66); g.restore(); }],
    boom: [1.05, (g) => { g.beginPath(); for (let k = 0; k < 16; k++) { const a = k * TAU / 16, r = k % 2 ? 0.55 : 0.98; g.lineTo(r * Math.cos(a), r * Math.sin(a)); } g.closePath(); g.strokeStyle = DARK; g.lineWidth = 0.2; g.stroke(); g.fillStyle = RED; g.fill(); }],
    hand: [1.2, (g) => { for (const [a, x] of [[-0.35, -0.5], [0, 0], [0.35, 0.5]]) { g.save(); g.translate(x, 0.1 + Math.abs(x) * 0.25); g.rotate(a); box(g, '#f4efe2', -0.3, -0.62, 0.6, 1.1, 0.12); g.restore(); } }],
    pointer: [0.85, (g) => fill(g, '#fff', [-0.5, -0.9], [-0.5, 0.62], [-0.12, 0.3], [0.12, 0.88], [0.38, 0.76], [0.14, 0.2], [0.62, 0.16])],
    rclick: [0.8, (g) => { box(g, '#e9e2cf', -0.6, -0.92, 1.2, 1.84, 0.58); g.save(); g.beginPath(); g.roundRect(-0.6, -0.92, 1.2, 1.84, 0.58); g.clip(); g.fillStyle = '#ff9f2e'; g.fillRect(0, -0.92, 0.6, 0.85); g.restore(); g.strokeStyle = DARK; g.lineWidth = 0.1; g.beginPath(); g.moveTo(0, -0.9); g.lineTo(0, -0.07); g.moveTo(-0.6, -0.07); g.lineTo(0.6, -0.07); g.stroke(); }],
    keys: [1.6, (g) => { for (const [x, y, a] of [[0, -0.5, 0], [-0.98, 0.45, -Math.PI / 2], [0, 0.45, Math.PI], [0.98, 0.45, Math.PI / 2]]) { g.save(); g.translate(x, y); box(g, '#e9e2cf', -0.42, -0.42, 0.84, 0.84, 0.16); g.rotate(a); g.fillStyle = DARK; g.beginPath(); g.moveTo(0, -0.22); g.lineTo(0.22, 0.16); g.lineTo(-0.22, 0.16); g.fill(); g.restore(); } }],
    to: [0.95, (g) => { line(g, LIGHT, 0.2, [-0.65, 0], [0.6, 0]); line(g, LIGHT, 0.2, [0.2, -0.42], [0.64, 0], [0.2, 0.42]); }],
    swap: [1.05, (g) => { for (const d of [1, -1]) { g.save(); g.scale(d, d); line(g, LIGHT, 0.19, [-0.72, -0.36], [0.62, -0.36]); line(g, LIGHT, 0.19, [0.3, -0.7], [0.68, -0.36], [0.3, -0.04]); g.restore(); } }],
    up: [0.9, (g) => { line(g, LIGHT, 0.2, [0, 0.35], [0, -0.75]); line(g, LIGHT, 0.2, [-0.42, -0.34], [0, -0.78], [0.42, -0.34]); line(g, LIGHT, 0.2, [-0.6, 0.78], [0.6, 0.78]); }],
    back: [1, (g) => { g.lineCap = 'round'; g.beginPath(); g.moveTo(-0.5, -0.3); g.lineTo(0.25, -0.3); g.arc(0.25, 0.18, 0.48, -Math.PI / 2, Math.PI / 2); g.lineTo(-0.3, 0.66); g.strokeStyle = DARK; g.lineWidth = 0.42; g.stroke(); g.strokeStyle = LIGHT; g.lineWidth = 0.2; g.stroke(); line(g, LIGHT, 0.2, [-0.3, -0.72], [-0.72, -0.3], [-0.3, 0.12]); }],
    tick: [0.9, (g) => line(g, GREEN, 0.28, [-0.6, 0.05], [-0.15, 0.5], [0.65, -0.5])],
    no: [0.8, (g) => { line(g, RED, 0.26, [-0.48, -0.48], [0.48, 0.48]); line(g, RED, 0.26, [0.48, -0.48], [-0.48, 0.48]); }],
    eye: [1.1, (g) => { g.beginPath(); g.moveTo(-0.95, 0); g.quadraticCurveTo(0, -1.1, 0.95, 0); g.quadraticCurveTo(0, 1.1, -0.95, 0); g.closePath(); g.strokeStyle = DARK; g.lineWidth = 0.2; g.stroke(); g.fillStyle = '#fff'; g.fill(); disc(g, '#2567b8', 0, 0, 0.32); }],
    busy: [1.1, (g) => { for (const d of [-0.6, 0, 0.6]) disc(g, LIGHT, d, 0, 0.2); }],
    dice: [0.95, (g) => { box(g, '#f4efe2', -0.75, -0.75, 1.5, 1.5, 0.25); for (const [x, y] of [[-0.38, -0.38], [0.38, -0.38], [0, 0], [-0.38, 0.38], [0.38, 0.38]]) { g.beginPath(); g.arc(x, y, 0.14, 0, TAU); g.fillStyle = '#20262a'; g.fill(); } }],
    robot: [0.95, (g) => { line(g, STEEL, 0.12, [0, -0.5], [0, -0.85]); disc(g, RED, 0, -0.86, 0.12); box(g, STEEL, -0.7, -0.5, 1.4, 1.2, 0.25); for (const d of [-0.3, 0.3]) { g.beginPath(); g.arc(d, -0.02, 0.15, 0, TAU); g.fillStyle = '#20262a'; g.fill(); } g.fillStyle = '#20262a'; g.fillRect(-0.32, 0.32, 0.64, 0.12); }],
    star: [1, (g) => { star(g); g.strokeStyle = DARK; g.lineWidth = 0.2; g.stroke(); g.fillStyle = GOLD; g.fill(); }], nostar: [1, (g) => { star(g); g.fillStyle = '#12181b90'; g.fill(); g.strokeStyle = '#94a3a8'; g.lineWidth = 0.14; g.stroke(); }],
    cup: [1, (g) => { for (const d of [-0.55, 0.55]) ring(g, GOLD, d, -0.4, 0.26, 0.14); g.beginPath(); g.moveTo(-0.55, -0.85); g.lineTo(0.55, -0.85); g.quadraticCurveTo(0.5, 0.15, 0, 0.2); g.quadraticCurveTo(-0.5, 0.15, -0.55, -0.85); g.closePath(); g.fillStyle = GOLD; g.fill(); g.fillRect(-0.09, 0.1, 0.18, 0.5); g.fillRect(-0.45, 0.58, 0.9, 0.22); }],
    boot: [1, (g) => fill(g, '#c4873d', [-0.45, -0.85], [0.15, -0.85], [0.15, 0.1], [0.85, 0.35], [0.85, 0.8], [-0.45, 0.8])],
    magnet: [1, (g) => { g.beginPath(); g.moveTo(-0.5, -0.75); g.lineTo(-0.5, 0.1); g.arc(0, 0.1, 0.5, Math.PI, 0, true); g.lineTo(0.5, -0.75); g.lineCap = 'butt'; g.strokeStyle = DARK; g.lineWidth = 0.6; g.stroke(); g.strokeStyle = '#e0584a'; g.lineWidth = 0.4; g.stroke(); g.fillStyle = '#e9e2cf'; for (const d of [-0.7, 0.3]) g.fillRect(d, -0.85, 0.4, 0.32); }],
    wait: [0.8, (g) => { fill(g, '#e9e2cf', [-0.5, -0.8], [0.5, -0.8], [0, 0]); fill(g, GOLD, [-0.5, 0.8], [0.5, 0.8], [0, 0]); line(g, '#c4873d', 0.16, [-0.6, -0.82], [0.6, -0.82]); line(g, '#c4873d', 0.16, [-0.6, 0.82], [0.6, 0.82]); }],
    // What the warden is after: the longest row, the richest, the newest, whoever carries the most.
    long: [1.75, (g) => bench(g, -1.48, -0.5, 5, '#ffb3a6')],
    rich: [1.1, (g) => SIGNS.coins[1](g)],
    new: [1.6, (g) => { bench(g, -1.4, -0.5, 2, '#ffb3a6'); box(g, '#fff3c4', -0.16, -0.5, 0.46, 1, 0.1); for (let k = 0; k < 4; k++) { const a = k * TAU / 8; line(g, '#fff3c4', 0.13, [0.92 - 0.42 * Math.cos(a), -0.3 - 0.42 * Math.sin(a)], [0.92 + 0.42 * Math.cos(a), -0.3 + 0.42 * Math.sin(a)]); } }],
    hunter: [1.05, (g) => { hood(g, '#ffb3a6', 0, 0.3, 0.72); coin(g, 0, -0.68, 0.32); coin(g, -0.62, -0.5, 0.26); coin(g, 0.62, -0.5, 0.26); }],
    p: [0.9, (g) => hood(g, LIGHT)], p0: [0.9, (g) => hood(g, PEOPLE[0])], p1: [0.9, (g) => hood(g, PEOPLE[1])], p2: [0.9, (g) => hood(g, PEOPLE[2])], p3: [0.9, (g) => hood(g, PEOPLE[3])],
    _: [0.8, (g) => dashed(g, 1.3, 1.6)],
};
for (let k = 1; k < 4; k++) SIGNS['wit' + k] = [0.9, (g) => { for (let i = 0; i < 3; i++) box(g, i < k ? GOLD : '#4b5a61', -0.8 + i * 0.58, 0.45 - i * 0.55, 0.42, 0.35 + i * 0.55, 0.06); }];

const TILE = /^(\d?)([dblc])(\??)$/;
const wideOf = (name) => { const t = TILE.exec(name); return t ? (t[1] ? 1.36 : 0.75) : SIGNS[name][0]; };
const known = (name) => !!SIGNS[name] || TILE.test(name);
/** One sign, s high, about (x, y). */
export function sign(g, name, x, y, s) {
    const t = TILE.exec(name);
    g.save(); g.translate(x, y); g.scale(s / 2, s / 2); g.setLineDash([]); g.lineCap = 'butt';
    if (!t) SIGNS[name][1](g);
    else {
        const kind = LETTERS.indexOf(t[2]);
        if (!t[1]) { g.fillStyle = DARK; mark(g, kind, 0, 0, 0.82); g.fillStyle = KIND[kind].glow; mark(g, kind, 0, 0, 0.66); }
        else {
            const c = t[3] ? KIND[kind].glow : KIND[kind].ink;
            if (t[3]) dashed(g, 2.4, 1.7, c); else box(g, '#f4efe2', -1.24, -0.86, 2.48, 1.72, 0.26);
            g.fillStyle = c; g.font = `750 14px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.scale(0.1, 0.1); g.fillText(t[1], -5, 0.8); g.restore();
            mark(g, kind, 0.6, 0, 0.42);
        }
    }
    g.restore();
}
/** A line taken apart: words, and signs as { name }. */
const taken = new Map();
function parts(text) {
    let out = taken.get(text);
    if (out) return out;
    out = String(text).split(/(\{[^{}]+\})/).filter(Boolean).map((p) => (p[0] === '{' && known(p.slice(1, -1)) ? { name: p.slice(1, -1) } : p));
    if (taken.size > 500) taken.clear();
    taken.set(text, out); return out;
}
export const hasSigns = (text) => String(text).includes('{');
/** How high a sign is beside letters of so many pixels, and the air beside it. */
const HIGH = 1.28, AIR = 0.12;
export function widthOf(g, text, px, weight = 600) { g.font = `${weight} ${px}px ${FONT}`; return parts(text).reduce((w, p) => w + (p.name ? (wideOf(p.name) * HIGH + AIR) * px : g.measureText(p).width), 0); }
/** A line with signs on a canvas; `letters(text, x)` writes what is written, from its left end. */
export function drawLine(g, text, x, y, px, align, weight, letters) {
    let l = x - widthOf(g, text, px, weight) * ({ left: 0, center: 0.5, right: 1 }[align]);
    for (const p of parts(text)) {
        if (p.name) { const w = (wideOf(p.name) * HIGH + AIR) * px; sign(g, p.name, l + w / 2, y, px * HIGH); l += w; }
        else { g.font = `${weight} ${px}px ${FONT}`; const w = g.measureText(p).width; letters(p, l); l += w; }
    }
}
/** The same line inside an element. `says`: what it says in words, for whoever rests the pointer on it or cannot see it. */
export function signs(el, text, says = '', px = 0) {
    const size = px || Math.round(parseFloat(getComputedStyle(el).fontSize) || 17), key = `${size} ${text}`;
    if (el.dataset.signs !== text || el.dataset.key !== key) {
        el.dataset.signs = text; el.dataset.key = key;
        el.replaceChildren(...parts(text).map((p) => {
            if (!p.name) return document.createTextNode(p);
            const c = document.createElement('canvas'), k = (globalThis.devicePixelRatio || 1) * 2, s = size * HIGH, w = Math.ceil(wideOf(p.name) * s + 2), h = Math.ceil(s + 2);
            c.className = 'sign'; c.width = w * k; c.height = h * k; c.style.width = w + 'px'; c.style.height = h + 'px';
            const g = c.getContext('2d'); g.scale(k, k); sign(g, p.name, w / 2, h / 2, s); return c;
        }));
    }
    if (says) { el.dataset.says = says; el.setAttribute('aria-label', says); } else { delete el.dataset.says; el.removeAttribute('aria-label'); }
}
/** What a row on a bench still lacks: the empty places, or what is there twice. */
export function lackSigns(ids) {
    if (!ids.length || isCircuit(ids)) return '';
    const s = sorted(ids), tile = (n, k, end = '') => `{${n}${LETTERS[k]}${end}}`, kinds = new Set(s.map(kindOf)), numbers = new Set(s.map(numberOf)), k = kindOf(s[0]);
    if (s.length === 1) return '{_}{_}';
    if (kinds.size === 1) {
        for (let i = 1; i < s.length; i++) {
            const a = numberOf(s[i - 1]), b = numberOf(s[i]);
            if (a === b) return `${tile(a, k)}${tile(a, k)}{no}`;
            if (b > a + 1) return Array.from({ length: b - a - 1 }, (_, j) => tile(a + 1 + j, k, '?')).join('');
        }
        const a = numberOf(s[0]), b = numberOf(s.at(-1)); return [a > 1 && tile(a - 1, k, '?'), b < 9 && tile(b + 1, k, '?')].filter(Boolean).join(' / ');
    }
    if (numbers.size === 1) {
        const twice = s.find((id, i) => s.some((o, j) => j !== i && kindOf(o) === kindOf(id)));
        return twice !== undefined ? `${tile(numberOf(twice), kindOf(twice))}${tile(numberOf(twice), kindOf(twice))}{no}` : [0, 1, 2, 3].filter((o) => !kinds.has(o)).map((o) => tile(numberOf(s[0]), o, '?')).join(' / ');
    }
    return '{no}';
}
