// set.js — the place of "Gerald": a bus stop by the road out of a small town, on an evening that turns to rain. And
// what is carried there: a lemon tree in a pot, and an umbrella. In water colour and a hand's line.
//
// Lengths are the play's: the ground is at y = 0 and people are some 440 high.

import { chance, fill, handLine, ink } from '/lib/draw/line.js';
import { bloom, wash } from '/lib/film/animate/texture.js';
import { painted } from '/lib/film/animate/camera.js';
import { smooth } from '/lib/film/animate/motion.js';

export const INK = '#35262b';
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const oval = (x, y, rx, ry, n = 26) => Array.from({ length: n }, (_, i) => [x + rx * Math.cos(i / n * 2 * Math.PI), y + ry * Math.sin(i / n * 2 * Math.PI)]);

/** A shape in flat or painted colour with its line about it. */
function shape(ctx, points, colour, { seed = 1, width = 3.4, paint = null, line = true } = {}) {
    const mid = [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];
    fill(ctx, points, paint ? paint(colour, mid, seed) : colour, { seed, loose: 0.8 });
    if (line) handLine(ctx, points, { closed: true, width, color: INK, seed, wander: 1, heavy: 0.3 });
}

// ── Painted once ────────────────────────────────────────────────────────────

const sky = painted([-1500, -1150, 3000, 1500], (ctx) => {
    const g = ctx.createLinearGradient(0, -1000, 0, 0);
    for (const [at, c] of [[0, '#5f86a0'], [0.45, '#9db9bd'], [0.72, '#f0cfa2'], [1, '#eba57f']]) g.addColorStop(at, c);
    ctx.fillStyle = g;
    ctx.fillRect(-1500, -1150, 3000, 1500);
    for (let i = 0; i < 26; i++) bloom(ctx, -1450 + 2900 * chance(i, 1), -980 + 560 * chance(i, 2) ** 1.3, 120 + 190 * chance(i, 3), i % 3 ? '#e9e4da' : '#54768f', { seed: i, count: 6, strong: 0.2 });
    // Long clouds, each lit from under.
    for (let i = 0; i < 7; i++) { const x = -1300 + 2600 * chance(i, 5), y = -760 + 380 * chance(i, 6), l = 190 + 240 * chance(i, 7); wash(ctx, oval(x, y, l, 24 + 22 * chance(i, 8)), i % 2 ? '#7f98a8' : '#d99f8a', { seed: i, strong: 0.36, wet: 22, rim: 0.12 }); }
}, 0.7);

const hills = painted([-1600, -640, 3200, 760], (ctx) => {
    const ridge = (y, high, seed) => [[-1600, 120], ...Array.from({ length: 41 }, (_, i) => [-1600 + i * 80, y - high * (0.5 + 0.35 * Math.sin(i * 0.33 + seed) + 0.25 * Math.sin(i * 0.81 + seed * 2))]), [1600, 120]];
    wash(ctx, ridge(-250, 190, 1), '#8c9fb4', { seed: 2, strong: 0.7, wet: 10 });
    wash(ctx, ridge(-170, 130, 4), '#6c8894', { seed: 3, strong: 0.78, wet: 9 });
}, 0.7);

const LIT = [];
const town = painted([-1700, -640, 3400, 760], (ctx) => {
    for (let i = 0, x = -1650; x < 1650; i++) {
        const w = 90 + 110 * chance(i, 11), h = 120 + 170 * chance(i, 12), y = -70;
        // A gap behind the bench, to see the hills.
        if (Math.abs(x + w / 2 - 60) > 210) {
            wash(ctx, [[x, y], [x, y - h], [x + w / 2, y - h - 46 - 30 * chance(i, 13)], [x + w, y - h], [x + w, y]], ['#4f6a78', '#5d6f86', '#6e6477', '#4c5f70'][i % 4], { seed: i, strong: 0.86, wet: 6 });
            for (let v = y - h + 34; v < y - 40; v += 52) for (let u = x + 24; u < x + w - 26; u += 40) if (chance(i, u, v) > 0.45) { LIT.push([u, v]); wash(ctx, box(u, v, 17, 25), '#ffcf6b', { seed: u + v, strong: 0.92, wet: 2, coats: 2, rim: 0.2 }); }
        }
        x += w + 12 + 50 * chance(i, 14);
    }
    // Trees between, bare of line.
    for (let i = 0; i < 16; i++) { const x = -1600 + 210 * i + 80 * chance(i, 21); if (Math.abs(x - 60) < 230) continue; const r = 46 + 34 * chance(i, 22); ctx.fillStyle = '#3f4b4c'; ctx.fillRect(x - 5, -130, 10, 90); wash(ctx, oval(x, -150 - r * 0.4, r, r * 1.15), i % 3 ? '#557a68' : '#8a8a55', { seed: i + 40, strong: 0.75, wet: 11 }); }
    wash(ctx, [[-1700, -84], [1700, -84], [1700, 120], [-1700, 120]], '#6f8a6d', { seed: 60, strong: 0.95, wet: 10 });
}, 1);

