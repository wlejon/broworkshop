// lib-tests/test_fitted_3d_world.js — End-to-end 5-gate verification of Pillar 2
// (3D skeletal SDF form fitting + geodesic boneHeat, 3D SRBD multi-leg gait fitting
// + IK, graph-colored GPU XPBD cloth coupled two-way to box3d + drape compliance fit,
// 2.5D shallow-water & viscoplastic mud tracks coupled two-way to box3d buoyancy)
// plus Gate 5 cross-pillar live 4D audit (Pillars 1 + 2 + 3 via bro.eye.world).

import { check } from '/lib/kit/test.js';
import { fitForm, buildFleshMesh } from '/lib/match/form_fit.js';
import { fitGait, GaitController } from '/lib/match/gait_fit.js';
import { SoftXpbd, fitSoftMaterial } from '/lib/match/soft_xpbd.js';
import { SweGround } from '/lib/match/swe_ground.js';

// ---- Shared quadruped rig skeleton descriptor (parent-before-child) ----------
const QUAD_SEGMENTS = [
    { name: 'pelvis',     parent: -1, head: [ 0.00, 0.64, -0.36], tail: [ 0.00, 0.66,  0.36], group: 0, r0: 0.12, r1: 0.13, aspect: 1.10 },
    { name: 'neck_head',  parent:  0, head: [ 0.00, 0.70,  0.36], tail: [ 0.00, 0.86,  0.64], group: 1, r0: 0.09, r1: 0.10, aspect: 1.05 },
    { name: 'tail',       parent:  0, head: [ 0.00, 0.64, -0.38], tail: [ 0.00, 0.56, -0.70], group: 4, r0: 0.05, r1: 0.025, aspect: 1.0 },
    // Front-left leg
    { name: 'fl_upper',   parent:  0, head: [-0.17, 0.56,  0.28], tail: [-0.17, 0.30,  0.28], group: 2, r0: 0.062, r1: 0.048, aspect: 1.05 },
    { name: 'fl_lower',   parent:  3, head: [-0.17, 0.30,  0.28], tail: [-0.17, 0.03,  0.28], group: 3, r0: 0.044, r1: 0.034, aspect: 1.0 },
    // Front-right leg (parallel across a narrow air gap)
    { name: 'fr_upper',   parent:  0, head: [ 0.17, 0.56,  0.28], tail: [ 0.17, 0.30,  0.28], group: 2, r0: 0.062, r1: 0.048, aspect: 1.05 },
    { name: 'fr_lower',   parent:  5, head: [ 0.17, 0.30,  0.28], tail: [ 0.17, 0.03,  0.28], group: 3, r0: 0.044, r1: 0.034, aspect: 1.0 },
    // Hind-left leg
    { name: 'hl_upper',   parent:  0, head: [-0.17, 0.56, -0.28], tail: [-0.17, 0.30, -0.28], group: 2, r0: 0.065, r1: 0.048, aspect: 1.05 },
    { name: 'hl_lower',   parent:  7, head: [-0.17, 0.30, -0.28], tail: [-0.17, 0.03, -0.28], group: 3, r0: 0.044, r1: 0.034, aspect: 1.0 },
    // Hind-right leg
    { name: 'hr_upper',   parent:  0, head: [ 0.17, 0.56, -0.28], tail: [ 0.17, 0.30, -0.28], group: 2, r0: 0.065, r1: 0.048, aspect: 1.05 },
    { name: 'hr_lower',   parent:  9, head: [ 0.17, 0.30, -0.28], tail: [ 0.17, 0.03, -0.28], group: 3, r0: 0.044, r1: 0.034, aspect: 1.0 },
];

