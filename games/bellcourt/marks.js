// marks.js — small drawn signs that stand where words would. In a line such as
// "{broken} 2 {lantern}" each {name} is one of them; `line` writes such a line onto a
// canvas, `put` into an element, and what one points at says in a few words what it is.
import { SLING, DRUM, RAM, strikes } from "./court.js";

const TAU = Math.PI * 2, PEOPLE = ['#ffd166', '#6fd3e8', '#ff9fb2', '#b6e36b'], DARK = '#17131b', BONE = '#f0e6d2';
const path = (g, s, wide, ...pts) => { g.strokeStyle = s; g.lineWidth = wide; g.lineCap = g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
const fill = (g, c, ...pts) => { g.fillStyle = c; g.beginPath(); for (const [x, y] of pts) g.lineTo(x, y); g.closePath(); g.fill(); };
const disc = (g, x, y, r, c, ry = r) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, TAU); g.fill(); };
const arc = (g, x, y, r, a, b, c, wide) => { g.strokeStyle = c; g.lineWidth = wide; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
/** An angry face: egg, brows, eyes and mouth. */
function face(g, x, y, r, c, { line = '#c98a2a', eye = '#ffb03a', mouth = DARK } = {}) {
    disc(g, x, y, r * 0.66, line, r * 0.84); disc(g, x, y, r * 0.57, c, r * 0.75);
    for (const d of [-1, 1]) { path(g, line, r * 0.12, [x + d * r * 0.42, y - r * 0.4], [x + d * r * 0.1, y - r * 0.22]); disc(g, x + d * r * 0.26, y - r * 0.08, r * 0.14, DARK, r * 0.1); disc(g, x + d * r * 0.26, y - r * 0.08, r * 0.08, eye, r * 0.06); }
    disc(g, x, y + r * 0.42, r * 0.24, mouth, r * 0.09);
}
const lantern = (g, x, y, r, lit) => {
    if (lit) { g.globalAlpha *= 0.3; disc(g, x, y + r * 0.1, r * 0.98, '#ffcf70'); g.globalAlpha /= 0.3; }
    g.fillStyle = lit ? '#ffe9a8' : '#574d60'; g.fillRect(x - r * 0.42, y - r * 0.28, r * 0.84, r * 0.82);
    path(g, lit ? '#8a4a28' : '#8d8296', r * 0.1, [x, y - r * 0.28], [x, y + r * 0.54]); path(g, lit ? '#8a4a28' : '#8d8296', r * 0.1, [x - r * 0.42, y + r * 0.12], [x + r * 0.42, y + r * 0.12]);
    fill(g, lit ? '#c56a3c' : '#a297ab', [x - r * 0.85, y - r * 0.24], [x - r * 0.4, y - r * 0.82], [x + r * 0.4, y - r * 0.82], [x + r * 0.85, y - r * 0.24]);
    g.fillStyle = '#9a90a2'; g.fillRect(x - r * 0.6, y + r * 0.54, r * 1.2, r * 0.28);
};
const bell = (g, x, y, r, c, knob) => { g.fillStyle = c; g.beginPath(); g.moveTo(x - r * 0.78, y + r * 0.55); g.quadraticCurveTo(x - r * 0.5, y + r * 0.3, x - r * 0.5, y - r * 0.2); g.quadraticCurveTo(x - r * 0.45, y - r * 0.78, x, y - r * 0.78); g.quadraticCurveTo(x + r * 0.45, y - r * 0.78, x + r * 0.5, y - r * 0.2); g.quadraticCurveTo(x + r * 0.5, y + r * 0.3, x + r * 0.78, y + r * 0.55); g.closePath(); g.fill(); disc(g, x, y + r * 0.72, r * 0.18, knob); };
const tip = (g, x, y, a, r, c) => { const p = (b, q) => [x + Math.cos(a + b) * q, y + Math.sin(a + b) * q]; fill(g, c, p(0, r), p(2.3, r), p(-2.3, r)); };
/** A quarter turn (or a half) as an arrow about nothing. */
const turned = (g, x, y, r, c, way, much) => { const from = -Math.PI / 2 - way * much / 2, to = -Math.PI / 2 + way * much / 2; g.strokeStyle = c; g.lineWidth = r * 0.22; g.lineCap = 'butt'; g.beginPath(); g.arc(x, y + r * 0.12, r * 0.6, from, to, way < 0); g.stroke(); tip(g, x + Math.cos(to) * r * 0.6, y + r * 0.12 + Math.sin(to) * r * 0.6, to + way * Math.PI / 2 + way * 0.25, r * 0.42, c); };
const arrow = (g, x, y, r, c, f) => { g.save(); g.translate(x, y); g.rotate(f * TAU / 4); fill(g, c, ...[[0, -0.82], [0.66, -0.08], [0.24, -0.08], [0.24, 0.76], [-0.24, 0.76], [-0.24, -0.08], [-0.66, -0.08]].map(([a, b]) => [a * r, b * r])); g.restore(); };
const swap = (g, x, y, r, c) => { for (const d of [-1, 1]) { path(g, c, r * 0.2, [x - d * r * 0.7, y + d * r * 0.36], [x + d * r * 0.4, y + d * r * 0.36]); tip(g, x + d * r * 0.55, y + d * r * 0.36, d > 0 ? 0 : Math.PI, r * 0.38, c); } };
const dots = (g, x, y, r, c, n) => { for (let i = 0; i < n; i++) disc(g, x + (i - (n - 1) / 2) * r * 0.42, y, r * 0.1, c); };
const hand = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x - r * 0.5, y - r * 0.15, r, r * 1.05, r * 0.32); g.fill(); for (const [dx, h] of [[-0.38, 0.75], [-0.12, 0.92], [0.14, 0.88], [0.4, 0.7]]) { g.beginPath(); g.roundRect(x + (dx - 0.11) * r, y - h * r, r * 0.22, r * 1.1, r * 0.11); g.fill(); } path(g, c, r * 0.24, [x - r * 0.4, y + r * 0.45], [x - r * 0.8, y + r * 0.05]); };
const burst = (g, x, y, r) => { g.fillStyle = '#ff7a55'; g.beginPath(); for (let i = 0; i < 16; i++) { const a = i * TAU / 16, q = r * (i % 2 ? 0.45 : 0.95); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); disc(g, x, y, r * 0.26, '#ffe4d0'); };

