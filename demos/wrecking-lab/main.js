// Wrecking Lab — boots the lab (lab.js, importable by tests) and wires the toolbar.
import { boot } from "/lib/kit/app.js";
import { fpsMeter } from "/lib/kit/ui.js";
import { lab, startLab, rebuild, onTick, scanWeakpoints, strikeWeakpoint, hideWeakpoints, setMeshSkinEnabled } from "/app/lab.js";

boot();
startLab(document.getElementById('stage'));

const $ = (id) => document.getElementById(id);
for (const name of ['tower', 'block', 'wall', 'bridge']) {
    const el = $('build-' + name);
    if (el) el.addEventListener('click', () => rebuild(name));
}
$('reset').addEventListener('click', () => rebuild());
$('slow').addEventListener('change', (e) => { lab.slow = e.target.checked; });
const xrayBox = $('xray');
if (xrayBox) {
    xrayBox.addEventListener('change', (e) => {
        lab.previewEnabled = e.target.checked;
        if (!lab.previewEnabled) {
            if (lab.view) lab.view.clearPreview();
            if (lab.skin) lab.skin.clearPreview();
            lab.lastPred = null;
        }
    });
}
const skinBox = $('toggle-mesh-skin');
if (skinBox) {
    skinBox.addEventListener('change', (e) => setMeshSkinEnabled(e.target.checked));
}
const wpBox = $('toggle-weakpoints');
if (wpBox) {
    wpBox.addEventListener('change', (e) => {
        lab.weakpointsVisible = e.target.checked;
        if (lab.weakpointsVisible) scanWeakpoints();
        else {
            hideWeakpoints();
            if (lab.view) lab.view.clearPreview();
            if (lab.skin) lab.skin.clearPreview();
            lab.lastPred = null;
        }
    });
}
const strikeBtn = $('btn-strike-weakpoint');
if (strikeBtn) {
    strikeBtn.addEventListener('click', () => strikeWeakpoint(0));
}
for (const id of ['shot', 'speed']) {
    const el = $(id);
    if (el) {
        el.addEventListener('change', () => {
            if (lab.weakpointsVisible) scanWeakpoints();
            else if (lab.lastPred) {
                if (lab.view) lab.view.clearPreview();
                if (lab.skin) lab.skin.clearPreview();
                lab.lastPred = null;
            }
        });
    }
}

const fps = fpsMeter();
lab.vp.onFrame(() => fps.tick());
onTick(() => {
    const s = lab.structure.counts, w = lab.world.counts;
    $('stat-standing').textContent = s.standing + ' / ' + s.cells;
    $('stat-pieces').textContent = s.pieces;
    $('stat-bodies').textContent = w.bodies;
    $('stat-step').textContent = lab.stepMs.toFixed(2);
    $('stat-fps').textContent = fps.fps ? fps.fps.toFixed(0) : '—';
    const predEl = $('stat-pred');
    if (predEl) {
        const p = lab.lastPred;
        predEl.textContent = p ? `${p.expectedAffected} cells (${p.inferMs.toFixed(2)} ms)` : '—';
    }
});
