// Desktop HUD — Click-Through Glass Desktop Companion & Hit-Region Lab
import { ids, fpsMeter, frameLoop } from "/lib/kit/index.js";
import { createBackdropState, appendIdeConsole, drawSimulatedDesktop, hitTestSimulatedDesktop, drawXRayOverlay } from "./backdrop.js";

const el = ids(
    'sim-desktop', 'xray-canvas',
    'pulse-island', 'quickpod-island', 'control-dock',
    'pacing-badge', 'fps-val', 'frame-ms', 'sparkline-canvas', 'frame-count', 'pacing-jitter',
    'btn-toggle-drawer', 'pomo-clock', 'btn-pomo-start', 'btn-pomo-reset', 'btn-beep', 'pod-pulse-canvas',
    'quickpod-drawer', 'quick-note', 'note-chars', 'beep-status',
    'win-alpha-pill', 'btn-click-through', 'btn-always-on-top', 'btn-xray', 'btn-sim-desktop',
    'cov-text', 'cov-fill', 'rect-count', 'pt-clicks', 'probe-badge', 'pt-ticker'
);

const ISLANDS = [
    { id: 'pulse-island', node: el.pulseIsland, label: '#pulse-island' },
    { id: 'quickpod-island', node: el.quickpodIsland, label: '#quickpod-island' },
    { id: 'control-dock', node: el.controlDock, label: '#control-dock' },
];

const bd = createBackdropState();
const fps = fpsMeter();

const state = {
    clickThrough: !!(typeof bro !== 'undefined' && bro.window && bro.window.clickThrough),
    alwaysOnTop: !!(typeof bro !== 'undefined' && bro.window && bro.window.alwaysOnTop),
    transparent: !!(typeof bro !== 'undefined' && bro.window && bro.window.transparent),
    xray: true,
    // Off: the real desktop shows through the glass and takes the clicks
    // that pass through. A headless run has no desktop behind it, so its
    // test turns the mock on.
    simDesktop: false,
    layout: 'corners',
    quickPodExpanded: false,
    toneFreq: 432,
    beepsPlayed: 0,
    podPulseEnergy: 0.25,
    podPulsePhase: 0,
    pomodoroSeconds: 25 * 60,
    pomodoroRunning: false,
    pomodoroAccum: 0,
    passThroughClicks: 0,
    lastMockAction: null,
    lastTicker: 'TICKER: Ready — click open glass void or islands to probe',
    frameCount: 0,
    fpsValue: 60,
    lastDtMs: 16.6,
    dtHistory: new Float32Array(60).fill(16.6),
    probe: { active: false, x: 0, y: 0, captured: false, targetId: null },
    coverage: { capturedPct: 0, passThroughPct: 100, rectCount: 3, areaPx: 0 },
    audioCtx: null,
};

// --- Window Property Toggles ---

function setClickThrough(on) {
    const want = !!on;
    try {
        if (typeof bro !== 'undefined' && bro.window) {
            bro.window.clickThrough = want;
            state.clickThrough = !!bro.window.clickThrough;
        } else {
            state.clickThrough = want;
        }
    } catch (_) {
        state.clickThrough = want;
    }
    el.btnClickThrough.textContent = 'OS Click-Through: ' + (state.clickThrough ? 'ON' : 'OFF');
    el.btnClickThrough.classList.toggle('on', state.clickThrough);
}

function setAlwaysOnTop(on) {
    const want = !!on;
    try {
        if (typeof bro !== 'undefined' && bro.window) {
            bro.window.alwaysOnTop = want;
            state.alwaysOnTop = !!bro.window.alwaysOnTop;
        } else {
            state.alwaysOnTop = want;
        }
    } catch (_) {
        state.alwaysOnTop = want;
    }
    el.btnAlwaysOnTop.textContent = 'Always On Top: ' + (state.alwaysOnTop ? 'ON' : 'OFF');
    el.btnAlwaysOnTop.classList.toggle('on', state.alwaysOnTop);
}

function setXRay(on) {
    state.xray = !!on;
    el.btnXray.textContent = 'X-Ray Regions: ' + (state.xray ? 'ON' : 'OFF');
    el.btnXray.classList.toggle('on', state.xray);
    updateRegionsAndXRay();
}

