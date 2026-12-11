// geometry.js — Sculpted Frontier Valley heightfield terrain + custom faceted
// procedural PBR meshes for every stronghold, armored vehicle, siege mortar,
// arch bridge, conifer forest, and canyon rock crag. Zero generic cubes!

import { MAP_W, MAP_H, RIVER_X, ANCHOR_COORDS, RIDGE_OVERLOOK, ROADS } from '/app/world.js';

export function to3D(gx, gy) {
    return [(gx - MAP_W * 0.5) * 0.5, (gy - MAP_H * 0.5) * 0.5];
}

export function from3D(wx, wz) {
    return { x: wx / 0.5 + MAP_W * 0.5, y: wz / 0.5 + MAP_H * 0.5 };
}

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function smoothstep(e0, e1, x) {
    const span = e1 - e0;
    const t = clamp((x - e0) / (span !== 0 ? span : 1), 0, 1);
    return t * t * (3 - 2 * t);
}

function hash2(x, z) {
    const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
    return s - Math.floor(s);
}

function vnoise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x, z) {
    return vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 11.3, z * 2.1 - 7.1) * 0.30 + vnoise(x * 4.3 - 3.7, z * 4.3 + 5.9) * 0.15;
}

export function riverCenterX(wz) {
    const base = (RIVER_X - MAP_W * 0.5) * 0.5; // -0.5
    // Straight through the bridge at wz=0, curving gracefully north and south
    const bendMask = smoothstep(1.8, 5.5, Math.abs(wz));
    return base + Math.sin(wz * 0.24) * 1.15 * bendMask;
}

// Distance from world point (wx, wz) to nearest road polyline
const ROAD_SEGS_3D = [];
for (const poly of ROADS) {
    for (let i = 0; i < poly.length - 1; i++) {
        const [x0, z0] = to3D(poly[i].x, poly[i].y);
        const [x1, z1] = to3D(poly[i + 1].x, poly[i + 1].y);
        ROAD_SEGS_3D.push([x0, z0, x1, z1]);
    }
}

export function distToRoad(wx, wz) {
    let best = 999;
    for (let i = 0; i < ROAD_SEGS_3D.length; i++) {
        const s = ROAD_SEGS_3D[i];
        const dx = s[2] - s[0], dz = s[3] - s[1];
        const len2 = dx * dx + dz * dz || 1;
        const t = clamp(((wx - s[0]) * dx + (wz - s[1]) * dz) / len2, 0, 1);
        const d = Math.hypot(wx - (s[0] + dx * t), wz - (s[1] + dz * t));
        if (d < best) best = d;
    }
    return best;
}

const [CIT_X, CIT_Z] = to3D(ANCHOR_COORDS.citadel.x, ANCHOR_COORDS.citadel.y);
const [NTH_X, NTH_Z] = to3D(ANCHOR_COORDS.north_pass.x, ANCHOR_COORDS.north_pass.y);
const [QRY_X, QRY_Z] = to3D(ANCHOR_COORDS.iron_quarry.x, ANCHOR_COORDS.iron_quarry.y);
const [RDG_X, RDG_Z] = to3D(RIDGE_OVERLOOK.x, RIDGE_OVERLOOK.y);