function meshVolume(mesh) {
    const p = mesh.positions, idx = mesh.indices;
    let vol = 0;
    for (let t = 0; t + 2 < idx.length; t += 3) {
        const i0 = idx[t] * 3, i1 = idx[t + 1] * 3, i2 = idx[t + 2] * 3;
        const ax = p[i0], ay = p[i0 + 1], az = p[i0 + 2];
        const bx = p[i1], by = p[i1 + 1], bz = p[i1 + 2];
        const cx = p[i2], cy = p[i2 + 1], cz = p[i2 + 2];
        vol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    }
    return Math.abs(vol);
}

// ============================================================================
// GATE 1: Differentiable 3D Form Fitting + Geodesic BoneHeat Skinning
// ============================================================================
console.log('--- Gate 1: 3D skeletal SDF form fitting + boneHeat ---');

// Synthesize a distinct muscular target quadruped mesh (far from default knobs = 1.0)
const TARGET_KNOBS = {
    R_TORSO: 1.38, R_HEAD: 1.24, R_UPPER: 1.28, R_LOWER: 0.86, R_TAIL: 1.10,
    TAPER_TORSO: 1.18, TAPER_LIMB: 0.82, ASPECT_TORSO_Y: 1.32, ASPECT_LIMB_Z: 1.15,
    BULGE_TORSO: 0.28, BULGE_UPPER: 0.26, BULGE_LOWER: 0.10, SPINE_ARCH: 0.04, MELT: 0.075,
};
const targetBuilt = await buildFleshMesh(TARGET_KNOBS, QUAD_SEGMENTS, { resolution: [44, 40, 48] });
const targetMesh = targetBuilt.mesh;
const targetVol = meshVolume(targetMesh);
check(targetMesh.vertexCount > 600, `target mesh verts=${targetMesh.vertexCount}`);

const formRes = await fitForm(targetMesh, QUAD_SEGMENTS, {
    resolution: [44, 40, 48],
    scoutSteps: 28,
    steps: 90,
    finalists: 2,
    nSurface: 700,
    nBand: 700,
    nFree: 350,
});
const fittedVol = meshVolume(formRes.mesh);
const volErr = Math.abs(fittedVol - targetVol) / Math.max(1e-5, targetVol);
console.log('Gate 1 form fit:', JSON.stringify({
    initialLoss: Number(formRes.initialLoss.toFixed(6)),
    loss: Number(formRes.loss.toFixed(6)),
    dropPct: Number(((1 - formRes.loss / formRes.initialLoss) * 100).toFixed(1)),
    targetVol: Number(targetVol.toFixed(4)),
    fittedVol: Number(fittedVol.toFixed(4)),
    volErrPct: Number((volErr * 100).toFixed(1)),
    verts: formRes.mesh.vertexCount,
    methodUsed: formRes.methodUsed,
}));

check(formRes.loss < formRes.initialLoss * 0.30, `form loss dropped >70%: ${formRes.loss} vs ${formRes.initialLoss}`);
check(formRes.mesh.vertexCount > 600, `fitted mesh vertexCount=${formRes.mesh.vertexCount}`);
check(volErr < 0.15, `fitted volume error ${(volErr * 100).toFixed(1)}% < 15%`);
check(formRes.methodUsed === 'boneHeat', `expected boneHeat, got ${formRes.methodUsed}`);

const skinVal = formRes.skin.validate(formRes.mesh);
check(skinVal.clean === true, `boneHeat skin validation clean: ${JSON.stringify(skinVal)}`);

// Cross-limb geodesic isolation: front-left lower paw vertices must have < 0.03 weight from front-right leg bones
const flPos = formRes.mesh.positions;
const flW = formRes.skin.boneWeights;
const flI = formRes.skin.boneIndices;
const frBones = new Set([
    formRes.skeleton.findBone('fr_upper'),
    formRes.skeleton.findBone('fr_lower'),
    formRes.skeleton.findBone('fr_lower_tip'),
]);
let pawChecked = 0, maxCrossBleed = 0;
for (let v = 0; v < formRes.mesh.vertexCount; v++) {
    const x = flPos[v * 3], y = flPos[v * 3 + 1], z = flPos[v * 3 + 2];
    if (x < -0.08 && y < 0.22 && z > 0.12) {
        let wFR = 0;
        for (let k = 0; k < 4; k++) {
            if (frBones.has(flI[v * 4 + k])) wFR += flW[v * 4 + k];
        }
        maxCrossBleed = Math.max(maxCrossBleed, wFR);
        pawChecked++;
    }
}
console.log('Gate 1 geodesic isolation:', JSON.stringify({ pawChecked, maxCrossBleed: Number(maxCrossBleed.toFixed(5)) }));
check(pawChecked > 15, `checked ${pawChecked} front-left paw vertices`);
check(maxCrossBleed < 0.03, `cross-limb bleed ${maxCrossBleed.toFixed(5)} < 0.03`);

