// main.js — Iron Doctrine entry point: boots Vulkan 3D theater + 2D radar +
// deterministic frontier physics + 5-sliver micro-reflex cognitive loop.

import { boot } from '/lib/kit/app.js';
import { fixedStep } from '/lib/kit/ui.js';
import { $ } from '/lib/kit/dom.js';
import { createWorld, stepWorld, triggerCrisis, randomizeOovCallsigns, resetDefaultCallsigns } from '/app/world.js';
import { createCognitiveEngine, loadNeuralHierarchy, stepCognitiveLoop, stepCognitiveNow, runCriticCheckNow, recordOverride, compileDoctrineOnGpu } from '/app/cognitive.js';
import { createTheaterRenderer, renderFrame, setCameraPreset } from '/app/scene3d.js';
import { wireHud } from '/app/hud.js';

boot({ title: 'Iron Doctrine' });

const world = createWorld();
const cog = createCognitiveEngine(world);
const renderer = createTheaterRenderer($('#theater-canvas'), $('#radar-canvas'));
const hud = wireHud(world, cog, renderer);

// Auto-load the 5 tiny micro-reflex models after first paint unless opted out by non-ML tests
let bootLoadScheduled = true;
setTimeout(() => {
    if (bootLoadScheduled && !cog.disabled && cog.mode === 'heuristic') {
        loadNeuralHierarchy(cog);
        hud.update();
    }
}, 250);

const step = fixedStep(1 / 30);
let lastT = performance.now();
let frameCount = 0;

function tickFrame() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;

    step(dt, (h) => {
        stepWorld(world, h);
        stepCognitiveLoop(cog, h);
    });

    renderFrame(renderer, world, cog);
    if (++frameCount % 6 === 0) hud.update();
    requestAnimationFrame(tickFrame);
}

hud.update();
renderFrame(renderer, world, cog);
requestAnimationFrame(tickFrame);

// Test & interactive inspection API
window.IRON = {
    world,
    cog,
    renderer,
    noModels() {
        cog.disabled = true;
        bootLoadScheduled = false;
        cog.mode = 'heuristic';
    },
    loadModels() {
        cog.disabled = false;
        bootLoadScheduled = false;
        const ok = loadNeuralHierarchy(cog);
        hud.update();
        return ok;
    },
    setDoctrine(d) { world.doctrine = d; hud.update(); },
    setCamera(p) { setCameraPreset(renderer, p); },
    triggerCrisis(kind) { triggerCrisis(world, kind); hud.update(); },
    randomizeOovCallsigns() { const r = randomizeOovCallsigns(world); hud.update(); return r; },
    resetDefaultCallsigns() { resetDefaultCallsigns(world); hud.update(); },
    recordOverride(ov) { const r = recordOverride(cog, ov); hud.update(); return r; },
    compileDoctrine(lesson) { const r = compileDoctrineOnGpu(cog, lesson); hud.update(); return r; },
    stepSim(dt) { stepWorld(world, dt); renderFrame(renderer, world, cog); hud.update(); },
    stepCognitiveNow() { const r = stepCognitiveNow(cog); renderFrame(renderer, world, cog); hud.update(); return r; },
    runCriticCheckNow() { const r = runCriticCheckNow(cog); renderFrame(renderer, world, cog); hud.update(); return r; },
    refreshHud() { hud.update(); renderFrame(renderer, world, cog); },
};
