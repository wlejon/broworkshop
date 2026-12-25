// stems.js — the parts of a score one by one, dry and in the middle, at one gain for all.

const GAIN = 0.2;
/** Samples of all stems that are kept; past it they are rendered again when they are wanted again. */
const KEPT = 6e7;

/** Interleaved pairs as channels: one when both are the same. */
export function split(samples, channels) {
    if (channels === 1) return [samples];
    const n = samples.length >> 1, l = new Float32Array(n), r = new Float32Array(n);
    let same = true;
    for (let i = 0; i < n; i++) { l[i] = samples[2 * i]; r[i] = samples[2 * i + 1]; if (same && Math.abs(l[i] - r[i]) > 2e-4) same = false; }
    return same ? [l] : [l, r];
}

/**
 * The parts of a score that sound, as stems: [{name, instrument, part, volume, pan, melody, lowest,
 * duration, load()}]. `load()` gives {channels, sampleRate}. Options: `performance`, one of
 * lib/perform's or Score.perform's, `soundfont`, `instruments`, `sampleRate` and `parts`, the
 * numbers of those wanted.
 */
export function stemsOf(score, options) {
    const o = options || {}, rate = o.sampleRate || 48000, performance = o.performance || score.perform(), dry = score.clone(), { melody } = performance;
    for (const p of dry.parts) { p.volume = 1; p.pan = 0; }
    const tail = 1.5, wanted = score.parts.map((_, i) => i).filter((i) => (!o.parts || o.parts.includes(i)) && performance.notes.some((n) => n.part === i)), keep = wanted.length * (performance.duration + tail) * rate < KEPT;
    return wanted.map((part) => {
        const { name, instrument, volume, pan, percussion } = score.parts[part], notes = performance.notes.filter((n) => n.part === part), alone = Object.assign({}, performance, { notes, controls: performance.controls.filter((c) => c.part === part) });
        let kept = null;
        return {
            name, instrument: percussion ? 'drums' : instrument, part, volume, pan: pan === undefined ? null : pan, melody: melody && melody.length ? melody.filter((m) => m === part).length / melody.length : undefined, lowest: notes.reduce((a, n) => Math.min(a, n.midi), 127), duration: performance.duration + tail,
            load() {
                if (kept) return kept;
                const r = dry.render({ performance: alone, soundfont: o.soundfont, instruments: o.instruments, sampleRate: rate, gain: GAIN, reverb: 0, room: { level: 0 }, tail }), sound = { channels: split(r.samples, r.channels), sampleRate: rate };
                if (keep) kept = sound;
                return sound;
            },
        };
    });
}
