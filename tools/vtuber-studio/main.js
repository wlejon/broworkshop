// bro VTuber Studio — Native Vulkan 3D VRM 1.0 + GPU Face/52-Blendshape Tracking
// + MToon 1.0 / OIT Hair / Inverted-Hull Outlines + SpringBone + Box3D Props
// + PipeWire Alpha Broadcast + Pre-Stream QA (`bro.eye` / `bro.ear`).

import { VrmAvatar } from './vrm/loader.js';
import { TrackingPipeline } from './tracking/pipeline.js';
import { StudioProps, BroadcastController } from './studio/props_and_qa.js';

const DATA_ROOT = '/home/j/projects/brovisionml-data/vtuber-open-data';
const DEFAULT_VRM = DATA_ROOT + '/models/Seed-san.vrm';

const RIM_PRESETS = {
    cyber:   [0.25, 0.85, 1.0,  0.55, 0.55],
    sunset:  [1.0,  0.52, 0.28, 0.55, 0.55],
    emerald: [0.25, 0.95, 0.55, 0.50, 0.50],
    neutral: [0.95, 0.96, 1.0,  0.28, 0.0],
};

const HUD_SHAPES = ['jawOpen', 'mouthSmileLeft', 'eyeBlinkLeft', 'eyeBlinkRight', 'browInnerUp', 'mouthPucker'];

const stageCanvas = document.getElementById('stage');
const stageWrap = document.getElementById('stageWrap');
const pipCanvas = document.getElementById('pip');
const pipCtx = pipCanvas.getContext('2d');
const qaLog = document.getElementById('qaLog');
const bsBarsEl = document.getElementById('bsBars');

function resizeStage() {
    const r = stageWrap.getBoundingClientRect();
    const w = Math.max(320, Math.floor(r.width));
    const h = Math.max(320, Math.floor(r.height));
    if (stageCanvas.width !== w || stageCanvas.height !== h) {
        stageCanvas.width = w;
        stageCanvas.height = h;
    }
}
resizeStage();

const scene = stageCanvas.getContext('scene');
scene.setToneMap({ mode: 'linear' });
scene.setExposure({ mode: 'fixed' });
scene.setAmbient({ color: [0.48, 0.48, 0.54], intensity: 1.0 });
scene.createLight({
    type: 'directional',
    direction: [-0.38, -0.52, -0.76],
    color: [1.0, 0.98, 0.95],
    intensity: 1.05,
    castShadow: false,
});

// Framing: head-and-shoulders VTuber broadcast shot (drag stage to orbit, wheel to zoom)
const orbit = { yaw: 0.0, pitch: 0.055, dist: 1.08, targetY: 1.32 };
const camera = {
    position: [0.0, 1.38, 1.08],
    target:   [0.0, 1.32, 0.0],
    fov: 32,
};
function updateOrbitCamera() {
    const cy = Math.cos(orbit.pitch);
    camera.position = [
        Math.sin(orbit.yaw) * cy * orbit.dist,
        orbit.targetY + Math.sin(orbit.pitch) * orbit.dist,
        Math.cos(orbit.yaw) * cy * orbit.dist,
    ];
    camera.target = [0.0, orbit.targetY, 0.0];
    scene.setCamera(camera);
}
updateOrbitCamera();

let dragging = false, dragX = 0, dragY = 0;
stageCanvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) { dragging = true; dragX = e.clientX; dragY = e.clientY; }
});
window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    orbit.yaw = Math.max(-1.4, Math.min(1.4, orbit.yaw - (e.clientX - dragX) * 0.006));
    orbit.pitch = Math.max(-0.45, Math.min(0.65, orbit.pitch + (e.clientY - dragY) * 0.005));
    dragX = e.clientX; dragY = e.clientY;
    updateOrbitCamera();
});
window.addEventListener('mouseup', () => { dragging = false; });
stageCanvas.addEventListener('wheel', (e) => {
    orbit.dist = Math.max(0.45, Math.min(2.6, orbit.dist + Math.sign(e.deltaY) * 0.08));
    updateOrbitCamera();
}, { passive: true });

const avatar = new VrmAvatar(scene, DEFAULT_VRM, { outlines: true, mtoon: true });
const tracker = new TrackingPipeline({ dataRoot: DATA_ROOT, mode: 'dataset-gpu', device: 'vulkan' });
const props = new StudioProps(scene);
const broadcast = new BroadcastController();

document.getElementById('backendPill').textContent =
    `${tracker.trackerDevice} · VRM ${avatar.isVrm1 ? '1.0' : '0.x'} · ${bro.broadcast?.backend || 'virtual'}`;
document.getElementById('mSprings').textContent = `Springs: ${avatar.springBones.joints.length}`;
document.getElementById('avatarBadge').textContent =
    `${avatar.meta.name || 'Seed-san'} (VRM ${avatar.isVrm1 ? '1.0' : '0.x'})`;

