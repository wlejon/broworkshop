// scene3d.js — Rich Shadowed 3D Vulkan Tactical Theater (bro.scene) with
// roads, fortified strongholds, articulated truss bridge, 3-unit squad wedges,
// multi-truck convoys, 3D combat bolts, world-to-screen projection, and
// 3D click picking (with clean 2D fallback under --no-gpu).

import { MAP_W, MAP_H, RIVER_X, SPAN_Y, ANCHOR_COORDS, RIDGE_OVERLOOK, ROADS, BRIDGE_MIN_PASSABLE } from '/app/world.js';

const CAM_PRESETS = {
    overview: { pos: [-2.5, 21.5, 22.5], target: [0.5, 0.2, 0.8] },
    span: { pos: [-5.5, 10.5, 11.5], target: [-0.4, 0.4, 0.0] },
    north: { pos: [4.0, 11.5, 4.5], target: [5.0, 0.5, -6.2] },
    quarry: { pos: [7.5, 11.5, 16.5], target: [7.2, 0.5, 5.8] },
};

export function to3D(gx, gy) {
    return [(gx - MAP_W * 0.5) * 0.5, (gy - MAP_H * 0.5) * 0.5];
}

export function from3D(wx, wz) {
    return { x: wx / 0.5 + MAP_W * 0.5, y: wz / 0.5 + MAP_H * 0.5 };
}

