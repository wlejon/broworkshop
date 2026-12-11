// main.js — Iron Doctrine entry point: full-bleed 60-144 FPS sculpted 3D
// alpine frontier theater with completely decoupled background Worker for the
// 6 GPU neural officers & live GPU ReflexTrainer plasticity.

import { boot } from '/lib/kit/app.js';
import { fixedStep } from '/lib/kit/ui.js';
import { $ } from '/lib/kit/dom.js';
import {
    createWorld,
    stepWorld,
    triggerCrisis,
    randomizeOovCallsigns,
    resetDefaultCallsigns,
    renameEntity,
    applyVanguardOrder,
    squadNameOf,
    callsignOfSector,
} from '/app/world.js';
import {
    createCognitiveEngine,
    startNeuralWorker,
    stopNeuralWorker,
    loadNeuralHierarchy,
    stepCognitiveLoop,
    stepCognitiveNow,
    runCriticCheckNow,
    recordOverride,
    compileDoctrineAsync,
    compileDoctrineOnGpu,
} from '/app/cognitive.js';
import { createCampaign, stepCampaign, launchNextWave, runDoctrineShowdown } from '/app/campaign.js';
import { createTheaterRenderer, updateSceneFrame, setCameraPreset, pickEntityAt, projectWorld } from '/app/scene3d.js';
import { wireHud } from '/app/hud.js';

boot({ title: 'Iron Doctrine' });

const world = createWorld();
const cog = createCognitiveEngine(world);
const camp = createCampaign();
const renderer = createTheaterRenderer($('#stage'));
const hud = wireHud(world, cog, camp, renderer);

// Launch the 6 GPU officers asynchronously in a dedicated Worker after first paint
let bootWorkerScheduled = true;
setTimeout(() => {
    if (bootWorkerScheduled && !cog.disabled && !cog.worker && cog.mode === 'heuristic') {
        startNeuralWorker(cog);
    }
}, 120);

const step = fixedStep(1 / 30);
let lastSimT = performance.now();
let fpsWinStart = (globalThis.__host && __host.wallMs) ? __host.wallMs() : performance.now();
let fpsFrames = 0;
let smoothFps = 60;
let hudClock = 0;

function tickFrame() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastSimT) / 1000);
    lastSimT = now;

    // Accurate windowed real wall-clock FPS
    fpsFrames++;
    const wNow = (globalThis.__host && __host.wallMs) ? __host.wallMs() : now;
    if (wNow - fpsWinStart >= 350) {
        smoothFps = Math.min(999, (fpsFrames * 1000) / Math.max(1, wNow - fpsWinStart));
        fpsWinStart = wNow;
        fpsFrames = 0;
    }

    step(dt, (h) => {
        stepWorld(world, h);
        stepCampaign(camp, world, cog, h);
        stepCognitiveLoop(cog, h);
    });

    updateSceneFrame(renderer, world, dt);
    hud.updatePins();

    hudClock += dt;
    if (hudClock >= 0.25) {
        hudClock = 0;
        const cs = renderer.scene && typeof renderer.scene.cullStats === 'function' ? renderer.scene.cullStats() : null;
        hud.updateTelemetry(smoothFps, cs ? cs.gpuMs : -1, false);
    }
    requestAnimationFrame(tickFrame);
}

updateSceneFrame(renderer, world, 0);
hud.updatePins();
hud.updateTelemetry(60, -1, false);
requestAnimationFrame(tickFrame);

// Clean test & interactive inspection API
window.IRON = {
    world,
    cog,
    camp,
    renderer,
    noModels() {
        cog.disabled = true;
        bootWorkerScheduled = false;
        stopNeuralWorker(cog);
        cog.mode = 'heuristic';
    },
    startWorker() {
        cog.disabled = false;
        bootWorkerScheduled = false;
        return startNeuralWorker(cog);
    },
    loadModels() {
        cog.disabled = false;
        bootWorkerScheduled = false;
        const ok = loadNeuralHierarchy(cog);
        hud.updateTelemetry(smoothFps, -1, true);
        return ok;
    },
    setAutoCampaign(on) { camp.auto = !!on; },
    launchNextWave(idx) { const w = launchNextWave(camp, world, cog, idx); updateSceneFrame(renderer, world, 0); hud.updatePins(); return w; },
    runDoctrineShowdown() { const w = runDoctrineShowdown(camp, world, cog); updateSceneFrame(renderer, world, 0); hud.updatePins(); return w; },
    selectEntity(type, key) { hud.selectEntity(type, key); updateSceneFrame(renderer, world, 0); hud.updatePins(); },
    pickAt(cssX, cssY) { return pickEntityAt(renderer, world, cssX, cssY); },
    project(gx, gy, h) { return projectWorld(renderer, gx, gy, h); },
    renameEntity(kind, key, name) { const r = renameEntity(world, kind, key, name); hud.updatePins(); hud.updateTelemetry(smoothFps, -1, true); return r; },
    issueManualSquadOrder(squadId, order, anchorKey) {
        const ak = anchorKey || 'north_pass';
        applyVanguardOrder(world, { squad: squadNameOf(world, squadId), order, anchor: callsignOfSector(world, ak) }, false);
        const ov = recordOverride(cog, {
            sector: world.selectedSector || 'river_span', event: 'ambush', posture: 'fortify',
            squadSlot: squadId, order, anchorSlot: ak === 'north_pass' ? 'north' : (ak === 'iron_quarry' ? 'quarry' : 'span'),
        });
        updateSceneFrame(renderer, world, 0);
        hud.updatePins();
        return ov;
    },
    setDoctrine(d) { world.doctrine = d; },
    setCamera(p) { setCameraPreset(renderer, p); updateSceneFrame(renderer, world, 0); hud.updatePins(); },
    triggerCrisis(kind) { triggerCrisis(world, kind); updateSceneFrame(renderer, world, 0); hud.updatePins(); },
    randomizeOovCallsigns() { const r = randomizeOovCallsigns(world); hud.updatePins(); hud.updateTelemetry(smoothFps, -1, true); return r; },
    resetDefaultCallsigns() { resetDefaultCallsigns(world); hud.updatePins(); },
    recordOverride(ov) { return recordOverride(cog, ov); },
    compileDoctrine(lesson) { const r = compileDoctrineOnGpu(cog, lesson); hud.updatePins(); hud.updateTelemetry(smoothFps, -1, true); return r; },
    compileDoctrineAsync(lesson) { return compileDoctrineAsync(cog, lesson); },
    stepSim(dt) { stepWorld(world, dt); stepCampaign(camp, world, cog, dt); updateSceneFrame(renderer, world, dt); hud.updatePins(); },
    stepCognitiveNow() { const r = stepCognitiveNow(cog); updateSceneFrame(renderer, world, 0); hud.updatePins(); hud.updateTelemetry(smoothFps, -1, true); return r; },
    runCriticCheckNow() { const r = runCriticCheckNow(cog); updateSceneFrame(renderer, world, 0); hud.updateTelemetry(smoothFps, -1, true); return r; },
    refreshHud() { updateSceneFrame(renderer, world, 0); hud.updatePins(); hud.updateTelemetry(smoothFps, -1, true); },
};
