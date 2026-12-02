// lib/city/destruction_worker.js — building destruction physics off the page's thread:
// destruction_sim.js in a bro.dynamics world of its own (multithreaded Box3D), stepped
// at 60 Hz on request, each step's deltas sent back to destruction.js for 360 Hz GPU
// interpolation.

import { createDestructionSim } from "./destruction_sim.js";

let sim = null;

self.onmessage = (ev) => {
    const m = ev.data;
    try {
        if (m.init) { sim = createDestructionSim(m.init); self.postMessage({ ready: true }); }
        if (m.tiles && m.tiles.length) sim.addTiles(m.tiles);
        if (m.hold) sim.hold(m.hold);
        if (m.wake && m.wake.length) sim.wake(m.wake);
        if (m.rejectWake) sim.rejectWake(m.rejectWake);
        if (m.fire) sim.fire(m.fire);
        if (m.step) {
            sim.step(m.step.count ?? 1);
            const { snapshot, transfers } = sim.collect();
            self.postMessage({ snapshot }, transfers);
        }
    } catch (err) {
        console.error('destruction worker: ' + err + '\n' + err.stack);
    }
};
