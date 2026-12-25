// A jug and pears, in oil on canvas: light from a window on the left, a warm cloth, a grey green wall.
import { createPlan, box, ellipse, turned } from '/lib/paint/plan.js';
import { blockIn, dabs, find, glaze, lose, model, scumble, underpaint } from '/lib/paint/passage.js';
import { form } from '/lib/paint/form.js';

export const title = 'Jug and pears';
export const sheet = { width: 1200, height: 900, surface: 'canvas', palette: ['lemon', 'ochre', 'vermilion', 'crimson', 'ultramarine', 'viridian', 'burntSienna', 'white'] };

const LIGHT = [-0.62, -0.5, 0.6], TABLE = 548;
const JUG = turned(420, [[232, 60], [256, 53], [296, 50], [346, 74], [420, 120], [512, 142], [600, 124], [664, 88], [684, 86]], { flat: 0.2 });
const HANDLE = form([[[366, 282, 13], [306, 284, 15], [268, 326, 15], [266, 392, 14], [292, 444, 13], [318, 462, 12]]], { round: 6, step: 5 });
const SPOUT = [[470, 226], [520, 214], [532, 222], [508, 252], [482, 288], [470, 262]];
const pear = (body, neck) => form([body, neck], { round: 90, step: 6 });
const PEARS = {
    'standing pear': { outline: pear([742, 640, 84], [728, 532, 40]), stem: [[726, 496], [722, 470], [734, 446]], blush: [[776, 638], 44] },
    'far pear': { outline: pear([930, 604, 72], [950, 510, 33]), stem: [[952, 480], [960, 458], [956, 440]], blush: [[956, 610], 40] },
    'lying pear': { outline: pear([606, 744, 72], [494, 772, 35]), stem: [[462, 778], [440, 772], [424, 778]], blush: [[622, 768], 44] },
};
// What each keeps the light from, on the cloth: away from the window.
const SHADOWS = [
    form([[[430, 690, 84], [600, 672, 96], [760, 650, 60]]], { round: 20 }),
    form([[[760, 706, 66], [880, 712, 60], [990, 702, 34]]], { round: 20 }),
    form([[[940, 660, 54], [1040, 662, 48], [1130, 654, 26]]], { round: 20 }),
    form([[[540, 808, 26], [640, 804, 44], [744, 794, 30]]], { round: 20 }),
];

export function plan() {
    const p = createPlan(sheet);
    p.guide(p.thirds());
    p.guide(p.axis(420, 200, 700, [[0.06, 60], [0.19, 50], [0.62, 142], [0.96, 86]]));
    p.shape('wall', box(0, 0, 1200, TABLE), { color: '#5f675c' });
    p.shape('cloth', box(0, TABLE, 1200, 900 - TABLE), { color: '#c0a271', edges: 'soft' });
    SHADOWS.forEach((s, i) => p.shape(`shadow ${i + 1}`, s, { color: '#7d6040', edges: 'soft' }));
    p.shape('handle', HANDLE, { color: '#8f9a98' });
    p.shape('jug', JUG, { color: '#a9afa6' });
    for (const [name, { outline }] of Object.entries(PEARS)) p.shape(name, outline, { color: name === 'far pear' ? '#9c8a3c' : '#a99a3e' });
    return p;
}