function setSimDesktop(on) {
    state.simDesktop = !!on;
    el.btnSimDesktop.textContent = 'Sim Desktop: ' + (state.simDesktop ? 'ON' : 'OFF');
    el.btnSimDesktop.classList.toggle('on', state.simDesktop);
    el.simDesktop.hidden = !state.simDesktop;
    if (state.simDesktop) {
        drawSimulatedDesktop(el.simDesktop, bd, performance.now());
    }
}

// --- Island Positioning & Snap Layout Presets ---

function moveIsland(id, x, y) {
    const item = ISLANDS.find((i) => i.id === id);
    if (!item) return;
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 760;
    const r = item.node.getBoundingClientRect();
    const w = r.width || 300;
    const h = r.height || 160;
    const cx = Math.max(8, Math.min(Math.max(8, vw - w - 8), Math.round(x)));
    const cy = Math.max(8, Math.min(Math.max(8, vh - h - 8), Math.round(y)));
    item.node.style.left = cx + 'px';
    item.node.style.top = cy + 'px';
    updateRegionsAndXRay();
}

function setLayout(preset) {
    state.layout = preset;
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 760;

    for (const b of document.querySelectorAll('.layout-btn')) {
        b.classList.toggle('on', b.dataset.preset === preset);
    }

    if (preset === 'corners') {
        moveIsland('pulse-island', 24, 24);
        moveIsland('quickpod-island', vw - 312 - 24, 24);
        moveIsland('control-dock', 24, vh - 336 - 44);
    } else if (preset === 'pills') {
        moveIsland('pulse-island', 14, 14);
        moveIsland('quickpod-island', vw - 312 - 14, 14);
        moveIsland('control-dock', vw - 452 - 14, vh - 336 - 42);
    } else if (preset === 'strip') {
        moveIsland('pulse-island', 16, 16);
        moveIsland('quickpod-island', 326, 16);
        moveIsland('control-dock', 652, 16);
    }
    updateRegionsAndXRay();
}

function setQuickPodExpanded(on) {
    state.quickPodExpanded = !!on;
    el.quickpodDrawer.hidden = !state.quickPodExpanded;
    el.btnToggleDrawer.textContent = state.quickPodExpanded ? 'Collapse' : 'Expand';
    el.btnToggleDrawer.classList.toggle('on', state.quickPodExpanded);
    updateRegionsAndXRay();
}

// --- Hit-Region Measurement & Telemetry ---

function getIslandRects() {
    return ISLANDS.map((it) => {
        const r = it.node.getBoundingClientRect();
        return {
            id: it.id,
            label: it.label,
            x: r.left,
            y: r.top,
            width: r.width,
            height: r.height,
        };
    });
}

function updateRegionsAndXRay() {
    const rects = getIslandRects();
    const vw = Math.max(1, window.innerWidth || 1200);
    const vh = Math.max(1, window.innerHeight || 760);
    const totalArea = vw * vh;

    // Sample grid union area so overlapping dragged islands never double-count > 100%
    let capturedArea = 0;
    const step = 8;
    for (let y = step / 2; y < vh; y += step) {
        for (let x = step / 2; x < vw; x += step) {
            for (let i = 0; i < rects.length; i++) {
                const r = rects[i];
                if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) {
                    capturedArea += step * step;
                    break;
                }
            }
        }
    }

    const capturedPct = Math.min(100, (capturedArea / totalArea) * 100);
    const passThroughPct = Math.max(0, 100 - capturedPct);
    state.coverage = {
        capturedPct: Number(capturedPct.toFixed(1)),
        passThroughPct: Number(passThroughPct.toFixed(1)),
        rectCount: rects.length,
        areaPx: Math.round(capturedArea),
    };

    el.covText.textContent =
        state.coverage.capturedPct.toFixed(1) + '% captured · ' +
        state.coverage.passThroughPct.toFixed(1) + '% OS click-through';
    el.covFill.style.width = state.coverage.capturedPct.toFixed(1) + '%';
    el.rectCount.textContent = rects.length + ' islands (' + Math.round(capturedArea / 1000) + 'k px²)';
    el.ptClicks.textContent = String(state.passThroughClicks);

    drawXRayOverlay(el.xrayCanvas, rects, state.probe, state.xray);
}

// --- Pointer Probe & Pass-Through Click Handling ---

