// test_circuit.js — Fast autonomous UI, Worker, and render verification for
// the Self-Compiling Neural Circuit (works in both live GPU and portable mode).

import { check, eq, test, done, frames } from '/lib/kit/test.js';

const C = window.__circuit;
frames(3);

test('zero-chrome: zero buttons, inputs, or selects on the display', () => {
    const controls = document.querySelectorAll('button, input, select').length;
    eq(controls, 0, 'zero interactive buttons/inputs/selects');
    const stage = document.getElementById('stage');
    check(!!stage && stage.clientWidth >= 320 && stage.clientHeight >= 240, 'full-bleed canvas sized');
});

test('non-blocking worker: boots and streams autonomous events without stalling', () => {
    for (let i = 0; i < 160 && (!C.state.ready || C.state.eventsSeen < 3); i++) {
        wallSleep(50);
        advanceTime(16);
    }
    check(C.state.ready, 'background circuit Worker online (' + C.state.mode + ')');
    check(C.state.mode === 'live_gpu_reflex' || C.state.mode === 'portable_trace', 'valid mode: ' + C.state.mode);
    check(C.state.eventsSeen >= 3, 'autonomous event stream flowing (' + C.state.eventsSeen + ' events)');
    check(C.state.specialists.length >= 1, 'initial S0 specialist active');
    check(C.state.matrix.length === 5, '5-regime holdout matrix populated');
});

test('visual oscilloscope: non-blank rendered canvas at steady frame rate', () => {
    for (let i = 0; i < 15; i++) {
        advanceTime(16);
    }
    flush();
    const img = getPixels(0, 0, 320, 180);
    let nonBg = 0;
    for (let i = 0; i < img.data.length; i += 4) {
        if (img.data[i] > 20 || img.data[i + 1] > 25 || img.data[i + 2] > 35) nonBg++;
    }
    check(nonBg > 100, 'canvas rendered live oscilloscope elements (' + nonBg + ' lit pixels)');
    check(C.state.fps > 15, 'render loop responsive (' + C.state.fps.toFixed(1) + ' FPS)');
});

done();
