// specimen.js — the Specimen mode: one bro.flora species preset grown alone
// (trees.js), drawn at its mature height beside the 1.8 m post, swaying in a
// stronger wind than the meadow's. The page shows its measurements.

import { vp, scene, sky, person } from "/app/stage.js";
import { growSpecies, measureTree, matureScale, draw, clear } from "/app/trees.js";

export const SPECIES = ['oak', 'beech', 'elm', 'birch', 'pine', 'spruce', 'fir', 'redwood'];

export const specimen = { name: null, leaf: 1.5, m: null, k: 1, leaves: 0, active: false };

/** Grow and draw `name` (cached after its first grow). */
export function show(name = specimen.name ?? SPECIES[0], { frame = true } = {}) {
    const { world } = growSpecies(name);
    const m = measureTree(world);
    clear();
    const k = matureScale(name, m);
    const d = draw(world, { scale: k, leaf: specimen.leaf });
    Object.assign(specimen, { name, m, k, leaves: d.leafCount });
    // The post stands clear of the trunk, under the crown's edge.
    person.x = Math.max(2.5, k * m.crownW * 0.3); person.z = 1.5;
    if (frame) vp.reframe([0, k * m.height * 0.45, 0], k * m.height * 1.4);
    return specimen;
}

/** The drawn tree's size, metres. */
export function measures() {
    const { m, k } = specimen;
    if (!m) return null;
    return { height: k * m.height, trunk: k * m.trunkD, bole: k * m.bole, crown: k * m.crownW, segments: m.segments, leaves: specimen.leaves };
}

export function enter() {
    specimen.active = true;
    person.visible = true;
    sky.setScale(6);
    scene.setWind({ speed: 6, direction: [1, 0, 0.3], gust: 1 });
    show();
}

export function leave() {
    specimen.active = false;
    clear();
}
