// sound.js — what the games of lib/together make their sounds of, all of it in code:
// things that ring, air that rushes, many small things at once, and the room about them.
//   import { make, ring, breath, createEars } from "/lib/together/sound.js";
//   const ears = createEars({ loud: 0.7, tail: 1.4 });
//   addEventListener('pointerdown', () => ears.begin(), true);     // nothing sounds before somebody has touched the page
//   ears.play('clang', () => make(0.9, (out) => ring(out, 440, 0.5, 0.3)), { g: 0.5, pan: -0.4 });
export const RATE = 48000;
const TAU = Math.PI * 2;
/** Chance from a seed, -1 to 1: a sound is the same each time it is made. */
export function dice(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2147483648 - 1; }; }
/** So many seconds, filled by f, faded at the end and brought to one height. */
export function make(seconds, f) {
    const out = new Float32Array(Math.round(seconds * RATE)); f(out);
    const fade = Math.min(out.length, 1440); for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
    let top = 1e-9; for (const v of out) top = Math.max(top, Math.abs(v)); for (let i = 0; i < out.length; i++) out[i] *= 0.85 / top;
    return out;
}
/** One tone of a thing that was struck: `hz`, how loud, how long to a third of it; `from` in seconds, `bend`: how much higher it begins. */
export function ring(out, hz, loud, last, { from = 0, rise = 0.001, bend = 0 } = {}) {
    if (hz > RATE * 0.42) return;
    let p = 0; const begin = Math.round(from * RATE);
    for (let i = begin; i < out.length; i++) { const t = (i - begin) / RATE, e = Math.exp(-t / last); if (e < 1e-4) break; p += TAU * hz * (1 + bend * Math.exp(-t * 30)) / RATE; out[i] += Math.sin(p) * loud * e * Math.min(1, t / rise); }
}
/** Several at once: [[times hz, loud, last], ...]. */
export const modes = (out, hz, list, o) => { for (const [k, loud, last] of list) ring(out, hz * k, loud, last, o); };
/** Air let through about `hz`, as wide as `width` of it; `shape(t)`: how loud, after t seconds. */
export function breath(out, seed, hz, width, shape) {
    const r = dice(seed), k = TAU * hz / RATE, q = Math.exp(-k * width), a = 2 * q * Math.cos(k), b = -q * q, g = (1 - q) * 1.4; let y1 = 0, y2 = 0;
    for (let i = 0; i < out.length; i++) { const y = r() * g + a * y1 + b * y2; y2 = y1; y1 = y; out[i] += y * shape(i / RATE); }
}
/** Air that something is swung through, dull and wide, below about `hz`. (It stays where it is: air that slides up and down is heard as a squawk.) */
export function whoosh(out, seed, hz, seconds, loud) {
    const r = dice(seed), k = 1 - Math.exp(-TAU * hz / RATE), n = Math.min(out.length, Math.round(seconds * RATE)); let a = 0, b = 0, c = 0;
    for (let i = 0; i < n; i++) { a += (r() - a) * k; b += (a - b) * k; c += (b - c) * k * 0.15; out[i] += (b - c) * loud * 3 * Math.sin(Math.PI * i / n) ** 2; }
}
/** One coin on another: a click with a little metal in it, uneven each time. (Clean tones in numbers sound like a machine.) `one()`: chance, 0 to 1. */
export function clink(out, from, loud, one) {
    const hz = 2100 + 1900 * one(), last = 0.007 + 0.016 * one() ** 2;
    for (const [k, l, t] of [[1, 0.5, 1], [1.31 + 0.2 * one(), 0.4, 0.8], [1.83 + 0.35 * one(), 0.24, 0.6], [2.6 + 0.5 * one(), 0.1, 0.4]]) ring(out, hz * k, loud * l * (0.5 + one()), last * t, { from, rise: 0.0008 });
    ring(out, 420 + 300 * one(), loud * 0.5, 0.006, { from, rise: 0.0008 });
}
/** Many small things, one after another: f(when, chance) puts one in. `thick`: how crowded towards the beginning, 1 is evenly. */
export function many(seed, count, seconds, f, thick = 1) { const r = dice(seed), one = () => (r() + 1) / 2; for (let k = 0; k < count; k++) f(one() ** thick * seconds, one); }
/** How a room answers: `seconds` long, the darker the lower `dark` (0 to 1). */
export function room(seconds, dark, seed) {
    const out = new Float32Array(Math.round(seconds * RATE)), r = dice(seed), fall = 6.9 / seconds; let low = 0;
    for (let i = 0; i < out.length; i++) { const t = i / RATE; low += (r() - low) * (0.04 + dark * Math.exp(-t * 2.2)); out[i] = low * Math.exp(-t * fall) * Math.min(1, t / 0.01); }
    let e = 0; for (const v of out) e += v * v; const g = 1 / Math.sqrt(e); for (let i = 0; i < out.length; i++) out[i] *= g;
    return out;
}

