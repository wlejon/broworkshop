// app.js — Mesh Viewer: open a folder or file of meshes, inspect them, run
// bromesh analysis and edits (in a worker), play skinned glTF clips, export.
//
//   mesh-file.js  (lib/kit) file -> scene nodes (materials, textures, skin, clips)
//   files.js      the file panel (remembered folder, single files, drops)
//   workbench.js  checks, colour modes, overlays, modify ops, LOD chain
//   rig.js        CPU skinning, clip blending, bone markers
//   export.js     UV inset drawing and mesh export
//   mesh-worker.js / mesh-data.js   the worker side
//
// main.js imports this module; tests import it and drive `viewer`.

import { boot } from "/lib/kit/app.js";
import { $, $$, h, rowKeys } from "/lib/kit/dom.js";
import { readout, toggleButton } from "/lib/kit/ui.js";
import { bindControl } from "/lib/kit/params.js";
import { pickFolder, pickFile, pickSaveFile } from "/lib/kit/ml.js";
import { sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { LOAD_EXTS, fileExt, fileName, loadIntoScene, disposeLoaded } from "/lib/kit/mesh-file.js";
import { createFileBrowser } from "./files.js";
import { createWorkbench, COLOR_MODES, MODIFY } from "./workbench.js";
import { createRig } from "./rig.js";
import { drawUVs, exportDoc, EXPORT_FORMATS } from "./export.js";
import { samplePath } from "./sample.js";

// --- scene -----------------------------------------------------------------------
// Three-point studio rig (warm shadowed key, cool fill, top rim) under ACES,
// plus a ground plane under the model that only catches its shadow.

const vp = sceneViewport('#stage', {
    orbit: { target: [0, 0, 0], dist: 6, fov: 45, rot: orbitRotation(0.6, -0.35) },
    controls: { minDist: 0.01, maxDist: 5000 },
});
const scene = vp.scene;
scene.setToneMap({ mode: 'aces', gamma: 2.2 });
scene.setAmbient([0.08, 0.08, 0.10]);
const keyLight = scene.createLight({ type: 'directional', direction: [-0.4, -1.0, -0.3],
    color: [1.0, 0.96, 0.88], intensity: 3.5, castsShadow: true });
scene.createLight({ type: 'directional', direction: [0.6, -0.4, 0.5], color: [0.7, 0.82, 1.0], intensity: 1.2 });
scene.createLight({ type: 'directional', direction: [0.0, 0.8, -0.6], color: [1, 1, 1], intensity: 0.8 });
let ground = null;

/** Put the shadow catcher just under the model, sized to it (none until a model opens). */
function placeGround(b) {
    if (ground) ground.destroy();
    ground = scene.createMesh({ mesh: 'plane', halfW: b.size * 60, halfD: b.size * 60,
        color: [0.07, 0.075, 0.085, 1], roughness: 0.95, metallic: 0, castsShadow: false,
        position: [b.center[0], b.min[1] - b.size * 0.002, b.center[2]] });
}

// --- state + modules -----------------------------------------------------------------

const view = { uv: false, shadows: true, texture: true, emissive: 0, panel: true };
let doc = null;

const app = boot({ menu: buildMenu() });
const wb = createWorkbench(scene, {
    status: app.status,
    onBusy: () => syncControls(),
    onChange: () => { renderStats(false); syncControls(); if (view.uv) drawUVs($('#uv-canvas'), doc && doc.items); },
});
const rig = createRig(scene);
rowKeys('#file-list', '.file-item');
rowKeys('#anim-list', '.anim-item');
const files = createFileBrowser({
    panel: $('#files-panel'), list: $('#file-list'), status: $('#dir-status'),
    canPick: () => !stillBusy(),
    onPick: (p) => load(p),
});

function stillBusy() {
    if (wb.busy) app.status.warn('Still working on the last one');
    return wb.busy;
}

/** Load `path`, replacing the current document. Returns true on success. */
function load(path) {
    unload();
    app.status.busy('Opening ' + fileName(path));
    try {
        doc = loadIntoScene(scene, path, { texture: view.texture });
    } catch (e) {
        app.status.error('Could not open ' + fileName(path) + ': ' + e.message);
        return false;
    }
    showParts();
    wb.attach(doc);
    rig.attach(doc);
    vp.reframe(doc.bounds.center, Math.max(doc.bounds.size * 2.2, 0.05));
    placeGround(doc.bounds);

    // The emissive slider starts at what the file declares (its max over meshes).
    view.emissive = doc.items.reduce((m, it) => Math.max(m, it.loadedEmissive), 0);
    emissive.value = view.emissive;
    viewMode.value = 'original';
    simplify.value = 1;
    hull.on = false; selfx.on = false;
    if (bones.on) rig.setBones(true, boneSize());

    $('#rig-panel').hidden = !(doc.hasAnim || doc.hasSkel);
    renderRig();
    renderStats(true);
    syncControls();
    app.status.set('');
    return true;
}

/** The name, panels and hints there are something to show for. */
function showParts() {
    $('#doc-name').textContent = doc ? doc.name : 'Mesh Viewer';
    $('#empty-hint').hidden = !!doc;
    $('#ops-panel').hidden = !doc || !view.panel;
    $('#mouse-help').hidden = !doc;
    $('#save-as').hidden = !doc;
}

function unload() {
    if (!doc) return;
    disposeLoaded(doc);
    rig.detach();
    wb.detach();
    doc = null;
    if (ground) { ground.destroy(); ground = null; }
    showParts();
    syncControls();
}

const boneSize = () => (doc ? doc.bounds.size : 1) * 0.012;

// --- stats ---------------------------------------------------------------------------

const stats = readout('#stats', {
    meshes: 'pieces', verts: 'points', tris: 'triangles', bbox: 'size', uvs: 'texture map', colors: 'painted',
    manifold: 'closed', volume: 'volume', selfx: 'crosses itself',
});
const CHECKS = ['manifold', 'volume', 'selfx'];

function markRow(k, good) {
    stats.row(k).classList.toggle('on', good === true);
    stats.row(k).classList.toggle('bad', good === false);
}

/** Geometry totals; `resetChecks` clears the on-demand check rows. */
function renderStats(resetChecks) {
    const s = wb.summary();
    if (!s) {
        stats.set({ meshes: 0, verts: 0, tris: 0, bbox: '—', uvs: '—', colors: '—' });
        resetChecks = true;
    } else {
        stats.set({
            meshes: s.meshes, verts: s.verts.toLocaleString(), tris: s.tris.toLocaleString(),
            bbox: s.size.map((v) => v.toFixed(2)).join(' × '),
            uvs: s.uvs ? 'yes' : 'no', colors: s.colors ? 'yes' : 'no',
        });
    }
    if (resetChecks) {
        stats.set({ manifold: '—', volume: '—', selfx: '—' });
        for (const k of CHECKS) stats.row(k).hidden = true;
        markRow('manifold', null); markRow('selfx', null);
    }
}

async function runChecks() {
    stats.set({ manifold: '…', volume: '…', selfx: '…' });
    for (const k of CHECKS) stats.row(k).hidden = false;
    const r = await wb.checks((part) => {
        stats.set({ manifold: part.manifold ? 'yes' : 'no',
            volume: part.volume != null ? part.volume.toFixed(3) : '—' });
        markRow('manifold', part.manifold);
    });
    if (!r) { renderStats(true); return null; }
    stats.set('selfx', r.pairs ? 'in ' + r.pairs + (r.pairs === 1 ? ' place' : ' places') : 'no');
    markRow('selfx', r.pairs === 0);
    return r;
}
$('#stats-run').addEventListener('click', runChecks);

// --- view ----------------------------------------------------------------------------

const viewMode = $('#view-mode');
for (const k in COLOR_MODES) viewMode.appendChild(h('option', { value: k }, COLOR_MODES[k]));
viewMode.addEventListener('change', () => wb.setColorMode(viewMode.value));

const hull = toggleButton('#view-hull', { onChange: (on) => wb.setHull(on) });
const selfx = toggleButton('#view-selfx', {
    onChange: async (on) => {
        const n = await wb.setSelfx(on);
        if (on && doc) app.status.set(n ? 'Crosses itself in ' + n + (n === 1 ? ' place' : ' places') : 'It does not cross itself');
    },
});
const uv = toggleButton('#view-uv', { onChange: (on) => setUV(on) });
const bones = toggleButton('#view-bones', { onChange: (on) => rig.setBones(on, boneSize()) });
const shadows = toggleButton('#view-shadows', { on: true, onChange: (on) => { view.shadows = on; keyLight.castsShadow = on; } });
const texture = toggleButton('#view-texture', {
    on: true,
    onChange: (on) => {
        view.texture = on;
        if (doc) for (const it of doc.items) it.node.setBaseColorTexture(on ? it.baseTexture : null);
    },
});
const emissive = bindControl('#view-emissive', {
    out: '#view-emissive-val', fmt: (v) => v.toFixed(2),
    onChange: (v) => { view.emissive = v; if (doc) for (const it of doc.items) it.node.emissive = v; },
});

function setUV(on) {
    view.uv = on;
    uv.on = on;
    $('#uv-inset').hidden = !on;
    if (on) drawUVs($('#uv-canvas'), doc && doc.items);
}

// --- modify + LOD ----------------------------------------------------------------------

for (const b of $$('[data-op]')) {
    b.addEventListener('click', () => { const [label, op, p] = MODIFY[b.dataset.op]; wb.modify(label, op, p); });
}
$('#remesh').addEventListener('click', () => {
    const len = parseFloat($('#remesh-len').value) || 0.05;
    wb.modify('Rebuilt with sides of ' + len,'remesh', { edgeLen: len, iters: 3 });
});
const simplify = bindControl('#simplify', { out: '#simplify-val', fmt: (v) => Math.round(v * 100) + '%' });
// Simplify runs on release, not on every step of the drag.
simplify.input.addEventListener('change', () => {
    const r = simplify.value;
    if (r < 0.999) wb.modify('Keep ' + Math.round(r * 100) + '%','simplify', { ratio: r, error: 0.01 });
});
$('#mod-reset').addEventListener('click', () => wb.reset());

const lod = bindControl('#lod', {
    out: '#lod-val', fmt: (v) => (wb.lod.built ? Math.round(v * 100) + '%' : '—'),
    onChange: (v) => wb.setLOD(v),
});
$('#lod-build').addEventListener('click', async () => { if (await wb.buildLOD()) lod.value = 1; });
$('#lod-clear').addEventListener('click', () => { wb.clearLOD(); lod.value = 1; });

// --- rig -------------------------------------------------------------------------------

const pause = toggleButton('#rig-pause', { labels: ['Pause', 'Play'], onChange: (on) => { rig.paused = on; } });
const bindPose = toggleButton('#rig-bind', { onChange: (on) => { rig.bindPose = on; } });
bindControl('#blend', { out: '#blend-val', fmt: (v) => v.toFixed(2), onChange: (v) => { rig.blendW = v; } });

function renderRig() {
    rig.renderList($('#anim-list'), () => { $('#blend-row').hidden = rig.blend < 0; });
    $('#blend-row').hidden = rig.blend < 0;
}
function togglePause() { pause.toggle(); }

vp.onFrame((dt) => rig.update(dt, wb.dirty || wb.lod.built));

// --- controls state ----------------------------------------------------------------------

function syncControls() {
    const busy = wb.busy, single = !!doc && doc.items.length === 1;
    $('#stats-run').disabled = busy || !single;
    for (const b of $$('[data-op], #remesh')) b.disabled = busy || !doc;
    simplify.input.disabled = busy || !doc;
    $('#mod-reset').disabled = busy || !(wb.dirty || wb.lod.built);
    $('#lod-build').disabled = busy || wb.lod.built || !single;
    $('#lod-clear').disabled = !wb.lod.built;
    lod.input.disabled = !wb.lod.built;
    if (!wb.lod.built) lod.value = 1;
    hull.on = wb.view.hull;
    selfx.on = wb.view.selfx;
    if (globalThis.bro && bro.menu && bro.menu.updateItem) bro.menu.updateItem('file.save', { enabled: !!doc });
}

// --- files, export, menu -------------------------------------------------------------------

function openFolder() {
    const d = pickFolder(files.dir || null);
    if (d) files.setDirectory(d.replace(/\\/g, '/'));
}
function openFile() {
    const f = pickFile('Mesh|glb;gltf;obj;ply;stl');
    if (f) files.setSingle(f.replace(/\\/g, '/'));
}
/** Build the sample part and open it like any file. */
function openSample() {
    if (stillBusy()) return false;
    const p = samplePath();
    if (!p) { app.status.error('Could not make the sample'); return false; }
    files.setSingle(p);
    return true;
}
$('#open-folder').addEventListener('click', openFolder);
$('#open-file').addEventListener('click', openFile);
$('#empty-folder').addEventListener('click', openFolder);
$('#empty-file').addEventListener('click', openFile);
$('#empty-sample').addEventListener('click', openSample);

/** Save the document to `path` (skinned glTF keeps its rig when unmodified). */
function exportTo(path, format) {
    if (!doc) return false;
    try {
        const ok = exportDoc(doc, format, path, { skinned: !wb.dirty && !wb.lod.built });
        if (ok) app.status.ok('Saved ' + fileName(path)); else app.status.error('Could not save ' + fileName(path));
        return ok;
    } catch (e) {
        app.status.error('Could not save ' + fileName(path) + ': ' + e.message);
        return false;
    }
}
/** Ask where, and save in the format the name's ending says (GLB when it says none). */
function saveAs() {
    if (!doc) return;
    const p = pickSaveFile('3D model|' + EXPORT_FORMATS.join(';'), doc.name.replace(/\.[^.]+$/, '') + '.glb');
    if (!p) return;
    const ext = (/\.([^.\\/]+)$/.exec(p) || [])[1];
    if (!ext) exportTo(p.replace(/\\/g, '/') + '.glb', 'glb');
    else if (EXPORT_FORMATS.includes(ext.toLowerCase())) exportTo(p.replace(/\\/g, '/'), ext.toLowerCase());
    else app.status.warn('Name it .' + EXPORT_FORMATS.join(', .'));
}
$('#save-as').addEventListener('click', saveAs);

function togglePanel() {
    view.panel = !view.panel;
    showParts();
    if (globalThis.bro && bro.menu && bro.menu.updateItem) {
        bro.menu.updateItem('view.togglePanel', { label: view.panel ? 'Hide Panel' : 'Show Panel' });
    }
}

function buildMenu() {
    const handlers = {
        'file.openFolder': () => openFolder(),
        'file.openFile': () => openFile(),
        'file.save': () => saveAs(),
        'view.togglePanel': () => togglePanel(),
    };
    return {
        file: [
            { id: 'file.openFolder', label: 'Open Folder...', accel: 'Ctrl+O' },
            { id: 'file.openFile', label: 'Open File...' },
            { separator: true },
            { id: 'file.save', label: 'Save As...', accel: 'Ctrl+S', enabled: false },
        ],
        view: [{ id: 'view.togglePanel', label: 'Hide Panel', accel: 'H' }],
        handlers,
    };
}

// --- input ------------------------------------------------------------------------------

window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'h' || e.key === 'H') togglePanel();
    else if (e.key === ' ') { togglePause(); e.preventDefault(); }
});

const canvas = vp.canvas, drop = $('#drop-overlay');
canvas.addEventListener('dragenter', (e) => { e.preventDefault(); drop.classList.add('show'); });
canvas.addEventListener('dragover', (e) => e.preventDefault());
canvas.addEventListener('dragleave', (e) => { e.preventDefault(); drop.classList.remove('show'); });
canvas.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('show');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    const p = f ? (f.path || f.name || '').replace(/\\/g, '/') : '';
    if (!p) return;
    if (!LOAD_EXTS.includes(fileExt(p))) { app.status.warn(fileName(p) + ' is not a 3D model'); return; }
    files.setSingle(p);
});

// --- go ----------------------------------------------------------------------------------

renderStats(true);
renderRig();
syncControls();
showParts();
files.restore();

/** Handles for tests. */
export const viewer = {
    vp, scene, files, wb, rig, stats, view, load, unload, exportTo, runChecks, setUV, togglePanel, openSample,
    toggles: { hull, selfx, uv, bones, shadows, texture, pause, bindPose },
    get doc() { return doc; },
    get ground() { return ground; },
    get status() { return app.status; },
};
