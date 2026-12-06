import { allocateRings, sectorScore, stepPhaseMdeg } from './logic.js';

const FLUX_W = 128;
const FLUX_H = 80;
const FLUX_PIXELS = FLUX_W * FLUX_H;
const COLLECTOR_COUNT = 12;

// 1. Off-heap columnar telemetry store (bro.table)
const telemetry = bro.table.create({
    id: 'i32',
    ring: 'i32',
    flux: 'f32',
    heat: 'f32',
    outputMw: 'f32',
});

for (let i = 0; i < COLLECTOR_COUNT; i++) {
    telemetry.insert({
        id: i + 1,
        ring: (i % 3) + 1,
        flux: 0.72 + (i % 4) * 0.06,
        heat: 0.20 + (i % 3) * 0.08,
        outputMw: 12.0 + i * 1.5,
    });
}

// 2. GPU compute field (bro.kernel) + formal kernel.prove() + zero-copy bro.tensor bridge
const fluxModule = bro.kernel.compile(`
    @kernel @grid(2)
    fn k_flux_rgba32f(g: grid<2>, out: write_store<vec4<f32>, 2>, phase: f32, gain: f32) {
        let fx = (g.x() as f32) * 0.0625;
        let fy = (g.y() as f32) * 0.0625;
        let wave = sin(fx + phase) * cos(fy - phase * 0.5) * 0.5 + 0.5;
        let core = clamp(wave * gain, 0.0, 1.0);
        let r = clamp(0.12 + core * 0.85, 0.0, 1.0);
        let gr = clamp(0.24 + core * 0.62, 0.0, 1.0);
        let b = clamp(0.45 + (1.0 - core) * 0.45, 0.0, 1.0);
        out[g.x(), g.y()] = vec4<f32>(r, gr, b, 1.0);
    }
`);
const fluxKernel = fluxModule.kernel('k_flux_rgba32f');
const kernelProof = fluxKernel.prove({ floats: [-100, 100] });

const fluxBuf = bro.kernel.createBuffer(FLUX_PIXELS * 16, {
    residency: bro.kernel.gpu ? 'shared' : 'host',
});
const fluxTensor = bro.kernel.toTensor(fluxBuf, [FLUX_PIXELS, 4], { dtype: 'f32', device: 'auto' });

const fluxCanvas = document.getElementById('flux-canvas');
fluxCanvas.width = FLUX_W;
fluxCanvas.height = FLUX_H;
const fluxKernelCtx = bro.kernel.gpu ? fluxCanvas.getContext('kernel') : null;
const flux2dCtx = fluxKernelCtx ? null : fluxCanvas.getContext('2d');

// 3. 3D PBR orbital scene (bro.scene) + rigid-body dynamics (bro.dynamics) + patrol AI (bro.ai.game)
const sceneCanvas = document.getElementById('scene-canvas');
const scene = sceneCanvas.getContext('scene');
const collectorNodes = [];
let droneNode = null;

if (scene) {
    scene.setCamera({ position: [0, 7.5, 13.5], target: [0, 0.5, 0], fov: 46 });
    scene.setAmbient(0.16, 0.22, 0.30);
    scene.createLight({ type: 'directional', direction: [-0.6, -1.0, -0.4], color: [1.0, 0.94, 0.84], intensity: 2.6 });
    scene.createLight({ type: 'point', position: [0, 3.5, 0], color: [0.35, 0.72, 1.0], intensity: 4.0, range: 16 });
    scene.createMesh({ mesh: 'sphere', color: [0.95, 0.68, 0.22], emissive: [0.95, 0.52, 0.12], position: [0, 0.6, 0], scale: [1.1, 1.1, 1.1] });

    for (let i = 0; i < COLLECTOR_COUNT; i++) {
        const ang = (i / COLLECTOR_COUNT) * Math.PI * 2;
        const rad = 3.2 + (i % 3) * 1.4;
        const node = scene.createMesh({
            mesh: 'box',
            color: [0.22, 0.55 + (i % 3) * 0.12, 0.88],
            position: [Math.cos(ang) * rad, 0.6, Math.sin(ang) * rad],
            scale: [0.65, 0.18, 1.1],
        });
        collectorNodes.push(node);
    }
    droneNode = scene.createMesh({
        mesh: 'sphere',
        color: [0.42, 0.96, 0.76],
        position: [-4, 1.4, -3],
        scale: [0.42, 0.42, 0.42],
    });
}

