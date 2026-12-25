// hall.js — the room: reflections from its walls for each player where they sit, and one
// reverberation for all, fed by each the more the farther away they are.

import { biquad, filter } from './dsp.js';

const SOUND = 343;
/** width, depth and height in metres, seconds of reverberation, the share of that for the treble, how much a wall gives back. */
export const HALLS = {
    studio: { size: [6, 8, 3.2], time: 0.35, treble: 0.8, walls: 0.35 },
    club: { size: [10, 14, 4], time: 0.65, treble: 0.6, walls: 0.45 },
    chamber: { size: [12, 20, 8], time: 1.2, treble: 0.6, walls: 0.6 },
    'concert hall': { size: [24, 45, 17], time: 2, treble: 0.5, walls: 0.65 },
    church: { size: [20, 50, 16], time: 4, treble: 0.4, walls: 0.75 },
};
/** A hall by name, or one's own as numbers over a named one: {from, time, ...}. */
export function hallNamed(what) {
    if (what && typeof what === 'object') return Object.assign({}, hallNamed(what.from || 'chamber'), what);
    if (!HALLS[what]) throw new RangeError(`lib/mixdown: '${what}' is no hall: ${Object.keys(HALLS).join(', ')}`);
    return Object.assign({ name: what }, HALLS[what]);
}
const volume = (h) => h.size[0] * h.size[1] * h.size[2];
/** The distance at which the room is as loud as the player, in metres. */
export const criticalDistance = (hall) => 0.057 * Math.sqrt(volume(hall) / hall.time);

// Microphones hang nearer than a listener sits.
const CLOSE = -13;
/** How far the reverberation lies under a player at a distance, in decibels. */
export const wetAt = (hall, distance) => Math.max(-26, Math.min(-3, 20 * Math.log10(Math.max(0.5, distance) / criticalDistance(hall)) + CLOSE));

/** The first reflections of a place [x, y]: [{delay (seconds after the direct sound), gain, pan}]. */
export function reflections(hall, [x, y]) {
    const [w, depth, height] = hall.size, ear = 1.2, direct = Math.hypot(x, y), side = Math.min(Math.abs(x), w / 2 - 0.5) * Math.sign(x), back = Math.max(y + 1, Math.min(depth * 0.4, y + 6)), out = [];
    // The mirror images of the player in the side walls, the wall behind and the ceiling.
    for (const [ix, iy, iz] of [[-w - side, y, 0], [w - side, y, 0], [side, 2 * back - y, 0], [side, y, 2 * (height - ear)]]) {
        const far = Math.hypot(ix, iy, iz), pan = Math.max(-1, Math.min(1, Math.atan2(ix, iy) / (Math.PI / 3)));
        out.push({ delay: (far - direct) / SOUND, gain: hall.walls * Math.max(0.8, direct) / far, pan });
    }
    return out;
}

/** Adds a mono sound's first reflections to a pair of channels. */
export function reflect(from, [left, right], rate, hall, place, gain) {
    // Walls and air keep some of the treble.
    const dull = filter(from.slice(), biquad('highshelf', 5000, rate, -5));
    for (const r of reflections(hall, place)) {
        const at = Math.max(1, Math.round(r.delay * rate)), a = (r.pan + 1) * Math.PI / 4, l = Math.cos(a) * r.gain * gain, g = Math.sin(a) * r.gain * gain, end = Math.min(dull.length, left.length - at);
        for (let i = 0; i < end; i++) { left[i + at] += dull[i] * l; right[i + at] += dull[i] * g; }
    }
}

const SPREAD = [0.61, 0.73, 0.83, 0.97, 1.09, 1.21, 1.37, 1.51];
/** The reverberation of a hall for a pair of channels, a pair back. Its gain is such that a click comes back with its own energy. */
export class Reverb {
    constructor(hall, rate) {
        this.hall = hall;
        this.rate = rate;
        const [w, d, h] = hall.size, path = 4 * volume(hall) / (2 * (w * d + w * h + d * h)) / SOUND;
        this.lengths = SPREAD.map((k) => Math.max(31, Math.round(path * k * rate)) | 1);
        this.scale = 1;
        const [l, r] = this.run([Float32Array.of(1), Float32Array.of(0)], Math.round(rate * hall.time * 1.2));
        let energy = 0;
        for (let i = 0; i < l.length; i++) energy += l[i] * l[i] + r[i] * r[i];
        this.scale = 1 / Math.sqrt(energy);
    }
    /** `frames` of what comes of the input, which may be shorter. */
    run([inL, inR], frames) {
        const { hall, rate, lengths } = this, N = lengths.length, wide = Math.max(...lengths), size = 2 ** Math.ceil(Math.log2(wide + 1)), mask = size - 1, line = new Float32Array(size * N), low = new Float64Array(N), read = new Float64Array(N), keep = new Float64Array(N), damp = new Float64Array(N);
        lengths.forEach((n, i) => { const g = 10 ** (-3 * n / (hall.time * rate)), high = 10 ** (-3 * n / (hall.time * hall.treble * rate)), k = high / g; keep[i] = g; damp[i] = (1 - k) / (1 + k); });
        // Two all-passes for each side before the lines, so that a click is no row of clicks.
        const passes = [[0.0047, 0.0131], [0.0053, 0.0117]].map((side) => side.map((s) => ({ buffer: new Float32Array(Math.round(s * rate)), at: 0 })));
        const through = (v, list) => { for (const p of list) { const d = p.buffer[p.at], y = d - 0.6 * v; p.buffer[p.at] = v + 0.6 * y; p.at = p.at + 1 === p.buffer.length ? 0 : p.at + 1; v = y; } return v; };
        const left = new Float32Array(frames), right = new Float32Array(frames), before = Math.round(rate * Math.min(0.03, hall.size[1] / SOUND / 3)), out = this.scale;
        for (let i = 0; i < frames; i++) {
            const j = i - before, l = through(j >= 0 && j < inL.length ? inL[j] : 0, passes[0]), r = through(j >= 0 && j < inR.length ? inR[j] : 0, passes[1]);
            let sum = 0, a = 0, b = 0;
            for (let k = 0; k < N; k++) {
                const v = line[k * size + ((i - lengths[k]) & mask)];
                low[k] = v + (low[k] - v) * damp[k];
                read[k] = low[k] * keep[k];
                sum += read[k];
                const s = k & 2 ? -v : v;
                if (k & 1) b += s; else a += s;
            }
            sum *= 2 / N;
            for (let k = 0; k < N; k++) line[k * size + (i & mask)] = read[k] - sum + (k & 1 ? r : l) * (k & 4 ? -0.5 : 0.5) + 1e-20;
            left[i] = a * out;
            right[i] = b * out;
        }
        return [left, right];
    }
}

/** Seconds a sound takes to fall by 60 dB, by the line from -5 to -25 dB of what is still to come after each moment. */
export function reverberationTime(x, rate) {
    const rest = new Float64Array(x.length + 1);
    for (let i = x.length - 1; i >= 0; i--) rest[i] = rest[i + 1] + x[i] * x[i];
    const at = (db) => { const p = rest[0] * 10 ** (db / 10); let i = 0; while (i < x.length && rest[i] > p) i++; return i; };
    return (at(-25) - at(-5)) / rate * 3;
}
