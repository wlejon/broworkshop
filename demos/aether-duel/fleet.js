// fleet.js — Aether Duel's two networks, each standing in for a search too slow to run live
// (tactics.js):
//   value    (MLP)   a position from one team's side (tactics.js packValueFeatures) -> that team's
//                    expected outcome of two seconds of play from it (tactics.js outcome). The
//                    neural planner simulates each option for LEAF_TICKS (0.4 s) and asks it the
//                    rest, all of a team's options in one batch, where the full planner simulates
//                    two seconds per option.
//   field    (U-Net) the drones, obstacles and well rasterised on a 32x32 grid, with the race for
//                    each cell and where the well carries the disc and its shots -> Cyan's outcome
//                    with the disc dropped at each cell (tactics.js valueGrid), the Tactical Vision.

import { ensureTensorReady, MLP, ConvUNet2D, loadModelSafetensors, saveModelSafetensors } from "/lib/bro-nn.js";
import { ARENA_W, ARENA_H, getArenaObstacles, stepDiscSubstep } from "/app/sim.js";
import {
    VALUE_FEATURES, PATH_TICKS, GOAL_REWARD, FIELD_N, fieldCellCentre, discFits, discPath,
    packValueFeatures, planTeam,
} from "/app/tactics.js";

export const MODEL_SPECS = [
    { key: 'value', file: 'position_value.safetensors', prefix: 'value', label: 'Position value' },
    { key: 'field', file: 'value_field.safetensors',    prefix: 'field', label: 'Value field' },
];

// Ticks each option is simulated before the value network judges where it leads.
export const LEAF_TICKS = 24;
const LEAF_BATCH = 32;   // a planner pass asks for at most 3 x 9 leaves

export const FIELD_IN = 24;
const FC = FIELD_N * FIELD_N;
const DRIFT_SAMPLES = 13, DRIFT_EVERY = 6;   // drift samples, ticks between them
const SHOT_TICKS = 75;
const arenaCache = new Map();

// A shot struck from (x, y) at the centre of the goal ARENA_W * dir at unboosted power, no spin,
// through the obstacles and the well (whole-tick steps, coarser than the match's two half steps,
// so a new well costs a drag a few milliseconds): e^(-seconds) if it scores in that goal, minus
// that if it turns into the other, else 0.
function shotScore(arenaId, wellX, wellY, x, y, dir) {
    const ax = ARENA_W * dir - x, ay = -y, al = Math.hypot(ax, ay) || 1;
    const d = { x, y, vx: ax / al * 19.6, vy: ay / al * 19.6, spin: 0 };
    for (let t = 0; t < SHOT_TICKS; t++) {
        const g = stepDiscSubstep(d, arenaId, wellX, wellY, 1 / 60);
        if (g !== 0) return (g === dir ? 1 : -1) * Math.exp(-t / 60);
    }
    return 0;
}

// What depends only on the arena and the well, never the drones, cached by them: where a disc left
// at rest on each cell is after 0, 0.1, ... 1.2 s ([cell][sample][x, y]; without the well it stays
// put), and each team's shot on goal from each cell.
function arenaStatics(state) {
    const well = state.arenaId === 2;
    const key = well ? `2|${state.wellX},${state.wellY}` : `${state.arenaId}`;
    let a = arenaCache.get(key);
    if (a) return a;
    const n = well ? DRIFT_SAMPLES : 1;
    a = { n, s: new Float32Array(FC * n * 2), shot: new Float32Array(2 * FC) };
    for (let i = 0; i < FC; i++) {
        const c = fieldCellCentre(i % FIELD_N, (i / FIELD_N) | 0);
        const o = i * n * 2;
        a.s[o] = c.x; a.s[o + 1] = c.y;
        if (well) {
            const d = { x: c.x, y: c.y, vx: 0, vy: 0, spin: 0 };
            for (let t = 1, k = 1; k < n; t++) {
                if (stepDiscSubstep(d, 2, state.wellX, state.wellY, 1 / 60) !== 0) { d.vx = 0; d.vy = 0; }
                if (t % DRIFT_EVERY === 0) { a.s[o + k * 2] = d.x; a.s[o + k * 2 + 1] = d.y; k++; }
            }
        }
        if (!discFits(state.arenaId, c.x, c.y)) continue;
        for (let team = 0; team < 2; team++) {
            a.shot[team * FC + i] = shotScore(state.arenaId, state.wellX, state.wellY, c.x, c.y, team ? -1 : 1);
        }
    }
    if (arenaCache.size >= 2048) arenaCache.delete(arenaCache.keys().next().value);
    arenaCache.set(key, a);
    return a;
}

