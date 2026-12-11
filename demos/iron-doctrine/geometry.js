// geometry.js — Sculpted continental 192x136 terrain mesh, twin-river delta
// water, 16 industrial/military facility models, 5 parabolic arch bridges,
// pine/boulder instancing assets, and 10 distinct faceted vehicle meshes
// built for high-FPS GPU instancing with vertexColorTint.

import {
    HALF_W,
    HALF_H,
    WATER_Y,
    SITES,
    westRiverX,
    eastRiverX,
    riverDistance,
    distToRoad,
    terrainHeight,
    clamp,
    smoothstep,
    vnoise,
} from '/app/topology.js';

function toNativeMesh(obj) {
    return typeof Mesh === 'function' ? new Mesh(obj) : obj;
}

// Sculpted 192x136 continental terrain with smooth normals & rich biome strata
export function buildContinentalTerrainMesh() {
    const nx = 184, nz = 128;
    const minX = -HALF_W, maxX = HALF_W, minZ = -HALF_H, maxZ = HALF_H;
    const vCount = (nx + 1) * (nz + 1);
    const positions = new Float32Array(vCount * 3);
    const normals = new Float32Array(vCount * 3);
    const colors = new Float32Array(vCount * 4);
    const uvs = new Float32Array(vCount * 2);
    const hGrid = new Float32Array(vCount);

    for (let iz = 0; iz <= nz; iz++) {
        const vz = iz / nz;
        const wz = minZ + vz * (maxZ - minZ);
        for (let ix = 0; ix <= nx; ix++) {
            const vx = ix / nx;
            const wx = minX + vx * (maxX - minX);
            const idx = iz * (nx + 1) + ix;
            const h = terrainHeight(wx, wz);
            hGrid[idx] = h;
            positions[idx * 3] = wx;
            positions[idx * 3 + 1] = h;
            positions[idx * 3 + 2] = wz;
            uvs[idx * 2] = vx * 16;
            uvs[idx * 2 + 1] = vz * 12;
        }
    }

    const stepX = (maxX - minX) / nx;
    const stepZ = (maxZ - minZ) / nz;
    const dX = 2 * stepX;
    const dZ = 2 * stepZ;

    for (let iz = 0; iz <= nz; iz++) {
        const wz = minZ + (iz / nz) * (maxZ - minZ);
        for (let ix = 0; ix <= nx; ix++) {
            const wx = minX + (ix / nx) * (maxX - minX);
            const idx = iz * (nx + 1) + ix;
            const hL = hGrid[iz * (nx + 1) + Math.max(0, ix - 1)];
            const hR = hGrid[iz * (nx + 1) + Math.min(nx, ix + 1)];
            const hD = hGrid[Math.max(0, iz - 1) * (nx + 1) + ix];
            const hU = hGrid[Math.min(nz, iz + 1) * (nx + 1) + ix];
            let nxv = (hL - hR) / (dX !== 0 ? dX : 1);
            let nyv = 1.0;
            let nzv = (hD - hU) / (dZ !== 0 ? dZ : 1);
            const nl = Math.hypot(nxv, nyv, nzv) || 1;
            nxv /= nl; nyv /= nl; nzv /= nl;
            normals[idx * 3] = nxv;
            normals[idx * 3 + 1] = nyv;
            normals[idx * 3 + 2] = nzv;

            const h = hGrid[idx];
            const slope = 1 - nyv;
            const dRiv = riverDistance(wx, wz);
            const rd = distToRoad(wx, wz);
            const grain = (vnoise(wx * 0.55, wz * 0.55) - 0.5) * 0.04;

            // Base alpine valley meadow (olive-sage)
            let r = 0.088 + grain * 0.5;
            let g = 0.118 + grain * 0.6;
            let b = 0.072 + grain * 0.4;

            // Steep granite canyon walls & high ridge rock
            const rock = clamp(smoothstep(0.11, 0.34, slope) + smoothstep(2.2, 5.2, h) * 0.85, 0, 1);
            r = r * (1 - rock) + (0.145 + grain) * rock;
            g = g * (1 - rock) + (0.155 + grain) * rock;
            b = b * (1 - rock) + (0.172 + grain) * rock;

            // Snow-dusted alpine rim peaks
            const snow = smoothstep(5.4, 8.2, h) * (1 - smoothstep(0.28, 0.62, slope));
            r = r * (1 - snow) + 0.56 * snow;
            g = g * (1 - snow) + 0.60 * snow;
            b = b * (1 - snow) + 0.66 * snow;

            // Resource basin biome accents (rust-ochre iron pits vs dark slate-teal oil basins)
            for (let s = 2; s <= 5; s++) {
                const st = SITES[s];
                const d = Math.hypot(wx - st.x, wz - st.z);
                if (d < 10.5) {
                    const m = 1 - smoothstep(4.5, 10.5, d);
                    if (st.kind === 'iron_mine') {
                        r = r * (1 - m) + (0.28 + grain) * m;
                        g = g * (1 - m) + (0.13 + grain * 0.4) * m;
                        b = b * (1 - m) + (0.065 + grain * 0.3) * m;
                    } else {
                        r = r * (1 - m) + (0.08 + grain * 0.3) * m;
                        g = g * (1 - m) + (0.11 + grain * 0.4) * m;
                        b = b * (1 - m) + (0.13 + grain * 0.4) * m;
                    }
                }
            }

            // Wet gravel canyon banks & riverbed
            if (dRiv < 5.2) {
                const wm = 1 - smoothstep(2.2, 5.2, dRiv);
                r = r * (1 - wm) + 0.068 * wm;
                g = g * (1 - wm) + 0.086 * wm;
                b = b * (1 - wm) + 0.106 * wm;
            }

            // Compacted asphalt/gravel continental highway ribbons
            if (rd < 1.45 && dRiv > 3.6) {
                const rm = 1 - smoothstep(0.65, 1.45, rd);
                r = r * (1 - rm) + 0.115 * rm;
                g = g * (1 - rm) + 0.125 * rm;
                b = b * (1 - rm) + 0.140 * rm;
            }

            colors[idx * 4] = clamp(r, 0.02, 0.95);
            colors[idx * 4 + 1] = clamp(g, 0.02, 0.95);
            colors[idx * 4 + 2] = clamp(b, 0.02, 0.95);
            colors[idx * 4 + 3] = 1.0;
        }
    }

    const indices = new Uint32Array(nx * nz * 6);
    let ptr = 0;
    for (let iz = 0; iz < nz; iz++) {
        for (let ix = 0; ix < nx; ix++) {
            const a = iz * (nx + 1) + ix;
            const b = a + 1;
            const c = a + (nx + 1);
            const d = c + 1;
            indices[ptr++] = a; indices[ptr++] = c; indices[ptr++] = b;
            indices[ptr++] = b; indices[ptr++] = c; indices[ptr++] = d;
        }
    }
    return toNativeMesh({ positions, normals, colors, uvs, indices });
}

