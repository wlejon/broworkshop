// formations.js — Unit role/maneuver constants, geometric formation anchors &
// slot geometry, neural directive application, and zero-GC Worker snapshots.

import {
    HALF_W,
    HALF_H,
    BRIDGES,
    SITES,
    FRONTS,
    terrainHeight,
    riverDistance,
    clamp,
} from '/app/topology.js';

export const ROLE = {
    TANK: 0,
    SKIMMER: 1,
    ARTILLERY: 2,
    CONVOY: 3,
    HARVESTER: 4,
    ENGINEER: 5,
    RAIDER: 6,
    MORTAR: 7,
};

export const MANEUVER = {
    HOLD_CROSSING: 0,
    RIDGE_LURE: 1,
    PINCER_LEFT: 2,
    PINCER_RIGHT: 3,
    ESCORT_ARTERY: 4,
    COUNTER_BATTERY: 5,
    HIGHWAY_SPRINT: 6,
    BASIN_SCREEN: 7,
};

export const CARGO = { EMPTY: 0, IRON: 1, FUEL: 2, SHELLS: 3 };
export const MAX_UNITS = 1920;
export const MAX_PROJ = 320;
export const MAX_WRECKS = 140;
export const NUM_FORMATIONS = 26; // 14 tank + 6 skimmer + 6 artillery

// Compute geometric formation anchor & slot offset for each of the 8 L3 maneuvers
export function computeFormationAnchor(w, fm) {
    const fr = FRONTS[fm.targetFrontId];
    const br = BRIDGES[fr.bridgeId];
    const ridge = SITES[fr.ridgeId];
    const depot = SITES[fr.depotId];
    const mine = SITES[fr.mineId];
    const inwardX = br.x < 0 ? 8.2 : -8.2;
    // Spread multiple formations assigned to the same front cleanly along the flank tangent
    const echelonZ = ((fm.id % 4) - 1.5) * 4.8;
    const echelonX = ((fm.id % 3) - 1) * 2.4;

    switch (fm.maneuver) {
        case MANEUVER.RIDGE_LURE:
            fm.ax = ridge.x + echelonX * 0.6; fm.az = ridge.z + echelonZ;
            fm.facing = Math.atan2(br.x - ridge.x, br.z - ridge.z);
            break;
        case MANEUVER.PINCER_LEFT:
            fm.ax = br.x + inwardX + echelonX * 0.5; fm.az = br.z - 11.5 + echelonZ * 0.5;
            fm.facing = Math.atan2(-inwardX, 6.0);
            break;
        case MANEUVER.PINCER_RIGHT:
            fm.ax = br.x + inwardX + echelonX * 0.5; fm.az = br.z + 11.5 + echelonZ * 0.5;
            fm.facing = Math.atan2(-inwardX, -6.0);
            break;
        case MANEUVER.ESCORT_ARTERY:
            fm.ax = (depot.x + mine.x) * 0.5 + echelonX; fm.az = (depot.z + mine.z) * 0.5 + echelonZ;
            fm.facing = Math.atan2(mine.x - depot.x, mine.z - depot.z);
            break;
        case MANEUVER.COUNTER_BATTERY:
            fm.ax = ridge.x + (ridge.x < 0 ? 4.0 : -4.0); fm.az = ridge.z + echelonZ;
            fm.facing = Math.atan2(br.x - ridge.x, br.z - ridge.z);
            break;
        case MANEUVER.HIGHWAY_SPRINT:
            fm.ax = depot.x + echelonX; fm.az = depot.z + 6.5 + echelonZ * 0.6;
            fm.facing = Math.atan2(depot.x - fm.cx, depot.z - fm.cz);
            break;
        case MANEUVER.BASIN_SCREEN:
            fm.ax = mine.x + (mine.x < 0 ? 8.5 : -8.5); fm.az = mine.z + echelonZ * 0.7;
            fm.facing = Math.atan2(mine.x < 0 ? -1 : 1, 0);
            break;
        case MANEUVER.HOLD_CROSSING:
        default:
            fm.ax = br.x + inwardX * 0.92; fm.az = br.z + echelonZ * 0.6;
            fm.facing = Math.atan2(-inwardX, 0);
            break;
    }
}

