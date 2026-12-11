// scene3d.js — Ultra-Fast Continental 3D Instanced Renderer (bro.scene):
// Draws ~1,600 physical sculpted units + 240 ballistic projectiles + 140 wrecks
// across a 150m x 104m twin-river alpine landscape in ~28 total draw calls with
// ZERO moving shadow casters (0 shadow-page thrash), golden-hour HDRI lighting,
// AGX tonemap, HDR bloom, and 3D particle fireballs/smoke/welding sparks.

import {
    HALF_W,
    HALF_H,
    BRIDGES,
    SITES,
    BRIDGE_MIN_PASSABLE,
    terrainHeight,
    surfaceHeight,
    riverDistance,
    distToRoad,
} from '/app/topology.js';
import {
    buildContinentalTerrainMesh,
    buildRiverNetworkMesh,
    buildAllGeometries,
} from '/app/geometry.js';
import { ROLE, CARGO, MAX_UNITS, MAX_PROJ, MAX_WRECKS } from '/app/world.js';
import { skyEnvironment } from '/lib/kit/sky.js';

function seededRand(seed) {
    let s = seed | 0;
    return () => { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) / 4294967296); };
}

function packStaticInstances(list) {
    const arr = new Float32Array(list.length * 16);
    for (let i = 0; i < list.length; i++) {
        const it = list[i];
        const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
        const o = i * 16;
        arr[o + 0] = c * it.sx;  arr[o + 1] = 0;     arr[o + 2] = s * it.sz;  arr[o + 3] = it.x;
        arr[o + 4] = 0;          arr[o + 5] = it.sy; arr[o + 6] = 0;          arr[o + 7] = it.y;
        arr[o + 8] = -s * it.sx; arr[o + 9] = 0;     arr[o + 10] = c * it.sz; arr[o + 11] = it.z;
        arr[o + 12] = it.tint[0]; arr[o + 13] = it.tint[1]; arr[o + 14] = it.tint[2]; arr[o + 15] = 1.0;
    }
    return arr;
}

function writeInstance(buf, idx, x, y, z, yaw, sx, sy, sz, r, g, b, a = 1.0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const o = idx * 16;
    // Nose along +Z -> forward = (sin(yaw), 0, cos(yaw)), right = (cos(yaw), 0, -sin(yaw))
    buf[o + 0] = c * sx;  buf[o + 1] = 0;  buf[o + 2] = s * sz;  buf[o + 3] = x;
    buf[o + 4] = 0;       buf[o + 5] = sy; buf[o + 6] = 0;       buf[o + 7] = y;
    buf[o + 8] = -s * sx; buf[o + 9] = 0;  buf[o + 10] = c * sz; buf[o + 11] = z;
    buf[o + 12] = r;      buf[o + 13] = g; buf[o + 14] = b;      buf[o + 15] = a;
}

function eulerQuat(rx, ry, rz) {
    const cx = Math.cos(rx * 0.5), sx = Math.sin(rx * 0.5);
    const cy = Math.cos(ry * 0.5), sy = Math.sin(ry * 0.5);
    const cz = Math.cos(rz * 0.5), sz = Math.sin(rz * 0.5);
    return [
        sx * cy * cz - cx * sy * sz,
        cx * sy * cz + sx * cy * sz,
        cx * cy * sz - sx * sy * cz,
        cx * cy * cz + sx * sy * sz,
    ];
}

export function createTheaterRenderer(canvas) {
    const r = {
        canvas,
        scene: null,
        fallback2d: null,
        // Free orbit/pan/zoom camera state (no UI buttons needed)
        camTarget: [0, 0.5, 2.0],
        camYaw: 0.0,
        camPitch: 0.72,
        camDist: 86.0,
        camDirty: true,
        userTouchedCam: false,
        fxClock: 0,
        radars: [],
        bridgeDecks: [], // 5 bridges x 3 collapsible spans
        batches: {},
        fx: {},
    };

    try {
        r.scene = canvas.getContext('scene');
    } catch (_) {
        r.scene = null;
    }
    if (!r.scene) {
        r.fallback2d = canvas.getContext('2d');
    } else {
        buildSceneGraph(r);
        wireMouseCamera(r);
    }
    return r;
}

