// plan.js — the lock of "How a lock keeps out" as numbers, in millimetres: where its cuts and pins
// are, how high a key lifts them, and where a place of it is in the picture.
//
// The plug's axis is x, a key comes in along it from the left, and the pins stand along y. It is
// a real one in what matters: with the right key every cut is on the plug's edge, and with another it is not.

export const PLUG = 6.5, LENGTH = 32, PINS = [6, 10.6, 15.2, 19.8, 24.4], PIN = 1.4, TIP = 0.35;
/** The bottom of the holes in the plug, on which the pins stand without a key; and the top of those in the body. */
export const FLOOR = -2, CEILING = 18.5;
export const DRIVER = 6;
/** How deep each cut of a key is, 0 to 9, in steps of 0.4 mm; the wrong one differs in its second. */
export const CODES = { right: [3, 7, 1, 5, 2], wrong: [3, 5, 1, 5, 2] };
const TOP = 2.2, STEP = 0.4, STEEP = 1.1;
export const heightOf = (depth) => TOP - STEP * depth;
/** Each lower pin is as long as the right key leaves room for. */
export const LOWER = CODES.right.map((d) => PLUG - heightOf(d));
export const POINT = 30, OUT = 34;

/** How high a key's upper edge is at x, all the way in; nothing beyond its point. */
export function edgeOf(code, x) {
    if (x > POINT) return -Infinity;
    let y = Math.min(TOP, -3.5 + (POINT - x));
    code.forEach((d, i) => { y = Math.min(y, heightOf(d) + Math.max(0, Math.abs(x - PINS[i]) - 0.5) * STEEP); });
    return y;
}

/** How high each lower pin stands: `push` is how far in the key is, 0 out to 1. */
export function lifts(which, push) {
    const code = CODES[which], back = (1 - push) * OUT;
    return PINS.map((x) => {
        let y = FLOOR;
        for (let d = -PIN; d <= PIN + 1e-9; d += 0.05) y = Math.max(y, edgeOf(code, x + d + back) - Math.max(0, Math.abs(d) - TIP));
        return y;
    });
}

/** The pins whose cut is not on the plug's edge: while there is one, the plug does not turn. */
export const crossing = (which, push) => lifts(which, push).map((y, i) => [i, y + LOWER[i] - PLUG]).filter(([, over]) => Math.abs(over) > 0.02);

export const FOV = 30;

/** Where a place is in a picture of w by h, seen from `view`, [eye x, y, z, looked at x, y, z]. */
export function project(view, [x, y, z], w, h) {
    const eye = view.slice(0, 3), f = view.slice(3).map((v, i) => v - eye[i]), l = Math.hypot(...f), F = f.map((v) => v / l);
    const r = [-F[2], 0, F[0]], n = Math.hypot(...r), R = r.map((v) => v / n), U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
    const d = [x - eye[0], y - eye[1], z - eye[2]], on = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2], k = h / 2 / Math.tan(FOV * Math.PI / 360) / on(F);
    return [w / 2 + on(R) * k, h / 2 - on(U) * k];
}
