// ml_bridge.js — Real bro.music.loadSeparator (htdemucs_ft), native local
// bro.rave.loadRave discovery (same pattern as demos/rave-lab), and spectral
// separation / DSP timbre fallbacks.

import { findWeights, weightPath } from '/lib/kit/weights.js';
import {
    STEM_NAMES,
    applyDspTimbre,
    computeSdrDb,
    computeWaveBins,
    planarToInterleaved,
    resamplePlanar,
    separateMasterSpectral,
} from '/app/tracks.js';

const RAVE_ROOT = 'brosoundml-data/rave';

const RAVE_LABELS = {
    organ_bach_z16:      'Organ Bach (z16)',
    sax_soprano_z20:     'Soprano Sax (z20)',
    magnets_z8:          'Magnets (z8)',
    birds_dawnchorus_z8: 'Dawn Chorus (z8)',
    guitar_z16:          'Guitar (z16)',
    voice_vocalset_z16:  'VocalSet (z16)',
    organ_archive_z16:   'Organ Archive (z16)',
    water_z16:           'Water (z16)',
    birds_pluma_z12:     'Pluma Birds (z12)',
    crozzoli_z18:        'Crozzoli (z18)',
};

const PRIORITY_RAVE_IDS = [
    'organ_bach_z16',
    'sax_soprano_z20',
    'magnets_z8',
    'birds_dawnchorus_z8',
    'guitar_z16',
    'voice_vocalset_z16',
];

function prettyRaveLabel(id) {
    if (RAVE_LABELS[id]) return RAVE_LABELS[id];
    const parts = String(id).split('_');
    const last = parts[parts.length - 1];
    const hasZ = /^z\d+$/i.test(last);
    const words = (hasZ ? parts.slice(0, -1) : parts)
        .map((w) => w ? w[0].toUpperCase() + w.slice(1) : '');
    return words.join(' ') + (hasZ ? ' (' + last + ')' : '');
}

function safeModelsFind(name) {
    try {
        if (typeof bro !== 'undefined' && bro && bro.models && typeof bro.models.find === 'function') {
            return bro.models.find(name) || null;
        }
    } catch (_) {}
    return null;
}

function safeFindWeights(candidates, probe) {
    try {
        return findWeights(candidates, { probe });
    } catch (_) {
        return null;
    }
}

/** Scan brosoundml-data/rave identically to demos/rave-lab. */
function scanLocalRaveDirs() {
    const found = new Map();
    try {
        const fs = require('fs');
        const root = weightPath(RAVE_ROOT);
        if (root && fs.existsSync(root)) {
            const entries = fs.readdirSync(root).sort();
            for (const d of entries) {
                const full = root + '/' + d;
                if (fs.existsSync(full + '/config.json')) {
                    found.set(d, full);
                }
            }
        }
    } catch (_) {}
    return found;
}

export function probeModels() {
    const musicApi = typeof bro !== 'undefined' && bro && bro.music && typeof bro.music.loadSeparator === 'function';
    const raveApi  = typeof bro !== 'undefined' && bro && bro.rave  && typeof bro.rave.loadRave === 'function';

    const htdemucsDir =
        safeModelsFind('htdemucs_ft') ||
        safeFindWeights([
            'brosoundml/weights/htdemucs_ft',
            'brosoundml-data/htdemucs_ft',
            'htdemucs_ft',
        ], 'config.json');

    const localRave = scanLocalRaveDirs();
    const seen = new Set();
    const raveModels = [];

    function pushRave(id) {
        if (seen.has(id)) return;
        seen.add(id);
        const dir =
            localRave.get(id) ||
            safeModelsFind('rave/' + id) ||
            safeModelsFind(id) ||
            safeFindWeights([RAVE_ROOT + '/' + id, 'brosoundml/weights/rave/' + id], 'config.json');
        raveModels.push({
            id,
            label: prettyRaveLabel(id),
            dir: dir || null,
            neuralAvailable: !!(raveApi && dir),
        });
    }

    for (const id of PRIORITY_RAVE_IDS) pushRave(id);
    for (const id of localRave.keys()) pushRave(id);

    const detectedRaveCount = raveModels.filter((m) => m.neuralAvailable).length;

    return {
        musicApi,
        raveApi,
        htdemucsDir,
        htdemucsReady: !!(musicApi && htdemucsDir),
        raveModels,
        detectedRaveCount,
    };
}

let cachedSeparator = null;
let cachedSeparatorMode = null;
const raveCache = new Map();

/**
 * Run real HTDemucs neural separation when weights & API are available.
 * Never fabricates neural outputs when weights are absent: returns an honest
 * status explaining where htdemucs_ft weights live.
 */
