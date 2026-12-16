// bro VTuber Studio — Native Vulkan 3D VRM 1.0 + GPU Face/52-Blendshape Tracking
// + Broadcast MToon 1.0 (Angel-Ring Hair / Skin SSS / Tinted Ink Outlines / Bloom / DOF / SSAO)
// + 5 Live 3D Studio Environments + Phoneme Lip-Sync + Box3D Props + PipeWire Alpha + bro.eye QA.

import { VrmAvatar } from './vrm/loader.js';
import { CrtAvatar } from './vrm/crt_avatar.js';
import { TrackingPipeline } from './tracking/pipeline.js';
import { StudioStage } from './studio/stage.js';
import { StudioAudio } from './studio/audio_fx.js';
import { StudioProps, BroadcastController, runStudioPreStreamQa } from './studio/props_and_qa.js';
import { weightPath } from '/lib/kit/weights.js';

const DATA_ROOT = weightPath('brovisionml-data/vtuber-open-data');
const DEFAULT_VRM = DATA_ROOT + '/models/Seed-san.vrm';
const CLIP_WAV = DATA_ROOT + '/clips/talking_head_01_16k.wav';

const HUD_SHAPES = ['jawOpen', 'mouthSmileLeft', 'eyeBlinkLeft', 'eyeBlinkRight', 'browInnerUp', 'mouthPucker'];
const MATRIX_SHAPES = [
    ['jawOpen', 'jawOpen'], ['mouthSmileLeft', 'smileL'], ['mouthSmileRight', 'smileR'],
    ['eyeBlinkLeft', 'blinkL'], ['eyeBlinkRight', 'blinkR'], ['browInnerUp', 'browUp'],
    ['browDownLeft', 'browDn'], ['mouthPucker', 'pucker'], ['mouthFunnel', 'funnel'],
    ['mouthFrownLeft', 'frown'], ['cheekPuff', 'cheek'], ['eyeWideLeft', 'eyeWide'],
    ['eyeLookInLeft', 'lookIn'], ['eyeLookOutLeft', 'lookOut'], ['mouthStretchLeft', 'stretch'],
    ['noseSneerLeft', 'sneer'],
];

const stageCanvas = document.getElementById('stage');
const stageWrap = document.getElementById('stageWrap');
const pipCanvas = document.getElementById('pip');
const pipCtx = pipCanvas.getContext('2d');
const gazeCanvas = document.getElementById('gazeRadar');
const gazeCtx = gazeCanvas.getContext('2d');
const waveCanvas = document.getElementById('waveCanvas');
const waveCtx = waveCanvas.getContext('2d');
const qaLog = document.getElementById('qaLog');
const qaCards = document.getElementById('qaCards');
const bsBarsEl = document.getElementById('bsBars');
const bsMatrixEl = document.getElementById('bsMatrix');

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
const vrmAvatar = new VrmAvatar(scene, DEFAULT_VRM, { outlines: true, mtoon: true });
const crtAvatar = new CrtAvatar(scene);
let avatarKey = 'crt';
let avatar = crtAvatar;
vrmAvatar.setVisible(false);
crtAvatar.setVisible(true);

const stage = new StudioStage(scene, stageWrap, avatar);
const tracker = new TrackingPipeline({ dataRoot: DATA_ROOT, mode: 'dataset-gpu', device: 'vulkan' });
const audio = new StudioAudio(CLIP_WAV);
const props = new StudioProps(scene, (headPos) => {
    stage.burstEmote('bonk', headPos);
    audio.playBonk();
    document.getElementById('bonkPill').textContent = `${props.bonkCount} Bonks`;
});
const broadcast = new BroadcastController();

function updateAvatarBadges() {
    document.getElementById('backendPill').textContent =
        `${tracker.trackerDevice} · ${avatar.isCrt ? 'CRT-84' : ('VRM ' + (avatar.isVrm1 ? '1.0' : '0.x'))}`;
    document.getElementById('trackerDevPill').textContent = tracker.trackerDevice;
    document.getElementById('springCountPill').textContent =
        avatar.isCrt ? 'Antenna Spring' : `${avatar.springBones.joints.length} Springs`;
    document.getElementById('avatarBadge').textContent =
        avatar.isCrt ? 'Retro CRT-84 (GPU Phosphor)' : `${avatar.meta.name || 'Seed-san'} (VRM ${avatar.isVrm1 ? '1.0' : '0.x'})`;
}

