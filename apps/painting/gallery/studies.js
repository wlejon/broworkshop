// A sheet of studies, in body colour on toned paper: one head turned five ways, hands at what hands do, a sleeve
// that bends and three heads of hair. It is where to look at what lib/paint makes of people, by itself.
import { box, createPlan } from '/lib/paint/plan.js';
import { underpaint } from '/lib/paint/passage.js';
import { skinOf, tonesOf } from '/lib/paint/palette.js';
import { arm, bendFolds, folds, hand, handAt, paintHand } from '/lib/paint/people.js';
import { head, headAt, paintFace, paintHair } from '/lib/paint/head.js';
import { block, paintParts, solid } from '/lib/paint/solid.js';

export const title = 'A sheet of studies';
export const sheet = { width: 1480, height: 1080, surface: 'board', palette: ['ochre', 'vermilion', 'crimson', 'burntSienna', 'umber', 'ultramarine', 'black', 'white'] };

const LIGHT = [-0.6, -0.55, 0.58], GROUND = '#b5a78e', SKIN = skinOf('#c48e6c'), CLOTH = tonesOf('#6f8594', { dark: '#1f2730', light: '#f2ead6' });
const TURNS = [-1.25, -0.62, 0, 0.62, 1.25].map((yaw, i) => ({ yaw, at: [166 + i * 286, 164] }));
const HANDS = [['open', 1, [0, 1, 0], [0, 0, 1]], ['open', -1, [0.1, 1, 0], [0, 0, -1]], ['rest', 1, [0.1, 1, 0.1], [0.5, 0, 0.85]], ['hold', -1, [-0.3, 0.9, 0.3], [0.7, 0, 0.7]], ['fist', 1, [0, 1, 0.1], [0.2, 0, 1]], ['pinch', 1, [0.35, 0.9, 0.2], [-0.5, 0, 0.8]], ['bow', 1, [0.3, 0.95, 0.1], [0, -0.1, 1]], ['press', -1, [0, 1, 0], [-0.3, 0, 0.95]]]
    .map(([pose, side, along, back], i) => ({ pose, h: handAt(hand({ side, pose, name: 'skin', old: i === 3 ? 0.9 : 0 }), [0, 0, 0], { along, back, size: 1 }), at: [112 + i * 180, 428] }));
const LOCKS = [
    { hair: 'low bun', part: 0.4, turn: [2.5, 0.05, 0], color: '#5d3524', to: true, at: [660, 806] },
    { hair: 'long', part: -0.4, turn: [-0.9, 0.05, 0], color: '#a86b34', at: [962, 776] },
    { hair: 'curls', part: 0, turn: [0.8, 0, 0], color: '#3a2a24', at: [1268, 806] },
];
const [SHOULDER, ELBOW, WRIST] = [[-0.95, -0.55, 0], [0.02, 0.5, 0.35], [0.95, -0.28, 0.7]];
// (A study of a head stops a little way down the neck, on a slant.)
const NECK = block([0, 2.2, 0], [6, 3, 6], { name: 'skin', cut: true, turn: [0, 0, -0.2] });
let made = null;
const all = () => (made ??= {
    heads: TURNS.map((t) => { const h = headAt(head({ age: 34, hair: 'short', part: 0.4, gaze: [0, 0] }), [0, 0, 0], [t.yaw, 0, 0]); return { ...t, h, s: solid([...h.parts, NECK], { at: t.at, scale: 208, cells: 160 }) }; }),
    hands: HANDS.map((q) => ({ ...q, s: solid(q.h.parts, { at: q.at, scale: 150, cells: 120 }) })),
    locks: LOCKS.map((l) => { const h = headAt(head({ age: 30, hair: l.hair, part: l.part }), [0, 0, 0], l.turn); return { ...l, h, s: solid([...h.parts, NECK], { at: l.at, scale: 222, cells: 180 }) }; }),
    sleeve: (() => { const h = handAt(hand({ side: 1, pose: 'rest', name: 'skin' }), WRIST, { along: [0.75, -0.5, 0.3], back: [-0.4, -0.5, 0.75] }); return { h, s: solid([...arm(SHOULDER, ELBOW, WRIST, { name: 'sleeve', thick: [0.4, 0.32, 0.2], hang: 0.07 }), ...h.parts], { at: [226, 826], scale: 168, cells: 190 }) }; })(),
});

