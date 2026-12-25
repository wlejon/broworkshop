// lib/print: a plank with its grain, cuts that take away and are never put back, and inks that lie over each other as inks do.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { away, block } from '/lib/print/block.js';
import { colorOf, inked, inkOf, over, print, seen } from '/lib/print/press.js';
import { plank } from '/lib/print/wood.js';
import { disc } from '/lib/paint/form.js';
import { paperBands } from '/lib/paint/pigments.js';

const box = (x, y, w, h) => [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]], make = (o = {}) => block(plank({ wide: 60, high: 40, per: 5, seed: 2, ...o })), at = (b, f, x, y) => f[Math.floor(y * b.per) * b.W + Math.floor(x * b.per)], mean = (f) => f.reduce((s, v) => s + v, 0) / f.length;
const cutAt = (b, x, y) => at(b, b.edge, x, y) > 0;

await test('how far to the nearest', () => {
    const W = 40, H = 30, is = new Uint8Array(W * H); is[5 * W + 7] = is[20 * W + 31] = 1; const d = away(is, W, H); for (const [x, y] of [[0, 0], [7, 5], [20, 12], [39, 29], [19, 13]]) near(d[y * W + x], Math.min(Math.hypot(x - 7, y - 5), Math.hypot(x - 31, y - 20)), 1e-3, `${x}, ${y}`);
});
await test('the grain runs along the plank, and a knot is round', () => {
    const rough = (w, dx, dy) => { let s = 0; for (let y = 0; y < w.H - 8; y += 3) for (let x = 0; x < w.W - 8; x += 3) s += Math.abs(w.soft[y * w.W + x] - w.soft[(y + dy) * w.W + x + dx]); return s; };
    const down = plank({ wide: 60, high: 60, per: 5, off: 30, seed: 1 }), across = plank({ wide: 60, high: 60, per: 5, off: 30, across: true, seed: 1 }); check(rough(down, 4, 0) > 1.7 * rough(down, 0, 4), 'down'); check(rough(across, 0, 4) > 1.7 * rough(across, 4, 0), 'across'); check(down.soft.every((v) => v >= 0 && v <= 1));
    const plain = plank({ wide: 60, high: 60, per: 5, seed: 1 }), knot = plank({ wide: 60, high: 60, per: 5, seed: 1, knots: [[30, 30, 5]] }), hard = (w) => { let s = 0; for (let y = 145; y < 155; y++) for (let x = 145; x < 155; x++) s += w.soft[y * w.W + x]; return s / 100; }; check(hard(knot) < 0.45 && hard(knot) < hard(plain), 'a knot is hard'); eq(knot.soft[0].toFixed(2), plain.soft[0].toFixed(2), 'and far from it nothing is changed');
});
await test('a cut is as wide as it is said to be, deeper in its middle, pointed for a v and round for a u', () => {
    const b = make(); b.cut([[5, 10], [55, 10]], { width: 4 }); b.cut([[5, 30], [55, 30]], { width: 4, tool: 'u' }); const wide = (x, y) => { let n = 0; for (let j = 0; j < b.H; j++) if (Math.abs(j / b.per - y) < 8 && b.edge[j * b.W + Math.floor(x * b.per)] > 0) n++; return n / b.per; };
    near(wide(28, 10), 4, 0.7, 'v'); near(wide(28, 30), 4, 0.7, 'u'); check(at(b, b.deep, 28, 10) > at(b, b.deep, 28, 11.4), 'deepest in the middle'); check(wide(52.5, 30) > wide(52.5, 10) + 0.6, 'a gouge ends round, a v runs out'); check(wide(7, 10) > wide(53, 10), 'in quickly, out slowly'); eq(b.cuts, 2); throws(() => b.cut([[0, 0], [5, 5]], { tool: 'saw' }), /no tool 'saw'/);
});
await test('a tone takes away what the light says, by separate cuts', () => {
    for (const share of [0.3, 0.6]) { const b = make(); b.hatch(box(-4, -4, 68, 48), { way: () => 0.3, light: () => share, pitch: 2.4, long: [15, 40] }); near(1 - b.standing(box(5, 5, 50, 30)), share * 0.92, 0.13, `${share}`); check(b.cuts > 20, `${b.cuts} cuts`); }
    const b = make(); b.hatch(box(-4, -4, 68, 48), { way: () => 0, light: () => 0.5, pitch: (x) => (x < 30 ? 1.5 : 4), long: [50, 60] }); const rows = (x) => { let n = 0; for (let j = 1; j < b.H; j++) if ((b.edge[j * b.W + x * b.per] > 0) !== (b.edge[(j - 1) * b.W + x * b.per] > 0)) n++; return n; }; check(rows(12) > 1.6 * rows(50), `closer where the pitch is less: ${rows(12)} and ${rows(50)}`);
});
await test('a form is turned: wide cuts in the light, none in the dark, round it as hoops', () => {
    const r = 16, c = [30, 20], facing = (x, y) => { const u = (x - c[0]) / r, v = (y - c[1]) / r, q = u * u + v * v; return q < 1 ? [u, v, Math.sqrt(1 - q)] : null; }, b = make(), ball = [disc(...c, r)]; b.turn(ball, { facing, light: [-1, -0.4, 0.5], pitch: 1.8, back: 0, round: [0, 1, 0] });
    const left = b.standing([disc(22, 18, 5)]), right = b.standing([disc(40, 23, 4)]); check(left < 0.5 && right > 0.9, `${left} and ${right} are left`); check(!cutAt(b, 1, 1) && !cutAt(b, 58, 38), 'nothing outside it'); let rim = 0; for (let i = 0; i < 60; i++) if (cutAt(b, c[0] + (r - 0.2) * Math.cos(i), c[1] + (r - 0.2) * Math.sin(i))) rim++; eq(rim, 0, 'its outline stands');
});
await test('what is held is not cut, and shapes are kept to', () => {
    const b = make(); b.hold([disc(30, 20, 8)]); b.clear(box(10, 5, 40, 30)); check(!cutAt(b, 30, 20) && !cutAt(b, 36, 20), 'held'); check(cutAt(b, 15, 10) && cutAt(b, 40, 20), 'cleared'); check(!cutAt(b, 5, 5) && !cutAt(b, 55, 20), 'not beyond'); near(b.standing(box(10, 5, 40, 30)), Math.PI * 64 / 1200, 0.02);
    const c = make(); c.clear(box(0, 0, 60, 40), { less: [box(20, 10, 10, 10)] }); check(!cutAt(c, 25, 15) && cutAt(c, 35, 15), 'less'); throws(() => c.clear([[0, 0], [5, 5]]), /list of outlines/); throws(() => c.clear([[[0, 0], [5, 5]]]), /at least three points/);
});
await test('a border can be cut along: half of it is on the side it may be on', () => {
    const b = make(), side = box(0, 0, 30, 40); b.cut([[30, 2], [30, 38]], { width: 3, within: side }); check(cutAt(b, 29.2, 20) && !cutAt(b, 30.6, 20));
});
await test('a roller misses what is cut and finds ridges far from anything standing', () => {
    const b = make(); b.clear(box(4, 4, 52, 32), { level: 0.1 }); const f = inked(b), none = inked(b, { sag: 0 }); check(at(b, f, 2, 20) > 0.4, 'the rim is inked'); eq(at(b, f, 5.2, 20), 0, 'close to it nothing is'); const inside = (g) => { let n = 0; for (let y = 60; y < 140; y++) for (let x = 60; x < 240; x++) if (g[y * b.W + x] > 0) n++; return n; }; check(inside(f) > 20 && inside(none) === 0, `${inside(f)} places are touched`);
    const half = inked(make(), { much: (x) => (x < 30 ? 1 : 0) }); check(mean(half) > 0.2 && half[b.W - 5] === 0, 'wiped');
});
await test('inks lie over each other: yellow and blue are green, and the order tells', () => {
    const paper = paperBands(0.5), y = inkOf({ gamboge: 0.7 }), b = inkOf({ cobalt: 0.45, phthalo: 0.15 }), r = inkOf({ vermilion: 0.7 }), g = colorOf(over(over(paper, y, 1), b, 1)); check(g[1] > g[0] && g[1] > g[2], `green: ${g.map((v) => v.toFixed(2))}`); const o = colorOf(over(over(paper, y, 1), r, 1)); check(o[0] > 2 * o[1] && o[1] > o[2], 'orange'); const none = colorOf(over(paper, b, 1e-6)), bare = colorOf(paper); near(none[2], bare[2], 0.01, 'no ink is paper'); check(colorOf(over(paper, b, 1.2))[0] < colorOf(over(paper, b, 0.4))[0], 'more is darker');
});
await test('blocks out of true show it, and nothing else moves', () => {
    const a = make(), b = make({ seed: 5 }), hole = [disc(30, 20, 8)]; a.clear(hole, {}); b.clear(hole, {}); const pass = (block, ink, o) => ({ block, ink, sag: 0, ...o }), px = (s, x, y) => { const i = (Math.floor((y + 5) * 5) * s.W + Math.floor((x + 5) * 5)) * 4; return [...s.image.data.slice(i, i + 3)]; }, white = ([p, q, r]) => p > 215 && q > 215 && r > 205;
    const s = print([pass(a, { gamboge: 0.7 }), pass(b, { cobalt: 0.6 }, { off: [3, 0] })], { margin: 5 }); eq([s.W, s.H].join(), '350,250'); check(white(px(s, 32, 20)), 'white where both are open'); const [r1, , b1] = px(s, 23.2, 20), [r2, , b2] = px(s, 39.6, 20); check(b1 > r1, 'blue alone on one side'); check(r2 > b2 + 60, 'yellow alone on the other'); check(white(px(s, -3, 20)), 'a margin');
    throws(() => print([]), /one to four blocks/); throws(() => print([pass(a, { gamboge: 1 }), pass(block(plank({ wide: 30, high: 40, per: 5 })), { cobalt: 1 })]), /not of one size/); throws(() => inkOf({ mud: 1 }), /no pigment 'mud'/);
});
await test('the block is seen the other way round, and all of it is the same for the same seeds', () => {
    const b = make(); b.clear(box(0, 0, 20, 40), {}); const im = seen(b, { ink: { black: 1 } }), light = (x) => { let s = 0; for (let y = 50; y < 150; y++) s += im.data[(y * b.W + x) * 4]; return s / 100; }; check(light(250) > light(50) + 60, 'what is cut on the left is on its right'); const again = make(); again.clear(box(0, 0, 20, 40), {}); check(again.edge.every((v, i) => v === b.edge[i]) && inked(again).every((v, i, f) => v === f[i]), 'the same');
});
done('print');