/** Each draws itself in ink `c` into the square of half width r about (x, y). */
const MARKS = {
    lantern(g, x, y, r) { lantern(g, x, y, r, true); },
    // (One that goes out: dark, and struck through.)
    out(g, x, y, r) { lantern(g, x, y, r, false); path(g, '#17131b', r * 0.36, [x - r * 0.7, y - r * 0.7], [x + r * 0.7, y + r * 0.7]); path(g, '#ff7a66', r * 0.2, [x - r * 0.7, y - r * 0.7], [x + r * 0.7, y + r * 0.7]); },
    dark(g, x, y, r) { lantern(g, x, y, r, false); },
    shut(g, x, y, r) { lantern(g, x, y, r, true); for (const d of [-1, 1]) { g.fillStyle = '#8f4f2d'; g.fillRect(x + (d > 0 ? 0.08 : -0.72) * r, y - r * 0.28, r * 0.64, r * 0.88); for (const v of [-0.12, 0.12, 0.36]) path(g, DARK, r * 0.07, [x + (d > 0 ? 0.18 : -0.62) * r, y + v * r], [x + (d > 0 ? 0.62 : -0.18) * r, y + v * r]); } },
    heart(g, x, y, r) { g.fillStyle = '#ff8d7f'; g.beginPath(); g.moveTo(x, y + r * 0.7); g.bezierCurveTo(x - r * 1.3, y - r * 0.2, x - r * 0.6, y - r * 1.05, x, y - r * 0.35); g.bezierCurveTo(x + r * 0.6, y - r * 1.05, x + r * 1.3, y - r * 0.2, x, y + r * 0.7); g.fill(); },
    // (Hearts nothing can take before the next bell.)
    held(g, x, y, r) { MARKS.heart(g, x, y, r); arc(g, x, y - r * 0.02, r * 0.24, Math.PI, 0, DARK, r * 0.13); g.fillStyle = DARK; g.fillRect(x - r * 0.34, y - r * 0.02, r * 0.68, r * 0.46); },
    hits(g, x, y, r) { burst(g, x, y, r); },
    bell(g, x, y, r) { bell(g, x, y, r, '#e0a83c', '#a8761c'); }, bell_dark(g, x, y, r) { bell(g, x, y, r, '#2b2107', '#2b2107'); },
    hand(g, x, y, r, c) { hand(g, x, y, r, c); },
    foot(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.ellipse(x - r * 0.08, y + r * 0.18, r * 0.36, r * 0.68, 0.16, 0, TAU); g.fill(); for (const [a, b, q] of [[-0.42, -0.62, 0.17], [-0.1, -0.76, 0.15], [0.17, -0.7, 0.13], [0.4, -0.54, 0.11]]) disc(g, x + a * r, y + b * r, q * r, c); },
    to(g, x, y, r, c) { path(g, c, r * 0.24, [x - r * 0.75, y], [x + r * 0.7, y]); path(g, c, r * 0.24, [x + r * 0.2, y - r * 0.5], [x + r * 0.75, y], [x + r * 0.2, y + r * 0.5]); },
    no(g, x, y, r) { arc(g, x, y, r * 0.72, 0, TAU, '#ff7a66', r * 0.24); path(g, '#ff7a66', r * 0.24, [x - r * 0.48, y - r * 0.48], [x + r * 0.48, y + r * 0.48]); },
    ok(g, x, y, r) { path(g, '#8fe0a8', r * 0.3, [x - r * 0.65, y + r * 0.05], [x - r * 0.15, y + r * 0.55], [x + r * 0.7, y - r * 0.55]); },
    slow(g, x, y, r, c) { path(g, c, r * 0.2, [x - r * 0.55, y - r * 0.75], [x + r * 0.55, y - r * 0.75], [x - r * 0.45, y + r * 0.75], [x + r * 0.45, y + r * 0.75], [x - r * 0.55, y - r * 0.75]); },
    die(g, x, y, r, c) { g.strokeStyle = c; g.lineWidth = r * 0.16; g.beginPath(); g.roundRect(x - r * 0.72, y - r * 0.72, r * 1.44, r * 1.44, r * 0.28); g.stroke(); for (const [a, b] of [[-1, -1], [1, 1], [0, 0], [-1, 1], [1, -1]]) disc(g, x + a * r * 0.36, y + b * r * 0.36, r * 0.13, c); },
    pc(g, x, y, r, c) { g.strokeStyle = c; g.lineWidth = r * 0.17; g.beginPath(); g.roundRect(x - r * 0.85, y - r * 0.7, r * 1.7, r * 1.1, r * 0.16); g.stroke(); path(g, c, r * 0.17, [x, y + r * 0.4], [x, y + r * 0.72]); path(g, c, r * 0.17, [x - r * 0.45, y + r * 0.76], [x + r * 0.45, y + r * 0.76]); disc(g, x - r * 0.3, y - r * 0.16, r * 0.12, c); disc(g, x + r * 0.3, y - r * 0.16, r * 0.12, c); },
    hint(g, x, y, r) { disc(g, x, y - r * 0.2, r * 0.6, '#ffe28a'); g.fillStyle = '#b9b1c0'; g.beginPath(); g.roundRect(x - r * 0.28, y + r * 0.38, r * 0.56, r * 0.45, r * 0.1); g.fill(); path(g, '#a8761c', r * 0.12, [x - r * 0.2, y - r * 0.1], [x, y + r * 0.12], [x + r * 0.2, y - r * 0.1]); },
    best(g, x, y, r) { g.fillStyle = '#ffd166'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * TAU / 10, q = r * (i % 2 ? 0.4 : 0.92); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); },
    cup(g, x, y, r) { for (const d of [-1, 1]) arc(g, x + d * r * 0.5, y - r * 0.3, r * 0.32, 0, TAU, '#d9a93a', r * 0.18); g.fillStyle = '#ffd166'; g.beginPath(); g.moveTo(x - r * 0.58, y - r * 0.8); g.lineTo(x + r * 0.58, y - r * 0.8); g.quadraticCurveTo(x + r * 0.5, y + r * 0.2, x, y + r * 0.28); g.quadraticCurveTo(x - r * 0.5, y + r * 0.2, x - r * 0.58, y - r * 0.8); g.fill(); g.fillRect(x - r * 0.1, y + r * 0.2, r * 0.2, r * 0.4); g.fillRect(x - r * 0.45, y + r * 0.58, r * 0.9, r * 0.24); },
    eye(g, x, y, r, c) { g.strokeStyle = c; g.lineWidth = r * 0.18; g.beginPath(); g.moveTo(x - r * 0.9, y); g.quadraticCurveTo(x, y - r * 0.95, x + r * 0.9, y); g.quadraticCurveTo(x, y + r * 0.95, x - r * 0.9, y); g.stroke(); disc(g, x, y, r * 0.3, c); },
    // (A court: its gate.)
    court(g, x, y, r) { const c = '#d9573c'; path(g, c, r * 0.24, [x - r * 0.88, y - r * 0.62], [x + r * 0.88, y - r * 0.62]); path(g, c, r * 0.17, [x - r * 0.66, y - r * 0.2], [x + r * 0.66, y - r * 0.2]); for (const d of [-1, 1]) path(g, c, r * 0.22, [x + d * r * 0.5, y - r * 0.6], [x + d * r * 0.58, y + r * 0.8]); },
    wall(g, x, y, r) { for (let v = 0; v < 3; v++) for (let k = 0; k < 2; k++) { g.fillStyle = '#9a90a2'; g.fillRect(x + (-0.85 + k * 0.88 - (v % 2) * 0.0) * r, y + (-0.75 + v * 0.52) * r, r * (0.8 - (v % 2 ? 0.28 * (1 - 2 * k) : 0)), r * 0.42); } },
    // --- masks
    pike(g, x, y, r) { face(g, x - r * 0.12, y, r, '#c5352a'); path(g, '#e8513f', r * 0.24, [x - r * 0.08, y + r * 0.12], [x + r * 0.72, y - r * 0.12]); path(g, '#ffd166', r * 0.2, [x + r * 0.68, y - r * 0.11], [x + r * 0.86, y - r * 0.16]); },
    fan(g, x, y, r) { for (const d of [-1, 1]) disc(g, x + d * r * 0.44, y - r * 0.62, r * 0.3, '#4a3f58'); face(g, x, y + r * 0.06, r * 0.96, BONE, { line: '#b8322a', eye: '#ff8a3a' }); },
    sling(g, x, y, r) { disc(g, x, y, r * 0.8, '#1f7a5a', r * 0.84); for (const d of [-1, 1]) { disc(g, x + d * r * 0.38, y - r * 0.48, r * 0.23, BONE); disc(g, x + d * r * 0.38, y - r * 0.48, r * 0.1, DARK); } disc(g, x, y + r * 0.26, r * 0.48, '#c98a2a'); disc(g, x, y + r * 0.26, r * 0.36, DARK); disc(g, x, y + r * 0.26, r * 0.25, '#ff9a3a'); },
    ram(g, x, y, r) { face(g, x, y + r * 0.08, r * 0.84, '#8a5427'); for (const d of [-1, 1]) { arc(g, x + d * r * 0.62, y - r * 0.02, r * 0.34, d > 0 ? -2.8 : 0.35 - 3.2 + Math.PI * 0.0, d > 0 ? 2 : 1.14 + Math.PI * 0.62, '#cbb084', r * 0.24); } },
    ringer(g, x, y, r) { g.fillStyle = '#d8432e'; g.beginPath(); for (let i = 0; i < 16; i++) { const a = i * TAU / 16, q = r * (i % 2 ? 0.55 : 0.98); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); disc(g, x, y, r * 0.58, '#b98a2e'); for (const d of [-1, 1]) disc(g, x + d * r * 0.22, y - r * 0.08, r * 0.12, DARK); disc(g, x, y + r * 0.26, r * 0.2, DARK, r * 0.08); },
    drum(g, x, y, r) { g.fillStyle = '#8e2a20'; g.beginPath(); g.roundRect(x - r * 0.8, y - r * 0.4, r * 1.6, r * 1.1, r * 0.3); g.fill(); for (let i = -2; i <= 2; i++) disc(g, x + i * r * 0.32, y + r * 0.42, r * 0.07, '#ffd166'); disc(g, x, y - r * 0.38, r * 0.8, '#2b1a16', r * 0.4); disc(g, x, y - r * 0.4, r * 0.68, BONE, r * 0.31); arc(g, x, y - r * 0.4, r * 0.16, 0, 4.4, '#b8322a', r * 0.12); },
    twice(g, x, y, r) { for (const d of [-1, 1]) path(g, '#4a3f58', r * 0.2, [x + d * r * 0.2, y - r * 0.6], [x + d * r * 0.4, y - r * 0.95]); for (const d of [-1, 1]) { face(g, x + d * r * 0.34, y + r * 0.02, r * 0.8, d < 0 ? '#c5352a' : '#5d4fa8'); path(g, d < 0 ? '#e8513f' : '#7d6fd0', r * 0.16, [x + d * r * 0.4, y + r * 0.12], [x + d * r * 0.98, y - r * 0.08]); } },
    wheel(g, x, y, r) { for (let i = 0; i < 4; i++) { const a = i * TAU / 4; path(g, '#d8432e', r * 0.3, [x, y], [x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82]); } arc(g, x, y, r * 0.72, 0, TAU, '#c98a2a', r * 0.16); face(g, x, y, r * 0.66, BONE, { line: '#b8322a' }); },
    tide(g, x, y, r) { face(g, x, y - r * 0.14, r * 0.92, '#2c6f9e', { line: '#bfe6f5', eye: '#fff2b0' }); for (const v of [0.5, 0.8]) { g.strokeStyle = v > 0.6 ? '#4aa3d0' : '#bfe6f5'; g.lineWidth = r * 0.18; g.beginPath(); g.moveTo(x - r * 0.95, y + v * r); for (const d of [-0.95, -0.32, 0.31]) g.quadraticCurveTo(x + (d + 0.16) * r, y + (v - 0.3) * r, x + (d + 0.63) * r, y + v * r); g.stroke(); } },
    // (Any of them.)
    mask(g, x, y, r) { face(g, x, y, r, BONE, { line: '#8d8494', eye: '#ff8a3a' }); },
    // (One that falls: its two halves.)
    broken(g, x, y, r) { for (const d of [-1, 1]) { g.save(); g.translate(x + d * r * 0.17, y); g.rotate(d * 0.2); g.beginPath(); for (const [a, b] of [[0.05, -1], [-0.1, -0.4], [0.12, -0.05], [-0.1, 0.35], [0.05, 1], [d * 1, 1], [d * 1, -1]]) g.lineTo(a * r, b * r); g.closePath(); g.clip(); face(g, 0, 0, r, BONE, { line: '#ffd166', eye: '#17131b' }); g.restore(); } },
    run(g, x, y, r) { for (const d of [-0.42, 0, 0.42]) path(g, '#ffe08a', r * 0.14, [x - r * 0.95, y + d * r], [x - r * (d ? 0.5 : 0.62), y + d * r]); face(g, x + r * 0.28, y, r * 0.88, BONE, { line: '#ffd166' }); },
    // --- deeds
    n(g, x, y, r, c) { arrow(g, x, y, r, c, 0); }, e(g, x, y, r, c) { arrow(g, x, y, r, c, 1); }, s(g, x, y, r, c) { arrow(g, x, y, r, c, 2); }, w(g, x, y, r, c) { arrow(g, x, y, r, c, 3); },
    cw(g, x, y, r, c) { turned(g, x, y, r, c, 1, 4.1); }, ccw(g, x, y, r, c) { turned(g, x, y, r, c, -1, 4.1); },
    round(g, x, y, r, c) { for (const a of [0, Math.PI]) { g.save(); g.translate(x, y); g.rotate(a); turned(g, 0, -r * 0.12, r, c, 1, 2.1); g.restore(); } },
    swap(g, x, y, r, c) { swap(g, x, y, r, c); },
    call(g, x, y, r, c) { arrow(g, x, y - r * 0.18, r * 0.7, c, 2); path(g, c, r * 0.2, [x - r * 0.62, y + r * 0.72], [x + r * 0.62, y + r * 0.72]); },
    // --- who one is: what each does better than others
    shoulder(g, x, y, r, c) { arrow(g, x - r * 0.4, y, r * 0.66, c, 1); arrow(g, x + r * 0.42, y, r * 0.66, c, 1); },
    wrist(g, x, y, r, c) { turned(g, x, y - r * 0.18, r * 0.92, c, 1, 4.1); dots(g, x, y + r * 0.8, r * 1.3, c, 3); },
    heel(g, x, y, r, c) { swap(g, x, y - r * 0.2, r * 0.95, c); dots(g, x, y + r * 0.8, r * 1.3, c, 3); },
    caller(g, x, y, r, c) { arrow(g, x, y - r * 0.24, r * 0.74, c, 2); dots(g, x, y + r * 0.8, r * 1.3, c, 4); },
};
PEOPLE.forEach((c, k) => { MARKS['p' + k] = (g, x, y, r) => { fill(g, c, [x, y - r * 0.3], [x + r * 0.62, y + r * 0.85], [x - r * 0.62, y + r * 0.85]); disc(g, x, y - r * 0.28, r * 0.82, c, r * 0.3); fill(g, c, [x, y - r * 0.9], [x + r * 0.62, y - r * 0.32], [x - r * 0.62, y - r * 0.32]); arc(g, x, y - r * 0.3, r * 0.5, 0.3, Math.PI - 0.3, '#00000055', r * 0.1); }; });
/** The sign of each mask, by its kind; of each role; and what each role does, in few words. */
export const FACES = ['pike', 'fan', 'sling', 'ram', 'ringer', 'drum', 'twice', 'wheel', 'tide'].map((id) => `{${id}}`), ROLE = ['shoulder', 'wrist', 'heel', 'caller'].map((id) => `{${id}}`);
/** What a pattern of squares does not tell of a mask. */
export const TELLS = { [SLING]: 'the first thing in its way', [RAM]: 'runs on, and shoves', [DRUM]: 'masks beside it hit twice as hard' };
/** What they are to somebody who has the page read out. */
const READ = { out: 'goes out', dark: 'lanterns out', broken: 'falls', to: 'to', no: 'no', ok: 'done', pc: 'computer', hand: 'deeds', foot: 'steps', hits: 'struck', n: 'up', e: 'right', s: 'down', w: 'left', cw: 'turn right', ccw: 'turn left', round: 'turn round', bell_dark: 'bell', run: 'runs' };

