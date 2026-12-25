// Tulips on a windowsill, in gouache, from dark to light: a grey morning outside, a white jug, and red and
// yellow heads laid over everything behind them. It stands or falls by paint that covers.
import { box, createPlan, ellipse, turned } from '/lib/paint/plan.js';
import { blockIn, dabs, glaze, model, underpaint } from '/lib/paint/passage.js';
import { form } from '/lib/paint/form.js';
import { path } from '/lib/paint/paper.js';
import { chance } from '/lib/draw/line.js';

export const title = 'Tulips on the sill';
export const sheet = { width: 960, height: 1120, surface: 'board', palette: ['lemon', 'ochre', 'vermilion', 'crimson', 'ultramarine', 'viridian', 'burntSienna', 'white'] };

const SILL = 846, LIGHT = [-0.6, -0.45, 0.6];
const JUG = turned(470, [[664, 74], [694, 66], [742, 88], [820, 112], [896, 104], [946, 74], [954, 72]], { flat: 0.18 });
// A head from its foot, which way it leans (radians from upright), how tall, and its hue; and where its stem comes from.
const HEADS = [
    { at: [470, 250], lean: 0.05, tall: 150, hue: 'red' }, { at: [292, 330], lean: -0.4, tall: 138, hue: 'yellow' }, { at: [640, 318], lean: 0.36, tall: 142, hue: 'red' },
    { at: [378, 420], lean: -0.16, tall: 146, hue: 'red' }, { at: [566, 436], lean: 0.2, tall: 150, hue: 'yellow' }, { at: [214, 492], lean: -0.85, tall: 126, hue: 'red' }, { at: [742, 480], lean: 0.8, tall: 130, hue: 'yellow' },
];
const HUES = { red: ['#4d0f16', '#96201f', '#cf3a28', '#ee6a45', '#f9a27c'], yellow: ['#7a4d12', '#c08a1c', '#e9bd2f', '#f8dc62', '#fdf2b0'] };
/** A place on a head: across and up, in shares of its height. */
const on = ({ at: [x, y], lean, tall }) => (u, v) => [x + (u * Math.cos(lean) + v * Math.sin(lean)) * tall, y + (u * Math.sin(lean) - v * Math.cos(lean)) * tall];
const petal = (h, side) => { const q = on(h); return path([[0, 0.02], [0.2 + side * 0.1, 0.1], [0.31 + side * 0.14, 0.4], [0.24 + side * 0.17, 0.74], [0.04 + side * 0.2, 1], [-0.16 + side * 0.17, 0.74], [-0.3 + side * 0.14, 0.4], [-0.2 + side * 0.1, 0.1]].map(([u, v]) => q(u, v)), { step: 7 }); };
const cup = (h) => { const q = on(h); return form([[[...q(0, 0.36), h.tall * 0.36], [...q(0, 0.64), h.tall * 0.34]], [...q(-0.18, 0.84), h.tall * 0.12], [...q(0.18, 0.84), h.tall * 0.12]], { round: h.tall * 0.14, step: 5 }); };
const stem = ({ at: [x, y], lean }) => [[x, y], [x - Math.sin(lean) * 60 + (470 - x) * 0.1, y + 90], [470 + (x - 470) * 0.42, 590], [470 + (x - 470) * 0.14, 690]];
const LEAVES = [
    [[430, 690], [350, 600], [270, 560], [180, 590], [142, 660], [214, 624], [300, 636], [380, 700]],
    [[520, 690], [600, 590], [690, 556], [790, 610], [820, 700], [742, 640], [650, 650], [560, 706]],
    [[440, 690], [404, 560], [420, 440], [452, 372], [470, 460], [476, 580], [480, 690]],
    [[500, 690], [540, 600], [610, 520], [690, 430], [664, 540], [600, 630], [540, 694]],
];

