// main.js — wires Physical Audio Foundry DOM controls, keyboard shortcuts,
// live telemetry HUD, and deterministic bro.ear spectrogram display.

import {
    lab, startLab, onTick,
    dropMaterial, buildWall, smashWall, triggerAvalanche,
    ringBeacon, setEnvironment, setBarrier, setSpatialMode,
    resetArena, beginCapture,
} from "/app/lab.js";
import { setSoundMode, track } from "/app/reference_ab.js";

const $ = (id) => document.getElementById(id);

startLab('#stage');

function setActive(ids, activeId) {
    for (const id of ids) {
        const el = $(id);
        if (el) el.classList.toggle('active', id === activeId);
    }
}

for (const btn of document.querySelectorAll('button[data-mat]')) {
    btn.addEventListener('click', () => {
        const mat = btn.getAttribute('data-mat');
        const body = dropMaterial(mat);
        if (mat === 'stone') track(body);
    });
}

const stoneIds = ['stone-game', 'stone-ref'];
$('stone-game').addEventListener('click', () => { setSoundMode('game'); setActive(stoneIds, 'stone-game'); });
$('stone-ref').addEventListener('click', () => {
    const btn = $('stone-ref');
    btn.textContent = 'Rendering…';
    // Let the label paint before the reference clips render (a couple of seconds).
    setTimeout(() => {
        setSoundMode('reference');
        btn.textContent = 'Physics Reference';
        setActive(stoneIds, 'stone-ref');
    }, 30);
});

$('btn-wall-concrete').addEventListener('click', () => buildWall('concrete'));
$('btn-wall-glass').addEventListener('click', () => buildWall('glass'));
$('btn-smash').addEventListener('click', () => smashWall());
$('btn-avalanche').addEventListener('click', () => triggerAvalanche());
$('btn-beacon').addEventListener('click', () => ringBeacon(1.1));
$('btn-reset').addEventListener('click', () => resetArena());

const envIds = ['env-open', 'env-canyon', 'env-interior'];
$('env-open').addEventListener('click', () => { setEnvironment('open'); setActive(envIds, 'env-open'); });
$('env-canyon').addEventListener('click', () => { setEnvironment('street_canyon'); setActive(envIds, 'env-canyon'); });
$('env-interior').addEventListener('click', () => { setEnvironment('interior'); setActive(envIds, 'env-interior'); });

const barIds = ['bar-off', 'bar-corner', 'bar-full'];
$('bar-off').addEventListener('click', () => { setBarrier('off'); setActive(barIds, 'bar-off'); });
$('bar-corner').addEventListener('click', () => { setBarrier('corner'); setActive(barIds, 'bar-corner'); });
$('bar-full').addEventListener('click', () => { setBarrier('full'); setActive(barIds, 'bar-full'); });

const spIds = ['sp-hrtf', 'sp-shadow'];
$('sp-hrtf').addEventListener('click', () => { setSpatialMode('hrtf'); setActive(spIds, 'sp-hrtf'); });
$('sp-shadow').addEventListener('click', () => { setSpatialMode('head_shadow'); setActive(spIds, 'sp-shadow'); });

$('btn-analyze').addEventListener('click', () => {
    $('ear-readout').textContent = 'Capturing physics excitations...';
    beginCapture({ duration: 1.0, frames: 48, label: 'steel+concrete' }, (res) => {
        updateEarReadout(res.meas, res.cap ? res.cap.events.length : 0);
    });
    dropMaterial('steel', { exact: true });
    dropMaterial('concrete', { exact: true });
});

function updateEarReadout(m, evCount) {
    const el = $('ear-readout');
    if (!el || !m) return;
    const lufs = m.loudness != null ? m.loudness.toFixed(1) : 'n/a';
    const ring = m.ringing ? m.ringing.ringScore.toFixed(2) : '0.00';
    el.textContent =
        `events=${evCount} | centroid=${m.centroidHz.toFixed(0)} Hz | ` +
        `tail=${m.tailTime.toFixed(2)}s | ring=${ring} | loudness=${lufs} LUFS`;
}

onTick(() => {
    const st = bro.audio.stats();
    const ac = bro.audio.acousticsStats();
    const tl = bro.audio.timelineStats();
    const av = lab.avalanche ? lab.avalanche.stats() : { stream: null, occ: null };
    const lim = lab.ctx ? lab.ctx.getLimiterStats() : null;

    $('t-voices').textContent = `${st.activeVoices} / 32`;
    $('t-virtual').textContent = String(st.virtualEmitters);
    $('t-clusters').textContent = String(st.clusteredVoices);
    $('t-cpu').textContent = `${(st.estimatedCpuLoad * 100).toFixed(1)}%`;

    $('t-env').textContent = ac.environment;
    $('t-reverb').textContent = ac.reverbSend.toFixed(2);
    $('t-occ').textContent = ac.meanOcclusion.toFixed(2);
    $('t-diff').textContent = `${ac.diffractedEmitters} (${ac.meanDiffractionDeltaM.toFixed(2)}m)`;
    $('t-taps').textContent = String(ac.activeReflectionTaps);
    $('t-rays').textContent = String(ac.raysCastLastFrame);

    $('t-gpu').textContent = av.stream ? String(av.stream.harvestedBatches) : 'cpu';
    $('t-vox').textContent = av.occ ? String(av.occ.occupiedCells) : '0';
    $('t-late').textContent = String(tl.pipelineLateEvents);
    $('t-lim').textContent = lim ? `${lim.peakReductionDb.toFixed(1)} dB` : '0.0 dB';
});

window.addEventListener('keydown', (e) => {
    if (e.key === '1') dropMaterial('steel');
    else if (e.key === '2') dropMaterial('sheet_metal');
    else if (e.key === '3') dropMaterial('glass');
    else if (e.key === '4') dropMaterial('concrete');
    else if (e.key === '5') dropMaterial('wood');
    else if (e.key === '6') dropMaterial('stone');
    else if (e.key === 'w' || e.key === 'W') smashWall();
    else if (e.key === 'a' || e.key === 'A') triggerAvalanche();
    else if (e.key === 'g' || e.key === 'G') ringBeacon(1.1);
    else if (e.key === 'r' || e.key === 'R') resetArena();
});
