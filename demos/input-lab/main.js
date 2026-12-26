// Try Your Controls: everything bro accepts as input, one topic at a time: a
// controller (17 buttons, 4 axes, rumble), keys and what they are bound to,
// touches, two-finger gestures, typing (with an IME's unfinished letters) and
// the microphone. The numbers of each are behind Details.
//
//   gamepad.js   the live controller (drawn by pad-draw.js), its numbers, rumble
//   actions.js   what steers the ship: isActionPressed as a dot beside
//                getActionStrength as a bar, chips that rebind live
//   ship.js      a ship whose ONLY input is getActionStrength()
//   touch.js     every touch with its trail, a measured pointer-capture demo,
//                the raw pointer/touch stream beside its compat mouse events
//   gestures.js  a map driven by gesturestart / change / end
//   ime.js       composition: preedit, derived range, commit; the keys held
//   mic.js       the bro.mic chunk tap: fixed-cadence chunks, AGC, a peak scope
//
// The frame loop is one place: poll the gamepads once, then every panel reads
// that same snapshot. This file is the thin boot; tests import the modules.

import { boot, fixedStep, tabs, toggleButton } from "/lib/kit/index.js";
import { initGamepadPanel, tickGamepadPanel, pollPads } from "/app/gamepad.js";
import { initActionPanel, tickActionPanel } from "/app/actions.js";
import { initShip, tickShip, drawShip, updateShipReadout } from "/app/ship.js";
import { initPointerPanel, tickPointerPanel } from "/app/touch.js";
import { initGesturePanel, tickGesturePanel } from "/app/gestures.js";
import { initImePanel } from "/app/ime.js";
import { initMicPanel, tickMicPanel } from "/app/mic.js";

const app = boot({});

initGamepadPanel(app.status);
initActionPanel();
initShip();
initPointerPanel();
initGesturePanel();
initImePanel();
initMicPanel(app.status);

const HOW = {
    keys: 'Click a key to change it, right-click to take it away',
    pinch: 'Pinch, turn or slide. With a mouse: wheel, Shift and drag, drag',
};
let topic = '';
tabs('#topics', {
    onChange(name) {
        topic = name;
        document.getElementById('how').textContent = HOW[name] || '';
        app.status.set('');
        if (name === 'type') document.getElementById('imeInput').focus();
    },
});
toggleButton('#details', {
    onChange(on) { for (const side of document.querySelectorAll('.k-side:not(#binds)')) side.hidden = !on; },
});

// Fixed-step ship: the same stick deflection must travel the same distance
// whatever the frame rate, or the analog comparison is muddied.
const step = fixedStep(1 / 60);
let last = performance.now();

function frame() {
    const now = performance.now();
    const dt = Math.min(0.25, (now - last) / 1000);   // a stall must not fast-forward the sim
    last = now;
    pollPads();                                       // one poll, shared by every panel
    tickGamepadPanel(topic === 'pad');
    tickActionPanel();
    if (topic === 'touch') tickPointerPanel();
    if (topic === 'pinch') tickGesturePanel();
    if (topic === 'mic') tickMicPanel();
    step(dt, tickShip);
    if (topic === 'keys') { drawShip(); updateShipReadout(); }
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
