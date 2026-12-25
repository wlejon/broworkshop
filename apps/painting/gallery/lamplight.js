// Someone writing by lamplight, seen from behind, in oil: dark first and thin, then the light, which has one
// source and grows less in every direction from it. What faces us is in shadow; the lamp only finds edges.
import { box, createPlan, ellipse, turned } from '/lib/paint/plan.js';
import { blockIn, dabs, glaze, grade, model, rim, underpaint } from '/lib/paint/passage.js';
import { disc, form } from '/lib/paint/form.js';
import { hand, handAt, paintHand } from '/lib/paint/people.js';
import { head, paintHair } from '/lib/paint/head.js';
import { carried, paintParts, solid } from '/lib/paint/solid.js';
import { between } from '/lib/paint/palette.js';
import { chance } from '/lib/draw/line.js';

export const title = 'By lamplight';
export const sheet = { width: 960, height: 1160, surface: 'canvas', palette: ['lemon', 'ochre', 'vermilion', 'burntSienna', 'crimson', 'ultramarine', 'viridian', 'white'] };

const LAMP = [742, 400], TABLE = 640, EDGE = 806, TO = [0.86, -0.3];
const SHADE = [[694, 316], [790, 316], [836, 446], [648, 446]];
const STEM = turned(742, [[446, 9], [500, 7], [540, 15], [572, 30], [600, 24], [628, 44], [650, 50]], { flat: 0.2 });
const CUP = turned(902, [[664, 34], [688, 32], [714, 24], [724, 20]], { flat: 0.24 });
const PAGE = [[640, 676], [800, 664], [846, 712], [672, 730]];
const WINDOW = box(48, 96, 214, 372);
// The one sitting: head bent a little toward the light, hair drawn up to a knot, a dress tied at the back.
const HER = carried(head({ age: 32, hair: 'bun', hairWide: 1.06, neck: 0.85 }), { turn: [Math.PI - 0.5, 0.24, 0.06] });
/** Her head as it stands in the picture; and her right hand, on the page. (Looked at once and kept.) */
let seen = null;
const inTheRound = () => (seen ??= { head: solid(HER.parts, { at: [450, 372], scale: 212 }), hand: solid(WRITING.parts, { at: [700, 712], scale: 118, cells: 120 }) });
const WRITING = handAt(hand({ side: 1, pose: 'pinch' }), [0, 0, 0], { along: [0.86, -0.24, -0.45], back: [-0.1, -0.72, 0.68] });
const NECK = form([[[454, 430, 38], [446, 500, 46], [440, 540, 74]]], { round: 20, step: 6 });
const BACK = form([[[312, 582, 56], [430, 548, 62], [554, 580, 56]], [[430, 620, 134], [428, 760, 116], [426, 880, 112], [424, 1010, 152], [424, 1200, 200]]], { round: 60, step: 8 });
// Both arms go somewhere: the right to the page, the left bent, its elbow on the table and the rest of it before her.
const RIGHT = form([[[560, 588, 54], [628, 690, 47], [654, 722, 40], [704, 714, 25]]], { round: 20, step: 7 }), LEFT = form([[[304, 590, 54], [240, 680, 48], [224, 738, 43], [262, 744, 38], [340, 712, 34]]], { round: 20, step: 7 });

/** The wall's colour at a place: all of it from the lamp, less and redder as it goes. */
const wall = (x, y) => between(['#f0bd68', '#cf8c42', '#96592f', '#5f3a29', '#3c2827', '#2a2023'], (Math.hypot(x - LAMP[0], (y - LAMP[1]) * 0.92) / 800) ** 0.8);
const board = (x, y) => between(['#f4cb7c', '#cd8c46', '#87502d', '#4c3027', '#2f2224'], Math.hypot((x - LAMP[0]) * 0.8, (y - 670) * 1.7) / 560);