function selectAvatar(key) {
    avatarKey = (key === 'vrm') ? 'vrm' : 'crt';
    avatar = (avatarKey === 'vrm') ? vrmAvatar : crtAvatar;
    vrmAvatar.setVisible(avatarKey === 'vrm');
    crtAvatar.setVisible(avatarKey === 'crt');
    stage.setAvatar(avatar);
    document.querySelectorAll('[data-avatar]').forEach((b) =>
        b.classList.toggle('active', b.dataset.avatar === avatarKey));
    updateAvatarBadges();
}
document.querySelectorAll('[data-avatar]').forEach((btn) => {
    btn.addEventListener('click', () => selectAvatar(btn.dataset.avatar));
});
updateAvatarBadges();
// Default to 3/4 hero angle on boot so the Retro CRT's bevels, side grille & chrome antenna shine!
stage.setCameraPreset('hero34');
document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === 'hero34'));

// Build Stage HUD bars + Rig Matrix bars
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
const matrixFills = {};
for (const [key, label] of MATRIX_SHAPES) {
    const row = document.createElement('div');
    row.className = 'mat-row';
    const lbl = document.createElement('span');
    lbl.textContent = label;
    const bar = document.createElement('div');
    bar.className = 'mat-bar';
    const fill = document.createElement('div');
    fill.className = 'mat-fill';
    bar.appendChild(fill);
    row.appendChild(lbl);
    row.appendChild(bar);
    bsMatrixEl.appendChild(row);
    matrixFills[key] = fill;
}

const manualExpr = { happy: 0, surprised: 0, angry: 0, sad: 0, blink: 0 };
let showPipVideo = true;
let showPipMesh = true;
let pipImgData = pipCtx.createImageData(224, 224);

// ── Tab Switching ────────────────────────────────────────────────────────────
function selectTab(tabName) {
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tabName));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.dataset.panel === tabName));
}
document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => selectTab(btn.dataset.tab));
});

// ── Camera Presets & Stage Orbit ─────────────────────────────────────────────
function setCameraPreset(key) {
    stage.setCameraPreset(key);
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === key));
}
document.querySelectorAll('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => setCameraPreset(btn.dataset.cam));
});

let dragging = false, dragX = 0, dragY = 0;
stageCanvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) { dragging = true; dragX = e.clientX; dragY = e.clientY; }
});
window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    stage.orbitBy(e.clientX - dragX, e.clientY - dragY);
    dragX = e.clientX; dragY = e.clientY;
});
window.addEventListener('mouseup', () => { dragging = false; });
stageCanvas.addEventListener('wheel', (e) => {
    stage.zoomBy(Math.sign(e.deltaY));
}, { passive: true });
stageCanvas.addEventListener('dblclick', () => setCameraPreset('bust'));

// ── Expressions, Hotkeys & Props ─────────────────────────────────────────────
function triggerExpression(key, playFx = true) {
    for (const k of Object.keys(manualExpr)) manualExpr[k] = 0;
    if (key && key !== 'neutral') {
        manualExpr[key] = 1.0;
        if (playFx) {
            stage.burstEmote(key, avatar.getHeadWorldPosition());
            audio.playEmote(key);
        }
    }
    document.querySelectorAll('[data-expr]').forEach((b) => {
        b.classList.toggle('active', key !== 'neutral' && b.dataset.expr === key);
    });
}
document.querySelectorAll('[data-expr]').forEach((btn) => {
    btn.addEventListener('click', () => triggerExpression(btn.dataset.expr, true));
});

function throwRandomOrKind(kind = 'star') {
    props.throwProp(avatar.getHeadWorldPosition(), kind);
}
document.querySelectorAll('[data-prop]').forEach((btn) => {
    btn.addEventListener('click', () => throwRandomOrKind(btn.dataset.prop));
});
document.getElementById('btnDockBonk').addEventListener('click', () => {
    const kinds = ['star', 'cube', 'ball'];
    throwRandomOrKind(kinds[props.bonkCount % kinds.length]);
});
document.getElementById('btnClearProps').addEventListener('click', () => props.clearProps());
document.querySelectorAll('[data-burst]').forEach((btn) => {
    btn.addEventListener('click', () => {
        stage.burstEmote(btn.dataset.burst, avatar.getHeadWorldPosition());
        audio.playEmote(btn.dataset.burst);
    });
});
document.getElementById('btnResetCam').addEventListener('click', () => setCameraPreset('bust'));

