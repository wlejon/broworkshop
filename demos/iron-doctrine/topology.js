// topology.js — Continental 150m x 104m twin-river alpine theater topology:
// sculpted heightfield, twin winding river gorges meeting in a southern delta,
// 5 destructible arch bridges, 16 industrial/military sites, 6 frontier passes,
// 28 graded highway segments, and dynamic risk-aware Dijkstra road routing.

export const WORLD_W = 150;
export const WORLD_H = 104;
export const HALF_W = WORLD_W * 0.5; // 75
export const HALF_H = WORLD_H * 0.5; // 52
export const WATER_Y = -1.25;
export const BRIDGE_MIN_PASSABLE = 35;

export function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
}

export function smoothstep(e0, e1, x) {
    const span = e1 - e0;
    const t = clamp((x - e0) / (span !== 0 ? span : 1), 0, 1);
    return t * t * (3 - 2 * t);
}

function hash2(x, z) {
    const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
    return s - Math.floor(s);
}

export function vnoise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x, z) {
    return vnoise(x, z) * 0.54 + vnoise(x * 2.07 + 9.1, z * 2.07 - 5.3) * 0.30 + vnoise(x * 4.21 - 4.7, z * 4.21 + 6.8) * 0.16;
}

// Twin alpine river gorges flowing south and converging toward a central delta
export function westRiverX(wz) {
    const bend = Math.sin(wz * 0.085) * 3.4;
    const converge = smoothstep(10, 48, wz) * 9.5;
    return -22.5 + bend + converge;
}

export function eastRiverX(wz) {
    const bend = Math.sin(wz * 0.075 + 1.4) * 3.6;
    const converge = smoothstep(10, 48, wz) * -9.5;
    return 22.5 + bend + converge;
}

// 5 Destructible Steel Arch Bridges spanning the twin gorges (indices 0..4)
export const BRIDGES = [
    { id: 0, name: 'NW Viaduct',    x: westRiverX(-16), z: -16, yaw: 0, deckY: 0.48, front: 0 },
    { id: 1, name: 'SW Crossing',   x: westRiverX(14),  z: 14,  yaw: 0, deckY: 0.48, front: 1 },
    { id: 2, name: 'NE Arch',       x: eastRiverX(-16), z: -16, yaw: 0, deckY: 0.48, front: 2 },
    { id: 3, name: 'Central Span',  x: eastRiverX(4),   z: 4,   yaw: 0, deckY: 0.48, front: 3 },
    { id: 4, name: 'SE Aqueduct',   x: eastRiverX(26),  z: 26,  yaw: 0, deckY: 0.48, front: 4 },
];

// 16 Infrastructure & Tactical Sites (indices 0..15)
// Types: 'foundry' | 'iron_mine' | 'fuel_refinery' | 'depot' | 'ridge'
export const SITES = [
    // 2 Central Command Foundries (heartland island between the rivers)
    { id: 0,  kind: 'foundry',       name: 'West Foundry',   x: -6.5,  z: -4.0,  front: 0, padY: 0.55 },
    { id: 1,  kind: 'foundry',       name: 'Delta Foundry',  x: 5.5,   z: 12.0,  front: 3, padY: 0.55 },
    // 4 Outer Resource Basins (exposed across the twin gorges)
    { id: 2,  kind: 'iron_mine',     name: 'NW Iron Pit',    x: -48.0, z: -20.0, front: 0, padY: 0.25 },
    { id: 3,  kind: 'fuel_refinery', name: 'SW Shale Works', x: -46.0, z: 22.0,  front: 1, padY: 0.25 },
    { id: 4,  kind: 'iron_mine',     name: 'NE Ore Crag',    x: 49.0,  z: -19.0, front: 2, padY: 0.25 },
    { id: 5,  kind: 'fuel_refinery', name: 'SE Oil Basin',   x: 46.0,  z: 24.0,  front: 4, padY: 0.25 },
    // 4 Forward Munitions Staging Depots at highway hubs
    { id: 6,  kind: 'depot',         name: 'West Hub',       x: -34.0, z: 0.0,   front: 1, padY: 0.45 },
    { id: 7,  kind: 'depot',         name: 'North Hub',      x: 0.0,   z: -24.0, front: 5, padY: 0.52 },
    { id: 8,  kind: 'depot',         name: 'East Hub',       x: 36.0,  z: 2.0,   front: 3, padY: 0.45 },
    { id: 9,  kind: 'depot',         name: 'South Hub',      x: -2.0,  z: 30.0,  front: 4, padY: 0.45 },
    // 6 Elevated Tactical Ridge Bastions commanding bridges & passes
    { id: 10, kind: 'ridge',         name: 'NW Bluff',       x: -11.5, z: -21.0, front: 0, padY: 2.85, ridgeOver: 0 },
    { id: 11, kind: 'ridge',         name: 'SW Escarpment',  x: -11.5, z: 16.5,  front: 1, padY: 2.75, ridgeOver: 1 },
    { id: 12, kind: 'ridge',         name: 'NE Overlook',    x: 11.5,  z: -21.0, front: 2, padY: 2.95, ridgeOver: 2 },
    { id: 13, kind: 'ridge',         name: 'Central Mesa',   x: 11.5,  z: 1.0,   front: 3, padY: 2.85, ridgeOver: 3 },
    { id: 14, kind: 'ridge',         name: 'Delta Ridge',    x: 9.5,   z: 24.0,  front: 4, padY: 2.65, ridgeOver: 4 },
    { id: 15, kind: 'ridge',         name: 'North Crown',    x: 0.0,   z: -36.0, front: 5, padY: 3.10, ridgeOver: 2 },
];

