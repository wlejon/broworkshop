// main.js — Stem Spatial Deck controller, live meters, spectral demo, native
// RAVE loading, FX pills, and window.__STEM_DECK hooks.

import { boot, ids, stats, fpsMeter, progressBar, frameLoop } from '/lib/kit/index.js';
import {
    STEM_META,
    STEM_NAMES,
    buildTrackFromDecoded,
    computeWaveBins,
    getOrSynthesizeTrack,
    planarToInterleaved,
} from '/app/tracks.js';
import { SPATIAL_PRESETS, createStemAudioEngine } from '/app/audio_engine.js';
import {
    probeModels,
    runHtdemucsSeparation,
    runSpectralSeparationDemo,
    runStemTimbreTransfer,
} from '/app/ml_bridge.js';
import { createSpatialStageCanvas, createWaveformLanesCanvas, formatAzimuth } from '/app/visuals.js';

const app = boot();
const el = ids(
    'badge-audio', 'badge-htdemucs', 'badge-rave',
    'btn-play', 'btn-stop', 'sel-track', 'btn-load-wav',
    'preset-arc', 'preset-360', 'preset-club', 'btn-orbit',
    'master-gain', 'master-val',
    'stage-canvas', 'wave-canvas', 'strips-list', 'track-meta',
    'sep-mode', 'btn-separate', 'btn-spectral-demo', 'sep-progress', 'sep-status',
    'sdr-drums', 'sdr-bass', 'sdr-other', 'sdr-vocals',
    'rave-stem', 'rave-model', 'btn-rave-apply', 'btn-rave-reset', 'rave-status',
    'tel-name', 'tel-pos', 'tel-az', 'tel-filt', 'tel-rms'
);

const sdrCells = {
    drums: el.sdrDrums,
    bass: el.sdrBass,
    other: el.sdrOther,
    vocals: el.sdrVocals,
};

const readouts = stats('#stats', {
    clock: 'time',
    spatial: 'stage',
    buses: 'buses',
    fps: 'fps',
});
const fps = fpsMeter();
const sepBar = progressBar('#sep-progress');

const engine = createStemAudioEngine();
const probe = probeModels();

const state = {
    track: null,
    selectedStem: 'vocals',
    preset: 'studio-arc',
    autoOrbit: false,
    orbitPhase: 0,
    separating: false,
    transforming: false,
    lastSeparation: null,
    lastTimbre: null,
};

// ── Populate model badges & RAVE dropdown ───────────────────────────────────

function initModelUi() {
    el.badgeAudio.textContent = 'broaudio 3D';
    el.badgeAudio.className = 'k-badge ok';

    if (probe.htdemucsReady) {
        el.badgeHtdemucs.textContent = 'HTDemucs: Ready';
        el.badgeHtdemucs.className = 'k-badge ok';
        el.sepStatus.textContent = 'htdemucs_ft weights detected. Run 4-stem or fast vocals neural separation.';
        el.sepStatus.className = 'compact-note ok';
    } else {
        el.badgeHtdemucs.textContent = 'HTDemucs: Studio Stems';
        el.badgeHtdemucs.className = 'k-badge warn';
        el.sepStatus.textContent =
            'htdemucs_ft weights absent (convert via brosoundml/tools/htdemucs_convert.py). Try Spectral Separation Demo below for live SDR!';
        el.sepStatus.className = 'compact-note warn';
    }

    el.raveModel.innerHTML = '';
    for (const m of probe.raveModels) {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.label;
        el.raveModel.appendChild(opt);
    }

    if (probe.detectedRaveCount > 0) {
        el.badgeRave.textContent = 'RAVE: ' + probe.detectedRaveCount + ' Local Models';
        el.badgeRave.className = 'k-badge ok';
        el.raveStatus.textContent = 'Detected ' + probe.detectedRaveCount + ' native RAVE checkpoints in brosoundml-data/rave.';
        el.raveStatus.className = 'compact-note ok';
    } else {
        el.badgeRave.textContent = 'RAVE: DSP Fallback';
        el.badgeRave.className = 'k-badge warn';
        el.raveStatus.textContent = 'Local RAVE weights absent; harmonic DSP shaper active for instant stem transform.';
    }
}

// ── Build 4 per-stem channel strips with live peak/RMS meters & FX pills ────

