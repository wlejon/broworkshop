// scene3d.js — Vulkan bro.scene 3D PBR Tactical Theater (with clean 2D fallback
// under --no-gpu) plus the 2D tactical flow/threat/margin radar minimap.

import { MAP_W, MAP_H, RIVER_X, SPAN_Y, ANCHOR_COORDS, BRIDGE_MIN_PASSABLE, callsignOfSector } from '/app/world.js';

const CAM_PRESETS = {
    overview: { pos: [0, 22, 24], target: [0, 0, 1.5] },
    span: { pos: [-5, 11, 13], target: [0, 0.4, 0] },
    north: { pos: [5, 12, 6], target: [5.5, 0.5, -6.5] },
    quarry: { pos: [8, 12, 17], target: [7.5, 0.5, 6] },
};

function to3D(gx, gy) {
    return [(gx - MAP_W * 0.5) * 0.5, (gy - MAP_H * 0.5) * 0.5];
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
            beacons: {},
            squads: [],
            convoys: [],
            engineer: null,
            raiders: [],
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

function buildSceneGraph(r) {
    const sc = r.scene;
    sc.setAmbient(0.18, 0.23, 0.30);
    sc.createLight({ type: 'directional', direction: [-0.55, -1.0, -0.45], color: [1.0, 0.94, 0.85], intensity: 2.6 });
    sc.createLight({ type: 'point', position: [0, 6.5, 0], color: [0.32, 0.76, 1.0], intensity: 4.5, range: 26 });

    // Ground slabs (west plateau + east frontier) flanking the sunken river gorge
    sc.createMesh({ mesh: 'box', color: [0.13, 0.17, 0.22], position: [-8.5, -0.35, 0], scale: [15.5, 0.7, 23] });
    sc.createMesh({ mesh: 'box', color: [0.15, 0.18, 0.20], position: [8.5, -0.35, 0], scale: [15.5, 0.7, 23] });
    // Glowing river water channel
    sc.createMesh({ mesh: 'box', color: [0.06, 0.28, 0.48], emissive: [0.02, 0.12, 0.24], position: [-0.5, -0.58, 0], scale: [3.2, 0.3, 23] });

    // Northern mountain choke ridges
    sc.createMesh({ mesh: 'box', color: [0.24, 0.27, 0.34], position: [3.2, 0.9, -9.2], scale: [4.6, 1.8, 3.0] });
    sc.createMesh({ mesh: 'box', color: [0.22, 0.25, 0.31], position: [10.4, 1.0, -8.5], scale: [5.0, 2.0, 3.4] });
    // Quarry terraces
    sc.createMesh({ mesh: 'box', color: [0.32, 0.24, 0.18], position: [8.0, 0.25, 6.2], scale: [5.4, 0.5, 4.2] });

    // Destructible river bridge (3 deck segments)
    for (let i = 0; i < 3; i++) {
        const seg = sc.createMesh({
            mesh: 'box',
            color: [0.46, 0.54, 0.62],
            emissive: [0.08, 0.24, 0.32],
            position: [-1.5 + i * 1.0, 0.08, 0],
            scale: [0.92, 0.22, 2.1],
        });
        r.nodes.spanDeck.push(seg);
    }

    // 4 Strategic Anchor Outposts + vertical supply beacons
    const anchorColors = {
        citadel: [0.26, 0.68, 0.98],
        north_pass: [0.95, 0.68, 0.25],
        river_span: [0.35, 0.90, 0.75],
        iron_quarry: [0.88, 0.48, 0.22],
    };
    for (const [key, pt] of Object.entries(ANCHOR_COORDS)) {
        const [wx, wz] = to3D(pt.x, pt.y);
        sc.createMesh({
            mesh: 'box',
            color: [0.24, 0.29, 0.38],
            position: [wx, 0.32, wz],
            scale: key === 'citadel' ? [2.2, 0.65, 2.2] : [1.5, 0.5, 1.5],
        });
        const col = anchorColors[key];
        r.nodes.beacons[key] = sc.createMesh({
            mesh: 'box',
            color: col,
            emissive: [col[0] * 0.45, col[1] * 0.45, col[2] * 0.45],
            position: [wx, 1.1, wz],
            scale: [0.45, 1.2, 0.45],
        });
    }

    // 3 Friendly Squads
    const sqColors = [[0.30, 0.78, 1.0], [0.44, 0.94, 0.62], [0.98, 0.68, 0.22]];
    for (let i = 0; i < 3; i++) {
        r.nodes.squads.push(sc.createMesh({
            mesh: 'sphere',
            color: sqColors[i],
            emissive: [sqColors[i][0] * 0.3, sqColors[i][1] * 0.3, sqColors[i][2] * 0.3],
            position: [-4, 0.55, i * 1.5 - 1.5],
            scale: [0.65, 0.45, 0.85],
        }));
    }

    // 3 Supply Convoys + 1 Engineer Rig
    for (let i = 0; i < 3; i++) {
        r.nodes.convoys.push(sc.createMesh({
            mesh: 'box',
            color: [0.96, 0.88, 0.36],
            emissive: [0.35, 0.30, 0.06],
            position: [-10, 0.35, (i - 1) * 1.0],
            scale: [0.75, 0.36, 0.48],
        }));
    }
    r.nodes.engineer = sc.createMesh({
        mesh: 'box',
        color: [0.24, 0.94, 0.88],
        emissive: [0.08, 0.45, 0.45],
        position: [-4, 0.38, 0],
        scale: [0.58, 0.42, 0.58],
    });

    // Pool of 24 reusable 3D raider meshes (parked below ground when inactive)
    for (let i = 0; i < 24; i++) {
        r.nodes.raiders.push(sc.createMesh({
            mesh: 'sphere',
            color: [0.96, 0.24, 0.34],
            emissive: [0.55, 0.08, 0.14],
            position: [0, -10, 0],
            scale: [0.46, 0.46, 0.46],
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
    r.zoom = Math.max(0.6, Math.min(1.8, r.zoom * (dZoom || 1)));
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
        fov: 44,
    });
}

function setNodePos(node, x, y, z) {
    if (!node) return;
    if (typeof node.setPosition === 'function') node.setPosition(x, y, z);
    else if (node.position) { node.position[0] = x; node.position[1] = y; node.position[2] = z; }
}

function setNodeScale(node, x, y, z) {
    if (!node) return;
    if (typeof node.setScale === 'function') node.setScale(x, y, z);
}

export function renderFrame(r, world, cog) {
    // Sync canvas dimensions cleanly
    if (r.mainCanvas) {
        const w = Math.max(320, r.mainCanvas.clientWidth | 0);
        const h = Math.max(240, r.mainCanvas.clientHeight | 0);
        if (r.mainCanvas.width !== w || r.mainCanvas.height !== h) {
            r.mainCanvas.width = w;
            r.mainCanvas.height = h;
        }
    }

    if (r.scene) {
        // Update destructible bridge segments (sag visibly when damaged!)
        const intact = world.spanPct / 100;
        for (let i = 0; i < r.nodes.spanDeck.length; i++) {
            const sag = world.spanPct < BRIDGE_MIN_PASSABLE ? -0.45 - (i === 1 ? 0.25 : 0) : (1 - intact) * -0.18;
            setNodePos(r.nodes.spanDeck[i], -1.5 + i * 1.0, 0.08 + sag, 0);
        }
        // Update outpost beacons by ammo/supply level
        for (const [key, node] of Object.entries(r.nodes.beacons)) {
            const pt = ANCHOR_COORDS[key];
            const [wx, wz] = to3D(pt.x, pt.y);
            const lvl = key === 'citadel' ? world.depotPool / 100 : (world.sectors[key].ammo / 100);
            const h = 0.45 + Math.max(0.1, lvl) * 1.4;
            setNodePos(node, wx, 0.55 + h * 0.5, wz);
            setNodeScale(node, 0.45, h, 0.45);
        }
        // Squads
        for (let i = 0; i < world.squads.length; i++) {
            const sq = world.squads[i];
            const [wx, wz] = to3D(sq.x, sq.y);
            setNodePos(r.nodes.squads[i], wx, 0.52, wz);
        }
        // Convoys
        for (let i = 0; i < world.convoys.length; i++) {
            const c = world.convoys[i];
            const [wx, wz] = to3D(c.x, c.y);
            setNodePos(r.nodes.convoys[i], wx, c.state === 'ambushed' ? 0.65 + Math.sin(world.time * 12) * 0.14 : 0.36, wz);
        }
        // Engineer
        {
            const [wx, wz] = to3D(world.engineer.x, world.engineer.y);
            setNodePos(r.nodes.engineer, wx, world.engineer.repairing ? 0.46 + Math.abs(Math.sin(world.time * 10)) * 0.15 : 0.36, wz);
        }
        // Raiders
        for (let i = 0; i < r.nodes.raiders.length; i++) {
            const rd = world.raiders[i];
            if (rd && rd.hp > 0) {
                const [wx, wz] = to3D(rd.x, rd.y);
                setNodePos(r.nodes.raiders[i], wx, 0.45 + Math.sin(world.time * 6 + i) * 0.08, wz);
            } else {
                setNodePos(r.nodes.raiders[i], 0, -10, 0);
            }
        }
        if (typeof r.scene.render === 'function') r.scene.render();
    } else if (r.fallback2d) {
        drawTacticalMap(r.fallback2d, r.mainCanvas.width, r.mainCanvas.height, world, cog, true);
    }

    if (r.radarCtx && r.radarCanvas) {
        drawTacticalMap(r.radarCtx, r.radarCanvas.width, r.radarCanvas.height, world, cog, false);
    }
}

function drawTacticalMap(ctx, w, h, world, cog, large) {
    ctx.fillStyle = '#09101a';
    ctx.fillRect(0, 0, w, h);
    const sx = w / MAP_W, sy = h / MAP_H;

    // Subtle tactical grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 8; x < MAP_W; x += 8) { ctx.moveTo(x * sx, 0); ctx.lineTo(x * sx, h); }
    for (let y = 8; y < MAP_H; y += 8) { ctx.moveTo(0, y * sy); ctx.lineTo(w, y * sy); }
    ctx.stroke();

    // River canyon
    ctx.fillStyle = 'rgba(14, 90, 152, 0.55)';
    ctx.fillRect((RIVER_X - 2) * sx, 0, 4 * sx, h);

    // Bridge deck color-coded by structural integrity
    const spanOk = world.spanPct >= BRIDGE_MIN_PASSABLE;
    ctx.fillStyle = spanOk ? '#38bdf8' : '#ef4444';
    ctx.fillRect((RIVER_X - 2.6) * sx, (SPAN_Y - 1.5) * sy, 5.2 * sx, 3.0 * sy);

    // Threat rings & sector anchors
    for (const [key, pt] of Object.entries(ANCHOR_COORDS)) {
        const px = pt.x * sx, py = pt.y * sy;
        const sec = world.sectors[key];
        if (sec.threat > 0.15) {
            ctx.fillStyle = 'rgba(239, 68, 68, ' + (0.14 + sec.threat * 0.25).toFixed(2) + ')';
            ctx.beginPath();
            ctx.arc(px, py, (4 + sec.threat * 5) * sx, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.strokeStyle = world.selectedSector === key ? '#fde047' : '#94a3b8';
        ctx.lineWidth = world.selectedSector === key ? 2 : 1.2;
        ctx.strokeRect(px - 6, py - 6, 12, 12);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = (large ? '12px' : '9px') + ' monospace';
        ctx.fillText(callsignOfSector(world, key), px - 24, py - 10);
    }

    // Convoy routes & convoys
    for (const c of world.convoys) {
        if (c.state === 'docked') continue;
        ctx.fillStyle = c.state === 'ambushed' ? '#f97316' : '#facc15';
        ctx.fillRect(c.x * sx - 3, c.y * sy - 3, 6, 6);
    }

    // Engineer
    ctx.fillStyle = '#2dd4bf';
    ctx.beginPath();
    ctx.arc(world.engineer.x * sx, world.engineer.y * sy, large ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Squads + maneuver vectors
    for (let i = 0; i < world.squads.length; i++) {
        const sq = world.squads[i];
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(sq.x * sx, sq.y * sy);
        ctx.lineTo(sq.tx * sx, sq.ty * sy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = sq.color;
        ctx.beginPath();
        ctx.arc(sq.x * sx, sq.y * sy, large ? 6 : 4, 0, Math.PI * 2);
        ctx.fill();
    }

    // Raiders
    ctx.fillStyle = '#f43f5e';
    for (const rd of world.raiders) {
        ctx.beginPath();
        ctx.arc(rd.x * sx, rd.y * sy, large ? 4 : 2.5, 0, Math.PI * 2);
        ctx.fill();
    }

    // Combat tracers
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const tr of world.tracers) {
        ctx.moveTo(tr.x0 * sx, tr.y0 * sy);
        ctx.lineTo(tr.x1 * sx, tr.y1 * sy);
    }
    ctx.stroke();

    // Top scoreCandidates badge on large canvas
    if (large && cog && cog.lastScores && cog.lastScores.length) {
        const best = cog.lastScores[0];
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.fillRect(10, 10, 340, 26);
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '12px monospace';
        ctx.fillText('Vanguard Top Maneuver: ' + best.squad + ' -> ' + best.order + ' (' + best.margin.toFixed(2) + ' nats)', 18, 27);
    }
}
