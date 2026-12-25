// sound.js — a film's sound, worked out sample by sample, with nothing played.
//
//   const mix = await mixFilm(film, pool);     // { sampleRate, channels: [left, right], measured, ... }
//
// A clip sounds at its speed, higher when it is faster, as tape does. On a track:
// `gain` (dB, may be keyed), `pan` (-1..1), `muted`, `solo`, and
// `duck: { under: ['t2'], by: 12, attack: 0.15, release: 0.6, threshold: -45 }`: 12 dB
// down while there is sound on t2, beginning in time to be down when that starts.
// The whole is then brought to `film.loudness.target` (LUFS) and held under `peak` (dB).
// What plays in the editor and what is written to a file are these same samples.

import { valueAt } from './ease.js';
import { DEFAULTS, endOf, filmLength, hasSound, joinedTo, sourceTime, spread } from './film.js';
import { gainOf, limit, measureLoudness } from './loudness.js';
import { breather, rateOf } from './time.js';

export const RATE = 48000;

// A windowed sinc, 8 samples to a side, in steps of 1/512, read between them.
const HALF = 8, FINE = 512, KERNEL = new Float32Array(HALF * FINE + 2);
for (let i = 0; i < KERNEL.length; i++) {
    const x = i / FINE, w = x < HALF ? 0.42 + 0.5 * Math.cos(Math.PI * x / HALF) + 0.08 * Math.cos(2 * Math.PI * x / HALF) : 0;
    KERNEL[i] = x ? w * Math.sin(Math.PI * x) / (Math.PI * x) : 1;
}

/** One channel's value at a place between samples, `step` samples being gone at a time: above 1, what would fold back is left out. */
export function sampleAt(samples, channels, c, at, step) {
    const n = samples.length / channels, near = Math.round(at);
    if (Math.abs(at - near) < 1e-4 && step <= 1.0001) return near >= 0 && near < n ? samples[near * channels + c] : 0;
    const s = Math.min(8, Math.max(1, step)), reach = HALF * s, first = Math.max(0, Math.ceil(at - reach)), last = Math.min(n - 1, Math.floor(at + reach));
    let sum = 0;
    for (let i = first; i <= last; i++) {
        const x = Math.abs(at - i) / s * FINE, k = x | 0;
        if (k < KERNEL.length - 1) sum += samples[i * channels + c] * (KERNEL[k] + (KERNEL[k + 1] - KERNEL[k]) * (x - k));
    }
    return sum / s;
}

// Whether a clip goes on just where the one before it on the track stops, so that nothing is heard of the cut.
function goesOn(film, a, b) {
    return !!a && !!b && a.media === b.media && Math.abs(sourceTime(film, a, a.len) - (b.from || 0)) < 1e-6 && valueAt(a.gain, a.len, 0) === valueAt(b.gain, 0, 0);
}

/** How loud a clip's own fades and transitions leave it: { from, to, at(frame) }, 0..1, over all the frames it is heard in. */
export function envelope(film, clips, i) {
    const c = clips[i], a = joinedTo(clips, i), n = clips[i + 1] && endOf(c) === clips[i + 1].at ? clips[i + 1] : null;
    const enter = c.enter ? spread(c.enter, a) : null, exit = n && n.enter ? spread(n.enter, c) : null;
    const from = c.at - (enter ? enter.before : 0), to = endOf(c) + (exit ? exit.after : 0), quarter = Math.PI / 2;
    const click = rateOf(film) * 0.002, leave = n ? null : c.leave;
    const headCut = !enter && !goesOn(film, a, c), tailCut = !exit && !leave && !goesOn(film, c, n);
    const up = (f, start, len) => (f >= start + len ? 1 : f <= start ? 0 : Math.sin(quarter * (f - start) / len));
    return {
        from, to,
        at(f) {
            let g = enter ? up(f, from, c.enter.len) : headCut ? up(f, from, click) : 1;
            if (exit) g *= up(to - f, 0, n.enter.len);
            else if (leave) g *= up(to - f, 0, leave.len);
            else if (tailCut) g *= up(to - f, 0, click);
            if (c.fadeIn) g *= up(f, c.at, c.fadeIn);
            if (c.fadeOut) g *= up(endOf(c) - f, 0, c.fadeOut);
            return g;
        },
    };
}

