// A cat, head and shoulders, in pastel over charcoal on a toned ground. The drawing comes first and is
// smudged; then fur the way it lies, dark under light; the eyes last, when all else is settled round them.
import { createPlan, box, ellipse } from '/lib/paint/plan.js';
import { blockIn, dabs, model, underpaint } from '/lib/paint/passage.js';
import { coat, form, fringe, rounded, within } from '/lib/paint/form.js';
import { chance, waver } from '/lib/draw/line.js';

export const title = 'Portrait of a cat';
export const sheet = { width: 960, height: 1160, surface: 'paper', tooth: 0.9, palette: ['ochre', 'burntSienna', 'vermilion', 'umber', 'ultramarine', 'viridian', 'black', 'white'] };

const X = 486, EYES = [[386, 486], [580, 482]], NOSE = [484, 604];
const HEAD = form([[X, 500, 178], [X - 88, 552, 104], [X + 88, 550, 104], [X, 610, 104]], { round: 70, step: 7 });
const EARS = [
    { all: [[346, 424], [318, 334], [318, 226], [382, 272], [452, 344], [424, 396]], in: [[352, 394], [332, 324], [336, 262], [380, 297], [424, 352]], way: -1 },
    { all: [[624, 420], [654, 330], [660, 224], [594, 269], [518, 342], [548, 392]], in: [[618, 390], [640, 320], [643, 258], [597, 293], [548, 350]], way: 1 },
];
// Narrow under the chin, then the two shoulders, and the forelegs come down out of them side by side.
const LEGS = [-1, 1].map((e) => form([[[X - 14 + e * 84, 900, 74], [X - 16 + e * 72, 1030, 58], [X - 16 + e * 70, 1240, 54]]], { round: 20, step: 9 }));
const BODY = form([[[X, 640, 116], [X - 12, 800, 158], [X - 20, 980, 190], [X - 24, 1240, 230]], [X - 134, 886, 96], [X + 112, 890, 94]], { round: 70, step: 9 });
// It ends in a point between them, where its fur parts.
const BIB = form([[[X, 690, 58], [X - 8, 790, 84], [X - 13, 890, 58], [X - 16, 1000, 14]]], { round: 30, step: 8 });
const MUZZLE = [[NOSE[0] - 42, 652, 48], [NOSE[0] + 42, 650, 48]];

/** The way fur lies at a place on the head: away from the nose, up over the brow and back along the cheeks. */
function lie(x, y) {
    if (y > 700) return [(x - X) * 0.0018, 1];
    const dx = x - NOSE[0], dy = y - (NOSE[1] - 24), up = dy < 0;
    return up ? [dx * 0.9, dy * 1.1 - 30] : [dx * 1.4, dy * 0.7 + 26];
}
/** How dark the tabby's marks are at a place, 0 to 1. */
function marks(x, y) {
    const dx = (x - X) / 178, dy = (y - 500) / 178, side = Math.abs(dx);
    if (y > 700) return Math.max(0, Math.sin(y / 21 + side * 5 + waver(x / 60, 3)) - 0.15) * Math.min(1, side * 1.6);
    // Lines up the brow, and bars that sweep back from the eyes over the cheeks.
    const brow = dy < -0.32 && side < 0.52 ? Math.max(0, Math.cos(dx * 21) - 0.25) * Math.min(1, (-0.32 - dy) * 5) : 0;
    const cheek = side > 0.62 ? Math.max(0, Math.sin((dy - side * 0.28) * 19) - 0.25) * Math.min(1, (side - 0.62) * 5) : 0;
    return Math.min(1, brow * 1.25 + cheek * 1.2);
}
/** Where it is pale: the muzzle and chin, over the eyes, down the chest. */
const pale = (x, y) => Math.min(1, Math.max(0, ...MUZZLE.map(([u, v, r]) => 1.5 - Math.hypot(x - u, y - v) / r), 1.35 - Math.hypot((x - NOSE[0]) / 52, (y - 700) / 34), ...EYES.map(([u, v]) => 1.05 - Math.hypot((x - u) / 58, (y - v + 44) / 22))));

