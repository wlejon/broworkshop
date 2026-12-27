// shapes.js — the plain shapes of Shatterbank on a flat canvas: slabs, cracks, stacks
// of coins, guards and thieves. Each stands with its foot at (x, y); `u` is a tile wide.
import { HOLES, THROWER, HAMMER, BELL, TOLL, BRUTE, SWIFT, MAGPIE } from "./floor.js";

export const TAU = 2 * Math.PI, DEEPNESS = 0.72, THICK = 0.17;
export const GUARD_COLOURS = ['#4f9be0', '#e0674a', '#59b98a', '#a884e0'];
const THIEF_COLOURS = ['#6d6480', '#5d7a8a', '#8a5a5e', '#7c8a56', '#3c3550'];
/** Coins lie in columns of eight beside each other, so that no pile hides what is behind it: three full ones are the most a floor carries. */
const COLUMN = 8, COIN = 0.04, ROUND = 0.15;
/** Where the columns stand, as shares of a tile: three in front, and what is too much behind them. */
const columns = (n) => { const k = Math.ceil(n / COLUMN), front = Math.min(3, k), out = []; for (let i = 0; i < k; i++) { const row = Math.floor(i / 3), many = row ? Math.min(3, k - 3 * row) : front; out.push([(i % 3 - (many - 1) / 2) * 0.305, -0.13 * row]); } return out; };
/** How high a pile of n coins is, and how far it goes to either side. */
export const rise = (u, n) => u * (COIN * Math.min(COLUMN, n) + 0.13 * Math.max(0, Math.ceil(n / COLUMN / 3) - 1));
export const spread = (u, n) => u * (ROUND + 0.1525 * (Math.min(3, Math.ceil(n / COLUMN)) - 1));

/** The same small chances for the same tile, always. */
export const dice = (n) => { let x = (n + 1) * 2654435761 >>> 0; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; };

export function slab(g, x, y, u, { light = false, open = false, tint = null, cracks = 0, seed = 0, veined = null, ground = 1 } = {}) {
    const w = u * 0.97, h = u * DEEPNESS * 0.96, l = x - w / 2, t = y - h / 2;
    if (open) { const s = g.createLinearGradient(0, t + h, 0, t + h + u * THICK); s.addColorStop(0, '#8d8574'); s.addColorStop(1, '#3c3a3e'); g.fillStyle = s; g.fillRect(l, t + h - 1, w, u * THICK); }
    g.fillStyle = [['#c9a273', '#b48c5e'], ['#ddd3bb', '#c4b89e'], ['#b9c1cd', '#a0a9b8']][ground][light ? 0 : 1]; g.fillRect(l, t, w, h);
    // Wood lies in boards, and stone has grains in it.
    if (!ground) { const r = dice(seed * 7 + 3); for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? '#7a532e14' : '#fff0d010'; g.fillRect(l, t + h * k / 4, w, h / 4); g.fillStyle = '#5c3c2066'; g.fillRect(l, t + h * k / 4 - 0.8, w, 1.6); g.fillRect(l + w * (0.15 + 0.7 * r()), t + h * k / 4, 1.6, h / 4); g.fillStyle = '#5c3c2022'; for (const d of [0.09, 0.16]) g.fillRect(l + w * 0.1 * r(), t + h * (k / 4 + d), w * (0.4 + 0.5 * r()), 1.2); } }
    if (ground === 2) { const r = dice(seed * 11 + 5); for (let k = 0; k < 26; k++) { g.fillStyle = k % 3 ? '#4a536440' : '#f4f8ff50'; g.fillRect(l + 4 + (w - 10) * r(), t + 4 + (h - 10) * r(), 2 + 2 * r(), 1.5 + r()); } }
    if (veined && ground) veined(g, seed * 53 + 7, l + 2, t + 2, w - 4, h - 4, light ? '#a08f6c2e' : '#7d6c4c33');
    // (A stone is a little round at its edges: light above, dark below.)
    g.fillStyle = '#fff8e680'; g.fillRect(l, t, w, 2); g.fillStyle = '#fff8e630'; g.fillRect(l, t, 2, h); g.fillStyle = '#5a48304d'; g.fillRect(l, t + h - 2.5, w, 2.5); g.fillRect(l + w - 2, t, 2, h);
    if (tint) { g.fillStyle = tint; g.fillRect(l, t, w, h); }
    if (!cracks) return;
    // One crack runs across; the second makes a net of it.
    const r = dice(seed); g.lineCap = 'round'; g.lineJoin = 'round';
    for (let k = 0; k < cracks; k++) {
        const across = k === 0, a = across ? [l, t + h * (0.25 + r() * 0.5)] : [l + w * (0.25 + r() * 0.5), t], b = across ? [l + w, t + h * (0.25 + r() * 0.5)] : [l + w * (0.25 + r() * 0.5), t + h], line = [];
        for (let i = 0; i <= 7; i++) { const f = i / 7, j = i % 7 ? 0.13 : 0; line.push([a[0] + (b[0] - a[0]) * f + (across ? 0 : (r() - 0.5) * w * j * 2), a[1] + (b[1] - a[1]) * f + (across ? (r() - 0.5) * h * j * 2 : 0)]); }
        const twig = [2, 4, 5].map((i) => [line[i], [line[i][0] + (r() - 0.5) * w * 0.4, line[i][1] + (r() - 0.5) * h * 0.55]]);
        for (const [colour, wide, off] of [['#fff3d8', 1.5, 1.5], ['#2a2430', 2.4 + k, 0]]) {
            g.strokeStyle = colour; g.lineWidth = wide; g.beginPath();
            line.forEach(([px, py], i) => (i ? g.lineTo(px, py + off) : g.moveTo(px, py + off)));
            for (const [p, q] of twig) { g.moveTo(p[0], p[1] + off); g.lineTo(q[0], q[1] + off); }
            g.stroke();
        }
    }
}
const shadow = (g, x, y, rx, ry = rx * 0.5) => { g.fillStyle = '#1b162055'; g.beginPath(); g.ellipse(x + rx * 0.18, y + 2, rx * 1.12, ry * 1.12, 0, 0, TAU); g.fill(); };