// ============================================================================
// GATE 2: Differentiable 3D SRBD Gait Fitting + Live 3D IK GaitController
// ============================================================================
console.log('--- Gate 2: 3D SRBD gait fitting + live IK controller ---');

const QUAD_BODY = {
    mass: 24.0,
    inertia: [1.8, 2.6, 1.4],
    nomHeight: 0.56,
    mu: 0.78,
    gravity: 9.81,
    footRadius: 0.09,
    legs: [
        [-0.15, 0.0,  0.26, 0.62], // FL
        [ 0.15, 0.0,  0.26, 0.62], // FR
        [-0.15, 0.0, -0.26, 0.62], // HL
        [ 0.15, 0.0, -0.26, 0.62], // HR
    ],
};

const gaitRes = await fitGait(QUAD_BODY, {
    baselineKnobs: { DUTY: 0.36, FREQ_BASE: 0.9, KP_Y: 95, KD_Y: 12, KP_ATT: 35, PROP_K: 28 },
    scoutSteps: 28,
    steps: 90,
    finalists: 2,
});
console.log('Gate 2 gait fit:', JSON.stringify({
    family: gaitRes.gaitFamily,
    initialLoss: Number(gaitRes.initialLoss.toFixed(4)),
    loss: Number(gaitRes.loss.toFixed(4)),
    dropPct: Number(((1 - gaitRes.loss / gaitRes.initialLoss) * 100).toFixed(1)),
    cot: Number(gaitRes.cot.toFixed(4)),
    frictionSatisfaction: Number(gaitRes.frictionSatisfaction.toFixed(4)),
    limitCycleError: Number(gaitRes.limitCycleError.toFixed(4)),
}));

check(gaitRes.loss < gaitRes.initialLoss * 0.50, `gait loss dropped >50%: ${gaitRes.loss} vs ${gaitRes.initialLoss}`);
check(gaitRes.frictionSatisfaction >= 0.95, `friction satisfaction ${gaitRes.frictionSatisfaction} >= 0.95`);
check(Number.isFinite(gaitRes.cot) && gaitRes.cot > 0 && gaitRes.cot < 1.5, `CoT ${gaitRes.cot} in (0, 1.5)`);
check(gaitRes.limitCycleError < 0.08, `limitCycleError ${gaitRes.limitCycleError} < 0.08`);

const skel = formRes.skeleton;
const limbs = [
    { hipBone: skel.findBone('fl_upper'), kneeBone: skel.findBone('fl_lower'), footBone: skel.findBone('fl_lower_tip'), hipOffset: [-0.15, 0,  0.26], kneeHint: [0, 0,  0.3] },
    { hipBone: skel.findBone('fr_upper'), kneeBone: skel.findBone('fr_lower'), footBone: skel.findBone('fr_lower_tip'), hipOffset: [ 0.15, 0,  0.26], kneeHint: [0, 0,  0.3] },
    { hipBone: skel.findBone('hl_upper'), kneeBone: skel.findBone('hl_lower'), footBone: skel.findBone('hl_lower_tip'), hipOffset: [-0.15, 0, -0.26], kneeHint: [0, 0, -0.3] },
    { hipBone: skel.findBone('hr_upper'), kneeBone: skel.findBone('hr_lower'), footBone: skel.findBone('hr_lower_tip'), hipOffset: [ 0.15, 0, -0.26], kneeHint: [0, 0, -0.3] },
];
const controller = new GaitController({
    skeleton: skel,
    limbs,
    fittedGait: gaitRes,
    bodySpec: QUAD_BODY,
    startPos: [0, 0, -1.0],
});

