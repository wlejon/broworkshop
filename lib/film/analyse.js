// analyse.js — finding beats in a sound and cuts in a video, to place cuts by.
//
//   const { beats, tempo } = findBeats(pool.sound(film.media.m2));       // seconds
//   film = snapCuts(film, 't1', beatFrames(film, clip, beats));
//   const cuts = await findCuts(bro.media.openVideo(path));

import { endOf, sourceTime } from './film.js';
import { breather, clamp } from './time.js';

const SIZE = 1024, HOP = 512;

// A real sound's power spectrum, by an ordinary FFT over `re` and `im`, in place.
function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
        const a = -2 * Math.PI / len, half = len >> 1;
        for (let k = 0; k < half; k++) {
            const c = Math.cos(a * k), s = Math.sin(a * k);
            for (let i = k; i < n; i += len) {
                const j = i + half, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c;
                re[j] = re[i] - x;
                im[j] = im[i] - y;
                re[i] += x;
                im[i] += y;
            }
        }
    }
}

/**
 * How much begins at each moment of a sound: { rate, strength }, `rate` values a second.
 * The growth of loudness, on the ear's scale, summed over bands of pitch.
 */
export function onsetStrength(sound) {
    // At about 24 kHz: what marks a beat is below 12.
    const { samples, channels, sampleRate } = sound, skip = Math.max(1, Math.round(sampleRate / 24000)), rate = sampleRate / skip, n = Math.floor(samples.length / channels / skip);
    const mono = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        let v = 0;
        for (let k = 0; k < skip * channels; k++) v += samples[i * skip * channels + k];
        mono[i] = v / (skip * channels);
    }
    const count = Math.max(0, Math.ceil(n / HOP)), strength = new Float32Array(count), window = new Float32Array(SIZE), bands = 36, edges = [];
    for (let i = 0; i < SIZE; i++) window[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE);
    for (let b = 0; b <= bands; b++) edges.push(Math.max(1, Math.round(40 * (Math.min(11000, rate / 2) / 40) ** (b / bands) * SIZE / rate)));
    const re = new Float64Array(SIZE), im = new Float64Array(SIZE);
    let before = null;
    for (let f = 0; f < count; f++) {
        const at = f * HOP - SIZE / 2;
        for (let i = 0; i < SIZE; i++) { re[i] = at + i >= 0 && at + i < n ? mono[at + i] * window[i] : 0; im[i] = 0; }
        fft(re, im);
        const now = new Float32Array(bands);
        for (let b = 0; b < bands; b++) {
            let sum = 0;
            for (let k = edges[b]; k < Math.max(edges[b] + 1, edges[b + 1]); k++) sum += re[k] * re[k] + im[k] * im[k];
            now[b] = Math.log10(1 + 1000 * Math.sqrt(sum) / SIZE);
        }
        if (before) for (let b = 0; b < bands; b++) strength[f] += Math.max(0, now[b] - before[b]);
        before = now;
    }
    return { rate: rate / HOP, strength };
}

/** The moments where something begins: [{ time, strength }], strength 1 being the strongest. */
export function findOnsets(sound, { sensitivity = 0.5, apart = 0.06 } = {}) {
    const { rate, strength: s } = onsetStrength(sound), most = s.reduce((a, b) => Math.max(a, b), 0), out = [];
    if (!(most > 0.05)) return out;
    const w = Math.round(rate * 0.4), over = most * 0.3 * (1 - clamp(sensitivity, 0, 0.98));
    for (let i = 1; i < s.length - 1; i++) {
        if (s[i] < s[i - 1] || s[i] <= s[i + 1]) continue;
        let sum = 0, n = 0;
        for (let k = Math.max(0, i - w); k <= Math.min(s.length - 1, i + w); k++) { sum += s[k]; n++; }
        if (s[i] < sum / n + over) continue;
        const time = between(s, i) / rate, last = out[out.length - 1];
        if (last && time - last.time < apart) { if (s[i] / most > last.strength) { last.time = time; last.strength = s[i] / most; } } else out.push({ time, strength: s[i] / most });
    }
    return out;
}

// The top of the parabola through a peak and its neighbours.
function between(s, i) {
    const a = s[i - 1], b = s[i], c = s[i + 1], d = a - 2 * b + c;
    return d < 0 ? i + clamp((a - c) / (2 * d), -0.5, 0.5) : i;
}

/**
 * A sound's beats: { tempo, beats, sure }: beats a minute, their times in seconds, and how
 * regular it is, 0..1. The tempo is the one its onsets repeat at, those near 120 first;
 * the beats are the row of onsets that keeps that time best.
 */
