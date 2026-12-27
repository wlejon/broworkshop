// hall.js — the bank at night about the floor of Shatterbank: the foot of a wall with
// tall windows, dark marble, moonlight and the light of one lamp. It is painted once
// for each size of the window; what moves is drawn over it (view.js).
import { WIDE, DEEP } from "./floor.js";
import { DEEPNESS, THICK, TAU, dice } from "./shapes.js";

const BRASS = ['#6b4f22', '#c79a4a', '#f3d890'];
/** The windows, as shares of the way from the left to the right. */
const WINDOWS = [0.205, 0.345, 0.655, 0.795];

function pillar(g, x, y, w) {
    const s = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); for (const [at, c] of [[0, '#2b2a3c'], [0.3, '#5a5870'], [0.5, '#6d6a82'], [0.8, '#35334a'], [1, '#1f1d2c']]) s.addColorStop(at, c);
    g.fillStyle = s; g.fillRect(x - w / 2, 0, w, y);
    g.strokeStyle = '#17152244'; g.lineWidth = 2; for (let k = 1; k < 5; k++) { g.beginPath(); g.moveTo(x - w / 2 + w * k / 5, 0); g.lineTo(x - w / 2 + w * k / 5, y - w * 0.42); g.stroke(); }
    for (const [dy, wide, high] of [[-0.4, 1.14, 0.12], [-0.28, 1.3, 0.28]]) { g.fillStyle = s; g.beginPath(); g.roundRect(x - w * wide / 2, y + w * dy, w * wide, w * high, w * 0.05); g.fill(); g.fillStyle = '#ffffff1c'; g.fillRect(x - w * wide / 2, y + w * dy, w * wide, 2); }
}
function windowAt(g, x, y, w) {
    const s = g.createLinearGradient(0, 0, 0, y); s.addColorStop(0, '#5f7fb8'); s.addColorStop(1, '#a9bfe0');
    g.fillStyle = '#12101c'; g.fillRect(x - w / 2 - 7, 0, w + 14, y + 7); g.fillStyle = s; g.fillRect(x - w / 2, 0, w, y);
    // The town outside, dark, with a light or two.
    const r = dice(Math.round(x)); for (let k = 0; k < 6; k++) { const h = y * (0.25 + r() * 0.45), bx = x - w / 2 + w * k / 6; g.fillStyle = '#34466e'; g.fillRect(bx, y - h, w / 6 + 1, h); if (r() > 0.5) { g.fillStyle = '#ffd78a'; g.fillRect(bx + w * 0.05, y - h * 0.6, w * 0.035, w * 0.05); } }
    g.fillStyle = '#12101c'; for (const k of [1 / 3, 2 / 3]) g.fillRect(x - w / 2 + w * k - 2.5, 0, 5, y); g.fillRect(x - w / 2, y * 0.36, w, 5);
    g.fillStyle = '#6a6780'; g.fillRect(x - w / 2 - 14, y, w + 28, 9); g.fillStyle = '#9a97b2'; g.fillRect(x - w / 2 - 14, y, w + 28, 2);
}
/** What the moon throws through a window onto the ground: panes, leaning towards the middle. */
export function moonlight(g, { W, u, wall }, strong) {
    const w = u * 1.25, long = u * 3.4;
    for (const at of WINDOWS) {
        const x = W * at, lean = (W / 2 - x) * 0.34;
        for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) {
            const l = x - w / 2 + w * (a + 0.06) / 3, r = x - w / 2 + w * (a + 0.94) / 3, t0 = 0.08 + b * 0.47, t1 = t0 + 0.42, grow = 1 + 0.25 * t1, y = (t) => wall + long * t, over = (px, t) => x + (px - x) * (1 + 0.25 * t) + lean * t;
            const s = g.createLinearGradient(0, wall, 0, wall + long); s.addColorStop(0, `rgba(150,180,235,${0.3 * strong})`); s.addColorStop(1, `rgba(150,180,235,${0.05 * strong * grow})`);
            g.fillStyle = s; g.beginPath(); g.moveTo(over(l, t0), y(t0)); g.lineTo(over(r, t0), y(t0)); g.lineTo(over(r, t1), y(t1)); g.lineTo(over(l, t1), y(t1)); g.closePath(); g.fill();
        }
    }
}
/** The lines of a stone: faint, the same for the same stone. */
export function veins(g, seed, x, y, w, h, colour, wide = 1.2) {
    const r = dice(seed); g.strokeStyle = colour; g.lineWidth = wide; g.beginPath();
    // All run the same way, from the left above to the right below, as they do in one quarry.
    for (let k = 0; k < 3; k++) { const a = (k - 0.6 + r() * 0.9) * w * 0.5, lean = w * (0.34 + r() * 0.12), px = (t) => x + Math.max(0, Math.min(w, a + lean * t)); if (a < 0 || a + lean > w) continue; g.moveTo(px(0), y); g.quadraticCurveTo(px(0.45) + w * 0.04 * (r() - 0.5), y + h * 0.5, px(1), y + h); }
    g.stroke();
}

