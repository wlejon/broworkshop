// tactics.js — what a drone can decide and how a decision is judged.
//
// A decision is a movement option (MOVES) and a strike option (AIMS); the controller turns it into
// the per-tick action stepMatch takes. The base policy picks options by rule. The planner judges
// every option of every drone by simulating the match ahead with it (the others on the base policy)
// and scoring what happened: 51 rollouts. The full planner looks two seconds ahead (6k simulated
// ticks, about 50 ms a team); the neural planner (fleet.js) looks 0.4 s ahead and has the position
// value network judge where each option leads.
//
// Everything is judged in the team's own frame: team 1 sees the arena turned 180° (x, y -> -x, -y),
// under which the arena, its obstacles and the gravity well's swirl are unchanged, so one network
// judges for both sides.

import {
    ARENA_W, ARENA_H, GOAL_HALF_H, STRIKE_R, getArenaObstacles, stepDiscSubstep, stepMatch,
    createMatchState, computeScriptedTeamActions,
} from "./sim.js";

export const MOVES = ['intercept', 'intercept+boost', 'guard goal', 'mark', 'support ahead', 'support behind', 'lane top', 'lane bottom'];
export const AIMS = ['goal centre', 'top post', 'bottom post', 'curl in from top', 'curl in from bottom', 'pass', 'clear', 'bank top', 'bank bottom'];
export const NUM_OPTIONS = MOVES.length + AIMS.length;

const PATH_TICKS = 72;
const HORIZON = 120;
const RETHINK = 10;          // ticks between the base policy's decisions inside a rollout
const GOAL_REWARD = 10;

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

// The disc's own path over the next PATH_TICKS ticks (no drones touch it): [x, y] per tick.
export function discPath(state, out = new Float32Array(PATH_TICKS * 2), ticks = PATH_TICKS) {
    const d = state.disc;
    const tmp = { x: d.x, y: d.y, vx: d.vx, vy: d.vy, spin: d.spin };
    for (let t = 0; t < ticks; t++) {
        let g = stepDiscSubstep(tmp, state.arenaId, state.wellX, state.wellY, 1 / 120);
        if (g === 0) g = stepDiscSubstep(tmp, state.arenaId, state.wellX, state.wellY, 1 / 120);
        if (g !== 0) { tmp.vx = 0; tmp.vy = 0; }
        out[t * 2] = tmp.x;
        out[t * 2 + 1] = tmp.y;
    }
    return out;
}

// Earliest point on the path a drone reaches strike range of: { x, y, t } (t in ticks).
export function interceptOf(dr, path, ticks, boost) {
    const vmax = boost ? 13.8 : 9.4, acc = boost ? 28 : 19;
    for (let t = 0; t < ticks; t++) {
        const s = (t + 1) / 60;
        const reach = s * vmax - Math.min(s * vmax, (vmax * vmax) / (2 * acc)) * 0.5 + STRIKE_R * 0.8;
        const px = path[t * 2], py = path[t * 2 + 1];
        if (Math.hypot(px - dr.x, py - dr.y) <= reach) return { x: px, y: py, t };
    }
    const last = ticks - 1;
    return { x: path[last * 2], y: path[last * 2 + 1], t: ticks };
}

// Team frame helpers: s = +1 for team 0, -1 for team 1 (180° turn).
const sideOf = (team) => (team === 0 ? 1 : -1);