const dynWorld = bro.dynamics.createWorld({ gravity: [0, 0, 0] });
const dynBodies = [];
for (let i = 0; i < COLLECTOR_COUNT; i++) {
    const ang = (i / COLLECTOR_COUNT) * Math.PI * 2;
    const rad = 3.2 + (i % 3) * 1.4;
    dynBodies.push(dynWorld.addBox({
        position: [Math.cos(ang) * rad, 0.6, Math.sin(ang) * rad],
        half: [0.35, 0.15, 0.55],
        mass: 10,
    }));
}

const navGrid = bro.ai.game.createNavGrid({
    minX: -8, minZ: -8, maxX: 8, maxZ: 8,
    cellSize: 0.5,
    obstacles: [{ x: 0, z: 0, hw: 1.4, hd: 1.4 }],
    padding: 0.35,
});
const patrolBot = bro.ai.game.createAgent({ navGrid, speed: 4.5, radius: 0.35 });
const waypoints = [[5.5, 4.5], [-5.5, 4.5], [-5.5, -4.5], [5.5, -4.5]];
let waypointIdx = 0;
patrolBot.setTarget(waypoints[0][0], waypoints[0][1]);

// 4. Symbolic SMT solver + equivalence proof (bro.solve / bro.prove)
function runPowerSolve() {
    const sol = bro.solve((a, b, c) => a + b + c === 180 && a >= 40 && b >= 50 && c >= 40 && a - c === 10, {
        bounds: { a: [40, 100], b: [50, 100], c: [40, 100] },
    });
    const equiv = bro.prove(
        (x) => (x >= 0 ? ((x * 2) >> 1) : 0),
        { equivTo: (x) => (x >= 0 ? x : 0), min: 0, max: 1000, synthesizeTests: false },
    );
    return { sol, equiv };
}
let solveResult = runPowerSolve();

// 5. Procedural audio synthesis (SynthGraph) + bro.ear.measure()
const beaconSynth = new SynthGraph({
    layers: {
        tone: {
            nodes: {
                osc: { type: 'osc', wave: 'sine', freq: 528, gain: 'env' },
                env: { type: 'env', attack: 0.01, decay: 0.22, sustain: 0.0, release: 0.08 },
                lp: { type: 'filter', mode: 'lowpass', input: 'osc', cutoff: 2400, q: 0.7 },
            },
            output: 'lp',
        },
    },
});

function renderAudioTelemetry() {
    const buf = beaconSynth.render({ maxDuration: 0.32, seed: 42, sampleRate: 44100 });
    const metrics = bro.ear.measure(buf);
    return { buf, metrics };
}
let audioReport = renderAudioTelemetry();

// UI references
const mTick = document.getElementById('m-tick');
const mRows = document.getElementById('m-rows');
const mPower = document.getElementById('m-power');
const mDrone = document.getElementById('m-drone');
const pKernel = document.getElementById('p-kernel');
const pSolve = document.getElementById('p-solve');
const pEquiv = document.getElementById('p-equiv');
const pAudio = document.getElementById('p-audio');
const tableView = document.getElementById('table-view');
const statusLine = document.getElementById('status-line');

pKernel.textContent = kernelProof && kernelProof.proven ? 'PROVEN' : 'CHECKED';
pSolve.textContent = solveResult.sol ? `${solveResult.sol.a}/${solveResult.sol.b}/${solveResult.sol.c} MW` : 'UNSAT';
pEquiv.textContent = solveResult.equiv && solveResult.equiv.equivalent ? 'VERIFIED' : 'OPEN';
pAudio.textContent = audioReport.metrics ? `${audioReport.metrics.rmsDb.toFixed(1)} dB` : 'READY';

let tick = 0;
let phaseMdeg = 0;
let paused = false;
let lastCapture = null;

function renderTableSummary() {
    const stats = telemetry.stats();
    mRows.textContent = String(stats.rowCount);
    const rows = [];
    for (let ring = 1; ring <= 3; ring++) {
        const score = sectorScore(720 + ring * 45, 220 + ring * 30, ring + 2);
        rows.push(`<div class="table-row"><span>Ring ${ring} (4 panels)</span><strong>Score ${score}</strong></div>`);
    }
    const alloc = allocateRings(180, 10, 42, 33);
    rows.push(`<div class="table-row"><span>Deterministic Split</span><strong>${alloc.ringA} / ${alloc.ringB} / ${alloc.ringC} MW</strong></div>`);
    tableView.innerHTML = rows.join('');
    mPower.textContent = String(alloc.total);
}