export function plan() {
    const p = createPlan(sheet);
    p.guide(p.axis(X, 300, 720, [[0.44, 190], [0.72, 60]]));
    p.shape('ground', box(0, 0, 960, 1160), { color: '#768a7f' });
    p.shape('dark side', [[640, 0], [960, 0], [960, 1160], [640, 1160]], { color: '#475751', edges: 'lost' });
    p.shape('body', BODY, { color: '#92795a', edges: 'soft' });
    p.shape('bib', BIB, { color: '#d6cbb8', edges: 'lost' });
    EARS.forEach((e, i) => p.shape(i ? 'right ear' : 'left ear', e.all, { color: '#86735c' }));
    p.shape('head', HEAD, { color: '#b0966f', edges: 'soft' });
    p.shape('muzzle', form(MUZZLE, { round: 20 }), { color: '#dcd2c2', edges: 'lost' });
    EYES.forEach(([x, y], i) => p.shape(i ? 'right eye' : 'left eye', ellipse(x, y, 37, 32), { color: '#8a9a48' }));
    return p;
}

export function paint(p) {
    const at = plan();
    underpaint(p, '#66756d', { how: 'flat', medium: 'gouache' });

    // Charcoal: the drawing, the darks rubbed in with a finger, the lights taken out with a rubber.
    at.sketch(p, { medium: 'charcoal', paint: { black: 0.9 }, size: 6, press: 0.8, guides: true, only: ['head', 'left ear', 'right ear', 'body'] });
    p.use({ medium: 'charcoal', size: 26, layer: 'charcoal' });
    p.passage('darks', () => {
        for (const e of EARS) blockIn(p, e.in, { black: 0.5 }, { size: 20, angle: 1.2, edge: false });
        for (const [x0, x1, y] of [[300, 430, 738], [545, 670, 736]]) for (let i = 0; i < 4; i++) p.brush([[x0, y + i * 17], [(x0 + x1) / 2, y + 22 + i * 18], [x1, y + i * 17]], { black: 0.6 }, { manner: 'draw evenly' });
        for (const [x, y] of EYES) p.brush(ellipse(x, y, 40, 34), { black: 0.7 }, { size: 9 });
        for (const e of [1, -1]) p.brush([[X + e * 150, 560], [X + e * 128, 640], [X + e * 70, 700]], { black: 0.5 }, { size: 34 });
    });
    p.passage('rubbed', () => {
        for (const [a, b] of [[[320, 744], [660, 744]], [[330, 776], [640, 780]], [[X - 146, 570], [X - 74, 696]], [[X + 146, 570], [X + 74, 696]], [[300, 300], [380, 370]], [[676, 300], [600, 366]]]) p.brush([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 8], b], {}, { medium: 'smudge', size: 40, manner: 'draw evenly' });
        for (const [x, y, r] of MUZZLE) p.brush([[x - r * 0.5, y], [x + r * 0.5, y + 4]], {}, { medium: 'eraser', size: r, manner: 'draw evenly', press: 1.3 });
    });
    p.dry();

    // The ground, broken colour with some of the tone left showing, darker on the shadow side.
    p.use({ medium: 'pastel', layer: 'ground colour', size: 46 });
    const off = (x, y) => !within(HEAD, x, y) && !within(BODY, x, y) && !EARS.some((e) => within(e.all, x, y));
    const ground = { long: 2.4, clear: off, gather: 0.1, manner: 'draw evenly' }, sway = (x, y) => 0.9 + 0.5 * waver(x / 240 + y / 300, 4);
    dabs(p, box(-60, -60, 1080, 1280), ['#72857c', '#7f9084', '#687b74'], { ...ground, size: 42, every: 34, lie: sway, name: 'ground' });
    dabs(p, box(-60, -60, 640, 900), ['#93a597', '#a3b1a0', '#8a9d93'], { ...ground, size: 34, every: 44, lie: sway, where: (x, y) => 0.95 - x / 700 - y / 1600, seed: 2, name: 'its light side' });
    dabs(p, box(600, 240, 420, 980), ['#35443f', '#43524b', '#3c4a4a'], { ...ground, size: 34, every: 36, lie: 1.1, where: (x) => 0.35 + (x - 600) / 500, seed: 3, name: 'its dark side' });

    // Under the fur: the form in five tones, light from the upper left.
    p.use({ medium: 'pastel', layer: 'under fur' });
    const light = [-0.5, -0.6, 0.62];
    model(p, BODY, ['#211a15', '#4c3d30', '#857159', '#b59d7a'], { size: 40, light, cover: 1.5, along: (x) => Math.PI / 2 + (X - x) * 0.0014, name: 'shoulders' });
    LEGS.forEach((l, i) => model(p, l, ['#2a211a', '#5a4938', '#8f7a60', '#bda581'], { size: 26, light, cover: 1.7, along: () => 1.57, edge: false, seed: 4 + i, name: 'foreleg' }));
    p.passage('between the forelegs', () => { p.brush([[X - 15, 1000], [X - 17, 1080], [X - 16, 1190]], '#1f1813', { size: 24, manner: 'draw evenly' }); for (const e of [-1, 1]) p.brush([[X - 16 + e * 150, 960], [X - 16 + e * 138, 1050], [X - 16 + e * 136, 1180]], '#2a211a', { size: 20, manner: 'press and lift' }); });
    model(p, HEAD, ['#2e251d', '#64523f', '#9c866a', '#cbb38c'], { size: 30, light, cover: 1.8, along: (x, y) => { const [a, b] = lie(x, y); return Math.atan2(b, a); }, name: 'head' });
    for (const e of EARS) {
        blockIn(p, e.all, ['#6a5847', '#5c4c3e'], { size: 18, angle: 1.57 + e.way * 0.25, name: 'ear' });
        blockIn(p, e.in, ['#b98474', '#a87266'], { size: 14, angle: 1.57 + e.way * 0.3, edge: false, name: 'inside it' });
        p.brush(e.in.slice(0, 3).map(([x, y]) => [x + e.way * 7, y]), '#3a302a', { size: 9 });
    }

    // Fur, hair by hair, in two sizes: over each place its own colour, by the light and by the tabby's marks.
    const face = rounded(HEAD), trunk = rounded(BODY), legs = LEGS.map((l) => rounded(l)), hue = (x, y, q) => {
        const low = y > 700, leg = low && y > 930 ? legs[x < X - 16 ? 0 : 1](x, y) : null, n = low ? leg ?? trunk(x, y) : face(x, y);
        const between = low && y > 985 && Math.abs(x - X + 16) < 16 + (y - 985) * 0.02, lit = between ? 0.02 : n ? Math.max(0, -n[0] * 0.5 - n[1] * 0.45 + n[2] * 0.62) * (low ? leg ? 0.92 : 0.8 - 0.25 * Math.min(1, Math.max(0, (y - 930) / 120)) : 1) : 0.45 - (x - X) / 900, dark = marks(x, y), white = pale(x, y);
        if (white > 0.35) return lit + q * 0.3 > 0.55 ? '#f1ebdf' : '#cfc5b6';
        if (dark > 0.4 + q * 0.3) return q > 0.5 ? '#33291f' : '#43372c';
        return ['#4a3a2b', '#765f48', '#a1876a', '#c6ab84', '#ead7b2'][Math.min(4, Math.max(0, Math.floor((lit * 1.15 + (q - 0.5) * 0.3) * 5)))];
    };
    const fur = (name, outline, o, size) => p.passage(name, () => coat(outline, { lie, ...o }).forEach((h, i) => { const [x, y] = h[1], q = chance(i, size, 9); if (EYES.some(([u, v]) => Math.hypot((x - u) / 45, (y - v) / 38) < 1) || Math.hypot((x - NOSE[0]) / 24, (y - NOSE[1]) / 15) < 1) return; p.brush(h.map(([u, v]) => [u, v]), hue(x, y, q), { size: size * (0.8 + 0.5 * q), manner: 'flick' }); }));
    p.use({ medium: 'pastel', brush: 'lead', layer: 'fur', tooth: 0.45 });
    fur('fur of the shoulders', BODY, { length: 48, every: 24, seed: 3 }, 8);
    fur('fur of the head', HEAD, { length: 30, every: 13, seed: 5 }, 6);
    fur('finer fur', HEAD, { length: 19, every: 11, seed: 8 }, 3.4);
    p.passage('chest', () => coat(BIB, { length: 60, every: 19, seed: 4, lie: (x) => [(x - X) * 0.004, 1] }).forEach((h, i) => p.brush(h.map(([u, v]) => [u, v]), chance(i, 5) > 0.35 ? '#f0eadc' : '#c4b8a6', { size: 7, manner: 'flick' })));
    // Its lower edge is only longer locks, fewer and fewer, over the darker fur.
    p.passage('where the chest ends', () => fringe(BIB, { length: 62, every: 9, lean: [0, 0.9], uneven: 0.8, seed: 12, where: (x, y) => (y > 780 ? 0.75 - (y - 780) / 480 : 0) }).forEach((h, i) => p.brush(h.map(([u, v]) => [u, v]), chance(i, 7) > 0.5 ? '#e4dbca' : '#b7a88f', { size: 6, manner: 'flick' })));
    // It has no outline, only where its fur ends.
    p.passage('its edge', () => {
        for (const h of fringe(HEAD, { length: 24, every: 7, lean: [0, 0.3], seed: 4, where: (x, y) => (y < 390 && Math.abs(x - X) > 60 ? 0.2 : 0.9) })) p.brush(h.map(([x, y]) => [x, y]), h[0][0] < X ? '#c0a988' : '#6b5846', { size: 4.5, manner: 'flick' });
        for (const h of fringe(BODY, { length: 34, every: 13, lean: [0, 0.8], seed: 6, where: (x, y) => (y > 760 ? 0.9 : 0) })) p.brush(h.map(([x, y]) => [x, y]), h[0][0] < X ? '#a8926f' : '#4c4035', { size: 6, manner: 'flick' });
        for (const e of EARS) {
            for (const h of fringe(e.all, { length: 13, every: 7, lean: [0, -0.4], seed: 9 })) p.brush(h.map(([x, y]) => [x, y]), e.way < 0 ? '#b39c7c' : '#7a6650', { size: 3.6, manner: 'flick' });
            for (let i = 0; i < 9; i++) { const [x, y] = [e.in[0][0] - e.way * (i * 7), e.in[0][1] - 8 - chance(i, 2) * 12]; p.brush([[x, y], [x + e.way * 13, y - 40], [x + e.way * (30 + i), y - 72 - chance(i, 3) * 26]], '#e8dfcf', { size: 3.8, manner: 'flick' }); }
        }
    });

    // Nose and mouth, in body colour, which goes on over the pastel cleanly.
    p.use({ medium: 'gouache', brush: 'round', layer: 'features' });
    const [nx, ny] = NOSE;
    blockIn(p, [[nx - 24, ny - 12], [nx, ny - 15], [nx + 24, ny - 12], [nx + 11, ny + 10], [nx, ny + 15], [nx - 11, ny + 10]], ['#b8705f', '#c07b69'], { size: 8, angle: 0, name: 'nose' });
    p.brush([[nx - 14, ny - 9], [nx + 4, ny - 11]], '#e0a797', { size: 6 });
    for (const e of [-1, 1]) {
        p.brush([[nx + e * 7, ny + 7], [nx + e * 15, ny + 2]], '#4a2a24', { size: 5, manner: 'press and lift' });
        p.brush([[nx, ny + 38], [nx + e * 22, ny + 52], [nx + e * 46, ny + 45]], '#4a3a30', { size: 4.5, manner: 'press and lift' });
        for (let k = 0; k < 9; k++) p.brush([[nx + e * (26 + (k % 3) * 13), ny + 24 + Math.floor(k / 3) * 10]], '#7a6858', { size: 3, manner: 'dab' });
    }
    p.brush([[nx, ny + 15], [nx, ny + 38]], '#4a3a30', { size: 4, manner: 'draw evenly' });

    // The eyes: a dark rim, green gold with the shadow of the lid on it, a slit, and one light from the window.
    p.use({ medium: 'gouache', brush: 'round', layer: 'eyes' });
    EYES.forEach(([x, y], i) => p.passage(i ? 'right eye' : 'left eye', () => {
        const e = i ? 1 : -1, eye = Array.from({ length: 26 }, (_, k) => { const a = k / 26 * Math.PI * 2, u = Math.cos(a), v = Math.sin(a); return [x + u * 39, y + v * (v < 0 ? 31 : 27) + u * e * -6]; });
        blockIn(p, eye.map(([u, v]) => [x + (u - x) * 1.16, y + (v - y) * 1.17]), '#241c18', { size: 11, name: 'rim' });
        blockIn(p, eye, '#9fb03c', { size: 12, angle: 1.57 });
        dabs(p, ellipse(x, y + 5, 31, 20), ['#d2cc58', '#bcc24c', '#86a03e'], { size: 5, every: 6, long: 2, lie: (u, v) => Math.atan2(v - y, u - x), gather: 0.2, seed: i + 2, name: 'iris' });
        const lid = eye.filter(([, v]) => v < y - 8).sort((a, b) => a[0] - b[0]);
        p.brush(lid.map(([u, v]) => [u, v + 7]), '#4c5a26', { size: 9, manner: 'draw evenly' });
        p.brush(lid.map(([u, v]) => [u, v - 2]), '#14100e', { size: 9, manner: 'draw evenly' });
        blockIn(p, ellipse(x, y, 11.5, 25), '#0f0d0d', { size: 8, angle: 1.57, name: 'pupil' });
        p.brush([[x - 13, y - 13], [x - 9, y - 10]], '#ffffff', { size: 10, manner: 'dab', load: 1.2 });
        p.brush([[x + 12, y + 14], [x + 18, y + 9]], '#d6d68e', { size: 5, manner: 'dab' });
        // The corner by the nose runs down.
        p.brush([[x - e * 35, y + 13], [x - e * 45, y + 27], [x - e * 48, y + 42]], '#2b211c', { size: 7, manner: 'press and lift' });
    }));
    p.use({ medium: 'gouache', brush: 'rigger', layer: 'whiskers' });
    p.passage('whiskers', () => {
        for (const e of [-1, 1]) for (let k = 0; k < 7; k++) { const x = nx + e * (36 + (k % 3) * 13), y = ny + 24 + Math.floor(k / 3) * 11, l = 175 + chance(k, e + 2) * 70, a = -0.24 + k * 0.085; p.brush([[x, y], [x + e * l * 0.5, y + l * 0.5 * a - 12], [x + e * l, y + l * a + 14]], '#fbf7ee', { size: 3.4, manner: 'flick', press: 1.3 }); }
        for (const [i, [x, y]] of EYES.entries()) for (let k = 0; k < 3; k++) p.brush([[x + (i ? 1 : -1) * (6 + k * 9), y - 48], [x + (i ? 1 : -1) * (20 + k * 16), y - 96], [x + (i ? 1 : -1) * (48 + k * 22), y - 128]], '#f3ecdf', { size: 2.6, manner: 'flick' });
    });
}
