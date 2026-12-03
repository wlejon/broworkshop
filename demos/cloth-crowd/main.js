// demos/cloth-crowd/main.js — Interactive UI, direct sphere dragging, & render loop for Cloth Studio.

import { $ } from "/lib/kit/dom.js";
import { createCrowdLab } from "/app/lab.js";
import { CLOTH_PRESETS, CLOTH_VERTS } from "/app/crowd_kernel.js";

const on = (el, ev, fn) => el && el.addEventListener(ev, fn);

export const lab = createCrowdLab('#canvas');
globalThis.__crowdLab = lab;

const presetBtns = {
    'collider-drape': $('#preset-collider-drape'),
    'split-solver': $('#preset-split-solver'),
    'pavilion-gale': $('#preset-pavilion-gale'),
};
const splitLabels = $('#split-labels');

function refreshHud() {
    for (const [k, el] of Object.entries(presetBtns)) {
        if (el) el.classList.toggle('active', lab.sim.presetKey === k);
    }
    if (splitLabels) splitLabels.hidden = lab.sim.presetKey !== 'split-solver';
    const pr = CLOTH_PRESETS[lab.sim.presetKey];
    const presetEl = $('#stat-preset');
    if (presetEl && pr) presetEl.textContent = pr.name;
    const vertsEl = $('#stat-verts');
    if (vertsEl) {
        const n = lab.sim.activeCount;
        vertsEl.textContent = `${n} × 32×48 (${(n * CLOTH_VERTS).toLocaleString()})`;
    }
    const stepEl = $('#stat-step');
    if (stepEl) stepEl.textContent = `${lab.lastStepMs.toFixed(2)} ms`;
    const giEl = $('#stat-gi');
    if (giEl) giEl.textContent = `${lab.lastGiMs.toFixed(2)} ms`;
    const penEl = $('#stat-pen');
    if (penEl) penEl.textContent = `${lab.lastMaxPen.toFixed(4)} m`;

    const windSlider = $('#wind-speed');
    const windVal = $('#wind-val');
    if (windSlider) windSlider.value = String(lab.sim.windSpeed);
    if (windVal) windVal.textContent = `${lab.sim.windSpeed.toFixed(1)} m/s`;

    const sphSlider = $('#sphere-rad');
    const sphVal = $('#sphere-val');
    if (sphSlider) sphSlider.value = String(lab.sim.sphereRad);
    if (sphVal) sphVal.textContent = `${lab.sim.sphereRad.toFixed(2)} m`;
}

for (const [k, el] of Object.entries(presetBtns)) {
    on(el, 'click', () => lab.setPreset(k));
}
on($('#btn-gust'), 'click', () => lab.triggerGust());
on($('#btn-sweep'), 'click', () => lab.triggerSweep());
on($('#btn-reset'), 'click', () => lab.reset());

const pauseBtn = $('#btn-pause');
on(pauseBtn, 'click', () => {
    lab.paused = !lab.paused;
    pauseBtn.textContent = lab.paused ? 'Resume' : 'Pause';
});

on($('#wind-speed'), 'input', (e) => lab.setWindSpeed(parseFloat(e.target.value)));
on($('#sphere-rad'), 'input', (e) => lab.setSphereRad(parseFloat(e.target.value)));

// Left-drag the gleaming bronze collider sphere directly through the cloths!
let draggingSphere = false;
let dragPlaneZ = 0.25;
on(lab.canvas, 'pointerdown', (e) => {
    if (e.button !== 0) return;
    const rect = lab.canvas.getBoundingClientRect();
    const ray = lab.vp.ray(e.clientX - rect.left, e.clientY - rect.top);
    if (!ray) return;
    const [sx, sy, sz] = lab.sim.spherePos;
    // Ray-sphere proximity test
    const ox = sx - ray.origin[0], oy = sy - ray.origin[1], oz = sz - ray.origin[2];
    const proj = ox * ray.dir[0] + oy * ray.dir[1] + oz * ray.dir[2];
    if (proj <= 0) return;
    const d2 = (ox * ox + oy * oy + oz * oz) - proj * proj;
    if (d2 <= (lab.sim.sphereRad * 1.45) ** 2) {
        draggingSphere = true;
        dragPlaneZ = sz;
        lab.sim.sphereAuto = false;
    }
});
on(window, 'pointermove', (e) => {
    if (!draggingSphere) return;
    const rect = lab.canvas.getBoundingClientRect();
    const ray = lab.vp.ray(e.clientX - rect.left, e.clientY - rect.top);
    if (!ray || Math.abs(ray.dir[2]) < 1e-4) return;
    const t = (dragPlaneZ - ray.origin[2]) / ray.dir[2];
    if (t <= 0) return;
    const wx = ray.origin[0] + ray.dir[0] * t;
    const wy = ray.origin[1] + ray.dir[1] * t;
    lab.sim.setSpherePos(wx, wy, dragPlaneZ);
    lab._syncSphereVisual();
});
on(window, 'pointerup', () => { draggingSphere = false; });

lab.onChange = refreshHud;
refreshHud();

let frame = 0;
function tick() {
    if (!lab.paused) lab.stepFrame(1);
    frame++;
    if (frame % 30 === 0) refreshHud();
    requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
