// lib/wreck/sound.js — the wreck heard: what breaks and what lands hard (solver.js's
// takeSounds(), listed on the GPU by sound.bk), each ball's blows as it strikes (blows.js) and
// its rolling (ballMotion), played where it happened, from the eye.
//
//   const sound = createWreckSound(scene, wreck);
//   ... each frame: sound.update();
//   sound.add([[x, y, z, size, CAR, speed, 1]]): a sound from outside the wreck (a car thrown).
//
// Each kind of sound is a SynthGraph (procedural: noise, filters, grains), each played as a live
// voice of its own (the JIT's compiled graph, a new seed every time: no two alike), sized by
// its parameters (a big body's lower and longer), positional, with the air's absorption (far,
// it is dull) and the speed of sound's delay (an impact 1.6 km off is heard 4.7 s after it is
// seen), as loud as what broke or landed was big and hard. All of it goes through the wreck's
// bus, compressed there, ahead of the master's limiter. What happened together in a CELL m cube
// is heard as one, louder for how many; at most PER_FRAME new voices a frame and LIVE playing,
// the loudest at the eye kept.

import { audioContext } from "/lib/kit/audio.js";
import { IMPACT } from "./blows.js";   // a ball's blow; how hard: its energy, J

const CELL = 5;          // m: what happened together this near, of a kind, is heard as one
const PER_FRAME = 48;
const LIVE = 96;         // a crack's voice is ~0.25% of a core: these a quarter of the audio thread at most
const LOUD = -20;        // LUFS each kind plays at for gain 1 (its level then sets it)
const MAX_DELAY = 5;     // s: an impact further than 1.7 km is heard this late, no later
const LAND = 10;         // sound.bk's kind of a landing (else a break's mode, shape.bk's M_*)
const TNT = 4.184e6;     // J a kilogram of TNT lets go
const LAND_VOICE = 1.2;  // m: a body landing smaller than this is heard in the roar, not alone
export const CAR = 20;   // a car thrown down or into a wall (add(): the traffic's)

// --- the sounds --------------------------------------------------------------------------------
// Built of four parts, none of them pitched: what breaking stone is, a spray of tiny fractures
// (crackle); what a mass coming down is, a low rough whump (low noise chopped into grains, so a
// crunch, not a drum's smooth decay: a bandpassed burst, decaying clean, was heard as a drum hit,
// and a band swept down as a laser); bits scattering after; and the street's walls sending it
// back, later, duller, quieter (echoes: outdoors among buildings, a dry burst sounds like a toy).