async function addClip(film, track, i, pool, out, start, pause) {
    const c = track.clips[i], s = pool.sound(film.media[c.media]);
    if (!s) return;
    const env = envelope(film, track.clips, i), per = RATE / rateOf(film), n = out[0].length, { samples, channels, sampleRate } = s;
    const first = Math.max(env.from, Math.floor(start / per)), last = Math.min(env.to, Math.ceil((start + n) / per));
    for (let f = first; f < last; f++) {
        const p0 = sourceTime(film, c, f - c.at) * sampleRate, p1 = sourceTime(film, c, f + 1 - c.at) * sampleRate, step = Math.abs(p1 - p0) / per;
        const v0 = gainOf(valueAt(c.gain, f - c.at, 0)), v1 = gainOf(valueAt(c.gain, f + 1 - c.at, 0)), pan = valueAt(c.pan, f - c.at, DEFAULTS.pan);
        const left = pan > 0 ? Math.cos(pan * Math.PI / 2) : 1, right = pan < 0 ? Math.cos(pan * Math.PI / 2) : 1;
        const from = Math.max(0, Math.ceil(f * per - 1e-6) - start), to = Math.min(n, Math.ceil((f + 1) * per - 1e-6) - start);
        if (!step || (p0 < 0 && p1 < 0)) continue;
        for (let k = from; k < to; k++) {
            const u = (k + start) / per - f, at = p0 + (p1 - p0) * u, g = (v0 + (v1 - v0) * u) * env.at(f + u);
            if (!g) continue;
            const l = sampleAt(samples, channels, 0, at, step);
            out[0][k] += l * g * left;
            out[1][k] += (channels > 1 ? sampleAt(samples, channels, 1, at, step) : l) * g * right;
        }
        if (f % 8 === 0) await pause();
    }
}

const BLOCK = RATE / 100;

/** The gain in dB, for each hundredth of a second, of what gives way to `keys` (sounds of two channels). */
export function duckingOf(keys, length, { by = 12, attack = 0.15, release = 0.6, threshold = -45, hold = 0.25 } = {}) {
    const n = Math.ceil(length / BLOCK) + 1, g = new Float32Array(n), least = gainOf(threshold) ** 2, wait = Math.round(hold * 100);
    let since = Infinity;
    for (let i = 0; i < n; i++) {
        let sum = 0;
        const from = i * BLOCK, to = Math.min(length, from + BLOCK);
        for (const x of keys) for (let k = from; k < to; k++) sum += x[k] * x[k];
        since = sum / BLOCK > least ? 0 : since + 1;
        g[i] = since <= wait ? -by : 0;
    }
    // Up no faster than the release, then, seen backwards, down no faster than the attack.
    const up = by / Math.max(1, release * 100), down = by / Math.max(1, attack * 100);
    for (let i = 1; i < n; i++) g[i] = Math.min(g[i], g[i - 1] + up);
    for (let i = n - 2; i >= 0; i--) g[i] = Math.min(g[i], g[i + 1] + down);
    return g;
}

const known = new WeakMap();

/** In how many places a recording is cut off flat at full scale: four samples or more. */
export function flatPlaces(sound) {
    let count = known.get(sound);
    if (count !== undefined) return count;
    const { samples, channels } = sound;
    count = 0;
    for (let k = 0; k < channels; k++) {
        let flat = 0;
        for (let i = k; i < samples.length; i += channels) {
            if (Math.abs(samples[i]) < 0.999) flat = 0;
            else if (++flat === 4) count++;
        }
    }
    known.set(sound, count);
    return count;
}

const stereo = (n) => [new Float32Array(n), new Float32Array(n)];

/**
 * The film's sound from one frame to another: { sampleRate, channels, length, measured,
 * gain, turnedDown, over }. `measured` is of the end result (loudness.js), `gain` the dB it took
 * to come to the target, `turnedDown` the most the limiter did, `over` where, before it, the sound
 * was above the peak: [{ at, len }] in frames, `flat` how often each media was itself recorded too
 * loud. The target is of the stretch that is mixed.
 */
