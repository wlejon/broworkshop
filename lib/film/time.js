// time.js — frames, seconds and timecode, and letting the page breathe in long work.
//
// A film's places and lengths are whole frames; seconds are only for what is outside
// it (a file's own time, the clock). `fps` is a number, or [24000, 1001] for 23.976.

/** Frames a second, as a number. */
export const rateOf = (film) => (Array.isArray(film.fps) ? film.fps[0] / film.fps[1] : film.fps);

/** A time in seconds as a place in frames, with a fraction between two; what is a hair off a frame is on it. */
export function frameAt(film, seconds) {
    const f = seconds * rateOf(film), near = Math.round(f);
    return Math.abs(f - near) < 1e-6 * Math.max(1, near) ? near : f;
}

export const toSeconds = (film, frames) => frames / rateOf(film);

/** Seconds as the nearest whole number of frames. */
export const toFrames = (film, seconds) => Math.round(seconds * rateOf(film));

/** `hh:mm:ss:ff`, counting frames (no frames are dropped at 29.97); hours are left out when there are none. */
export function timecode(film, frame) {
    const n = Math.max(1, Math.round(rateOf(film))), f = Math.max(0, Math.round(frame)), s = Math.floor(f / n);
    const two = (x) => String(x).padStart(2, '0'), h = Math.floor(s / 3600);
    return `${h ? two(h) + ':' : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}:${two(f % n)}`;
}

/** The frame a typed time means: `1:02:10`, `2:10` (seconds and frames), `45` (frames), `3.5s`; null when it is none. */
export function parseTimecode(film, text) {
    const t = String(text).trim(), secs = /^(\d+(?:\.\d+)?)s$/.exec(t);
    if (secs) return toFrames(film, Number(secs[1]));
    if (!/^\d+([:;.]\d+){0,3}$/.test(t)) return null;
    const n = Math.max(1, Math.round(rateOf(film))), parts = t.split(/[:;.]/).map(Number).reverse();
    return parts[0] + n * ((parts[1] || 0) + 60 * ((parts[2] || 0) + 60 * (parts[3] || 0)));
}

/** Seconds as `1:02.4`. */
export const clock = (s, digits = 1) => `${Math.floor(s / 60)}:${(s % 60).toFixed(digits).padStart(digits ? 3 + digits : 2, '0')}`;

export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

/**
 * For a loop that takes long: `await pause()` in it gives the page a turn whenever `ms`
 * of work have gone by since the last, and otherwise costs nothing.
 */
export function breather(ms = 12) {
    let last = performance.now(), began = Date.now();
    return async () => {
        // Headless, performance.now() stands still between frames: the wall clock counts too.
        if (performance.now() - last < ms && Date.now() - began < ms) return;
        await new Promise((r) => setTimeout(r, 0));
        last = performance.now();
        began = Date.now();
    };
}
