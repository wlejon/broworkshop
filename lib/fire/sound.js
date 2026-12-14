// sound.js — what a fire sounds like (SynthGraph voices): the roar of its
// burning, low and as loud as it burns, rising as its flames flare; the hiss
// of the steam its wood boils off; and a crack for each speck its char
// throws, a pop for each burst. The cracks are fires.js's sparks' events,
// so what is heard is what is seen.

/** The roar and hiss, held: a voice whose gains and the roar's cutoff are set as the fire goes. */
export const ROAR = {
    layers: {
        roar: { gain: 0, nodes: {
            rn: { type: 'noise', color: 'brown', gain: 're' },
            re: { type: 'env', attack: 0.3, decay: 0.1, sustain: 1, release: 1.5 },
            rlp: { type: 'filter', mode: 'lowpass', input: 'rn', cutoff: 320, q: 0.6 },
        }, output: 'rlp' },
        // (Under it, a big fire's weight: the slow heave of its flames, felt
        // more than heard, which a small fire hardly has.)
        rumble: { gain: 0, nodes: {
            un: { type: 'noise', color: 'brown', gain: 'ue' },
            ue: { type: 'env', attack: 0.5, decay: 0.1, sustain: 1, release: 2.0 },
            ulp: { type: 'filter', mode: 'lowpass', input: 'un', cutoff: 90, q: 0.9 },
        }, output: 'ulp' },
        hiss: { gain: 0, nodes: {
            hn: { type: 'noise', color: 'white', gain: 'he' },
            he: { type: 'env', attack: 0.3, decay: 0.1, sustain: 1, release: 1.0 },
            hhp: { type: 'filter', mode: 'highpass', input: 'hn', cutoff: 3500, q: 0.5 },
        }, output: 'hhp' },
    },
};

/**
 * A crack: char snapping, a click of a millisecond or two with a little
 * woody body after it; louder ones (steam bursting out) with more body.
 */
export const CRACK = {
    layers: {
        click: { nodes: {
            cn: { type: 'noise', color: 'white', gain: 'ce' },
            ce: { type: 'env', attack: 0.0002, decay: { value: 0.003, jitter: 0.6 }, sustain: 0, release: 0.002 },
            chp: { type: 'filter', mode: 'highpass', input: 'cn', cutoff: { value: 1800, jitter: 0.5 }, q: 0.7 },
        }, output: 'chp' },
        body: { gain: { value: 0.5, jitter: 0.6 }, nodes: {
            bn: { type: 'noise', color: 'pink', gain: 'be' },
            be: { type: 'env', attack: 0.0004, decay: { value: 0.025, jitter: 0.6 }, sustain: 0, release: 0.01 },
            bbp: { type: 'filter', mode: 'bandpass', input: 'bn', cutoff: { value: 900, jitter: 0.5 }, q: 1.8 },
        }, output: 'bbp' },
    },
};

/**
 * The sounds of the fire on `foot`, played on `audio` (an AudioContext) if
 * given. update(dt, { power W, flare (its light over its mean), steam kg/s })
 * sets the roar and hiss; crack(at, n) is n specks thrown at once.
 */
export function createFireSound(audio, foot) {
    const roar = new SynthGraph(ROAR), crack = new SynthGraph(CRACK);
    const at = [foot[0], foot[1] + 0.3, foot[2]];
    const id = audio ? audio.playSynth(roar, { position: at, persistent: true }) : null;
    let shown = { roar: -1, rumble: -1, hiss: -1, cutoff: -1 };
    return {
        /** What it last set: the roar's and hiss's gains and the roar's cutoff, Hz. */
        get now() { return shown; },
        cracks: 0,
        update(dt, { power, flare = 1, steam = 0 }) {
            // (Combustion's noise grows as the heat it gives, its loudness as
            // its root; lower as the fire is larger, its eddies so.)
            const kW = power / 1000;
            const swell = Math.min(Math.max(0.6 + 0.6 * flare, 0.3), 2.5);
            const roarGain = 0.07 * (kW / 100) ** 0.6 * swell;
            const rumbleGain = 0.08 * Math.min((kW / 100) ** 1.2, 3) * swell ** 1.5;
            const cutoff = Math.min(Math.max(600 / Math.max(Math.max(kW / 20, 1) ** 0.25, 1e-4), 150), 600);
            const hissGain = 0.02 * Math.min(Math.sqrt(steam / 1e-3), 3);
            shown = { roar: roarGain, rumble: rumbleGain, hiss: hissGain, cutoff };
            if (id != null) audio.reconfigureSynth(id, { 'roar.gain': roarGain, 'rumble.gain': rumbleGain, 'rlp.cutoff': cutoff, 'hiss.gain': hissGain });
        },
        crack(place, n = 1) {
            this.cracks++;
            if (!audio) return;
            // (A lone speck clicks; a burst pops, louder and fuller.)
            audio.playSynth(crack, { position: place, gain: Math.min(0.15 * Math.sqrt(n), 1.2) });
        },
        destroy() { if (id != null) audio.releaseSynth(id); },
    };
}
