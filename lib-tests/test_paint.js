// What lib/paint promises: how washes, glazes and masks behave, and the outlines
// form.js makes.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_paint.js
import { createPaper } from '/lib/paint/paper.js';
import { coat, disc, form, fringe, sizeOf, within } from '/lib/paint/form.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** The mean colour of a part of the page. */
const mean = (im, x0, y0, x1, y1) => {
    const s = [0, 0, 0];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) s[c] += im.data[(y * im.width + x) * 4 + c];
    return s.map((v) => v / ((x1 - x0) * (y1 - y0)));
};
const light = (c) => (c[0] + c[1] + c[2]) / 3;
const apart = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

const page = await createPaper({ width: 400, height: 300 });
const bare = page.image();
page.load('lemon', 'phthalo', 'indigo');

page.mask(box(40, 40, 80, 80));
page.unmask(box(60, 30, 90, 90));
page.area(box(20, 20, 180, 130), { indigo: 0.5 }, { ragged: 0, uneven: 0 });
page.area(box(220, 20, 320, 130), { lemon: 0.6 }, { ragged: 0, uneven: 0 });
page.dry();
let im = page.image();
check(apart(mean(im, 44, 46, 54, 74), mean(bare, 44, 46, 54, 74)) < 2, 'a mask keeps the paper bare', mean(im, 44, 46, 54, 74));
check(apart(mean(im, 66, 46, 76, 74), mean(bare, 66, 46, 76, 74)) > 40, 'and takes paint where it was taken off', mean(im, 66, 46, 76, 74));
let rim = 255;
for (let x = 174; x < 184; x++) rim = Math.min(rim, light(mean(im, x, 50, x + 1, 100)));
check(rim < light(mean(im, 110, 50, 150, 100)) - 6, 'a wash dries with a dark rim', [rim, light(mean(im, 110, 50, 150, 100))]);

page.flow(80);
check(apart(mean(page.image(), 20, 20, 320, 130), mean(im, 20, 20, 320, 130)) === 0, 'a dry page does not move');

page.area(box(270, 20, 380, 130), { phthalo: 0.25 }, { ragged: 0, uneven: 0 });
page.dry();
im = page.image();
const green = mean(im, 285, 50, 305, 100), yellow = mean(im, 235, 50, 255, 100), blue = mean(im, 335, 50, 365, 100);
check(green[1] > green[0] + 15 && green[1] > green[2] + 15, 'blue glazed over yellow is green', { green, yellow, blue });
check(blue[2] > blue[0] && yellow[0] > yellow[2], 'and each is itself beside it', { yellow, blue });

let threw = '';
try { page.area(box(0, 0, 9, 9), { rose: 1 }); } catch (e) { threw = e.message; }
check(threw.includes('rose'), 'a pigment that is not loaded is named', threw);
page.destroy();

const ball = form([[0, 0, 50]], { round: 1, step: 4 });
check(Math.abs(Math.abs(sizeOf(ball)) / (Math.PI * 2500) - 1) < 0.03, 'a form of one circle is that circle', sizeOf(ball));
check(form([[0, 0, 20], [200, 0, 20]], { all: true }).length === 2, 'circles far apart are two pieces');
check(form([[[0, 0, 20], [200, 0, 20]]], { all: true }).length === 1, 'a limb through them is one');
const o = disc(0, 0, 60), hairs = coat(o, { every: 10 });
check(hairs.length > 20 && hairs.every((h) => within(o, h[0][0], h[0][1]) && within(o, h[2][0], h[2][1])), 'a coat stays inside its outline', hairs.length);
check(fringe(o).length > 20 && fringe(o).every((h) => Math.hypot(h[2][0], h[2][1]) > 60), 'a fringe ends outside it', fringe(o).length);

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
