// A violinist on stage, in oil: one hard light from the upper left, a dark house, and a red dress. She is built in
// the round (solid.js) in heads, with the violin worked out in its own axes, so that hands, bow and strings meet.
import { commission } from '/lib/paint/commission.js';
import { box, createPlan, ellipse } from '/lib/paint/plan.js';
import { blockIn, dabs, glaze, grade, rim, underpaint } from '/lib/paint/passage.js';
import { disc, form } from '/lib/paint/form.js';
import { between } from '/lib/paint/palette.js';
import { arm, folds, hand, handAt, paintHand, reach, trunk } from '/lib/paint/people.js';
import { head, headAt, paintFace, paintHair } from '/lib/paint/head.js';
import { limb, paintParts, solid } from '/lib/paint/solid.js';
import { chance, waver } from '/lib/draw/line.js';

export const title = 'A violinist on stage';
export const brief = commission('A violinist on stage.', {
    moment: 'the middle of a slow phrase: the bow half way, the eyes nearly shut',
    place: 'a bare stage: boards, a dark curtain, the backs of a few heads',
    light: 'one lamp high on the left, on face, arm and violin; the curtain behind is left dark',
    eye: 'from the front rows, a little below her',
    focus: ['face', 'violin'],
    values: 'curtain and heads dark, dress and boards middle, skin and violin light; the face lightest',
    medium: 'oil, for a form turned in one light and thick lights at the end',
    leave: 'other players, instruments, the hall itself',
});
export const sheet = { width: 960, height: 1240, surface: 'canvas', palette: ['ochre', 'vermilion', 'burntSienna', 'crimson', 'ultramarine', 'viridian', 'black', 'white'] };

const LIGHT = [-0.58, -0.62, 0.52], AT = [430, 452], S = 150, BOARDS = 940;
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);

// The violin: from her shoulder outward and toward us (V), its face up and a little to us (N), W across it.
const V = [0.78, 0.08, 0.62], N = [-0.35, -0.75, 0.56], W = [0.51, -0.654, -0.557], REST = [0.26, -0.42, 0.34];
const on = (u, w = 0, n = 0) => add(add(add(REST, V, u), W, w), N, n);
const HALF = [[0, 0.06], [0.02, 0.25], [0.12, 0.4], [0.32, 0.45], [0.52, 0.38], [0.68, 0.26], [0.86, 0.245], [0.98, 0.33], [1.18, 0.38], [1.38, 0.34], [1.51, 0.2], [1.55, 0.05]];
// The bow lies across it, as W does. Its middle is on the strings.
const STRINGS = on(0.8, 0, 0.14), FROG = add(STRINGS, W, -2), TIP = add(STRINGS, W, 1.35);
const RIGHT = [-0.68, 0.02, 0], LEFT = [0.66, -0.04, 0.08];
const BOWING = handAt(hand({ side: 1, pose: 'bow', slim: 0.92, stub: 0.05 }), add(FROG, [-0.46, -0.3, -0.12]), { along: [0.8, 0.52, 0.2], back: [-0.3, -0.55, 0.78] });
const NECKED = handAt(hand({ side: -1, pose: 'hold', slim: 0.92, stub: 0.05 }), add(on(1.86), N, -0.5), { along: [-0.25, -0.85, 0.42], back: [0.75, -0.1, 0.45] });
const HER = headAt(head({ age: 27, hair: 'low bun', part: 0.5, nose: 1.05, open: 0.45, gaze: [0.3, 0.8], smile: 0, lips: 1.05, wide: 0.96, neck: 0.85 }), [0.03, -0.98, 0.08], [0.48, 0.2, 0.16]);

