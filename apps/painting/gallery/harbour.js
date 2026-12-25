// A harbour at dusk, in gouache on board: the light going down behind a hill, lamps lit, boats at rest.
import { createPlan, box } from '/lib/paint/plan.js';
import { blockIn, dabs, scumble, underpaint } from '/lib/paint/passage.js';
import { hullOf, paintBoat } from '/lib/paint/places.js';
import { within } from '/lib/paint/form.js';
import { chance } from '/lib/draw/line.js';
import { labOf, colorOf } from '/lib/paint/palette.js';

export const title = 'Harbour at dusk';
export const sheet = { width: 1200, height: 800, surface: 'board', palette: ['lemon', 'ochre', 'vermilion', 'rose', 'ultramarine', 'indigo', 'burntSienna', 'white'] };

const WATER = 430, GLOW = [820, 392];
const HILL = [[0, 330], [120, 300], [260, 312], [400, 272], [540, 300], [660, 352], [770, 384], [900, 398], [1060, 382], [1200, 352], [1200, WATER], [0, WATER]];
const QUAY = [[0, 404], [560, 418], [560, 446], [0, 470]];
// Houses along the quay: [left, wide, eaves, ridge, wall].
const HOUSES = [[-20, 104, 318, 282, '#8b7f8a'], [84, 74, 330, 300, '#a08478'], [158, 92, 306, 268, '#77748a'], [250, 66, 338, 310, '#9a8a86'], [316, 88, 322, 286, '#80717f'], [404, 62, 346, 320, '#8e8290'], [466, 70, 356, 332, '#6f6c84']];
const foot = (x) => 406 + (x + 20) * 0.022;
const LAMPS = [[70, 392], [236, 396], [392, 400], [540, 404]];
// A boat from its middle, water line, length and colours; `mast` how tall.
const BOATS = [
    { x: 700, y: 520, long: 190, hull: '#232c4a', rail: '#e2cab2', mast: 190, lean: 4 },
    { x: 936, y: 478, long: 120, hull: '#5a2630', rail: '#e0bfa8', mast: 128, lean: -3 },
    { x: 330, y: 610, long: 260, hull: '#1c2638', rail: '#e4d2bf', mast: 268, lean: -6 },
    { x: 1090, y: 452, long: 74, hull: '#33364f', rail: '#cdb5ac', mast: 78, lean: 2 },
];

/** The sky's colour at a height: blue above, warm at the hill, warmer near where the sun went. */
function sky(x, y) {
    const t = Math.min(1, Math.max(0, y / 400)), near = Math.max(0, 1 - Math.hypot((x - GLOW[0]) / 620, (y - GLOW[1]) / 330));
    const stops = [[0, '#3d4a7a'], [0.35, '#737aa4'], [0.6, '#b496a6'], [0.82, '#dba592'], [1, '#ecb888']], i = Math.min(stops.length - 2, stops.findIndex((s, k) => t <= stops[k + 1]?.[0])), a = labOf(stops[i][1]), b = labOf(stops[i + 1][1]), u = (t - stops[i][0]) / (stops[i + 1][0] - stops[i][0]), warm = labOf('#ffd28a');
    return a.map((v, e) => { const c = v + (b[e] - v) * u; return c + (warm[e] - c) * near * 0.75; });
}

export function plan() {
    const p = createPlan(sheet);
    p.horizon(WATER); p.guide(p.thirds());
    // Light gathers at the middle, over the water and in it, and goes out toward the top and the foot.
    p.shape('high sky', box(0, 0, 1200, 110), { color: '#4f5b88', edges: 'lost' });
    p.shape('sky', box(0, 110, 1200, 150), { color: '#9a8aa5', edges: 'lost' });
    p.shape('low sky', box(0, 260, 1200, WATER - 260), { color: '#e2ab92', edges: 'lost' });
    p.shape('bright water', box(0, WATER, 1200, 170), { color: '#c79a8c', edges: 'lost' });
    p.shape('near water', box(0, WATER + 170, 1200, 800 - WATER - 170), { color: '#525a86', edges: 'lost' });
    p.shape('hill', HILL, { color: '#565a7c', edges: 'soft' });
    p.shape('quay', QUAY, { color: '#3c364d' });
    HOUSES.forEach(([x, w, e, , c], i) => p.shape(`house ${i + 1}`, box(x, e, w, foot(x) - e), { color: c }));
    BOATS.forEach((b, i) => p.shape(`boat ${i + 1}`, hullOf(b), { color: b.hull }));
    return p;
}

