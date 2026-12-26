// Repaint without a model: the pixel helpers (mask bits, soft edge, fill modes,
// outlines), the part of the picture the model is given, and the page: opening
// a picture, painting with the mouse, undo, more picture at an edge, tries laid
// over the picture, keeping one, and saving. The model's own work is
// test_generate.js (ml).
// Run: scripts/validate.sh tools/inpainting-studio

import { check, eq, near, test, done, frames, clickOn, press, setValue, text, q, shot } from "/lib/kit/test.js";
import { appPath, imageDataFromFile } from "/lib/kit/ml.js";
import { studio, prefs, open, buildOpts } from "/app/lib/app.js";
import { maskBits, coverage, maskToRgba, fillMasked, edgeMap, softAlpha, FILL_MODES } from "/app/lib/pixels.js";
import { MAX_SIDE, maskBox, workArea } from "/app/lib/stage.js";

const fs = require('fs'), os = require('os');
const CTRL = 0x0040;
const saved = prefs.snapshot();
const img = (w, h, f) => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const c = f(x, y), i = (y * w + x) * 4;
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3] == null ? 255 : c[3];
    }
    return { width: w, height: h, data: d };
};
const stage = () => studio.stage;
const cov = () => coverage(stage().mask.alpha().map((a) => (a > 30 ? 1 : 0)));
const at = (p, x, y) => Array.from(p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 3));
/** A stroke between two points given as parts of the picture. */
function stroke(x0, y0, x1, y1) {
    const r = q('#mask').getBoundingClientRect(), X = (u) => r.left + r.width * u, Y = (v) => r.top + r.height * v;
    mouseMove(X(x0), Y(y0));
    mouseDown(X(x0), Y(y0), 0);
    for (let i = 1; i <= 8; i++) mouseMove(X(x0 + (x1 - x0) * i / 8), Y(y0 + (y1 - y0) * i / 8));
    mouseUp(X(x1), Y(y1), 0);
    flush();
}
/** What the model would give back: one colour all over. */
async function fakeTry(work, r, g, b) {
    const { width, height } = work.area;
    stage().addTry(work, await createImageBitmap(new ImageData(img(width, height, () => [r, g, b]).data, width, height)));
    flush();
}