// Build live blendshape HUD bars
const barFills = {};
for (const name of HUD_SHAPES) {
    const row = document.createElement('div');
    row.className = 'bs-row';
    const lbl = document.createElement('span');
    lbl.textContent = name.replace('mouth', 'm.').replace('eye', 'e.');
    const bar = document.createElement('div');
    bar.className = 'bs-bar';
    const fill = document.createElement('div');
    fill.className = 'bs-fill';
    fill.style.width = '0%';
    bar.appendChild(fill);
    row.appendChild(lbl);
    row.appendChild(bar);
    bsBarsEl.appendChild(row);
    barFills[name] = fill;
}

const manualExpr = { happy: 0, surprised: 0, angry: 0, sad: 0, blink: 0 };

// UI bindings
document.getElementById('trackMode').addEventListener('change', (e) => {
    tracker.setMode(e.target.value);
    qaLog.textContent = `Tracking source -> ${e.target.value} (${tracker.trackerDevice})`;
});

document.querySelectorAll('[data-expr]').forEach((btn) => {
    btn.addEventListener('click', () => {
        const key = btn.dataset.expr;
        for (const k of Object.keys(manualExpr)) manualExpr[k] = 0;
        if (key !== 'neutral') manualExpr[key] = 1.0;
        document.querySelectorAll('[data-expr]').forEach((b) => b.classList.remove('active'));
        if (key !== 'neutral') btn.classList.add('active');
    });
});

document.getElementById('btnBonk').addEventListener('click', () => {
    props.throwProp(avatar.getHeadWorldPosition(), Math.random() > 0.5 ? 'star' : 'cube');
});

document.getElementById('backdropMode').addEventListener('change', (e) => {
    const v = e.target.value;
    stageWrap.classList.remove('chroma', 'transparent');
    if (v === 'chroma') stageWrap.classList.add('chroma');
    else if (v === 'transparent') stageWrap.classList.add('transparent');
});

document.getElementById('rimPreset').addEventListener('change', (e) => {
    const p = RIM_PRESETS[e.target.value] || RIM_PRESETS.cyber;
    avatar.setAdaptiveRimTint(p[0], p[1], p[2], p[3], p[4]);
});

document.getElementById('outlineSlider').addEventListener('input', (e) => {
    avatar.setOutlineWidth(Number(e.target.value));
});

const btnBroadcast = document.getElementById('btnBroadcast');
btnBroadcast.addEventListener('click', () => {
    if (broadcast.enabled) {
        broadcast.stop();
        btnBroadcast.textContent = 'Start PipeWire Out';
        btnBroadcast.classList.remove('active');
        qaLog.textContent = 'Broadcast stopped.';
    } else {
        const st = broadcast.start('bro-vtuber-studio', stageCanvas.width, stageCanvas.height, 30);
        btnBroadcast.textContent = 'Stop PipeWire Out';
        btnBroadcast.classList.add('active');
        qaLog.textContent = `Broadcast active: ${st?.backend} (${st?.width}x${st?.height})`;
    }
});

function runPreStreamQa() {
    const lines = [];
    lines.push(`Avatar: ${avatar.meta.name || 'VRM'} (${avatar.renderables.length} prims, ${avatar.morphedPrims.length} GPU morph meshes)`);
    lines.push(`Springs: ${avatar.springBones.joints.length} joints, ${avatar.springBones.colliders.length} colliders`);
    lines.push(`Tracker: ${tracker.trackerDevice} · last ${tracker.state.latencyMs.toFixed(1)} ms`);
    if (tracker.state.gtBsMae !== null) {
        lines.push(`Open-Data Parity: bsMAE=${tracker.state.gtBsMae.toFixed(4)} lmkMAE=${tracker.state.gtLmkMae.toFixed(4)}`);
    }
    lines.push(`Broadcast: ${bro.broadcast?.backend || 'none'} (native=${bro.broadcast?.nativeAvailable})`);
    lines.push(`Camera: ${bro.camera?.devices().length ?? 0} hw cams · Mic: ${bro.mic?.backend?.() || 'none'}`);
    if (bro.eye?.available) {
        lines.push(`bro.eye QA: ready (transparent backdrop + OIT hair)`);
    }
    const report = lines.join('\n');
    qaLog.textContent = report;
    return report;
}
document.getElementById('btnQa').addEventListener('click', runPreStreamQa);

