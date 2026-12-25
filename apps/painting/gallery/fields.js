// Clouds over fields, in oil on canvas, thick where the light is: a big sky, its shadows going over the land.
import { camera, createPlan, box } from '/lib/paint/plan.js';
import { blockIn, dabs, glints, model, scumble, underpaint } from '/lib/paint/passage.js';
import { heap, paintClouds } from '/lib/paint/places.js';
import { form } from '/lib/paint/form.js';
import { chance, waver } from '/lib/draw/line.js';
import { labOf, colorOf } from '/lib/paint/palette.js';

export const title = 'Clouds over fields';
export const sheet = { width: 1280, height: 860, surface: 'canvas', palette: ['lemon', 'ochre', 'vermilion', 'burntSienna', 'cobalt', 'ultramarine', 'viridian', 'white'] };

const EYE = 612, LIGHT = [0.55, -0.72, 0.42];
// Clouds near are large and high, far ones small and close to the land.
const CLOUDS = [
    // (Built by hand: two towers of unlike height, a low shoulder, and a foot that steps up and thins out.)
    { name: 'great cloud', at: form([[768, 178, 84], [842, 118, 70], [716, 256, 72], [900, 206, 74], [812, 262, 92], [640, 314, 50], [592, 344, 28], [986, 268, 62], [1052, 246, 44], [1068, 306, 46], [1130, 322, 27], [[560, 362, 13], [700, 366, 30], [850, 356, 36], [960, 346, 26], [1190, 338, 9]]], { round: 14, step: 9 }), size: 38 },
    { name: 'left cloud', at: heap(196, 300, 470, 210, 8), size: 32 },
    { name: 'low cloud', at: heap(330, 478, 380, 104, 5), size: 20 },
    { name: 'far cloud', at: heap(1130, 512, 330, 74, 12), size: 15 },
    { name: 'farthest', at: heap(690, 548, 420, 48, 15, 9), size: 11 },
];
const land = camera({ horizon: EYE, center: 700, height: 9, focal: 640 });
/** A field between two distances and two ways across, on the page: the far edge first. */
const field = (z0, z1, a, b, slant = 0) => [land.at([a, 0, z1]), land.at([b, 0, z1]), land.at([b + slant, 0, z0]), land.at([a + slant, 0, z0])].map(([x, y]) => [Math.min(1340, Math.max(-60, x)), y + 3 * waver(x / 170, 2)]);
const FIELDS = [
    { at: field(260, 900, -900, -60), hue: ['#a4ae7c', '#9aa678'] }, { at: field(260, 900, -60, 420), hue: ['#c6bb84', '#bfb07a'] }, { at: field(260, 900, 420, 1200), hue: ['#8c9f74', '#94a67a'] },
    { at: field(110, 260, -420, -40), hue: ['#c9b566', '#d2bd6c'] }, { at: field(110, 260, -40, 130), hue: ['#7f9a56', '#88a25c'] }, { at: field(110, 260, 130, 460), hue: ['#b7ac62', '#a9a45c'] },
    { at: field(48, 110, -170, 10), hue: ['#6e8c46', '#78964c', '#648242'] }, { at: field(48, 110, 10, 190), hue: ['#d6b858', '#dcc166', '#c9a94e'] },
    { at: field(22, 48, -90, 80), hue: ['#7f9a48', '#8aa550', '#728c40'] },
];
// Hedges run along the fields' edges: [a point on the ground, another, how high] in metres.
const HEDGES = [[[-60, 260], [-60, 800], 4], [[420, 260], [420, 800], 4], [[-290, 260], [240, 260], 5], [[-40, 110], [-40, 260], 3.4], [[130, 110], [130, 260], 3.4], [[-125, 110], [102, 110], 4], [[10, 48], [10, 110], 2.4], [[-54, 48], [45, 48], 2.6]];
/** Places along one, as many as it needs to look whole: even across, or drawing together as it goes away. */
const along = ([[ax, az], [bx, bz]], tall) => {
    if (az === bz) { const n = Math.round(land.size(az) * Math.abs(bx - ax) / Math.max(7, land.size(az) * tall * 0.8)); return Array.from({ length: n + 1 }, (_, i) => [ax + (bx - ax) * i / n, az]); }
    // (Even steps on the page are even steps in one over the distance.)
    return Array.from({ length: 27 }, (_, i) => { const z = 1 / (1 / az + (1 / bz - 1 / az) * i / 26); return [ax + (bx - ax) * (z - az) / (bz - az), z]; });
};

export function plan() {
    const p = createPlan(sheet);
    p.horizon(EYE); p.guide(p.vanishing([700, EYE]).fan(10));
    p.shape('sky', box(0, 0, 1280, EYE), { color: '#8fb0cc' });
    for (const c of [...CLOUDS].reverse()) p.shape(c.name, c.at, { color: c.size > 25 ? '#dcdcdc' : '#d5d9de', edges: 'soft' });
    p.shape('land', box(0, EYE, 1280, 860 - EYE), { color: '#96a05e' });
    FIELDS.forEach((f, i) => p.shape(`field ${i + 1}`, f.at, { color: f.hue[0], edges: 'soft' }));
    return p;
}

