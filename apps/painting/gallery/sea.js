// A still sea at night, in ink and wash: no white is laid for the moon or its road over the water. They are
// the paper, kept with masking fluid from before the first wash, and everything else is made darker than they are.
import { box, createPlan } from '/lib/paint/plan.js';
import { glints, rim, spatter } from '/lib/paint/passage.js';
import { broken, disc, form, rounded, within } from '/lib/paint/form.js';
import { chance, waver } from '/lib/draw/line.js';

export const title = 'Still sea at night';
export const sheet = { width: 1280, height: 860, surface: 'paper', tooth: 0.9, palette: ['ochre', 'vermilion', 'ultramarine', 'indigo', 'sepia', 'black', 'white'] };

const SEA = 452, MOON = [838, 196], R = 31;
const HEAD = [[-20, 402], [60, 384], [150, 380], [236, 392], [330, 414], [420, 430], [510, 444], [560, SEA + 1], [-20, SEA + 1]];
const ROCKS = [
    form([[[1010, 806, 34], [1110, 772, 52], [1230, 742, 70], [1330, 760, 80]], [[1090, 846, 60], [1300, 850, 90]]], { round: 26, step: 8 }),
    form([[[850, 826, 13], [902, 816, 20], [950, 828, 12]]], { round: 12, step: 6 }),
];
// A boat lying at anchor, side on.
const BOAT = { x: 420, y: 612, l: 176 };
const HULL = [[-0.5, -0.2], [-0.3, -0.155], [0, -0.135], [0.3, -0.165], [0.55, -0.26], [0.5, -0.09], [0.42, 0], [-0.42, 0], [-0.49, -0.08]].map(([u, v]) => [BOAT.x + u * BOAT.l, BOAT.y + v * BOAT.l]);
const near = (y) => (y - SEA) / (860 - SEA);
/** How much of the moon's light is at a place in the sky, and on the water, 0 to 1. */
const halo = (x, y) => Math.exp(-((Math.hypot(x - MOON[0], y - MOON[1]) / 210) ** 1.3));
const road = (x, y) => Math.exp(-(((x - MOON[0]) / (70 + 190 * near(y))) ** 2)) * (1 - 0.35 * near(y));
/** Its light on the water, each a dash [x, y, half length, half height]: close and small far off, open and long near to. */
function glitter() {
    const out = [];
    for (let i = 0; i < 230; i++) {
        const t = chance(i, 1) ** 1.7, y = SEA + 5 + t * 384, wide = 15 + 150 * t, u = chance(i, 2) + chance(i, 3) - 1;
        // (Bands with less in them, where a breath of wind is.)
        if (chance(i, 4) < 0.25 + 0.4 * waver(y / 23, 9)) continue;
        const x = MOON[0] + u * wide + 9 * waver(y / 40, 2), l = (5 + 34 * t) * (0.4 + 0.9 * chance(i, 5)) * (1 - 0.5 * Math.abs(u));
        // (None where a rock stands, or it shows through.)
        if (ROCKS.some((r) => [-1, -0.5, 0, 0.5, 1].some((k) => within(r, x + k * (l + 5), y) || within(r, x + k * l, y + 6) || within(r, x + k * l, y - 6)))) continue;
        out.push([x, y, l, 1.3 + 2.9 * t * (0.5 + chance(i, 6))]);
    }
    return out;
}

export function plan() {
    const p = createPlan(sheet);
    p.horizon(SEA); p.guide(p.thirds());
    p.shape('sky', box(0, 0, 1280, SEA), { color: '#4b5363' });
    p.shape('light in the sky', disc(MOON[0], MOON[1], 170), { color: '#8b919c', edges: 'lost' });
    p.shape('moon', disc(MOON[0], MOON[1], R), { color: '#f2ede0' });
    p.shape('sea', box(0, SEA, 1280, 860 - SEA), { color: '#3f4757' });
    p.shape('the road', [[806, SEA], [870, SEA], [960, 860], [712, 860]], { color: '#a3a7ad', edges: 'lost' });
    p.shape('headland', HEAD, { color: '#262a33' });
    p.shape('boat', HULL, { color: '#17181d' });
    p.shape('rocks', ROCKS[0], { color: '#1b1c21' });
    return p;
}