// 6 Regional Front Anchors (for L2 institutional allocation & L3 company staging)
export const FRONTS = [
    { id: 0, x: -34, z: -18, ridgeId: 10, bridgeId: 0, depotId: 6, mineId: 2 },
    { id: 1, x: -32, z: 16,  ridgeId: 11, bridgeId: 1, depotId: 6, mineId: 3 },
    { id: 2, x: 34,  z: -18, ridgeId: 12, bridgeId: 2, depotId: 8, mineId: 4 },
    { id: 3, x: 26,  z: 3,   ridgeId: 13, bridgeId: 3, depotId: 8, mineId: 4 },
    { id: 4, x: 30,  z: 25,  ridgeId: 14, bridgeId: 4, depotId: 9, mineId: 5 },
    { id: 5, x: 0,   z: -32, ridgeId: 15, bridgeId: 2, depotId: 7, mineId: 2 },
];

// 6 Outer Alpine Adversary Spawn Passes
export const ENEMY_PASSES = [
    { id: 0, x: -64, z: -34, front: 0, targetBridge: 0, targetSite: 2 },
    { id: 1, x: -64, z: 32,  front: 1, targetBridge: 1, targetSite: 3 },
    { id: 2, x: 64,  z: -34, front: 2, targetBridge: 2, targetSite: 4 },
    { id: 3, x: 65,  z: 2,   front: 3, targetBridge: 3, targetSite: 8 },
    { id: 4, x: 62,  z: 36,  front: 4, targetBridge: 4, targetSite: 5 },
    { id: 5, x: 0,   z: -45, front: 5, targetBridge: 2, targetSite: 7 },
];

// 28 Highway Edges connecting the 16 sites (optional bridgeId when crossing a river)
// Each edge can have an intermediate waypoint for natural mountain road curves
export const ROADS = [
    // Heartland island core ring (no bridges)
    { a: 0, b: 1,  bridge: -1 },
    { a: 0, b: 7,  bridge: -1 },
    { a: 0, b: 10, bridge: -1 },
    { a: 0, b: 11, bridge: -1 },
    { a: 0, b: 13, bridge: -1 },
    { a: 1, b: 11, bridge: -1 },
    { a: 1, b: 13, bridge: -1 },
    { a: 1, b: 14, bridge: -1 },
    { a: 1, b: 9,  bridge: -1 },
    { a: 7, b: 10, bridge: -1 },
    { a: 7, b: 12, bridge: -1 },
    { a: 7, b: 15, bridge: -1 },
    { a: 9, b: 11, bridge: -1 },
    { a: 9, b: 14, bridge: -1 },
    // Bridge 0: NW Viaduct
    { a: 10, b: 2, bridge: 0 },
    { a: 0,  b: 6, bridge: 0 },
    // Bridge 1: SW Crossing
    { a: 11, b: 3, bridge: 1 },
    { a: 1,  b: 6, bridge: 1 },
    // Western outer highway spine
    { a: 2,  b: 6, bridge: -1 },
    { a: 6,  b: 3, bridge: -1 },
    // Bridge 2: NE Arch
    { a: 12, b: 4, bridge: 2 },
    { a: 7,  b: 4, bridge: 2 },
    // Bridge 3: Central Span
    { a: 13, b: 8, bridge: 3 },
    { a: 1,  b: 8, bridge: 3 },
    // Bridge 4: SE Aqueduct
    { a: 14, b: 5, bridge: 4 },
    { a: 9,  b: 5, bridge: 4 },
    // Eastern outer highway spine
    { a: 4,  b: 8, bridge: -1 },
    { a: 8,  b: 5, bridge: -1 },
];

