// A grandmother peeling apples, in gouache: window light from the left on white hair and working hands, a blue
// cardigan, and the one bright red of the fruit. Hands, knife and apple are one solid, so each covers what it should.
import { commission } from '/lib/paint/commission.js';
import { box, createPlan, ellipse, turned } from '/lib/paint/plan.js';
import { blockIn, dabs, glaze, glints, grade, model, rim, scumble, underpaint } from '/lib/paint/passage.js';
import { disc, form } from '/lib/paint/form.js';
import { between, tonesOf } from '/lib/paint/palette.js';
import { arm, bendFolds, folds, hand, handAt, paintHand, reach, trunk } from '/lib/paint/people.js';
import { head, headAt, paintFace, paintHair } from '/lib/paint/head.js';
import { ball, limb, paintParts, solid } from '/lib/paint/solid.js';
import { chance, waver } from '/lib/draw/line.js';

export const title = 'Peeling apples';
export const brief = commission('A grandmother peeling apples.', {
    moment: 'the peel has nearly come off in one piece, and she is pleased with it',
    place: 'a kitchen table by a window: a bowl of apples, a board, a jug on a shelf',
    light: 'a window on the left, on her hair, one cheek and the hands; the wall to the right goes dim',
    eye: 'across the table from her, at the height of her eyes',
    focus: ['face', 'hands'],
    values: 'cardigan and right of the wall dark, table middle, hair and window light',
    medium: 'gouache: clear flat shapes, and light over dark for white hair',
    leave: 'the rest of the kitchen; how many apples there are still to do',
});
export const sheet = { width: 1000, height: 1120, surface: 'board', palette: ['lemon', 'ochre', 'vermilion', 'crimson', 'burntSienna', 'ultramarine', 'viridian', 'white'] };

const LIGHT = [-0.68, -0.48, 0.55], AT = [508, 492], S = 212, TABLE = 838;
const HER = headAt(head({ age: 78, hair: 'bun', part: 0.15, nose: 1.05, noseWide: 1.05, wide: 1.02, full: 0.35, smile: 0.65, open: 0.6, gaze: [-0.2, 0.9], lips: 0.75, ears: 1.05 }), [-0.04, -0.93, 0.24], [-0.4, 0.34, -0.06]);
// Her right hand has the knife, her left the apple from beneath.
const KNIFE = handAt(hand({ side: 1, pose: 'pinch', old: 0.8 }), [-0.6, 1.2, 1.25], { along: [0.82, 0.3, 0.3], back: [-0.15, -0.5, 0.85] });
const HOLD = handAt(hand({ side: -1, pose: 'hold', old: 0.8 }), [0.52, 1.42, 1.15], { along: [-0.82, 0.3, 0.42], back: [0.32, 0.62, 0.7] });
const APPLE = [0.02, 1.36, 1.3];
let made = null;
function sits() {
    if (made) return made;
    const right = [-0.64, 0.06, 0], left = [0.62, 0.06, 0], cloth = (from, h, bend) => { const to = h.to([0, 0.02, 0]); return arm(from, reach(from, to, [1.26, 1.05], bend), to, { name: 'wool', thick: [0.3, 0.26, 0.15], hang: 0.04 }); };
    return made = {
        body: solid([...HER.parts, ...trunk(right, left, [0, 2.4, -0.05], { name: 'wool', build: 1.04, waist: 1.1 }), ...cloth(right, KNIFE, [-1, 0.7, -0.1]), ...cloth(left, HOLD, [1, 0.7, -0.1])], { at: AT, scale: S, cells: 240, within: [0, 0, 1000, 960] }),
        // (With the ends of her sleeves, which come over the wrists.)
        hands: solid([...KNIFE.parts, ...HOLD.parts, ...[KNIFE, HOLD].map((h) => limb([[...h.to([0, -0.34, 0]), 0.15], [...h.to([0, -0.06, 0]), 0.125]], { name: 'wool' })), ball(APPLE, [0.2, 0.185, 0.2], { name: 'apple' })], { at: AT, scale: S, cells: 170 }),
    };
}
const apple = (x, y, r, seed) => form([[x - r * 0.24, y, r * 0.8], [x + r * 0.24, y, r * 0.8], [x, y + r * 0.2, r * 0.76]], { round: r * 0.3, step: Math.max(4, r / 8) }).map(([u, v]) => [u + 1.5 * waver(v / 12, seed), v]);
const BOWL = turned(214, [[884, 146], [916, 140], [968, 106], [1000, 66], [1012, 62]], { flat: 0.2 });
const FRUIT = [[126, 868, 45], [206, 846, 50], [290, 862, 46], [168, 890, 44], [252, 892, 45]].map(([x, y, r], i) => apple(x, y, r, i));
const DONE = [[728, 962, 47], [826, 976, 45]].map(([x, y, r], i) => apple(x, y, r, i + 9)), BOARD = [[640, 940], [912, 928], [962, 1046], [636, 1062]];
const WINDOW = [[-10, 70], [128, 96], [128, 560], [-10, 590]], JUG = turned(842, [[206, 25], [232, 22], [262, 38], [304, 44], [334, 30], [342, 30]], { flat: 0.18 });

