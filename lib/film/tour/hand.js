// hand.js — how a hand moves a pointer and how fingers type. From a seed, so that it does the same again.
//
// A move is data: { at, len, from, to, by, bow, first }, `at` and `len` in frames, places in pixels of the window.
// pointerAt() gives the place at any frame. The recorder moves the mouse by it and the overlay draws the pointer by
// it, so the app is touched where the pointer is seen.
//
// A person reaches for a thing in two strokes: a long one that ends a little too far or too short, and a small one, begun
// before the first is over, that sets it right. Each begins and ends gently, and the long one goes by a slight arc.
// How long it takes grows with how far it is and how small the thing is, as Fitts found.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x)), cents = (x) => Math.round(x * 100) / 100;

/** Numbers from 0 to 1, always the same for the same text. */
export function seeded(text) {
    let a = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
/** Mostly near 0, never beyond 1 either way. */
const about = (rnd) => (rnd() + rnd() + rnd()) / 1.5 - 1;

/** Where in a box a person would touch it: near its middle, seldom at it. */
export function landing({ x, y, width, height }, rnd) {
    const one = (from, size) => cents(from + size / 2 + about(rnd) * Math.min(size * 0.22, 40));
    return [one(x, width), one(y, height)];
}

/** From rest to rest, with the least jerk: 0 to 1. */
const gently = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (10 - 15 * u + 6 * u * u));

/** A move that begins at frame `at`. `size` is how large the thing is that it goes to; `careful`: with something held, slower and not too far. */
export function moveTo(from, to, { at, size = 40, fps = 30, careful = false }, rnd) {
    const far = Math.hypot(to[0] - from[0], to[1] - from[1]), seconds = clamp(0.24 + 0.125 * Math.log2(far / Math.max(8, size) + 1), 0.26, 1.2) * (0.94 + 0.12 * rnd()) * (careful ? 1.7 : 1);
    const off = (far > 90 ? about(rnd) * 0.045 + 0.012 : 0) * (careful ? 0 : 1), bow = about(rnd) * 0.07 * (careful ? 0.4 : 1);
    return { at, len: far < 0.5 ? 1 : Math.max(4, Math.ceil(seconds * fps)), from: from.slice(), to: to.slice(), by: cents(off * 100) / 100, bow: Math.round(bow * 1e4) / 1e4, first: 0.74 };
}

/** Where the pointer is at a frame, whole or not. `start` is where it is before the first move. */
export function pointerAt(moves, frame, start) {
    let m = null;
    for (const k of moves) { if (k.at > frame) break; m = k; }
    if (!m) return start.slice();
    const u = (frame - m.at) / m.len;
    if (u >= 1) return m.to.slice();
    const dx = m.to[0] - m.from[0], dy = m.to[1] - m.from[1], a = gently(u / m.first), b = gently((u - m.first * 0.72) / (1 - m.first * 0.72)), along = a * (1 + m.by) - b * m.by, side = m.bow * Math.sin(Math.PI * a);
    return [cents(m.from[0] + dx * along - dy * side), cents(m.from[1] + dy * along + dx * side)];
}

/** When each letter of a text is typed, in frames from the first: evenly on the whole, never quite. `rate` letters a second. */
export function rhythm(text, rnd, { rate = 14, fps = 30 } = {}) {
    let t = 0;
    return [...text].map((c, i, all) => {
        const before = all[i - 1];
        if (i) {
            let k = Math.exp(about(rnd) * 0.55);
            // The same finger again is quick; a new word, a figure and a sign take finding.
            if (before === c) k *= 0.75;
            if (before === ' ') k *= 1.25;
            if (/[,.;:?!]/.test(before)) k *= 1.7;
            if (/[^\p{L} ]/u.test(c)) k *= 1.35;
            t += k / rate;
        }
        return Math.round(t * fps);
    });
}
