// Grow a Plant — the viewer: scene, light, state, building the plants and the
// page. main.js boots it; tests import this module (never main.js).
//
// Two modes. Single: one plant at the origin, a species preset loading its
// values into the Shape panel. Forest: many plants of one archetype laid out
// by forest.js, species mixed per instance.

import { $, h, clear } from "/lib/kit/dom.js";
import { segmented, toggleButton, foldPanels } from "/lib/kit/ui.js";
import { params, bindControl } from "/lib/kit/params.js";
import { sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { daylight } from "/lib/kit/sky.js";
import { ARCHETYPES, resolveStage, Species, speciesList } from "/app/recipes/index.js";
import { ageForStage } from "/app/recipes/lifecycle.js";
import { ARCHETYPE_SCHEMA, ARCHETYPE_NAMES, GROUPS, schemaFor, toSpec } from "/app/schema.js";
import { layoutForest } from "/app/forest.js";
import { plantName, plantsName, words, STAGE_NAMES } from "/app/names.js";

// --- scene --------------------------------------------------------------------

export const vp = sceneViewport('#stage', {
    orbit: { target: [0, 1, 0], dist: 6, fov: 50, near: 0.1, far: 2000, rot: orbitRotation(Math.PI * 0.25, -0.62) },
    // Nothing to pick, so the left button orbits and the right one pans.
    controls: { orbitButton: 0, panButton: 2, minDist: 0.3, maxDist: 500 },
});
export const { scene } = vp;

// Studio plus the time-of-day presets; setScale() keeps fog and the night
// fireflies proportional to a forest.
export const sky = daylight(scene, { order: ['studio', 'dawn', 'noon', 'golden', 'night'], pcf: 3 });
sky.apply('studio');
vp.onFrame((dt) => sky.update(dt));

let ground = null, groundHalf = 0;
function groundFor(half) {
    if (half === groundHalf) return;
    groundHalf = half;
    if (ground) ground.destroy();
    // Far wider than the plants, and ending where the fog has only just thickened.
    const wide = Math.max(60, half * 8);
    ground = scene.createMesh({
        mesh: 'plane', halfW: wide, halfD: wide, y: 0,
        color: '#4a5240', metallic: 0, roughness: 0.95, receivesShadow: true,
    });
    sky.setScale(Math.max(1, half / 8));
}
groundFor(10);

// --- state ----------------------------------------------------------------------

/** What is shown and how big it came out. Read live. */
export const view = { mode: 'single', plants: 0, parts: 0, tris: 0, height: 0 };
/** The values the header, the timeline and the Shape panel set. Read live. */
export const state = {};

const schema = () => schemaFor(view.mode, state.archetype || 'tree');
const KEPT = ['archetype', 'species', 'age', 'seed'];   // across a change of mode or plant

// Defaults for every row, then (single mode) the species preset for the keys
// the panel shows. A null preset colour means "none" (no bloom stage).
function loadDefaults(keep = KEPT) {
    const kept = {};
    for (const k of keep) if (state[k] !== undefined) kept[k] = state[k];
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, { archetype: 'tree' }, kept);
    for (const r of schema()) if (state[r.key] === undefined) state[r.key] = r.default;
    const list = speciesList(state.archetype);
    if (!list.includes(state.species)) state.species = list[0] || '';
    if (view.mode === 'single') loadSpecies();
}

function loadSpecies() {
    const preset = (Species[state.archetype] || {})[state.species] || {};
    for (const r of ARCHETYPE_SCHEMA[state.archetype] || []) {
        state[r.key] = preset[r.key] !== undefined ? preset[r.key] : r.default;
    }
}

// Recipe options for the single plant: the panel values (nulls left to the
// species preset) plus the species for the keys the panel does not show.
export function plantOpts() {
    const opts = { seed: state.seed | 0, age01: state.age, species: state.species || undefined };
    for (const r of ARCHETYPE_SCHEMA[state.archetype] || []) {
        if (state[r.key] != null) opts[r.key] = state[r.key];
    }
    return opts;
}

// --- building -------------------------------------------------------------------