export function runHtdemucsSeparation(probe, track, mode, callbacks) {
    const cb = callbacks || {};
    const onProgress = cb.onProgress || (() => {});
    const onDone = cb.onDone || (() => {});

    if (!probe.musicApi) {
        onDone({
            ok: false,
            unavailable: true,
            reason: 'bro.music.loadSeparator is not compiled into this build (enable soundml pack).',
            hint: 'Use Spectral Separation Demo below or keep ground-truth stems live.',
        });
        return null;
    }

    if (!probe.htdemucsDir) {
        onDone({
            ok: false,
            unavailable: true,
            reason: 'htdemucs_ft weights not installed locally.',
            hint: 'Install via brosoundml/tools/htdemucs_convert.py into bro.models, or run the Spectral Separation Demo.',
        });
        return null;
    }

    const stemsToRun = mode === 'vocals' ? ['vocals'] : STEM_NAMES.slice();
    const startMs = performance.now();

    function invokeSep(sep) {
        onProgress(0.15, 'Separating ' + stemsToRun.join(', ') + ' on ' + (sep.device || 'GPU') + '…');
        try {
            return sep.separate(
                { samples: track.masterPlanar, channels: 2, sampleRate: track.sampleRate },
                {
                    stems: stemsToRun,
                    onProgress: ({ done, total }) => {
                        const frac = total > 0 ? (0.15 + 0.85 * (done / total)) : 0.5;
                        onProgress(frac, 'HTDemucs forward ' + done + '/' + total + '…');
                    },
                    onDone: (res, info) => {
                        if (!res || (info && (info.error || info.cancelled))) {
                            onDone({
                                ok: false,
                                unavailable: false,
                                reason: (info && info.error) || 'Separation cancelled',
                            });
                            return;
                        }
                        const sdr = {};
                        const outStems = {};
                        for (const name of res.names) {
                            const stemObj = res.stems[name];
                            if (!stemObj || !stemObj.samples) continue;
                            let planar = stemObj.samples;
                            if (stemObj.frames !== track.frames) {
                                planar = resamplePlanar(planar, stemObj.frames, track.frames);
                            }
                            outStems[name] = {
                                planar,
                                interleaved: planarToInterleaved(planar, track.frames),
                                bins: computeWaveBins(planar, track.frames, 160),
                            };
                            if (!track.isCustomWav && track.stems[name]) {
                                sdr[name] = computeSdrDb(planar, track.stems[name].originalPlanar);
                            }
                        }
                        onDone({
                            ok: true,
                            backend: 'htdemucs',
                            device: sep.device || 'GPU',
                            elapsedMs: performance.now() - startMs,
                            names: res.names,
                            stems: outStems,
                            sdr,
                        });
                    },
                }
            );
        } catch (err) {
            onDone({
                ok: false,
                unavailable: false,
                reason: String((err && err.message) || err),
            });
            return null;
        }
    }

    if (cachedSeparator && cachedSeparator.loaded &&
        (cachedSeparatorMode === 'all4' || cachedSeparatorMode === mode)) {
        return invokeSep(cachedSeparator);
    }

    onProgress(0.05, 'Loading htdemucs_ft (' + (mode === 'vocals' ? '170 MB vocals' : '670 MB 4-stem') + ')…');
    try {
        return bro.music.loadSeparator(probe.htdemucsDir, {
            stems: stemsToRun,
            onReady: (sep) => {
                cachedSeparator = sep;
                cachedSeparatorMode = mode;
                invokeSep(sep);
            },
            onError: (err) => {
                onDone({
                    ok: false,
                    unavailable: false,
                    reason: 'loadSeparator failed: ' + String(err),
                });
            },
        });
    } catch (err) {
        onDone({
            ok: false,
            unavailable: err && err.code === 'EACCES',
            reason: String((err && err.message) || err),
            hint: 'Grant folder read access or place weights in bro.models directory.',
        });
        return null;
    }
}

/**
 * Interactive Spectral Separation Demo: mixes the 4 stems into stereo Master Mix
 * and runs a real frequency + transient + mid/side separation pass, computing
 * real reconstruction dB SDR for all 4 stems.
 */
export function runSpectralSeparationDemo(track) {
    const t0 = performance.now();
    // Re-sum clean ground-truth stems into stereo master mix
    const master = new Float32Array(track.frames * 2);
    for (let i = 0; i < track.frames * 2; i++) {
        let sum = 0;
        for (const s of STEM_NAMES) sum += track.stems[s].originalPlanar[i];
        master[i] = Math.tanh(sum * 0.92);
    }
    const separated = separateMasterSpectral(master, track.frames, track.sampleRate);
    const outStems = {};
    const sdr = {};
    for (const name of STEM_NAMES) {
        const planar = separated[name];
        outStems[name] = {
            planar,
            interleaved: planarToInterleaved(planar, track.frames),
            bins: computeWaveBins(planar, track.frames, 160),
        };
        if (!track.isCustomWav) {
            sdr[name] = computeSdrDb(planar, track.stems[name].originalPlanar);
        }
    }
    return {
        ok: true,
        backend: 'spectral-demo',
        device: 'CPU DSP',
        elapsedMs: performance.now() - t0,
        names: STEM_NAMES.slice(),
        stems: outStems,
        sdr,
    };
}

/**
 * Transform a stem using real bro.rave.loadRave when local weights are
 * available, or cleanly fall back to the harmonic DSP timbre shaper.
 */
