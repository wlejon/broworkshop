// lib/wreck/sound.js — the wreck heard: what breaks and what lands hard (solver.js's
// takeSounds(), listed on the GPU by sound.bk) played where it happened, from the eye.
//
//   const sound = createWreckSound(scene, wreck);
//   ... each frame: sound.update();
//   sound.add([[x, y, z, size, CAR, speed, 1]]): a sound from outside the wreck (a car thrown).
//
// Each kind of sound is a SynthGraph (procedural: noise, filters, resonators, rattles), a few
// variants of each rendered to clips once. A clip plays positional, with the air's absorption
// (far, it is dull) and the speed of sound's delay (an impact 1.6 km off is heard 4.7 s after
// it is seen), slowed for a big body (a deeper sound) and as loud as what broke or landed was big
// and hard. What happened together in a CELL m square is heard as one, louder for how many; at
// most PER_FRAME new sounds a frame and LIVE playing, the loudest at the eye kept.

import { audioContext } from "/lib/kit/audio.js";

const CELL = 25;
const PER_FRAME = 10;
const LIVE = 48;
const VARIANTS = 5;
const LOUD = -20;        // LUFS each sound is rendered at (its gain then sets it)
const MAX_DELAY = 5;     // s: an impact further than 1.7 km is heard this late, no later
const LAND = 10;         // sound.bk's kind of a landing (else a break's mode, shape.bk's M_*)
export const CAR = 20;   // a car thrown down or into a wall (add(): the traffic's)

