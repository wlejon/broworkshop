// grow.js — the Grow mode: a flowering meadow grown live by bro.flora.
//
// The branch skeleton broflora simulates drives the rendered plant directly:
// leaf cards scatter along its twigs and a flower is stamped at every bloom
// anchor (layers.js). The whole sim and its mesh emit run on a worker
// (sim-worker.js); this thread only pumps it and uploads what comes back.
// Diagnostic overlays (diagnostics.js) show the shadow grid and plant
// origins. At night the bloom eyes glow (the sky's emissive gain).
//
// The worker idles while another mode is shown (leave() pauses it and hides
// the meadow; enter() resumes it).

import { vp, scene, sky, person, onSky } from "/app/stage.js";
import { LAYERS, createLayers } from "/app/layers.js";
import { OVERLAYS, createDiagnostics } from "/app/diagnostics.js";

export const layers = createLayers(scene);
export const diagnostics = createDiagnostics(scene);
onSky((p) => layers.setEmissiveGain(p.emissiveGain));

export const sim = new Worker('sim-worker.js', { type: 'module' });

/** The main thread's whole view of the sim: the latest packet's stats and plants. */
export const view = { stats: { simTime: 0, plantCount: 0, moduleCount: 0, flowering: 0 },
                      plants: new Float32Array(0), shadow: null, packets: 0, playing: true, active: true };

let snapshotPending = false;
function refreshDiagnostics() {
    // The shadow grid reads a worker-side query: ask for a fresh one each packet while shown.
    if (OVERLAYS.shadowGrid.on && !snapshotPending) {
        snapshotPending = true;
        sim.postMessage({ type: 'snapshot', which: { shadowGrid: true } });
    }
    diagnostics.rebuild(view.active ? view.plants : new Float32Array(0), view.active && OVERLAYS.shadowGrid.on ? view.shadow : null);
}

let onPacket = () => {};
sim.onmessage = (e) => {
    const m = e.data;
    if (!m || !m.type) return;
    if (m.type === 'frame') {
        if (view.active) layers.apply(m);
        view.stats = m.stats;
        view.plants = m.plants;
        view.packets++;
    } else if (m.type === 'snapshot') {
        snapshotPending = false;
        if (m.shadow) view.shadow = m.shadow;
        view.plants = m.plants;
    }
    refreshDiagnostics();
    onPacket();
};

/** Triangles drawn this frame across the visible layers. */
export function triangles() {
    return layers.triangles;
}

/** Turn a layer or overlay on/off. */
export function setLayer(key, on) {
    if (LAYERS[key]) layers.set(key, on); else OVERLAYS[key].on = on;
    sim.postMessage({ type: 'layers', flags: layers.flags() });
    refreshDiagnostics();
}

export const control = {
    play(on) { view.playing = on; sim.postMessage({ type: 'playing', on: on && view.active }); },
    step() { sim.postMessage({ type: 'step' }); },
    reset() { view.shadow = null; sim.postMessage({ type: 'reset' }); },
    seed() {
        const S = 16;
        sim.postMessage({ type: 'seed', species: Math.random() < 0.5 ? 'sun' : 'shade',
            x: (Math.random() - 0.5) * S * 0.8, z: (Math.random() - 0.5) * S * 0.8 });
    },
    timeScale(v) { sim.postMessage({ type: 'timeScale', v }); },
    temperature(t) { sim.postMessage({ type: 'climate', temp: t }); },
};

// Pump the worker with the real frame dt while playing and shown.
vp.onFrame((dt) => {
    if (view.playing && view.active) sim.postMessage({ type: 'pump', dt });
});

/** `fn()` runs after every worker message (the panel's stats). */
export function onUpdate(fn) { onPacket = fn; }

/** Show the meadow and let it grow again. */
export function enter() {
    view.active = true;
    person.visible = false;
    sky.setScale(1);
    vp.reframe([0, 1.2, 0], 13, { yaw: Math.PI * 0.65, pitch: -0.5 });
    sim.postMessage({ type: 'playing', on: view.playing });
    const n = layers.nodes;
    const shown = { branches: [n.branches], foliage: [n.foliage], blooms: [n.petals, n.centers], organicSdf: [n.organicSdf] };
    for (const key of Object.keys(shown)) for (const node of shown[key]) if (node && LAYERS[key].on) node.visible = true;
    refreshDiagnostics();
    scene.setWind({ direction: [1, 0, 0.35], speed: 2.5, gust: 1 });
}

/** Pause the sim and hide everything it drew. */
export function leave() {
    view.active = false;
    sim.postMessage({ type: 'playing', on: false });
    for (const n of Object.values(layers.nodes)) if (n) n.visible = false;
    refreshDiagnostics();
}
