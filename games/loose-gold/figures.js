// figures.js — what stands in the rooms of Loose Gold, in plain shapes, and the small
// signs that stand where words would. (x, y) is where a figure's feet are, u a tile.
export const TAU = Math.PI * 2, PEOPLE = ['#e07a1f', '#1f86c9', '#c2408f', '#4c9a3b'], INK = '#22303a', GOLD = '#f2b632';
const oval = (g, x, y, a, b, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, TAU); g.fill(); };
const shadow = (g, x, y, a) => oval(g, x + a * 0.25, y, a, a * 0.42, '#22303a30');
/** A little box of words or numbers. */
export function plate(g, s, x, y, px, { colour = '#fff', back = INK } = {}) {
    g.font = `750 ${px}px system-ui, "Helvetica Neue", sans-serif`; const w = measure(g, s, px) + px * 0.8;
    g.fillStyle = back; g.beginPath(); g.roundRect(x - w / 2, y - px * 0.72, w, px * 1.44, px * 0.45); g.fill(); line(g, s, x, y, px, { colour, align: 'center' });
}
export function coin(g, x, y, u) { oval(g, x, y + u * 0.03, u * 0.12, u * 0.085, '#a8761c'); oval(g, x, y, u * 0.12, u * 0.085, '#ffd05a'); oval(g, x, y, u * 0.065, u * 0.045, '#ffe9a6'); }
export function sack(g, x, y, r, c = '#a9713c') {
    g.fillStyle = c; g.strokeStyle = '#5e3a18'; g.lineWidth = Math.max(1.5, r * 0.1);
    g.beginPath(); g.moveTo(x - r * 0.3, y - r * 0.85); g.bezierCurveTo(x - r * 1.3, y - r * 0.2, x - r * 1.1, y + r * 0.9, x, y + r * 0.85); g.bezierCurveTo(x + r * 1.1, y + r * 0.9, x + r * 1.3, y - r * 0.2, x + r * 0.3, y - r * 0.85); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x - r * 0.45, y - r * 1.2); g.lineTo(x + r * 0.45, y - r * 1.2); g.lineTo(x + r * 0.25, y - r * 0.8); g.lineTo(x - r * 0.25, y - r * 0.8); g.closePath(); g.fill(); g.stroke();
    oval(g, x, y + r * 0.1, r * 0.4, r * 0.4, GOLD);
}
export function jewel(g, x, y, r) {
    const p = [[-0.55, -0.7], [0.55, -0.7], [1, -0.1], [0, 1], [-1, -0.1]];
    g.save(); g.shadowColor = '#7ff0dd'; g.shadowBlur = r * 0.8; g.fillStyle = '#19b59d'; g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(x + a * r, y + b * r) : g.moveTo(x + a * r, y + b * r))); g.closePath(); g.fill(); g.restore();
    g.fillStyle = '#a9fff0'; g.beginPath(); g.moveTo(x - r * 0.55, y - r * 0.7); g.lineTo(x + r * 0.55, y - r * 0.7); g.lineTo(x + r * 0.3, y - r * 0.1); g.lineTo(x - r * 0.3, y - r * 0.1); g.fill();
    g.strokeStyle = '#0c6a5b'; g.lineWidth = Math.max(1.5, r * 0.1); g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(x + a * r, y + b * r) : g.moveTo(x + a * r, y + b * r))); g.closePath(); g.moveTo(x - r, y - r * 0.1); g.lineTo(x + r, y - r * 0.1); g.stroke();
}
/** One of the people. `o`: { stride, look: -1 to 1, bag, jewel, dazed, computer }. */
export function person(g, x, y, u, colour, o = {}) {
    const hop = o.stride ? Math.abs(Math.sin(o.stride)) * u * 0.05 : 0, lean = (o.look || 0) * u * 0.05; shadow(g, x, y, u * 0.26);
    if (o.stride) for (const d of [-1, 1]) oval(g, x + d * u * 0.1 + Math.sin(o.stride + (d > 0 ? Math.PI : 0)) * u * 0.08 * (o.look || 0.4), y - u * 0.02, u * 0.075, u * 0.045, INK);
    y -= hop; const back = () => { if (o.jewel) jewel(g, x, y - u * 0.98, u * 0.24); else if (o.bag) sack(g, x - (o.look >= 0 ? 1 : -1) * u * 0.24, y - u * 0.34, u * (0.13 + o.bag * 0.012)); };
    back();
    g.fillStyle = colour; g.beginPath(); g.moveTo(x - u * 0.21, y); g.quadraticCurveTo(x - u * 0.2 + lean, y - u * 0.5, x + lean, y - u * 0.52); g.quadraticCurveTo(x + u * 0.2 + lean, y - u * 0.5, x + u * 0.21, y); g.closePath(); g.fill();
    g.fillStyle = '#ffffff55'; g.fillRect(x - u * 0.195 + lean * 0.4, y - u * 0.23, u * 0.39, u * 0.05);
    oval(g, x + lean, y - u * 0.58, u * 0.155, u * 0.15, '#f3d9b8'); oval(g, x + lean, y - u * 0.67, u * 0.15, u * 0.075, colour); oval(g, x + lean + (o.look || 0) * u * 0.1, y - u * 0.645, u * 0.13, u * 0.03, colour);
    for (const d of [-1, 1]) { const ex = x + lean * 1.8 + d * u * 0.055, ey = y - u * 0.565; if (o.dazed) { g.strokeStyle = INK; g.lineWidth = u * 0.02; g.beginPath(); g.moveTo(ex - u * 0.025, ey - u * 0.025); g.lineTo(ex + u * 0.025, ey + u * 0.025); g.moveTo(ex + u * 0.025, ey - u * 0.025); g.lineTo(ex - u * 0.025, ey + u * 0.025); g.stroke(); } else oval(g, ex, ey, u * 0.02, u * 0.03, INK); }
    if (o.dazed) for (let k = 0; k < 3; k++) { const a = o.dazed / 9 + k * TAU / 3; oval(g, x + Math.cos(a) * u * 0.24, y - u * 0.82 + Math.sin(a) * u * 0.07, u * 0.035, u * 0.035, GOLD); }
}
/** A warden: a tall dark machine with one lamp; red when it is after somebody. */
export function warden(g, x, y, u, { after = false, look = 0, stride = 0 } = {}) {
    shadow(g, x, y, u * 0.38); y -= Math.abs(Math.sin(stride)) * u * 0.03;
    g.fillStyle = '#34465c'; g.beginPath(); g.moveTo(x - u * 0.33, y); g.lineTo(x - u * 0.24, y - u * 0.72); g.quadraticCurveTo(x, y - u * 1.06, x + u * 0.24, y - u * 0.72); g.lineTo(x + u * 0.33, y); g.closePath(); g.fill();
    g.fillStyle = '#4b617b'; g.beginPath(); g.moveTo(x - u * 0.24, y - u * 0.05); g.lineTo(x - u * 0.17, y - u * 0.6); g.lineTo(x - u * 0.05, y - u * 0.6); g.lineTo(x - u * 0.08, y - u * 0.05); g.fill();
    g.fillStyle = '#1b2632'; g.fillRect(x - u * 0.24, y - u * 0.76, u * 0.48, u * 0.17);
    const c = after ? '#ff4a35' : '#ffe08a'; g.save(); g.shadowColor = c; g.shadowBlur = u * 0.25; oval(g, x + look * u * 0.13, y - u * 0.675, u * 0.075, u * 0.075, c); g.restore();
    for (const d of [-1, 1]) oval(g, x + d * u * 0.36, y - u * 0.36 + Math.sin(stride + d) * u * 0.05, u * 0.07, u * 0.09, '#2a394b');
}
export function hatch(g, x, y, u, t = 0) {
    oval(g, x, y, u * 1.02, u * 0.8, '#ffffff90'); oval(g, x, y, u * 0.72, u * 0.52, '#8b6b3a'); oval(g, x, y + u * 0.03, u * 0.6, u * 0.42, '#1d2a30');
    g.strokeStyle = '#2d9c6c'; g.lineWidth = u * 0.07; g.setLineDash([u * 0.22, u * 0.16]); g.lineDashOffset = -t * u * 0.006; g.beginPath(); g.ellipse(x, y, u * 0.92, u * 0.7, 0, 0, TAU); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#7fe0b0'; const d = Math.sin(t / 14) * u * 0.05; g.beginPath(); g.moveTo(x - u * 0.2, y - u * 0.1 + d); g.lineTo(x + u * 0.2, y - u * 0.1 + d); g.lineTo(x, y + u * 0.2 + d); g.fill();
}
/** The hand that shows a first move; with `press` it clicks. */
export function hand(g, x, y, u, press) {
    g.save(); g.translate(x, y); g.scale(press ? 0.86 : 1, press ? 0.86 : 1); g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = u * 0.045; g.lineJoin = 'round';
    g.beginPath(); g.roundRect(-u * 0.07, 0, u * 0.14, u * 0.4, u * 0.07); g.roundRect(-u * 0.1, u * 0.24, u * 0.42, u * 0.34, u * 0.1); g.stroke(); g.fill(); g.restore();
    if (press) { g.strokeStyle = INK; g.lineWidth = u * 0.04; g.beginPath(); g.arc(x, y, u * 0.24, 0, TAU); g.stroke(); }
}
const SIGNS = {
    coin: (g, x, y, r) => coin(g, x, y, r * 6.5), sack: (g, x, y, r) => sack(g, x, y + r * 0.15, r * 0.75), jewel: (g, x, y, r) => jewel(g, x, y, r * 0.75),
    warden: (g, x, y, r) => warden(g, x, y + r * 0.9, r * 1.9, { after: true }), caught: (g, x, y, r) => { warden(g, x - r * 0.25, y + r * 0.9, r * 1.8, { after: true }); coin(g, x + r * 0.7, y + r * 0.5, r * 3); },
    catch: (g, x, y, r) => { sack(g, x, y - r * 0.15, r * 0.5); g.strokeStyle = INK; g.lineWidth = r * 0.2; g.beginPath(); g.arc(x, y, r * 0.85, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); },
    hatch: (g, x, y, r) => hatch(g, x, y, r * 0.95), pc: (g, x, y, r, c) => { g.strokeStyle = c; g.lineWidth = r * 0.17; g.beginPath(); g.roundRect(x - r * 0.8, y - r * 0.6, r * 1.6, r * 1.05, r * 0.2); g.stroke(); g.fillStyle = c; g.fillRect(x - r * 0.4, y + r * 0.6, r * 0.8, r * 0.16); for (const d of [-1, 1]) { g.beginPath(); g.arc(x + d * r * 0.3, y - r * 0.08, r * 0.13, 0, TAU); g.fill(); } },
    star: (g, x, y, r) => star(g, x, y, r, true), hollow: (g, x, y, r) => star(g, x, y, r, false),
};
[0, 1, 2, 3].forEach((i) => { SIGNS['p' + i] = (g, x, y, r) => person(g, x, y + r * 0.95, r * 2.7, PEOPLE[i]); });
export function star(g, x, y, r, full) { g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, d = k % 2 ? r * 0.42 : r * 0.92; g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } g.closePath(); g.lineJoin = 'round'; if (full) { g.fillStyle = GOLD; g.fill(); } g.strokeStyle = full ? '#a86e00' : '#7b8890'; g.lineWidth = Math.max(1.5, r * 0.13); g.stroke(); }