// World target point of a movement option for drone `idx` of `team`.
function moveTarget(state, team, idx, move, path, ticks) {
    const s = sideOf(team);
    const d = state.drones[idx];
    const disc = state.disc;
    const lx = disc.x * s, ly = disc.y * s;
    let tx, ty;
    switch (move) {
        case 0: case 1: {
            const p = interceptOf(d, path, ticks, move === 1);
            // Come at the disc from behind it (from our own side), so a strike carries forward.
            return { x: p.x - s * 0.3, y: p.y, boost: move === 1 };
        }
        case 2: {
            const gx = -ARENA_W + 1.2, ang = Math.atan2(ly, lx - gx);
            tx = gx + Math.cos(ang) * 2.0;
            ty = clamp(Math.sin(ang) * 2.0, -GOAL_HALF_H + 0.4, GOAL_HALF_H - 0.4);
            break;
        }
        case 3: {
            // The opponent nearest the disc (not the one on it), marked from our goal's side.
            let best = null, bd = 1e9, first = null, fd = 1e9;
            for (let k = 0; k < 3; k++) {
                const e = state.drones[(1 - team) * 3 + k];
                const dd = Math.hypot(e.x - disc.x, e.y - disc.y);
                if (dd < fd) { best = first; bd = fd; first = e; fd = dd; } else if (dd < bd) { best = e; bd = dd; }
            }
            const e = best || first;
            const ex = e.x * s, ey = e.y * s, gx = -ARENA_W, l = Math.hypot(ex - gx, ey) || 1;
            tx = ex - ((ex - gx) / l) * 1.7;
            ty = ey - (ey / l) * 1.7;
            break;
        }
        case 4: tx = clamp(lx + 5, -6, ARENA_W - 3); ty = ly > 0 ? -4 : 4; break;
        case 5: tx = clamp(lx - 5, -ARENA_W + 2, 8); ty = ly * 0.5; break;
        case 6: tx = clamp(lx + 2, -8, ARENA_W - 3); ty = 6.5; break;
        default: tx = clamp(lx + 2, -8, ARENA_W - 3); ty = -6.5; break;
    }
    return { x: tx * s, y: ty * s, boost: false };
}

// World aim direction and spin of a strike option for drone `idx` of `team`.
function aimOf(state, team, idx, aim) {
    const s = sideOf(team);
    const d = state.drones[idx];
    const mx = d.x * s, my = d.y * s;
    let ax, ay, spin = 0;
    switch (aim) {
        case 0: ax = ARENA_W; ay = 0; break;
        case 1: ax = ARENA_W; ay = 2.3; break;
        case 2: ax = ARENA_W; ay = -2.3; break;
        case 3: ax = ARENA_W; ay = 5.5; spin = -1; break;
        case 4: ax = ARENA_W; ay = -5.5; spin = 1; break;
        case 5: {
            // The teammate furthest up the field.
            let bx = -1e9, by = 0;
            for (let k = 0; k < 3; k++) {
                const m = state.drones[team * 3 + k];
                if (team * 3 + k === idx) continue;
                if (m.x * s > bx) { bx = m.x * s + 1.5; by = m.y * s; }
            }
            ax = bx; ay = by;
            break;
        }
        case 6: ax = ARENA_W * 0.6; ay = my >= 0 ? 8.5 : -8.5; break;
        case 7: ax = (mx + ARENA_W) * 0.5; ay = ARENA_H; break;
        default: ax = (mx + ARENA_W) * 0.5; ay = -ARENA_H; break;
    }
    const dx = ax - mx, dy = ay - my, l = Math.hypot(dx, dy) || 1;
    // Spin is a handedness: unchanged by the 180° turn.
    return { aimX: (dx / l) * s, aimY: (dy / l) * s, spin };
}

// The per-tick action for a decision.
export function controlAction(state, team, idx, move, aim, path, ticks) {
    const d = state.drones[idx];
    const tgt = moveTarget(state, team, idx, move, path, ticks);
    const dx = tgt.x - d.x, dy = tgt.y - d.y, l = Math.hypot(dx, dy);
    const spd = clamp(l * 0.9, 0, 1);
    const a = aimOf(state, team, idx, aim);
    return {
        vxDes: l > 1e-4 ? (dx / l) * spd : 0,
        vyDes: l > 1e-4 ? (dy / l) * spd : 0,
        aimX: a.aimX, aimY: a.aimY, spin: a.spin,
        boost: tgt.boost || (move <= 1 && l > 7) ? 1 : 0,
        kick: 1,
    };
}