/** A page's ears. `loud`: 0 to 1; `tail`, `dark`: the room. The same sound is made once, and never more than `most` of it a second. */
export function createEars({ loud = 0.7, tail = 1.4, dark = 0.5, most = 14 } = {}) {
    let a = null, out = null, hall = null, clock = null, watcher = null;
    const kept = new Map(), lately = new Map(), odd = dice(5);
    return {
        /** What sounds are made with, once somebody has touched the page. */
        get on() { return !!a && loud > 0; },
        /** (`context` and `time`, a function that gives seconds: for a night rendered without playing it, tools/listen.js.) */
        begin(context, time) {
            if (a) return;
            a = context instanceof OfflineAudioContext ? context : new AudioContext({ sampleRate: RATE }); clock = time || (() => a.currentTime); out = a.createGain(); out.gain.value = loud;
            const even = a.createDynamicsCompressor(); even.threshold.value = -16; even.ratio.value = 3;
            // (However much comes at once, it stays under full scale.)
            const top = a.createWaveShaper(), under = a.createGain(), curve = new Float32Array(2049); under.gain.value = 1 / 3;
            for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 2.1, y = Math.abs(x); curve[i] = Math.sign(x) * (y < 0.5 ? y : 0.5 + 0.45 * Math.tanh((y - 0.5) / 0.45)); }
            top.curve = curve;
            out.connect(even).connect(under).connect(top).connect(a.destination);
            hall = a.createConvolver(); hall.normalize = false; const b = a.createBuffer(2, Math.round(tail * RATE), RATE);
            b.copyToChannel(room(tail, dark, 3), 0); b.copyToChannel(room(tail, dark, 7), 1); hall.buffer = b; hall.connect(out);
        },
        /** `f(name, how loud, when)` is told of every sound that is played. */
        watch(f) { watcher = f; },
        loud(v) { loud = v; if (out) out.gain.setTargetAtTime(v, a.currentTime, 0.05); },
        /** `pan`: -1 is left; `wait`: seconds from now; `wet`: how much of it the room gives back; `rate`: 2 is an octave higher; `tuned`: it is a note, and stays in tune. */
        play(key, f, { g = 0.5, pan = 0, wait = 0, wet = 0.25, rate = 1, tuned = false } = {}) {
            if (!a || !loud) return;
            const at = clock() + wait, near = (lately.get(key) || []).filter((t) => Math.abs(t - at) < 1);
            if (near.length >= most) return;
            near.push(at); lately.set(key, near); watcher?.(key, g, at);
            if (!kept.has(key)) { const d = f(), b = a.createBuffer(1, d.length, RATE); b.copyToChannel(d, 0); kept.set(key, b); }
            // (No two are quite alike, and each of several in a row is a little softer: the same thing ten times over tires the ear.)
            const src = a.createBufferSource(), vol = a.createGain(), side = a.createStereoPanner(), send = a.createGain(), soft = 1 / (1 + 0.22 * (near.length - 1));
            src.buffer = kept.get(key); src.playbackRate.value = rate * (1 + (tuned ? 0.004 : 0.055) * odd()); vol.gain.value = g * soft * (1 + 0.15 * odd()); side.pan.value = Math.max(-1, Math.min(1, pan)); send.gain.value = wet;
            src.connect(vol).connect(side).connect(out); side.connect(send).connect(hall); src.start(at);
        },
    };
}
/** For a first page: how loud, from not at all to full. `changed(v)` keeps it; `try_()` lets it be heard. */
export function slider(value, changed, try_) {
    const label = document.createElement('label'), input = document.createElement('input');
    label.className = 'loudness'; label.textContent = 'Sound '; Object.assign(input, { type: 'range', min: 0, max: 1, step: 0.05 }); input.value = value;
    input.addEventListener('input', () => changed(Number(input.value))); input.addEventListener('change', () => try_());
    label.append(input); return label;
}