export function plan() {
    const p = createPlan(sheet);
    p.guide(p.thirds()); p.guide(p.axis(470, 100, 954));
    p.shape('morning', box(0, 0, 960, 270), { color: '#b4c0c4', edges: 'lost' });
    p.shape('far trees', box(0, 270, 960, 250), { color: '#8b9e97', edges: 'lost' });
    p.shape('garden', box(0, 520, 960, SILL - 520), { color: '#4f655a', edges: 'lost' });
    for (const [i, x] of [86, 806].entries()) p.shape(`bar ${i + 1}`, box(x - 17, 0, 34, SILL), { color: '#dcdcd3' });
    p.shape('crossbar', box(0, 182, 960, 28), { color: '#d5d6ce' });
    p.shape('sill', box(0, SILL, 960, 220), { color: '#cfc6b4' });
    p.shape('its front', box(0, 1066, 960, 54), { color: '#857b6b' });
    LEAVES.forEach((l, i) => p.shape(`leaf ${i + 1}`, path(l), { color: '#4f7050' }));
    p.shape('jug', JUG, { color: '#c4c6c0' });
    HEADS.forEach((h, i) => p.shape(`head ${i + 1}`, cup(h), { color: HUES[h.hue][2] }));
    return p;
}

export function paint(p) {
    const at = plan();
    underpaint(p, '#6c7779', { how: 'flat', medium: 'gouache' });
    at.sketch(p, { only: ['jug', 'sill', ...HEADS.map((_, i) => `head ${i + 1}`)], paint: { ultramarine: 0.8, burntSienna: 0.7 }, twice: false });

    // Outside: a wet garden out of focus, darker toward the bottom, and the bars of the window before it.
    p.use({ medium: 'gouache', brush: 'flat', layer: 'window', moves: 0.8 });
    blockIn(p, box(0, 0, 960, 300), ['#b7c3c6', '#aebcc2', '#c1cac8'], { size: 70, angle: 0.1, edge: false, bleed: 30, name: 'morning' });
    blockIn(p, box(0, 270, 960, 280), ['#8ea09c', '#99a9a6', '#84978f'], { size: 64, angle: 0.25, edge: false, bleed: 30, seed: 2, name: 'far trees' });
    blockIn(p, box(0, 520, 960, 340), ['#4f655a', '#5b7164', '#465a52'], { size: 60, angle: 0.4, edge: false, bleed: 26, seed: 3, name: 'garden' });
    dabs(p, box(0, 230, 960, 420), ['#74897d', '#a5b3ab', '#66796e'], { brush: 'round', size: 46, every: 74, long: 1.2, lie: 0.5, gather: 0.7, vary: 0.5, name: 'leaves out of focus' });
    p.use({ medium: 'gouache', brush: 'flat', layer: 'bars' });
    p.passage('bars', () => {
        for (const [x, w] of [[86, 34], [806, 34]]) { p.brush([[x, -20], [x, SILL + 4]], '#dcdcd3', { size: w, manner: 'draw evenly', turn: 0, reach: 9000 }); p.brush([[x + w * 0.42, -20], [x + w * 0.42, SILL]], '#68706f', { brush: 'round', size: 7, manner: 'draw evenly', reach: 9000 }); }
        p.brush([[-20, 196], [980, 196]], '#d5d6ce', { size: 28, manner: 'draw evenly', turn: Math.PI / 2, reach: 9000 });
        p.brush([[-20, 211], [980, 211]], '#68706f', { brush: 'round', size: 6, manner: 'draw evenly', reach: 9000 });
    });
    p.use({ medium: 'gouache', brush: 'flat', layer: 'sill' });
    blockIn(p, box(-70, SILL, 1100, 290), ['#d3cab7', '#dbd3c2', '#c8beaa'], { size: 54, angle: 0.02, edge: false, seed: 5, name: 'sill' });
    p.brush([[-20, SILL + 3], [980, SILL + 3]], '#efe9da', { size: 9, brush: 'round', manner: 'draw evenly', reach: 9000 });
    blockIn(p, box(-60, 1066, 1080, 90), ['#8c8271', '#7f7667'], { size: 34, angle: 0.01, edge: false, seed: 6, name: 'its front' });

    // Stems and leaves: the dark side whole, then the light laid on it.
    p.use({ medium: 'gouache', brush: 'round', layer: 'leaves' });
    p.passage('stems', () => HEADS.forEach((h) => { const s = stem(h); p.brush(s, '#3b5a36', { size: 15, manner: 'draw evenly' }); p.brush(s.map(([x, y]) => [x - 3, y]), '#8fb061', { size: 6, manner: 'draw evenly' }); }));
    LEAVES.forEach((l, i) => {
        blockIn(p, path(l), ['#294632', '#33533a'], { size: 20, angle: [0.6, 2.3, 1.5, 2][i], seed: i, name: 'leaf' });
        const n = l.length / 2, spine = Array.from({ length: n }, (_, k) => { const a = l[k], b = l[l.length - 1 - k]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; });
        for (let k = 0; k < 5; k++) p.brush(spine.map(([x, y], j) => { const a = l[j]; return [x + (a[0] - x) * (0.15 + k * 0.14), y + (a[1] - y) * (0.15 + k * 0.14)]; }), ['#54794b', '#6f9560', '#8fae78', '#6b9160', '#a9c295'][k], { size: 8, manner: 'press and lift' });
    });

    // The jug: white, and so nearly all greys, with one place left for white itself.
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'jug' });
    blockIn(p, ellipse(470, 662, 70, 12), '#2b3230', { size: 11, angle: 0, name: 'its mouth' });
    model(p, JUG, ['#4c5458', '#7f898d', '#b3b9b8', '#dcdcd4', '#f7f4ea'], { size: 24, light: LIGHT, cover: 2.6, length: 2.4, bounce: 0.5, name: 'jug' });
    p.passage('its handle', () => { const bow = [[566, 726], [626, 724], [650, 778], [628, 846], [580, 872]]; for (const [c, s, d] of [['#5b6468', 26, 0], ['#a5adad', 17, -3], ['#ecebe2', 6, -7]]) p.brush(bow.map(([x, y]) => [x + d, y + d]), c, { brush: 'round', size: s, manner: 'draw evenly' }); });
    p.brush(ellipse(470, 664, 74, 13, { from: 0.05, to: Math.PI - 0.05, points: 12 }), '#f3f1e6', { brush: 'round', size: 7, manner: 'draw evenly' });
    p.brush([[404, 772], [396, 818], [404, 862]], '#ffffff', { brush: 'round', size: 15, manner: 'press and lift' });

    // Heads, the farther first: the cup in shadow, back petals, then the front one with its light edge.
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'flowers' });
    [...HEADS].sort((a, b) => a.at[1] - b.at[1]).forEach((h, i) => {
        const c = HUES[h.hue], q = on(h);
        blockIn(p, cup(h), [c[0], c[1]], { size: 24, angle: 1.4 + h.lean, seed: i, name: 'cup' });
        for (const side of [-1, 1, 0]) model(p, petal(h, side), side ? c.slice(0, 4) : c.slice(1), { size: 15, light: LIGHT, cover: 2.4, length: 2.8, along: () => h.lean - Math.PI / 2, shadow: (x, y) => { const v = ((x - h.at[0]) * Math.sin(h.lean) - (y - h.at[1]) * Math.cos(h.lean)) / h.tall; return Math.max(0, 0.7 - v * 1.6) + (side > 0 ? 0.3 : 0); }, seed: i * 3 + side, name: 'petal' });
        // Only the fold down the middle, and a little shade that runs up from the foot and is lost.
        p.passage('folds', () => { p.brush([q(0.02, 0.2), q(0.05, 0.55), q(0.03, 0.84)], c[2], { brush: 'round', size: 7, manner: 'press and lift' }); for (const k of [-0.13, 0.15]) p.brush([q(k * 0.5, 0.06), q(k, 0.24 + 0.1 * chance(i, k))], c[1], { brush: 'round', size: 7, manner: 'flick' }); });
        p.brush([q(-0.27, 0.36), q(-0.2, 0.72), q(-0.01, 0.98)], c[4], { brush: 'round', size: 6, manner: 'press and lift' });
    });

    // The shadow of it all along the sill, clear, going behind the jug; and two petals that have fallen.
    glaze(p, form([[[500, 962, 40], [680, 984, 52], [900, 1000, 40]]], { round: 20 }), { ultramarine: 1, burntSienna: 1.2 }, { much: 0.22, soft: 30, layer: 'shadow', around: [JUG] });
    p.use({ medium: 'gouache', brush: 'round', layer: 'finish' });
    p.brush([[404, 962], [470, 972], [540, 962]], '#4a4740', { size: 10, manner: 'press and lift' });
    for (const [x, y, a, hue] of [[256, 1000, 0.2, 'red'], [330, 1034, -0.3, 'yellow']]) {
        const c = HUES[hue], shell = ellipse(x, y, 38, 15, { turn: a, points: 24 });
        blockIn(p, ellipse(x + 8, y + 10, 40, 10, { turn: a }), '#857b6b', { size: 9, angle: a, name: 'under it' });
        model(p, shell, c.slice(1), { size: 9, light: LIGHT, cover: 2, name: 'fallen petal' });
    }
}