function wireMouseCamera(r) {
    const c = r.canvas;
    let mode = 0, lx = 0, ly = 0; // 1 = orbit, 2 = pan
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('mousedown', (e) => {
        lx = e.clientX; ly = e.clientY;
        if (e.button === 2 || e.button === 0) mode = 1;
        else if (e.button === 1) mode = 2;
    });
    window.addEventListener('mouseup', () => { mode = 0; });
    c.addEventListener('mousemove', (e) => {
        if (!mode) return;
        const dx = e.clientX - lx, dy = e.clientY - ly;
        lx = e.clientX; ly = e.clientY;
        r.userTouchedCam = true;
        if (mode === 1) {
            r.camYaw += dx * 0.005;
            r.camPitch = Math.max(0.24, Math.min(1.32, r.camPitch + dy * 0.005));
        } else {
            const pan = r.camDist * 0.0014;
            const cy = Math.cos(r.camYaw), sy = Math.sin(r.camYaw);
            r.camTarget[0] = Math.max(-55, Math.min(55, r.camTarget[0] - (dx * cy - dy * sy) * pan));
            r.camTarget[2] = Math.max(-42, Math.min(42, r.camTarget[2] - (dx * sy + dy * cy) * pan));
        }
        r.camDirty = true;
    });
    c.addEventListener('wheel', (e) => {
        e.preventDefault();
        r.userTouchedCam = true;
        r.camDist = Math.max(18, Math.min(145, r.camDist * Math.exp(e.deltaY * 0.001)));
        r.camDirty = true;
    });
}

export function setCameraView(r, eye, target) {
    if (!r.scene) return;
    r.userTouchedCam = true;
    r.camDirty = false;
    r.scene.setCamera({ position: eye, target, fov: 42, near: 0.5, far: 420 });
}

function pushCamera(r, dt) {
    if (!r.scene) return;
    if (!r.userTouchedCam) {
        // Ultra-subtle panoramic breathing sway so the continent feels cinematic without fighting the viewer
        r.camYaw = Math.sin(performance.now() * 0.000045) * 0.14;
        r.camDirty = true;
    }
    if (!r.camDirty) return;
    r.camDirty = false;
    const tx = r.camTarget[0], ty = r.camTarget[1], tz = r.camTarget[2];
    const horiz = Math.cos(r.camPitch) * r.camDist;
    const py = ty + Math.sin(r.camPitch) * r.camDist;
    const px = tx + Math.sin(r.camYaw) * horiz;
    const pz = tz + Math.cos(r.camYaw) * horiz;
    r.scene.setCamera({ position: [px, py, pz], target: [tx, ty, tz], fov: 42, near: 0.5, far: 420 });
}

function scatterAlpineForestAndRocks(sc, geos) {
    const rng = seededRand(8841);
    const trees = [];
    for (let tries = 0; tries < 4200 && trees.length < 780; tries++) {
        const wx = (-HALF_W + 4) + rng() * (HALF_W * 2 - 8);
        const wz = (-HALF_H + 4) + rng() * (HALF_H * 2 - 8);
        if (riverDistance(wx, wz) < 5.6) continue;
        if (distToRoad(wx, wz) < 2.6) continue;
        let blocked = false;
        for (let s = 0; s < SITES.length; s++) {
            const rad = SITES[s].kind === 'foundry' ? 8.5 : (SITES[s].kind === 'iron_mine' || SITES[s].kind === 'fuel_refinery' ? 9.5 : 6.2);
            if (Math.hypot(wx - SITES[s].x, wz - SITES[s].z) < rad) { blocked = true; break; }
        }
        if (blocked) continue;
        const h = terrainHeight(wx, wz);
        if (h < 0.05 || h > 5.0) continue;
        const s = 0.65 + rng() * 0.75;
        const g = 0.82 + rng() * 0.36;
        trees.push({ x: wx, y: h - 0.1, z: wz, yaw: rng() * Math.PI * 2, sx: s, sy: s * (0.9 + rng() * 0.35), sz: s, tint: [0.85, g, 0.85] });
    }
    if (trees.length > 0 && typeof sc.createInstancedMesh === 'function') {
        sc.createInstancedMesh({
            mesh: geos.pineTree, instances: packStaticInstances(trees),
            roughness: 0.88, metallic: 0.0, castsShadow: true, receivesShadow: true, staticBatch: true,
        });
    }

    const rocks = [];
    for (let tries = 0; tries < 2400 && rocks.length < 340; tries++) {
        const wx = (-HALF_W + 4) + rng() * (HALF_W * 2 - 8);
        const wz = (-HALF_H + 4) + rng() * (HALF_H * 2 - 8);
        const dRiv = riverDistance(wx, wz);
        const h = terrainHeight(wx, wz);
        if (dRiv > 6.5 && h < 2.6) continue;
        if (dRiv < 3.4 || distToRoad(wx, wz) < 2.3) continue;
        const s = 0.65 + rng() * 1.35;
        const v = 0.78 + rng() * 0.34;
        rocks.push({ x: wx, y: h - 0.18, z: wz, yaw: rng() * Math.PI * 2, sx: s, sy: s * (0.65 + rng() * 0.5), sz: s, tint: [v, v, v * 1.04] });
    }
    if (rocks.length > 0 && typeof sc.createInstancedMesh === 'function') {
        sc.createInstancedMesh({
            mesh: geos.rockCrag, instances: packStaticInstances(rocks),
            roughness: 0.92, metallic: 0.04, castsShadow: true, receivesShadow: true, staticBatch: true,
        });
    }
}

