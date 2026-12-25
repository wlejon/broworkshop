// A kitchen in morning sun, in pastel on a warm ground: the room is in cool shade, so that the few places the sun
// comes in on, the window, the curtain and a patch on the table, can be nearly white and still be warm.
import { box, createPlan, ellipse, turned } from '/lib/paint/plan.js';
import { blockIn, dabs, grade, model, rim, underpaint } from '/lib/paint/passage.js';
import { form } from '/lib/paint/form.js';
import { between } from '/lib/paint/palette.js';
import { chance, waver } from '/lib/draw/line.js';

export const title = 'Kitchen, morning';
export const sheet = { width: 1240, height: 980, surface: 'paper', tooth: 0.6, palette: ['lemon', 'ochre', 'vermilion', 'burntSienna', 'rose', 'ultramarine', 'viridian', 'white'] };

const W = { x: 168, y: 96, w: 330, h: 372 }, TOP = 556, TABLE = 742, SUN = [-0.62, -0.72];
const CURTAINS = [[[132, 84], [236, 84], [232, 260], [204, 400], [176, 492], [128, 490]], [[436, 84], [540, 84], [546, 488], [500, 494], [468, 390], [440, 250]]];
const KETTLE = turned(664, [[448, 26], [456, 44], [486, 70], [524, 76], [548, 66], [554, 64]], { flat: 0.16 }), SPOUT = [[596, 500], [560, 474], [548, 450], [564, 446], [582, 464], [606, 478]];
const HERB = turned(306, [[492, 42], [504, 40], [544, 30], [552, 28]], { flat: 0.16 }), LEAVES = form([[306, 446, 44], [270, 462, 30], [342, 458, 32], [312, 414, 26]], { round: 24, step: 6 });
const JUG = turned(842, [[676, 40], [694, 34], [724, 46], [768, 62], [808, 54], [824, 48]], { flat: 0.2 });
const BOWL = turned(560, [[792, 108], [812, 104], [846, 74], [866, 46], [872, 42]], { flat: 0.26 });
// (What is in it stands behind its near side: that is the bowl without its mouth, closed along the near rim.)
const NEAR = [...BOWL.slice(0, -14), ...ellipse(560, 792, 108, 28, { from: Math.PI, to: 0, points: 20 })];
const LOAF =form([[[994, 806, 42], [1060, 796, 50], [1136, 800, 42]]], { round: 20, step: 7 });
const FRUIT = [[508, 776, 39, 'lemon'], [612, 778, 40, 'orange'], [560, 762, 42, 'lemon'], [566, 796, 37, 'orange']];
const HUES = { lemon: ['#8f6d2c', '#c9a034', '#ecc84a', '#fbeb9c'], orange: ['#8a3f22', '#c8652c', '#ea9040', '#fbc786'] };
// The window's four panes as the sun lays them on the table: along it, and toward us and to the right.
const lay = (u, v) => [250 + u * 420 + v * 250, 752 + v * 196 - u * 4], PANES = [[0, 0], [0.54, 0], [0, 0.56], [0.54, 0.56]].map(([u, v]) => [lay(u, v), lay(u + 0.46, v), lay(u + 0.46, v + 0.44), lay(u, v + 0.44)]);
const SHELF = 288, PLATES = [[748, 230, 41, 55], [838, 238, 37, 48], [914, 228, 43, 57]], JARS = [[1010, 70, '#a98a5c'], [1080, 94, '#c4b9a2'], [1152, 62, '#8a5a44']];

export function plan() {
    const p = createPlan(sheet);
    p.guide(p.thirds());
    p.shape('wall', box(0, 0, 1240, TOP), { color: '#9aa0b2' });
    p.shape('window', box(W.x, W.y, W.w, W.h), { color: '#f1edc6' });
    CURTAINS.forEach((c, i) => p.shape(`curtain ${i + 1}`, c, { color: '#f3e3bd', edges: 'soft' }));
    p.shape('worktop', box(0, TOP, 1240, 34), { color: '#c6b496' });
    p.shape('cupboards', box(0, TOP + 34, 1240, TABLE - TOP - 34), { color: '#5f7480' });
    p.shape('table', box(0, TABLE, 1240, 980 - TABLE), { color: '#a99aa8' });
    PANES.forEach((s, i) => p.shape(`sun ${i + 1}`, s, { color: '#fbeabb' }));
    p.shape('kettle', KETTLE, { color: '#a5653f' });
    p.shape('bowl', BOWL, { color: '#6d83a6' });
    p.shape('jug', JUG, { color: '#c3c3cc' });
    p.shape('loaf', LOAF, { color: '#a8713f' });
    return p;
}

