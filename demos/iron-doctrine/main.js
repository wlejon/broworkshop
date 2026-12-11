// main.js — Iron Doctrine: Autonomous Continental-Scale 3-Tier Neural Theater.
// Zero buttons, zero expected inputs — launch and watch 1,600+ physical units
// self-organize across a twin-river continent under 3 cooperating GPU models.

import { boot } from '/lib/kit/app.js';
import { fixedStep } from '/lib/kit/ui.js';
import { createWorld, stepWorld, spawnRedOperation } from '/app/world.js';
import {
    createCognitiveBridge,
    startNeuralWorker,
    stopNeuralWorker,
    stepCognitiveAsync,
} from '/app/cognitive.js';
import { createTheaterRenderer, updateSceneFrame, setCameraView } from '/app/scene3d.js';

boot({ title: 'Iron Doctrine' });

const world = createWorld(2026);
const cog = createCognitiveBridge(world);
const stage = document.getElementById('stage');
const whisper = document.getElementById('whisper');
const renderer = createTheaterRenderer(stage);

// Boot the 3-level GPU neural Worker right after first paint (zero frame stall!)
let bootWorkerScheduled = true;
setTimeout(() => {
    if (bootWorkerScheduled && !cog.disabled && !cog.worker) {
        startNeuralWorker(cog);
    }
}, 80);

const step = fixedStep(1 / 30);
let lastSimT = performance.now();
let fpsWinStart = (globalThis.__host && __host.wallMs) ? __host.wallMs() : performance.now();
let fpsFrames = 0;
let smoothFps = 60;
let whisperClock = 0;

function updateWhisper() {
    if (!whisper) return;
    const cs = renderer.scene && typeof renderer.scene.cullStats === 'function' ? renderer.scene.cullStats() : null;
    const gpuStr = cs && cs.gpuMs >= 0 ? (cs.gpuMs.toFixed(1) + 'ms') : '--';
    const nnStr = cog.mode === 'gpu-worker' || cog.mode === 'gpu-sync'
        ? ('3-tier GPU ' + (cog.timings.l1 + cog.timings.l2 + cog.timings.l3).toFixed(1) + 'ms · adapted ' + cog.adaptations + 'x')
        : cog.mode;
    whisper.textContent =
        world.stats.activeUnits.toLocaleString() + ' units · ' +
        nnStr + ' · ' + Math.round(smoothFps) + ' fps (' + gpuStr + ')';
}

function tickFrame() {
    const now = performance.now();
    const dt = Math.min(0.08, (now - lastSimT) / 1000);
    lastSimT = now;

    fpsFrames++;
    const wNow = (globalThis.__host && __host.wallMs) ? __host.wallMs() : now;
    if (wNow - fpsWinStart >= 400) {
        smoothFps = Math.min(999, (fpsFrames * 1000) / Math.max(1, wNow - fpsWinStart));
        fpsWinStart = wNow;
        fpsFrames = 0;
    }

    step(dt, (h) => {
        stepWorld(world, h);
        stepCognitiveAsync(cog, h);
    });

    updateSceneFrame(renderer, world, dt);

    whisperClock += dt;
    if (whisperClock >= 0.35) {
        whisperClock = 0;
        updateWhisper();
    }
    requestAnimationFrame(tickFrame);
}

updateSceneFrame(renderer, world, 0);
updateWhisper();
requestAnimationFrame(tickFrame);

// Programmatic inspection & headless test handle (zero UI surface)
window.IRON = {
    world,
    cog,
    renderer,
    noModels() {
        cog.disabled = true;
        bootWorkerScheduled = false;
        stopNeuralWorker(cog);
        cog.mode = 'offline';
    },
    startWorker() {
        cog.disabled = false;
        bootWorkerScheduled = false;
        return startNeuralWorker(cog);
    },
    stepSim(dt) {
        stepWorld(world, dt);
        updateSceneFrame(renderer, world, dt);
    },
    spawnRedOperation(passIdx, kind) {
        spawnRedOperation(world, passIdx, kind);
    },
    setCameraView(eye, target) {
        setCameraView(renderer, eye, target);
    },
};