export async function mixFilm(film, pool, { from = 0, to = filmLength(film), master = true, onProgress = null, signal = null } = {}) {
    const per = RATE / rateOf(film), start = Math.round(from * per), length = Math.max(0, Math.round(to * per) - start), out = stereo(length), rest = breather();
    // Asked in the midst of a clip too: one may be an hour long.
    const pause = async () => { await rest(); if (signal && signal.aborted) throw signal.reason || new Error('stopped'); };
    const solo = film.tracks.some((t) => t.solo), heard = film.tracks.filter((t) => !t.muted && (!solo || t.solo) && t.clips.some((c) => hasSound(film, t, c)));
    const keys = new Set(heard.flatMap((t) => (t.duck ? t.duck.under || [] : []))), own = new Map();
    let clips = heard.reduce((n, t) => n + t.clips.length, 0), done = 0;
    const add = async (x, y, db, pan) => {
        const g = db ? null : 1, left = pan > 0 ? Math.cos(pan * Math.PI / 2) : 1, right = pan < 0 ? Math.cos(pan * Math.PI / 2) : 1;
        for (let i = 0; i < length; i++) {
            let k = g;
            if (db) { const b = i / BLOCK, j = b | 0; k = gainOf(db[j] + (db[j + 1] - db[j]) * (b - j)); }
            y[0][i] += x[0][i] * k * left;
            y[1][i] += x[1][i] * k * right;
            if (!(i & 0xffff)) await pause();
        }
    };
    for (const t of heard) {
        const apart = keys.has(t.id) || t.duck || t.gain || t.pan, x = apart ? stereo(length) : out;
        for (let i = 0; i < t.clips.length; i++) {
            if (hasSound(film, t, t.clips[i])) await addClip(film, t, i, pool, x, start, pause);
            if (onProgress) onProgress(++done / clips);
            await pause();
        }
        if (t.gain) { const g = gainOf(t.gain); for (const c of x) for (let i = 0; i < length; i++) c[i] *= g; }
        if (apart) own.set(t.id, x);
    }
    for (const t of heard) {
        const x = own.get(t.id);
        if (!x) continue;
        const under = t.duck ? (t.duck.under || []).filter((id) => id !== t.id && own.has(id)).flatMap((id) => own.get(id)) : [];
        await add(x, out, under.length ? duckingOf(under, length, t.duck) : null, t.pan || 0);
    }
    const want = film.loudness || {}, ceiling = gainOf(want.peak === undefined ? -1 : want.peak);
    let gain = 0, turnedDown = 0;
    if (master && want.target !== undefined && want.target !== null) {
        const now = measureLoudness(out, RATE).integrated;
        await pause();
        if (Number.isFinite(now)) {
            gain = Math.min(40, want.target - now);
            const g = gainOf(gain);
            for (const c of out) for (let i = 0; i < length; i++) c[i] *= g;
        }
    }
    const over = overs(film, out, ceiling, from), flat = {};
    if (master) turnedDown = limit(out, RATE, ceiling);
    await pause();
    for (const t of heard) for (const c of t.clips) {
        const s = hasSound(film, t, c) && flat[c.media] === undefined ? pool.sound(film.media[c.media]) : null;
        if (s) flat[c.media] = flatPlaces(s);
    }
    return { sampleRate: RATE, channels: out, length, from, measured: measureLoudness(out, RATE), gain, turnedDown, over, flat };
}

function overs(film, channels, ceiling, from) {
    const out = [], per = RATE / rateOf(film);
    for (let i = 0; i < channels[0].length; i++) {
        const v = Math.max(Math.abs(channels[0][i]), Math.abs(channels[1][i]));
        if (v <= ceiling * 1.0001) continue;
        const f = from + Math.floor(i / per), last = out[out.length - 1];
        if (last && f <= last.at + last.len) last.len = Math.max(last.len, f + 1 - last.at); else out.push({ at: f, len: 1, peak: 0 });
        const l = out[out.length - 1];
        if (v > l.peak) l.peak = v;
    }
    return out;
}

/** A mix as interleaved floats, from one sample to another. */
export function interleaved(mix, from = 0, to = mix.length) {
    const [l, r] = mix.channels, out = new Float32Array((to - from) * 2);
    for (let i = from, j = 0; i < to; i++) { out[j++] = l[i]; out[j++] = r[i]; }
    return out;
}

/** Write interleaved samples as a 16-bit WAV: { samples, channels, sampleRate }. What is over full scale is cut off. */
export function writeSound(path, { samples, channels = 1, sampleRate = RATE }) {
    const n = samples.length, b = new DataView(new ArrayBuffer(44 + n * 2)), word = (at, s) => { for (let i = 0; i < s.length; i++) b.setUint8(at + i, s.charCodeAt(i)); };
    word(0, 'RIFF');
    b.setUint32(4, 36 + n * 2, true);
    word(8, 'WAVEfmt ');
    b.setUint32(16, 16, true);
    b.setUint16(20, 1, true);
    b.setUint16(22, channels, true);
    b.setUint32(24, sampleRate, true);
    b.setUint32(28, sampleRate * channels * 2, true);
    b.setUint16(32, channels * 2, true);
    b.setUint16(34, 16, true);
    word(36, 'data');
    b.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.round(32767 * Math.max(-1, Math.min(1, samples[i]))), true);
    require('fs').writeFileSync(path, new Uint8Array(b.buffer));
    return path;
}

/** The least and greatest of `count` equal parts of a sound: { min, max }. */
export function peaksOf(channels, count) {
    const min = new Float32Array(count), max = new Float32Array(count), n = channels[0].length;
    for (let i = 0; i < count; i++) {
        const from = Math.floor(i * n / count), to = Math.max(from + 1, Math.floor((i + 1) * n / count));
        for (const c of channels) for (let k = from; k < to && k < n; k++) { if (c[k] < min[i]) min[i] = c[k]; if (c[k] > max[i]) max[i] = c[k]; }
    }
    return { min, max };
}