function drawPipLandmarks(lm) {
    pipCtx.fillStyle = '#090b10';
    pipCtx.fillRect(0, 0, pipCanvas.width, pipCanvas.height);
    if (!lm || lm.length < 478 * 3) return;
    const W = pipCanvas.width, H = pipCanvas.height;
    pipCtx.fillStyle = '#38bdf8';
    for (let i = 0; i < 468; i++) {
        const x = lm[i * 3] * W;
        const y = lm[i * 3 + 1] * H;
        pipCtx.fillRect(x - 1, y - 1, 2, 2);
    }
    // Highlight irises in bright magenta
    pipCtx.fillStyle = '#f472b6';
    for (let i = 468; i < 478; i++) {
        const x = lm[i * 3] * W;
        const y = lm[i * 3 + 1] * H;
        pipCtx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
}

// Programmatic control & verification API (accessible to bro-ctl and headless tests)
let manualFrameHold = false;
window.__vtuber = {
    avatar,
    tracker,
    props,
    broadcast,
    scene,
    camera,
    setExpression(name, val = 1.0) {
        for (const k of Object.keys(manualExpr)) manualExpr[k] = 0;
        if (name && name !== 'neutral') manualExpr[name] = val;
    },
    setRimPreset(preset) {
        const p = RIM_PRESETS[preset] || RIM_PRESETS.cyber;
        avatar.setAdaptiveRimTint(p[0], p[1], p[2], p[3], p[4]);
    },
    stepDatasetFrame(fid) {
        manualFrameHold = true;
        const out = tracker.stepDatasetGpuFrame(fid);
        if (out && out.res.detected) {
            const r = out.res;
            tracker._applySmoothed(
                1 / 30,
                -r.headPose.pitch * 0.8,
                -r.headPose.yaw * 0.85,
                r.headPose.roll * 0.7,
                0.5 * (r.eyeGaze.left[0] + r.eyeGaze.right[0]),
                -0.5 * (r.eyeGaze.left[1] + r.eyeGaze.right[1]),
                r.blendshapeMap,
                r.landmarks,
                r.latencyMs,
                out.bsMae,
                out.lmkMae,
                fid,
            );
            avatar.update(1 / 30, tracker.state, manualExpr);
            drawPipLandmarks(r.landmarks);
        }
        return out;
    },
    throwProp(kind = 'star') {
        props.throwProp(avatar.getHeadWorldPosition(), kind);
    },
    runQa: runPreStreamQa,
};

let lastTs = performance.now();
let fpsSmooth = 60;

function tick(now) {
    resizeStage();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001));
    lastTs = now;
    fpsSmooth = fpsSmooth * 0.92 + (1 / dt) * 0.08;

    const tr = manualFrameHold ? tracker.state : tracker.step(dt);
    const recoil = props.step(dt, avatar.getHeadWorldPosition());
    avatar.update(dt, tr, {
        ...manualExpr,
        recoilPitch: recoil.pitch,
        recoilYaw: recoil.yaw,
    });

    if (tr.landmarks) drawPipLandmarks(tr.landmarks);
    if (broadcast.enabled) broadcast.pushScene(scene);

    document.getElementById('mFps').textContent = `${fpsSmooth.toFixed(0)} FPS`;
    document.getElementById('mTrack').textContent = `Track: ${tr.latencyMs.toFixed(1)} ms`;
    document.getElementById('mAcc').textContent =
        tr.gtBsMae !== null ? `GT MAE: ${tr.gtBsMae.toFixed(4)}` : `Bonks: ${props.bonkCount}`;

    for (const name of HUD_SHAPES) {
        const v = Math.max(0, Math.min(1, tr.blendshapeMap?.[name] || 0));
        barFills[name].style.width = `${(v * 100).toFixed(0)}%`;
    }

    requestAnimationFrame(tick);
}

// Optional bro.remote hosting (`--remote` or `BRO_REMOTE_HOST=1`)
const appArgv = (typeof bro !== 'undefined' && bro.app && Array.isArray(bro.app.argv)) ? bro.app.argv : [];
const wantRemote = appArgv.includes('--remote') ||
    (typeof process !== 'undefined' && process.env && process.env.BRO_REMOTE_HOST === '1');
if (wantRemote && bro.remote?.available) {
    const sockIdx = appArgv.indexOf('--remote-socket');
    const socket = (sockIdx >= 0 && appArgv[sockIdx + 1]) ||
        (typeof process !== 'undefined' && process.env?.BRO_REMOTE_SOCKET) || 'default';
    try {
        const st = bro.remote.host({
            socket,
            name: 'bro VTuber Studio',
            codecs: ['hevc', 'h264', 'av1', 'raw'],
            fps: 60,
            audio: true,
        });
        console.log(`[vtuber-studio] bro.remote hosting on ${st.socketPath}`);
        bro.remote.on('attach', (e) => console.log(`[vtuber-studio] remote viewer attached (${e.clients})`));
        bro.remote.on('detach', (e) => console.log(`[vtuber-studio] remote viewer detached (${e.clients})`));
    } catch (err) {
        console.error('[vtuber-studio] bro.remote.host failed:', err.message);
    }
}

// Kick initial frame immediately
avatar.setAdaptiveRimTint(...RIM_PRESETS.cyber);
requestAnimationFrame(tick);
