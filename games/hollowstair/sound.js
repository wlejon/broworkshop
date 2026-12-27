// sound.js — what one hears, all of it made here. A creature's number is a note and its
// kind an instrument, so that what stands on the stair is also a tune of nine beats.
export const RATE = 48000;
/** Notes a tune cannot go wrong with: D minor without its half steps, from the D below middle C. */
const STEPS = [0, 3, 5, 7, 10, 12, 15, 17, 19];
export const pitch = (n, base = 146.83) => base * 2 ** (STEPS[n - 1] / 12);
const TAU = Math.PI * 2;
function dice(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2147483648 - 1; }; }
const make = (seconds, f) => { const out = new Float32Array(Math.round(seconds * RATE)); f(out); const fade = Math.min(out.length, 1440); for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade; let top = 0; for (const v of out) top = Math.max(top, Math.abs(v)); for (let i = 0; i < out.length; i++) out[i] *= 0.85 / top; return out; };
/** A mode that rings: `hz`, how loud, how long to a third of it. */
function ring(out, hz, loud, last, { from = 0, rise = 0.001, bend = 0, phase = 0 } = {}) {
    if (hz > RATE * 0.42) return;
    let p = phase;
    for (let i = from; i < out.length; i++) { const t = (i - from) / RATE, e = Math.exp(-t / last); if (e < 1e-4) break; p += TAU * hz * (1 + bend * Math.exp(-t * 30)) / RATE; out[i] += Math.sin(p) * loud * e * Math.min(1, t / rise); }
}
/** Noise let through about `hz`, as wide as `width` of it. */
function breath(out, seed, hz, width, shape) {
    const r = dice(seed), k = TAU * hz / RATE, q = Math.exp(-k * width), a = 2 * q * Math.cos(k), b = -q * q, g = (1 - q) * 1.4; let y1 = 0, y2 = 0;
    for (let i = 0; i < out.length; i++) { const e = shape(i / RATE), y = r() * g + a * y1 + b * y2; y2 = y1; y1 = y; out[i] += y * e; }
}

/** How loud a note of a kind is among the others: the higher, the softer. */
export const level = (kind, n) => [0.55, 0.4, 0.6, 0.42][kind] * (1.12 - n * 0.06);

