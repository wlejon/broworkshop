// tools/mech-builder/app.js — the mech builder: the hangar where a mech is
// built from pieces (lib/mech/pieces.js) and its budgets read, undo/redo,
// blueprint save/import/export, the starter designs, the proving ground it
// is driven in, and globalThis.mechBuilder for automation.

import { boot } from "/lib/kit/app.js";
import { $, $$, h, clear } from "/lib/kit/dom.js";
import { segmented, fixedStep, fpsMeter } from "/lib/kit/ui.js";
import { History } from "/lib/kit/history.js";
import { prefStore } from "/lib/kit/prefs.js";
import { sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { compileMech, cloneBlueprint } from "/lib/mech/compile.js";
import { listDesigns, getDesign, blankDesign } from "/lib/mech/designs.js";
import { getPieceDef } from "/lib/mech/pieces.js";
import { createHangar } from "./hangar.js";
import { createArena } from "./arena.js";
import { createAudioFX } from "./audio_fx.js";
import { createControlMap, formatBinding } from "./controls.js";
import { renderCatalog, renderTree, renderTelemetry, renderInspector, renderLivery } from "./panels.js";

const app = boot({ status: '#status', menu: false });
const prefs = prefStore('mech-builder.v3', { saved: {}, lastPreset: 'warden', controls: {} });
const history = new History({ limit: 80 });
const audio = createAudioFX();
const controls = createControlMap(prefs);

const vp = sceneViewport('#stage', {
    orbit: { target: [0, 3.0, 0], dist: 14, fov: 44, near: 0.15, far: 950, rot: orbitRotation(2.52, -0.22) },
    controls: { minDist: 2.0, maxDist: 180, accept: () => mode === 'hangar' },
});

let mode = 'hangar'; // 'hangar' | 'arena'
let blueprint = getDesign('warden');
let compiled = compileMech(blueprint);
let selectedPartId = null;
let catState = { cat: 'all', query: '', placeType: null };
let lastCatalogType = 'plate';
let gizmoSpace = 'local';
let mirrorOn = true;
let snapOn = false;
let overlaysOn = false;
let jointsOn = false;
let humanOn = true;
let turntableOn = false;
let nextPartSeq = 100;
let transformBefore = null;

function uid(prefix = 'part') {
    let id;
    do { id = `${prefix}_${++nextPartSeq}`; } while (blueprint.parts.some((p) => p.id === id));
    return id;
}

/** A new blueprint part at its piece's defaults. */
function newPartOf(type, parentId, pos, rot, mirror) {
    return { id: uid(type), type, parentId, pos, rot, mirror: !!mirror, weaponGroup: 1, params: {} };
}

const hangar = createHangar(vp, {
    getPart: (id) => blueprint.parts.find((p) => p.id === id) || null,
    onSelectPart: (id) => selectPart(id),
    onPlacePart: (placed) => {
        const before = cloneBlueprint(blueprint);
        const def = getPieceDef(placed.type);
        const newPart = newPartOf(placed.type, placed.parentId || blueprint.parts[0]?.id || null, placed.pos, placed.rot, placed.mirror);
        const after = cloneBlueprint(blueprint);
        after.parts.push(newPart);
        commitBlueprint(`Add ${def.label}`, before, after, newPart.id);
        audio.snap();
        app.status.ok(`Placed ${def.label}${newPart.mirror ? ' (mirrored)' : ''}`);
    },
    onBeginTransform: () => { transformBefore = cloneBlueprint(blueprint); },
    onTransformPart: (partId, patch) => {
        const p = blueprint.parts.find((x) => x.id === partId);
        if (!p) return;
        if (patch.pos) p.pos = patch.pos.slice();
        if (patch.rot) p.rot = patch.rot.slice();
        rebuildMech({ frame: false, refreshInspector: false });
    },
    onEndTransform: () => {
        if (!transformBefore) return;
        const before = transformBefore;
        const after = cloneBlueprint(blueprint);
        transformBefore = null;
        history.record('Transform part',
            () => { blueprint = cloneBlueprint(after); rebuildMech({ frame: false }); },
            () => { blueprint = cloneBlueprint(before); rebuildMech({ frame: false }); },
        );
        updateUndoButtons();
    },
});

const arena = createArena(vp, audio, controls, {
    onHudUpdate: (hud) => {
        $('#hud-flight-state').textContent = hud.player.flightState;
        $('#hud-speed').textContent = `${Math.round(hud.player.speed * 3.6)} km/h`;
        $('#hud-alt').textContent = `${hud.player.agl.toFixed(1)} m`;
        $('#hud-heading').textContent = `${hud.hullDeltaDeg >= 0 ? '+' : ''}${hud.hullDeltaDeg}°`;
        $('#hud-hp').textContent = `${Math.round((hud.player.hp / Math.max(1, hud.player.maxHp)) * 100)}%`;
        $('#hud-power').style.width = `${Math.round((hud.player.power ?? 1) * 100)}%`;
        $('#hud-energy').style.width = `${Math.round((hud.player.energy ?? 1) * 100)}%`;
        $('#hud-heat').style.width = `${Math.min(100, Math.round(hud.player.heat * 100))}%`;
        $('#hud-arc').textContent = hud.arc && hud.arc.impact
            ? `${hud.arc.flightTime.toFixed(1)}s · r=${hud.arc.blastRadius.toFixed(0)}m`
            : 'DIRECT';
        $('#hud-damage').textContent = `${hud.stats.dents} dents · ${hud.stats.loose} cells loose`;
        $('#btn-cam-mode').textContent = `Cam: ${hud.camMode[0].toUpperCase() + hud.camMode.slice(1)} [B]`;

        // The aim's range and each group's tick (lit: bears and loaded); a group that cannot
        // bear yet shows a pipper where its barrel points (within the view).
        $('#aim-range').textContent = `${Math.round(hud.aimRange)} m`;
        const cw = vp.canvas.clientWidth || 1920;
        const ch = vp.canvas.clientHeight || 1080;
        for (const g of [1, 2, 3]) {
            const el = $(`#pip-${g}`);
            const pip = hud.pippers && hud.pippers[g];
            const tick = $(`#tick-${g}`);
            tick.hidden = !pip;
            tick.classList.toggle('on', !!pip && pip.onTarget && pip.ready);
            if (pip && pip.x != null && pip.x >= 24 && pip.x <= cw - 24 && pip.y >= 24 && pip.y <= ch - 24) {
                el.hidden = false;
                el.style.left = `${pip.x.toFixed(1)}px`;
                el.style.top = `${pip.y.toFixed(1)}px`;
                el.classList.toggle('reloading', !pip.ready);
            } else {
                el.hidden = true;
            }
        }
    },
});

// CRITICAL: vp.onView mutates `view` IN PLACE before sceneViewport calls scene.setCamera(view)!
vp.onView((view) => {
    if (mode !== 'arena') return;
    const c = arena.getCameraOpts();
    view.position = c.position;
    view.target = c.target;
    view.up = c.up;
    view.fov = c.fov;
    view.near = c.near;
    view.far = c.far;
});

function refreshArenaHint() {
    const b = controls.bindings;
    $('#arena-controls-hint').textContent =
        `${formatBinding(b.forward)}${formatBinding(b.left)}${formatBinding(b.backward)}${formatBinding(b.right)} Move · RMB drag Look · ` +
        `${formatBinding(b.fire1)}/${formatBinding(b.fire2)}/${formatBinding(b.fire3)} Fire · ${formatBinding(b.climb)} Jump/Climb · ` +
        `${formatBinding(b.boost)} Boost · Wheel Zoom · ${formatBinding(b.camMode)} Camera · ${formatBinding(b.mouseLock)} Mouse look`;
}

// ── Blueprint Mutations + History ──────────────────────────────────────────────
function commitBlueprint(label, before, after, nextSel = selectedPartId) {
    history.do(
        label,
        () => { blueprint = cloneBlueprint(after); selectedPartId = nextSel; rebuildMech({ frame: false }); },
        () => {
            blueprint = cloneBlueprint(before);
            if (selectedPartId && !blueprint.parts.some((p) => p.id === selectedPartId)) selectedPartId = null;
            rebuildMech({ frame: false });
        },
    );
    updateUndoButtons();
}

function updateUndoButtons() {
    $('#undo').disabled = !history.canUndo();
    $('#redo').disabled = !history.canRedo();
}

function selectPart(partId) {
    selectedPartId = partId || null;
    hangar.setSelected(selectedPartId);
    refreshTreeAndInspector();
}

function refreshCatalogUI() {
    renderCatalog($('#catalog'), catState, {
        onCategory: (c) => { catState.cat = c; refreshCatalogUI(); },
        onSearch: (q) => { catState.query = q; refreshCatalogUI(); },
        onPickCatalogPart: (type) => {
            lastCatalogType = type;
            setPlaceType(catState.placeType === type ? null : type);
        },
        onQuickAttach: (type) => {
            lastCatalogType = type;
            quickAttachPart(type);
        },
    });
    $('#btn-cancel-place').hidden = !catState.placeType;
}

function setPlaceType(type) {
    catState.placeType = type || null;
    if (type) lastCatalogType = type;
    hangar.setPlaceType(catState.placeType);
    refreshCatalogUI();
    if (catState.placeType) {
        const def = getPieceDef(catState.placeType);
        app.status.set(`Placing ${def.label}: click a surface to stand it on (R spin, F flip, Esc cancel)`);
    } else {
        app.status.set('Select mode');
    }
}

/** Mount a piece on top of the selected one (on a joint, on its turning half). */
function quickAttachPart(type) {
    const def = getPieceDef(type);
    const parent = blueprint.parts.find((p) => p.id === selectedPartId) || blueprint.parts[0] || null;
    const inst = parent && compiled.instById.get(parent.id);
    const top = inst ? (inst.joint ? inst.piece.boundsOut.max[1] : inst.piece.bounds.max[1]) : 0;
    const before = cloneBlueprint(blueprint);
    const after = cloneBlueprint(blueprint);
    const newPart = newPartOf(type, parent ? parent.id : null, [0, top, 0], [0, 0, 0, 1], false);
    after.parts.push(newPart);
    setPlaceType(null);
    commitBlueprint(`Attach ${def.label}`, before, after, newPart.id);
    audio.snap();
    app.status.ok(`Mounted ${def.label} on ${parent ? (parent.label || getPieceDef(parent.type).label) : 'nothing'}`);
}

function deletePartSubtree(partId) {
    if (blueprint.parts.length <= 1) return;
    const before = cloneBlueprint(blueprint);
    const drop = new Set([partId]);
    let grew = true;
    while (grew) {
        grew = false;
        for (const p of blueprint.parts) {
            if (!drop.has(p.id) && drop.has(p.parentId)) { drop.add(p.id); grew = true; }
        }
    }
    const after = cloneBlueprint(blueprint);
    after.parts = after.parts.filter((p) => !drop.has(p.id));
    if (after.parts.length === 0) return;
    commitBlueprint('Delete part', before, after, null);
    app.status.set(`Removed ${drop.size} part(s)`);
}

function duplicatePartSubtree(partId) {
    const rootP = blueprint.parts.find((p) => p.id === partId);
    if (!rootP) return;
    const before = cloneBlueprint(blueprint);
    const after = cloneBlueprint(blueprint);
    const sub = [rootP];
    const seen = new Set([partId]);
    let grew = true;
    while (grew) {
        grew = false;
        for (const p of blueprint.parts) {
            if (!seen.has(p.id) && seen.has(p.parentId)) { seen.add(p.id); sub.push(p); grew = true; }
        }
    }
    const idMap = new Map();
    for (const p of sub) idMap.set(p.id, uid(p.type));
    for (const p of sub) {
        const copy = JSON.parse(JSON.stringify(p));
        copy.id = idMap.get(p.id);
        if (p.id === partId) copy.pos = [copy.pos[0], copy.pos[1], copy.pos[2] - 0.5];
        else copy.parentId = idMap.get(p.parentId) || copy.parentId;
        after.parts.push(copy);
    }
    commitBlueprint('Duplicate branch', before, after, idMap.get(partId));
    app.status.ok(`Duplicated ${sub.length} part(s)`);
}

function refreshTreeAndInspector() {
    renderTree($('#tree'), blueprint, selectedPartId, { onSelect: (id) => selectPart(id) });
    renderInspector($('#inspector'), blueprint, compiled, selectedPartId, {
        onUpdatePart: (id, patch) => {
            const before = cloneBlueprint(blueprint);
            const after = cloneBlueprint(blueprint);
            const p = after.parts.find((x) => x.id === id);
            if (!p) return;
            Object.assign(p, patch);
            commitBlueprint('Edit part', before, after, id);
        },
        onUpdatePartParams: (id, patch) => {
            const before = cloneBlueprint(blueprint);
            const after = cloneBlueprint(blueprint);
            const p = after.parts.find((x) => x.id === id);
            if (!p) return;
            p.params = { ...(p.params || {}), ...patch };
            commitBlueprint('Adjust parameter', before, after, id);
        },
        onDuplicate: (id) => duplicatePartSubtree(id),
        onDelete: (id) => deletePartSubtree(id),
        fireKeys: fireKeys(),
    });
}

/** The keys fire groups 1-3 are bound to, as labels. */
function fireKeys() { return [1, 2, 3].map((g) => formatBinding(controls.bindings[`fire${g}`])); }

function rebuildMech(opts = {}) {
    compiled = compileMech(blueprint);
    if (selectedPartId && !blueprint.parts.some((p) => p.id === selectedPartId)) selectedPartId = null;
    hangar.show(compiled, { frame: !!opts.frame });
    hangar.setSelected(selectedPartId);
    renderTelemetry($('#telemetry'), compiled, fireKeys());
    if (opts.refreshInspector !== false) refreshTreeAndInspector();
    renderLivery($('#livery'), blueprint, {
        onLivery: (lv) => {
            const before = cloneBlueprint(blueprint);
            const after = cloneBlueprint(blueprint);
            after.livery = lv;
            commitBlueprint('Change livery', before, after, selectedPartId);
        },
    });
    if (!$('#controls-modal').hidden) refreshControlsModal();
}

// ── Blueprint Presets & Persistence ────────────────────────────────────────────
function populatePresetSelect() {
    const sel = $('#preset-select');
    clear(sel);
    for (const s of listDesigns()) sel.append(h('option', { value: `starter:${s.id}` }, `★ ${s.name}`));
    const saved = prefs.data.saved || {};
    for (const [k, bp] of Object.entries(saved)) sel.append(h('option', { value: `saved:${k}` }, `• ${bp.name || k}`));
}

function loadPreset(key) {
    const wasArena = mode === 'arena';
    setPlaceType(null);
    if (key.startsWith('saved:')) {
        const k = key.slice(6);
        const saved = prefs.data.saved || {};
        if (saved[k]) blueprint = cloneBlueprint(saved[k]);
    } else {
        blueprint = getDesign(key.replace(/^starter:/, ''));
    }
    history.clear();
    updateUndoButtons();
    selectedPartId = null;
    rebuildMech({ frame: true });
    $('#preset-select').value = key.includes(':') ? key : `starter:${key}`;
    if (wasArena) enterArena(true);
    app.status.ok(`Loaded ${blueprint.name}`);
}

function enterArena(forceRespawn = false) {
    if (mode === 'arena' && !forceRespawn) return;
    if (compiled.errors.length > 0) {
        app.status.error(`Fix blueprint errors before launching: ${compiled.errors[0]}`);
        return;
    }
    setPlaceType(null);
    $('#controls-modal').hidden = true;
    mode = 'arena';
    document.body.classList.add('in-arena');
    $('#hangar-toolbar').hidden = true;
    $('#arena-toolbar').hidden = false;
    $('#hangar-hint').hidden = true;
    $('#hangar-views').hidden = true;
    $('#arena-hud').hidden = false;
    $('#btn-launch').textContent = 'Return to Hangar [Tab]';
    $('#mode-sub').textContent = `Proving Ground · Piloting ${blueprint.name} (${compiled.telemetry.archetype}, ${compiled.telemetry.costClassLabel})`;
    refreshArenaHint();
    hangar.setActive(false);
    arena.enter(compiled);
    app.status.ok(`Launched ${blueprint.name} into Urban Proving Ground`);
}

function enterHangar() {
    if (mode === 'hangar') return;
    mode = 'hangar';
    document.body.classList.remove('in-arena');
    arena.exit();
    $('#hangar-toolbar').hidden = false;
    $('#arena-toolbar').hidden = true;
    $('#hangar-hint').hidden = false;
    $('#hangar-views').hidden = false;
    $('#arena-hud').hidden = true;
    $('#btn-launch').textContent = 'Launch Proving Ground [Tab]';
    $('#mode-sub').textContent = 'Hangar · build it from pieces, within its cost and power';
    hangar.setActive(true);
    hangar.frameMech(false);
    app.status.set('Returned to Hangar Studio');
}

// ── Controls Modal ─────────────────────────────────────────────────────────────
function refreshControlsModal() {
    controls.renderModal($('#controls-body'), compiled, () => {
        refreshControlsModal();
        refreshArenaHint();
        renderTelemetry($('#telemetry'), compiled, fireKeys());
    });
}
function toggleControlsModal(show) {
    const el = $('#controls-modal');
    const next = show !== undefined ? !!show : el.hidden;
    el.hidden = !next;
    if (!next) controls.cancelRebind();
    else refreshControlsModal();
}

// ── Toolbar & Shortcuts Wiring ─────────────────────────────────────────────────
const gizmoSeg = segmented('#gizmo-modes', [['translate', 'Move [W]'], ['rotate', 'Rotate [E]']], {
    value: 'translate',
    onChange: (m) => { setPlaceType(null); hangar.setGizmoMode(m); },
});

$('#preset-select').addEventListener('change', (e) => loadPreset(e.target.value));
$('#btn-new').addEventListener('click', () => {
    if (mode === 'arena') enterHangar();
    blueprint = blankDesign('New Mech');
    history.clear(); updateUndoButtons();
    selectedPartId = blueprint.parts[0].id;
    rebuildMech({ frame: true });
    app.status.set('Started a new mech');
});
$('#btn-save').addEventListener('click', () => {
    const saved = { ...(prefs.data.saved || {}) };
    const k = blueprint.id || `custom_${Date.now().toString(36)}`;
    saved[k] = cloneBlueprint(blueprint);
    prefs.set({ saved });
    populatePresetSelect();
    $('#preset-select').value = `saved:${k}`;
    app.status.ok(`Saved "${blueprint.name}" locally`);
});
$('#btn-export').addEventListener('click', () => {
    const json = JSON.stringify(blueprint, null, 2);
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(json).catch(() => {});
    app.status.ok(`Blueprint JSON exported (${json.length} bytes)`);
});
$('#btn-import').addEventListener('click', async () => {
    try {
        const txt = navigator.clipboard && navigator.clipboard.readText ? await navigator.clipboard.readText() : '';
        if (!txt) { app.status.warn('Copy a blueprint JSON to clipboard first'); return; }
        importBlueprintJson(txt);
    } catch (e) { app.status.error('Import failed: ' + e.message); }
});
$('#btn-controls').addEventListener('click', () => toggleControlsModal());
$('#btn-close-controls').addEventListener('click', () => toggleControlsModal(false));

function importBlueprintJson(jsonStr) {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || !Array.isArray(parsed.parts) || parsed.parts.length === 0) throw new Error('Invalid mech blueprint JSON');
    const before = cloneBlueprint(blueprint);
    const after = cloneBlueprint(parsed);
    commitBlueprint('Import blueprint', before, after, null);
    hangar.frameMech(true);
    app.status.ok(`Imported "${after.name}" (${after.parts.length} parts)`);
}

