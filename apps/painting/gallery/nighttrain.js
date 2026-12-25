// A night train's window, in oil: a child on the seat, seen from behind, one hand on the glass; and in the glass
// the same child's face, with a village going by through it. The reflection is the same solid turned about.
import { commission } from '/lib/paint/commission.js';
import { box, createPlan, ellipse, turned } from '/lib/paint/plan.js';
import { blockIn, glaze, grade, model, rim, underpaint } from '/lib/paint/passage.js';
import { form, within } from '/lib/paint/form.js';
import { between } from '/lib/paint/palette.js';
import { arm, bendFolds, folds, hand, handAt, paintHand, reach, trunk } from '/lib/paint/people.js';
import { head, headAt, paintFace, paintHair } from '/lib/paint/head.js';
import { paintParts, solid } from '/lib/paint/solid.js';
import { chance, waver } from '/lib/draw/line.js';

export const title = 'A night train\'s window';
export const brief = commission('A night train\'s window.', {
    moment: 'long past bedtime; a village has come up out of the dark and is nearly gone',
    place: 'a compartment: the window, its small table with a glass of tea, the edge of a curtain',
    light: 'a small warm lamp above us on the right, on hair, sleeve and table; outside only blue, and a few windows',
    eye: 'from the seat across, close behind the child',
    focus: ['face in the glass', 'child'],
    values: 'outside darkest, frame and seat middle, lamp-lit things light; the lights of the village the smallest and brightest',
    medium: 'oil, so that a face can be laid thin over a dark that is already there',
    leave: 'the train, the rails, the grown-up asleep',
});
export const sheet = { width: 1240, height: 900, surface: 'canvas', palette: ['ochre', 'vermilion', 'burntSienna', 'crimson', 'ultramarine', 'viridian', 'black', 'white'] };

const GLASS = [150, 74, 850, 536], SILL = 640, LIGHT = [0.52, -0.62, 0.52], S = 262, AT = [352, 398], YAW = 2.25;
const [GX, GY, GW, GH] = GLASS, PANE = box(...GLASS), HILLS = 330;
const CHILD = { age: 8, hair: 'short', part: -0.4, nose: 0.95, ears: 1.1, hairWide: 1.05, open: 1, smile: 0.25 };
const HEAD = headAt(head(CHILD), [0, 0, 0], [YAW, -0.05, 0.05]);
// In the glass the way toward us is the way away: turned about by that much, and as far behind it as the child is before.
const DOUBLE = headAt(head({ ...CHILD, part: 0.4, gaze: [-0.35, 0.1] }), [0, 0, 0], [Math.PI - YAW, -0.05, -0.05]);
const RIGHT = [0.5, 0.88, -0.02], LEFT = [-0.52, 0.9, 0.1];
const PALM = handAt(hand({ side: 1, pose: 'press', slim: 1.12, name: 'skin hand' }), [1.12, 0.36, -0.5], { along: [0.12, -1, -0.05], back: [0.05, 0.05, 1], size: 0.62 });
let made = null;
const seen = () => (made ??= {
    child: solid([...HEAD.parts, ...trunk(LEFT, RIGHT, [-0.1, 2.6, 0.1], { name: 'sleeper', build: 0.84, waist: 1.1 }), ...arm(RIGHT, reach(RIGHT, PALM.to([0, 0.02, 0]), [0.92, 0.8], [0.5, 1, 0.2]), PALM.to([0, 0.02, 0]), { name: 'sleeper', thick: [0.24, 0.19, 0.12] }), ...PALM.parts], { at: AT, scale: S, cells: 250, within: [0, 0, 1240, 900] }),
    double: solid(DOUBLE.parts, { at: [815, 352], scale: S * 0.86, cells: 200 }),
});
const TUMBLER = turned(1002, [[586, 32], [640, 29], [690, 27], [696, 26]], { flat: 0.24 }), CURTAIN = [[1066, -10], [1250, -10], [1250, 910], [1108, 910], [1086, 620], [1100, 380], [1060, 160]];
const TABLE = [[760, 676], [1250, 664], [1250, 742], [716, 760]];
const crest = (x) => HILLS + 34 * waver(x / 190, 3) + 12 * waver(x / 60, 5) - 30 * Math.exp(-(((x - 860) / 170) ** 2));
// The village: windows [x, y, how wide], the near ones drawn out by the speed.
const LIGHTS = Array.from({ length: 34 }, (_, i) => { const t = chance(i, 1); return [GX + 40 + (GW - 60) * (0.32 + 0.66 * chance(i, 2) ** 0.8), crest(500) + 32 + 116 * t ** 1.4, 4 + 60 * t ** 2.2 * (0.4 + chance(i, 3)), i]; }).filter(([x, y], i) => chance(i, 4) > 0.25 + 0.4 * waver(x / 80, 6));

