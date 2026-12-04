// range.js — the throwing range: a row of lanes, a box and a ball in each,
// thrown in a live bro.dynamics world, each box tagged with what the hunch
// said and then with what happened.

import { sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { fixedStep } from "/lib/kit/ui.js";
import { addStatic, addBody, applyMoved } from "/lib/kit/dynamics3d.js";
import { skyEnvironment } from "/lib/kit/sky.js";
import { placeScenes, lean, TIPPED } from "/app/hits.js";

const LANE = 3.6;

export const range = {
    vp: null, scene: null, world: null, ground: null, nodes: new Map(), lanes: [], t: 0, slow: false,
    onSettled: null,
};

export function startRange(canvas, host) {
    const vp = sceneViewport(canvas, {
        orbit: { target: [0, 0.8, 0], dist: 17, fov: 42, near: 0.1, far: 600, rot: orbitRotation(-0.42, -0.2) },
        controls: { minDist: 2 },
    });
    Object.assign(range, { vp, scene: vp.scene, host });
    const scene = vp.scene;
    scene.setToneMap({ mode: 'aces', gamma: 2.2 });
    scene.setExposure({ compensation: -0.8 });
    skyEnvironment(scene, { hdri: 'kloofendal_43d_clear_puresky', intensity: 0.6, rotation: 2.2 });
    const sun = scene.createLight({ type: 'directional', direction: [0.45, -0.6, -0.66], color: [1.0, 0.95, 0.86], intensity: 3.0 });
    sun.castsShadow = true;
    const step = fixedStep(1 / 120, 8);
    vp.onFrame((dt) => {
        if (range.world) step(range.slow ? dt / 4 : dt, tick);
        placeTags();
    });
    return range;
}

function tick(h) {
    range.world.step(h, 4);
    applyMoved(range.world, range.nodes);
    range.t += h;
    if (range.t > 3 && !range.settled) settle();
}

function clear() {
    for (const node of range.nodes.values()) node.destroy();
    range.nodes.clear();
    for (const l of range.lanes) l.tag.remove();
    range.lanes = [];
    if (range.ground) range.ground.destroy();
    if (range.world) range.world.destroy();
    range.world = null;
}

// Stands-blue to tips-orange through a neutral grey.
function truthColor(p) {
    const a = [0.28, 0.5, 0.78], b = [0.5, 0.5, 0.52], c = [0.92, 0.45, 0.2];
    const mix = (x, y, t) => x.map((v, i) => v + (y[i] - v) * t);
    return p < 0.5 ? mix(a, b, p * 2) : mix(b, c, (p - 0.5) * 2);
}

/**
 * Throws `scenes` (hits.js scenes), one a lane along z, the boxes tinted by
 * `truths` (the rule's, 0..1) and tagged with it and `labels` (an optional
 * caption a lane).
 */
export function throwRow(scenes, truths, captions) {
    clear();
    const world = range.world = bro.dynamics.createWorld();
    const span = (scenes.length - 1) * LANE;
    range.ground = addStatic(world, range.scene, { shape: 'box', half: [40, 1, span / 2 + 8], position: [0, -1, 0], friction: 1 },
        { color: '#4a4640', roughness: 0.95 }).mesh;
    const origins = scenes.map((_, i) => [0, -span / 2 + i * LANE]);
    const placed = placeScenes(world, scenes, origins, (kind, spec, s) => {
        const i = scenes.indexOf(s);
        const shape = kind === 'box' ? { shape: 'box', half: spec.half } : { shape: 'sphere', radius: spec.radius };
        const look = kind === 'box' ? { color: truthColor(truths[i]), roughness: 0.7 } : { color: '#d9dde2', metallic: 0.9, roughness: 0.25 };
        const made = addBody(world, range.scene, { ...spec, ...shape }, look);
        range.nodes.set(made.body, made.node);
        return made.body;
    });
    range.lanes = scenes.map((s, i) => {
        const tag = document.createElement('div');
        tag.className = 'tag';
        const p = truths[i];
        tag.innerHTML = `${captions ? '<span class="cap">' + captions[i] + '</span><br>' : ''}hunch <span class="p ${p > 0.5 ? 'tips' : 'stands'}">${p > 0.5 ? 'tips' : 'stands'}</span>`;
        range.host.appendChild(tag);
        return { scene: s, truth: p, box: placed[i].box, tag, origin: origins[i] };
    });
    range.t = 0;
    range.settled = false;
    // Across the row on a diagonal: each lane's box and its fall stand apart.
    range.vp.reframe([1.5, 0.6, 0], Math.max(10, span * 0.9 + 5), { yaw: 1.0, pitch: -0.3 });
}

function settle() {
    range.settled = true;
    let right = 0;
    for (const l of range.lanes) {
        const tipped = lean(range.world, l.box) > TIPPED;
        const ok = (l.truth > 0.5) === tipped;
        if (ok) right++;
        l.outcome = { tipped, ok };
        l.tag.innerHTML += ` <span class="${ok ? 'right' : 'wrong'}">${ok ? '✓' : '✗'} ${tipped ? 'tipped' : 'stood'}</span>`;
    }
    if (range.onSettled) range.onSettled(right, range.lanes.length);
}

// Each tag rides above its box wherever the blow sent it.
function placeTags() {
    if (!range.world) return;
    for (const l of range.lanes) {
        const p = range.world.pose(l.box);
        const top = Math.hypot(l.scene.w, l.scene.h) / 2 + 0.3;
        const s = range.vp.toScreen([p[0], p[1] + top, p[2]]);
        if (!s || s.behind) { l.tag.style.display = 'none'; continue; }
        l.tag.style.display = '';
        l.tag.style.left = s.x + 'px';
        l.tag.style.top = s.y + 'px';
    }
}