$('#btn-launch').addEventListener('click', (e) => {
    // (Not left focused: the keys that drive the mech are not the button's.)
    e.currentTarget.blur();
    if (mode === 'hangar') enterArena(); else enterHangar();
});
$('#undo').addEventListener('click', () => { if (history.undo()) updateUndoButtons(); });
$('#redo').addEventListener('click', () => { if (history.redo()) updateUndoButtons(); });
$('#btn-space').addEventListener('click', (e) => {
    gizmoSpace = gizmoSpace === 'local' ? 'world' : 'local';
    e.target.textContent = gizmoSpace === 'local' ? 'Local' : 'World';
    hangar.setGizmoSpace(gizmoSpace);
});
$('#btn-mirror').addEventListener('click', (e) => { mirrorOn = !mirrorOn; e.target.classList.toggle('active', mirrorOn); hangar.setMirror(mirrorOn); });
$('#btn-snap').addEventListener('click', (e) => { snapOn = !snapOn; e.target.classList.toggle('active', snapOn); hangar.setSnap(snapOn); });
$('#btn-cancel-place').addEventListener('click', () => setPlaceType(null));
$('#btn-overlays').addEventListener('click', (e) => { overlaysOn = !overlaysOn; e.target.classList.toggle('active', overlaysOn); hangar.setOverlays(overlaysOn); });
$('#btn-joints').addEventListener('click', (e) => { jointsOn = !jointsOn; e.target.classList.toggle('active', jointsOn); hangar.setJoints(jointsOn); });
$('#btn-human').addEventListener('click', (e) => { humanOn = !humanOn; e.target.classList.toggle('active', humanOn); hangar.setHuman(humanOn); });
$('#btn-turntable').addEventListener('click', (e) => { turntableOn = !turntableOn; e.target.classList.toggle('active', turntableOn); hangar.setTurntable(turntableOn); });
$('#btn-frame').addEventListener('click', () => hangar.frameMech(true, 'hero'));

