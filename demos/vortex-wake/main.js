// demos/vortex-wake/main.js — Interactive UI & render loop for Vortex Wake.

import { $ } from "/lib/kit/dom.js";
import { createVortexLab, worldToSim } from "/app/lab.js";

const on = (el, ev, fn) => el && el.addEventListener(ev, fn);

export const lab = createVortexLab('#canvas');
globalThis.__vortexLab = lab;

const modeBtns = {
    neural: $('#mode-neural'),
    split: $('#mode-split'),
    coarse: $('#mode-coarse'),
    oracle: $('#mode-oracle'),
};
const presetBtns = {
    'coastal-world': $('#preset-coastal-world'),
    'wind-farm': $('#preset-wind-farm'),
    archipelago: $('#preset-archipelago'),
    'flume-lab': $('#preset-flume-lab'),
    'harbor-hull': $('#preset-harbor-hull'),
};
const splitLabels = $('#split-labels');

function syncButtons() {
    for (const [k, el] of Object.entries(modeBtns)) {
        if (el) el.classList.toggle('active', lab.mode === k);
    }
    const activePreset = lab.preset === 'cylinder' ? 'flume-lab' : lab.preset;
    for (const [k, el] of Object.entries(presetBtns)) {
        if (el) el.classList.toggle('active', activePreset === k);
    }
    if (splitLabels) splitLabels.hidden = lab.mode !== 'split';
    const gridEl = $('#stat-grid');
    if (gridEl) {
        gridEl.textContent = lab.megascale ? '512×256 (eff 2048×1024)' : '128×64 (eff 512×256)';
    }
    const modeEl = $('#stat-mode');
    if (modeEl) {
        const res = lab.megascale ? '512×256' : '128×64';
        const names = {
            neural: `Neural ${res}`,
            split: `Split (${res})`,
            coarse: `Coarse ${res}`,
            oracle: 'Oracle 512×256',
        };
        modeEl.textContent = names[lab.mode] || lab.mode;
    }
    const inflowSlider = $('#inflow-speed');
    const inflowVal = $('#inflow-val');
    if (inflowSlider) inflowSlider.value = String(lab.inflow);
    if (inflowVal) inflowVal.textContent = lab.inflow.toFixed(2);
}

for (const [k, el] of Object.entries(modeBtns)) {
    on(el, 'click', () => lab.setMode(k));
}
for (const [k, el] of Object.entries(presetBtns)) {
    on(el, 'click', () => lab.setPreset(k));
}
on($('#btn-reset'), 'click', () => lab.resetAll());

const pauseBtn = $('#btn-pause');
on(pauseBtn, 'click', () => {
    lab.paused = !lab.paused;
    pauseBtn.textContent = lab.paused ? 'Resume' : 'Pause';
});

const inflowSlider = $('#inflow-speed');
on(inflowSlider, 'input', () => lab.setInflow(parseFloat(inflowSlider.value)));

const splitSlider = $('#split-pos');
const splitVal = $('#split-val');
on(splitSlider, 'input', () => {
    const v = parseFloat(splitSlider.value);
    lab.setSplit(v);
    if (splitVal) splitVal.textContent = `${Math.round(v * 100)}%`;
});

// Left-drag obstacle across water plane (Y = 0)
let dragging = false;
on(lab.canvas, 'pointerdown', (e) => {
    if (e.button !== 0 || e.shiftKey || e.ctrlKey) return;
    const rect = lab.canvas.getBoundingClientRect();
    const ray = lab.vp.ray(e.clientX - rect.left, e.clientY - rect.top);
    if (!ray || Math.abs(ray.dir[1]) < 1e-4) return;
    const t = -ray.origin[1] / ray.dir[1];
    if (t <= 0) return;
    const wx = ray.origin[0] + ray.dir[0] * t;
    const wz = ray.origin[2] + ray.dir[2] * t;
    const [cx, cy] = worldToSim(wx, wz);
    const o = lab.obstacles[0];
    if (o && Math.hypot(cx - o.cx, cy - o.cy) < Math.max(o.rx, o.ry) * 2.2) {
        dragging = true;
    }
});
on(window, 'pointermove', (e) => {
    if (!dragging) return;
    const rect = lab.canvas.getBoundingClientRect();
    const ray = lab.vp.ray(e.clientX - rect.left, e.clientY - rect.top);
    if (!ray || Math.abs(ray.dir[1]) < 1e-4) return;
    const t = -ray.origin[1] / ray.dir[1];
    if (t <= 0) return;
    const wx = ray.origin[0] + ray.dir[0] * t;
    const wz = ray.origin[2] + ray.dir[2] * t;
    const [cx, cy] = worldToSim(wx, wz);
    lab.dragObstacleTo(cx, cy, 0);
});
on(window, 'pointerup', () => { dragging = false; });

function refreshHud() {
    syncButtons();
    const stepEl = $('#stat-step');
    const giEl = $('#stat-gi');
    const ensEl = $('#stat-enstrophy');
    if (stepEl) stepEl.textContent = `${lab.lastStepMs.toFixed(2)} ms`;
    if (giEl) giEl.textContent = `${lab.lastGiMs.toFixed(2)} ms`;
    if (ensEl) {
        const m = lab.activeSim().computeMetrics();
        ensEl.textContent = m.wakeEnstrophy.toFixed(2);
    }
}

lab.onChange = refreshHud;
refreshHud();

let hudTick = 0;
function tick() {
    if (!lab.paused) lab.stepFrame(lab.megascale ? 3 : 2);
    hudTick++;
    if (hudTick % 15 === 0) refreshHud();
    requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