const hillHeight = (x, z) => 0.07 * Math.sin(0.8 * z) + 0.03 * Math.cos(0.6 * x);
let minFootClearance = Infinity;
let touchdownCount = 0;
let lastState = null;
for (let f = 0; f < 90; f++) {
    lastState = controller.step(1 / 60, { vz: 1.1, vx: 0, yawRate: 0 }, { heightAt: hillHeight });
    for (const ft of lastState.feet) {
        const clr = ft[1] - hillHeight(ft[0], ft[2]);
        if (clr < minFootClearance) minFootClearance = clr;
    }
    touchdownCount += lastState.touchdowns.length;
}
const travelZ = lastState.pos[2] - (-1.0);
const posedCreature = formRes.mesh.clone();
posedCreature.applySkinning(formRes.skin, lastState.skinningMatrices);
let nanVerts = 0;
const pVerts = posedCreature.positions;
for (let i = 0; i < pVerts.length; i++) if (!Number.isFinite(pVerts[i])) nanVerts++;
console.log('Gate 2 live IK walk:', JSON.stringify({
    travelZ: Number(travelZ.toFixed(3)),
    minFootClearance: Number(minFootClearance.toFixed(5)),
    touchdownCount,
    nanVerts,
}));
check(travelZ > 1.2, `creature walked forward ${travelZ.toFixed(3)} m > 1.2 m`);
check(minFootClearance >= -1e-4, `zero ground penetration: minClearance=${minFootClearance}`);
check(touchdownCount >= 4, `emitted ${touchdownCount} footfall touchdowns`);
check(nanVerts === 0, `skinned posed mesh has 0 NaNs`);

// ============================================================================
// GATE 3: Graph-Colored GPU XPBD Cloth + Two-Way box3d Coupling + Drape Fit
// ============================================================================
console.log('--- Gate 3: Graph-colored GPU XPBD + two-way box3d + drape fit ---');

function makeClothGrid(nx, nz, width, depth, y0, centerX = 0, centerZ = 0) {
    const positions = new Float32Array(nx * nz * 3);
    const uvs = new Float32Array(nx * nz * 2);
    for (let iz = 0; iz < nz; iz++) {
        for (let ix = 0; ix < nx; ix++) {
            const i = iz * nx + ix;
            const u = ix / (nx - 1), v = iz / (nz - 1);
            positions[i * 3 + 0] = centerX + (u - 0.5) * width;
            positions[i * 3 + 1] = y0;
            positions[i * 3 + 2] = centerZ + (v - 0.5) * depth;
            uvs[i * 2 + 0] = u;
            uvs[i * 2 + 1] = v;
        }
    }
    const indices = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let k = 0;
    for (let iz = 0; iz < nz - 1; iz++) {
        for (let ix = 0; ix < nx - 1; ix++) {
            const a = iz * nx + ix, b = a + 1, c = a + nx, d = c + 1;
            indices[k++] = a; indices[k++] = c; indices[k++] = b;
            indices[k++] = b; indices[k++] = c; indices[k++] = d;
        }
    }
    const m = new bro.mesh.Mesh({ positions, uvs, indices });
    m.computeNormals();
    return m;
}

const clothMesh = makeClothGrid(20, 20, 1.4, 1.4, 1.55);
// Pin all 4 corners so the cloth acts as a taut hammock catching/pushing the dynamic sphere
const pinned = [0, 19, 19 * 20, 19 * 20 + 19];
const xpbd = await SoftXpbd.create(clothMesh, {
    pinned,
    totalMass: 3.2,
    groundY: 0.0,
    complianceStretch: 1e-5,
    complianceBend: 0.005,
    substeps: 8,
});
const colStats = xpbd.verifyColoring();
console.log('Gate 3 coloring:', JSON.stringify(colStats));
check(colStats.conflicts === 0, `0 coloring conflicts, got ${colStats.conflicts}`);
check(colStats.stretchColors <= 12, `stretchColors=${colStats.stretchColors} <= 12`);