const stripRefs = {};

function fmtFilterHz(hz) {
    return hz >= 1000 ? (hz / 1000).toFixed(1) + 'k' : Math.round(hz) + 'Hz';
}

function buildChannelStrips() {
    el.stripsList.innerHTML = '';
    for (const name of STEM_NAMES) {
        const meta = STEM_META[name];
        const ch = engine.channels[name];

        const row = document.createElement('div');
        row.className = 'stem-strip' + (state.selectedStem === name ? ' selected' : '');
        row.dataset.stem = name;
        row.addEventListener('click', () => selectStem(name));

        // Left identity column: dot + name + FX pill + live RMS/peak meter
        const idCol = document.createElement('div');
        idCol.className = 'stem-id';

        const idRow = document.createElement('div');
        idRow.className = 'stem-id-row';

        const dot = document.createElement('span');
        dot.className = 'stem-dot';
        dot.style.background = meta.color;

        const label = document.createElement('span');
        label.className = 'stem-name';
        label.textContent = meta.label;

        const fxPill = document.createElement('span');
        fxPill.className = 'fx-pill';
        fxPill.id = 'fx-pill-' + name;
        fxPill.hidden = true;
        fxPill.textContent = 'FX';

        idRow.append(dot, label, fxPill);

        const meter = document.createElement('div');
        meter.className = 'strip-meter';
        const meterFill = document.createElement('div');
        meterFill.className = 'fill';
        meterFill.style.background = meta.color;
        const meterPeak = document.createElement('div');
        meterPeak.className = 'pk';
        meter.append(meterFill, meterPeak);

        idCol.append(idRow, meter);

        const btnS = document.createElement('button');
        btnS.className = 'stem-btn';
        btnS.id = 'btn-solo-' + name;
        btnS.textContent = 'S';
        btnS.title = 'Solo ' + meta.label;
        btnS.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleSolo(name);
        });

        const btnM = document.createElement('button');
        btnM.className = 'stem-btn';
        btnM.id = 'btn-mute-' + name;
        btnM.textContent = 'M';
        btnM.title = 'Mute ' + meta.label;
        btnM.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleMute(name);
        });

        // Gain slider
        const gainWrap = document.createElement('div');
        gainWrap.className = 'mini-ctrl';
        const gainLbl = document.createElement('span');
        const gainVal = document.createElement('b');
        gainVal.textContent = Math.round(ch.gain * 100) + '%';
        gainLbl.textContent = 'Gain ';
        gainLbl.appendChild(gainVal);
        const gainRange = document.createElement('input');
        gainRange.type = 'range';
        gainRange.id = 'gain-' + name;
        gainRange.min = '0';
        gainRange.max = '1.3';
        gainRange.step = '0.02';
        gainRange.value = String(ch.gain);
        gainRange.addEventListener('input', () => {
            const v = parseFloat(gainRange.value);
            engine.setStemGain(name, v);
            gainVal.textContent = Math.round(v * 100) + '%';
        });
        gainWrap.appendChild(gainLbl);
        gainWrap.appendChild(gainRange);

        // Lowpass filter slider (log-mapped 0..1 -> 220..18000 Hz)
        const filtWrap = document.createElement('div');
        filtWrap.className = 'mini-ctrl';
        const filtLbl = document.createElement('span');
        const filtVal = document.createElement('b');
        filtVal.textContent = fmtFilterHz(ch.filterHz);
        filtLbl.textContent = 'LPF ';
        filtLbl.appendChild(filtVal);
        const filtRange = document.createElement('input');
        filtRange.type = 'range';
        filtRange.id = 'filt-' + name;
        filtRange.min = '0';
        filtRange.max = '1';
        filtRange.step = '0.01';
        filtRange.value = '1';
        filtRange.addEventListener('input', () => {
            const t = parseFloat(filtRange.value);
            const hz = 220 * Math.pow(18000 / 220, t);
            engine.setStemFilter(name, hz);
            filtVal.textContent = fmtFilterHz(hz);
        });
        filtWrap.appendChild(filtLbl);
        filtWrap.appendChild(filtRange);

        row.append(idCol, btnS, btnM, gainWrap, filtWrap);
        el.stripsList.appendChild(row);
        stripRefs[name] = { row, fxPill, meterFill, meterPeak, btnS, btnM, gainRange, gainVal, filtRange, filtVal };
    }
}

