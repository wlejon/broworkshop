// scene3d.js — High-FPS Sculpted 3D Alpine Frontier Theater (bro.scene) with
// HDRI golden-hour lighting, AGX tonemap, bloom, instanced pine forests & rocks,
// articulated armored squads with tracking turrets, parabolic mortar fireballs,
// HDR 3D particles, and word-free diegetic ground rings & sweeping order chevrons.

import { ANCHOR_COORDS, RIDGE_OVERLOOK, BRIDGE_MIN_PASSABLE } from '/app/world.js';
import { skyEnvironment } from '/lib/kit/sky.js';
import {
    to3D,
    from3D,
    terrainHeight,
    terrainHeightGrid,
    riverCenterX,
    distToRoad,
    buildTerrainMesh,
    buildRiverWaterMesh,
    buildAllGeometries,
} from '/app/geometry.js';

export { to3D, from3D, terrainHeight, terrainHeightGrid };

const CAM_PRESETS = {
    overview: { pos: [-2.8, 17.5, 20.5], target: [0.6, 0.3, 0.4] },
    span: { pos: [-6.8, 8.8, 10.6], target: [-0.5, 0.45, 0.0] },
    ridge: { pos: [-11.5, 9.2, 6.2], target: [-2.2, 0.6, -1.6] },
    north: { pos: [3.2, 10.5, 4.2], target: [5.0, 0.8, -6.2] },
    quarry: { pos: [7.8, 10.2, 14.5], target: [7.4, 0.5, 5.8] },
};

function seededRand(seed) {
    let s = seed | 0;
    return () => { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) / 4294967296); };
}

