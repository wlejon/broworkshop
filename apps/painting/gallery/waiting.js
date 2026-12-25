// A dog waiting at a door, in pastel on a dark ground: the last sun comes through the glass, over the floor and
// round the edge of him. Everything else in the hall is one quiet dark.
import { commission } from '/lib/paint/commission.js';
import { box, createPlan } from '/lib/paint/plan.js';
import { blockIn, dabs, glints, grade, model, rim, underpaint } from '/lib/paint/passage.js';
import { form, within } from '/lib/paint/form.js';
import { between } from '/lib/paint/palette.js';
import { beast, paintFur, paintMuzzle } from '/lib/paint/animals.js';
import { carried, paintParts, solid } from '/lib/paint/solid.js';
import { chance, waver } from '/lib/draw/line.js';

export const title = 'Waiting at the door';
export const brief = commission('A dog waiting at a door.', {
    moment: 'he has heard something on the path, and has lifted his head; nobody has come yet',
    place: 'the hall of a house: a door with panes, a mat, a lead on its hook and a pair of boots',
    light: 'low sun through the panes of the door, on the floor and along his back; the hall is dark',
    eye: 'as low as he is, a few steps behind him',
    focus: ['dog'],
    values: 'hall dark, floor and dog middle, the panes and their light on the floor lightest, behind his head',
    medium: 'pastel, which is good for fur and for light through dust',
    leave: 'the people; whoever is coming',
});
export const sheet = { width: 1160, height: 960, surface: 'paper', tooth: 0.85, palette: ['lemon', 'ochre', 'vermilion', 'burntSienna', 'umber', 'ultramarine', 'black', 'white'] };

const FLOOR = 742, DOOR = [622, 70, 332, FLOOR - 70], LIGHT = [0.72, -0.5, -0.12], FRONT = [0.7, -0.62, 0.36];
// Six panes, above; two boarded panels below.
const PANES = [0, 1, 2].flatMap((j) => [0, 1].map((i) => box(DOOR[0] + 44 + i * 128, DOOR[1] + 42 + j * 112, 114, 98)));
// What they throw on the floor: the same six, drawn out toward us and to the left.
const onFloor = ([x, y]) => { const t = (y - DOOR[1] - 42) / 322; return [x - 60 - 400 * (1 - t) * 0.72 + (x - 790) * 0.25 * (1 - t), FLOOR + 26 + (1 - t) * 168]; };
const POOLS = PANES.map((o) => o.map(onFloor));
const HIM = carried(beast({ kind: 'dog', pose: 'sit', look: [0.18, -0.26, 0.1], muzzle: 0.95, stout: 0.95 }), { turn: [1.86, 0, 0] });
let made = null;
const dog = () => (made ??= solid(HIM.parts, { at: [500, 846], scale: 442, cells: 230 }));
const BOOTS = [form([[[1016, 690, 26], [1018, 760, 26]], [[1018, 776, 20], [1060, 784, 17]]], { round: 12, step: 5 }), form([[[1078, 700, 25], [1076, 766, 25]], [[1078, 784, 20], [1122, 794, 17]]], { round: 12, step: 5 })];
const COAT = form([[[1066, 214, 22], [1060, 330, 50], [1056, 480, 58]], [[1030, 250, 20], [1010, 380, 20]]], { round: 26, step: 7 });

export function plan() {
    const at = createPlan(sheet), s = dog();
    at.guide(at.thirds()); at.guide([[...PANES[0][0]], [...POOLS[0][0]]], { name: 'light' });
    at.shape('wall', box(0, 0, 1160, FLOOR), { color: '#3a3f42' });
    at.shape('floor', box(0, FLOOR, 1160, 960 - FLOOR), { color: '#5a4334', edges: 'soft' });
    at.shape('door', box(...DOOR), { color: '#39504c' });
    PANES.forEach((o, i) => at.shape(`pane ${i + 1}`, o, { color: ['#ffe3a0', '#ffdf98', '#fdd588', '#fbcf80', '#eebb6c', '#e9b566'][i] }));
    POOLS.forEach((o, i) => at.shape(`light on the floor ${i + 1}`, o, { color: '#d9a15e', edges: 'soft' }));
    at.shape('coat', COAT, { color: '#2a2d31', edges: 'soft' });
    BOOTS.forEach((o, i) => at.shape(`boot ${i + 1}`, o, { color: '#2a221f' }));
    at.shape('dog', s.outlines()[0], { color: '#8a5a38', edges: 'soft' });
    return at;
}