export function plan() {
    const p = createPlan(sheet);
    p.guide(p.thirds()); p.guide(p.axis(440, 270, 1160, [[0.1, 80], [0.36, 185], [0.68, 112]]));
    p.shape('wall', box(0, 0, 960, TABLE), { color: '#4c3129' });
    for (const [i, [r, c]] of [[430, '#7a4a2e'], [300, '#a8683a'], [180, '#d59a50']].entries()) p.shape(`glow ${i + 1}`, disc(LAMP[0], LAMP[1], r).map(([x, y]) => [Math.min(960, Math.max(0, x)), Math.min(TABLE, Math.max(0, y))]), { color: c, edges: 'lost' });
    p.shape('window', WINDOW, { color: '#26304a' });
    p.shape('table', box(0, TABLE, 960, EDGE - TABLE), { color: '#8a5530', edges: 'soft' });
    p.shape('under the table', box(0, EDGE, 960, 1160 - EDGE), { color: '#241b1d', edges: 'soft' });
    p.shape('shade', SHADE, { color: '#ffe2a0' });
    p.shape('stem', STEM, { color: '#9a6a34' });
    p.shape('page', PAGE, { color: '#f3dcab' });
    p.shape('back', BACK, { color: '#2b3a3d' });
    p.shape('left arm', LEFT, { color: '#232d33' }); p.shape('right arm', RIGHT, { color: '#4d5a4e' });
    p.shape('neck', NECK, { color: '#8a5638' });
    p.shape('head', inTheRound().head.outlines('hair')[0], { color: '#4a2e20' });
    return p;
}

