// site.js — Ground-scale living 3D site anchored onto the fitted planet.
// Unites:
//   1. Zero-copy 96x96 GPU SweGround shallow-water oasis & viscoplastic mud
//      streamed directly to MeshNodes (`setVertexBuffer` + GPU dynamic BLAS refit)
//      with 2 buoyant box3d wooden crates.
//   2. Herd of 3 GPU-fitted, geodesically boneHeat-weighted quadrupeds rendered
//      via SkinnedMeshNode (`createSkinnedMesh` + `setSkinningMatrices` + GPU BLAS)
//      driven by GaitController 3D IK and stamping persistent mud tracks & wakes.
//   3. Zero-copy 28x20 GPU SoftXpbd wind-blown expedition canopy/banner calibrated
//      by fitSoftMaterial and coupled two-way to a dynamic box3d tether sphere.
//   4. WorldAcoustics v2 spatial HRTF footfall audio (mud thud vs water splash).

import { fitForm, buildFleshMesh } from '/lib/match/form_fit.js';
import { fitGait, GaitController } from '/lib/match/gait_fit.js';
import { SoftXpbd, fitSoftMaterial } from '/lib/match/soft_xpbd.js';
import { SweGround } from '/lib/match/swe_ground.js';
import { fitStore } from '/lib/match/store.js';

const QUAD_SEGMENTS = [
    { name: 'pelvis',    parent: -1, head: [ 0.00, 0.64, -0.36], tail: [ 0.00, 0.66,  0.36], group: 0, r0: 0.12, r1: 0.13, aspect: 1.10 },
    { name: 'neck_head', parent:  0, head: [ 0.00, 0.70,  0.36], tail: [ 0.00, 0.86,  0.64], group: 1, r0: 0.09, r1: 0.10, aspect: 1.05 },
    { name: 'tail',      parent:  0, head: [ 0.00, 0.64, -0.38], tail: [ 0.00, 0.56, -0.70], group: 4, r0: 0.05, r1: 0.025, aspect: 1.0 },
    { name: 'fl_upper',  parent:  0, head: [-0.17, 0.56,  0.28], tail: [-0.17, 0.30,  0.28], group: 2, r0: 0.062, r1: 0.048, aspect: 1.05 },
    { name: 'fl_lower',  parent:  3, head: [-0.17, 0.30,  0.28], tail: [-0.17, 0.03,  0.28], group: 3, r0: 0.044, r1: 0.034, aspect: 1.0 },
    { name: 'fr_upper',  parent:  0, head: [ 0.17, 0.56,  0.28], tail: [ 0.17, 0.30,  0.28], group: 2, r0: 0.062, r1: 0.048, aspect: 1.05 },
    { name: 'fr_lower',  parent:  5, head: [ 0.17, 0.30,  0.28], tail: [ 0.17, 0.03,  0.28], group: 3, r0: 0.044, r1: 0.034, aspect: 1.0 },
    { name: 'hl_upper',  parent:  0, head: [-0.17, 0.56, -0.28], tail: [-0.17, 0.30, -0.28], group: 2, r0: 0.065, r1: 0.048, aspect: 1.05 },
    { name: 'hl_lower',  parent:  7, head: [-0.17, 0.30, -0.28], tail: [-0.17, 0.03, -0.28], group: 3, r0: 0.044, r1: 0.034, aspect: 1.0 },
    { name: 'hr_upper',  parent:  0, head: [ 0.17, 0.56, -0.28], tail: [ 0.17, 0.30, -0.28], group: 2, r0: 0.065, r1: 0.048, aspect: 1.05 },
    { name: 'hr_lower',  parent:  9, head: [ 0.17, 0.30, -0.28], tail: [ 0.17, 0.03, -0.28], group: 3, r0: 0.044, r1: 0.034, aspect: 1.0 },
];