function makeBatch(sc, mesh, capacity, opts = {}) {
    const buf = new Float32Array(capacity * 16);
    const node = sc.createInstancedMesh({
        mesh,
        capacity,
        roughness: opts.roughness ?? 0.44,
        metallic: opts.metallic ?? 0.45,
        unlit: !!opts.unlit,
        emissive: opts.emissive ?? 0,
        vertexColorTint: true,
        castsShadow: false,
        receivesShadow: !opts.unlit,
    });
    return { node, buf, cap: capacity, count: 0 };
}

function buildSceneGraph(r) {
    const sc = r.scene;
    const geos = buildAllGeometries();

    // Dramatic Golden-Hour Alpine Valley sky + IBL + AGX filmic tone map + HDR Bloom!
    skyEnvironment(sc, {
        hdri: 'belfast_sunset_puresky',
        intensity: 0.64,
        rotation: 1.85,
        fallbackAmbient: [0.20, 0.24, 0.32],
    });
    if (typeof sc.setToneMap === 'function') sc.setToneMap({ mode: 'agx' });
    if (typeof sc.setExposure === 'function') sc.setExposure({ mode: 'fixed', compensation: -0.05 });
    if (typeof sc.setBloom === 'function') sc.setBloom({ enabled: true, threshold: 0.90, intensity: 0.50 });
    if (typeof sc.setFog === 'function') sc.setFog({ start: 95, end: 240, color: [0.11, 0.14, 0.21] });
    if (typeof sc.setShadowQuality === 'function') sc.setShadowQuality({ pcfTaps: 1 });

    // Primary low golden sun casting crisp static cached shadows
    sc.createLight({
        type: 'directional',
        direction: [-0.66, -0.52, -0.44],
        color: [1.0, 0.80, 0.56],
        intensity: 4.2,
        castsShadow: true,
    });
    // Cool alpine twilight rim fill (shadowless)
    sc.createLight({
        type: 'directional',
        direction: [0.55, -0.40, 0.65],
        color: [0.46, 0.65, 0.94],
        intensity: 0.78,
        castsShadow: false,
    });

    // 1. Continental Terrain & Twin-River Delta Water
    sc.createMesh({
        name: 'continental-terrain',
        data: buildContinentalTerrainMesh(),
        roughness: 0.88, metallic: 0.02, castsShadow: true, receivesShadow: true,
    });
    sc.createMesh({
        name: 'river-network',
        data: buildRiverNetworkMesh(),
        roughness: 0.06, metallic: 0.18, castsShadow: false, receivesShadow: true, restless: true,
    });

    // 2. Static Batched Alpine Pine Forest (780 trees) & Canyon Crags (340 rocks)
    scatterAlpineForestAndRocks(sc, geos);

    // 3. Static Sculpted Industrial & Military Facilities (16 sites)
    for (let i = 0; i < SITES.length; i++) {
        const st = SITES[i];
        const y = terrainHeight(st.x, st.z) - 0.08;
        if (st.kind === 'foundry') {
            sc.createMesh({ data: geos.foundryKeep, position: [st.x, y, st.z], roughness: 0.50, metallic: 0.42, castsShadow: true, receivesShadow: true });
            const rad = sc.createMesh({ data: geos.radarDish, position: [st.x, y + 3.7, st.z], roughness: 0.35, metallic: 0.58, castsShadow: false });
            r.radars.push(rad);
            sc.createLight({ type: 'point', position: [st.x, y + 4.8, st.z], color: [0.22, 0.82, 1.0], intensity: 12, range: 18, castsShadow: false });
        } else if (st.kind === 'iron_mine') {
            sc.createMesh({ data: geos.mineRig, position: [st.x, y, st.z], roughness: 0.62, metallic: 0.38, castsShadow: true, receivesShadow: true });
            sc.createLight({ type: 'point', position: [st.x + 1.1, y + 3.8, st.z - 0.5], color: [1.0, 0.50, 0.14], intensity: 10, range: 15, castsShadow: false });
        } else if (st.kind === 'fuel_refinery') {
            sc.createMesh({ data: geos.refineryTower, position: [st.x, y, st.z], roughness: 0.52, metallic: 0.48, castsShadow: true, receivesShadow: true });
            sc.createLight({ type: 'point', position: [st.x, y + 4.0, st.z + 0.6], color: [0.20, 0.85, 0.95], intensity: 9, range: 14, castsShadow: false });
        } else if (st.kind === 'depot') {
            sc.createMesh({ data: geos.depotYard, position: [st.x, y, st.z], roughness: 0.58, metallic: 0.34, castsShadow: true, receivesShadow: true });
        } else {
            sc.createMesh({ data: geos.ridgeBastion, position: [st.x, y, st.z], roughness: 0.62, metallic: 0.28, castsShadow: true, receivesShadow: true });
        }
    }

    // 4. Five Parabolic Steel Arch Bridges + 15 Independent Collapsible Road Deck Segments
    const archGeo = sc.createGeometry(geos.bridgeArch);
    const deckGeo = sc.createGeometry(geos.bridgeDeck);
    for (let b = 0; b < BRIDGES.length; b++) {
        const br = BRIDGES[b];
        sc.createMesh({ geometry: archGeo, position: [br.x, 0.12, br.z], roughness: 0.45, metallic: 0.55, castsShadow: true, receivesShadow: true });
        const segs = [];
        for (let s = 0; s < 3; s++) {
            segs.push(sc.createMesh({
                geometry: deckGeo, position: [br.x + (s - 1) * 2.54, br.deckY - 0.12, br.z],
                roughness: 0.64, metallic: 0.28, castsShadow: false, receivesShadow: true,
            }));
        }
        r.bridgeDecks.push(segs);
    }

    // 5. Dynamic High-FPS Instanced Vehicle, Projectile, Wreck & Flow Batches (11 draw calls for 1,900+ entities!)
    r.batches.tanks      = makeBatch(sc, geos.tank, 360);
    r.batches.skimmers   = makeBatch(sc, geos.skimmer, 220, { roughness: 0.36, metallic: 0.54 });
    r.batches.artillery  = makeBatch(sc, geos.artillery, 140);
    r.batches.convoys    = makeBatch(sc, geos.convoy, 240, { roughness: 0.48, metallic: 0.32 });
    r.batches.harvesters = makeBatch(sc, geos.harvester, 200, { roughness: 0.55, metallic: 0.36 });
    r.batches.engineers  = makeBatch(sc, geos.engineer, 100);
    r.batches.raiders    = makeBatch(sc, geos.raider, 760, { roughness: 0.38, metallic: 0.52 });
    r.batches.mortars    = makeBatch(sc, geos.mortar, 140, { roughness: 0.42, metallic: 0.50 });
    r.batches.shells     = makeBatch(sc, geos.shell, MAX_PROJ, { unlit: true, emissive: 2.6 });
    r.batches.wrecks     = makeBatch(sc, geos.wreck, MAX_WRECKS, { roughness: 0.85, metallic: 0.15 });

    // 6. HDR 3D Particle Systems (fireballs, rising battle/foundry smoke, plasma welding sparks)
    if (typeof sc.createParticles3D === 'function') {
        r.fx.fire = sc.createParticles3D({
            maxParticles: 420, rate: 0, blend: 'additive', space: 'world', autoplay: true,
            lifetime: { min: 0.25, max: 0.68 },
            size: { start: 0.85, end: 2.35 },
            color: { start: [2.6, 1.2, 0.22, 0.95], end: [0.95, 0.16, 0.02, 0.0] },
            velocity: { direction: [0, 1, 0], spread: 120, speed: 3.2, speedSpread: 2.0 },
            gravity: [0, -2.0, 0], drag: 0.94, softness: 0.4,
        });
        r.fx.smoke = sc.createParticles3D({
            maxParticles: 360, rate: 0, blend: 'normal', space: 'world', autoplay: true,
            lifetime: { min: 1.6, max: 3.4 },
            size: { start: 0.85, end: 3.2 },
            color: { start: [0.13, 0.13, 0.15, 0.52], end: [0.22, 0.24, 0.28, 0.0] },
            velocity: { direction: [0.25, 1, -0.1], spread: 34, speed: 1.8, speedSpread: 0.7 },
            gravity: [0.3, 0.5, 0], drag: 0.97, softness: 0.8,
        });
        r.fx.sparks = sc.createParticles3D({
            maxParticles: 320, rate: 0, blend: 'additive', space: 'world', autoplay: true,
            lifetime: { min: 0.22, max: 0.55 },
            size: { start: 0.36, end: 0.08 },
            color: { start: [0.45, 2.3, 2.6, 1.0], end: [0.1, 0.9, 1.4, 0.0] },
            velocity: { direction: [0, 1, 0], spread: 135, speed: 4.8, speedSpread: 2.2 },
            gravity: [0, -7.5, 0], drag: 0.96, softness: 0.2,
        });
    }

    pushCamera(r, 0);
}