/** One of them by itself. */
export const mark = (g, id, x, y, r, c = '#fff') => { g.save(); MARKS[id](g, x, y, r, c); g.restore(); };
/** Which squares a mask strikes, as a small court: the mask looks up, or to the right if it strikes far; `cell` is one square. */
export function pattern(g, kind, x, y, cell) {
    const X = 4, Y = kind === SLING || kind === RAM ? 6 : 3, on = kind === DRUM ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : strikes({ masks: [], lamps: [], players: [], boons: [] }, { kind, x: X, y: Y, face: 0 }).map(([a, b]) => [a - X, b - Y]), up = -Math.min(-1, ...on.map((o) => o[1])), down = Math.max(0, ...on.map((o) => o[1])), wide = Math.max(1, ...on.map((o) => Math.abs(o[0])));
    const lies = up + down > 1 && wide < 2 && !on.some((o) => o[0]), at = (a, b) => (lies ? [x + (down - b) * cell, y + (a + wide) * cell] : [x + (a + wide) * cell, y + (b + up) * cell]);
    for (let b = -up; b <= down; b++) for (let a = -wide; a <= wide; a++) { const hit = on.some((o) => o[0] === a && o[1] === b), [X_, Y_] = at(a, b); g.fillStyle = hit ? (kind === DRUM ? '#e0a83c' : '#e8513f') : '#ffffff14'; g.beginPath(); g.roundRect(X_ + 1, Y_ + 1, cell - 2, cell - 2, cell * 0.18); g.fill(); }
    { const [X_, Y_] = at(0, 0); mark(g, FACES[kind].slice(1, -1), X_ + cell / 2, Y_ + cell / 2, cell * 0.56); }
    const long = (up + down + 1) * cell, broad = (wide * 2 + 1) * cell;
    return lies ? { w: long, h: broad } : { w: broad, h: long };
}

