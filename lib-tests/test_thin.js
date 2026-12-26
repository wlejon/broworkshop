// Leaves, petals and stems in the round (lib/paint/thin.js), and thin watercolour built up on them (lib/paint/wash.js).
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_thin.js
import { createPaper } from '/lib/paint/paper.js';
import { contour, seenDark } from '/lib/paint/pencil.js';
import { along, blade, egg, fanned, ovate, pinnate, seen, toothed, tube } from '/lib/paint/thin.js';
import { touchIn, washIn } from '/lib/paint/wash.js';
import { check, done, near, test } from '/lib/kit/test.js';

const flat = (o = {}) => blade({ spine: [[0, 0, 0], [0, -1, 0], [0, -2, 0]], wide: 0.5, ...o }), box = { at: [200, 350], scale: 150, within: [0, 0, 400, 400] };
const count = (s, f) => { let n = 0; s.each((k) => { if (f(k)) n++; }); return n; };

await test('a flat leaf is as large as it is drawn, shows its face, and is lit as it lies', () => {
    const s = seen([flat()], { ...box, light: [0, 0, 1] }), k = s.cell(200, 200); let area = 0; const f = ovate(); for (let i = 0; i < 1000; i++) area += f((i + 0.5) / 1000) / 1000;
    near(count(s, () => true), area * 300 * 150, 300, 'px of it'); check(count(s, (q) => s.back[q]) === 0, 'no under side'); near(s.nz[k], 1, 0.001, 'it faces us'); near(s.shade[k], 0, 0.01, 'in full light');
    near(s.t[k], 0.5, 0.01, 'half way along'); near(s.v[k], 0, 0.02, 'on its middle'); near(s.v[s.cell(230, 200)] * s.v[s.cell(170, 200)], -0.18, 0.05, 'two sides'); check(s.cell(20, 200) === -1, 'nothing beside it');
    near(Math.abs(Math.sin(s.way(1, 0)(200, 200))), 1, 0.01, 'along it is up the page'); near(Math.abs(Math.cos(s.way(0, 1)(200, 200))), 1, 0.01, 'across it is across');
    near(s.toLine(s.cell(209, 200), (t, v) => v), 9.5, 1, 'px from its middle');
});

await test('one that turns over shows its back, and one edge rolled in does on that side only', () => {
    const turned = seen([flat({ turn: [[0, 0], [0.3, 0], [0.6, Math.PI], [1, Math.PI]] })], box); check(!turned.back[turned.cell(200, 320)] && turned.back[turned.cell(200, 110)] === 1, 'face below, back above');
    const rolled = seen([flat({ cup: { left: 0, right: [[0, 0], [0.4, 3], [1, 3]] } })], box), sides = [-1, 1].map((e) => count(rolled, (k) => rolled.back[k] && Math.sign(rolled.v[k]) === e)); check(Math.min(...sides) < 20 && Math.max(...sides) > 800, 'one side', sides);
    const parts = turned.edges(); check(parts.some((e) => e.back) && parts.some((e) => !e.back), 'and its lines are given for both');
});

await test('what is nearer hides, tucks in and shades what is behind', () => {
    const s = seen([flat({ name: 'far' }), tube({ name: 'near', spine: [[-1, -1, 0.4, 0.1], [1, -1, 0.4, 0.1]] })], { ...box, light: [0, -0.8, 0.6] }); check(s.name[s.which[s.cell(200, 200)]] === 'near' && s.name[s.which[s.cell(200, 300)]] === 'far', 'order');
    check(s.close[s.cell(200, 217)] > 0.1 && s.close[s.cell(200, 300)] === 0, 'tucked under its edge', s.close[s.cell(200, 217)]); let most = 0; for (let y = 218; y < 330; y++) most = Math.max(most, s.cast[s.cell(200, y)]); check(most > 0.6 && s.cast[s.cell(200, 130)] < 0.05, 'its shadow falls away from the light', most);
    const line = s.edges().filter((e) => s.name[e.id] === 'near'), far = s.edges().filter((e) => s.name[e.id] === 'far'); check(line.some((e) => e.whole) && far.every((e) => !e.whole), 'the edge between is drawn once, by the nearer');
});

await test('teeth, veins, seeds, and numbers along a leaf', () => {
    const plain = seen([flat()], box), cut = seen([flat({ teeth: toothed(10, { deep: 0.3 }) })], box), n = [plain, cut].map((s) => count(s, () => true)); check(n[1] < n[0] * 0.97 && n[1] > n[0] * 0.8, 'teeth take a little off', n);
    check(pinnate(8)(0.5, 0) === 4 && Math.abs(fanned(9)(0.3, 0) - 0.5) < 1e-9, 'veins are whole numbers'); check(pinnate(8)(0.5, 1) < 4, 'they run forward');
    near(along([[0, 1], [1, 3]])(0.5), 2, 1e-9, 'between'); check(along(4)(0.2) === 4 && along((t) => t)(0.2) === 0.2, 'a number, a function');
    const e = seen([egg({ from: [0, 0, 0], to: [0, -1, 0], r: 0.3 })], box); near(count(e, () => true) / (Math.PI * 75 * 45), 1, 0.12, 'an egg'); check(e.nz[e.cell(200, 275)] > 0.95, 'faces us in the middle');
});

await test('a wash goes by its field, and touches come to what is asked, edges too', async () => {
    const page = await createPaper({ width: 400, height: 400, tooth: 0.4, grain: 3, relief: 0.05, warmth: 1 }), s = seen([flat()], box); page.load('sap', 'indigo');
    const bare = seenDark(page)(200, 200); washIn(page, s.field((k) => (s.t[k] > 0.5 ? 0.9 : 0.2)), { sap: 0.4 }); const d = seenDark(page); check(d(200, 120) > d(200, 290) + 0.1 && d(200, 290) > bare + 0.01 && Math.abs(d(40, 200) - bare) < 0.01, 'much, little, none', [d(200, 120), d(200, 290), bare]);
    page.blank(); page.load('sap', 'indigo');
    const n = touchIn(page, (x, y) => { const k = s.cell(x, y); return k < 0 ? null : 0.45; }, { paints: [{ sap: 0.5 }, { sap: 0.6, indigo: 0.2 }], way: (x, y) => s.way(1, 0.5)(x, y) ?? 0, within: [100, 20, 200, 340] }), only = (x, y) => s.cell(x, y) >= 0, seenNow = seenDark(page, { soft: 9, only });
    const middle = seenNow(200, 200), edge = seenNow(266, 220); near(middle, 0.45, 0.1, 'the middle'); near(edge, middle, 0.13, 'the edge is no darker for the white beside it'); check(n > 200 && Math.abs(seenDark(page)(40, 200) - bare) < 0.01, 'and nothing past it', n);
    // (Its line once fell on a rounding error where it looks straight at the light.)
    page.load('graphite', 'black'); for (const e of s.edges()) check(contour(page, e.line, { open: true, light: [1, 0, 0] }) > 0, 'a line round it'); page.destroy();
});
done();
