// Repaint on the real model (GPU): paint over the cyclist in the street picture
// and ask for an empty street, twice, keep one, and add picture at an edge that
// follows the outlines. Asserts on the page and its state; the pictures are to
// be looked at.
// Run: scripts/validate.sh --ml tools/inpainting-studio

import { check, eq, test, done, waitFor, clickOn, setValue, text, q, shot, skip } from "/lib/kit/test.js";
import { findWeights } from "/lib/kit/weights.js";
import { appPath, gpuAvailable, imageDataFromFile } from "/lib/kit/ml.js";
import { studio, prefs, open, SD15_CANDIDATES } from "/app/lib/app.js";

if (!bro.diffusion || bro.diffusion.available === false || !gpuAvailable()) skip('needs bro.diffusion and a GPU');
if (!findWeights(SD15_CANDIDATES, { probe: 'tokenizer/vocab.json' })) skip('no SD 1.5 weights (' + SD15_CANDIDATES.join(', ') + ')');

const saved = prefs.snapshot();
const stage = () => studio.stage;
const idle = () => !studio.loading && !studio.run && !q('#go').disabled;
function repaint(ask, seed, ms) {
    studio.seed = seed;
    q('#ask').value = ask;
    clickOn('#go');
    waitFor(() => idle() || studio.error, 'repaint', ms);
    if (studio.error) throw new Error(studio.error);
}

try {
    waitFor(() => studio.rpc.isReady, 'worker ready', 30000);
    const street = appPath('../../demos/vision-lab/assets/street.jpg'), original = imageDataFromFile(street);
    open(street);
    setValue('#change', 1);
    setValue('#steps', 20);
    setValue('#from', 'blur');
    setValue('#follow', 'none');
    // The cyclist and the shadow.
    const m = stage().mask, C = [[545, 260], [560, 400], [500, 560], [420, 600], [600, 600], [450, 440], [480, 690]];
    m.change('Paint', () => { for (const [x, y] of C) m.dab(x, y, 90); });
    repaint('an empty cobbled street with cafe tables at sunset, photograph', 11, 600000);
    test('the first Repaint loads the model and shows a try', () => {
        check(studio.loaded, 'loaded');
        eq(document.querySelectorAll('#tries button').length, 1);
        check(!q('#shown').hidden, 'shown');
        const p = stage().pixels(), i = (100 * 1024 + 900) * 4;
        eq(Array.from(p.data.slice(i, i + 3)), Array.from(original.data.slice(i, i + 3)), 'the rest is untouched');
        check(!(studio.lastParams.opts.controls || []).some((c) => c.scale > 0), 'following nothing');
    });
    shot('empty-street');
    repaint('a red bicycle leaning on a lamp post, photograph', 12, 600000);
    test('another try beside it', () => eq(document.querySelectorAll('#tries button').length, 2));
    shot('second-try');

    clickOn('#tries button');
    clickOn('[data-grow=w]');
    test('more picture keeps the try that was shown', () => eq([stage().width, stage().tries.length], [1280, 0]));
    if (studio.controlnets.includes('canny')) setValue('#follow', 'canny');
    repaint('cafe terrace under a dark awning at sunset, photograph', 13, 600000);
    test('the new edge is painted', () => {
        eq(stage().tries.length, 1);
        const c = studio.lastParams.opts.controls;
        if (studio.controlnets.includes('canny')) check(c[studio.controlnets.indexOf('canny')].scale > 0, 'following the outlines');
        check(/^Repaint again/.test(text('#status')), text('#status'));
    });
    shot('wider');
} finally {
    prefs.restore(saved);
}
done();