// --- the sounds --------------------------------------------------------------------------------
// A break of concrete: a crack (bright noise, a few ms), a body (a bandpassed thump falling in
// pitch), and the rubble after it: grains of stone clicking (short bursts of noise, bandpassed),
// fewer and fewer.
const CRACK = { layers: {
    crack: { gain: 0.5, nodes: {
        n: { type: 'noise', color: 'white', gain: 'e' },
        e: { type: 'env', attack: 0.0005, decay: { value: 0.05, jitter: 0.3 }, sustain: 0, release: 0.01 },
        hp: { type: 'filter', mode: 'highpass', input: 'n', cutoff: { value: 900, jitter: 0.25 }, q: 0.8 },
    }, output: 'hp' },
    body: { offset: 0.003, gain: 0.9, nodes: {
        bn: { type: 'noise', color: 'pink' },
        sw: { type: 'sweep', from: { value: 700, jitter: 0.2 }, to: 120, time: 0.2, curve: 'exp' },
        bp: { type: 'filter', mode: 'bandpass', input: 'bn', cutoff: 'sw', q: 1.4, gain: 'be' },
        be: { type: 'env', attack: 0.002, decay: { value: 0.35, jitter: 0.2 }, sustain: 0, release: 0.05 },
        sh: { type: 'shaper', mode: 'tanh', input: 'bp', drive: 2 },
    }, output: 'sh' },
    rubble: { offset: 0.04, gain: 0.5, nodes: {
        k: { type: 'impulses', shape: 'decay', length: 0.01, rate: { value: 45, jitter: 0.3 }, jitter: 0.9, ampJitter: 0.8, gain: 're' },
        re: { type: 'env', attack: 0.01, decay: { value: 0.9, jitter: 0.3 }, sustain: 0, release: 0.1 },
        kn: { type: 'noise', color: 'white' },
        km: { type: 'mul', a: 'k', b: 'kn' },
        st: { type: 'filter', mode: 'bandpass', input: 'km', cutoff: { value: 2600, jitter: 0.3 }, q: 0.7 },
    }, output: 'st' },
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
// A body landing: a thud (pink noise about 150 Hz, short: brown noise's was all under 60 Hz,
// felt more than heard) and a clatter of stone on stone, which is what carries.
const THUD = { layers: {
    thud: { nodes: {
        n: { type: 'noise', color: 'pink', gain: 'e' },
        e: { type: 'env', attack: 0.001, decay: { value: 0.22, jitter: 0.3 }, sustain: 0, release: 0.03 },
        lp: { type: 'filter', mode: 'bandpass', input: 'n', cutoff: { value: 160, jitter: 0.3 }, q: 1.0 },
        sh: { type: 'shaper', mode: 'tanh', input: 'lp', drive: 2 },
    }, output: 'sh' },
    clack: { gain: 0.7, nodes: {
        k: { type: 'impulses', shape: 'decay', length: 0.01, rate: { value: 18, jitter: 0.4 }, jitter: 1, ampJitter: 0.7, gain: 'ke' },
        ke: { type: 'env', attack: 0.001, decay: { value: 0.3, jitter: 0.3 }, sustain: 0, release: 0.05 },
        kn: { type: 'noise', color: 'white' },
        km: { type: 'mul', a: 'k', b: 'kn' },
        st: { type: 'filter', mode: 'bandpass', input: 'km', cutoff: { value: 2200, jitter: 0.3 }, q: 0.7 },
    }, output: 'st' },
} };

// A car crashing: its body's thump (low, driven), sheet metal crumpling (noise bursts through a
// narrow band, ringing a little) and glass breaking (short bright grains, falling away).
const CRASH = { layers: {
    body: { nodes: {
        n: { type: 'noise', color: 'pink', gain: 'e' },
        e: { type: 'env', attack: 0.001, decay: { value: 0.18, jitter: 0.3 }, sustain: 0, release: 0.03 },
        bp: { type: 'filter', mode: 'bandpass', input: 'n', cutoff: { value: 220, jitter: 0.3 }, q: 1.2 },
        sh: { type: 'shaper', mode: 'tanh', input: 'bp', drive: 3 },
    }, output: 'sh' },
    crumple: { gain: 0.8, nodes: {
        ck: { type: 'impulses', shape: 'decay', length: 0.015, rate: { value: 70, jitter: 0.4 }, jitter: 1, ampJitter: 0.8, gain: 'cke' },
        cke: { type: 'env', attack: 0.002, decay: { value: 0.28, jitter: 0.3 }, sustain: 0, release: 0.05 },
        ckn: { type: 'noise', color: 'white' },
        ckm: { type: 'mul', a: 'ck', b: 'ckn' },
        st: { type: 'filter', mode: 'bandpass', input: 'ckm', cutoff: { value: 1400, jitter: 0.25 }, q: 4 },
    }, output: 'st' },
    glass: { gain: 0.5, nodes: {
        gk: { type: 'impulses', shape: 'decay', length: 0.004, rate: { value: 45, jitter: 0.5 }, jitter: 1, ampJitter: 0.9, gain: 'ge' },
        ge: { type: 'env', attack: 0.001, decay: { value: 0.6, jitter: 0.3 }, sustain: 0, release: 0.1 },
        gn: { type: 'noise', color: 'white' },
        gm: { type: 'mul', a: 'gk', b: 'gn' },
        hp: { type: 'filter', mode: 'highpass', input: 'gm', cutoff: { value: 4500, jitter: 0.2 } },
    }, output: 'hp' },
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
const ROAR_T = 0.5;       // s the roar follows its level over
const ROAR_GAIN = 0.003;  // its gain for the root of a metre of rubble heard a second (a meteor's, ~10^6 at its height, just under the cap)
const STEAL = 2;

// What each kind plays, how loud it is at 1 m for a body a metre across (`ref`: the distance its
// loudness falls from), and how long it plays (s, for the voice count).
export const BANKS = {
    crack: { desc: CRACK, ref: 6, gain: 0.8, secs: 1.2 },
    blast: { desc: BLAST, ref: 60, gain: 1.0, secs: 5.5 },
    grind: { desc: GRIND, ref: 5, gain: 0.6, secs: 1.3 },
    thud: { desc: THUD, ref: 3, gain: 0.7, secs: 0.4 },
    crash: { desc: CRASH, ref: 2, gain: 0.7, secs: 0.8 },
};
function bankOf(kind) {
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
    const clips = {};
    for (const [name, b] of Object.entries(BANKS)) {
        const g = new SynthGraph(b.desc);
        clips[name] = [];
        // (Each rendered at one loudness, LOUD LUFS: `gain` then sets the kinds against each other.)
        for (let s = 0; s < VARIANTS; s++) {
            const buf = g.render({ seed: 1000 * s + 17 }), d = buf.getChannelData(0);
            const k = Math.pow(10, (LOUD - (bro.ear.measure(buf).loudness ?? LOUD)) / 20);
            for (let i = 0; i < d.length; i++) d[i] *= k;
            clips[name].push(ctx.createClip(buf));
        }
    }
    const live = [];          // { id, end, loud }: what plays, till when (context time), how loud at the eye
    const stats = { heard: 0, played: 0, dropped: 0, stolen: 0, by: { crack: 0, blast: 0, grind: 0, thud: 0, crash: 0 }, roar: 0 };
    let master = opts.gain ?? 1;
    const extra = [];

    // The roar of rubble coming down, too many for a voice each: one loop (ROAR), where what is
    // heard is (their middle, by size), as loud as the root of how much of it there is a second
    // (sizes summed), followed over ROAR_T s.
    const rg = new SynthGraph(ROAR), rbuf = rg.render({ seed: 5, loop: { length: 3 } }), rd = rbuf.getChannelData(0);
    const rk = Math.pow(10, (LOUD - (bro.ear.measure(rbuf).loudness ?? LOUD)) / 20);
    for (let i = 0; i < rd.length; i++) rd[i] *= rk;
    const roarClip = ctx.createClip(rbuf), roar = ctx.playClip(roarClip, 0, true);
    ctx.setPlaybackSpatialEnabled(roar, true);
    ctx.setPlaybackSpatialMaxDistance(roar, 20000);
    ctx.setPlaybackSpatialAirAbsorption(roar, true);
    // (Not the engine's delay: a loop's line is always full of it, and its gain, after the line,
    // was heard the moment it rose, an impact 1.4 km off roaring as it struck. What is heard is
    // applied as it arrives instead (rq: when, gain, where, how spread).)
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
        const gain = Math.min(c.bank === 'blast' ? 16 : 4, master * b.gain * Math.pow(size, 0.7) * hard * big * Math.sqrt(c.n) / 4);
        const vs = clips[c.bank], clip = vs[(Math.random() * vs.length) | 0];
        const id = ctx.playClip(clip, gain, false, now + 0.02);
        if (id < 0) return;
        ctx.setPlaybackSpatialEnabled(id, true);
        ctx.setPlaybackSpatialPosition(id, c.x, c.y, c.z);
        ctx.setPlaybackSpatialRefDistance(id, b.ref * size);
        ctx.setPlaybackSpatialMaxDistance(id, 20000);
        ctx.setPlaybackSpatialAirAbsorption(id, true);
        ctx.setPlaybackSpatialPropagationDelay(id, true);
        // (Bigger, deeper: a 4 m slab's crack an octave under a half-metre stone's.)
        if (c.bank !== 'blast') ctx.setPlaybackRate(id, Math.min(1.5, Math.max(0.5, Math.pow(size, -0.33))));
        const d = Math.hypot(c.x - eye[0], c.y - eye[1], c.z - eye[2]);
        live.push({ id, end: now + 0.02 + Math.min(d / 343, MAX_DELAY) + b.secs / 0.5, loud: c.loud });
        stats.played++; stats.by[c.bank]++;
    }
    // The roar, from this frame's sounds (`heard`) over `dt` s.
    function roarOn(heard, dt, eye, now) {
        let w = 0, x = 0, y = 0, z = 0;
        for (const s of heard) {
            if ((s[4] | 0) === 2) continue;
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
            for (const s of heard) if ((s[4] | 0) !== 2) sp += Math.max(s[3], 0.3) * s[6] * ((s[0] - x) ** 2 + (s[2] - z) ** 2);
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
            if (heard.length === 0) return;
            stats.heard += heard.length;
            for (let i = live.length - 1; i >= 0; i--) if (live[i].end < now || !ctx.isClipPlaying(live[i].id)) live.splice(i, 1);
            // (Together in a cell, of a kind: one sound, the biggest's place and size.)
            const cells = new Map();
            for (const s of heard) {
                const bank = bankOf(s[4] | 0);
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
                c.loud = BANKS[c.bank].ref * Math.max(c.r, 0.3) * Math.sqrt(c.n) / d;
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
            for (const l of live) ctx.stopClip(l.id);
            for (const vs of Object.values(clips)) for (const c of vs) ctx.deleteClip(c);
        },
    };
}
