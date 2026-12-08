// Song Radio controller over upgraded bro.music YuE2Stream.
//
// Features enabled by our engine upgrades:
//   - Non-destructive Pause / Resume (keeps all prebuilt previews warm in RAM)
//   - Instant Skip AND Skip-to-any-queued-card (st.skipTo)
//   - Priority enqueueNext for "More like this", "Restyle score", and Requests
//   - 1-click "Retune Now" (st.flushQueue) when changing station / vibe / knobs
//   - Live Energy slider (st.setLiveEnergy, ~1 s on playing song)
//   - Fast preview ODE steps (16) -> full quality (32) when kept / saved
//   - Previous / Replay from keepPlayed via st.getAudio()
//   - 24-bit / 32-bit float WAV saving + automatic Take + optional Ableton Stems

import { PROGRAM_RATE, PROGRAM_LEAD_SECONDS, PROGRAM_RING_SECONDS } from "./player.js";
import { saveDir, savePathFor, saveTake, exportPrefs } from "./takes.js";

const FRAME_SAMPLES = 1920;
const KEEP_LEFT_SECONDS = 14;
const KEEP_PLAYED = 6;

export function createSongRadio(deps) {
    let st = null, stopping = false;
    let keepUnSkipped = true;
    let aheadSongs = 3;
    let previewSeconds = 30;
    let previewOdeSteps = 16;
    let fullOdeSteps = 32;
    let crossfadeSeconds = 3.0;
    let autoFull = false;

    const concepts = new Map();      // song index -> concept metadata
    const plans = new Map();         // song index -> ABC score text
    const known = new Map();         // song index -> last YuE2StreamStats.Song row
    const kept = new Set();          // song indices made full
    const saves = new Map();         // song index -> { state, wav, dir, stem, text, wantStems }
    const takenStems = new Set();
    const playedList = [];           // newest first: { index, title, tags, style, bpm, saved }
    let nextEnqueueIdx = 0;
    let onAir = -1;
    let playhead = 0, emitted = 0;
    let lastNorm = 0, breakWarnings = 0;
    let pendingCutFromIdx = -1;      // auto-crossfade to first fresh track after map retune!
    let retuneStartedAt = 0;

    const notify = () => { if (deps.onChange) deps.onChange(); };

    function enqueueConcept(c, opts) {
        if (!st) return -1;
        const idx = nextEnqueueIdx++;
        concepts.set(idx, c);
        const songReq = deps.director.toStreamSong(c, {
            odeSteps: fullOdeSteps,
            knobs: opts && opts.knobs ? opts.knobs : undefined,
        });
        if (opts && opts.next) st.enqueueNext(songReq);
        else st.enqueue(songReq);
        notify();
        return idx;
    }

    function start() {
        const { yue, vae } = deps.models();
        if (!yue || !vae) { deps.status.warn('Load YuE2 and VAE models first'); return false; }
        if (st) return true;
        if (!deps.canStart()) { deps.status.warn('Stop the active stream or job first'); return false; }

        concepts.clear(); plans.clear(); known.clear(); kept.clear(); saves.clear();
        takenStems.clear(); playedList.length = 0;
        nextEnqueueIdx = 0; onAir = -1; playhead = 0; emitted = 0; lastNorm = 0; breakWarnings = 0;
        skipWait = null;

        deps.player.reset(PROGRAM_RING_SECONDS);
        const station = deps.station();
        try {
            st = yue.stream({
                vae,
                songs: [],
                radio: false,
                aheadSongs,
                previewSeconds,
                previewOdeSteps,
                autoFull,
                keepPlayed: KEEP_PLAYED,
                crossfadeSeconds,
                windows: [250, 500],
                left: 25,
                right: 25,
                emitLeadSeconds: PROGRAM_LEAD_SECONDS,
                decodeLeadSeconds: 6,
                knobs: Object.assign({}, station.knobs),
                onAudio: (c) => { try { deps.player.push(c); } catch (e) { deps.log.add('audio: ' + e.message, 'err'); } },
                onEvent,
                onDone,
            });
        } catch (e) {
            st = null;
            deps.status.error('Song Radio: ' + e.message);
            deps.log.add('Song Radio: ' + e.message, 'err');
            return false;
        }
        stopping = false;
        deps.status.ok('Radio live · ' + station.name);
        deps.log.add('Radio started (' + station.name + ' · ' + aheadSongs + ' previews · ' + previewOdeSteps + '/' + fullOdeSteps + ' ODE steps)', 'ok');
        deps.onRunning(true);
        notify();
        return true;
    }

    function stop() {
        if (!st || stopping) return;
        stopping = true;
        st.stop();
        deps.log.add('Radio stopping…');
        notify();
    }

    function onDone(info) {
        st = null; stopping = false;
        deps.player.stop();
        if (info && info.error) { deps.status.error('Radio: ' + info.error); deps.log.add('Radio: ' + info.error, 'err'); }
        else { deps.status.ok('Radio stopped'); deps.log.add('Radio stopped'); }
        deps.onRunning(false);
        notify();
    }

    function onEvent(e) {
        const c = concepts.get(e.song);
        const title = (c && c.title) || e.tag || ('#' + e.song);
        switch (e.kind) {
            case 'want':
                for (let i = 0; i < e.value; i++) enqueueConcept(deps.director.roll(deps.station()));
                break;
            case 'plan':
                plans.set(e.song, e.text || '');
                break;
            case 'firstAudio':
                deps.log.add('On air: "' + title + '" (' + e.seconds.toFixed(1) + 's)', 'ok');
                break;
            case 'built':
                deps.log.add('Ready: "' + title + '" (' + (e.frames / 25).toFixed(0) + 's)', '');
                break;
            case 'window':
                lastNorm = e.value;
                break;
            case 'breakWarning':
                breakWarnings++;
                deps.log.add('Steer warning on "' + title + '" (norm ' + e.value.toFixed(2) + ')', 'warn');
                break;
            case 'songEnd': {
                playedList.unshift({
                    index: e.song,
                    title,
                    tags: c ? tagSummary(c) : (e.tag || ''),
                    style: c ? c.style : '',
                    bpm: c ? c.bpm : 0,
                    saved: saves.has(e.song) && saves.get(e.song).state === 'saved',
                });
                while (playedList.length > 30) playedList.pop();
                break;
            }
            case 'saved':
                handleSaved(e);
                break;
            case 'error':
                deps.log.add('Radio #' + e.song + ': ' + e.text, 'err');
                break;
        }
        notify();
    }

    function handleSaved(e) {
        const rec = saves.get(e.song);
        if (!rec) return;
        if (e.value < 0) {
            rec.state = 'failed'; rec.text = e.text;
            deps.log.add('Save failed: ' + e.text, 'err');
            deps.status.error('Save failed: ' + e.text);
            return;
        }
        rec.state = 'saved'; rec.text = e.text;
        const c = concepts.get(e.song);
        const path = require('node:path');
        if (e.take) {
            try {
                const t = e.take;
                const takeDir = path.join(rec.dir, 'takes', rec.stem);
                saveTake(takeDir, {
                    kind: 'radio',
                    seed: t.seed,
                    style: t.style,
                    lyrics: t.lyrics,
                    cot: t.cot,
                    cfgScale: t.cfgScale,
                    settings: { knobs: st ? st.knobs : deps.station().knobs },
                    abc: t.plan ? t.plan.abc : (plans.get(e.song) || ''),
                    plan: t.plan,
                    frames: t.frames,
                    semantic: t.semantic,
                    latents: t.latents,
                    energy: t.energy,
                    title: rec.title,
                    tags: c ? tagSummary(c) : '',
                    bpm: c ? c.bpm : 0,
                    wav: path.relative(takeDir, e.text).replace(/\\/g, '/'),
                    when: new Date(),
                });
            } catch (err) { deps.log.add('Save take metadata: ' + err.message, 'warn'); }
        }
        for (const p of playedList) if (p.index === e.song) p.saved = true;
        deps.log.add('Saved "' + rec.title + '" (' + (e.seconds).toFixed(0) + 's, ' + rec.bits + '-bit) → ' + e.text, 'ok');
        deps.status.ok('Saved "' + rec.title + '"');
        if (deps.onSaved) deps.onSaved({ stem: rec.stem, wavPath: e.text, title: rec.title, wantStems: rec.wantStems });
    }

    function keep(index, why) {
        const target = index != null ? index : onAir;
        if (!st || target < 0 || kept.has(target)) return;
        kept.add(target);
        st.makeFull(target);
        if (why) deps.log.add('Keeping #' + target + ' (' + why + ')');
        notify();
    }

    // A skip to a song that is not built yet waits for it: the playing song
    // carries on until the next one has audio. skipWait says so until it lands.
    let skipWait = null;             // { from: onAir index, at: ms }

    function nextRow() {
        const s = st ? st.stats : null;
        if (!s) return null;
        return s.songs.find((r) => r.index > onAir && (r.start < 0 || r.start > playhead)) || null;
    }

    function skipWaitInfo() {
        if (!skipWait) return null;
        const next = nextRow();
        return { sec: (performance.now() - skipWait.at) / 1000, next, concept: next ? concepts.get(next.index) || null : null };
    }

    function skip() {
        if (!st) return;
        const next = nextRow();
        st.skip();
        if (!next || !next.ready) {
            skipWait = { from: onAir, at: performance.now() };
            deps.status.warn('Next track is still building · it plays as soon as it is ready');
        }
        notify();
    }

    function skipTo(index) {
        if (!st || index < 0) return;
        st.skipTo(index);
        deps.log.add('Jumping to #' + index);
        notify();
    }

    function flushAndRetune(reason, autoCut) {
        if (!st) return;
        st.flushQueue();
        if (autoCut) {
            pendingCutFromIdx = nextEnqueueIdx;
            retuneStartedAt = performance.now();
        } else {
            pendingCutFromIdx = -1;
        }
        deps.log.add('Retuned queue' + (reason ? ' (' + reason + ')' : '') + (autoCut ? ' · auto-switching when ready' : ''), 'ok');
        notify();
    }

    function moreLikeThis(index) {
        const idx = index != null ? index : onAir;
        const c = concepts.get(idx);
        if (!c) { deps.status.warn('No track on air yet'); return; }
        if (st) {
            const v1 = deps.director.variationOf(c, deps.station());
            enqueueConcept(v1, { next: true });
            deps.log.add('Queued variation "' + v1.title + '" right after current track', 'ok');
            deps.status.ok('More like "' + c.title + '" queued next');
        }
        notify();
    }

    function restyleCurrent(index) {
        const idx = index != null ? index : onAir;
        const c = concepts.get(idx);
        if (!c || !st) { deps.status.warn('No track on air yet'); return; }
        const take = st.getTake(idx);
        const abc = (take && take.plan && take.plan.abc) || plans.get(idx) || '';
        const rc = deps.director.restyleScoreOf(c, abc, deps.station());
        enqueueConcept(rc, { next: true });
        deps.log.add('Queued ' + (abc ? 'score-locked ' : '') + 'restyle "' + rc.title + '" next', 'ok');
        deps.status.ok('Restyle "' + rc.title + '" queued next');
        notify();
    }

    function requestCustom(opts) {
        const c = deps.director.customRequest(opts);
        if (!st) { deps.status.warn('Start radio first to queue a request'); return -1; }
        const idx = enqueueConcept(c, { next: true });
        deps.log.add('Queued custom request "' + c.title + '" next', 'ok');
        return idx;
    }

    function save(index, wantStems = false) {
        const idx = index != null ? index : onAir;
        if (!st || idx < 0) return;
        const dir = saveDir();
        try { require('node:fs').mkdirSync(dir, { recursive: true }); } catch (e) {
            deps.status.error('Cannot create save folder: ' + e.message); return;
        }
        const c = concepts.get(idx);
        const title = (c && c.title) || ('Track ' + idx);
        const { stem, wav } = savePathFor(dir, title, takenStems);
        takenStems.add(stem);
        const bits = exportPrefs().bits || 24;
        saves.set(idx, { state: 'waiting', wav, dir, stem, title, bits, text: '', wantStems: wantStems || !!exportPrefs().autoStems });
        if (idx === onAir) keep(idx, 'saved');
        st.saveSong(idx, wav, { bits });
        deps.log.add('Saving "' + title + '" (' + bits + '-bit) → ' + wav);
        notify();
    }

    function setKnob(name, value) {
        const station = deps.station();
        station.knobs[name] = value;
        if (!st) return;
        if (name === 'energy') {
            st.setLiveEnergy(value);
        } else {
            st.setKnobs({ [name]: value });
        }
        notify();
    }

    function applyAllKnobs(knobs) {
        if (!st || !knobs) return;
        st.setKnobs(knobs);
        if (knobs.energy != null) st.setLiveEnergy(knobs.energy);
    }

    function setPlan(index, abc) {
        if (!st || index < 0) return;
        st.setPlan(index, abc);
        plans.set(index, abc);
        deps.log.add('Updated ABC score for #' + index);
    }

    function drop(index) {
        if (!st || index < 0) return;
        st.drop(index);
        notify();
    }

    function getAudio(index) { return st ? st.getAudio(index) : null; }
    function getTake(index) { return st ? st.getTake(index) : null; }

    function tick() {
        if (!st) return;
        const ph = deps.player.tick();
        st.setPlayhead(ph);
        const s = st.stats;
        playhead = s.playhead;
        emitted = s.emitted;
        const live = new Set();
        for (const row of s.songs) { known.set(row.index, row); live.add(row.index); }
        for (const [i, row] of known) if (!live.has(i) && !row.gone) { row.gone = true; if (row.end < 0) row.dropped = true; }
        let air = -1;
        for (const r of s.songs) if (r.start >= 0 && r.start <= playhead && (r.end < 0 || playhead < r.end)) air = r.index;
        onAir = air;
        if (skipWait && onAir !== skipWait.from) skipWait = null;
        const airRow = known.get(onAir);
        const readyAhead = s.songs.filter((r) => r.index > onAir && r.ready && (r.start < 0 || r.start > playhead)).length;
        if (pendingCutFromIdx >= 0) {
            const freshReady = s.songs.find((r) => r.index >= pendingCutFromIdx && r.index !== onAir && r.ready);
            if (freshReady) {
                const targetIdx = freshReady.index;
                pendingCutFromIdx = -1;
                retuneStartedAt = 0;
                st.skipTo(targetIdx);
                deps.log.add('Live-switched to fresh track #' + targetIdx, 'ok');
            }
        }
        if (airRow && airRow.preview && !kept.has(onAir) && keepUnSkipped) {
            const left = (airRow.start + airRow.previewFrames * FRAME_SAMPLES - playhead) / PROGRAM_RATE;
            if (readyAhead > 0) keep(onAir, 'next preview ready');
            else if (left < KEEP_LEFT_SECONDS) keep(onAir, 'preview ending');
        }
    }

    function tagSummary(c) {
        return [c.surfaceLabel || '', c.instrumental ? 'Instrumental' : ('Wordless · ' + c.vocaliseStyle),
                c.cot && c.cot !== 'off' ? ('Score: ' + c.cot) : 'Raw Embed'].filter(Boolean).join(' · ');
    }

    function snapshot() {
        const s = st ? st.stats : null;
        const airRow = onAir >= 0 ? known.get(onAir) : null;
        const airConcept = onAir >= 0 ? concepts.get(onAir) : null;
        const queue = (s ? s.songs : [])
            .filter((r) => r.index !== onAir && !r.onAir)
            .map((r) => ({
                row: r,
                concept: concepts.get(r.index) || null,
                abc: plans.get(r.index) || '',
            }));
        return {
            running: !!st,
            stopping,
            paused: deps.player.paused,
            playhead,
            emitted,
            onAir,
            airRow,
            airConcept,
            airTags: airConcept ? tagSummary(airConcept) : '',
            airKept: kept.has(onAir),
            airSave: saves.get(onAir) || null,
            airAbc: plans.get(onAir) || '',
            queue,
            readyAhead: s ? s.readyAhead : 0,
            played: playedList,
            lastNorm,
            breakWarnings,
            hostBytes: s ? s.hostBytes : 0,
            retuning: pendingCutFromIdx >= 0,
            skipWait: skipWaitInfo(),
            retuneElapsed: pendingCutFromIdx >= 0 ? (performance.now() - retuneStartedAt) / 1000 : 0,
            settings: { keepUnSkipped, aheadSongs, previewSeconds, previewOdeSteps, fullOdeSteps, crossfadeSeconds, autoFull },
        };
    }

    return {
        start, stop, tick, snapshot,
        keep, skip, skipTo, drop, flushAndRetune,
        moreLikeThis, restyleCurrent, requestCustom,
        save, setKnob, applyAllKnobs, setPlan,
        getAudio, getTake,
        get running() { return !!st; },
        get onAir() { return onAir; },
        setKeepUnSkipped(v) { keepUnSkipped = !!v; },
        setAheadSongs(n) { aheadSongs = Math.max(1, Math.min(8, n | 0)); if (st) st.setAheadSongs(aheadSongs); },
        setPreviewSeconds(sec) { previewSeconds = sec <= 0 ? 0 : Math.max(10, Math.min(600, sec)); if (st) st.setPreviewSeconds(previewSeconds); },
        setPreviewOdeSteps(n) { previewOdeSteps = Math.max(0, Math.min(64, n | 0)); },
        setFullOdeSteps(n) { fullOdeSteps = Math.max(4, Math.min(64, n | 0)); },
        setAutoFull(v) { autoFull = !!v; if (st) st.setAutoFull(autoFull); },
        conceptOf(i) { return concepts.get(i) || null; },
        planOf(i) { return plans.get(i) || ''; },
    };
}