window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (e.key === '1') triggerExpression('happy', true);
    else if (e.key === '2') triggerExpression('surprised', true);
    else if (e.key === '3') triggerExpression('angry', true);
    else if (e.key === '4') triggerExpression('sad', true);
    else if (e.key === '5') triggerExpression('blink', false);
    else if (e.key === '6' || e.key === 'r' || e.key === 'R') triggerExpression('neutral', false);
    else if (e.code === 'Space') { e.preventDefault(); throwRandomOrKind('star'); }
    else if (e.key === 'h' || e.key === 'H') {
        const hud = document.getElementById('hudOverlay');
        hud.classList.toggle('hidden');
        document.getElementById('togHud').classList.toggle('active', !hud.classList.contains('hidden'));
    }
});

// ── Tracking, Timeline & Audio Controls ──────────────────────────────────────
document.getElementById('trackMode').addEventListener('change', (e) => {
    tracker.setMode(e.target.value);
});
document.getElementById('btnPipVideo').addEventListener('click', (e) => {
    showPipVideo = !showPipVideo;
    e.currentTarget.classList.toggle('active', showPipVideo);
});
document.getElementById('btnPipMesh').addEventListener('click', (e) => {
    showPipMesh = !showPipMesh;
    e.currentTarget.classList.toggle('active', showPipMesh);
});
document.getElementById('btnCalibrate').addEventListener('click', () => tracker.calibrateNeutral());
document.getElementById('btnResetCal').addEventListener('click', () => tracker.clearCalibration());
document.getElementById('smoothSlider').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    tracker.setSmoothing(v);
    document.getElementById('valSmooth').textContent = `${Math.round(v * 100)}%`;
});

// ── Real-Time Micro-Eye Gaze Controls & Interactive Gaze Radar ───────────────
let pointerGazeFollow = false;
document.querySelectorAll('[data-eyemode]').forEach((btn) => {
    btn.addEventListener('click', () => {
        const m = btn.dataset.eyemode;
        tracker.setEyeMode(m);
        document.querySelectorAll('[data-eyemode]').forEach((b) =>
            b.classList.toggle('active', b.dataset.eyemode === m));
        const pill = document.getElementById('eyeModePill');
        pill.textContent = m === 'instant' ? '0ms · Instant' : (m === 'saccade' ? 'Saccade Snap' : 'Smooth');
    });
});
document.getElementById('eyeGainSlider').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    tracker.setEyeGain(v);
    document.getElementById('valEyeGain').textContent = `${v.toFixed(2)}x`;
});
const btnPointerGaze = document.getElementById('btnPointerGaze');
btnPointerGaze.addEventListener('click', () => {
    pointerGazeFollow = !pointerGazeFollow;
    btnPointerGaze.classList.toggle('active', pointerGazeFollow);
    btnPointerGaze.textContent = pointerGazeFollow ? 'Pointer Active' : 'Follow Pointer';
    if (!pointerGazeFollow) tracker.setCursorGaze(null, null);
});
// Interactive hover/drag right inside the Eye Gaze Radar for instant zero-lag micro-movement test!
gazeCanvas.addEventListener('mousemove', (e) => {
    const r = gazeCanvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    const ny = ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
    tracker.setCursorGaze(nx, ny);
});
gazeCanvas.addEventListener('mouseleave', () => {
    if (!pointerGazeFollow) tracker.setCursorGaze(null, null);
});
stageCanvas.addEventListener('mousemove', (e) => {
    if (!pointerGazeFollow || dragging) return;
    const r = stageCanvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    const ny = ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
    tracker.setCursorGaze(nx, ny);
});

const btnPlayPause = document.getElementById('btnPlayPause');
const timelineScrub = document.getElementById('timelineScrub');
btnPlayPause.addEventListener('click', () => {
    tracker.playing = !tracker.playing;
    btnPlayPause.textContent = tracker.playing ? '❚❚' : '▶';
});
timelineScrub.addEventListener('input', (e) => {
    manualFrameHold = false;
    tracker.setTimelineFrame(Number(e.target.value));
});

