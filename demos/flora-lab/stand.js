// stand.js — the Forest mode: a mixed stand of the grown species (forest.js's
// MIX), laid out by crown with dart throwing, every tree drawn by plantLod
// (lod.js) at the level of detail its distance from the eye picks: from 0,
// 40, 90 and 150 m the leaf cards are 3, 6, 12 and 24 times the specimen's
// leaf with 1/L² as many, the thin branches dropped. The species' levels are
// built once (a few seconds the first time Forest is opened); a new layout
// reuses them.

import { vp, scene, sky, person } from "/app/stage.js";
import { growSpecies, measureTree, matureScale } from "/app/trees.js";
import { MIX, layout } from "/app/forest.js";
import { speciesLevels, plantLod, LEVELS } from "/app/lod.js";

export const LEVEL_FROM = LEVELS.map((l) => l.from);

export const stand = { species: null, trees: [], lod: null, half: 200, crowding: 0.42, seed: 7, buildMs: 0, active: false };

function buildSpecies() {
    const t0 = Date.now();
    stand.species = MIX.map((s) => {
        const { world } = growSpecies(s.name);
        const m = measureTree(world);
        const k = matureScale(s.name, m);
        const sp = Object.assign({}, s, { world, m, k, radius: k * m.crownW / 2 });
        sp.levels = speciesLevels(sp);
        return sp;
    });
    stand.buildMs = Date.now() - t0;
}

/** Lay the stand out again (the species' levels kept) and plant it. */
export function replant({ half = stand.half, crowding = stand.crowding, seed = stand.seed } = {}) {
    if (!stand.species) buildSpecies();
    Object.assign(stand, { half, crowding, seed });
    stand.trees = layout(stand.species, { half, crowding, seed });
    plantAll();
    return stand;
}

function plantAll() {
    stand.lod?.clear();
    stand.lod = plantLod(stand.trees);
}

// The levels follow the eye every frame while the forest is shown.
vp.onView((view) => { if (stand.active && stand.lod) stand.lod.update(view.position); });

/** Trees by species and level, triangles drawn, swaps so far. */
export function standStats() {
    if (!stand.lod) return null;
    const s = stand.lod.stats();
    const bySpecies = {};
    for (const t of stand.trees) bySpecies[t.sp.name] = (bySpecies[t.sp.name] ?? 0) + 1;
    return { trees: stand.trees.length, counts: s.counts, tris: s.tris, swaps: s.swaps, bySpecies };
}

/** Camera presets: from the stand's edge, in among the trunks, from above. */
export const VIEWS = {
    edge:  () => look([0, 8, 0], stand.half + 140, 30, 0.3),
    walk:  () => look([0, 6, 40], 30, 1.7, 0.9),
    above: () => look([0, 0, 0], stand.half * 2.4, stand.half * 1.8, 0.6),
};
function look(target, dist, eyeY, yaw) {
    const pitch = Math.asin(Math.max(-0.99, Math.min(0.99, (target[1] - eyeY) / dist)));
    vp.reframe(target, dist, { yaw, pitch });
}

export function enter() {
    stand.active = true;
    person.visible = false;
    sky.setScale(20);
    scene.setWind({ speed: 6, direction: [1, 0, 0.3], gust: 1 });
    if (!stand.species) replant(); else plantAll();
    VIEWS.edge();
}

export function leave() {
    stand.active = false;
    stand.lod?.clear();
    stand.lod = null;
}
