// main.js — Rollback Arena entry point (bootScene + window.__ROLLBACK_ARENA).

import { bootScene } from '/lib/arcade/scene3d.js';
import { exposeHooks } from '/lib/arcade/hooks.js';
import { game, getActiveRun, getHudView, getSceneView, resyncMatch, setPendingMode } from '/app/game.js';
import * as sim from '/app/sim.js';

const shell = bootScene(game, { width: 1280, height: 800 });
exposeHooks(game.id, shell, { sim });

function startMatch(mode = '1p') {
    setPendingMode(mode);
    if (typeof shell.startRun === 'function') {
        shell.startRun();
    } else {
        const sel = mode === '2p' ? '[data-action="play-2p"]' : '[data-action="play-bot"]';
        const btn = document.querySelector(sel);
        if (btn) btn.click();
    }
    return getActiveRun();
}

function triggerLagSpike(framesCount = 8) {
    const r = getActiveRun();
    if (r && r.net) r.net.injectLagSpike(framesCount);
}

function tamperPeerState() {
    const r = getActiveRun();
    if (r && r.net) {
        r.net.tamperPeerState();
        const h = getHudView();
        if (h) h.update(r.net);
    }
}

function toggleTamper() {
    const r = getActiveRun();
    if (!r || !r.net) return false;
    const st = r.net.getStats();
    if (st.desyncDetected) {
        resyncMatch();
        return false;
    }
    tamperPeerState();
    return true;
}

window.__ROLLBACK_ARENA = {
    shell,
    sim,
    getScreen: () => shell.getScreen(),
    getRun: () => getActiveRun(),
    getNet: () => {
        const r = getActiveRun();
        return r ? r.net : null;
    },
    getStats: () => {
        const r = getActiveRun();
        return r && r.net ? r.net.getStats() : null;
    },
    startMatch,
    setLatencyMs: (ms) => {
        const r = getActiveRun();
        if (r && r.net) r.net.setLatencyMs(ms);
        const inp = document.getElementById('in-latency');
        const val = document.getElementById('val-latency');
        if (inp) inp.value = String(ms);
        if (val) val.textContent = Math.round(ms) + ' ms';
    },
    setJitterMs: (ms) => {
        const r = getActiveRun();
        if (r && r.net) r.net.setJitterMs(ms);
        const inp = document.getElementById('in-jitter');
        const val = document.getElementById('val-jitter');
        if (inp) inp.value = String(ms);
        if (val) val.textContent = Math.round(ms) + ' ms';
    },
    setMode: (mode) => {
        const r = getActiveRun();
        if (r && r.net) r.net.setMode(mode);
        const btn = document.getElementById('btn-mode');
        if (btn) btn.textContent = mode === '1p' ? 'Mode: 1P vs Bot' : 'Mode: Local 2P';
    },
    injectLagSpike: triggerLagSpike,
    triggerLagSpike,
    tamperPeerState,
    toggleTamper,
    resyncMatch: () => resyncMatch(),
    stepFrames: (count, p1Input = 0, p2Input = null) => {
        const r = getActiveRun();
        if (!r || !r.net) return null;
        const n = Math.max(1, count | 0);
        for (let i = 0; i < n; i++) {
            r.net.stepFrame(p1Input, p2Input);
        }
        const h = getHudView();
        if (h) h.update(r.net);
        const sv = getSceneView();
        if (sv) sv.sync(r.net.sim, 1 / 60, false);
        return r.net.getStats();
    },
};