const btnDatasetVoice = document.getElementById('btnDatasetVoice');
btnDatasetVoice.addEventListener('click', () => {
    const on = audio.toggleDatasetVoice();
    btnDatasetVoice.classList.toggle('active', on);
    btnDatasetVoice.textContent = on ? 'Stop Clip Voice' : 'Play Clip Voice';
});
const btnLiveMic = document.getElementById('btnLiveMic');
btnLiveMic.addEventListener('click', () => {
    if (audio.micActive) {
        audio.stopMic();
        btnLiveMic.classList.remove('active');
        btnLiveMic.textContent = 'Use Live Mic';
    } else {
        const ok = audio.startMic();
        btnLiveMic.classList.toggle('active', ok);
        btnLiveMic.textContent = ok ? 'Stop Live Mic' : 'No Mic Found';
    }
});
document.getElementById('togSfx').addEventListener('click', (e) => {
    audio.sfxEnabled = !audio.sfxEnabled;
    e.currentTarget.classList.toggle('active', audio.sfxEnabled);
    e.currentTarget.textContent = audio.sfxEnabled ? 'SFX On' : 'SFX Muted';
});

// ── Lookdev, Environments & Post-FX ──────────────────────────────────────────
function selectEnv(mode) {
    stage.setEnvironment(mode);
    document.querySelectorAll('[data-env]').forEach((b) => b.classList.toggle('active', b.dataset.env === mode));
    document.querySelectorAll('[data-rim]').forEach((b) => b.classList.toggle('active', b.dataset.rim === stage.rimPreset));
}
document.querySelectorAll('[data-env]').forEach((btn) => {
    btn.addEventListener('click', () => selectEnv(btn.dataset.env));
});
document.querySelectorAll('[data-rim]').forEach((btn) => {
    btn.addEventListener('click', () => {
        stage.setRimPreset(btn.dataset.rim);
        document.querySelectorAll('[data-rim]').forEach((b) => b.classList.toggle('active', b.dataset.rim === btn.dataset.rim));
    });
});
document.getElementById('togBloom').addEventListener('click', (e) => {
    stage.applyPostFx({ bloom: !stage.postFx.bloom });
    e.currentTarget.classList.toggle('active', stage.postFx.bloom);
});
document.getElementById('togDof').addEventListener('click', (e) => {
    stage.applyPostFx({ dof: !stage.postFx.dof });
    e.currentTarget.classList.toggle('active', stage.postFx.dof);
});
document.getElementById('togSsao').addEventListener('click', (e) => {
    stage.applyPostFx({ ssao: !stage.postFx.ssao });
    e.currentTarget.classList.toggle('active', stage.postFx.ssao);
});
document.getElementById('keyAngleSlider').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    stage.setKeyAngle(v);
    document.getElementById('valKeyAngle').textContent = `${v}°`;
});
document.getElementById('hairSpecSlider').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    avatar.setLookdev({ hairSpec: v });
    document.getElementById('valHairSpec').textContent = `${Math.round(v * 100)}%`;
});
document.getElementById('sssSlider').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    avatar.setLookdev({ termWarmth: v });
    document.getElementById('valSss').textContent = `${Math.round(v * 100)}%`;
});
document.getElementById('outlineSlider').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    avatar.setOutlineWidth(v);
    document.getElementById('valOutline').textContent = `${(v * 1000).toFixed(1)} mm`;
});

// ── Rig & Physics Controls ───────────────────────────────────────────────────
document.getElementById('togAutoBlink').addEventListener('click', (e) => {
    avatar.autoBlink = !avatar.autoBlink;
    e.currentTarget.classList.toggle('active', avatar.autoBlink);
});
document.getElementById('togIdle').addEventListener('click', (e) => {
    avatar.idleMotion = !avatar.idleMotion;
    e.currentTarget.classList.toggle('active', avatar.idleMotion);
});
document.getElementById('togHud').addEventListener('click', (e) => {
    const hud = document.getElementById('hudOverlay');
    hud.classList.toggle('hidden');
    e.currentTarget.classList.toggle('active', !hud.classList.contains('hidden'));
});
document.getElementById('poseGainSlider').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    avatar.poseGain = v;
    document.getElementById('valPoseGain').textContent = `${Math.round(v * 100)}%`;
});
document.getElementById('stiffSlider').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    avatar.springBones.stiffnessScale = v;
    document.getElementById('valStiff').textContent = `${v.toFixed(2)}x`;
});
document.getElementById('breezeSlider').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    avatar.springBones.breezeStrength = v;
    document.getElementById('valBreeze').textContent = `${Math.round((v / 1.8) * 100)}%`;
});