function probePoint(x, y) {
    const hitEl = document.elementFromPoint ? document.elementFromPoint(x, y) : null;
    const island = hitEl && hitEl.closest ? hitEl.closest('.hud-island') : null;
    const captured = !!island;
    const targetId = island ? island.id : null;
    state.probe = { active: true, x, y, captured, targetId };

    if (captured) {
        el.probeBadge.textContent = 'CAPTURED by #' + targetId + ' (' + Math.round(x) + ', ' + Math.round(y) + ')';
        el.probeBadge.classList.remove('passthrough');
    } else {
        el.probeBadge.textContent = 'PASS-THROUGH → Underlying OS Desktop (' + Math.round(x) + ', ' + Math.round(y) + ')';
        el.probeBadge.classList.add('passthrough');
    }
    drawXRayOverlay(el.xrayCanvas, getIslandRects(), state.probe, state.xray);
    return { x, y, captured, targetId };
}

window.addEventListener('pointermove', (e) => {
    probePoint(e.clientX, e.clientY);
});

window.addEventListener('pointerdown', (e) => {
    const target = e.target;
    const island = target && target.closest ? target.closest('.hud-island') : null;
    if (island) {
        const capMsg = 'CAPTURED (' + Math.round(e.clientX) + ', ' + Math.round(e.clientY) + ') → #' + island.id;
        state.lastTicker = capMsg;
        el.ptTicker.textContent = capMsg;
        return;
    }

    // Click landed on <html>/<body> pass-through void!
    state.passThroughClicks++;
    el.ptClicks.textContent = String(state.passThroughClicks);

    if (state.simDesktop) {
        const now = performance.now();
        const hit = hitTestSimulatedDesktop(bd, e.clientX, e.clientY);
        bd.ripples.push({ x: e.clientX, y: e.clientY, t0: now });
        if (hit) {
            if (hit.kind === 'tab') {
                bd.activeTab = hit.tabIndex;
                state.lastMockAction = 'Mock IDE Tab: ' + hit.tabName;
                appendIdeConsole(bd, '[tab] opened ' + hit.tabName + ' via pass-through click');
            } else if (hit.kind === 'run') {
                bd.buildRuns++;
                bd.lastBuildFlashMs = now;
                state.lastMockAction = 'Mock IDE Run #' + bd.buildRuns;
                appendIdeConsole(bd, '[build #' + bd.buildRuns + '] hit_region synced (' + state.coverage.rectCount + ' rects · 11 us) — OK');
            } else {
                bd.activeIconId = hit.id;
                state.lastMockAction = hit.label;
                appendIdeConsole(bd, '[os] launched ' + hit.label + ' beneath glass HUD');
            }
            bd.lastToast = 'PASS-THROUGH #' + state.passThroughClicks + ' → ' + state.lastMockAction;
        } else {
            state.lastMockAction = 'OS Wallpaper (' + Math.round(e.clientX) + ', ' + Math.round(e.clientY) + ')';
            bd.lastToast = 'PASS-THROUGH #' + state.passThroughClicks + ' → ' + state.lastMockAction;
        }
        const ptMsg = 'PASS-THROUGH (' + Math.round(e.clientX) + ', ' + Math.round(e.clientY) + ') → ' + state.lastMockAction;
        state.lastTicker = ptMsg;
        el.ptTicker.textContent = ptMsg;
        drawSimulatedDesktop(el.simDesktop, bd, now);
    }
    probePoint(e.clientX, e.clientY);
});

// --- Dragging for Glass Companion Islands ---

let dragCtx = null;

for (const head of document.querySelectorAll('.island-head')) {
    head.addEventListener('pointerdown', (e) => {
        if (e.target && e.target.tagName === 'BUTTON') return;
        const id = head.dataset.drag;
        const item = ISLANDS.find((i) => i.id === id);
        if (!item) return;
        const r = item.node.getBoundingClientRect();
        dragCtx = { id, node: item.node, dx: e.clientX - r.left, dy: e.clientY - r.top };
        item.node.classList.add('dragging');
        e.preventDefault();
    });
}

window.addEventListener('pointermove', (e) => {
    if (!dragCtx) return;
    moveIsland(dragCtx.id, e.clientX - dragCtx.dx, e.clientY - dragCtx.dy);
});

window.addEventListener('pointerup', () => {
    if (!dragCtx) return;
    dragCtx.node.classList.remove('dragging');
    dragCtx = null;
});

// --- Ambient Synth Beep (AudioContext) & Pomodoro ---