// The base policy's decisions for a team: [move, aim] per slot.
export function baseDecisions(state, team, path, ticks, out = [[0, 0], [0, 0], [0, 0]]) {
    const s = sideOf(team);
    let chaser = 0, best = 1e9, keeper = 0, deep = 1e9;
    for (let k = 0; k < 3; k++) {
        const d = state.drones[team * 3 + k];
        const t = interceptOf(d, path, ticks, false).t;
        if (t < best) { best = t; chaser = k; }
    }
    for (let k = 0; k < 3; k++) {
        if (k === chaser) continue;
        const x = state.drones[team * 3 + k].x * s;
        if (x < deep) { deep = x; keeper = k; }
    }
    const aim = state.disc.x * s > -2 ? 0 : 6;
    for (let k = 0; k < 3; k++) {
        out[k][1] = aim;
        if (k === chaser) out[k][0] = best > 40 ? 1 : 0;
        else if (k === keeper) out[k][0] = 2;
        else out[k][0] = state.disc.x * s > -4 ? 4 : 5;
    }
    return out;
}

// ---- Rollouts ---------------------------------------------------------------------------------

function cloneState(src) {
    return {
        arenaId: src.arenaId, wellX: src.wellX, wellY: src.wellY,
        scoreCyan: 0, scoreAmber: 0, goalFlash: 0, lastScorer: 0, lastTouchTeam: src.lastTouchTeam, tick: 0,
        rng: () => 0.5, mode: src.mode,
        disc: { ...src.disc },
        trail: [{ x: 0, y: 0 }],
        drones: src.drones.map((d) => ({ ...d })),
        matchStats: { cyanShots: 0, amberShots: 0, cyanZoneTicks: 0, amberZoneTicks: 0, cyanTouches: 0, amberTouches: 0 },
    };
}

// What the planner reads of a match, as plain data (to post to a Worker).
export function snapshot(state) {
    return {
        arenaId: state.arenaId, wellX: state.wellX, wellY: state.wellY, lastTouchTeam: state.lastTouchTeam, mode: state.mode,
        disc: { ...state.disc },
        drones: state.drones.map((d) => ({ ...d })),
    };
}

function restore(dst, src) {
    dst.disc.x = src.disc.x; dst.disc.y = src.disc.y; dst.disc.vx = src.disc.vx; dst.disc.vy = src.disc.vy; dst.disc.spin = src.disc.spin;
    for (let i = 0; i < 6; i++) Object.assign(dst.drones[i], src.drones[i]);
    dst.lastTouchTeam = src.lastTouchTeam;
    dst.tick = 0;
}

// How good a position is for `team` once the horizon runs out (no goal in it): the disc up the
// field and travelling there, and who is nearer to it.
function positionValue(state, team) {
    const s = sideOf(team);
    const d = state.disc;
    let mine = 1e9, theirs = 1e9;
    for (let k = 0; k < 6; k++) {
        const dr = state.drones[k];
        const dist = Math.hypot(dr.x - d.x, dr.y - d.y);
        if ((k < 3) === (team === 0)) mine = Math.min(mine, dist); else theirs = Math.min(theirs, dist);
    }
    return 3 * Math.tanh((d.x * s) / ARENA_W * 1.5) + 1.2 * (d.vx * s) / 24 + clamp((theirs - mine) / 8, -1, 1);
}

const ACT_IDLE = (team) => ({ vxDes: 0, vyDes: 0, aimX: sideOf(team), aimY: 0, boost: 0, spin: 0, kick: 1 });

