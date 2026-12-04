// match.js — the voice fitted to a target with bro.ear.fit (CMA-ES over the
// SEARCH parameters, every candidate rendered and scored on native threads),
// and what came of it. No DOM.

import { voiceDesc, SEARCH } from "/app/voice.js";
import { targetClip } from "/app/targets.js";

/** The voice sized to the target, the target measured, and a first guess read off the measurement. */
export function prepare(id) {
    const clip = targetClip(id);
    const m = bro.ear.measure(clip, { maxPartials: 8 });
    const desc = voiceDesc(Math.min(6, m.duration));
    const graph = new SynthGraph(desc);
    const p = { id, clip, measure: m, desc, graph, start: graph.render({ seed: 1 }), guess: guess(m) };
    p.guessClip = graph.render({ seed: 1, params: p.guess });
    p.compareStart = bro.ear.compare(p.start, clip);
    p.compareGuess = bro.ear.compare(p.guessClip, clip);
    return p;
}

/** A parameter's value as the description declares it ('res.modes.1.ratio', 'click.gain'). */
export function declared(desc, name) {
    const [head, ...rest] = name.split('.');
    for (const [lid, layer] of Object.entries(desc.layers)) {
        let at = lid === head ? layer : layer.nodes[head];
        if (!at) continue;
        for (const k of rest) at = at[k];
        return typeof at === 'object' ? at.value : at;
    }
    return undefined;
}

const clampTo = (name, v) => {
    const s = SEARCH.find((p) => p.name === name);
    return Math.min(s.max, Math.max(s.min, v));
};

/**
 * Where the search starts: the four strongest partials, low to high, as the
 * modes (pitch, ratios, ring times, levels), and the measured attack as the
 * strike's. A guess only; the search moves every value from it.
 */
export function guess(m) {
    const start = {};
    const parts = (m.partials || []).slice(0, 4).sort((a, b) => a.freqHz - b.freqHz);
    if (parts.length) {
        const f0 = parts[0].freqHz, loud = Math.max(...parts.map((p) => p.peakDb));
        start['res.freq'] = clampTo('res.freq', f0);
        parts.forEach((p, i) => {
            if (i > 0) start[`res.modes.${i}.ratio`] = clampTo(`res.modes.${i}.ratio`, p.freqHz / f0);
            start[`res.modes.${i}.decay`] = clampTo(`res.modes.${i}.decay`, p.t60 || p.ringTime || 0.3);
            start[`res.modes.${i}.gain`] = clampTo(`res.modes.${i}.gain`, 0.5 * Math.pow(10, (p.peakDb - loud) / 20));
        });
    }
    if (m.attackTime) start['ke.attack'] = clampTo('ke.attack', m.attackTime);
    return start;
}

/**
 * Fits the voice to the target from the guess. Synchronous without onDone;
 * with it, runs on a native thread and calls onProgress / onDone as the
 * frames pump.
 */
export function fit(p, { maxEvaluations = 1500, onProgress, onDone } = {}) {
    const params = SEARCH.map((s) => (p.guess[s.name] !== undefined ? { ...s, start: p.guess[s.name] } : s));
    // From a measured guess the search steps small (6% of each range, where
    // the default quarter would throw it away) and does not restart from
    // random points.
    const opts = { params, reference: p.clip, maxEvaluations, seed: 1, sigma: 0.06, restarts: false };
    if (onProgress) opts.onProgress = onProgress;
    if (onDone) opts.onDone = (r, info) => onDone(r && settle(p, r), info);
    const r = bro.ear.fit(p.graph, opts);
    return onDone ? r : settle(p, r);
}

function settle(p, r) {
    p.result = r;
    p.fitted = r.clip;
    p.compareFitted = bro.ear.compare(r.clip, p.clip);
    return p;
}

/**
 * A voice's render at the target's loudness, as compare() hears it (it
 * judges loudness apart): for drawing and for listening side by side.
 */
export function levelled(clip, comparison) {
    const src = clip.getChannelData ? clip.getChannelData(0) : clip.samples;
    const g = Math.pow(10, -comparison.loudnessDiffDb / 20);
    const out = new Float32Array(src.length);
    for (let i = 0; i < src.length; i++) out[i] = src[i] * g;
    return { samples: out, sampleRate: clip.sampleRate };
}

/** The stages p has so far: [label, clip at the target's loudness, comparison]. */
export function stages(p) {
    const s = [['target', p.clip, null],
               ['voice as written', levelled(p.start, p.compareStart), p.compareStart],
               ['measured guess', levelled(p.guessClip, p.compareGuess), p.compareGuess]];
    if (p.fitted) s.push(['searched', levelled(p.fitted, p.compareFitted), p.compareFitted]);
    return s;
}

/** Every stage on one time, frequency and dB scale: ImageData-shaped pixels. */
export function spectrograms(p, width, height = 120) {
    const s = stages(p);
    return bro.ear.spectrogram(s.map((x) => x[1]), { labels: s.map((x) => x[0]), width, height, maxHz: 12000, fontScale: 2 });
}