for (const btn of $$('#hangar-views [data-view]')) {
    btn.addEventListener('click', () => {
        for (const b of $$('#hangar-views [data-view]')) b.classList.toggle('active', b === btn);
        hangar.frameMech(true, btn.dataset.view);
    });
}

// Proving Ground toolbar buttons
$('#btn-cam-mode').addEventListener('click', () => {
    const order = ['chase', 'artillery', 'close', 'cockpit'];
    arena.setControls({ camMode: order[(order.indexOf(arena.camMode) + 1) % order.length] });
});
$('#btn-spawn-match').addEventListener('click', () => {
    const id = arena.spawnRivalInClass(compiled.telemetry.costClass);
    app.status.set(`Spawned a ${compiled.telemetry.costClassLabel}-class rival: ${id}`);
});
$('#btn-spawn-mosq').addEventListener('click', () => { arena.spawnRival('mosquito'); app.status.set('Spawned a rival Mosquito'); });
$('#btn-spawn-art').addEventListener('click', () => { arena.spawnRival('thunderbolt'); app.status.set('Spawned a rival Thunderbolt'); });
$('#btn-spawn-bul').addEventListener('click', () => { arena.spawnRival('warden'); app.status.set('Spawned a rival Warden'); });
$('#btn-reset-arena').addEventListener('click', () => { arena.resetBuildings(); app.status.set('Reset city test blocks'); });