export function plan() {
    const at = createPlan(sheet), { heads, hands, locks, sleeve } = all();
    at.shape('paper', box(0, 0, 1480, 1080), { color: GROUND });
    heads.forEach(({ s, yaw }) => { at.shape(`head ${yaw}`, s.outlines('skin')[0], { color: '#b98465' }); at.shape(`its hair ${yaw}`, s.outlines('hair')[0], { color: '#53362a', edges: 'soft' }); });
    hands.forEach(({ s }, i) => at.shape(`hand ${i + 1}`, s.outlines()[0], { color: '#bb8767' }));
    at.shape('sleeve', sleeve.s.outlines('sleeve')[0], { color: '#667b8a' });
    locks.forEach(({ s, hair, color }) => at.shape(hair, s.outlines('hair')[0], { color, edges: 'soft' }));
    return at;
}

export function paint(p) {
    const at = plan(), { heads, hands, locks, sleeve } = all();
    underpaint(p, GROUND, { how: 'flat', medium: 'gouache' });
    at.sketch(p, { only: at.shapes.map((s) => s.name).filter((n) => n !== 'paper'), paint: { umber: 0.8 }, press: 0.6, twice: false });
    const dark = tonesOf('#5b3a2b', { dark: '#160f0d', light: '#eec48c', high: 0.6 });
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'heads' });
    for (const [i, { s, h }] of heads.entries()) {
        const way = s.combed({ from: h.to(h.marks.parting) });
        paintParts(p, s, { skin: { tones: SKIN, size: 12 }, hair: { tones: dark, size: 13, along: way } }, { light: LIGHT, seed: i, name: 'a head turned' });
        paintFace(p, s, h, { skin: SKIN, iris: '#4f4632', hair: dark[1], light: LIGHT, seed: i });
        paintHair(p, s, 'hair', dark, { way, light: LIGHT, n: 55, size: 8, wisps: 6, seed: i + 1 });
    }
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'hands' });
    for (const [i, { s, h, pose }] of hands.entries()) { paintParts(p, s, { skin: { tones: SKIN, size: 7.5 } }, { light: LIGHT, seed: i, name: `hand: ${pose}` }); paintHand(p, s, h, { skin: SKIN, light: LIGHT }); }
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'sleeve' });
    const { s, h } = sleeve;
    paintParts(p, s, { sleeve: { tones: CLOTH, size: 19 }, skin: { tones: SKIN, size: 9 } }, { light: LIGHT, name: 'sleeve' });
    paintHand(p, s, h, { skin: SKIN, light: LIGHT });
    // Where an arm bends the cloth is pressed together inside the bend; one long fold comes down to it from the shoulder.
    bendFolds(p, s, 'sleeve', [SHOULDER, ELBOW, WRIST], { thick: 0.32, tones: CLOTH, light: LIGHT, seed: 2 });
    folds(p, s, 'sleeve', s.place([-0.62, -0.12, 0.3]).slice(0, 2), { toward: 0.8, n: 1, length: 120, size: 10, hang: 0, tones: CLOTH, light: LIGHT, seed: 5 });
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'hair' });
    for (const [i, l] of locks.entries()) {
        const tones = tonesOf(l.color, { dark: '#15100f', light: '#f6d79c', high: 0.65 }), way = l.s.combed(l.to ? { to: l.h.to(l.h.marks.knot) } : { from: l.h.to(l.hair === 'curls' ? l.h.marks.crown : l.h.marks.parting) }), curls = l.hair === 'curls';
        paintParts(p, l.s, { skin: { tones: SKIN, size: 12 }, hair: { tones, size: 15, along: way } }, { light: LIGHT, seed: i, name: l.hair });
        paintFace(p, l.s, l.h, { skin: SKIN, hair: tones[1], light: LIGHT, seed: i + 5 });
        paintHair(p, l.s, 'hair', tones, { way: l.hair === 'long' ? (x, y) => (y > l.at[1] ? 1.57 + (way(x, y) - 1.57) * 0.2 : way(x, y)) : way, light: LIGHT, n: curls ? 120 : 85, size: curls ? 7 : 9, length: curls ? 0.35 : 1, wave: curls ? 1 : 0.25, wisps: 5, seed: i + 3 });
    }
}