function playBeep(freq) {
    const hz = freq || state.toneFreq;
    state.beepsPlayed++;
    state.podPulseEnergy = 1.0;
    el.beepStatus.textContent = 'Chime ' + hz + ' Hz (#' + state.beepsPlayed + ')';
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        if (!state.audioCtx) state.audioCtx = new AC();
        const ctx = state.audioCtx;
        if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = hz;
        const t = ctx.currentTime;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.30);
        return true;
    } catch (_) {
        return false;
    }
}

function fmtClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return String(m).padStart(2, '0') + ':' + String(rem).padStart(2, '0');
}

function updatePomodoroDisplay() {
    el.pomoClock.textContent = fmtClock(state.pomodoroSeconds);
    el.btnPomoStart.textContent = state.pomodoroRunning ? 'Pause' : 'Start';
}

function drawPodPulse(dt) {
    state.podPulsePhase += Math.max(0.01, dt) * (state.pomodoroRunning ? 7.0 : 3.2);
    const floor = state.pomodoroRunning ? 0.42 : 0.18;
    state.podPulseEnergy = Math.max(floor, state.podPulseEnergy * Math.pow(0.18, dt));

    const canvas = el.podPulseCanvas;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bars = 24;
    const gap = 3;
    const bw = Math.floor((w - gap * (bars + 1)) / bars);
    for (let i = 0; i < bars; i++) {
        const wave = 0.5 + 0.5 * Math.sin(state.podPulsePhase + i * 0.55);
        const amp = Math.max(0.14, wave * state.podPulseEnergy);
        const bh = Math.max(3, Math.round(amp * (h - 6)));
        const bx = gap + i * (bw + gap);
        const by = Math.round((h - bh) / 2);
        ctx.fillStyle = state.podPulseEnergy > 0.55 ? '#60a5fa' : '#34d399';
        ctx.fillRect(bx, by, bw, bh);
    }
}

// --- Frame-Time Sparkline ---