try {
    frames(3);

    test('mask bits, coverage and the white-on-black mask', () => {
        const bits = maskBits(img(4, 4, (x) => [0, 0, 0, x < 2 ? 200 : 10]));
        eq(Array.from(bits.slice(0, 4)), [1, 1, 0, 0], 'row 0');
        eq(coverage(bits), 0.5, 'coverage');
        const rgba = maskToRgba(bits, 4, 4);
        eq([rgba[0], rgba[3], rgba[8], rgba[11]], [255, 255, 0, 255], 'white repaint, black keep, opaque');
    });

    test('the soft edge is whole where marked and nothing further off', () => {
        const bits = new Uint8Array(32 * 32);
        for (let y = 10; y < 22; y++) for (let x = 10; x < 22; x++) bits[y * 32 + x] = 1;
        const a = softAlpha(bits, 32, 32, 3).data, get = (x, y) => a[(y * 32 + x) * 4 + 3];
        eq([get(16, 16), get(11, 16), get(2, 16)], [255, 255, 0]);
        check(get(8, 16) > 0 && get(8, 16) < 255, 'falling off outside: ' + get(8, 16));
    });

    test('fill modes only touch masked pixels', () => {
        const src = img(16, 16, (x) => (x < 8 ? [200, 40, 40] : [40, 40, 200]));
        const bits = new Uint8Array(256);
        for (let y = 4; y < 12; y++) for (let x = 6; x < 10; x++) bits[y * 16 + x] = 1;
        eq(Array.from(fillMasked(src, bits, 'original').data), Array.from(src.data), 'original is a copy');
        for (const mode of Object.keys(FILL_MODES).filter((m) => m !== 'original')) {
            const out = fillMasked(src, bits, mode, 3).data;
            eq([out[0], out[2]], [200, 40], mode + ': unmasked kept');
            const i = (8 * 16 + 7) * 4;
            check(out[i] !== 200 || out[i + 2] !== 40, mode + ': masked pixel changed');
        }
        eq(Array.from(fillMasked(src, bits, 'noise', 9).data), Array.from(fillMasked(src, bits, 'noise', 9).data), 'noise repeats per seed');
        const c = fillMasked(src, bits, 'color').data, i = (8 * 16 + 7) * 4;
        check(Math.abs(c[i] - 120) < 2 && Math.abs(c[i + 2] - 120) < 2, 'color = mean of the border ring: ' + c[i] + ',' + c[i + 2]);
    });

    test('outlines mark the step edge only', () => {
        const e = edgeMap(img(16, 16, (x) => (x < 8 ? [0, 0, 0] : [255, 255, 255]))).data;
        eq(e[(8 * 16 + 7) * 4], 255, 'edge column lit');
        eq(e[(8 * 16 + 2) * 4], 0, 'flat area dark');
    });

    test('the model is given the part around the mask', () => {
        const alpha = new Uint8Array(20 * 10);
        alpha[3 * 20 + 4] = alpha[6 * 20 + 9] = 200;
        eq(maskBox(alpha, 20, 10, 30), { x: 4, y: 3, w: 6, h: 4 });
        eq(maskBox(new Uint8Array(200), 20, 10, 30), null, 'nothing marked');
        const small = workArea({ x: 900, y: 500, w: 60, h: 60 }, 2000, 1500);
        eq([small.w, small.h, small.width, small.height], [512, 512, 512, 512], 'one to one for a small place');
        check(small.x <= 900 && small.x + small.w >= 960 && small.y <= 500 && small.y + small.h >= 560, 'it is inside');
        const corner = workArea({ x: 0, y: 0, w: 60, h: 60 }, 2000, 1500);
        eq([corner.x, corner.y], [0, 0], 'never over the edge');
        const wide = workArea({ x: 0, y: 700, w: 2000, h: 40 }, 2000, 1500);
        eq([wide.x, wide.w], [0, 2000], 'all of a wide place');
        check(wide.width % 64 === 0 && wide.height % 64 === 0 && Math.abs(wide.width * wide.height - 262144) < 40000, 'as many pixels as the model is used to: ' + wide.width + 'x' + wide.height);
        near(wide.width / wide.height, wide.w / wide.h, 0.05, 'in shape');
    });

    test('starts with nothing but a picture to open', () => {
        check(q('#work').hidden && q('#save').hidden, 'no tools yet');
        check(/Open a picture/.test(text('#start')), 'the way in');
    });
    shot('start');

    const street = appPath('../../demos/vision-lab/assets/street.jpg');
    const original = imageDataFromFile(street);
    open(street);
    frames(2);

    test('a picture opens at its own size', () => {
        eq([stage().width, stage().height], [1024, 768]);
        eq(text('#name'), 'street.jpg');
        check(q('#go').disabled, 'nothing painted, nothing to do');
        const r = q('#stage').getBoundingClientRect(), v = q('#viewport').getBoundingClientRect();
        check(r.width > 200 && r.left >= v.left && r.right <= v.right && r.top >= v.top && r.bottom <= v.bottom, 'it fits');
        near(r.width / r.height, 1024 / 768, 0.01, 'in shape');
    });

    test('painting, rubbing out and undo', () => {
        stroke(0.35, 0.5, 0.6, 0.5);
        const painted = cov();
        check(painted > 0.005 && painted < 0.2, 'a stroke of ' + painted.toFixed(3));
        check(!q('#undo').disabled, 'one step');
        clickOn('#tool [data-value=eraser]');
        stroke(0.45, 0.5, 0.46, 0.5);
        const rubbed = cov();
        check(rubbed < painted, 'rubbed out some');
        clickOn('#tool [data-value=brush]');
        clickOn('#mask-invert');
        near(cov(), 1 - rubbed, 0.02, 'the rest instead');
        press('z', CTRL);
        press('z', CTRL);
        near(cov(), painted, 1e-6, 'two steps back');
        clickOn('#mask-clear');
        eq(cov(), 0, 'cleared');
        press('z', CTRL);
        near(cov(), painted, 1e-6, 'and back');
    });

    test('the brush is as wide as it looks', () => {
        setValue('#brush-size', 96);
        eq(stage().mask.size, 96);
        press(']');
        eq(stage().mask.size, 104, 'the ] key');
        press('[');
        near(stage().mask.scale, 1024 / q('#mask').getBoundingClientRect().width, 1e-6);
    });
    shot('painted');

    const work = stage().work();
    await fakeTry(work, 200, 0, 0);
    await fakeTry(work, 0, 0, 200);
    const mid = [Math.round(1024 * 0.47), Math.round(768 * 0.5)];

    test('tries lie over the picture, and nothing else in it changes', () => {
        eq(document.querySelectorAll('#tries button').length, 2);
        eq(stage().at, 1, 'the newest is shown');
        const p = stage().pixels();
        eq(at(p, ...mid), [0, 0, 200], 'the try, where it was painted');
        eq(at(p, 5, 5), at(original, 5, 5), 'a corner');
        eq(at(p, work.area.x + 2, work.area.y + 2), at(original, work.area.x + 2, work.area.y + 2), 'the part the model saw but was not asked for');
        clickOn('#tries button');
        eq(at(stage().pixels(), ...mid), [200, 0, 0], 'the first one, by a click');
    });
    shot('tries');

    test('Before shows the picture while it is held', () => {
        const b = q('#before').getBoundingClientRect();
        mouseDown(b.left + 5, b.top + 5, 0);
        check(q('#shown').hidden, 'held');
        mouseUp(b.left + 5, b.top + 5, 0);
        check(!q('#shown').hidden, 'let go');
    });

    test('painting on keeps the try that is shown; undo gives the choice back', () => {
        stroke(0.1, 0.2, 0.15, 0.2);
        eq(stage().tries.length, 0);
        eq(at(stage().pixels(), ...mid), [200, 0, 0], 'it is the picture now');
        check(cov() < 0.05, 'with only the new stroke painted');
        press('z', CTRL);
        eq([stage().tries.length, stage().at], [2, 0], 'both tries are back');
        press('z', CTRL);
        press('z', CTRL);
        eq(at(stage().pixels(), ...mid), at(original, ...mid), 'and the picture as it was');
    });

    test('more picture at an edge', () => {
        clickOn('#mask-clear');
        clickOn('[data-grow=e]');
        eq([stage().width, stage().height], [1280, 768], 'a quarter as much again');
        const p = stage().pixels();
        eq(at(p, 10, 300), at(original, 10, 300), 'the old part is where it was');
        const mirror = at(p, 1024 + 20, 300), from = at(original, 1023 - 20, 300);
        check(mirror.every((v, i) => Math.abs(v - from[i]) < 12), 'the new part mirrors it: ' + mirror + ' / ' + from);
        near(cov(), 256 / 1280, 0.03, 'and is marked');
        clickOn('[data-grow=n]');
        eq(stage().height, 960);
        eq(at(stage().pixels(), 10, 192 + 300), at(original, 10, 300), 'moved down');
        press('z', CTRL);
        press('z', CTRL);
        eq([stage().width, stage().height], [1024, 768], 'undone');
        for (let i = 0; i < 8; i++) stage().grow('e');
        eq(stage().width, MAX_SIDE, 'as large as it gets');
        clickOn('[data-grow=e]');
        check(/2048/.test(text('#status')), 'and says so: ' + text('#status'));
    });

    open(street);
    stroke(0.4, 0.5, 0.5, 0.5);
    setValue('#from', 'noise');
    setValue('#change', 0.6);
    const opts = await buildOpts(stage().work());
    test('what a Repaint sends', () => {
        eq(opts.strength, 0.6);
        eq(prefs.data.from, 'noise', 'kept for next time');
        const init = imageDataFromFile(opts.initImagePath), mask = imageDataFromFile(opts.maskImagePath);
        eq([init.width, init.height, mask.width, mask.height], [opts.width, opts.height, opts.width, opts.height]);
        check(opts.controls === undefined, 'nothing to follow before a model has it');
    });

    test('saving writes the picture as it is seen', () => {
        const file = os.tmpdir() + '/bro-repaint-test-' + Date.now() + '.png';
        setPickedFiles(file);
        clickOn('#save');
        const back = imageDataFromFile(file);
        eq([back.width, back.height], [1024, 768]);
        eq(at(back, 700, 300), at(original, 700, 300));
        check(!studio.changed && /Saved/.test(text('#status')), text('#status'));
        fs.unlinkSync(file);
    });
} finally {
    prefs.restore(saved);
}
done();