function syncStripFxBadges() {
    if (!state.track) return;
    for (const name of STEM_NAMES) {
        const ref = stripRefs[name];
        const st = state.track.stems[name];
        if (!ref || !st) continue;
        const active = !!(st.timbre);
        ref.row.classList.toggle('fx-active', active);
        ref.fxPill.hidden = !active;
        if (active) {
            ref.fxPill.textContent = st.timbreTag || 'FX';
        }
    }
}

function updateStripMeters() {
    for (const name of STEM_NAMES) {
        const ref = stripRefs[name];
        const ch = engine.channels[name];
        if (!ref || !ch) continue;
        const rmsPct = Math.max(0, Math.min(100, Math.round(ch.rms * 100)));
        const pkPct = Math.max(0, Math.min(98, Math.round(ch.peak * 100)));
        ref.meterFill.style.width = rmsPct + '%';
        ref.meterPeak.style.left = pkPct + '%';
    }
}

function selectStem(name) {
    if (!STEM_META[name]) return;
    state.selectedStem = name;
    for (const s of STEM_NAMES) {
        if (stripRefs[s]) stripRefs[s].row.classList.toggle('selected', s === name);
    }
    el.raveStem.value = name;
    updateTelemetry();
}

function toggleSolo(name) {
    const ch = engine.channels[name];
    engine.setStemSolo(name, !ch.solo);
    stripRefs[name].btnS.classList.toggle('solo-on', ch.solo);
}

function toggleMute(name) {
    const ch = engine.channels[name];
    engine.setStemMute(name, !ch.muted);
    stripRefs[name].btnM.classList.toggle('mute-on', ch.muted);
}

// ── Spatial presets & auto-orbit ────────────────────────────────────────────

function applyPreset(presetKey) {
    const preset = SPATIAL_PRESETS[presetKey];
    if (!preset) return;
    state.preset = presetKey;
    state.autoOrbit = false;
    stageCanvas.clearTrails();
    el.btnOrbit.classList.remove('active');
    for (const name of STEM_NAMES) {
        const p = preset.positions[name];
        engine.setStemPos(name, p.x, p.z);
    }
    el.presetArc.classList.toggle('active', presetKey === 'studio-arc');
    el.preset360.classList.toggle('active', presetKey === 'surround-360');
    el.presetClub.classList.toggle('active', presetKey === 'live-club');
    updateTelemetry();
}

function setAutoOrbit(on) {
    state.autoOrbit = !!on;
    el.btnOrbit.classList.toggle('active', state.autoOrbit);
    if (state.autoOrbit) {
        el.presetArc.classList.remove('active');
        el.preset360.classList.remove('active');
        el.presetClub.classList.remove('active');
    } else {
        stageCanvas.clearTrails();
    }
}

// ── Track loading ───────────────────────────────────────────────────────────

function clearSdrCells() {
    for (const s of STEM_NAMES) {
        sdrCells[s].textContent = '—';
    }
}

function selectTrack(trackId, keepPlaying = false) {
    const track = getOrSynthesizeTrack(trackId);
    state.track = track;
    el.selTrack.value = track.id;
    engine.loadTrack(track, keepPlaying);
    clearSdrCells();
    syncStripFxBadges();
    el.trackMeta.textContent =
        track.name + ' · ' + track.bpm + ' BPM · ' + track.duration.toFixed(1) + 's · synth ' +
        track.synthMs.toFixed(0) + ' ms';
    syncTransportUi();
    app.status.ok('loaded ' + track.name + ' (4 stems ready)');
}

function syncTransportUi() {
    el.btnPlay.textContent = engine.playing ? 'Pause' : 'Play';
    el.btnPlay.classList.toggle('active', engine.playing);
}

// ── HTDemucs, Spectral Separation Demo & RAVE actions ───────────────────────