// A crackle: noise grains a few ms long at `rate` a second, over `decay` s.
function crackle(p, { rate, decay, lp = 6000, hp = 150, attack = 0.001 }) {
    return { nodes: {
        [p + 'k']: { type: 'impulses', shape: 'decay', length: { value: 0.003, jitter: 0.5 }, rate: { value: rate, jitter: 0.3 }, jitter: 1, ampJitter: 0.95, gain: p + 'e' },
        [p + 'e']: { type: 'env', attack, decay: { value: decay, jitter: 0.3 }, sustain: 0, release: 0.02 },
        [p + 'n']: { type: 'noise', color: 'white' },
        [p + 'm']: { type: 'mul', a: p + 'k', b: p + 'n' },
        [p + 'l']: { type: 'filter', mode: 'lowpass', input: p + 'm', cutoff: { value: lp, jitter: 0.2 }, q: 0.5 },
        [p + 'h']: { type: 'filter', mode: 'highpass', input: p + 'l', cutoff: hp, q: 0.5 },
    }, output: p + 'h' };
}
// A whump: pink noise in grains (`rate` a second), lowpassed at `lp`, over `decay` s, driven.
function whump(p, { lp, decay, rate = 90, drive = 2, color = 'pink' }) {
    return { nodes: {
        [p + 'n']: { type: 'noise', color },
        [p + 'g']: { type: 'impulses', shape: 'hann', length: { value: 0.012, jitter: 0.5 }, rate: { value: rate, jitter: 0.3 }, jitter: 1, ampJitter: 0.7 },
        [p + 'v']: { type: 'mul', a: p + 'n', b: p + 'g', gain: p + 'e' },
        [p + 'e']: { type: 'env', attack: 0.002, decay: { value: decay, jitter: 0.3 }, sustain: 0, release: 0.03 },
        [p + 'l']: { type: 'filter', mode: 'lowpass', input: p + 'v', cutoff: { value: lp, jitter: 0.2 }, q: 0.5 },
        [p + 's']: { type: 'shaper', mode: 'tanh', input: p + 'l', drive },
    }, output: p + 's' };
}
// Bits scattering: clicks, broad, `rate` a second at first, fewer over `decay` s.
function scatter(p, { rate, decay, band = 1800 }) {
    return { nodes: {
        [p + 'k']: { type: 'impulses', shape: 'decay', length: { value: 0.008, jitter: 0.6 }, rate: { value: rate, jitter: 0.3 }, jitter: 1, ampJitter: 0.9, gain: p + 'e' },
        [p + 'e']: { type: 'env', attack: 0.02, decay: { value: decay, jitter: 0.3 }, sustain: 0, release: 0.1 },
        [p + 'n']: { type: 'noise', color: 'white' },
        [p + 'm']: { type: 'mul', a: p + 'k', b: p + 'n' },
        [p + 'b']: { type: 'filter', mode: 'bandpass', input: p + 'm', cutoff: { value: band, jitter: 0.4 }, q: 0.4 },
    }, output: p + 'b' };
}
// A part as a layer (`extra`: offset, gain).
const layer = (o, extra = {}) => ({ nodes: o.nodes, output: o.output, ...extra });
// The street's echoes of a part: made again (its own noise) at each [delay s, gain, lowpass Hz].
function echoes(make, list) {
    const out = {};
    list.forEach(([t, g, lp], i) => { out[`echo${i}`] = layer(make(`e${i}_`, lp), { offset: t, gain: g }); });
    return out;
}
const STREET = [[0.07, 0.3, 2500], [0.15, 0.2, 1600], [0.26, 0.12, 1000]];

