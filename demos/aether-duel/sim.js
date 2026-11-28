// sim.js — the 3v3 arena's physics (drones, a disc that curls with spin, obstacles, the gravity
// well) and the scripted chaser the networks play against. Decisions and planning: tactics.js.

export const ARENA_W = 16.0;
export const ARENA_H = 10.0;
export const GOAL_HALF_H = 3.4;
export const CORNER_R = 2.6;
export const DRONE_R = 0.72;
export const DISC_R = 0.42;
export const STRIKE_R = 1.52;
export const THREAT_GRID = 32;
export const THREAT_CELLS = THREAT_GRID * THREAT_GRID;
export const TRAIL_LEN = 24;

export const ARENA_PRESETS = {
    classic: { id: 0, label: 'Classic' },
    prisms:  { id: 1, label: 'Twin Prisms' },
    well:    { id: 2, label: 'Gravity Well' },
};

export function getArenaObstacles(arenaId) {
    if (arenaId === 1) {
        return [
            { x: -5.6, y:  3.9, r: 1.05 },
            { x: -5.6, y: -3.9, r: 1.05 },
            { x:  5.6, y:  3.9, r: 1.05 },
            { x:  5.6, y: -3.9, r: 1.05 },
        ];
    }
    if (arenaId === 2) {
        return [
            { x: -7.6, y:  5.2, r: 0.85 },
            { x:  7.6, y: -5.2, r: 0.85 },
        ];
    }
    return [
        { x: 0.0, y:  5.8, r: 0.95 },
        { x: 0.0, y: -5.8, r: 0.95 },
    ];
}

export function createRng(seed = 1) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (Math.imul(1664525, s) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function makeInitialDrones() {
    // 0..2 Cyan (team 0, attack +x), 3..5 Amber (team 1, attack -x)
    const pos = [
        { team: 0, x: -12.6, y:  0.0, aimX:  1, aimY: 0, role: 'keeper' },
        { team: 0, x:  -5.4, y:  2.8, aimX:  1, aimY: 0, role: 'striker' },
        { team: 0, x:  -5.4, y: -2.8, aimX:  1, aimY: 0, role: 'flank' },
        { team: 1, x:  12.6, y:  0.0, aimX: -1, aimY: 0, role: 'keeper' },
        { team: 1, x:   5.4, y: -2.8, aimX: -1, aimY: 0, role: 'striker' },
        { team: 1, x:   5.4, y:  2.8, aimX: -1, aimY: 0, role: 'flank' },
    ];
    return pos.map((d) => ({
        team: d.team,
        x: d.x,
        y: d.y,
        vx: 0,
        vy: 0,
        aimX: d.aimX,
        aimY: d.aimY,
        energy: 1.0,
        kickCd: 0.0,
        axVis: 0,
        ayVis: 0,
        roleWeight: 0,
        roleName: d.role,
    }));
}

export function resetFaceoff(state, kickBias = 0) {
    const dInit = makeInitialDrones();
    for (let i = 0; i < 6; i++) {
        Object.assign(state.drones[i], dInit[i]);
    }
    const r = state.rng();
    const ang = (r - 0.5) * 1.15;
    const dir = kickBias !== 0 ? kickBias : (state.rng() < 0.5 ? 1 : -1);
    const spd = 7.5 + state.rng() * 3.5;
    state.disc.x = 0.0;
    state.disc.y = (state.rng() - 0.5) * 1.8;
    state.disc.vx = Math.cos(ang) * spd * 0.25 * dir;
    state.disc.vy = Math.sin(ang) * spd;
    state.disc.spin = (state.rng() - 0.5) * 2.4;
    state.lastTouchTeam = -1;
    state.tick = 0;
    state.trail.length = 0;
    for (let i = 0; i < TRAIL_LEN; i++) {
        state.trail.push({ x: state.disc.x, y: state.disc.y });
    }
}

export function createMatchState(arenaId = 0, mode = 'nvs', seed = 20261128) {
    const rng = createRng(seed);
    const state = {
        arenaId,
        mode,
        scoreCyan: 0,
        scoreAmber: 0,
        wellX: 0.0,
        wellY: 0.0,
        showVision: true,
        goalFlash: 0.0,
        lastScorer: 0,
        lastTouchTeam: -1,
        tick: 0,
        rng,
        disc: { x: 0, y: 0, vx: 0, vy: 5.5, spin: 0.8 },
        trail: [],
        drones: makeInitialDrones(),
        matchStats: {
            cyanShots: 0,
            amberShots: 0,
            cyanZoneTicks: 0,
            amberZoneTicks: 0,
            cyanTouches: 0,
            amberTouches: 0,
        },
    };
    resetFaceoff(state, 1);
    return state;
}

function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
}