// Seconds for a drone to reach a point: straight-line distance from where its velocity carries it
// in a quarter second, at top unboosted speed, plus that quarter second.
function arrival(d, x, y) {
    const dx = x - d.x - d.vx * 0.25, dy = y - d.y - d.vy * 0.25;
    return 0.25 + Math.sqrt(dx * dx + dy * dy) / 9.4;
}

// Field input planes (Cyan's view, world frame): Cyan drones, Amber drones, obstacles, the well's
// pull, where the disc can rest, the cells' x, each team's drone velocity (x, y), and the race for a
// disc dropped on the cell (each drone meeting it where the well has carried it by then): each
// team's soonest meeting, its soonest from behind the disc (able to strike it toward the other
// goal), its second soonest, and the margin of the race; the cells' y; and where the disc is after
// 0.6 s and 1.2 s (x, y, from the cell); and Cyan's and Amber's shot on goal from the cell.
// Cyan attacks +x.
export function packField(state, out, off = 0) {
    const obs = getArenaObstacles(state.arenaId);
    const { n: ns, s: drift, shot } = arenaStatics(state);
    for (let gy = 0; gy < FIELD_N; gy++) for (let gx = 0; gx < FIELD_N; gx++) {
        const c = fieldCellCentre(gx, gy);
        const i = gy * FIELD_N + gx;
        const o = i * ns * 2;
        let cy = 0, am = 0, cvx = 0, cvy = 0, avx = 0, avy = 0;
        let cT = 9, aT = 9, cB = 9, aB = 9, c2 = 9, a2 = 9;
        for (let k = 0; k < 6; k++) {
            const d = state.drones[k];
            const g = Math.exp(-((d.x - c.x) ** 2 + (d.y - c.y) ** 2) * 0.35);
            let t = 9, mx = c.x;
            for (let q = 0; q < ns; q++) {
                const sx = drift[o + q * 2];
                const tq = Math.max(q * DRIFT_EVERY / 60, arrival(d, sx, drift[o + q * 2 + 1]));
                if (tq < t) { t = tq; mx = sx; }
            }
            if (k < 3) {
                cy += g; cvx += g * d.vx / 14; cvy += g * d.vy / 14;
                if (t < cT) { c2 = cT; cT = t; } else c2 = Math.min(c2, t);
                if (d.x < mx) cB = Math.min(cB, t);
            } else {
                am += g; avx += g * d.vx / 14; avy += g * d.vy / 14;
                if (t < aT) { a2 = aT; aT = t; } else a2 = Math.min(a2, t);
                if (d.x > mx) aB = Math.min(aB, t);
            }
        }
        out[off + 14 * FC + i] = c.y / ARENA_H;
        out[off + 15 * FC + i] = Math.min(c2, 3) / 3;
        out[off + 16 * FC + i] = Math.min(a2, 3) / 3;
        out[off + 17 * FC + i] = Math.max(-1, Math.min(1, aT - cT));
        const m = ns > 1 ? o + 12 : o, e = ns > 1 ? o + (ns - 1) * 2 : o;
        out[off + 18 * FC + i] = (drift[m] - c.x) / 8;
        out[off + 19 * FC + i] = (drift[m + 1] - c.y) / 8;
        out[off + 20 * FC + i] = (drift[e] - c.x) / 8;
        out[off + 21 * FC + i] = (drift[e + 1] - c.y) / 8;
        out[off + 22 * FC + i] = shot[i];
        out[off + 23 * FC + i] = shot[FC + i];
        let near = 0;
        for (const ob of obs) near = Math.max(near, Math.exp(-Math.max(0, Math.hypot(c.x - ob.x, c.y - ob.y) - ob.r) * 2));
        out[off + i] = cy;
        out[off + FC + i] = am;
        out[off + 2 * FC + i] = near;
        out[off + 3 * FC + i] = state.arenaId === 2 ? Math.exp(-((state.wellX - c.x) ** 2 + (state.wellY - c.y) ** 2) * 0.08) : 0;
        out[off + 4 * FC + i] = discFits(state.arenaId, c.x, c.y) ? 1 : 0;
        out[off + 5 * FC + i] = c.x / ARENA_W;
        out[off + 6 * FC + i] = cvx;
        out[off + 7 * FC + i] = cvy;
        out[off + 8 * FC + i] = avx;
        out[off + 9 * FC + i] = avy;
        out[off + 10 * FC + i] = Math.min(cT, 3) / 3;
        out[off + 11 * FC + i] = Math.min(aT, 3) / 3;
        out[off + 12 * FC + i] = Math.min(cB, 3) / 3;
        out[off + 13 * FC + i] = Math.min(aB, 3) / 3;
    }
}