/** n coins, one on the other. What is over `heavy`, and cracks the floor, is redder gold. */
export function stack(g, x, y, u, n, { ghost = false, heavy = 99 } = {}) {
    const rx = u * ROUND, ry = rx * 0.48, coin = u * COIN;
    if (n <= 0) return;
    g.save(); if (ghost) g.globalAlpha = 0.45;
    const stand = columns(n);
    if (!ghost) for (const [dx, dy] of stand) if (!dy) shadow(g, x + dx * u, y, rx, ry);
    for (let k = stand.length - 1; k >= 0; k--) {
        const [dx, dy] = stand[k], first = k * COLUMN, many = Math.min(COLUMN, n - first);
        for (let j = 0; j < many; j++) {
            const i = first + j, cy = y + dy * u - j * coin, cx = x + dx * u + ((i * 7) % 5 - 2) * u * 0.0035, hot = i >= heavy;
            g.fillStyle = hot ? '#a85a1c' : '#a8761c'; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU); g.fill();
            g.fillStyle = hot ? (i % 2 ? '#f0913a' : '#e9842e') : (i % 2 ? '#f6c548' : '#efba38'); g.beginPath(); g.ellipse(cx, cy - coin * 0.72, rx, ry, 0, 0, TAU); g.fill();
        }
        g.strokeStyle = first + many > heavy ? '#ffc48a' : '#ffe9a6'; g.lineWidth = Math.max(1, u * 0.012); g.beginPath(); g.ellipse(x + dx * u, y + dy * u - (many - 1 + 0.72) * coin, rx * 0.66, ry * 0.66, 0, 0, TAU); g.stroke();
    }
    g.restore();
}
const body = (g, x, y, w, h, top, colour, dark) => {
    const s = g.createLinearGradient(x - w, 0, x + w, 0); s.addColorStop(0, colour); s.addColorStop(0.55, colour); s.addColorStop(1, dark);
    g.fillStyle = s; g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w * 0.9, y - h * 0.6, x - w * top, y - h); g.lineTo(x + w * top, y - h); g.quadraticCurveTo(x + w * 0.9, y - h * 0.6, x + w, y); g.ellipse(x, y, w, w * 0.45, 0, 0, Math.PI); g.fill();
};
const ball = (g, x, y, r, colour, dark = '#0005') => { const s = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); s.addColorStop(0, '#fff8'); s.addColorStop(0.25, colour); s.addColorStop(1, colour); g.fillStyle = colour; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.fillStyle = s; g.fill(); g.strokeStyle = dark; g.lineWidth = 1; g.stroke(); };
const eyes = (g, x, y, r, colour = '#fff') => { g.fillStyle = colour; for (const d of [-1, 1]) { g.beginPath(); g.ellipse(x + d * r * 1.5, y, r, r * 1.25, 0, 0, TAU); g.fill(); } };

