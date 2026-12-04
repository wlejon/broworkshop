// targets.js — what the voice is fitted to. The chime is a real recording
// (scene-audio's asset). The knock and the bar stand in for recordings: they
// are made by a different model than the voice (partials whose pitch settles
// after the strike, a raw burst), so the voice can come close but not match
// them exactly, as with a recording.

function modal(sr, seconds, modes, { drift = 0.01, burst = 0.006, burstGain = 0.6, seed = 7 } = {}) {
    const n = Math.round(sr * seconds), out = new Float32Array(n);
    let s = seed >>> 0;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 - 0.5; };
    for (let i = 0; i < n; i++) {
        const t = i / sr;
        let v = 0;
        for (const [f, tau, g] of modes) v += g * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f * t * (1 - drift * Math.exp(-t / 0.05)));
        if (t < burst) v += rnd() * burstGain * (1 - t / burst);
        out[i] = 0.5 * v;
    }
    return { samples: out, sampleRate: sr };
}

export const TARGETS = {
    knock: {
        label: 'wooden knock', kind: 'stand-in',
        note: 'four inharmonic partials, short rings, pitch settling after the strike',
        make: () => modal(48000, 1.0, [[310, 0.22, 0.6], [740, 0.11, 0.35], [1290, 0.05, 0.25], [2210, 0.025, 0.12]]),
    },
    bar: {
        label: 'struck metal bar', kind: 'stand-in',
        note: "a free bar's partials (1 : 2.76 : 5.40 : 8.93), long rings",
        make: () => modal(48000, 2.5, [[523, 0.7, 0.5], [1442, 0.4, 0.3], [2826, 0.2, 0.2], [4671, 0.12, 0.12]], { drift: 0.002, burst: 0.002, burstGain: 0.3 }),
    },
    chime: {
        label: 'chime (recording)', kind: 'recording',
        note: "the first note of scene-audio's pad-chime.ogg, cut where the second begins (0.72 s)",
        path: '/../scene-audio/assets/pad-chime.ogg', from: 0, to: 0.72,
    },
};

/** A recording's span, decoded and mixed to mono. */
function cut(path, from, to) {
    const d = new AudioContext().decodeAudioFile(path);
    const a = Math.round(from * d.sampleRate), b = Math.min(d.numFrames, Math.round(to * d.sampleRate));
    const out = new Float32Array(b - a);
    for (let i = a; i < b; i++) {
        let v = 0;
        for (let c = 0; c < d.channels; c++) v += d.samples[i * d.channels + c];
        out[i - a] = v / d.channels;
    }
    return { samples: out, sampleRate: d.sampleRate };
}

/** A target as bro.ear takes it: {samples, sampleRate}. */
export function targetClip(id) {
    const t = TARGETS[id];
    if (!t.clip) t.clip = t.path ? cut(bro.appDir + t.path, t.from, t.to) : t.make();
    return t.clip;
}
