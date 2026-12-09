// game.js — Rollback Arena arcade plugin: connects lib/arcade shell,
// dual-peer rollback netplay, 3D PBR arena view, and 64-frame rollback HUD.

import { statsBlock, newBest } from '/lib/arcade/scores.js';
import {
    IN_DOWN,
    IN_LEFT,
    IN_RAM,
    IN_RIGHT,
    IN_UP,
    IN_WAVE,
    WIN_SCORE,
    computeBotInput,
} from '/app/sim.js';
import { createDualPeerNetplay } from '/app/netpipe.js';
import { createArenaSceneView } from '/app/scene_view.js';
import { createRollbackHud } from '/app/hud.js';

let sceneView = null;
let hudView = null;
let shellApi = null;
let activeRun = null;
let titleNet = null;
let pendingMode = '1p';
let controlsWired = false;

const heldKeys = new Set();

function ensureScene() {
    if (!sceneView) sceneView = createArenaSceneView();
    if (!hudView) hudView = createRollbackHud();
    return sceneView;
}

function setPlayChromeVisible(visible) {
    const netPanel = document.getElementById('net-panel');
    const rbBar = document.getElementById('rollback-bar');
    const combatBar = document.getElementById('combat-bar');
    const banner = document.getElementById('desync-banner');
    if (netPanel) netPanel.hidden = !visible;
    if (rbBar) rbBar.hidden = !visible;
    if (combatBar) combatBar.hidden = !visible;
    if (banner && !visible) banner.hidden = true;
}

function wireControls() {
    if (controlsWired) return;
    controlsWired = true;

    window.addEventListener('keydown', (e) => {
        const k = e.key ? e.key.toLowerCase() : '';
        if (k) heldKeys.add(k);
        if (!activeRun || !shellApi || shellApi.getScreen() !== 'playing') return;
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
        if (k === 'l') {
            activeRun.net.injectLagSpike(8);
            activeRun.play('spike');
        } else if (k === 't') {
            activeRun.net.tamperPeerState();
            activeRun.play('alarm');
        } else if (k === 'r') {
            resyncCurrentRun();
            activeRun.play('resync');
        }
    });

    window.addEventListener('keyup', (e) => {
        const k = e.key ? e.key.toLowerCase() : '';
        if (k) heldKeys.delete(k);
    });

    window.addEventListener('blur', () => heldKeys.clear());

    const latRange = document.getElementById('in-latency');
    const latVal = document.getElementById('val-latency');
    const jitRange = document.getElementById('in-jitter');
    const jitVal = document.getElementById('val-jitter');
    const btnSpike = document.getElementById('btn-spike');
    const btnTamper = document.getElementById('btn-tamper');
    const btnResync = document.getElementById('btn-resync');
    const btnBannerResync = document.getElementById('btn-banner-resync');
    const btnMode = document.getElementById('btn-mode');

    if (latRange) {
        latRange.addEventListener('input', () => {
            const ms = parseInt(latRange.value, 10) || 0;
            if (latVal) latVal.textContent = ms + ' ms';
            if (activeRun) activeRun.net.setLatencyMs(ms);
        });
    }
    if (jitRange) {
        jitRange.addEventListener('input', () => {
            const ms = parseInt(jitRange.value, 10) || 0;
            if (jitVal) jitVal.textContent = ms + ' ms';
            if (activeRun) activeRun.net.setJitterMs(ms);
        });
    }
    if (btnSpike) {
        btnSpike.addEventListener('click', () => {
            btnSpike.blur();
            if (activeRun) {
                activeRun.net.injectLagSpike(8);
                activeRun.play('spike');
            }
        });
    }
    if (btnTamper) {
        btnTamper.addEventListener('click', () => {
            btnTamper.blur();
            if (activeRun) {
                activeRun.net.tamperPeerState();
                activeRun.play('alarm');
                if (hudView) hudView.update(activeRun.net);
            }
        });
    }
    const doResync = (btn) => {
        if (btn) btn.blur();
        resyncCurrentRun();
        if (activeRun) activeRun.play('resync');
    };
    if (btnResync) btnResync.addEventListener('click', () => doResync(btnResync));
    if (btnBannerResync) btnBannerResync.addEventListener('click', () => doResync(btnBannerResync));

    if (btnMode) {
        btnMode.addEventListener('click', () => {
            btnMode.blur();
            if (!activeRun) return;
            const next = activeRun.net.mode === '1p' ? '2p' : '1p';
            activeRun.net.setMode(next);
            btnMode.textContent = next === '1p' ? 'Mode: 1P vs Bot' : 'Mode: Local 2P';
        });
    }
}

