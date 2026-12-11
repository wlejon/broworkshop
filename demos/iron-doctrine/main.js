// main.js — Iron Doctrine entry point: boots shadowed 3D Vulkan theater +
// diegetic 2D world-space overlay + autonomous multi-wave campaign director +
// 6-sliver GPU micro-reflex hierarchy & live GPU weight training.

import { boot } from '/lib/kit/app.js';
import { fixedStep } from '/lib/kit/ui.js';
import { $ } from '/lib/kit/dom.js';
import { createWorld, stepWorld, triggerCrisis, randomizeOovCallsigns, resetDefaultCallsigns, renameEntity, applyVanguardOrder, squadNameOf, callsignOfSector } from '/app/world.js';
import { createCognitiveEngine, loadNeuralHierarchy, stepCognitiveLoop, stepCognitiveNow, runCriticCheckNow, recordOverride, compileDoctrineOnGpu } from '/app/cognitive.js';
import { createCampaign, stepCampaign, launchNextWave, runDoctrineShowdown } from '/app/campaign.js';
import { createTheaterRenderer, renderFrame, setCameraPreset, pickEntityAt, projectWorld } from '/app/scene3d.js';
import { renderOverlay } from '/app/overlay2d.js';
import { wireHud } from '/app/hud.js';

boot({ title: 'Iron Doctrine' });

const world = createWorld();
const cog = createCognitiveEngine(world);
const camp = createCampaign();
const overlayCanvas = $('#overlay-canvas');
const renderer = createTheaterRenderer($('#theater-canvas'), $('#radar-canvas'));
const hud = wireHud(world, cog, camp, renderer);

// Auto-load the 6 tiny GPU micro-reflex models right after first paint unless opted out
let bootLoadScheduled = true;
setTimeout(() => {
    if (bootLoadScheduled && !cog.disabled && cog.mode === 'heuristic') {
        loadNeuralHierarchy(cog);
        hud.update();
    }
}, 180);

const step = fixedStep(1 / 30);
let lastT = performance.now();
let frameCount = 0;

function drawAll() {
    renderFrame(renderer, world);
    renderOverlay(overlayCanvas, renderer, world, cog);
}

function tickFrame() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;

    step(dt, (h) => {
        stepWorld(world, h);
        stepCampaign(camp, world, cog, h);
        stepCognitiveLoop(cog, h);
    });

    drawAll();
    if (++frameCount % 5 === 0) hud.update();
    requestAnimationFrame(tickFrame);
}

hud.update();
drawAll();
requestAnimationFrame(tickFrame);

// Test & interactive inspection API
window.IRON = {
    world,
    cog,
    camp,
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
    setAutoCampaign(on) {
        camp.auto = !!on;
        const btn = $('#btn-auto-camp');
        if (btn) {
            btn.classList.toggle('active', camp.auto);
            btn.textContent = camp.auto ? 'Auto Waves: ON' : 'Sandbox Mode';
        }
    },
    launchNextWave(idx) { const w = launchNextWave(camp, world, cog, idx); hud.update(); drawAll(); return w; },
    runDoctrineShowdown() { const w = runDoctrineShowdown(camp, world, cog); hud.update(); drawAll(); return w; },
    selectEntity(type, key) { hud.selectEntity(type, key); drawAll(); },
    pickAt(cssX, cssY) { return pickEntityAt(renderer, world, cssX, cssY); },
    project(gx, gy, h) { return projectWorld(renderer, gx, gy, h); },
    renameEntity(kind, key, name) { const r = renameEntity(world, kind, key, name); hud.update(); drawAll(); return r; },
    issueManualSquadOrder(squadId, order, anchorKey) {
        const ak = anchorKey || 'north_pass';
        applyVanguardOrder(world, { squad: squadNameOf(world, squadId), order, anchor: callsignOfSector(world, ak) }, false);
        const ov = recordOverride(cog, {
            sector: world.selectedSector || 'river_span', event: 'ambush', posture: 'fortify',
            squadSlot: squadId, order, anchorSlot: ak === 'north_pass' ? 'north' : (ak === 'iron_quarry' ? 'quarry' : 'span'),
        });
        hud.update(); drawAll();
        return ov;
    },
    setDoctrine(d) { world.doctrine = d; hud.update(); },
    setCamera(p) { setCameraPreset(renderer, p); drawAll(); },
    triggerCrisis(kind) { triggerCrisis(world, kind); hud.update(); drawAll(); },
    randomizeOovCallsigns() { const r = randomizeOovCallsigns(world); hud.update(); drawAll(); return r; },
    resetDefaultCallsigns() { resetDefaultCallsigns(world); hud.update(); drawAll(); },
    recordOverride(ov) { const r = recordOverride(cog, ov); hud.update(); return r; },
    compileDoctrine(lesson) { const r = compileDoctrineOnGpu(cog, lesson); hud.update(); drawAll(); return r; },
    stepSim(dt) { stepWorld(world, dt); stepCampaign(camp, world, cog, dt); drawAll(); hud.update(); },
    stepCognitiveNow() { const r = stepCognitiveNow(cog); drawAll(); hud.update(); return r; },
    runCriticCheckNow() { const r = runCriticCheckNow(cog); drawAll(); hud.update(); return r; },
    refreshHud() { hud.update(); drawAll(); },
};