export function findBeats(sound, { least = 60, most = 200 } = {}) {
    const { rate, strength } = onsetStrength(sound), n = strength.length, none = { tempo: 0, beats: [], sure: 0 };
    if (n < rate * 2) return none;
    let mean = 0, dev = 0;
    for (const x of strength) mean += x / n;
    for (const x of strength) dev += (x - mean) ** 2 / n;
    dev = Math.sqrt(dev);
    if (!(dev > 1e-3)) return none;
    const s = strength.map((x) => (x - mean) / dev);
    const alike = (lag) => { let sum = 0; for (let i = lag; i < n; i++) sum += s[i] * s[i - lag]; return sum / (n - lag); };
    const from = Math.max(2, Math.floor(60 / most * rate)), to = Math.min(n >> 1, Math.ceil(60 / least * rate)), scores = [];
    let best = -1;
    for (let lag = from - 1; lag <= to + 1; lag++) scores[lag] = alike(lag);
    let top = -Infinity;
    for (let lag = from; lag <= to; lag++) {
        const octaves = Math.log2(60 * rate / lag / 120), v = scores[lag] * Math.exp(-0.5 * (octaves / 0.9) ** 2);
        if (v > top) { top = v; best = lag; }
    }
    if (best < 0 || top <= 0) return none;
    let period = between(scores, best);
    // Many beats on, the same tempo is known more finely.
    for (const m of [4, 16]) {
        const lag = period * m;
        if (lag * 2 > n) break;
        let at = 0, high = -Infinity;
        for (let l = Math.max(2, Math.floor(lag - m * 0.5)); l <= Math.ceil(lag + m * 0.5); l++) { const v = alike(l); if (v > high) { high = v; at = l; } }
        period = between([alike(at - 1), high, alike(at + 1)], 1) / m + (at - 1) / m;
    }
    // Ellis: the row of beats of the greatest sum of onsets less what it is out of time.
    const sum = new Float64Array(n), back = new Int32Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
        let high = 0, where = -1;
        for (let k = Math.max(0, Math.round(i - 2 * period)); k <= i - period / 2; k++) {
            const v = sum[k] - 100 * Math.log((i - k) / period) ** 2;
            if (v > high || (where < 0 && v > 0)) { high = v; where = k; }
        }
        sum[i] = s[i] + high;
        back[i] = where;
    }
    let end = n - 1;
    for (let i = Math.max(0, Math.floor(n - period * 1.5)); i < n; i++) if (sum[i] > sum[end]) end = i;
    const beats = [];
    for (let i = end; i >= 0; i = back[i]) beats.push((i > 0 && i < n - 1 && s[i] >= s[i - 1] && s[i] >= s[i + 1] ? between(s, i) : i) / rate);
    return { tempo: 60 * rate / period, beats: beats.reverse(), sure: clamp(alike(Math.round(period)), 0, 1) };
}

/** Times in a clip's file as frames of the film, those that the clip plays. */
export function beatFrames(film, clip, times) {
    const out = [];
    let before = sourceTime(film, clip, 0), k = 0;
    const sorted = [...times].sort((a, b) => a - b);
    while (k < sorted.length && sorted[k] < before - 1e-6) k++;
    for (let f = 1; f <= clip.len && k < sorted.length; f++) {
        const now = sourceTime(film, clip, f);
        while (k < sorted.length && sorted[k] <= now) {
            const u = now > before ? (sorted[k] - before) / (now - before) : 0, at = clip.at + Math.round(f - 1 + u);
            if (at < endOf(clip) && out[out.length - 1] !== at) out.push(at);
            k++;
        }
        before = Math.max(before, now);
    }
    return out;
}

/** What tells one picture from another: a small grey picture and counts of its colours. */
export function lookOf(data, width, height) {
    const W = 16, H = 9, grey = new Float32Array(W * H), n = new Float32Array(W * H), colours = new Float32Array(64), step = Math.max(1, Math.floor(width / 160));
    let count = 0;
    for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
        const p = (y * width + x) * 4, i = Math.floor(y * H / height) * W + Math.floor(x * W / width);
        grey[i] += 0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2];
        n[i]++;
        colours[(data[p] >> 6) << 4 | (data[p + 1] >> 6) << 2 | data[p + 2] >> 6]++;
        count++;
    }
    for (let i = 0; i < grey.length; i++) grey[i] /= (n[i] || 1) * 255;
    for (let i = 0; i < 64; i++) colours[i] /= count;
    return { grey, colours };
}

/** How unlike two looks are, 0..1. */
export function unlike(a, b) {
    let g = 0, c = 0;
    for (let i = 0; i < a.grey.length; i++) g += Math.abs(a.grey[i] - b.grey[i]) / a.grey.length;
    for (let i = 0; i < 64; i++) c += Math.abs(a.colours[i] - b.colours[i]) / 2;
    return 0.6 * Math.min(1, g * 2.5) + 0.4 * c;
}

/**
 * The cuts in a video (a VideoReader): [{ time, strength }]. A cut is a change much greater
 * than those just before and after it, so that a shaken camera is not one; pictures that
 * change and change back, as in a flash, are not either.
 */
export async function findCuts(video, { sensitivity = 0.5, from = 0, to = video.duration, onProgress = null, signal = null } = {}) {
    const fps = video.frameRate > 0 ? Math.min(video.frameRate, 60) : 30, w = 160, h = Math.max(2, Math.round(160 * video.height / video.width)), into = new Uint8Array(w * h * 4), pause = breather();
    const looks = [], change = [], n = Math.max(0, Math.floor((to - from) * fps + 1e-6));
    for (let i = 0; i < n; i++) {
        if (signal && signal.aborted) throw signal.reason || new Error('stopped');
        const f = video.frameAt(from + (i + 0.5) / fps, { width: w, height: h, into });
        if (!f) break;
        looks.push(lookOf(f.data, w, h));
        change.push(i ? unlike(looks[i], looks[i - 1]) : 0);
        if (looks.length > 4) looks[looks.length - 5] = null;
        // A flash: like what was two or three pictures ago, so neither of its sides is a cut.
        for (const back of [2, 3]) if (i >= back && looks[i - back] && change[i] > 0.1 && unlike(looks[i], looks[i - back]) < change[i] * 0.35) for (let k = i - back + 1; k <= i; k++) change[k] = 0;
        if (onProgress) onProgress(i / n);
        await pause();
    }
    const least = 0.32 - 0.26 * clamp(sensitivity, 0, 1), out = [];
    for (let i = 1; i < change.length; i++) {
        const near = change.slice(Math.max(1, i - 6), i).concat(change.slice(i + 1, i + 7)), mean = near.reduce((a, b) => a + b, 0) / (near.length || 1);
        if (change[i] > least && change[i] > 3 * mean + 0.02 && near.every((x) => x <= change[i])) out.push({ time: from + i / fps, strength: change[i] });
    }
    return out;
}
