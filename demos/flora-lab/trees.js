// trees.js — bro.flora's tree species presets grown alone (a nursery world
// each, cached under the app's cache dir), measured, and drawn at full size
// as branch tubes and a clumped leaf scatter that bro.scene sways in its wind
// field. The Specimen and Forest modes and the capture scripts (sheet.js,
// README.md) build on it.

import { scene, ground, person, lookFrom, vp, sky } from "/app/stage.js";
export { scene, ground, person, lookFrom, vp, sky };

const SIM_STEP = 0.02;
const BARK = { color: [0.2, 0.17, 0.14], metallic: 0, roughness: 0.9 };
const LEAF = { color: [0.07, 0.13, 0.04], metallic: 0, roughness: 0.7 };

// A leaf card `k` times its grown size (the node's scale undone, so a tree
// drawn 2.6x keeps leaves of a real leaf's size).
export function leafCard(k = 1, segments = [3, 5]) {
    const m = Mesh.leafCard('oval', {
        width: 0.07 * k, length: 0.12 * k, bend: 0.4, fullUV: true, shapedSilhouette: true, cup: 0.55,
        widthSegments: segments[0], lengthSegments: segments[1],
    });
    m.colors = new Float32Array(0);
    return m;
}

/** Grow `name` alone for `seconds` of sim time (cached under the app's cache dir). */
export function growSpecies(name, { seconds = 50, seed = 0xc0f1, species } = {}) {
    const S = 40;
    const world = bro.flora.createWorld({
        rngSeed: seed,
        climate: { annualTempBase: 12, annualPrecip: 1000 },
        shadow: { origin: [-S / 2, -2, -S / 2], cellSize: 1, width: S, height: 60, depth: S, fill: 1 },
    });
    world.plantSpecies(name, Object.assign({ origin: [0, 0, 0] }, species ? { species } : {}));
    const grow = world.grow(Math.round(seconds / SIM_STEP), SIM_STEP, { cache: bro.app.cacheDir });
    return { world, grow };
}

/** Size of a grown plant from its segments: height, trunk diameter at its base, clear bole, crown width. */
export function measureTree(world) {
    const segs = world.emitSegments();
    let height = 0, baseR = 0, crownMin = Infinity, rx = 0;
    for (const s of segs) {
        height = Math.max(height, s.from[1], s.to[1]);
        if (s.parent < 0) baseR = Math.max(baseR, s.radius);
        rx = Math.max(rx, Math.hypot(s.to[0], s.to[2]));
    }
    // The clear bole: the lowest point a leafy twig reaches (the leaf
    // scatter's default keeps off wood over 5 cm).
    const fol = world.emitFoliage();
    segs.forEach((s, i) => {
        if (fol[i] && fol[i].mass > 0 && s.radius <= 0.05) crownMin = Math.min(crownMin, s.from[1], s.to[1]);
    });
    return { height, trunkD: 2 * baseR, bole: Number.isFinite(crownMin) ? crownMin : 0, crownW: 2 * rx, segments: segs.length };
}

// A mature tree's height (m), the size each species is drawn at: the presets
// grow to 7-23 m whatever the species, a redwood no taller than a pine.
export const MATURE_HEIGHT = {
    oak: 22, beech: 28, elm: 22, birch: 20, willow: 14,
    pine: 28, spruce: 35, fir: 35, cedar: 30, cypress: 22, juniper: 8, redwood: 90,
};

/** The draw scale that stands a grown tree `m` (measureTree) at its species' mature height. */
export function matureScale(name, m) {
    const h = MATURE_HEIGHT[name];
    return h && m.height > 0 ? h / m.height : 1;
}

export const lab = { nodes: [], world: null, name: '' };


/**
 * Draw a grown world: branch tubes + clumped leaf scatter, both swayed by the
 * scene's wind. `scale` sizes the tree; `leaf` the leaves' own size against
 * the grown one (1/scale keeps a leaf its grown size whatever the tree's, and
 * the crown is filled with that many times as many squared).
 */
export function draw(world, { x = 0, z = 0, scale = 1, leaf = 1, card } = {}) {
    const k = leaf / scale;
    const tubes = world.emitBranchTubes({ sides: 10 });
    const scatter = world.emitScatterSegments({ seed: 0x1eaf, perArea: 90 / (k * k) });
    const bark = scene.createInstancedMesh(Object.assign({ tube: tubes, castsShadow: true, receivesShadow: true }, BARK));
    const leaves = scene.createInstancedMesh(Object.assign({
        mesh: leafCard(k, card), scatter,
        doubleSided: true, subsurface: 0.5, vertexColorTint: false, castsShadow: true, receivesShadow: true,
    }, LEAF));
    for (const n of [bark, leaves]) {
        n.position = [x, 0, z];
        n.scale = [scale, scale, scale];
        lab.nodes.push(n);
    }
    return { bark, leaves, segs: tubes.segCount, leafCount: scatter.instanceCount };
}

export function clear() {
    for (const n of lab.nodes) n.destroy();
    lab.nodes.length = 0;
}
