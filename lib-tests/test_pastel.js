// What pastel promises: powder on the heights of the sheet and not in its pits (powder.bk), a sheet of the colour asked for
// (pigments.js), a finger that moves it, and a picture worked up and down from the paper (pastel.js).
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_pastel.js
import { createPaper } from '/lib/paint/paper.js';
import { linear } from '/lib/paint/palette.js';
import { soften, sticks, work } from '/lib/paint/pastel.js';
import { check, done, near, test } from '/lib/kit/test.js';

const PAPER = '#8f8172', ALL = ['white', 'black', 'gamboge', 'orange', 'crimson', 'ultramarine', 'cerulean', 'viridian'];
const sheet = async (o) => { const p = await createPaper({ width: 400, height: 300, surface: 'velvet', color: PAPER, seed: 3, ...o }); p.load(...ALL); return p; };
const mean = (im, x0, y0, x1, y1) => { const s = [0, 0, 0]; let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++, n++) for (let c = 0; c < 3; c++) s[c] += im.data[(y * im.width + x) * 4 + c]; return s.map((v) => v / n); };
const apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** The share of a place that a test of its pixels holds for. */
const share = (im, x0, y0, x1, y1, f) => { let n = 0, all = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++, all++) { const o = (y * im.width + x) * 4; if (f([im.data[o], im.data[o + 1], im.data[o + 2]])) n++; } return n / all; };
const flat = (y, p, x0 = 40, x1 = 360, n = 9) => Array.from({ length: n }, (_, i) => [x0 + (x1 - x0) * i / (n - 1), y, p, 1, 0, 0]);
const covered = (c) => apart(c, rgb(PAPER)) > 45;

test('a sheet is of the colour asked for', async () => {
    for (const surface of ['velvet', 'laid']) for (const color of [PAPER, '#3f5566', '#c9b48e']) { const p = await sheet({ surface, color }), c = mean(p.image(), 0, 0, 400, 300); check(apart(c, rgb(color)) < 12, `${surface} ${color}: ${c.map(Math.round)}`); p.destroy(); }
});

test('how hard it is pressed is how much of the paper it hides', async () => {
    const p = await sheet(), [white] = sticks(p, { white: '#f4efe6' }, { color: PAPER });
    [0.2, 0.45, 0.9].forEach((k, i) => p.draw(flat(60 + i * 80, k), white.paint, { medium: 'pastel', size: 40 }));
    const im = p.image(), got = [0, 1, 2].map((i) => share(im, 80, 52 + i * 80, 320, 68 + i * 80, covered)); p.destroy();
    check(got[0] > 0.08 && got[0] < 0.4 && got[1] > got[0] + 0.15 && got[1] < 0.8 && got[2] > 0.9, `${got}`);
});

test('a second colour lies on the heights and leaves the first in the pits', async () => {
    const p = await sheet(), [red, blue] = ['#b5403a', '#6fa0dc'].map((c) => sticks(p, { c }, { color: PAPER })[0]);
    p.draw(flat(150, 0.95), red.paint, { medium: 'pastel', size: 90 }); p.draw(flat(150, 0.35), blue.paint, { medium: 'pastel', size: 60 });
    const im = p.image(), b = share(im, 80, 140, 320, 160, (c) => c[2] > c[0] + 30), r = share(im, 80, 140, 320, 160, (c) => c[0] > c[2] + 30); p.destroy();
    check(b > 0.12 && r > 0.2, `blue ${b}, red ${r}`);
});

test('into how many pieces a stroke is cut makes no difference', async () => {
    const got = [];
    for (const n of [3, 60]) { const p = await sheet(), [w] = sticks(p, { w: '#f4efe6' }, { color: PAPER }); p.draw(flat(150, 0.5, 40, 360, n), w.paint, { medium: 'pastel', size: 50, seed: 4 }); got.push(share(p.image(), 80, 135, 320, 165, covered)); p.destroy(); }
    near(got[0], got[1], 0.05, 'cover');
});

test('a finger fills the pits, and carries colour on; fixative stops it', async () => {
    const got = [];
    for (const fixed of [false, true]) {
        const p = await sheet(), [w] = sticks(p, { w: '#f4efe6' }, { color: PAPER });
        p.draw(flat(150, 0.5, 40, 200), w.paint, { medium: 'pastel', size: 70 }); if (fixed) p.fix();
        const rough = share(p.image(), 80, 140, 180, 160, (c) => !covered(c)), before = mean(p.image(), 204, 140, 218, 160);
        for (let i = 0; i < 3; i++) p.draw(flat(150, 0.8, 90, 260), {}, { medium: 'smudge', brush: 'finger', size: 50 });
        const im = p.image(); got.push({ rough, after: share(im, 110, 140, 180, 160, (c) => !covered(c)), on: apart(mean(im, 204, 140, 218, 160), before) }); p.destroy();
    }
    check(got[0].after < got[0].rough * 0.6 && got[0].on > 12, `moved ${JSON.stringify(got[0])}`); check(got[1].on < got[0].on * 0.4, `fixed ${JSON.stringify(got[1])}`);
});

test('a picture is brought nearer, and where the paper is right it is left', async () => {
    const p = await sheet(), box = sticks(p, { night: '#2b2c45', rust: '#b0502c', peach: '#f0b080', cream: '#fff0d0' }, { color: PAPER }), paper = linear(PAPER);
    const colors = ['#40384a', PAPER, '#e8b890'], want = (x) => linear(colors[Math.min(2, Math.floor(x / 134))]), blank = p.image(), off = (im, i) => apart(mean(im, 12 + i * 134, 30, 122 + i * 134, 270), rgb(colors[i]));
    let n = 0; const count = work(p, want, { box, each: () => n++ }), im = p.image();
    check(off(im, 0) < off(blank, 0) * 0.45 && off(im, 2) < off(blank, 2) * 0.45, `${[0, 1, 2].map((i) => [off(blank, i), off(im, i)])}`);
    check(share(im, 165, 30, 235, 270, covered) < 0.03, `the middle: ${share(im, 165, 30, 235, 270, covered)}`);
    check(n === Object.values(count).reduce((a, b) => a + b, 0) && n > 20, `${n} strokes`);
    const a = soften(p, () => 1, { size: 40 }), told = []; soften(p, () => 1, { size: 40, each: (k) => told.push(k) }); check(a > 10 && told.at(-1) === a, `${a} times with a finger`);
    p.destroy();
});

done('pastel');
