// tools/mech-builder/audio_fx.js — Procedural SynthGraph combat & workshop audio.
// Gracefully degrades to a silent no-op if AudioContext or SynthGraph is unavailable in headless mode.

export function createAudioFX() {
    let ctx = null;
    let graphs = null;
    let muted = false;

    function ensureInit() {
        if (ctx || muted) return !!ctx;
        if (typeof AudioContext === 'undefined' || typeof SynthGraph === 'undefined') {
            muted = true;
            return false;
        }
        try {
            ctx = new AudioContext();
            graphs = {
                snap: new SynthGraph({
                    nodes: {
                        o: { type: 'osc', wave: 'triangle', freq: { value: 680, jitter: 0.06 }, gain: 'e' },
                        e: { type: 'env', attack: 0.001, decay: 0.04, sustain: 0, release: 0.01 },
                    },
                    output: 'o',
                }),
                autocannon: new SynthGraph({
                    layers: {
                        crack: {
                            nodes: {
                                n: { type: 'noise', color: 'white', gain: 'e' },
                                e: { type: 'env', attack: 0.0005, decay: { value: 0.032, jitter: 0.15 }, sustain: 0, release: 0.01 },
                                bp: { type: 'filter', mode: 'bandpass', input: 'n', cutoff: { value: 1400, jitter: 0.12 }, q: 1.4 },
                            },
                            output: 'bp',
                        },
                        thump: {
                            gain: 0.75,
                            nodes: {
                                sw: { type: 'sweep', from: 260, to: 58, time: 0.055, curve: 'exp' },
                                o: { type: 'osc', wave: 'sine', freq: 'sw', gain: 'e' },
                                e: { type: 'env', attack: 0.001, decay: 0.065, sustain: 0, release: 0.01 },
                            },
                            output: 'o',
                        },
                    },
                }),
                cannon: new SynthGraph({
                    layers: {
                        blast: {
                            nodes: {
                                n: { type: 'noise', color: 'pink', gain: 'e' },
                                e: { type: 'env', attack: 0.002, decay: 0.34, sustain: 0, release: 0.08 },
                                lp: { type: 'filter', mode: 'lowpass', input: 'n', cutoff: 520, q: 1.1 },
                                sh: { type: 'shaper', mode: 'tanh', input: 'lp', drive: 2.6 },
                            },
                            output: 'sh',
                        },
                        sub: {
                            gain: 0.9,
                            nodes: {
                                sw: { type: 'sweep', from: 135, to: 30, time: 0.28, curve: 'exp' },
                                o: { type: 'osc', wave: 'sine', freq: 'sw', gain: 'e' },
                                e: { type: 'env', attack: 0.002, decay: 0.36, sustain: 0, release: 0.05 },
                            },
                            output: 'o',
                        },
                    },
                }),
                railgun: new SynthGraph({
                    layers: {
                        zap: {
                            nodes: {
                                sw: { type: 'sweep', from: 2600, to: 140, time: 0.16, curve: 'exp' },
                                o: { type: 'osc', wave: 'saw', freq: 'sw', gain: 'e' },
                                e: { type: 'env', attack: 0.001, decay: 0.18, sustain: 0, release: 0.04 },
                                sh: { type: 'shaper', mode: 'tanh', input: 'o', drive: 3.2 },
                            },
                            output: 'sh',
                        },
                        crack: {
                            gain: 0.7,
                            nodes: {
                                n: { type: 'noise', color: 'white', gain: 'e' },
                                e: { type: 'env', attack: 0.0005, decay: 0.09, sustain: 0, release: 0.02 },
                                hp: { type: 'filter', mode: 'highpass', input: 'n', cutoff: 900, q: 0.8 },
                            },
                            output: 'hp',
                        },
                    },
                }),
                missile: new SynthGraph({
                    nodes: {
                        n: { type: 'noise', color: 'pink', gain: 'e' },
                        e: { type: 'env', attack: 0.015, decay: 0.24, sustain: 0, release: 0.05 },
                        bp: { type: 'filter', mode: 'bandpass', input: 'n', cutoff: { value: 920, jitter: 0.18 }, q: 1.8 },
                    },
                    output: 'bp',
                }),
                laser: new SynthGraph({
                    nodes: {
                        sw: { type: 'sweep', from: 1650, to: 380, time: 0.11, curve: 'exp' },
                        o: { type: 'osc', wave: 'saw', freq: 'sw', gain: 'e' },
                        e: { type: 'env', attack: 0.002, decay: 0.12, sustain: 0, release: 0.02 },
                        lp: { type: 'filter', mode: 'lowpass', input: 'o', cutoff: 2400, q: 2.2 },
                    },
                    output: 'lp',
                }),
                impact: new SynthGraph({
                    layers: {
                        crunch: {
                            nodes: {
                                n: { type: 'noise', color: 'pink', gain: 'e' },
                                e: { type: 'env', attack: 0.002, decay: 0.28, sustain: 0, release: 0.08 },
                                lp: { type: 'filter', mode: 'lowpass', input: 'n', cutoff: 640, q: 0.9 },
                            },
                            output: 'lp',
                        },
                        boom: {
                            gain: 0.85,
                            nodes: {
                                sw: { type: 'sweep', from: 110, to: 26, time: 0.30, curve: 'exp' },
                                o: { type: 'osc', wave: 'sine', freq: 'sw', gain: 'e' },
                                e: { type: 'env', attack: 0.002, decay: 0.34, sustain: 0, release: 0.06 },
                            },
                            output: 'o',
                        },
                    },
                }),
            };
            return true;
        } catch (_) {
            muted = true;
            ctx = null;
            return false;
        }
    }

    function play(name, opts = {}) {
        if (muted || !ensureInit() || !graphs[name]) return;
        try {
            ctx.playSynth(graphs[name], { gain: opts.gain ?? 0.35 });
        } catch (_) { /* ignore headless audio device errors */ }
    }

    return {
        setMuted(v) { muted = !!v; },
        get muted() { return muted; },
        snap() { play('snap', { gain: 0.18 }); },
        weapon(kind) {
            if (kind === 'autocannon') play('autocannon', { gain: 0.24 });
            else if (kind === 'heavy_cannon' || kind === 'howitzer_artillery') play('cannon', { gain: 0.55 });
            else if (kind === 'railgun') play('railgun', { gain: 0.45 });
            else if (kind === 'missile_pod') play('missile', { gain: 0.28 });
            else if (kind === 'pulse_laser') play('laser', { gain: 0.28 });
        },
        impact(strength = 1) {
            play('impact', { gain: Math.min(0.6, 0.2 + strength * 0.25) });
        },
        destroy() {
            try { if (ctx && ctx.close) ctx.close(); } catch (_) {}
            ctx = null;
        },
    };
}
