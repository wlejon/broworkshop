// Live Endless Flow controller over upgraded bro.music YuE2Endless.
//
// Tuned for low-latency interactive map morphing:
//   - 5 s chunks (125 frames), retarget=true, aheadSeconds=5 -> map drags morph
//     smoothly into the live audio in ~3-6 s without ever stopping playback
//   - Live Energy (VAE latent shift, heard once the 1.5 s handed-out lead plays)
//   - chunkData=true captures live codec tokens so "⊕ Pin Sound" works mid-stream
//   - Tracks onAirCoords vs targetCoords + plannedEta for the map's live halo
//   - Optional ABC Score Lock, Parallel Branches, and 1-click 24-bit Clip & Save

import { PROGRAM_RATE, PROGRAM_LEAD_SECONDS, PROGRAM_RING_SECONDS } from "./player.js";
import { endlessVocaliseSheet } from "./vocalise.js";
import { saveDir, savePathFor, exportPrefs } from "./takes.js";
import { randomCoords } from "./embed_surface.js";

const KEEP_SECONDS = 180;

export const BRANCH_PRESETS = [
    { id: 'rand',   label: 'Random Atlas Jump', kind: 'random' },
    { id: 'flip12', label: 'Opposite Corner',   kind: 'flip12' },
    { id: 'calm',   label: 'Pull Back Energy',  kind: 'calm', knobs: { energy: -0.7, density: -0.6 } },
];

