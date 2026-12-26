// lab.js — Finding the Way: bro's Recast/Detour navmesh on a level built to
// break a grid, and the rest of bro.ai.game's navigation surface made
// falsifiable.
//
//   level.js      the building: stacked floors, ramps, stairs, a choke, the link yard
//   navmesh.js    bake (fromDynamics), sampled surface overlay, queries, save/load
//   agents.js     route walkers on the kit's JS waypoint follower
//   obstacles.js  the tiled dtTileCache bake: crates that carve the surface
//   crowd.js      ORCA avoidance scored by an overlap counter
//   links.js      off-mesh links (jump / drop / ladder), binding walkers, partial paths
//   grid.js       the NavGrid from the same bodies, and the groundFollow contrast
//   steering.js   the five steer.* kernels and computeLeadAim's turret
//   lab.js        this: scene, path markers, bake pipeline, picking, frame loop
//   hud.js        the topics, each with its row of buttons
//
// Tests import this module and the ones above it, never main.js.

import { sceneViewport, orbitRotation, localPoint } from "/lib/kit/viewport3d.js";
import { fixedStep } from "/lib/kit/ui.js";
import { ribbon, marker, pipPool, pickSurface } from "/lib/kit/nav3d.js";
import { buildLevel, buildLights, marks, level } from "/app/level.js";
import { bakeParams, navState, bake, bakeGrid, rebuildOverlay, findPath, findGridPath } from "/app/navmesh.js";
import { agentState, createAgentWorld, spawnAgent, retargetAll, tickAgents, repathAll } from "/app/agents.js";
import { bindObstacleScene, obstacleState, clearObstacles, pumpObstacles, toggleObstacleAt } from "/app/obstacles.js";
import { bindCrowdScene, tickCrowd } from "/app/crowd.js";
import { bindLinkScene, rebuildLinkVisuals, spawnLinkWalkers, tickLinkWalkers, stopLinkWalkers, syncLinksToBake, setLinksEnabled } from "/app/links.js";
import { bindGridScene, rebuildGridOverlay, spawnFollowers, tickFollowers } from "/app/grid.js";
import { buildSteering, tickSteering } from "/app/steering.js";

export const state = {
    start: { ...marks.hallSW },
    goal: { ...marks.eastRoom },
    path: null,
    gridPath: null,
    showGrid: false,          // compute + draw the NavGrid's answer too
    showShell: true,
    showRoute: true,
    click: 'walk',            // what a click on the level does: 'walk' | 'crate'
};

const listeners = {};
/** Subscribe to 'path' | 'bake' | 'obstacles' | 'tick' (HUD readouts). */
export function on(ev, fn) { (listeners[ev] || (listeners[ev] = [])).push(fn); }
function emit(ev, arg) { for (const fn of listeners[ev] || []) fn(arg); }

export const lab = {
    vp: null, scene: null, levelNodes: [], lights: null,
    get started() { return !!this.scene; },
};

let startMarker, goalMarker, clampMarker, pips, pathNode = null, gridNode = null;

/** The view of the whole building: where it looks, how far off, from which side. */
export const WHOLE = [[2, 0, 4], 50, { yaw: 0.55, pitch: -0.68 }];

/** Build the scene and everything in it. Called once by main.js. */
export function startLab(canvas) {
    const vp = sceneViewport(canvas, {
        orbit: { target: WHOLE[0], dist: WHOLE[1], fov: 50, near: 0.2, far: 400, rot: orbitRotation(WHOLE[2].yaw, WHOLE[2].pitch) },
        controls: { minDist: 3 },
    });
    const scene = vp.scene;
    Object.assign(lab, { vp, scene });
    lab.levelNodes = buildLevel(scene);   // before the first bake: fromDynamics sees only what exists
    lab.lights = buildLights(scene);
    bindObstacleScene(scene); bindCrowdScene(scene); bindLinkScene(scene); bindGridScene(scene);

    startMarker = marker(scene, '#7bed9f');
    goalMarker = marker(scene, '#ff6b6b');
    clampMarker = marker(scene, '#ff8f5a');   // where a partial route gives up
    clampMarker.visible = false;
    pips = pipPool(scene, 48);

    createAgentWorld();
    syncLinksToBake();   // links are in the default bake: the mode where most of the engine is reachable
    rebake();

    // Spawn on the surface, not at nominal coordinates (a wide-radius bake erodes the margin).
    const base = (navState.mesh && navState.mesh.nearestPoint(marks.hallSW, { x: 3, y: 1.2, z: 3 })) || marks.hallSW;
    for (let i = 0; i < 4; i++) {
        spawnAgent(scene, { x: base.x + (i % 2) * 1.6 - 0.8, y: base.y, z: base.z + Math.floor(i / 2) * 1.6 - 0.8 }, i);
    }
    spawnLinkWalkers();
    spawnFollowers();
    buildSteering(scene);   // hidden until asked for

    vp.canvas.addEventListener('mousedown', onPick);
    vp.onFrame(frame);
    return lab;
}

// --- path ----------------------------------------------------------------------------

function place(node, p, lift) { node.x = p.x; node.y = p.y + lift; node.z = p.z; }