function applySeparationResult(res) {
    sepBar.set(1);
    for (const name of res.names) {
        const out = res.stems[name];
        if (!out) continue;
        state.track.stems[name].planar = out.planar;
        state.track.stems[name].interleaved = out.interleaved;
        state.track.stems[name].bins = out.bins;
        state.track.stems[name].source = res.backend || 'htdemucs';
        state.track.stems[name].timbre = null;
        state.track.stems[name].timbreTag = null;
        engine.replaceStemClip(name, out.interleaved, state.track.sampleRate);
        if (res.sdr && typeof res.sdr[name] === 'number') {
            const val = res.sdr[name];
            sdrCells[name].textContent = (val >= 0 ? '+' : '') + val.toFixed(1) + ' dB';
        }
    }
    syncStripFxBadges();
}

function triggerSeparation() {
    if (state.separating || !state.track) return;
    const mode = el.sepMode.value;
    state.separating = true;
    el.btnSeparate.disabled = true;
    sepBar.set(0.05);

    runHtdemucsSeparation(probe, state.track, mode, {
        onProgress: (frac, msg) => {
            sepBar.set(frac);
            el.sepStatus.textContent = msg;
            el.sepStatus.className = 'compact-note';
        },
        onDone: (res) => {
            state.separating = false;
            state.lastSeparation = res;
            el.btnSeparate.disabled = false;
            if (!res.ok) {
                sepBar.set(0);
                el.sepStatus.textContent = res.reason + (res.hint ? ' ' + res.hint : '');
                el.sepStatus.className = 'compact-note warn';
                app.status.warn(res.unavailable ? 'HTDemucs weights missing — Spectral Demo ready' : 'HTDemucs error');
                return;
            }
            applySeparationResult(res);
            el.sepStatus.textContent =
                'HTDemucs separated ' + res.names.length + ' stem(s) on ' + res.device + ' in ' + res.elapsedMs.toFixed(0) + ' ms.';
            el.sepStatus.className = 'compact-note ok';
            app.status.ok('HTDemucs separation complete');
        },
    });
}

function triggerSpectralDemo() {
    if (!state.track) return;
    sepBar.set(0.35);
    const res = runSpectralSeparationDemo(state.track);
    state.lastSeparation = res;
    applySeparationResult(res);
    el.sepStatus.textContent =
        'Spectral demo separated master mix into 4 stems in ' + res.elapsedMs.toFixed(0) + ' ms (live dB SDR vs ground truth).';
    el.sepStatus.className = 'compact-note ok';
    app.status.ok('Spectral separation demo complete');
    return res;
}

function triggerTimbreTransform(opts) {
    if (!state.track || state.transforming) return;
    const o = opts || {};
    const stemName = o.stem || el.raveStem.value;
    const modelId = o.modelId || el.raveModel.value;
    const baseInfo = probe.raveModels.find((m) => m.id === modelId) || probe.raveModels[0];
    if (!baseInfo) return;
    const modelInfo = o.forceDsp ? Object.assign({}, baseInfo, { neuralAvailable: false }) : baseInfo;

    state.transforming = true;
    el.btnRaveApply.disabled = true;
    el.raveStatus.textContent =
        (modelInfo.neuralAvailable ? 'Running RAVE ' : 'Applying DSP ') + modelInfo.label + ' on ' + stemName + '…';

    runStemTimbreTransfer(modelInfo, state.track, stemName, {
        onDone: (res) => {
            state.transforming = false;
            el.btnRaveApply.disabled = false;
            state.lastTimbre = res;
            if (!res.ok) {
                el.raveStatus.textContent = res.reason || 'Timbre transfer failed';
                el.raveStatus.className = 'compact-note warn';
                return;
            }
            const st = state.track.stems[stemName];
            st.planar = res.planar;
            st.interleaved = res.interleaved;
            st.bins = res.bins;
            st.timbre = res.label;
            st.timbreTag = res.shortTag || (res.backend === 'rave-neural' ? 'RAVE' : 'FX');
            engine.replaceStemClip(stemName, res.interleaved, state.track.sampleRate);
            syncStripFxBadges();
            el.raveStatus.textContent = res.note + ' (' + res.elapsedMs.toFixed(0) + ' ms)';
            el.raveStatus.className = res.backend === 'rave-neural' ? 'compact-note ok' : 'compact-note';
            app.status.ok('Transformed ' + stemName + ' → ' + res.label);
        },
    });
}