export const VOICES = [
    /** Ember: a warm plucked string, a spark at its start. */
    (n) => make(1.1, (out) => {
        const hz = pitch(n, 293.66), len = RATE / hz, line = new Float32Array(Math.ceil(len) + 2), r = dice(n * 77), whole = Math.floor(len - 0.5), part = len - 0.5 - whole, damp = 0.5 ** (1 / (hz * 0.34)); let low = 0, last = 0, w = 0;
        for (let i = 0; i < whole + 1; i++) { low += (r() - low) * 0.22; line[i] = low; }
        const size = whole + 1; let mean = 0; for (let i = 0; i < size; i++) mean += line[i] / size; for (let i = 0; i < size; i++) line[i] -= mean;
        for (let i = 0; i < out.length; i++) { const a = line[w % size], b = line[(w + 1) % size], x = a * part + b * (1 - part), y = (x + last) * 0.5 * damp; last = x; line[w % size] = y; w = (w + 1) % size; out[i] += y * 1.5 * Math.min(1, i / 60); }
        breath(out, n * 5, 2100, 0.5, (t) => 0.1 * Math.exp(-t * 90));
    }),
    /** Tide: a glass touched under water, its pitch settling. */
    (n) => make(1.7, (out) => { const hz = pitch(n, 293.66); ring(out, hz, 0.34, 0.5, { bend: 0.05, rise: 0.004 }); ring(out, hz * 2.76, 0.07, 0.2, { bend: 0.05, rise: 0.002 }); ring(out, hz * 5.4, 0.022, 0.08); ring(out, hz * 1.004, 0.2, 0.62, { bend: 0.05, rise: 0.004 }); }),
    /** Stone: struck slate, short and low. */
    (n) => make(0.8, (out) => { const hz = pitch(n, 146.83); ring(out, hz, 0.55, 0.17, { rise: 0.002 }); ring(out, hz * 2.71, 0.2, 0.07); ring(out, hz * 5.15, 0.09, 0.03); breath(out, n * 11, 900, 0.8, (t) => 0.5 * Math.exp(-t * 130)); }),
    /** Dusk: somebody breathing across a reed, a long way off. */
    (n) => make(1.9, (out) => {
        const hz = pitch(n, 293.66), shape = (t) => Math.min(1, t / 0.09) * Math.exp(-Math.max(0, t - 0.25) * 2.2); let p = 0;
        for (let i = 0; i < out.length; i++) { const t = i / RATE; p += TAU * hz * (1 + 0.0045 * Math.sin(TAU * 5.1 * t) * Math.min(1, t * 2)) / RATE; out[i] += (Math.sin(p) * 0.3 + Math.sin(2 * p) * 0.07 + Math.sin(3 * p) * 0.035) * shape(t); }
        breath(out, n * 3, hz * 2, 0.12, (t) => 0.12 * shape(t));
    }),
];
export const OTHERS = {
    /** The keeper's hand on the stair. */
    slam: () => make(1.6, (out) => { ring(out, 47, 0.42, 0.24, { bend: 0.9, rise: 0.003 }); ring(out, 83, 0.4, 0.16, { bend: 0.4 }); breath(out, 9, 210, 0.9, (t) => 0.6 * Math.exp(-t * 16)); breath(out, 21, 1400, 0.7, (t) => 0.22 * Math.exp(-t * 26)); const r = dice(5); for (let k = 0; k < 14; k++) ring(out, 500 + 900 * Math.abs(r()), 0.05 * Math.abs(r()), 0.02, { from: Math.round((0.12 + 0.7 * Math.abs(r())) * RATE) }); }),
    /** The same on a shield of stones. */
    held: () => make(0.9, (out) => { ring(out, 98, 0.5, 0.12, { bend: 0.3 }); ring(out, 262, 0.25, 0.09); ring(out, 711, 0.12, 0.05); breath(out, 31, 500, 0.8, (t) => 0.6 * Math.exp(-t * 40)); }),
    /** The keeper struck: a crack running through it. */
    crack: () => make(0.7, (out) => { breath(out, 41, 330, 0.7, (t) => 0.3 * Math.exp(-t * 30)); ring(out, 131, 0.3, 0.09, { rise: 0.002 }); const r = dice(8); for (let k = 0; k < 9; k++) ring(out, 260 + 420 * Math.abs(r()), 0.15, 0.04, { from: Math.round(0.018 * k * RATE * (1 + r() * 0.4)) }); }),
    /** It goes down into the water. */
    sink: () => make(3.4, (out) => { ring(out, 58, 0.4, 1.2, { rise: 0.3, bend: 0.2 }); breath(out, 51, 160, 0.8, (t) => 1.0 * Math.min(1, t / 0.4) * Math.exp(-t * 1.3)); breath(out, 53, 620, 0.9, (t) => 0.3 * Math.min(1, t / 0.7) * Math.exp(-t * 1.8)); }),
    drip: () => make(0.5, (out) => { let p = 0; for (let i = 0; i < out.length; i++) { const t = i / RATE; p += TAU * (620 + 900 * (1 - Math.exp(-t * 28))) / RATE; out[i] = Math.sin(p) * 0.3 * Math.exp(-t * 24) * Math.min(1, t / 0.003); } }),
    /** Two slates laid one on the other. */
    swap: () => make(0.5, (out) => { [[0, 220], [0.09, 293.66]].forEach(([t, hz]) => { const from = Math.round(t * RATE); ring(out, hz, 0.4, 0.09, { from, rise: 0.003 }); ring(out, hz * 2.71, 0.1, 0.04, { from, rise: 0.002 }); }); breath(out, 61, 700, 0.8, (t) => 0.06 * Math.exp(-t * 20)); }),
};
/** How the tower answers: a dense tail, darker as it goes. */
export function tower(seconds = 2.8, seed = 3) {
    const out = new Float32Array(Math.round(seconds * RATE)), r = dice(seed); let low = 0;
    for (let i = 0; i < out.length; i++) { const t = i / RATE; low += (r() - low) * (0.05 + 0.5 * Math.exp(-t * 2.2)); out[i] = low * Math.exp(-t * 2.4) * Math.min(1, t / 0.012); }
    let e = 0; for (const v of out) e += v * v; const g = 1 / Math.sqrt(e); for (let i = 0; i < out.length; i++) out[i] *= g;
    return out;
}

