// main.js — Aether Duel: a 3v3 disc arena. Cyan is played by the neural planner (fleet.js): every
// option of every drone simulated 0.4 s ahead, and the position value network judging where each
// leads. Neural vs Planner plays it live against the full planner, which simulates two seconds per
// option. Tactical Vision shows the value-field network's view: where the disc would favour Cyan or
// Amber.

import {
    ARENA_W, ARENA_H, ARENA_PRESETS, STRIKE_R, THREAT_CELLS,
    createMatchState, resetFaceoff, stepMatch, computeScriptedTeamActions,
} from "/app/sim.js";
import { PATH_TICKS, DECIDE_EVERY, baseDecisions, controlAction, discPath, planTeam } from "/app/tactics.js";
import { AetherFleet } from "/app/fleet.js";
import { AetherArenaRenderer, screenToArena } from "/app/arena_kernel.js";

const FIELD_EVERY = 3;    // ticks between value-field passes
const VISION_GAIN = 2.5;  // goals -> the overlay's 0..1

export const duel = {
    started: false,
    state: null,
    fleet: null,
    renderer: null,
    path: new Float32Array(PATH_TICKS * 2),
    decisions: [[[0, 0], [0, 0], [0, 0]], [[0, 0], [0, 0], [0, 0]]],
    plannerMs: 0,
    vision: new Float32Array(2 * THREAT_CELLS),
    cursorArenaX: 0,
    cursorArenaY: 0,
    pointerDown: false,
    draggingWell: false,
    spaceKick: false,
    timeSec: 0,
    tick: 0,
};

let canvas = null;
let kernelCtx = null;
let scoreValEl = null;
let scoreCyanEl = null;
let scoreAmberEl = null;
let hintEl = null;
let statsEl = null;

const AMBER_LABEL = { nvs: 'SCRIPT', nvn: 'NEURAL', nvp: 'PLANNER', coop: 'SCRIPT' };
const HINTS = {
    nvs: 'Neural planner vs a scripted chaser · drag the Gravity Well in its arena',
    nvn: 'The neural planner plays both teams',
    nvp: 'Neural planner (0.4 s lookahead + value net) vs the full planner (2 s of rollouts per option)',
    coop: 'Move the pointer to pilot Cyan #0 · click or Space to strike, two neural teammates',
};