const pavement = painted([-1900, -120, 3800, 640], (ctx) => {
    wash(ctx, box(-1950, -72, 3900, 260), '#c3b199', { seed: 5, strong: 1, wet: 5, coats: 3 });
    for (let i = -15; i < 16; i++) ink(ctx, [[i * 125 + 20, -66], [i * 125 * 1.5 + 20, 104]], { width: 2.4, color: '#8d7b6c', seed: i + 40, wander: 2 });
    ink(ctx, [[-1900, -70], [1900, -70]], { width: 3, color: '#7a6a60', seed: 3, wander: 2, taper: 0.02 });
    shape(ctx, box(-1950, 106, 3900, 26), '#a59483', { seed: 8, width: 3 });
    wash(ctx, box(-1950, 133, 3900, 400), '#59636e', { seed: 9, strong: 1, wet: 4, coats: 3 });
    for (let i = 0; i < 90; i++) ink(ctx, [[-1900 + 3800 * chance(i, 31), 150 + 300 * chance(i, 32)], [-1900 + 3800 * chance(i, 31) + 60, 151 + 300 * chance(i, 32)]], { width: 2, color: '#6f7a85', seed: i });
}, 1);

// Nothing here keeps the rain off: a post with its sign and the times, a street lamp, a bench.
const LAMP = [452, -628];
const stop = painted([-520, -760, 1140, 800], (ctx) => {
    shape(ctx, box(LAMP[0] + 40, -650, 13, 626), '#46606b', { seed: 27 });
    ink(ctx, [[LAMP[0] + 46, -640], [LAMP[0] + 34, -676], [LAMP[0] + 4, -672], [LAMP[0], -650]], { width: 9, color: '#46606b', seed: 28, taper: 0.02 });
    shape(ctx, [[LAMP[0] - 34, -622], [LAMP[0] - 16, -654], [LAMP[0] + 16, -654], [LAMP[0] + 34, -622]], '#46606b', { seed: 29 });
    shape(ctx, box(LAMP[0] - 20, -622, 40, 13), '#ffe3a0', { seed: 30, width: 2.6 });
    shape(ctx, box(-425, -590, 12, 566), '#46606b', { seed: 31 });
    shape(ctx, box(-454, -400, 70, 104), '#f6ead0', { seed: 32 });
    for (let i = 0; i < 6; i++) ink(ctx, [[-444, -382 + i * 14], [-444 + 30 + 20 * chance(i, 95), -382 + i * 14]], { width: 2.2, color: '#7a6a60', seed: i });
    shape(ctx, oval(-419, -622, 60, 60), '#f2c14e', { seed: 33, width: 4.4 });
    ctx.fillStyle = INK;
    ctx.font = '800 46px system-ui, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Bus', -419, -620);
    // The bench: two boards to lean on, a seat, its feet.
    for (const y of [-196, -154]) shape(ctx, box(-70, y, 372, 27), '#a9713f', { seed: 50 - y });
    for (const x of [-44, 262]) shape(ctx, box(x, -196, 14, 180), '#46606b', { seed: x + 90 });
    shape(ctx, [[-86, -92], [318, -92], [326, -66], [-94, -66]], '#bd8349', { seed: 71 });
    for (const x of [-66, 284]) shape(ctx, box(x, -66, 14, 62), '#46606b', { seed: x + 170 });
}, 2);

