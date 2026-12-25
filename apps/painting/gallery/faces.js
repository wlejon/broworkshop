// Four faces, in gouache: a girl, a young man, a woman and an old man, none of them anybody. One light for all
// four, from the upper left; each ground is dark behind the lit side and light behind the shaded one.
import { box, createPlan } from '/lib/paint/plan.js';
import { grade, underpaint } from '/lib/paint/passage.js';
import { between, skinOf, tonesOf } from '/lib/paint/palette.js';
import { collar, folds, trunk } from '/lib/paint/people.js';
import { head, headAt, paintFace, paintHair } from '/lib/paint/head.js';
import { limb, paintParts, solid } from '/lib/paint/solid.js';

export const title = 'Four faces';
export const sheet = { width: 1120, height: 1240, surface: 'board', palette: ['ochre', 'vermilion', 'crimson', 'burntSienna', 'umber', 'ultramarine', 'viridian', 'white'] };

const LIGHT = [-0.6, -0.5, 0.6], S = 256, CELL = [560, 620];
const FACES = [
    { name: 'girl', in: [0, 0], head: { age: 7, hair: 'braid', part: 0.35, smile: 0.55, lift: 0.3, nose: 0.95, gaze: [0.2, 0] }, turn: [0.42, 0.02, 0.07], wide: 0.58, skin: '#cf9670', locks: '#94592c', cloth: '#35567f', collar: 'round', trim: '#e6dfca', neckline: 0, lip: '#b8605a', iris: '#5c4a2a', ground: ['#4f6d6c', '#7f9c93', '#b3c0ac'] },
    { name: 'young man', in: [1, 0], head: { age: 30, hair: 'curls', beard: 0.35, jaw: 1.06, noseWide: 1.18, lips: 1.2, brow: 1.1, smile: 0.2, gaze: [-0.25, 0.05] }, turn: [-0.5, 0, -0.04], wide: 0.8, skin: '#8d5c3e', locks: '#33231d', cloth: '#446a96', collar: 'shirt', trim: '#53799f', neckline: 0.2, lip: '#7c4238', iris: '#2f211a', ground: ['#8a6238', '#b98d58', '#dcbd88'] },
    { name: 'woman', in: [0, 1], head: { age: 53, hair: 'bob', part: -0.5, cheeks: 1.08, chin: 0.94, long: 1.03, smile: 0.3, lips: 0.9, gaze: [0.1, 0.1] }, turn: [0.3, 0.07, -0.07], wide: 0.71, skin: '#d5a688', locks: '#84695a', cloth: '#8d3c40', collar: 'high', trim: '#9a464a', neckline: 0, lip: '#a8504c', iris: '#5d7268', ground: ['#3d4954', '#65727a', '#98a3a0'] },
    { name: 'old man', in: [1, 1], head: { age: 82, hair: 'receding', hook: 0.7, nose: 1.12, ears: 1.12, wide: 0.96, brow: 1.2, lips: 0.7, smile: 0.35, open: 0.75, gaze: [-0.3, 0.1] }, turn: [-0.66, 0.08, 0.04], wide: 0.73, skin: '#cc9c80', locks: '#c6c1b6', cloth: '#55634c', collar: 'shirt', trim: '#ddd8c8', neckline: 0.12, lip: '#a06254', iris: '#6a7f8c', ground: ['#5d5648', '#8d846c', '#beb498'] },
];
let made = null;
const all = () => (made ??= FACES.map((f) => {
    const x = f.in[0] * CELL[0], y = f.in[1] * CELL[1], h = headAt(head(f.head), [0, 0, 0], f.turn), build = f.wide / 0.72, yaw = f.turn[0] * 0.35, side = (e, down, out = 1) => [e * f.wide * out * Math.cos(yaw), down, -0.14 - e * f.wide * out * Math.sin(yaw)];
    // Shoulders turned a third as far as the head; an arm goes down from each, out of the picture.
    const parts = [...h.parts, ...trunk(side(-1, 0.98), side(1, 0.98), [0, 3.4, -0.15], { name: 'cloth', build, neckline: f.neckline }), ...[-1, 1].map((e) => limb([[...side(e, 1.01, 1.02), 0.225 * build], [...side(e, 2.5, 1.22), 0.2 * build]], { name: 'cloth', blend: 0.1 })), ...collar(h.to([0, 0.71, -0.17]), { kind: f.collar, wide: 0.24 * build ** 0.3, turn: yaw })];
    return { ...f, x, y, h, s: solid(parts, { at: [x + CELL[0] / 2 - 14 * Math.sign(f.turn[0]), y + 256], scale: S, cells: 250, within: [x, y, ...CELL] }) };
}));

