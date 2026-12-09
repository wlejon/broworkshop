// audio_engine.js — Real broaudio multi-stem 3D spatial playback & bus mixer.
//
// Each of the 4 stems (drums, bass, other, vocals) gets:
//   - its own broaudio mix bus (createBus) with live Solo / Mute / Gain
//   - its own independent Biquad lowpass filter slot on that bus
//   - its own synchronized looping stereo clip playback with 3D spatializer
//     (setPlaybackSpatialEnabled + setPlaybackSpatialPosition + air absorption)
//   - live bus RMS metering + playhead-synced fallback for headless testing

import { STEM_NAMES } from '/app/tracks.js';

export const SPATIAL_PRESETS = {
    'studio-arc': {
        label: 'Studio Arc',
        positions: {
            drums:  { x: -1.1, z: -3.1 },
            bass:   { x:  1.1, z: -1.7 },
            other:  { x: -3.2, z: -1.5 },
            vocals: { x:  3.2, z: -1.9 },
        },
    },
    'surround-360': {
        label: '360° Surround',
        positions: {
            drums:  { x:  0.0, z: -3.2 },
            bass:   { x:  0.0, z:  3.0 },
            other:  { x: -3.4, z:  0.4 },
            vocals: { x:  3.4, z:  0.4 },
        },
    },
    'live-club': {
        label: 'Live Club',
        positions: {
            drums:  { x: -1.6, z: -3.8 },
            bass:   { x:  1.6, z: -3.8 },
            other:  { x: -3.6, z: -1.2 },
            vocals: { x:  0.0, z: -1.9 },
        },
    },
};