/** The page's ears: `loud` 0 to 1. Nothing is made before somebody has touched the page. */
export function createSound(loud = 0.7) {
    let a = null, out = null, room = null, next = 0;
    const kept = new Map(), clip = (key, f) => { if (!kept.has(key)) { const d = f(), b = a.createBuffer(1, d.length, RATE); b.copyToChannel(d, 0); kept.set(key, b); } return kept.get(key); };
    const play = (buffer, g, pan = 0, wait = 0, wet = 0.35, rate = 1) => {
        const src = a.createBufferSource(), vol = a.createGain(), side = a.createStereoPanner(), send = a.createGain();
        src.buffer = buffer; src.playbackRate.value = rate; vol.gain.value = g; side.pan.value = pan; send.gain.value = wet;
        src.connect(vol).connect(side).connect(out); side.connect(send).connect(room); src.start(a.currentTime + wait);
    };
    const note = (kind, n, g, wait = 0) => play(clip(kind + ':' + n, () => VOICES[kind](n)), g * level(kind, n), (n - 5) / 7, wait, [0.3, 0.55, 0.25, 0.6][kind]);
    const other = (name, g, pan, wait, wet, rate) => play(clip(name, OTHERS[name]), g, pan, wait, wet, rate);
    return {
        begin() {
            if (a) return;
            a = new AudioContext({ sampleRate: RATE }); out = a.createGain(); out.gain.value = loud;
            const even = a.createDynamicsCompressor(); even.threshold.value = -16; even.ratio.value = 3; out.connect(even).connect(a.destination);
            room = a.createConvolver(); room.normalize = false; const l = tower(2.8, 3), r = tower(2.8, 7), b = a.createBuffer(2, l.length, RATE); b.copyToChannel(l, 0); b.copyToChannel(r, 1); room.buffer = b; room.connect(out);
        },
        loud(v) { loud = v; if (out) out.gain.setTargetAtTime(v, a.currentTime, 0.05); },
        touch(kind, n) { if (a) note(kind, n, 0.3); },
        /** A set is whole: its notes, one after another. */
        whole(list) { if (a) list.forEach(([kind, n], i) => note(kind, n, 0.5, i * 0.075)); },
        /** Everybody of one beat at once; the longer their sets, the louder. */
        beat(who, does, strike, hit) {
            if (!a) return;
            const by = new Map();
            for (const c of who) by.set(c.colour + ':' + c.beat, (by.get(c.colour + ':' + c.beat) || 0) + c.size / 5);
            for (const [k, g] of by) { const [kind, n] = k.split(':').map(Number); note(kind, n, Math.min(1.3, 0.5 + g * 0.35)); }
            const pan = who.length ? (who[0].beat - 5) / 7 : 0;
            if (hit) other('crack', Math.min(0.8, 0.2 + hit / 50), 0, 0.32, 0.4);
            if (does) other(strike ? 'slam' : 'held', strike ? 0.8 : 0.45, pan, 0.31, 0.4);
        },
        swap() { if (a) other('swap', 0.4, -0.7); },
        won() { if (a) { other('sink', 0.8, 0, 0.2, 0.5); [[3, 1], [3, 4], [1, 6], [0, 6], [1, 9]].forEach(([k, n], i) => note(k, n, 0.75, 0.25 + i * 0.13)); } },
        /** The last of a story: all four kinds, one after another, up to the ninth. */
        feast() { if (a) { other('sink', 1, 0, 0.2, 0.5); for (let n = 1; n <= 9; n++) note((n - 1) % 4, n, 0.6, 0.3 + n * 0.17); [[0, 5], [1, 7], [3, 9]].forEach(([k, n]) => note(k, n, 0.7, 2.15)); } },
        /** A great one rears up: it roars, and all on the stair wake. */
        rears() { if (a) { other('slam', 1, 0, 0, 0.6); other('sink', 0.9, 0, 0.05, 0.5); [[3, 1], [3, 3], [0, 2], [2, 4], [1, 6]].forEach(([k, n], i) => note(k, n, 0.55, 0.45 + i * 0.07)); } },
        fell() { if (a) [[3, 6], [3, 5], [3, 3], [3, 1], [2, 1]].forEach(([k, n], i) => note(k, n, 0.8, i * 0.32)); },
        /** Water falls somewhere, now and then. */
        frame(now) { if (a && now > next) { if (next) other('drip', 0.05 + Math.random() * 0.1, Math.random() * 1.6 - 0.8, 0, 0.9, 0.7 + Math.random() * 0.7); next = now + 1400 + Math.random() * 5200; } },
    };
}