// Simulate HORIZON ticks from `sim` (restored from `root` first): drone `forced` of `team` keeps the
// decision [move, aim] (aim < 0: the base policy's), everyone else follows the base policy.
// Returns the outcome for `team`.
function rollout(sim, root, team, forced, move, aim, path, dec0, dec1, acts0, acts1, horizon = HORIZON) {
    restore(sim, root);
    let pathTicks = PATH_TICKS;
    for (let t = 0; t < horizon; t++) {
        if (t % RETHINK === 0) {
            if (t > 0) { discPath(sim, path, 48); pathTicks = 48; }
            baseDecisions(sim, 0, path, pathTicks, dec0);
            baseDecisions(sim, 1, path, pathTicks, dec1);
            if (forced >= 0) {
                const own = team === 0 ? dec0 : dec1;
                const k = forced - team * 3;
                own[k][0] = move;
                if (aim >= 0) own[k][1] = aim;
            }
        }
        for (let k = 0; k < 3; k++) {
            acts0[k] = controlAction(sim, 0, k, dec0[k][0], dec0[k][1], path, pathTicks);
            acts1[k] = controlAction(sim, 1, 3 + k, dec1[k][0], dec1[k][1], path, pathTicks);
        }
        const scored = stepMatch(sim, acts0, acts1, 1 / 60);
        if (scored !== 0) {
            rolloutEnded = true;
            const mineScored = (scored === 1) === (team === 0);
            return (mineScored ? GOAL_REWARD : -GOAL_REWARD) * Math.pow(0.995, t);
        }
    }
    rolloutEnded = false;
    return positionValue(sim, team);
}
let rolloutEnded = false;   // whether the last rollout ended in a goal

// The planner: every option of every drone of `team`, judged by rollout: each drone's moves, then
// its strikes under its best move. Returns the option values (q: Float32Array(3 * NUM_OPTIONS),
// slot-major, MOVES then AIMS) and the chosen [move, aim] per slot.
// opts.horizon: rollout ticks (HORIZON). opts.leaf(states, team) -> values: judges the rollouts that
// end without a goal from their final positions, all of a pass in one call (else positionValue).
export function planTeam(state, team, opts = {}) {
    const horizon = opts.horizon ?? HORIZON;
    const leaf = opts.leaf ?? null;
    const root = cloneState(state);
    const sim = cloneState(state);
    const path0 = discPath(state);
    const path = new Float32Array(PATH_TICKS * 2);
    const dec0 = [[0, 0], [0, 0], [0, 0]], dec1 = [[0, 0], [0, 0], [0, 0]];
    const acts0 = [ACT_IDLE(0), ACT_IDLE(0), ACT_IDLE(0)], acts1 = [ACT_IDLE(1), ACT_IDLE(1), ACT_IDLE(1)];
    const q = new Float32Array(3 * NUM_OPTIONS);
    const best = [0, 0, 0];
    // One pass: option j of drone k (move, aim) for every k, j; leaves judged together at the end.
    const pass = (lo, n, option) => {
        const leaves = [], at = [];
        for (let k = 0; k < 3; k++) for (let j = 0; j < n; j++) {
            path.set(path0);
            const [m, a] = option(k, j);
            const v = rollout(sim, root, team, team * 3 + k, m, a, path, dec0, dec1, acts0, acts1, horizon);
            q[k * NUM_OPTIONS + lo + j] = v;
            if (leaf && !rolloutEnded) { leaves.push(snapshot(sim)); at.push(k * NUM_OPTIONS + lo + j); }
        }
        if (leaves.length) {
            const vals = leaf(leaves, team);
            for (let i = 0; i < at.length; i++) q[at[i]] = vals[i];
        }
        for (let k = 0; k < 3; k++) {
            let b = 0;
            for (let j = 1; j < n; j++) if (q[k * NUM_OPTIONS + lo + j] > q[k * NUM_OPTIONS + lo + b]) b = j;
            best[k] = b;
        }
        return best.slice();
    };
    const moves = pass(0, MOVES.length, (k, j) => [j, -1]);
    const aims = pass(MOVES.length, AIMS.length, (k, j) => [moves[k], j]);
    return { q, choice: [0, 1, 2].map((k) => [moves[k], aims[k]]) };
}

// ---- Position value ---------------------------------------------------------------------------

