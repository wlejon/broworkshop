// What lib/paint promises: how washes, glazes and masks behave, and the outlines
// form.js makes.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_paint.js
import { createPaper } from '/lib/paint/paper.js';
import { coat, disc, form, fringe, rounded, sizeOf, within } from '/lib/paint/form.js';
import { paintable } from '/lib/paint/figure.js';
import { createFigure, egg } from '/lib/draw/figure.js';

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

// A tone: as much paint, or mask, as it says at each place.
{
    const p = await createPaper({ width: 400, height: 200 }), clean = p.image(), how = { ragged: 0, uneven: 0, soft: 1 };
    p.load('indigo');
    p.mask(box(0, 0, 400, 200), { ragged: 0, tone: (x) => (x > 340 ? 1 : 0) });
    p.area(box(20, 20, 390, 100), { indigo: 0.5 }, { ...how, tone: (x) => (x < 120 ? 0 : Math.min(1, (x - 120) / 160)) });
    p.area(box(20, 120, 120, 180), { indigo: 0.5 }, { ...how, tone: { at: [20, 120], step: 50, wide: 2, values: [0, 1] } });
    p.dry();
    const s = p.image(), l = (x0, x1, y0 = 40, y1 = 80) => light(mean(s, x0, y0, x1, y1));
    check(apart(mean(s, 40, 40, 90, 80), mean(clean, 40, 40, 90, 80)) < 2 && l(150, 170) > l(200, 220) + 8 && l(200, 220) > l(280, 300) + 8, 'a tone lays as much as it says', [l(40, 90), l(150, 170), l(200, 220), l(280, 300)]);
    check(apart(mean(s, 350, 40, 380, 80), mean(clean, 350, 40, 380, 80)) < 2, 'and a mask takes one', mean(s, 350, 40, 380, 80));
    check(l(28, 44, 135, 165) > l(90, 110, 135, 165) + 20, 'it may be a grid', [l(28, 44, 135, 165), l(90, 110, 135, 165)]);
    let why = ''; try { p.area(box(0, 0, 9, 9), {}, { tone: { at: [0, 0], step: 1, wide: 3, values: [1, 2] } }); } catch (e) { why = e.message; }
    check(why.includes('rows of 3'), 'a grid that is not whole rows is refused', why);

    // A figure: painted from its own drawing, lit from its light's side, whichever way it is turned.
    const who = createFigure({ joints: { hips: { at: [0, 0, 0] } }, parts: [
        { name: 'body', on: 'hips', fill: '#a00000', layer: 0, rings: egg(0, 40, 60) },
        { name: 'nose', on: 'hips', fill: '#0000a0', layer: (z, facing) => (facing > 0 ? 1 : null), limb: [[0, 0, 40, 12]] }] });
    const dyes = { '#a00000': { wash: { vermilion: 0.3 }, shade: { crimson: 0.4 } }, '#0000a0': { wash: { cobalt: 0.6 } } };
    const lit = [], noses = [];
    for (const [yaw, x] of [[0, 80], [Math.PI, 300]]) {
        const q = await createPaper({ width: 400, height: 200 }), it = paintable(q, who.shapes({ hips: { yaw } }, { x, y: 100, tilt: 0 }), { dyes, light: [-1, 0, 0.2] });
        const blank = mean(q.image(), x - 90 < 0 ? 200 : 20, 10, x - 90 < 0 ? 260 : 80, 60);
        it.mask(); q.load('indigo'); q.area(box(0, 0, 400, 200), { indigo: 0.6 }, how); q.dry(); it.unmask(); it.paint();
        const im2 = q.image(); lit.push(light(mean(im2, x - 26, 60, x - 14, 80)) - light(mean(im2, x + 14, 60, x + 26, 80))); noses.push(mean(im2, x - 5, 95, x + 5, 105));
        if (!yaw) { check(it.covers(x, 100) && !it.covers(x + 60, 100), 'it says what it covers'); const m = mean(im2, x - 20, 60, x - 10, 70); check(m[0] > m[2] + 40, 'nothing of what was painted round it is on it', [m, blank]); }
        q.destroy();
    }
    check(lit.every((v) => v > 12), 'the side toward the light is lighter, from the front and from behind', lit);
    check(noses[0][2] > noses[0][0] + 20 && noses[1][0] > noses[1][2] + 20, 'and what is on the front is not seen from behind', noses);
    why = ''; try { paintable(p, who.shapes({}, {}), { dyes: { '#a00000': dyes['#a00000'] } }); } catch (e) { why = e.message; }
    check(why.includes('#0000a0'), 'a fill nothing says how to paint is named', why);
    p.destroy();
}

