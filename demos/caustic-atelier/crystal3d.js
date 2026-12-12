// crystal3d.js — Full-bleed 3D studio stage for the sculpted optical glass lens & projected Snell caustic plane.

import { sceneViewport, orbitRotation, localPoint } from "/lib/kit/viewport3d.js";
import { pickRay } from "/lib/kit/dynamics3d.js";
import { GRID_N, ACCUM_N } from "/app/optics_kernel.js";

const SLAB_SPAN = 5.4;
const SLAB_Y = 2.05;
const CAUSTIC_RES = 128;

export function createCrystalStage(canvasSelector = '#stage3d') {
    const vp = sceneViewport(canvasSelector, {
        orbit: { target: [0, 0.72, 0], dist: 8.6, fov: 40, near: 0.1, far: 120, rot: orbitRotation(0.62, -0.34) },
        controls: { orbitButton: 2, panButton: 1, minDist: 4.0, maxDist: 20.0 },
    });
    const { scene, canvas } = vp;

    // Clean dark optical studio lighting (no outdoor HDR street scenery)
    scene.setEnvironment(null);
    scene.setAmbient([0.07, 0.085, 0.12]);
    scene.setExposure({ compensation: -0.15 });
    scene.setSSR({ enabled: true, maxDistance: 16, steps: 48, thickness: 0.2 });

    const keyLight = scene.createLight({
        type: 'directional',
        direction: [-0.55, -0.75, -0.42],
        color: [1.0, 0.96, 0.92],
        intensity: 2.8,
        castsShadow: false,
    });
    scene.createLight({
        type: 'directional',
        direction: [0.6, -0.35, 0.65],
        color: [0.35, 0.62, 0.95],
        intensity: 1.6,
        castsShadow: false,
    });

    // Dark matte obsidian bench floor beneath the optical slab
    scene.createMesh({
        data: Mesh.box(16, 0.25, 16),
        position: [0, -0.26, 0],
        color: '#07090e',
        roughness: 0.94,
        receivesShadow: true,
    });
    scene.createMesh({
        data: Mesh.box(SLAB_SPAN * 0.54, 0.05, SLAB_SPAN * 0.54),
        position: [0, -0.05, 0],
        color: '#0e131d',
        roughness: 0.78,
        metallic: 0.15,
        receivesShadow: true,
    });

    // Subtle brass corner pillars supporting the suspended optical glass lens
    const postX = SLAB_SPAN * 0.51;
    for (const sx of [-postX, postX]) {
        for (const sz of [-postX, postX]) {
            scene.createMesh({
                data: Mesh.cylinder(0.045, SLAB_Y - 0.1, 12),
                position: [sx, (SLAB_Y - 0.1) * 0.5, sz],
                color: '#64748b',
                metallic: 0.85,
                roughness: 0.25,
            });
        }
    }

    // Overhead tungsten-quartz lamp filament orb
    const lampOrb = scene.createMesh({
        mesh: 'sphere',
        radius: 0.16,
        position: [0, 4.3, 0],
        color: '#fef3c7',
        emissive: 2.8,
        emissiveColor: '#fde68a',
        castsShadow: false,
    });

    // Dynamic 64x64 top optical glass surface mesh + solid crystal underside base
    const topPos = new Float32Array(GRID_N * GRID_N * 3);
    const topCol = new Float32Array(GRID_N * GRID_N * 4);
    const topIdx = new Uint32Array((GRID_N - 1) * (GRID_N - 1) * 6);
    let tp = 0;
    for (let z = 0; z < GRID_N - 1; z++) {
        for (let x = 0; x < GRID_N - 1; x++) {
            const i00 = z * GRID_N + x;
            const i10 = i00 + 1;
            const i01 = i00 + GRID_N;
            const i11 = i01 + 1;
            topIdx[tp++] = i00; topIdx[tp++] = i01; topIdx[tp++] = i10;
            topIdx[tp++] = i10; topIdx[tp++] = i01; topIdx[tp++] = i11;
        }
    }
    const glassMesh = new Mesh({ positions: topPos, colors: topCol, indices: topIdx });
    let glassNode = null;

    // Sleek perimeter crystal frame rails (transparent center reveals glowing caustic below)
    const rimHalf = SLAB_SPAN * 0.5;
    for (const sz of [-rimHalf, rimHalf]) {
        scene.createMesh({
            data: Mesh.box(rimHalf, 0.025, 0.03),
            position: [0, SLAB_Y - 0.04, sz],
            color: '#7dd3fc',
            metallic: 0.65,
            roughness: 0.18,
            alpha: 0.65,
            castsShadow: false,
        });
    }
    for (const sx of [-rimHalf, rimHalf]) {
        scene.createMesh({
            data: Mesh.box(0.03, 0.025, rimHalf),
            position: [sx, SLAB_Y - 0.04, 0],
            color: '#7dd3fc',
            metallic: 0.65,
            roughness: 0.18,
            alpha: 0.65,
            castsShadow: false,
        });
    }

    // Live 128x128 caustic projection plane directly on the obsidian bench (y = 0.012)
    const cPos = new Float32Array(CAUSTIC_RES * CAUSTIC_RES * 3);
    const cCol = new Float32Array(CAUSTIC_RES * CAUSTIC_RES * 4);
    const cIdx = new Uint32Array((CAUSTIC_RES - 1) * (CAUSTIC_RES - 1) * 6);
    for (let z = 0; z < CAUSTIC_RES; z++) {
        const wz = (z / (CAUSTIC_RES - 1) - 0.5) * SLAB_SPAN;
        for (let x = 0; x < CAUSTIC_RES; x++) {
            const wx = (x / (CAUSTIC_RES - 1) - 0.5) * SLAB_SPAN;
            const i = z * CAUSTIC_RES + x;
            cPos[i * 3 + 0] = wx;
            cPos[i * 3 + 1] = 0.014;
            cPos[i * 3 + 2] = wz;
            cCol[i * 4 + 3] = 1.0;
        }
    }
    let cp = 0;
    for (let z = 0; z < CAUSTIC_RES - 1; z++) {
        for (let x = 0; x < CAUSTIC_RES - 1; x++) {
            const i00 = z * CAUSTIC_RES + x;
            const i10 = i00 + 1;
            const i01 = i00 + CAUSTIC_RES;
            const i11 = i01 + 1;
            cIdx[cp++] = i00; cIdx[cp++] = i01; cIdx[cp++] = i10;
            cIdx[cp++] = i10; cIdx[cp++] = i01; cIdx[cp++] = i11;
        }
    }
    const causticMesh = new Mesh({ positions: cPos, colors: cCol, indices: cIdx });
    causticMesh.computeNormals();
    let causticNode = null;

    function sync(height64, accumRgb512, { ior = 1.56, lampX = 0, lampY = 0 } = {}) {
        lampOrb.x = lampX * 3.2;
        lampOrb.z = lampY * 3.2;
        lampOrb.y = 4.25;
        keyLight.direction = [-0.55 - lampX * 0.85, -0.75, -0.42 - lampY * 0.85];

        const iorBias = Math.max(0, Math.min(1, (ior - 1.44) * 1.1));
        for (let z = 0; z < GRID_N; z++) {
            const wz = (z / (GRID_N - 1) - 0.5) * SLAB_SPAN;
            for (let x = 0; x < GRID_N; x++) {
                const wx = (x / (GRID_N - 1) - 0.5) * SLAB_SPAN;
                const i = z * GRID_N + x;
                const h = height64[i];
                topPos[i * 3 + 0] = wx;
                topPos[i * 3 + 1] = SLAB_Y + h * 0.42;
                topPos[i * 3 + 2] = wz;
                const peak = Math.max(0, Math.min(1, 0.5 + 0.5 * Math.tanh(h * 1.25)));
                topCol[i * 4 + 0] = 0.08 + 0.52 * peak + 0.12 * iorBias;
                topCol[i * 4 + 1] = 0.24 + 0.56 * peak;
                topCol[i * 4 + 2] = 0.46 + 0.48 * peak;
                topCol[i * 4 + 3] = 1.0;
            }
        }
        glassMesh.positions = topPos;
        glassMesh.colors = topCol;
        glassMesh.computeNormals();

        const stride = ACCUM_N * ACCUM_N;
        const step = Math.floor(ACCUM_N / CAUSTIC_RES);
        for (let z = 0; z < CAUSTIC_RES; z++) {
            for (let x = 0; x < CAUSTIC_RES; x++) {
                let sumR = 0, sumG = 0, sumB = 0;
                const bz = z * step, bx = x * step;
                for (let dz = 0; dz < step; dz++) {
                    const row = (bz + dz) * ACCUM_N + bx;
                    for (let dx = 0; dx < step; dx++) {
                        const pid = row + dx;
                        sumR += accumRgb512[pid];
                        sumG += accumRgb512[stride + pid];
                        sumB += accumRgb512[2 * stride + pid];
                    }
                }
                const invBlock = 0.0056 / (step * step);
                const r = sumR * invBlock;
                const gr = sumG * invBlock;
                const b = sumB * invBlock;
                const fR = Math.pow(Math.max(0, r - 0.34), 1.45) * 1.65;
                const fG = Math.pow(Math.max(0, gr - 0.34), 1.45) * 1.38;
                const fB = Math.pow(Math.max(0, b - 0.34), 1.45) * 1.12;
                const o = (z * CAUSTIC_RES + x) * 4;
                const cr = Math.min(1, 0.015 + fR * 1.2 + fG * 0.22);
                const cg = Math.min(1, 0.018 + fG * 1.0 + fR * 0.24);
                const cb = Math.min(1, 0.028 + fB * 1.18 + fG * 0.16);
                cCol[o + 0] = cr * cr;
                cCol[o + 1] = cg * cg;
                cCol[o + 2] = cb * cb;
                cCol[o + 3] = 1.0;
            }
        }
        causticMesh.colors = cCol;

        if (!glassNode) {
            glassNode = scene.createMesh({
                data: glassMesh,
                vertexColorTint: true,
                roughness: 0.05,
                metallic: 0.14,
                alpha: 0.30,
                castsShadow: false,
            });
            causticNode = scene.createMesh({
                data: causticMesh,
                vertexColorTint: true,
                unlit: true,
            });
        } else {
            glassNode.updateMesh(glassMesh);
            causticNode.updateMesh(causticMesh);
        }
    }

    function pickBenchUV(ev) {
        const [lx, ly] = localPoint(canvas, ev);
        const ray = pickRay(vp, lx, ly);
        if (!ray || Math.abs(ray.dir[1]) < 1e-4) return null;
        const t = -ray.origin[1] / ray.dir[1];
        if (t <= 0 || t > 100) return null;
        const hx = ray.origin[0] + ray.dir[0] * t;
        const hz = ray.origin[2] + ray.dir[2] * t;
        const u = hx / SLAB_SPAN + 0.5;
        const v = hz / SLAB_SPAN + 0.5;
        if (u < 0 || u > 1 || v < 0 || v > 1) return null;
        return { u, v };
    }

    return { vp, scene, canvas, sync, pickBenchUV };
}