// The value network's view of a position, from `team`'s side: the disc and where it is headed, each
// team's drones soonest-to-the-disc first, the arena. path: discPath(state).
export const VALUE_FEATURES = 61;
export function packValueFeatures(state, team, path, out, off = 0) {
    const s = sideOf(team);
    const W = ARENA_W, H = ARENA_H;
    const d = state.disc;
    let o = off;
    out[o++] = d.x * s / W; out[o++] = d.y * s / H; out[o++] = d.vx * s / 24; out[o++] = d.vy * s / 24; out[o++] = d.spin / 4.5;
    for (const t of [10, 20, 40, 71]) { out[o++] = path[t * 2] * s / W; out[o++] = path[t * 2 + 1] * s / H; }
    for (const side of [team, 1 - team]) {
        const ds = [0, 1, 2].map((k) => {
            const dr = state.drones[side * 3 + k];
            return { dr, t: interceptOf(dr, path, PATH_TICKS, false).t };
        }).sort((a, b) => a.t - b.t);
        for (const { dr, t } of ds) {
            out[o++] = dr.x * s / W; out[o++] = dr.y * s / H; out[o++] = dr.vx * s / 14; out[o++] = dr.vy * s / 14;
            out[o++] = dr.energy; out[o++] = clamp(dr.kickCd * 3, 0, 1); out[o++] = t / PATH_TICKS;
        }
    }
    out[o++] = state.arenaId === 0 ? 1 : 0; out[o++] = state.arenaId === 1 ? 1 : 0; out[o++] = state.arenaId === 2 ? 1 : 0;
    out[o++] = state.arenaId === 2 ? state.wellX * s / W : 0; out[o++] = state.arenaId === 2 ? state.wellY * s / H : 0;
    out[o++] = 1;
    return o - off;
}

// What the value network learns: `team`'s outcome of both teams playing the base policy from
// `state` for HORIZON ticks (one rollout; the network learns its expectation).
export function outcome(state, team) {
    const sim = cloneState(state);
    const path = discPath(state);
    return rollout(sim, cloneState(state), team, -1, 0, -1, path,
        [[0, 0], [0, 0], [0, 0]], [[0, 0], [0, 0], [0, 0]],
        [ACT_IDLE(0), ACT_IDLE(0), ACT_IDLE(0)], [ACT_IDLE(1), ACT_IDLE(1), ACT_IDLE(1)]);
}

// Training samples for the value network, made where the planner asks for values: matches of the
// base policy (with random options mixed in) against the base policy or the scripted team; from
// their positions, one drone held to a random option for `leafTicks` ticks as a planner rollout
// would, and the position it ends in labelled from both sides. Returns packed features X
// (2 * count rows) and outcomes Y (in goals).
export function valueSamples(seed, count, leafTicks) {
    let r = (seed >>> 0) || 1;
    const rand = () => { r = (Math.imul(1664525, r) + 1013904223) >>> 0; return r / 4294967296; };
    const X = new Float32Array(2 * count * VALUE_FEATURES), Y = new Float32Array(2 * count);
    const path = new Float32Array(PATH_TICKS * 2);
    const dec = [[[0, 0], [0, 0], [0, 0]], [[0, 0], [0, 0], [0, 0]]];
    const dec0 = [[0, 0], [0, 0], [0, 0]], dec1 = [[0, 0], [0, 0], [0, 0]];
    const acts0 = [ACT_IDLE(0), ACT_IDLE(0), ACT_IDLE(0)], acts1 = [ACT_IDLE(1), ACT_IDLE(1), ACT_IDLE(1)];
    let n = 0;
    while (n < count) {
        const st = createMatchState((rand() * 3) | 0, 'nvs', (rand() * 1e9) | 0);
        if (st.arenaId === 2) { st.wellX = (rand() - 0.5) * 18; st.wellY = (rand() - 0.5) * 10; }
        const scripted = rand() < 0.5;
        for (let t = 0; t < 3600 && n < count; t++) {
            discPath(st, path);
            if (t % 6 === 0) for (const team of [0, 1]) {
                baseDecisions(st, team, path, PATH_TICKS, dec[team]);
                for (let k = 0; k < 3; k++) if (rand() < 0.15) dec[team][k] = [(rand() * MOVES.length) | 0, (rand() * AIMS.length) | 0];
            }
            const acts = [0, 1].map((team) => [0, 1, 2].map((k) => controlAction(st, team, team * 3 + k, dec[team][k][0], dec[team][k][1], path, PATH_TICKS)));
            stepMatch(st, acts[0], scripted ? computeScriptedTeamActions(st, 1) : acts[1], 1 / 60);
            if (t % 11 !== 5) continue;
            // A planner leaf from here.
            const team = rand() < 0.5 ? 0 : 1;
            const root = cloneState(st), sim = cloneState(st);
            path.set(discPath(st));
            rollout(sim, root, team, team * 3 + ((rand() * 3) | 0), (rand() * MOVES.length) | 0,
                rand() < 0.5 ? -1 : (rand() * AIMS.length) | 0, path, dec0, dec1, acts0, acts1, leafTicks);
            if (rolloutEnded) continue;
            const leaf = snapshot(sim);
            const lp = discPath(leaf);
            for (const side of [0, 1]) {
                packValueFeatures(leaf, side, lp, X, (2 * n + side) * VALUE_FEATURES);
                Y[2 * n + side] = outcome(leaf, side) / GOAL_REWARD;
            }
            n++;
        }
    }
    return { X, Y };
}

