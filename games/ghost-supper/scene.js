// scene.js — what lies about the street: the sky that goes from dusk to night, the
// town, the wet stones, and the light all stalls and lanterns throw on them.
import { STALLS, BROTH, GRILL, TEA } from "./stalls.js";
import { TAU, TASTE_COLOURS, glow } from "./shapes.js";

const part = (c, i) => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16), hex = (n) => Math.round(n).toString(16).padStart(2, '0');
/** From colour a to colour b, t from 0 to 1. */
export const mix = (a, b, t) => '#' + [0, 1, 2].map((i) => hex(part(a, i) + (part(b, i) - part(a, i)) * t)).join('');
const with_ = (c, a) => c + hex(255 * Math.max(0, Math.min(1, a)));

/** The whole window, behind everything. `night`: 0 is dusk, 1 is night; `line`: where the town stands. */
export function sky(g, W, H, line, night) {
    const c = g.createLinearGradient(0, 0, 0, line);
    c.addColorStop(0, mix('#1b1636', '#0a0a18', night)); c.addColorStop(0.45, mix('#3a2550', '#14132a', night)); c.addColorStop(0.8, mix('#7d3f5c', '#251f42', night)); c.addColorStop(1, mix('#c9705a', '#3d2f55', night));
    g.fillStyle = c; g.fillRect(0, 0, W, line + 2);
    for (let i = 0; i < 90; i++) { const y = (i * 311) % (line * 0.8); g.fillStyle = `rgba(255,244,225,${(0.12 + (i * 13 % 10) / 22) * (0.25 + 0.75 * night)})`; g.fillRect((i * 947) % W, y, i % 9 ? 1.6 : 2.6, i % 9 ? 1.6 : 2.6); }
}
/** The moon, r wide about (x, y). */
export function moon(g, x, y, r, night) {
    glow(g, x, y, r * 4.5, '#ffe2b0', 0.28 + 0.2 * night); g.fillStyle = mix('#ffd9ac', '#fff3d6', night); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.fillStyle = with_(mix('#e8b48c', '#dcd0bc', night), 0.5); for (const [dx, dy, k] of [[-0.3, -0.2, 0.22], [0.25, 0.3, 0.16], [0.35, -0.3, 0.1]]) { g.beginPath(); g.arc(x + dx * r, y + dy * r, k * r, 0, TAU); g.fill(); }
}
/** The roofs behind the street from a to b, three rows of them, with a light in some windows: the same ones always. `high`: how much room there is above. */
export function town(g, a, b, line, u, high, night, k) {
    const far = Math.max(0.55, Math.min(1.5, high / u));
    for (const [deep, dusk, dark, up] of [[2, '#6a3a5c', '#241f40', 0.62 * far], [1, '#452a4c', '#1b1832', 0.34 * far], [0, '#2c2140', '#15122a', 0.1]]) {
        let x = a - u * (0.35 + 0.3 * deep), i = 3 + k * 5 + deep * 11;
        const c = mix(dusk, dark, night);
        while (x < b) {
            i++; const tower = deep && i % 5 === 1, w = u * (tower ? 0.5 : 0.62 + (i * 7 % 5) * 0.13), h = u * ((i * 5 % 7) * 0.045 + 0.12 + up + (tower ? 0.22 * far : 0)), top = line - h;
            g.fillStyle = c; g.fillRect(x + (tower ? w * 0.12 : 0), top, w * (tower ? 0.76 : 1), h + 3);
            for (let n = 0; n < (tower ? 3 : 1); n++) { const y = top + n * u * 0.17, q = 1 + n * 0.1, m = x + w / 2, e = (w / 2 + u * 0.1) * q; g.beginPath(); g.moveTo(m - e, y + 1 - u * 0.02); g.quadraticCurveTo(m - w * 0.3 * q, y - u * 0.05, m - w * 0.2 * q, y - u * (tower ? 0.12 : 0.19)); g.lineTo(m + w * 0.2 * q, y - u * (tower ? 0.12 : 0.19)); g.quadraticCurveTo(m + w * 0.3 * q, y - u * 0.05, m + e, y + 1 - u * 0.02); g.lineTo(m + e * 0.9, y + u * 0.03); g.lineTo(m - e * 0.9, y + u * 0.03); g.fill(); }
            for (const f of tower ? [0.5] : [0.28, 0.62]) if ((i * 3 + f * 50 | 0) % 3) { const wx = x + w * f - u * 0.035, wy = top + u * 0.08, on = (0.35 + 0.6 * night) * (1 - deep * 0.25); if (!deep) glow(g, wx + u * 0.035, wy + u * 0.04, u * 0.2, '#ffb35a', 0.5 * on); g.fillStyle = with_('#ffbf66', on); g.fillRect(wx, wy, u * 0.07, u * 0.085); }
            x += w * 0.97;
        }
        // (Haze between the rows, so that the farther one is seen to be far.)
        const m = g.createLinearGradient(0, line - u * (0.3 + up), 0, line); m.addColorStop(0, with_(mix('#d67a60', '#4a3a68', night), 0)); m.addColorStop(1, with_(mix('#d67a60', '#4a3a68', night), deep ? 0.3 : 0.12)); g.fillStyle = m; g.fillRect(Math.max(0, a), line - u * (0.3 + up), b - Math.max(0, a), u * (0.3 + up));
    }
}
/** The ground from a to b, and the road on it: worn stones, wet, the same ones always. */
export function ground(g, a, b, y, u, night, bottom) {
    const top = y - u * 1.42, c = g.createLinearGradient(0, top, 0, bottom);
    c.addColorStop(0, mix('#4a3350', '#241e38', night)); c.addColorStop(0.35, mix('#55405e', '#352d4a', night)); c.addColorStop(0.72, mix('#392b48', '#1f1a31', night)); c.addColorStop(1, '#14111f');
    g.fillStyle = c; g.fillRect(a, top, b - a, bottom - top);
    const h = u * 0.78, l = y - h / 2, stone = [['#6b5870', '#4d4461'], ['#62516a', '#453d59'], ['#67566e', '#494060']], m = (a + b) / 2;
    g.fillStyle = mix('#54445e', '#383050', night); g.fillRect(a, l - 3, b - a, h + 6);
    // (Seen from above and in front: the rows grow wider towards one, and all joints lead to one point far behind the town.)
    const rows = [0, 0.13, 0.29, 0.48, 0.71, 1], far = (v) => 0.72 + 0.28 * v, w = u * 0.5, many = Math.ceil((b - a) / 2 / w / 0.72) + 1;
    g.save(); g.beginPath(); g.rect(a, l, b - a, h); g.clip();
    for (let r = 0; r < 5; r++) for (let i = -many; i < many; i++) {
        const n = ((i + many) * 37 + r * 91) % 7, k = stone[n % 3], x = (i + (r % 2) * 0.5) * w, up = l + rows[r] * h + 1, low = l + rows[r + 1] * h - 1, p = far(rows[r]), q = far(rows[r + 1]);
        g.fillStyle = mix(k[0], k[1], night); g.beginPath(); g.moveTo(m + (x + 1.5) * p, up); g.lineTo(m + (x + w - 1.5) * p, up); g.lineTo(m + (x + w - 1.5) * q, low); g.lineTo(m + (x + 1.5) * q, low); g.fill();
        // (Water stands on some.)
        if (n === 3) { g.fillStyle = with_(mix('#e09a80', '#8f84b8', night), 0.13); g.beginPath(); g.ellipse(m + (x + w * 0.5) * (p + q) / 2, (up + low) / 2, w * 0.34, (low - up) * 0.3, 0, 0, TAU); g.fill(); }
    }
    g.restore();
    // The sky lies on the wet stones farthest away, and the road's edges are dark.
    const wet = g.createLinearGradient(0, l, 0, l + h); wet.addColorStop(0, with_(mix('#e0866c', '#7a6aa8', night), 0.24)); wet.addColorStop(0.5, with_(mix('#e0866c', '#7a6aa8', night), 0)); g.fillStyle = wet; g.fillRect(a, l, b - a, h);
    g.fillStyle = with_('#0c0a16', 0.45); g.fillRect(a, l - 3, b - a, 3); g.fillRect(a, l + h, b - a, 4);
}
/** Light on the wet road: a pool before every stall, and what stands behind the road mirrored in it. `power(o)`: how brightly stall o burns. */
export function shine(g, L, stalls, night, at, power) {
    const { u, y } = L, h = u * 0.78, much = 0.45 + 0.55 * night;
    g.save(); g.beginPath(); g.rect(L.left, y - u * 1.42, L.right - L.left, u * 2.9); g.clip(); g.globalCompositeOperation = 'lighter';
    for (const o of stalls) {
        const c = TASTE_COLOURS[STALLS[o.kind].taste], x = L.x(o.col), p = power(o) * much; if (!p) continue;
        g.save(); g.translate(x, o.side ? y + h * 0.42 : y - h * 0.4); g.scale(1, 0.5); glow(g, 0, 0, u * 0.95, c, 0.42 * p); glow(g, 0, 0, u * 0.6, '#ffc27a', 0.3 * p); g.restore();
        if (!o.side) for (let r = 0; r < 4; r++) { const w = u * (0.5 - r * 0.07), dx = Math.sin(at / 23 + r * 2.1 + o.col) * u * 0.012 * (r + 1), ry = y - h / 2 + r * h / 4; g.fillStyle = with_(c, (0.3 - r * 0.065) * p); g.beginPath(); g.roundRect(x - w / 2 + dx, ry + 2, w, h / 4 - 4, 5); g.fill(); }
    }
    g.restore();
}
/** A light at (x, y) mirrored below it, as far down as `deep`. */
export function mirrored(g, x, y, w, deep, c, much, at) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let r = 0; r < 4; r++) { const q = w * (1 - r * 0.16); g.fillStyle = with_(c, much * (1 - r * 0.24)); g.beginPath(); g.ellipse(x + Math.sin(at / 19 + r * 1.9 + x) * w * 0.05 * r, y + deep * (r + 0.5) / 4, q / 2, deep / 9, 0, 0, TAU); g.fill(); }
    g.restore();
}
/** A string of small lights over the street, from a to b. */
export function strings(g, a, b, y, u, night, at) {
    const n = Math.max(1, Math.round((b - a) / (u * 2))), w = (b - a) / n, sag = u * 0.17;
    g.strokeStyle = '#120f1e'; g.lineWidth = Math.max(1.4, u * 0.014);
    for (let i = 0; i < n; i++) { g.beginPath(); g.moveTo(a + i * w, y); g.quadraticCurveTo(a + (i + 0.5) * w, y + sag * 2, a + (i + 1) * w, y); g.stroke(); }
    for (let i = 0; i < n; i++) for (let k = 1; k < 8; k++) { const t = k / 8, x = a + (i + t) * w, ly = y + sag * 4 * t * (1 - t) + u * 0.035, on = (0.55 + 0.45 * night) * (0.85 + 0.15 * Math.sin(at / 13 + k * 2 + i)); glow(g, x, ly, u * 0.15, k % 2 ? '#ffb257' : '#ff7f5c', 0.75 * on); g.fillStyle = with_(k % 2 ? '#ffe3ac' : '#ffc6a6', 0.6 + 0.4 * on); g.beginPath(); g.arc(x, ly, u * 0.026, 0, TAU); g.fill(); }
}
/** What rises from a stall: steam from pots and cups, sparks from coals. */
export function rises(g, x, y, u, o, at, much) {
    const k = STALLS[o.kind].taste, own = o.col * 0.37 + o.side * 0.21;
    if (k === GRILL) {
        g.save(); g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 7; i++) { const t = (at / 74 + i / 7 + own) % 1, sx = x + (((i * 5) % 7) / 7 - 0.45) * u * 0.5 + Math.sin(t * 7 + i) * u * 0.07; g.fillStyle = with_(i % 2 ? '#ffb050' : '#ff7a3a', (1 - t) * much); g.beginPath(); g.arc(sx, y - u * (0.42 + 0.95 * t), u * 0.013 * (1.3 - t * 0.6), 0, TAU); g.fill(); }
        g.restore(); return;
    }
    if (k !== BROTH && k !== TEA) return;
    for (let i = 0; i < 4; i++) { const t = (at / 150 + i / 4 + own) % 1, r = u * (0.05 + 0.13 * t); glow(g, x + Math.sin(t * 5 + i * 2 + own * 9) * u * 0.09, y - u * (0.5 + 0.8 * t), r * 1.7, '#fff2e0', Math.sin(Math.PI * t) * 0.34 * much); }
}