export function paint(p) {
    const at = plan();
    underpaint(p, '#b59a86', { how: 'flat', medium: 'gouache' });
    at.sketch(p, { only: ['window', 'worktop', 'table', 'kettle', 'bowl', 'jug', 'loaf'], medium: 'charcoal', paint: { ultramarine: 0.5, burntSienna: 0.6 }, size: 4, press: 0.6, twice: false });

    // The wall: cool shade, warmed from the window's side, laid broad so that the ground breathes through it.
    p.use({ medium: 'pastel', layer: 'room', tooth: 0.55 });
    grade(p, box(-40, -40, 1320, TOP + 44), (x, y) => between(['#c9c0b8', '#aeb0be', '#969db2', '#8389a2'], Math.hypot(x - 340, y - 300) / 860), { size: 46, angle: 0.9, long: 2.6, stray: 0.4, broken: 0.03, name: 'the wall' });
    p.passage('outside', () => {
        grade(p, box(W.x, W.y, W.w, W.h), (x, y) => between(['#fffbe6', '#fdf5cf', '#e9ecb2', '#bfd08c'], (y - W.y) / W.h), { size: 34, angle: 0.4, long: 2, stray: 0.4, name: 'morning' });
        dabs(p, box(W.x + 6, W.y + 150, W.w - 12, W.h - 160), ['#cfdc98', '#a9c27a', '#f7f3bd', '#8fae70'], { size: 21, every: 25, long: 1.1, gather: 0.5, vary: 0.6, where: (x, y) => (y - W.y - 130) / 230, name: 'garden' });
    });
    // Bars and frame are against the light, and so are dark, though they are painted white.
    p.passage('frame', () => {
        const o = { brush: 'chisel', manner: 'draw evenly', tooth: 0.35 }, { x, y, w, h } = W;
        for (const [a, b, s] of [[[x + w / 2, y], [x + w / 2, y + h], 15], [[x, y + h * 0.5], [x + w, y + h * 0.5], 13]]) p.brush([a, b], '#8f93a6', { ...o, size: s });
        for (const [a, b] of [[[x, y - 8], [x, y + h + 8]], [[x + w, y - 8], [x + w, y + h + 8]], [[x - 8, y], [x + w + 8, y]]]) p.brush([a, b], '#a5a6b3', { ...o, size: 22 });
        p.brush([[x + w / 2 - 6, y + 4], [x + w / 2 - 6, y + h - 4]], '#fff6d6', { ...o, size: 4 });
        blockIn(p, box(x - 34, y + h, w + 68, 26), ['#fff1c9', '#fde8b6'], { size: 15, angle: 0.01, name: 'sill' });
        p.brush([[x - 34, y + h + 29], [x + w + 34, y + h + 29]], '#7f829a', { ...o, size: 8 });
    });
    p.passage('curtains', () => CURTAINS.forEach((c, i) => {
        blockIn(p, c, ['#f7e6bd', '#fbeecb', '#f1dcae'], { size: 24, angle: 1.5, seed: i, name: 'curtain' });
        for (let k = 0; k < 9; k++) { const t = (k + 0.4 + 0.4 * chance(i, k)) / 9, u = c[0][0] + (c[1][0] - c[0][0]) * t, v = (i ? 500 : 130) + 46 * t; p.brush([[u, 90], [(u + v) / 2 + (i ? -10 : 16) * (1 - t), 270], [v, 484]], ['#d8bf98', '#fffbea', '#c9b3a4'][k % 3], { size: 7 + 7 * chance(i, k, 2), manner: 'press and lift' }); }
    }));
    p.brush([[108, 80], [566, 78]], '#6b5444', { size: 11, manner: 'draw evenly', brush: 'round', tooth: 0.3 });

    // Shelf, plates and jars: all in the shade, their lights no lighter than the middle of the page.
    p.use({ medium: 'pastel', layer: 'shelf', tooth: 0.45 });
    p.passage('shelf', () => {
        for (const [x, y, rx, ry] of PLATES) {
            blockIn(p, ellipse(x + 10, y + 8, rx, ry), '#747a95', { size: 16, angle: 1.2, name: 'its shadow' });
            blockIn(p, ellipse(x, y, rx, ry), ['#bfc3cd', '#b3b8c6'], { size: 16, angle: 1.2, name: 'plate' });
            p.brush(ellipse(x, y, rx * 0.62, ry * 0.62, { from: -0.6, to: 5.6, points: 26 }), '#8f98b0', { brush: 'round', size: 5, manner: 'draw evenly' });
            p.brush(ellipse(x, y, rx * 0.93, ry * 0.93, { from: 2.4, to: 4.7, points: 14 }), '#ece6da', { brush: 'round', size: 6, manner: 'press and lift' });
            p.brush(ellipse(x, y, rx * 0.86, ry * 0.86, { from: -0.9, to: 2.1, points: 14 }), '#5f79a8', { brush: 'round', size: 5, manner: 'draw evenly' });
        }
        for (const [x, h, c] of JARS) {
            const jar = turned(x, [[SHELF - h, 17], [SHELF - h + 9, 26], [SHELF - 12, 27], [SHELF - 5, 24]], { flat: 0.16 });
            blockIn(p, jar, [c, c, '#8c8a96'], { size: 13, angle: 1.5, name: 'jar' });
            p.brush([[x - 17, SHELF - h + 14], [x - 18, SHELF - 18]], '#e8e2d2', { brush: 'round', size: 6, manner: 'press and lift' });
            p.brush([[x - 18, SHELF - h + 1], [x + 18, SHELF - h + 1]], '#6b5444', { size: 13, brush: 'round', manner: 'draw evenly' });
        }
        blockIn(p, box(676, SHELF, 530, 20), ['#8a705c', '#7d6656'], { size: 12, angle: 0.01, name: 'board' });
        p.brush([[676, SHELF + 2], [1206, SHELF + 1]], '#c9ae8c', { brush: 'round', size: 5, manner: 'draw evenly' });
        blockIn(p, [[676, SHELF + 21], [1206, SHELF + 21], [1222, SHELF + 46], [700, SHELF + 46]], ['#747a95', '#7b819a'], { size: 16, angle: 0.02, edge: false, name: 'shadow under it' });
        // Cups on hooks, at no even step.
        for (const [x, c] of [[738, '#c7cad2'], [806, '#7f95b4'], [916, '#c7cad2'], [1044, '#b98a72'], [1112, '#c7cad2']]) {
            const cup = turned(x, [[SHELF + 42, 25], [SHELF + 60, 25], [SHELF + 84, 17], [SHELF + 90, 14]], { flat: 0.2 });
            p.brush([[x, SHELF + 20], [x + 3, SHELF + 36]], '#4f4a52', { brush: 'round', size: 4, manner: 'draw evenly' });
            blockIn(p, cup, [c, c, '#9aa0b2'], { size: 12, angle: 1.4, name: 'cup' });
            p.brush([[x + 24, SHELF + 52], [x + 39, SHELF + 60], [x + 21, SHELF + 77]], '#9196aa', { brush: 'round', size: 6, manner: 'draw evenly' });
            p.brush([[x - 18, SHELF + 48], [x - 17, SHELF + 66], [x - 11, SHELF + 82]], '#f0eadc', { brush: 'round', size: 5, manner: 'press and lift' });
        }
    });

    // The worktop catches the light along its length; the doors under it do not.
    p.use({ medium: 'pastel', layer: 'worktop', tooth: 0.45 });
    grade(p, box(-40, TOP + 30, 1320, TABLE - TOP - 20), (x, y) => between(['#7e9298', '#647985', '#526672', '#485864'], Math.abs(x - 380) / 1000 + (y - TOP - 30) / 500), { size: 32, angle: 1.55, long: 3, stray: 0.05, broken: 0.02, name: 'cupboards' });
    p.passage('doors', () => { for (const x of [92, 330, 566, 806, 1050]) { p.brush([[x, TOP + 46], [x + 1, TABLE + 6]], '#33424c', { brush: 'round', size: 6, manner: 'draw evenly' }); p.brush([[x + 7, TOP + 48], [x + 8, TABLE + 6]], '#93a6a8', { brush: 'round', size: 4, manner: 'drag lightly', press: 2 }); p.brush([[x - 30, TOP + 74], [x - 26, TOP + 78]], '#d9b878', { brush: 'round', size: 10, manner: 'dab' }); } });
    grade(p, box(-40, TOP, 1320, 34), (x) => between(['#fff0c8', '#ead3a4', '#bca98c', '#988b84'], Math.abs(x - 350) / 760), { size: 19, angle: 0.005, long: 6, stray: 0.01, name: 'worktop' });
    p.brush([[-20, TOP + 38], [1260, TOP + 38]], '#3d4a53', { brush: 'round', size: 9, manner: 'draw evenly' });

    p.use({ medium: 'pastel', layer: 'things', tooth: 0.4 });
    const back = [-0.55, -0.62, 0.2];
    // The pot of herbs is against the window: dark, with sun through its leaves.
    model(p, HERB, ['#5d3426', '#8f5238', '#c47a50', '#eeb07c'], { size: 13, light: back, cover: 2.2, name: 'pot' });
    dabs(p, LEAVES, ['#38552f', '#4a6c38', '#5f843f'], { size: 15, every: 13, long: 1.3, lie: (x, y) => Math.atan2(y - 490, x - 306), name: 'herbs' });
    dabs(p, LEAVES, ['#a9c855', '#d6e27c'], { size: 9, every: 16, long: 1.4, lie: (x, y) => Math.atan2(y - 490, x - 306), where: (x, y) => 0.9 - (y - 392) / 130, seed: 3, name: 'sun through them' });
    model(p, SPOUT, ['#5a2f22', '#9a5534', '#e0a070'], { size: 10, light: back, cover: 2.2, name: 'spout' });
    model(p, KETTLE, ['#3d2420', '#74402c', '#b46a40', '#e5a26a', '#ffe2b0'], { size: 18, light: back, cover: 2.6, bounce: 0.3, name: 'kettle' });
    p.brush([[612, 462], [624, 404], [664, 388], [704, 404], [716, 462]], '#3b2b2a', { brush: 'round', size: 11, manner: 'draw evenly' });
    p.brush([[624, 412], [646, 392], [668, 386]], '#e9c59a', { brush: 'round', size: 5, manner: 'press and lift' });
    p.brush([[656, 444], [672, 443]], '#2f2423', { brush: 'round', size: 15, manner: 'dab' });
    rim(p, KETTLE, '#fff0cc', { light: SUN, size: 6, least: 0.6, name: 'sun on the kettle' });

    // The table is in shade too, and the sun on it is four panes, let down from the window and pulled out long.
    p.use({ medium: 'pastel', layer: 'table', tooth: 0.45 });
    grade(p, box(-40, TABLE, 1320, 280), (x, y) => between(['#b9a9ae', '#a596a8', '#8d829c', '#7a728e'], Math.abs(x - 420) / 1100 + (y - TABLE) / 520), { size: 38, angle: 0.015, long: 4, stray: 0.05, broken: 0.022, name: 'table' });
    p.brush([[-20, TABLE + 2], [1260, TABLE]], '#dcc7b4', { brush: 'round', size: 7, manner: 'draw evenly' });
    PANES.forEach((s, i) => blockIn(p, s, ['#fdeebe', '#fff4d0', '#fbe4a8'], { size: 24, angle: 0.02, seed: i, name: 'sun on the table' }));
    p.passage('boards', () => { for (const y of [792, 862, 940]) p.brush([[-20, y], [600, y - 2 + 3 * waver(y, 2)], [1260, y - 3]], '#85758a', { brush: 'round', size: 3.4, manner: 'drag lightly', press: 1.8 }); });

    // Each thing's shadow first, going from the window to the right and toward us; it is blue where the sun is round it.
    p.use({ medium: 'pastel', layer: 'on the table', tooth: 0.35 });
    const shade = ['#77729a', '#6e6a90'];
    p.passage('shadows', () => {
        blockIn(p, form([[[572, 868, 34], [650, 906, 46], [742, 944, 38]]], { round: 20 }), shade, { size: 22, angle: 0.4, name: 'the bowl\'s' });
        blockIn(p, form([[[850, 818, 32], [920, 858, 36], [1000, 896, 24]]], { round: 16 }), shade, { size: 20, angle: 0.5, name: 'the jug\'s' });
        blockIn(p, form([[[1010, 858, 16], [1090, 872, 20], [1200, 878, 16]]], { round: 12 }), ['#665f82', '#6e6a90'], { size: 16, angle: 0.05, name: 'the loaf\'s' });
    });
    model(p, JUG, ['#6d7088', '#9296a8', '#bdbdc6', '#e6dfd2', '#fffaea'], { size: 18, light: back, cover: 2.6, bounce: 0.6, name: 'jug' });
    p.brush([[894, 706], [932, 716], [930, 764], [892, 794]], '#8d90a4', { brush: 'round', size: 13, manner: 'draw evenly' });
    p.brush([[896, 702], [926, 708], [934, 728]], '#e9e0d0', { brush: 'round', size: 5, manner: 'press and lift' });
    for (const [y, w] of [[752, 57], [766, 61]]) p.brush(ellipse(842, y, w, w * 0.2, { from: Math.PI * 0.96, to: Math.PI * 0.04, points: 12 }), '#5673a6', { brush: 'round', size: 7, manner: 'draw evenly' });
    blockIn(p, ellipse(842, 677, 34, 7), '#7e8096', { size: 8, angle: 0, name: 'its mouth' });

    blockIn(p, ellipse(560, 792, 107, 27), ['#4d536e', '#5c627c'], { size: 16, angle: 0, name: 'inside the bowl' });
    for (const [x, y, r, hue] of FRUIT) model(p, hue === 'lemon' ? form([[[x - r * 0.42, y + 4, r * 0.7], [x + r * 0.5, y - 5, r * 0.62]]], { round: 12, step: 5 }) : ellipse(x, y, r, r * 0.96), HUES[hue], { size: 13, light: back, cover: 2.5, bounce: 0.5, seed: x, name: hue });
    model(p, NEAR, ['#33405f', '#4d6390', '#7f95bb', '#c3cbd8', '#f4eee0'], { size: 20, light: back, cover: 2.6, bounce: 0.6, name: 'bowl' });
    p.brush(ellipse(560, 793, 107, 28, { from: 0.03, to: Math.PI - 0.03, points: 18 }), '#dfe1e2', { brush: 'round', size: 8, manner: 'draw evenly' });
    p.brush(ellipse(560, 793, 107, 28, { from: Math.PI * 0.62, to: Math.PI * 0.98, points: 10 }), '#fffbea', { brush: 'round', size: 8, manner: 'press and lift' });

    blockIn(p, [[930, 842], [1190, 838], [1214, 862], [914, 868]], ['#b58a5e', '#a67c54'], { size: 13, angle: 0.01, name: 'bread board' });
    p.brush([[932, 842], [1188, 838]], '#f0d3a0', { brush: 'round', size: 5, manner: 'draw evenly' });
    model(p, LOAF, ['#5e3524', '#93572f', '#c98a4a', '#eec283', '#fff0c6'], { size: 18, light: back, cover: 2.6, bounce: 0.35, name: 'loaf' });
    p.passage('cuts in the crust', () => { for (const x of [1006, 1058, 1112]) { p.brush([[x - 10, 772], [x + 10, 788], [x + 18, 812]], '#f3d4a0', { brush: 'round', size: 11, manner: 'press and lift' }); p.brush([[x - 4, 770], [x + 17, 787], [x + 26, 810]], '#6e3f26', { brush: 'round', size: 5, manner: 'press and lift' }); } });

    // The sun again, on whatever stands up into it: last, hard, and in very few places.
    p.use({ medium: 'pastel', brush: 'round', layer: 'sun', tooth: 0.2 });
    rim(p, JUG, '#fffdf0', { light: SUN, size: 7, least: 0.72, name: 'the jug' });
    rim(p, LOAF, '#fff3cc', { light: SUN, size: 7, least: 0.7, seed: 2, name: 'the loaf' });
    for (const [x, y, r, hue] of FRUIT.slice(0, 3)) p.brush([[x - r * 0.42, y - r * 0.38], [x - r * 0.2, y - r * 0.52]], hue === 'lemon' ? '#fffbd8' : '#ffe6c0', { size: 9, manner: 'dab' });
    p.passage('sun in the room', () => { for (let i = 0; i < 26; i++) { const x = 190 + 300 * chance(i, 71), y = 476 + 14 * chance(i, 72); p.brush([[x, y], [x + 20 + 30 * chance(i, 73), y + 1]], '#fffbe4', { size: 6, manner: 'press and lift' }); } });
}
