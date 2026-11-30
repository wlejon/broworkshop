// Diffusion Lab on PixArt-Σ — picks the PixArt weights lib/kit/weights.js
// finds, checks the family's panels, generates a small image, cancels a run
// mid-flight, generates again. Asserts on DOM and lab state only; the images
// themselves are for the user to judge.
//
//   scripts/validate.sh --ml demos/diffusion-lab

import { check, waitFor, clickOn, setValue, text, shot, test, done } from "/lib/kit/test.js";
import { findWeights } from "/lib/kit/weights.js";
import { dlab, prefs } from "/app/lab.js";

const saved = prefs.snapshot();
const st = () => dlab.state();
const shown = (sel) => { const e = document.querySelector(sel); return !!e && getComputedStyle(e).display !== 'none'; };

try {
    waitFor(() => dlab.rpc.isReady, 'worker ready', 30000);
    waitFor(() => !st().loading, 'auto-load settles', 600000);
    const dir = findWeights(['brodiffusion/weights/pixart-sigma'], { probe: 'vae' });
    check(!!dir, 'PixArt-Sigma weights found');
    dlab.picker.path = dir;
    dlab.adoptModel(dir);
    test('a PixArt directory picks the PixArt panels', () => {
        check(st().family === 'pixart', 'family ' + st().family);
        check(document.body.dataset.family === 'pixart', 'body[data-family]');
        check(!shown('#init-section') && !shown('#identity') && !shown('#scrub'), 'SD and Sana panels hidden');
        check(!shown('.k-side.right'), 'no conditioning seam, so no axes column');
        check(+dlab.panel.get('width') === 1024 && +dlab.panel.get('steps') === 20, "the family's recipe");
    });
    clickOn(dlab.picker.button);
    waitFor(() => !st().loading, 'model load', 600000);
    test('model loaded', () => {
        check(st().loaded, 'loaded (error: ' + st().error + ')');
        check(st().modelClass === 'PixArt', 'modelClass ' + st().modelClass);
        check(/PixArt ready/.test(text('#status')), 'status ' + text('#status'));
        check(!dlab.panel.generate.disabled, 'Generate enabled');
    });

    setValue('[data-field=width] input', '512');
    setValue('[data-field=height] input', '512');
    setValue('[data-field=steps] input', '4');
    setValue('[data-field=seed] input', '7');
    dlab.panel.prompt = 'a lighthouse on a rocky coast at dawn';
    const n0 = st().images;
    clickOn(dlab.panel.generate);
    check(st().running, 'run started');
    waitFor(() => !st().running, 'generation', 300000);
    test('generation lands in the view and the gallery', () => {
        check(/^done/.test(text('#status')), 'status ' + text('#status'));
        check(st().images === n0 + 1, 'one new gallery image');
        check(dlab.view.image.width === 512 && dlab.view.image.height === 512, '512² image');
        check(/done · 4 steps/.test(dlab.bar.text), 'bar ' + dlab.bar.text);
        check(/seed 7/.test(dlab.strip.selected.meta.label), 'entry labelled with its seed');
    });
    shot('pixart');

    setValue('[data-field=steps] input', '30');
    clickOn(dlab.panel.generate);
    waitFor(() => /step [1-9]/.test(dlab.bar.text), 'first step', 120000);
    clickOn(dlab.panel.cancel);
    waitFor(() => !st().running, 'cancel settles', 60000);
    test('cancel stops the run', () => {
        check(/cancelled/.test(text('#status')), 'status ' + text('#status'));
        check(st().images === n0 + 1, 'no new gallery image');
    });
} finally {
    prefs.restore(saved);
}
done('diffusion-lab pixart');