export function plan() {
    const at = createPlan(sheet), { body, hands } = sits();
    at.guide(at.thirds()); at.guide([body.place(HER.to([0, 0.02, 0.3])).slice(0, 2), hands.place(APPLE).slice(0, 2)], { name: 'she looks' });
    at.shape('wall', box(0, 0, 1000, 850), { color: '#a29a7c' });
    at.shape('dim wall', [[640, 0], [1000, 0], [1000, 850], [700, 850]], { color: '#6d6c5e', edges: 'lost' });
    at.shape('window', WINDOW, { color: '#e9eee6' });
    at.shape('jug', JUG, { color: '#8fa0a0' });
    at.shape('cardigan', body.outlines('wool')[0], { color: '#43587a' });
    at.shape('face', body.outlines('skin')[0], { color: '#cf9c7e' });
    at.shape('hair', body.outlines('hair')[0], { color: '#cfcac0', edges: 'soft' });
    at.shape('table', [[-10, TABLE], [1010, TABLE], [1010, 1130], [-10, 1130]], { color: '#b48a5c' });
    at.shape('bowl', BOWL, { color: '#c9cbbf' });
    FRUIT.slice(0, 3).forEach((o, i) => at.shape(`apple ${i + 1}`, o, { color: '#a83a2c' }));
    at.shape('board', BOARD, { color: '#8f6540' });
    DONE.forEach((o, i) => at.shape(`peeled ${i + 1}`, o, { color: '#e6d49a' }));
    // (Both hands and what they hold, as one: that is how they are seen first.)
    at.shape('hands', hands.outlines()[0], { color: '#c98f70' });
    return at;
}

