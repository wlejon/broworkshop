// signs.js — small drawn signs that stand where words would. In a line such as
// "{coin} 12 {to} {hole}" each {name} is one of them; `line` writes such a line onto a
// canvas, `put` into an element, and what one points at says in a few words what it is.
import { TAU, stack, guard, thief, person, coin } from "./shapes.js";

const TILE = { wood: ['#c99a63', '#8a6238'], marble: ['#e6e0d4', '#a9a294'], granite: ['#8d92a0', '#5a5e6c'] };
const path = (g, s, wide, ...pts) => { g.strokeStyle = s; g.lineWidth = wide; g.lineCap = g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
const disc = (g, x, y, r, c, ry = r) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, TAU); g.fill(); };
const tile = (g, x, y, r, [top, side]) => { g.fillStyle = side; g.fillRect(x - r, y - r * 0.55, r * 2, r * 1.35); g.fillStyle = top; g.fillRect(x - r, y - r * 0.75, r * 2, r * 1.15); };
const crackIn = (g, x, y, r) => path(g, '#2a1c14', Math.max(1.5, r * 0.18), [x - r * 0.75, y - r * 0.6], [x - r * 0.2, y - r * 0.25], [x - r * 0.35, y + r * 0.05], [x + r * 0.35, y - r * 0.05], [x + r * 0.7, y + r * 0.35]);
const pile = (g, x, y, r, n) => stack(g, x, y + r * 0.72, r * 2.7, n);
// (A thief is as dark as what it stands on: a pale rim lifts it off.)
const head = (g, x, y, r, kind, more) => { g.save(); g.shadowColor = '#d9cdf0'; g.shadowBlur = Math.max(3, r * 0.3); for (let k = 0; k < 2; k++) thief(g, x, y + r * 0.95, r * (kind === 4 ? 1.75 : kind === 2 ? 2.5 : 3.1), kind, more); g.restore(); };