// Rice paper drinks: a stroke's edge feathers and has no rim, and a brush nearly dry goes in streaks.
{
    const at = {};
    for (const surface of ['paper', 'rice']) {
        const p = await createPaper({ width: 400, height: 200, surface }); p.load('black');
        const blank = light(mean(p.image(), 300, 20, 380, 60));
        p.area(box(40, 40, 200, 160), { black: 0.12 }, { ragged: 0, uneven: 0 }); p.dry();
        const s = p.image(), col = (x) => light(mean(s, x, 70, x + 1, 130)), mid = light(mean(s, 90, 70, 150, 130));
        let rim = 255, wide = 0;
        for (let x = 180; x < 215; x++) rim = Math.min(rim, col(x));
        for (let x = 170; x < 260; x++) if (col(x) > mid + (blank - mid) * 0.1 && col(x) < blank - (blank - mid) * 0.1) wide++;
        at[surface] = { rim: mid - rim, wide, mid, blank }; p.destroy();
    }
    check(at.rice.rim < at.paper.rim / 2, 'a wash on rice paper dries with no rim', at);
    check(at.rice.wide > at.paper.wide + 2, 'and its edge feathers', at);

    const p = await createPaper({ width: 500, height: 200, surface: 'rice' }); p.load('black');
    const blank = light(mean(p.image(), 0, 0, 60, 30)), line = [[40, 100, 0.8], [250, 100, 0.65], [470, 100, 0.45]];
    p.draw(line, { black: 0.6 }, { medium: 'ink', brush: 'wolf', size: 90, load: 0.7, reach: 130, seed: 3 }); p.dry();
    const s = p.image(), px = (x, y) => light(mean(s, x, y, x + 1, y + 1));
    // How much of the paper is left bare inside the stroke, and how unlike neighbours are along it and across it.
    const bare = (x0, x1) => { let n = 0, all = 0; for (let y = 80; y < 120; y++) for (let x = x0; x < x1; x++, all++) if (px(x, y) > blank - 14) n++; return n / all; };
    let along = 0, across = 0;
    for (let y = 75; y < 120; y++) for (let x = 150; x < 300; x++) { along += Math.abs(px(x, y) - px(x + 5, y)); across += Math.abs(px(x, y) - px(x, y + 5)); }
    check(bare(60, 120) < 0.05 && bare(380, 440) > bare(60, 120) + 0.2, 'a brush running dry leaves the paper bare in places', [bare(60, 120), bare(380, 440)]);
    check(across > along * 1.15, 'in streaks the way it went', [along, across]);
    p.destroy();

    // Where a stroke bends its pieces meet without gaps.
    const q = await createPaper({ width: 300, height: 300 }); q.load('black');
    const arc = Array.from({ length: 25 }, (_, i) => { const a = Math.PI * (0.5 + i / 24); return [220 + 130 * Math.cos(a), 150 + 130 * Math.sin(a), 0.8]; });
    q.draw(arc, { black: 1 }, { medium: 'gouache', brush: 'round', size: 60, tooth: 0, thirst: 0 });
    const im3 = q.image(), dark = []; for (let i = 0; i < 200; i++) { const a = Math.PI * (0.6 + 0.8 * i / 200), x = Math.round(220 + 145 * Math.cos(a)), y = Math.round(150 + 145 * Math.sin(a)); dark.push(light(mean(im3, x, y, x + 1, y + 1))); }
    check(Math.max(...dark) - Math.min(...dark) < 45, 'a bend has no gaps on its outside', [Math.min(...dark), Math.max(...dark)]);
    q.destroy();
}

const skin = rounded(disc(0, 0, 50)), n0 = skin(0, 0), n1 = skin(35, 0), n2 = skin(0, -30);
check(n0[2] > 0.99 && Math.abs(n1[0] - 0.7) < 0.08 && Math.abs(n1[1]) < 0.05 && Math.abs(n2[1] + 0.6) < 0.08 && skin(70, 0) === null, 'a disc is round as a ball is', [n0, n1, n2]);

const ball = form([[0, 0, 50]], { round: 1, step: 4 });
check(Math.abs(Math.abs(sizeOf(ball)) / (Math.PI * 2500) - 1) < 0.03, 'a form of one circle is that circle', sizeOf(ball));
check(form([[0, 0, 20], [200, 0, 20]], { all: true }).length === 2, 'circles far apart are two pieces');
check(form([[[0, 0, 20], [200, 0, 20]]], { all: true }).length === 1, 'a limb through them is one');
const o = disc(0, 0, 60), hairs = coat(o, { every: 10 });
check(hairs.length > 20 && hairs.every((h) => within(o, h[0][0], h[0][1]) && within(o, h[2][0], h[2][1])), 'a coat stays inside its outline', hairs.length);
check(fringe(o).length > 20 && fringe(o).every((h) => Math.hypot(h[2][0], h[2][1]) > 60), 'a fringe ends outside it', fringe(o).length);

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