function resolveCircleObstacle(ent, r, ox, oy, orad, bounce, isDisc = false) {
    const dx = ent.x - ox;
    const dy = ent.y - oy;
    const d2 = dx * dx + dy * dy;
    const minD = r + orad;
    if (d2 >= minD * minD || d2 < 1e-9) return false;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    ent.x = ox + nx * minD;
    ent.y = oy + ny * minD;
    const vn = ent.vx * nx + ent.vy * ny;
    if (vn < 0) {
        ent.vx -= (1 + bounce) * vn * nx;
        ent.vy -= (1 + bounce) * vn * ny;
        if (isDisc) {
            const tx = -ny, ty = nx;
            const vt = ent.vx * tx + ent.vy * ty;
            ent.spin = clamp(ent.spin * 0.65 - vt * 0.06, -4.5, 4.5);
        }
    }
    return true;
}

function constrainStadium(ent, r, bounce, isDisc = false) {
    // Goal pocket test when disc crosses +/- ARENA_W within |y| < GOAL_HALF_H - r*0.35
    if (isDisc && Math.abs(ent.y) < GOAL_HALF_H - 0.15) {
        if (ent.x > ARENA_W + r * 0.55) return 1;  // Cyan scores (+x goal)
        if (ent.x < -ARENA_W - r * 0.55) return -1; // Amber scores (-x goal)
    }

    const limX = ARENA_W - r;
    const limY = ARENA_H - r;
    const cLimX = ARENA_W - CORNER_R;
    const cLimY = ARENA_H - CORNER_R;

    // Rounded corners first
    if (Math.abs(ent.x) > cLimX && Math.abs(ent.y) > cLimY) {
        const cx = Math.sign(ent.x) * cLimX;
        const cy = Math.sign(ent.y) * cLimY;
        const dx = ent.x - cx;
        const dy = ent.y - cy;
        const d = Math.hypot(dx, dy);
        const maxR = CORNER_R - r;
        if (d > maxR && d > 1e-6) {
            const nx = dx / d, ny = dy / d;
            ent.x = cx + nx * maxR;
            ent.y = cy + ny * maxR;
            const vn = ent.vx * nx + ent.vy * ny;
            if (vn > 0) {
                ent.vx -= (1 + bounce) * vn * nx;
                ent.vy -= (1 + bounce) * vn * ny;
                if (isDisc) {
                    const vt = ent.vx * (-ny) + ent.vy * nx;
                    ent.spin = clamp(ent.spin * 0.72 + vt * 0.05, -4.5, 4.5);
                }
            }
        }
        return 0;
    }

    if (ent.y > limY) {
        ent.y = limY;
        if (ent.vy > 0) {
            ent.vy = -ent.vy * bounce;
            if (isDisc) ent.spin = clamp(ent.spin * 0.75 - ent.vx * 0.04, -4.5, 4.5);
        }
    } else if (ent.y < -limY) {
        ent.y = -limY;
        if (ent.vy < 0) {
            ent.vy = -ent.vy * bounce;
            if (isDisc) ent.spin = clamp(ent.spin * 0.75 + ent.vx * 0.04, -4.5, 4.5);
        }
    }

    const inGoalMouth = isDisc && Math.abs(ent.y) < GOAL_HALF_H - 0.15;
    if (!inGoalMouth) {
        if (ent.x > limX) {
            ent.x = limX;
            if (ent.vx > 0) {
                ent.vx = -ent.vx * bounce;
                if (isDisc) ent.spin = clamp(ent.spin * 0.75 + ent.vy * 0.04, -4.5, 4.5);
            }
        } else if (ent.x < -limX) {
            ent.x = -limX;
            if (ent.vx < 0) {
                ent.vx = -ent.vx * bounce;
                if (isDisc) ent.spin = clamp(ent.spin * 0.75 - ent.vy * 0.04, -4.5, 4.5);
            }
        }
    }
    return 0;
}