/** The one entry point for every path change (HUD buttons, clicks, tests). */
export function refreshPath() {
    const scene = lab.scene;
    if (pathNode) { pathNode.destroy(); pathNode = null; }
    if (gridNode) { gridNode.destroy(); gridNode = null; }
    state.path = findPath(state.start, state.goal);
    place(startMarker, state.start, 0.5);
    place(goalMarker, state.goal, 0.5);
    const pts = state.path ? state.path.points : null;
    if (pts) pathNode = ribbon(scene, pts, { name: 'navPath', width: 0.24, lift: 0.16 });
    // A clamped route gets a mark of its own: its last waypoint is NOT the
    // goal, and drawing it in pip yellow is how a demo lies about what it found.
    if (pts && pts.length) place(clampMarker, pts[pts.length - 1], 0.7);
    // The grid's answer is computed even when unreachable: "the grid could not
    // do this" is the interesting result.
    state.gridPath = state.showGrid ? findGridPath(state.start, state.goal) : null;
    if (state.gridPath) {
        gridNode = ribbon(scene, state.gridPath.points, { name: 'gridPath', width: 0.17, lift: 0.1, color: [1.0, 0.35, 0.85, 1.0], emissive: 1.2 });
    }
    showRoute(state.showRoute);
    emit('path', state.path);
    return state.path;
}

/** Show or hide the drawn route: its line, its ends and the flat map's answer. */
export function showRoute(on) {
    state.showRoute = !!on;
    const p = state.path;
    for (const n of [pathNode, gridNode, startMarker, goalMarker]) if (n) n.visible = state.showRoute;
    clampMarker.visible = state.showRoute && !!(p && p.partial && p.points.length);
    pips.show(state.showRoute && p ? p.points : null);
}

export function setRoute(from, to) { state.start = { ...from }; state.goal = { ...to }; return refreshPath(); }

/** Send the walkers somewhere; the drawn route is the first one's, from where it stands. */
export function sendWalkers(to) {
    const { agent, y } = agentState.agents[0];
    const from = { x: agent.x, y, z: agent.z };
    retargetAll(to);
    return setRoute(from, to);
}

// --- bake pipeline -------------------------------------------------------------------

/**
 * Re-bake with the current parameters and redraw everything derived from the
 * mesh. Live link routes are stopped first: they were planned on the surface
 * being replaced.
 */
export function rebake() {
    stopLinkWalkers();
    syncLinksToBake();
    const mesh = bake();
    bakeGrid();
    drawSurface();
    rebuildGridOverlay();
    rebuildLinkVisuals();
    refreshPath();
    emit('bake', mesh);
    return mesh;
}

/**
 * Static + links (false) or tiled + obstacles (true): a re-bake, not a toggle.
 * Obstacles are dropped on the way through (their handles belong to the mesh
 * being thrown away), and the link flag follows so the two cannot disagree.
 */
export function applyMode(tiled) {
    clearObstacles();
    bakeParams.dynamicObstacles = !!tiled;
    setLinksEnabled(!tiled);
    return rebake();
}

/** Re-probe the overlay against the current mesh (on change only; ~20k queries). */
export function refreshOverlay() {
    drawSurface();
    emit('bake', navState.mesh);
}

/**
 * Where an obstacle change lands: pump the tile rebuilds, redraw the overlay
 * hole, re-plan every live route and the HUD's own path.
 */
export function afterObstacleChange() {
    pumpObstacles();
    drawSurface();
    repathAll();
    refreshPath();
    emit('obstacles', obstacleState.lastError);
}

// The overlay is redrawn whenever the mesh or its generation differs from
// what was last drawn (a bake, a load, an obstacle batch the engine pumped).
let drawnMesh = null, drawnGeneration = -1;
function drawSurface() {
    rebuildOverlay(lab.scene);
    drawnMesh = navState.mesh;
    drawnGeneration = drawnMesh ? drawnMesh.generation : -1;
}

export function setShellVisible(on) {
    state.showShell = !!on;
    for (const { node } of lab.levelNodes) node.visible = state.showShell;
}

// --- picking -------------------------------------------------------------------------

/** The walkable point under a canvas-local pixel (a ray against the level, snapped onto the mesh). */
export function pickLevel(lx, ly) {
    return pickSurface(level.world, lab.vp, lx, ly, { mesh: navState.mesh });
}

// A click sends the walkers there, or puts down or picks up a crate.
function onPick(e) {
    if (e.button !== 0) return;
    const [lx, ly] = localPoint(lab.vp.canvas, e);
    const p = pickLevel(lx, ly);
    if (!p) return;
    if (state.click === 'crate') {
        toggleObstacleAt(p);
        afterObstacleChange();
    } else sendWalkers(p);
}

// --- frame loop ----------------------------------------------------------------------
//
// The AI world steps on a fixed 60 Hz accumulator (steering that varies with
// frame time is not reproducible, and the tests assert exact positions).

const step = fixedStep(1 / 60);
let frames = 0;

function frame(dt) {
    step(dt, (h) => {
        tickAgents(h);   // one world, one tick: the crowd only consumes waypoints and measures
        tickCrowd();
        tickSteering(h);
    });
    // These read what the ENGINE wrote (binding transforms, onLink), once a frame.
    tickLinkWalkers();
    tickFollowers();
    // The engine pumps queued obstacle rebuilds on its own; redraw the overlay
    // when the surface version moves so a new hole appears without a click.
    const mesh = navState.mesh;
    if (mesh !== drawnMesh || (mesh && mesh.generation !== drawnGeneration)) {
        drawSurface();
        emit('bake', mesh);
    }
    if (++frames % 20 === 0) emit('tick');
}