const parts = (s) => String(s).split(/(\{\w+\})/).filter(Boolean), sign = (p) => (p[0] === '{' && MARKS[p.slice(1, -1)] ? p.slice(1, -1) : null);
export const signed = (s) => parts(s).some(sign);
/** How wide such a line is; the font is set already. */
export const measure = (g, s, px) => parts(s).reduce((a, p) => a + (sign(p) ? px * 1.35 : g.measureText(p).width), 0);
/** Writes a line with signs onto a canvas; the font is set already, and y is its middle. Returns how wide it is. */
export function line(g, s, x, y, px, { colour = '#fff', align = 'left', edge = '' } = {}) {
    const w = measure(g, s, px); let at = x - (align === 'right' ? w : align === 'center' ? w / 2 : 0);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const p of parts(s)) {
        const id = sign(p);
        if (id) { mark(g, id, at + px * 0.64, y - px * 0.04, px * 0.62, colour); at += px * 1.35; continue; }
        if (edge) { g.strokeStyle = edge; g.lineWidth = Math.max(3, px * 0.2); g.lineJoin = 'round'; g.strokeText(p, at, y); }
        g.fillStyle = colour; g.fillText(p, at, y); at += g.measureText(p).width;
    }
    return w;
}
/** Puts a line with signs into an element. It keeps what it said, and does nothing if that is the same. */
export function put(el, s, px = 0) {
    s = String(s);
    const style = getComputedStyle(el), key = `${s}|${style.color}`;
    if (el.dataset.said === s && (!signed(s) || el.dataset.inked === key)) return;
    el.dataset.said = s; el.dataset.inked = key;
    if (!signed(s)) { el.textContent = s; el.removeAttribute('aria-label'); return; }
    const size = (px || parseFloat(style.fontSize) || 17) * 1.35, k = globalThis.devicePixelRatio || 1;
    el.setAttribute('aria-label', s.replace(/\{(\w+)\}/g, (_, id) => ` ${READ[id] || id} `).trim());
    el.replaceChildren(...parts(s).map((p) => {
        const id = sign(p), e = document.createElement(id ? 'canvas' : 'span');
        if (!id) { e.textContent = p; return e; }
        e.className = 'sign'; e.width = Math.ceil(size * k); e.height = Math.ceil(size * k); e.style.width = e.style.height = `${size}px`;
        const g = e.getContext('2d'); g.scale(k, k); mark(g, id, size * 0.48, size / 2, size / 2.18, style.color || '#efe9dc');
        return e;
    }));
}
/** A small box of words beside whatever one points at that has `data-says`, or that `other(x, y)` knows of. */
export function explains(box, other = () => '') {
    let over = '', at = [-99, -99], card = null;
    const show = () => {
        const s = over || other(...at) || ''; if (box.dataset.said !== s) put(box, s);
        box.hidden = !s; if (!s) return;
        const w = box.offsetWidth, h = box.offsetHeight; box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, at[0] - w / 2))}px`; box.style.top = `${card ? card.getBoundingClientRect().bottom + 8 : at[1] - h - 18 < 8 ? at[1] + 26 : at[1] - h - 18}px`;
    };
    addEventListener('pointermove', (e) => { at = [e.clientX, e.clientY]; /* (Under a card, not on its picture.) */ card = e.target?.closest?.('.door') || null; over = e.target?.closest?.('[data-says]')?.dataset.says || ''; }, true);
    addEventListener('pointerdown', () => { over = ''; at = [-99, -99]; show(); }, true);
    return show;
}
