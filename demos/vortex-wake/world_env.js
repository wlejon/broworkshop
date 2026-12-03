// demos/vortex-wake/world_env.js — Large Open-World Coastal Strait Environment:
// Vast 440x440 horizon ocean skirt, sculpted north/south coastal mountain headlands & sandy
// beaches framing the 512x256 wake strait, inhabited port skyline & piers, and a crimson
// suspension bridge spanning the western strait entrance.

const OCEAN_SKIRT_BK = /* brokernel */ `
module vortex_ocean_skirt;
import mesh;
import scene;

pub fn vertex(v: mesh::Vertex) -> mesh::Vertex {
    var out = v;
    out.v0 = vec4<f32>(v.pos.x, v.pos.y, v.pos.z, 0.0);
    return out;
}

pub fn fragment(v: mesh::Vertex, s: mesh::Surface) -> mesh::Surface {
    var out = s;
    let p = v.v0.xz;
    let r1 = sin(p.x * 0.55 + p.y * 0.32) * 0.035;
    let r2 = cos(p.x * 0.28 - p.y * 0.62) * 0.030;
    let dist = length(p);
    let horizonTint = clamp((dist - 42.0) / 140.0, 0.0, 1.0);
    let deep = vec3<f32>(0.014, 0.082, 0.168);
    let farSea = vec3<f32>(0.042, 0.135, 0.245);
    out.normal = normalize(vec3<f32>(r1, 1.0, r2));
    out.base_color = mix(deep, farSea, horizonTint * 0.65);
    out.roughness = mix(0.10, 0.28, horizonTint);
    out.metallic = 0.06;
    return out;
}
`;

const COAST_TERRAIN_BK = /* brokernel */ `
module vortex_coast_terrain;
import mesh;

pub fn vertex(v: mesh::Vertex) -> mesh::Vertex {
    var out = v;
    out.v0 = vec4<f32>(v.pos.x, v.pos.y, v.pos.z, 0.0);
    return out;
}

pub fn fragment(v: mesh::Vertex, s: mesh::Surface) -> mesh::Surface {
    var out = s;
    let wp = v.v0.xyz;
    let h = wp.y;
    let grain = 0.92 + 0.08 * sin(wp.x * 1.9) * cos(wp.z * 1.7);
    let sand = vec3<f32>(0.68, 0.61, 0.48);
    let grass = vec3<f32>(0.24, 0.36, 0.22);
    let forest = vec3<f32>(0.15, 0.26, 0.18);
    let rock = vec3<f32>(0.34, 0.36, 0.39);
    let ridge = vec3<f32>(0.54, 0.57, 0.61);

    var col = sand;
    col = mix(col, grass, smoothstep(0.18, 0.95, h));
    col = mix(col, forest, smoothstep(1.2, 3.6, h));
    col = mix(col, rock, smoothstep(4.2, 7.6, h));
    col = mix(col, ridge, smoothstep(8.8, 12.2, h));

    // Steep coastal cliffs expose weathered granite rock
    let steep = 1.0 - clamp(v.normal.y, 0.0, 1.0);
    col = mix(col, rock * 0.88, smoothstep(0.18, 0.45, steep));

    out.base_color = col * grain;
    out.roughness = mix(0.88, 0.95, smoothstep(0.3, 4.0, h));
    out.metallic = 0.02;
    return out;
}
`;