function drawSparkline(dtMs) {
    const hist = state.dtHistory;
    for (let i = 0; i < hist.length - 1; i++) hist[i] = hist[i + 1];
    hist[hist.length - 1] = Math.min(40, Math.max(1, dtMs));

    const canvas = el.sparklineCanvas;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // 16.6 ms reference target line
    const y16 = h - (16.6 / 36) * h;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y16);
    ctx.lineTo(w, y16);
    ctx.stroke();

    const len = hist.length;
    if (len < 2) return;
    const denom = len - 1;

    // Area fill
    ctx.beginPath();
    for (let i = 0; i < len; i++) {
        const px = (i / denom) * w;
        const py = Math.max(3, h - (hist[i] / 36) * h);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = 'rgba(52, 211, 153, 0.18)';
    ctx.fill();

    // Line trace
    ctx.beginPath();
    for (let i = 0; i < len; i++) {
        const px = (i / denom) * w;
        const py = Math.max(3, h - (hist[i] / 36) * h);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Jitter calculation
    let sum = 0;
    for (let i = 0; i < len; i++) sum += hist[i];
    const avg = sum / len;
    let varSum = 0;
    for (let i = 0; i < len; i++) varSum += Math.abs(hist[i] - avg);
    const jitter = varSum / len;
    el.pacingJitter.textContent = jitter.toFixed(1) + ' ms';
}

// --- Control Bindings ---

el.btnClickThrough.addEventListener('click', () => setClickThrough(!state.clickThrough));
el.btnAlwaysOnTop.addEventListener('click', () => setAlwaysOnTop(!state.alwaysOnTop));
el.btnXray.addEventListener('click', () => setXRay(!state.xray));
el.btnSimDesktop.addEventListener('click', () => setSimDesktop(!state.simDesktop));
el.btnToggleDrawer.addEventListener('click', () => setQuickPodExpanded(!state.quickPodExpanded));
el.btnBeep.addEventListener('click', () => playBeep(state.toneFreq));

el.btnPomoStart.addEventListener('click', () => {
    state.pomodoroRunning = !state.pomodoroRunning;
    updatePomodoroDisplay();
});
el.btnPomoReset.addEventListener('click', () => {
    state.pomodoroRunning = false;
    state.pomodoroSeconds = 25 * 60;
    state.pomodoroAccum = 0;
    updatePomodoroDisplay();
});

for (const btn of document.querySelectorAll('.tone-btn')) {
    btn.addEventListener('click', () => {
        state.toneFreq = Number(btn.dataset.freq) || 432;
        for (const b of document.querySelectorAll('.tone-btn')) {
            b.classList.toggle('on', b === btn);
        }
        playBeep(state.toneFreq);
    });
}

for (const btn of document.querySelectorAll('.pomo-preset')) {
    btn.addEventListener('click', () => {
        state.pomodoroSeconds = Number(btn.dataset.sec) || 1500;
        state.pomodoroAccum = 0;
        updatePomodoroDisplay();
    });
}

for (const btn of document.querySelectorAll('.layout-btn')) {
    btn.addEventListener('click', () => setLayout(btn.dataset.preset));
}

el.quickNote.addEventListener('input', () => {
    el.noteChars.textContent = el.quickNote.value.length + ' chars';
});

window.addEventListener('resize', () => {
    setLayout(state.layout);
    if (state.simDesktop) drawSimulatedDesktop(el.simDesktop, bd, performance.now());
});

// --- Boot ---

el.winAlphaPill.textContent = state.transparent ? 'TRANSPARENT ARGB' : 'WINDOWED';
setClickThrough(state.clickThrough);
setAlwaysOnTop(state.alwaysOnTop);
setXRay(true);
setSimDesktop(state.simDesktop);
setQuickPodExpanded(false);
updatePomodoroDisplay();
setLayout('corners');

frameLoop((dt) => {
    state.frameCount++;
    const dtMs = Math.max(1, dt * 1000);
    state.lastDtMs = dtMs;
    const rawFps = fps.tick();
    if (rawFps > 0 && isFinite(rawFps)) {
        state.fpsValue = rawFps;
        el.fpsVal.textContent = rawFps.toFixed(1);
    }
    el.frameMs.textContent = dtMs.toFixed(1) + ' ms / frame';
    el.frameCount.textContent = String(state.frameCount);

    if (state.pomodoroRunning) {
        state.pomodoroAccum += dt;
        if (state.pomodoroAccum >= 1) {
            const ticks = Math.floor(state.pomodoroAccum);
            state.pomodoroAccum -= ticks;
            state.pomodoroSeconds = Math.max(0, state.pomodoroSeconds - ticks);
            state.podPulseEnergy = Math.max(state.podPulseEnergy, 0.72);
            updatePomodoroDisplay();
            if (state.pomodoroSeconds === 0) {
                state.pomodoroRunning = false;
                updatePomodoroDisplay();
                playBeep(660);
            }
        }
    }

    drawSparkline(dtMs);
    drawPodPulse(dt);
    const nowMs = performance.now();
    const needsBackdropRedraw = bd.ripples.length > 0 || (nowMs - bd.lastBuildFlashMs) < 700 || state.frameCount <= 3;
    if (state.simDesktop && needsBackdropRedraw) {
        drawSimulatedDesktop(el.simDesktop, bd, nowMs);
    }
    if (state.frameCount % 20 === 0) {
        updateRegionsAndXRay();
    }
});

// Expose programmatic API for tests & interactive UX inspection
window.__DESKTOP_HUD = {
    setClickThrough,
    setAlwaysOnTop,
    setXRay,
    setSimDesktop,
    setLayout,
    setQuickPodExpanded,
    playBeep,
    moveIsland,
    probePoint,
    getState() {
        return {
            clickThrough: state.clickThrough,
            alwaysOnTop: state.alwaysOnTop,
            transparent: state.transparent,
            xray: state.xray,
            simDesktop: state.simDesktop,
            layout: state.layout,
            quickPodExpanded: state.quickPodExpanded,
            coverage: Object.assign({}, state.coverage),
            islands: getIslandRects(),
            passThroughClicks: state.passThroughClicks,
            lastMockAction: state.lastMockAction,
            lastTicker: state.lastTicker,
            activeIdeTab: bd.activeTab,
            activeIconId: bd.activeIconId,
            ideBuildRuns: bd.buildRuns,
            ideConsoleLines: bd.consoleLines.slice(),
            pomodoroSeconds: state.pomodoroSeconds,
            pomodoroRunning: state.pomodoroRunning,
            fps: state.fpsValue,
            frameCount: state.frameCount,
            beepsPlayed: state.beepsPlayed,
            probe: Object.assign({}, state.probe),
            mockTargets: bd.hitTargets.map((t) => ({ id: t.id, label: t.label, x: t.x, y: t.y, w: t.w, h: t.h })),
        };
    },
};