let made = null;
/** All of it as it stands on the page, worked out once. */
function stands() {
    if (made) return made;
    const wristOf = (h) => h.to([0, 0, 0]), bare = (from, to, bend, name) => arm(from, reach(from, to, [1.36, 1.12], bend), to, { name, thick: [0.2, 0.15, 0.092], blend: 0.08 });
    const body = solid([
        ...HER.parts, ...trunk(RIGHT, LEFT, [0.02, 2.45, 0], { name: 'dress', build: 0.78, waist: 0.76 }),
        limb([[0.02, 2.35, 0, 0.56], [0.06, 3.7, 0.05, 0.82], [0.12, 6, 0.1, 1.3]], { name: 'dress', blend: 0.3 }),
        ...bare(RIGHT, wristOf(BOWING), [-1, 0.2, 0], 'skin right arm'), ...bare(LEFT, wristOf(NECKED), [0.1, 1, 0], 'skin left arm'),
    ], { at: AT, scale: S, cells: 260, within: [0, 0, 960, 1240] });
    const P = (q) => body.place(q).slice(0, 2);
    return made = {
        body, P, bowing: solid(BOWING.parts, { at: AT, scale: S, cells: 110 }), necked: solid(NECKED.parts, { at: AT, scale: S, cells: 110 }),
        violin: [...HALF.map(([u, w]) => P(on(u, w))), ...[...HALF].reverse().map(([u, w]) => P(on(u, -w)))],
        ribs: [...HALF.map(([u, w]) => P(on(u, -w))), ...[...HALF].reverse().map(([u, w]) => P(on(u, -w, -0.17)))],
    };
}
// The house, seen over its heads: no two of a size, and a gap in the row.
const HOUSE = [[70, 1212, 62], [204, 1236, 54], [318, 1204, 58], [652, 1232, 60], [772, 1206, 56], [918, 1222, 66]].map(([x, y, r], i) => form([[x, y - 20, r * 0.72], [[x - r * 1.5, y + 88, r * 0.7], [x + r * 1.5, y + 88, r * 0.7]], [x, y + 28, r * 0.5]], { round: 24, step: 7 }).map(([u, v]) => [u, v + 4 * waver(u / 30, i)]));
const POOL = ellipse(450, 1090, 390, 88);

/** How much of the lamp's own beam is at a place, seen on the dust: it widens as it falls. */
const beam = (x, y) => { const t = (y + 60) / 1200, mid = 150 + 290 * t, half = 60 + 240 * t; return Math.max(0, 1 - Math.abs(x - mid) / half) ** 1.3 * (1 - 0.45 * t); };

export function plan() {
    const at = createPlan(sheet), { body, violin } = stands();
    at.guide(at.thirds()); at.guide([[150, -60], [440, 1100]], { name: 'light' }); at.guide([stands().P(FROG), stands().P(TIP)], { name: 'bow' });
    at.shape('curtain', box(0, 0, 960, BOARDS), { color: '#1f2b33' });
    at.shape('beam', [[110, 0], [210, 0], [660, BOARDS], [170, BOARDS]], { color: '#33434a', edges: 'lost' });
    at.shape('boards', box(0, BOARDS, 960, 300), { color: '#4a3228', edges: 'soft' });
    at.shape('pool of light', POOL, { color: '#a87f55', edges: 'lost' });
    at.shape('dress', body.outlines('dress')[0], { color: '#8a2a2b' });
    at.shape('left arm', body.outlines('skin left arm')[0], { color: '#b07a5a' }); at.shape('right arm', body.outlines('skin right arm')[0], { color: '#cf9a74' });
    at.shape('face', body.outlines('skin')[0], { color: '#d9a582' });
    at.shape('hair', body.outlines('hair')[0], { color: '#4a2c20', edges: 'soft' });
    at.shape('violin', violin, { color: '#b8672f' });
    HOUSE.forEach((h, i) => at.shape(`head in the house ${i + 1}`, h, { color: '#12161b', edges: 'soft' }));
    return at;
}