/** Each draws itself in ink `c` into the square of half width r about (x, y). `wide`: how wide it is, of its height. */
const SIGNS = {
    coin(g, x, y, r) { disc(g, x, y, r * 0.86, '#a8761c'); disc(g, x, y - r * 0.08, r * 0.8, '#f6c548'); g.strokeStyle = '#fff0b4'; g.lineWidth = Math.max(1, r * 0.13); g.beginPath(); g.arc(x, y - r * 0.08, r * 0.52, 0, TAU); g.stroke(); },
    pile(g, x, y, r) { pile(g, x, y, r, 7); },
    piles(g, x, y, r) { stack(g, x - r * 0.5, y + r * 0.75, r * 2, 6); stack(g, x + r * 0.5, y + r * 0.75, r * 2, 6); },
    // (A sprout of coins: what a pile bears.)
    bears(g, x, y, r) { coin(g, x, y + r * 0.62, r * 0.72, 0, true); path(g, '#8fe0a8', r * 0.22, [x, y + r * 0.3], [x, y - r * 0.75]); path(g, '#8fe0a8', r * 0.22, [x - r * 0.45, y - r * 0.3], [x, y - r * 0.8], [x + r * 0.45, y - r * 0.3]); },
    heart(g, x, y, r) { g.fillStyle = '#ff7a86'; g.beginPath(); g.moveTo(x, y + r * 0.7); g.bezierCurveTo(x - r * 1.3, y - r * 0.2, x - r * 0.6, y - r * 1.05, x, y - r * 0.35); g.bezierCurveTo(x + r * 0.6, y - r * 1.05, x + r * 1.3, y - r * 0.2, x, y + r * 0.7); g.fill(); },
    ring(g, x, y, r) { g.fillStyle = '#ffd166'; g.beginPath(); g.moveTo(x - r * 0.8, y + r * 0.5); g.quadraticCurveTo(x - r * 0.45, y + r * 0.2, x - r * 0.45, y - r * 0.2); g.quadraticCurveTo(x - r * 0.4, y - r * 0.8, x, y - r * 0.8); g.quadraticCurveTo(x + r * 0.4, y - r * 0.8, x + r * 0.45, y - r * 0.2); g.quadraticCurveTo(x + r * 0.45, y + r * 0.2, x + r * 0.8, y + r * 0.5); g.closePath(); g.fill(); g.strokeStyle = '#6b4a12'; g.lineWidth = Math.max(1, r * 0.1); g.stroke(); disc(g, x, y + r * 0.72, r * 0.2, '#c98a1c'); },
    ring_dark(g, x, y, r) { g.fillStyle = '#2b2107'; g.beginPath(); g.moveTo(x - r * 0.8, y + r * 0.5); g.quadraticCurveTo(x - r * 0.45, y + r * 0.2, x - r * 0.45, y - r * 0.2); g.quadraticCurveTo(x - r * 0.4, y - r * 0.8, x, y - r * 0.8); g.quadraticCurveTo(x + r * 0.4, y - r * 0.8, x + r * 0.45, y - r * 0.2); g.quadraticCurveTo(x + r * 0.45, y + r * 0.2, x + r * 0.8, y + r * 0.5); g.closePath(); g.fill(); disc(g, x, y + r * 0.74, r * 0.19, '#2b2107'); },
    crack(g, x, y, r) { tile(g, x, y, r * 0.85, TILE.wood); crackIn(g, x, y, r * 0.85); },
    hole(g, x, y, r) { tile(g, x, y, r * 0.85, TILE.wood); g.fillStyle = '#0c090f'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * TAU / 10, q = r * (i % 2 ? 0.45 : 0.68); g.lineTo(x + Math.cos(a) * q, y - r * 0.12 + Math.sin(a) * q * 0.72); } g.fill(); },
    // (Whoever gets away with gold.)
    stolen(g, x, y, r) { head(g, x - r * 0.25, y, r * 0.95, 0, { sack: 14 }); },
    felled(g, x, y, r) { head(g, x, y, r, 0); path(g, '#17131d', r * 0.42, [x - r * 0.6, y - r * 0.55], [x + r * 0.6, y + r * 0.6]); path(g, '#17131d', r * 0.42, [x + r * 0.6, y - r * 0.55], [x - r * 0.6, y + r * 0.6]); path(g, '#8fe0a8', r * 0.22, [x - r * 0.6, y - r * 0.55], [x + r * 0.6, y + r * 0.6]); path(g, '#8fe0a8', r * 0.22, [x + r * 0.6, y - r * 0.55], [x - r * 0.6, y + r * 0.6]); },
    // (How hard a guard hits.)
    hits(g, x, y, r) { g.fillStyle = '#ffb347'; g.beginPath(); for (let i = 0; i < 16; i++) { const a = i * TAU / 16, q = r * (i % 2 ? 0.45 : 0.95); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); disc(g, x, y, r * 0.26, '#fff4d0'); },
    smash(g, x, y, r) { for (const [dx, dy] of [[-0.75, -0.35], [-0.8, 0.15], [-0.65, 0.6]]) path(g, '#ffd9a0', r * 0.14, [x + dx * r, y + dy * r], [x + (dx + 0.3) * r, y + dy * r * 0.8]); disc(g, x - r * 0.05, y, r * 0.36, '#a8761c'); disc(g, x - r * 0.05, y - r * 0.05, r * 0.32, '#f6c548'); g.save(); g.translate(x + r * 0.45, y); g.scale(0.62, 0.95); SIGNS.hits(g, 0, 0, r); g.restore(); },
    cup(g, x, y, r) { g.strokeStyle = '#d9a93a'; g.lineWidth = r * 0.18; for (const d of [-1, 1]) { g.beginPath(); g.arc(x + d * r * 0.5, y - r * 0.3, r * 0.32, 0, TAU); g.stroke(); } g.fillStyle = '#ffd166'; g.beginPath(); g.moveTo(x - r * 0.58, y - r * 0.8); g.lineTo(x + r * 0.58, y - r * 0.8); g.quadraticCurveTo(x + r * 0.5, y + r * 0.2, x, y + r * 0.28); g.quadraticCurveTo(x - r * 0.5, y + r * 0.2, x - r * 0.58, y - r * 0.8); g.fill(); g.fillRect(x - r * 0.1, y + r * 0.2, r * 0.2, r * 0.4); g.fillRect(x - r * 0.45, y + r * 0.58, r * 0.9, r * 0.24); },
    // (Coins that go from house to house.)
    roll(g, x, y, r) { for (const [d, w] of [[-0.4, 0.55], [0, 0.75], [0.4, 0.55]]) path(g, '#ffcf7099', r * 0.13, [x - r * (0.35 + w * 0.8), y + d * r], [x - r * 0.35, y + d * r]); disc(g, x + r * 0.3, y, r * 0.62, '#a8761c'); disc(g, x + r * 0.27, y, r * 0.54, '#f6c548'); path(g, '#a8761c', r * 0.14, [x + r * 0.05, y - r * 0.22], [x + r * 0.5, y + r * 0.22]); },
    to(g, x, y, r, c) { path(g, c, r * 0.24, [x - r * 0.75, y], [x + r * 0.7, y]); path(g, c, r * 0.24, [x + r * 0.2, y - r * 0.5], [x + r * 0.75, y], [x + r * 0.2, y + r * 0.5]); },
    no(g, x, y, r) { g.strokeStyle = '#ff7a66'; g.lineWidth = r * 0.24; g.beginPath(); g.arc(x, y, r * 0.72, 0, TAU); g.stroke(); path(g, '#ff7a66', r * 0.24, [x - r * 0.48, y - r * 0.48], [x + r * 0.48, y + r * 0.48]); },
    ok(g, x, y, r) { path(g, '#8fe0a8', r * 0.3, [x - r * 0.65, y + r * 0.05], [x - r * 0.15, y + r * 0.55], [x + r * 0.7, y - r * 0.55]); },
    warn(g, x, y, r) { g.fillStyle = '#f0a24a'; g.beginPath(); g.moveTo(x, y - r * 0.85); g.lineTo(x + r * 0.9, y + r * 0.7); g.lineTo(x - r * 0.9, y + r * 0.7); g.fill(); path(g, '#221c2a', r * 0.22, [x, y - r * 0.3], [x, y + r * 0.15]); disc(g, x, y + r * 0.45, r * 0.13, '#221c2a'); },
    undo(g, x, y, r, c) { g.strokeStyle = c; g.lineWidth = r * 0.22; g.lineCap = 'round'; g.beginPath(); g.arc(x + r * 0.05, y + r * 0.1, r * 0.58, Math.PI * 1.15, Math.PI * 2.6); g.stroke(); g.fillStyle = c; g.beginPath(); g.moveTo(x - r * 0.95, y - r * 0.05); g.lineTo(x - r * 0.15, y - r * 0.02); g.lineTo(x - r * 0.55, y - r * 0.75); g.fill(); },
    hand(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.roundRect(x - r * 0.5, y - r * 0.15, r, r * 1.05, r * 0.32); g.fill(); for (const [dx, h] of [[-0.38, 0.75], [-0.12, 0.92], [0.14, 0.88], [0.4, 0.7]]) { g.beginPath(); g.roundRect(x + (dx - 0.11) * r, y - h * r, r * 0.22, r * 1.1, r * 0.11); g.fill(); } path(g, c, r * 0.24, [x - r * 0.4, y + r * 0.45], [x - r * 0.8, y + r * 0.05]); },
    lock(g, x, y, r, c) { g.strokeStyle = c; g.lineWidth = r * 0.2; g.beginPath(); g.arc(x, y - r * 0.2, r * 0.42, Math.PI, 0); g.stroke(); g.fillStyle = c; g.beginPath(); g.roundRect(x - r * 0.65, y - r * 0.18, r * 1.3, r, r * 0.16); g.fill(); },
    hint(g, x, y, r) { disc(g, x, y - r * 0.2, r * 0.6, '#ffe28a'); g.fillStyle = '#b9b1c0'; g.beginPath(); g.roundRect(x - r * 0.28, y + r * 0.38, r * 0.56, r * 0.45, r * 0.1); g.fill(); path(g, '#a8761c', r * 0.12, [x - r * 0.2, y - r * 0.1], [x, y + r * 0.12], [x + r * 0.2, y - r * 0.1]); },
    eye(g, x, y, r, c) { g.strokeStyle = c; g.lineWidth = r * 0.18; g.beginPath(); g.moveTo(x - r * 0.9, y); g.quadraticCurveTo(x, y - r * 0.95, x + r * 0.9, y); g.quadraticCurveTo(x, y + r * 0.95, x - r * 0.9, y); g.stroke(); disc(g, x, y, r * 0.3, c); },
    shut(g, x, y, r, c) { g.fillStyle = c; for (let i = 0; i < 4; i++) g.fillRect(x - r * 0.8, y - r * 0.75 + i * r * 0.4, r * 1.6, r * 0.27); },
    fast(g, x, y, r, c) { for (const d of [-0.55, 0.1]) path(g, c, r * 0.24, [x + d * r, y - r * 0.55], [x + (d + 0.5) * r, y], [x + d * r, y + r * 0.55]); },
    slow(g, x, y, r, c) { path(g, c, r * 0.2, [x - r * 0.55, y - r * 0.75], [x + r * 0.55, y - r * 0.75], [x - r * 0.45, y + r * 0.75], [x + r * 0.45, y + r * 0.75], [x - r * 0.55, y - r * 0.75]); },
    die(g, x, y, r, c) { g.strokeStyle = c; g.lineWidth = r * 0.16; g.beginPath(); g.roundRect(x - r * 0.72, y - r * 0.72, r * 1.44, r * 1.44, r * 0.28); g.stroke(); for (const [a, b] of [[-1, -1], [1, 1], [0, 0], [-1, 1], [1, -1]]) disc(g, x + a * r * 0.36, y + b * r * 0.36, r * 0.13, c); },
    pc(g, x, y, r, c) { g.strokeStyle = c; g.lineWidth = r * 0.17; g.beginPath(); g.roundRect(x - r * 0.85, y - r * 0.7, r * 1.7, r * 1.1, r * 0.16); g.stroke(); path(g, c, r * 0.17, [x, y + r * 0.4], [x, y + r * 0.72]); path(g, c, r * 0.17, [x - r * 0.45, y + r * 0.76], [x + r * 0.45, y + r * 0.76]); disc(g, x - r * 0.3, y - r * 0.16, r * 0.12, c); disc(g, x + r * 0.3, y - r * 0.16, r * 0.12, c); },
    mark(g, x, y, r) { g.strokeStyle = '#8b8296'; g.lineWidth = r * 0.2; g.beginPath(); g.arc(x, y, r * 0.58, 0, TAU); g.stroke(); },
    marked(g, x, y, r) { disc(g, x, y, r * 0.68, '#fff2c9'); disc(g, x, y, r * 0.54, '#ffd166'); path(g, '#6b4a12', r * 0.18, [x - r * 0.26, y + r * 0.02], [x - r * 0.05, y + r * 0.24], [x + r * 0.3, y - r * 0.22]); },
    best(g, x, y, r) { g.fillStyle = '#ffd166'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * TAU / 10, q = r * (i % 2 ? 0.4 : 0.92); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); },
    dawn(g, x, y, r) { g.save(); g.beginPath(); g.rect(x - r, y - r, r * 2, r * 1.4); g.clip(); disc(g, x, y + r * 0.4, r * 0.5, '#ffcf70'); for (let i = 0; i <= 4; i++) { const a = Math.PI * (1 + i / 4); path(g, '#ffcf70', r * 0.15, [x + Math.cos(a) * r * 0.68, y + r * 0.35 + Math.sin(a) * r * 0.68], [x + Math.cos(a) * r * 0.92, y + r * 0.35 + Math.sin(a) * r * 0.92]); } g.restore(); path(g, '#ffcf70', r * 0.15, [x - r * 0.9, y + r * 0.5], [x + r * 0.9, y + r * 0.5]); },
    sneak(g, x, y, r) { head(g, x, y, r, 0); }, swift(g, x, y, r) { head(g, x, y, r, 1); }, brute(g, x, y, r) { head(g, x, y, r * 0.92, 2); }, magpie(g, x, y, r) { head(g, x, y, r, 3); }, toll(g, x, y, r) { head(g, x, y, r, 4); },
    chest(g, x, y, r) { stack(g, x, y + r * 0.7, r * 2.2, 15); }, whetstone(g, x, y, r) { disc(g, x, y, r * 0.75, '#aeb2bf'); disc(g, x, y, r * 0.18, '#4b4650'); },
    wood(g, x, y, r) { tile(g, x, y, r * 0.85, TILE.wood); }, marble(g, x, y, r) { tile(g, x, y, r * 0.85, TILE.marble); }, granite(g, x, y, r) { tile(g, x, y, r * 0.85, TILE.granite); },
};
['thrower', 'hammer', 'bell', 'mirror'].forEach((id, kind) => { SIGNS[id] = (g, x, y, r) => guard(g, x, y + r * 0.95, r * 3.1, { kind, grown: 0 }); });
['p0', 'p1', 'p2', 'p3'].forEach((id, k) => { SIGNS[id] = (g, x, y, r) => person(g, x, y + r * 0.95, r * 2.9, ['#ffd166', '#6fd3e8', '#ff9fb2', '#b6e36b'][k]); });
export const FLOORS = ['wood', 'marble', 'granite'], THIEF = ['sneak', 'swift', 'brute', 'magpie', 'toll'], GUARD = ['thrower', 'hammer', 'bell', 'mirror'], WAGER = ['smash', 'pile', 'piles'];
/** What they are to somebody who has the page read out. */
const READ = { coin: 'gold', bears: 'interest', ring: 'bell', ring_dark: 'bell', hits: 'hits', cup: 'wager', roll: 'rolls over', to: 'to', no: 'no', ok: 'done', pc: 'computer', hole: 'falls', mark: 'mark', marked: 'mark reached' };