export function createEndlessRadio(deps) {
    let st = null, stopping = false;
    let playhead = 0, emitted = 0;
    let currentStyle = '', currentTag = '', currentScore = null, currentVocalise = null;
    let onAirCoords = null;          // coordinates currently heard in speakers
    let onAirInstCoords = null;      // instrument coordinates currently heard
    let targetCoords = null;         // coordinates we are morphing toward
    let pendingCoords = null;        // coords queued at plannedEta.sample
    let pendingInstCoords = null;
    let plannedEta = null;           // { tag, sample, seconds, totalSec, plannedAtMs, initialRemSec }
    let steeringPending = null;      // { tag, startedAtMs } — instant feedback before worker emits 'planned'
    let branches = [];
    let journey = [];
    let lastSave = null;
    let lastChunkTokens = null;      // Int32Array of most recent sampled chunk (for Pin Sound!)
    let seed = (Date.now() & 0x7fffffff) >>> 0;
    const takenStems = new Set();

    const notify = () => { if (deps.onChange) deps.onChange(); };

    function stationTarget(state, overrides) {
        const o = overrides || {};
        const vocalise = o.vocalise !== undefined
            ? o.vocalise
            : (state.vocalMode === 'instrumental' ? null : endlessVocaliseSheet(state.vocaliseStyle || 'ethereal', seed++));
        const useRawPrompt = o.style != null
            || (state.promptMode === 'override' && state.promptText && state.promptText.trim().length > 0);
        if (useRawPrompt && !o.tagEmbeds) {
            const style = o.style != null ? o.style : state.promptText.trim();
            return {
                style,
                tagEmbeds: null,
                score: o.score !== undefined ? o.score : currentScore,
                vocalise,
                knobs: Object.assign({}, state.knobs, o.knobs || {}),
                tag: o.tag || style.slice(0, 36) || 'Live Flow',
                coords: (state.coords || [0, 0, 0, 0, 0, 0, 0, 0]).slice(),
                instCoords: null,
            };
        }
        const built = o.tagEmbeds
            ? { tagEmbeds: o.tagEmbeds, coords: o.coords || state.coords, instCoords: o.instCoords || null, label: o.tag || 'Live Flow' }
            : deps.director.compileEmbeds(state, Math.random, { noDrift: true });
        return {
            style: '',
            tagEmbeds: built.tagEmbeds,
            score: o.score !== undefined ? o.score : currentScore,
            vocalise,
            knobs: Object.assign({}, state.knobs, o.knobs || {}),
            tag: o.tag || built.label || 'Live Flow',
            coords: built.coords ? built.coords.slice() : (state.coords || []).slice(),
            instCoords: built.instCoords ? built.instCoords.slice() : null,
        };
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
        onAirCoords = target.coords.slice();
        onAirInstCoords = target.instCoords ? target.instCoords.slice() : null;
        targetCoords = target.coords.slice();
        pendingCoords = null;
        pendingInstCoords = null;
        plannedEta = null;
        steeringPending = { tag: target.tag, startedAtMs: performance.now() };
        branches = [];
        lastSave = null;
        lastChunkTokens = null;
        playhead = 0;
        emitted = 0;

        deps.player.reset(PROGRAM_RING_SECONDS);
        try {
            st = yue.endless({
                vae,
                target: {
                    style: target.style,
                    tagEmbeds: target.tagEmbeds,
                    score: target.score,
                    vocalise: target.vocalise,
                    knobs: target.knobs,
                    tag: target.tag,
                },
                keepSeconds: KEEP_SECONDS,
                maxBranches: 2,
                chunkFrames: 125,          // 5s chunks -> ~2x faster live updates!
                memory: 150,               // 6s continuity context
                changeMemory: 12,          // 0.5s clean pivot on map drag
                lookahead: 25,
                narLeft: 350,
                changeMode: 'auto',
                odeSteps: 20,              // fast, crisp real-time synthesis
                seed: ++seed,
                emitLeadSeconds: PROGRAM_LEAD_SECONDS,
                decodeLeadSeconds: PROGRAM_LEAD_SECONDS + 1.0,
                aheadSeconds: 5.0,
                retarget: true,
                chunkData: true,           // exposes tokens so "⊕ Pin Sound" works live!
                onAudio: (c) => { try { deps.player.push(c); } catch (e) { deps.log.add('flow audio: ' + e.message, 'err'); } },
                onEvent,
                onDone,
            });
        } catch (e) {
            st = null;
            deps.status.error('Live Flow: ' + e.message);
            deps.log.add('Live Flow: ' + e.message, 'err');
            return false;
        }
        stopping = false;
        deps.status.ok('Live Flow · ' + target.tag);
        deps.log.add('Live Flow started: ' + target.tag, 'ok');
        deps.onRunning(true);
        notify();
        return true;
    }

    function stop() {
        if (!st || stopping) return;
        stopping = true;
        st.stop();
        deps.log.add('Live Flow stopping…');
        notify();
    }

    function onDone(info) {
        st = null; stopping = false; branches = []; plannedEta = null;
        onAirCoords = null; onAirInstCoords = null; pendingCoords = null; pendingInstCoords = null; steeringPending = null;
        deps.player.stop();
        if (info && info.error) { deps.status.error('Flow: ' + info.error); deps.log.add('Flow: ' + info.error, 'err'); }
        else { deps.status.ok('Live Flow stopped'); deps.log.add('Live Flow stopped'); }
        deps.onRunning(false);
        notify();
    }

    function onEvent(e) {
        switch (e.kind) {
            case 'planned': {
                const nowSec = playhead / PROGRAM_RATE;
                const rem = Math.max(0.5, e.seconds - nowSec);
                steeringPending = null;
                plannedEta = {
                    tag: e.tag || currentTag || 'target',
                    sample: e.sample,
                    seconds: e.seconds,
                    totalSec: Math.max(rem, 1.0),
                    plannedAtMs: performance.now(),
                    initialRemSec: rem,
                };
                deps.log.add('Morph "' + plannedEta.tag + '" lands in ~' + Math.ceil(rem) + 's');
                break;
            }
            case 'sampled':
                if (e.branch === 0 && e.tokens && e.tokens.length >= 12) {
                    lastChunkTokens = Int32Array.from(e.tokens);
                }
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
                    deps.log.add('Saved clip (' + e.seconds.toFixed(0) + 's) → ' + e.text, 'ok');
                    deps.status.ok('Saved clip (' + e.seconds.toFixed(0) + 's)');
                    if (deps.onSaved) deps.onSaved({ wavPath: e.text, title: lastSave.title, wantStems: !!exportPrefs().autoStems });
                } else {
                    lastSave = { state: 'failed', path: '', seconds: 0, text: e.text };
                    deps.log.add('Save clip failed: ' + e.text, 'err');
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
        if (t.coords) {
            targetCoords = t.coords.slice();
            pendingCoords = t.coords.slice();
            delete t.coords;
        }
        if (t.instCoords !== undefined) {
            pendingInstCoords = t.instCoords ? t.instCoords.slice() : null;
            delete t.instCoords;
        }
        steeringPending = { tag: currentTag || 'morph', startedAtMs: performance.now() };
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
        deps.log.add(currentScore ? 'Score locked (beat-matched bridges enabled)' : 'Score lock cleared');
        notify();
    }

    function setVocaliseMode(styleName) {
        currentVocalise = styleName === 'instrumental' ? null : endlessVocaliseSheet(styleName, ++seed);
        if (st) st.setTarget({ vocalise: currentVocalise, tag: styleName === 'instrumental' ? currentTag : (currentTag + ' · ' + styleName) });
        notify();
    }

    function openBranch(presetOrTarget) {
        if (!st) { deps.status.warn('Start Live Flow first'); return -1; }
        const state = deps.station();
        if (presetOrTarget.style) {
            const id = st.branch({
                style: presetOrTarget.style,
                tag: presetOrTarget.label || presetOrTarget.tag || 'Branch',
                knobs: Object.assign({}, state.knobs, presetOrTarget.knobs || {}),
            });
            notify();
            return id;
        }
        const nextCoords = (state.coords || [0, 0, 0, 0, 0, 0, 0, 0]).slice();
        if (presetOrTarget.kind === 'random') {
            const rc = randomCoords(Math.random, 1.8);
            for (let i = 0; i < 8; i++) nextCoords[i] = rc[i];
        } else if (presetOrTarget.kind === 'flip12') {
            nextCoords[0] = Math.abs(nextCoords[0]) < 0.4 ? 1.4 : -nextCoords[0];
            nextCoords[1] = Math.abs(nextCoords[1]) < 0.4 ? -1.4 : -nextCoords[1];
        }
        const built = deps.director.compileEmbeds(
            Object.assign({}, state, { coords: nextCoords, snappedGenre: null }),
            Math.random,
            { noDrift: true }
        );
        const id = st.branch({
            style: '',
            tagEmbeds: built.tagEmbeds,
            tag: presetOrTarget.label || built.label,
            knobs: Object.assign({}, state.knobs, presetOrTarget.knobs || {}),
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
            at: Math.max(nowSec + 10, nowSec + (w.inSec || 25)),
        }));
        st.setPath(path);
        deps.log.add('Scheduled ' + path.length + ' waypoint(s)', 'ok');
        notify();
    }

    function saveClip(seconds, title) {
        if (!st) { deps.status.warn('Start Live Flow first'); return; }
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
        if (playhead > 0 && steeringPending && !plannedEta && (performance.now() - steeringPending.startedAtMs) > 9000) {
            steeringPending = null;
        }
        if (playhead > 0 && steeringPending && !pendingCoords) {
            // Startup buffering finished once audio begins playing
            steeringPending = null;
        }
        if (plannedEta && playhead >= plannedEta.sample) {
            if (pendingCoords) {
                onAirCoords = pendingCoords.slice();
                pendingCoords = null;
            }
            if (pendingInstCoords !== undefined) {
                onAirInstCoords = pendingInstCoords ? pendingInstCoords.slice() : null;
                pendingInstCoords = null;
            }
            plannedEta = null;
            steeringPending = null;
        }
    }

    function snapshot() {
        const s = st ? st.stats : null;
        let etaRemaining = 0;
        if (plannedEta) {
            const sampleRem = Math.max(0, (plannedEta.sample - playhead) / PROGRAM_RATE);
            const wallElapsed = (performance.now() - (plannedEta.plannedAtMs || performance.now())) / 1000;
            const wallRem = Math.max(0.1, (plannedEta.initialRemSec || sampleRem) - wallElapsed);
            // Smooth 60fps countdown synced with actual audio playhead (never freezes while buffering!)
            etaRemaining = playhead > 0 ? Math.min(sampleRem, Math.max(sampleRem - 0.8, wallRem)) : wallRem;
        }
        return {
            running: !!st,
            stopping,
            paused: deps.player.paused,
            playhead,
            emitted,
            currentStyle,
            currentTag,
            onAirCoords,
            onAirInstCoords,
            targetCoords,
            hasTokens: !!(lastChunkTokens && lastChunkTokens.length >= 12),
            scoreLocked: !!currentScore,
            vocaliseOn: !!currentVocalise,
            plannedEta,
            steeringPending,
            etaRemaining,
            etaTotal: plannedEta ? plannedEta.totalSec : 0,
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
        getLastTokens: () => lastChunkTokens,
        get running() { return !!st; },
    };
}