// A break of concrete: its fractures, the mass giving way, its rubble after.
// (Low and long, as concrete gives: brighter and shorter, CLAP heard a drum hit; scored against
// real and toy-like prompts, this was 'rubble and debris falling', 'rocks falling'.)
const CRACK = { layers: {
    crunch: layer(crackle('c', { rate: 350, decay: 0.4, lp: 2500, hp: 80 })),
    body: layer(whump('b', { lp: 180, decay: 0.35, rate: 45 }), { gain: 0.8 }),
    rubble: layer(scatter('r', { rate: 20, decay: 1.8, band: 900 }), { offset: 0.1, gain: 0.45 }),
    ...echoes((p, lp) => crackle(p, { rate: 250, decay: 0.45, lp: lp * 0.5 }), STREET),
} };
// A boom: brown noise through a lowpass closing from `from` to `to` Hz over `time` s (a band
// swept so was a laser; a lowpass closing is a blast's air), over `decay` s, driven.
function boom(p, { from, to, time, decay, drive = 3 }) {
    return { nodes: {
        [p + 'n']: { type: 'noise', color: 'brown', gain: p + 'e' },
        [p + 'e']: { type: 'env', attack: 0.002, decay: { value: decay, jitter: 0.2 }, sustain: 0, release: 0.2 },
        [p + 'w']: { type: 'sweep', from: { value: from, jitter: 0.2 }, to, time, curve: 'exp' },
        [p + 'l']: { type: 'filter', mode: 'lowpass', input: p + 'n', cutoff: p + 'w', q: 0.9 },
        [p + 's']: { type: 'shaper', mode: 'tanh', input: p + 'l', drive },
        [p + 'h']: { type: 'filter', mode: 'highpass', input: p + 's', cutoff: 28, q: 0.7 },
    }, output: p + 'h' };
}
// A ball's blow (IMPACT): a mass struck at tens of m/s, a charge's worth of energy let go at
// once, heard as one goes off: a boom, a rumble rising under it, the face shattering, what it
// threw coming down, and the street's walls answering for half a second. (A sharp report over a
// short low burst was heard as a drum hit: 'an explosion' only once it boomed for a second.)
const IMPACT_S = { layers: {
    boom: layer(boom('b', { from: 1000, to: 45, time: 1.2, decay: 2.2 })),
    rumble: { offset: 0.1, gain: 0.6, nodes: {
        un: { type: 'noise', color: 'brown', gain: 'ue' },
        ue: { type: 'env', attack: 0.25, decay: { value: 2.5, jitter: 0.2 }, sustain: 0, release: 0.4 },
        ul: { type: 'filter', mode: 'lowpass', input: 'un', cutoff: 160, q: 0.7 },
    }, output: 'ul' },
    shatter: layer(crackle('c', { rate: 400, decay: 0.8, lp: 2500 }), { offset: 0.01, gain: 0.45 }),
    debris: layer(scatter('d', { rate: 40, decay: 2.5, band: 1000 }), { offset: 0.25, gain: 0.35 }),
    ...echoes((p, lp) => boom(p, { from: lp, to: 50, time: 0.8, decay: 1.0, drive: 2 }), [[0.12, 0.35, 900], [0.3, 0.22, 600], [0.55, 0.12, 400]]),
} };
// A blast: a boom (brown noise, its lowpass falling), driven hard, and the city's rubble
// rumbling down after it for seconds.
const BLAST = { layers: {
    boom: { nodes: {
        n: { type: 'noise', color: 'brown', gain: 'e' },
        e: { type: 'env', attack: 0.004, decay: { value: 2.5, jitter: 0.2 }, sustain: 0, release: 0.3 },
        sw: { type: 'sweep', from: { value: 900, jitter: 0.2 }, to: 45, time: 1.6, curve: 'exp' },
        lp: { type: 'filter', mode: 'lowpass', input: 'n', cutoff: 'sw', q: 0.9 },
        sh: { type: 'shaper', mode: 'tanh', input: 'lp', drive: 3 },
        hp: { type: 'filter', mode: 'highpass', input: 'sh', cutoff: 28, q: 0.7 },
    }, output: 'hp' },
    rumble: { offset: 0.2, gain: 0.7, nodes: {
        rn: { type: 'noise', color: 'brown', gain: 're' },
        re: { type: 'env', attack: 0.4, decay: { value: 5, jitter: 0.2 }, sustain: 0, release: 0.5 },
        rl: { type: 'filter', mode: 'lowpass', input: 'rn', cutoff: { value: 160, jitter: 0.2 }, q: 0.7 },
    }, output: 'rl' },
    debris: { offset: 0.3, gain: 0.35, nodes: {
        k: { type: 'impulses', shape: 'decay', length: 0.01, rate: { value: 120, jitter: 0.3 }, jitter: 1, ampJitter: 0.9, gain: 'ke' },
        ke: { type: 'env', attack: 0.3, decay: { value: 4, jitter: 0.2 }, sustain: 0, release: 0.3 },
        kn: { type: 'noise', color: 'white' },
        km: { type: 'mul', a: 'k', b: 'kn' },
        st: { type: 'filter', mode: 'bandpass', input: 'km', cutoff: { value: 1500, jitter: 0.3 }, q: 0.7 },
    }, output: 'st' },
} };
// Crushed or shaken loose: grinding (pink noise in grains, bandpassed low), no crack.
const GRIND = { layers: {
    grind: { nodes: {
        n: { type: 'noise', color: 'pink' },
        g: { type: 'impulses', shape: 'hann', rate: { value: 28, jitter: 0.3 }, jitter: 0.8, length: 0.05, ampJitter: 0.7 },
        v: { type: 'mul', a: 'n', b: 'g', gain: 'e' },
        e: { type: 'env', attack: 0.05, decay: { value: 1.1, jitter: 0.3 }, sustain: 0, release: 0.2 },
        bp: { type: 'filter', mode: 'bandpass', input: 'v', cutoff: { value: 350, jitter: 0.3 }, q: 0.9 },
    }, output: 'bp' },
    low: { gain: 0.35, nodes: {
        ln: { type: 'noise', color: 'pink', gain: 'le' },
        le: { type: 'env', attack: 0.03, decay: { value: 0.8, jitter: 0.3 }, sustain: 0, release: 0.2 },
        lp: { type: 'filter', mode: 'bandpass', input: 'ln', cutoff: { value: 140, jitter: 0.2 }, q: 0.8 },
    }, output: 'lp' },
} };
// A body landing: stone crunching under it, the slab's mass (a whump, under the crunch: a short
// low burst on its own was a drum hit), stones thrown off and settling for a second or more.
const THUD = { layers: {
    hit: layer(whump('h', { lp: 220, decay: 0.2, rate: 50 }), { gain: 0.6 }),
    crunch: layer(crackle('c', { rate: 320, decay: 0.28, lp: 2500 })),
    bits: layer(scatter('s', { rate: 16, decay: 1.4, band: 900 }), { offset: 0.05, gain: 0.6 }),
    ...echoes((p, lp) => crackle(p, { rate: 220, decay: 0.33, lp: lp * 0.5 }), STREET),
} };

