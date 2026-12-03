// demos/cloth-crowd/lab.js — Up-Close Sunlit Atelier Cloth & Collider Studio.
// Renders 8 high-resolution 32x48 couture banners (12,288 cloth verts, zero-copy setShaderBuffer)
// in Crimson Silk, Cobalt Velvet, Gold Brocade, and Emerald Satin + a gleaming interactive
// collider sphere, lit by the engine-wide 32x16x32 SceneGIOrgan.

import { sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { skyEnvironment } from "/lib/kit/sky.js";
import { SceneGIOrgan } from "/lib/scene-gi-organ.js";
import {
    ClothStudioSim, CLOTH_PRESETS, N_CLOTHS, CLOTH_W, CLOTH_H, CLOTH_VERTS,
} from "/app/crowd_kernel.js";

const CLOTH_HOOK_BK = /* brokernel */ `
module studio_cloth;
import mesh;
import scene;
import custom;

struct Params {
    giMin: vec4<f32>,
    giExtent: vec4<f32>,
}
@binding(4, 0) var params: uniform<Params>;
@binding(4, 1) var gi_vol: texture3d<vec4<f32>>;
@binding(4, 14) var cloth_pos: read_buffer<vec4<f32>>;
@binding(4, 15) var cloth_nrm: read_buffer<vec4<f32>>;

pub fn vertex(v: mesh::Vertex) -> mesh::Vertex {
    var out = v;
    let idx = v.instance_index * 1536 + v.vertex_index;
    let p = cloth_pos[idx];
    let n = cloth_nrm[idx];
    out.pos = p.xyz;
    out.normal = n.xyz;
    let matId = floor(p.w + 0.01);
    let vNorm = (p.w - matId) / 0.24;
    out.v0 = vec4<f32>(matId, vNorm, v.uv.x, n.w);
    return out;
}

pub fn fragment(v: mesh::Vertex, s: mesh::Surface) -> mesh::Surface {
    var out = s;
    let matId = v.v0.x;
    let vNorm = v.v0.y;
    let uNorm = v.v0.z;
    let fold = v.v0.w;

    // 4 distinct physical fabrics: Crimson Silk, Cobalt Velvet, Gold Brocade, Emerald Satin
    var base = vec3<f32>(0.38, 0.014, 0.024);
    var trim = vec3<f32>(0.82, 0.60, 0.14);
    var rough = 0.34;
    var metal = 0.08;

    if matId > 0.5 && matId < 1.5 {
        base = vec3<f32>(0.014, 0.070, 0.30);
        trim = vec3<f32>(0.78, 0.82, 0.88);
        rough = 0.84;
        metal = 0.02;
    } else if matId >= 1.5 && matId < 2.5 {
        base = vec3<f32>(0.42, 0.24, 0.032);
        trim = vec3<f32>(0.55, 0.06, 0.06);
        rough = 0.36;
        metal = 0.36;
    } else if matId >= 2.5 {
        base = vec3<f32>(0.015, 0.22, 0.11);
        trim = vec3<f32>(0.88, 0.72, 0.32);
        rough = 0.30;
        metal = 0.10;
    }

    // Fine jacquard weave micro-shimmer + ornate embroidered border & hem bands
    let weave = 0.94 + 0.06 * sin(uNorm * 140.0) * sin(vNorm * 190.0);
    let hemBand = select((vNorm > 0.88 && vNorm < 0.95) || (vNorm > 0.03 && vNorm < 0.065), 1.0, 0.0);
    let sideEdge = select(uNorm < 0.045 || uNorm > 0.955, 1.0, 0.0);
    let ornament = max(hemBand, sideEdge * 0.75);

    // Subtle fold cavity contrast from ClothWrinkleOrgan relief
    let cavity = 0.86 + 0.24 * fold;
    let col = mix(base * weave * cavity, trim, ornament * 0.88);

    let wp = scene::camera.eye_world.xyz + v.world_pos;
    let gUV = clamp((wp - params.giMin.xyz) / params.giExtent.xyz, vec3<f32>(0.02), vec3<f32>(0.98));
    let gi = gi_vol.sample_lod(custom::linear, gUV, 0.0);

    out.base_color = col;
    out.roughness = mix(rough, 0.28, ornament);
    out.metallic = mix(metal, 0.65, ornament);
    out.sky_visibility = clamp(gi.w * 0.92 + 0.12, 0.15, 1.0);
    out.emissive = gi.rgb * col * 0.34;
    return out;
}
`;

function buildHighResBannerMesh() {
    const positions = new Float32Array(CLOTH_VERTS * 3);
    const normals = new Float32Array(CLOTH_VERTS * 3);
    const uvs = new Float32Array(CLOTH_VERTS * 2);
    for (let v = 0; v < CLOTH_H; v++) {
        for (let u = 0; u < CLOTH_W; u++) {
            const idx = v * CLOTH_W + u;
            positions[idx * 3 + 0] = (u / (CLOTH_W - 1) - 0.5) * 2.15;
            positions[idx * 3 + 1] = 3.72 - (v / (CLOTH_H - 1)) * 3.30;
            positions[idx * 3 + 2] = 0;
            normals[idx * 3 + 2] = 1;
            uvs[idx * 2 + 0] = u / (CLOTH_W - 1);
            uvs[idx * 2 + 1] = v / (CLOTH_H - 1);
        }
    }
    const indices = new Uint32Array((CLOTH_W - 1) * (CLOTH_H - 1) * 6);
    let p = 0;
    for (let v = 0; v < CLOTH_H - 1; v++) {
        for (let u = 0; u < CLOTH_W - 1; u++) {
            const a = v * CLOTH_W + u, b = a + 1, c = a + CLOTH_W, d = c + 1;
            indices[p++] = a; indices[p++] = c; indices[p++] = b;
            indices[p++] = b; indices[p++] = c; indices[p++] = d;
        }
    }
    return new Mesh({ positions, normals, uvs, indices });
}

function makeIdentityInstances(count) {
    const rows = new Float32Array(count * 16);
    for (let i = 0; i < count; i++) {
        const o = i * 16;
        rows[o] = 1; rows[o + 5] = 1; rows[o + 10] = 1;
        rows[o + 12] = 1; rows[o + 13] = 1; rows[o + 14] = 1; rows[o + 15] = 1;
    }
    return rows;
}

export function createCrowdLab(canvasSel = '#canvas') {
    const vp = sceneViewport(canvasSel, {
        orbit: {
            target: [0.0, 2.05, 0.25],
            rot: orbitRotation(0.24, -0.14),
            dist: 9.2,
            fov: 45,
            near: 0.15,
            far: 180,
        },
        controls: { minDist: 4.0, maxDist: 32.0 },
    });
    const { scene, cam, canvas } = vp;
    skyEnvironment(scene, { hdri: 'kloofendal_43d_clear_puresky', intensity: 0.68, rotation: 0.85 });
    scene.setToneMap({ mode: 'aces' });
    scene.setExposure({ compensation: -0.45 });
    scene.setAmbient([0.09, 0.10, 0.13]);
    const sun = scene.createLight({ type: 'directional', direction: [-0.45, -0.72, -0.52], color: [1.0, 0.92, 0.78], intensity: 2.5 });
    sun.castsShadow = true;
    scene.createLight({ type: 'directional', direction: [0.58, -0.25, 0.76], color: [0.48, 0.70, 1.0], intensity: 0.75 });

    // Sunlit travertine atelier floor & stepped dais
    scene.createMesh({ mesh: 'box', scale: [34, 0.6, 28], position: [0, -0.3, 0], color: '#6b5d4e', roughness: 0.88 });
    scene.createMesh({ mesh: 'box', scale: [14.5, 0.08, 8.8], position: [0, 0.02, 0], color: '#847461', roughness: 0.82 });
    scene.createMesh({ mesh: 'torus', majorRadius: 3.4, minorRadius: 0.045, majorSegments: 64, minorSegments: 10, position: [0, 0.06, 0.2], color: '#a67e41', roughness: 0.35, metallic: 0.78 });

    const giBoxes = [
        { min: [-17, -0.6, -14], max: [17, 0.0, 14], albedo: [0.52, 0.45, 0.36] },
    ];
    // Classical sandstone colonnade backdrop behind the atelier stage
    scene.createMesh({ mesh: 'box', scale: [24, 0.7, 1.8], position: [0, 5.4, -7.8], color: '#b49f83', roughness: 0.82 });
    giBoxes.push({ min: [-12, 5.0, -8.7], max: [12, 5.8, -6.9], albedo: [0.72, 0.63, 0.50] });
    for (let c = 0; c < 5; c++) {
        const x = -10 + c * 5;
        scene.createMesh({ mesh: 'cylinder', radius: 0.44, height: 5.1, position: [x, 2.55, -7.8], color: '#c4b196', roughness: 0.78 });
        scene.createMesh({ mesh: 'box', scale: [1.25, 0.42, 1.25], position: [x, 0.21, -7.8], color: '#9c876c', roughness: 0.84 });
        giBoxes.push({ min: [x - 0.5, 0, -8.3], max: [x + 0.5, 5.1, -7.3], albedo: [0.74, 0.65, 0.52] });
    }
    // Warm bronze fire braziers driving real multi-bounce SceneGIOrgan light onto the silks & velvets
    const braziers = [[-6.5, 1.25, -4.6], [6.5, 1.25, -4.6], [-6.5, 1.25, 3.8], [6.5, 1.25, 3.8]];
    for (const bp of braziers) {
        scene.createMesh({ mesh: 'cylinder', radius: 0.36, height: 1.15, position: [bp[0], 0.58, bp[2]], color: '#332c25', roughness: 0.42, metallic: 0.75 });
        scene.createMesh({ mesh: 'sphere', radius: 0.32, position: [bp[0], 1.32, bp[2]], color: '#ff8c2c', emissive: 3.0, emissiveColor: '#ff9c3c' });
        giBoxes.push({
            min: [bp[0] - 0.5, 0.9, bp[2] - 0.5], max: [bp[0] + 0.5, 1.8, bp[2] + 0.5],
            albedo: [0.9, 0.5, 0.2], emissive: [4.0, 1.8, 0.45],
        });
    }

    const gi = new SceneGIOrgan({ boundsMin: [-14, -0.5, -10], boundsMax: [14, 7.5, 10] });
    gi.loadDefault();
    gi.updateGpu(giBoxes, { reset: true });

    const sim = new ClothStudioSim();
    sim.loadDefault();

    // ONE zero-copy instanced Mesh node for all 8 high-res 32x48 banners (12,288 cloth vertices!)
    const idRows = makeIdentityInstances(N_CLOTHS);
    const clothNode = scene.createInstancedMesh({
        mesh: buildHighResBannerMesh(),
        roughness: 0.45,
        metallic: 0.12,
        doubleSided: true,
        castsShadow: true,
        instances: idRows,
    });
    clothNode.setShader({
        module: CLOTH_HOOK_BK,
        file: 'studio_cloth.bk',
        uniforms: {
            giMin: [gi.boundsMin[0], gi.boundsMin[1], gi.boundsMin[2], 0],
            giExtent: [gi.extent[0], gi.extent[1], gi.extent[2], 1],
        },
    });
    gi.bindNode(clothNode, 'gi_vol');
    clothNode.setShaderBuffer('cloth_pos', sim.clothPosBuf);
    clothNode.setShaderBuffer('cloth_nrm', sim.clothNrmBuf);
    clothNode.setCullBounds([-10, -2, -8], [10, 6, 8]);

    // Gleaming burnished-bronze interactive collider sphere
    const sphereNode = scene.createMesh({
        mesh: 'sphere', radius: 1.0, segments: 32, rings: 24,
        position: sim.spherePos, scale: [sim.sphereRad, sim.sphereRad, sim.sphereRad],
        color: '#d4a64a', roughness: 0.18, metallic: 0.88, castsShadow: true,
    });
    const sphereRing = scene.createMesh({
        mesh: 'torus', majorRadius: 1.01, minorRadius: 0.025, majorSegments: 48, minorSegments: 10,
        position: sim.spherePos, scale: [sim.sphereRad, sim.sphereRad, sim.sphereRad],
        color: '#38bdf8', emissive: 1.6, emissiveColor: '#38bdf8',
    });

    const lab = {
        vp, scene, cam, canvas, gi, sim,
        clothNode, sphereNode, sphereRing,
        frameNodes: [],
        giBoxes,
        paused: false,
        lastStepMs: 0.24,
        lastGiMs: 0.08,
        lastMaxPen: 0.0,
        onChange: null,

        _rebuildRigFrames() {
            for (const n of this.frameNodes) n.destroy();
            this.frameNodes = [];
            const pr = CLOTH_PRESETS[sim.presetKey];
            if (!pr) return;
            for (const cl of pr.cloths) {
                const c = Math.cos(cl.yaw), s = Math.sin(cl.yaw);
                // Ornate bronze hanging rod directly above each banner
                const bar = scene.createMesh({
                    mesh: 'box', scale: [2.36, 0.09, 0.09],
                    position: [cl.ax, cl.ay + 0.04, cl.az],
                    color: '#6b5231', roughness: 0.35, metallic: 0.82, castsShadow: true,
                });
                bar.quaternion = [0, Math.sin(cl.yaw * 0.5), 0, Math.cos(cl.yaw * 0.5)];
                const capL = scene.createMesh({
                    mesh: 'sphere', radius: 0.085,
                    position: [cl.ax - c * 1.18, cl.ay + 0.04, cl.az + s * 1.18],
                    color: '#d4a64a', roughness: 0.25, metallic: 0.88,
                });
                const capR = scene.createMesh({
                    mesh: 'sphere', radius: 0.085,
                    position: [cl.ax + c * 1.18, cl.ay + 0.04, cl.az - s * 1.18],
                    color: '#d4a64a', roughness: 0.25, metallic: 0.88,
                });
                // Slender side stanchion posts for outer edges
                const postL = scene.createMesh({
                    mesh: 'cylinder', radius: 0.042, height: cl.ay + 0.06,
                    position: [cl.ax - c * 1.18, (cl.ay + 0.06) * 0.5, cl.az + s * 1.18],
                    color: '#3c342b', roughness: 0.45, metallic: 0.72,
                });
                const postR = scene.createMesh({
                    mesh: 'cylinder', radius: 0.042, height: cl.ay + 0.06,
                    position: [cl.ax + c * 1.18, (cl.ay + 0.06) * 0.5, cl.az - s * 1.18],
                    color: '#3c342b', roughness: 0.45, metallic: 0.72,
                });
                this.frameNodes.push(bar, capL, capR, postL, postR);
            }
        },

        _syncSphereVisual() {
            const [x, y, z] = sim.spherePos;
            const r = sim.sphereRad;
            sphereNode.x = x; sphereNode.y = y; sphereNode.z = z;
            sphereNode.scale = [r, r, r];
            sphereRing.x = x; sphereRing.y = y; sphereRing.z = z;
            sphereRing.scale = [r, r, r];
        },

        setPreset(key) {
            if (!CLOTH_PRESETS[key]) return;
            sim.reset(key);
            this._rebuildRigFrames();
            sim.step(35);
            this._syncSphereVisual();
            if (key === 'split-solver') {
                vp.reframe([0.0, 1.95, 0.2], 7.4, { yaw: 0.04, pitch: -0.10 });
            } else if (key === 'pavilion-gale') {
                vp.reframe([0.0, 2.05, 0.0], 11.8, { yaw: 0.34, pitch: -0.22 });
            } else {
                vp.reframe([0.0, 2.05, 0.25], 9.2, { yaw: 0.24, pitch: -0.14 });
            }
            if (this.onChange) this.onChange();
        },

        setWindSpeed(v) {
            sim.windSpeed = Math.max(0, Math.min(20, v));
            if (this.onChange) this.onChange();
        },

        setSphereRad(r) {
            sim.sphereRad = Math.max(0.45, Math.min(1.45, r));
            this._syncSphereVisual();
            if (this.onChange) this.onChange();
        },

        triggerGust() {
            sim.triggerGust(1.65);
            if (this.onChange) this.onChange();
        },

        triggerSweep() {
            sim.triggerSweep();
            if (this.onChange) this.onChange();
        },

        reset() {
            sim.reset(sim.presetKey);
            this._syncSphereVisual();
            if (this.onChange) this.onChange();
        },

        stepFrame(steps = 1) {
            sim.step(steps);
            this._syncSphereVisual();
            gi.updateGpu(giBoxes);
            if (this.onChange) this.onChange();
        },
    };

    lab.setPreset('collider-drape');
    return lab;
}