// Two-way box3d coupling: zero-gravity free sphere positioned directly in cloth drape path
// vs identical uncoupled control sphere.
const dynWorld = bro.dynamics.createWorld({ gravity: [0, 0, 0] });
const coupledSphere = dynWorld.addSphere({ position: [0, 1.28, 0], radius: 0.24, mass: 2.0 });
const controlSphere = dynWorld.addSphere({ position: [4, 1.28, 0], radius: 0.24, mass: 2.0 });
xpbd.attachSphereBody(dynWorld, coupledSphere, 0.24, { twoWay: true, impulseGain: 1.0 });

let totalRxImpulse = 0;
for (let f = 0; f < 45; f++) {
    const r = xpbd.step(1 / 60);
    totalRxImpulse += r.totalReactionImpulse;
    dynWorld.step(1 / 60);
}
const coupledVel = dynWorld.velocity(coupledSphere);
const controlVel = dynWorld.velocity(controlSphere);
const coupledPose = dynWorld.pose(coupledSphere);
const controlPose = dynWorld.pose(controlSphere);
const dvY = Math.abs(coupledVel[1] - controlVel[1]);
const stretchRatio = xpbd.maxStretchRatio();
let clothNans = 0;
for (let i = 0; i < clothMesh.positions.length; i++) if (!Number.isFinite(clothMesh.positions[i])) clothNans++;
console.log('Gate 3 XPBD coupling:', JSON.stringify({
    stretchRatio: Number(stretchRatio.toFixed(4)),
    clothNans,
    totalRxImpulse: Number(totalRxImpulse.toFixed(4)),
    coupledVy: Number(coupledVel[1].toFixed(4)),
    coupledY: Number(coupledPose[1].toFixed(4)),
    controlY: Number(controlPose[1].toFixed(4)),
}));
check(clothNans === 0, `cloth has 0 NaNs`);
check(stretchRatio < 1.08, `cloth max stretch ratio ${stretchRatio.toFixed(4)} < 1.08`);
check(dvY > 0.05 && coupledPose[1] < controlPose[1] - 0.01, `two-way reaction pushed dynamic sphere downward: dvY=${dvY.toFixed(4)}`);

// Differentiable drape compliance calibration
const drapeFit = await fitSoftMaterial(0.16, { steps: 80, initStretch: 0.02, initBend: 0.08 });
console.log('Gate 3 drape fit:', JSON.stringify({
    initialLoss: Number(drapeFit.initialLoss.toFixed(6)),
    loss: Number(drapeFit.loss.toFixed(6)),
    knobs: drapeFit.knobs,
}));
check(drapeFit.loss < drapeFit.initialLoss * 0.35, `drape compliance fit converged: ${drapeFit.loss} vs ${drapeFit.initialLoss}`);

dynWorld.destroy();

// ============================================================================
// GATE 4: 2.5D Shallow-Water & Viscoplastic Mud Tracks + Two-Way box3d Buoyancy
// ============================================================================
console.log('--- Gate 4: 2.5D SWE + viscoplastic mud tracks + box3d buoyancy ---');

const swe = await SweGround.create({
    nx: 48,
    nz: 48,
    minX: -4.0,
    maxX: 4.0,
    minZ: -4.0,
    maxZ: 4.0,
    // Water basin on x < 0.8 (depressed floor -0.35), wet mud bank on x >= 0.8 (floor 0.0)
    bedHeight: (x, z) => {
        const t = Math.max(0, Math.min(1, (x - 0.1) / 1.0));
        const smooth = t * t * (3 - 2 * t);
        return -0.40 * (1 - smooth);
    },
    waterDepth: (x, z, b) => {
        // Water surface at eta = -0.02 + small Gaussian ripple centered at (-1.5, 0)
        const ripple = 0.08 * Math.exp(-((x + 1.5) ** 2 + z ** 2) / 0.45);
        return Math.max(0, (-0.02 + ripple) - b);
    },
});