function stepSim(dt) {
    tick++;
    phaseMdeg = stepPhaseMdeg(phaseMdeg, 2400);
    const phaseRad = (phaseMdeg / 1000) * (Math.PI / 180);

    // GPU compute field -> zero-copy bro.tensor -> 'kernel' canvas present(tensor)
    fluxKernel.dispatch([FLUX_W, FLUX_H], fluxBuf, phaseRad, 0.92);
    bro.kernel.copyToTensor(fluxBuf, fluxTensor);
    if (fluxKernelCtx) {
        fluxKernelCtx.present(fluxTensor);
    } else if (flux2dCtx) {
        const arr = fluxTensor.download();
        const img = flux2dCtx.createImageData(FLUX_W, FLUX_H);
        for (let i = 0; i < arr.length; i++) {
            img.data[i] = Math.max(0, Math.min(255, Math.round(arr[i] * 255)));
        }
        flux2dCtx.putImageData(img, 0, 0);
    }

    // Dynamics + SceneGraph orbital nodes + AI patrol agent
    dynWorld.step(dt);
    for (let i = 0; i < COLLECTOR_COUNT; i++) {
        const ang = phaseRad * 0.35 + (i / COLLECTOR_COUNT) * Math.PI * 2;
        const rad = 3.2 + (i % 3) * 1.4;
        const y = 0.6 + Math.sin(phaseRad + i) * 0.25;
        if (collectorNodes[i]) {
            collectorNodes[i].x = Math.cos(ang) * rad;
            collectorNodes[i].y = y;
            collectorNodes[i].z = Math.sin(ang) * rad;
            collectorNodes[i].ry = -ang;
        }
    }

    patrolBot.update(dt);
    const wp = waypoints[waypointIdx];
    if (Math.hypot(patrolBot.x - wp[0], patrolBot.z - wp[1]) < 0.7) {
        waypointIdx = (waypointIdx + 1) % waypoints.length;
        patrolBot.setTarget(waypoints[waypointIdx][0], waypoints[waypointIdx][1]);
    }
    if (droneNode) {
        droneNode.x = patrolBot.x;
        droneNode.y = 1.4;
        droneNode.z = patrolBot.z;
    }

    mTick.textContent = String(tick);
    mDrone.textContent = `${patrolBot.x.toFixed(1)}, ${patrolBot.z.toFixed(1)}`;
    if (tick === 1 || tick % 10 === 0) renderTableSummary();
}

function captureSceneTensor() {
    if (!scene) return null;
    lastCapture = scene.captureTensor({ dtype: 'u8', width: 128, height: 80 });
    statusLine.textContent = lastCapture
        ? `Captured ${lastCapture.width}x${lastCapture.height} GpuTensor (${lastCapture.dtype})`
        : 'Capture unavailable';
    return lastCapture;
}

document.getElementById('btn-solve').addEventListener('click', () => {
    solveResult = runPowerSolve();
    pSolve.textContent = solveResult.sol ? `${solveResult.sol.a}/${solveResult.sol.b}/${solveResult.sol.c} MW` : 'UNSAT';
    statusLine.textContent = 'SMT grid allocation re-verified';
});

document.getElementById('btn-pulse').addEventListener('click', () => {
    audioReport = renderAudioTelemetry();
    pAudio.textContent = audioReport.metrics ? `${audioReport.metrics.rmsDb.toFixed(1)} dB` : 'READY';
    statusLine.textContent = 'Beacon SynthGraph rendered & measured';
});

document.getElementById('btn-capture').addEventListener('click', () => {
    captureSceneTensor();
});

document.getElementById('btn-pause').addEventListener('click', (ev) => {
    paused = !paused;
    ev.currentTarget.textContent = paused ? 'Resume' : 'Pause';
    statusLine.textContent = paused ? 'Simulation paused' : 'Simulation running';
});

function loop() {
    if (!paused) stepSim(1 / 60);
    requestAnimationFrame(loop);
}

stepSim(1 / 60);
renderTableSummary();
statusLine.textContent = 'All 7 modalities active (offline, zero-weight)';
requestAnimationFrame(loop);

window.__helios = {
    step: stepSim,
    runPowerSolve,
    captureSceneTensor,
    renderAudioTelemetry,
    kernelProof,
    solveResult,
    audioReport,
    telemetry,
    fluxTensor,
    getTick: () => tick,
};
