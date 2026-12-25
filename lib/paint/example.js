// example.js — one small painting made in the order the README tells, to be read beside it: a blue mug and a
// lemon on a table, in oil, light from the upper left. Each stage is a step to stop after and look.
//
//   const p = await createPainting(sheet), at = plan(), look = looker(p, { plan: at });
//   for (const [name, make] of stages) { look.mark(); make(p, at); console.log(name, look.changed().said); }
import { box, createPlan, ellipse, turned } from '/lib/paint/plan.js';
import { blockIn, glaze, grade, lose, model, rim, underpaint } from '/lib/paint/passage.js';
import { between } from '/lib/paint/palette.js';
import { form } from '/lib/paint/form.js';

export const sheet = { width: 900, height: 700, surface: 'canvas', palette: ['lemon', 'ochre', 'vermilion', 'burntSienna', 'ultramarine', 'viridian', 'white'] };

const TABLE = 400, LIGHT = [-0.6, -0.55, 0.6];
const MUG = turned(370, [[250, 84], [300, 88], [420, 84], [476, 74], [484, 70]], { flat: 0.2 });
const HANDLE = [[446, 298], [506, 300], [522, 352], [494, 404], [444, 416]];
const LEMON = form([[[560, 520, 40], [606, 512, 46], [640, 502, 22]]], { round: 14, step: 5 });
// What each keeps the light from. A shadow starts under the thing and goes away from the light.
const SHADOWS = [form([[[400, 482, 34], [520, 486, 36], [660, 474, 20]]], { round: 12 }), form([[[600, 552, 20], [690, 550, 22], [770, 538, 12]]], { round: 10 })];

/** Few shapes, each with the one colour it is when the eyes are half shut. */
export function plan() {
    const p = createPlan(sheet);
    p.shape('wall', box(0, 0, 900, TABLE), { color: '#6f6a63' });
    p.shape('table', box(0, TABLE, 900, 300), { color: '#cbb48c', edges: 'soft' });
    SHADOWS.forEach((s, i) => p.shape(`shadow ${i + 1}`, s, { color: '#6d5a4c', edges: 'soft' }));
    p.shape('mug', MUG, { color: '#53709b' });
    p.shape('lemon', LEMON, { color: '#d6b43c' });
    return p;
}

export const stages = [
    ['ground and drawing', (p, at) => {
        underpaint(p, { burntSienna: 0.3, ochre: 0.15 });
        at.sketch(p, { paint: { burntSienna: 1 }, twice: false });
    }],
    ['big shapes, thin, dark to light', (p) => {
        p.use({ medium: 'oil', brush: 'flat', layer: 'block-in', thick: 0.35, gloss: 0.25 });
        grade(p, box(-30, -30, 960, TABLE + 34), (x, y) => between(['#928b7e', '#6f6a63', '#4d4b4a'], Math.hypot(x, y) / 950), { size: 64, angle: 0.8, long: 2.6, stray: 0.4, name: 'wall' });
        grade(p, box(-30, TABLE, 960, 330), (x) => between(['#dcc69c', '#cbb48c', '#b0946c'], x / 900), { size: 54, angle: 0.03, name: 'table' });
        SHADOWS.forEach((s) => blockIn(p, s, ['#6d5a4c', '#62503f'], { size: 26, angle: 0.02, name: 'shadow' }));
    }],
    ['things turned in the light', (p) => {
        p.use({ medium: 'oil', brush: 'filbert', layer: 'things', thick: 1, gloss: 0.5 });
        for (const [color, size, d] of [['#2c3d5c', 24, 0], ['#6c8bb4', 11, -5]]) p.brush(HANDLE.map(([x, y]) => [x + d, y + d]), color, { brush: 'round', size, manner: 'draw evenly' });
        model(p, MUG, ['#1f2c44', '#3a5279', '#5d7da9', '#9fb6cd'], { size: 24, light: LIGHT, cover: 2.4, name: 'mug' });
        blockIn(p, ellipse(370, 250, 76, 13), '#2a2320', { size: 11, angle: 0, name: 'its mouth' });
        p.brush(ellipse(370, 251, 84, 17, { from: Math.PI * 0.98, to: Math.PI * 0.02, points: 14 }), '#c3d0da', { brush: 'round', size: 7, manner: 'draw evenly' });
        model(p, LEMON, ['#6a5220', '#b8922c', '#e2c146', '#f6e58e'], { size: 15, light: LIGHT, cover: 2.4, bounce: 0.4, name: 'lemon' });
    }],
    ['edges and shadow drawn together', (p) => {
        lose(p, [[250, TABLE], [120, TABLE], [0, TABLE]], { much: 14 });
        lose(p, [[620, 470], [670, 474]], { much: 10 });
        // Under each thing, where no light comes at all, is the darkest place.
        for (const [a, b] of [[[310, 494], [430, 496]], [[556, 556], [630, 556]]]) p.brush([a, [(a[0] + b[0]) / 2, a[1] + 5], b], '#2f241f', { brush: 'round', size: 8, manner: 'press and lift' });
        glaze(p, SHADOWS[0], { ultramarine: 1, burntSienna: 0.8 }, { much: 0.1, soft: 24, around: [MUG, LEMON] });
    }],
    ['the few lights', (p) => {
        p.use({ medium: 'impasto', brush: 'filbert', layer: 'lights' });
        p.brush([[322, 296], [316, 340], [320, 384]], '#eaf0f2', { size: 15, manner: 'press and lift' });
        p.brush([[572, 494], [592, 486]], '#fffbe0', { size: 11, manner: 'press and lift' });
        rim(p, LEMON, '#fdf3b4', { light: [-0.5, -0.8], size: 5, least: 0.8 });
    }],
];