const parts = (s) => String(s).split(/(\{\w+\})/).filter(Boolean), sign = (p) => (p[0] === '{' && SIGNS[p.slice(1, -1)] ? p.slice(1, -1) : null);
/** How wide such a line is; the font is set already. */
export const measure = (g, s, px) => parts(s).reduce((a, p) => a + (sign(p) ? px * 1.35 : g.measureText(p).width), 0);
/** Writes a line with signs onto a canvas; the font is set already, and y is its middle. Returns how wide it is. */
export function line(g, s, x, y, px, { colour = '#fff', align = 'left', edge = '' } = {}) {
    const w = measure(g, s, px); let at = x - (align === 'right' ? w : align === 'center' ? w / 2 : 0);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const p of parts(s)) {
        const id = sign(p);
        if (id) { g.save(); SIGNS[id](g, at + px * 0.67, y - px * 0.04, px * 0.68, colour); g.restore(); at += px * 1.35; continue; }
        if (edge) { g.strokeStyle = edge; g.lineWidth = Math.max(3, px * 0.2); g.lineJoin = 'round'; g.strokeText(p, at, y); }
        g.fillStyle = colour; g.fillText(p, at, y); at += g.measureText(p).width;
    }
    return w;
}
/** Puts a line with signs into an element. It keeps what it said, and does nothing if that is the same. */
export function put(el, s, px = 0) {
    if (el.dataset.said === s) return;
    el.dataset.said = s;
    if (!parts(s).some(sign)) { el.textContent = s; el.removeAttribute('aria-label'); return; }
    const style = getComputedStyle(el), size = (px || parseFloat(style.fontSize) || 17) * 1.35, k = globalThis.devicePixelRatio || 1;
    el.setAttribute('aria-label', s.replace(/\{(\w+)\}/g, (_, id) => READ[id] || id));
    el.replaceChildren(...parts(s).map((p) => {
        const id = sign(p), e = document.createElement(id ? 'canvas' : 'span');
        if (!id) { e.textContent = p; return e; }
        e.className = 'sign'; e.width = Math.ceil(size * k); e.height = Math.ceil(size * k); e.style.width = e.style.height = `${size}px`;
        const g = e.getContext('2d'); g.scale(k, k); SIGNS[id](g, size / 2, size / 2, size / 2.05, style.color || '#efe9dc');
        return e;
    }));
}
/** A small box of words beside whatever one points at that has `data-says`, or that `other(x, y)` knows of. */
export function explains(box, other = () => '') {
    let over = '', at = [0, 0];
    const show = () => {
        const s = over || other(...at) || ''; if (box.dataset.said !== s) put(box, s);
        box.hidden = !s; if (!s) return;
        const w = box.offsetWidth, h = box.offsetHeight; box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, at[0] - w / 2))}px`; box.style.top = `${at[1] - h - 18 < 8 ? at[1] + 26 : at[1] - h - 18}px`;
    };
    addEventListener('pointermove', (e) => { at = [e.clientX, e.clientY]; over = e.target?.closest?.('[data-says]')?.dataset.says || ''; }, true);
    addEventListener('pointerdown', () => { over = ''; at = [-99, -99]; show(); }, true);
    return show;
}
