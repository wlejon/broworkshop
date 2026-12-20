// tunes.js — what the valley's players play (lute.js, the pose 'play'), each
// tune made sample by sample as a loop without a seam: a lute's strings
// plucked, a fiddle's bowed, a drum struck. And what a dragon or a lion of a
// beast breathes out.
import { random } from "/lib/nature/noise.js";
import { drift, filtered, level, white } from "/lib/nature/voices.js";
import { band, musicbox, piano } from "./bands.js";

const TAU = 2 * Math.PI;
/** The notes of D dorian, Hz, the 0th its D below middle C. */
const DORIAN = [0, 2, 3, 5, 7, 9, 10], hz = (step) => 146.83 * 2 ** ((DORIAN[((step % 7) + 7) % 7] + 12 * Math.floor(step / 7)) / 12);
/** And an organ's, C major from its middle C. */
const MAJOR = [0, 2, 4, 5, 7, 9, 11], pipe = (step) => 261.63 * 2 ** ((MAJOR[((step % 7) + 7) % 7] + 12 * Math.floor(step / 7)) / 12);
/** The chords the tune goes over, two bars of six to each: the step each stands on. */
const CHORDS = [0, 6, 0, 4, 2, 6, 4, 0], FAIR = [0, 4, 0, 3, 0, 5, 4, 0];
/** How a bar of six goes: which of its six a note begins on. */
const RHYTHMS = [[0, 2, 3, 5], [0, 3], [0, 1, 2, 3, 5], [0, 2, 3, 4, 5], [0, 3, 5]];

/** A tune by its seed: [{ at: in sixths of a bar, step, long, loud }], its melody and what is under it apart, and how many sixths it is. */
function tuneOf(seed, chords = CHORDS) {
    const rnd = random(seed * 7907 + 3), melody = [], under = [], first = [];
    let step = 7;
    for (let bar = 0; bar < 16; bar++) {
        const chord = chords[(bar >> 1) % 8], said = bar % 8 < 2 && bar >= 8 ? first[bar % 8] : null, rhythm = said?.rhythm ?? (bar % 8 === 7 ? [0, 3] : RHYTHMS[Math.floor(rnd() * RHYTHMS.length)]), steps = [];
        rhythm.forEach((at, i) => {
            if (said) step = said.steps[i];
            else if (at === 0) {
                // (On the beat, the nearest note of its chord; and home at the end.)
                const near = [-7, 0, 7, 14].flatMap((o) => [0, 2, 4].map((t) => chord % 7 + t + o)).filter((s) => s >= 5 && s <= 14).sort((a, b) => Math.abs(a - step) - Math.abs(b - step));
                step = bar % 8 === 7 ? 7 : near[rnd() < 0.7 ? 0 : 1];
            } else step = Math.max(4, Math.min(15, step + (rnd() < 0.5 ? -1 : 1) * (rnd() < 0.8 ? 1 : 2)));
            steps.push(step);
            melody.push({ at: bar * 6 + at, step, long: (rhythm[i + 1] ?? 6) - at, loud: at === 0 ? 1 : at === 3 ? 0.85 : 0.65 });
        });
        if (bar < 2) first.push({ rhythm, steps });
        const low = chord % 7 - (chord % 7 > 3 ? 7 : 0);
        for (const [at, up] of [[0, 0], [2, 4], [3, 7], [5, 4]]) under.push({ at: bar * 6 + at, step: low + up, long: 3, loud: at === 0 ? 0.75 : 0.35 });
    }
    return { melody, under, long: 96 };
}

/**
 * A fairground organ's waltz: its pipes in two ranks a little apart, which beat
 * and tremble, bass and chords under them as it steps, with bells on the beat
 * and a drum.
 */
function waltz(sr, seed) {
    const { melody, long } = tuneOf(seed, FAIR), sixth = 0.185, n = Math.round(long * sixth * sr), out = new Float32Array(n), rnd = random(seed * 151 + 29), when = (at) => Math.round(at * sixth * sr);
    const add = (from, lasts, voice) => { for (let i = 0; i < lasts; i++) out[(from + i) % n] += voice(i / sr, i); };
    const blown = (f, at, sixths, loud, ranks) => {
        const lasts = Math.round((sixths * sixth + 0.03) * sr);
        for (const [by, share] of ranks) add(when(at), lasts, (t, i) => {
            const up = Math.min(1, t / 0.018) * Math.min(1, (lasts - i) / (0.035 * sr)), p = TAU * f * by * t, tremble = 1 + 0.1 * Math.sin(TAU * 6.3 * (from0(at) + t));
            return share * loud * up * tremble * (Math.sin(p) + 0.42 * Math.sin(2 * p) + 0.3 * Math.sin(3 * p) + 0.16 * Math.sin(4 * p) + (t < 0.03 ? 0.25 * (rnd() * 2 - 1) * (1 - t / 0.03) : 0));
        });
    }, from0 = (at) => at * sixth;
    for (const { at, step, long: sixths, loud } of melody) {
        blown(pipe(step), at, 0.92 * sixths, 0.34 * loud, [[1, 0.6], [1.0045, 0.4], [2.002, 0.22]]);
        if (at % 3 === 0) add(when(at), Math.round(0.9 * sr), (t) => 0.12 * loud * (Math.sin(TAU * 4 * pipe(step) * t) * Math.exp(-t / 0.22) + 0.5 * Math.sin(TAU * 11.02 * pipe(step) * t) * Math.exp(-t / 0.05)));
    }
    for (let bar = 0; bar < 16; bar++) {
        const chord = FAIR[(bar >> 1) % 8];
        for (const half of [0, 3]) {
            blown(pipe(chord + (half ? 4 : 0) - 14 + (chord > 3 && half ? -7 : 0)), bar * 6 + half, 0.8, 0.42, [[1, 1]]);
            for (const beat of [1, 2]) for (const third of [0, 2, 4]) blown(pipe(chord % 7 + third - 7), bar * 6 + half + beat, 0.45, 0.11, [[1, 1]]);
            add(when(bar * 6 + half), Math.round(0.25 * sr), (t) => 0.3 * Math.sin(TAU * (62 * t + 1.4 * (1 - Math.exp(-t / 0.02)))) * Math.exp(-t / 0.07));
        }
    }
    return level(filtered(out, sr, 'low', 6500), 0.1);
}

