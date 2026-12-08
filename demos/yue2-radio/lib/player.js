// Audio players for YuE2 Radio:
//   programPlayer()  append-only engine stream for yue.stream / yue.endless,
//                    with non-destructive Pause/Resume and smooth Volume/Mute
//   stemPlayer()     phase-locked stereo / 4-stem audition player with instant
//                    Mute, Solo, per-stem Gain, scrubbing and loop region

import { audioContext, resample } from "/lib/kit/audio.js";
import { interleave } from "./wav_util.js";

export const PROGRAM_RATE = 48000;
// How far ahead of the playhead the streams hand audio out. Audio reaches the
// device ring only through the page thread (onAudio, then push), so this is
// the longest page-thread stall playback rides through: a map redraw, a
// layout, a GC or a model call on the page thread all stay inaudible below it.
// Knob changes and skips are heard about this much later.
export const PROGRAM_LEAD_SECONDS = 1.5;
// The device ring: the lead plus the chunk being drained, with room to spare.
export const PROGRAM_RING_SECONDS = 4;

export function programPlayer() {
    let pb = -1, ringSec = 4;
    let queue = [], queuedFrames = 0;
    let pushed = 0;
    let playedAtClose = 0, underrunAtClose = 0;
    let paused = false, volume = 0.9, muted = false;

    const ctx = () => audioContext();
    const engineRate = () => ctx().sampleRate || PROGRAM_RATE;
    const effectiveGain = () => (muted ? 0 : volume);

    function streamStats() {
        if (pb < 0) return null;
        try { return ctx().getStreamStats(pb); } catch (e) { return null; }
    }

    function applyGain(ramp = 0.04) {
        if (pb >= 0) {
            try { ctx().setPlaybackGain(pb, effectiveGain(), ramp); } catch (e) { /* ok */ }
        }
    }

    function drain() {
        if (pb < 0) return;
        while (queue.length) {
            const head = queue[0];
            const wrote = ctx().pushStreamSamples(pb, head);
            if (wrote * 2 >= head.length) { queue.shift(); queuedFrames -= head.length / 2; continue; }
            if (wrote > 0) { queue[0] = head.subarray(wrote * 2); queuedFrames -= wrote; }
            break;
        }
    }

    const api = {
        reset(ringSeconds) {
            api.stop();
            ringSec = Math.max(2, ringSeconds || 4);
            queue = []; queuedFrames = 0; pushed = 0;
            playedAtClose = 0; underrunAtClose = 0;
            paused = false;
        },
        push(c) {
            const er = engineRate();
            let l = c.samples.subarray(0, c.frames), r = c.samples.subarray(c.frames, 2 * c.frames);
            if (Math.abs(er - c.sampleRate) >= 1) { l = resample(l, c.sampleRate, er); r = resample(r, c.sampleRate, er); }
            const inter = interleave(l, r);
            queue.push(inter);
            queuedFrames += inter.length / 2;
            pushed = c.sample0 + c.frames;
            if (pb < 0) {
                try {
                    pb = ctx().createStream(2, Math.round(ringSec * er));
                    applyGain(0);
                    if (paused) ctx().setPlaybackPlaying(pb, false);
                } catch (e) { pb = -1; throw e; }
            }
            drain();
        },
        setPaused(on) {
            paused = !!on;
            if (pb >= 0) {
                try { ctx().setPlaybackPlaying(pb, !paused); } catch (e) { /* ok */ }
            }
            return paused;
        },
        get paused() { return paused; },
        setVolume(v) { volume = Math.max(0, Math.min(1, Number(v) || 0)); applyGain(0.03); },
        get volume() { return volume; },
        setMuted(on) { muted = !!on; applyGain(0.03); },
        get muted() { return muted; },
        tick() { drain(); return api.playhead(); },
        playhead() {
            const s = streamStats();
            const played = s ? s.playedFrames : playedAtClose;
            return Math.min(pushed, Math.round(played * PROGRAM_RATE / engineRate()));
        },
        stop() {
            const s = streamStats();
            if (s) { playedAtClose = s.playedFrames; underrunAtClose = s.underrunFrames; }
            if (pb >= 0) { try { ctx().closeStream(pb); } catch (e) { /* gone */ } }
            pb = -1;
            paused = false;
        },
        stats() {
            const s = streamStats(), er = engineRate();
            return {
                pushedSec: pushed / PROGRAM_RATE,
                bufferedSec: ((s ? s.bufferedFrames : 0) + queuedFrames) / er,
                underrunSec: (s ? s.underrunFrames : underrunAtClose) / er,
                playing: pb >= 0 && !paused,
                paused,
            };
        },
    };
    return api;
}

