// demos/vortex-wake/lab.js — Megascale 512x256 (eff. 2048x1024) Coastal Sea & Flume Lab
// lit by SceneGIOrgan. Renders 24-Turbine Offshore Wind Farm, 16-Island Archipelago + Cruising
// Fleet, and Zoomed 128x64 Split-Screen Flume Lab over a 280x140 GPU-displaced ocean mesh.

import { sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { skyEnvironment } from "/lib/kit/sky.js";
import { SceneGIOrgan } from "/lib/scene-gi-organ.js";
import { createOpenWorldEnvironment } from "/app/world_env.js";
import {
    FluidSim, PRESETS, COARSE_NX, COARSE_NY, ORACLE_NX, ORACLE_NY, MEGA_NX, MEGA_NY,
} from "/app/fluid_kernel.js";

export const CHANNEL_HALF_X = 24.0;
export const CHANNEL_HALF_Z = 12.0;

const WATER_HOOK_BK = /* brokernel */ `
module vortex_water;
import mesh;
import scene;
import custom;

struct Params {
    giMin: vec4<f32>,
    giExtent: vec4<f32>,
    viewCfg: vec4<f32>,
    texelStep: vec4<f32>,
}
@binding(4, 0) var params: uniform<Params>;
@binding(4, 1) var gi_vol: texture3d<vec4<f32>>;
@binding(4, 2) var fluid_tex: texture2d<vec4<f32>>;
@binding(4, 3) var coarse_tex: texture2d<vec4<f32>>;

fn sample_water(uv: vec2<f32>) -> vec4<f32> {
    let mode = params.viewCfg.x;
    let splitX = params.viewCfg.y;
    let c = clamp(uv, vec2<f32>(0.002, 0.004), vec2<f32>(0.998, 0.996));
    if mode > 1.5 {
        return coarse_tex.sample_lod(custom::linear, c, 0.0);
    }
    if mode > 0.5 && c.x >= splitX {
        return coarse_tex.sample_lod(custom::linear, c, 0.0);
    }
    return fluid_tex.sample_lod(custom::linear, c, 0.0);
}

pub fn vertex(v: mesh::Vertex) -> mesh::Vertex {
    var out = v;
    let uv = vec2<f32>((v.pos.x + 24.0) / 48.0, (v.pos.z + 12.0) / 24.0);
    let d = sample_water(uv);
    let isWorld = params.viewCfg.z > 0.5;
    let feather = select(isWorld, smoothstep(0.0, 0.14, uv.x) * smoothstep(1.0, 0.82, uv.x) * smoothstep(0.0, 0.06, uv.y) * smoothstep(1.0, 0.94, uv.y), 1.0);
    let h = d.x * params.texelStep.w * feather;
    out.pos.y = v.pos.y + h;
    out.v0 = vec4<f32>(uv.x, uv.y, h, feather);
    return out;
}

pub fn fragment(v: mesh::Vertex, s: mesh::Surface) -> mesh::Surface {
    var out = s;
    let uv = v.v0.xy;
    let feather = v.v0.w;
    let dC = sample_water(uv);
    let du = vec2<f32>(params.texelStep.x, 0.0);
    let dv = vec2<f32>(0.0, params.texelStep.y);
    let hL = sample_water(uv - du).x;
    let hR = sample_water(uv + du).x;
    let hB = sample_water(uv - dv).x;
    let hT = sample_water(uv + dv).x;
    let nrm = normalize(vec3<f32>((hL - hR) * 1.45 * feather, 1.0, (hB - hT) * 1.45 * feather));

    let omega = dC.y;
    let spd = dC.z;
    let foam = dC.w * feather;
    let vGain = params.texelStep.z;

    let ccw = tanh(max(0.0, omega) * vGain * 1.15) * feather;
    let cw = tanh(max(0.0, -omega) * vGain * 1.15) * feather;
    let deepWater = vec3<f32>(0.014, 0.082, 0.168);
    let fastTint = vec3<f32>(0.028, 0.175, 0.285);
    var col = mix(deepWater, fastTint, clamp((spd - 0.55) * 0.72, 0.0, 1.0) * feather);
    col = mix(col, vec3<f32>(0.02, 0.84, 1.00), ccw * 0.88);
    col = mix(col, vec3<f32>(1.00, 0.45, 0.08), cw * 0.88);
    col = mix(col, vec3<f32>(0.90, 0.96, 1.00), clamp(foam * 0.28, 0.0, 0.38));

    let wp = scene::camera.eye_world.xyz + v.world_pos;
    let gUV = clamp((wp - params.giMin.xyz) / params.giExtent.xyz, vec3<f32>(0.02), vec3<f32>(0.98));
    let gi = gi_vol.sample_lod(custom::linear, gUV, 0.0);

    let isSplit = params.viewCfg.x > 0.5 && params.viewCfg.x < 1.5;
    let splitLine = select(isSplit && abs(uv.x - params.viewCfg.y) < 0.0032, 1.0, 0.0);

    out.normal = nrm;
    out.base_color = mix(col, vec3<f32>(0.95, 0.99, 1.0), splitLine);
    out.roughness = mix(0.10, 0.48, clamp(foam, 0.0, 1.0));
    out.metallic = 0.06;
    let giSky = clamp(gi.w * 0.95 + 0.10, 0.15, 1.0);
    out.sky_visibility = mix(1.0, giSky, feather);
    let vortGlow = (vec3<f32>(0.05, 0.56, 0.78) * ccw + vec3<f32>(0.78, 0.35, 0.08) * cw) * 0.44;
    out.emissive = gi.rgb * (0.40 * feather) + vortGlow + vec3<f32>(0.55, 0.95, 1.0) * splitLine * 1.4;
    return out;
}
`;

function buildWaterMesh(segX = 280, segZ = 140) {
    const nx = segX + 1, nz = segZ + 1;
    const positions = new Float32Array(nx * nz * 3);
    const normals = new Float32Array(nx * nz * 3);
    const uvs = new Float32Array(nx * nz * 2);
    const indices = new Uint32Array(segX * segZ * 6);
    for (let j = 0; j < nz; j++) {
        const tz = j / segZ;
        const z = -CHANNEL_HALF_Z + tz * 2 * CHANNEL_HALF_Z;
        for (let i = 0; i < nx; i++) {
            const tx = i / segX;
            const x = -CHANNEL_HALF_X + tx * 2 * CHANNEL_HALF_X;
            const v = j * nx + i;
            positions[v * 3 + 0] = x;
            positions[v * 3 + 1] = 0;
            positions[v * 3 + 2] = z;
            normals[v * 3 + 1] = 1;
            uvs[v * 2 + 0] = tx;
            uvs[v * 2 + 1] = tz;
        }
    }
    let p = 0;
    for (let j = 0; j < segZ; j++) {
        for (let i = 0; i < segX; i++) {
            const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
            indices[p++] = a; indices[p++] = c; indices[p++] = b;
            indices[p++] = b; indices[p++] = c; indices[p++] = d;
        }
    }
    return new Mesh({ positions, normals, uvs, indices });
}

export function simToWorld(cx, cy) {
    return [
        -CHANNEL_HALF_X + (cx / 2.0) * (2 * CHANNEL_HALF_X),
        -CHANNEL_HALF_Z + cy * (2 * CHANNEL_HALF_Z),
    ];
}

export function worldToSim(wx, wz) {
    return [
        ((wx + CHANNEL_HALF_X) / (2 * CHANNEL_HALF_X)) * 2.0,
        (wz + CHANNEL_HALF_Z) / (2 * CHANNEL_HALF_Z),
    ];
}

export function createVortexLab(canvasSel = '#canvas') {
    const vp = sceneViewport(canvasSel, {
        orbit: {
            target: [0.5, 1.2, 0.0],
            rot: orbitRotation(0.38, -0.38),
            dist: 43.0,
            fov: 46,
            near: 0.2,
            far: 460,
        },
        controls: { minDist: 10, maxDist: 120 },
    });
    const { scene, cam, canvas } = vp;
    skyEnvironment(scene, { hdri: 'kloofendal_43d_clear_puresky', intensity: 0.72, rotation: 0.8 });
    scene.setToneMap({ mode: 'aces' });
    scene.setExposure({ compensation: -0.35 });
    scene.setAmbient([0.08, 0.11, 0.16]);
    scene.createLight({ type: 'directional', direction: [-0.45, -0.82, -0.35], color: [1.0, 0.95, 0.86], intensity: 2.3 });
    scene.createLight({ type: 'directional', direction: [0.55, -0.35, 0.65], color: [0.42, 0.72, 1.0], intensity: 0.75 });

    // Open-World coastal mountain strait & port skyline (active on megascale world presets)
    const worldEnv = createOpenWorldEnvironment(scene);

    // Concrete laboratory flume bed, walls & GI beacons (ONLY visible in zoomed 128x64 Flume Lab!)
    const flumeNodes = [];
    flumeNodes.push(scene.createMesh({ mesh: 'box', scale: [50, 0.8, 26], position: [0, -2.0, 0], color: '#091520', roughness: 0.9 }));
    flumeNodes.push(scene.createMesh({ mesh: 'box', scale: [49.6, 2.4, 1.1], position: [0, 0.3, -12.55], color: '#374554', roughness: 0.84 }));
    flumeNodes.push(scene.createMesh({ mesh: 'box', scale: [49.6, 2.4, 1.1], position: [0, 0.3, 12.55], color: '#374554', roughness: 0.84 }));

    const beacons = [
        { pos: [-12, 2.1, -12.5], color: '#ff9d3b', em: [3.2, 1.45, 0.35] },
        { pos: [8, 2.1, -12.5],   color: '#38bdf8', em: [0.45, 1.95, 3.0] },
        { pos: [-6, 2.1, 12.5],   color: '#38bdf8', em: [0.45, 1.95, 3.0] },
        { pos: [14, 2.1, 12.5],   color: '#ff9d3b', em: [3.2, 1.45, 0.35] },
    ];
    for (const b of beacons) {
        flumeNodes.push(scene.createMesh({ mesh: 'cylinder', radius: 0.22, height: 1.2, position: [b.pos[0], 1.5, b.pos[2]], color: '#263340', roughness: 0.5, metallic: 0.6 }));
        flumeNodes.push(scene.createMesh({ mesh: 'sphere', radius: 0.40, position: b.pos, color: b.color, emissive: 2.2, emissiveColor: b.color }));
    }

    const gi = new SceneGIOrgan({ boundsMin: [-26, -2, -15], boundsMax: [26, 10, 15] });
    gi.loadDefault();

    // Fluid solvers: 128x64 flume neural/coarse, 512x256 megascale neural/coarse, & lazy 512x256 120-iter oracle
    const neuralSim = new FluidSim({ nx: COARSE_NX, ny: COARSE_NY, jacobiIters: 10, substeps: 1, useOrgan: true });
    neuralSim.loadDefault();
    const coarseSim = new FluidSim({ nx: COARSE_NX, ny: COARSE_NY, jacobiIters: 10, substeps: 1, useOrgan: false, model: neuralSim.model });
    const megaSim = new FluidSim({
        nx: MEGA_NX, ny: MEGA_NY, jacobiIters: 12, substeps: 1, dt: 0.0022, visc: 0.000045, useOrgan: true, model: neuralSim.model,
    });
    let megaCoarseSim = null;
    let oracleSim = null;

    const waterNode = scene.createMesh({
        data: buildWaterMesh(280, 140),
        color: [1, 1, 1],
        metallic: 0.05,
        roughness: 0.12,
        doubleSided: true,
        castsShadow: false,
        receivesShadow: true,
    });
    waterNode.setShader({
        module: WATER_HOOK_BK,
        file: 'vortex_water.bk',
        uniforms: {
            giMin: [gi.boundsMin[0], gi.boundsMin[1], gi.boundsMin[2], 0],
            giExtent: [gi.extent[0], gi.extent[1], gi.extent[2], 1],
            viewCfg: [0, 0.50, 1, 0],
            texelStep: [1 / MEGA_NX, 1 / MEGA_NY, 0.055, 0.72],
        },
    });
    gi.bindNode(waterNode, 'gi_vol');
    waterNode.setShaderTexture('fluid_tex', { buffer: megaSim.texBuf, width: MEGA_NX, height: MEGA_NY, channels: 4 });
    waterNode.setShaderTexture('coarse_tex', { buffer: coarseSim.texBuf, width: COARSE_NX, height: COARSE_NY, channels: 4 });

    const lab = {
        vp, scene, cam, canvas, gi,
        worldEnv, flumeNodes,
        neuralSim, coarseSim, megaSim,
        get oracleSim() { return oracleSim; },
        waterNode,
        mode: 'neural',
        preset: 'coastal-world',
        megascale: true,
        splitPos: 0.50,
        paused: false,
        inflow: 1.55,
        lastStepMs: 0.45,
        lastGiMs: 0.08,
        onChange: null,
        obstacleNodes: [],
        rotorNodes: [],
        shipNodes: [],
        obstacles: [],
        animTime: 0,

        activeSim() {
            return this.megascale ? megaSim : neuralSim;
        },

        ensureMegaCoarse() {
            if (!megaCoarseSim) {
                megaCoarseSim = new FluidSim({
                    nx: MEGA_NX, ny: MEGA_NY, jacobiIters: 12, substeps: 1, dt: 0.0022, visc: 0.000045, useOrgan: false, model: neuralSim.model,
                });
                megaCoarseSim.u0 = this.inflow;
                megaCoarseSim.setObstacles(this.obstacles);
                megaCoarseSim.reset();
            }
            return megaCoarseSim;
        },

        ensureOracle() {
            if (!oracleSim) {
                oracleSim = new FluidSim({
                    nx: ORACLE_NX, ny: ORACLE_NY, jacobiIters: 120, substeps: 4, useOrgan: false, model: neuralSim.model,
                });
                oracleSim.u0 = this.inflow;
                oracleSim.setObstacles(this.obstacles);
                oracleSim.reset();
            }
            return oracleSim;
        },

        _buildGiBoxes() {
            const boxes = [
                { min: [-25, -2.2, -13], max: [25, -1.6, 13], albedo: [0.09, 0.22, 0.32] },
                { min: [-25, -1.0, -13.2], max: [25, 2.0, -12.0], albedo: [0.36, 0.43, 0.50] },
                { min: [-25, -1.0, 12.0], max: [25, 2.0, 13.2], albedo: [0.36, 0.43, 0.50] },
            ];
            for (const b of beacons) {
                boxes.push({
                    min: [b.pos[0] - 0.5, b.pos[1] - 0.5, b.pos[2] - 0.5],
                    max: [b.pos[0] + 0.5, b.pos[1] + 0.5, b.pos[2] + 0.5],
                    albedo: [0.8, 0.8, 0.8], emissive: b.em,
                });
            }
            const lim = Math.min(20, this.obstacles.length);
            for (let i = 0; i < lim; i++) {
                const o = this.obstacles[i];
                const [wx, wz] = simToWorld(o.cx, o.cy);
                const hx = Math.max(0.3, o.rx * CHANNEL_HALF_X);
                const hz = Math.max(0.3, o.ry * (2 * CHANNEL_HALF_Z));
                boxes.push({
                    min: [wx - hx, -1.0, wz - hz],
                    max: [wx + hx, o.height, wz + hz],
                    albedo: o.kind === 'island' ? [0.34, 0.42, 0.32] : [0.74, 0.76, 0.80],
                    emissive: o.lighthouse ? [3.0, 1.7, 0.4] : [0, 0, 0],
                });
            }
            return boxes;
        },

        _rebuildObstacleMeshes() {
            for (const n of this.obstacleNodes) n.destroy();
            this.obstacleNodes = [];
            this.rotorNodes = [];
            this.shipNodes = [];

            for (let idx = 0; idx < this.obstacles.length; idx++) {
                const o = this.obstacles[idx];
                const [wx, wz] = simToWorld(o.cx, o.cy);
                const sx = o.rx * CHANNEL_HALF_X;
                const sz = o.ry * (2 * CHANNEL_HALF_Z);

                if (o.kind === 'turbine') {
                    const base = scene.createMesh({ mesh: 'cylinder', radius: sx * 1.15, height: 1.3, position: [wx, 0.1, wz], color: '#eab308', roughness: 0.45, metallic: 0.35 });
                    const tower = scene.createMesh({ mesh: 'cylinder', radius: sx * 0.58, height: 3.6, position: [wx, 2.3, wz], color: '#e2e8f0', roughness: 0.35, metallic: 0.25 });
                    const nac = scene.createMesh({ mesh: 'box', scale: [0.75, 0.36, 0.38], position: [wx - 0.1, 4.15, wz], color: '#f1f5f9', roughness: 0.3, metallic: 0.3 });
                    const b1 = scene.createMesh({ mesh: 'box', scale: [0.06, 2.5, 0.13], position: [wx - 0.48, 4.15, wz], color: '#f8fafc', roughness: 0.3 });
                    const b2 = scene.createMesh({ mesh: 'box', scale: [0.06, 0.13, 2.5], position: [wx - 0.48, 4.15, wz], color: '#f8fafc', roughness: 0.3 });
                    const tip = scene.createMesh({ mesh: 'sphere', radius: 0.14, position: [wx + 0.18, 4.42, wz], color: '#ef4444', emissive: 2.2, emissiveColor: '#ff4444' });
                    this.obstacleNodes.push(base, tower, nac, b1, b2, tip);
                    this.rotorNodes.push({ b1, b2, wx: wx - 0.48, wy: 4.15, wz, phase: o.phase || 0 });
                } else if (o.kind === 'island') {
                    const rock = scene.createMesh({ mesh: 'cylinder', radius: 1.0, height: o.height * 0.55, scale: [sx, 1.0, sz], position: [wx, o.height * 0.18 - 0.4, wz], color: '#5b564e', roughness: 0.92 });
                    const cap = scene.createMesh({ mesh: 'sphere', radius: 1.0, scale: [sx * 0.82, o.height * 0.42, sz * 0.82], position: [wx, o.height * 0.26, wz], color: o.color || '#4c5a48', roughness: 0.88 });
                    this.obstacleNodes.push(rock, cap);
                    if (o.lighthouse) {
                        const lh = scene.createMesh({ mesh: 'cylinder', radius: 0.24, height: 1.6, position: [wx, o.height * 0.5 + 0.8, wz], color: '#f1f5f9', roughness: 0.4 });
                        const lamp = scene.createMesh({ mesh: 'sphere', radius: 0.28, position: [wx, o.height * 0.5 + 1.65, wz], color: '#fbbf24', emissive: 3.0, emissiveColor: '#ffad33' });
                        this.obstacleNodes.push(lh, lamp);
                    }
                } else if (o.kind === 'ship') {
                    const hull = scene.createMesh({ mesh: 'cylinder', radius: 1.0, height: 0.9, scale: [sx, 1.0, sz], position: [wx, 0.18, wz], color: o.color || '#b4483a', roughness: 0.42, metallic: 0.25 });
                    const deck = scene.createMesh({ mesh: 'box', scale: [sx * 1.05, 0.55, sz * 1.15], position: [wx, 0.72, wz], color: '#e2e8f0', roughness: 0.35 });
                    this.obstacleNodes.push(hull, deck);
                    this.shipNodes.push({ obsIndex: idx, hull, deck });
                } else if (o.kind === 'hull') {
                    const body = scene.createMesh({ mesh: 'cylinder', radius: 1.0, height: o.height, scale: [sx, 1.0, sz], position: [wx, o.height * 0.5 - 1.1, wz], color: o.color || '#b4483a', roughness: 0.42, metallic: 0.28 });
                    const cabin = scene.createMesh({ mesh: 'box', scale: [sx * 0.9, 1.2, sz * 1.1], position: [wx - sx * 0.15, o.height - 0.6, wz], color: '#d8e3ee', roughness: 0.35, metallic: 0.15 });
                    this.obstacleNodes.push(body, cabin);
                } else if (o.kind === 'pier') {
                    const caisson = scene.createMesh({ mesh: 'cylinder', radius: Math.max(sx, sz) * 1.05, height: 2.4, position: [wx, 0.4, wz], color: o.color || '#8e98a4', roughness: 0.82, metallic: 0.08, castsShadow: true });
                    const collar = scene.createMesh({ mesh: 'cylinder', radius: Math.max(sx, sz) * 1.18, height: 0.45, position: [wx, 0.15, wz], color: '#475569', roughness: 0.78 });
                    this.obstacleNodes.push(caisson, collar);
                } else {
                    const col = scene.createMesh({ mesh: 'cylinder', radius: Math.max(sx, sz), height: o.height, position: [wx, o.height * 0.5 - 1.1, wz], color: o.color || '#c48952', roughness: 0.52, metallic: 0.18 });
                    const cap = scene.createMesh({ mesh: 'cylinder', radius: Math.max(sx, sz) * 1.08, height: 0.32, position: [wx, o.height - 1.0, wz], color: '#2c3c4c', roughness: 0.4, metallic: 0.45 });
                    this.obstacleNodes.push(col, cap);
                }
            }
            gi.updateGpu(this._buildGiBoxes(), { reset: true });
        },

        _syncViewUniforms() {
            const modeCode = this.mode === 'split' ? 1 : (this.mode === 'coarse' ? 2 : 0);
            waterNode.setShaderUniform('viewCfg', [modeCode, this.splitPos, this.megascale ? 1.0 : 0.0, 0.0]);
            if (this.megascale) {
                waterNode.setShaderUniform('texelStep', [1 / MEGA_NX, 1 / MEGA_NY, 0.055, 0.72]);
                waterNode.setShaderTexture('fluid_tex', { buffer: megaSim.texBuf, width: MEGA_NX, height: MEGA_NY, channels: 4 });
                if (this.mode === 'split' || this.mode === 'coarse') {
                    const mc = this.ensureMegaCoarse();
                    waterNode.setShaderTexture('coarse_tex', { buffer: mc.texBuf, width: MEGA_NX, height: MEGA_NY, channels: 4 });
                } else {
                    waterNode.setShaderTexture('coarse_tex', { buffer: coarseSim.texBuf, width: COARSE_NX, height: COARSE_NY, channels: 4 });
                }
            } else {
                waterNode.setShaderUniform('texelStep', [1 / COARSE_NX, 1 / COARSE_NY, 0.13, 0.95]);
                if (this.mode === 'oracle') {
                    const o = this.ensureOracle();
                    waterNode.setShaderTexture('fluid_tex', { buffer: o.texBuf, width: ORACLE_NX, height: ORACLE_NY, channels: 4 });
                } else {
                    waterNode.setShaderTexture('fluid_tex', { buffer: neuralSim.texBuf, width: COARSE_NX, height: COARSE_NY, channels: 4 });
                }
                waterNode.setShaderTexture('coarse_tex', { buffer: coarseSim.texBuf, width: COARSE_NX, height: COARSE_NY, channels: 4 });
            }
        },

        setPreset(name) {
            const pr = PRESETS[name];
            if (!pr) return;
            this.preset = name;
            this.megascale = !!pr.megascale;
            this.inflow = pr.inflow || 1.40;
            this.obstacles = pr.obstacles.map(o => ({ ...o }));

            for (const n of flumeNodes) n.visible = !this.megascale;
            worldEnv.setVisible(this.megascale, !!pr.hasBridge);
            if (this.megascale) {
                scene.setFog({ color: [0.56, 0.70, 0.84], density: 0.0042, start: 46, heightFalloff: 0.035 });
            } else {
                scene.setFog({ color: [0.18, 0.24, 0.32], density: 0.0, start: 1000 });
            }

            if (this.megascale) {
                megaSim.u0 = this.inflow;
                megaSim.setObstacles(this.obstacles);
                if (megaCoarseSim) { megaCoarseSim.u0 = this.inflow; megaCoarseSim.setObstacles(this.obstacles); }
                if (this.mode === 'oracle') this.mode = 'neural';
            } else {
                neuralSim.u0 = this.inflow;
                coarseSim.u0 = this.inflow;
                neuralSim.setObstacles(this.obstacles);
                coarseSim.setObstacles(this.obstacles);
                if (oracleSim) { oracleSim.u0 = this.inflow; oracleSim.setObstacles(this.obstacles); }
            }
            this._rebuildObstacleMeshes();
            this.resetAll();
            this._syncViewUniforms();
            if (pr.camera) {
                vp.reframe(pr.camera.target, pr.camera.dist, { yaw: pr.camera.yaw, pitch: pr.camera.pitch });
            }
            if (this.onChange) this.onChange();
        },

        setMode(mode) {
            this.mode = mode;
            if (mode === 'oracle' && this.megascale) {
                this.setPreset('flume-lab');
                this.mode = 'oracle';
            }
            this._syncViewUniforms();
            if (this.onChange) this.onChange();
        },

        setSplit(val) {
            this.splitPos = Math.max(0.10, Math.min(0.90, val));
            this._syncViewUniforms();
            if (this.onChange) this.onChange();
        },

        setInflow(u0) {
            this.inflow = Math.max(0.6, Math.min(2.2, u0));
            neuralSim.u0 = this.inflow;
            coarseSim.u0 = this.inflow;
            megaSim.u0 = this.inflow;
            if (megaCoarseSim) megaCoarseSim.u0 = this.inflow;
            if (oracleSim) oracleSim.u0 = this.inflow;
            if (this.onChange) this.onChange();
        },

        dragObstacleTo(cx, cy, index = 0) {
            if (!this.obstacles[index]) return;
            this.obstacles[index].cx = Math.max(0.18, Math.min(1.65, cx));
            this.obstacles[index].cy = Math.max(0.14, Math.min(0.86, cy));
            if (this.megascale) {
                megaSim.updateMovingObstacles(this.obstacles);
                if (megaCoarseSim) megaCoarseSim.updateMovingObstacles(this.obstacles);
            } else {
                neuralSim.setObstacles(this.obstacles);
                coarseSim.setObstacles(this.obstacles);
                if (oracleSim) oracleSim.setObstacles(this.obstacles);
            }
            this._rebuildObstacleMeshes();
            if (this.onChange) this.onChange();
        },

        resetAll() {
            if (this.megascale) {
                megaSim.reset();
                if (megaCoarseSim) megaCoarseSim.reset();
            } else {
                neuralSim.reset();
                coarseSim.reset();
                if (oracleSim) oracleSim.reset();
            }
        },

        _animateDynamicProps(dtSec) {
            this.animTime += dtSec;
            // Spin wind-turbine blades gently
            for (const r of this.rotorNodes) {
                const ang = this.animTime * 2.4 + r.phase;
                const s = Math.sin(ang * 0.5), c = Math.cos(ang * 0.5);
                r.b1.quaternion = [s, 0, 0, c];
                r.b2.quaternion = [s, 0, 0, c];
            }
            // Cruise autonomous cargo vessels across archipelago straits & update fluid solid mask
            if (this.shipNodes.length > 0) {
                for (const sn of this.shipNodes) {
                    const o = this.obstacles[sn.obsIndex];
                    o.cx += o.speedX * dtSec;
                    if (o.cx > 1.78) o.cx = 0.16;
                    if (o.cx < 0.16) o.cx = 1.78;
                    o.cy = o.baseCy + Math.sin(this.animTime * o.swayFreq) * o.swayAmp;
                    const [wx, wz] = simToWorld(o.cx, o.cy);
                    sn.hull.x = wx; sn.hull.z = wz;
                    sn.deck.x = wx; sn.deck.z = wz;
                }
                megaSim.updateMovingObstacles(this.obstacles);
                if (megaCoarseSim && (this.mode === 'split' || this.mode === 'coarse')) {
                    megaCoarseSim.updateMovingObstacles(this.obstacles);
                }
            }
        },

        stepFrame(steps = 2) {
            this._animateDynamicProps(steps * 0.016);
            if (this.megascale) {
                if (this.mode === 'split') {
                    megaSim.step(steps);
                    this.ensureMegaCoarse().step(steps);
                } else if (this.mode === 'coarse') {
                    this.ensureMegaCoarse().step(steps);
                } else {
                    megaSim.step(steps);
                }
            } else if (this.mode === 'oracle') {
                this.ensureOracle().step(steps);
            } else if (this.mode === 'split') {
                neuralSim.step(steps);
                coarseSim.step(steps);
            } else if (this.mode === 'coarse') {
                coarseSim.step(steps);
            } else {
                neuralSim.step(steps);
            }
            gi.updateGpu(this._buildGiBoxes());
            if (this.onChange) this.onChange();
        },
    };

    // Boot directly into the Large Open-World Coastal Strait with bridge piers, skyline, islands & ships!
    lab.setPreset('coastal-world');
    megaSim.step(110);
    return lab;
}