const diag0 = swe.diagnostics();
for (let f = 0; f < 40; f++) swe.step(1 / 60);
const diagWave = swe.diagnostics();
const volRelErr = Math.abs(diagWave.waterVolume - diag0.waterVolume) / Math.max(1e-6, diag0.waterVolume);
console.log('Gate 4 SWE conservation:', JSON.stringify({
    vol0: Number(diag0.waterVolume.toFixed(5)),
    volEnd: Number(diagWave.waterVolume.toFixed(5)),
    volRelErr: Number(volRelErr.toFixed(6)),
    minH: Number(diagWave.minH.toFixed(6)),
}));
check(volRelErr < 0.001, `water volume conserved within 0.1%: relErr=${volRelErr}`);
check(diagWave.minH >= -1e-6, `positivity preserved: minH=${diagWave.minH}`);

// Stamp GaitController stance footsteps along the wet mud bank (x ~ 2.0)
const mudWalker = new GaitController({
    skeleton: skel,
    limbs,
    fittedGait: gaitRes,
    bodySpec: { ...QUAD_BODY, mass: 65.0, footRadius: 0.14 },
    startPos: [2.0, 0.0, -1.6],
});
for (let f = 0; f < 60; f++) {
    const st = mudWalker.step(1 / 60, { vz: 0.9, vx: 0, yawRate: 0 }, { heightAt: (x, z) => swe.bedHeightAt(x, z) });
    swe.step(1 / 60, { contacts: st.contacts });
}
const diagMud = swe.diagnostics();
console.log('Gate 4 mud tracks:', JSON.stringify({
    minDeltaBed: Number(diagMud.minDeltaBed.toFixed(5)),
    maxDeltaBed: Number(diagMud.maxDeltaBed.toFixed(5)),
}));
check(diagMud.minDeltaBed < -0.015, `persistent negative mud rut ${diagMud.minDeltaBed.toFixed(4)} < -0.015 m`);
check(diagMud.maxDeltaBed > 0.004, `displaced positive mud berm ${diagMud.maxDeltaBed.toFixed(4)} > +0.004 m`);

// Two-way box3d hydrostatic buoyancy: drop wooden crate (mass 32 kg, vol = 0.6*0.4*0.6 = 0.144 m^3 -> density 222 kg/m^3)
const floatWorld = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
floatWorld.addBox({ position: [0, -1.40, 0], half: [10, 1.0, 10], mass: 0 }); // basin floor at y = -0.40
const crate = floatWorld.addBox({ position: [-1.5, 0.45, 0], half: [0.30, 0.20, 0.30], mass: 32.0, linearDamping: 0.25 });
swe.attachBody(floatWorld, crate, { halfExtents: [0.30, 0.20, 0.30], mass: 32.0, stampMud: false });

for (let f = 0; f < 140; f++) {
    swe.step(1 / 60);
    floatWorld.step(1 / 60);
}
const cratePose = floatWorld.pose(crate);
const crateVel = floatWorld.velocity(crate);
swe.syncHost();
const waterEta = swe.waterSurfaceAt(cratePose[0], cratePose[2]);
console.log('Gate 4 buoyancy:', JSON.stringify({
    crateY: Number(cratePose[1].toFixed(4)),
    crateVy: Number(crateVel[1].toFixed(4)),
    waterEta: Number(waterEta.toFixed(4)),
}));
check(cratePose[1] > -0.15 && cratePose[1] < waterEta + 0.28, `crate floats near surface eta=${waterEta.toFixed(3)}, got y=${cratePose[1].toFixed(3)}`);
check(Math.abs(crateVel[1]) < 0.20, `crate settled near equilibrium |vy|=${Math.abs(crateVel[1]).toFixed(4)} < 0.20`);