export class AetherFleet {
    constructor() {
        const g = ensureTensorReady();
        this.models = {
            value: new MLP([VALUE_FEATURES, 256, 256, 1], { seed: 404 }),
            field: new ConvUNet2D(FIELD_IN, 1, { base: 24, scales: 3, seed: 406 }),
        };
        this.leafT = g.createTensor(LEAF_BATCH, VALUE_FEATURES, 'fp32');
        this.leafHost = new Float32Array(LEAF_BATCH * VALUE_FEATURES);
        this.leafOut = new Float32Array(LEAF_BATCH);
        this.leafPath = new Float32Array(PATH_TICKS * 2);
        this.fieldT = g.createTensor(1, FIELD_IN * FC, 'fp32');
        this.fieldHost = new Float32Array(FIELD_IN * FC);
        this.field = new Float32Array(FC);
        this.leaf = (states, team) => this.leafValues(states, team);
        this.loadedModels = [];
        this.lastDecideMs = 0;
        this.lastFieldMs = 0;
    }

    loadAll(modelsDir) {
        this.loadedModels = MODEL_SPECS.map((s) => ({
            file: s.file, tensors: loadModelSafetensors(`${modelsDir}/${s.file}`, this.models[s.key], s.prefix),
        }));
        return this.loadedModels;
    }

    saveAll(modelsDir) {
        for (const s of MODEL_SPECS) saveModelSafetensors(`${modelsDir}/${s.file}`, this.models[s.key], s.prefix);
    }

    totalParamCount() {
        return MODEL_SPECS.reduce((a, s) => a + this.models[s.key].paramCount(), 0);
    }

    // `team`'s expected outcome (planner units: a goal is GOAL_REWARD) from each position, one batch.
    leafValues(states, team) {
        const n = states.length;
        this.leafHost.fill(0);
        for (let i = 0; i < n; i++) {
            discPath(states[i], this.leafPath);
            packValueFeatures(states[i], team, this.leafPath, this.leafHost, i * VALUE_FEATURES);
        }
        this.leafT.upload(this.leafHost);
        this.models.value.forward(this.leafT, LEAF_BATCH, false).download(this.leafOut);
        const out = new Float32Array(n);
        for (let i = 0; i < n; i++) out[i] = this.leafOut[i] * GOAL_REWARD;
        return out;
    }

    // The neural planner's decisions for the given teams: { decisions[team] = [[move, aim] x3], q }.
    decide(state, teams = [0, 1]) {
        const t0 = Date.now();
        const decisions = [null, null];
        let q = null;
        for (const team of teams) {
            const p = planTeam(state, team, { horizon: LEAF_TICKS, leaf: this.leaf });
            decisions[team] = p.choice;
            q = p.q;
        }
        this.lastDecideMs = (Date.now() - t0) / teams.length;
        return { decisions, q };
    }

    // Cyan's value of the disc at each cell, in goals (-1..1 = conceding..scoring now).
    valueField(state) {
        const t0 = Date.now();
        packField(state, this.fieldHost);
        this.fieldT.upload(this.fieldHost);
        this.models.field.forward(this.fieldT, 1, FIELD_N, FIELD_N, false).download(this.field);
        this.lastFieldMs = Date.now() - t0;
        return this.field;
    }

    benchmarkPureNeuralMs(iters = 40) {
        const g = bro.tensor;
        g.sync();
        const t0 = Date.now();
        for (let i = 0; i < iters; i++) {
            this.models.value.forward(this.leafT, LEAF_BATCH, false);
            this.models.field.forward(this.fieldT, 1, FIELD_N, FIELD_N, false);
        }
        g.sync();
        return (Date.now() - t0) / iters;
    }
}
