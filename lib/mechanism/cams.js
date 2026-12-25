// lib/mechanism/cams.js — a cam from the motion it is to give: the law, and the disc that
// a roller follows it on.

import { bored } from './standard.js';

const RAD = Math.PI / 180;
const POLY = (...c) => [(t) => c.reduceRight((s, [k, n]) => s + k * t ** n, 0), (t) => c.reduce((s, [k, n]) => s + k * n * t ** (n - 1), 0), (t) => c.reduce((s, [k, n]) => s + k * n * (n - 1) * t ** (n - 2), 0)];
const W = Math.PI, S = 1 / (4 + Math.PI);

/** From 0 to 1 over 0 to 1: how far, how fast, and how that changes. */
export const LAWS = {
    /** At rest at both ends with no jolt; its greatest acceleration is the highest. */
    cycloidal: [(t) => t - Math.sin(2 * W * t) / (2 * W), (t) => 1 - Math.cos(2 * W * t), (t) => 2 * W * Math.sin(2 * W * t)],
    /** A calm all-round choice: 12 % less acceleration than cycloidal, and as smooth. */
    'modified sine': [
        (t) => (t < 1 / 8 ? S * (W * t - Math.sin(4 * W * t) / 4) : t <= 7 / 8 ? S * (2 + W * t - 9 / 4 * Math.sin((4 * W * t + W) / 3)) : S * (4 + W * t - Math.sin(4 * W * t) / 4)),
        (t) => (t < 1 / 8 || t > 7 / 8 ? S * W * (1 - Math.cos(4 * W * t)) : S * W * (1 - 3 * Math.cos((4 * W * t + W) / 3))),
        (t) => (t < 1 / 8 || t > 7 / 8 ? S * 4 * W * W * Math.sin(4 * W * t) : S * 4 * W * W * Math.sin((4 * W * t + W) / 3)),
    ],
    'polynomial 345': POLY([10, 3], [-15, 4], [6, 5]),
    /** Without a jump in how the acceleration changes either. */
    'polynomial 4567': POLY([35, 4], [-84, 5], [70, 6], [-20, 7]),
    /** Jumps in acceleration at a dwell: for slow cams, or to go straight from a rise to a fall. */
    harmonic: [(t) => (1 - Math.cos(W * t)) / 2, (t) => W / 2 * Math.sin(W * t), (t) => W * W / 2 * Math.cos(W * t)],
    /** Even speed, with a knock at both ends. */
    even: [(t) => t, () => 1, () => 0],
};

/**
 * What a follower does over a turn of the cam: pieces in order, each `over` so many degrees,
 * with `rise` in mm (a fall when negative) by a `law`, or without one a dwell. They fill 360
 * degrees and come back to where they began. `at`, `slope` (mm a degree) and `bend` (mm a
 * degree squared) are of the cam's angle, whatever turn it is in.
 */
export function motionLaw(pieces) {
    let at = 0, lift = 0, most = 0, least = 0;
    const list = pieces.map(({ rise = 0, over, law = 'modified sine' }) => {
        if (!LAWS[law]) throw new RangeError(`mechanism.motionLaw: '${law}' is not one of ${Object.keys(LAWS).join(', ')}`);
        if (!(over > 0)) throw new RangeError('mechanism.motionLaw: each piece is over some degrees');
        const p = { from: at, over, start: lift, rise, law: LAWS[law], kind: law };
        at += over;
        lift += rise;
        most = Math.max(most, lift);
        least = Math.min(least, lift);
        return p;
    });
    if (Math.abs(at - 360) > 1e-9) throw new RangeError(`mechanism.motionLaw: the pieces fill ${at} degrees and not 360`);
    if (Math.abs(lift) > 1e-9) throw new RangeError(`mechanism.motionLaw: the follower ends ${lift} mm from where it began`);
    const find = (deg) => { const a = ((deg % 360) + 360) % 360; let i = list.length - 1; while (i > 0 && list[i].from > a) i--; return [list[i], (a - list[i].from) / list[i].over]; };
    return {
        pieces: list, lift: most - least, lowest: least,
        at: (deg) => { const [p, t] = find(deg); return p.start + (p.rise ? p.rise * p.law[0](t) : 0); },
        slope: (deg) => { const [p, t] = find(deg); return p.rise ? p.rise / p.over * p.law[1](t) : 0; },
        bend: (deg) => { const [p, t] = find(deg); return p.rise ? p.rise / p.over ** 2 * p.law[2](t) : 0; },
    };
}