const isTyping = (t) => !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
window.addEventListener('keydown', (e) => {
    if (controls.listeningAction) {
        e.preventDefault();
        if (e.key === 'Escape') controls.cancelRebind();
        else controls.setBinding(controls.listeningAction, (e.key || '').toLowerCase());
        refreshControlsModal();
        refreshArenaHint();
        return;
    }
    if (isTyping(e.target)) return;
    const k = (e.key || '').toLowerCase();
    if (e.key === 'Escape' && !$('#controls-modal').hidden) { toggleControlsModal(false); return; }
    if (e.key === 'Tab') { e.preventDefault(); if (mode === 'hangar') enterArena(); else enterHangar(); return; }
    if (k === '?' || (k === 'h' && mode === 'hangar')) { toggleControlsModal(); return; }
    if (mode !== 'hangar') return;
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey ? history.redo() : history.undo()) updateUndoButtons(); }
    else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); if (history.redo()) updateUndoButtons(); }
    else if ((e.ctrlKey || e.metaKey) && k === 'd' && selectedPartId) { e.preventDefault(); duplicatePartSubtree(selectedPartId); }
    else if (e.key === 'Escape' && catState.placeType) setPlaceType(null);
    else if (k === 'w' && !catState.placeType) { gizmoSeg.value = 'translate'; hangar.setGizmoMode('translate'); }
    else if (k === 'e' && !catState.placeType) { gizmoSeg.value = 'rotate'; hangar.setGizmoMode('rotate'); }
    else if (k === 'r' && catState.placeType) hangar.spinPlacement(Math.PI / 12);
    else if (k === 'f') { if (catState.placeType) hangar.flipPlacement(); else hangar.frameMech(true, 'hero'); }
    else if (k === 'x') $('#btn-mirror').click();
    else if (k === 'g') $('#btn-snap').click();
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedPartId) { e.preventDefault(); deletePartSubtree(selectedPartId); }
});