function packInstances(list) {
    const arr = new Float32Array(list.length * 16);
    for (let i = 0; i < list.length; i++) {
        const it = list[i];
        const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
        const sx = it.sx, sy = it.sy, sz = it.sz;
        const o = i * 16;
        // Row-major 3x4 affine + RGBA tint
        arr[o + 0] = c * sx;  arr[o + 1] = 0;  arr[o + 2] = s * sz;  arr[o + 3] = it.x;
        arr[o + 4] = 0;       arr[o + 5] = sy; arr[o + 6] = 0;       arr[o + 7] = it.y;
        arr[o + 8] = -s * sx; arr[o + 9] = 0;  arr[o + 10] = c * sz; arr[o + 11] = it.z;
        arr[o + 12] = it.tint[0]; arr[o + 13] = it.tint[1]; arr[o + 14] = it.tint[2]; arr[o + 15] = 1.0;
    }
    return arr;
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

export function createTheaterRenderer(mainCanvas) {
    const r = {
        mainCanvas,
        scene: null,
        fallback2d: null,
        camPreset: 'overview',
        orbitYaw: 0,
        orbitPitch: 0,
        zoom: 1.0,
        camDirty: true,
        fxClock: 0,
        nodes: {
            radarDish: null,
            spanDeck: [],
            spanGlow: null,
            squads: [],     // 3 squads x 3 articulated vehicles { hull, turret? }
            convoys: [],    // 3 sculpted 6x6 trucks
            engineer: null,
            raiders: [],    // 22 pooled assault craft
            mortars: [],    // 6 pooled tripod siege mortars
            shells: [],     // 16 pooled 3D tracers / mortar shells
            selRing: null,
            dangerRing: null,
            ridgeRing: null,
            chevrons: [],   // 12 animated order chevrons on the ground
            fxFire: null,
            fxSmoke: null,
            fxSparks: null,
        },
    };

    try {
        r.scene = mainCanvas.getContext('scene');
    } catch (_) {
        r.scene = null;
    }
    if (!r.scene) {
        r.fallback2d = mainCanvas.getContext('2d');
    } else {
        buildSceneGraph(r);
    }
    return r;
}

function scatterForestAndRocks(sc, geos) {
    const rng = seededRand(4207);
    const [citX, citZ] = to3D(ANCHOR_COORDS.citadel.x, ANCHOR_COORDS.citadel.y);
    const [nthX, nthZ] = to3D(ANCHOR_COORDS.north_pass.x, ANCHOR_COORDS.north_pass.y);
    const [qryX, qryZ] = to3D(ANCHOR_COORDS.iron_quarry.x, ANCHOR_COORDS.iron_quarry.y);
    const [rdgX, rdgZ] = to3D(RIDGE_OVERLOOK.x, RIDGE_OVERLOOK.y);

    const trees = [];
    for (let tries = 0; tries < 950 && trees.length < 175; tries++) {
        const wx = -18.5 + rng() * 37.0;
        const wz = -13.5 + rng() * 27.0;
        const dRiv = Math.abs(wx - riverCenterX(wz));
        if (dRiv < 2.6) continue;
        if (distToRoad(wx, wz) < 1.35) continue;
        if (Math.hypot(wx - citX, wz - citZ) < 3.8) continue;
        if (Math.hypot(wx - nthX, wz - nthZ) < 3.1) continue;
        if (Math.hypot(wx - qryX, wz - qryZ) < 4.6) continue;
        if (Math.hypot(wx - rdgX, wz - rdgZ) < 2.3) continue;
        if (Math.abs(wx + 0.5) < 4.4 && Math.abs(wz) < 2.8) continue; // clear bridge sightline
        const h = terrainHeight(wx, wz);
        if (h < 0.0 || h > 2.35) continue;
        const s = 0.62 + rng() * 0.68;
        const tintG = 0.85 + rng() * 0.35;
        trees.push({ x: wx, y: h - 0.06, z: wz, yaw: rng() * Math.PI * 2, sx: s, sy: s * (0.9 + rng() * 0.35), sz: s, tint: [0.85, tintG, 0.85] });
    }
    if (trees.length > 0 && typeof sc.createInstancedMesh === 'function') {
        sc.createInstancedMesh({
            mesh: geos.pineTree,
            instances: packInstances(trees),
            roughness: 0.88,
            metallic: 0.0,
            castsShadow: true,
            receivesShadow: true,
            staticBatch: true,
        });
    }

    const rocks = [];
    for (let tries = 0; tries < 500 && rocks.length < 85; tries++) {
        const wx = -18.0 + rng() * 36.0;
        const wz = -13.5 + rng() * 27.0;
        const dRiv = Math.abs(wx - riverCenterX(wz));
        const nearGorge = dRiv > 1.3 && dRiv < 3.2 && Math.abs(wz) > 1.7;
        const nearNorth = wz < -6.0 && Math.hypot(wx - nthX, wz - nthZ) > 2.4;
        const nearQuarry = Math.hypot(wx - qryX, wz - qryZ) > 2.6 && Math.hypot(wx - qryX, wz - qryZ) < 4.8;
        if (!nearGorge && !nearNorth && !nearQuarry) continue;
        if (distToRoad(wx, wz) < 1.1) continue;
        const h = terrainHeight(wx, wz);
        const s = 0.45 + rng() * 0.85;
        const v = 0.78 + rng() * 0.35;
        rocks.push({ x: wx, y: h - 0.12, z: wz, yaw: rng() * Math.PI * 2, sx: s * (0.9 + rng() * 0.4), sy: s * (0.65 + rng() * 0.55), sz: s, tint: [v, v, v * 1.04] });
    }
    if (rocks.length > 0 && typeof sc.createInstancedMesh === 'function') {
        sc.createInstancedMesh({
            mesh: geos.rockCrag,
            instances: packInstances(rocks),
            roughness: 0.92,
            metallic: 0.04,
            castsShadow: true,
            receivesShadow: true,
            staticBatch: true,
        });
    }
}

function buildSceneGraph(r) {
    const sc = r.scene;
    const geos = buildAllGeometries();

    // Dramatic Golden-Hour Alpine Valley sky + IBL + AGX filmic tone map + HDR Bloom!
    skyEnvironment(sc, {
        hdri: 'belfast_sunset_puresky',
        intensity: 0.62,
        rotation: 1.9,
        fallbackAmbient: [0.20, 0.23, 0.30],
    });
    if (typeof sc.setToneMap === 'function') sc.setToneMap({ mode: 'agx' });
    if (typeof sc.setExposure === 'function') sc.setExposure({ mode: 'fixed', compensation: -0.06 });
    if (typeof sc.setBloom === 'function') sc.setBloom({ enabled: true, threshold: 0.92, intensity: 0.48 });
    if (typeof sc.setFog === 'function') sc.setFog({ start: 44, end: 118, color: [0.11, 0.14, 0.21] });
    if (typeof sc.setShadowQuality === 'function') sc.setShadowQuality({ pcfTaps: 1 });

    // Primary low golden sun casting crisp static shadows across the gorge and mountains
    sc.createLight({
        type: 'directional',
        direction: [-0.66, -0.54, -0.46],
        color: [1.0, 0.80, 0.56],
        intensity: 4.1,
        castsShadow: true,
    });
    // Cool alpine sky rim fill (shadowless)
    sc.createLight({
        type: 'directional',
        direction: [0.55, -0.42, 0.65],
        color: [0.46, 0.64, 0.92],
        intensity: 0.75,
        castsShadow: false,
    });

    // Subtle localized accent point lights (shadowless -> zero shadow-page cost!)
    const [citX, citZ] = to3D(ANCHOR_COORDS.citadel.x, ANCHOR_COORDS.citadel.y);
    const [qryX, qryZ] = to3D(ANCHOR_COORDS.iron_quarry.x, ANCHOR_COORDS.iron_quarry.y);
    const [nthX, nthZ] = to3D(ANCHOR_COORDS.north_pass.x, ANCHOR_COORDS.north_pass.y);
    sc.createLight({ type: 'point', position: [citX, 3.2, citZ], color: [0.25, 0.82, 1.0], intensity: 4.5, range: 11, castsShadow: false });
    sc.createLight({ type: 'point', position: [qryX + 0.7, 3.0, qryZ - 0.3], color: [1.0, 0.52, 0.14], intensity: 5.5, range: 12, castsShadow: false });
    r.nodes.spanGlow = sc.createLight({ type: 'point', position: [-0.5, 2.2, 0], color: [0.25, 0.85, 1.0], intensity: 3.2, range: 9, castsShadow: false });

    // 1. Sculpted Valley Heightfield Terrain + Shimmering River Water
    sc.createMesh({
        name: 'valley-terrain',
        data: buildTerrainMesh(),
        roughness: 0.88,
        metallic: 0.02,
        castsShadow: true,
        receivesShadow: true,
    });
    sc.createMesh({
        name: 'valley-river',
        data: buildRiverWaterMesh(),
        roughness: 0.06,
        metallic: 0.18,
        castsShadow: false,
        receivesShadow: true,
        restless: true,
    });

    // 2. Instanced Pine Forest & Canyon Boulders (2 static batched draw calls!)
    scatterForestAndRocks(sc, geos);

    // 3. Sculpted Stronghold Architecture (all static -> cached shadow pages drawn ONCE!)
    sc.createMesh({
        name: 'citadel-keep',
        data: geos.citadelKeep,
        position: [citX, terrainHeight(citX, citZ) - 0.05, citZ],
        roughness: 0.52, metallic: 0.35, castsShadow: true, receivesShadow: true,
    });
    r.nodes.radarDish = sc.createMesh({
        name: 'citadel-radar',
        data: geos.radarDish,
        position: [citX, terrainHeight(citX, citZ) + 2.15, citZ],
        roughness: 0.4, metallic: 0.55, castsShadow: false,
    });

    sc.createMesh({
        name: 'north-bastion',
        data: geos.bastionFort,
        position: [nthX, terrainHeight(nthX, nthZ) - 0.05, nthZ],
        roughness: 0.64, metallic: 0.25, castsShadow: true, receivesShadow: true,
    });

    sc.createMesh({
        name: 'quarry-refinery',
        data: geos.quarryRefinery,
        position: [qryX, terrainHeight(qryX, qryZ) - 0.05, qryZ],
        roughness: 0.58, metallic: 0.38, castsShadow: true, receivesShadow: true,
    });

    // Steel Arch River Bridge + 3 independent collapsible deck spans
    sc.createMesh({
        name: 'river-bridge-arch',
        data: geos.bridgeArch,
        position: [-0.5, 0.12, 0],
        roughness: 0.45, metallic: 0.55, castsShadow: true, receivesShadow: true,
    });
    const deckGeo = typeof sc.createGeometry === 'function' ? sc.createGeometry(geos.bridgeDeck) : null;
    for (let i = 0; i < 3; i++) {
        r.nodes.spanDeck.push(sc.createMesh({
            ...(deckGeo ? { geometry: deckGeo } : { data: geos.bridgeDeck }),
            position: [-1.52 + i * 1.02, 0.26, 0],
            roughness: 0.65, metallic: 0.28, castsShadow: false, receivesShadow: true,
        }));
    }

    // 4. Shared Vehicle Geometries (dynamic units have castsShadow: false -> ZERO shadow page thrash!)
    const mkGeo = (d) => (typeof sc.createGeometry === 'function' ? { geometry: sc.createGeometry(d) } : { data: d });
    const gTankHull = mkGeo(geos.tankHull), gTankTur = mkGeo(geos.tankTurret);
    const gRanger = mkGeo(geos.rangerHull);
    const gArtyHull = mkGeo(geos.artyHull), gArtyTur = mkGeo(geos.artyTurret);
    const gConvoy = mkGeo(geos.convoyTruck);
    const gRaider = mkGeo(geos.raiderHull);
    const gMortar = mkGeo(geos.mortarHull);
    const gRing = mkGeo(geos.groundRing);
    const gChev = mkGeo(geos.orderChevron);
    const gShell = mkGeo(geos.shellGeo);

    // 3 Friendly Squads (each 3 distinct vehicles in tactical wedge formation!)
    for (let i = 0; i < 3; i++) {
        const units = [];
        for (let u = 0; u < 3; u++) {
            const s = u === 0 ? 0.96 : 0.78;
            if (i === 0) {
                const hull = sc.createMesh({ ...gTankHull, scale: [s, s, s], roughness: 0.42, metallic: 0.48, castsShadow: false, receivesShadow: true });
                const turret = sc.createMesh({ ...gTankTur, scale: [s, s, s], roughness: 0.38, metallic: 0.52, castsShadow: false, receivesShadow: true });
                units.push({ hull, turret, yOff: 0.28 * s });
            } else if (i === 1) {
                const hull = sc.createMesh({ ...gRanger, scale: [s, s, s], roughness: 0.36, metallic: 0.55, castsShadow: false, receivesShadow: true });
                units.push({ hull, turret: null, yOff: 0 });
            } else {
                const hull = sc.createMesh({ ...gArtyHull, scale: [s, s, s], roughness: 0.46, metallic: 0.45, castsShadow: false, receivesShadow: true });
                const turret = sc.createMesh({ ...gArtyTur, scale: [s, s, s], roughness: 0.42, metallic: 0.48, castsShadow: false, receivesShadow: true });
                units.push({ hull, turret, yOff: 0.25 * s });
            }
        }
        r.nodes.squads.push(units);
    }

    // 3 Armored 6x6 Supply Convoy Trucks
    for (let i = 0; i < 3; i++) {
        r.nodes.convoys.push(sc.createMesh({
            ...gConvoy, scale: [0.95, 0.95, 0.95], roughness: 0.48, metallic: 0.35, castsShadow: false, receivesShadow: true,
        }));
    }

    // Bridge Engineer Crane Rig
    r.nodes.engineer = sc.createMesh({
        data: geos.engineerRig, scale: [0.95, 0.95, 0.95], roughness: 0.45, metallic: 0.45, castsShadow: false, receivesShadow: true,
    });

    // Pooled Enemy Assault Raiders & Heavy Tripod Siege Mortars (hidden via visible=false!)
    for (let i = 0; i < 22; i++) {
        r.nodes.raiders.push(sc.createMesh({
            ...gRaider, scale: [0.88, 0.88, 0.88], roughness: 0.38, metallic: 0.52, castsShadow: false, visible: false,
        }));
    }
    for (let i = 0; i < 6; i++) {
        r.nodes.mortars.push(sc.createMesh({
            ...gMortar, scale: [1.05, 1.05, 1.05], roughness: 0.42, metallic: 0.5, castsShadow: false, visible: false,
        }));
    }

    // Pooled Glowing 3D Projectiles & Tracer Bolts (unlit + HDR emissive for bloom!)
    for (let i = 0; i < 16; i++) {
        r.nodes.shells.push(sc.createMesh({
            ...gShell, unlit: true, emissive: 2.8, emissiveColor: '#fbbf24', castsShadow: false, visible: false,
        }));
    }

    // 5. Word-Free Diegetic 3D Tactical Ground Signifiers (vertexColorTint: true for rich saturated hues!)
    r.nodes.selRing = sc.createMesh({
        ...gRing, color: '#facc15', emissive: 0.95, emissiveColor: '#facc15', vertexColorTint: true, unlit: true, castsShadow: false, scale: [1.5, 1, 1.5],
    });
    r.nodes.dangerRing = sc.createMesh({
        ...gRing, color: '#f43f5e', emissive: 1.25, emissiveColor: '#f43f5e', vertexColorTint: true, unlit: true, castsShadow: false, position: [-0.5, 0.36, 0], scale: [2.2, 1, 2.2], visible: false,
    });
    const [rdgX, rdgZ] = to3D(RIDGE_OVERLOOK.x, RIDGE_OVERLOOK.y);
    r.nodes.ridgeRing = sc.createMesh({
        ...gRing, color: '#10b981', emissive: 1.15, emissiveColor: '#10b981', vertexColorTint: true, unlit: true, castsShadow: false, position: [rdgX, terrainHeight(rdgX, rdgZ) + 0.08, rdgZ], scale: [1.9, 1, 1.9], visible: false,
    });
    for (let i = 0; i < 12; i++) {
        r.nodes.chevrons.push(sc.createMesh({
            ...gChev, color: '#38bdf8', emissive: 1.0, emissiveColor: '#38bdf8', vertexColorTint: true, unlit: true, castsShadow: false, scale: [0.55, 1, 0.55], visible: false,
        }));
    }

    // 6. Real HDR 3D Particle Systems (fireballs, rising battle smoke, welding/crossfire sparks!)
    if (typeof sc.createParticles3D === 'function') {
        r.nodes.fxFire = sc.createParticles3D({
            maxParticles: 240, rate: 0, blend: 'additive', space: 'world', autoplay: true,
            lifetime: { min: 0.25, max: 0.65 },
            size: { start: 0.55, end: 1.45 },
            color: { start: [2.4, 1.15, 0.22, 0.95], end: [0.9, 0.15, 0.02, 0.0] },
            velocity: { direction: [0, 1, 0], spread: 110, speed: 2.2, speedSpread: 1.4 },
            gravity: [0, -1.6, 0], drag: 0.94, softness: 0.35,
        });
        r.nodes.fxSmoke = sc.createParticles3D({
            maxParticles: 220, rate: 0, blend: 'normal', space: 'world', autoplay: true,
            lifetime: { min: 1.2, max: 2.6 },
            size: { start: 0.45, end: 1.85 },
            color: { start: [0.14, 0.14, 0.16, 0.58], end: [0.22, 0.24, 0.28, 0.0] },
            velocity: { direction: [0.2, 1, -0.1], spread: 36, speed: 1.35, speedSpread: 0.5 },
            gravity: [0.25, 0.45, 0], drag: 0.97, softness: 0.6,
        });
        r.nodes.fxSparks = sc.createParticles3D({
            maxParticles: 220, rate: 0, blend: 'additive', space: 'world', autoplay: true,
            lifetime: { min: 0.22, max: 0.55 },
            size: { start: 0.24, end: 0.06 },
            color: { start: [0.5, 2.2, 2.4, 1.0], end: [0.1, 0.9, 1.4, 0.0] },
            velocity: { direction: [0, 1, 0], spread: 130, speed: 3.6, speedSpread: 1.6 },
            gravity: [0, -6.5, 0], drag: 0.96, softness: 0.15,
        });
    }

    applyCamera(r);
}

export function setCameraPreset(r, preset) {
    if (!CAM_PRESETS[preset]) return;
    r.camPreset = preset;
    r.orbitYaw = 0;
    r.orbitPitch = 0;
    r.zoom = 1.0;
    r.camDirty = true;
    applyCamera(r);
}

export function orbitCamera(r, dYaw, dPitch, dZoom) {
    r.orbitYaw += dYaw;
    r.orbitPitch = Math.max(-0.42, Math.min(0.42, r.orbitPitch + dPitch));
    r.zoom = Math.max(0.50, Math.min(1.85, r.zoom * (dZoom || 1)));
    r.camDirty = true;
    applyCamera(r);
}

function applyCamera(r) {
    if (!r.scene || !r.camDirty) return;
    r.camDirty = false;
    const base = CAM_PRESETS[r.camPreset] || CAM_PRESETS.overview;
    const tx = base.target[0], ty = base.target[1], tz = base.target[2];
    const ox = (base.pos[0] - tx) * r.zoom;
    const oy = (base.pos[1] - ty) * r.zoom * (1 + r.orbitPitch * 0.55);
    const oz = (base.pos[2] - tz) * r.zoom;
    const c = Math.cos(r.orbitYaw), s = Math.sin(r.orbitYaw);
    r.scene.setCamera({
        position: [tx + ox * c - oz * s, Math.max(3.5, ty + oy), tz + ox * s + oz * c],
        target: [tx, ty, tz],
        fov: 40,
    });
}

export function projectWorld(r, gx, gy, yLift) {
    if (!r.mainCanvas) return null;
    const cw = r.mainCanvas.clientWidth || r.mainCanvas.width || 640;
    const ch = r.mainCanvas.clientHeight || r.mainCanvas.height || 400;
    if (r.scene && typeof r.scene.projectLocal === 'function') {
        const [wx, wz] = to3D(gx, gy);
        const y = terrainHeightGrid(gx, gy) + (yLift || 0.8);
        const p = r.scene.projectLocal(wx, y, wz);
        if (!p || p.behind) return null;
        return { x: p.x, y: p.y };
    }
    return { x: (gx / 64) * cw, y: (gy / 44) * ch };
}

export function pickEntityAt(r, world, cssX, cssY) {
    if (!r.mainCanvas) return null;
    let gx = null, gy = null;
    if (r.scene && typeof r.scene.unprojectLocal === 'function') {
        const ray = r.scene.unprojectLocal(cssX, cssY);
        if (ray && ray.dir) {
            const dy = ray.dir[1];
            if (Math.abs(dy) > 1e-4) {
                const denom = dy !== 0 ? dy : 1.0;
                const t = (0.45 - ray.origin[1]) / denom;
                if (t > 0) {
                    const pt = from3D(ray.origin[0] + ray.dir[0] * t, ray.origin[2] + ray.dir[2] * t);
                    gx = pt.x; gy = pt.y;
                }
            }
        }
    } else {
        const cw = Math.max(1, r.mainCanvas.clientWidth || r.mainCanvas.width || 640);
        const ch = Math.max(1, r.mainCanvas.clientHeight || r.mainCanvas.height || 400);
        gx = (cssX / cw) * 64;
        gy = (cssY / ch) * 44;
    }
    if (gx == null) return null;

    let best = null, bestD = 5.4;
    for (const sq of world.squads) {
        const d = Math.hypot(sq.x - gx, sq.y - gy);
        if (d < bestD) { bestD = d; best = { type: 'squad', key: sq.id }; }
    }
    for (const [key, pt] of Object.entries(ANCHOR_COORDS)) {
        const d = Math.hypot(pt.x - gx, pt.y - gy);
        if (d < bestD) { bestD = d; best = { type: 'sector', key }; }
    }
    return best;
}

function setTransform(node, x, y, z, yaw) {
    node.setPosition(x, y, z);
    if (yaw !== undefined) {
        node.setRotation(0, Math.sin(yaw * 0.5), 0, Math.cos(yaw * 0.5));
    }
}

export function updateSceneFrame(r, world, dt) {
    if (!r.scene) {
        if (r.fallback2d) drawFallback2D(r.fallback2d, r.mainCanvas, world);
        return;
    }
    const t = world.time;

    // 1. Rotating Citadel Radar Dish
    if (r.nodes.radarDish) {
        const ang = t * 1.1;
        r.nodes.radarDish.setRotation(0, Math.sin(ang * 0.5), 0, Math.cos(ang * 0.5));
    }

    // 2. Destructible Bridge Spans (fracture & tilt dramatically into the gorge!)
    const broken = world.spanPct < BRIDGE_MIN_PASSABLE;
    const dmg = 1 - world.spanPct / 100;
    for (let i = 0; i < r.nodes.spanDeck.length; i++) {
        const deck = r.nodes.spanDeck[i];
        const bx = -1.52 + i * 1.02;
        if (broken) {
            const drop = i === 1 ? -0.92 : -0.45;
            const tiltZ = i === 0 ? -0.28 : (i === 2 ? 0.28 : 0.16);
            const tiltX = i === 1 ? 0.22 : -0.08;
            deck.setPosition(bx, 0.26 + drop, 0);
            const q = eulerQuat(tiltX, 0, tiltZ);
            deck.setRotation(q[0], q[1], q[2], q[3]);
        } else {
            deck.setPosition(bx, 0.26 - dmg * 0.14, 0);
            deck.setRotation(0, 0, 0, 1);
        }
    }

    // 3. Articulated Friendly Squads (conforming to terrain height + rotating turrets!)
    const offsets = [[0.55, 0], [-0.45, -0.58], [-0.45, 0.58]];
    for (let i = 0; i < world.squads.length; i++) {
        const sq = world.squads[i];
        const units = r.nodes.squads[i];
        const [wx, wz] = to3D(sq.x, sq.y);
        const yaw = Math.atan2(Math.cos(sq.heading), Math.sin(sq.heading));
        const c = Math.cos(sq.heading), s = Math.sin(sq.heading);
        for (let u = 0; u < 3; u++) {
            const ox = offsets[u][0] * c - offsets[u][1] * s;
            const oz = offsets[u][0] * s + offsets[u][1] * c;
            const ux = wx + ox, uz = wz + oz;
            const uy = terrainHeight(ux, uz);
            const bob = i === 1 ? (0.14 + Math.sin(t * 4.5 + u) * 0.05) : 0.0;
            setTransform(units[u].hull, ux, uy + bob, uz, yaw);
            if (units[u].turret) {
                setTransform(units[u].turret, ux, uy + units[u].yOff, uz, yaw);
            }
        }
    }

    // 4. Armored 6x6 Convoys & Engineer Crane Rig
    for (let i = 0; i < world.convoys.length; i++) {
        const cv = world.convoys[i];
        const node = r.nodes.convoys[i];
        const [wx, wz] = to3D(cv.x, cv.y);
        const uy = terrainHeightGrid(cv.x, cv.y);
        const yaw = Math.atan2(Math.cos(cv.heading), Math.sin(cv.heading));
        setTransform(node, wx, uy + (cv.state === 'ambushed' ? Math.sin(t * 14) * 0.05 : 0), wz, yaw);
    }
    {
        const [ex, ez] = to3D(world.engineer.x, world.engineer.y);
        const ey = terrainHeightGrid(world.engineer.x, world.engineer.y);
        setTransform(r.nodes.engineer, ex, ey, ez, Math.PI * 0.5);
    }

    // 5. Enemy Raiders & Tripod Siege Mortars (distinct pools + visible toggle!)
    let rIdx = 0, mIdx = 0;
    let hasMortars = false;
    for (let i = 0; i < world.raiders.length; i++) {
        const rd = world.raiders[i];
        if (!rd || rd.hp <= 0) continue;
        const [wx, wz] = to3D(rd.x, rd.y);
        const uy = terrainHeightGrid(rd.x, rd.y);
        const yaw = Math.atan2(-1, 0); // face west toward frontier
        if (rd.kind === 'mortar') {
            hasMortars = true;
            if (mIdx < r.nodes.mortars.length) {
                const n = r.nodes.mortars[mIdx++];
                n.visible = true;
                setTransform(n, wx, uy, wz, yaw);
            }
        } else if (rIdx < r.nodes.raiders.length) {
            const n = r.nodes.raiders[rIdx++];
            n.visible = true;
            setTransform(n, wx, uy + 0.06 + Math.sin(t * 6 + i) * 0.04, wz, yaw);
        }
    }
    for (let i = rIdx; i < r.nodes.raiders.length; i++) if (r.nodes.raiders[i].visible) r.nodes.raiders[i].visible = false;
    for (let i = mIdx; i < r.nodes.mortars.length; i++) if (r.nodes.mortars[i].visible) r.nodes.mortars[i].visible = false;

    // 6. Glowing 3D Parabolic Mortar Shells & Direct Fire Tracers
    let shIdx = 0;
    for (let i = 0; i < world.tracers.length && shIdx < r.nodes.shells.length; i++) {
        const tr = world.tracers[i];
        const n = r.nodes.shells[shIdx++];
        const [x0, z0] = to3D(tr.x0, tr.y0);
        const [x1, z1] = to3D(tr.x1, tr.y1);
        const y0 = terrainHeightGrid(tr.x0, tr.y0) + 0.55;
        const y1 = terrainHeightGrid(tr.x1, tr.y1) + 0.45;
        const speed = tr.kind === 'mortar' ? 1.85 : 5.2;
        const frac = (t * speed + i * 0.27) % 1;
        const bx = x0 + (x1 - x0) * frac;
        const bz = z0 + (z1 - z0) * frac;
        const arc = tr.kind === 'mortar' ? Math.sin(frac * Math.PI) * 3.8 : (tr.kind === 'artillery' ? Math.sin(frac * Math.PI) * 2.1 : 0.12);
        const by = y0 + (y1 - y0) * frac + arc;
        const yaw = Math.atan2(x1 - x0, z1 - z0);
        n.visible = true;
        setTransform(n, bx, by, bz, yaw);
        const sc = tr.kind === 'mortar' ? [1.8, 1.8, 2.2] : [0.9, 0.9, 5.5];
        n.setScale(sc[0], sc[1], sc[2]);
    }
    for (let i = shIdx; i < r.nodes.shells.length; i++) if (r.nodes.shells[i].visible) r.nodes.shells[i].visible = false;

    // 7. Word-Free Diegetic 3D Ground Rings & Animated Order Chevrons
    const sel = world.selection || { type: 'squad', key: 'a' };
    if (r.nodes.selRing) {
        let sx = 0, sz = 0, sy = 0.2, scR = 1.6;
        if (sel.type === 'squad') {
            const sq = world.squads.find((s) => s.id === sel.key) || world.squads[0];
            [sx, sz] = to3D(sq.x, sq.y); sy = terrainHeightGrid(sq.x, sq.y) + 0.08; scR = 1.5;
        } else {
            const pt = ANCHOR_COORDS[sel.key] || ANCHOR_COORDS.river_span;
            [sx, sz] = to3D(pt.x, pt.y); sy = terrainHeightGrid(pt.x, pt.y) + 0.1; scR = 2.5;
        }
        const pulse = 1.0 + Math.sin(t * 5) * 0.06;
        r.nodes.selRing.setPosition(sx, sy, sz);
        r.nodes.selRing.setScale(scR * pulse, 1, scR * pulse);
    }

    // Pulsing crimson mortar danger ring on the bridge when mortars are shelling!
    if (r.nodes.dangerRing) {
        r.nodes.dangerRing.visible = hasMortars;
        if (hasMortars) {
            const p = 2.0 + Math.sin(t * 7.5) * 0.28;
            r.nodes.dangerRing.setScale(p, 1, p);
        }
    }

    // Glowing emerald Ridge Crossfire zone ring when Vanguard executes Fall Back & Lure!
    const vg = world.squads[0];
    const lureOn = vg.order === 'fall_back_lure';
    if (r.nodes.ridgeRing) {
        r.nodes.ridgeRing.visible = lureOn;
        if (lureOn) {
            const p = 1.85 + Math.sin(t * 4.5) * 0.14;
            r.nodes.ridgeRing.setScale(p, 1, p);
        }
    }

    // Animated marching ground chevrons along each squad's active tactical movement vector
    let cIdx = 0;
    for (const sq of world.squads) {
        const [x0, z0] = to3D(sq.x, sq.y);
        const [x1, z1] = to3D(sq.tx, sq.ty);
        const dist = Math.hypot(x1 - x0, z1 - z0);
        if (dist < 0.8) continue;
        const yaw = Math.atan2(x1 - x0, z1 - z0);
        const nChev = Math.min(4, Math.max(2, Math.floor(dist / 1.4)));
        for (let k = 0; k < nChev && cIdx < r.nodes.chevrons.length; k++) {
            const ch = r.nodes.chevrons[cIdx++];
            const u = ((k / nChev) + t * 0.55) % 1;
            const cx = x0 + (x1 - x0) * u;
            const cz = z0 + (z1 - z0) * u;
            const cy = terrainHeight(cx, cz) + 0.12;
            ch.visible = true;
            setTransform(ch, cx, cy, cz, yaw);
        }
    }
    for (let i = cIdx; i < r.nodes.chevrons.length; i++) if (r.nodes.chevrons[i].visible) r.nodes.chevrons[i].visible = false;

    // 8. Real HDR 3D Particle Emissions (throttled cleanly to ~12 Hz)
    r.fxClock += dt;
    if (r.fxClock >= 0.085) {
        r.fxClock = 0;
        // Quarry smelter stack smoke (always alive!)
        const [qx, qz] = to3D(ANCHOR_COORDS.iron_quarry.x, ANCHOR_COORDS.iron_quarry.y);
        if (r.nodes.fxSmoke) {
            r.nodes.fxSmoke.emit({ count: 2, position: [qx + 0.75, terrainHeight(qx, qz) + 2.1, qz - 0.35], speed: 1.1, sizeScale: 0.9 });
        }
        // Mortar fireballs & battle smoke on active impacts
        for (let i = 0; i < Math.min(4, world.tracers.length); i++) {
            const tr = world.tracers[i];
            const [tx, tz] = to3D(tr.x1, tr.y1);
            const ty = terrainHeightGrid(tr.x1, tr.y1) + 0.45;
            if (tr.kind === 'mortar') {
                if (r.nodes.fxFire) r.nodes.fxFire.emit({ count: 7, position: [tx, ty, tz], speed: 2.8, sizeScale: 1.25 });
                if (r.nodes.fxSmoke) r.nodes.fxSmoke.emit({ count: 4, position: [tx, ty + 0.3, tz], speed: 1.5, sizeScale: 1.2 });
            } else if (tr.kind === 'friendly' && lureOn && r.nodes.fxSparks) {
                r.nodes.fxSparks.emit({ count: 4, position: [tx, ty, tz], speed: 3.4, tint: [0.3, 2.5, 1.4, 1.0] });
            }
        }
        // Sabotaged bridge burning smoke
        if (broken && r.nodes.fxSmoke) {
            r.nodes.fxSmoke.emit({ count: 4, position: [-0.5, 0.2, 0], speed: 1.4, sizeScale: 1.4 });
        }
        // Engineer welding plasma sparks at the bridge
        if (world.engineer.repairing && r.nodes.fxSparks) {
            const [ex, ez] = to3D(world.engineer.x, world.engineer.y);
            r.nodes.fxSparks.emit({ count: 6, position: [ex + 0.5, 0.95, ez], speed: 3.8, tint: [0.4, 2.2, 2.8, 1.0] });
        }
        // Ambushed convoy fire/smoke
        for (const cv of world.convoys) {
            if (cv.state === 'ambushed') {
                const [cx, cz] = to3D(cv.x, cv.y);
                const cy = terrainHeightGrid(cv.x, cv.y) + 0.4;
                if (r.nodes.fxFire) r.nodes.fxFire.emit({ count: 3, position: [cx, cy, cz], speed: 1.6, sizeScale: 0.7 });
                if (r.nodes.fxSmoke) r.nodes.fxSmoke.emit({ count: 2, position: [cx, cy + 0.2, cz], speed: 1.2, sizeScale: 0.9 });
            }
        }
    }
}

// Pure-CPU fallback under --no-gpu
function drawFallback2D(ctx, canvas, world) {
    const w = canvas.width || 640, h = canvas.height || 400;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    const sx = w / 64, sy = h / 44;
    ctx.fillStyle = '#0e4f78';
    ctx.fillRect(29 * sx, 0, 4 * sx, h);
    for (const sq of world.squads) {
        ctx.fillStyle = sq.color;
        ctx.beginPath(); ctx.arc(sq.x * sx, sq.y * sy, 6, 0, Math.PI * 2); ctx.fill();
    }
    for (const rd of world.raiders) {
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath(); ctx.arc(rd.x * sx, rd.y * sy, 4, 0, Math.PI * 2); ctx.fill();
    }
}