// ============================================================================
// GATE 5: Cross-Pillar Live 4D World Audit (Pillars 1 + 2 + 3)
// ============================================================================
console.log('--- Gate 5: Cross-pillar live 4D audit (RT + Fitted 3D + bro.eye.world) ---');

const canvas = document.createElement('canvas');
canvas.setAttribute('width', '640');
canvas.setAttribute('height', '360');
document.body.appendChild(canvas);
flush();

const scene = canvas.getContext('scene');
check(!!scene, 'Vulkan 3D scene context available');

scene.setAmbient(0.28, 0.30, 0.34);
scene.setCamera({
    fov: 50,
    near: 0.1,
    far: 80,
    position: [3.6, 2.2, 4.4],
    target: [0.2, 0.55, 0.0],
    up: [0, 1, 0],
});
scene.createLight({
    type: 'directional',
    direction: [-0.45, -0.82, -0.35],
    color: [1.0, 0.96, 0.90],
    intensity: 2.6,
});
scene.createLight({
    type: 'point',
    position: [1.8, 1.8, 1.4],
    color: [1.0, 0.85, 0.65],
    intensity: 6.0,
    range: 10.0,
});

// SweGround mud terrain & water surface meshes (zero-copy GPU PackedVertex streaming)
const terrainNode = scene.createMesh({
    name: 'MudTerrain',
    mesh: swe.buildTerrainMesh(),
    color: [0.85, 0.85, 0.85, 1.0],
    roughness: 0.84,
    vertexColorTint: true,
});
const waterNode = scene.createMesh({
    name: 'ShallowWater',
    mesh: swe.buildWaterMesh(),
    color: [0.95, 0.98, 1.0, 1.0],
    roughness: 0.09,
    metallic: 0.12,
    vertexColorTint: true,
});
swe.bindMeshNodes({ terrainNode, waterNode });

// Floating box3d crate
const crateNode = scene.createMesh({
    name: 'FloatingCrate',
    mesh: Mesh.box(0.30, 0.20, 0.30),
    color: [0.64, 0.46, 0.28, 1.0],
    roughness: 0.68,
});
crateNode.setPosition(cratePose[0], cratePose[1], cratePose[2]);

// Fitted bone-heat-skinned quadruped driven live on GPU via SkinnedMeshNode + GPU BLAS
const liveWalker = new GaitController({
    skeleton: skel,
    limbs,
    fittedGait: gaitRes,
    bodySpec: QUAD_BODY,
    startPos: [1.3, 0.0, -0.6],
});
const creatureNode = scene.createSkinnedMesh({
    name: 'FittedQuadruped',
    mesh: formRes.mesh,
    skin: formRes.skin,
    skeleton: skel,
    color: [0.58, 0.42, 0.30, 1.0],
    roughness: 0.65,
});

// GPU XPBD hanging banner cloth (zero-copy GPU PackedVertex streaming)
const bannerMesh = makeClothGrid(16, 12, 1.2, 0.9, 1.85, -0.2, -1.4);
const bannerPins = [];
for (let ix = 0; ix < 16; ix++) bannerPins.push(ix);
const bannerSim = await SoftXpbd.create(bannerMesh, {
    pinned: bannerPins,
    totalMass: 1.5,
    groundY: 0.0,
    complianceStretch: drapeFit.knobs.COMPLIANCE_STRETCH,
    complianceBend: drapeFit.knobs.COMPLIANCE_BEND,
    substeps: 6,
});
for (let i = 0; i < 20; i++) bannerSim.step(1 / 60);
const bannerNode = scene.createMesh({
    name: 'XpbdBanner',
    mesh: bannerMesh,
    color: [0.76, 0.28, 0.22, 1.0],
    roughness: 0.72,
});
bannerSim.bindMeshNode(bannerNode);

