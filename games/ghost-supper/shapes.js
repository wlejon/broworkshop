// shapes.js — the plain shapes of the night street on a flat canvas: ghosts whose
// bellies fill, stalls with what they sell, tastes and lanterns. A thing stands with
// its foot at (x, y); `u` is the width of a plot.
import { STALLS, BROTH, GRILL, SWEET, TEA, WISP, GLUTTON, VEILED, PICKY, ABBOT, BRIDE, JUDGE } from "./stalls.js";

export const TAU = 2 * Math.PI;
export const TASTE_COLOURS = ['#f2b03d', '#ee6a4d', '#f08fc4', '#7fce86'];
export const OWNERS = ['#58a6ee', '#f0c04a', '#b58cf0', '#5fc9a4', '#d98a5b', '#9fb2c8', '#cf7f9e', '#8fae5a'];
const INK = '#1a1626';

const disc = (g, x, y, r, c, ry = r) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, TAU); g.fill(); };
const line = (g, c, w, ...pts) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
const box = (g, x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
export function glow(g, x, y, r, c, much = 1) { const s = g.createRadialGradient(x, y, 0, x, y, r), a = (n) => c + Math.round(Math.max(0, Math.min(1, n)) * 255).toString(16).padStart(2, '0'); s.addColorStop(0, a(0.6 * much)); s.addColorStop(0.4, a(0.22 * much)); s.addColorStop(1, a(0)); g.fillStyle = s; g.fillRect(x - r, y - r, 2 * r, 2 * r); }

/** The sign of a taste, r high and wide to each side of (x, y): a shape of its own for each, not only a colour. */
export function taste(g, k, x, y, r, { back = true } = {}) {
    // (What nobody knows yet.)
    if (k < 0) { disc(g, x, y, r, '#5a5470'); g.strokeStyle = '#fff6'; g.lineWidth = Math.max(1, r * 0.1); g.stroke(); g.fillStyle = '#fff'; g.font = `700 ${Math.round(r * 1.5)}px system-ui, sans-serif`; g.textAlign = 'center'; g.fillText('?', x, y + r * 0.55); return; }
    if (back) { disc(g, x, y, r, TASTE_COLOURS[k]); g.strokeStyle = '#fff6'; g.lineWidth = Math.max(1, r * 0.1); g.stroke(); }
    g.fillStyle = back ? INK : TASTE_COLOURS[k]; const c = g.fillStyle, w = Math.max(1.2, r * 0.17);
    if (k === BROTH) { g.beginPath(); g.arc(x, y + r * 0.02, r * 0.55, 0, Math.PI); g.fill(); for (const d of [-0.22, 0.22]) line(g, c, w, [x + d * r, y - r * 0.18], [x + (d + 0.1) * r, y - r * 0.36], [x + d * r, y - r * 0.55]); }
    if (k === GRILL) { line(g, c, w, [x - r * 0.52, y + r * 0.52], [x + r * 0.52, y - r * 0.52]); for (const d of [-0.24, 0.02, 0.28]) { g.save(); g.translate(x + d * r, y - d * r); g.rotate(-Math.PI / 4); g.fillRect(-r * 0.13, -r * 0.24, r * 0.26, r * 0.48); g.restore(); } }
    if (k === SWEET) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * TAU / 10, q = r * (i % 2 ? 0.3 : 0.66); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); }
    if (k === TEA) { g.beginPath(); g.moveTo(x - r * 0.45, y + r * 0.45); g.quadraticCurveTo(x - r * 0.55, y - r * 0.5, x + r * 0.5, y - r * 0.5); g.quadraticCurveTo(x + r * 0.5, y + r * 0.5, x - r * 0.45, y + r * 0.45); g.fill(); line(g, back ? TASTE_COLOURS[k] : INK, w * 0.7, [x - r * 0.5, y + r * 0.52], [x + r * 0.2, y - r * 0.2]); }
}

// --- ghosts --------------------------------------------------------------------------------------