function flushBatch(b) {
    if (b.count > 0) {
        b.node.visible = true;
        b.node.setInstances(b.buf.subarray(0, b.count * 16));
    } else {
        b.node.visible = false;
    }
    b.count = 0;
}

export function updateSceneFrame(r, w, dt) {
    if (!r.scene) {
        if (r.fallback2d) drawFallback2D(r.fallback2d, r.canvas, w);
        return;
    }
    pushCamera(r, dt);
    const t = w.time;

    // 1. Rotating Foundry Radars
    for (let i = 0; i < r.radars.length; i++) {
        const a = t * 1.15 + i * 1.7;
        r.radars[i].setRotation(0, Math.sin(a * 0.5), 0, Math.cos(a * 0.5));
    }

    // 2. Five Collapsible Bridge Road Decks
    for (let b = 0; b < w.bridges.length; b++) {
        const br = w.bridges[b];
        const segs = r.bridgeDecks[b];
        const broken = br.hp < BRIDGE_MIN_PASSABLE;
        const dmg = (100 - br.hp) * 0.01;
        for (let s = 0; s < 3; s++) {
            const bx = br.x + (s - 1) * 2.54;
            if (broken) {
                const drop = s === 1 ? -1.45 : -0.68;
                const q = eulerQuat(s === 1 ? 0.26 : -0.08, 0, s === 0 ? -0.32 : (s === 2 ? 0.32 : 0.14));
                segs[s].setPosition(bx, br.deckY - 0.12 + drop, br.z);
                segs[s].setRotation(q[0], q[1], q[2], q[3]);
            } else {
                segs[s].setPosition(bx, br.deckY - 0.12 - dmg * 0.25, br.z);
                segs[s].setRotation(0, 0, 0, 1);
            }
        }
    }

    // 3. Pack all ~1,600 live units into their 8 GPU instanced buffers (zero GC!)
    const u = w.u;
    const B = r.batches;
    for (let i = 0; i < MAX_UNITS; i++) {
        if (!u.alive[i]) continue;
        const role = u.role[i];
        const ux = u.x[i], uz = u.z[i];
        const uy = surfaceHeight(ux, uz);
        const yaw = u.yaw[i];
        const fl = u.flash[i] > 0 ? 1.0 : 0.0;

        if (role === ROLE.TANK && B.tanks.count < B.tanks.cap) {
            // Cyan-steel armored tint; brighter emerald tint when holding high-ground ridge lure!
            const fm = u.formId[i] >= 0 ? w.formations[u.formId[i]] : null;
            const lure = fm && fm.maneuver === 1;
            const cr = fl ? 1.5 : (lure ? 0.20 : 0.22);
            const cg = fl ? 1.2 : (lure ? 0.88 : 0.68);
            const cb = fl ? 0.8 : (lure ? 0.65 : 1.00);
            writeInstance(B.tanks.buf, B.tanks.count++, ux, uy, uz, yaw, 0.95, 0.95, 0.95, cr, cg, cb);
        } else if (role === ROLE.SKIMMER && B.skimmers.count < B.skimmers.cap) {
            const hover = 0.28 + Math.sin(t * 5.2 + i) * 0.08;
            writeInstance(B.skimmers.buf, B.skimmers.count++, ux, uy + hover, uz, yaw, 0.9, 0.9, 0.9, fl ? 1.4 : 0.18, fl ? 1.2 : 0.92, fl ? 0.8 : 0.72);
        } else if (role === ROLE.ARTILLERY && B.artillery.count < B.artillery.cap) {
            writeInstance(B.artillery.buf, B.artillery.count++, ux, uy, uz, yaw, 1.0, 1.0, 1.0, fl ? 1.5 : 0.96, fl ? 1.2 : 0.72, fl ? 0.8 : 0.24);
        } else if (role === ROLE.CONVOY && B.convoys.count < B.convoys.cap) {
            // Visual physical economy: Rust=Iron Ore, Cyan=Fuel, Gold=Live Shells, Slate=Empty return!
            const ct = u.cargoType[i];
            let cr = 0.45, cg = 0.52, cb = 0.60;
            if (ct === CARGO.IRON) { cr = 0.96; cg = 0.46; cb = 0.16; }
            else if (ct === CARGO.FUEL) { cr = 0.20; cg = 0.86; cb = 1.00; }
            else if (ct === CARGO.SHELLS) { cr = 1.00; cg = 0.86; cb = 0.22; }
            writeInstance(B.convoys.buf, B.convoys.count++, ux, uy, uz, yaw, 0.95, 0.95, 0.95, fl ? 1.6 : cr, fl ? 0.5 : cg, fl ? 0.4 : cb);
        } else if (role === ROLE.HARVESTER && B.harvesters.count < B.harvesters.cap) {
            const isIron = u.cargoType[i] === CARGO.IRON;
            writeInstance(B.harvesters.buf, B.harvesters.count++, ux, uy, uz, yaw, 0.92, 0.92, 0.92, isIron ? 0.92 : 0.24, isIron ? 0.54 : 0.78, isIron ? 0.22 : 0.86);
        } else if (role === ROLE.ENGINEER && B.engineers.count < B.engineers.cap) {
            writeInstance(B.engineers.buf, B.engineers.count++, ux, uy, uz, yaw, 0.95, 0.95, 0.95, 0.22, 0.90, 0.92);
        } else if (role === ROLE.RAIDER && B.raiders.count < B.raiders.cap) {
            const sub = u.subKind[i]; // sappers orange-crimson, wolfpacks magenta-red, assault crimson
            const cr = fl ? 1.8 : 0.98;
            const cg = fl ? 1.3 : (sub === 2 ? 0.42 : (sub === 3 ? 0.14 : 0.18));
            const cb = fl ? 0.9 : (sub === 3 ? 0.44 : 0.20);
            writeInstance(B.raiders.buf, B.raiders.count++, ux, uy + 0.08, uz, yaw, 0.95, 0.95, 0.95, cr, cg, cb);
        } else if (role === ROLE.MORTAR && B.mortars.count < B.mortars.cap) {
            writeInstance(B.mortars.buf, B.mortars.count++, ux, uy, uz, yaw, 1.05, 1.05, 1.05, fl ? 1.8 : 0.95, fl ? 1.1 : 0.26, fl ? 0.6 : 0.14);
        }
    }

    // 4. Pack Active 3D Ballistic Shells & Parabolic Mortar/Artillery Arcs
    const p = w.proj;
    for (let i = 0; i < MAX_PROJ && B.shells.count < B.shells.cap; i++) {
        if (!p.active[i]) continue;
        const frac = p.t[i] / Math.max(0.05, p.dur[i]);
        const bx = p.x0[i] + (p.x1[i] - p.x0[i]) * frac;
        const bz = p.z0[i] + (p.z1[i] - p.z0[i]) * frac;
        const arcH = p.kind[i] === 2 ? 7.8 : (p.kind[i] === 1 ? 5.2 : 0.35);
        const by = p.y0[i] + (p.y1[i] - p.y0[i]) * frac + Math.sin(frac * Math.PI) * arcH;
        const yaw = Math.atan2(p.x1[i] - p.x0[i], p.z1[i] - p.z0[i]);
        const isBlue = p.team[i] === 0;
        const sc = p.kind[i] === 2 ? [2.1, 2.1, 2.8] : (p.kind[i] === 1 ? [1.6, 1.6, 3.2] : [0.95, 0.95, 5.2]);
        writeInstance(
            B.shells.buf, B.shells.count++, bx, by, bz, yaw, sc[0], sc[1], sc[2],
            isBlue ? (p.kind[i] === 1 ? 1.2 : 0.45) : 1.4,
            isBlue ? (p.kind[i] === 1 ? 0.95 : 1.15) : 0.35,
            isBlue ? 1.4 : 0.12
        );
    }

    // 5. Pack Salvageable Battlefield Wrecks
    const wr = w.wrecks;
    for (let k = 0; k < MAX_WRECKS && B.wrecks.count < B.wrecks.cap; k++) {
        if (!wr.active[k]) continue;
        writeInstance(B.wrecks.buf, B.wrecks.count++, wr.x[k], surfaceHeight(wr.x[k], wr.z[k]), wr.z[k], wr.yaw[k], 1, 1, 1, 0.75, 0.72, 0.70);
    }

    flushBatch(B.tanks);
    flushBatch(B.skimmers);
    flushBatch(B.artillery);
    flushBatch(B.convoys);
    flushBatch(B.harvesters);
    flushBatch(B.engineers);
    flushBatch(B.raiders);
    flushBatch(B.mortars);
    flushBatch(B.shells);
    flushBatch(B.wrecks);

    // 7. Real HDR 3D Particle Bursts (foundry chimneys, explosions, mortar impacts, bridge welding!)
    if (r.fx.fire && r.fx.smoke && r.fx.sparks) {
        for (let i = 0; i < w.fxEvents.length; i++) {
            const ev = w.fxEvents[i];
            if (ev.kind === 'mortar' || ev.kind === 'blast' || ev.kind === 'arty') {
                r.fx.fire.emit({ count: ev.kind === 'mortar' ? 8 : 5, position: [ev.x, ev.y, ev.z], sizeScale: ev.scale });
                r.fx.smoke.emit({ count: ev.kind === 'mortar' ? 4 : 2, position: [ev.x, ev.y + 0.4, ev.z], sizeScale: ev.scale });
            } else if (ev.kind === 'weld') {
                r.fx.sparks.emit({ count: 7, position: [ev.x, ev.y, ev.z], tint: [0.4, 2.4, 2.8, 1.0] });
            }
        }
        r.fxClock += dt;
        if (r.fxClock >= 0.14) {
            r.fxClock = 0;
            // Living industrial chimney plumes at both Foundries & both Iron Mines
            for (const sId of [0, 1, 2, 4]) {
                const st = SITES[sId];
                const sy = terrainHeight(st.x, st.z) + (sId < 2 ? 4.1 : 3.2);
                r.fx.smoke.emit({ count: 1, position: [st.x + (sId < 2 ? -2.4 : 1.1), sy, st.z - 1.2], sizeScale: 0.95 });
            }
            // Smoke rising from any collapsed bridges
            for (let b = 0; b < w.bridges.length; b++) {
                if (w.bridges[b].hp < BRIDGE_MIN_PASSABLE) {
                    r.fx.smoke.emit({ count: 2, position: [w.bridges[b].x, 0.2, w.bridges[b].z], sizeScale: 1.3 });
                }
            }
        }
    }
}

// Pure-CPU fallback under --no-gpu
function drawFallback2D(ctx, canvas, w) {
    const cw = canvas.width || 640, ch = canvas.height || 400;
    ctx.fillStyle = '#0b1320';
    ctx.fillRect(0, 0, cw, ch);
    const u = w.u;
    for (let i = 0; i < MAX_UNITS; i++) {
        if (!u.alive[i]) continue;
        const px = ((u.x[i] + HALF_W) / (HALF_W * 2)) * cw;
        const py = ((u.z[i] + HALF_H) / (HALF_H * 2)) * ch;
        ctx.fillStyle = u.team[i] === 0 ? '#38bdf8' : '#f43f5e';
        ctx.fillRect(px, py, 2, 2);
    }
}