// A car crashing: its body's mass (a whump), sheet metal crumpling for half a second (crackle,
// mid and up), the shell groaning (low grains), glass tinkling down. (Its panels rung as
// resonator modes, it was a retro game's sound.)
const CRASH = { layers: {
    body: layer(whump('b', { lp: 250, decay: 0.2, rate: 70 }), { gain: 0.7 }),
    crumple: layer(crackle('k', { rate: 260, decay: 0.55, lp: 3500, hp: 500 })),
    groan: layer(whump('w', { lp: 900, decay: 0.5, rate: 40, drive: 1.5 }), { gain: 0.4 }),
    glass: layer(scatter('g', { rate: 60, decay: 1.1, band: 5000 }), { offset: 0.02, gain: 0.45 }),
    ...echoes((p, lp) => crackle(p, { rate: 150, decay: 0.5, lp: lp * 0.8 }), STREET),
} };

// Rubble coming down by the thousand, a loop: a roar of grinding (pink noise, low and mid) and a
// dense clatter of stone (noise grains, a couple of hundred a second).
const ROAR = { layers: {
    low: { nodes: {
        n: { type: 'noise', color: 'pink' },
        bp: { type: 'filter', mode: 'bandpass', input: 'n', cutoff: 110, q: 0.6 },
    }, output: 'bp' },
    mid: { gain: 0.6, nodes: {
        n2: { type: 'noise', color: 'pink' },
        g: { type: 'impulses', shape: 'hann', rate: 40, jitter: 0.9, length: 0.04, ampJitter: 0.8 },
        v: { type: 'mul', a: 'n2', b: 'g' },
        bp2: { type: 'filter', mode: 'bandpass', input: 'v', cutoff: 420, q: 0.8 },
    }, output: 'bp2' },
    clatter: { gain: 0.5, nodes: {
        k: { type: 'impulses', shape: 'decay', length: 0.008, rate: 220, jitter: 1, ampJitter: 0.95 },
        kn: { type: 'noise', color: 'white' },
        km: { type: 'mul', a: 'k', b: 'kn' },
        st: { type: 'filter', mode: 'bandpass', input: 'km', cutoff: 2000, q: 0.6 },
    }, output: 'st' },
}, duration: 4 };
// A ball rolling, a loop: tonnes on the road, a rumble (brown noise, low), grit grinding under
// it (pink noise in grains) and gravel popping (crackle). Heard while it is down, as loud as it
// is heavy and fast, its rumble faster as it is (ROLL_*).
const ROLL = { layers: {
    rumble: { nodes: {
        n: { type: 'noise', color: 'brown' },
        lp: { type: 'filter', mode: 'lowpass', input: 'n', cutoff: 110, q: 0.7 },
    }, output: 'lp' },
    grit: { gain: 0.5, nodes: {
        gn: { type: 'noise', color: 'pink' },
        gg: { type: 'impulses', shape: 'hann', rate: 70, jitter: 0.9, length: 0.02, ampJitter: 0.8 },
        gv: { type: 'mul', a: 'gn', b: 'gg' },
        gb: { type: 'filter', mode: 'bandpass', input: 'gv', cutoff: 500, q: 0.5 },
    }, output: 'gb' },
    gravel: { gain: 0.25, nodes: {
        k: { type: 'impulses', shape: 'decay', length: 0.003, rate: 120, jitter: 1, ampJitter: 0.95 },
        kn: { type: 'noise', color: 'white' },
        km: { type: 'mul', a: 'k', b: 'kn' },
        kl: { type: 'filter', mode: 'lowpass', input: 'km', cutoff: 2500, q: 0.5 },
    }, output: 'kl' },
}, duration: 4 };
const ROLL_GAIN = 0.15;   // at 20 m/s, for a tonne (as the cube root of the tonnes): a 400 t ball a heavy truck's rumble, far under its blows
const ROLL_MAX = 6;
const NBALL = 8;          // the wreck's balls (solver.js)
const ROAR_T = 0.5;       // s the roar follows its level over
const ROAR_GAIN = 0.003;  // its gain for the root of a metre of rubble heard a second (a meteor's, ~10^6 at its height, just under the cap)
const STEAL = 2;