const TARGET_KNOBS = {
    R_TORSO: 1.32, R_HEAD: 1.18, R_UPPER: 1.24, R_LOWER: 0.88, R_TAIL: 1.08,
    TAPER_TORSO: 1.14, TAPER_LIMB: 0.84, ASPECT_TORSO_Y: 1.26, ASPECT_LIMB_Z: 1.12,
    BULGE_TORSO: 0.24, BULGE_UPPER: 0.22, BULGE_LOWER: 0.10, SPINE_ARCH: 0.03, MELT: 0.072,
};

const QUAD_BODY = {
    mass: 48.0,
    inertia: [2.2, 3.0, 1.8],
    nomHeight: 0.56,
    mu: 0.80,
    gravity: 9.81,
    footRadius: 0.12,
    legs: [
        [-0.15, 0.0,  0.26, 0.62],
        [ 0.15, 0.0,  0.26, 0.62],
        [-0.15, 0.0, -0.26, 0.62],
        [ 0.15, 0.0, -0.26, 0.62],
    ],
};

function makeBannerGrid(nx, ny, width, height, cx, topY, cz) {
    const positions = new Float32Array(nx * ny * 3);
    const uvs = new Float32Array(nx * ny * 2);
    for (let iy = 0; iy < ny; iy++) {
        const v = iy / (ny - 1);
        for (let ix = 0; ix < nx; ix++) {
            const u = ix / (nx - 1);
            const i = iy * nx + ix;
            positions[i * 3 + 0] = cx + (u - 0.5) * width;
            positions[i * 3 + 1] = topY - v * height;
            positions[i * 3 + 2] = cz + v * 0.06;
            uvs[i * 2 + 0] = u;
            uvs[i * 2 + 1] = v;
        }
    }
    const indices = new Uint32Array((nx - 1) * (ny - 1) * 6);
    let k = 0;
    for (let iy = 0; iy < ny - 1; iy++) {
        for (let ix = 0; ix < nx - 1; ix++) {
            const a = iy * nx + ix, b = a + 1, c = a + nx, d = c + 1;
            indices[k++] = a; indices[k++] = c; indices[k++] = b;
            indices[k++] = b; indices[k++] = c; indices[k++] = d;
        }
    }
    const m = new bro.mesh.Mesh({ positions, uvs, indices });
    m.computeNormals();
    return m;
}

function makeFootfallClips(audioCtx) {
    const sr = audioCtx.sampleRate;
    const mudLen = Math.floor(sr * 0.13);
    const mudBuf = audioCtx.createBuffer(1, mudLen, sr);
    const mch = mudBuf.getChannelData(0);
    for (let i = 0; i < mudLen; i++) {
        const t = i / sr;
        mch[i] = Math.exp(-t * 34) * (Math.sin(2 * Math.PI * 115 * t) * 0.42 + Math.sin(2 * Math.PI * 68 * t) * 0.25);
    }

    const splashLen = Math.floor(sr * 0.18);
    const splashBuf = audioCtx.createBuffer(1, splashLen, sr);
    const sch = splashBuf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < splashLen; i++) {
        const t = i / sr;
        const white = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
        const n = (white - Math.floor(white)) * 2 - 1;
        lp += 0.28 * (n - lp);
        sch[i] = Math.exp(-t * 20) * (lp * 0.45 + Math.sin(2 * Math.PI * 340 * t) * 0.16);
    }
    return {
        mud: audioCtx.createClip(mudBuf),
        splash: audioCtx.createClip(splashBuf),
    };
}

