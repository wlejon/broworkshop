// signs.js — a line of signs for the page: "{coin}", "{t2}" or "{g5}" in a text stands as a small picture.
//   t0..t3 a taste, s0.. a stall's wares, g0.. a guest, f0.. a guest gone home full, h0.. one gone on hungry,
//   coin lantern dark bun gong moon plot place have want four gift bot full hungry yes no back new arrow star crowd
import { taste, ghost, wares, lantern, coin, bun, stars, TAU } from "./shapes.js";

const line = (g, c, w, ...pts) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
const guest = (g, s, k, how) => ghost(g, s / 2, s * 0.98, s * (k > 4 ? 0.72 : k === 2 ? 0.95 : 1.45), k, { icon: true, ...how });
/** An arrow that goes round, open at the upper right; `way` -1 the other way. */
const round = (g, s, c, way) => { g.save(); g.translate(s / 2, s / 2); g.scale(way, 1); g.strokeStyle = c; g.lineWidth = s * 0.11; g.lineCap = 'round'; g.beginPath(); g.arc(0, s * 0.03, s * 0.29, 0.5, 5.3); g.stroke(); g.fillStyle = c; g.beginPath(); g.moveTo(s * 0.42, -s * 0.02); g.lineTo(s * 0.02, -s * 0.1); g.lineTo(s * 0.34, -s * 0.4); g.fill(); g.restore(); };
const DRAW = {
    coin: (g, s) => coin(g, s / 2, s * 0.53, s * 0.36), bun: (g, s) => bun(g, s / 2, s * 0.54, s * 0.38),
    lantern: (g, s) => { g.beginPath(); g.ellipse(s / 2, s * 0.53, s * 0.4, s * 0.53, 0, 0, TAU); g.clip(); lantern(g, s / 2, s * 0.53, s * 0.84, true); }, dark: (g, s) => lantern(g, s / 2, s * 0.53, s * 0.84, false),
    full: (g, s) => guest(g, s, 0, { full: 1, mood: 1 }), hungry: (g, s) => guest(g, s, 0, { mood: -1 }),
    crowd: (g, s) => { for (const d of [-0.24, 0.24, 0]) ghost(g, s * (0.5 + d), s * (d ? 0.84 : 0.98), s * 1.02, 0, { icon: true }); },
    star: (g, s) => stars(g, s / 2, s * 0.52, s * 0.32, 1),
    moon: (g, s) => { g.fillStyle = '#ffe6b0'; g.beginPath(); g.arc(s * 0.46, s * 0.5, s * 0.34, 0.9, 5.4); g.quadraticCurveTo(s * 0.42, s * 0.5, s * 0.46 + s * 0.34 * Math.cos(0.9), s * 0.5 + s * 0.34 * Math.sin(0.9)); g.fill(); },
    gong: (g, s) => { line(g, '#a4483c', s * 0.08, [s * 0.12, s * 0.94], [s * 0.12, s * 0.1], [s * 0.88, s * 0.1], [s * 0.88, s * 0.94]); g.fillStyle = '#d99a3a'; g.beginPath(); g.arc(s / 2, s * 0.54, s * 0.29, 0, TAU); g.fill(); g.fillStyle = '#ffd98a'; g.beginPath(); g.arc(s / 2, s * 0.54, s * 0.12, 0, TAU); g.fill(); },
    plot: (g, s) => { g.strokeStyle = '#ffe08a'; g.lineWidth = s * 0.08; g.setLineDash([s * 0.15, s * 0.11]); g.strokeRect(s * 0.14, s * 0.2, s * 0.72, s * 0.64); g.setLineDash([]); },
    place: (g, s) => { g.fillStyle = '#ffe08a'; g.fillRect(s * 0.14, s * 0.2, s * 0.72, s * 0.64); },
    // (One of the three alike that make a better stall: had, and still wanting.)
    have: (g, s) => { g.fillStyle = '#ffe08a'; g.beginPath(); g.arc(s / 2, s * 0.54, s * 0.24, 0, TAU); g.fill(); }, want: (g, s) => { g.strokeStyle = '#8a80a0'; g.lineWidth = s * 0.08; g.beginPath(); g.arc(s / 2, s * 0.54, s * 0.24, 0, TAU); g.stroke(); },
    // (Four stalls of four tastes on four plots in a square.)
    four: (g, s) => { g.strokeStyle = '#ffe9a6'; g.lineWidth = s * 0.05; g.setLineDash([s * 0.1, s * 0.07]); g.strokeRect(s * 0.03, s * 0.03, s * 0.94, s * 0.94); g.setLineDash([]); for (let k = 0; k < 4; k++) taste(g, k, s * (k % 2 ? 0.72 : 0.28), s * (k > 1 ? 0.72 : 0.28), s * 0.19); },
    gift: (g, s) => { g.fillStyle = '#e0607a'; g.fillRect(s * 0.16, s * 0.4, s * 0.68, s * 0.5); g.fillRect(s * 0.1, s * 0.28, s * 0.8, s * 0.17); g.fillStyle = '#ffe9a6'; g.fillRect(s * 0.44, s * 0.28, s * 0.12, s * 0.62); g.strokeStyle = '#ffe9a6'; g.lineWidth = s * 0.07; for (const d of [-1, 1]) { g.beginPath(); g.ellipse(s * (0.5 + d * 0.13), s * 0.19, s * 0.12, s * 0.08, d * 0.5, 0, TAU); g.stroke(); } },
    bot: (g, s) => { g.fillStyle = '#9fb2c8'; g.beginPath(); g.roundRect(s * 0.16, s * 0.32, s * 0.68, s * 0.52, s * 0.12); g.fill(); line(g, '#9fb2c8', s * 0.07, [s / 2, s * 0.32], [s / 2, s * 0.14]); g.fillStyle = '#1a1626'; for (const d of [0.36, 0.64]) { g.beginPath(); g.arc(s * d, s * 0.55, s * 0.07, 0, TAU); g.fill(); } },
    yes: (g, s, c = '#8fdc9f') => line(g, c, s * 0.13, [s * 0.18, s * 0.55], [s * 0.41, s * 0.78], [s * 0.82, s * 0.26]),
    no: (g, s) => { line(g, '#ff8f78', s * 0.13, [s * 0.24, s * 0.26], [s * 0.76, s * 0.78]); line(g, '#ff8f78', s * 0.13, [s * 0.76, s * 0.26], [s * 0.24, s * 0.78]); },
    arrow: (g, s) => { line(g, '#ffd98a', s * 0.11, [s * 0.1, s * 0.52], [s * 0.86, s * 0.52]); line(g, '#ffd98a', s * 0.11, [s * 0.6, s * 0.28], [s * 0.88, s * 0.52], [s * 0.6, s * 0.76]); },
    new: (g, s) => round(g, s, '#efe9dc', 1), back: (g, s) => round(g, s, '#efe9dc', -1),
};
const KIND = { t: (g, s, k) => taste(g, k, s / 2, s / 2, s * 0.42), s: (g, s, k) => wares(g, s / 2, s * 0.9, s * 0.95, k), g: (g, s, k) => guest(g, s, k, {}), f: (g, s, k) => guest(g, s, k, { full: 1, mood: 1 }), h: (g, s, k) => guest(g, s, k, { mood: -1 }) };
/** Draws a sign on a canvas that is there, in a square of side s with its left upper corner at (x, y). */
export function sign(g, name, x, y, s) { const m = name.match(/^([a-z])(\d+)$/); g.save(); g.translate(x, y); if (m) KIND[m[1]](g, s, +m[2]); else DRAW[name](g, s); g.restore(); }
/** Puts a line of text and signs into `el`; `says` is the same in words, for whoever rests the pointer there or has it read out. */
export function signs(el, text, says = '', size = 24) {
    const key = `${size} ${text}`;
    if (el.dataset.signs !== key) {
        el.dataset.signs = key;
        el.replaceChildren(...text.split(/(\{[a-z]+\d*\}|\n)/).filter(Boolean).map((t) => {
            if (t === '\n') return document.createElement('br');
            if (!/^\{[a-z]+\d*\}$/.test(t)) return document.createTextNode(t);
            const c = document.createElement('canvas'), d = Math.max(2, globalThis.devicePixelRatio || 1); c.className = 'sign'; c.width = c.height = size * d; c.style.width = c.style.height = size + 'px'; const g = c.getContext('2d'); g.scale(d, d); sign(g, t.slice(1, -1), 0, 0, size); return c;
        }));
    }
    if (says) { el.dataset.says = says; el.setAttribute('aria-label', says); } else if (el.dataset.says) { delete el.dataset.says; el.removeAttribute('aria-label'); }
}