// ── Broadcast & bro.eye Pre-Stream QA ────────────────────────────────────────
const btnBroadcast = document.getElementById('btnBroadcast');
const btnQaBroadcast = document.getElementById('btnQaBroadcast');
function toggleBroadcast() {
    if (broadcast.enabled) {
        broadcast.stop();
        btnBroadcast.textContent = 'Go Live';
        btnBroadcast.classList.remove('active');
        btnQaBroadcast.classList.remove('active');
        document.getElementById('liveDot').classList.remove('live');
    } else {
        broadcast.start('bro-vtuber-studio', stageCanvas.width, stageCanvas.height, 30);
        btnBroadcast.textContent = 'Live · PipeWire';
        btnBroadcast.classList.add('active');
        btnQaBroadcast.classList.add('active');
        document.getElementById('liveDot').classList.add('live');
    }
}
btnBroadcast.addEventListener('click', toggleBroadcast);
btnQaBroadcast.addEventListener('click', toggleBroadcast);

function runPreStreamQa() {
    audio.playShutter();
    const res = runStudioPreStreamQa({ scene, avatar, tracker, broadcast });
    const badge = document.getElementById('qaBadge');
    badge.textContent = res.ok ? 'ALL PASS' : 'CHECK';
    badge.className = 'mini-pill ' + (res.ok ? 'pass' : 'warn');
    qaCards.innerHTML = '';
    for (const c of res.checks) {
        const el = document.createElement('div');
        el.className = 'qa-item';
        el.innerHTML =
            `<div class="qa-item-head"><strong>${c.label}</strong>` +
            `<span class="qa-status ${c.ok ? 'ok' : 'fail'}">${c.ok ? 'PASS' : 'WARN'}</span></div>` +
            `<div class="qa-detail">${c.detail}</div>`;
        qaCards.appendChild(el);
    }
    qaLog.textContent = res.checks.map((c) => `[${c.ok ? 'PASS' : 'WARN'}] ${c.label}: ${c.detail}`).join('\n');
    return res;
}
document.getElementById('btnQa').addEventListener('click', runPreStreamQa);

// ── Live PiP Video + 478-pt Mesh + 3D Head Pose Axes & Audio Oscilloscope ────
function drawPip(tr) {
    const W = pipCanvas.width, H = pipCanvas.height;
    let drewVideo = false;
    if (showPipVideo) {
        const frame = tracker.getFramePreviewRgba(W);
        if (frame && frame.data && frame.data.length === W * H * 4) {
            pipImgData.data.set(frame.data);
            pipCtx.putImageData(pipImgData, 0, 0);
            // Darken slightly so cyan landmarks pop crisply
            pipCtx.fillStyle = 'rgba(7, 9, 16, 0.28)';
            pipCtx.fillRect(0, 0, W, H);
            drewVideo = true;
        }
    }
    if (!drewVideo) {
        pipCtx.fillStyle = '#070910';
        pipCtx.fillRect(0, 0, W, H);
    }

    const lm = tr.landmarks;
    if (showPipMesh && lm && lm.length >= 478 * 3) {
        pipCtx.fillStyle = '#38bdf8';
        for (let i = 0; i < 468; i++) {
            const x = lm[i * 3] * W;
            const y = lm[i * 3 + 1] * H;
            pipCtx.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
        }
        pipCtx.fillStyle = '#f472b6';
        for (let i = 468; i < 478; i++) {
            const x = lm[i * 3] * W;
            const y = lm[i * 3 + 1] * H;
            pipCtx.fillRect(x - 1.5, y - 1.5, 3, 3);
        }
        // Live iris gaze vector rays directly from both tracked iris centers (468 & 473)!
        const drawGazeRay = (irisIdx, gx, gy, col) => {
            const ix = lm[irisIdx * 3] * W, iy = lm[irisIdx * 3 + 1] * H;
            pipCtx.strokeStyle = col;
            pipCtx.lineWidth = 2;
            pipCtx.beginPath();
            pipCtx.moveTo(ix, iy);
            pipCtx.lineTo(ix + gx * 22, iy + gy * 18);
            pipCtx.stroke();
        };
        const gl = tr.gazeLeft || [tr.gazeX || 0, tr.gazeY || 0];
        const gr = tr.gazeRight || [tr.gazeX || 0, tr.gazeY || 0];
        drawGazeRay(468, gr[0], gr[1], '#f472b6');
        drawGazeRay(473, gl[0], gl[1], '#38bdf8');

        // 3D Head-Pose RGB axis triad anchored at nose tip (landmark 1)
        const nx = lm[3] * W, ny = lm[4] * H;
        const yaw = tr.headYaw || 0, pitch = tr.headPitch || 0, roll = tr.headRoll || 0;
        const len = 34;
        const drawAxis = (dx, dy, col) => {
            pipCtx.strokeStyle = col;
            pipCtx.lineWidth = 2;
            pipCtx.beginPath();
            pipCtx.moveTo(nx, ny);
            pipCtx.lineTo(nx + dx * len, ny + dy * len);
            pipCtx.stroke();
        };
        drawAxis(Math.cos(yaw) * Math.cos(roll), Math.sin(roll), '#f87171');          // X (right)
        drawAxis(-Math.sin(roll), -Math.cos(pitch) * Math.cos(roll), '#34d399');     // Y (up)
        drawAxis(Math.sin(yaw), Math.sin(pitch), '#38bdf8');                         // Z (forward)
    }
}