function buildOceanSkirtMesh() {
    // 4 ocean panels surrounding [-24..24] x [-12..12] out to [-220..220] x [-220..220]
    const panels = [
        [-220, -24, -220, 220],  // West open sea
        [  24, 220, -220, 220],  // East open sea
        [ -24,  24, -220, -12],  // North beyond coastline
        [ -24,  24,   12, 220],  // South beyond coastline
    ];
    const pos = [], nrm = [], uv = [], idx = [];
    for (const [x0, x1, z0, z1] of panels) {
        const b = (pos.length / 3) | 0;
        pos.push(x0, 0.0, z0, x1, 0.0, z0, x0, 0.0, z1, x1, 0.0, z1);
        for (let k = 0; k < 4; k++) nrm.push(0, 1, 0);
        uv.push(0, 0, 1, 0, 0, 1, 1, 1);
        idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    return new Mesh({
        positions: new Float32Array(pos),
        normals: new Float32Array(nrm),
        uvs: new Float32Array(uv),
        indices: new Uint32Array(idx),
    });
}

function coastalHeight(x, zAbs, side) {
    // Organic meandering coastline hugging zAbs ~ 12.2..14.8 so strait reads as a natural sea channel
    const cove = Math.sin(x * 0.065 + side * 1.4) * 1.45 + Math.cos(x * 0.14 - side * 0.8) * 0.65;
    const shoreDist = zAbs - (12.1 + cove);
    if (shoreDist < 0.0) {
        return Math.max(-2.2, shoreDist * 0.65);
    }
    const rise = Math.min(1.0, shoreDist / 16.0);
    const r1 = 0.5 + 0.5 * Math.sin(x * 0.052 + zAbs * 0.048 + side * 2.1);
    const r2 = 0.5 + 0.5 * Math.cos(x * 0.115 - zAbs * 0.085 + side * 0.7);
    const r3 = 0.5 + 0.5 * Math.sin(x * 0.24 + zAbs * 0.19);
    // Keep harbor terrace flatter near x in [-16..16], zAbs in [12..21] for port skyline
    const harborFlat = Math.exp(-Math.pow(x / 20.0, 2.0)) * Math.exp(-Math.pow((shoreDist - 3.5) / 6.5, 2.0));
    const peak = (1.6 + 8.8 * r1 * r1 + 3.6 * r2 + 0.9 * r3) * Math.pow(rise, 0.85);
    // Taper gently at extreme x/z edges toward distant sea horizon
    const fadeX = 1.0 - Math.max(0.0, (Math.abs(x) - 105.0) / 50.0);
    const fadeZ = 1.0 - Math.max(0.0, (zAbs - 74.0) / 28.0);
    const env = Math.max(0.0, fadeX) * Math.max(0.0, fadeZ);
    const h = peak * (1.0 - 0.58 * harborFlat) * env;
    return Math.max(-0.5, h - 0.15 * (1.0 - env));
}

function buildCoastalPeninsulaMesh(zSign) {
    const segX = 88, segZ = 32;
    const nx = segX + 1, nz = segZ + 1;
    const positions = new Float32Array(nx * nz * 3);
    const normals = new Float32Array(nx * nz * 3);
    const uvs = new Float32Array(nx * nz * 2);
    const indices = new Uint32Array(segX * segZ * 6);
    const side = zSign > 0 ? 1 : -1;

    for (let j = 0; j < nz; j++) {
        const tz = j / segZ;
        const zAbs = 10.6 + tz * 86.0;
        const z = zSign * zAbs;
        for (let i = 0; i < nx; i++) {
            const tx = i / segX;
            const x = -150.0 + tx * 300.0;
            const y = coastalHeight(x, zAbs, side);
            const v = j * nx + i;
            positions[v * 3 + 0] = x;
            positions[v * 3 + 1] = y;
            positions[v * 3 + 2] = z;
            uvs[v * 2 + 0] = tx;
            uvs[v * 2 + 1] = tz;
        }
    }
    // Finite-difference terrain normals
    for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
            const iL = Math.max(0, i - 1), iR = Math.min(nx - 1, i + 1);
            const jD = Math.max(0, j - 1), jU = Math.min(nz - 1, j + 1);
            const vL = (j * nx + iL) * 3, vR = (j * nx + iR) * 3;
            const vD = (jD * nx + i) * 3, vU = (jU * nx + i) * 3;
            const dxX = positions[vR] - positions[vL], dxY = positions[vR + 1] - positions[vL + 1];
            const dzY = positions[vU + 1] - positions[vD + 1], dzZ = positions[vU + 2] - positions[vD + 2];
            // cross((dxX, dxY, 0), (0, dzY, dzZ)) = (dxY*dzZ, -dxX*dzZ, dxX*dzY) -> orient upward (ny > 0)
            let nxv = -dxY * dzZ, nyv = dxX * dzZ, nzv = -dxX * dzY;
            if (nyv < 0) { nxv = -nxv; nyv = -nyv; nzv = -nzv; }
            const nl = Math.hypot(nxv, nyv, nzv) || 1.0;
            const v = (j * nx + i) * 3;
            normals[v] = nxv / nl; normals[v + 1] = nyv / nl; normals[v + 2] = nzv / nl;
        }
    }
    let p = 0;
    for (let j = 0; j < segZ; j++) {
        for (let i = 0; i < segX; i++) {
            const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
            if (zSign > 0) {
                indices[p++] = a; indices[p++] = c; indices[p++] = b;
                indices[p++] = b; indices[p++] = c; indices[p++] = d;
            } else {
                indices[p++] = a; indices[p++] = b; indices[p++] = c;
                indices[p++] = b; indices[p++] = d; indices[p++] = c;
            }
        }
    }
    return new Mesh({ positions, normals, uvs, indices });
}