function restoreStemDry(stemName) {
    if (!state.track) return;
    const target = stemName || el.raveStem.value;
    const st = state.track.stems[target];
    if (!st) return;
    st.planar = new Float32Array(st.originalPlanar);
    st.interleaved = planarToInterleaved(st.planar, state.track.frames);
    st.bins = computeWaveBins(st.planar, state.track.frames, 160);
    st.timbre = null;
    st.timbreTag = null;
    st.source = state.track.isCustomWav ? 'band-split' : 'synth';
    engine.replaceStemClip(target, st.interleaved, state.track.sampleRate);
    syncStripFxBadges();
    el.raveStatus.textContent = 'Restored dry ' + target + ' stem.';
    el.raveStatus.className = 'compact-note';
}

function loadCustomWav() {
    if (typeof showOpenFileDialog !== 'function') {
        app.status.warn('Native file dialog unavailable in headless mode');
        return;
    }
    const path = showOpenFileDialog('Audio files|wav,flac,mp3,ogg');
    if (!path) return;
    try {
        const dec = engine.decodeWavFile(path);
        if (!dec || !dec.samples || !dec.numFrames) {
            app.status.error('Could not decode audio file');
            return;
        }
        const base = String(path).replace(/\\/g, '/').split('/').pop();
        const track = buildTrackFromDecoded(base, dec.samples, dec.channels || 1, dec.sampleRate, dec.numFrames);
        state.track = track;
        engine.loadTrack(track, false);
        clearSdrCells();
        syncStripFxBadges();
        el.trackMeta.textContent = base + ' · ' + track.duration.toFixed(1) + 's · ' + track.sampleRate + ' Hz';
        syncTransportUi();
        app.status.ok('Loaded ' + base);
    } catch (err) {
        app.status.error('WAV load error: ' + String((err && err.message) || err));
    }
}

// ── Telemetry & render loop ─────────────────────────────────────────────────

function updateTelemetry() {
    const name = state.selectedStem;
    const ch = engine.channels[name];
    const meta = STEM_META[name];
    el.telName.textContent = meta.label;
    el.telName.style.color = meta.color;
    el.telPos.textContent =
        (ch.x >= 0 ? '+' : '') + ch.x.toFixed(1) + 'm, ' + (ch.z >= 0 ? '+' : '') + ch.z.toFixed(1) + 'm';
    const dist = Math.hypot(ch.x, ch.z);
    el.telAz.textContent = formatAzimuth(ch.x, ch.z) + ' · ' + dist.toFixed(1) + 'm';
    el.telFilt.textContent = fmtFilterHz(ch.filterHz);
    const db = ch.rms > 0.001 ? (20 * Math.log10(ch.rms)).toFixed(1) + ' dB' : '-∞ dB';
    el.telRms.textContent = db;
}

const stageCanvas = createSpatialStageCanvas(el.stageCanvas, engine, {
    onSelectStem: (s) => selectStem(s),
    onDragStart: () => setAutoOrbit(false),
    onMoveStem: () => updateTelemetry(),
});

const waveCanvas = createWaveformLanesCanvas(el.waveCanvas, engine, {
    getTrack: () => state.track,
    onSelectStem: (s) => selectStem(s),
});

// ── Wire toolbar & side controls ────────────────────────────────────────────

el.btnPlay.addEventListener('click', () => {
    if (engine.playing) engine.pause();
    else engine.play();
    syncTransportUi();
});
el.btnStop.addEventListener('click', () => {
    engine.stop();
    syncTransportUi();
});
el.selTrack.addEventListener('change', () => selectTrack(el.selTrack.value, true));
el.btnLoadWav.addEventListener('click', loadCustomWav);

el.presetArc.addEventListener('click', () => applyPreset('studio-arc'));
el.preset360.addEventListener('click', () => applyPreset('surround-360'));
el.presetClub.addEventListener('click', () => applyPreset('live-club'));
el.btnOrbit.addEventListener('click', () => setAutoOrbit(!state.autoOrbit));

el.masterGain.addEventListener('input', () => {
    const v = parseFloat(el.masterGain.value);
    engine.setMasterGain(v);
    el.masterVal.textContent = Math.round(v * 100) + '%';
});

el.btnSeparate.addEventListener('click', triggerSeparation);
el.btnSpectralDemo.addEventListener('click', triggerSpectralDemo);
el.btnRaveApply.addEventListener('click', () => triggerTimbreTransform());
el.btnRaveReset.addEventListener('click', () => restoreStemDry());