// Continuous sculpted valley elevation at world (wx, wz)
export function terrainHeight(wx, wz) {
    const n = fbm(wx * 0.14 + 4.2, wz * 0.14 - 2.1);
    let h = 0.08 + (n - 0.5) * 0.55;

    // Gentle valley rim rising into mountains at the northern & outer flanks
    const northWall = smoothstep(-5.5, -13.5, wz) * (2.6 + fbm(wx * 0.35, wz * 0.35) * 2.8);
    // Carve North Pass saddle around (NTH_X, NTH_Z)
    const passCut = 1 - 0.82 * Math.exp(-((wx - NTH_X) * (wx - NTH_X)) / 8.5 - ((wz - NTH_Z) * (wz - NTH_Z)) / 12.0);
    h += northWall * passCut;

    // Twin alpine crags flanking North Pass
    const cragL = Math.exp(-((wx - (NTH_X - 3.6)) ** 2) / 5.5 - ((wz - (NTH_Z - 1.4)) ** 2) / 5.5) * 2.4;
    const cragR = Math.exp(-((wx - (NTH_X + 4.0)) ** 2) / 6.5 - ((wz - (NTH_Z - 1.0)) ** 2) / 6.5) * 2.7;
    h += (cragL + cragR) * (0.75 + 0.5 * vnoise(wx * 0.9, wz * 0.9));

    // Outer east/west hills for natural diorama framing
    h += smoothstep(13.0, 20.5, Math.abs(wx)) * (1.8 + n * 1.4);
    h += smoothstep(9.5, 15.0, wz) * (1.2 + n * 1.1);

    // Elevated Western Ridge Overlook (tactical high ground for Fall Back & Lure!)
    const dRidge = Math.hypot((wx - RDG_X) * 0.85, (wz - RDG_Z) * 1.15);
    const ridgePlat = (1 - smoothstep(1.3, 3.2, dRidge)) * 1.15;
    h = Math.max(h, ridgePlat);

    // Flatten stronghold pads slightly for clean architectural seating
    const dCit = Math.hypot(wx - CIT_X, wz - CIT_Z);
    h = h * smoothstep(2.0, 4.2, dCit) + 0.42 * (1 - smoothstep(2.0, 4.2, dCit));

    const dNth = Math.hypot(wx - NTH_X, wz - NTH_Z);
    h = h * smoothstep(1.6, 3.4, dNth) + 0.48 * (1 - smoothstep(1.6, 3.4, dNth));

    // Quarry terraced strip-mine
    const dQry = Math.hypot((wx - QRY_X) * 0.8, (wz - QRY_Z) * 1.05);
    if (dQry < 4.5) {
        const qBlend = 1 - smoothstep(2.4, 4.5, dQry);
        const rim = Math.exp(-((dQry - 3.0) ** 2) / 0.8) * 0.65;
        h = h * (1 - qBlend) + (0.18 + rim) * qBlend;
    }

    // Carve deep rocky river gorge down the center
    const rx = riverCenterX(wz);
    const dRiv = Math.abs(wx - rx);
    const gorge = 1 - smoothstep(1.35, 3.1, dRiv);
    const channel = 1 - smoothstep(0.95, 1.8, dRiv);
    h = h * (1 - gorge) + (-0.25 * gorge) - 1.38 * channel;

    // Grade road approaches cleanly up to bridge abutments
    const rd = distToRoad(wx, wz);
    if (rd < 1.35 && dRiv > 1.75) {
        const rBlend = (1 - smoothstep(0.42, 1.35, rd)) * 0.65;
        const targetH = Math.max(0.14, h * 0.65 + 0.08);
        h = h * (1 - rBlend) + targetH * rBlend;
    }
    return h;
}

export function terrainHeightGrid(gx, gy) {
    const [wx, wz] = to3D(gx, gy);
    // On the bridge span itself, return bridge deck height!
    if (Math.abs(wx + 0.5) < 2.1 && Math.abs(wz) < 1.35) return 0.34;
    return terrainHeight(wx, wz);
}