export function createOpenWorldEnvironment(scene) {
    const nodes = [];
    const bridgeNodes = [];
    const giBoxes = [];

    // 1. Seamless surrounding 440x440 open ocean skirt
    const skirt = scene.createMesh({
        data: buildOceanSkirtMesh(),
        color: [1, 1, 1],
        roughness: 0.12,
        metallic: 0.06,
        doubleSided: true,
        castsShadow: false,
        receivesShadow: true,
    });
    skirt.setShader({ module: OCEAN_SKIRT_BK, file: 'vortex_ocean_skirt.bk' });
    nodes.push(skirt);

    // 2. Sculpted North & South coastal mountain peninsulas flanking the sea strait
    for (const zSign of [-1, 1]) {
        const land = scene.createMesh({
            data: buildCoastalPeninsulaMesh(zSign),
            color: [1, 1, 1],
            roughness: 0.90,
            metallic: 0.02,
            castsShadow: true,
            receivesShadow: true,
        });
        land.setShader({ module: COAST_TERRAIN_BK, file: 'vortex_coast_terrain.bk' });
        nodes.push(land);
    }

    // 3. Inhabited North & South coastal harbor skyline, waterfront piers & warm lighthouse beacons
    const portColors = ['#c9d3dc', '#a9b6c2', '#d4c8b8', '#8c99a8', '#b7a696'];
    const northCity = [
        [-11.5, -14.8, 2.2, 3.6, 2.0], [-8.4, -15.4, 2.6, 5.4, 2.2], [-4.8, -16.2, 3.0, 7.2, 2.6],
        [-1.2, -15.2, 2.4, 4.8, 2.2],  [ 2.5, -15.8, 2.8, 6.4, 2.4], [ 6.2, -15.0, 2.4, 4.2, 2.0],
        [ 9.8, -15.6, 2.6, 5.2, 2.2],  [13.4, -14.8, 2.0, 3.4, 1.8], [-6.5, -18.8, 2.8, 8.2, 2.8],
        [ 0.8, -18.4, 3.2, 9.0, 2.6],  [ 7.5, -18.6, 2.6, 6.8, 2.4],
    ];
    const southCity = [
        [-13.5, 19.5, 2.0, 2.4, 1.8], [-9.0, 20.8, 2.2, 3.0, 2.0], [11.5, 18.2, 2.4, 3.4, 2.0],
        [ 15.8, 19.2, 2.6, 4.0, 2.2], [19.8, 18.5, 2.2, 3.0, 2.0],
    ];
    let bIdx = 0;
    for (const [bx, bz, sx, sy, sz] of [...northCity, ...southCity]) {
        const gy = Math.max(0.2, coastalHeight(bx, Math.abs(bz), bz > 0 ? 1 : -1));
        const bldg = scene.createMesh({
            mesh: 'box', scale: [sx, sy, sz], position: [bx, gy + sy * 0.5 - 0.5, bz],
            color: portColors[bIdx % portColors.length], roughness: 0.72, metallic: 0.10, castsShadow: true,
        });
        nodes.push(bldg);
        if (bIdx % 3 === 0) {
            const beacon = scene.createMesh({
                mesh: 'sphere', radius: 0.28, position: [bx, gy + sy - 0.25, bz],
                color: '#fbbf24', emissive: 2.6, emissiveColor: '#ffaa33',
            });
            nodes.push(beacon);
            giBoxes.push({
                min: [bx - 0.6, gy + sy - 0.8, bz - 0.6],
                max: [bx + 0.6, gy + sy + 0.4, bz + 0.6],
                albedo: [0.9, 0.7, 0.4], emissive: [2.8, 1.5, 0.4],
            });
        }
        bIdx++;
    }

    // Waterfront shipping piers extending slightly from North & South harbors
    for (const [px, pz, lenZ] of [[-7.0, -12.6, 2.6], [3.5, -12.5, 2.4], [-4.0, 12.6, 2.6], [6.0, 12.5, 2.4]]) {
        nodes.push(scene.createMesh({
            mesh: 'box', scale: [1.5, 0.55, lenZ], position: [px, 0.35, pz],
            color: '#6b7280', roughness: 0.84, castsShadow: true,
        }));
    }

    // 4. Golden-Gate-style crimson Suspension Bridge at x = -15.6 (above coastal-world piers at z = +/-5.28)
    const bx = -15.6;
    const deckY = 5.4;
    const deck = scene.createMesh({
        mesh: 'box', scale: [2.4, 0.48, 30.0], position: [bx, deckY, 0.0],
        color: '#475569', roughness: 0.72, metallic: 0.22, castsShadow: true,
    });
    const railL = scene.createMesh({
        mesh: 'box', scale: [0.16, 0.45, 30.0], position: [bx - 1.15, deckY + 0.42, 0.0],
        color: '#c2410c', roughness: 0.55, metallic: 0.35,
    });
    const railR = scene.createMesh({
        mesh: 'box', scale: [0.16, 0.45, 30.0], position: [bx + 1.15, deckY + 0.42, 0.0],
        color: '#c2410c', roughness: 0.55, metallic: 0.35,
    });
    bridgeNodes.push(deck, railL, railR);

    for (const tz of [-5.28, 5.28]) {
        // Twin pylon legs + 3 cross-struts + aviation warning lamp
        for (const ox of [-0.95, 0.95]) {
            bridgeNodes.push(scene.createMesh({
                mesh: 'box', scale: [0.55, 13.5, 0.65], position: [bx + ox, 6.2, tz],
                color: '#b93822', roughness: 0.52, metallic: 0.28, castsShadow: true,
            }));
        }
        for (const cy of [8.2, 10.6, 12.6]) {
            bridgeNodes.push(scene.createMesh({
                mesh: 'box', scale: [2.4, 0.48, 0.52], position: [bx, cy, tz],
                color: '#b93822', roughness: 0.52, metallic: 0.28,
            }));
        }
        bridgeNodes.push(scene.createMesh({
            mesh: 'sphere', radius: 0.24, position: [bx, 13.25, tz],
            color: '#fb923c', emissive: 2.8, emissiveColor: '#ff7722',
        }));
    }
    // Sweeping suspension main cables (segmented catenary chord approximations)
    const cablePts = [-14.0, -9.6, -5.28, -1.8, 0.0, 1.8, 5.28, 9.6, 14.0];
    const cableYs  = [  5.8,  8.6,  12.7,  7.4, 6.4, 7.4, 12.7, 8.6,  5.8];
    for (let k = 0; k < cablePts.length - 1; k++) {
        const z0 = cablePts[k], z1 = cablePts[k + 1];
        const y0 = cableYs[k], y1 = cableYs[k + 1];
        const len = Math.hypot(z1 - z0, y1 - y0);
        const pitch = Math.atan2(y1 - y0, z1 - z0);
        for (const ox of [-0.95, 0.95]) {
            const seg = scene.createMesh({
                mesh: 'box', scale: [0.14, 0.14, len], position: [bx + ox, (y0 + y1) * 0.5, (z0 + z1) * 0.5],
                color: '#c2410c', roughness: 0.45, metallic: 0.45,
            });
            seg.quaternion = [Math.sin(-pitch * 0.5), 0, 0, Math.cos(-pitch * 0.5)];
            bridgeNodes.push(seg);
        }
    }

    return {
        nodes,
        bridgeNodes,
        giBoxes,
        setVisible(on, showBridge = false) {
            for (const n of nodes) n.visible = !!on;
            for (const n of bridgeNodes) n.visible = !!(on && showBridge);
        },
    };
}