/** How big each ghost is, of a plot. */
const SIZE = [0.5, 0.34, 0.78, 0.48, 0.42, 1.12, 1.12, 1.15];
export const tall = (kind, u) => SIZE[kind] * u * 1.25;
/** `full` 0 to 1: how far its belly is filled. `at`: any time, for its float; `mood`: 1 happy, -1 sad. */
export function ghost(g, x, y, u, kind, { full = 0, craves = 0, at = 0, mood = 0, fade = 1, hit = 0, icon = false } = {}) {
    const w = SIZE[kind] * u * (icon ? 1.05 : 1), h = w * 1.25, r = w * 0.44, wob = Math.sin(at / 14) * w * 0.035, top = y - h + wob, c = TASTE_COLOURS[craves];
    g.save(); g.globalAlpha *= fade;
    if (!icon) { disc(g, x, y + u * 0.03, r * 0.8, '#0005', r * 0.22); glow(g, x, top + h * 0.5, w * (0.8 + 0.4 * full), full > 0.02 ? c : '#9fb7e6', 0.5 + 0.5 * full); }
    const shape = () => { g.beginPath(); g.moveTo(x - r, top + h * 0.45); g.bezierCurveTo(x - r, top - h * 0.12, x + r, top - h * 0.12, x + r, top + h * 0.45); g.lineTo(x + r * 1.04, top + h * 0.86); for (let i = 0; i < 4; i++) { const a = x + r * (1.04 - i * 0.52), b = a - r * 0.52, s = Math.sin(at / 9 + i * 1.7) * h * 0.03; g.quadraticCurveTo((a + b) / 2, top + h * (i % 2 ? 0.8 : 1.04) + s, b, top + h * 0.86); } g.closePath(); };
    const tone = kind === JUDGE ? ['#9a8fc4', '#6d6399'] : kind === ABBOT ? ['#e7dcc0', '#b3a27c'] : kind === PICKY ? ['#dff0f4', '#a9c4d4'] : ['#f1f3ff', '#b9c1e4'], s = g.createLinearGradient(0, top, 0, y); s.addColorStop(0, tone[0]); s.addColorStop(1, tone[1]);
    shape(); g.fillStyle = s; g.fill();
    // What it has eaten shows through from below.
    if (full > 0.01) { g.save(); shape(); g.clip(); const f = top + h * (0.98 - 0.66 * Math.min(1, full)); g.globalAlpha *= 0.9; g.fillStyle = c; g.beginPath(); g.moveTo(x - r * 1.2, y + h * 0.1); g.lineTo(x - r * 1.2, f); g.quadraticCurveTo(x - r * 0.5, f + Math.sin(at / 8) * h * 0.05, x, f); g.quadraticCurveTo(x + r * 0.5, f - Math.sin(at / 8) * h * 0.05, x + r * 1.2, f); g.lineTo(x + r * 1.2, y + h * 0.1); g.fill(); g.restore(); }
    shape(); g.strokeStyle = hit ? '#ffffff' : '#3b3658'; g.lineWidth = Math.max(1, u * (hit ? 0.03 : 0.018)); g.stroke();
    // The face.
    const ey = top + h * 0.34, e = Math.max(1.2, w * 0.052), ink = '#2a2440';
    for (const d of [-1, 1]) {
        if (mood > 0) { g.strokeStyle = ink; g.lineWidth = e * 0.8; g.beginPath(); g.arc(x + d * r * 0.4, ey + e * 0.6, e * 1.4, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); } else disc(g, x + d * r * 0.4, ey, e, ink, e * 1.35);
        if (full > 0.6 || mood > 0) disc(g, x + d * r * 0.66, ey + h * 0.09, e * 1.1, '#f29bb288', e * 0.7);
    }
    const my = ey + h * 0.13;
    if (mood < 0) { g.strokeStyle = ink; g.lineWidth = e * 0.7; g.beginPath(); g.arc(x, my + e * 1.6, e * 1.5, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); } else disc(g, x, my, e * (hit ? 1.7 : 1), ink, e * (hit ? 1.7 : mood > 0 ? 0.7 : 1.3));
    if (kind === GLUTTON) { g.fillStyle = '#ffffffcc'; g.beginPath(); g.moveTo(x - r * 0.42, top + h * 0.53); g.lineTo(x + r * 0.42, top + h * 0.53); g.lineTo(x, top + h * 0.8); g.fill(); line(g, '#c95a6a', e * 0.7, [x - r * 0.42, top + h * 0.53], [x + r * 0.42, top + h * 0.53]); }
    if (kind === WISP) line(g, tone[0], Math.max(1.5, w * 0.09), [x - r * 0.1, top + h * 0.04], [x - r * 0.1, top - h * 0.12], [x + r * 0.35, top - h * 0.2]);
    if (kind === VEILED) { g.fillStyle = '#8a7fc4d0'; g.beginPath(); g.moveTo(x - r * 1.12, top + h * 0.5); g.bezierCurveTo(x - r * 1.1, top - h * 0.2, x + r * 1.1, top - h * 0.2, x + r * 1.12, top + h * 0.5); g.quadraticCurveTo(x + r * 0.6, top + h * 0.16, x, top + h * 0.17); g.quadraticCurveTo(x - r * 0.6, top + h * 0.16, x - r * 1.12, top + h * 0.5); g.fill(); }
    if (kind === PICKY) { line(g, ink, e * 0.7, [x - r * 0.62, ey - e * 2.6], [x - r * 0.2, ey - e * 1.6]); line(g, ink, e * 0.7, [x + r * 0.62, ey - e * 2.6], [x + r * 0.2, ey - e * 1.6]); g.fillStyle = '#c95a6a'; g.beginPath(); g.moveTo(x, my + h * 0.1); g.lineTo(x - r * 0.3, my + h * 0.03); g.lineTo(x - r * 0.3, my + h * 0.17); g.lineTo(x + r * 0.3, my + h * 0.03); g.lineTo(x + r * 0.3, my + h * 0.17); g.fill(); }
    if (kind === ABBOT) { g.fillStyle = '#7a4a2a'; g.beginPath(); g.moveTo(x - r * 0.85, top + h * 0.13); g.lineTo(x, top - h * 0.2); g.lineTo(x + r * 0.85, top + h * 0.13); g.quadraticCurveTo(x, top + h * 0.2, x - r * 0.85, top + h * 0.13); g.fill(); for (let i = -3; i <= 3; i++) disc(g, x + i * r * 0.2, top + h * (0.62 + 0.09 * Math.cos(i * 0.5)), e * 0.95, '#7a4a2a'); }
    if (kind === BRIDE) { g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x, top + h * 0.1, r * 1.08, h * 0.2, 0, Math.PI, 0); g.quadraticCurveTo(x, top + h * 0.2, x - r * 1.08, top + h * 0.1); g.fill(); for (const [d, k] of [[-0.55, '#e0556e'], [-0.3, '#f7c3cf'], [0.55, '#e0556e']]) disc(g, x + d * r, top + h * 0.08, e * 1.3, k); }
    if (kind === JUDGE) { box(g, x - r * 0.6, top - h * 0.08, r * 1.2, h * 0.14, 3, '#221c33'); box(g, x - r * 0.34, top - h * 0.2, r * 0.68, h * 0.15, 3, '#221c33'); disc(g, x, top - h * 0.01, e * 1.2, '#f2c24a'); for (const d of [-1, 1]) line(g, '#221c33', e * 0.7, [x + d * r * 0.6, top], [x + d * r * 1.0, top + h * 0.02]); }
    g.restore();
}