let nodes = [];
function spawn(part, x, z) {
    if (!part.mesh) return;
    nodes.push(scene.createMesh({
        data: part.mesh, x, y: 0, z,
        color: part.color || [0.6, 0.6, 0.6],
        metallic: part.metallic ?? 0, roughness: part.roughness ?? 0.9,
        twoSided: part.twoSided ?? true, castsShadow: true, receivesShadow: true,
    }));
    view.parts++;
    view.tris += part.mesh.triangleCount || 0;
}

function extend(box, min, max, x, z) {
    box.min = [Math.min(box.min[0], x + min[0]), Math.min(box.min[1], min[1]), Math.min(box.min[2], z + min[2])];
    box.max = [Math.max(box.max[0], x + max[0]), Math.max(box.max[1], max[1]), Math.max(box.max[2], z + max[2])];
}

/** Rebuild the plant(s); `refit` reframes the camera on them. Returns the bounds. */
export function regenerate(refit) {
    pending = false;
    for (const n of nodes) n.destroy();
    nodes = [];
    view.parts = view.tris = 0;
    const arch = state.archetype, build = ARCHETYPES[arch], single = view.mode === 'single';
    const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    const plants = single ? [{ x: 0, z: 0, opts: plantOpts() }] : layoutForest(arch, state);
    view.plants = plants.length;
    let failed = '';
    for (const p of plants) {
        let result;
        try { result = build(p.opts); } catch (e) {
            console.error('plant-recipes: ' + arch + ' recipe failed', e);
            failed = 'That shape could not be grown';
            continue;
        }
        if (!result || !result.parts) continue;
        for (const part of result.parts) spawn(part, p.x, p.z);
        if (result.aabbMin && result.aabbMax) extend(box, result.aabbMin, result.aabbMax, p.x, p.z);
    }
    if (!isFinite(box.min[0])) {
        const half = single ? 1 : state.patchSize * 0.5;
        box.min = [-half, 0, -half]; box.max = [half, single ? 1 : state.baseHeight, half];
    }
    view.height = box.max[1];
    if (refit) {
        const foot = Math.max(Math.abs(box.min[0]), Math.abs(box.max[0]), Math.abs(box.min[2]), Math.abs(box.max[2]));
        groundFor(single ? Math.max(2, foot * 3) : Math.max(10, state.patchSize * 0.7));
        fit(box);
    }
    paint(failed);
    return box;
}

function fit(box) {
    const single = view.mode === 'single';
    const c = [0, 1, 2].map((i) => (box.min[i] + box.max[i]) * 0.5);
    const ext = Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]);
    // A single plant fills most of the view; a wood is seen whole.
    vp.reframe(c, Math.max(0.4, ext * (single ? 1.35 : 1.3)), { yaw: Math.PI * 0.25, pitch: single ? -0.2 : -0.36 });
}

// Slider drags coalesce into one rebuild per frame.
let pending = false;
function later() { pending = true; }

// Growing: from seed to old age in 12 s, rebuilt each frame.
const LIFE_S = 12;
let growButton = null;
export const cycle = {
    on: false,
    set(on) {
        // Framed at its largest, so it grows into the picture.
        if (on && !this.on) { state.age = 1; regenerate(true); state.age = 0; }
        this.on = on;
        if (growButton) growButton.on = on;
    },
};
vp.onFrame((dt) => {
    if (cycle.on) {
        state.age = Math.min(1, state.age + dt / LIFE_S);
        pending = true;
        if (state.age === 1) cycle.set(false);
    }
    if (pending) regenerate(false);
});

// --- page -------------------------------------------------------------------------

let onSay = () => {};
let mounted = false, ageControl = null, modeSwitch = null;

/** The stages the current plant supports (species applied, as the builder sees it). */
export function supportedStages() {
    const opts = view.mode === 'single' ? plantOpts() : { species: state.species || undefined };
    return ARCHETYPES[state.archetype].stages(opts);
}

const size = (m) => (m >= 10 ? m.toFixed(0) + ' m' : m >= 1 ? m.toFixed(1) + ' m' : Math.max(1, Math.round(m * 100)) + ' cm');