// ── Frame Loop ─────────────────────────────────────────────────────────────────
const step = fixedStep(1 / 60, 4);
const fps = fpsMeter();
vp.onFrame((dt) => {
    const f = fps.tick();
    if (mode === 'hangar') hangar.tick(dt);
    else step(dt, (hStep) => arena.stepFixed(hStep));
    if (f) $('#stats').textContent = `${f.toFixed(0)} fps · ${compiled.telemetry.massTons.toFixed(1)} t · ${compiled.telemetry.instanceCount} parts`;
});

// ── Boot & Automation Handle ───────────────────────────────────────────────────
populatePresetSelect();
refreshCatalogUI();
refreshArenaHint();
loadPreset('warden');

export const mechBuilder = {
    get mode() { return mode; },
    get blueprint() { return blueprint; },
    get compiled() { return compiled; },
    get selectedPartId() { return selectedPartId; },
    get hangar() { return hangar; },
    get arena() { return arena; },
    get controls() { return controls; },
    get scene() { return vp.scene; },
    get vp() { return vp; },
    get history() { return history; },
    loadPreset,
    enterArena,
    enterHangar,
    selectPart,
    setPlaceType,
    quickAttachPart,
    deletePartSubtree,
    duplicatePartSubtree,
    toggleControlsModal,
    exportBlueprintJson: () => JSON.stringify(blueprint, null, 2),
    importBlueprintJson,
    setLivery: (preset) => {
        const before = cloneBlueprint(blueprint);
        const after = cloneBlueprint(blueprint);
        after.livery = { preset };
        commitBlueprint('Change livery', before, after, selectedPartId);
    },
    updatePartParam: (partId, patch) => {
        const before = cloneBlueprint(blueprint);
        const after = cloneBlueprint(blueprint);
        const p = after.parts.find((x) => x.id === partId);
        if (!p) return;
        p.params = { ...(p.params || {}), ...patch };
        commitBlueprint('Param edit', before, after, partId);
    },
};
globalThis.mechBuilder = mechBuilder;