window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (e.key === ' ') {
        e.preventDefault();
        if (engine.playing) engine.pause();
        else engine.play();
        syncTransportUi();
    }
});

// ── Boot sequence ───────────────────────────────────────────────────────────

initModelUi();
buildChannelStrips();
selectTrack('neon-breakbeat', false);
applyPreset('studio-arc');
selectStem('vocals');

let totalTime = 0;
frameLoop((dt) => {
    totalTime += dt;
    if (state.autoOrbit) {
        state.orbitPhase += dt * 0.65;
        const radii = { drums: 2.8, bass: 1.9, other: 3.6, vocals: 3.1 };
        const speeds = { drums: 0.7, bass: -0.45, other: 1.0, vocals: -0.85 };
        for (let i = 0; i < STEM_NAMES.length; i++) {
            const name = STEM_NAMES[i];
            const ang = state.orbitPhase * speeds[name] + i * (Math.PI * 0.5);
            engine.setStemPos(name, Math.cos(ang) * radii[name], Math.sin(ang) * radii[name]);
        }
    }

    engine.tick(dt);
    stageCanvas.draw(state.selectedStem, state.autoOrbit, totalTime, state.track);
    waveCanvas.draw(state.track, state.selectedStem);
    updateStripMeters();
    updateTelemetry();

    const dur = state.track ? state.track.duration : 0;
    readouts.set({
        clock: engine.playheadSec.toFixed(1) + 's / ' + dur.toFixed(1) + 's',
        spatial: state.autoOrbit ? 'Auto-Orbit' : SPATIAL_PRESETS[state.preset].label,
        buses: '4 active',
        fps: fps.tick().toFixed(0),
    });
});

// ── Expose test & inspection surface ────────────────────────────────────────

window.__STEM_DECK = {
    state,
    probe,
    engine,
    selectTrack: (id) => selectTrack(id, false),
    play: () => { engine.play(); syncTransportUi(); },
    pause: () => { engine.pause(); syncTransportUi(); },
    stop: () => { engine.stop(); syncTransportUi(); },
    seek: (sec) => engine.seek(sec),
    setStemPos: (s, x, z) => { engine.setStemPos(s, x, z); updateTelemetry(); },
    setStemGain: (s, g) => {
        engine.setStemGain(s, g);
        if (stripRefs[s]) {
            stripRefs[s].gainRange.value = String(g);
            stripRefs[s].gainVal.textContent = Math.round(g * 100) + '%';
        }
    },
    setStemFilter: (s, hz) => {
        engine.setStemFilter(s, hz);
        if (stripRefs[s]) stripRefs[s].filtVal.textContent = fmtFilterHz(hz);
        updateTelemetry();
    },
    toggleSolo,
    toggleMute,
    applyPreset,
    setAutoOrbit,
    runSeparation: triggerSeparation,
    runSpectralDemo: triggerSpectralDemo,
    runTimbre: (opts) => triggerTimbreTransform(opts),
    restoreStem: restoreStemDry,
    getMetrics: () => ({
        trackId: state.track ? state.track.id : null,
        duration: state.track ? state.track.duration : 0,
        playing: engine.playing,
        playheadSec: engine.playheadSec,
        selectedStem: state.selectedStem,
        preset: state.preset,
        autoOrbit: state.autoOrbit,
        htdemucsReady: probe.htdemucsReady,
        detectedRaveCount: probe.detectedRaveCount,
        lastSdr: state.lastSeparation && state.lastSeparation.sdr ? state.lastSeparation.sdr : null,
        stems: STEM_NAMES.map((n) => ({
            name: n,
            x: engine.channels[n].x,
            z: engine.channels[n].z,
            gain: engine.channels[n].gain,
            muted: engine.channels[n].muted,
            solo: engine.channels[n].solo,
            filterHz: engine.channels[n].filterHz,
            rms: engine.channels[n].rms,
            peak: engine.channels[n].peak,
            timbre: state.track ? state.track.stems[n].timbre : null,
            timbreTag: state.track ? state.track.stems[n].timbreTag : null,
            source: state.track ? state.track.stems[n].source : null,
        })),
    }),
};
