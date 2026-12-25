// A garden wall, in pen and wash: old brick in the sun, a green door, a climbing rose and pots at its foot.
// The pen says what things are, the washes what light is on them, and a little gouache the flowers.
import { box, createPlan, ellipse } from '/lib/paint/plan.js';
import { contour, dabs, grouped, spatter } from '/lib/paint/passage.js';
import { disc, form } from '/lib/paint/form.js';
import { chance, waver } from '/lib/draw/line.js';

export const title = 'Garden wall';
export const sheet = { width: 1200, height: 880, surface: 'paper', tooth: 0.7, palette: ['lemon', 'ochre', 'burntSienna', 'rose', 'cobalt', 'ultramarine', 'sap', 'white'] };

const TOP = 196, FOOT = 690, DOOR = { x: 742, y: 306, w: 178, h: 384 };
const WALL = [[0, TOP + 6], [420, TOP - 2], [820, TOP + 4], [1200, TOP - 4], [1200, FOOT + 6], [0, FOOT]];
const ARCH = [...ellipse(DOOR.x + DOOR.w / 2, DOOR.y + 58, DOOR.w / 2, 58, { from: Math.PI, to: Math.PI * 2, points: 18 }), [DOOR.x + DOOR.w, FOOT], [DOOR.x, FOOT]];
// The rose: where its leaves are thick, along two stems that come up by the door and go over it.
const STEMS = [[[676, 700], [668, 560], [640, 430], [668, 300], [600, 220], [470, 206], [330, 238]], [[684, 700], [700, 540], [704, 380], [740, 270], [850, 232], [960, 250], [1030, 330]]];
const LEAVES = form([[[664, 336, 34], [672, 290, 56], [590, 226, 62], [470, 214, 58], [350, 244, 44], [300, 290, 24]], [[730, 280, 48], [840, 236, 50], [960, 250, 44], [1024, 318, 30]]], { round: 40, step: 8 });
const POTS = [
    { x: 150, y: 742, w: 62, h: 104, color: { burntSienna: 0.55, ochre: 0.25 }, plant: 'tall' },
    { x: 288, y: 758, w: 46, h: 72, color: { burntSienna: 0.42, rose: 0.12 }, plant: 'round' },
    { x: 1046, y: 748, w: 70, h: 112, color: { burntSienna: 0.6, ochre: 0.2 }, plant: 'round' },
];
const pot = ({ x, y, w, h }) => [[x - w, y - h], [x + w, y - h], [x + w * 0.98, y - h * 0.78], [x + w * 0.88, y - h * 0.78], [x + w * 0.68, y], [x + w * 0.3, y + 7], [x - w * 0.3, y + 7], [x - w * 0.68, y], [x - w * 0.88, y - h * 0.78], [x - w * 0.98, y - h * 0.78]];
const bush = ({ x, y, h, w, plant }, i) => (plant === 'tall' ? form([[[x, y - h, 26], [x - 6, y - h - 90, 34], [x + 4, y - h - 170, 20]]], { round: 20, step: 7 }) : form([[x, y - h - w * 0.5, w * 0.85], [x - w * 0.7, y - h - w * 0.25, w * 0.55], [x + w * 0.7, y - h - w * 0.3, w * 0.55]], { round: 24, step: 7 }));
const inDoor = (x, y, more = 0) => x > DOOR.x - more && x < DOOR.x + DOOR.w + more && y > DOOR.y - more;

export function plan() {
    const p = createPlan(sheet);
    p.guide(p.thirds());
    p.shape('sky', box(0, 0, 1200, 240), { color: '#c3d4e2' });
    p.shape('path', [[0, FOOT], [1200, FOOT + 6], [1200, 880], [0, 880]], { color: '#d9ccb0' });
    p.shape('wall', WALL, { color: '#c99b7c' });
    p.shape('door', ARCH, { color: '#6d9384' });
    p.shape('rose', LEAVES, { color: '#7c9060', edges: 'soft' });
    POTS.forEach((o, i) => { p.shape(`plant ${i + 1}`, bush(o, i), { color: '#829665', edges: 'soft' }); p.shape(`pot ${i + 1}`, pot(o), { color: '#c08058' }); });
    return p;
}

