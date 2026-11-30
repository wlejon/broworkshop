// Lighting Lab — the panel drives the scene, the HDR sky loads, light rigs
// switch, and the orbit viewport answers real mouse input.
// Run: scripts/validate.sh demos/lighting-demo
import { check, eq, frames, setValue, text, center, clickOn, shot, test, done } from "/lib/kit/test.js";

frames(20);

// A coarse fingerprint of the viewport, to tell "the view changed".
function fingerprint() {
    const c = center('#stage');
    let s = '';
    for (let dy = -300; dy <= 300; dy += 120) for (let dx = -500; dx <= 500; dx += 125) {
        const p = getPixel(Math.round(c.x + dx), Math.round(c.y + dy));
        s += (p.r >> 4) + ',' + (p.g >> 4) + ',' + (p.b >> 4) + ';';
    }
    return s;
}

test('boots under the clear sky with the RGB rig', () => {
    eq(text('#status'), 'ready');
    check(/loaded|HDRI missing/.test(text('#envStatus')), 'env status: ' + text('#envStatus'));
    eq(text('#exposureVal'), '-1.5 EV');
    eq(text('#sunVal'), '3.0');
    check(document.querySelector('#rig [data-value="rgb"]').classList.contains('active'), 'rgb rig active');
});
shot('main');

test('sliders update their readouts', () => {
    setValue('#exposure', 1.5);
    eq(text('#exposureVal'), '+1.5 EV');
    setValue('#exposure', -1.5);
    setValue('#sun', 6);
    eq(text('#sunVal'), '6.0');
    setValue('#sun', 3);
});

test('rigs and materials change the picture', () => {
    setValue('#animate', false);           // hold the lights still
    frames(3);
    const before = fingerprint();
    clickOn('#rig [data-value="spot"]');
    frames(3);
    const spotRig = fingerprint();
    check(spotRig !== before, 'spot rig changed the frame');
    const metal = document.getElementById('metal');
    metal.value = '#a0c8ff';
    metal.dispatchEvent(new Event('input'));
    frames(3);
    check(fingerprint() !== spotRig, 'metal colour changed the frame');
    clickOn('#tonemap [data-value="reinhard"]');
    frames(2);
    shot('spot');
});

test('environment select switches sky or clears it', () => {
    setValue('#hdri', 'belfast_sunset_puresky');
    frames(5);
    check(/loaded|HDRI missing/.test(text('#envStatus')), 'env status: ' + text('#envStatus'));
    shot('sunset');
    setValue('#hdri', '');
    eq(text('#envStatus'), '');
});

test('wheel zoom and right-drag orbit move the camera', () => {
    frames(3);
    const before = fingerprint();
    const c = center('#stage');
    wheel(c.x + 300, c.y, 6);
    frames(3);
    const zoomed = fingerprint();
    check(zoomed !== before, 'wheel changed the view');
    mouseDown(c.x + 300, c.y, 2);
    mouseMove(c.x + 420, c.y + 40);
    mouseUp(c.x + 420, c.y + 40, 2);
    frames(3);
    check(fingerprint() !== zoomed, 'right-drag orbited the view');
});

done('lighting-demo');