export function stepDiscSubstep(disc, arenaId, wellX, wellY, dt) {
    // Magnus curl force perpendicular to velocity
    let ax = -disc.vy * disc.spin * 0.42;
    let ay =  disc.vx * disc.spin * 0.42;

    if (arenaId === 2) {
        const dx = wellX - disc.x;
        const dy = wellY - disc.y;
        const d2 = dx * dx + dy * dy + 1.8;
        const inv = 1.0 / d2;
        // Magnetic central pull + counter-clockwise swirl
        ax += dx * 26.0 * inv - dy * 14.0 * inv;
        ay += dy * 26.0 * inv + dx * 14.0 * inv;
    }

    disc.vx += ax * dt;
    disc.vy += ay * dt;
    const damp = Math.exp(-0.18 * dt);
    disc.vx *= damp;
    disc.vy *= damp;
    disc.spin *= Math.exp(-0.35 * dt);

    const spd = Math.hypot(disc.vx, disc.vy);
    if (spd > 24.0) {
        const s = 24.0 / spd;
        disc.vx *= s;
        disc.vy *= s;
    }

    disc.x += disc.vx * dt;
    disc.y += disc.vy * dt;

    const obs = getArenaObstacles(arenaId);
    for (let i = 0; i < obs.length; i++) {
        resolveCircleObstacle(disc, DISC_R, obs[i].x, obs[i].y, obs[i].r, 0.94, true);
    }
    return constrainStadium(disc, DISC_R, 0.92, true);
}

export function stepMatch(state, cyanActions, amberActions, dt = 1 / 60) {
    const obs = getArenaObstacles(state.arenaId);
    const allActions = [cyanActions[0], cyanActions[1], cyanActions[2], amberActions[0], amberActions[1], amberActions[2]];

    for (let i = 0; i < 6; i++) {
        const d = state.drones[i];
        const act = allActions[i] || { vxDes: 0, vyDes: 0, aimX: d.team === 0 ? 1 : -1, aimY: 0, boost: 0, spin: 0, kick: 1 };
        const boostFlag = act.boost > 0.2 && d.energy > 0.08 ? 1.0 : 0.0;
        if (boostFlag > 0) {
            d.energy = Math.max(0, d.energy - 0.55 * dt);
        } else {
            d.energy = Math.min(1, d.energy + 0.34 * dt);
        }

        const maxSpd = boostFlag > 0 ? 13.8 : 9.4;
        const tx = clamp(act.vxDes, -1, 1) * maxSpd;
        const ty = clamp(act.vyDes, -1, 1) * maxSpd;
        const accel = boostFlag > 0 ? 28.0 : 19.0;
        const dvx = tx - d.vx;
        const dvy = ty - d.vy;
        const mag = Math.hypot(dvx, dvy);
        const stepA = Math.min(mag, accel * dt);
        if (mag > 1e-5) {
            d.axVis = dvx / mag;
            d.ayVis = dvy / mag;
            d.vx += d.axVis * stepA;
            d.vy += d.ayVis * stepA;
        } else {
            d.axVis = 0;
            d.ayVis = 0;
        }

        const al = Math.hypot(act.aimX, act.aimY);
        if (al > 1e-4) {
            d.aimX = act.aimX / al;
            d.aimY = act.aimY / al;
        }
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.kickCd = Math.max(0, d.kickCd - dt);
        for (let k = 0; k < obs.length; k++) {
            resolveCircleObstacle(d, DRONE_R, obs[k].x, obs[k].y, obs[k].r, 0.45, false);
        }
        constrainStadium(d, DRONE_R, 0.45, false);
    }

    // Drone-drone collisions
    for (let i = 0; i < 6; i++) {
        for (let j = i + 1; j < 6; j++) {
            const a = state.drones[i], b = state.drones[j];
            const dx = b.x - a.x, dy = b.y - a.y;
            const d2 = dx * dx + dy * dy;
            const minD = DRONE_R * 2;
            if (d2 < minD * minD && d2 > 1e-8) {
                const dist = Math.sqrt(d2);
                const nx = dx / dist, ny = dy / dist;
                const pen = (minD - dist) * 0.5;
                a.x -= nx * pen; a.y -= ny * pen;
                b.x += nx * pen; b.y += ny * pen;
                const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
                const vn = rvx * nx + rvy * ny;
                if (vn < 0) {
                    const imp = -0.68 * vn;
                    a.vx -= imp * nx; a.vy -= imp * ny;
                    b.vx += imp * nx; b.vy += imp * ny;
                }
            }
        }
    }

    // Magnetic strikes & physical disc-drone contact
    for (let i = 0; i < 6; i++) {
        const d = state.drones[i];
        const act = allActions[i] || { aimX: d.aimX, aimY: d.aimY, spin: 0, kick: 1 };
        const dx = state.disc.x - d.x;
        const dy = state.disc.y - d.y;
        const dist = Math.hypot(dx, dy);
        const wantKick = act.kick === undefined || act.kick > 0.1;
        if (wantKick && dist < STRIKE_R && d.kickCd <= 0.0) {
            const al = Math.hypot(act.aimX, act.aimY) || 1;
            const ax = act.aimX / al;
            const ay = act.aimY / al;
            const pwr = 17.8 + d.energy * 3.6;
            state.disc.vx = ax * pwr + d.vx * 0.22;
            state.disc.vy = ay * pwr + d.vy * 0.22;
            state.disc.spin = clamp((act.spin ?? 0) * 3.8, -4.2, 4.2);
            d.kickCd = 0.34;
            d.energy = Math.max(0.05, d.energy - 0.12);
            state.lastTouchTeam = d.team;
            if (d.team === 0) {
                state.matchStats.cyanTouches++;
                if (ax > 0.35 && state.disc.x > -4.0) state.matchStats.cyanShots++;
            } else {
                state.matchStats.amberTouches++;
                if (ax < -0.35 && state.disc.x < 4.0) state.matchStats.amberShots++;
            }
        } else {
            resolveCircleObstacle(state.disc, DISC_R, d.x, d.y, DRONE_R, 0.85, true);
        }
    }

    // Disc substeps
    const subDt = dt * 0.5;
    let scored = stepDiscSubstep(state.disc, state.arenaId, state.wellX, state.wellY, subDt);
    if (scored === 0) scored = stepDiscSubstep(state.disc, state.arenaId, state.wellX, state.wellY, subDt);

    state.tick++;
    if (state.disc.x > 0) state.matchStats.cyanZoneTicks++;
    else state.matchStats.amberZoneTicks++;

    state.trail.pop();
    state.trail.unshift({ x: state.disc.x, y: state.disc.y });
    state.goalFlash = Math.max(0, state.goalFlash - dt * 1.4);

    if (scored !== 0) {
        if (scored === 1) state.scoreCyan++;
        else state.scoreAmber++;
        state.goalFlash = 1.0;
        state.lastScorer = scored;
        resetFaceoff(state, -scored);
    }
    return scored;
}