export function paint(p) {
    const at = plan();
    underpaint(p, { burntSienna: 0.16, ochre: 0.18 }, { water: 0.6 });
    at.sketch(p, { only: ['great cloud', 'left cloud', 'low cloud', 'land', 'field 7', 'field 8', 'field 9'], paint: { ultramarine: 0.7, burntSienna: 0.5 }, press: 0.6, twice: false });

    // Blue, deep overhead and greener and paler as it comes down: covered first in long strokes that lap,
    // then worked over in shorter ones that go all ways. The warm ground shows only low down, here and there.
    p.use({ medium: 'oil', brush: 'flat', layer: 'sky', thick: 0.5, gloss: 0.3 });
    const blues = [[0, '#3f70ab'], [0.35, '#6f9cc6'], [0.65, '#a9c6d4'], [0.85, '#d0dbd6'], [1, '#e6e2cf']];
    const air = (y, by = 0) => { const t = Math.round(Math.min(1, Math.max(0, y / EYE)) * 16) / 16, i = Math.min(blues.length - 2, Math.max(0, blues.findIndex(([v], k) => k && t <= v) - 1)), [t0, c0] = blues[i], [t1, c1] = blues[i + 1], a = labOf(c0), b = labOf(c1), u = (t - t0) / (t1 - t0); return colorOf(a.map((v, e) => v + (b[e] - v) * u + (e ? 0 : by))); };
    p.passage('sky', () => {
        for (let y = -8, r = 0; y < EYE + 6; r++, y += 25) for (let x = -120 + chance(r, 1) * 110, i = 0; x < 1290; i++) {
            const l = 190 + 170 * chance(r, i, 2), low = y / EYE > 0.72;
            if (!low || chance(r, i, 3) > 0.1) p.brush([[x, y + 8 * (chance(r, i, 4) - 0.5)], [x + l * 0.5, y + 14 * (chance(r, i, 5) - 0.5)], [x + l, y + 8 * (chance(r, i, 6) - 0.5)]], air(y), { size: 46, manner: 'draw evenly' });
            x += l * 0.72;
        }
        for (let i = 0; i < 330; i++) {
            const x = chance(i, 11) * 1340 - 30, y = chance(i, 12) * (EYE - 30), a = (chance(i, 13) - 0.5) * 2.2, l = 50 + 100 * chance(i, 14) ** 2, c = Math.cos(a) * l, s = Math.sin(a) * l * 0.7;
            p.brush([[x, y], [x + c * 0.5 - s * 0.12, y + s * 0.5 + c * 0.12], [x + c, y + s]], air(y + s * 0.5, (Math.floor(chance(i, 15) * 3) - 1) * 0.022), { size: 24 + 22 * chance(i, 16), manner: 'stroke', load: 0.75 });
        }
    });

    // Clouds from the far ones forward: warm white where the sun is on them, violet grey under, soft at the foot.
    p.use({ medium: 'oil', brush: 'filbert', layer: 'clouds', thick: 1, gloss: 0.5 });
    paintClouds(p, CLOUDS, { light: LIGHT });
    // Thick light along their tops, a knife's edge of it.
    p.use({ medium: 'impasto', brush: 'filbert', layer: 'lights' });
    p.passage('sunlit tops', () => {
        // Few, in one or two places on each, and round the heap with it.
        for (const [i, c] of CLOUDS.slice(0, 3).entries()) glints(p, c.at, ['#fffaeb', '#fdf0d2'], { light: LIGHT, n: [9, 6, 4][i], size: c.size * 0.5, length: 6, least: 0.74, load: 0.65, brush: 'bristle', seed: c.size, name: `light on the ${c.name}` });
    });
    p.use({ medium: 'oil', brush: 'flat', layer: 'lights' });
    scumble(p, [[0, 548], [1280, 548], [1280, 610], [0, 610]], '#e9e2cf', { size: 30, angle: 0.01, name: 'haze over the land' });

    // The land, far to near: strokes level far off, and with the furrows close to.
    p.use({ medium: 'oil', brush: 'flat', layer: 'land', thick: 0.6 });
    blockIn(p, [[-20, EYE - 2], [180, EYE - 16], [420, EYE - 7], [660, EYE - 20], [900, EYE - 8], [1120, EYE - 18], [1300, EYE - 6], [1300, EYE + 12], [-20, EYE + 12]], ['#8ea2b0', '#9aabb2'], { size: 13, angle: 0.02, name: 'far hills' });
    FIELDS.forEach((f, i) => blockIn(p, f.at, f.hue, { size: [9, 9, 9, 15, 15, 15, 28, 28, 44][i], angle: i < 6 ? 0.03 : i === 7 ? 0.35 : 0.1, bleed: i > 5 ? 6 : 2, seed: 30 + i, name: `field ${i + 1}` }));
    // Furrows in the gold field, all to the one point.
    p.passage('furrows', () => { for (let a = 18; a < 190; a += 9) { const [x0, y0] = land.at([a, 0, 106]), [x1, y1] = land.at([a, 0, 50]); if (x0 < 1290) p.brush([[x0, y0], [x1, y1]], a % 2 ? '#b8963f' : '#eacf7c', { brush: 'round', size: 5, manner: 'drag lightly', press: 2 }); } });

    // The clouds' own shadows on it, and the sun between.
    p.passage('cloud shadows', () => {
        const over = [form([[[250, 690, 20], [420, 684, 30], [640, 700, 18]]], { round: 10 }), form([[[880, 652, 9], [1060, 648, 12], [1230, 654, 8]]], { round: 8 }), form([[[-20, 800, 40], [180, 806, 46], [420, 830, 26]]], { round: 12 })];
        over.forEach((o, i) => blockIn(p, o, ['#58703f', '#617846', '#6a7648'], { size: [22, 9, 40][i], angle: 0.04, edge: false, loose: 0.6, seed: 60 + i, load: 0.8, name: 'shadow' }));
    });
    p.use({ medium: 'oil', brush: 'filbert', layer: 'hedges' });
    p.passage('hedges', () => HEDGES.forEach(([from, to, tall], k) => {
        for (const [i, [across, z]] of along([from, to], tall).entries()) {
            const [x, y] = land.at([across, 0, z]), h = Math.max(2.4, land.size(z) * tall) * (0.7 + 0.6 * chance(k, i));
            if (x < -20 || x > 1300 || chance(k, i, 5) < 0.08) continue;
            const dim = Math.min(1, from[1] / 300), dark = colorOf(labOf('#33482e').map((v, e) => v + (labOf('#7f8f88')[e] - v) * dim * 0.75));
            p.brush([[x - h * 0.2, y], [x, y - h * 0.8], [x + h * 0.25, y - h * 0.4]], dark, { size: Math.max(3, h * 0.9), manner: 'dab' });
            if (h > 7 && chance(k, i, 6) > 0.6) p.brush([[x - h * 0.1, y - h * 0.8], [x + h * 0.14, y - h * 0.88], [x + h * 0.36, y - h * 0.58]], '#7f8f4a', { brush: 'round', size: h * 0.2, manner: 'press and lift', load: 0.6 });
        }
    }));
    // Trees standing out of them, light on the right.
    p.passage('trees', () => {
        for (const [x, z, tall, s] of [[-52, 49, 11, 3], [-34, 49, 8.5, 6], [58, 112, 15, 9], [90, 112, 17, 4], [-190, 262, 22, 2], [160, 262, 20, 8], [186, 262, 26, 5]]) {
            const [u, v] = land.at([x, 0, z]), h = land.size(z) * tall, crown = form([[u, v - h * 0.62, h * 0.3], [u - h * 0.2, v - h * 0.45, h * 0.2], [u + h * 0.2, v - h * 0.48, h * 0.22], [u + h * 0.04, v - h * 0.8, h * 0.18]], { round: h * 0.12, step: Math.max(2, h / 18) });
            if (crown.length < 8) continue;
            p.brush([[u, v + 1], [u + 1, v - h * 0.5]], '#4a3a2a', { brush: 'round', size: Math.max(2, h * 0.07), manner: 'draw evenly' });
            model(p, crown, z > 200 ? ['#5e7060', '#7f8c6c', '#a3a878'] : ['#263a24', '#46602f', '#6f843c', '#a5ab54'], { size: Math.max(3.5, h * 0.12), light: LIGHT, cover: 2.2, length: 1.4, along: (a, b) => chance(a, b, s) * 3.1, seed: s, edge: false, name: 'tree' });
            p.brush([[u - h * 0.1, v + 2], [u - h * 0.45, v + 3 + h * 0.03], [u - h * 0.8, v + 2 + h * 0.04]], '#4f653a', { size: Math.max(3, h * 0.09), manner: 'press and lift' });
        }
    });

    // Close to: long grass flicked up, and a few flowers in it.
    p.use({ medium: 'oil', brush: 'rigger', layer: 'near' });
    p.passage('grasses', () => {
        for (let i = 0; i < 210; i++) { const x = chance(i, 1) * 1300 - 10, y = 790 + chance(i, 2) * 84, l = 26 + chance(i, 3) * 46, b = (0.2 + 0.4 * waver(x / 160, 3) + (chance(i, 4) - 0.5) * 0.5) * l; p.brush([[x, y], [x + b * 0.35, y - l * 0.6], [x + b, y - l]], ['#4c6430', '#8ca04a', '#b9b25c', '#d6c574'][Math.floor(chance(i, 5) * 4)], { size: 4 + chance(i, 6) * 3, manner: 'flick', press: 1.2 }); }
    });
    dabs(p, box(0, 766, 1280, 90), ['#f6efdc', '#e8cf5c', '#cf5a3c'], { brush: 'round', size: 7.5, every: 40, long: 0.4, gather: 1, vary: 0.7, manner: 'dab', name: 'flowers' });
}