/** A guard; it is bigger the more it has grown, but never hides what lies behind it. `blow` 0 to 1 is how far it is into its blow. */
export function guard(g, x, y, u, { kind, grown }, blow = 0) {
    const k = u * (0.78 + Math.min(20, grown) * 0.007), colour = GUARD_COLOURS[kind], lift = Math.sin(blow * Math.PI);
    shadow(g, x, y, k * 0.24);
    if (kind === BELL) {
        // A bell that swings.
        g.save(); g.translate(x, y - k * 0.62); g.rotate(lift * 0.35);
        g.fillStyle = colour; g.beginPath(); g.moveTo(-k * 0.27, k * 0.56); g.quadraticCurveTo(-k * 0.16, k * 0.42, -k * 0.16, k * 0.2); g.quadraticCurveTo(-k * 0.15, 0, 0, 0); g.quadraticCurveTo(k * 0.15, 0, k * 0.16, k * 0.2); g.quadraticCurveTo(k * 0.16, k * 0.42, k * 0.27, k * 0.56); g.closePath(); g.fill();
        g.fillStyle = '#0003'; g.beginPath(); g.moveTo(k * 0.05, k * 0.02); g.quadraticCurveTo(k * 0.15, 0, k * 0.16, k * 0.2); g.quadraticCurveTo(k * 0.16, k * 0.42, k * 0.27, k * 0.56); g.lineTo(k * 0.12, k * 0.56); g.closePath(); g.fill();
        g.fillStyle = '#2f6b50'; g.beginPath(); g.ellipse(0, k * 0.56, k * 0.27, k * 0.09, 0, 0, TAU); g.fill(); ball(g, 0, k * 0.6, k * 0.06, '#d8e8c0'); ball(g, 0, -k * 0.03, k * 0.055, colour);
        eyes(g, 0, k * 0.28, k * 0.032);
        g.restore(); return;
    }
    if (kind !== THROWER && kind !== HAMMER) {
        // A mirror on a foot.
        body(g, x, y, k * 0.16, k * 0.2, 0.35, '#6e5a90', '#4a3b66');
        g.fillStyle = colour; g.beginPath(); g.ellipse(x, y - k * 0.5, k * 0.24, k * 0.32, 0, 0, TAU); g.fill();
        const s = g.createLinearGradient(x - k * 0.2, y - k * 0.8, x + k * 0.2, y - k * 0.2); s.addColorStop(0, '#f6f1ff'); s.addColorStop(0.5, '#cfc2ee'); s.addColorStop(1, '#8f7cc0'); g.fillStyle = s; g.beginPath(); g.ellipse(x, y - k * 0.5, k * 0.185, k * 0.26, 0, 0, TAU); g.fill();
        eyes(g, x, y - k * 0.5, k * 0.032, '#3b2d59'); return;
    }
    const wide = kind === HAMMER ? 0.25 : 0.18, high = kind === HAMMER ? 0.4 : 0.45;
    body(g, x, y, k * wide, k * high, 0.6, colour, kind === HAMMER ? '#8e3a27' : '#2c5f92');
    ball(g, x, y - k * (high + 0.07), k * 0.135, '#f0d9bb'); eyes(g, x, y - k * (high + 0.07), k * 0.026, '#2b2430');
    if (kind === HAMMER) {
        g.save(); g.translate(x + k * 0.2, y - k * 0.16); g.rotate(0.3 - lift * 1.5);
        g.strokeStyle = '#7a5a3a'; g.lineWidth = k * 0.055; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -k * 0.42); g.stroke();
        g.fillStyle = '#8c8f9c'; g.fillRect(-k * 0.15, -k * 0.56, k * 0.3, k * 0.17); g.fillStyle = '#c3c6d2'; g.fillRect(-k * 0.15, -k * 0.56, k * 0.3, k * 0.05); g.restore();
    } else {
        const a = 0.75 + lift * 1.3, hx = x + k * 0.16 + Math.sin(a) * k * 0.2, hy = y - k * 0.35 - Math.cos(a) * k * 0.18;
        g.strokeStyle = colour; g.lineWidth = k * 0.075; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + k * 0.12, y - k * 0.36); g.lineTo(hx, hy); g.stroke(); ball(g, hx, hy - k * 0.05, k * 0.08, '#dfe6ee');
    }
}
/** A thief: hooded, dark, with bright eyes; `sack` is what it carries. */
export function thief(g, x, y, u, kind, { sack = 0, hop = 0 } = {}) {
    const k = u * ({ [TOLL]: 1.25, [BRUTE]: 0.92, [SWIFT]: 0.6 }[kind] || 0.68), colour = THIEF_COLOURS[kind], wide = kind === BRUTE || kind === TOLL ? 0.27 : 0.2, high = kind === SWIFT ? 0.6 : 0.5;
    shadow(g, x, y, k * wide); y -= Math.sin(hop * Math.PI) * u * 0.09;
    body(g, x, y, k * wide, k * high, 0.4, colour, '#221d2c');
    g.fillStyle = colour; g.beginPath(); g.moveTo(x - k * 0.17, y - k * high * 0.86); g.quadraticCurveTo(x - k * 0.15, y - k * (high + 0.25), x + (kind === MAGPIE ? k * 0.2 : 0), y - k * (high + 0.3)); g.quadraticCurveTo(x + k * 0.17, y - k * (high + 0.15), x + k * 0.17, y - k * high * 0.86); g.closePath(); g.fill();
    g.fillStyle = '#17131d'; g.beginPath(); g.ellipse(x, y - k * high, k * 0.115, k * 0.1, 0, 0, TAU); g.fill();
    eyes(g, x, y - k * high, k * 0.03, kind === TOLL ? '#ff6a55' : '#ffe08a');
    if (kind === TOLL) { g.fillStyle = '#d9a93a'; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(x + (i - 0.45) * k * 0.09, y - k * (high + 0.2)); g.lineTo(x + i * k * 0.1, y - k * (high + 0.38)); g.lineTo(x + (i + 0.45) * k * 0.09, y - k * (high + 0.2)); g.fill(); } }
    if (sack) ball(g, x + k * wide * 1.05, y - k * 0.24, k * (0.1 + Math.min(20, sack) * 0.006), '#e8b23c', '#6b4a12');
}
/** One coin that lies; its ring is only drawn on the one that is `seen` from above. */
export function coin(g, x, y, r, i, seen) {
    g.fillStyle = '#a8761c'; g.beginPath(); g.ellipse(x, y, r, r * 0.48, 0, 0, TAU); g.fill();
    g.fillStyle = i % 2 ? '#f6c548' : '#efba38'; g.beginPath(); g.ellipse(x, y - r * 0.2, r, r * 0.48, 0, 0, TAU); g.fill();
    if (seen) { g.strokeStyle = '#ffe9a6'; g.lineWidth = Math.max(1, r * 0.09); g.beginPath(); g.ellipse(x, y - r * 0.2, r * 0.66, r * 0.32, 0, 0, TAU); g.stroke(); }
}
/** One of the keepers of the bank, in a coat of their colour and a cap; `joy` 0 to 1 is how high they hold their hands. */
export function person(g, x, y, u, colour, joy = 0) {
    shadow(g, x, y, u * 0.2); y -= joy * u * 0.07;
    body(g, x, y, u * 0.17, u * 0.42, 0.62, colour, '#2b2430');
    g.fillStyle = '#ffffff40'; g.beginPath(); g.moveTo(x - u * 0.05, y - u * 0.42); g.lineTo(x, y - u * 0.3); g.lineTo(x + u * 0.05, y - u * 0.42); g.fill();
    g.fillStyle = '#2b2430'; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x, y - u * (0.08 + k * 0.08), u * 0.012, 0, TAU); g.fill(); }
    for (const d of [-1, 1]) { const hx = x + d * u * (0.2 + 0.04 * joy), hy = y - u * (0.2 + 0.42 * joy); g.strokeStyle = colour; g.lineWidth = u * 0.075; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + d * u * 0.11, y - u * 0.36); g.lineTo(hx, hy); g.stroke(); ball(g, hx, hy - (joy > 0.3 ? u * 0.03 : -u * 0.03), u * 0.045, '#f0d9bb'); }
    ball(g, x, y - u * 0.5, u * 0.125, '#f0d9bb'); eyes(g, x, y - u * 0.49, u * 0.022, '#2b2430');
    // The cap, with its badge.
    g.fillStyle = '#2f3550'; g.beginPath(); g.ellipse(x, y - u * 0.56, u * 0.13, u * 0.1, 0, Math.PI, 0); g.fill(); g.beginPath(); g.ellipse(x, y - u * 0.555, u * 0.15, u * 0.032, 0, 0, TAU); g.fill();
    ball(g, x, y - u * 0.605, u * 0.024, '#ffd166');
}
/** Where a slab was: the dark under the floor, with its broken edge. */
export function hole(g, x, y, u, seed) {
    const w = u * 0.97, h = u * DEEPNESS * 0.96, r = dice(seed + 500);
    // Far down is the cellar, with a little light, and what has fallen there.
    const s = g.createRadialGradient(x, y + h * 0.3, 0, x, y + h * 0.3, w * 0.55); s.addColorStop(0, '#4a3418'); s.addColorStop(0.5, '#1f1611'); s.addColorStop(1, '#0b080f'); g.fillStyle = s; g.fillRect(x - w / 2, y - h / 2, w, h);
    for (let i = 0; i < 16; i++) { const a = r() * TAU, f = Math.sqrt(r()); g.fillStyle = i % 3 ? '#a87a2a' : '#e0b04c'; g.beginPath(); g.ellipse(x + Math.cos(a) * f * w * 0.27, y + h * 0.27 + Math.sin(a) * f * h * 0.14, u * 0.022, u * 0.012, 0, 0, TAU); g.fill(); }
    // The stone is as thick at the back as in front.
    const deep = g.createLinearGradient(0, y - h / 2, 0, y - h / 2 + u * THICK); deep.addColorStop(0, '#8d8574'); deep.addColorStop(1, '#2a2520'); g.fillStyle = deep; g.fillRect(x - w / 2, y - h / 2, w, u * THICK * 0.8);
    g.fillStyle = '#c4b89e'; for (let i = 0; i < 7; i++) { const px = x - w / 2 + w * i / 7; g.beginPath(); g.moveTo(px, y - h / 2); g.lineTo(px + w / 7, y - h / 2); g.lineTo(px + w * (0.02 + r() * 0.1), y - h / 2 + h * (0.03 + r() * 0.12)); g.fill(); }
    g.fillStyle = '#8d8574'; for (const side of [-1, 1]) for (let i = 0; i < 4; i++) { const py = y - h / 2 + h * i / 4, px = x + side * w / 2; g.beginPath(); g.moveTo(px, py); g.lineTo(px, py + h / 4); g.lineTo(px - side * w * (0.02 + r() * 0.06), py + h * (0.05 + r() * 0.15)); g.fill(); }
}
export { HOLES };