export function paint(p) {
    const at = plan(), { body: s, hands: t } = sits();
    underpaint(p, '#a88f68', { how: 'flat', medium: 'gouache' });
    at.sketch(p, { only: ['window', 'cardigan', 'face', 'hair', 'table', 'bowl', 'board', 'hands'], paint: { burntSienna: 0.7, ultramarine: 0.3 }, press: 0.8, twice: false });

    p.use({ medium: 'gouache', brush: 'flat', layer: 'room' });
    grade(p, box(-30, -30, 1060, TABLE + 40), (x, y) => between(['#d3cba6', '#b0a784', '#87836c', '#5f5f55', '#4f5150'], Math.hypot((x + 20) / 1040, (y - 330) / 1500)), { size: 54, angle: 0.8, long: 2.6, stray: 0.4, broken: 0.022, name: 'wall' });
    blockIn(p, WINDOW, ['#eef2ea', '#e4ebe4', '#f5f4e6'], { size: 34, angle: 1.4, name: 'window' });
    p.passage('its frame', () => { for (const [a, b, z] of [[[136, 84], [136, 574], 20], [[-10, 330], [128, 322], 11], [[58, 84], [58, 574], 9]]) p.brush([a, b], '#8d8a74', { size: z, manner: 'draw evenly' }); p.brush([[128, 90], [128, 566]], '#fbf6e2', { brush: 'round', size: 5, manner: 'draw evenly' }); p.brush([[-20, 588], [150, 560]], '#c9c3a4', { size: 24, manner: 'draw evenly' }); });
    p.passage('curtain', () => { for (let i = 0; i < 8; i++) { const x = 146 + i * 9 + 5 * chance(i, 1); p.brush([[x, 30], [x + 10 * waver(i, 2), 300], [x + 14 + 16 * chance(i, 3), 610 - 20 * chance(i, 4)]], ['#c4b48c', '#a8946c', '#dccfa8', '#8f7e5c'][Math.floor(chance(i, 5) * 4)], { brush: 'round', size: 13, manner: 'stroke' }); } });
    // The shelf and what is on it, dim, so that nobody looks there first.
    blockIn(p, box(716, 350, 300, 15), ['#5a4634', '#634d3a'], { size: 9, angle: 0, name: 'shelf' });
    p.brush([[716, 371], [1010, 372]], '#3b322b', { size: 9, manner: 'draw evenly' });
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'room' });
    model(p, JUG, ['#3f4a50', '#657477', '#8d9b98', '#bcc4b8'], { size: 12, light: LIGHT, cover: 2.2, name: 'jug' });
    for (const [x, w, h, c] of [[920, 25, 70, '#7a5236'], [972, 22, 56, '#6b6a48']]) model(p, turned(x, [[350 - h, w * 0.8], [350 - h * 0.75, w], [344, w * 0.95]], { flat: 0.2 }), tonesOf(c, { light: '#d8cfae', high: 0.4 }), { size: 10, light: LIGHT, cover: 2.1, name: 'a jar' });

    // Her: the cardigan's five blues, then the face and neck, and the hair, which is masses of grey with little white.
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'figure' });
    const wool = ['#18202f', '#2b3a55', '#475e82', '#7389a4', '#aebbc4'], skin = ['#4a2822', '#8d5742', '#cb977e', '#efc6b2', '#fee8dc'], white = ['#5c5a5c', '#8b8885', '#b5b1a9', '#dad6cc', '#fbf8ee'];
    paintParts(p, s, { wool: { tones: wool, size: 27 } }, { light: LIGHT, name: 'cardigan' });
    const at3 = (q) => s.place(q).slice(0, 2);
    for (const [i, [h, from, bend]] of [[KNIFE, [-0.64, 0.06, 0], [-1, 0.7, -0.1]], [HOLD, [0.62, 0.06, 0], [1, 0.7, -0.1]]].entries()) { const to = h.to([0, 0.02, 0]); bendFolds(p, s, 'wool', [from, reach(from, to, [1.26, 1.05], bend), to], { thick: 0.26, tones: wool, light: LIGHT, seed: 2 + i * 3 }); }
    folds(p, s, 'wool', at3([-0.42, 0.42, 0.5]), { toward: 1.0, spread: 0.3, n: 2, length: 190, size: 13, tones: wool, light: LIGHT, seed: 8 });
    folds(p, s, 'wool', at3([0.44, 0.5, 0.5]), { toward: 2.0, n: 1, length: 150, size: 12, tones: wool, light: LIGHT, seed: 11 });
    paintParts(p, s, { skin: { tones: skin, size: 13 }, hair: { tones: white, size: 15, along: s.combed({ to: HER.to(HER.marks.knot) }) } }, { light: LIGHT, lost: 3, name: 'head' });
    paintFace(p, s, HER, { skin, lip: '#b06a5a', iris: '#5f7480', hair: '#a19b92', light: LIGHT, blush: { vermilion: 1, crimson: 0.3 }, much: 0.08 });
    paintHair(p, s, 'hair', white, { way: s.combed({ to: HER.to(HER.marks.knot) }), light: LIGHT, n: 80, size: 8, wisps: 6, wave: 0.3, seed: 7 });
    // A collar, and spectacles low on her nose: thin, and the light on one glass.
    p.passage('collar', () => { const [x, y] = at3([-0.02, -0.12, 0.3]); p.brush([[x - 62, y - 4], [x - 34, y + 26], [x - 4, y + 44]], '#e7e2d2', { size: 22, manner: 'draw evenly' }); p.brush([[x + 66, y - 6], [x + 38, y + 26], [x + 4, y + 44]], '#aeb0ab', { size: 22, manner: 'draw evenly' }); });
    p.passage('spectacles', () => {
        const { ex, ey } = HER.marks, put = (x, y, z = 0.4) => at3(HER.to([x, y, z])), o = { brush: 'round', size: 3.4, manner: 'draw evenly' };
        for (const e of [-1, 1]) p.brush([...ellipse(e * ex, ey + 0.055, 0.092, 0.07, { points: 20 }), [e * ex + 0.092, ey + 0.055]].map(([x, y]) => put(x, y, 0.42 - Math.abs(x) * 0.25)), '#5a4a3a', o);
        p.brush([put(-0.045, ey + 0.045, 0.415), put(0, ey + 0.03, 0.43), put(0.045, ey + 0.045, 0.415)], '#5a4a3a', o);
        p.brush([put(-ex - 0.05, ey + 0.08, 0.38), put(-ex - 0.02, ey + 0.02, 0.385)], '#fffdf2', { ...o, size: 4, manner: 'press and lift' });
        const far = [put(ex + 0.09, ey + 0.045, 0.36), put(0.3, ey + 0.02, 0.12)]; p.brush(far, '#5a4a3a', o);
    });

    // The table comes over her lap, and everything on it stands in its own shadow, to the right.
    p.use({ medium: 'gouache', brush: 'flat', layer: 'table' });
    grade(p, box(-30, TABLE, 1060, 320), (x, y) => between(['#dcb684', '#c1935f', '#96693f', '#6b4a32'], Math.hypot((x - 120) / 1150, (y - 940) / 640) * 1.25), { size: 34, angle: 0.02, long: 5, stray: 0.05, broken: 0.02, name: 'table' });
    p.brush([[-20, TABLE], [1020, TABLE]], '#5f4330', { size: 7, manner: 'draw evenly', reach: 9000 });
    for (const o of [form([[[230, 1010, 34], [340, 1006, 40], [452, 994, 22]]], { round: 14 }), form([[[420, 872, 20], [560, 878, 32], [700, 874, 20]]], { round: 14 }), [[640, 1060], [962, 1044], [992, 1066], [676, 1084]]]) blockIn(p, o, ['#6f4c33', '#785338'], { size: 20, angle: 0.02, edge: false, loose: 0.5, name: 'shadow' });
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'things' });
    blockIn(p, ellipse(214, 884, 144, 29), '#5a4a42', { size: 16, angle: 0, name: 'inside the bowl' });
    const red = ['#3a1215', '#78201e', '#b0392b', '#d8694a', '#f6b58c'];
    FRUIT.forEach((o, i) => { model(p, o, i === 2 ? ['#4a3a18', '#7f7428', '#aeb046', '#d3cf78'] : red, { size: 13, light: LIGHT, cover: 2.3, seed: i, name: 'an apple' }); glints(p, o, '#fff0dc', { light: LIGHT, n: 2, size: 7, length: 2.5, least: 0.9, seed: i + 1 }); });
    p.passage('stalks', () => { for (const [x, y] of [[126, 838], [208, 812], [292, 832]]) p.brush([[x, y + 4], [x + 3, y - 8], [x + 10, y - 17]], '#3d2a1c', { brush: 'round', size: 5, manner: 'press and lift' }); });
    // (The near side of the bowl hides their feet.)
    const front = [...ellipse(214, 884, 146, 29, { from: Math.PI, to: 0, points: 22 }), ...BOWL.filter(([, y]) => y > 890)], way = [214, 950];
    front.sort((a, b) => Math.atan2(a[1] - way[1], a[0] - way[0]) - Math.atan2(b[1] - way[1], b[0] - way[0]));
    model(p, front, ['#5f625f', '#8f938c', '#bfc2b6', '#e2e2d4', '#fbf8ea'], { size: 17, light: LIGHT, cover: 2.3, facing: null, name: 'bowl' });
    p.brush(ellipse(214, 885, 146, 29, { from: Math.PI * 0.98, to: 0.02, points: 18 }), '#fdf9ea', { brush: 'round', size: 6, manner: 'draw evenly' });
    p.brush(ellipse(214, 914, 138, 28, { from: Math.PI * 0.95, to: 0.05, points: 18 }), '#5f7ea0', { brush: 'round', size: 7, manner: 'draw evenly' });
    blockIn(p, BOARD, ['#96693f', '#a0734a', '#8a5f3a'], { size: 24, angle: -0.04, name: 'board' });
    p.brush([[636, 1064], [962, 1048]], '#5a3d28', { size: 11, manner: 'draw evenly' });
    DONE.forEach((o, i) => { blockIn(p, form([[[728 + i * 98, 1000 + i * 12, 20], [778 + i * 96, 1002 + i * 12, 14]]], { round: 8 }), '#5f422c', { size: 13, angle: 0, name: 'its shadow' }); model(p, o, ['#8a7040', '#bfa768', '#e2d194', '#f7edc0', '#fffbe6'], { size: 13, light: LIGHT, cover: 2.4, seed: i, name: 'one peeled' }); });

    // Her hands, the apple in them half red and half bare, the knife, and the long peel.
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'hands' });
    paintParts(p, t, { wool: { tones: wool, size: 15 }, apple: { tones: red, size: 11 }, skin: { tones: skin, size: 11 } }, { light: LIGHT, name: 'hands' });
    const [ax, ay] = t.place(APPLE), r = 0.2 * S, bare = (x, y) => t.on(x, y) === 'apple' && y < ay - 4 + (x - ax) * 0.25;
    dabs(p, disc(ax, ay, r * 0.96), ['#f5e8b8', '#e9d79c', '#fbf3d0'], { size: 9, every: 7, long: 1.8, lie: (x) => 0.2 + (x - ax) * 0.012, stray: 0.15, gather: 0, clear: bare, name: 'where it is peeled' });
    paintHand(p, t, KNIFE, { skin, light: LIGHT, nails: '#e9c2a8' }); paintHand(p, t, HOLD, { skin, light: LIGHT, nails: '#e9c2a8' });
    p.passage('knife', () => { const [x, y] = t.place(KNIFE.to(KNIFE.fingers[0][3])); p.brush([[x - 16, y + 4], [x + 6, y - 2]], '#4a3222', { brush: 'round', size: 12, manner: 'draw evenly' }); p.brush([[x + 6, y - 2], [ax + r * 0.35, ay - r * 0.42]], '#9aa3a4', { size: 10, manner: 'press and lift' }); p.brush([[x + 12, y - 6], [ax + r * 0.3, ay - r * 0.52]], '#fbfbf0', { brush: 'round', size: 3, manner: 'press and lift' }); });
    p.passage('peel', () => {
        // One ribbon, that turns as it hangs: its red side, its pale side, and narrow where it goes from one to the other.
        const x = ax - r * 0.7, y = ay + r * 0.1, run = [[x, y, 0.8], [x - 26, y + 22, 1], [x - 14, y + 48, 0.45], [x + 14, y + 58, 0.95], [x + 24, y + 80, 1], [x + 2, y + 102, 0.4], [x - 26, y + 114, 0.9], [x - 30, y + 138, 0.9], [x - 4, y + 152, 0.45], [x + 26, y + 158, 0.8]];
        p.brush(run, '#efdca8', { brush: 'round', size: 15, manner: 'stroke' });
        for (const [a, b] of [[0, 3], [3, 6], [6, 9]]) p.brush(run.slice(a, b).map(([u, v, w]) => [u - 2, v + 2, w]), '#b8402f', { brush: 'round', size: 13, manner: 'press and lift' });
        p.brush(run.slice(3, 5).map(([u, v]) => [u - 4, v - 2]), '#ee9270', { brush: 'round', size: 4, manner: 'press and lift' });
    });
    // Lights, few: the window along hair, cheek and sleeve.
    p.use({ medium: 'gouache', brush: 'round', layer: 'light' });
    rim(p, s.outlines('hair')[0], '#fffdf4', { light: [-0.9, -0.4], size: 6, least: 0.7, seed: 4, name: 'window on her hair' });
    rim(p, s.outlines('wool')[0], '#b9c6cc', { light: [-0.7, -0.7], size: 6, least: 0.75, where: (x, y) => y < 720, seed: 5, name: 'and on her shoulder' });
    scumble(p, [[30, 900], [60, 860], [120, 850], [70, 960], [10, 1010]], '#f0d6a4', { size: 24, angle: 0.05, name: 'sun on the table' });
    glaze(p, box(760, 380, 260, 440), { ultramarine: 1, burntSienna: 0.8 }, { much: 0.14, soft: 90, layer: 'light', around: [] });
}