export function computeSlotOffset(fm, slotIdx, out) {
    const n = Math.max(1, fm.maxSize);
    const u = (slotIdx / Math.max(1, n - 1)) * 2 - 1;
    const f = fm.facing;
    const fx = Math.sin(f), fz = Math.cos(f);
    const rx = fz, rz = -fx;

    let lat = 0, fwd = 0;
    if (fm.maneuver === MANEUVER.RIDGE_LURE || fm.maneuver === MANEUVER.COUNTER_BATTERY) {
        lat = u * 8.4;
        fwd = -(1 - u * u) * 3.0 + (slotIdx & 1) * 1.6;
    } else if (fm.maneuver === MANEUVER.HIGHWAY_SPRINT) {
        lat = (slotIdx & 1 ? 1.5 : -1.5);
        fwd = -(slotIdx >> 1) * 2.4;
    } else if (fm.maneuver === MANEUVER.PINCER_LEFT || fm.maneuver === MANEUVER.PINCER_RIGHT) {
        lat = u * 7.2;
        fwd = -Math.abs(u) * 4.8;
    } else if (fm.maneuver === MANEUVER.ESCORT_ARTERY || fm.maneuver === MANEUVER.BASIN_SCREEN) {
        lat = (slotIdx & 1 ? 4.4 : -4.4) + (u * 1.8);
        fwd = u * 8.2;
    } else {
        const row = slotIdx >> 3;
        const col = (slotIdx & 7) - 3.5;
        lat = col * 1.95;
        fwd = -row * 2.25;
    }
    let sx = clamp(fm.ax + rx * lat + fx * fwd, -HALF_W + 4, HALF_W - 4);
    let sz = clamp(fm.az + rz * lat + fz * fwd, -HALF_H + 4, HALF_H - 4);
    // Keep formation slots cleanly on dry land outside river gorges and foundry pads!
    if (riverDistance(sx, sz) < 6.0) {
        sx += sx < 0 ? 4.2 : -4.2;
    }
    for (let s = 0; s < 2; s++) {
        const dx = sx - SITES[s].x, dz = sz - SITES[s].z;
        const d = Math.hypot(dx, dz);
        if (d < 6.2) {
            const inv = 6.2 / Math.max(0.1, d);
            sx = SITES[s].x + dx * inv;
            sz = SITES[s].z + dz * inv;
        }
    }
    out[0] = sx;
    out[1] = sz;
}

// Apply asynchronous L2 + L3 neural directives from officer_worker.js
export function applyNeuralDirectives(w, msg) {
    if (msg.l2Plan) {
        w.l2Plan = msg.l2Plan;
        for (let b = 0; b < w.bridges.length; b++) {
            w.bridges[b].risk = msg.l2Plan.bridgeRisks[b] || 0;
        }
        w.routeDirty = true;
    }
    if (msg.companyOrders) {
        const ord = msg.companyOrders;
        for (let f = 0; f < NUM_FORMATIONS && f < ord.length; f++) {
            const fm = w.formations[f];
            fm.targetFrontId = clamp(ord[f].frontId | 0, 0, FRONTS.length - 1);
            fm.maneuver = clamp(ord[f].maneuver | 0, 0, 7);
            fm.lastManeuver = fm.maneuver;
            if (ord[f].features) fm.lastFeatures = ord[f].features;
        }
    }
}

