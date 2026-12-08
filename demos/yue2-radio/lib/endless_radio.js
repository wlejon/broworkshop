// Endless Flow controller over upgraded bro.music YuE2Endless.
//
// Provides continuous, seamless instrumental & wordless-vocalise music:
//   - Live Energy (~1 s) & Live Style/Vibe Transitions (6-16 s with ETA)
//   - Optional ABC Score Lock for beat-matched measured bridges
//   - Timed Journey / Path scheduling (setPath)
//   - Live Parallel Branching (branch / commitBranch / discardBranch)
//   - 3-minute rolling audio retention + 1-click 24-bit Clip & Save (saveClip)

import { PROGRAM_RATE } from "./player.js";
import { endlessVocaliseSheet } from "./vocalise.js";
import { saveDir, savePathFor, exportPrefs } from "./takes.js";
import { spacePhrase, surfaceHints } from "./palettes.js";
import { composeWorldStyle } from "./director.js";

const KEEP_SECONDS = 180;

export const BRANCH_PRESETS = [
    { id: 'darker',  label: 'Nocturnal & Deep', add: 'dark melancholic minor chords, deep bass, moody atmospheric pads', knobs: { valence: -0.9, timbre: -0.6, energy: -0.2 } },
    { id: 'drive',   label: 'Locked Groove',    add: 'tight syncopated pocket drums, punchy bassline, driving rhythmic groove', knobs: { groove: 0.75, percussion: 2.5, energy: 0.4, density: 0.35 } },
    { id: 'strip',   label: 'Organic Acoustic', add: 'unplugged intimate acoustic guitar, upright bass, felt piano, warm close room', knobs: { electronic: -1.1, density: -0.75, groove: -0.4, energy: -0.3 } },
    { id: 'synth',   label: 'Analog Synth Wash', add: 'analog synthesizers, wide chorus pads, shimmering arpeggios, lush hall reverb', knobs: { electronic: 1.1, timbre: 0.3, density: 0.4 } },
];