/** The layers behind the people, and the one before them, for drawLayers. `rain` 0 to 1 is how wet it is. */
export const behind = (t, rain) => [
    { depth: 0.08, draw: (ctx) => { sky(ctx); if (rain > 0) { ctx.globalAlpha = 0.5 * rain; ctx.fillStyle = '#4c6478'; ctx.fillRect(-1500, -1150, 3000, 1500); } } },
    { depth: 0.22, draw: hills },
    { depth: 0.5, draw: (ctx) => {
        town(ctx);
        // Each window burns as it likes, and more so against a dark sky.
        for (const [i, [x, y]] of LIT.entries()) if (i % 3 === 0) { ctx.globalAlpha = (0.1 + 0.25 * rain) * (0.75 + 0.25 * Math.sin(t * (0.7 + chance(i)) + i)); ctx.fillStyle = '#ffd98a'; ctx.fillRect(x - 5, y - 5, 27, 35); }
    } },
    { depth: 1, draw: (ctx) => {
        pavement(ctx);
        if (rain > 0) wet(ctx, t, rain);
        stop(ctx);
        // The lamp is seen to burn as it gets dark.
        ctx.globalAlpha = 0.3 + 0.7 * rain;
        for (const [r, k] of [[210, 0.34], [70, 0.6]]) bloom(ctx, LAMP[0], LAMP[1] + 16, r, '#ffdc8c', { seed: r, count: 3, strong: k });
        ctx.globalAlpha = 1;
    } },
];

// Light lying on wet stone, and rings where drops fall.
function wet(ctx, t, rain) {
    ctx.save();
    ctx.globalAlpha = 0.6 * rain;
    for (let i = 0; i < 9; i++) bloom(ctx, -900 + i * 225 + 60 * chance(i, 71), 20 + 70 * chance(i, 72), 90, i % 2 ? '#f3cf9a' : '#7f9bab', { seed: i + 80, count: 4, strong: 0.32 });
    ctx.strokeStyle = '#eef4f4';
    for (let i = 0; i < 70 * rain; i++) {
        const every = 0.5 + 0.5 * chance(i, 75), n = Math.floor(t / every + chance(i, 76)), u = (t / every + chance(i, 76)) % 1, y = -55 + 420 * chance(i, n, 78), r = (3 + 17 * u) * (1 + y / 500);
        ctx.globalAlpha = 0.5 * rain * (1 - u);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(-1000 + 2000 * chance(i, n, 77), y, r, r * 0.3, 0, 0, 7);
        ctx.stroke();
    }
    ctx.restore();
}

