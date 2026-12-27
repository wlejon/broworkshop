// box.js — what the glass sits in: a cast case with four bolts, a knob to look ahead with a wet glove on, and a small one for the lamp.
import { build } from '/lib/type/quay.js';
import { createLettering, trace } from '/lib/type/lettering.js';
const alphabet = build(), TAU = 2 * Math.PI;
export function createBox({ width: W, height: H, run = null }) {
    const wide = W / H > 1.05, m = Math.min(W, H) * 0.045, side = wide ? H * 0.3 : 0, base = wide ? 0 : W * 0.42, glass = { x: m, y: m, w: W - 2 * m - side, h: H - 2 * m - base }, r = Math.min(W, H) * (wide ? 0.115 : 0.12);
    const big = wide ? { x: W - side / 2 - m * 0.35, y: H * 0.4, r } : { x: W * 0.36, y: H - base / 2 - m * 0.55, r }, small = wide ? { x: big.x, y: H * 0.78, r: r * 0.46 } : { x: W * 0.76, y: big.y, r: r * 0.46 };
    const words = createLettering(alphabet, { space: 260, run }), round = (g, x, y, w, h, q) => { g.beginPath(); g.roundRect(x, y, w, h, q); }, say = (g, t, size, x, y, col) => { g.fillStyle = col; for (const l of words.set(t, { size, x, y, align: 'middle', track: size * 0.08 }).letters) { trace(g, l.contours); g.fill(); } };
    function knob(g, q, turn, glow, ribs) {
        g.save(); g.translate(q.x, q.y); g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.arc(q.r * 0.08, q.r * 0.14, q.r * 1.12, 0, TAU); g.fill(); const f = g.createLinearGradient(-q.r, -q.r, q.r * 0.6, q.r); f.addColorStop(0, '#5a6b76'); f.addColorStop(0.45, '#26323b'); f.addColorStop(1, '#0d1318'); g.fillStyle = f; g.beginPath(); const n = ribs * 2; for (let i = 0; i <= n * 6; i++) { const a = i / (n * 6) * TAU + turn, d = q.r * (1 - 0.055 * (0.5 - 0.5 * Math.cos(a * ribs - turn * ribs)) ** 0.6); g.lineTo(Math.cos(a) * d, Math.sin(a) * d); } g.fill();
        const t = g.createLinearGradient(-q.r * 0.6, -q.r * 0.7, q.r * 0.5, q.r * 0.7); t.addColorStop(0, '#303d47'); t.addColorStop(1, '#161e25'); g.fillStyle = t; g.beginPath(); g.arc(0, 0, q.r * 0.8, 0, TAU); g.fill(); g.rotate(turn); g.fillStyle = `rgb(${Math.round(70 + 185 * glow)},${Math.round(14 + 20 * glow)},10)`; g.beginPath(); g.roundRect(-q.r * 0.055, -q.r * 0.76, q.r * 0.11, q.r * 0.42, q.r * 0.05); g.fill(); g.restore();
    }
    return {
        glass, big, small, wide,
        /** `glow` how much red light comes off the glass, 0 to 1; `turn` and `lamp` where the knobs stand, 0 to 1. */
        draw(g, picture, { turn = 0, lamp = 1, glow = 0.3 } = {}) {
            const q = Math.min(W, H), f = g.createLinearGradient(0, 0, W * 0.3, H); f.addColorStop(0, '#3a4a55'); f.addColorStop(0.12, '#283640'); f.addColorStop(1, '#141c23'); round(g, 0, 0, W, H, q * 0.075); g.fillStyle = '#0a0f13'; g.fill(); round(g, 0, 0, W - q * 0.004, H - q * 0.008, q * 0.075); g.fillStyle = f; g.fill(); round(g, q * 0.006, q * 0.006, W - q * 0.016, H - q * 0.02, q * 0.07); g.strokeStyle = 'rgba(160,190,205,0.16)'; g.lineWidth = q * 0.004; g.stroke();
            const { x, y, w, h } = glass, e = q * 0.013; round(g, x - e, y - e, w + 2 * e, h + 2 * e, q * 0.05); g.fillStyle = '#06090b'; g.fill(); g.save(); round(g, x, y, w, h, q * 0.038); g.clip(); g.drawImage(picture, x, y, w, h); g.restore(); round(g, x - e, y - e, w + 2 * e, h + 2 * e, q * 0.05); g.strokeStyle = `rgba(255,60,30,${0.05 + 0.2 * glow})`; g.lineWidth = q * 0.003; g.stroke();
            for (const [a, b] of [[W / q - 0.05, H / q - 0.056]].concat(wide ? [[W / q - 0.05, 0.052], [(x + w + e) / q + 0.03, 0.052], [(x + w + e) / q + 0.03, H / q - 0.056]] : [[0.05, H / q - 0.056], [0.05, (y + h + e) / q + 0.035], [W / q - 0.05, (y + h + e) / q + 0.035]])) { g.fillStyle = '#0c1216'; g.beginPath(); g.arc(a * q, b * q, q * 0.0125, 0, TAU); g.fill(); g.fillStyle = '#3e4d57'; g.beginPath(); g.arc(a * q - q * 0.001, b * q - q * 0.0015, q * 0.0095, 0, TAU); g.fill(); }
            const ink = 'rgba(214,92,66,0.8)', s = q * 0.027; if (wide) { say(g, 'TANSY', q * 0.04, big.x + q * 0.0015, q * 0.125 + q * 0.002, 'rgba(190,215,225,0.14)'); say(g, 'TANSY', q * 0.04, big.x, q * 0.125, '#0b1115'); } say(g, 'LOOK AHEAD', s, big.x, big.y - big.r * 1.3, ink); say(g, 'PRESS. DONE', s * 0.86, big.x, big.y + big.r * 1.52, ink); say(g, 'LAMP', s * 0.86, small.x, small.y + small.r * 1.95, ink); knob(g, big, turn * TAU * 0.75, turn > 0.01 ? 1 : 0.5, 14); knob(g, small, (lamp - 1) * TAU * 0.75, 0.35, 9);
        },
    };
}