/**
 * Sample-locked stereo + 4-stem audition player for Library, Replay, and Polish.
 * Mixes either a single stereo buffer or { drums, bass, other, vocals } live
 * into one short-latency ring stream so Mute / Solo / Gain respond in <60 ms
 * with zero phase drift across stems.
 */
export function stemPlayer() {
    let pb = -1;
    let mix = null;                // { samples, frames, sampleRate }
    let stems = null;              // { drums?, bass?, other?, vocals? }
    let useStems = false;
    let stemState = {
        drums: { gain: 1, mute: false, solo: false },
        bass: { gain: 1, mute: false, solo: false },
        other: { gain: 1, mute: false, solo: false },
        vocals: { gain: 1, mute: false, solo: false },
    };
    let cursor = 0;                // read cursor in source samples
    let playStartSample = 0;       // source sample when stream opened
    let pushedTotal = 0;           // source samples pushed since stream opened
    let playing = false;
    let loopRange = null;          // [startSample, endSample] or null
    let volume = 0.9, muted = false;

    const ctx = () => audioContext();
    const engineRate = () => ctx().sampleRate || PROGRAM_RATE;
    const totalFrames = () => (mix ? mix.frames : 0);
    const sampleRate = () => (mix ? (mix.sampleRate || PROGRAM_RATE) : PROGRAM_RATE);

    function close() {
        if (pb >= 0) { try { ctx().closeStream(pb); } catch (e) { /* ok */ } }
        pb = -1;
        playing = false;
    }

    function activeStemWeights() {
        const names = ['drums', 'bass', 'other', 'vocals'];
        const anySolo = names.some((k) => stemState[k].solo);
        const w = {};
        for (const k of names) {
            const st = stemState[k];
            const audible = anySolo ? st.solo : !st.mute;
            w[k] = audible ? st.gain : 0;
        }
        return w;
    }

    function fill() {
        if (pb < 0 || !playing || !mix) return;
        const s = (() => { try { return ctx().getStreamStats(pb); } catch (e) { return null; } })();
        if (!s) return;
        const er = engineRate(), sr = sampleRate();
        const leadSamples = Math.round(0.22 * er);
        const needEng = leadSamples - s.bufferedFrames;
        if (needEng < 256) return;
        const chunkSrc = Math.min(4096, Math.max(256, Math.round(needEng * sr / er)));
        const lo = loopRange ? loopRange[0] : 0;
        const hi = loopRange ? Math.min(totalFrames(), loopRange[1]) : totalFrames();
        if (hi <= lo) { close(); return; }
        let n = Math.min(chunkSrc, hi - cursor);
        if (n <= 0) {
            if (loopRange) { cursor = lo; n = Math.min(chunkSrc, hi - cursor); }
            else {
                if (s.bufferedFrames <= 0) close();
                return;
            }
        }
        const L = new Float32Array(n), R = new Float32Array(n);
        if (useStems && stems) {
            const w = activeStemWeights();
            for (const name of ['drums', 'bass', 'other', 'vocals']) {
                const st = stems[name];
                const g = w[name];
                if (!st || g === 0) continue;
                const f = st.frames;
                const lim = Math.min(n, Math.max(0, f - cursor));
                for (let i = 0; i < lim; i++) {
                    L[i] += st.samples[cursor + i] * g;
                    R[i] += st.samples[f + cursor + i] * g;
                }
            }
        } else {
            const f = mix.frames;
            L.set(mix.samples.subarray(cursor, cursor + n));
            R.set(mix.samples.subarray(f + cursor, f + cursor + n));
        }
        cursor += n;
        if (cursor >= hi && loopRange) cursor = lo;
        let rl = L, rr = R;
        if (Math.abs(er - sr) >= 1) { rl = resample(L, sr, er); rr = resample(R, sr, er); }
        const inter = interleave(rl, rr);
        const wrote = ctx().pushStreamSamples(pb, inter);
        pushedTotal += Math.round(wrote * sr / er);
    }

    function openAt(sample) {
        close();
        if (!mix || !mix.frames) return;
        const er = engineRate();
        cursor = Math.max(0, Math.min(mix.frames - 1, Math.round(sample)));
        playStartSample = cursor;
        pushedTotal = 0;
        try {
            pb = ctx().createStream(2, Math.round(0.6 * er));
            ctx().setPlaybackGain(pb, muted ? 0 : volume, 0);
            playing = true;
            fill();
        } catch (e) { pb = -1; playing = false; }
    }

    const api = {
        load(audio, stemMap) {
            close();
            mix = audio || null;
            stems = stemMap || null;
            useStems = !!(stemMap && Object.keys(stemMap).length);
            cursor = 0; playStartSample = 0; pushedTotal = 0; loopRange = null;
        },
        setStems(stemMap) {
            stems = stemMap || null;
            useStems = !!(stemMap && Object.keys(stemMap).length);
        },
        setUseStems(on) { useStems = !!on && !!stems; },
        get useStems() { return useStems; },
        setStem(name, patch) {
            if (stemState[name]) Object.assign(stemState[name], patch);
        },
        stemState() { return stemState; },
        resetStems() {
            for (const k of Object.keys(stemState)) stemState[k] = { gain: 1, mute: false, solo: false };
        },
        play(fromSample) {
            if (!mix) return;
            openAt(fromSample != null ? fromSample : (cursor >= totalFrames() - 128 ? 0 : cursor));
        },
        playSpan(a, b, loop = false) {
            loopRange = loop ? [Math.max(0, a), Math.min(totalFrames(), b)] : [Math.max(0, a), Math.min(totalFrames(), b)];
            if (!loop) {
                // Play span once then stop
                const end = Math.min(totalFrames(), b);
                loopRange = null;
                openAt(a);
                api._stopAt = end;
                return;
            }
            api._stopAt = -1;
            openAt(a);
        },
        setLoop(range) { loopRange = range; api._stopAt = -1; },
        pause() {
            if (!playing) return;
            const pos = api.position();
            close();
            cursor = pos;
        },
        stop() { close(); cursor = 0; api._stopAt = -1; },
        seek(sample) {
            const s = Math.max(0, Math.min(Math.max(0, totalFrames() - 1), Math.round(sample)));
            if (playing) openAt(s); else cursor = s;
        },
        setVolume(v) {
            volume = Math.max(0, Math.min(1, Number(v) || 0));
            if (pb >= 0) try { ctx().setPlaybackGain(pb, muted ? 0 : volume, 0.03); } catch (e) {}
        },
        setMuted(on) {
            muted = !!on;
            if (pb >= 0) try { ctx().setPlaybackGain(pb, muted ? 0 : volume, 0.03); } catch (e) {}
        },
        position() {
            if (!mix) return 0;
            if (!playing || pb < 0) return cursor;
            const s = (() => { try { return ctx().getStreamStats(pb); } catch (e) { return null; } })();
            if (!s) return cursor;
            const playedSrc = Math.round(s.playedFrames * sampleRate() / engineRate());
            if (loopRange && loopRange[1] > loopRange[0]) {
                const len = loopRange[1] - loopRange[0];
                return loopRange[0] + ((playStartSample - loopRange[0] + playedSrc) % len + len) % len;
            }
            return Math.min(totalFrames(), playStartSample + playedSrc);
        },
        tick() {
            if (!playing) return;
            fill();
            if (api._stopAt > 0 && api.position() >= api._stopAt) {
                const end = api._stopAt;
                close();
                cursor = end;
                api._stopAt = -1;
            }
        },
        get playing() { return playing; },
        get frames() { return totalFrames(); },
        get sampleRate() { return sampleRate(); },
        get hasAudio() { return !!(mix && mix.frames); },
        get hasStems() { return !!(stems && Object.keys(stems).length); },
        _stopAt: -1,
    };
    return api;
}