export function plan() {
    const at = createPlan(sheet), { child, double } = seen();
    at.guide(at.thirds()); at.guide([child.place(HEAD.to([0, 0.05, 0.3])).slice(0, 2), double.place(DOUBLE.to([0, 0.05, 0.3])).slice(0, 2)], { name: 'child to glass' });
    at.shape('compartment', box(0, 0, 1240, 900), { color: '#6a4a38' });
    at.shape('night', PANE, { color: '#1c2738' });
    at.shape('land', [[GX, crest(GX)], ...Array.from({ length: 22 }, (_, i) => [GX + (i + 1) * GW / 22, crest(GX + (i + 1) * GW / 22)]), [GX + GW, GY + GH], [GX, GY + GH]], { color: '#121a24', edges: 'soft' });
    at.shape('face in the glass', double.outlines('skin')[0], { color: '#6f6058', edges: 'soft' });
    at.shape('hair in the glass', double.outlines('hair')[0], { color: '#2c2b32', edges: 'lost' });
    at.shape('curtain', CURTAIN, { color: '#7a3530', edges: 'soft' });
    at.shape('table', TABLE, { color: '#b58252' });
    at.shape('glass of tea', TUMBLER, { color: '#a8622e', edges: 'soft' });
    at.shape('child', child.outlines('sleeper')[0], { color: '#8f9a9c' });
    at.shape('head', child.outlines('hair')[0], { color: '#6b4128', edges: 'soft' });
    at.shape('hand', child.outlines('skin hand')[0], { color: '#d29a74' });
    return at;
}