export function runStemTimbreTransfer(modelInfo, track, stemName, callbacks) {
    const cb = callbacks || {};
    const onDone = cb.onDone || (() => {});
    const stem = track && track.stems[stemName];
    if (!stem) {
        onDone({ ok: false, reason: 'No active stem' });
        return;
    }
    const srcPlanar = stem.originalPlanar;
    const frames = track.frames;

    function finishWithDsp(note) {
        const t0 = performance.now();
        const shaped = applyDspTimbre(srcPlanar, frames, track.sampleRate, modelInfo.id);
        onDone({
            ok: true,
            backend: 'dsp-fallback',
            shortTag: 'DSP FX',
            label: modelInfo.label + ' · DSP',
            note,
            elapsedMs: performance.now() - t0,
            planar: shaped,
            interleaved: planarToInterleaved(shaped, frames),
            bins: computeWaveBins(shaped, frames, 160),
        });
    }

    if (!modelInfo.neuralAvailable || !modelInfo.dir) {
        finishWithDsp('RAVE weights absent; applied harmonic DSP timbre shaper.');
        return;
    }

    function runLoadedRave(rave) {
        try {
            const t0 = performance.now();
            const raveRate = rave.sampleRate || 48000;
            const totalRatio = Math.max(256, rave.totalRatio || 2048);
            const trackRate = Math.max(1, track.sampleRate || 44100);
            const monoInFrames = Math.max(totalRatio, Math.round(frames * (raveRate / trackRate)));
            const mono = new Float32Array(monoInFrames);
            const ratio = frames / monoInFrames;
            for (let i = 0; i < monoInFrames; i++) {
                const idx = Math.min(frames - 1, (i * ratio) | 0);
                mono[i] = 0.5 * (srcPlanar[idx] + srcPlanar[frames + idx]);
            }

            // Process in ~1.5s chunks aligned to totalRatio so Vulkan buffers stay small & fast
            const chunkSamples = Math.max(totalRatio * 8, Math.floor((raveRate * 1.5) / totalRatio) * totalRatio);
            const outL = [];
            const outR = [];
            let totalOutFrames = 0;

            for (let off = 0; off < monoInFrames; off += chunkSamples) {
                const end = Math.min(monoInFrames, off + chunkSamples);
                const len = end - off;
                if (len < totalRatio) break;
                const alignedLen = Math.floor(len / totalRatio) * totalRatio;
                const slice = mono.subarray(off, off + alignedLen);
                const enc = rave.encode(slice);
                const dec = rave.decode(enc.latent, enc.frames, {
                    channels: 2,
                    stereoWidth: 0.85,
                    seed: 42,
                });
                const ch = Math.max(1, dec.channels || 2);
                const dFrames = Math.floor(dec.samples.length / ch);
                const cL = new Float32Array(dFrames);
                const cR = new Float32Array(dFrames);
                if (ch >= 2) {
                    for (let i = 0; i < dFrames; i++) {
                        cL[i] = dec.samples[i * 2];
                        cR[i] = dec.samples[i * 2 + 1];
                    }
                } else {
                    cL.set(dec.samples.subarray(0, dFrames));
                    cR.set(dec.samples.subarray(0, dFrames));
                }
                outL.push(cL);
                outR.push(cR);
                totalOutFrames += dFrames;
            }

            const decPlanar = new Float32Array(Math.max(1, totalOutFrames) * 2);
            let writePos = 0;
            for (let c = 0; c < outL.length; c++) {
                decPlanar.set(outL[c], writePos);
                decPlanar.set(outR[c], totalOutFrames + writePos);
                writePos += outL[c].length;
            }
            const matched = resamplePlanar(decPlanar, Math.max(1, totalOutFrames), frames);
            onDone({
                ok: true,
                backend: 'rave-neural',
                device: rave.device || 'GPU',
                shortTag: 'RAVE ' + (rave.nLatent || 'z') + 'z',
                label: modelInfo.label + ' · RAVE',
                note: 'RAVE neural resynthesis (' + rave.nLatent + 'z · ' + (rave.device || 'GPU') + ')',
                elapsedMs: performance.now() - t0,
                planar: matched,
                interleaved: planarToInterleaved(matched, frames),
                bins: computeWaveBins(matched, frames, 160),
            });
        } catch (err) {
            finishWithDsp('RAVE inference fallback: ' + String((err && err.message) || err));
        }
    }

    if (raveCache.has(modelInfo.id)) {
        runLoadedRave(raveCache.get(modelInfo.id));
        return;
    }

    try {
        bro.rave.loadRave(modelInfo.dir, {
            onReady: (rave) => {
                raveCache.set(modelInfo.id, rave);
                runLoadedRave(rave);
            },
            onError: (err) => {
                finishWithDsp('RAVE load fallback (' + String(err) + ')');
            },
        });
    } catch (err) {
        finishWithDsp('RAVE load fallback (' + String((err && err.message) || err) + ')');
    }
}