// --- stalls --------------------------------------------------------------------------------------

/** What stands on the counter of each: drawn into a square of side s around (x, y), y its foot. */
const WARES = {
    ladle(g, x, y, s) { box(g, x - s * 0.3, y - s * 0.34, s * 0.6, s * 0.34, s * 0.08, '#5b4a3e'); disc(g, x, y - s * 0.34, s * 0.3, '#f2c768', s * 0.08); line(g, '#d9d2c4', s * 0.06, [x + s * 0.08, y - s * 0.36], [x + s * 0.34, y - s * 0.74]); },
    kettle(g, x, y, s) { disc(g, x, y - s * 0.26, s * 0.3, '#c98a3a', s * 0.26); line(g, '#c98a3a', s * 0.09, [x + s * 0.24, y - s * 0.24], [x + s * 0.44, y - s * 0.46]); g.strokeStyle = '#7a4d1c'; g.lineWidth = s * 0.06; g.beginPath(); g.arc(x, y - s * 0.44, s * 0.22, Math.PI, 0); g.stroke(); disc(g, x, y - s * 0.52, s * 0.05, '#7a4d1c'); },
    cauldron(g, x, y, s) { disc(g, x, y - s * 0.3, s * 0.42, '#6a6484', s * 0.32); disc(g, x - s * 0.16, y - s * 0.28, s * 0.13, '#8b85a6', s * 0.16); disc(g, x, y - s * 0.52, s * 0.4, '#f0a93c', s * 0.11); for (const [d, e] of [[-0.16, 0.05], [0.1, 0.07], [0.22, 0.04]]) disc(g, x + d * s, y - s * 0.55, s * e, '#ffe3a0'); line(g, '#4a4658', s * 0.06, [x - s * 0.42, y - s * 0.52], [x + s * 0.42, y - s * 0.52]); },
    skewer(g, x, y, s) { for (let i = -1; i <= 1; i++) { line(g, '#e6cfa0', s * 0.04, [x + i * s * 0.24, y], [x + i * s * 0.24, y - s * 0.76]); for (let k = 0; k < 3; k++) box(g, x + i * s * 0.24 - s * 0.09, y - s * (0.3 + k * 0.17), s * 0.18, s * 0.14, s * 0.04, k % 2 ? '#e2a14a' : '#b5482f'); } },
    griddle(g, x, y, s) { box(g, x - s * 0.44, y - s * 0.2, s * 0.88, s * 0.2, s * 0.05, '#35313f'); for (const d of [-0.24, 0.02, 0.28]) { disc(g, x + d * s, y - s * 0.23, s * 0.12, '#e9b45c', s * 0.06); disc(g, x + d * s, y - s * 0.25, s * 0.07, '#b5482f', s * 0.03); } for (const d of [-0.3, -0.1, 0.1, 0.3]) { g.fillStyle = '#ff8b3d'; g.beginPath(); g.moveTo(x + (d - 0.05) * s, y + s * 0.06); g.lineTo(x + d * s, y - s * 0.07); g.lineTo(x + (d + 0.05) * s, y + s * 0.06); g.fill(); } },
    smoker(g, x, y, s) { box(g, x - s * 0.26, y - s * 0.62, s * 0.52, s * 0.62, s * 0.08, '#6d4a35'); for (const d of [0.14, 0.46]) line(g, '#3a2a22', s * 0.05, [x - s * 0.26, y - d * s], [x + s * 0.26, y - d * s]); g.globalAlpha *= 0.6; for (const [dx, dy, r] of [[0, 0.72, 0.12], [0.12, 0.86, 0.09], [-0.04, 0.98, 0.07]]) disc(g, x + dx * s, y - dy * s, r * s, '#d8d4e4'); g.globalAlpha /= 0.6; },
    bun(g, x, y, s) { for (const [dx, dy] of [[-0.2, 0.32], [0.2, 0.32], [0, 0.5]]) { disc(g, x + dx * s, y - dy * s, s * 0.19, '#fff3df', s * 0.16); disc(g, x + dx * s, y - (dy + 0.07) * s, s * 0.04, '#e0556e'); } box(g, x - s * 0.42, y - s * 0.24, s * 0.84, s * 0.24, s * 0.06, '#b98549'); for (let i = -3; i <= 3; i++) line(g, '#8a5c2c', s * 0.025, [x + i * s * 0.12, y - s * 0.22], [x + i * s * 0.12, y - s * 0.02]); },
    syrup(g, x, y, s) { box(g, x - s * 0.24, y - s * 0.52, s * 0.48, s * 0.52, s * 0.12, '#d6573f'); box(g, x - s * 0.17, y - s * 0.44, s * 0.1, s * 0.34, s * 0.05, '#ffb09a'); box(g, x - s * 0.2, y - s * 0.64, s * 0.4, s * 0.13, s * 0.04, '#e9d9b6'); line(g, '#d6573f', s * 0.06, [x + s * 0.2, y - s * 0.55], [x + s * 0.27, y - s * 0.3]); },
    fortune(g, x, y, s) { for (const [dx, dy] of [[-0.22, 0.14], [0.22, 0.14], [0, 0.4]]) { g.fillStyle = '#eec06a'; g.beginPath(); g.arc(x + dx * s, y - dy * s + s * 0.08, s * 0.22, Math.PI, 0); g.quadraticCurveTo(x + dx * s, y - dy * s - s * 0.04, x + dx * s - s * 0.22, y - dy * s + s * 0.08); g.fill(); } g.save(); g.translate(x + s * 0.24, y - s * 0.44); g.rotate(-0.3); box(g, -s * 0.04, -s * 0.05, s * 0.26, s * 0.09, 1, '#fffaf0'); g.restore(); },
    cup(g, x, y, s) { for (const [dx, k] of [[-0.24, 1], [0.22, 0.85]]) { const q = s * 0.19 * k; g.fillStyle = '#eef6ee'; g.beginPath(); g.moveTo(x + dx * s - q, y - s * 0.36 * k); g.lineTo(x + dx * s + q, y - s * 0.36 * k); g.quadraticCurveTo(x + dx * s + q * 0.8, y, x + dx * s, y); g.quadraticCurveTo(x + dx * s - q * 0.8, y, x + dx * s - q, y - s * 0.36 * k); g.fill(); disc(g, x + dx * s, y - s * 0.36 * k, q, '#8fc27a', q * 0.3); } },
    infuser(g, x, y, s) { box(g, x - s * 0.24, y - s * 0.56, s * 0.48, s * 0.56, s * 0.1, '#cfe9ddb0'); box(g, x - s * 0.21, y - s * 0.38, s * 0.42, s * 0.35, s * 0.08, '#6fb070'); box(g, x - s * 0.28, y - s * 0.64, s * 0.56, s * 0.09, s * 0.03, '#d2b06a'); disc(g, x, y - s * 0.72, s * 0.06, '#d2b06a'); for (const [dx, dy] of [[-0.1, 0.2], [0.08, 0.12], [0.04, 0.28]]) disc(g, x + dx * s, y - dy * s, s * 0.05, '#2f6b45', s * 0.025); },
    moon(g, x, y, s) { disc(g, x, y - s * 0.2, s * 0.32, '#3b4f8f', s * 0.2); disc(g, x, y - s * 0.36, s * 0.32, '#8fa6e8', s * 0.09); g.fillStyle = '#fff0b8'; g.beginPath(); g.arc(x, y - s * 0.6, s * 0.17, -0.9, 2.4); g.quadraticCurveTo(x + s * 0.02, y - s * 0.56, x + s * 0.17 * Math.cos(-0.9), y - s * 0.6 + s * 0.17 * Math.sin(-0.9)); g.fill(); },
};
/** A stall by itself, as it lies on the bench or is offered. */
export function wares(g, x, y, s, kind) { WARES[STALLS[kind].id](g, x, y, s); }
/** Its level: one, two or three small stars. */
export function stars(g, x, y, r, n) { for (let i = 0; i < n; i++) { const cx = x + (i - (n - 1) / 2) * r * 2.3; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * TAU / 10, q = r * (k % 2 ? 0.48 : 1.1); g.lineTo(cx + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fillStyle = n > 2 ? '#fff1a8' : '#ffd166'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke(); } }
/** A stall on the street. `busy` 0 to 1: it has just served. */
export function stall(g, x, y, u, o, { colour = '#888', busy = 0, hush = false } = {}) {
    const c = TASTE_COLOURS[STALLS[o.kind].taste], w = u * 0.8, l = x - w / 2, roof = y - u * 0.92, big = 1 + 0.07 * (o.level - 1);
    if (!hush) glow(g, x, y - u * 0.45, u * (0.72 + 0.1 * busy) * big, c, 0.55 + 0.35 * busy + 0.12 * o.level);
    disc(g, x, y, w * 0.56, '#0006', u * 0.09);
    for (const d of [l + u * 0.03, l + w - u * 0.08]) { g.fillStyle = '#4b3527'; g.fillRect(d, roof + u * 0.12, u * 0.05, u * 0.78); }
    g.save(); g.beginPath(); g.rect(l, roof, w, u * 0.95); g.clip(); if (hush) g.globalAlpha *= 0.45; wares(g, x, y - u * 0.24 - busy * u * 0.04, u * 0.52 * big, o.kind); g.restore();
    box(g, l, y - u * 0.25, w, u * 0.25, u * 0.03, '#7b5438'); box(g, l, y - u * 0.27, w, u * 0.06, u * 0.02, '#a8794f');
    // (Whose it is: a cloth on the counter in their colour.)
    g.fillStyle = colour; g.beginPath(); g.moveTo(x - u * 0.13, y - u * 0.25); g.lineTo(x + u * 0.13, y - u * 0.25); g.lineTo(x + u * 0.13, y - u * 0.08); g.lineTo(x, y - u * 0.02); g.lineTo(x - u * 0.13, y - u * 0.08); g.fill();
    // The roof: stripes in the colour of the taste.
    const n = 6, dark = '#fff4e0'; for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? dark : c; g.beginPath(); const a = l - u * 0.05 + (w + u * 0.1) * i / n, b = a + (w + u * 0.1) / n; g.moveTo(x + (a - x) * 0.82, roof); g.lineTo(x + (b - x) * 0.82, roof); g.lineTo(b, roof + u * 0.17); g.arc((a + b) / 2, roof + u * 0.17, (b - a) / 2, 0, Math.PI); g.fill(); }
    if (hush) { g.fillStyle = '#17142299'; g.fillRect(l, roof, w, u * 0.95); }
    stars(g, x, roof - u * 0.05, u * 0.07, o.level);
}