// What each kind plays, how loud it is for a body a metre across (`gain`), the distance its
// loudness falls from for one (`ref`), and about how long it plays (s, for the voice count).
export const BANKS = {
    crack: { desc: CRACK, ref: 6, gain: 0.8, secs: 1.2 },
    blast: { desc: BLAST, ref: 60, gain: 1.0, secs: 5.5 },
    grind: { desc: GRIND, ref: 5, gain: 0.6, secs: 1.3 },
    thud: { desc: THUD, ref: 3, gain: 0.7, secs: 0.7 },
    crash: { desc: CRASH, ref: 2, gain: 0.7, secs: 0.8 },
    impact: { desc: IMPACT_S, ref: 12, gain: 1.0, secs: 3.5 },
};
// How a sound is made bigger or smaller: every frequency in it (filters' cutoffs, sweeps' ends,
// how many fractures a second) times f, every time (envelopes, sweeps, grains) times d. Played
// slower instead, a small stone's crack was a big one's sped up: a toy's.
const FREQ = /\.(cutoff|freq|from|to|rate)$/, TIME = /\.(attack|decay|release|time|length)$/;
function sizer(graph) {
    const fs = [], ts = [];
    for (const [name, p] of Object.entries(graph.params)) {
        if (FREQ.test(name)) fs.push([name, p.value]);
        else if (TIME.test(name)) ts.push([name, p.value]);
    }
    return (f, d) => {
        const o = {};
        for (const [n, v] of fs) o[n] = v * f;
        for (const [n, v] of ts) o[n] = v * d;
        return o;
    };
}
// A body `size` m across: lower and longer as it is bigger (a 4 m slab most of an octave under
// a half-metre stone). A blow of `kg` (TNT's worth): a big one a long low boom, a small one a
// sharp short bang.
const scaleOf = (size) => { const f = Math.min(1.3, Math.max(0.45, 0.85 * Math.pow(size, -0.3))); return [f, 1 / f]; };
const blowOf = (kg) => [Math.min(1.4, Math.max(0.55, 1.25 * Math.pow(Math.max(kg, 0.01), -0.12))),
                        Math.min(1.6, Math.max(0.25, 0.35 * Math.pow(Math.max(kg, 0.01), 0.22)))];
// The wreck's own bus: what it plays summed and held down there by a compressor (a meteor's
// thousands of voices squeezed, not clipped), ahead of the master's limiter.
const BUS = { threshold: 0.25, ratio: 6, attackMs: 1, releaseMs: 200, gain: 0.6 };
function bankOf(kind) {
    if (kind === IMPACT) return 'impact';
    if (kind === LAND) return 'thud';
    if (kind === CAR) return 'crash';
    if (kind === 2) return 'blast';
    if (kind === 1 || kind === 3) return 'grind';
    return 'crack';
}