// Twin winding rivers + southern delta water mesh
export function buildRiverNetworkMesh() {
    const nx = 10, nz = 96;
    const minZ = -HALF_H, maxZ = HALF_H;
    const perRivVerts = (nx + 1) * (nz + 1);
    const positions = new Float32Array(perRivVerts * 2 * 3);
    const normals = new Float32Array(perRivVerts * 2 * 3);
    const colors = new Float32Array(perRivVerts * 2 * 4);
    const uvs = new Float32Array(perRivVerts * 2 * 2);
    const indices = new Uint32Array(nx * nz * 6 * 2);

    const fns = [westRiverX, eastRiverX];
    let iPtr = 0;
    for (let rIdx = 0; rIdx < 2; rIdx++) {
        const vOff = rIdx * perRivVerts;
        for (let iz = 0; iz <= nz; iz++) {
            const vz = iz / nz;
            const wz = minZ + vz * (maxZ - minZ);
            const cx = fns[rIdx](wz);
            const halfW = 4.6 + smoothstep(16, 48, wz) * 2.2;
            for (let ix = 0; ix <= nx; ix++) {
                const vx = ix / nx;
                const across = (vx - 0.5) * 2 * halfW;
                const idx = vOff + iz * (nx + 1) + ix;
                positions[idx * 3] = cx + across;
                positions[idx * 3 + 1] = WATER_Y;
                positions[idx * 3 + 2] = wz;
                normals[idx * 3] = 0; normals[idx * 3 + 1] = 1; normals[idx * 3 + 2] = 0;
                uvs[idx * 2] = vx; uvs[idx * 2 + 1] = vz * 18;
                const edge = Math.abs(across) / Math.max(0.1, halfW);
                const foam = smoothstep(0.74, 1.0, edge) * 0.18;
                colors[idx * 4] = 0.016 + foam * 0.65;
                colors[idx * 4 + 1] = 0.088 + foam * 0.85;
                colors[idx * 4 + 2] = 0.168 + foam;
                colors[idx * 4 + 3] = 0.88;
            }
        }
        for (let iz = 0; iz < nz; iz++) {
            for (let ix = 0; ix < nx; ix++) {
                const a = vOff + iz * (nx + 1) + ix;
                indices[iPtr++] = a; indices[iPtr++] = a + nx + 1; indices[iPtr++] = a + 1;
                indices[iPtr++] = a + 1; indices[iPtr++] = a + nx + 1; indices[iPtr++] = a + nx + 2;
            }
        }
    }
    return toNativeMesh({ positions, normals, colors, uvs, indices });
}