// --- lanterns and small things ---------------------------------------------------------------------
export function lantern(g, x, y, s, lit, { at = 0, fresh = 0 } = {}) {
    if (lit) glow(g, x, y, s * 1.7, '#ff9d3c', 0.75 + 0.1 * Math.sin(at / 17 + x));
    line(g, '#3a2c33', s * 0.06, [x, y - s * 0.75], [x, y - s * 0.5]);
    const c = g.createLinearGradient(0, y - s * 0.5, 0, y + s * 0.5); c.addColorStop(0, lit ? '#ff7a3c' : '#4a4152'); c.addColorStop(0.5, lit ? '#ffd27a' : '#5b5166'); c.addColorStop(1, lit ? '#ff6a34' : '#3c3444');
    g.fillStyle = c; g.beginPath(); g.ellipse(x, y, s * 0.42, s * 0.5, 0, 0, TAU); g.fill();
    for (const d of [-0.2, 0, 0.2]) { g.strokeStyle = lit ? '#c2431f88' : '#2b243388'; g.lineWidth = s * 0.03; g.beginPath(); g.ellipse(x, y, Math.max(0.5, Math.abs(d) * s * 1.1), s * 0.49, 0, 0, TAU); g.stroke(); }
    box(g, x - s * 0.17, y - s * 0.56, s * 0.34, s * 0.1, 2, '#2b2030'); box(g, x - s * 0.17, y + s * 0.45, s * 0.34, s * 0.1, 2, '#2b2030');
    if (fresh) { g.save(); g.globalAlpha *= fresh * 0.7; for (let i = 0; i < 3; i++) disc(g, x + Math.sin(i * 2 + at / 9) * s * 0.15, y - s * (0.7 + i * 0.35 + (1 - fresh)), s * (0.12 + i * 0.05), '#cfc8dc'); g.restore(); }
}
export function coin(g, x, y, r) { disc(g, x, y, r, '#a8761c'); disc(g, x, y - r * 0.1, r * 0.92, '#f6c548'); g.strokeStyle = '#fff0b4'; g.lineWidth = Math.max(1, r * 0.13); g.beginPath(); g.arc(x, y - r * 0.1, r * 0.6, 0, TAU); g.stroke(); g.fillStyle = '#a8761c'; g.fillRect(x - r * 0.17, y - r * 0.28, r * 0.34, r * 0.34); }
export function bun(g, x, y, r) { disc(g, x, y + r * 0.12, r, '#b9a88e', r * 0.86); disc(g, x, y, r, '#fff3df', r * 0.84); disc(g, x, y - r * 0.3, r * 0.2, '#e0556e'); }
/** A dish on its way. */
export function dish(g, x, y, r, k) { disc(g, x, y, r * 1.35, TASTE_COLOURS[k] + '55'); disc(g, x, y, r, '#fff'); disc(g, x, y, r * 0.72, TASTE_COLOURS[k]); }
/** The keeper of a stretch, small, in their colour. */
export function keeper(g, x, y, u, colour, joy = 0) { y -= joy * u * 0.1; disc(g, x, y, u * 0.16, '#0005', u * 0.04); g.fillStyle = colour; g.beginPath(); g.moveTo(x - u * 0.15, y); g.quadraticCurveTo(x - u * 0.15, y - u * 0.36, x, y - u * 0.38); g.quadraticCurveTo(x + u * 0.15, y - u * 0.36, x + u * 0.15, y); g.fill(); for (const d of [-1, 1]) line(g, colour, u * 0.055, [x + d * u * 0.1, y - u * 0.26], [x + d * u * 0.19, y - u * (0.14 + 0.32 * joy)]); disc(g, x, y - u * 0.45, u * 0.11, '#f0d6b8'); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, y - u * 0.5, u * 0.12, u * 0.08, 0, Math.PI, 0); g.fill(); for (const d of [-1, 1]) disc(g, x + d * u * 0.04, y - u * 0.44, u * 0.014, INK); }