function drawGazeRadar(tr) {
    const W = gazeCanvas.width, H = gazeCanvas.height;
    const cx = W * 0.5, cy = H * 0.5;
    const rx = W * 0.42, ry = H * 0.40;
    gazeCtx.fillStyle = '#070a12';
    gazeCtx.fillRect(0, 0, W, H);

    // Subtle polar grid + crosshair
    gazeCtx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    gazeCtx.lineWidth = 1;
    gazeCtx.beginPath();
    gazeCtx.moveTo(cx, 4); gazeCtx.lineTo(cx, H - 4);
    gazeCtx.moveTo(4, cy); gazeCtx.lineTo(W - 4, cy);
    gazeCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    gazeCtx.ellipse(cx, cy, rx * 0.5, ry * 0.5, 0, 0, Math.PI * 2);
    gazeCtx.stroke();

    // Fading micro-saccade trail
    const trail = tracker.gazeTrail;
    if (trail.length > 1) {
        for (let i = 1; i < trail.length; i++) {
            const a = (i / trail.length) * 0.55;
            gazeCtx.strokeStyle = `rgba(56, 189, 248, ${a.toFixed(2)})`;
            gazeCtx.lineWidth = 1.4;
            gazeCtx.beginPath();
            gazeCtx.moveTo(cx + trail[i - 1][0] * rx, cy + trail[i - 1][1] * ry);
            gazeCtx.lineTo(cx + trail[i][0] * rx, cy + trail[i][1] * ry);
            gazeCtx.stroke();
        }
    }

    // Independent Left (cyan) & Right (magenta) iris dots + fused white reticle
    const gl = tr.gazeLeft || [0, 0];
    const gr = tr.gazeRight || [0, 0];
    const drawDot = (x, y, r, col) => {
        gazeCtx.fillStyle = col;
        gazeCtx.beginPath();
        gazeCtx.arc(cx + x * rx, cy + y * ry, r, 0, Math.PI * 2);
        gazeCtx.fill();
    };
    drawDot(gl[0], gl[1], 2.6, '#38bdf8');
    drawDot(gr[0], gr[1], 2.6, '#f472b6');
    drawDot(tr.gazeX || 0, tr.gazeY || 0, 3.2, '#f8fafc');
}

function drawWaveform(wf) {
    const W = waveCanvas.width, H = waveCanvas.height;
    waveCtx.fillStyle = '#0a0d15';
    waveCtx.fillRect(0, 0, W, H);
    waveCtx.strokeStyle = 'rgba(148,163,184,0.14)';
    waveCtx.beginPath();
    waveCtx.moveTo(0, H * 0.5); waveCtx.lineTo(W, H * 0.5);
    waveCtx.stroke();

    waveCtx.strokeStyle = '#38bdf8';
    waveCtx.lineWidth = 1.5;
    waveCtx.beginPath();
    for (let i = 0; i < wf.length; i++) {
        const x = (i / (wf.length - 1)) * W;
        const y = H * 0.5 - Math.max(-1, Math.min(1, wf[i] * 3.2)) * (H * 0.42);
        if (i === 0) waveCtx.moveTo(x, y);
        else waveCtx.lineTo(x, y);
    }
    waveCtx.stroke();
}