// ---- Value field ------------------------------------------------------------------------------

export const FIELD_N = 32;

export function fieldCellCentre(gx, gy) {
    return { x: ((gx + 0.5) / FIELD_N * 2 - 1) * ARENA_W, y: ((gy + 0.5) / FIELD_N * 2 - 1) * ARENA_H };
}

// Whether the disc can rest at a point (inside the stadium, clear of obstacles).
export function discFits(arenaId, x, y) {
    const r = 0.42;
    if (Math.abs(x) > ARENA_W - r || Math.abs(y) > ARENA_H - r) return false;
    const cx = ARENA_W - 2.6, cy = ARENA_H - 2.6;
    if (Math.abs(x) > cx && Math.abs(y) > cy && Math.hypot(Math.abs(x) - cx, Math.abs(y) - cy) > 2.6 - r) return false;
    for (const o of getArenaObstacles(arenaId)) if (Math.hypot(x - o.x, y - o.y) < o.r + r) return false;
    return true;
}

// Cyan's outcome, for every cell, of the disc dropped there at rest and both teams playing the base
// policy for two seconds, averaged over drops at the given offsets from the cell's centre (by
// default two, a quarter metre either side: 2048 rollouts, 245k simulated ticks). 0 where the disc
// cannot rest.
export function valueGrid(state, out = new Float32Array(FIELD_N * FIELD_N), offsets = [-0.25, 0.25]) {
    const root = cloneState(state);
    const sim = cloneState(state);
    const path = new Float32Array(PATH_TICKS * 2);
    const dec0 = [[0, 0], [0, 0], [0, 0]], dec1 = [[0, 0], [0, 0], [0, 0]];
    const acts0 = [ACT_IDLE(0), ACT_IDLE(0), ACT_IDLE(0)], acts1 = [ACT_IDLE(1), ACT_IDLE(1), ACT_IDLE(1)];
    for (let gy = 0; gy < FIELD_N; gy++) for (let gx = 0; gx < FIELD_N; gx++) {
        const c = fieldCellCentre(gx, gy);
        const i = gy * FIELD_N + gx;
        out[i] = 0;
        if (!discFits(state.arenaId, c.x, c.y)) continue;
        let n = 0;
        for (let q = 0; q < offsets.length; q++) {
            const x = c.x + offsets[q], y = c.y - offsets[(q + 1) % offsets.length];
            if (!discFits(state.arenaId, x, y)) continue;
            root.disc.x = x; root.disc.y = y; root.disc.vx = 0; root.disc.vy = 0; root.disc.spin = 0;
            discPath(root, path);
            out[i] += rollout(sim, root, 0, -1, 0, -1, path, dec0, dec1, acts0, acts1);
            n++;
        }
        if (n) out[i] /= n;
    }
    return out;
}

// Teams decide every DECIDE_EVERY ticks and hold their decisions between.
export const DECIDE_EVERY = 6;

export { PATH_TICKS, HORIZON, GOAL_REWARD, getArenaObstacles };