export function computeScriptedTeamActions(state, team) {
    // Baseline scripted bot: naive direct current-disc chase + straight goal center shot
    const base = team * 3;
    const dir = team === 0 ? 1 : -1;
    const myGoalX = team === 0 ? -13.6 : 13.6;
    const enemyGoalX = team === 0 ? ARENA_W : -ARENA_W;
    const ds = [state.drones[base], state.drones[base + 1], state.drones[base + 2]];
    let bestIdx = 0, bestD = 1e9;
    for (let i = 0; i < 3; i++) {
        const dist = Math.hypot(ds[i].x - state.disc.x, ds[i].y - state.disc.y);
        if (dist < bestD) { bestD = dist; bestIdx = i; }
    }
    const actions = [];
    for (let i = 0; i < 3; i++) {
        const d = ds[i];
        let tx, ty;
        if (i === bestIdx) {
            tx = state.disc.x - dir * 0.35;
            ty = state.disc.y;
        } else if (i === 0) {
            tx = myGoalX;
            ty = clamp(state.disc.y * 0.55, -GOAL_HALF_H + 0.4, GOAL_HALF_H - 0.4);
        } else {
            tx = clamp(state.disc.x - dir * 4.5, -12, 12);
            ty = clamp(-state.disc.y * 0.65, -7, 7);
        }
        const dx = tx - d.x, dy = ty - d.y;
        const dl = Math.hypot(dx, dy) || 1;
        const spd = clamp(dl * 0.55, 0.25, 1.0);
        const sx = enemyGoalX - d.x, sy = -d.y;
        const sl = Math.hypot(sx, sy) || 1;
        actions.push({
            vxDes: (dx / dl) * spd,
            vyDes: (dy / dl) * spd,
            aimX: sx / sl,
            aimY: sy / sl,
            boost: (i === bestIdx && dl > 4.0) ? 1.0 : 0.0,
            spin: 0.0,
            kick: 1.0,
        });
    }
    return actions;
}

