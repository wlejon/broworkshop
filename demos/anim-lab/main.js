// Mannequin — bro's skeletal animation, on one figure.
//
// The entry module stays thin on purpose: lab.js builds the scene and the
// animation tower, actions.js is every operation, hud.js / hud-blend.js are
// the page. Tests import lab.js and actions.js directly.

import { boot } from "/lib/kit/app.js";
import { orbitControls } from "/lib/kit/viewport3d.js";
import { canvas, cam, tick } from "/app/lab.js";
import { togglePlay, trigger } from "/app/actions.js";
import { bindHud, updateReadout, currentTopic } from "/app/hud.js";

boot();
bindHud();

// The orbit rig drives the orbit camera NODE (cameras.syncOrbit), so the app
// never calls scene.setCamera — that would deactivate the selected node.
orbitControls(canvas, cam, { minDist: 0.8 });

document.addEventListener('keydown', (ev) => {
    if (ev.target.closest('input, select, button') && ev.key !== ' ') return;
    if (ev.key === ' ' && currentTopic() === 'moves') { ev.preventDefault(); togglePlay(); }
    if (currentTopic() !== 'go') return;
    if (ev.key === 'j' || ev.key === 'J') trigger('jump');
    if (ev.key === 'v' || ev.key === 'V') trigger('wave');
});

// bro.time.now is the SCALED clock (ms): it stops when the engine is paused,
// which is the clock a state machine should age on. The pose itself is never
// touched here — the engine advances, blends and skins on its own tick.
let lastClock = bro.time.now;
let n = 0;
function frame() {
    const clock = bro.time.now;
    tick(Math.max(0, (clock - lastClock) / 1000));
    lastClock = clock;
    if (++n % 5 === 0) updateReadout();     // a 60 Hz readout is unreadable
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