export function paint(p) {
    const ink = { indigo: 0.7, black: 0.35 }, warm = { sepia: 0.7, black: 0.5 };
    plan().sketch(p, { only: ['headland', 'boat', 'rocks'], paint: { graphite: 0.6 }, press: 0.4, twice: false });

    p.passage('kept white', () => {
        const o = { layer: 'masks', soft: 1 };
        p.mask(disc(MOON[0], MOON[1], R, { points: 40 }), { ...o, ragged: 0.5 });
        for (const [x, y, l, r] of glitter()) p.mask([[x - l, y + 0.6 * chance(x, y), r * 0.35], [x - l * 0.2, y, r], [x + l, y + 0.5, r * 0.3]], { ...o, area: false, ragged: 0.5 });
        for (let i = 0; i < 44; i++) { const x = 1280 * chance(i, 31), y = 380 * chance(i, 32) ** 1.4; if (Math.hypot(x - MOON[0], y - MOON[1]) > 170) p.mask([[x, y, 1 + 1.5 * chance(i, 33) ** 4], [x + 0.5, y, 1]], { ...o, area: false, ragged: 0 }); }
    });

    // The sky in three goings over, each run wet and let dry: a night is not got at one try.
    const sky = [[-20, -20], [1300, -20], [1300, SEA], [-20, SEA]], sea = [[-20, SEA], [1300, SEA], [1300, 880], [-20, 880]];
    p.passage('sky', () => {
        const o = { layer: 'sky', soft: 3, ragged: 1 };
        p.area(sky, { ochre: 0.07, sepia: 0.03 }, { ...o, water: 0.7, uneven: 0.3 });
        p.flow(30); p.dry();
        p.area(sky, { indigo: 0.34, sepia: 0.05 }, { ...o, water: 0.85, uneven: 0.4, tone: (x, y) => 1 - 0.82 * halo(x, y) });
        p.flow(50);
        // Long thin cloud let into the wet, and light taken out along the upper side of it.
        for (const [x, y, l, r] of [[250, 250, 420, 26], [560, 300, 380, 17], [1010, 268, 330, 20], [760, 236, 250, 11], [1080, 120, 300, 24], [120, 120, 320, 30]]) p.stroke([[x - l / 2, y + 5, r * 0.3], [x - l * 0.1, y, r], [x + l * 0.2, y + 3, r * 0.8], [x + l / 2, y - 5, r * 0.25]], { indigo: 0.3, black: 0.1 }, { layer: 'sky', water: 0.3, soft: 18, wetOnly: true });
        p.flow(70);
        for (const [x, y, l] of [[770, 222, 170], [980, 246, 190], [600, 282, 170]]) p.lift([[x - l / 2, y, 2], [x, y - 3, 6], [x + l / 2, y - 1, 2]], 0.6, { area: false, soft: 7, layer: 'sky' });
        p.flow(30); p.dry();
        p.area(sky, { indigo: 0.3, black: 0.12 }, { ...o, water: 0.8, uneven: 0.4, tone: (x, y) => Math.max(0, (1 - y / 420) * 0.9 + 0.25 * Math.abs(x - MOON[0]) / 800) * (1 - halo(x, y)) });
        p.flow(70); p.dry();
    });

    // The water has the sky's own washes over again, and is darkest at our feet.
    p.passage('sea', () => {
        const o = { layer: 'sea', soft: 1.5, ragged: 0.6 };
        p.area(sea, { ochre: 0.06, sepia: 0.03 }, { ...o, water: 0.6, uneven: 0.3 });
        p.dry();
        p.area(sea, { indigo: 0.42, sepia: 0.06 }, { ...o, water: 0.8, uneven: 0.35, tone: (x, y) => 1 - 0.72 * road(x, y) });
        p.flow(40); p.dry();
        p.area(sea, { indigo: 0.36, black: 0.16 }, { ...o, water: 0.7, uneven: 0.35, tone: (x, y) => (0.12 + 0.88 * near(y)) * (1 - 0.8 * road(x, y)) });
        p.flow(40); p.dry();
        // Hardly a swell: level strokes, long and few, wider and further apart as they come near.
        for (let i = 0; i < 58; i++) {
            const t = chance(i, 41) ** 1.5, y = SEA + 9 + t * 380, x = 1340 * chance(i, 42) - 30, l = (46 + 210 * t) * (0.5 + chance(i, 43)), r = 0.9 + 4.4 * t;
            p.stroke([[x - l / 2, y + 1.5, r * 0.3], [x - l * 0.1, y, r], [x + l / 2, y + 1, r * 0.3]], { indigo: 0.24, black: 0.08 }, { ...o, water: 0.3, soft: 2 });
        }
        p.dry();
    });

    // The headland, soft at its foot where the damp stands on the water, and its double under it.
    p.passage('headland', () => {
        const o = { layer: 'land', ragged: 1.5, soft: 1.5 };
        p.area(HEAD.map(([x, y]) => [x, y > SEA ? SEA + 2 : 2 * SEA - y + 4]), { indigo: 0.32, black: 0.16 }, { ...o, water: 0.5, soft: 8, ragged: 5 });
        p.dry();
        p.area(HEAD, ink, { ...o, water: 0.55, to: { indigo: 0.5, black: 0.2 }, from: [0, 0], till: [520, 0] });
        p.flow(24);
        p.stroke([[-10, SEA - 4, 5], [260, SEA - 4, 5], [520, SEA - 2, 3]], {}, { ...o, water: 0.35, soft: 6 });
        p.flow(20); p.dry();
        for (const [x, y] of [[92, 384], [112, 382], [176, 384]]) p.area([[x - 9, y + 5], [x - 9, y - 9], [x, y - 17], [x + 9, y - 9], [x + 9, y + 5]], ink, { ...o, water: 0.3, ragged: 0.5, soft: 1 });
        p.stroke([[226, 396, 6], [227, 340, 4.4]], ink, { ...o, water: 0.3, ragged: 0.4 });
        p.stroke([[221, 337, 3], [233, 337, 3]], ink, { ...o, water: 0.25, ragged: 0.3 });
        p.dry();
    });

    // The boat and the rocks, ink nearly from the bottle.
    p.passage('boat', () => {
        const { x, y, l } = BOAT, o = { layer: 'boat', ragged: 0.6, soft: 1.2 };
        // Under it first: whole close to, and in pieces further down.
        for (let k = 0; k < 13; k++) { const v = y + 3 + k * 6.5, w = l * (0.45 - k * 0.022) * (0.75 + 0.35 * chance(k, 51)), u = x + 5 * waver(k, 4); p.stroke([[u - w, v, 1.4], [u, v + 1, 4 - k * 0.12], [u + w, v, 1.2]], { indigo: 0.6, black: 0.5 - k * 0.02 }, { ...o, water: 0.3, soft: 2.5 }); }
        for (let k = 0; k < 11; k++) { const v = y + 96 + k * 11, u = x - 10 + 6 * waver(k * 1.7, 6); p.stroke([[u - 6, v, 1], [u + 5, v + 1, 1.7]], { indigo: 0.5, black: 0.3 }, { ...o, water: 0.25 }); }
        p.dry();
        p.area(HULL, { black: 1, sepia: 0.4 }, { ...o, water: 0.5 });
        p.area([[-0.26, -0.15], [-0.22, -0.3], [0.03, -0.3], [0.08, -0.14]].map(([u, v]) => [x + u * l, y + v * l]), { black: 0.9, sepia: 0.4 }, { ...o, water: 0.4 });
        p.stroke([[x + 0.13 * l, y - 0.14 * l, 3], [x + 0.12 * l, y - 1.02 * l, 1.8]], { black: 1 }, { ...o, water: 0.25 });
        p.stroke([[x + 0.12 * l, y - 0.98 * l, 0.8], [x + 0.34 * l, y - 0.6 * l, 0.8], [x + 0.54 * l, y - 0.26 * l, 0.8]], { black: 0.8 }, { ...o, water: 0.2 });
        p.stroke([[x + 0.12 * l, y - 0.98 * l, 0.8], [x - 0.2 * l, y - 0.55 * l, 0.8], [x - 0.48 * l, y - 0.2 * l, 0.8]], { black: 0.8 }, { ...o, water: 0.2 });
        p.stroke([[x + 0.12 * l, y - 0.4 * l, 2.6], [x - 0.36 * l, y - 0.42 * l, 1.8]], { black: 1 }, { ...o, water: 0.25 });
        // The line it lies to, slack.
        p.stroke([[x + 0.55 * l, y - 0.25 * l, 0.8], [x + 0.68 * l, y - 0.1 * l, 0.7], [x + 0.74 * l, y + 0.03 * l, 0.7]], { black: 0.8 }, { ...o, water: 0.2 });
        p.dry();
    });
    p.passage('rocks', () => {
        const o = { layer: 'rocks', ragged: 3, soft: 1.5 };
        for (const r of ROCKS) p.area(r, { sepia: 0.24, indigo: 0.32, black: 0.12 }, { ...o, water: 0.6, uneven: 0.8 });
        p.flow(40); p.dry();
        // Then its planes: what turns from the moon goes darker, in two steps with broken edges, and the tops are left.
        for (const [k, r] of ROCKS.entries()) {
            const face = rounded(r), lit = (x, y) => { const n = face(x, y) ?? [0, 0, 1]; return -0.62 * n[0] - 0.72 * n[1] + 0.3 * n[2] + 0.16 * waver(x / 38 - y / 21, 12 + k) + 0.1 * waver(x / 15 + y / 19, 5); };
            for (const [least, paint] of [[0.62, { sepia: 0.3, indigo: 0.3, black: 0.25 }], [0.3, warm]]) { p.area(r, paint, { ...o, water: 0.25, dry: 0.3, soft: 1, tone: (x, y) => Math.min(1, Math.max(0, (least - lit(x, y)) * 9)) }); p.dry(); }
        }
        for (const [i, c] of [[[1072, 768], [1096, 792], [1088, 826]], [[1160, 716], [1186, 752], [1178, 786], [1204, 830]], [[1236, 706], [1252, 742], [1246, 768]], [[1120, 806], [1146, 822], [1150, 850]]].entries()) broken(c.map(([x, y]) => [x, y, 2.6]), { long: 11, gap: 3, wander: 0.8, seed: i + 60 }).forEach((s) => p.stroke(s, { black: 1 }, { ...o, water: 0.2, ragged: 1.2, dry: 0.2 }));
        p.dry();
    });
    p.unmask(undefined, { layer: 'masks' });

    // After the masks are off: the far end of the road and the moon brought down a little, by the thinnest washes.
    p.passage('settled', () => {
        const o = { layer: 'last', ragged: 0.4 };
        p.area([[770, SEA + 1], [906, SEA + 1], [920, 520], [760, 520]], { indigo: 0.06, ochre: 0.05 }, { ...o, water: 0.4, soft: 12 });
        p.dry();
    });
    // The only colour, and the only paint that covers: a lamp in the boat, two windows, each with its light let down.
    p.use({ medium: 'gouache', brush: 'round', layer: 'lamps' });
    p.passage('lamps', () => {
        const { x, y, l } = BOAT, u = x - 0.1 * l;
        p.brush([[u - 7, y - 0.225 * l], [u + 7, y - 0.225 * l]], '#f0b458', { size: 10, manner: 'dab' });
        p.brush([[u - 3, y - 0.23 * l], [u + 3, y - 0.23 * l]], '#ffedb8', { size: 5, manner: 'dab' });
        for (let k = 0; k < 9; k++) { const v = y + 12 + k * 10 + 4 * chance(k, 71), w = (5 + 6 * chance(k, 72)) * (1 - k * 0.05); p.brush([[u - w + 3 * waver(k, 7), v], [u + w, v + 1]], k < 4 ? '#e0a250' : '#a37a4c', { size: 4.4 - k * 0.2, manner: 'press and lift' }); }
        for (const [a, b] of [[94, 382], [174, 382]]) { p.brush([[a, b], [a + 1, b + 2]], '#f3bf68', { size: 4.5, manner: 'dab' }); for (let k = 0; k < 4; k++) p.brush([[a - 4 + 2 * chance(a, k), SEA + 62 + k * 7], [a + 4, SEA + 62 + k * 7]], '#8f7350', { size: 2.4, manner: 'press and lift' }); }
        p.brush([[227, 331], [228, 332]], '#ffe9b0', { size: 7, manner: 'dab' });
        // The moon on the rocks, which are wet: along their upper edge, and lying in a few places on the tops.
        rim(p, ROCKS[0], '#8b919b', { light: [-0.65, -0.75], size: 4, least: 0.72, seed: 3, name: 'moon on the rock' });
        rim(p, ROCKS[1], '#8b919b', { light: [-0.4, -0.9], size: 3, least: 0.8, seed: 5, name: 'and on the small one' });
        glints(p, ROCKS[0], ['#767d88', '#a9aeb6', '#6c737e'], { light: [-0.62, -0.72, 0.42], n: 11, size: 5, length: 6, least: 0.78, load: 0.6, seed: 4, name: 'wet stone' });
        p.brush([[x + 0.12 * l, y - 0.15 * l], [x + 0.32 * l, y - 0.172 * l], [x + 0.53 * l, y - 0.255 * l]], '#8e949d', { size: 2.8, manner: 'press and lift' });
    });
    spatter(p, [1180, 830], { black: 0.8, sepia: 0.4 }, { medium: 'gouache', layer: 'lamps', spread: 90, drops: 16, size: 3, seed: 5 });
}