export function paint(p) {
    const at = plan(), { child: s, double: d } = seen();
    underpaint(p, '#3c2f2e', { how: 'flat', medium: 'gouache' });
    at.sketch(p, { only: ['night', 'child', 'head', 'hand', 'table', 'face in the glass'], paint: { ochre: 0.6, white: 0.4 }, press: 0.6, twice: false });

    // Outside: blue that is lighter at the hills' edge, and the land under it nearly black, drawn out level by the speed.
    p.use({ medium: 'oil', brush: 'flat', layer: 'night', thick: 0.35, gloss: 0.4 });
    grade(p, PANE, (x, y) => { const c = crest(x); return y < c ? between(['#141d2e', '#1d2b41', '#31465c', '#566a74'], (y - GY) / (c - GY)) : between(['#1a242d', '#111820', '#0c1117'], (y - c) / 260 + 0.06 * waver(y / 9, 4)); }, { size: 26, angle: 0.01, long: 6, stray: 0.03, broken: 0.014, name: 'night' });
    p.passage('trees going by', () => { for (let i = 0; i < 26; i++) { const x = GX + 10 + (GW - 100) * chance(i, 11), y = crest(x) + 60 + 130 * chance(i, 12), l = 60 + 170 * chance(i, 13); p.brush([[x, y], [Math.min(GX + GW - 8, x + l), y + 2]], ['#0a0e13', '#1d2a30', '#0f161b'][i % 3], { size: 9 + 16 * chance(i, 14), manner: 'sweep', load: 0.8 }); } });
    p.passage('the village', () => {
        for (const [x, y, l, i] of LIGHTS) { const c = ['#f7cf7a', '#e8a64e', '#ffe9b4', '#c98a4a'][i % 4], e = Math.min(GX + GW - 6, x + l); if (l > 20) { p.brush([[x - 6, y], [e + 14 < GX + GW ? e + 14 : e, y + 1]], '#6b4a30', { brush: 'round', size: 7, manner: 'press and lift', load: 0.6 }); p.brush([[x, y], [e, y + 1]], c, { brush: 'round', size: 4.4, manner: 'press and lift' }); } else p.brush([[x, y], [x + Math.max(1, l * 0.5), y]], c, { brush: 'round', size: 4 + 2 * chance(i, 5), manner: 'dab' }); }
    });
    p.dry();

    // The face in the glass, thin: five tones, none of them light, with the land showing through at its dark side.
    p.use({ medium: 'oil', brush: 'filbert', layer: 'reflection', thick: 0.35, gloss: 0.4 });
    const ghost = ['#191f29', '#332f34', '#594a46', '#876b5b', '#b39479'], shade = ['#12161e', '#1a1c24', '#2a262a', '#40352f', '#63503f'], dl = [0.45, -0.6, 0.55], part = d.combed({ from: DOUBLE.to(DOUBLE.marks.parting) });
    paintParts(p, d, { skin: { tones: ghost, size: 14 }, hair: { tones: shade, size: 15, along: part } }, { light: dl, name: 'the face in the glass' });
    paintFace(p, d, DOUBLE, { skin: ghost, lip: '#7a4b45', iris: '#2a2523', white: '#8d8378', hair: '#221d20', dark: '#101218', light: dl });
    paintHair(p, d, 'hair', shade, { way: part, light: dl, n: 40, size: 8, wisps: 5, seed: 3, edge: false });
    p.dry();
    // The night comes over it again a little, and a few of the lights go through it.
    glaze(p, d.outlines()[0].filter((_, i) => i % 2 === 0), { ultramarine: 1, black: 0.4 }, { much: 0.13, soft: 26, layer: 'reflection' });
    p.passage('lights through it', () => { for (const [x, y, l, i] of LIGHTS) if (within(d.outlines()[0], x, y) && i % 2) p.brush([[x, y], [x + l * 0.6 + 2, y + 1]], '#c89a5c', { brush: 'round', size: 3.6, manner: 'press and lift', load: 0.6 }); });

    // The wall round the window, lit from the right, and the frame's own thickness.
    p.use({ medium: 'oil', brush: 'flat', layer: 'compartment', thick: 0.6 });
    const wall = (x, y) => between(['#a87750', '#85593e', '#5d4034', '#3c2c2a'], Math.hypot((x - 1180) / 1250, (y - 120) / 1150) * 1.05);
    for (const [i, o] of [box(-30, -30, 1300, GY + 6), box(-30, GY - 6, GX + 8, 860), box(GX + GW - 8, GY - 6, 300, 860), box(GX - 20, GY + GH - 6, GW + 40, 330)].entries()) grade(p, o, wall, { size: 34, angle: i === 1 || i === 2 ? 1.55 : 0.02, long: 4, stray: 0.06, seed: i + 1, name: 'wall' });
    p.passage('frame', () => {
        const [a, b, c, e] = PANE, o = { manner: 'draw evenly', reach: 9000 };
        for (const l of [[a, b], [b, c], [c, e], [e, a]]) p.brush(l, '#2a2021', { ...o, size: 22 });
        p.brush([[a[0] - 14, a[1] - 13], [b[0] + 14, b[1] - 13]], '#8f6a4a', { ...o, size: 9 }); p.brush([[a[0] - 13, a[1]], [e[0] - 13, e[1]]], '#b98a5c', { ...o, size: 8 });
        p.brush([[e[0] - 10, e[1] + 12], [c[0] + 10, c[1] + 12]], '#d9a468', { ...o, size: 9 }); p.brush([[a[0] + 8, 122], [b[0] - 8, 122]], '#4a3a34', { ...o, size: 7 });
    });
    p.use({ medium: 'oil', brush: 'flat', layer: 'table', thick: 0.8 });
    blockIn(p, [[-20, SILL + 40], [720, SILL + 60], [720, 920], [-20, 920]], ['#3f3a34', '#4a433a', '#36322f'], { size: 44, angle: 0.4, name: 'seat' });
    grade(p, TABLE, (x) => between(['#8f6440', '#c08a56', '#e0b07a'], (x - 716) / 500), { size: 16, angle: -0.02, long: 5, stray: 0.03, name: 'table' });
    p.brush([[716, 764], [1250, 746]], '#4a3022', { size: 13, manner: 'draw evenly', reach: 9000 });
    blockIn(p, ellipse(946, 712, 62, 11), '#7a5232', { size: 10, angle: 0, name: 'shadow of the glass' });
    // Tea: the light goes through it, and is warmest low down on the side away from the lamp.
    p.use({ medium: 'oil', brush: 'filbert', layer: 'tea' });
    grade(p, TUMBLER, (x, y) => (y < 606 ? between(['#8a8478', '#b0a48e'], (x - 970) / 64) : between(['#ef9f4a', '#b8622a', '#7a3a1c'], Math.hypot((x - 988) / 40, (y - 676) / 90))), { size: 8, angle: 1.5, long: 3, stray: 0.05, name: 'tea' });
    p.brush(ellipse(1002, 586, 32, 8), '#e9dcc0', { brush: 'round', size: 3, manner: 'draw evenly' }); p.brush([[1026, 594], [1024, 640], [1021, 684]], '#fff2d4', { brush: 'round', size: 4.5, manner: 'press and lift' }); p.brush(ellipse(1002, 608, 30, 6, { from: 0, to: Math.PI, points: 9 }), '#ffc87e', { brush: 'round', size: 3, manner: 'draw evenly' });
    p.brush([[1000, 640], [1014, 590], [1030, 548]], '#cfc4ac', { brush: 'round', size: 4, manner: 'draw evenly' });
    p.use({ medium: 'oil', brush: 'filbert', layer: 'curtain' });
    model(p, CURTAIN, ['#30161a', '#5a2424', '#8a3b32', '#b9604a'], { size: 26, light: [0.3, -0.4, 0.6], cover: 1.9, along: () => 1.57, name: 'curtain' });
    p.passage('its folds', () => { for (let i = 0; i < 9; i++) { const u = chance(i, 21), x = 1084 + 150 * u; p.brush([[x - 12 * (1 - u), 0], [x + 10 * waver(i, 3), 380 + 60 * chance(i, 22)], [x + 20 * u, 900]], i % 3 ? '#2b1418' : '#c4705a', { brush: 'round', size: i % 3 ? 17 : 8, manner: 'press and lift' }); } });

    // The child, warm against the blue: striped sleep things, hair from the crown, one hand flat on the glass.
    p.use({ medium: 'oil', brush: 'filbert', layer: 'child', thick: 1, gloss: 0.4 });
    const cloth = ['#2b3036', '#545c62', '#86908f', '#bcbfb2', '#efe4c8'], skin = ['#40221c', '#83492f', '#c1825a', '#e9b185', '#ffe2bb'], hair = ['#1c100d', '#3d2116', '#6d3f24', '#a96f3e', '#e6b06e'], way = s.combed({ from: HEAD.to(HEAD.marks.crown) });
    paintParts(p, s, { sleeper: { tones: cloth, size: 28 } }, { light: LIGHT, name: 'sleep things' });
    p.passage('stripes', () => {
        // Down the back and round with it: they bend where the cloth does.
        for (let k = -4; k < 6; k++) { const line = []; for (let y = 580; y < 896; y += 22) { const x = AT[0] - 10 + k * (30 + (y - 580) * 0.03) + 5 * waver(y / 70, k + 8), f = s.on(x, y) === 'sleeper' ? s.facing('sleeper')(x, y) : null; if (f) line.push([x + f[0] * 9, y]); } if (line.length > 3) p.brush(line, k > 1 ? '#6f86a0' : '#465a74', { brush: 'round', size: 7, manner: 'stroke' }); }
    });
    folds(p, s, 'sleeper', s.place(RIGHT).slice(0, 2), { toward: 2.1, spread: 0.35, n: 2, length: 210, size: 13, tones: cloth, light: LIGHT, seed: 3 });
    bendFolds(p, s, 'sleeper', [RIGHT, reach(RIGHT, PALM.to([0, 0.02, 0]), [0.92, 0.8], [0.5, 1, 0.2]), PALM.to([0, 0.02, 0])], { thick: 0.19, tones: cloth, light: LIGHT, seed: 6 });
    paintParts(p, s, { skin: { tones: skin, size: 13 }, hair: { tones: hair, size: 17, along: way } }, { light: LIGHT, name: 'head and hand' });
    paintHair(p, s, 'hair', hair, { way, light: LIGHT, n: 95, size: 10, wisps: 6, wave: 0.35, seed: 5 });
    paintHand(p, s, PALM, { skin, light: LIGHT });
    p.passage('collar', () => { const [x, y] = s.place([0, 0.78, 0.3]); p.brush([[x - 74, y + 4], [x - 6, y + 26], [x + 70, y + 2]], '#d9d4bf', { size: 20, manner: 'draw evenly' }); });
    // The lamp along the edges, and breath on the glass by the hand.
    p.use({ medium: 'impasto', brush: 'round', layer: 'light' });
    rim(p, s.outlines('hair')[0], '#f8cd8c', { light: [0.75, -0.65], size: 6, least: 0.66, seed: 4, name: 'lamp on the hair' });
    rim(p, s.outlines('sleeper')[0], '#fff0d2', { light: [0.5, -0.85], size: 7, least: 0.75, seed: 5, name: 'and on the shoulder' });
    rim(p, s.outlines('skin hand')[0], '#ffe8c4', { light: [0.75, -0.6], size: 4, least: 0.7, seed: 6, name: 'and on the fingers' });
}
