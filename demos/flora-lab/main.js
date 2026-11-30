// Flora Lab entry: the mode switcher and each mode's panel. The scene is
// stage.js; the modes are grow.js (the live meadow), specimen.js (one species
// at full size) and stand.js (a forest at every distance). Tests import those
// modules, never this one.
import { boot, h, readout, segmented, toggleButton, bindControl, tabs } from "/lib/kit/index.js";
import { vp, sky } from "/app/stage.js";
import * as grow from "/app/grow.js";
import * as spec from "/app/specimen.js";
import * as forest from "/app/stand.js";
import { LAYERS } from "/app/layers.js";
import { OVERLAYS } from "/app/diagnostics.js";

const app = boot();
const MODES = { grow, specimen: spec, forest };
export const ui = { mode: null };

// --- Grow -------------------------------------------------------------------

toggleButton('#play', { on: true, labels: ['Play', 'Pause'], onChange: (on) => grow.control.play(on) });
document.getElementById('step').addEventListener('click', grow.control.step);
document.getElementById('seed').addEventListener('click', grow.control.seed);
document.getElementById('reset').addEventListener('click', grow.control.reset);
bindControl('#timeScale', { out: '#timeScaleV', fmt: (v) => v.toFixed(1) + '×', onChange: grow.control.timeScale });
bindControl('#temp', { out: '#tempV', fmt: (v) => v.toFixed(1) + ' °C', onChange: grow.control.temperature });

// One checkbox per layer / overlay, with its colour as a swatch.
const css = (c) => 'rgba(' + [0, 1, 2].map((i) => Math.round(c[i] * 255)).join(',') + ',' + (c[3] ?? 1) + ')';
const defs = Object.assign({}, LAYERS, OVERLAYS);
for (const key of Object.keys(defs)) {
    const d = defs[key];
    const box = h('input', { type: 'checkbox', checked: d.on, dataset: { layer: key } });
    box.addEventListener('change', () => grow.setLayer(key, box.checked));
    document.getElementById('layers').appendChild(h('label.k-field', null,
        box, h('span.swatch', { style: { background: css(d.color) } }), h('span', null, d.label)));
}

const growStats = readout('#growStats', { simTime: 'sim time', plants: 'plants', modules: 'modules', flowering: 'flowering', tris: 'triangles' });
grow.onUpdate(() => {
    const s = grow.view.stats;
    growStats.set({ simTime: s.simTime.toFixed(2) + ' s', plants: s.plantCount, modules: s.moduleCount,
                    flowering: s.flowering, tris: grow.triangles().toLocaleString() });
});

// --- Specimen ---------------------------------------------------------------

const measured = readout('#measured', { height: 'height', trunk: 'trunk at base', bole: 'clear bole', crown: 'crown width', segments: 'segments', leaves: 'leaves' });
function showMeasures() {
    const m = spec.measures();
    if (!m) return;
    measured.set({ height: m.height.toFixed(1) + ' m', trunk: m.trunk.toFixed(2) + ' m', bole: m.bole.toFixed(1) + ' m',
                   crown: m.crown.toFixed(1) + ' m', segments: m.segments.toLocaleString(), leaves: m.leaves.toLocaleString() });
    app.status.ok(`${spec.specimen.name}: ${m.height.toFixed(1)} m`);
}
const speciesPick = segmented('#species', spec.SPECIES, {
    value: spec.SPECIES[0],
    onChange: (name) => { spec.show(name); showMeasures(); },
});
spec.specimen.name = speciesPick.value;
bindControl('#leaf', { out: '#leafV', fmt: (v) => v.toFixed(2) + '×', onChange: (v) => {
    spec.specimen.leaf = v;
    if (spec.specimen.active) { spec.show(spec.specimen.name, { frame: false }); showMeasures(); }
} });

// --- Forest -----------------------------------------------------------------

bindControl('#half', { out: '#halfV', fmt: (v) => `${2 * v} m`, onChange: (v) => { forest.stand.half = v; } });
bindControl('#crowding', { out: '#crowdingV', fmt: (v) => v.toFixed(2), onChange: (v) => { forest.stand.crowding = v; } });
document.getElementById('replant').addEventListener('click', () => {
    forest.replant({ seed: forest.stand.seed + 1 });
});
document.getElementById('half').addEventListener('change', () => forest.replant());
document.getElementById('crowding').addEventListener('change', () => forest.replant());
segmented('#views', { edge: 'Edge', walk: 'Walk in', above: 'Above' }, { value: 'edge', onChange: (k) => forest.VIEWS[k]() });

const levelCells = forest.LEVEL_FROM.map((from, i) => {
    const b = h('b', null, '—');
    document.getElementById('levels').appendChild(h('div', { title: `L${i}: from ${from} m` }, b, `${from} m+`));
    return b;
});
const forestStats = readout('#forestStats', { trees: 'trees', tris: 'triangles', swaps: 'level swaps', build: 'levels built in' });
function showForest() {
    const s = forest.standStats();
    if (!s) return;
    s.counts.forEach((c, i) => { levelCells[i].textContent = c; });
    forestStats.set({
        trees: s.trees.toLocaleString(),
        tris: (s.tris / 1e6).toFixed(1) + ' M',
        swaps: s.swaps.toLocaleString(),
        build: (forest.stand.buildMs / 1000).toFixed(1) + ' s',
    });
}

// --- Modes, time of day, status ---------------------------------------------

segmented('#tod', Object.fromEntries(sky.order.map((k) => [k, sky.presets[k].label])),
    { value: 'golden', onChange: (k) => sky.apply(k) });
sky.apply('golden');

function setMode(name) {
    if (ui.mode === name) return;
    if (ui.mode) MODES[ui.mode].leave();
    ui.mode = name;
    if (name === 'forest' && !forest.stand.species) app.status.set('growing the stand’s species and building their levels…');
    MODES[name].enter();
    if (name === 'specimen') showMeasures();
    if (name === 'forest') { showForest(); app.status.ok(`${forest.stand.trees.length} trees`); }
    if (name === 'grow') app.status.ok('growing');
}
tabs('#modes', { onChange: setMode });

// The forest's level counts follow the camera: refresh them every few frames.
let tick = 0;
vp.onFrame(() => {
    if (ui.mode === 'forest' && ++tick % 4 === 0) showForest();
});