// Build piecewise-linear polyline segments for terrain road grading & unit road following
export const ROAD_SEGMENTS = [];
for (let i = 0; i < ROADS.length; i++) {
    const e = ROADS[i];
    const sa = SITES[e.a], sb = SITES[e.b];
    if (e.bridge >= 0) {
        const br = BRIDGES[e.bridge];
        ROAD_SEGMENTS.push([sa.x, sa.z, br.x, br.z, e.bridge]);
        ROAD_SEGMENTS.push([br.x, br.z, sb.x, sb.z, e.bridge]);
    } else {
        ROAD_SEGMENTS.push([sa.x, sa.z, sb.x, sb.z, -1]);
    }
}

export function distToRoad(wx, wz) {
    let best = 999;
    for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
        const s = ROAD_SEGMENTS[i];
        const dx = s[2] - s[0], dz = s[3] - s[1];
        const len2 = dx * dx + dz * dz || 1;
        const t = clamp(((wx - s[0]) * dx + (wz - s[1]) * dz) / len2, 0, 1);
        const d = Math.hypot(wx - (s[0] + dx * t), wz - (s[1] + dz * t));
        if (d < best) best = d;
    }
    return best;
}

export function riverDistance(wx, wz) {
    const dW = Math.abs(wx - westRiverX(wz));
    const dE = Math.abs(wx - eastRiverX(wz));
    return dW < dE ? dW : dE;
}

export function nearBridge(wx, wz) {
    for (let i = 0; i < BRIDGES.length; i++) {
        const b = BRIDGES[i];
        if (Math.abs(wx - b.x) < 4.4 && Math.abs(wz - b.z) < 2.4) return b;
    }
    return null;
}

// Continuous sculpted continental terrain height at world (wx, wz)
export function terrainHeight(wx, wz) {
    const n = fbm(wx * 0.055 + 3.1, wz * 0.055 - 1.7);
    let h = 0.25 + (n - 0.5) * 1.45;

    // Alpine mountain border framing the continent (with carved saddles at the 6 enemy passes)
    const rimX = smoothstep(52, 74, Math.abs(wx));
    const rimZ = smoothstep(34, 51, Math.abs(wz));
    let rim = Math.max(rimX, rimZ) * (5.2 + fbm(wx * 0.14, wz * 0.14) * 6.4);
    for (let i = 0; i < ENEMY_PASSES.length; i++) {
        const ep = ENEMY_PASSES[i];
        const dp2 = (wx - ep.x) ** 2 + (wz - ep.z) ** 2;
        if (dp2 < 240) {
            rim *= 1 - 0.86 * Math.exp(-dp2 / 95);
        }
    }
    h += rim;

    // Sculpt 16 sites: elevated ridge bastions, flat foundry/depot pads, recessed strip-mines
    for (let i = 0; i < SITES.length; i++) {
        const st = SITES[i];
        const dx = wx - st.x, dz = wz - st.z;
        const d = Math.hypot(dx, dz);
        if (st.kind === 'ridge') {
            if (d < 9.5) {
                const plateau = (1 - smoothstep(3.2, 8.8, d)) * st.padY;
                h = Math.max(h, plateau);
            }
        } else if (st.kind === 'iron_mine' || st.kind === 'fuel_refinery') {
            if (d < 10.5) {
                const m = 1 - smoothstep(4.5, 10.5, d);
                const berm = Math.exp(-((d - 6.8) ** 2) / 3.2) * 1.15;
                h = h * (1 - m) + (st.padY + berm) * m;
            }
        } else if (d < 8.0) {
            const m = 1 - smoothstep(3.4, 8.0, d);
            h = h * (1 - m) + st.padY * m;
        }
    }

    // Carve twin winding river gorges
    const dRiv = riverDistance(wx, wz);
    const gorge = 1 - smoothstep(2.4, 6.2, dRiv);
    const channel = 1 - smoothstep(1.8, 3.6, dRiv);
    h = h * (1 - gorge) + (-0.35 * gorge) - 2.15 * channel;

    // Grade highway roadbeds gently onto terrain
    const rd = distToRoad(wx, wz);
    if (rd < 2.2 && dRiv > 3.8) {
        const rb = (1 - smoothstep(0.75, 2.2, rd)) * 0.55;
        const target = Math.max(0.28, h * 0.72 + 0.12);
        h = h * (1 - rb) + target * rb;
    }
    return h;
}