export function paint(p) {
    const at = plan(), { body: s, P, violin, ribs, bowing, necked } = stands();
    underpaint(p, '#3a2b28', { how: 'flat', medium: 'gouache' });
    at.sketch(p, { only: ['dress', 'left arm', 'right arm', 'face', 'violin'], paint: { ochre: 0.7, white: 0.4 }, twice: false });

    // The dark first, and the beam in it; folds of the curtain only where the beam finds them.
    p.use({ medium: 'oil', brush: 'flat', layer: 'stage', thick: 0.35, gloss: 0.35 });
    grade(p, box(-40, -40, 1040, BOARDS + 50), (x, y) => between(['#161e26', '#22303a', '#3b4d53', '#5a6a68'], beam(x, y) * 0.95 + 0.08 * waver(x / 46, 3)), { size: 46, angle: 1.52, long: 4, stray: 0.05, broken: 0.02, name: 'curtain' });
    p.passage('folds of the curtain', () => { for (let x = -10, i = 0; x < 980; i++) { const top = -20 + 60 * chance(i, 1), foot = BOARDS - 14, b = beam(x, 420); p.brush([[x, top], [x + 6 * waver(i, 2), 460], [x + 10 * waver(i, 4), foot]], b > 0.35 ? '#2a3940' : '#131a21', { brush: 'round', size: 12 + 20 * chance(i, 2), manner: 'drag lightly', press: 1.8, load: 0.7 }); x += 34 + 90 * chance(i, 3); } });
    grade(p, box(-40, BOARDS, 1040, 320), (x, y) => between(['#c79a68', '#9a6c48', '#5a3c2e', '#2c2021'], Math.hypot((x - 450) / 470, (y - 1090) / 150) * 0.75), { size: 30, angle: 0.01, long: 5, stray: 0.03, name: 'boards' });
    p.passage('joints of the boards', () => { for (const [y, a] of [[962, 5], [986, 6], [1022, 7], [1072, 8], [1140, 9]]) for (let x = -30 + 200 * chance(a, 1); x < 980; x += 180 + 200 * chance(x, a)) p.brush([[x, y], [x + 90 + 130 * chance(x, a, 2), y + 2]], '#35241f', { brush: 'round', size: 3 + (y - 940) * 0.018, manner: 'press and lift' }); });
    p.brush([[-20, BOARDS + 2], [330, BOARDS], [980, BOARDS + 3]], '#15161a', { size: 13, manner: 'draw evenly', reach: 9000 });
    // Her shadow goes from her feet to the right, away from the lamp.
    blockIn(p, form([[[520, 1150, 36], [700, 1122, 34], [900, 1092, 18]]], { round: 20 }), ['#33231f', '#3b2822'], { size: 26, angle: -0.12, edge: false, loose: 0.6, name: 'her shadow' });

    // A stand with the music, off the light, behind her.
    p.use({ medium: 'oil', brush: 'round', layer: 'stand', thick: 0.7 });
    p.passage('music stand', () => {
        for (const l of [[[806, 716], [812, 1010]], [[812, 1004], [768, 1052]], [[812, 1004], [862, 1046]], [[812, 1004], [822, 1062]]]) p.brush(l, '#0f1317', { size: 7, manner: 'draw evenly' });
        blockIn(p, [[738, 640], [866, 622], [884, 716], [752, 736]], '#12171b', { brush: 'flat', size: 18, name: 'desk' });
        blockIn(p, [[748, 632], [802, 624], [814, 712], [760, 722]], ['#8f8f82', '#999887'], { brush: 'flat', size: 16, name: 'page' }); blockIn(p, [[806, 624], [860, 616], [874, 704], [820, 712]], ['#6f726c', '#797b72'], { brush: 'flat', size: 16, name: 'page' });
    });

    // The dress, five tones of one red, and its folds from where the waist holds it.
    p.use({ medium: 'oil', brush: 'filbert', layer: 'figure', thick: 1, gloss: 0.5 });
    const red = ['#2b0f16', '#5a1720', '#93282a', '#c4473a', '#e88f6c'], skin = ['#3d1f1c', '#7c4636', '#c08468', '#e9b9a0', '#fce4d6'];
    paintParts(p, s, { dress: { tones: red, size: 30, along: (x, y) => (y > 800 ? 1.57 + (x - 440) * 0.0011 : 1.57 - (x - 440) * 0.0016) } }, { light: LIGHT, name: 'the dress' });
    const waist = [P([-0.5, 2.0, 0.4]), P([0.52, 2.0, 0.4])];
    folds(p, s, 'dress', waist, { toward: 1.55, spread: 0.42, n: 6, length: 480, size: 19, hang: 0, widen: true, tones: red, light: LIGHT, seed: 4 });
    folds(p, s, 'dress', P([-0.5, 0.45, 0.3]), { toward: 1.1, spread: 0.3, n: 2, length: 170, size: 9, hang: 0.1, tones: red, light: LIGHT, seed: 9 });
    paintParts(p, s, { skin: { tones: skin, size: 12 }, hair: { tones: ['#170d0c', '#331c16', '#5b3322', '#96603a', '#d9a066'], size: 12, along: s.combed({ to: HER.to(HER.marks.knot) }) } }, { light: LIGHT, name: 'arms and head' });
    paintFace(p, s, HER, { skin, lip: '#a4483f', iris: '#3f342a', hair: '#3a2219', light: LIGHT, blush: { vermilion: 1, crimson: 0.4 }, much: 0.07 });
    paintHair(p, s, 'hair', ['#170d0c', '#331c16', '#5b3322', '#96603a', '#d9a066'], { way: s.combed({ to: HER.to(HER.marks.knot) }), light: LIGHT, n: 70, size: 6, wisps: 4, wave: 0.1, seed: 5 });

    // The violin: side, face, and then what is on it, each laid by its own axes.
    p.use({ medium: 'oil', brush: 'filbert', layer: 'violin' });
    blockIn(p, ribs, ['#4a2115', '#5a2a19'], { size: 9, angle: 0.1, name: 'its side' });
    const mid = P(on(0.75)), far = P(on(1.5));
    grade(p, violin, (x, y) => between(['#eeb067', '#c97a38', '#9a4f24', '#6f3419'], Math.hypot(x - P(on(0.3, 0.2))[0], y - P(on(0.3, 0.2))[1]) / 230), { size: 13, angle: Math.atan2(far[1] - mid[1], far[0] - mid[0]), long: 3, stray: 0.05, name: 'its face' });
    p.passage('its fittings', () => {
        const line = (pts, c, size, more = {}) => p.brush(pts.map((q) => P(on(...q))), c, { brush: 'round', size, manner: 'draw evenly', ...more });
        for (const e of [-1, 1]) line([[0.6, e * 0.17, 0.02], [0.68, e * 0.14, 0.02], [0.82, e * 0.17, 0.02], [0.92, e * 0.135, 0.02]], '#2a120c', 5, { manner: 'press and lift' });
        line([[0.08, 0, 0.05], [0.55, 0, 0.08]], '#1a1210', 11); line([[1.02, 0, 0.12], [1.55, 0, 0.1], [2.1, 0, 0.05]], '#1c1412', 11); line([[1.56, 0, -0.03], [2.14, 0, -0.03]], '#5a2a19', 8);
        line([[2.1, 0, 0.02], [2.26, 0, 0.02], [2.38, 0, -0.06], [2.42, 0, -0.16], [2.34, 0, -0.16]], '#7a3d20', 11, { manner: 'stroke' });
        for (const e of [-1, 1]) line([[2.2, e * 0.02, 0], [2.24, e * 0.15, 0]], '#201412', 5);
        line([[0.78, -0.12, 0.08], [0.78, 0, 0.16], [0.78, 0.12, 0.08]], '#e3bd84', 5);
        for (const w of [-0.035, 0.03]) line([[0.5, w, 0.14], [0.78, w, 0.17], [2.06, w * 0.7, 0.12]], '#d8cbb0', 1.8, { reach: 4000 });
    });
    rim(p, violin, '#ffd693', { light: [-0.5, -0.85], size: 4, least: 0.6, name: 'light on its edge' });
    // The hand that stops the strings, then the bow over all, then the hand that holds it.
    paintParts(p, necked, { skin: { tones: skin, size: 8 } }, { light: LIGHT, name: 'left hand' }); paintHand(p, necked, NECKED, { skin, light: LIGHT });
    p.use({ medium: 'oil', brush: 'round', layer: 'bow' });
    p.passage('bow', () => {
        const lift = (q, n) => P(add(q, N, n)), half = add(FROG, W, 1.7);
        p.brush([lift(FROG, 0), lift(half, 0), lift(TIP, 0)], '#f2e9d2', { size: 3.6, manner: 'draw evenly', reach: 9000 });
        p.brush([lift(add(FROG, W, -0.15), 0.12), lift(half, 0.075), lift(TIP, 0.13)], '#4a2416', { size: 5.4, manner: 'draw evenly', reach: 9000 });
        p.brush([lift(add(FROG, W, 0.4), 0.13), lift(half, 0.1)], '#d59a5e', { size: 2, manner: 'drag lightly', press: 2 });
        p.brush([lift(TIP, 0.13), lift(TIP, -0.02)], '#e9dcc0', { size: 5, manner: 'draw evenly' }); p.brush([lift(FROG, 0.1), lift(add(FROG, W, 0.14), 0.05)], '#15100f', { size: 11, manner: 'draw evenly' });
    });
    p.use({ medium: 'oil', brush: 'filbert', layer: 'bow' });
    paintParts(p, bowing, { skin: { tones: skin, size: 8 } }, { light: LIGHT, seed: 3, name: 'right hand' }); paintHand(p, bowing, BOWING, { skin, light: LIGHT });

    // The house, and the last thick lights where the lamp strikes full.
    p.use({ medium: 'oil', brush: 'filbert', layer: 'house', thick: 0.7 });
    HOUSE.forEach((h, i) => { blockIn(p, h, ['#0f1216', '#14181d', '#101419'], { size: 26, angle: 1.2 + 0.3 * chance(i, 1), seed: i + 1, name: 'a head in the house' }); rim(p, h, '#6b4d3a', { light: [0.1 * (i < 3 ? 1 : -1), -1], size: 4, least: 0.8, seed: i, name: 'light on it' }); });
    p.use({ medium: 'impasto', brush: 'round', layer: 'light' });
    rim(p, s.outlines('hair')[0], '#f3c286', { light: [-0.7, -0.7], size: 5, least: 0.68, seed: 6, name: 'light on her hair' });
    rim(p, s.outlines('skin right arm')[0], '#efc096', { light: [-0.5, -0.85], size: 6, least: 0.72, seed: 7, name: 'light on her arm' });
    dabs(p, ellipse(420, 1086, 300, 52), ['#e9c28c', '#dcb079'], { brush: 'filbert', size: 9, every: 44, long: 4, lie: 0, stray: 0.04, clear: (x, y) => s.on(x, y) === null, name: 'light on the boards' });
    glaze(p, disc(860, 260, 230), { ultramarine: 1, burntSienna: 0.7 }, { much: 0.2, soft: 120, layer: 'light' });
}