export function paint(p) {
    const at = plan(), s = dog(), him = s.outlines()[0], off = (x, y) => !within(him, x, y);
    underpaint(p, '#3b3634', { how: 'flat', medium: 'gouache' });
    at.sketch(p, { only: ['door', 'dog', 'coat', 'boot 1', 'boot 2'], medium: 'charcoal', paint: { black: 0.8 }, size: 5, press: 0.7, twice: false });

    // The hall: cool dark, a little warmer round the door, where light leaks.
    p.use({ medium: 'pastel', brush: 'chisel', layer: 'hall', tooth: 0.45 });
    grade(p, box(-30, -30, 1220, FLOOR + 34), (x, y) => between(['#6a5c4c', '#4a4a48', '#33393e', '#262b31'], Math.hypot((x - 790) / 620, (y - 300) / 620) + 0.05 * waver(x / 50, 2)), { size: 40, angle: 1.2, long: 3, stray: 0.4, broken: 0.03, name: 'wall' });
    grade(p, box(-30, FLOOR, 1220, 250), (x, y) => between(['#8a6243', '#664a38', '#46352d', '#2f2725'], Math.hypot((x - 640) / 640, (y - 770) / 230)), { size: 30, angle: 0.02, long: 5, stray: 0.05, name: 'floor' });
    p.passage('joints of the floor', () => { for (const [y, a] of [[766, 1], [800, 2], [846, 3], [908, 4]]) for (let x = -40 + 160 * chance(a, 1); x < 1180; x += 170 + 220 * chance(x, a)) p.brush([[x, y], [x + 100 + 120 * chance(x, a, 1), y + 1]], '#30251f', { brush: 'lead', size: 4 + a, manner: 'press and lift' }); });
    p.brush([[-20, FLOOR - 13], [610, FLOOR - 13]], '#232628', { size: 26, manner: 'draw evenly', reach: 9000 }); p.brush([[966, FLOOR - 13], [1180, FLOOR - 13]], '#232628', { size: 26, manner: 'draw evenly', reach: 9000 });

    // The door, and the evening in its panes: brightest above, where the sky is, garden below.
    p.use({ medium: 'pastel', brush: 'chisel', layer: 'door' });
    blockIn(p, box(DOOR[0] - 22, DOOR[1] - 22, DOOR[2] + 44, DOOR[3] + 22), ['#2a3533', '#26302f'], { size: 26, angle: 1.55, name: 'frame' });
    blockIn(p, box(...DOOR), ['#39504c', '#3f5853', '#354a47'], { size: 30, angle: 1.55, name: 'door' });
    for (const x of [DOOR[0] + 42, DOOR[0] + 172]) { const o = box(x, 470, 118, 218); blockIn(p, o, ['#304441', '#334845'], { size: 20, angle: 1.55, name: 'panel' }); p.brush([[x, 688], [x, 470], [x + 118, 470]], '#1d2a29', { size: 6, manner: 'draw evenly', corners: true }); p.brush([[x + 118, 474], [x + 118, 688], [x + 4, 688]], '#6d8179', { size: 4, manner: 'draw evenly', corners: true }); }
    PANES.forEach((o, i) => grade(p, o, (x, y) => { const v = (y - DOOR[1] - 42) / 322, hedge = 0.62 + 0.09 * waver(x / 26, 8); return v > hedge ? between(['#c08a4c', '#8f7044'], (v - hedge) * 3) : between(['#fff3cc', '#ffe3a0', '#f8c878'], v * 1.5); }, { size: 19, angle: 0.3, long: 2.6, stray: 0.3, broken: 0.012, seed: i + 1, name: 'evening' }));
    p.passage('bars', () => { for (const [i, o] of PANES.entries()) { const [a, b, c, d] = o; p.brush([d, a, b], '#22302e', { size: 6, manner: 'draw evenly', corners: true }); p.brush([[b[0], b[1] + 3], [c[0], c[1]], [d[0] + 3, d[1]]], i % 2 ? '#a88a58' : '#c09a60', { brush: 'lead', size: 4, manner: 'draw evenly', corners: true }); } });
    p.brush([[918, 446], [918, 484]], '#1b1f1f', { size: 13, manner: 'draw evenly' }); p.brush([[896, 452], [926, 451]], '#d9b069', { brush: 'round', size: 9, manner: 'press and lift' });

    // What hangs by it, and what stands there: all of it nearly the wall's own dark.
    p.use({ medium: 'pastel', brush: 'chisel', layer: 'by the door' });
    p.brush([[990, 190], [1150, 188]], '#4a3a30', { size: 15, manner: 'draw evenly' });
    model(p, COAT, ['#17191d', '#24282d', '#363b40', '#54534e'], { size: 20, light: [-0.7, -0.2, 0.4], cover: 2, along: () => 1.6, name: 'coat' });
    p.brush([[1008, 196], [1000, 300], [1006, 420], [986, 446], [978, 414], [994, 330], [1010, 204]], '#8f3f2e', { brush: 'round', size: 7, manner: 'draw evenly' }); p.brush([[983, 446], [985, 462]], '#d8c08a', { brush: 'round', size: 7, manner: 'press and lift' });
    BOOTS.forEach((o, i) => model(p, o, ['#15110f', '#2c211c', '#4f3a2c', '#9a7048'], { size: 11, light: [-0.75, -0.3, 0.3], cover: 2.2, seed: i, name: 'a boot' }));
    blockIn(p, [[606, 752], [972, 752], [1010, 796], [588, 796]], ['#4a3d33', '#54463a', '#40352e'], { size: 18, angle: 0.01, name: 'mat' });

    // The panes again on the floor, drawn out and losing their edges as they come.
    p.use({ medium: 'pastel', brush: 'chisel', layer: 'sun', tooth: 0.55 });
    POOLS.forEach((o, i) => { blockIn(p, o, i < 2 ? ['#d09a5c', '#c68f54'] : i < 4 ? ['#e2ae69', '#d9a25e'] : ['#f2c67f', '#e9b86e'], { size: 15, angle: 0.02, bleed: i < 2 ? 5 : 0, loose: 0.5, seed: i + 2, name: 'sun on the floor' }); });
    // His shadow lies along it toward us.
    blockIn(p, form([[[480, 852, 46], [372, 886, 54], [232, 930, 50]]], { round: 24 }), ['#3b2c26', '#33271f', '#432f27'], { size: 26, angle: -0.25, edge: false, loose: 0.6, name: 'his shadow' });

    // Him: the form, then his coat over it the way it lies, then the light round his edge.
    p.use({ medium: 'pastel', brush: 'chisel', layer: 'dog', tooth: 0.45 });
    const brown = ['#1f1512', '#46291c', '#7c4a2c', '#b47843', '#edb970'], way = s.combed({ from: HIM.to(HIM.marks.brow) }), pale = ['#4a372c', '#8a6a50', '#b99a78', '#dcc4a0', '#fbe8c4'], chest = HIM.to(HIM.marks.neck);
    paintParts(p, s, { fur: { tones: brown, size: 20, along: way }, nose: { tones: ['#0d0b0b', '#1a1615', '#3a3230', '#7a6a62'], size: 6 } }, { light: FRONT, shadow: 0.7, name: 'the dog' });
    const breast = s.place(chest);
    paintFur(p, s, ['fur', 'fur head', 'fur ear'], {
        tones: brown, light: FRONT, way: (x, y) => { const a = way(x, y); return y > breast[1] + 30 ? a * 0.35 + 1.5 * 0.65 : a; }, every: 10.5, size: 5, length: 27, seed: 4, brush: 'lead',
        // (A white breast, no straight edge to it.)
        marks: (x, y) => (Math.hypot((x - breast[0] - 34) / 46, (y - breast[1] - 116) / 120) + 0.2 * waver(y / 13, 3) < 0.85 ? pale : null), name: 'his coat',
    });
    p.use({ medium: 'gouache', brush: 'round', layer: 'dog' });
    paintMuzzle(p, s, HIM, { iris: '#7a4a22', nose: '#a88a72', shine: '#fff2cf', light: FRONT });
    p.passage('collar', () => { const [x, y] = breast; p.brush([[x - 52, y + 8], [x - 18, y + 34], [x + 22, y + 36], [x + 46, y + 18]], '#9a3a2c', { size: 13, manner: 'draw evenly' }); p.brush([[x + 14, y + 46]], '#e8c477', { size: 10, manner: 'dab' }); });
    p.use({ medium: 'pastel', brush: 'lead', layer: 'edge light', tooth: 0.4 });
    rim(p, him, '#ffd68a', { light: [LIGHT[0], LIGHT[1]], size: 5, least: 0.55, where: (x, y) => y < 800, seed: 3, name: 'sun round him' });
    glints(p, s.outlines('fur')[0], ['#f7cf8c', '#e9b36a'], { light: FRONT, facing: s.facing('fur'), n: 9, size: 6, length: 5, least: 0.86, seed: 5, name: 'and on his shoulder' });
    // Dust in the light, not much of it, and none in front of him.
    dabs(p, [[640, 150], [900, 150], [620, 900], [260, 900]], ['#f3d49a', '#d9b67c'], { size: 3, every: 40, long: 0, gather: 1, vary: 0.8, clear: off, name: 'dust' });
}
