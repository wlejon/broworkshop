// tools/mech-builder/app.js — Main application controller uniting Hangar Studio Designer,
// customizable Control Mapping, History undo/redo, Blueprint I/O, Proving Ground Arena
// (with vp.onView camera handoff & live weapon convergence pippers), and globalThis.mechBuilder API.

import { boot } from "/lib/kit/app.js";
import { $, $$, h, clear } from "/lib/kit/dom.js";
import { segmented, fixedStep, fpsMeter } from "/lib/kit/ui.js";
import { History } from "/lib/kit/history.js";
import { prefStore } from "/lib/kit/prefs.js";
import { sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { compileMech, cloneBlueprint, qFromTo } from "/lib/mech/compile.js";
import { listStarterBlueprints, getStarterBlueprint, createBlankBlueprint } from "/lib/mech/blueprints.js";
import { defaultParams, getPartDef } from "/lib/mech/catalog.js";
import { createHangar } from "./hangar.js";
import { createArena } from "./arena.js";
import { createAudioFX } from "./audio_fx.js";
import { createControlMap, formatBinding } from "./controls.js";
import { renderCatalog, renderTree, renderTelemetry, renderInspector, renderLivery } from "./panels.js";

const app = boot({ status: '#status', menu: false });
const prefs = prefStore('mech-builder.v2', { saved: {}, lastPreset: 'bulwark', controls: {} });
const history = new History({ limit: 80 });
const audio = createAudioFX();
const controls = createControlMap(prefs);

const vp = sceneViewport('#stage', {
    orbit: { target: [0, 3.0, 0], dist: 14, fov: 44, near: 0.15, far: 950, rot: orbitRotation(2.52, -0.22) },
    controls: { minDist: 2.0, maxDist: 180, accept: () => mode === 'hangar' },
});

let mode = 'hangar'; // 'hangar' | 'arena'
let blueprint = getStarterBlueprint('bulwark');
let compiled = compileMech(blueprint);
let selectedPartId = null; // Start unselected so the vehicle's livery & silhouette shine cleanly!
let catState = { cat: 'all', query: '', placeType: null };
let lastCatalogType = 'autocannon';
let gizmoSpace = 'local';
let mirrorOn = true;
let snapOn = false;
let overlaysOn = false;
let socketsOn = false;
let humanOn = true;
let turntableOn = false;
let nextPartSeq = 100;
let transformBefore = null;

function uid(prefix = 'part') {
    let id;
    do { id = `${prefix}_${++nextPartSeq}`; } while (blueprint.parts.some((p) => p.id === id));
    return id;
}

const hangar = createHangar(vp, {
    getPart: (id) => blueprint.parts.find((p) => p.id === id) || null,
    onSelectPart: (id) => selectPart(id),
    onPlacePart: (placed) => {
        const before = cloneBlueprint(blueprint);
        const def = getPartDef(placed.type);
        const newPart = {
            id: uid(placed.type.slice(0, 6)),
            type: placed.type,
            parentId: placed.parentId || blueprint.parts[0]?.id || null,
            socketId: placed.socketId || null,
            pos: placed.pos,
            rot: placed.rot,
            scale: [1, 1, 1],
            mirror: placed.mirror,
            side: placed.pos[0] < -0.01 ? -1 : 1,
            matGrade: def.defaultMat,
            paintSlot: def.defaultPaint,
            weaponGroup: 1,
            params: defaultParams(placed.type),
        };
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
        if (patch.scale) p.scale = patch.scale.slice();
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
        $('#hud-fuel').style.width = `${Math.round(hud.player.fuel * 100)}%`;
        $('#hud-energy').style.width = `${Math.round((hud.player.energy ?? 1) * 100)}%`;
        $('#hud-heat').style.width = `${Math.min(100, Math.round(hud.player.heat * 100))}%`;
        $('#hud-arc').textContent = hud.arc && hud.arc.impact
            ? `${hud.arc.flightTime.toFixed(1)}s · r=${hud.arc.blastRadius.toFixed(0)}m`
            : 'DIRECT';
        $('#hud-damage').textContent = `${hud.stats.deformedVerts} dents · ${hud.stats.fracturedCells} collapsed`;
        $('#btn-flight-mode').textContent = hud.flightMode === 'cruise' ? 'Mode: Interceptor [V]' : 'Mode: VTOL Hover [V]';
        $('#btn-siege').classList.toggle('active', hud.siegeMode);
        $('#btn-cam-mode').textContent = `Cam: ${hud.camMode[0].toUpperCase() + hud.camMode.slice(1)} [B]`;

        // Update live projected G1/G2/G3 turret convergence pippers (strictly within viewport bounds!)
        const cw = vp.canvas.clientWidth || 1920;
        const ch = vp.canvas.clientHeight || 1080;
        for (const g of [1, 2, 3]) {
            const el = $(`#pip-${g}`);
            const pip = hud.pippers && hud.pippers[g];
            if (pip && pip.x >= 24 && pip.x <= cw - 24 && pip.y >= 24 && pip.y <= ch - 24) {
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
        `${formatBinding(b.forward)}/${formatBinding(b.backward)}/${formatBinding(b.left)}/${formatBinding(b.right)} Move · ` +
        `${formatBinding(b.climb)} Climb/Jump · ${formatBinding(b.boost)} Boost · ${formatBinding(b.dash)} Dash · ` +
        `${formatBinding(b.fire1)}/${formatBinding(b.fire2)}/${formatBinding(b.fire3)} Fire · ${formatBinding(b.mouseLock)} Aim Lock`;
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
        const def = getPartDef(catState.placeType);
        app.status.set(`Placing ${def.label} — click on mech surface or socket (R spin, F flip, Esc cancel)`);
    } else {
        app.status.set('Select mode');
    }
}

function quickAttachPart(type, socket = null) {
    const def = getPartDef(type);
    const parent = blueprint.parts.find((p) => p.id === selectedPartId) || blueprint.parts[0] || null;
    const before = cloneBlueprint(blueprint);
    const after = cloneBlueprint(blueprint);
    const pos = socket
        ? socket.pos.slice()
        : (def.cat === 'weapon' || def.cat === 'locomotion' || type === 'aero_wing' ? [1.2, 0.2, 0] : [0, 1.0, 0]);
    const rot = socket && def.cat === 'armor' && type !== 'aero_wing'
        ? qFromTo([0, 1, 0], socket.normal)
        : [0, 0, 0, 1];
    const newPart = {
        id: uid(type.slice(0, 6)),
        type,
        parentId: parent ? parent.id : null,
        socketId: socket ? socket.id : null,
        pos,
        rot,
        scale: [1, 1, 1],
        mirror: mirrorOn && (Math.abs(pos[0]) > 0.08 || def.cat === 'locomotion' || type === 'aero_wing' || type === 'vtol_lift_fan'),
        side: pos[0] < -0.01 ? -1 : 1,
        matGrade: def.defaultMat,
        paintSlot: def.defaultPaint,
        weaponGroup: 1,
        params: defaultParams(type),
    };
    after.parts.push(newPart);
    setPlaceType(null);
    commitBlueprint(`Attach ${def.label}`, before, after, newPart.id);
    audio.snap();
    app.status.ok(`Attached ${def.label}${socket ? ' to ' + socket.label : ''}`);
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
    for (const p of sub) idMap.set(p.id, uid(p.type.slice(0, 6)));
    for (const p of sub) {
        const copy = JSON.parse(JSON.stringify(p));
        copy.id = idMap.get(p.id);
        if (p.id === partId) copy.pos = [copy.pos[0], copy.pos[1] + 0.5, copy.pos[2] - 0.5];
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
        onAttachToSocket: (partId, socket) => {
            selectedPartId = partId;
            quickAttachPart(catState.placeType || lastCatalogType || 'autocannon', socket);
        },
        onDuplicate: (id) => duplicatePartSubtree(id),
        onDelete: (id) => deletePartSubtree(id),
    });
}

function rebuildMech(opts = {}) {
    compiled = compileMech(blueprint);
    if (selectedPartId && !blueprint.parts.some((p) => p.id === selectedPartId)) selectedPartId = null;
    hangar.show(compiled, { frame: !!opts.frame });
    hangar.setSelected(selectedPartId);
    renderTelemetry($('#telemetry'), compiled);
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
    for (const s of listStarterBlueprints()) sel.append(h('option', { value: `starter:${s.id}` }, `★ ${s.name}`));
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
        blueprint = getStarterBlueprint(key.replace(/^starter:/, ''));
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
    $('#mode-sub').textContent = `Proving Ground · Piloting ${blueprint.name} (${compiled.telemetry.archetype})`;
    const caps = new Set(compiled.telemetry.capabilities || []);
    $('#btn-flight-mode').hidden = !caps.has('vtol');
    $('#btn-siege').hidden = !caps.has('siege_artillery');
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
    $('#mode-sub').textContent = 'Hangar Studio · Unrestricted Parametric Vehicle Engineering';
    hangar.setActive(true);
    hangar.frameMech(false);
    app.status.set('Returned to Hangar Studio');
}

// ── Controls Modal ─────────────────────────────────────────────────────────────
function refreshControlsModal() {
    controls.renderModal($('#controls-body'), compiled, () => {
        refreshControlsModal();
        refreshArenaHint();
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
const gizmoSeg = segmented('#gizmo-modes', [['translate', 'Move [W]'], ['rotate', 'Rotate [E]'], ['scale', 'Scale [R]']], {
    value: 'translate',
    onChange: (m) => { setPlaceType(null); hangar.setGizmoMode(m); },
});

$('#preset-select').addEventListener('change', (e) => loadPreset(e.target.value));
$('#btn-new').addEventListener('click', () => {
    if (mode === 'arena') enterHangar();
    blueprint = createBlankBlueprint('Custom Vehicle');
    history.clear(); updateUndoButtons();
    selectedPartId = blueprint.parts[0].id;
    rebuildMech({ frame: true });
    app.status.set('Started blank reactor core');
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

$('#btn-launch').addEventListener('click', () => (mode === 'hangar' ? enterArena() : enterHangar()));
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
$('#btn-sockets').addEventListener('click', (e) => { socketsOn = !socketsOn; e.target.classList.toggle('active', socketsOn); hangar.setSockets(socketsOn); });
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
$('#btn-flight-mode').addEventListener('click', () => arena.setControls({ flightMode: arena.flightMode === 'hover' ? 'cruise' : 'hover' }));
$('#btn-siege').addEventListener('click', () => arena.setControls({ siege: !arena.siegeMode }));
$('#btn-cam-mode').addEventListener('click', () => {
    const order = ['chase', 'artillery', 'close', 'cockpit'];
    arena.setControls({ camMode: order[(order.indexOf(arena.camMode) + 1) % order.length] });
});
$('#btn-spawn-mosq').addEventListener('click', () => { arena.spawnRival('mosquito'); app.status.set('Spawned Rival Mosquito'); });
$('#btn-spawn-art').addEventListener('click', () => { arena.spawnRival('wheeled_artillery'); app.status.set('Spawned Rival Thunderbolt 8x8'); });
$('#btn-spawn-bul').addEventListener('click', () => { arena.spawnRival('bulwark'); app.status.set('Spawned Rival Bulwark'); });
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
    else if (k === 'r') {
        if (catState.placeType) hangar.spinPlacement(Math.PI / 12);
        else { gizmoSeg.value = 'scale'; hangar.setGizmoMode('scale'); }
    }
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
loadPreset('bulwark');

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