export function createTheaterRenderer(mainCanvas, radarCanvas) {
    const r = {
        mainCanvas,
        radarCanvas,
        scene: null,
        fallback2d: null,
        radarCtx: radarCanvas ? radarCanvas.getContext('2d') : null,
        camPreset: 'overview',
        orbitYaw: 0,
        orbitPitch: 0,
        zoom: 1.0,
        nodes: {
            spanDeck: [],
            spanGlow: null,
            beacons: {},
            squads: [],    // 3 squads x 3 wedge units each
            convoys: [],   // 3 convoys x { cab, bed }
            engineer: null,
            raiders: [],   // 28 pooled raider/mortar meshes
            bolts: [],     // 12 pooled 3D tracer/mortar beams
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

function addBox(sc, color, pos, scale, extra) {
    return sc.createMesh({
        mesh: 'box',
        color,
        position: pos,
        scale,
        roughness: 0.78,
        castsShadow: true,
        receivesShadow: true,
        ...(extra || {}),
    });
}

function addRoadSegment(sc, p0, p1) {
    const [x0, z0] = to3D(p0.x, p0.y);
    const [x1, z1] = to3D(p1.x, p1.y);
    const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    sc.createMesh({
        mesh: 'box',
        color: '#253142',
        position: [mx, 0.02, mz],
        scale: [1.05, 0.05, len + 0.5],
        rotation: [0, Math.sin(yaw * 0.5), 0, Math.cos(yaw * 0.5)],
        roughness: 0.9,
        receivesShadow: true,
    });
}

function buildSceneGraph(r) {
    const sc = r.scene;
    sc.setAmbient(0.22, 0.27, 0.35);
    sc.createLight({
        type: 'directional',
        direction: [-0.55, -1.0, -0.42],
        color: [1.0, 0.94, 0.84],
        intensity: 2.9,
        castsShadow: true,
    });
    sc.createLight({ type: 'point', position: [-10.5, 4.5, 0], color: [0.30, 0.78, 1.0], intensity: 4.0, range: 16 });
    sc.createLight({ type: 'point', position: [7.5, 4.0, 6.0], color: [1.0, 0.62, 0.22], intensity: 3.6, range: 14 });
    r.nodes.spanGlow = sc.createLight({ type: 'point', position: [-0.5, 2.5, 0], color: [0.28, 0.85, 1.0], intensity: 3.2, range: 12 });

    // Terrain plateaus & stepped river gorge
    addBox(sc, '#1c2430', [-9.2, -0.45, 0], [15.4, 0.9, 23.0], { castsShadow: false });
    addBox(sc, '#21272e', [8.2, -0.45, 0], [15.4, 0.9, 23.0], { castsShadow: false });
    // Steep canyon embankments
    addBox(sc, '#303946', [-1.8, -0.30, -6.4], [0.9, 0.8, 10.2]);
    addBox(sc, '#303946', [-1.8, -0.30, 6.4], [0.9, 0.8, 10.2]);
    addBox(sc, '#303946', [0.8, -0.30, -6.4], [0.9, 0.8, 10.2]);
    addBox(sc, '#303946', [0.8, -0.30, 6.4], [0.9, 0.8, 10.2]);
    // Deep reflective river water
    sc.createMesh({
        mesh: 'box',
        color: '#0e4f78',
        emissive: 0.28,
        emissiveColor: '#166ca1',
        position: [-0.5, -0.68, 0],
        scale: [3.1, 0.28, 23.0],
        roughness: 0.2,
        receivesShadow: true,
    });

    // Paved frontier supply roads
    for (const poly of ROADS) {
        for (let i = 0; i < poly.length - 1; i++) addRoadSegment(sc, poly[i], poly[i + 1]);
    }

    // Western Ridge Overlook (crossfire parapet for Fall Back & Lure!)
    const [rx, rz] = to3D(RIDGE_OVERLOOK.x, RIDGE_OVERLOOK.y);
    addBox(sc, '#344154', [rx, 0.35, rz], [3.4, 0.7, 2.4]);
    addBox(sc, '#4a5c74', [rx + 1.4, 0.82, rz], [0.35, 0.45, 2.1]);

    // Northern mountain cliffs flanking North Pass
    addBox(sc, '#2e3542', [2.2, 1.15, -9.2], [4.2, 2.3, 3.2]);
    addBox(sc, '#394150', [10.0, 1.25, -8.5], [4.8, 2.5, 3.6]);
    addBox(sc, '#272f3c', [6.2, 0.55, -10.5], [4.0, 1.1, 1.8]);

    // Quarry stepped terraces & ore furnace
    const [qx, qz] = to3D(ANCHOR_COORDS.iron_quarry.x, ANCHOR_COORDS.iron_quarry.y);
    addBox(sc, '#4b3728', [qx, 0.16, qz], [5.8, 0.32, 4.4]);
    addBox(sc, '#634631', [qx + 1.4, 0.45, qz + 0.9], [2.0, 0.48, 1.6]);
    addBox(sc, '#b45309', [qx - 1.5, 0.7, qz - 1.1], [0.9, 1.1, 0.9], { emissive: 0.5, emissiveColor: '#f59e0b' });

    // Articulated River Bridge (stone abutments + truss towers + 3 collapsible deck spans)
    addBox(sc, '#475569', [-2.1, 0.18, 0], [0.9, 0.55, 2.5]);
    addBox(sc, '#475569', [1.1, 0.18, 0], [0.9, 0.55, 2.5]);
    addBox(sc, '#64748b', [-1.8, 1.0, -1.1], [0.22, 1.5, 0.22]);
    addBox(sc, '#64748b', [-1.8, 1.0, 1.1], [0.22, 1.5, 0.22]);
    addBox(sc, '#64748b', [0.8, 1.0, -1.1], [0.22, 1.5, 0.22]);
    addBox(sc, '#64748b', [0.8, 1.0, 1.1], [0.22, 1.5, 0.22]);
    addBox(sc, '#64748b', [-0.5, 1.72, -1.1], [2.8, 0.16, 0.18]);
    addBox(sc, '#64748b', [-0.5, 1.72, 1.1], [2.8, 0.16, 0.18]);
    for (let i = 0; i < 3; i++) {
        r.nodes.spanDeck.push(addBox(sc, '#5d6e82', [-1.4 + i * 0.9, 0.12, 0], [0.88, 0.22, 2.1], {
            emissive: 0.2, emissiveColor: '#38bdf8',
        }));
    }

    // 4 Stronghold Fortifications + Supply-Level Beacons
    const beaconColors = {
        citadel: '#38bdf8',
        north_pass: '#f59e0b',
        river_span: '#2dd4bf',
        iron_quarry: '#fb923c',
    };
    for (const [key, pt] of Object.entries(ANCHOR_COORDS)) {
        const [wx, wz] = to3D(pt.x, pt.y);
        if (key === 'citadel') {
            addBox(sc, '#2d3a4f', [wx, 0.42, wz], [2.8, 0.84, 2.8]);
            addBox(sc, '#3f516c', [wx, 1.05, wz], [1.7, 0.55, 1.7]);
            addBox(sc, '#475569', [wx - 1.2, 0.85, wz - 1.2], [0.55, 1.7, 0.55]);
            addBox(sc, '#475569', [wx - 1.2, 0.85, wz + 1.2], [0.55, 1.7, 0.55]);
        } else if (key !== 'river_span') {
            addBox(sc, '#334155', [wx, 0.36, wz], [1.9, 0.72, 1.9]);
            addBox(sc, '#475569', [wx - 0.7, 0.78, wz - 0.7], [0.42, 1.1, 0.42]);
            addBox(sc, '#475569', [wx + 0.7, 0.78, wz + 0.7], [0.42, 1.1, 0.42]);
        }
        const col = beaconColors[key];
        r.nodes.beacons[key] = sc.createMesh({
            mesh: 'cylinder',
            color: col,
            emissive: 0.65,
            emissiveColor: col,
            position: [wx, 1.4, wz],
            scale: [0.34, 1.2, 0.34],
            castsShadow: true,
        });
    }

    // 3 Friendly Squads (3-unit articulated wedge formation each!)
    const sqCols = ['#38bdf8', '#34d399', '#f59e0b'];
    for (let i = 0; i < 3; i++) {
        const units = [];
        for (let u = 0; u < 3; u++) {
            units.push(sc.createMesh({
                mesh: u === 0 ? 'capsule' : 'box',
                color: sqCols[i],
                emissive: 0.35,
                emissiveColor: sqCols[i],
                position: [-4, 0.5, i * 1.5 - 1.5],
                scale: u === 0 ? [0.46, 0.68, 0.46] : [0.42, 0.42, 0.54],
                castsShadow: true,
            }));
        }
        r.nodes.squads.push(units);
    }

    // 3 Multi-part Armored Supply Convoys (cab + cargo bed)
    for (let i = 0; i < 3; i++) {
        const cab = addBox(sc, '#facc15', [-10, 0.35, 0], [0.44, 0.36, 0.44], { emissive: 0.3, emissiveColor: '#fde047' });
        const bed = addBox(sc, '#ca8a04', [-10.5, 0.32, 0], [0.64, 0.34, 0.48]);
        r.nodes.convoys.push({ cab, bed });
    }

    // Engineer Rig
    r.nodes.engineer = addBox(sc, '#2dd4bf', [-4, 0.42, 0.8], [0.68, 0.48, 0.56], {
        emissive: 0.5, emissiveColor: '#2dd4bf',
    });

    // Pool of 28 Raider / Mortar meshes
    for (let i = 0; i < 28; i++) {
        r.nodes.raiders.push(sc.createMesh({
            mesh: 'sphere',
            color: '#f43f5e',
            emissive: 0.65,
            emissiveColor: '#e11d48',
            position: [0, -12, 0],
            scale: [0.46, 0.46, 0.46],
            castsShadow: true,
        }));
    }

    // Pool of 12 glowing 3D tracer / mortar bolt meshes
    for (let i = 0; i < 12; i++) {
        r.nodes.bolts.push(sc.createMesh({
            mesh: 'box',
            color: '#fef08a',
            emissive: 1.4,
            emissiveColor: '#fde047',
            position: [0, -12, 0],
            scale: [0.1, 0.1, 1.0],
            unlit: true,
        }));
    }

    applyCamera(r);
}

export function setCameraPreset(r, preset) {
    if (!CAM_PRESETS[preset]) return;
    r.camPreset = preset;
    r.orbitYaw = 0;
    r.orbitPitch = 0;
    r.zoom = 1.0;
    applyCamera(r);
}

export function orbitCamera(r, dYaw, dPitch, dZoom) {
    r.orbitYaw += dYaw;
    r.orbitPitch = Math.max(-0.45, Math.min(0.45, r.orbitPitch + dPitch));
    r.zoom = Math.max(0.55, Math.min(1.85, r.zoom * (dZoom || 1)));
    applyCamera(r);
}

function applyCamera(r) {
    if (!r.scene) return;
    const base = CAM_PRESETS[r.camPreset] || CAM_PRESETS.overview;
    const tx = base.target[0], ty = base.target[1], tz = base.target[2];
    const ox = (base.pos[0] - tx) * r.zoom;
    const oy = (base.pos[1] - ty) * r.zoom * (1 + r.orbitPitch * 0.5);
    const oz = (base.pos[2] - tz) * r.zoom;
    const c = Math.cos(r.orbitYaw), s = Math.sin(r.orbitYaw);
    r.scene.setCamera({
        position: [tx + ox * c - oz * s, Math.max(4.5, ty + oy), tz + ox * s + oz * c],
        target: [tx, ty, tz],
        fov: 42,
    });
}

export function projectWorld(r, gx, gy, yLift) {
    if (!r.mainCanvas) return null;
    const cw = r.mainCanvas.clientWidth || r.mainCanvas.width || 640;
    const ch = r.mainCanvas.clientHeight || r.mainCanvas.height || 400;
    if (r.scene && typeof r.scene.projectLocal === 'function') {
        const [wx, wz] = to3D(gx, gy);
        const p = r.scene.projectLocal(wx, yLift || 0.5, wz);
        if (!p || p.behind) return null;
        return { x: p.x, y: p.y };
    }
    return { x: (gx / MAP_W) * cw, y: (gy / MAP_H) * ch };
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
                const t = (0.35 - ray.origin[1]) / denom;
                if (t > 0) {
                    const pt = from3D(ray.origin[0] + ray.dir[0] * t, ray.origin[2] + ray.dir[2] * t);
                    gx = pt.x; gy = pt.y;
                }
            }
        }
    } else {
        const cw = Math.max(1, r.mainCanvas.clientWidth || r.mainCanvas.width || 640);
        const ch = Math.max(1, r.mainCanvas.clientHeight || r.mainCanvas.height || 400);
        gx = (cssX / cw) * MAP_W;
        gy = (cssY / ch) * MAP_H;
    }
    if (gx == null) return null;

    let best = null, bestD = 5.2;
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

function setPos(node, x, y, z) {
    if (!node) return;
    if (typeof node.setPosition === 'function') node.setPosition(x, y, z);
    else if (node.position) { node.position[0] = x; node.position[1] = y; node.position[2] = z; }
}

function setScale(node, x, y, z) {
    if (node && typeof node.setScale === 'function') node.setScale(x, y, z);
}

function setYaw(node, yawRad) {
    if (!node) return;
    const q = [0, Math.sin(yawRad * 0.5), 0, Math.cos(yawRad * 0.5)];
    if (typeof node.setRotation === 'function') node.setRotation(q[0], q[1], q[2], q[3]);
    else if (node.rotation) node.rotation = q;
}

export function renderFrame(r, world) {
    if (r.mainCanvas) {
        const w = Math.max(320, r.mainCanvas.clientWidth | 0);
        const h = Math.max(240, r.mainCanvas.clientHeight | 0);
        if (r.mainCanvas.width !== w || r.mainCanvas.height !== h) {
            r.mainCanvas.width = w;
            r.mainCanvas.height = h;
        }
    }

    if (r.scene) {
        // Destructible bridge decks sag dramatically when <35%
        const broken = world.spanPct < BRIDGE_MIN_PASSABLE;
        for (let i = 0; i < r.nodes.spanDeck.length; i++) {
            const sag = broken ? (-0.52 - (i === 1 ? 0.35 : 0)) : (1 - world.spanPct / 100) * -0.22;
            setPos(r.nodes.spanDeck[i], -1.4 + i * 0.9, 0.12 + sag, 0);
        }
        // Outpost beacons scale with ammo / depot stockpile
        for (const [key, node] of Object.entries(r.nodes.beacons)) {
            const pt = ANCHOR_COORDS[key];
            const [wx, wz] = to3D(pt.x, pt.y);
            const lvl = key === 'citadel' ? world.depotPool / 110 : (key === 'river_span' ? world.spanPct / 100 : world.sectors[key].ammo / 100);
            const h = 0.45 + Math.max(0.12, lvl) * 1.35;
            setPos(node, wx, (key === 'citadel' ? 1.2 : 0.7) + h * 0.5, wz);
            setScale(node, 0.34, h, 0.34);
        }
        // 3-unit Squad wedges
        for (let i = 0; i < world.squads.length; i++) {
            const sq = world.squads[i];
            const units = r.nodes.squads[i];
            const [wx, wz] = to3D(sq.x, sq.y);
            const c = Math.cos(sq.heading), s = Math.sin(sq.heading);
            const offsets = [[0.35, 0], [-0.35, -0.42], [-0.35, 0.42]];
            for (let u = 0; u < 3; u++) {
                const ox = offsets[u][0] * c - offsets[u][1] * s;
                const oz = offsets[u][0] * s + offsets[u][1] * c;
                setPos(units[u], wx + ox, u === 0 ? 0.56 : 0.42, wz + oz);
                setYaw(units[u], -sq.heading + Math.PI * 0.5);
            }
        }
        // Multi-part supply convoys
        for (let i = 0; i < world.convoys.length; i++) {
            const cv = world.convoys[i];
            const pair = r.nodes.convoys[i];
            const [wx, wz] = to3D(cv.x, cv.y);
            const y = cv.state === 'ambushed' ? 0.52 + Math.sin(world.time * 14) * 0.14 : 0.34;
            const c = Math.cos(cv.heading), s = Math.sin(cv.heading);
            setPos(pair.cab, wx + c * 0.32, y + 0.04, wz + s * 0.32);
            setPos(pair.bed, wx - c * 0.24, y, wz - s * 0.24);
            setYaw(pair.cab, -cv.heading);
            setYaw(pair.bed, -cv.heading);
        }
        // Engineer rig
        {
            const [wx, wz] = to3D(world.engineer.x, world.engineer.y);
            setPos(r.nodes.engineer, wx, world.engineer.repairing ? 0.46 + Math.abs(Math.sin(world.time * 12)) * 0.16 : 0.38, wz);
        }
        // Raiders & Mortars
        for (let i = 0; i < r.nodes.raiders.length; i++) {
            const rd = world.raiders[i];
            if (rd && rd.hp > 0) {
                const [wx, wz] = to3D(rd.x, rd.y);
                const big = rd.kind === 'mortar' ? 0.68 : 0.44;
                setPos(r.nodes.raiders[i], wx, 0.46 + Math.sin(world.time * 7 + i) * 0.07, wz);
                setScale(r.nodes.raiders[i], big, big, big);
            } else {
                setPos(r.nodes.raiders[i], 0, -12, 0);
            }
        }
        // 3D combat bolts
        for (let i = 0; i < r.nodes.bolts.length; i++) {
            const tr = world.tracers[i];
            if (tr) {
                const [x0, z0] = to3D(tr.x0, tr.y0);
                const [x1, z1] = to3D(tr.x1, tr.y1);
                const frac = (world.time * 4.5 + i * 0.23) % 1;
                const bx = x0 + (x1 - x0) * frac;
                const bz = z0 + (z1 - z0) * frac;
                const arcY = tr.kind === 'mortar' ? (0.6 + Math.sin(frac * Math.PI) * 2.8) : 0.72;
                const yaw = Math.atan2(x1 - x0, z1 - z0);
                setPos(r.nodes.bolts[i], bx, arcY, bz);
                setScale(r.nodes.bolts[i], tr.kind === 'mortar' ? 0.22 : 0.11, tr.kind === 'mortar' ? 0.22 : 0.11, tr.kind === 'mortar' ? 0.55 : 1.15);
                setYaw(r.nodes.bolts[i], yaw);
            } else {
                setPos(r.nodes.bolts[i], 0, -12, 0);
            }
        }
        if (typeof r.scene.render === 'function') r.scene.render();
    } else if (r.fallback2d) {
        drawMinimap(r.fallback2d, r.mainCanvas.width, r.mainCanvas.height, world, true);
    }

    if (r.radarCtx && r.radarCanvas) {
        drawMinimap(r.radarCtx, r.radarCanvas.width, r.radarCanvas.height, world, false);
    }
}

function drawMinimap(ctx, w, h, world, large) {
    ctx.fillStyle = '#09101a';
    ctx.fillRect(0, 0, w, h);
    const sx = w / MAP_W, sy = h / MAP_H;

    // Roads
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = large ? 4 : 2;
    for (const poly of ROADS) {
        ctx.beginPath();
        poly.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x * sx, p.y * sy) : ctx.lineTo(p.x * sx, p.y * sy));
        ctx.stroke();
    }

    // River & Bridge
    ctx.fillStyle = 'rgba(14, 90, 152, 0.65)';
    ctx.fillRect((RIVER_X - 1.8) * sx, 0, 3.6 * sx, h);
    ctx.fillStyle = world.spanPct >= BRIDGE_MIN_PASSABLE ? '#38bdf8' : '#ef4444';
    ctx.fillRect((RIVER_X - 2.4) * sx, (SPAN_Y - 1.5) * sy, 4.8 * sx, 3.0 * sy);

    // Sectors & threat halos
    for (const [key, pt] of Object.entries(ANCHOR_COORDS)) {
        const px = pt.x * sx, py = pt.y * sy;
        const sec = world.sectors[key];
        if (sec.threat > 0.1) {
            ctx.fillStyle = 'rgba(239, 68, 68, ' + (0.18 + sec.threat * 0.28).toFixed(2) + ')';
            ctx.beginPath(); ctx.arc(px, py, (4 + sec.threat * 5) * sx, 0, Math.PI * 2); ctx.fill();
        }
        const sel = world.selection && world.selection.type === 'sector' && world.selection.key === key;
        ctx.strokeStyle = sel ? '#fde047' : '#cbd5e1';
        ctx.lineWidth = sel ? 2 : 1.2;
        ctx.strokeRect(px - 5, py - 5, 10, 10);
    }

    // Convoys, squads, raiders
    for (const c of world.convoys) {
        if (c.state === 'docked') continue;
        ctx.fillStyle = c.state === 'ambushed' ? '#f97316' : '#facc15';
        ctx.fillRect(c.x * sx - 3, c.y * sy - 3, 6, 6);
    }
    for (const sq of world.squads) {
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
        ctx.setLineDash([3, 2]);
        ctx.beginPath(); ctx.moveTo(sq.x * sx, sq.y * sy); ctx.lineTo(sq.tx * sx, sq.ty * sy); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = sq.color;
        ctx.beginPath(); ctx.arc(sq.x * sx, sq.y * sy, large ? 5.5 : 3.6, 0, Math.PI * 2); ctx.fill();
    }
    for (const rd of world.raiders) {
        ctx.fillStyle = rd.kind === 'mortar' ? '#fb923c' : '#f43f5e';
        ctx.beginPath(); ctx.arc(rd.x * sx, rd.y * sy, rd.kind === 'mortar' ? 3.4 : 2.3, 0, Math.PI * 2); ctx.fill();
    }
}