/** Rain over the whole picture, `w` by `h` px: near drops long and quick, far ones fine. */
export function rainOver(ctx, w, h, t, rain) {
    if (rain <= 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    const k = h / 1080;
    for (const [n, long, speed, wide, alpha, id] of [[190, 26, 1300, 1.4, 0.34, 1], [90, 52, 2000, 2.3, 0.36, 2], [26, 96, 2900, 3.6, 0.26, 3]]) {
        ctx.strokeStyle = `rgba(232,241,244,${alpha})`;
        ctx.lineWidth = wide * k;
        ctx.beginPath();
        for (let i = 0; i < n * rain; i++) {
            const all = 1080 + long * 2, d = chance(i, id, 1) * all + t * speed * (0.85 + 0.3 * chance(i, id, 2)), lap = Math.floor(d / all), y = d % all - long, x = chance(i, id, lap, 3) * 2050 - 40 - y * 0.09;
            ctx.moveTo(x * k, y * k);
            ctx.lineTo((x - long * 0.09) * k, (y + long) * k);
        }
        ctx.stroke();
    }
    ctx.restore();
}

// ── What is carried ─────────────────────────────────────────────────────────

const LEAVES = Array.from({ length: 30 }, (_, i) => { const a = i * 2.4, r = 58 * Math.sqrt((i + 0.6) / 30); return { x: Math.cos(a) * r, y: -170 + Math.sin(a) * r * 0.92, turn: a + 1.2 * (chance(i, 3) - 0.5), long: 20 + 9 * chance(i, 4), tone: i % 3 }; });
const LEMONS = [[-34, -150], [30, -172], [4, -128], [-10, -206], [44, -138]];

/** Gerald. His place is the foot of his pot. */
export function tree(ctx, thing, { t, seed, paint }) {
    const sway = (y) => 5 * Math.sin(t * 1.3) * Math.max(0, -y - 60) / 120 + thing.tilt * 60 * Math.max(0, -y - 60) / 120;
    ink(ctx, [[0, -58], [sway(-90) + 3, -90], [sway(-130) - 2, -130], [sway(-165), -165]], { width: 13, color: '#6d4b35', seed, taper: 0.05 });
    for (const l of LEAVES) {
        const x = l.x + sway(l.y), y = l.y, c = Math.cos(l.turn + 0.06 * Math.sin(t * 2 + l.x)), s = Math.sin(l.turn + 0.06 * Math.sin(t * 2 + l.x)), at = (u, v) => [x + u * c - v * s, y + u * s + v * c], n = l.long;
        shape(ctx, [at(-n, 0), at(-n * 0.5, -n * 0.42), at(n * 0.2, -n * 0.46), at(n, 0), at(n * 0.2, n * 0.46), at(-n * 0.5, n * 0.42)], ['#3f7d57', '#5a9a5c', '#2f6650'][l.tone], { seed: seed + l.tone, width: 2.2, paint });
    }
    for (const [i, [x, y]] of LEMONS.entries()) { const u = x + sway(y); shape(ctx, [...oval(u, y, 12, 14, 14)], '#ffd23f', { seed: seed + i, width: 2.6, paint }); ink(ctx, [[u - 5, y - 5], [u - 2, y - 8]], { width: 3, color: '#fff6d0', seed: i }); }
    shape(ctx, [[-32, -62], [32, -62], [24, 0], [-24, 0]], '#c8663f', { seed, paint });
    shape(ctx, box(-37, -70, 74, 16), '#d97a4e', { seed: seed + 2, paint });
}

/** The umbrella, from the hand that holds it: shut it is short and hangs by its handle, and it swings up and grows as it opens. */
export function umbrella(ctx, { open }, { seed, paint, t }) {
    const up = smooth(open * 2), o = open + 0.12 * Math.sin(Math.PI * open), wide = 14 + 186 * o, top = -84 - 112 * up, high = 100 - 30 * o, low = top + high;
    ctx.rotate(Math.PI * (1 - up));
    ctx.translate(-10 * (1 - up), -46 * (1 - up));
    ink(ctx, [[0, 34], [0, top - 14]], { width: 6, color: '#4a3a36', seed: 2, taper: 0.02 });
    ink(ctx, [[0, 32], [2, 46], [13, 50], [18, 40]], { width: 7, color: '#8a5636', seed: 3, taper: 0.1 });
    // Eight ribs' cloth, of which four are seen; its hem is drawn up between them.
    const rib = (k) => [wide * Math.sin(k * Math.PI / 4), low - 10 * o * Math.cos(k * Math.PI / 4) + 1.5 * Math.sin(t * 3 + k)], hem = [], dome = [];
    for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + i / 12 * Math.PI; dome.push([wide * Math.sin(a), low - high * Math.cos(a) ** (0.6 + 0.6 * (1 - o))]); }
    for (let k = 2; k > -2; k--) { const a = rib(k), b = rib(k - 1); hem.push([(a[0] * 3 + b[0]) / 4, (a[1] * 3 + b[1]) / 4 - 7 * o], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 10 * o], [(a[0] + 3 * b[0]) / 4, (a[1] + 3 * b[1]) / 4 - 7 * o]); if (k > -1) hem.push(b); }
    shape(ctx, [...dome, ...hem], '#4f8fa3', { seed, width: 3.8, paint });
    for (const k of [-1, 0, 1]) { const [x, y] = rib(k); ink(ctx, [[0, top], [x * 0.62, top + (y - top) * 0.36], [x, y]], { width: 2.4, color: INK, seed: seed + k }); }
}

/** The bus as it goes by before us, its middle at 0; it is some 1500 long. */
export function bus(ctx, t, seed) {
    shape(ctx, [[-760, -40], [-760, -560], [-735, -600], [700, -600], [758, -520], [766, -40]], '#d8a13a', { seed, width: 6 });
    shape(ctx, box(-760, -196, 1524, 40), '#f6ead0', { seed: 3, width: 4 });
    for (let i = 0; i < 8; i++) {
        const x = -712 + i * 178;
        shape(ctx, box(x, -520, 150, 220), '#ffe7a8', { seed: i, width: 5 });
        // A few who sit in it.
        if (chance(i, 91) > 0.45) { ctx.fillStyle = '#6a5148'; ctx.beginPath(); ctx.arc(x + 76, -372 + 3 * Math.sin(t * 17 + i), 34, 0, 7); ctx.fill(); ctx.fillRect(x + 32, -340, 88, 39); }
    }
    for (const x of [-500, 470]) { shape(ctx, oval(x, -36, 82, 82), '#2e2a30', { seed: 5, width: 6 }); const a = t * 19; shape(ctx, oval(x, -36, 36, 36), '#a9adb0', { seed: 6, width: 4 }); ink(ctx, [[x - 30 * Math.cos(a), -36 - 30 * Math.sin(a)], [x + 30 * Math.cos(a), -36 + 30 * Math.sin(a)]], { width: 5, color: INK, seed: 7 }); }
}