/** A tune of `kind`, 'lute', 'fiddle', 'drum', 'organ', 'band', 'piano' or 'musicbox'. */
export function tune(sr, kind, seed) {
    if (kind === 'organ') return waltz(sr, seed);
    if (kind === 'band') return band(sr, seed);
    if (kind === 'piano') return piano(sr, seed);
    if (kind === 'musicbox') return musicbox(sr, seed, tuneOf(seed, FAIR), pipe);
    const { melody, under, long } = tuneOf(seed), sixth = 0.215, n = Math.round(long * sixth * sr), out = new Float32Array(n), rnd = random(seed * 131 + 17);
    const when = (at) => Math.round((at * sixth + 0.012 * rnd()) * sr), put = (i, v) => { out[((i % n) + n) % n] += v; };
    if (kind === 'lute') for (const { at, step, loud } of [...melody, ...under]) {
        // A string plucked: what it was pulled to goes round it, the high of it dying first.
        const f = hz(step), period = sr / f - 0.38, size = Math.floor(period), part = period - size, line = new Float32Array(size + 1), from = when(at), held = 0.9985 ** (f / 146), lasts = Math.round(1.9 * sr);
        let soft = 0;
        for (let i = 0; i <= size; i++) { soft += 0.45 * (rnd() * 2 - 1 - soft); line[i] = soft; }
        // (Plucked a fifth of the way along it.)
        const pulled = line.slice(), off = Math.max(1, Math.round(size / 5));
        for (let i = 0; i <= size; i++) line[i] = pulled[i] - pulled[(i + off) % (size + 1)];
        for (let i = 0, k = 0, was = 0; i < lasts; i++) {
            const v = line[k], a = line[(k + 1) % (size + 1)], to = v * (1 - part) + a * part;
            line[k] = held * (0.62 * to + 0.38 * was);
            was = to;
            put(from + i, 0.8 * loud * v * Math.min(1, (lasts - i) / (0.1 * sr)));
            k = (k + 1) % (size + 1);
        }
    } else if (kind === 'fiddle') {
        for (const { at, step, long: sixths, loud } of melody) {
            const f = hz(step + 7), from = when(at), lasts = Math.round((sixths * sixth + 0.05) * sr);
            let p = 0;
            for (let i = 0; i < lasts; i++) {
                const t = i / sr, sway = 1 + 0.006 * Math.min(1, 4 * t) * Math.sin(TAU * 5.6 * t), up = Math.min(1, t / 0.05) * Math.min(1, (lasts - i) / (0.06 * sr));
                p += f * sway / sr;
                let v = 0;
                for (let h = 1; h <= 9 && h * f < 0.4 * sr; h++) v += Math.sin(TAU * h * p) / h * (h === 2 || h === 3 ? 1.2 : 1);
                put(from + i, 0.3 * loud * up * v * (1 + 0.05 * (rnd() - 0.5)));
            }
        }
        const body = filtered(out, sr, 'band', 480, 1.2), bright = filtered(out, sr, 'band', 2600, 0.9);
        for (let i = 0; i < n; i++) out[i] = 0.5 * out[i] + 0.8 * body[i] + 0.5 * bright[i];
        return level(filtered(out, sr, 'low', 5200), 0.1);
    } else for (let bar = 0; bar < 16; bar++) for (const [at, loud, high] of [[0, 1, 0], [2, 0.35, 1], [3, 0.75, 0], [4, 0.3, 1], [5, 0.5, 1]]) {
        if (high && rnd() < 0.2) continue;
        const from = when(bar * 6 + at), lasts = Math.round((high ? 0.16 : 0.4) * sr), f = high ? 190 : 92;
        let p = 0;
        for (let i = 0; i < lasts; i++) {
            const t = i / sr;
            p += f * (1 + 0.6 * Math.exp(-t / 0.018)) / sr;
            put(from + i, loud * (Math.sin(TAU * p) * Math.exp(-t / (high ? 0.05 : 0.12)) + 0.35 * (rnd() * 2 - 1) * Math.exp(-t / 0.006)));
        }
    }
    return level(out, 0.1);
}

/** Fire blown out in a blast: a roar with its throat in it, a loop. */
export function breath(sr, seed, { seconds = 5 } = {}) {
    const n = Math.round(seconds * sr), rnd = random(seed * 97 + 5), x = white(n, rnd), low = filtered(x, sr, 'band', 190, 0.6), high = filtered(x, sr, 'band', 1500, 0.5), gusts = drift(n, sr, rnd, 9), slow = drift(n, sr, rnd, 2.5), out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = (1.6 * low[i] * (0.5 + 0.7 * slow(i)) + 0.5 * high[i]) * (0.55 + 0.6 * gusts(i));
    return level(out, 0.12);
}