function syncCanvasResolution() {
    if (!canvas) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(128, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(128, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        return true;
    }
    return false;
}

function updateScoreboardDom() {
    const st = duel.state;
    if (!st || !scoreValEl) return;
    scoreValEl.textContent = `${st.scoreCyan} · ${st.scoreAmber}`;
    scoreCyanEl.textContent = st.mode === 'coop' ? 'YOU + NEURAL' : 'NEURAL';
    scoreAmberEl.textContent = AMBER_LABEL[st.mode];
}

function updateStats() {
    if (!statsEl) return;
    const f = duel.fleet;
    if (!f) { statsEl.textContent = 'No trained models: run tools/train_models.js (base policy playing)'; return; }
    let s = `Neural planner ${f.lastDecideMs.toFixed(0)} ms a team`;
    if (duel.state.mode === 'nvp') s += ` · full planner ${duel.plannerMs.toFixed(0)} ms`;
    if (duel.state.showVision) s += ` · value field ${f.lastFieldMs.toFixed(1)} ms`;
    statsEl.textContent = s;
}

export function setMode(mode) {
    duel.state.mode = mode;
    for (const m of ['nvs', 'nvn', 'nvp', 'coop']) document.getElementById(`mode-${m}`).classList.toggle('active', m === mode);
    if (hintEl) hintEl.textContent = HINTS[mode];
    updateScoreboardDom();
}

export function setArena(key) {
    const preset = ARENA_PRESETS[key];
    if (!preset) return;
    duel.state.arenaId = preset.id;
    duel.state.wellX = 0;
    duel.state.wellY = 0;
    resetFaceoff(duel.state, 1);
    document.getElementById('arena-classic').classList.toggle('active', preset.id === 0);
    document.getElementById('arena-prisms').classList.toggle('active', preset.id === 1);
    document.getElementById('arena-well').classList.toggle('active', preset.id === 2);
}

export function setVision(show) {
    duel.state.showVision = !!show;
    document.getElementById('toggle-vision').classList.toggle('active', duel.state.showVision);
}

function buildCoopPilotAction(state) {
    const me = state.drones[0];
    const dx = duel.cursorArenaX - me.x;
    const dy = duel.cursorArenaY - me.y;
    const dl = Math.hypot(dx, dy) || 1;
    const spd = Math.min(1.0, dl * 0.65);
    const gx = ARENA_W - me.x;
    const gy = (duel.cursorArenaY * 0.45) - me.y;
    const gl = Math.hypot(gx, gy) || 1;
    const toDisc = Math.hypot(state.disc.x - me.x, state.disc.y - me.y);
    const kick = (duel.pointerDown || duel.spaceKick || toDisc < STRIKE_R * 0.92) ? 1.0 : 0.0;
    return {
        vxDes: (dx / dl) * spd, vyDes: (dy / dl) * spd,
        aimX: gx / gl, aimY: gy / gl,
        boost: dl > 3.5 ? 1.0 : 0.0,
        spin: Math.max(-1, Math.min(1, -me.y * 0.12)),
        kick,
    };
}

// The disc's own path as the renderer's prediction arc (4 points: x/W, y/H at 15, 30, 50, 71 ticks).
function predArc(path) {
    const out = new Float32Array(16);
    [15, 30, 50, 71].forEach((t, k) => { out[k * 4] = path[t * 2] / ARENA_W; out[k * 4 + 1] = path[t * 2 + 1] / ARENA_H; });
    return out;
}

// One tick of the match: decisions for both teams, then the physics.
export function stepDuelTick(dt = 1 / 60) {
    const st = duel.state;
    discPath(st, duel.path);
    const neuralTeams = st.mode === 'nvn' ? [0, 1] : [0];
    if (duel.tick % DECIDE_EVERY === 0) {
        if (duel.fleet) {
            const out = duel.fleet.decide(st, neuralTeams);
            for (const t of neuralTeams) duel.decisions[t] = out.decisions[t];
        } else {
            for (const t of neuralTeams) baseDecisions(st, t, duel.path, PATH_TICKS, duel.decisions[t]);
        }
    }
    if (st.mode === 'nvp' && duel.tick % DECIDE_EVERY === 0) {
        const t0 = Date.now();
        duel.decisions[1] = planTeam(st, 1).choice;
        duel.plannerMs = Date.now() - t0;
    }
    const acts = [0, 1].map((team) => [0, 1, 2].map((k) => {
        const [m, a] = duel.decisions[team][k];
        return controlAction(st, team, team * 3 + k, m, a, duel.path, PATH_TICKS);
    }));
    if (st.mode === 'coop') acts[0][0] = buildCoopPilotAction(st);
    const amber = (st.mode === 'nvs' || st.mode === 'coop') ? computeScriptedTeamActions(st, 1) : acts[1];
    duel.tick++;
    return stepMatch(st, acts[0], amber, dt);
}

export function stepDuelFrame(dt = 1 / 60) {
    if (!duel.started) return;
    syncCanvasResolution();
    const st = duel.state;
    stepDuelTick(dt);
    if (duel.fleet && st.showVision && duel.tick % FIELD_EVERY === 0) {
        // Values are in goals and mostly within +-0.4; that range fills the overlay's colour ramp.
        const v = duel.fleet.valueField(st);
        for (let i = 0; i < THREAT_CELLS; i++) {
            duel.vision[i] = Math.min(1, Math.max(0, v[i]) * VISION_GAIN);
            duel.vision[THREAT_CELLS + i] = Math.min(1, Math.max(0, -v[i]) * VISION_GAIN);
        }
    }
    duel.timeSec += dt;
    updateScoreboardDom();
    updateStats();
    duel.renderer.render(canvas, kernelCtx, st, predArc(duel.path), duel.vision, duel.timeSec);
}

function pointerEventToArena(e) {
    const rect = canvas.getBoundingClientRect();
    const u = (e.clientX - rect.left) / Math.max(1, rect.width);
    const v = (e.clientY - rect.top) / Math.max(1, rect.height);
    const aspect = rect.width / Math.max(1, rect.height);
    return screenToArena(u, v, aspect);
}

function wireUI() {
    for (const m of ['nvs', 'nvn', 'nvp', 'coop']) document.getElementById(`mode-${m}`).addEventListener('click', () => setMode(m));
    document.getElementById('arena-classic').addEventListener('click', () => setArena('classic'));
    document.getElementById('arena-prisms').addEventListener('click', () => setArena('prisms'));
    document.getElementById('arena-well').addEventListener('click', () => setArena('well'));
    document.getElementById('toggle-vision').addEventListener('click', () => setVision(!duel.state.showVision));
    document.getElementById('btn-reset').addEventListener('click', () => {
        duel.state.scoreCyan = 0;
        duel.state.scoreAmber = 0;
        duel.state.wellX = 0;
        duel.state.wellY = 0;
        resetFaceoff(duel.state, 1);
        updateScoreboardDom();
    });

    let activeSrc = null;
    const moveWell = (p) => {
        duel.state.wellX = Math.max(-ARENA_W + 2.5, Math.min(ARENA_W - 2.5, p.x));
        duel.state.wellY = Math.max(-ARENA_H + 2.0, Math.min(ARENA_H - 2.0, p.y));
    };
    const onDown = (src, e) => {
        if (activeSrc && activeSrc !== src) return;
        activeSrc = src;
        duel.pointerDown = true;
        const p = pointerEventToArena(e);
        duel.cursorArenaX = p.x;
        duel.cursorArenaY = p.y;
        if (duel.state.arenaId === 2 && duel.state.mode !== 'coop') {
            duel.draggingWell = true;
            moveWell(p);
        }
    };
    const onMove = (src, e) => {
        const p = pointerEventToArena(e);
        duel.cursorArenaX = p.x;
        duel.cursorArenaY = p.y;
        if (duel.draggingWell && (!activeSrc || activeSrc === src)) moveWell(p);
    };
    const onUp = (src) => {
        if (activeSrc && activeSrc !== src) return;
        duel.pointerDown = false;
        duel.draggingWell = false;
        activeSrc = null;
    };
    canvas.addEventListener('pointerdown', (e) => onDown('ptr', e));
    canvas.addEventListener('mousedown', (e) => onDown('mouse', e));
    window.addEventListener('pointermove', (e) => onMove('ptr', e));
    window.addEventListener('mousemove', (e) => onMove('mouse', e));
    window.addEventListener('pointerup', () => onUp('ptr'));
    window.addEventListener('mouseup', () => onUp('mouse'));
    window.addEventListener('keydown', (e) => { if (e.code === 'Space') duel.spaceKick = true; });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') duel.spaceKick = false; });
    window.addEventListener('resize', syncCanvasResolution);
}

export function startDuel() {
    if (duel.started) return duel;
    canvas = document.getElementById('arena-canvas');
    scoreValEl = document.getElementById('score-val');
    scoreCyanEl = document.getElementById('score-cyan-lbl');
    scoreAmberEl = document.getElementById('score-amber-lbl');
    hintEl = document.getElementById('arena-hint');
    statsEl = document.getElementById('arena-stats');

    syncCanvasResolution();
    kernelCtx = canvas.getContext('kernel');

    duel.state = createMatchState(0, 'nvs', 20261128);
    duel.renderer = new AetherArenaRenderer();
    const fs = require('fs');
    const modelsDir = bro.resolvePath('models');
    if (bro.tensor?.available !== false && fs.existsSync(`${modelsDir}/position_value.safetensors`)) {
        try {
            duel.fleet = new AetherFleet();
            duel.fleet.loadAll(modelsDir);
        } catch (e) {
            console.warn(`[aether] models do not fit this build (${e.message}); the base policy plays`);
            duel.fleet = null;
        }
    }
    duel.started = true;
    wireUI();
    setMode('nvs');
    stepDuelFrame();

    const loop = () => {
        stepDuelFrame();
        requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return duel;
}

if (typeof globalThis.__AETHER_MANUAL_BOOT === 'undefined') {
    startDuel();
}
