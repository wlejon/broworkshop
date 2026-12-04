// voice.js — the procedural voice fitted to each target: a body of four
// resonant modes rung by noise (a short burst strikes it, a held one bows or
// swells it) under a bright click. Its shape is fixed; its numbers are what
// the fit moves.

export function voiceDesc(duration) {
    return {
        duration,
        layers: {
            click: { gain: 0.3, nodes: {
                n: { type: 'noise', color: 'white', gain: 'e' },
                e: { type: 'env', attack: 0.0005, decay: 0.01, sustain: 0, release: 0.005 },
                hp: { type: 'filter', mode: 'highpass', input: 'n', cutoff: 2500, q: 0.7 },
            }, output: 'hp' },
            body: { nodes: {
                k: { type: 'noise', color: 'pink', gain: 'ke' },
                ke: { type: 'env', attack: 0.0005, decay: 0.004, sustain: 0, release: 0.002 },
                res: { type: 'resonator', input: 'k', freq: 400, modes: [
                    { ratio: 1, decay: 0.3, gain: 0.5 },
                    { ratio: 2.3, decay: 0.15, gain: 0.3 },
                    { ratio: 4.1, decay: 0.08, gain: 0.2 },
                    { ratio: 6.5, decay: 0.05, gain: 0.1 }] },
            }, output: 'res' },
        },
    };
}

/** What the fit searches: the pitch, each mode's place, ring and level, the strike and the click. */
export const SEARCH = [
    { name: 'res.freq', min: 60, max: 3000, scale: 'log' },
    { name: 'res.modes.0.decay', min: 0.02, max: 6, scale: 'log' },
    { name: 'res.modes.0.gain', min: 0.02, max: 1, scale: 'log' },
    { name: 'res.modes.1.ratio', min: 1.1, max: 8, scale: 'log' },
    { name: 'res.modes.1.decay', min: 0.01, max: 6, scale: 'log' },
    { name: 'res.modes.1.gain', min: 0.01, max: 1, scale: 'log' },
    { name: 'res.modes.2.ratio', min: 1.5, max: 14, scale: 'log' },
    { name: 'res.modes.2.decay', min: 0.01, max: 6, scale: 'log' },
    { name: 'res.modes.2.gain', min: 0.005, max: 1, scale: 'log' },
    { name: 'res.modes.3.ratio', min: 2, max: 20, scale: 'log' },
    { name: 'res.modes.3.decay', min: 0.005, max: 6, scale: 'log' },
    { name: 'res.modes.3.gain', min: 0.002, max: 1, scale: 'log' },
    // The excitation: a strike (short attack, no sustain) or a bowing,
    // swelling one (a slow attack held), so pads are in reach too.
    { name: 'ke.attack', min: 0.0005, max: 2, scale: 'log' },
    { name: 'ke.decay', min: 0.0005, max: 2, scale: 'log' },
    { name: 'ke.sustain', min: 0, max: 1, scale: 'linear' },
    { name: 'ke.release', min: 0.002, max: 3, scale: 'log' },
    { name: 'click.gain', min: 0.001, max: 1, scale: 'log' },
];