export function plan() {
    const at = createPlan(sheet);
    at.guide(at.halves());
    for (const f of all()) {
        at.shape(`ground ${f.name}`, box(f.x, f.y, ...CELL), { color: f.ground[1] });
        at.shape(`cloth ${f.name}`, f.s.outlines('cloth')[0], { color: f.cloth });
        at.shape(`skin ${f.name}`, f.s.outlines('skin')[0], { color: f.skin });
        at.shape(`hair ${f.name}`, f.s.outlines('hair')[0], { color: f.locks, edges: 'soft' });
    }
    return at;
}

export function paint(p) {
    const at = plan();
    underpaint(p, '#8d7a66', { how: 'flat', medium: 'gouache' });
    at.sketch(p, { only: FACES.map((f) => `skin ${f.name}`), paint: { burntSienna: 0.8 }, press: 0.6, twice: false });
    for (const [i, f] of all().entries()) {
        const { s, h } = f, skin = skinOf(f.skin), locks = tonesOf(f.locks, { dark: '#15100f', light: '#f5dcae', high: f.head.age > 70 ? 0.8 : 0.55 }), cloth = tonesOf(f.cloth, { dark: '#17181f', high: 0.26 });
        const style = f.head.hair, way = s.combed(style === 'braid' ? { to: h.to(h.marks.knot) } : { from: h.to(style === 'curls' ? h.marks.crown : h.marks.parting) });
        p.use({ medium: 'gouache', brush: 'flat', layer: `ground ${f.name}` });
        grade(p, box(f.x, f.y, ...CELL), (x, y) => between(f.ground, (x - f.x) / CELL[0] * 0.85 + (y - f.y) / CELL[1] * 0.2), { size: 46, angle: 0.9, long: 2.4, stray: 0.5, broken: 0.022, seed: i + 1, name: `ground of the ${f.name}` });
        p.use({ medium: 'gouache', brush: 'filbert', layer: f.name });
        paintParts(p, s, { cloth: { tones: cloth, size: 30 } }, { light: LIGHT, seed: i, name: 'clothes' });
        // Two long folds from one armpit toward the other hip, and one from the other.
        for (const [e, n, toward] of [[-1, 2, 1.05], [1, 1, 2.05]]) folds(p, s, 'cloth', s.place([e * f.wide * 0.72, 1.16, 0.2]).slice(0, 2), { toward, spread: 0.25, n, length: 130, size: 12, hang: 0.1, tones: cloth, light: LIGHT, seed: i * 2 + n });
        paintParts(p, s, { skin: { tones: skin, size: 14 }, ...(f.neckline ? { 'skin throat': { tones: [skin[0], between(skin, 0.18), between(skin, 0.32), between(skin, 0.42), between(skin, 0.5)], size: 9 } } : {}), collar: { tones: tonesOf(f.trim, { dark: '#17181f', high: 0.6 }), size: 10 }, hair: { tones: locks, size: 16, along: way }, ...(f.head.beard ? { beard: { tones: locks, size: 10, along: () => 1.57 } } : {}) }, { light: LIGHT, lost: 2, seed: i, name: 'head' });
        paintFace(p, s, h, { skin, lip: f.lip, iris: f.iris, hair: f.head.age > 70 ? '#a39c90' : locks[1], light: LIGHT, blush: { vermilion: 1, crimson: 0.5 }, much: 0.07, seed: i + 1 });
        paintHair(p, s, 'hair', locks, { way, light: LIGHT, n: style === 'curls' ? 130 : style === 'receding' ? 60 : 85, size: style === 'curls' ? 9 : 12, length: style === 'curls' ? 0.35 : 1, wave: style === 'curls' ? 1 : 0.22, wisps: f.head.age > 70 ? 8 : 4, seed: i + 2 });
        if (f.head.beard) paintHair(p, s, 'beard', locks, { way: () => 1.57, light: LIGHT, n: 60, size: 6, length: 0.4, wave: 0.6, wisps: 4, seed: 8, edge: false });
    }
    // The four parted by the bare board's own colour.
    p.use({ medium: 'gouache', brush: 'flat', layer: 'between' });
    for (const l of [[[560, -20], [560, 1260]], [[-20, 620], [1140, 620]], [[-2, -20], [-2, 1260]], [[1122, -20], [1122, 1260]], [[-20, -2], [1140, -2]], [[-20, 1242], [1140, 1242]]]) for (let k = 0; k < 2; k++) p.brush(l, '#e9e0cc', { size: 24, manner: 'draw evenly', reach: 9000 });
}