// Pack compact zero-GC snapshot for the background 3-level GPU neural Worker!
export function buildWorkerSnapshot(w) {
    const FW = 48, FH = 32, FC = FW * FH;
    const field = new Float32Array(16 * FC);
    const u = w.u;

    // Planes 0..9: dynamic unit densities & velocities across all 1,600+ entities
    for (let i = 0; i < MAX_UNITS; i++) {
        if (!u.alive[i]) continue;
        const gx = clamp(Math.floor(((u.x[i] + HALF_W) / (HALF_W * 2)) * FW), 0, FW - 1);
        const gz = clamp(Math.floor(((u.z[i] + HALF_H) / (HALF_H * 2)) * FH), 0, FH - 1);
        const c = gz * FW + gx;
        const r = u.role[i];
        if (u.team[i] === 0) {
            if (r === ROLE.TANK) field[0 * FC + c] += 0.14;
            else if (r === ROLE.SKIMMER) field[1 * FC + c] += 0.14;
            else if (r === ROLE.ARTILLERY) field[2 * FC + c] += 0.18;
            else field[3 * FC + c] += 0.12; // logistics/harvesters/engineers
            field[4 * FC + c] += u.vx[i] * 0.02;
            field[5 * FC + c] += u.vz[i] * 0.02;
        } else {
            if (r === ROLE.MORTAR || u.subKind[i] === 2) field[7 * FC + c] += 0.25;
            else field[6 * FC + c] += 0.12;
            field[8 * FC + c] += u.vx[i] * 0.02;
            field[9 * FC + c] += u.vz[i] * 0.02;
        }
    }
    // Clamp density planes & populate static/bridge/casualty/wreck planes (10..15)
    for (let c = 0; c < FC; c++) {
        const gx = c % FW, gz = (c / FW) | 0;
        const wx = -HALF_W + ((gx + 0.5) / FW) * (HALF_W * 2);
        const wz = -HALF_H + ((gz + 0.5) / FH) * (HALF_H * 2);
        const h = terrainHeight(wx, wz);
        field[10 * FC + c] = clamp(h * 0.25, -0.5, 1.0);
        field[11 * FC + c] = h > 1.8 && riverDistance(wx, wz) < 16 ? 1.0 : 0.0; // high-ground ridge mask
        field[14 * FC + c] = w.casualtyHeat[c];
    }
    for (let b = 0; b < w.bridges.length; b++) {
        const br = w.bridges[b];
        const gx = clamp(Math.floor(((br.x + HALF_W) / (HALF_W * 2)) * FW), 0, FW - 1);
        const gz = clamp(Math.floor(((br.z + HALF_H) / (HALF_H * 2)) * FH), 0, FH - 1);
        const c = gz * FW + gx;
        field[12 * FC + c] = 1.0;
        field[13 * FC + c] = (100 - br.hp) * 0.01;
    }
    for (let k = 0; k < MAX_WRECKS; k++) {
        if (!w.wrecks.active[k]) continue;
        const gx = clamp(Math.floor(((w.wrecks.x[k] + HALF_W) / (HALF_W * 2)) * FW), 0, FW - 1);
        const gz = clamp(Math.floor(((w.wrecks.z[k] + HALF_H) / (HALF_H * 2)) * FH), 0, FH - 1);
        field[15 * FC + gz * FW + gx] += 0.25;
    }

    const formations = w.formations.map((fm) => {
        const snap = {
            id: fm.id, role: fm.role, frontId: fm.frontId, targetFrontId: fm.targetFrontId,
            maneuver: fm.maneuver, cx: fm.cx, cz: fm.cz, aliveCount: fm.aliveCount,
            maxSize: fm.maxSize, avgHp: fm.avgHp, avgAmmo: fm.avgAmmo,
            dmgDealt: fm.dmgDealt, dmgTaken: fm.dmgTaken, convoyLostNear: fm.convoyLostNear,
            lastFeatures: fm.lastFeatures, lastManeuver: fm.lastManeuver,
        };
        // Reset rolling Critic window after snapshot capture
        fm.dmgDealt = 0; fm.dmgTaken = 0; fm.convoyLostNear = 0;
        return snap;
    });

    return {
        time: w.time,
        field,
        bridges: w.bridges.map((b) => b.hp * 0.01),
        foundries: [
            { iron: w.sites[0].iron / 500, fuel: w.sites[0].fuel / 500, shells: w.sites[0].shells / 500 },
            { iron: w.sites[1].iron / 500, fuel: w.sites[1].fuel / 500, shells: w.sites[1].shells / 500 },
        ],
        siteThreats: w.sites.map((s) => s.threat),
        formations,
    };
}