export function createEndlessRadio(deps) {
    let st = null, stopping = false;
    let playhead = 0, emitted = 0;
    let currentStyle = '', currentTag = '', currentScore = null, currentVocalise = null;
    let plannedEta = null;          // { tag, sample, seconds }
    let branches = [];              // [{ id, tag, style, fork, sampled, rendered, committing }]
    let journey = [];               // user-staged upcoming waypoints [{ tag, style, atMin }]
    let lastSave = null;            // { state, path, title, seconds }
    let seed = (Date.now() & 0x7fffffff) >>> 0;
    const takenStems = new Set();

    const notify = () => { if (deps.onChange) deps.onChange(); };

    function stationTarget(station, overrides) {
        const o = overrides || {};
        const style = o.style != null ? o.style : buildStationStyle(station);
        const vocalise = o.vocalise !== undefined
            ? o.vocalise
            : (station.vocalMode === 'instrumental' ? null : endlessVocaliseSheet(station.vocaliseStyle || 'ethereal', seed++));
        return {
            style,
            score: o.score !== undefined ? o.score : currentScore,
            vocalise,
            knobs: Object.assign({}, station.knobs, o.knobs || {}),
            tag: o.tag || station.name || 'Flow',
        };
    }

    function buildStationStyle(preset) {
        const comp = composeWorldStyle(preset);
        const parts = [
            comp.baseTags,
            spacePhrase(preset.space),
            ...surfaceHints(preset.knobs),
            preset.promptMode !== 'override' && preset.promptText ? preset.promptText.trim() : '',
            ...comp.exPhrases,
            preset.vocalMode === 'wordless' ? 'wordless vocal pads, ethereal voice' : (preset.vocalMode === 'instrumental' ? 'instrumental' : ''),
            preset.bpm ? Math.round((preset.bpm[0] + preset.bpm[1]) / 2) + ' bpm' : '',
        ].filter(Boolean);
        return parts.join(', ') || 'warm analog downtempo, Rhodes piano, subtle drums, pads, instrumental';
    }

    function start(customTarget) {
        const { yue, vae } = deps.models();
        if (!yue || !vae) { deps.status.warn('Load YuE2 and VAE models first'); return false; }
        if (st) return true;
        if (!deps.canStart()) { deps.status.warn('Stop the active stream or job first'); return false; }

        const station = deps.station();
        const target = stationTarget(station, customTarget);
        currentStyle = target.style;
        currentTag = target.tag;
        currentScore = target.score || null;
        currentVocalise = target.vocalise || null;
        plannedEta = null; branches = []; lastSave = null; playhead = 0; emitted = 0;

        deps.player.reset(4.5);
        try {
            st = yue.endless({
                vae,
                target,
                keepSeconds: KEEP_SECONDS,
                maxBranches: 2,
                chunkFrames: 250,
                memory: 250,
                changeMode: 'auto',
                odeSteps: 24,
                seed: ++seed,
                emitLeadSeconds: 0.75,
                decodeLeadSeconds: 4,
                aheadSeconds: 14,
                onAudio: (c) => { try { deps.player.push(c); } catch (e) { deps.log.add('flow audio: ' + e.message, 'err'); } },
                onEvent,
                onDone,
            });
        } catch (e) {
            st = null;
            deps.status.error('Endless Flow: ' + e.message);
            deps.log.add('Endless Flow: ' + e.message, 'err');
            return false;
        }
        stopping = false;
        deps.status.ok('Endless Flow live · ' + target.tag);
        deps.log.add('Endless Flow started: ' + target.style, 'ok');
        deps.onRunning(true);
        notify();
        return true;
    }

    function stop() {
        if (!st || stopping) return;
        stopping = true;
        st.stop();
        deps.log.add('Endless Flow stopping…');
        notify();
    }

    function onDone(info) {
        st = null; stopping = false; branches = []; plannedEta = null;
        deps.player.stop();
        if (info && info.error) { deps.status.error('Flow: ' + info.error); deps.log.add('Flow: ' + info.error, 'err'); }
        else { deps.status.ok('Endless Flow stopped'); deps.log.add('Endless Flow stopped'); }
        deps.onRunning(false);
        notify();
    }

    function onEvent(e) {
        switch (e.kind) {
            case 'planned':
                plannedEta = { tag: e.tag || 'target', sample: e.sample, seconds: e.seconds };
                deps.log.add('Flow transition "' + (e.tag || 'vibe') + '" lands at ' + fmtClock(e.seconds));
                break;
            case 'styleChange':
                deps.log.add('Flow shifted (' + e.text + ') → "' + (e.tag || currentTag) + '"', 'ok');
                break;
            case 'branch':
                deps.log.add('Branch #' + e.branch + ' "' + (e.tag || '') + '" building from chunk ' + e.chunk);
                break;
            case 'committed':
                deps.log.add('Committed branch #' + e.branch + (e.value ? ' (' + e.value.toFixed(1) + 's fade)' : ' (seamless)'), 'ok');
                break;
            case 'discarded':
                deps.log.add('Discarded branch #' + e.branch);
                break;
            case 'breakWarning':
                deps.log.add('Flow steer warning (norm ' + e.value.toFixed(2) + ')', 'warn');
                break;
            case 'saved':
                if (e.value >= 0) {
                    lastSave = { state: 'saved', path: e.text, seconds: e.seconds, title: lastSave ? lastSave.title : 'Flow Clip' };
                    deps.log.add('Saved Flow clip (' + e.seconds.toFixed(0) + 's) → ' + e.text, 'ok');
                    deps.status.ok('Saved Flow clip (' + e.seconds.toFixed(0) + 's)');
                    if (deps.onSaved) deps.onSaved({ wavPath: e.text, title: lastSave.title, wantStems: !!exportPrefs().autoStems });
                } else {
                    lastSave = { state: 'failed', path: '', seconds: 0, text: e.text };
                    deps.log.add('Flow save failed: ' + e.text, 'err');
                    deps.status.error('Save clip failed: ' + e.text);
                }
                break;
            case 'error':
                deps.log.add('Flow error: ' + e.text, 'err');
                break;
        }
        notify();
    }

    function steerNow(patch) {
        if (!st) return;
        const station = deps.station();
        const t = Object.assign({}, patch);
        if (t.style != null) currentStyle = t.style;
        if (t.tag != null) currentTag = t.tag;
        if (t.score !== undefined) currentScore = t.score;
        if (t.vocalise !== undefined) currentVocalise = t.vocalise;
        if (!t.knobs) t.knobs = Object.assign({}, station.knobs);
        st.setTarget(t);
        notify();
    }

    function setKnob(name, value) {
        const station = deps.station();
        station.knobs[name] = value;
        if (!st) return;
        st.setKnobs({ [name]: value });
        notify();
    }

    function setScoreLock(abc) {
        currentScore = abc && abc.trim() ? abc.trim() : null;
        if (st) st.setScore(currentScore);
        deps.log.add(currentScore ? 'Flow score locked (beat-matched bridges enabled)' : 'Flow score lock cleared');
        notify();
    }

    function setVocaliseMode(styleName) {
        currentVocalise = styleName === 'instrumental' ? null : endlessVocaliseSheet(styleName, ++seed);
        if (st) st.setTarget({ vocalise: currentVocalise, tag: styleName === 'instrumental' ? 'Instrumental' : ('Wordless · ' + styleName) });
        notify();
    }

    function openBranch(presetOrTarget) {
        if (!st) { deps.status.warn('Start Endless Flow first'); return -1; }
        const station = deps.station();
        const style = presetOrTarget.style || (currentStyle ? currentStyle + ', ' + presetOrTarget.add : presetOrTarget.add);
        const id = st.branch({
            style,
            tag: presetOrTarget.label || presetOrTarget.tag || 'Branch',
            knobs: Object.assign({}, station.knobs, presetOrTarget.knobs || {}),
        });
        notify();
        return id;
    }

    function commitBranch(id) { if (st) { st.commitBranch(id); notify(); } }
    function discardBranch(id) { if (st) { st.discardBranch(id); notify(); } }

    function applyJourney(entries) {
        journey = entries.slice();
        if (!st) return;
        const nowSec = playhead / PROGRAM_RATE;
        const path = journey.map((w) => ({
            style: w.style,
            tag: w.tag || 'Waypoint',
            at: Math.max(nowSec + 15, nowSec + (w.inSec || 30)),
        }));
        st.setPath(path);
        deps.log.add('Scheduled ' + path.length + ' flow waypoint(s)', 'ok');
        notify();
    }

    function saveClip(seconds, title) {
        if (!st) { deps.status.warn('Start Endless Flow first'); return; }
        const dir = saveDir();
        try { require('node:fs').mkdirSync(dir, { recursive: true }); } catch (e) {
            deps.status.error('Cannot create save folder: ' + e.message); return;
        }
        const label = (title || currentTag || 'Flow') + ' ' + Math.round(seconds) + 's';
        const { stem, wav } = savePathFor(dir, label, takenStems);
        takenStems.add(stem);
        const bits = exportPrefs().bits || 24;
        lastSave = { state: 'saving', path: wav, title: label, seconds };
        st.saveClip(seconds, wav, { bits });
        deps.log.add('Clipping last ' + Math.round(seconds) + 's (' + bits + '-bit) → ' + wav);
        notify();
    }

    function tick() {
        if (!st) return;
        const ph = deps.player.tick();
        st.setPlayhead(ph);
        const s = st.stats;
        playhead = s.playhead;
        emitted = s.emitted;
        branches = s.branches || [];
        if (plannedEta && playhead >= plannedEta.sample) plannedEta = null;
    }

    function snapshot() {
        const s = st ? st.stats : null;
        return {
            running: !!st,
            stopping,
            paused: deps.player.paused,
            playhead,
            emitted,
            currentStyle,
            currentTag,
            scoreLocked: !!currentScore,
            vocaliseOn: !!currentVocalise,
            plannedEta,
            etaRemaining: plannedEta ? Math.max(0, (plannedEta.sample - playhead) / PROGRAM_RATE) : 0,
            branches,
            chunks: s ? s.chunks : [],
            aheadSeconds: s ? s.aheadSeconds : 0,
            playingChunk: s ? s.playing : 0,
            lastSave,
        };
    }

    return {
        start, stop, tick, snapshot,
        steerNow, setKnob, setScoreLock, setVocaliseMode,
        openBranch, commitBranch, discardBranch, applyJourney, saveClip,
        buildStationStyle,
        get running() { return !!st; },
    };
}

function fmtClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