// Build high-detail sculpted valley terrain mesh with smooth vertex normals & biome vertex colors
export function buildTerrainMesh() {
    const nx = 120, nz = 92;
    const minX = -20.5, maxX = 20.5, minZ = -15.5, maxZ = 15.5;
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
            uvs[idx * 2] = vx * 8;
            uvs[idx * 2 + 1] = vz * 8;
        }
    }

    const stepX = (maxX - minX) / nx;
    const stepZ = (maxZ - minZ) / nz;
    for (let iz = 0; iz <= nz; iz++) {
        const wz = minZ + (iz / nz) * (maxZ - minZ);
        for (let ix = 0; ix <= nx; ix++) {
            const wx = minX + (ix / nx) * (maxX - minX);
            const idx = iz * (nx + 1) + ix;
            const hL = hGrid[iz * (nx + 1) + Math.max(0, ix - 1)];
            const hR = hGrid[iz * (nx + 1) + Math.min(nx, ix + 1)];
            const hD = hGrid[Math.max(0, iz - 1) * (nx + 1) + ix];
            const hU = hGrid[Math.min(nz, iz + 1) * (nx + 1) + ix];
            const denomX = 2 * stepX;
            const denomZ = 2 * stepZ;
            let nxv = (hL - hR) / (denomX !== 0 ? denomX : 1);
            let nyv = 1.0;
            let nzv = (hD - hU) / (denomZ !== 0 ? denomZ : 1);
            const nl = Math.hypot(nxv, nyv, nzv) || 1;
            nxv /= nl; nyv /= nl; nzv /= nl;
            normals[idx * 3] = nxv;
            normals[idx * 3 + 1] = nyv;
            normals[idx * 3 + 2] = nzv;

            // Rich linear-space biome coloring: pine meadow, slate rock cliffs, ochre quarry, wet riverbed, tarmac road
            const h = hGrid[idx];
            const slope = 1 - nyv;
            const dRiv = Math.abs(wx - riverCenterX(wz));
            const rd = distToRoad(wx, wz);
            const dQry = Math.hypot((wx - QRY_X) * 0.8, (wz - QRY_Z) * 1.05);
            const dRidge = Math.hypot((wx - RDG_X) * 0.85, (wz - RDG_Z) * 1.15);
            const grain = (vnoise(wx * 1.8, wz * 1.8) - 0.5) * 0.04;

            // Base alpine olive-slate highland grass
            let r = 0.085 + grain * 0.5;
            let g = 0.115 + grain * 0.6;
            let b = 0.075 + grain * 0.4;

            // Rocky slopes & alpine peaks -> cool weathered granite
            const rockMix = clamp(smoothstep(0.10, 0.34, slope) + smoothstep(1.3, 3.0, h) * 0.75, 0, 1);
            r = r * (1 - rockMix) + (0.14 + grain) * rockMix;
            g = g * (1 - rockMix) + (0.15 + grain) * rockMix;
            b = b * (1 - rockMix) + (0.17 + grain) * rockMix;

            // High snow/frost dusting on northern mountain crests
            const snow = smoothstep(2.9, 4.1, h) * (1 - smoothstep(0.25, 0.55, slope));
            r = r * (1 - snow) + 0.52 * snow;
            g = g * (1 - snow) + 0.56 * snow;
            b = b * (1 - snow) + 0.62 * snow;

            // Western Ridge defensive rock overlook (lighter tactical slate)
            if (dRidge < 2.2) {
                const rm = (1 - smoothstep(1.2, 2.2, dRidge)) * 0.65;
                r = r * (1 - rm) + 0.17 * rm;
                g = g * (1 - rm) + 0.21 * rm;
                b = b * (1 - rm) + 0.23 * rm;
            }

            // Southeast iron quarry -> warm terracotta / rust ochre
            if (dQry < 4.5) {
                const qm = 1 - smoothstep(2.1, 4.5, dQry);
                r = r * (1 - qm) + (0.26 + grain) * qm;
                g = g * (1 - qm) + (0.13 + grain * 0.5) * qm;
                b = b * (1 - qm) + (0.07 + grain * 0.3) * qm;
            }

            // Wet stony riverbed & gravel shores
            if (dRiv < 2.6) {
                const wm = 1 - smoothstep(1.1, 2.6, dRiv);
                r = r * (1 - wm) + 0.075 * wm;
                g = g * (1 - wm) + 0.095 * wm;
                b = b * (1 - wm) + 0.115 * wm;
            }

            // Compacted asphalt / gravel supply roads
            if (rd < 0.85 && dRiv > 1.75) {
                const rm = 1 - smoothstep(0.38, 0.85, rd);
                r = r * (1 - rm) + 0.11 * rm;
                g = g * (1 - rm) + 0.12 * rm;
                b = b * (1 - rm) + 0.135 * rm;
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
    const obj = { positions, normals, colors, uvs, indices };
    return typeof Mesh === 'function' ? new Mesh(obj) : obj;
}

export function buildRiverWaterMesh() {
    const nx = 14, nz = 72;
    const minZ = -15.5, maxZ = 15.5;
    const vCount = (nx + 1) * (nz + 1);
    const positions = new Float32Array(vCount * 3);
    const normals = new Float32Array(vCount * 3);
    const colors = new Float32Array(vCount * 4);
    const uvs = new Float32Array(vCount * 2);

    for (let iz = 0; iz <= nz; iz++) {
        const vz = iz / nz;
        const wz = minZ + vz * (maxZ - minZ);
        const cx = riverCenterX(wz);
        for (let ix = 0; ix <= nx; ix++) {
            const vx = ix / nx;
            const across = (vx - 0.5) * 4.2;
            const wx = cx + across;
            const idx = iz * (nx + 1) + ix;
            positions[idx * 3] = wx;
            positions[idx * 3 + 1] = -0.64;
            positions[idx * 3 + 2] = wz;
            normals[idx * 3] = 0; normals[idx * 3 + 1] = 1; normals[idx * 3 + 2] = 0;
            uvs[idx * 2] = vx; uvs[idx * 2 + 1] = vz * 12;
            const edge = Math.abs(across) / 2.1;
            const foam = smoothstep(0.72, 1.0, edge) * 0.22;
            colors[idx * 4] = 0.018 + foam * 0.7;
            colors[idx * 4 + 1] = 0.085 + foam * 0.85;
            colors[idx * 4 + 2] = 0.165 + foam;
            colors[idx * 4 + 3] = 0.88;
        }
    }
    const indices = new Uint32Array(nx * nz * 6);
    let ptr = 0;
    for (let iz = 0; iz < nz; iz++) {
        for (let ix = 0; ix < nx; ix++) {
            const a = iz * (nx + 1) + ix;
            indices[ptr++] = a; indices[ptr++] = a + nx + 1; indices[ptr++] = a + 1;
            indices[ptr++] = a + 1; indices[ptr++] = a + nx + 1; indices[ptr++] = a + nx + 2;
        }
    }
    const obj = { positions, normals, colors, uvs, indices };
    return typeof Mesh === 'function' ? new Mesh(obj) : obj;
}

// ── Faceted Procedural Mesh Builder for Sculpted Units & Architecture ────────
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
    // Arbitrary 8-corner hexahedron (tapered hulls, sloped armor glacis, turrets, booms!)
    hex(bot, top, rgb) {
        // bot: [fl, fr, br, bl], top: [fl, fr, br, bl] (looking down +Y)
        this.quad(top[0], top[3], top[2], top[1], rgb); // top
        this.quad(bot[0], bot[1], bot[2], bot[3], rgb); // bottom
        this.quad(bot[0], top[0], top[1], bot[1], rgb); // front
        this.quad(bot[1], top[1], top[2], bot[2], rgb); // right
        this.quad(bot[2], top[2], top[3], bot[3], rgb); // back
        this.quad(bot[3], top[3], top[0], bot[0], rgb); // left
    }
    box(cx, cy, cz, sx, sy, sz, rgb, taperTopX = 1, taperTopZ = 1, shiftTopZ = 0) {
        const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
        const tx = hx * taperTopX, tz = hz * taperTopZ;
        const bot = [
            [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz],
            [cx + hx, cy - hy, cz - hz], [cx - hx, cy - hy, cz - hz],
        ];
        const top = [
            [cx - tx, cy + hy, cz + tz + shiftTopZ], [cx + tx, cy + hy, cz + tz + shiftTopZ],
            [cx + tx, cy + hy, cz - tz + shiftTopZ], [cx - tx, cy + hy, cz - tz + shiftTopZ],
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
    // Rotated beam between two 3D points (for barrels, bridge trusses, cranes, mortar tubes)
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
        const obj = {
            positions: new Float32Array(this.pos),
            normals: new Float32Array(this.nrm),
            colors: new Float32Array(this.col),
            indices: new Uint32Array(this.idx),
        };
        return typeof Mesh === 'function' ? new Mesh(obj) : obj;
    }
}

// ── Custom Unit, Architecture, Foliage & VFX Geometries ──────────────────────
export function buildAllGeometries() {
    const steelDark = [0.09, 0.11, 0.14], steelMid = [0.22, 0.26, 0.31], steelLit = [0.38, 0.43, 0.50];
    const cyan = [0.16, 0.72, 0.96], emerald = [0.14, 0.78, 0.52], amber = [0.92, 0.58, 0.10];
    const crimson = [0.76, 0.10, 0.16], coal = [0.06, 0.06, 0.08], rust = [0.36, 0.18, 0.10];

    // 1. Vanguard Heavy Tank Hull (sloped glacis + armored tracks + cyan trim)
    const tankHull = new MeshBuilder();
    tankHull.box(0, 0.20, 0, 0.62, 0.24, 1.05, [0.14, 0.24, 0.34], 0.78, 0.74, -0.05);
    tankHull.box(-0.36, 0.13, 0, 0.18, 0.22, 1.12, coal, 0.9, 0.88, 0); // left tread
    tankHull.box(0.36, 0.13, 0, 0.18, 0.22, 1.12, coal, 0.9, 0.88, 0);  // right tread
    tankHull.box(0, 0.24, -0.34, 0.44, 0.12, 0.28, steelDark, 0.85, 0.85, 0); // rear engine grille
    tankHull.box(0, 0.27, 0.40, 0.42, 0.06, 0.10, cyan); // front glacis ID bar

    // 2. Vanguard Rotating Turret + Long Main Cannon
    const tankTurret = new MeshBuilder();
    tankTurret.box(0, 0.12, -0.04, 0.50, 0.22, 0.58, [0.18, 0.32, 0.46], 0.72, 0.72, -0.04);
    tankTurret.box(0, 0.25, -0.08, 0.20, 0.07, 0.22, cyan); // commander visor optics
    tankTurret.strut([0, 0.13, 0.22], [0, 0.15, 0.98], 0.052, steelLit, 6); // main gun barrel
    tankTurret.strut([0, 0.15, 0.94], [0, 0.15, 1.05], 0.075, steelDark, 6); // muzzle brake

    // 3. Rangers Fast Recon Skimmer (swept delta hull + twin thrusters + emerald sensor)
    const rangerHull = new MeshBuilder();
    rangerHull.box(0, 0.24, 0.05, 0.52, 0.18, 0.96, [0.10, 0.28, 0.24], 0.55, 0.58, -0.08);
    rangerHull.box(-0.36, 0.20, -0.18, 0.24, 0.13, 0.56, [0.14, 0.36, 0.30], 0.65, 0.75, 0);
    rangerHull.box(0.36, 0.20, -0.18, 0.24, 0.13, 0.56, [0.14, 0.36, 0.30], 0.65, 0.75, 0);
    rangerHull.box(0, 0.34, 0.08, 0.26, 0.09, 0.34, emerald, 0.65, 0.7, 0);
    rangerHull.strut([-0.10, 0.24, 0.42], [-0.10, 0.24, 0.82], 0.028, steelLit, 5);
    rangerHull.strut([0.10, 0.24, 0.42], [0.10, 0.24, 0.82], 0.028, steelLit, 5);

    // 4. Battery Heavy SPG Artillery (tracked chassis + elevated twin howitzers)
    const artyHull = new MeshBuilder();
    artyHull.box(0, 0.18, 0, 0.68, 0.22, 1.08, [0.28, 0.24, 0.18], 0.82, 0.84, 0);
    artyHull.box(-0.38, 0.13, 0, 0.18, 0.22, 1.14, coal);
    artyHull.box(0.38, 0.13, 0, 0.18, 0.22, 1.14, coal);
    artyHull.box(0, 0.12, -0.60, 0.62, 0.14, 0.14, steelDark); // recoil spade

    const artyTurret = new MeshBuilder();
    artyTurret.box(0, 0.14, -0.10, 0.52, 0.24, 0.52, [0.36, 0.28, 0.16], 0.8, 0.82, 0);
    artyTurret.box(0, 0.27, -0.10, 0.36, 0.06, 0.20, amber);
    artyTurret.strut([-0.11, 0.20, 0.08], [-0.11, 0.64, 0.92], 0.046, steelLit, 6);
    artyTurret.strut([0.11, 0.20, 0.08], [0.11, 0.64, 0.92], 0.046, steelLit, 6);

    // 5. Armored 6x6 Supply Convoy Truck (cab + windshield + crates + wheels + roof beacon)
    const convoyTruck = new MeshBuilder();
    convoyTruck.box(0, 0.26, 0.36, 0.48, 0.30, 0.42, amber, 0.84, 0.78, -0.05); // cab
    convoyTruck.box(0, 0.31, 0.50, 0.38, 0.12, 0.08, [0.06, 0.14, 0.20]); // windshield
    convoyTruck.box(0, 0.20, -0.22, 0.52, 0.14, 0.76, steelDark); // flatbed
    convoyTruck.box(-0.12, 0.35, -0.14, 0.22, 0.20, 0.30, [0.34, 0.30, 0.16]); // ammo crate
    convoyTruck.box(0.12, 0.34, -0.34, 0.22, 0.18, 0.28, [0.24, 0.32, 0.20]); // steel crate
    convoyTruck.box(0, 0.44, 0.34, 0.12, 0.07, 0.12, [1.0, 0.86, 0.25]); // beacon
    for (const wz of [0.36, -0.06, -0.42]) {
        convoyTruck.box(-0.27, 0.10, wz, 0.10, 0.20, 0.20, coal);
        convoyTruck.box(0.27, 0.10, wz, 0.10, 0.20, 0.20, coal);
    }

    // 6. Bridge Engineer Crane Rig
    const engineerRig = new MeshBuilder();
    engineerRig.box(0, 0.20, 0, 0.58, 0.24, 0.86, [0.10, 0.34, 0.38], 0.85, 0.85, 0);
    engineerRig.box(-0.32, 0.12, 0, 0.14, 0.20, 0.90, coal);
    engineerRig.box(0.32, 0.12, 0, 0.14, 0.20, 0.90, coal);
    engineerRig.strut([0, 0.30, -0.12], [0, 0.82, 0.66], 0.055, [0.20, 0.82, 0.86], 5); // crane boom
    engineerRig.box(0, 0.82, 0.68, 0.14, 0.14, 0.14, cyan);

    // 7. Enemy Raider Assault Buggy (sharp crimson-obsidian delta wedge)
    const raiderHull = new MeshBuilder();
    raiderHull.box(0, 0.22, 0, 0.52, 0.20, 0.82, coal, 0.55, 0.62, -0.08);
    raiderHull.box(0, 0.31, -0.04, 0.36, 0.10, 0.48, crimson, 0.6, 0.7, 0);
    raiderHull.strut([-0.22, 0.18, 0.15], [-0.14, 0.16, 0.62], 0.048, crimson, 4); // left tusk
    raiderHull.strut([0.22, 0.18, 0.15], [0.14, 0.16, 0.62], 0.048, crimson, 4);   // right tusk
    raiderHull.box(0, 0.34, 0.18, 0.22, 0.05, 0.08, [1.0, 0.25, 0.20]); // red visor

    // 8. Enemy Heavy Siege Mortar Platform (4 spider legs + thick glowing mortar barrel)
    const mortarHull = new MeshBuilder();
    mortarHull.frustum(0, 0.18, 0, 0.44, 0.42, 0.34, 6, coal);
    mortarHull.frustum(0, 0.40, 0, 0.34, 0.50, 0.28, 6, crimson);
    for (let i = 0; i < 4; i++) {
        const a = (i * 0.5 + 0.25) * Math.PI;
        const ca = Math.cos(a), sa = Math.sin(a);
        mortarHull.strut([ca * 0.32, 0.32, sa * 0.32], [ca * 0.68, 0.04, sa * 0.68], 0.065, steelDark, 5);
    }
    mortarHull.strut([0, 0.42, -0.10], [0, 1.05, 0.52], 0.11, [0.22, 0.14, 0.14], 8); // mortar tube
    mortarHull.strut([0, 0.96, 0.44], [0, 1.08, 0.55], 0.13, [1.0, 0.38, 0.10], 8);  // glowing muzzle ring

    // 9. Citadel Armored Command Keep (octagonal stepped fortress + 4 corner turrets)
    const citadelKeep = new MeshBuilder();
    citadelKeep.frustum(0, 0, 0, 2.35, 0.85, 1.95, 8, steelDark, Math.PI / 8);
    citadelKeep.frustum(0, 0.85, 0, 1.45, 1.65, 1.15, 8, steelMid, Math.PI / 8);
    citadelKeep.frustum(0, 1.65, 0, 0.58, 2.25, 0.38, 8, cyan, Math.PI / 8); // glowing command spire
    for (let i = 0; i < 4; i++) {
        const a = (i * 0.5 + 0.25) * Math.PI;
        citadelKeep.frustum(Math.cos(a) * 1.75, 0, Math.sin(a) * 1.75, 0.48, 1.35, 0.36, 6, steelMid);
    }

    // 10. Rotating Radar Dish
    const radarDish = new MeshBuilder();
    radarDish.strut([0, 0, 0], [0, 0.65, 0], 0.07, steelLit, 6);
    radarDish.box(0, 0.72, 0.08, 0.82, 0.34, 0.10, steelLit, 0.72, 1.0, 0);
    radarDish.box(0, 0.72, 0.16, 0.14, 0.12, 0.14, cyan);

    // 11. Steel Arch River Bridge (stone river piers + parabolic twin truss arches + overhead bracing)
    const bridgeArch = new MeshBuilder();
    // Stone abutments & deep river piers
    bridgeArch.box(-1.85, -0.45, 0, 0.95, 1.55, 2.65, [0.22, 0.24, 0.27], 0.86, 0.92, 0);
    bridgeArch.box(1.85, -0.45, 0, 0.95, 1.55, 2.65, [0.22, 0.24, 0.27], 0.86, 0.92, 0);
    bridgeArch.box(-0.70, -1.05, 0, 0.36, 1.65, 2.20, steelDark, 0.8, 0.9, 0);
    bridgeArch.box(0.70, -1.05, 0, 0.36, 1.65, 2.20, steelDark, 0.8, 0.9, 0);
    // Twin parabolic steel arches spanning X in [-1.65, +1.65] at Z = ±1.15
    const segs = 10;
    for (const sz of [-1.15, 1.15]) {
        for (let i = 0; i < segs; i++) {
            const u0 = (i / segs) * 2 - 1, u1 = ((i + 1) / segs) * 2 - 1;
            const x0 = u0 * 1.65, x1 = u1 * 1.65;
            const y0 = 0.28 + (1 - u0 * u0) * 1.48;
            const y1 = 0.28 + (1 - u1 * u1) * 1.48;
            bridgeArch.strut([x0, y0, sz], [x1, y1, sz], 0.085, steelLit, 6);
            if (i > 0 && i < segs) {
                bridgeArch.strut([x0, 0.24, sz], [x0, y0, sz], 0.042, steelMid, 5); // vertical hangers
            }
        }
    }
    // Overhead cross-braces linking north & south arches
    for (const ux of [-0.95, -0.32, 0.32, 0.95]) {
        const u = ux / 1.65;
        const y = 0.28 + (1 - u * u) * 1.48;
        bridgeArch.strut([ux, y, -1.15], [ux, y, 1.15], 0.05, steelMid, 5);
    }

    // 12. Independent Collapsible Bridge Road Deck Segment (x3)
    const bridgeDeck = new MeshBuilder();
    bridgeDeck.box(0, 0, 0, 1.06, 0.20, 2.18, [0.18, 0.21, 0.25]);
    bridgeDeck.box(0, 0.11, 0, 0.96, 0.025, 0.12, amber); // centerline road stripe
    bridgeDeck.box(0, 0.16, -1.02, 1.04, 0.14, 0.10, steelLit);
    bridgeDeck.box(0, 0.16, 1.02, 1.04, 0.14, 0.10, steelLit);

    // 13. North Pass Bastion Gatehouse
    const bastionFort = new MeshBuilder();
    bastionFort.frustum(0, 0, 0, 1.65, 0.85, 1.32, 6, steelDark);
    bastionFort.box(0, 0.95, 0, 1.45, 0.45, 1.15, steelMid, 0.82, 0.82, 0);
    bastionFort.box(0, 0.92, 0.52, 0.86, 0.12, 0.12, amber); // firing slit glow
    bastionFort.frustum(-0.9, 0, -0.65, 0.42, 1.55, 0.30, 6, steelMid);
    bastionFort.frustum(0.9, 0, -0.65, 0.42, 1.55, 0.30, 6, steelMid);

    // 14. Iron Quarry Refinery & Smelter Furnace
    const quarryRefinery = new MeshBuilder();
    quarryRefinery.box(0, 0.42, 0, 2.15, 0.84, 1.65, rust, 0.88, 0.88, 0);
    quarryRefinery.box(-0.75, 0.92, -0.35, 0.82, 0.65, 0.82, steelDark, 0.85, 0.85, 0);
    quarryRefinery.frustum(0.75, 0.35, -0.35, 0.44, 1.95, 0.26, 8, steelDark); // furnace stack
    quarryRefinery.frustum(0.75, 1.88, -0.35, 0.28, 2.08, 0.24, 8, amber);     // molten furnace lip
    quarryRefinery.strut([-1.25, 0.15, 0.85], [0.15, 0.92, 0.25], 0.12, steelMid, 4); // ore conveyor

    // 15. Multi-Tier Alpine Pine Tree (for createInstancedMesh)
    const pineTree = new MeshBuilder();
    pineTree.frustum(0, 0, 0, 0.10, 0.48, 0.06, 5, [0.16, 0.10, 0.06]);
    pineTree.frustum(0, 0.32, 0, 0.56, 1.05, 0.08, 6, [0.04, 0.12, 0.06]);
    pineTree.frustum(0, 0.72, 0, 0.44, 1.48, 0.06, 6, [0.05, 0.15, 0.07], 0.5);
    pineTree.frustum(0, 1.12, 0, 0.30, 1.82, 0.01, 6, [0.06, 0.18, 0.08], 1.0);

    // 16. Faceted Canyon Boulder (for createInstancedMesh)
    const rockCrag = new MeshBuilder();
    rockCrag.frustum(0, -0.15, 0, 0.62, 0.35, 0.52, 6, [0.16, 0.17, 0.19]);
    rockCrag.frustum(0.06, 0.35, -0.04, 0.52, 0.72, 0.16, 6, [0.22, 0.23, 0.26], 0.4);

    // 17. Crisp Slim Tactical Ground Ring & Order Chevron (tinted via vertexColorTint: true!)
    const groundRing = new MeshBuilder();
    const rSegs = 36, rIn = 0.90, rOut = 0.985;
    for (let i = 0; i < rSegs; i++) {
        const a0 = (i / rSegs) * Math.PI * 2, a1 = ((i + 1) / rSegs) * Math.PI * 2;
        const p0 = [Math.cos(a0) * rIn, 0.05, Math.sin(a0) * rIn];
        const p1 = [Math.cos(a0) * rOut, 0.05, Math.sin(a0) * rOut];
        const p2 = [Math.cos(a1) * rOut, 0.05, Math.sin(a1) * rOut];
        const p3 = [Math.cos(a1) * rIn, 0.05, Math.sin(a1) * rIn];
        groundRing.quad(p0, p3, p2, p1, [1, 1, 1]);
    }

    const orderChevron = new MeshBuilder();
    orderChevron.tri([0, 0.05, 0.55], [-0.42, 0.05, -0.35], [0, 0.05, -0.05], [1, 1, 1]);
    orderChevron.tri([0, 0.05, 0.55], [0, 0.05, -0.05], [0.42, 0.05, -0.35], [1, 1, 1]);

    // 18. Mortar Shell & Tracer Bolt
    const shellGeo = new MeshBuilder();
    shellGeo.frustum(0, -0.12, 0, 0.08, 0.16, 0.01, 6, [1.0, 0.55, 0.15]);

    return {
        tankHull: tankHull.build(),
        tankTurret: tankTurret.build(),
        rangerHull: rangerHull.build(),
        artyHull: artyHull.build(),
        artyTurret: artyTurret.build(),
        convoyTruck: convoyTruck.build(),
        engineerRig: engineerRig.build(),
        raiderHull: raiderHull.build(),
        mortarHull: mortarHull.build(),
        citadelKeep: citadelKeep.build(),
        radarDish: radarDish.build(),
        bridgeArch: bridgeArch.build(),
        bridgeDeck: bridgeDeck.build(),
        bastionFort: bastionFort.build(),
        quarryRefinery: quarryRefinery.build(),
        pineTree: pineTree.build(),
        rockCrag: rockCrag.build(),
        groundRing: groundRing.build(),
        orderChevron: orderChevron.build(),
        shellGeo: shellGeo.build(),
    };
}