// ── Programmatic Control & Verification API ──────────────────────────────────
let manualFrameHold = false;
window.__vtuber = {
    get avatar() { return avatar; },
    vrmAvatar,
    crtAvatar,
    stage,
    tracker,
    props,
    audio,
    broadcast,
    scene,
    selectAvatar,
    selectTab,
    selectEnv,
    setCameraPreset,
    setExpression: (name, val = 1.0) => triggerExpression(val > 0 ? name : 'neutral', false),
    setRimPreset: (preset) => stage.setRimPreset(preset),
    stepDatasetFrame(fid) {
        manualFrameHold = true;
        const out = tracker.stepDatasetGpuFrame(fid);
        if (out && out.res.detected) {
            const r = out.res;
            const mg = tracker._extractMicroGaze(r.landmarks, r.blendshapeMap, r.eyeGaze);
            tracker._applySmoothed(
                1 / 30,
                -r.headPose.pitch * 0.8,
                -r.headPose.yaw * 0.85,
                r.headPose.roll * 0.7,
                mg,
                r.blendshapeMap,
                r.landmarks,
                r.latencyMs,
                out.bsMae,
                out.lmkMae,
                fid,
            );
            avatar.update(1 / 30, tracker.state, manualExpr);
            drawPip(tracker.state);
            drawGazeRadar(tracker.state);
        }
        return out;
    },
    throwProp: (kind = 'star') => throwRandomOrKind(kind),
    runQa: runPreStreamQa,
};

// ── Main Real-Time Loop ──────────────────────────────────────────────────────
let lastTs = performance.now();
let fpsSmooth = 60;
let uiTick = 0;

function tick(now) {
    resizeStage();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001));
    lastTs = now;
    fpsSmooth = fpsSmooth * 0.90 + (1 / dt) * 0.10;

    const liveMicSamples = audio.micActive ? audio.micBuffer : null;
    const tr = manualFrameHold ? tracker.state : tracker.step(dt, liveMicSamples);
    const recoil = props.step(dt, avatar.getHeadWorldPosition());
    avatar.update(dt, tr, {
        ...manualExpr,
        recoilPitch: recoil.pitch,
        recoilYaw: recoil.yaw,
    });
    stage.step(dt, tr.audioRms || 0);

    drawPip(tr);
    drawGazeRadar(tr);
    if ((uiTick++ & 1) === 0) {
        drawWaveform(tracker.waveform);
        const vis = tr.visemes || {};
        for (const vk of ['aa', 'ih', 'ou', 'ee', 'oh']) {
            const el = document.getElementById('v-' + vk);
            if (el) el.style.height = `${Math.max(6, Math.round((vis[vk] || 0) * 100))}%`;
        }
        document.getElementById('phonemePill').textContent =
            tr.phonemeTop ? `IPA /${tr.phonemeTop}/` : (tracker.kwsReady ? 'IPA ready' : 'Spectral');

        timelineScrub.value = String(tr.frameNumber % 180);
        document.getElementById('frameReadout').textContent =
            `${String(tr.frameNumber % 180).padStart(3, '0')} / ${tracker.seqFrameIds.length || 180}`;
    }

    if (broadcast.enabled) broadcast.pushScene(scene);

    document.getElementById('mFps').textContent = `${fpsSmooth.toFixed(0)} FPS`;
    document.getElementById('mTrack').textContent = `${tr.latencyMs.toFixed(1)} ms`;
    document.getElementById('mAcc').textContent =
        tr.gtBsMae !== null ? `MAE ${tr.gtBsMae.toFixed(4)}` : `${props.bonkCount} Bonks`;

    for (const name of HUD_SHAPES) {
        const v = Math.max(0, Math.min(1, tr.blendshapeMap?.[name] || 0));
        barFills[name].style.width = `${(v * 100).toFixed(0)}%`;
    }
    for (const [key] of MATRIX_SHAPES) {
        const v = Math.max(0, Math.min(1, tr.blendshapeMap?.[key] || 0));
        matrixFills[key].style.width = `${(v * 100).toFixed(0)}%`;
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

requestAnimationFrame(tick);