function resyncCurrentRun() {
    if (!activeRun) return;
    activeRun.net.reset();
    activeRun.acc = 0;
    activeRun.lastSeq = 0;
    if (hudView) hudView.update(activeRun.net);
}

function samplePlayerInputs(mode) {
    let p1 = 0;
    let p2 = 0;

    if (heldKeys.has('w')) p1 |= IN_UP;
    if (heldKeys.has('s')) p1 |= IN_DOWN;
    if (heldKeys.has('a')) p1 |= IN_LEFT;
    if (heldKeys.has('d')) p1 |= IN_RIGHT;
    if (heldKeys.has(' ')) p1 |= IN_RAM;
    if (heldKeys.has('e')) p1 |= IN_WAVE;

    if (mode === '1p') {
        if (heldKeys.has('arrowup'))    p1 |= IN_UP;
        if (heldKeys.has('arrowdown'))  p1 |= IN_DOWN;
        if (heldKeys.has('arrowleft'))  p1 |= IN_LEFT;
        if (heldKeys.has('arrowright')) p1 |= IN_RIGHT;
        return { p1, p2: null };
    }

    if (heldKeys.has('arrowup'))    p2 |= IN_UP;
    if (heldKeys.has('arrowdown'))  p2 |= IN_DOWN;
    if (heldKeys.has('arrowleft'))  p2 |= IN_LEFT;
    if (heldKeys.has('arrowright')) p2 |= IN_RIGHT;
    if (heldKeys.has('shift'))      p2 |= IN_RAM;
    if (heldKeys.has('enter') || heldKeys.has('/')) p2 |= IN_WAVE;
    return { p1, p2 };
}

