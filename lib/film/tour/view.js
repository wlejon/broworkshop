// view.js — where the app's window stands in the picture, and how near it is seen.
//
// The window stands on a stage, a part of the picture that leaves room under it for captions. A view is
// { s, x, y }: a place p of the window is at s * p + [x, y] in the picture. The window always fills its stage,
// so that a view never shows what is beside it. Going from one view to another, s, x and y go alike, and the
// recording (a clip with keys) and what is drawn over it (overlay.js) stay on each other.

import { ease } from '../ease.js';
import { clamp } from '../time.js';

export const EASE = 'inOutCubic';
const NEAREST = 3, SHARE = 0.84;

/** The stage of a window of [w, h] in a picture of [W, H]: { x, y, w, h, k, vw, vh, W, H }, `k` its scale when all of it is seen. */
export function stageOf([vw, vh], [W, H]) {
    const top = Math.round(H * 0.033), under = Math.round(H * 0.113), room = H - top - under, k = Math.min(W * 0.96 / vw, room / vh), w = vw * k, h = vh * k;
    return { x: (W - w) / 2, y: top + (room - h) / 2, w, h, k, vw, vh, W, H };
}

export const whole = (st) => ({ s: st.k, x: st.x, y: st.y });

const held = (st, { s, x, y }) => {
    const k = clamp(s, st.k, NEAREST * st.k);
    return { s: k, x: clamp(x, st.x + st.w - k * st.vw, st.x), y: clamp(y, st.y + st.h - k * st.vh, st.y) };
};

/** The view with a box of the window in its middle, `by` times as large, or so that the box about fills it. */
export function viewOn(st, { x, y, width, height }, by = 0) {
    const s = clamp(by ? st.k * by : Math.min(st.w * SHARE / Math.max(1, width), st.h * SHARE / Math.max(1, height), 2.2 * st.k), st.k, NEAREST * st.k);
    return held(st, { s, x: st.x + st.w / 2 - s * (x + width / 2), y: st.y + st.h / 2 - s * (y + height / 2) });
}

/** The view moved as little as it takes for a box to be seen; the same one when it is seen already. */
export function withIn(st, view, { x, y, width, height }) {
    const shift = (from, size, lo, room) => {
        const edge = room * 0.06, a = from - edge, b = from + size + edge;
        if (b - a > room) return lo + room / 2 - (a + b) / 2;
        return a < lo ? lo - a : b > lo + room ? lo + room - b : 0;
    };
    const to = held(st, { s: view.s, x: view.x + shift(view.s * x + view.x, view.s * width, st.x, st.w), y: view.y + shift(view.s * y + view.y, view.s * height, st.y, st.h) });
    return Math.abs(to.x - view.x) < 1 && Math.abs(to.y - view.y) < 1 ? view : to;
}

/** The view at a frame: `turns` are [{ at, len, from, to }], one after another. */
export function viewAt(st, turns, frame) {
    let t = null;
    for (const k of turns) { if (k.at > frame) break; t = k; }
    if (!t) return turns.length ? turns[0].from : whole(st);
    const u = ease(EASE, (frame - t.at) / t.len), of = (k) => t.from[k] + (t.to[k] - t.from[k]) * u;
    return { s: of('s'), x: of('x'), y: of('y') };
}

export const toPicture = (view, [x, y]) => [view.s * x + view.x, view.s * y + view.y];

/** A clip's x, y and scale that show the recording of the window so: numbers, or keys at the turns. */
export function clipOf(st, turns) {
    const one = Math.min(st.W / st.vw, st.H / st.vh);
    const as = (v) => ({ scale: v.s / one, x: (v.x + v.s * st.vw / 2) / st.W - 0.5, y: (v.y + v.s * st.vh / 2) / st.H - 0.5 });
    if (!turns.length) return as(whole(st));
    const out = {};
    for (const name of ['x', 'y', 'scale']) {
        const keys = [];
        for (const t of turns) {
            // One that begins where the last ended takes its key over.
            if (keys.length && keys[keys.length - 1].t === t.at) keys.pop();
            keys.push({ t: t.at, v: as(t.from)[name], e: EASE }, { t: t.at + t.len, v: as(t.to)[name] });
        }
        out[name] = { keys };
    }
    return out;
}