export function paint(p) {
    const at = plan(), hue = (x, y, by = 0, rich = 1) => { const [L, a, b] = sky(x, y); return colorOf([L + by, a * rich, b * rich]); };
    underpaint(p, { rose: 0.22, ochre: 0.2 }, { water: 0.6 });
    at.sketch(p, { only: ['hill', 'quay', ...HOUSES.map((_, i) => `house ${i + 1}`), ...BOATS.map((_, i) => `boat ${i + 1}`)], paint: { indigo: 0.7 } });

    // The sky in broad bands, each mixed for its place and drawn into the last while that is workable.
    p.use({ medium: 'gouache', brush: 'flat', layer: 'sky', moves: 0.7, reach: 1500 });
    p.passage('sky', () => {
        for (let y = -6, r = 0; y < 440; y += 27, r++) for (let i = 0; i < 7; i++) {
            const x = -180 + i * 222 + (r % 2) * 80 + chance(r, i) * 40;
            p.brush([[x, y + chance(r, i, 2) * 12], [x + 145, y - 4 + chance(r, i, 3) * 14], [x + 290, y + chance(r, i, 4) * 10]], hue(Math.round((x + 140) / 220) * 220, y), { size: 48, manner: 'sweep' });
        }
    });
    // Long clouds, lit from under.
    p.passage('clouds', () => {
        for (const [x, y, l, s] of [[90, 118, 420, 30], [330, 176, 380, 24], [640, 96, 460, 34], [760, 210, 420, 22], [140, 236, 330, 20], [560, 268, 380, 16], [900, 294, 280, 13]]) {
            for (let k = 0; k < 5; k++) { const u = x + (chance(x, k) - 0.2) * l * 0.6, v = y + (chance(y, k) - 0.5) * s * 1.1; p.brush([[u, v], [u + l * 0.24, v - s * 0.3], [u + l * 0.5, v]], hue(x + l / 2, y, -0.07, 0.8), { size: s, manner: 'press and lift' }); }
            for (let k = 0; k < 3; k++) { const u = x + chance(x, k, 5) * l * 0.5; p.brush([[u, y + s * 0.6], [u + l * 0.2, y + s * 0.72], [u + l * 0.42, y + s * 0.55]], y > 190 ? '#f6c08e' : '#dda9a0', { size: s * 0.45, manner: 'drag lightly', press: 2 }); }
        }
    });

    // The far hill, bluer and paler as it goes toward the light.
    p.use({ medium: 'gouache', brush: 'flat', layer: 'land' });
    blockIn(p, HILL, ['#545a80', '#5c5f84', '#4d5378'], { size: 34, angle: 0.12, name: 'hill' });
    scumble(p, [[620, 340], [780, 386], [900, 400], [1060, 386], [1200, 356], [1200, 428], [620, 428]], '#a5859a', { size: 26, angle: 0.02, name: 'haze' });
    blockIn(p, QUAY, ['#36314a', '#433a50'], { size: 20, angle: 0.03, name: 'quay' });
    p.passage('houses', () => HOUSES.forEach(([x, w, eaves, ridge, c], i) => {
        const base = foot(x), [L, a, b] = labOf(c), right = x + w, roof = [[x - 5, eaves], [x + w * 0.22, ridge], [x + w * 0.78, ridge], [right + 5, eaves]];
        blockIn(p, box(x, eaves, w, base - eaves), [c, colorOf([L - 0.03, a, b]), colorOf([L + 0.025, a, b])], { size: 17, angle: 1.5, seed: i });
        // (The side toward the glow has some of it.)
        p.brush([[right - 6, eaves + 4], [right - 6, base - 3]], colorOf([L + 0.09, a + 0.03, b + 0.035]), { size: 11, manner: 'draw evenly' });
        blockIn(p, roof, i % 2 ? ['#3d2f47', '#48384c'] : ['#2f2c48', '#393450'], { size: 13, angle: 0.02, seed: 20 + i });
        p.brush([[x + w * 0.3, ridge + 2], [x + w * 0.3, ridge - 15]], '#4b4258', { size: 11, manner: 'draw evenly' });
        const cols = w > 80 ? 3 : 2, rows = base - eaves > 90 ? 2 : 1;
        for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
            const u = x + w * (k + 0.75) / (cols + 0.5), v = eaves + 24 + r * 38, lit = chance(i, r, k) > 0.52;
            p.brush([[u, v - 8], [u, v + 8]], lit ? '#ffcf74' : '#454560', { size: 11, manner: 'draw evenly', turn: 0, straight: true });
            if (lit) p.brush([[u - 1, v - 3], [u - 1, v + 3]], '#fff0bc', { size: 5, manner: 'draw evenly', turn: 0 });
        }
    }));

    // Water: the sky over again, darker, in level strokes that shorten as they go away.
    p.use({ medium: 'gouache', brush: 'flat', layer: 'water', moves: 0.6 });
    p.passage('water', () => {
        for (let y = WATER + 4, r = 0; y < 830; r++) {
            const near = (y - WATER) / 370, size = 9 + near * 34, l = 90 + near * 210;
            for (let x = -60 + chance(r, 7) * 60, i = 0; x < 1210; i++, x += l * 0.62) { const v = y + (chance(r, i) - 0.5) * size * 0.5, up = Math.max(96, 392 - near * 320); p.brush([[x, v], [x + l * 0.5, v + (chance(r, i, 2) - 0.5) * 5], [x + l, v]], hue(Math.round((x + l / 2) / 220) * 220, Math.round(up / 32) * 32, -0.09, 0.85), { size, manner: 'sweep' }); }
            y += size * 0.62;
        }
    });
    dabs(p, [[0, 446], [560, 446], [600, 470], [470, 600], [0, 640]], ['#3b3956', '#464262', '#57506e'], { size: 11, every: 22, long: 6, lie: 0, stray: 0.05, gather: 0.5, vary: 0.4, where: (x, y) => 1 - (y - 440) / 150, name: 'the quay in the water' });

    p.use({ medium: 'gouache', brush: 'flat', layer: 'boats' });
    p.passage('boats', () => [...BOATS].sort((a, b) => a.y - b.y).forEach((b, i) => paintBoat(p, b, i, { lit: i === 3 })));

    // Lamps, and each one's light let down into the water.
    p.use({ medium: 'gouache', brush: 'round', layer: 'lights' });
    p.passage('lamps', () => LAMPS.forEach(([x, y], i) => {
        p.brush([[x, y + 22], [x, y - 18]], '#3b364a', { size: 4, manner: 'draw evenly' });
        p.brush([[x, y - 22]], '#ffd98a', { size: 17, manner: 'dab', load: 0.5 });
        p.brush([[x, y - 22]], '#fff6d0', { size: 9, manner: 'dab' });
        for (let k = 0; k < 13; k++) { const v = 458 + k * 11 + chance(i, k) * 6, w = (9 + k * 0.9) * (0.6 + 0.7 * chance(i, k, 2)); p.brush([[x - w + chance(i, k, 3) * 7, v], [x + w, v + 1]], k < 5 ? '#ffcf80' : '#e9ac7c', { size: 6 - k * 0.15, manner: 'press and lift' }); }
    }));
    dabs(p, [[700, 436], [960, 436], [1010, 560], [900, 730], [740, 730], [660, 560]], ['#ffd394', '#f7bb8c', '#ffdfae'], { size: 7, every: 25, long: 5.5, lie: 0, stray: 0.05, gather: 0.8, vary: 0.5, clear: (x, y) => !BOATS.some((b) => within(hullOf(b), x, y)), where: (x, y) => 0.8 - (y - 436) / 480, name: 'the last light on the water' });
}