export const game = {
    id: 'rollback-arena',
    clearColor: '#070b14',

    init(api) {
        shellApi = api;
        ensureScene();
        wireControls();
        titleNet = createDualPeerNetplay({ latencyMs: 32, jitterMs: 8, mode: '1p' });
        setPlayChromeVisible(false);
    },

    create(api) {
        shellApi = api;
        ensureScene();
        wireControls();

        if (activeRun && activeRun.net) {
            activeRun.net.destroy();
        }

        const latEl = document.getElementById('in-latency');
        const jitEl = document.getElementById('in-jitter');
        const latMs = latEl ? (parseInt(latEl.value, 10) || 0) : 50;
        const jitMs = jitEl ? (parseInt(jitEl.value, 10) || 0) : 12;

        const net = createDualPeerNetplay({
            latencyMs: latMs,
            jitterMs: jitMs,
            mode: pendingMode,
        });

        const btnMode = document.getElementById('btn-mode');
        if (btnMode) {
            btnMode.textContent = pendingMode === '1p' ? 'Mode: 1P vs Bot' : 'Mode: Local 2P';
        }

        const run = {
            play: api.play,
            save: api.save,
            net,
            score: 0,
            acc: 0,
            lastSeq: 0,
        };
        activeRun = run;
        setPlayChromeVisible(true);
        if (hudView) hudView.update(net);
        sceneView.sync(net.sim, 1 / 60, false);
        return run;
    },

    update(run, dt) {
        const dtSec = Math.min(0.05, Math.max(0, dt / 1000));
        run.acc += dtSec;
        const stepSec = 1 / 60;
        let steps = 0;

        while (run.acc >= stepSec && steps < 4) {
            run.acc -= stepSec;
            const inp = samplePlayerInputs(run.net.mode);
            run.net.stepFrame(inp.p1, inp.p2);
            steps++;
        }

        const sim = run.net.sim;
        if (sim) {
            run.score = sim.score0 * 1000 + Math.max(0, 500 - Math.floor(sim.frame / 6));
            if (sim.impactSeq !== run.lastSeq) {
                run.lastSeq = sim.impactSeq;
                if (sim.lastEventCode === 1) run.play('ram');
                else if (sim.lastEventCode === 2) run.play('wave');
                else if (sim.lastEventCode === 3) run.play('ko');
            }
            if (sim.winner !== 0) {
                run.score = sim.winner === 1
                    ? (3000 + Math.max(0, 1500 - Math.floor(sim.frame / 3)))
                    : (sim.score0 * 500);
                return { status: 'gameover' };
            }
        }

        if (hudView) hudView.update(run.net);
        sceneView.sync(sim, dtSec, false);
    },

    draw() {
        if (sceneView) sceneView.stage.applyCamera();
    },

    drawTitle(_ctx, _view, o) {
        if (!sceneView || !titleNet) return;
        const dtSec = Math.min(0.05, ((o && o.dt) || 16) / 1000);
        const p1 = computeBotInput(titleNet.peerA.state, 0);
        const p2 = computeBotInput(titleNet.peerB.state, 1);
        titleNet.stepFrame(p1, p2);
        if (titleNet.sim.winner !== 0) titleNet.reset();
        sceneView.sync(titleNet.sim, dtSec, true);
    },

    hud(run) {
        const sim = run && run.net ? run.net.sim : null;
        if (!sim) {
            return { p1: '0 / 3', round: 'R1', p2: '0 / 3', mode: '1P vs BOT' };
        }
        return {
            p1: sim.score0 + ' / ' + WIN_SCORE,
            round: 'R' + sim.round,
            p2: sim.score1 + ' / ' + WIN_SCORE,
            mode: run.net.mode === '1p' ? '1P vs BOT' : '2P LOCAL',
        };
    },

    gameOverText(run) {
        const sim = run && run.net ? run.net.sim : null;
        const st = run && run.net ? run.net.getStats() : null;
        if (!sim || !st) return '';
        const title = sim.winner === 1 ? 'P1 CYAN WINS!' : 'P2 CORAL WINS!';
        return title + '\n\n' + statsBlock([
            ['Score', sim.score0 + ' - ' + sim.score1],
            ['Frames', String(st.frame)],
            ['Rollbacks', String(st.rollbackCount)],
            ['Re-simulated', st.totalFramesResimulated + ' frames'],
            ['Sync Status', st.desyncDetected ? 'DESYNCED' : '100% LOCKSTEP OK'],
        ]) + newBest(run);
    },

    onEnterScreen(name) {
        setPlayChromeVisible(name === 'playing');
    },

    onMenuAction(action) {
        if (action === 'play-bot' || action === 'play-1p' || action === 'start') {
            pendingMode = '1p';
            return { startRun: true };
        }
        if (action === 'play-2p') {
            pendingMode = '2p';
            return { startRun: true };
        }
        return null;
    },

    cue(name, audio) {
        if (name === 'ram') {
            audio.sequence([[180, 0.05, 'sawtooth', 0.45], [320, 0.07, 'triangle', 0.4]]);
        } else if (name === 'wave') {
            audio.sequence([[540, 0.06, 'sine', 0.5], [260, 0.12, 'triangle', 0.4]]);
        } else if (name === 'ko') {
            audio.sequence([
                [440, 0.08, 'square', 0.5],
                [587, 0.09, 'square', 0.55],
                [880, 0.16, 'triangle', 0.55],
            ]);
        } else if (name === 'spike') {
            audio.tone(240, 0.06, 'square', 0.35);
        } else if (name === 'alarm') {
            audio.sequence([[190, 0.09, 'sawtooth', 0.5], [145, 0.14, 'sawtooth', 0.5]]);
        } else if (name === 'resync') {
            audio.sequence([[520, 0.05, 'sine', 0.35], [780, 0.08, 'sine', 0.4]]);
        }
    },
};

export function setPendingMode(mode) {
    pendingMode = mode === '2p' ? '2p' : '1p';
}

export function getActiveRun() {
    return activeRun;
}

export function getHudView() {
    return hudView;
}

export function getSceneView() {
    return sceneView;
}

export function resyncMatch() {
    resyncCurrentRun();
}