export function paint(p) {
    const at = plan(), ink = { ultramarine: 0.55, burntSienna: 0.8 };
    at.sketch(p, { only: ['wall', 'door', 'rose', 'pot 1', 'pot 2', 'pot 3'], press: 0.4, twice: false });

    // The pen first, waterproof: it is not drawn round everything, only where the eye needs it.
    p.use({ medium: 'pen', size: 2.4, layer: 'pen' });
    p.passage('coping', () => {
        for (const [y, s] of [[TOP - 4, 2], [TOP + 20, 3]]) for (let x = -10; x < 1200; x += 190) p.brush([[x, y + 3 * waver(x / 200, s)], [x + 100, y + 3 * waver(x / 200 + 0.5, s)], [x + 184, y + 3 * waver(x / 200 + 1, s)]], ink, { manner: 'stroke', press: 1.2 });
        for (let x = 30; x < 1200; x += 88 + 20 * chance(x, 2)) p.brush([[x, TOP - 2], [x + 2, TOP + 20]], ink, { press: 0.9 });
    });
    // Where bricks are told one by one, by the pen and by the wash both; between those places the wall is only a colour.
    const shown = grouped({ size: 200, much: 0.36, seed: 6 }), brick = [];
    for (let y = TOP + 26, r = 0; y < FOOT - 8; y += 24, r++) for (let x = -20 - (r % 2) * 32; x < 1200; x += 64) if (!inDoor(x + 32, y + 12, 26)) brick.push([x, y, r]);
    p.passage('bricks', () => {
        for (const [x, y, r] of brick) {
            // In clumps, and hardly at all where the sun is full on it.
            if (chance(x, r, 3) > 0.9 * shown(x + 32, y + 12)) continue;
            const u = x + 3 + chance(x, r) * 3, v = y + 2 + chance(x, r, 1) * 2;
            // Round it from any corner, either way, and as far as the hand happens to go: some whole, some only a mark.
            const e = (k) => 3 * (chance(x, r, k) - 0.5), round = [[u + e(11), v + e(12)], [u + 57 + e(13), v + e(14)], [u + 57 + e(15), v + 19 + e(16)], [u + e(17), v + 19 + e(18)]], from = Math.floor(chance(x, r, 5) * 4), way = chance(x, r, 6) > 0.5 ? 1 : 3, far = 1 + Math.floor(chance(x, r, 7) * 4);
            const line = Array.from({ length: far + 1 }, (_, k) => round[(from + way * k) % 4]);
            if (far < 4) { const [a, b] = line.slice(-2), t = 0.35 + 0.65 * chance(x, r, 9); line[far] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
            p.brush(line, ink, { size: 1.5 + 0.9 * chance(x, r, 10), press: 0.75 + 0.35 * chance(x, r, 19), corners: true });
        }
    });
    p.passage('door', () => {
        contour(p, [[DOOR.x, FOOT], ...ARCH.slice(0, 19)], ink, { closed: false, size: 3 });
        for (let i = 1; i < 6; i++) { const x = DOOR.x + DOOR.w * i / 6, top = DOOR.y + 58 - 58 * Math.sqrt(1 - ((i - 3) / 3) ** 2); p.brush([[x, top + 4], [x + 1, FOOT - 180], [x, FOOT - 4]], ink, { size: 2 }); }
        for (const y of [420, 610]) { p.brush([[DOOR.x + 6, y], [DOOR.x + 118, y + 1]], ink, { size: 4 }); p.brush([[DOOR.x + 6, y + 10], [DOOR.x + 112, y + 10]], ink, { size: 2.4 }); }
        contour(p, disc(DOOR.x + DOOR.w - 24, 524, 9), ink, { size: 2.6 });
        // The arch of bricks on end over it.
        for (let i = 0; i <= 17; i++) { const a = Math.PI + Math.PI * i / 17, c = Math.cos(a), s = Math.sin(a), ox = DOOR.x + DOOR.w / 2, oy = DOOR.y + 58; p.brush([[ox + c * (DOOR.w / 2 + 3), oy + s * 61], [ox + c * (DOOR.w / 2 + 31), oy + s * 90]], ink, { size: 1.9 }); }
        p.brush([[DOOR.x - 24, FOOT + 14], [DOOR.x + DOOR.w + 24, FOOT + 16]], ink, { size: 3 });
        p.brush([[DOOR.x - 24, FOOT + 32], [DOOR.x + DOOR.w + 24, FOOT + 35]], ink, { size: 2.6 });
    });
    p.passage('rose stems', () => { for (const s of STEMS) for (const d of [0, 6]) p.brush(s.map(([x, y], i) => [x + d + 4 * waver(i, d), y, 1 - i * 0.1]), ink, { size: 3 }); });
    /** Leaves as a pen makes them: a loop, or half of one, all ways. */
    const scribble = (outline, every, seed, where = () => 1) => dabs(p, outline, ink, { size: 1.9, every, long: 6.5, lie: (x, y) => chance(x, y) * 6.28, gather: 0.55, where, seed, manner: 'stroke', name: 'leaves' });
    scribble(LEAVES, 12, 2);
    p.passage('pots', () => POTS.forEach((o, i) => {
        contour(p, pot(o), ink, { size: 2.8 });
        p.brush([[o.x - o.w * 0.88, o.y - o.h * 0.76], [o.x, o.y - o.h * 0.73], [o.x + o.w * 0.88, o.y - o.h * 0.76]], ink, { size: 2.2 });
        for (let k = 0; k < 9; k++) { const u = o.x + o.w * (0.2 + k * 0.055), v = o.y - o.h * 0.68; p.brush([[u, v], [u - o.w * 0.13, v + o.h * (0.62 - k * 0.025)]], ink, { size: 1.6, press: 0.8 }); }
        scribble(bush(o, i), 10, 5 + i);
    }));
    p.dry();

    // Washes, light to dark, letting each dry. The sky first, and it runs down behind the leaves.
    p.passage('sky', () => {
        p.area([[-10, -10], [1210, -10], [1210, 200], [-10, 200]], { cobalt: 0.34 }, { layer: 'wash', water: 0.8, to: { cobalt: 0.1, ochre: 0.03 }, till: [0, 190], ragged: 4, uneven: 0.4 });
        for (const [x, y, r] of [[250, 62, 34], [330, 50, 40], [420, 72, 28], [860, 98, 30], [950, 84, 36]]) p.lift([[x - r, y + 6, r * 0.5], [x, y, r], [x + r * 1.4, y + 8, r * 0.5]], 0.75, { area: false, soft: 14, layer: 'wash' });
        p.dry();
    });
    p.passage('wall', () => {
        const over = [[-10, TOP - 4], [1210, TOP - 6], [1210, FOOT + 4], [-10, FOOT]];
        p.mask(ARCH, { layer: 'wash' });
        p.area(over, { ochre: 0.24, burntSienna: 0.14 }, { layer: 'wash', water: 0.75, uneven: 0.9, ragged: 3 });
        p.flow(50);
        // Other colours let into it wet: no old wall is one red.
        for (let i = 0; i < 22; i++) { const x = chance(i, 1) * 1200, y = TOP + 40 + chance(i, 2) * 420; p.stroke([[x - 50, y, 18], [x + 60, y + 8, 26]], [{ burntSienna: 0.3 }, { rose: 0.12, burntSienna: 0.12 }, { cobalt: 0.12 }, { sap: 0.12, ochre: 0.1 }][i % 4], { layer: 'wash', water: 0.35, soft: 22, wetOnly: true }); }
        p.flow(90);
        p.dry();
        // Then single bricks, some of those that the pen has round it.
        for (const [x, y, r] of brick) { const q = chance(x, r, 8); if (chance(x, r, 20) > 0.7 * shown(x + 32, y + 12)) continue; p.area([[x + 4, y + 3], [x + 59, y + 2], [x + 60, y + 20], [x + 4, y + 21]], q < 0.33 ? { burntSienna: 0.36, rose: 0.08 } : q < 0.7 ? { burntSienna: 0.26, ochre: 0.1 } : { ultramarine: 0.12, burntSienna: 0.2 }, { layer: 'wash', water: 0.4, ragged: 1, soft: 1.5 }); }
        p.dry();
        p.unmask(ARCH.map(([x, y]) => [DOOR.x + DOOR.w / 2 + (x - DOOR.x - DOOR.w / 2) * 1.05, y === FOOT ? y + 8 : y - 5]), { layer: 'wash' });
    });
    p.passage('path', () => {
        p.area([[-10, FOOT], [1210, FOOT + 6], [1210, 890], [-10, 890]], { ochre: 0.17, burntSienna: 0.05 }, { layer: 'wash', water: 0.8, to: { ochre: 0.26, burntSienna: 0.1 }, from: [0, FOOT], till: [0, 880], uneven: 0.45 });
        p.dry();
        dabs(p, [[0, 720], [1200, 724], [1200, 880], [0, 880]], ink, { medium: 'pen', layer: 'pen', size: 2, every: 21, long: 3.4, lie: 0.05, gather: 1, vary: 0.8, where: (x, y) => 0.35 + 0.4 * (y - 720) / 160, name: 'gravel' });
    });
    p.passage('door washed', () => {
        p.area(ARCH, { sap: 0.2, cobalt: 0.36 }, { layer: 'wash', water: 0.7, to: { sap: 0.3, ultramarine: 0.45 }, from: [DOOR.x, 0], till: [DOOR.x + DOOR.w, 0], ragged: 1 });
        p.flow(40); p.dry();
        // The thickness of the wall throws its shadow on the door.
        p.area([[DOOR.x, FOOT], [DOOR.x, 364], [DOOR.x + 26, 324], [DOOR.x + 90, 306], [DOOR.x + 160, 326], [DOOR.x + 100, 334], [DOOR.x + 40, 362], [DOOR.x + 24, 400], [DOOR.x + 24, FOOT]], { ultramarine: 0.4, burntSienna: 0.16 }, { layer: 'wash', water: 0.45, soft: 3 });
        p.dry();
    });
    const greens = (outline, name, seed) => p.passage(name, () => {
        const o = { layer: 'wash', ragged: 9, soft: 3 };
        p.area(outline, { sap: 0.24, lemon: 0.3 }, { ...o, water: 0.7, uneven: 1 });
        p.flow(30);
        p.area(outline, { sap: 0.4, ultramarine: 0.16 }, { ...o, water: 0.4, wetOnly: true, soft: 12, tone: (x, y) => Math.max(0, waver(x / 34 + 9, seed) * 0.6 + waver(y / 26, seed + 3) * 0.7) });
        p.flow(70); p.dry();
        p.area(outline, { sap: 0.5, ultramarine: 0.36, burntSienna: 0.1 }, { ...o, water: 0.45, tone: (x, y) => (waver(x / 17, seed + 7) + waver(y / 14 + x / 60, seed + 8) > 0.45 ? 1 : 0) });
        p.dry();
    });
    greens(LEAVES, 'rose leaves', 3);
    POTS.forEach((o, i) => greens(bush(o, i), 'plant', 20 + i * 5));
    p.passage('pots washed', () => {
        for (const o of POTS) { p.area(pot(o), o.color, { layer: 'wash', water: 0.6, ragged: 1.5 }); p.flow(25); p.stroke([[o.x + o.w * 0.72, o.y - o.h * 0.94, o.w * 0.16], [o.x + o.w * 0.56, o.y - o.h * 0.4, o.w * 0.2], [o.x + o.w * 0.44, o.y, o.w * 0.18]], { ultramarine: 0.34, burntSienna: 0.3 }, { layer: 'wash', water: 0.35, soft: 9 }); }
        p.dry();
    });

    // Shadow last, one clear blue violet over everything, falling to the right and down: it is this that is the sun.
    p.passage('shadows', () => {
        const shade = { ultramarine: 0.3, rose: 0.08, burntSienna: 0.05 }, o = { layer: 'shadow', water: 0.5, ragged: 5, soft: 3, uneven: 0.6 };
        p.area(LEAVES.map(([x, y]) => [x + 34, y + 44]), shade, { ...o, ragged: 12, tone: (x, y) => (y > TOP + 24 && !inDoor(x, y) ? 0.55 + 0.45 * Math.sign(waver(x / 21, 5) + waver(y / 18, 6)) : 0) });
        p.stroke(Array.from({ length: 13 }, (_, i) => [i * 100, TOP + 30 + 3 * waver(i, 2), 8]), shade, o);
        for (const q of POTS) p.area([[q.x - q.w * 0.6, q.y + 6], [q.x + q.w * 0.6, q.y - 4], [q.x + q.w * 2.1, q.y + 12], [q.x + q.w * 2.6, q.y + 26], [q.x + q.w * 0.9, q.y + 28]], shade, { ...o, ragged: 3 });
        p.area([[DOOR.x - 24, FOOT + 34], [DOOR.x + DOOR.w + 24, FOOT + 37], [DOOR.x + DOOR.w + 50, FOOT + 54], [DOOR.x - 4, FOOT + 50]], shade, { ...o, ragged: 2 });
        p.dry();
    });

    // Flowers: the only body colour, and not many.
    p.use({ medium: 'gouache', brush: 'round', layer: 'flowers' });
    // Loose leaves first, off the edge of the mass and thinning out down the stems, so that it has no outline.
    p.passage('loose leaves', () => {
        const leaf = (x, y, i, big = 1) => { const a = chance(i, 21) * 6.28, l = (7 + 8 * chance(i, 22)) * big; p.brush([[x, y], [x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5], [x + Math.cos(a) * l, y + Math.sin(a) * l]], ['#4d6430', '#6d8540', '#8fa355', '#39502c'][i % 4], { size: 7 * big, manner: 'press and lift' }); };
        LEAVES.forEach(([x, y], i) => { if (chance(i, 23) < 0.75) leaf(x + (chance(i, 24) - 0.5) * 34, y + (chance(i, 25) - 0.4) * 34, i); });
        STEMS.forEach((s, k) => { for (let i = 0; i < 60; i++) { const y = 330 + 330 * chance(i, k, 26) ** 1.7; let j = 0; while (j < s.length - 2 && s[j + 1][1] > y) j++; const [a, b] = [s[j], s[j + 1]], t = (y - a[1]) / (b[1] - a[1] || 1); leaf(a[0] + (b[0] - a[0]) * t + (chance(i, k, 27) - 0.5) * (52 - (y - 330) * 0.1), y, i + 60 * k, 1.1); } });
    });
    p.passage('roses', () => {
        let n = 0;
        for (let i = 0; i < 90 && n < 34; i++) {
            const [x, y] = LEAVES[Math.floor(chance(i, 1) * LEAVES.length)], u = x + (chance(i, 2) - 0.5) * 30, v = y + (chance(i, 3) - 0.35) * 46, r = 7 + chance(i, 4) * 7;
            if (chance(i, 5) < 0.35 + 0.4 * waver(u / 90, 11)) continue;
            n++;
            p.brush([[u - r * 0.4, v], [u + r * 0.4, v + 1]], n % 4 ? '#d8788a' : '#e7a2a6', { size: r * 1.7, manner: 'dab' });
            p.brush([[u - r * 0.3, v + r * 0.35], [u + r * 0.35, v + r * 0.25]], '#b04a64', { size: r * 0.55, manner: 'press and lift' });
            p.brush([[u - r * 0.35, v - r * 0.35], [u + r * 0.15, v - r * 0.45]], '#fbdcd6', { size: r * 0.6, manner: 'dab' });
        }
    });
    dabs(p, bush(POTS[1], 1), ['#f5efe2', '#fffaf0'], { size: 7, every: 15, long: 0.4, name: 'white flowers' });
    dabs(p, bush(POTS[0], 0), ['#8d7fc0', '#a79ad0'], { size: 7, every: 14, long: 1.4, lie: 1.5, name: 'blue flowers' });
    dabs(p, bush(POTS[2], 2), ['#e0903c', '#eab050'], { size: 8, every: 18, long: 0.6, name: 'orange flowers' });
    spatter(p, [420, 800], { ochre: 0.5, burntSienna: 0.3 }, { medium: 'gouache', layer: 'flowers', spread: 260, drops: 34, size: 3.4, seed: 4 });
}