export function paint(p) {
    const at = plan();
    underpaint(p, '#3f2a22', { how: 'flat', medium: 'gouache' });
    at.sketch(p, { only: ['window', 'shade', 'page', 'back', 'left arm', 'right arm', 'neck', 'head'], paint: { ochre: 0.6, white: 0.5 }, twice: false });

    // The room, thin: every stroke of the wall is mixed for how far it is from the lamp.
    p.use({ medium: 'oil', brush: 'flat', layer: 'room', thick: 0.4, gloss: 0.35 });
    grade(p, box(-40, -40, 1040, TABLE + 44), wall, { size: 50, angle: 0.7, long: 2.8, stray: 0.45, broken: 0.03, name: 'the wall' });
    p.passage('window', () => {
        blockIn(p, WINDOW, ['#1d2742', '#263250', '#202b48'], { size: 38, angle: 0.3, name: 'night' });
        // The lamp again, small and dim, in the glass.
        p.brush([[206, 246], [214, 262]], '#a87a4a', { brush: 'round', size: 26, manner: 'dab', load: 0.6 });
        for (const [a, b, s] of [[[48, 84], [48, 484], 20], [[262, 84], [262, 484], 22], [[36, 96], [274, 96], 20], [[155, 104], [155, 462], 11], [[56, 282], [256, 282], 11]]) p.brush([a, b], '#46302a', { size: s, manner: 'draw evenly', reach: 9000 });
        p.brush([[28, 474], [288, 474]], '#5a3a2b', { size: 28, manner: 'draw evenly', reach: 9000 });
        for (const [a, b] of [[[271, 92], [271, 462]], [[160, 108], [160, 276]], [[160, 290], [160, 458]]]) p.brush([a, b], '#a26a3c', { brush: 'round', size: 5, manner: 'drag lightly', press: 2.4, reach: 9000 });
        p.brush([[34, 463], [286, 462]], '#b87c46', { brush: 'round', size: 6, manner: 'draw evenly', reach: 9000 });
    });
    grade(p, box(-40, EDGE - 6, 1040, 400), (x, y) => between(['#3a2723', '#241b1e', '#1b1719'], (y - EDGE) / 260 + Math.abs(x - 700) / 1600), { size: 54, angle: 0.5, long: 3, stray: 0.4, name: 'under the table' });
    grade(p, box(-40, TABLE, 1040, EDGE - TABLE - 6), board, { size: 32, angle: 0.02, long: 5, stray: 0.04, name: 'the table' });
    p.brush([[-20, EDGE - 5], [980, EDGE - 5]], '#6e4229', { size: 14, manner: 'draw evenly', reach: 9000 });
    p.brush([[560, EDGE - 11], [980, EDGE - 11]], '#c98a4a', { brush: 'round', size: 5, manner: 'draw evenly', reach: 9000 });

    // The lamp, and what stands in its light.
    p.use({ medium: 'oil', brush: 'filbert', layer: 'lamp', thick: 1, gloss: 0.5 });
    model(p, STEM, ['#2f1d14', '#7c4d22', '#c98f3e', '#f6d387'], { size: 12, light: [-0.3, -0.7, 0.5], cover: 2.4, name: 'stem' });
    // (Brightest low in the middle, where the flame is behind it, and it goes off evenly from there.)
    grade(p, SHADE, (x, y) => between(['#fffbe8', '#ffefc0', '#fbdc96', '#ecbd6c'], Math.hypot((x - 742) / 96, (y - 402) / 100)), { size: 17, angle: 0.02, long: 2.4, stray: 0.05, broken: 0.008, name: 'shade' });
    p.brush([[650, 443], [742, 449], [834, 443]], '#e0a04c', { brush: 'round', size: 9, manner: 'draw evenly' });
    p.brush([[694, 317], [742, 313], [790, 317]], '#d2934a', { brush: 'round', size: 7, manner: 'draw evenly' });
    for (const [a, b] of [[[698, 324], [656, 434]], [[786, 324], [828, 434]]]) p.brush([a, b], '#eab865', { brush: 'round', size: 9, manner: 'draw evenly' });
    blockIn(p, PAGE, ['#f6e2b4', '#efd6a2'], { size: 20, angle: 0.05, name: 'the page' });
    p.passage('writing', () => { for (let i = 0; i < 5; i++) { const y = 688 + i * 7.5, x = 668 + i * 7; for (let u = x, k = 0; u < x + 96 - i * 3; k++) { const l = 9 + 15 * chance(i, k); p.brush([[u, y - (u - x) * 0.07], [u + l, y - (u + l - x) * 0.07]], '#7d5a3c', { brush: 'rigger', size: 2.6, manner: 'draw evenly' }); u += l + 6; } } });
    model(p, CUP, ['#20262b', '#4b5a5c', '#93a08f', '#f0dfae'], { size: 11, light: [-0.85, -0.35, 0.25], cover: 2.4, name: 'cup' });
    blockIn(p, ellipse(902, 664, 31, 7), '#3a2119', { size: 7, angle: 0, name: 'what is in it' });
    p.brush(ellipse(902, 665, 34, 8, { from: 0, to: Math.PI, points: 10 }), '#f2ddab', { brush: 'round', size: 4, manner: 'draw evenly' });
    blockIn(p, [[894, 728], [924, 720], [990, 742], [990, 760], [916, 740]], '#5f3826', { size: 11, angle: 0.3, name: 'its shadow' });

    // The dress: nearly all one dark, turning warm only where it turns to the lamp.
    p.use({ medium: 'oil', brush: 'filbert', layer: 'figure' });
    const cloth = ['#12181d', '#1d2a30', '#31464a', '#66705a', '#b89b62'], light = [0.8, -0.32, 0.12], down = (x) => Math.PI / 2 + (430 - x) * 0.0012;
    // (The arm away from the lamp has only the window, which is cold and faint: enough to tell it from the table.)
    p.brush([[196, 786], [262, 790], [330, 776]], '#1e1719', { size: 20, manner: 'press and lift' });
    model(p, LEFT, ['#161c22', '#26323a', '#3b4b56', '#566874'], { size: 22, light: [-0.6, -0.6, 0.35], cover: 2.1, along: (x, y) => (y > 716 ? 0.1 : 2.15), bounce: 0.1, name: 'left arm' });
    model(p, BACK, cloth, { size: 36, light, cover: 2, length: 2.4, along: down, bounce: 0.05, name: 'back' });
    model(p, RIGHT, cloth, { size: 24, light: [0.6, -0.7, 0.2], cover: 2.1, along: (x) => (x > 650 ? -0.15 : 0.98), seed: 3, name: 'right arm' });
    p.passage('folds', () => {
        for (let i = 0; i < 17; i++) { const u = (i - 8) / 8 + (chance(i, 2) - 0.5) * 0.1, x = 426 + u * 96, l = 130 + 170 * chance(i, 3); p.brush([[x, 872], [x + u * 34, 872 + l * 0.45], [x + u * 96, 872 + l]], i % 2 ? '#141b20' : u > 0.2 ? '#71765c' : '#35494c', { brush: 'round', size: 13 + 9 * chance(i, 4), manner: 'press and lift' }); }
        for (const [a, b, c] of [[[330, 640], [372, 720], [388, 830]], [[522, 640], [494, 720], [474, 830]], [[426, 650], [432, 740], [428, 836]]]) p.brush([a, b, c], '#141b20', { brush: 'round', size: 12, manner: 'press and lift' });
        for (const [a, b, c] of [[[566, 640], [584, 668], [586, 700]], [[600, 700], [622, 712], [640, 736]]]) p.brush([a, b, c], '#1b252a', { brush: 'round', size: 11, manner: 'press and lift' });
    });
    // The ties of an apron, the one pale thing on the dark of the back, and pale only toward the light.
    p.passage('apron ties', () => {
        const dull = '#6d6c69', lit = '#dcbf88', o = { brush: 'filbert', size: 17, manner: 'draw evenly' };
        p.brush([[314, 846], [426, 862], [540, 846]], dull, o);
        p.brush([[462, 860], [506, 855], [540, 846]], lit, { ...o, size: 11 });
        for (const e of [-1, 1]) {
            p.brush([[428, 862], [428 + e * 30, 834], [428 + e * 60, 846], [428 + e * 44, 872], [428, 864]], e > 0 ? '#a3957a' : dull, { ...o, size: 15 });
        }
        // The tails hang as ribbon does: out from the knot, over, down and turning, now its flat to us and now its edge; one longer.
        const tail = (pts, face, back) => { p.brush(pts, face, { ...o, manner: 'stroke' }); p.brush(pts.slice(2, 5).map(([x, y, w]) => [x + 5 * w, y + 3, w * 0.5]), back, { brush: 'round', size: 7, manner: 'press and lift' }); };
        tail([[424, 866, 0.6], [408, 884, 1], [396, 918, 0.9], [402, 954, 0.45], [414, 986, 0.95], [408, 1030, 1.1]], '#5f6062', '#3f4245');
        tail([[434, 866, 0.6], [452, 880, 1.1], [458, 910, 0.85], [450, 936, 0.45], [458, 966, 1.05]], '#9a8f76', '#d2b683');
        p.brush([[446, 846], [474, 836], [488, 848]], lit, { brush: 'round', size: 7, manner: 'press and lift' });
        p.brush([[418, 862], [438, 864]], '#8d866f', { ...o, size: 20, manner: 'dab' });
    });

    // Neck, ear and hair. The hair goes in to the knot from all round.
    p.use({ medium: 'oil', brush: 'filbert', layer: 'head' });
    model(p, NECK, ['#2f1b18', '#5e3527', '#a5653f', '#eab074'], { size: 17, light, cover: 2.4, along: () => 1.5, name: 'neck' });
    p.passage('collar', () => { p.brush([[366, 540], [440, 562], [520, 536]], '#7a746a', { size: 19, manner: 'draw evenly' }); p.brush([[462, 557], [500, 547], [526, 532]], '#f0d49a', { size: 12, manner: 'draw evenly' }); });
    const hair = ['#160f10', '#2d1b16', '#58321f', '#9a5c2c', '#dfa455'], skin = ['#2f1b18', '#5e3527', '#a5653f', '#e39a5c', '#ffcf8c'], { head: s, hand: writing } = inTheRound(), drawn = s.combed({ to: HER.to(HER.marks.knot) });
    paintParts(p, s, { skin: { tones: skin, size: 9 }, hair: { tones: hair, size: 14, along: drawn } }, { light, bounce: 0.05, name: 'her head' });
    paintHair(p, s, 'hair', hair, { way: drawn, light, n: 90, size: 8, wisps: 6, wave: 0.12, seed: 3 });
    // The knot is wound, not drawn in: turns of it, dark where they go under.
    p.passage('the knot', () => {
        const [x, y] = s.place(HER.to(HER.marks.knot)), r = 31;
        p.brush(ellipse(x, y, r + 4, r + 3, { from: 0.9, to: 4, points: 14 }), hair[0], { brush: 'round', size: 7, manner: 'press and lift' });
        for (const [k, from, to, c, size] of [[0.92, -1.9, 0.9, 3, 9], [0.86, 1.2, 3.9, 1, 9], [0.62, -2.6, 0.2, 2, 8], [0.56, 0.5, 2.9, 0, 6], [0.3, -1.4, 1.6, 3, 6], [0.98, -1.2, 0.2, 4, 4]]) p.brush(ellipse(x, y, r * k, r * k * 0.94, { from, to, points: 10 }), hair[c], { brush: 'round', size, manner: 'press and lift' });
    });
    // Her hand on the page, in the full light, with its shadow under it.
    p.brush([[690, 734], [730, 730], [768, 716]], '#8a5a34', { brush: 'round', size: 9, manner: 'press and lift' });
    paintParts(p, writing, { skin: { tones: ['#6b3a26', '#a5653f', '#dc9560', '#f7c288', '#ffe3b4'], size: 7 } }, { light: [0.25, -0.85, 0.45], name: 'her hand' });
    paintHand(p, writing, WRITING, { skin: ['#6b3a26', '#a5653f', '#dc9560', '#f7c288', '#ffe3b4'], light: [0.25, -0.85, 0.45] });
    { const [x, y] = writing.place(WRITING.to(WRITING.fingers[0][3])); p.brush([[x + 8, y + 12], [x - 6, y - 14], [x - 20, y - 44]], '#2b1c18', { brush: 'round', size: 4, manner: 'draw evenly' }); }
    p.brush([[694, 694], [702, 712], [698, 732]], '#e8cf9c', { brush: 'filbert', size: 11, manner: 'draw evenly' });

    // The light's own edge, last and thickest. It is what the picture is of.
    p.use({ medium: 'impasto', brush: 'round', layer: 'light' });
    const gold = '#ffd88e';
    rim(p, s.outlines('hair')[0], gold, { light: TO, size: 5, least: 0.6, name: 'light on the hair' });
    for (const o of s.outlines('skin')) if (o.length > 12) rim(p, o, '#ffcf8c', { light: TO, size: 5, least: 0.66, where: (x, y) => x > 464 && y < 516, name: 'ear and neck' });
    rim(p, RIGHT, '#f0cd86', { light: [0.6, -0.8], size: 8, least: 0.62, where: (x) => x > 585, seed: 3, name: 'the arm' });
    rim(p, BACK, '#dcc081', { light: [0.4, -0.9], size: 8, least: 0.8, where: (x) => x > 522 && x < 584, seed: 4, name: 'the shoulder' });
    rim(p, BACK, '#87805d', { light: [1, 0], size: 8, least: 0.75, where: (x, y) => y > 800 && y < 1090, seed: 5, name: 'the waist' });
    dabs(p, ellipse(742, 664, 120, 13), ['#ffe3a4', '#fbd48c'], { brush: 'filbert', size: 9, every: 24, long: 3, lie: 0, stray: 0.05, clear: (x, y) => Math.abs(x - 742) > 60 && !(x > 640 && y > 672), name: 'light on the table' });
    // The dark side drawn together, so that nothing there asks to be looked at.
    glaze(p, [[-30, 480], [250, 520], [330, 760], [330, 1190], [-30, 1190]], { ultramarine: 1, burntSienna: 0.9 }, { much: 0.13, soft: 80, layer: 'light' });
}
