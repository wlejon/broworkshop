// world.js — Continental ~1,600-unit SoA physics, closed physical resource
// economy (harvesters -> convoys -> foundries -> replacements/shells),
// 26 geometric Blue combat formations, 64 engineers, 5 destructible bridges,
// and continuous multi-axis Red Coalition feint/siege/wolfpack operations.

import {
    HALF_W,
    HALF_H,
    BRIDGES,
    SITES,
    FRONTS,
    ENEMY_PASSES,
    BRIDGE_MIN_PASSABLE,
    terrainHeight,
    surfaceHeight,
    riverDistance,
    nearBridge,
    computeAllPairsNextHop,
    edgeBridge,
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

// Spatial hash grid for O(1) neighbor & combat lookups across 1,600+ units
const GRID_W = 50, GRID_H = 36;
const CELL_W = (HALF_W * 2) / GRID_W;
const CELL_H = (HALF_H * 2) / GRID_H;

function makeRng(seed) {
    let s = (seed >>> 0) || 1337;
    return () => {
        s = (Math.imul(1664525, s) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

export function createWorld(seed = 2026) {
    const rng = makeRng(seed);

    // Structure-of-Arrays unit storage (zero GC per frame)
    const u = {
        alive: new Uint8Array(MAX_UNITS),
        team: new Uint8Array(MAX_UNITS),      // 0 = Blue, 1 = Red
        role: new Uint8Array(MAX_UNITS),      // ROLE.*
        formId: new Int16Array(MAX_UNITS),    // 0..25 for Blue combat, -1 otherwise
        slotIdx: new Uint8Array(MAX_UNITS),   // slot index inside formation
        x: new Float32Array(MAX_UNITS),
        z: new Float32Array(MAX_UNITS),
        vx: new Float32Array(MAX_UNITS),
        vz: new Float32Array(MAX_UNITS),
        yaw: new Float32Array(MAX_UNITS),
        hp: new Float32Array(MAX_UNITS),
        maxHp: new Float32Array(MAX_UNITS),
        ammo: new Float32Array(MAX_UNITS),
        cd: new Float32Array(MAX_UNITS),      // fire cooldown
        tx: new Float32Array(MAX_UNITS),      // target x
        tz: new Float32Array(MAX_UNITS),      // target z
        cargoType: new Uint8Array(MAX_UNITS), // CARGO.*
        cargoAmt: new Float32Array(MAX_UNITS),
        siteA: new Int8Array(MAX_UNITS),      // current / origin site
        siteB: new Int8Array(MAX_UNITS),      // final destination site
        nextSite: new Int8Array(MAX_UNITS),   // immediate road waypoint site
        subKind: new Uint8Array(MAX_UNITS),   // Red: 0=assault, 1=feint, 2=sapper, 3=wolfpack
        frontId: new Int8Array(MAX_UNITS),
        flash: new Float32Array(MAX_UNITS),   // damage flash timer
    };

    const proj = {
        active: new Uint8Array(MAX_PROJ),
        team: new Uint8Array(MAX_PROJ),
        kind: new Uint8Array(MAX_PROJ), // 0=bolt, 1=artillery, 2=mortar
        x0: new Float32Array(MAX_PROJ), y0: new Float32Array(MAX_PROJ), z0: new Float32Array(MAX_PROJ),
        x1: new Float32Array(MAX_PROJ), y1: new Float32Array(MAX_PROJ), z1: new Float32Array(MAX_PROJ),
        t: new Float32Array(MAX_PROJ), dur: new Float32Array(MAX_PROJ),
        dmg: new Float32Array(MAX_PROJ), splash: new Float32Array(MAX_PROJ),
    };

    const wrecks = {
        active: new Uint8Array(MAX_WRECKS),
        x: new Float32Array(MAX_WRECKS),
        z: new Float32Array(MAX_WRECKS),
        yaw: new Float32Array(MAX_WRECKS),
        ttl: new Float32Array(MAX_WRECKS),
        steel: new Float32Array(MAX_WRECKS),
    };

    // 26 Blue tactical formations (14 Tank Companies, 6 Recon Squadrons, 6 Artillery Batteries)
    const formations = [];
    for (let i = 0; i < NUM_FORMATIONS; i++) {
        const role = i < 14 ? ROLE.TANK : (i < 20 ? ROLE.SKIMMER : ROLE.ARTILLERY);
        const frontId = i % FRONTS.length;
        const fr = FRONTS[frontId];
        formations.push({
            id: i,
            role,
            frontId,
            targetFrontId: frontId,
            maneuver: role === ROLE.ARTILLERY ? MANEUVER.COUNTER_BATTERY : MANEUVER.HOLD_CROSSING,
            cx: fr.x * 0.55,
            cz: fr.z * 0.55,
            ax: fr.x * 0.55,
            az: fr.z * 0.55,
            facing: Math.atan2(fr.x, fr.z),
            aliveCount: 0,
            maxSize: role === ROLE.TANK ? 19 : (role === ROLE.SKIMMER ? 24 : 16),
            avgHp: 1.0,
            avgAmmo: 0.9,
            // Rolling 2.5s engagement telemetry for Autonomous L3 Critic
            dmgDealt: 0,
            dmgTaken: 0,
            convoyLostNear: 0,
            lastFeatures: null,
            lastManeuver: 0,
        });
    }

    const bridges = BRIDGES.map((b) => ({
        id: b.id, x: b.x, z: b.z, deckY: b.deckY, front: b.front,
        hp: 100, risk: 0, underRepair: 0,
    }));

    const sites = SITES.map((s) => ({
        ...s,
        iron: s.kind === 'foundry' ? 320 : (s.kind === 'iron_mine' ? 240 : 40),
        fuel: s.kind === 'foundry' ? 300 : (s.kind === 'fuel_refinery' ? 240 : 40),
        shells: s.kind === 'foundry' ? 400 : (s.kind === 'depot' ? 220 : 80),
        threat: 0,
        evac: 0,
    }));

    const w = {
        time: 0,
        tick: 0,
        rng,
        u,
        proj,
        wrecks,
        formations,
        bridges,
        sites,
        nextHop: computeAllPairsNextHop(bridges.map((b) => b.hp), bridges.map((b) => b.risk)),
        routeDirty: false,
        projCursor: 0,
        wreckCursor: 0,
        // Spatial hash buckets (linked lists via Int16Array — zero GC!)
        cellHead: new Int16Array(GRID_W * GRID_H),
        unitNext: new Int16Array(MAX_UNITS),
        // FX burst queue consumed by scene3d.js
        fxEvents: [],
        // Recent casualty heat grid (48x32) for L1 Spatial Cortex
        casualtyHeat: new Float32Array(48 * 32),
        // Institutional plan updated asynchronously by L2 in Worker
        l2Plan: {
            frontQuotas: [1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6],
            bridgeRepairPrio: [0.2, 0.2, 0.2, 0.2, 0.2],
            bridgeRisks: [0, 0, 0, 0, 0],
            buildMix: [0.46, 0.22, 0.16, 0.16], // tank, skimmer, artillery, engineer/convoy
        },
        // Adversary continuous multi-axis campaign state
        redOps: {
            clock: 0,
            opCount: 0,
            pendingMain: null, // delayed main blow after a deceptive feint!
        },
        stats: {
            activeUnits: 0,
            blueUnits: 0,
            redUnits: 0,
            ironDelivered: 0,
            fuelDelivered: 0,
            shellsDelivered: 0,
            vehiclesForged: 0,
            bridgesRepaired: 0,
            convoysLost: 0,
            wrecksSalvaged: 0,
            blueKills: 0,
            redKills: 0,
        },
        // Encounter log for Autonomous L3 Critic online training
        criticBatch: [],
    };

    seedInitialContinent(w);
    return w;
}

function allocUnit(w) {
    const al = w.u.alive;
    for (let i = 0; i < MAX_UNITS; i++) {
        if (!al[i]) return i;
    }
    return -1;
}

export function spawnUnit(w, team, role, x, z, opts = {}) {
    const id = allocUnit(w);
    if (id < 0) return -1;
    const u = w.u;
    const hpMap = [135, 78, 88, 120, 105, 95, 76, 130];
    u.alive[id] = 1;
    u.team[id] = team;
    u.role[id] = role;
    u.formId[id] = opts.formId ?? -1;
    u.slotIdx[id] = opts.slotIdx ?? 0;
    u.x[id] = clamp(x, -HALF_W + 2, HALF_W - 2);
    u.z[id] = clamp(z, -HALF_H + 2, HALF_H - 2);
    u.vx[id] = 0;
    u.vz[id] = 0;
    u.yaw[id] = opts.yaw ?? 0;
    u.maxHp[id] = hpMap[role] || 70;
    u.hp[id] = u.maxHp[id];
    u.ammo[id] = 1.0;
    u.cd[id] = w.rng() * 0.6;
    u.tx[id] = opts.tx ?? x;
    u.tz[id] = opts.tz ?? z;
    u.cargoType[id] = opts.cargoType ?? CARGO.EMPTY;
    u.cargoAmt[id] = opts.cargoAmt ?? 0;
    u.siteA[id] = opts.siteA ?? 0;
    u.siteB[id] = opts.siteB ?? 0;
    u.nextSite[id] = opts.nextSite ?? (opts.siteB ?? 0);
    u.subKind[id] = opts.subKind ?? 0;
    u.frontId[id] = opts.frontId ?? 0;
    u.flash[id] = 0;
    return id;
}

function seedInitialContinent(w) {
    const rng = w.rng;
    // 1. 160 Physical Harvesters across the 4 Resource Basins (sites 2..5)
    for (let s = 2; s <= 5; s++) {
        const st = SITES[s];
        for (let k = 0; k < 44; k++) {
            const ang = (k / 44) * Math.PI * 2 + rng() * 0.2;
            const rad = 4.6 + (k % 3) * 1.9;
            spawnUnit(w, 0, ROLE.HARVESTER, st.x + Math.cos(ang) * rad, st.z + Math.sin(ang) * rad, {
                siteA: s, siteB: s, frontId: st.front,
                cargoType: st.kind === 'iron_mine' ? CARGO.IRON : CARGO.FUEL,
            });
        }
    }

    // 2. 220 Physical 6x6 Cargo Convoys already streaming along the 28-segment road network!
    for (let k = 0; k < 220; k++) {
        const mode = k % 3;
        let src, dst, cargo;
        if (mode === 0) {
            src = (k & 1) ? 2 : 4; dst = (k & 1) ? 0 : 1; cargo = CARGO.IRON;
        } else if (mode === 1) {
            src = (k & 1) ? 3 : 5; dst = (k & 1) ? 0 : 1; cargo = CARGO.FUEL;
        } else {
            src = (k & 1) ? 0 : 1; dst = 6 + (k % 4); cargo = CARGO.SHELLS;
        }
        const sa = SITES[src];
        const nh = w.nextHop[src * SITES.length + dst];
        const nextSt = SITES[nh >= 0 ? nh : dst];
        const frac = 0.1 + rng() * 0.35;
        let x = sa.x + (nextSt.x - sa.x) * frac;
        let z = sa.z + (nextSt.z - sa.z) * frac;
        if (riverDistance(x, z) < 6.0) { x = sa.x + (rng() - 0.5) * 4; z = sa.z + (rng() - 0.5) * 4; }
        spawnUnit(w, 0, ROLE.CONVOY, x, z, {
            siteA: src, siteB: dst, nextSite: nh >= 0 ? nh : dst,
            cargoType: cargo, cargoAmt: 16,
        });
    }

    // 3. 72 Combat Engineer Crane Rigs staged near bridges & foundries
    for (let k = 0; k < 72; k++) {
        const bId = k % BRIDGES.length;
        const br = BRIDGES[bId];
        const side = br.x < 0 ? 7.8 : -7.8;
        spawnUnit(w, 0, ROLE.ENGINEER, br.x + side + (rng() - 0.5) * 4, br.z + (rng() - 0.5) * 6, {
            siteA: bId, frontId: br.front,
        });
    }

    // 4. 26 Blue Combat Formations (~560 armored tanks, recon skimmers, and SPG howitzers!)
    for (let f = 0; f < NUM_FORMATIONS; f++) {
        const fm = w.formations[f];
        fm.maxSize = fm.role === ROLE.TANK ? 22 : (fm.role === ROLE.SKIMMER ? 26 : 16);
        const n = fm.maxSize;
        for (let k = 0; k < n; k++) {
            const ang = (k / n) * Math.PI * 2;
            const rad = 2.6 + (k % 4) * 1.4;
            let sx = fm.cx + Math.cos(ang) * rad;
            let sz = fm.cz + Math.sin(ang) * rad;
            if (riverDistance(sx, sz) < 6.2) sx += sx < 0 ? 6.5 : -6.5;
            spawnUnit(w, 0, fm.role, sx, sz, {
                formId: f, slotIdx: k, frontId: fm.frontId, yaw: fm.facing,
            });
        }
    }

    // 5. Seed initial live Red Coalition pressure across 4 fronts (~480 adversaries!)
    spawnRedOperation(w, 0, 'feint_and_siege');
    spawnRedOperation(w, 1, 'wolfpack_raid');
    spawnRedOperation(w, 2, 'heavy_siege');
    spawnRedOperation(w, 4, 'heavy_siege');
    recountAndHash(w);
}

// Spawn coordinated multi-unit Red Coalition operational packages
export function spawnRedOperation(w, passIdx, kind) {
    const ep = ENEMY_PASSES[passIdx % ENEMY_PASSES.length];
    const rng = w.rng;
    const targetBr = BRIDGES[ep.targetBridge];
    const targetSt = SITES[ep.targetSite];

    if (kind === 'feint_and_siege') {
        for (let k = 0; k < 68; k++) {
            spawnUnit(w, 1, ROLE.RAIDER, ep.x + (rng() - 0.5) * 12, ep.z + (rng() - 0.5) * 12, {
                subKind: 1, frontId: ep.front, tx: targetBr.x, tz: targetBr.z,
            });
        }
        const mainPass = (passIdx + 2) % ENEMY_PASSES.length;
        w.redOps.pendingMain = { triggerAt: w.time + 3.5, passIdx: mainPass };
    } else if (kind === 'heavy_siege') {
        for (let k = 0; k < 105; k++) {
            spawnUnit(w, 1, ROLE.RAIDER, ep.x + (rng() - 0.5) * 14, ep.z + (rng() - 0.5) * 14, {
                subKind: k < 32 ? 2 : 0, frontId: ep.front, tx: targetBr.x, tz: targetBr.z,
            });
        }
        for (let k = 0; k < 22; k++) {
            const standOff = ep.x > 0 ? 12.5 : -12.5;
            spawnUnit(w, 1, ROLE.MORTAR, ep.x + (rng() - 0.5) * 12, ep.z + (rng() - 0.5) * 12, {
                subKind: 0, frontId: ep.front,
                tx: targetBr.x + standOff + (rng() - 0.5) * 4,
                tz: targetBr.z + (rng() - 0.5) * 10,
            });
        }
    } else if (kind === 'wolfpack_raid') {
        for (let k = 0; k < 84; k++) {
            spawnUnit(w, 1, ROLE.RAIDER, ep.x + (rng() - 0.5) * 12, ep.z + (rng() - 0.5) * 12, {
                subKind: 3, frontId: ep.front, tx: targetSt.x, tz: targetSt.z,
            });
        }
        for (let k = 0; k < 14; k++) {
            spawnUnit(w, 1, ROLE.MORTAR, ep.x + (rng() - 0.5) * 10, ep.z + (rng() - 0.5) * 10, {
                subKind: 3, frontId: ep.front, tx: targetSt.x + (ep.x > 0 ? 7 : -7), tz: targetSt.z,
            });
        }
    }
}

function fireProjectile(w, team, kind, x0, z0, x1, z1, dmg, splash) {
    const p = w.proj;
    const idx = w.projCursor;
    w.projCursor = (w.projCursor + 1) % MAX_PROJ;
    p.active[idx] = 1;
    p.team[idx] = team;
    p.kind[idx] = kind;
    p.x0[idx] = x0; p.y0[idx] = surfaceHeight(x0, z0) + 0.7; p.z0[idx] = z0;
    p.x1[idx] = x1; p.y1[idx] = surfaceHeight(x1, z1) + 0.4; p.z1[idx] = z1;
    const dist = Math.hypot(x1 - x0, z1 - z0);
    const spd = kind === 2 ? 17 : (kind === 1 ? 24 : 38);
    p.t[idx] = 0;
    p.dur[idx] = clamp(dist / spd, 0.14, 1.8);
    p.dmg[idx] = dmg;
    p.splash[idx] = splash;
}

function spawnWreck(w, x, z, yaw, steel) {
    const wr = w.wrecks;
    const idx = w.wreckCursor;
    w.wreckCursor = (w.wreckCursor + 1) % MAX_WRECKS;
    wr.active[idx] = 1;
    wr.x[idx] = x;
    wr.z[idx] = z;
    wr.yaw[idx] = yaw;
    wr.ttl[idx] = 28;
    wr.steel[idx] = steel;
}

function gridIdx(x, z) {
    const gx = clamp(Math.floor(((x + HALF_W) / (HALF_W * 2)) * GRID_W), 0, GRID_W - 1);
    const gz = clamp(Math.floor(((z + HALF_H) / (HALF_H * 2)) * GRID_H), 0, GRID_H - 1);
    return gz * GRID_W + gx;
}

function recountAndHash(w) {
    const u = w.u;
    w.cellHead.fill(-1);
    let active = 0, blue = 0, red = 0;
    for (let f = 0; f < NUM_FORMATIONS; f++) {
        const fm = w.formations[f];
        fm.aliveCount = 0; fm.cx = 0; fm.cz = 0; fm.avgHp = 0; fm.avgAmmo = 0;
    }
    for (let i = 0; i < MAX_UNITS; i++) {
        if (!u.alive[i]) continue;
        active++;
        if (u.team[i] === 0) blue++; else red++;
        const cell = gridIdx(u.x[i], u.z[i]);
        w.unitNext[i] = w.cellHead[cell];
        w.cellHead[cell] = i;
        if (u.team[i] === 0 && u.formId[i] >= 0) {
            const fm = w.formations[u.formId[i]];
            fm.aliveCount++;
            fm.cx += u.x[i];
            fm.cz += u.z[i];
            fm.avgHp += u.hp[i] / Math.max(1, u.maxHp[i]);
            fm.avgAmmo += u.ammo[i];
        }
    }
    for (let f = 0; f < NUM_FORMATIONS; f++) {
        const fm = w.formations[f];
        if (fm.aliveCount > 0) {
            fm.cx /= fm.aliveCount;
            fm.cz /= fm.aliveCount;
            fm.avgHp /= fm.aliveCount;
            fm.avgAmmo /= fm.aliveCount;
        }
    }
    w.stats.activeUnits = active;
    w.stats.blueUnits = blue;
    w.stats.redUnits = red;
}

// Compute geometric formation anchor & slot offset for each of the 8 L3 maneuvers
function computeFormationAnchor(w, fm) {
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

function computeSlotOffset(fm, slotIdx, out) {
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

const _slotTmp = new Float32Array(2);

function findNearestEnemy(w, idx, range) {
    const u = w.u;
    const ux = u.x[idx], uz = u.z[idx], myTeam = u.team[idx];
    const r2 = range * range;
    const cr = Math.ceil(range / Math.min(CELL_W, CELL_H));
    const gx0 = clamp(Math.floor(((ux + HALF_W) / (HALF_W * 2)) * GRID_W), 0, GRID_W - 1);
    const gz0 = clamp(Math.floor(((uz + HALF_H) / (HALF_H * 2)) * GRID_H), 0, GRID_H - 1);
    let best = -1, bestD2 = r2;
    const minX = Math.max(0, gx0 - cr), maxX = Math.min(GRID_W - 1, gx0 + cr);
    const minZ = Math.max(0, gz0 - cr), maxZ = Math.min(GRID_H - 1, gz0 + cr);

    for (let gz = minZ; gz <= maxZ; gz++) {
        const row = gz * GRID_W;
        for (let gx = minX; gx <= maxX; gx++) {
            let j = w.cellHead[row + gx];
            while (j >= 0) {
                if (u.alive[j] && u.team[j] !== myTeam) {
                    const dx = u.x[j] - ux, dz = u.z[j] - uz;
                    const d2 = dx * dx + dz * dz;
                    if (d2 < bestD2) { bestD2 = d2; best = j; }
                }
                j = w.unitNext[j];
            }
        }
    }
    return best;
}

function applyDamage(w, targetIdx, dmg, attackerTeam, isSplash) {
    const u = w.u;
    if (!u.alive[targetIdx]) return;
    let mult = 1.0;
    const role = u.role[targetIdx];
    if (u.team[targetIdx] === 0 && u.formId[targetIdx] >= 0) {
        const fm = w.formations[u.formId[targetIdx]];
        const elev = terrainHeight(u.x[targetIdx], u.z[targetIdx]);
        // Real tactical asymmetry: high-ground crescent sheds 65% mortar splash!
        if (isSplash && (fm.maneuver === MANEUVER.RIDGE_LURE || fm.maneuver === MANEUVER.COUNTER_BATTERY) && elev > 1.8) {
            mult = 0.32;
        } else if (isSplash && fm.maneuver === MANEUVER.HOLD_CROSSING) {
            mult = 1.55; // bunched on low bridge choke -> punished by mortars!
        }
        fm.dmgTaken += dmg * mult;
    }
    u.hp[targetIdx] -= dmg * mult;
    u.flash[targetIdx] = 0.22;

    if (u.hp[targetIdx] <= 0) {
        u.alive[targetIdx] = 0;
        const ux = u.x[targetIdx], uz = u.z[targetIdx];
        // Record casualty heat for L1 Spatial Cortex
        const hx = clamp(Math.floor(((ux + HALF_W) / (HALF_W * 2)) * 48), 0, 47);
        const hz = clamp(Math.floor(((uz + HALF_H) / (HALF_H * 2)) * 32), 0, 31);
        w.casualtyHeat[hz * 48 + hx] = Math.min(1.0, w.casualtyHeat[hz * 48 + hx] + 0.35);

        if (u.team[targetIdx] === 0) {
            w.stats.redKills++;
            if (role === ROLE.CONVOY) {
                w.stats.convoysLost++;
                // Credit convoy loss to nearest friendly formation for Critic learning!
                for (let f = 0; f < NUM_FORMATIONS; f++) {
                    const fm = w.formations[f];
                    if (Math.hypot(fm.cx - ux, fm.cz - uz) < 26) fm.convoyLostNear++;
                }
            }
            spawnWreck(w, ux, uz, u.yaw[targetIdx], 18);
        } else {
            w.stats.blueKills++;
            if (w.rng() < 0.35) spawnWreck(w, ux, uz, u.yaw[targetIdx], 12);
        }
        if (w.fxEvents.length < 48) {
            w.fxEvents.push({ kind: 'blast', x: ux, y: surfaceHeight(ux, uz) + 0.4, z: uz, scale: role === ROLE.TANK || role === ROLE.MORTAR ? 1.15 : 0.75 });
        }
    }
}

export function stepWorld(w, dt) {
    const h = Math.min(0.05, dt);
    w.time += h;
    w.tick++;
    w.fxEvents.length = 0;

    // Decay L1 casualty heat gradually
    if (w.tick % 4 === 0) {
        const ch = w.casualtyHeat;
        for (let i = 0; i < ch.length; i++) ch[i] *= 0.94;
    }

    // Recompute road routing whenever a bridge collapses/recovers or L2 updates bridge risks
    if (w.routeDirty || w.tick % 45 === 0) {
        w.routeDirty = false;
        w.nextHop = computeAllPairsNextHop(w.bridges.map((b) => b.hp), w.bridges.map((b) => b.risk));
    }

    recountAndHash(w);

    // Update 26 geometric formation anchors
    for (let f = 0; f < NUM_FORMATIONS; f++) {
        computeFormationAnchor(w, w.formations[f]);
    }

    // Check site threat & mine evacuation state
    for (let s = 0; s < w.sites.length; s++) w.sites[s].threat *= 0.92;
    for (let b = 0; b < w.bridges.length; b++) w.bridges[b].underRepair = 0;

    // ── Closed Physical Foundry Manufacturing (forges combat + convoy + harvester replacements!) ──
    if (w.tick % 6 === 0) {
        let convoyCnt = 0, harvCnt = 0;
        for (let i = 0; i < MAX_UNITS; i++) {
            if (!w.u.alive[i] || w.u.team[i] !== 0) continue;
            if (w.u.role[i] === ROLE.CONVOY) convoyCnt++;
            else if (w.u.role[i] === ROLE.HARVESTER) harvCnt++;
        }
        for (let fSite = 0; fSite < 2; fSite++) {
            const st = w.sites[fSite];
            // Local heartland scrap/deep-bore baseline keeps foundries from deadlocking if all mines drop briefly
            st.iron = Math.min(800, st.iron + 4.5);
            st.fuel = Math.min(800, st.fuel + 3.5);
            if (st.iron >= 10 && st.fuel >= 6 && st.shells < 650) {
                st.iron -= 10; st.fuel -= 6; st.shells += 45;
            }
            if (st.iron >= 18 && st.fuel >= 12) {
                if (convoyCnt < 165) {
                    st.iron -= 14; st.fuel -= 10;
                    const dst = fSite === 0 ? ((w.tick & 1) ? 2 : 3) : ((w.tick & 1) ? 4 : 5);
                    const nh = w.nextHop[fSite * SITES.length + dst];
                    if (spawnUnit(w, 0, ROLE.CONVOY, st.x + (w.rng() - 0.5) * 5, st.z + (w.rng() - 0.5) * 5, {
                        siteA: fSite, siteB: dst, nextSite: nh >= 0 ? nh : dst, cargoType: CARGO.EMPTY, cargoAmt: 0,
                    }) >= 0) { convoyCnt++; w.stats.vehiclesForged++; }
                } else if (harvCnt < 140) {
                    st.iron -= 14; st.fuel -= 10;
                    const mId = fSite === 0 ? ((w.tick & 1) ? 2 : 3) : ((w.tick & 1) ? 4 : 5);
                    const ms = SITES[mId];
                    if (spawnUnit(w, 0, ROLE.HARVESTER, ms.x + (w.rng() - 0.5) * 6, ms.z + (w.rng() - 0.5) * 6, {
                        siteA: mId, siteB: mId, frontId: ms.front, cargoType: ms.kind === 'iron_mine' ? CARGO.IRON : CARGO.FUEL,
                    }) >= 0) { harvCnt++; w.stats.vehiclesForged++; }
                } else {
                    let needForm = -1, worstFrac = 0.98;
                    for (let f = 0; f < NUM_FORMATIONS; f++) {
                        const fm = w.formations[f];
                        const frac = fm.aliveCount / Math.max(1, fm.maxSize);
                        if (frac < worstFrac) { worstFrac = frac; needForm = f; }
                    }
                    if (needForm >= 0) {
                        const fm = w.formations[needForm];
                        st.iron -= 18; st.fuel -= 12;
                        if (spawnUnit(w, 0, fm.role, st.x + (w.rng() - 0.5) * 5, st.z + (w.rng() - 0.5) * 5, {
                            formId: needForm, slotIdx: fm.aliveCount % fm.maxSize, frontId: fm.targetFrontId,
                        }) >= 0) w.stats.vehiclesForged++;
                    }
                }
            }
        }
    }

    // ── Continuous Multi-Axis Red Coalition Campaign Director (zero buttons!) ──
    w.redOps.clock += h;
    if (w.redOps.pendingMain && w.time >= w.redOps.pendingMain.triggerAt) {
        spawnRedOperation(w, w.redOps.pendingMain.passIdx, 'heavy_siege');
        w.redOps.pendingMain = null;
    }
    if (w.redOps.clock >= 4.2 && w.stats.redUnits < 540) {
        w.redOps.clock = 0;
        const op = w.redOps.opCount++;
        const pass = (op * 2 + (op % 3)) % ENEMY_PASSES.length;
        const kinds = ['feint_and_siege', 'wolfpack_raid', 'heavy_siege'];
        spawnRedOperation(w, pass, kinds[op % kinds.length]);
    }

    // ── Step All ~1,600 Physical Units ──
    const u = w.u;
    const N_SITES = SITES.length;
    for (let i = 0; i < MAX_UNITS; i++) {
        if (!u.alive[i]) continue;
        if (u.flash[i] > 0) u.flash[i] = Math.max(0, u.flash[i] - h);
        if (u.cd[i] > 0) u.cd[i] -= h;

        const role = u.role[i];
        const team = u.team[i];
        const ux = u.x[i], uz = u.z[i];
        let tx = u.tx[i], tz = u.tz[i];
        let maxSpd = 6.0;

        if (team === 0 && role === ROLE.HARVESTER) {
            const st = w.sites[u.siteA[i]];
            // Evacuate inward if enemy raiders breach the resource basin!
            const nearRed = findNearestEnemy(w, i, 16);
            if (nearRed >= 0) {
                st.threat = Math.min(1, st.threat + 0.15);
                const toCenterX = -st.x, toCenterZ = -st.z;
                const l = Math.hypot(toCenterX, toCenterZ) || 1;
                tx = ux + (toCenterX / l) * 14; tz = uz + (toCenterZ / l) * 14;
                maxSpd = 6.2;
            } else {
                // Orbit mine face & deposit iron/fuel into site silo
                const ang = w.time * 0.45 + i * 0.7;
                const rad = 2.6 + (i % 5) * 1.15;
                tx = st.x + Math.cos(ang) * rad;
                tz = st.z + Math.sin(ang) * rad;
                maxSpd = 3.2;
                if (w.tick % 24 === (i % 24)) {
                    if (st.kind === 'iron_mine') st.iron = Math.min(500, st.iron + 1.8);
                    else st.fuel = Math.min(500, st.fuel + 1.8);
                }
            }
        } else if (team === 0 && role === ROLE.CONVOY) {
            maxSpd = 7.4;
            const dstId = u.siteB[i];
            let nextId = u.nextSite[i];
            const brIdx = edgeBridge(u.siteA[i], nextId);
            if (brIdx >= 0 && w.bridges[brIdx].hp < BRIDGE_MIN_PASSABLE) {
                // Bridge down! Immediately re-route via Dijkstra around the collapsed span!
                const reroute = w.nextHop[u.siteA[i] * N_SITES + dstId];
                if (reroute >= 0) { nextId = reroute; u.nextSite[i] = reroute; }
                else { maxSpd = 0.0; } // halted waiting for engineers!
            }
            const nextSt = SITES[nextId];
            tx = nextSt.x; tz = nextSt.z;
            if (brIdx >= 0) {
                const br = w.bridges[brIdx];
                // Clean 2-stage bridge alignment: approach ramp centerline, then drive straight across!
                const sameSideAsNext = (ux - br.x) * (nextSt.x - br.x) > 0;
                if (!sameSideAsNext) {
                    const nearSide = ux < br.x ? -6.5 : 6.5;
                    if (Math.abs(uz - br.z) > 1.4 && Math.abs(ux - br.x) > 4.2) {
                        tx = br.x + nearSide; tz = br.z;
                    } else {
                        tx = br.x - nearSide * 0.9; tz = br.z;
                    }
                }
            }
            if (Math.hypot(nextSt.x - ux, nextSt.z - uz) < 3.6) {
                u.siteA[i] = nextId;
                if (nextId === dstId) {
                    // Deliver physical cargo and dispatch next leg!
                    const st = w.sites[dstId];
                    if (u.cargoType[i] === CARGO.IRON) { st.iron = Math.min(800, st.iron + u.cargoAmt[i]); w.stats.ironDelivered += u.cargoAmt[i]; }
                    else if (u.cargoType[i] === CARGO.FUEL) { st.fuel = Math.min(800, st.fuel + u.cargoAmt[i]); w.stats.fuelDelivered += u.cargoAmt[i]; }
                    else if (u.cargoType[i] === CARGO.SHELLS) { st.shells = Math.min(500, st.shells + u.cargoAmt[i]); w.stats.shellsDelivered += u.cargoAmt[i]; }

                    // Pick return/next dispatch leg based on physical stockpiles
                    if (dstId === 0 || dstId === 1) {
                        if (st.shells >= 40 && (i % 3 === 2)) {
                            const depotDst = 6 + ((i + w.tick) % 4);
                            u.siteB[i] = depotDst; u.cargoType[i] = CARGO.SHELLS; u.cargoAmt[i] = 18; st.shells -= 18;
                        } else {
                            const mineDst = (i % 2 === 0) ? (dstId === 0 ? 2 : 4) : (dstId === 0 ? 3 : 5);
                            u.siteB[i] = mineDst; u.cargoType[i] = CARGO.EMPTY; u.cargoAmt[i] = 0;
                        }
                    } else if (dstId >= 2 && dstId <= 5) {
                        const foundryDst = (dstId === 2 || dstId === 3) ? 0 : 1;
                        u.siteB[i] = foundryDst;
                        const isIron = st.kind === 'iron_mine';
                        const take = Math.min(18, isIron ? st.iron : st.fuel);
                        if (isIron) st.iron -= take; else st.fuel -= take;
                        u.cargoType[i] = isIron ? CARGO.IRON : CARGO.FUEL;
                        u.cargoAmt[i] = Math.max(8, take);
                    } else {
                        u.siteB[i] = (dstId === 6 || dstId === 7) ? 0 : 1;
                        u.cargoType[i] = CARGO.EMPTY; u.cargoAmt[i] = 0;
                    }
                }
                const nh = w.nextHop[u.siteA[i] * N_SITES + u.siteB[i]];
                u.nextSite[i] = nh >= 0 ? nh : u.siteB[i];
            }
        } else if (team === 0 && role === ROLE.ENGINEER) {
            maxSpd = 5.4;
            // Prioritize damaged bridges using L2 institutional priority weights, else salvage nearest wreck!
            let bestBr = -1, bestScore = 0;
            for (let b = 0; b < w.bridges.length; b++) {
                const dmg = 100 - w.bridges[b].hp;
                if (dmg > 6) {
                    const sc = dmg * (0.6 + (w.l2Plan.bridgeRepairPrio[b] || 0.2) * 2.0);
                    if (sc > bestScore) { bestScore = sc; bestBr = b; }
                }
            }
            if (bestBr >= 0) {
                const br = w.bridges[bestBr];
                const side = br.x < 0 ? 4.4 : -4.4;
                tx = br.x + side; tz = br.z + ((i % 5) - 2) * 1.1;
                if (Math.hypot(tx - ux, tz - uz) < 4.5) {
                    const wasDown = br.hp < BRIDGE_MIN_PASSABLE;
                    br.hp = Math.min(100, br.hp + 1.45 * h);
                    br.underRepair = 1;
                    if (wasDown && br.hp >= BRIDGE_MIN_PASSABLE) {
                        w.stats.bridgesRepaired++;
                        w.routeDirty = true;
                    }
                    if (w.tick % 9 === (i % 9) && w.fxEvents.length < 48) {
                        w.fxEvents.push({ kind: 'weld', x: br.x, y: br.deckY + 0.5, z: br.z + (w.rng() - 0.5) * 1.5, scale: 1.0 });
                    }
                }
            } else {
                // Salvage nearest smoking battlefield wreck back into foundry steel!
                let bestWr = -1, bestWd = 32;
                for (let k = 0; k < MAX_WRECKS; k++) {
                    if (!w.wrecks.active[k]) continue;
                    const d = Math.hypot(w.wrecks.x[k] - ux, w.wrecks.z[k] - uz);
                    if (d < bestWd) { bestWd = d; bestWr = k; }
                }
                if (bestWr >= 0) {
                    tx = w.wrecks.x[bestWr]; tz = w.wrecks.z[bestWr];
                    if (bestWd < 3.0) {
                        w.sites[ux < 0 ? 0 : 1].iron = Math.min(800, w.sites[ux < 0 ? 0 : 1].iron + w.wrecks.steel[bestWr]);
                        w.wrecks.active[bestWr] = 0;
                        w.stats.wrecksSalvaged++;
                    }
                } else {
                    const br = w.bridges[i % w.bridges.length];
                    tx = br.x + (br.x < 0 ? 5.5 : -5.5); tz = br.z;
                }
            }
        } else if (team === 0 && u.formId[i] >= 0) {
            // Blue Combat Formation Vehicle (Tank, Recon Skimmer, or SPG Artillery)
            const fm = w.formations[u.formId[i]];
            computeSlotOffset(fm, u.slotIdx[i], _slotTmp);
            tx = _slotTmp[0]; tz = _slotTmp[1];
            maxSpd = role === ROLE.SKIMMER ? 10.2 : (role === ROLE.ARTILLERY ? 5.2 : 6.8);
            if (fm.maneuver === MANEUVER.HIGHWAY_SPRINT) maxSpd *= 1.45;

            // Resupply ammo automatically when near a depot or foundry
            for (let s = 0; s <= 9; s++) {
                if (s >= 2 && s <= 5) continue;
                const st = w.sites[s];
                if (st.shells > 5 && Math.hypot(st.x - ux, st.z - uz) < 12) {
                    u.ammo[i] = Math.min(1.0, u.ammo[i] + 0.25 * h);
                }
            }

            // Combat engagement
            const elev = terrainHeight(ux, uz);
            const highGround = (fm.maneuver === MANEUVER.RIDGE_LURE || fm.maneuver === MANEUVER.COUNTER_BATTERY) && elev > 1.7;
            const range = role === ROLE.ARTILLERY ? (highGround ? 36 : 28) : (role === ROLE.SKIMMER ? 17 : (highGround ? 23 : 16));
            if (u.cd[i] <= 0 && u.ammo[i] > 0.04) {
                const tgt = findNearestEnemy(w, i, range);
                if (tgt >= 0) {
                    const dpsMult = highGround ? 1.55 : (fm.maneuver === MANEUVER.PINCER_LEFT || fm.maneuver === MANEUVER.PINCER_RIGHT ? 1.25 : 1.0);
                    const dmg = (role === ROLE.ARTILLERY ? 26 : (role === ROLE.TANK ? 19 : 11)) * dpsMult;
                    fireProjectile(w, 0, role === ROLE.ARTILLERY ? 1 : 0, ux, uz, u.x[tgt], u.z[tgt], dmg, role === ROLE.ARTILLERY ? 3.8 : 0);
                    fm.dmgDealt += dmg * 0.65;
                    u.cd[i] = role === ROLE.ARTILLERY ? 1.45 : (role === ROLE.TANK ? 0.78 : 0.45);
                    u.ammo[i] = Math.max(0, u.ammo[i] - 0.015);
                    u.yaw[i] = Math.atan2(u.x[tgt] - ux, u.z[tgt] - uz);
                }
            }
        } else if (team === 1) {
            // Red Coalition Adversary (Assault / Feint / Sapper / Wolfpack / Siege Mortar)
            const sub = u.subKind[i];
            maxSpd = role === ROLE.MORTAR ? 3.6 : (sub === 3 || sub === 1 ? 8.8 : 6.4);
            const br = w.bridges[FRONTS[u.frontId[i]].bridgeId];

            if (sub === 2 && br.hp > 18) {
                // Sapper breaching bridge!
                tx = br.x; tz = br.z;
                if (Math.hypot(br.x - ux, br.z - uz) < 6.5) {
                    const prevPass = br.hp >= BRIDGE_MIN_PASSABLE;
                    br.hp = Math.max(12, br.hp - 4.2 * h);
                    if (prevPass && br.hp < BRIDGE_MIN_PASSABLE) {
                        w.routeDirty = true;
                        if (w.fxEvents.length < 48) w.fxEvents.push({ kind: 'blast', x: br.x, y: br.deckY + 0.8, z: br.z, scale: 2.2 });
                    }
                }
            } else if (role === ROLE.MORTAR) {
                // Deploy outside bridge range and shell bridgehead / bunched defenders!
                if (u.cd[i] <= 0) {
                    const tgt = findNearestEnemy(w, i, 32);
                    if (tgt >= 0) {
                        fireProjectile(w, 1, 2, ux, uz, u.x[tgt] + (w.rng() - 0.5) * 2.5, u.z[tgt] + (w.rng() - 0.5) * 2.5, 22, 4.8);
                        u.cd[i] = 1.65 + w.rng() * 0.4;
                    }
                }
            } else {
                // Assault / Wolfpack / Feint
                const tgt = findNearestEnemy(w, i, sub === 3 ? 22 : 17);
                if (tgt >= 0) {
                    tx = u.x[tgt]; tz = u.z[tgt];
                    if (u.cd[i] <= 0) {
                        fireProjectile(w, 1, 0, ux, uz, u.x[tgt], u.z[tgt], 12, 0);
                        u.cd[i] = 0.72 + w.rng() * 0.25;
                    }
                } else {
                    // Advance toward heartland foundry if crossing is intact
                    const fSt = w.sites[ux < 0 ? 0 : 1];
                    tx = fSt.x; tz = fSt.z;
                }
            }
        }

        // Steering + local pairwise separation + clean river/bridge alignment!
        // If a ground unit needs to cross a river to reach (tx, tz), route cleanly through nearest intact bridge!
        if (role !== ROLE.SKIMMER && role !== ROLE.CONVOY) {
            const crossW = (ux < -22 && tx > -18) || (ux > -18 && tx < -22);
            const crossE = (ux > 22 && tx < 18) || (ux < 18 && tx > 22);
            if (crossW || crossE) {
                let bestBr = null, bestBd = 1e9;
                for (let b = 0; b < w.bridges.length; b++) {
                    if (w.bridges[b].hp < BRIDGE_MIN_PASSABLE) continue;
                    const isW = b < 2;
                    if ((crossW && isW) || (crossE && !isW)) {
                        const bd = Math.hypot(w.bridges[b].x - ux, w.bridges[b].z - uz);
                        if (bd < bestBd) { bestBd = bd; bestBr = w.bridges[b]; }
                    }
                }
                if (bestBr) {
                    const nearSide = ux < bestBr.x ? -6.8 : 6.8;
                    if (Math.abs(uz - bestBr.z) > 1.5 && Math.abs(ux - bestBr.x) > 4.4) {
                        tx = bestBr.x + nearSide; tz = bestBr.z;
                    } else {
                        tx = bestBr.x - nearSide * 0.9; tz = bestBr.z;
                    }
                }
            }
        }

        // Fast spatial-hash soft separation so vehicles never overlap into clumps
        let sepX = 0, sepZ = 0;
        const myCell = gridIdx(ux, uz);
        let nb = w.cellHead[myCell], sepChecks = 0;
        while (nb >= 0 && sepChecks < 6) {
            if (nb !== i && u.alive[nb]) {
                const sdx = ux - u.x[nb], sdz = uz - u.z[nb];
                const sd2 = sdx * sdx + sdz * sdz;
                if (sd2 > 0.001 && sd2 < 2.25) {
                    const sd = Math.sqrt(sd2);
                    const push = (1.5 - sd) * 3.8;
                    sepX += (sdx / sd) * push;
                    sepZ += (sdz / sd) * push;
                    sepChecks++;
                }
            }
            nb = w.unitNext[nb];
        }

        const dx = tx - ux, dz = tz - uz;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.6 && maxSpd > 0) {
            const desiredVx = (dx / dist) * maxSpd + sepX;
            const desiredVz = (dz / dist) * maxSpd + sepZ;
            u.vx[i] += (desiredVx - u.vx[i]) * Math.min(1, 5.5 * h);
            u.vz[i] += (desiredVz - u.vz[i]) * Math.min(1, 5.5 * h);
        } else {
            u.vx[i] = u.vx[i] * 0.80 + sepX * 0.45;
            u.vz[i] = u.vz[i] * 0.80 + sepZ * 0.45;
        }

        const nx = clamp(ux + u.vx[i] * h, -HALF_W + 2.5, HALF_W - 2.5);
        const nz = clamp(uz + u.vz[i] * h, -HALF_H + 2.5, HALF_H - 2.5);

        // Non-skimmer ground units stay strictly dry outside river water (halfW=4.6) except on intact bridge deck!
        if (role !== ROLE.SKIMMER && riverDistance(nx, nz) < 5.1) {
            const br = nearBridge(nx, nz);
            if (br && Math.abs(nz - br.z) < 1.55 && w.bridges[br.id].hp >= BRIDGE_MIN_PASSABLE) {
                u.x[i] = nx; u.z[i] = nz;
            } else {
                // Gently repel back onto dry bank
                const pushOut = riverDistance(ux + 0.5, uz) > riverDistance(ux - 0.5, uz) ? 2.4 : -2.4;
                u.x[i] = clamp(ux + pushOut * h, -HALF_W + 2.5, HALF_W - 2.5);
                u.z[i] = nz;
                u.vx[i] *= -0.25;
            }
        } else {
            u.x[i] = nx; u.z[i] = nz;
        }

        const spd = Math.hypot(u.vx[i], u.vz[i]);
        if (spd > 0.45) u.yaw[i] = Math.atan2(u.vx[i], u.vz[i]);
    }

    // ── Step Ballistic Projectiles & Splash Impacts ──
    const p = w.proj;
    for (let i = 0; i < MAX_PROJ; i++) {
        if (!p.active[i]) continue;
        p.t[i] += h;
        if (p.t[i] >= p.dur[i]) {
            p.active[i] = 0;
            const ix = p.x1[i], iz = p.z1[i], myTeam = p.team[i];
            const rad = p.splash[i] > 0 ? p.splash[i] : 2.6;
            const r2 = rad * rad;
            const gx0 = clamp(Math.floor(((ix + HALF_W) / (HALF_W * 2)) * GRID_W), 0, GRID_W - 1);
            const gz0 = clamp(Math.floor(((iz + HALF_H) / (HALF_H * 2)) * GRID_H), 0, GRID_H - 1);
            const cr = Math.ceil(rad / Math.min(CELL_W, CELL_H));
            for (let gz = Math.max(0, gz0 - cr); gz <= Math.min(GRID_H - 1, gz0 + cr); gz++) {
                for (let gx = Math.max(0, gx0 - cr); gx <= Math.min(GRID_W - 1, gx0 + cr); gx++) {
                    let j = w.cellHead[gz * GRID_W + gx];
                    while (j >= 0) {
                        if (u.alive[j] && u.team[j] !== myTeam) {
                            const d2 = (u.x[j] - ix) ** 2 + (u.z[j] - iz) ** 2;
                            if (d2 <= r2) {
                                applyDamage(w, j, p.dmg[i], myTeam, p.splash[i] > 0);
                                if (p.splash[i] <= 0) break;
                            }
                        }
                        j = w.unitNext[j];
                    }
                }
            }
            if (p.kind[i] >= 1 && w.fxEvents.length < 48) {
                w.fxEvents.push({ kind: p.kind[i] === 2 ? 'mortar' : 'arty', x: ix, y: p.y1[i], z: iz, scale: p.kind[i] === 2 ? 1.35 : 0.9 });
            }
        }
    }

    // Decay wrecks
    for (let k = 0; k < MAX_WRECKS; k++) {
        if (!w.wrecks.active[k]) continue;
        w.wrecks.ttl[k] -= h;
        if (w.wrecks.ttl[k] <= 0) w.wrecks.active[k] = 0;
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