// The header, the timeline and the line at the bottom, from the state.
function paint(failed) {
    if (!mounted) return;
    const stages = supportedStages(), now = resolveStage(stages, state.age).stage;
    const bar = $('#stage-bar'), key = stages.join();
    if (bar.dataset.key !== key) {
        clear(bar);
        bar.dataset.key = key;
        bar.append(...stages.map((s) => h('button.small', { dataset: { stage: s }, onclick: () => goTo(s) }, STAGE_NAMES[s])));
    }
    for (const b of bar.children) b.classList.toggle('active', b.dataset.stage === now);
    ageControl.value = state.age;
    $('#species').hidden = view.mode === 'forest' && state.speciesMix !== 'single';
    if (failed) onSay(failed, 'err');
    else if (view.mode === 'single') onSay(`${size(view.height)} high`);
    else onSay(`${view.plants} ${plantsName(state.archetype)}` + (view.plants < state.count ? ', no room for more' : ''));
}

function goTo(stage) {
    cycle.set(false);
    state.age = ageForStage(supportedStages(), stage);
    regenerate(view.mode === 'single');
}

function fillKinds() {
    const list = speciesList(state.archetype);
    clear($('#species')).append(...list.map((s) => h('option', { value: s }, words(s))));
    $('#species').value = state.species;
    $('#plant').value = state.archetype;
}

// The Shape panel's rows for the current mode and plant, in folding groups.
function buildPanel() {
    const root = clear($('#params')), rows = schema();
    for (const [name, caption, open] of GROUPS) {
        const list = rows.filter((r) => r.group === name);
        if (!list.length) continue;
        const box = h('div.k-panel.fold' + (open ? '' : '.folded'), { dataset: { group: name } }, h('h2', null, caption));
        root.appendChild(box);
        // Controls edit a copy: a null colour shows the default swatch but stays null in state.
        const shown = {}, spec = {};
        for (const r of list) {
            shown[r.key] = state[r.key] == null ? r.default : state[r.key];
            spec[r.key] = toSpec(r);
        }
        const p = params(box, shown, spec, { onChange: (k, v) => { state[k] = v; later(); } });
        for (const r of list) {
            if (r.type === 'color') p.rows[r.key].querySelector('.k-val').textContent = state[r.key] == null ? 'none' : '';
            p.rows[r.key].dataset.key = r.key;
        }
    }
    foldPanels(root);
}

function rebuild(refit) {
    if (mounted) { fillKinds(); buildPanel(); }
    regenerate(refit);
}

/** Switch 'single' | 'forest'; the plant, its kind and its age stay. */
export function setMode(mode) {
    if (mode === view.mode) return;
    view.mode = mode;
    loadDefaults();
    if (modeSwitch) modeSwitch.value = mode;
    rebuild(true);
}

/** Merge values into the state (a new plant or kind brings its own shape first) and rebuild. */
export function setState(patch) {
    if (patch.archetype && patch.archetype !== state.archetype) {
        state.archetype = patch.archetype;
        loadDefaults();
    }
    if (patch.species !== undefined && patch.species !== state.species) {
        state.species = patch.species;
        if (view.mode === 'single') loadSpecies();
    }
    Object.assign(state, patch);
    rebuild(true);
}

/** Wire the page. `say(text, kind)` receives the line at the bottom. */
export function mountPanel(say) {
    onSay = say;
    $('#plant').append(...ARCHETYPE_NAMES.map((a) => h('option', { value: a }, plantName(a))));
    $('#plant').addEventListener('change', (e) => setState({ archetype: e.target.value }));
    $('#species').addEventListener('change', (e) => setState({ species: e.target.value }));
    modeSwitch = segmented('#mode', { single: 'One', forest: 'Many' }, { value: view.mode, small: false, onChange: setMode });
    $('#reseed').addEventListener('click', () => { state.seed = (Math.random() * 99999) | 0; regenerate(false); });
    $('#light').append(...sky.order.map((k) => h('option', { value: k }, sky.presets[k].label)));
    $('#light').addEventListener('change', (e) => sky.apply(e.target.value));
    toggleButton('#btnShape', { onChange: (on) => { $('#side').hidden = !on; } });
    $('#reset').addEventListener('click', () => { loadDefaults(); rebuild(true); });
    ageControl = bindControl('#age', { onChange: (v) => { cycle.set(false); state.age = v; later(); } });
    growButton = toggleButton('#anim', { labels: ['Grow', 'Stop'], onChange: (on) => cycle.set(on) });
    mounted = true;
    loadDefaults();
    rebuild(true);
}