// ── Faceted Procedural Mesh Builder ──────────────────────────────────────────
class MeshBuilder {
    constructor() {
        this.pos = [];
        this.nrm = [];
        this.col = [];
        this.idx = [];
    }
    tri(a, b, c, rgb) {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        const base = this.pos.length / 3;
        for (const p of [a, b, c]) {
            this.pos.push(p[0], p[1], p[2]);
            this.nrm.push(nx, ny, nz);
            this.col.push(rgb[0], rgb[1], rgb[2], rgb[3] ?? 1.0);
        }
        this.idx.push(base, base + 1, base + 2);
    }
    quad(a, b, c, d, rgb) {
        this.tri(a, b, c, rgb);
        this.tri(a, c, d, rgb);
    }
    hex(bot, top, rgb) {
        this.quad(top[0], top[3], top[2], top[1], rgb);
        this.quad(bot[0], bot[1], bot[2], bot[3], rgb);
        this.quad(bot[0], top[0], top[1], bot[1], rgb);
        this.quad(bot[1], top[1], top[2], bot[2], rgb);
        this.quad(bot[2], top[2], top[3], bot[3], rgb);
        this.quad(bot[3], top[3], top[0], bot[0], rgb);
    }
    box(cx, cy, cz, sx, sy, sz, rgb, taperX = 1, taperZ = 1, shiftZ = 0) {
        const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
        const tx = hx * taperX, tz = hz * taperZ;
        const bot = [
            [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz],
            [cx + hx, cy - hy, cz - hz], [cx - hx, cy - hy, cz - hz],
        ];
        const top = [
            [cx - tx, cy + hy, cz + tz + shiftZ], [cx + tx, cy + hy, cz + tz + shiftZ],
            [cx + tx, cy + hy, cz - tz + shiftZ], [cx - tx, cy + hy, cz - tz + shiftZ],
        ];
        this.hex(bot, top, rgb);
    }
    frustum(cx, y0, cz, r0, y1, r1, sides, rgb, rotOff = 0) {
        const sCount = Math.max(3, sides | 0);
        const b = [], t = [];
        for (let i = 0; i < sCount; i++) {
            const a = (i / sCount) * Math.PI * 2 + rotOff;
            const ca = Math.cos(a), sa = Math.sin(a);
            b.push([cx + ca * r0, y0, cz + sa * r0]);
            t.push([cx + ca * r1, y1, cz + sa * r1]);
        }
        const bc = [cx, y0, cz], tc = [cx, y1, cz];
        for (let i = 0; i < sCount; i++) {
            const j = (i + 1) % sCount;
            this.quad(b[i], b[j], t[j], t[i], rgb);
            if (r1 > 0.001) this.tri(tc, t[j], t[i], rgb);
            if (r0 > 0.001) this.tri(bc, b[i], b[j], rgb);
        }
    }
    strut(p0, p1, radius, rgb, sides = 6) {
        const sCount = Math.max(3, sides | 0);
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
        const len = Math.hypot(dx, dy, dz) || 1;
        const fx = dx / len, fy = dy / len, fz = dz / len;
        const up = Math.abs(fy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        let rx = fy * up[2] - fz * up[1], ry = fz * up[0] - fx * up[2], rz = fx * up[1] - fy * up[0];
        const rl = Math.hypot(rx, ry, rz) || 1;
        rx /= rl; ry /= rl; rz /= rl;
        const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
        const r0 = [], r1 = [];
        for (let i = 0; i < sCount; i++) {
            const a = (i / sCount) * Math.PI * 2;
            const ca = Math.cos(a) * radius, sa = Math.sin(a) * radius;
            const ox = rx * ca + ux * sa, oy = ry * ca + uy * sa, oz = rz * ca + uz * sa;
            r0.push([p0[0] + ox, p0[1] + oy, p0[2] + oz]);
            r1.push([p1[0] + ox, p1[1] + oy, p1[2] + oz]);
        }
        for (let i = 0; i < sCount; i++) {
            const j = (i + 1) % sCount;
            this.quad(r0[i], r0[j], r1[j], r1[i], rgb);
            this.tri(p1, r1[j], r1[i], rgb);
            this.tri(p0, r0[i], r0[j], rgb);
        }
    }
    build() {
        return toNativeMesh({
            positions: new Float32Array(this.pos),
            normals: new Float32Array(this.nrm),
            colors: new Float32Array(this.col),
            indices: new Uint32Array(this.idx),
        });
    }
}

export function buildAllGeometries() {
    const steelDark = [0.14, 0.16, 0.19], steelMid = [0.30, 0.34, 0.40], steelLit = [0.56, 0.62, 0.70];
    const white = [0.92, 0.94, 0.98], coal = [0.09, 0.10, 0.12], rust = [0.42, 0.21, 0.11];
    const cyan = [0.22, 0.78, 0.98], amber = [0.96, 0.62, 0.12];

    // ── Vehicles (neutral bright armor plates tinted per-instance by vertexColorTint: true!) ──

    // 1. Heavy Sloped-Glacis Battle Tank (nose along +Z)
    const tank = new MeshBuilder();
    tank.box(0, 0.22, 0, 0.76, 0.26, 1.24, white, 0.80, 0.76, -0.06);
    tank.box(-0.42, 0.14, 0, 0.20, 0.24, 1.32, coal, 0.9, 0.88, 0);
    tank.box(0.42, 0.14, 0, 0.20, 0.24, 1.32, coal, 0.9, 0.88, 0);
    tank.box(0, 0.44, -0.06, 0.56, 0.24, 0.64, [0.82, 0.86, 0.92], 0.72, 0.72, -0.04);
    tank.strut([0, 0.45, 0.24], [0, 0.47, 1.18], 0.06, steelLit, 6);
    tank.strut([0, 0.47, 1.14], [0, 0.47, 1.26], 0.085, coal, 6);

    // 2. Fast Swept-Wing Recon Skimmer
    const skimmer = new MeshBuilder();
    skimmer.box(0, 0.28, 0.06, 0.56, 0.18, 1.10, white, 0.52, 0.56, -0.08);
    skimmer.box(-0.42, 0.22, -0.22, 0.30, 0.12, 0.64, [0.76, 0.84, 0.88], 0.65, 0.75, 0);
    skimmer.box(0.42, 0.22, -0.22, 0.30, 0.12, 0.64, [0.76, 0.84, 0.88], 0.65, 0.75, 0);
    skimmer.strut([-0.10, 0.28, 0.48], [-0.10, 0.28, 0.96], 0.032, steelLit, 5);
    skimmer.strut([0.10, 0.28, 0.48], [0.10, 0.28, 0.96], 0.032, steelLit, 5);

    // 3. Twin-Barrel Self-Propelled Artillery
    const artillery = new MeshBuilder();
    artillery.box(0, 0.22, 0, 0.86, 0.26, 1.30, [0.85, 0.82, 0.78], 0.82, 0.84, 0);
    artillery.box(-0.48, 0.15, 0, 0.22, 0.26, 1.38, coal);
    artillery.box(0.48, 0.15, 0, 0.22, 0.26, 1.38, coal);
    artillery.box(0, 0.46, -0.14, 0.62, 0.28, 0.62, white, 0.8, 0.82, 0);
    artillery.strut([-0.13, 0.52, 0.08], [-0.13, 1.04, 1.12], 0.056, steelLit, 6);
    artillery.strut([0.13, 0.52, 0.08], [0.13, 1.04, 1.12], 0.056, steelLit, 6);

    // 4. 6x6 Armored Cargo Convoy Truck (cargo crates tinted per load: ore/fuel/shells!)
    const convoy = new MeshBuilder();
    convoy.box(0, 0.28, 0.40, 0.56, 0.32, 0.48, steelLit, 0.84, 0.78, -0.05);
    convoy.box(0, 0.34, 0.58, 0.44, 0.14, 0.08, coal);
    convoy.box(0, 0.20, -0.26, 0.60, 0.14, 0.86, steelDark);
    convoy.box(0, 0.42, -0.26, 0.54, 0.30, 0.76, white); // tinted cargo payload!
    for (const wz of [0.40, -0.08, -0.48]) {
        convoy.box(-0.32, 0.11, wz, 0.11, 0.22, 0.22, coal);
        convoy.box(0.32, 0.11, wz, 0.11, 0.22, 0.22, coal);
    }

    // 5. Resource Basin Harvester Rig
    const harvester = new MeshBuilder();
    harvester.box(0, 0.26, -0.08, 0.72, 0.32, 0.92, white, 0.86, 0.88, 0);
    harvester.box(-0.40, 0.14, 0, 0.18, 0.24, 1.02, coal);
    harvester.box(0.40, 0.14, 0, 0.18, 0.24, 1.02, coal);
    harvester.frustum(0, 0.18, 0.56, 0.26, 0.44, 0.18, 6, steelLit); // front scoop drill

    // 6. Combat Engineer Crane Rig
    const engineer = new MeshBuilder();
    engineer.box(0, 0.24, 0, 0.68, 0.26, 1.02, white, 0.85, 0.85, 0);
    engineer.box(-0.38, 0.14, 0, 0.16, 0.24, 1.08, coal);
    engineer.box(0.38, 0.14, 0, 0.16, 0.24, 1.08, coal);
    engineer.strut([0, 0.34, -0.14], [0, 0.96, 0.78], 0.065, steelLit, 5);

    // 7. Red Coalition Raider Assault Craft (sharp obsidian-crimson delta wedge)
    const raider = new MeshBuilder();
    raider.box(0, 0.24, 0, 0.62, 0.22, 0.98, coal, 0.54, 0.62, -0.08);
    raider.box(0, 0.36, -0.05, 0.42, 0.12, 0.56, white, 0.6, 0.7, 0);
    raider.strut([-0.26, 0.20, 0.16], [-0.16, 0.18, 0.74], 0.055, white, 4);
    raider.strut([0.26, 0.20, 0.16], [0.16, 0.18, 0.74], 0.055, white, 4);

    // 8. Red Heavy Tripod Siege Mortar
    const mortar = new MeshBuilder();
    mortar.frustum(0, 0.22, 0, 0.54, 0.50, 0.40, 6, coal);
    mortar.frustum(0, 0.48, 0, 0.42, 0.60, 0.34, 6, white);
    for (let i = 0; i < 4; i++) {
        const a = (i * 0.5 + 0.25) * Math.PI;
        mortar.strut([Math.cos(a) * 0.38, 0.38, Math.sin(a) * 0.38], [Math.cos(a) * 0.84, 0.04, Math.sin(a) * 0.84], 0.08, steelDark, 5);
    }
    mortar.strut([0, 0.50, -0.12], [0, 1.32, 0.64], 0.135, steelDark, 8);
    mortar.strut([0, 1.22, 0.54], [0, 1.36, 0.68], 0.16, [1.0, 0.45, 0.12], 8);

    // 9. Ballistic Shell / Tracer & Salvageable Wreck Hull
    const shell = new MeshBuilder();
    shell.frustum(0, -0.14, 0, 0.09, 0.22, 0.01, 6, white);

    const wreck = new MeshBuilder();
    wreck.box(0, 0.12, 0, 0.74, 0.20, 0.96, [0.14, 0.12, 0.12], 0.75, 0.8, 0.08);
    wreck.box(0.08, 0.24, -0.10, 0.42, 0.14, 0.44, [0.24, 0.14, 0.10], 0.8, 0.8, 0);

    const chevron = new MeshBuilder();
    chevron.tri([0, 0.08, 0.72], [-0.52, 0.08, -0.42], [0, 0.08, -0.06], white);
    chevron.tri([0, 0.08, 0.72], [0, 0.08, -0.06], [0.52, 0.08, -0.42], white);

    // ── Static Industrial & Military Architecture ──

    // Command Foundry Keep (octagonal fortress + twin smelter chimneys + reactor spire)
    const foundryKeep = new MeshBuilder();
    foundryKeep.frustum(0, 0, 0, 4.1, 1.4, 3.4, 8, steelDark, Math.PI / 8);
    foundryKeep.frustum(0, 1.4, 0, 2.5, 2.7, 1.9, 8, steelMid, Math.PI / 8);
    foundryKeep.frustum(0, 2.7, 0, 0.95, 3.8, 0.65, 8, cyan, Math.PI / 8);
    foundryKeep.frustum(-2.4, 0.8, -1.8, 0.62, 3.9, 0.38, 8, steelDark);
    foundryKeep.frustum(-2.4, 3.75, -1.8, 0.42, 4.05, 0.36, 8, amber);
    foundryKeep.frustum(2.4, 0.8, -1.8, 0.62, 3.9, 0.38, 8, steelDark);
    foundryKeep.frustum(2.4, 3.75, -1.8, 0.42, 4.05, 0.36, 8, amber);
    for (let i = 0; i < 4; i++) {
        const a = (i * 0.5 + 0.25) * Math.PI;
        foundryKeep.frustum(Math.cos(a) * 3.1, 0, Math.sin(a) * 3.1, 0.78, 2.1, 0.58, 6, steelMid);
    }

    const radarDish = new MeshBuilder();
    radarDish.strut([0, 0, 0], [0, 1.0, 0], 0.10, steelLit, 6);
    radarDish.box(0, 1.12, 0.12, 1.35, 0.52, 0.14, steelLit, 0.72, 1.0, 0);
    radarDish.box(0, 1.12, 0.24, 0.22, 0.18, 0.20, cyan);

    const mineRig = new MeshBuilder();
    mineRig.box(0, 0.65, 0, 3.4, 1.3, 2.5, rust, 0.88, 0.88, 0);
    mineRig.frustum(1.1, 0.5, -0.5, 0.68, 3.1, 0.40, 8, steelDark);
    mineRig.frustum(1.1, 2.95, -0.5, 0.44, 3.25, 0.38, 8, amber);
    mineRig.strut([-2.2, 0.2, 1.3], [0.2, 1.45, 0.3], 0.18, steelMid, 4);

    const refineryTower = new MeshBuilder();
    refineryTower.box(0, 0.55, 0, 3.2, 1.1, 2.6, steelDark, 0.9, 0.9, 0);
    refineryTower.frustum(-0.9, 0.5, -0.4, 0.78, 2.6, 0.72, 10, steelMid);
    refineryTower.frustum(0.9, 0.5, -0.4, 0.78, 2.6, 0.72, 10, steelMid);
    refineryTower.frustum(0, 0.8, 0.6, 0.42, 3.4, 0.24, 8, steelDark);
    refineryTower.frustum(0, 3.25, 0.6, 0.28, 3.55, 0.22, 8, cyan);

    const depotYard = new MeshBuilder();
    depotYard.box(0, 0.45, 0, 3.1, 0.9, 2.4, steelDark, 0.92, 0.92, 0);
    depotYard.box(-0.75, 1.05, -0.4, 1.1, 0.6, 1.2, steelMid);
    depotYard.box(0.8, 0.98, 0.35, 0.9, 0.5, 0.9, amber);

    const ridgeBastion = new MeshBuilder();
    ridgeBastion.frustum(0, 0, 0, 2.35, 1.05, 1.85, 6, steelDark);
    ridgeBastion.box(0, 1.22, 0, 2.0, 0.58, 1.55, steelMid, 0.82, 0.82, 0);
    ridgeBastion.box(0, 1.18, 0.70, 1.15, 0.15, 0.14, cyan);

    // Parabolic Steel Arch Bridge (spans X in [-4.0, +4.0], deck at Y=0.48)
    const bridgeArch = new MeshBuilder();
    bridgeArch.box(-4.2, -0.75, 0, 1.7, 2.6, 4.0, [0.22, 0.24, 0.28], 0.86, 0.92, 0);
    bridgeArch.box(4.2, -0.75, 0, 1.7, 2.6, 4.0, [0.22, 0.24, 0.28], 0.86, 0.92, 0);
    bridgeArch.box(-1.55, -1.65, 0, 0.58, 2.8, 3.3, steelDark, 0.82, 0.9, 0);
    bridgeArch.box(1.55, -1.65, 0, 0.58, 2.8, 3.3, steelDark, 0.82, 0.9, 0);
    const segs = 10;
    for (const sz of [-1.72, 1.72]) {
        for (let i = 0; i < segs; i++) {
            const u0 = (i / segs) * 2 - 1, u1 = ((i + 1) / segs) * 2 - 1;
            const x0 = u0 * 3.85, x1 = u1 * 3.85;
            const y0 = 0.42 + (1 - u0 * u0) * 2.45;
            const y1 = 0.42 + (1 - u1 * u1) * 2.45;
            bridgeArch.strut([x0, y0, sz], [x1, y1, sz], 0.14, steelLit, 6);
            if (i > 0 && i < segs) bridgeArch.strut([x0, 0.36, sz], [x0, y0, sz], 0.065, steelMid, 5);
        }
    }
    for (const ux of [-2.2, -0.75, 0.75, 2.2]) {
        const u = ux / 3.85;
        const y = 0.42 + (1 - u * u) * 2.45;
        bridgeArch.strut([ux, y, -1.72], [ux, y, 1.72], 0.08, steelMid, 5);
    }

    const bridgeDeck = new MeshBuilder();
    bridgeDeck.box(0, 0, 0, 2.52, 0.28, 3.32, [0.18, 0.21, 0.25]);
    bridgeDeck.box(0, 0.15, 0, 2.35, 0.035, 0.16, amber);
    bridgeDeck.box(0, 0.24, -1.56, 2.48, 0.20, 0.14, steelLit);
    bridgeDeck.box(0, 0.24, 1.56, 2.48, 0.20, 0.14, steelLit);

    // Alpine Pine Tree & Faceted Canyon Boulder (for static batched instancing!)
    const pineTree = new MeshBuilder();
    pineTree.frustum(0, 0, 0, 0.14, 0.68, 0.08, 5, [0.18, 0.11, 0.06]);
    pineTree.frustum(0, 0.46, 0, 0.78, 1.48, 0.10, 6, [0.04, 0.12, 0.06]);
    pineTree.frustum(0, 1.02, 0, 0.62, 2.08, 0.08, 6, [0.05, 0.15, 0.07], 0.5);
    pineTree.frustum(0, 1.58, 0, 0.42, 2.62, 0.01, 6, [0.06, 0.18, 0.08], 1.0);

    const rockCrag = new MeshBuilder();
    rockCrag.frustum(0, -0.22, 0, 0.88, 0.48, 0.72, 6, [0.16, 0.17, 0.19]);
    rockCrag.frustum(0.08, 0.48, -0.05, 0.72, 1.02, 0.22, 6, [0.22, 0.23, 0.26], 0.4);

    return {
        tank: tank.build(),
        skimmer: skimmer.build(),
        artillery: artillery.build(),
        convoy: convoy.build(),
        harvester: harvester.build(),
        engineer: engineer.build(),
        raider: raider.build(),
        mortar: mortar.build(),
        shell: shell.build(),
        wreck: wreck.build(),
        chevron: chevron.build(),
        foundryKeep: foundryKeep.build(),
        radarDish: radarDish.build(),
        mineRig: mineRig.build(),
        refineryTower: refineryTower.build(),
        depotYard: depotYard.build(),
        ridgeBastion: ridgeBastion.build(),
        bridgeArch: bridgeArch.build(),
        bridgeDeck: bridgeDeck.build(),
        pineTree: pineTree.build(),
        rockCrag: rockCrag.build(),
    };
}