// Pillar 3 audio: spatial footfall synth clip triggered on GaitController touchdowns
const audioCtx = new AudioContext();
const sr = audioCtx.sampleRate;
const footBuf = audioCtx.createBuffer(1, Math.floor(sr * 0.12), sr);
const fch = footBuf.getChannelData(0);
for (let i = 0; i < fch.length; i++) {
    const t = i / sr;
    fch[i] = Math.exp(-t * 38) * Math.sin(2 * Math.PI * 130 * t) * 0.45;
}
const footClipId = audioCtx.createClip(footBuf);
audioCtx.setSpatialPanningModel('hrtf');
audioCtx.setListenerPosition(3.6, 2.2, 4.4);
audioCtx.setListenerOrientation(-0.62, -0.34, -0.71, 0, 1, 0);
bro.audio.bindScene(scene);

// Warm up one step so GPU skinning matrices and zero-copy vertex buffers are initialized
{
    const st0 = liveWalker.step(1 / 60, { vz: 0.65, vx: 0, yawRate: 0 }, { heightAt: (x, z) => swe.bedHeightAt(x, z) });
    creatureNode.setSkinningMatrices(st0.skinningMatrices);
    swe.step(1 / 60, { contacts: st0.contacts });
    bannerSim.step(1 / 60);
    flush();
}

let liveTouchdowns = 0;
let maxBannerReadback = 0;
let maxSweVertexReadback = 0;
const audit = bro.eye.world(scene, {
    frames: 8,
    audio: true,
    step() {
        const st = liveWalker.step(1 / 30, { vz: 0.65, vx: 0, yawRate: 0 }, { heightAt: (x, z) => swe.bedHeightAt(x, z) });
        creatureNode.setSkinningMatrices(st.skinningMatrices);

        swe.step(1 / 30, { contacts: st.contacts });
        maxSweVertexReadback = Math.max(maxSweVertexReadback, swe.vertexReadbackBytesLastStep);
        floatWorld.step(1 / 30);
        const cp = floatWorld.pose(crate);
        crateNode.setPosition(cp[0], cp[1], cp[2]);

        bannerSim.step(1 / 30);
        maxBannerReadback = Math.max(maxBannerReadback, bannerSim.gpuReadbackBytesLastStep);

        for (const td of st.touchdowns) {
            liveTouchdowns++;
            const pb = audioCtx.playClip(footClipId, 0.55, false);
            audioCtx.setPlaybackSpatialEnabled(pb, true);
            audioCtx.setPlaybackSpatialPosition(pb, td.pos[0], td.pos[1], td.pos[2]);
        }
    },
});

console.log('Gate 5 bro.eye.world 4D audit:', JSON.stringify({
    ok: audit.ok,
    score: audit.score,
    issues: audit.issues.map((i) => ({ kind: i.kind, severity: i.severity })),
    temporal: audit.temporal,
    audiovisual: audit.audiovisual,
    liveTouchdowns,
    maxBannerReadback,
    maxSweVertexReadback,
}));

check(maxBannerReadback === 0, `zero-copy XPBD banner readback=${maxBannerReadback} bytes === 0`);
check(maxSweVertexReadback === 0, `zero-copy SWE vertex readback=${maxSweVertexReadback} bytes === 0`);
check(audit.ok === true, `bro.eye.world 4D audit ok=${audit.ok}, issues=${JSON.stringify(audit.issues)}`);
check(audit.score >= 85, `bro.eye.world score=${audit.score} >= 85`);
check(!audit.temporal || audit.temporal.tileFlickerMax < 0.45, `low tile flicker: ${audit.temporal?.tileFlickerMax}`);

// Clean teardown
bro.audio.unbindScene();
bannerSim.destroy();
xpbd.destroy();
swe.destroy();
floatWorld.destroy();
document.body.removeChild(canvas);
flush();

console.log('PASS: test_fitted_3d_world (all 5 gates)');