/**
 * A disc cam for a roller on a follower that goes straight up +y while the cam, about z,
 * turns counterclockwise from where it is drawn; `base` is the radius of the smallest
 * circle, `roller` the roller's, `offset` how far right of the axis the follower goes.
 * With `clockwise` the cam is for turning the other way.
 *
 *   height      of the roller's centre over the axis at the beginning
 *   pressure    the steepest push, in degrees: { most, at }; under 30 is good for a slide
 *   sharpest    the smallest radius of the roller's way where it bends out, in mm. The
 *               roller must be smaller, or the cam cannot give the law: that throws
 */
export function cam(law, { base = 30, roller = 8, offset = 0, width = 10, bore = 0, key = false, clockwise = false, step = 3, name = 'cam' } = {}) {
    const e = offset;
    if (Math.abs(e) >= base + roller) throw new RangeError('mechanism.cam: the follower goes past the cam; offset it less');
    const up = Math.sqrt((base + roller) ** 2 - e * e) - law.lowest;
    let most = 0, where = 0, sharpest = Infinity, sharp = 0;
    const look = (deg) => {
        const a = up + law.at(deg), b = law.slope(deg) / RAD - e, l = Math.hypot(a, b), push = Math.abs(Math.atan2(b, a)) / RAD;
        const out = a * a - a * law.bend(deg) / RAD ** 2 + b * (2 * law.slope(deg) / RAD - e);
        if (push > most) { most = push; where = deg; }
        if (out > 0 && l ** 3 / out < sharpest) { sharpest = l ** 3 / out; sharp = deg; }
        return { a, b, l };
    };
    for (let d = 0; d < 360; d += 0.5) look(d);
    if (sharpest <= roller) throw new RangeError(`mechanism.cam: at ${sharp} degrees the roller's way bends with ${sharpest.toFixed(2)} mm and the roller has ${roller}; a larger base circle, a smaller roller or a gentler law`);
    // Where the roller touches, as the cam sees it.
    const touch = (deg) => {
        const { a, b, l } = look(deg), x = e + roller * b / l, y = a - roller * a / l, t = -deg * RAD, X = x * Math.cos(t) - y * Math.sin(t), Y = x * Math.sin(t) + y * Math.cos(t);
        return clockwise ? [-X, Y] : [X, Y];
    };
    const first = touch(0), path = bro.cad.path(first);
    law.pieces.forEach((p, i) => {
        const end = i === law.pieces.length - 1 ? first : touch(p.from + p.over);
        // A dwell is round about the axis. A turn that is all dwell takes two halves.
        if (!p.rise) {
            if (p.over > 180) path.arc(touch(p.from + p.over / 2), { center: [0, 0], clockwise: !clockwise }, 'dwell');
            path.arc(end, { center: [0, 0], clockwise: !clockwise }, 'dwell');
            return;
        }
        const n = Math.max(4, Math.ceil(p.over / step));
        path.spline([...Array.from({ length: n - 1 }, (_, k) => touch(p.from + p.over * (k + 1) / n)), end], p.rise > 0 ? 'rise' : 'fall');
    });
    const outline = path.close();
    return {
        solid: bro.cad.extrude(bore ? outline.with(bored(bore, key)) : outline, width, { name }), outline, law: clockwise ? { ...law, at: (d) => law.at(-d), slope: (d) => -law.slope(-d), bend: (d) => law.bend(-d) } : law,
        height: up + law.at(0), offset: clockwise ? -e : e, base, roller, width, pressure: { most, at: where }, sharpest, note: `cam ${law.lift} mm`, options: { density: 7850 },
    };
}