const parts = (s) => String(s).split(/(\{\w+\})/).filter(Boolean), sign = (p) => (p[0] === '{' && SIGNS[p.slice(1, -1)] ? p.slice(1, -1) : null);
export const measure = (g, s, px) => parts(s).reduce((a, p) => a + (sign(p) ? px * 1.35 : g.measureText(p).width), 0);
/** Writes a line in which {coin}, {warden} and so on are signs; the font is set already, and y is its middle. */
export function line(g, s, x, y, px, { colour = INK, align = 'left' } = {}) {
    let at = x - (align === 'right' ? 1 : align === 'center' ? 0.5 : 0) * measure(g, s, px); g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const p of parts(s)) { const id = sign(p); if (id) { g.save(); SIGNS[id](g, at + px * 0.67, y - px * 0.04, px * 0.68, colour); g.restore(); at += px * 1.35; } else { g.fillStyle = colour; g.fillText(p, at, y); at += g.measureText(p).width; } }
}
/** The same into an element. */
export function put(el, s, px = 0) {
    if (el.dataset.said === s) return; el.dataset.said = s;
    if (!parts(s).some(sign)) { el.textContent = s; return; }
    const style = getComputedStyle(el), size = (px || parseFloat(style.fontSize) || 17) * 1.35, k = globalThis.devicePixelRatio || 1;
    el.setAttribute('aria-label', s.replace(/[{}]/g, ' ').trim());
    el.replaceChildren(...parts(s).map((p) => {
        const id = sign(p), e = document.createElement(id ? 'canvas' : 'span'); if (!id) { e.textContent = p; return e; }
        e.className = 'sign'; e.width = e.height = Math.ceil(size * k); e.style.width = e.style.height = `${size}px`; const g = e.getContext('2d'); g.scale(k, k); SIGNS[id](g, size / 2, size / 2, size / 2.05, style.color || INK); return e;
    }));
}