/** The hall for a window of W by H: a canvas of its own, `k` dots to a point. `ox`, `oy`: where the floor begins. */
export function createHall({ W, H, k, u, ox, oy }) {
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d'), d = u * DEEPNESS, wall = Math.max(40, oy - u * 0.62), right = ox + WIDE * u, low = oy + DEEP * d;
    canvas.width = W * k; canvas.height = H * k; g.setTransform(k, 0, 0, k, 0, 0);
    // The ground: dark stones that go on where those of the floor leave off.
    g.fillStyle = '#141a20'; g.fillRect(0, 0, W, H);
    for (let j = Math.floor((wall - oy) / d); oy + j * d < H; j++) for (let i = -Math.ceil(ox / u); ox + i * u < W; i++) {
        const x = ox + i * u, y = oy + j * d; g.fillStyle = (i + j) % 2 ? '#1c262c' : '#242f35'; g.fillRect(x + 1, y + 1, u - 2, d - 2); veins(g, (i + 40) * 97 + j * 31, x + 2, y + 2, u - 4, d - 4, '#7f9aa31f');
        g.fillStyle = '#ffffff0b'; g.fillRect(x + 1, y + 1, u - 2, 1.5);
    }
    // The wall: panels, pillars, windows, and a skirting of brass.
    const s = g.createLinearGradient(0, 0, 0, wall); s.addColorStop(0, '#1d1a29'); s.addColorStop(1, '#312c40'); g.fillStyle = s; g.fillRect(0, 0, W, wall);
    for (const at of WINDOWS) windowAt(g, W * at, wall * 0.66, u * 1.25);
    for (const at of [0.135, 0.275, 0.42, 0.58, 0.725, 0.865]) pillar(g, W * at, wall, u * 0.42);
    // In the middle the door of the vault, shut.
    { const x = W / 2, y = wall * 0.12, r = wall * 0.8; g.save(); g.beginPath(); g.rect(0, 0, W, wall); g.clip();
        for (const [f, c] of [[1.16, '#17141f'], [1.08, BRASS[0]], [1, '#4d5366'], [0.86, '#5f667b'], [0.6, '#474d60']]) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r * f, 0, TAU); g.fill(); }
        for (let i = 0; i < 24; i++) { const a = i * TAU / 24; g.fillStyle = BRASS[1]; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93, Math.max(2, r * 0.035), 0, TAU); g.fill(); }
        g.strokeStyle = BRASS[1]; g.lineWidth = r * 0.07; g.lineCap = 'round'; for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.26; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5); g.stroke(); }
        g.lineWidth = r * 0.05; g.beginPath(); g.arc(x, y, r * 0.42, 0, TAU); g.stroke(); g.fillStyle = BRASS[2]; g.beginPath(); g.arc(x, y, r * 0.11, 0, TAU); g.fill(); g.restore(); }
    g.fillStyle = '#0d0b14'; g.fillRect(0, wall - 9, W, 9); g.fillStyle = BRASS[1]; g.fillRect(0, wall - 10, W, 2);
    { const f = g.createLinearGradient(0, wall, 0, wall + u * 0.5); f.addColorStop(0, '#07060bb0'); f.addColorStop(1, '#07060b00'); g.fillStyle = f; g.fillRect(0, wall, W, u * 0.5); }
    moonlight(g, { W, u, wall }, 1);
    // The lamp that hangs over the floor lights the stones about it too.
    { const f = g.createRadialGradient(W / 2, H * 0.47, u * 2, W / 2, H * 0.47, u * 7.4); f.addColorStop(0, '#ffc27a55'); f.addColorStop(0.6, '#ffb06018'); f.addColorStop(1, '#ffb06000'); g.fillStyle = f; g.fillRect(0, wall, W, H - wall); }
    // The floor is one step up, with a border of brass, and throws a shadow.
    for (let i = 5; i > 0; i--) { g.fillStyle = '#05040a2c'; g.beginPath(); g.roundRect(ox - 10 - i * 5, oy - 8 - i * 3, right - ox + 20 + i * 10, low - oy + u * THICK + 16 + i * 8, 12); g.fill(); }
    g.fillStyle = BRASS[0]; g.fillRect(ox - 11, oy - 9, right - ox + 22, low - oy + u * THICK + 15); g.fillStyle = BRASS[1]; g.fillRect(ox - 11, oy - 9, right - ox + 22, low - oy + 13); g.fillStyle = BRASS[2]; g.fillRect(ox - 11, oy - 9, right - ox + 22, 2); g.fillStyle = '#1b1620'; g.fillRect(ox - 5, oy - 4, right - ox + 10, low - oy + 5);
    // It is night at the sides, where the page writes.
    for (const [a, b] of [[0, ox * 0.96], [W, right + (W - right) * 0.04]]) { const f = g.createLinearGradient(a, 0, b, 0); f.addColorStop(0, '#0c0a12e6'); f.addColorStop(0.55, '#0c0a12a8'); f.addColorStop(1, '#0c0a1200'); g.fillStyle = f; g.fillRect(Math.min(a, b), 0, Math.abs(b - a), H); }
    { const f = g.createLinearGradient(0, low + u * 0.6, 0, H); f.addColorStop(0, '#0c0a1200'); f.addColorStop(1, '#0c0a12c0'); g.fillStyle = f; g.fillRect(0, low + u * 0.6, W, H); }
    return { canvas, wall };
}