export function createLivingSite(scene, { groundAt, status }) {
    const store = fitStore();
    const state = {
        ready: false,
        initializing: null,
        visible: false,
        originX: 0,
        originZ: 0,
        baseY: 0,
        time: 0,
        touchdowns: 0,
        waterSplashes: 0,
        mudThuds: 0,
        swe: null,
        xpbd: null,
        physWorld: null,
        crates: [],
        tetherBody: -1,
        tetherNode: null,
        terrainNode: null,
        waterNode: null,
        bannerNode: null,
        fauna: [],
        propNodes: [],
        lantern: null,
        audioCtx: null,
        clips: null,
        audioBound: false,
    };

    function allNodes() {
        const list = [];
        if (state.terrainNode) list.push(state.terrainNode);
        if (state.waterNode) list.push(state.waterNode);
        if (state.bannerNode) list.push(state.bannerNode);
        if (state.tetherNode) list.push(state.tetherNode);
        for (const c of state.crates) list.push(c.node);
        for (const f of state.fauna) list.push(f.node);
        for (const p of state.propNodes) list.push(p.node);
        if (state.lantern) list.push(state.lantern);
        return list;
    }

    function applyOriginTransform() {
        const ox = state.originX, oy = state.baseY + 0.12, oz = state.originZ;
        if (state.terrainNode) state.terrainNode.setPosition(ox, oy, oz);
        if (state.waterNode) state.waterNode.setPosition(ox, oy, oz);
        if (state.bannerNode) state.bannerNode.setPosition(ox, oy, oz);
        for (const f of state.fauna) f.node.setPosition(ox, oy, oz);
        for (const p of state.propNodes) p.node.setPosition(ox + p.pos[0], oy + p.pos[1], oz + p.pos[2]);
        if (state.lantern) state.lantern.setPosition(ox + 2.55, oy + 0.92, oz - 2.15);
        syncDynamicNodes();
    }

    function syncDynamicNodes() {
        if (!state.physWorld) return;
        const ox = state.originX, oy = state.baseY + 0.12, oz = state.originZ;
        for (const c of state.crates) {
            const p = state.physWorld.pose(c.bodyId);
            c.node.setPosition(ox + p[0], oy + p[1], oz + p[2]);
        }
        if (state.tetherBody >= 0 && state.tetherNode) {
            const tp = state.physWorld.pose(state.tetherBody);
            state.tetherNode.setPosition(ox + tp[0], oy + tp[1], oz + tp[2]);
        }
    }

    function setVisible(v) {
        state.visible = !!v;
        for (const n of allNodes()) {
            if (typeof n.setVisible === 'function') n.setVisible(state.visible);
            else if ('visible' in n) n.visible = state.visible;
        }
        if (state.ready && state.visible && !state.audioBound) {
            bro.audio.bindScene(scene);
            state.audioBound = true;
        } else if (!state.visible && state.audioBound) {
            bro.audio.unbindScene();
            state.audioBound = false;
        }
    }

    function setOrigin(x, z) {
        state.originX = x;
        state.originZ = z;
        state.baseY = groundAt(x, z);
        if (state.ready) applyOriginTransform();
    }

    async function init(originX = 0, originZ = 0) {
        if (state.ready) { setOrigin(originX, originZ); return; }
        if (state.initializing) return state.initializing;

        state.initializing = (async () => {
            state.originX = originX;
            state.originZ = originZ;
            state.baseY = groundAt(originX, originZ);

            status?.('site: fitting 3D creature form, gait & cloth compliance on GPU…');
            // 1. Fit (or load cached) 3D form knobs + build geodesic boneHeat skin
            const cachedForm = store.get('site_form_v1');
            let formRes;
            if (cachedForm?.knobs) {
                formRes = await buildFleshMesh(cachedForm.knobs, QUAD_SEGMENTS, { resolution: [44, 40, 48] });
            } else {
                const targetBuilt = await buildFleshMesh(TARGET_KNOBS, QUAD_SEGMENTS, { resolution: [42, 38, 46] });
                formRes = await fitForm(targetBuilt.mesh, QUAD_SEGMENTS, {
                    resolution: [44, 40, 48], scoutSteps: 22, steps: 70, finalists: 2,
                    nSurface: 600, nBand: 600, nFree: 300,
                });
                store.put('site_form_v1', { knobs: formRes.knobs });
            }

            // 2. Fit (or load cached) 3D SRBD gait
            const cachedGait = store.get('site_gait_v1');
            let gaitRes;
            if (cachedGait?.knobs) {
                gaitRes = cachedGait;
            } else {
                const fitted = await fitGait(QUAD_BODY, {
                    baselineKnobs: { DUTY: 0.38, FREQ_BASE: 0.9, KP_Y: 95, KD_Y: 12, KP_ATT: 35, PROP_K: 28 },
                    scoutSteps: 22, steps: 70, finalists: 2,
                });
                gaitRes = { knobs: fitted.knobs, gaitFamily: fitted.gaitFamily, cot: fitted.cot };
                store.put('site_gait_v1', gaitRes);
            }

            // 3. Fit (or load cached) SoftXpbd cloth compliance
            const cachedDrape = store.get('site_drape_v1');
            let drapeKnobs;
            if (cachedDrape?.knobs) {
                drapeKnobs = cachedDrape.knobs;
            } else {
                const d = await fitSoftMaterial(0.14, { steps: 60, initStretch: 0.02, initBend: 0.08 });
                drapeKnobs = d.knobs;
                store.put('site_drape_v1', { knobs: drapeKnobs });
            }

            status?.('site: building zero-copy 96x96 SWE oasis, 3 GPU-skinned fauna & XPBD banner…');
            // 4. Zero-copy 96x96 SweGround conformed to local groundAt
            const baseY = state.baseY;
            const localRel = (lx, lz) => {
                const r = Math.hypot(lx, lz);
                const edgeFade = Math.max(0, Math.min(1, (8.0 - r) / 2.2));
                const dh = Math.max(-0.35, Math.min(0.35, (groundAt(originX + lx, originZ + lz) - baseY) * 0.25));
                const basinR = Math.hypot(lx + 1.2, lz);
                const t = Math.max(0, Math.min(1, (basinR - 1.4) / 2.4));
                const s = t * t * (3 - 2 * t);
                return dh * (1 - 0.5 * edgeFade) - 0.40 * (1 - s);
            };

            const swe = await SweGround.create({
                nx: 96, nz: 96,
                minX: -8.0, maxX: 8.0,
                minZ: -8.0, maxZ: 8.0,
                mudPlasticity: 0.34,
                bedHeight: localRel,
                waterDepth: (x, z, b) => {
                    const ripple = 0.05 * Math.exp(-((x + 1.2) ** 2 + z ** 2) / 0.55);
                    return Math.max(0, (-0.04 + ripple) - b);
                },
            });
            state.swe = swe;

            state.terrainNode = scene.createMesh({
                name: 'SiteMudTerrain',
                mesh: swe.buildTerrainMesh(),
                color: [0.88, 0.86, 0.82, 1.0],
                roughness: 0.84,
                vertexColorTint: true,
            });
            state.waterNode = scene.createMesh({
                name: 'SiteOasisWater',
                mesh: swe.buildWaterMesh(),
                color: [0.95, 0.98, 1.0, 1.0],
                roughness: 0.13,
                metallic: 0.12,
                vertexColorTint: true,
            });
            swe.bindMeshNodes({ terrainNode: state.terrainNode, waterNode: state.waterNode });

            // 5. Box3D world: 2 buoyant crates in the spring + hanging tether sphere for XPBD canopy
            const physWorld = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
            physWorld.addBox({ position: [0, -1.40, 0], half: [12, 1.0, 12], mass: 0 });
            state.physWorld = physWorld;

            const crateDefs = [
                { name: 'SiteCrateA', pos: [-1.7, 0.14, 0.55], half: [0.30, 0.18, 0.30], color: [0.64, 0.45, 0.27, 1.0] },
                { name: 'SiteCrateB', pos: [-0.45, 0.14, -0.85], half: [0.26, 0.16, 0.26], color: [0.56, 0.39, 0.24, 1.0] },
            ];
            for (const cd of crateDefs) {
                const bodyId = physWorld.addBox({ position: cd.pos, half: cd.half, mass: 26.0, linearDamping: 0.35 });
                swe.attachBody(physWorld, bodyId, { halfExtents: cd.half, mass: 26.0, stampMud: false });
                const node = scene.createMesh({
                    name: cd.name,
                    mesh: Mesh.box(cd.half[0], cd.half[1], cd.half[2]),
                    color: cd.color,
                    roughness: 0.68,
                });
                state.crates.push({ bodyId, node });
            }

            // 6. Herd of 3 GPU-skinned SkinnedMeshNode quadrupeds
            const skel = formRes.skeleton;
            const limbs = [
                { hipBone: skel.findBone('fl_upper'), kneeBone: skel.findBone('fl_lower'), footBone: skel.findBone('fl_lower_tip'), hipOffset: [-0.15, 0,  0.26], kneeHint: [0, 0,  0.3] },
                { hipBone: skel.findBone('fr_upper'), kneeBone: skel.findBone('fr_lower'), footBone: skel.findBone('fr_lower_tip'), hipOffset: [ 0.15, 0,  0.26], kneeHint: [0, 0,  0.3] },
                { hipBone: skel.findBone('hl_upper'), kneeBone: skel.findBone('hl_lower'), footBone: skel.findBone('hl_lower_tip'), hipOffset: [-0.15, 0, -0.26], kneeHint: [0, 0, -0.3] },
                { hipBone: skel.findBone('hr_upper'), kneeBone: skel.findBone('hr_lower'), footBone: skel.findBone('hr_lower_tip'), hipOffset: [ 0.15, 0, -0.26], kneeHint: [0, 0, -0.3] },
            ];
            const herdSpecs = [
                { name: 'FaunaAlpha', start: [2.1, 0, -1.6], color: [0.58, 0.42, 0.30, 1.0], orbitR: 2.8, phase: 0.2, speed: 0.62, cx: 0.6, cz: 0.2 },
                { name: 'FaunaBeta',  start: [3.3, 0,  1.4], color: [0.47, 0.37, 0.28, 1.0], orbitR: 3.4, phase: 2.3, speed: 0.56, cx: 0.8, cz: 0.4 },
                { name: 'FaunaGamma', start: [-0.4, 0, -2.4], color: [0.64, 0.50, 0.36, 1.0], orbitR: 2.3, phase: 4.1, speed: 0.52, cx: -0.9, cz: -0.3 },
            ];
            for (const hs of herdSpecs) {
                const controller = new GaitController({
                    skeleton: skel, limbs, fittedGait: gaitRes, bodySpec: QUAD_BODY,
                    startPos: hs.start,
                });
                const node = scene.createSkinnedMesh({
                    name: hs.name,
                    mesh: formRes.mesh,
                    skin: formRes.skin,
                    skeleton: skel,
                    color: hs.color,
                    roughness: 0.66,
                });
                state.fauna.push({ controller, node, ...hs });
            }

            // 7. Zero-copy 28x20 GPU SoftXpbd expedition banner + poles + cairn + lantern + tether sphere
            const bannerMesh = makeBannerGrid(28, 20, 2.0, 1.05, 2.55, 2.05, -3.10);
            const bannerPins = [];
            for (let ix = 0; ix < 28; ix++) bannerPins.push(ix);
            const xpbd = await SoftXpbd.create(bannerMesh, {
                pinned: bannerPins,
                totalMass: 2.2,
                groundY: 0.0,
                complianceStretch: drapeKnobs.COMPLIANCE_STRETCH,
                complianceBend: drapeKnobs.COMPLIANCE_BEND,
                substeps: 6,
            });
            for (let i = 0; i < 16; i++) xpbd.step(1 / 60);
            state.bannerNode = scene.createMesh({
                name: 'SiteXpbdBanner',
                mesh: bannerMesh,
                color: [0.78, 0.29, 0.21, 1.0],
                roughness: 0.72,
            });
            xpbd.bindMeshNode(state.bannerNode);

            // Coupled two-way dynamic tether sphere brushing the lower banner edge
            state.tetherBody = physWorld.addSphere({ position: [2.55, 1.18, -2.92], radius: 0.16, mass: 1.8, linearDamping: 0.65 });
            xpbd.attachSphereBody(physWorld, state.tetherBody, 0.16, { twoWay: true, impulseGain: 0.85 });
            state.tetherNode = scene.createMesh({
                name: 'SiteBannerTether',
                mesh: Mesh.sphere(0.16, 16, 12),
                color: [0.72, 0.58, 0.34, 1.0],
                roughness: 0.42,
                metallic: 0.35,
            });
            state.xpbd = xpbd;

            // Static camp props: two timber banner poles, crossbeam, stacked stone cairn, camp lantern
            const addProp = (name, mesh, pos, color, roughness = 0.78, metallic = 0.05) => {
                const node = scene.createMesh({ name, mesh, color, roughness, metallic });
                state.propNodes.push({ node, pos });
            };
            addProp('PoleLeft',  Mesh.box(0.06, 1.10, 0.06), [1.50, 1.05, -3.10], [0.38, 0.27, 0.18, 1.0], 0.82);
            addProp('PoleRight', Mesh.box(0.06, 1.10, 0.06), [3.60, 1.05, -3.10], [0.38, 0.27, 0.18, 1.0], 0.82);
            addProp('CrossBeam', Mesh.box(1.12, 0.05, 0.05), [2.55, 2.10, -3.10], [0.40, 0.29, 0.19, 1.0], 0.80);
            addProp('CairnBase', Mesh.sphere(0.32, 12, 10),  [2.55, 0.22, -2.15], [0.46, 0.43, 0.40, 1.0], 0.88);
            addProp('CairnMid',  Mesh.sphere(0.22, 12, 10),  [2.55, 0.56, -2.15], [0.50, 0.46, 0.42, 1.0], 0.88);
            addProp('LanternBody', Mesh.box(0.08, 0.11, 0.08), [2.55, 0.86, -2.15], [0.95, 0.78, 0.45, 1.0], 0.35, 0.2);

            state.lantern = scene.createLight({
                type: 'point',
                position: [originX + 2.55, state.baseY + 1.04, originZ - 2.15],
                color: [1.0, 0.78, 0.46],
                intensity: 14.0,
                range: 12.0,
            });

            // 8. Spatial HRTF AudioContext for footfalls
            state.audioCtx = new AudioContext();
            state.audioCtx.setSpatialPanningModel('hrtf');
            state.clips = makeFootfallClips(state.audioCtx);

            state.ready = true;
            applyOriginTransform();
            setVisible(true);
            // Warm up 12 frames so crates settle into water and GPU buffers are populated
            for (let i = 0; i < 12; i++) step(1 / 60, null, { playAudio: false });
            status?.('site ready: 96x96 zero-copy SWE oasis, 3 GPU-skinned fauna, 28x20 XPBD banner & spatial audio');
        })();
        return state.initializing;
    }

    function step(dt, camera = null, opts = {}) {
        if (!state.ready || !state.visible) return;
        const clampedDt = Math.min(0.05, Math.max(0.004, dt));
        state.time += clampedDt;
        const playAudio = opts.playAudio ?? true;

        if (camera && state.audioCtx) {
            state.audioCtx.setListenerPosition(camera.position[0], camera.position[1], camera.position[2]);
            const dx = camera.target[0] - camera.position[0];
            const dy = camera.target[1] - camera.position[1];
            const dz = camera.target[2] - camera.position[2];
            const dl = Math.hypot(dx, dy, dz) || 1;
            state.audioCtx.setListenerOrientation(dx / dl, dy / dl, dz / dl, 0, 1, 0);
        }

        // Step 3 GPU-skinned fauna along smooth orbital shoreline paths
        const contacts = [];
        for (const f of state.fauna) {
            const ang = f.phase + state.time * 0.22;
            const goalX = f.cx + Math.cos(ang) * f.orbitR;
            const goalZ = f.cz + Math.sin(ang) * f.orbitR;
            const pos = f.controller.pos;
            const desiredYaw = Math.atan2(goalX - pos[0], goalZ - pos[2]);
            let dYaw = desiredYaw - f.controller.yaw;
            while (dYaw > Math.PI) dYaw -= 2 * Math.PI;
            while (dYaw < -Math.PI) dYaw += 2 * Math.PI;
            const yawRate = Math.max(-1.2, Math.min(1.2, dYaw * 2.4));

            const st = f.controller.step(
                clampedDt,
                { vz: f.speed, vx: 0, yawRate },
                { heightAt: (x, z) => state.swe.bedHeightAt(x, z) },
            );
            f.node.setSkinningMatrices(st.skinningMatrices);
            for (const c of st.contacts) contacts.push(c);

            if (playAudio && state.audioCtx && state.clips) {
                for (const td of st.touchdowns) {
                    state.touchdowns++;
                    const isWet = state.swe.waterDepthAt(td.pos[0], td.pos[2]) > 0.015;
                    if (isWet) state.waterSplashes++; else state.mudThuds++;
                    const pb = state.audioCtx.playClip(isWet ? state.clips.splash : state.clips.mud, isWet ? 0.48 : 0.42, false);
                    state.audioCtx.setPlaybackSpatialEnabled(pb, true);
                    state.audioCtx.setPlaybackSpatialPosition(
                        pb,
                        state.originX + td.pos[0],
                        state.baseY + 0.38 + td.pos[1],
                        state.originZ + td.pos[2],
                    );
                }
            }
        }

        // Keep tether sphere suspended gently like a pendulum against the banner
        if (state.tetherBody >= 0) {
            const tp = state.physWorld.pose(state.tetherBody);
            const anchor = [2.55, 1.24, -2.92];
            state.physWorld.applyImpulse(state.tetherBody, [
                (anchor[0] - tp[0]) * 6.5 * clampedDt,
                (9.81 * 1.8 + (anchor[1] - tp[1]) * 14.0) * clampedDt,
                (anchor[2] - tp[2]) * 6.5 * clampedDt,
            ], [tp[0], tp[1], tp[2]]);
        }

        // Step zero-copy GPU SWE (mud tracks + waves + buoyant crates)
        state.swe.step(clampedDt, { contacts });

        // Step zero-copy GPU XPBD canopy with gentle breeze gusts
        const windX = 1.6 * Math.sin(state.time * 1.3) + 0.5 * Math.cos(state.time * 2.9);
        const windZ = 2.4 + 1.1 * Math.sin(state.time * 1.7 + 0.8);
        state.xpbd.step(clampedDt, { gravity: [windX, -9.81, windZ] });

        state.physWorld.step(clampedDt);
        syncDynamicNodes();
    }

    function stats() {
        const sweDiag = state.swe ? state.swe.diagnostics() : null;
        return {
            ready: state.ready,
            visible: state.visible,
            faunaCount: state.fauna.length,
            allSkinnedGpu: state.fauna.every((f) => typeof f.node.setSkinningMatrices === 'function'),
            sweVertexReadbackBytes: state.swe ? state.swe.vertexReadbackBytesLastStep : -1,
            xpbdReadbackBytes: state.xpbd ? state.xpbd.gpuReadbackBytesLastStep : -1,
            touchdowns: state.touchdowns,
            waterSplashes: state.waterSplashes,
            mudThuds: state.mudThuds,
            swe: sweDiag,
        };
    }

    function destroy() {
        if (state.audioBound) { bro.audio.unbindScene(); state.audioBound = false; }
        if (state.xpbd) { state.xpbd.destroy(); state.xpbd = null; }
        if (state.swe) { state.swe.destroy(); state.swe = null; }
        if (state.physWorld) { state.physWorld.destroy(); state.physWorld = null; }
        state.ready = false;
    }

    return {
        init,
        setVisible,
        setOrigin,
        step,
        stats,
        destroy,
        get ready() { return state.ready; },
        get visible() { return state.visible; },
        get origin() { return [state.originX, state.baseY, state.originZ]; },
    };
}