export function createWreckSound(scene, wreck, opts = {}) {
    const ctx = opts.ctx ?? audioContext();
    ctx.setSpatialMetresPerUnit(1);
    ctx.setSpatialMaxPropagationDelay(MAX_DELAY);
    ctx.setSpatialAirConditions(15, 60);
    const bus = ctx.createBus();
    ctx.setBusCompressorEnabled(bus, true);
    ctx.setBusCompressorThreshold(bus, BUS.threshold);
    ctx.setBusCompressorRatio(bus, BUS.ratio);
    ctx.setBusCompressorAttack(bus, BUS.attackMs);
    ctx.setBusCompressorRelease(bus, BUS.releaseMs);
    ctx.setBusGain(bus, BUS.gain);
    // Each kind a live voice (its graph compiled by the JIT once, every voice its own render: no
    // two alike), sized by its parameters, and measured once to play at LOUD LUFS for gain 1.
    const voices = {};
    for (const [name, b] of Object.entries(BANKS)) {
        const graph = new SynthGraph(b.desc);
        let l = 0;
        for (let s = 0; s < 3; s++) l += (bro.ear.measure(graph.render({ seed: 1000 * s + 17 })).loudness ?? LOUD) / 3;
        voices[name] = { graph, size: sizer(graph), norm: Math.pow(10, (LOUD - l) / 20) };
    }
    const live = [];          // { id, end, loud }: what plays, till when (context time), how loud at the eye
    const stats = { heard: 0, played: 0, dropped: 0, stolen: 0, by: { crack: 0, blast: 0, grind: 0, thud: 0, crash: 0, impact: 0 }, roar: 0 };
    let master = opts.gain ?? 1;
    const extra = [];

    // The roar of rubble coming down, too many for a voice each: one loop (ROAR), where what is
    // heard is (their middle, by size), as loud as the root of how much of it there is a second
    // (sizes summed), followed over ROAR_T s.
    const rg = new SynthGraph(ROAR), rbuf = rg.render({ seed: 5, loop: { length: 3 } }), rd = rbuf.getChannelData(0);
    const rk = Math.pow(10, (LOUD - (bro.ear.measure(rbuf).loudness ?? LOUD)) / 20);
    for (let i = 0; i < rd.length; i++) rd[i] *= rk;
    const roarClip = ctx.createClip(rbuf), roar = ctx.playClip(roarClip, 0, true);
    ctx.setPlaybackBus(roar, bus);
    ctx.setPlaybackSpatialEnabled(roar, true);
    ctx.setPlaybackSpatialMaxDistance(roar, 20000);
    ctx.setPlaybackSpatialAirAbsorption(roar, true);
    // (Not the engine's delay: a loop's line is always full of it, and its gain, after the line,
    // was heard the moment it rose, an impact 1.4 km off roaring as it struck. What is heard is
    // applied as it arrives instead (rq: when, gain, where, how spread).)
    // The balls rolling: a ROLL loop each, started silent, as loud as each rolls.
    const lg = new SynthGraph(ROLL), lbuf = lg.render({ seed: 9, loop: { length: 3 } }), ld = lbuf.getChannelData(0);
    const lk = Math.pow(10, (LOUD - (bro.ear.measure(lbuf).loudness ?? LOUD)) / 20);
    for (let i = 0; i < ld.length; i++) ld[i] *= lk;
    const rollClip = ctx.createClip(lbuf), rolls = [];
    function rollOn() {
        if (!wreck.ballMotion) return;
        for (let id = 0; id < NBALL; id++) {
            const mo = wreck.ballMotion(id);
            const s = mo && mo[3] ? Math.hypot(mo[0], mo[2]) : 0;
            if (!rolls[id]) {
                if (s < 0.5) continue;
                const pb = ctx.playClip(rollClip, 0, true);
                if (pb < 0) continue;
                ctx.setPlaybackBus(pb, bus);
                ctx.setPlaybackSpatialEnabled(pb, true);
                ctx.setPlaybackSpatialMaxDistance(pb, 5000);
                ctx.setPlaybackSpatialAirAbsorption(pb, true);
                rolls[id] = pb;
            }
            const pb = rolls[id];
            if (mo) {
                const p = wreck.ballPose(id);
                ctx.setPlaybackSpatialPosition(pb, p[0], p[1] - mo[5], p[2]);
                ctx.setPlaybackSpatialRefDistance(pb, 10 * mo[5]);
                ctx.setPlaybackRate(pb, Math.min(1.1, Math.max(0.5, (0.55 + s / 50) * Math.pow(mo[5], -0.2))));
            }
            ctx.setPlaybackGain(pb, Math.min(ROLL_MAX, master * ROLL_GAIN * Math.cbrt((mo?.[4] ?? 0) / 1000) * Math.pow(s / 20, 1.2)), 0.08);
        }
    }
    const rp = [0, 0, 0];
    let rRate = 0, rPlaced = false, rRef = 20, lastT = ctx.currentTime;
    const rq = [];

    function listen() {
        const e = scene.cameraEye, v = scene.viewMatrix;
        if (!e) return null;
        ctx.setListenerPosition(e[0], e[1], e[2]);
        // (The view matrix's rows, column-major: its third is backward, its second up.)
        if (v) ctx.setListenerOrientation(-v[2], -v[6], -v[10], v[1], v[5], v[9]);
        return e;
    }
    function play(c, eye, now) {
        const b = BANKS[c.bank];
        // (Loudness: a body's sound is as its size, and a break's or landing's as how hard; many
        // at once louder by the root of how many.)
        const size = Math.min(Math.max(c.r, 0.3), 12);
        const hard = c.bank === 'thud' ? Math.min(c.hard / 8, 2) : c.bank === 'crash' ? Math.min(c.hard / 10, 2) : 1;
        // (A blast as big as its crater, louder than anything it brings down: a meteor's boom over
        // its rubble's roar, not lost in it.)
        const big = c.bank === 'blast' ? Math.min(Math.pow(Math.max(c.r, 1), 0.7) / 4, 16) : 1;
        // (A blow as loud as the charge it lets go, by the cube root of the kilograms (a blast's
        // reach), its strike's share of what the ball carries: a 400 t shot at 90 m/s, ~120 kg, half
        // a meteor's boom; a 2 t one at 150 m/s, ~1.6 kg, a fifth of that; over the cracks and
        // thuds of what it breaks. (Small, it is short and sharp; big, long and low: blowOf.)
        const kg = c.bank === 'impact' ? c.hard / TNT : 0;
        const level = c.bank === 'impact' ? Math.min(8, 1.5 * Math.cbrt(Math.max(kg, 0.01)))
            : Math.min(c.bank === 'blast' ? 16 : 4, b.gain * Math.pow(size, 0.7) * hard * big * Math.sqrt(c.n) / 4);
        const v = voices[c.bank];
        const [f, d] = c.bank === 'impact' ? blowOf(kg) : c.bank === 'blast' ? [1, 1] : scaleOf(size);
        const id = ctx.playSynth(v.graph, { gain: master * v.norm * level, bus, position: [c.x, c.y, c.z], params: v.size(f, d) });
        if (id < 0) return;
        ctx.setPlaybackSpatialRefDistance(id, c.bank === 'impact' ? b.ref * Math.max(1, Math.cbrt(kg)) : b.ref * size);
        ctx.setPlaybackSpatialMaxDistance(id, 20000);
        ctx.setPlaybackSpatialAirAbsorption(id, true);
        ctx.setPlaybackSpatialPropagationDelay(id, true);
        const dist = Math.hypot(c.x - eye[0], c.y - eye[1], c.z - eye[2]);
        live.push({ id, end: now + Math.min(dist / 343, MAX_DELAY) + b.secs * d + 0.5, loud: c.loud });
        stats.played++; stats.by[c.bank]++;
    }
    // The roar, from this frame's sounds (`heard`) over `dt` s.
    function roarOn(heard, dt, eye, now) {
        let w = 0, x = 0, y = 0, z = 0;
        for (const s of heard) {
            if ((s[4] | 0) === 2 || (s[4] | 0) === IMPACT) continue;
            const r = Math.max(s[3], 0.3) * s[6];
            w += r; x += r * s[0]; y += r * s[1]; z += r * s[2];
        }
        const a = Math.min(1, dt / ROAR_T);
        rRate += a * (w / Math.max(dt, 1e-3) - rRate);
        if (w > 0) {
            x /= w; y /= w; z /= w;
            // (Its loudness falls from as far as what is heard is spread: a field of rubble is
            // heard as a field, not a point.)
            let sp = 0;
            for (const s of heard) if ((s[4] | 0) !== 2 && (s[4] | 0) !== IMPACT) sp += Math.max(s[3], 0.3) * s[6] * ((s[0] - x) ** 2 + (s[2] - z) ** 2);
            const b = rPlaced ? Math.min(1, 2 * a) : 1;
            rp[0] += b * (x - rp[0]); rp[1] += b * (y - rp[1]); rp[2] += b * (z - rp[2]);
            rPlaced = true;
            rRef = Math.max(20, Math.sqrt(sp / w));
        }
        stats.roar = rRate;
        if (rPlaced) {
            const d = Math.hypot(rp[0] - eye[0], rp[1] - eye[1], rp[2] - eye[2]);
            rq.push({ t: now + Math.min(d / 343, MAX_DELAY), g: Math.min(3, master * ROAR_GAIN * Math.sqrt(rRate)),
                      x: rp[0], y: rp[1], z: rp[2], ref: rRef });
        }
        // (What has reached the eye by now: the last of it.)
        let k = -1;
        while (k + 1 < rq.length && rq[k + 1].t <= now) k++;
        if (k >= 0) {
            const q = rq[k];
            rq.splice(0, k + 1);
            ctx.setPlaybackSpatialPosition(roar, q.x, q.y, q.z);
            ctx.setPlaybackSpatialRefDistance(roar, q.ref);
            ctx.setPlaybackGain(roar, q.g, 0.1);
        }
    }

    return {
        stats,
        set gain(g) { master = g; },
        // Sounds from outside the wreck, played with its own: each [x, y, z, size m, kind (CAR),
        // how hard (m/s), how many].
        add(list) { for (const s of list) extra.push(s); },
        get gain() { return master; },
        update() {
            const own = wreck.takeSounds(), heard = extra.length ? own.concat(extra.splice(0)) : own;
            const eye = listen();
            if (!eye) return;
            const now = ctx.currentTime, dt = now - lastT;
            lastT = now;
            roarOn(own, dt, eye, now);
            rollOn();
            if (heard.length === 0) return;
            stats.heard += heard.length;
            for (let i = live.length - 1; i >= 0; i--) if (live[i].end < now || !ctx.isClipPlaying(live[i].id)) live.splice(i, 1);
            // (Together in a cell, of a kind: one sound, the biggest's place and size.)
            const cells = new Map();
            for (const s of heard) {
                const bank = bankOf(s[4] | 0);
                // (A small body landing is one of thousands: heard in the roar. A voice each, a
                // street's rubble was a patter of taps, a drum played.)
                if (bank === 'thud' && s[3] < LAND_VOICE) continue;
                const key = `${bank}:${Math.floor(s[0] / CELL)}:${Math.floor(s[1] / CELL)}:${Math.floor(s[2] / CELL)}`;
                const c = cells.get(key);
                if (!c) cells.set(key, { bank, x: s[0], y: s[1], z: s[2], r: s[3], hard: s[5], n: s[6] });
                else {
                    c.n += s[6];
                    if (s[3] > c.r) { c.x = s[0]; c.y = s[1]; c.z = s[2]; c.r = s[3]; }
                    c.hard = Math.max(c.hard, s[5]);
                }
            }
            // (The loudest at the eye first: as big, many and near.)
            const list = [...cells.values()];
            for (const c of list) {
                const d = Math.max(1, Math.hypot(c.x - eye[0], c.y - eye[1], c.z - eye[2]));
                c.loud = c.bank === 'impact' ? 1e3 * Math.cbrt(Math.max(c.hard / TNT, 0.01)) / d
                    : BANKS[c.bank].ref * Math.max(c.r, 0.3) * Math.sqrt(c.n) / d;
            }
            list.sort((a, b) => b.loud - a.loud);
            // (LIVE playing, one louder by STEAL than the quietest playing takes its place: a far
            // field's voices, alive their delay and their length, held out a near crash.)
            for (let i = 0; i < list.length; i++) {
                const c = list[i];
                if (i >= PER_FRAME || c.loud < 0.002) { stats.dropped++; continue; }
                if (live.length >= LIVE) {
                    let q = 0;
                    for (let j = 1; j < live.length; j++) if (live[j].loud < live[q].loud) q = j;
                    if (c.loud < STEAL * live[q].loud) { stats.dropped++; continue; }
                    ctx.setPlaybackGain(live[q].id, 0, 0.05);
                    live.splice(q, 1);
                    stats.stolen++;
                }
                play(c, eye, now);
            }
        },
        destroy() {
            ctx.stopClip(roar);
            ctx.deleteClip(roarClip);
            for (const pb of rolls) if (pb !== undefined) ctx.stopClip(pb);
            ctx.deleteClip(rollClip);
            for (const l of live) ctx.stopClip(l.id);
            ctx.deleteBus(bus);
        },
    };
}