export function createStemAudioEngine() {
    let ctx = null;
    let analyser = null;
    let freqData = null;
    let audioReady = false;
    let currentTrack = null;
    let playing = false;
    let playheadSec = 0;
    let masterGain = 0.82;

    const channels = {};
    const defPos = SPATIAL_PRESETS['studio-arc'].positions;
    for (const name of STEM_NAMES) {
        channels[name] = {
            name,
            busId: -1,
            filterSlot: -1,
            clipId: -1,
            playbackId: -1,
            gain: 0.85,
            muted: false,
            solo: false,
            filterHz: 18000,
            x: defPos[name].x,
            z: defPos[name].z,
            rms: 0,
            peak: 0,
        };
    }

    function ensureContext() {
        if (ctx) return ctx;
        if (typeof AudioContext !== 'function') return null;
        try {
            ctx = new AudioContext();
            ctx.masterGain = masterGain;
            if (ctx.listener && typeof ctx.listener.setPosition === 'function') {
                ctx.listener.setPosition(0, 0, 0);
                ctx.listener.setOrientation(0, 0, -1, 0, 1, 0);
            }
            if (typeof ctx.setSpatialMetresPerUnit === 'function') {
                ctx.setSpatialMetresPerUnit(1.0);
            }
            if (typeof ctx.createAnalyser === 'function') {
                analyser = ctx.createAnalyser();
                analyser.fftSize = 256;
                freqData = new Uint8Array(analyser.frequencyBinCount);
            }
            for (const name of STEM_NAMES) {
                const ch = channels[name];
                if (typeof ctx.createBus === 'function') {
                    ch.busId = ctx.createBus();
                    ctx.setBusGain(ch.busId, ch.gain);
                    if (typeof ctx.allocateBusFilterSlot === 'function') {
                        ch.filterSlot = ctx.allocateBusFilterSlot(ch.busId);
                        if (ch.filterSlot >= 0) {
                            ctx.setBusFilterType(ch.busId, ch.filterSlot, 'lowpass');
                            ctx.setBusFilterQ(ch.busId, ch.filterSlot, 0.85);
                            ctx.setBusFilterFrequency(ch.busId, ch.filterSlot, ch.filterHz);
                            ctx.setBusFilterEnabled(ch.busId, ch.filterSlot, ch.filterHz < 17500);
                        }
                    }
                }
            }
            audioReady = true;
        } catch (_) {
            ctx = null;
            audioReady = false;
        }
        return ctx;
    }

    function stopPlaybacks() {
        if (!ctx) return;
        for (const name of STEM_NAMES) {
            const ch = channels[name];
            if (ch.playbackId >= 0) {
                try { ctx.stopPlayback(ch.playbackId); } catch (_) {}
                ch.playbackId = -1;
            }
        }
    }

    function deleteClips() {
        if (!ctx) return;
        for (const name of STEM_NAMES) {
            const ch = channels[name];
            if (ch.clipId >= 0) {
                try { ctx.deleteClip(ch.clipId); } catch (_) {}
                ch.clipId = -1;
            }
        }
    }

    function applySpatial(ch) {
        if (!ctx || ch.playbackId < 0) return;
        try {
            ctx.setPlaybackSpatialEnabled(ch.playbackId, true);
            ctx.setPlaybackSpatialPosition(ch.playbackId, ch.x, 0, ch.z);
            ctx.setPlaybackSpatialRefDistance(ch.playbackId, 1.4);
            ctx.setPlaybackSpatialMaxDistance(ch.playbackId, 18.0);
            ctx.setPlaybackSpatialRolloff(ch.playbackId, 0.72);
            ctx.setPlaybackSpatialDistanceModel(ch.playbackId, 'inverse');
            if (typeof ctx.setPlaybackSpatialAirAbsorption === 'function') {
                ctx.setPlaybackSpatialAirAbsorption(ch.playbackId, true);
            }
        } catch (_) {}
    }

    function applyMixRouting() {
        if (!ctx) return;
        const anySolo = STEM_NAMES.some((n) => channels[n].solo);
        for (const name of STEM_NAMES) {
            const ch = channels[name];
            const audible = !ch.muted && (!anySolo || ch.solo);
            if (ch.busId >= 0) {
                try {
                    ctx.setBusMuted(ch.busId, ch.muted);
                    ctx.setBusSolo(ch.busId, ch.solo);
                    ctx.setBusGain(ch.busId, ch.gain);
                } catch (_) {}
            } else if (ch.playbackId >= 0) {
                try { ctx.setPlaybackGain(ch.playbackId, audible ? ch.gain : 0); } catch (_) {}
            }
        }
    }

    function loadTrack(track, keepPlaying = false) {
        const wasPlaying = playing;
        stopPlaybacks();
        deleteClips();
        currentTrack = track;
        playheadSec = 0;

        const c = ensureContext();
        if (c && track) {
            for (const name of STEM_NAMES) {
                const st = track.stems[name];
                if (st && st.interleaved) {
                    try {
                        channels[name].clipId = c.createClip(st.interleaved, 2, track.sampleRate);
                    } catch (_) {
                        channels[name].clipId = -1;
                    }
                }
            }
        }
        applyMixRouting();
        if (keepPlaying && wasPlaying) play();
        else playing = false;
    }

    function replaceStemClip(stemName, interleaved, sampleRate) {
        const c = ensureContext();
        const ch = channels[stemName];
        if (!c || !ch) return;
        const wasPlaying = playing;
        const pos = playheadSec;
        if (ch.playbackId >= 0) {
            try { c.stopPlayback(ch.playbackId); } catch (_) {}
            ch.playbackId = -1;
        }
        if (ch.clipId >= 0) {
            try { c.deleteClip(ch.clipId); } catch (_) {}
            ch.clipId = -1;
        }
        try {
            ch.clipId = c.createClip(interleaved, 2, sampleRate);
            if (wasPlaying && ch.clipId >= 0) {
                ch.playbackId = c.playClip(ch.clipId, 1.0, true);
                if (ch.busId >= 0) c.setPlaybackBus(ch.playbackId, ch.busId);
                applySpatial(ch);
                c.seekPlayback(ch.playbackId, pos);
                applyMixRouting();
            }
        } catch (_) {}
    }

    function startAllPlaybacks(seekSec) {
        const c = ensureContext();
        if (!c || !currentTrack) return;
        stopPlaybacks();
        try { c.resume(); } catch (_) {}
        const when = (c.currentTime || 0) + 0.015;
        for (const name of STEM_NAMES) {
            const ch = channels[name];
            if (ch.clipId < 0) continue;
            try {
                ch.playbackId = c.playClip(ch.clipId, 1.0, true, when);
                if (ch.busId >= 0) c.setPlaybackBus(ch.playbackId, ch.busId);
                applySpatial(ch);
                if (seekSec > 0.001) c.seekPlayback(ch.playbackId, seekSec);
            } catch (_) {
                ch.playbackId = -1;
            }
        }
        applyMixRouting();
    }

    function play() {
        if (!currentTrack) return;
        if (playing) return;
        playing = true;
        startAllPlaybacks(playheadSec);
    }

    function pause() {
        if (!playing) return;
        playing = false;
        if (ctx) {
            for (const name of STEM_NAMES) {
                const ch = channels[name];
                if (ch.playbackId >= 0) {
                    try { ctx.setPlaybackPlaying(ch.playbackId, false); } catch (_) {}
                }
            }
        }
    }

    function stop() {
        playing = false;
        playheadSec = 0;
        stopPlaybacks();
        for (const name of STEM_NAMES) {
            channels[name].rms = 0;
            channels[name].peak = 0;
        }
    }

    function seek(sec) {
        if (!currentTrack) return;
        const clamped = Math.max(0, Math.min(currentTrack.duration - 0.001, sec));
        playheadSec = clamped;
        if (ctx && playing) {
            for (const name of STEM_NAMES) {
                const ch = channels[name];
                if (ch.playbackId >= 0) {
                    try { ctx.seekPlayback(ch.playbackId, clamped); } catch (_) {}
                }
            }
        }
    }

    function setStemGain(name, gain) {
        const ch = channels[name];
        if (!ch) return;
        ch.gain = Math.max(0, Math.min(1.5, gain));
        applyMixRouting();
    }

    function setStemMute(name, muted) {
        const ch = channels[name];
        if (!ch) return;
        ch.muted = !!muted;
        applyMixRouting();
    }

    function setStemSolo(name, solo) {
        const ch = channels[name];
        if (!ch) return;
        ch.solo = !!solo;
        applyMixRouting();
    }

    function setStemFilter(name, hz) {
        const ch = channels[name];
        if (!ch) return;
        ch.filterHz = Math.max(200, Math.min(18000, hz));
        if (ctx && ch.busId >= 0 && ch.filterSlot >= 0) {
            try {
                ctx.setBusFilterFrequency(ch.busId, ch.filterSlot, ch.filterHz);
                ctx.setBusFilterEnabled(ch.busId, ch.filterSlot, ch.filterHz < 17500);
            } catch (_) {}
        }
    }

    function setStemPos(name, x, z) {
        const ch = channels[name];
        if (!ch) return;
        ch.x = Math.max(-5.8, Math.min(5.8, x));
        ch.z = Math.max(-5.8, Math.min(5.8, z));
        if (ctx && ch.playbackId >= 0) {
            try { ctx.setPlaybackSpatialPosition(ch.playbackId, ch.x, 0, ch.z); } catch (_) {}
        }
    }

    function setMasterGain(g) {
        masterGain = Math.max(0, Math.min(1.5, g));
        if (ctx) {
            try { ctx.masterGain = masterGain; } catch (_) {}
        }
    }

    function tick(dt) {
        if (!currentTrack) return;
        if (playing) {
            let syncedFromAudio = false;
            if (ctx && channels.drums.playbackId >= 0) {
                try {
                    const p = ctx.getPlaybackPositionSeconds(channels.drums.playbackId);
                    if (Number.isFinite(p) && p > 0.0001) {
                        playheadSec = p % currentTrack.duration;
                        syncedFromAudio = true;
                    }
                } catch (_) {}
            }
            if (!syncedFromAudio) {
                playheadSec = (playheadSec + dt) % currentTrack.duration;
            }
        }

        const anySolo = STEM_NAMES.some((n) => channels[n].solo);
        const normPos = currentTrack.duration > 0 ? (playheadSec / currentTrack.duration) : 0;

        for (const name of STEM_NAMES) {
            const ch = channels[name];
            const audible = playing && !ch.muted && (!anySolo || ch.solo);
            let liveRms = 0;
            if (audible && ctx && ch.busId >= 0) {
                try {
                    const l = ctx.getBusRmsL(ch.busId) || 0;
                    const r = ctx.getBusRmsR(ch.busId) || 0;
                    liveRms = Math.min(1, Math.hypot(l, r) * 1.6);
                } catch (_) {}
            }
            // Supplement with exact waveform bin RMS so meters & spatial halos stay lively in headless mode
            const st = currentTrack.stems[name];
            let waveRms = 0;
            if (audible && st && st.bins) {
                const idx = Math.min(st.bins.numBins - 1, Math.floor(normPos * st.bins.numBins));
                const dist = Math.hypot(ch.x, ch.z);
                const atten = 1 / (1 + 0.14 * dist);
                const ratioHz = Math.max(1, ch.filterHz / 200);
                const filtScale = 0.45 + 0.55 * (Math.log(ratioHz) * 0.2222316);
                waveRms = Math.min(1, st.bins.rms[idx] * 2.4 * ch.gain * atten * filtScale);
            }
            const target = Math.max(liveRms, waveRms);
            ch.rms = ch.rms * 0.62 + target * 0.38;
            ch.peak = Math.max(ch.peak * 0.92, ch.rms);
        }

        if (analyser && freqData) {
            try { analyser.getByteFrequencyData(freqData); } catch (_) {}
        }
    }

    function decodeWavFile(path) {
        const c = ensureContext();
        if (!c || typeof c.decodeAudioFile !== 'function') return null;
        return c.decodeAudioFile(path);
    }

    return {
        channels,
        loadTrack,
        replaceStemClip,
        play,
        pause,
        stop,
        seek,
        setStemGain,
        setStemMute,
        setStemSolo,
        setStemFilter,
        setStemPos,
        setMasterGain,
        tick,
        decodeWavFile,
        get playing() { return playing; },
        get playheadSec() { return playheadSec; },
        get masterGain() { return masterGain; },
        get audioReady() { return audioReady; },
        get sampleRate() { return ctx ? ctx.sampleRate : 44100; },
        get freqData() { return freqData; },
    };
}