export function paint(p) {
    const at = plan();
    underpaint(p, { burntSienna: 0.3, ochre: 0.12 }, { water: 0.6 });
    at.sketch(p, { only: ['cloth', 'jug', 'handle', ...Object.keys(PEARS)], paint: { burntSienna: 1 }, press: 0.9 });

    // The big shapes by value, thin.
    p.use({ medium: 'oil', layer: 'block-in', thick: 0.35, gloss: 0.25 });
    blockIn(p, box(0, 0, 1200, TABLE + 8), ['#5f675c', '#687063', '#575f56'], { size: 84, angle: 0.9, bleed: 40, edge: false, name: 'wall' });
    // (Strokes that thin out toward the middle, not a patch with an end: light on a wall has no edge.)
    dabs(p, box(-60, -60, 700, 600), ['#8e9080', '#86897a', '#7b8072'], { brush: 'flat', size: 62, every: 52, long: 2.2, lie: 0.8, stray: 0.4, gather: 0.2, where: (x, y) => 1.05 - Math.hypot(x, y * 1.2) / 520, manner: 'draw evenly', seed: 4, name: 'light on the wall' });
    dabs(p, box(640, 0, 640, TABLE - 20), ['#3b443f', '#444c44', '#4c554c'], { brush: 'flat', size: 58, every: 46, long: 2, lie: 1, stray: 0.4, gather: 0.2, where: (x, y) => (x - 740) / 330 + (y - 260) / 900, manner: 'draw evenly', seed: 8, name: 'the wall\'s dark side' });
    blockIn(p, box(0, TABLE, 1200, 360), ['#bfa06c', '#c8ab7a', '#b79664'], { size: 78, angle: 0.05, bleed: 30, edge: false, seed: 2, name: 'cloth' });
    dabs(p, box(-80, 610, 800, 340), ['#e6cf9f', '#dfc48f', '#d5b880'], { brush: 'flat', size: 46, every: 38, long: 3.4, lie: 0.05, stray: 0.12, gather: 0.2, where: (x, y) => 1.2 - x / 560 - Math.max(0, 660 - y) / 60, manner: 'draw evenly', seed: 6, name: 'light on the cloth' });
    SHADOWS.forEach((s, i) => blockIn(p, s, ['#5a3f29', '#654a30', '#4e3a2b'], { size: 40, angle: 0.03, seed: 11 + i, loose: 0.6, name: 'shadow' }));

    // The jug: grey glaze, cool where the window is on it, warm where the cloth throws light back.
    p.use({ medium: 'oil', layer: 'jug', brush: 'filbert', thick: 1, gloss: 0.5 });
    model(p, HANDLE, ['#2c302f', '#7a837f', '#d6d9cc'], { size: 14, light: LIGHT, cover: 2.2, length: 2.2, name: 'handle' });
    const under = (x, y) => (y > 590 ? Math.min(0.5, (y - 590) / 160) : 0) + (y < 320 && y > 268 ? 0.25 : 0);
    model(p, JUG, ['#262b2a', '#525a56', '#8b958f', '#c6cbbd', '#efeedd'], { size: 26, light: LIGHT, cover: 2.6, length: 2.6, shadow: under, bounce: 0.25, name: 'the jug turned' });
    model(p, SPOUT, ['#6d726b', '#a6aca0', '#dcdccb'], { size: 13, light: LIGHT, cover: 2, name: 'spout' });
    // Its mouth: a dark inside, and a lip that takes the light.
    blockIn(p, ellipse(424, 232, 50, 10), '#201d1a', { size: 11, angle: 0, name: 'mouth' });
    p.brush(ellipse(424, 233, 58, 13, { from: Math.PI * 0.95, to: Math.PI * 2.05, points: 12 }), '#d9d9c8', { brush: 'round', size: 7 });
    p.brush(ellipse(424, 234, 58, 13, { from: Math.PI * 0.98, to: Math.PI * 0.02, points: 12 }), '#b3b8ab', { brush: 'round', size: 8 });
    // Two bands of blue, following the round of it.
    for (const [y, w, size] of [[392, 101, 13], [416, 117, 5]]) p.brush(ellipse(420, y, w, w * 0.16, { from: Math.PI * 0.97, to: Math.PI * 0.03, points: 14 }).map(([x, v], i) => [x, v, i < 7 ? 1 : 0.8]), y === 392 ? '#3d5276' : '#4a5f80', { brush: 'round', size, name: 'band' });

    p.use({ medium: 'oil', layer: 'pears', brush: 'filbert' });
    for (const [name, { outline, blush, stem }] of Object.entries(PEARS)) {
        const far = name === 'far pear';
        model(p, outline, far ? ['#2f2a14', '#6a5d22', '#a8963f', '#cdbb62'] : ['#2f2a12', '#73681f', '#b3a338', '#dccd62', '#f1e7a4'], { size: far ? 20 : 23, light: LIGHT, cover: 2.6, length: 2.3, bounce: 0.35, seed: name.length, name });
        const [[x, y], r] = blush;
        // A blush is in the skin and not on it: two clear layers, the second smaller.
        for (const [k, much] of [[0.72, 0.13], [0.42, 0.12]]) glaze(p, ellipse(x, y, r * k, r * k), { vermilion: 1, burntSienna: 0.4 }, { much, soft: r * 0.6 });
        p.brush(stem.map(([u, v], i) => [u, v, 0.9 - i * 0.15]), '#3d2c1a', { brush: 'round', size: 9, manner: 'draw evenly' });
        p.brush(stem.slice(1).map(([u, v]) => [u - 2, v]), '#8a6a44', { brush: 'rigger', size: 4 });
    }

    // Lights last and thickest, and edges looked after.
    p.use({ medium: 'impasto', layer: 'finish', brush: 'filbert' });
    p.brush([[338, 430], [330, 486], [336, 540]], '#f6f4e6', { size: 17, manner: 'press and lift' });
    p.brush([[384, 262], [382, 288]], '#f0eedd', { size: 9 });
    p.brush([[700, 586], [690, 618]], '#f7f0c4', { size: 14, manner: 'press and lift' });
    p.brush([[896, 566], [890, 588]], '#e8dfa8', { size: 10, manner: 'press and lift' });
    p.brush([[570, 704], [594, 694]], '#f7f0c4', { size: 13, manner: 'press and lift' });
    p.use({ medium: 'oil', layer: 'finish' });
    // Where each one stands: the darkest darks.
    for (const [a, b] of [[[360, 698], [474, 700]], [[690, 722], [790, 724]], [[560, 816], [660, 816]], [[890, 676], [970, 676]]]) p.brush([a, [(a[0] + b[0]) / 2, a[1] + 6], b], '#3a2a1e', { brush: 'round', size: 9, manner: 'press and lift' });
    scumble(p, box(0, 700, 420, 190), '#e0c899', { size: 50, angle: 0.1, seed: 5, name: 'sun on the cloth' });
    lose(p, [[0, TABLE], [150, TABLE], [270, TABLE + 1]], { much: 12 });
    lose(p, [[1020, TABLE], [1110, TABLE], [1200, TABLE]], { much: 16 });
    lose(p, [[560, 470], [563, 540], [548, 600]], { much: 9 });
    find(p, [[300, 400], [280, 470], [280, 530]], '#5f665b', { side: 1, size: 9 });
    // (The shadows drawn together by one clear warm layer, behind everything that stands in them.)
    glaze(p, form([[[420, 700, 78], [600, 684, 92], [900, 690, 62], [1100, 656, 24]]], { round: 30 }), { burntSienna: 1, ultramarine: 0.6 }, { much: 0.12, soft: 46, layer: 'finish', around: [JUG, HANDLE, ...Object.values(PEARS).map((q) => q.outline)] });
}