// Surface height for vehicles (rides cleanly on top of intact bridge decks!)
export function surfaceHeight(wx, wz) {
    const b = nearBridge(wx, wz);
    if (b) return b.deckY;
    return terrainHeight(wx, wz);
}

// Precompute adjacency list for fast Dijkstra routing across the 16-site highway graph
const ADJ = Array.from({ length: SITES.length }, () => []);
for (let i = 0; i < ROADS.length; i++) {
    const e = ROADS[i];
    const sa = SITES[e.a], sb = SITES[e.b];
    const len = Math.hypot(sb.x - sa.x, sb.z - sa.z);
    ADJ[e.a].push({ to: e.b, len, bridge: e.bridge, edgeIdx: i });
    ADJ[e.b].push({ to: e.a, len, bridge: e.bridge, edgeIdx: i });
}

// Compute all-pairs next-hop table avoiding collapsed bridges and L2 high-risk arteries
// Returns Int8Array(16 * 16): nextHop[src * 16 + dst] = next site index (or -1 if disconnected)
export function computeAllPairsNextHop(bridgeHealths, bridgeRiskPenalties) {
    const N = SITES.length;
    const nextHop = new Int8Array(N * N);
    nextHop.fill(-1);
    const dist = new Float32Array(N);
    const visited = new Uint8Array(N);
    const prev = new Int8Array(N);

    for (let src = 0; src < N; src++) {
        dist.fill(1e9);
        visited.fill(0);
        prev.fill(-1);
        dist[src] = 0;

        for (let iter = 0; iter < N; iter++) {
            let u = -1, best = 1e9;
            for (let i = 0; i < N; i++) {
                if (!visited[i] && dist[i] < best) { best = dist[i]; u = i; }
            }
            if (u < 0) break;
            visited[u] = 1;
            const edges = ADJ[u];
            for (let k = 0; k < edges.length; k++) {
                const ed = edges[k];
                let w = ed.len;
                if (ed.bridge >= 0) {
                    const hp = bridgeHealths[ed.bridge];
                    if (hp < BRIDGE_MIN_PASSABLE) continue; // collapsed bridge impassable!
                    const risk = bridgeRiskPenalties ? (bridgeRiskPenalties[ed.bridge] || 0) : 0;
                    w *= 1.0 + risk * 2.4 + (100 - hp) * 0.015;
                }
                const nd = dist[u] + w;
                if (nd < dist[ed.to]) {
                    dist[ed.to] = nd;
                    prev[ed.to] = u;
                }
            }
        }

        for (let dst = 0; dst < N; dst++) {
            if (dst === src || prev[dst] < 0) continue;
            let cur = dst;
            while (prev[cur] >= 0 && prev[cur] !== src) cur = prev[cur];
            nextHop[src * N + dst] = cur;
        }
    }
    return nextHop;
}

export function edgeBridge(siteA, siteB) {
    const edges = ADJ[siteA];
    if (!edges) return -1;
    for (let i = 0; i < edges.length; i++) {
        if (edges[i].to === siteB) return edges[i].bridge;
    }
    return -1;
}
