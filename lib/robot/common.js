// lib/robot/common.js — vectors, turns and poses, and how a wrong argument is
// said. Metres, radians, seconds, kilograms, newtons; z is up.
//
// A pose is twelve numbers: a turn's three rows, then a place. `compose(A, B)`
// is B seen from where A's frame is.
//
//   const T = pose([0.4, 0, 0.3], rpy(Math.PI, 0, 0));      // or down([0.4, 0, 0.3], turn)
//   apply(T, [0, 0, 0.1]);                                  // a point of its frame, in the world

import { fail, only } from '/lib/model/errors.js';

export { fail, only };
export { plural, say, sayTime } from '/lib/signal/common.js';

export const RAD = Math.PI / 180;
export const GRAVITY = 9.81;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
/** An angle brought between -pi and pi. */
export const wrap = (a) => { const t = a - 2 * Math.PI * Math.round(a / (2 * Math.PI)); return t === -Math.PI ? Math.PI : t; };

export const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const times = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const dist = (a, b) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
export const unit = (a, what = 'a direction') => { const l = len(a); if (!(l > 0)) fail('input', `${what} has no length`); return times(a, 1 / l); };
/** Any direction square to a unit vector. */
export const square = (a) => unit(cross(a, Math.abs(a[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0]));

/** Three numbers, or an error that says what they were for. */
export function point(p, what = 'a point') {
    if (!p || p.length !== 3 || !Array.from(p).every(Number.isFinite)) fail('input', `${what} is three numbers [x, y, z]`);
    return Array.from(p);
}

// --- turns, as nine numbers by rows -------------------------------------------------------

export const STILL = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);
/** The turn by `angle` about a unit axis. */
export function about(axis, angle) {
    const [x, y, z] = axis, c = Math.cos(angle), s = Math.sin(angle), k = 1 - c;
    return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}
/** Roll, pitch and yaw as URDF has them: about the fixed x, then y, then z. */
export function rpy(r, p, y) {
    const a = Math.cos(r), b = Math.sin(r), c = Math.cos(p), d = Math.sin(p), e = Math.cos(y), f = Math.sin(y);
    return [e * c, e * d * b - f * a, e * d * a + f * b, f * c, f * d * b + e * a, f * d * a - e * b, -d, c * b, c * a];
}
export const turnMul = (A, B) => {
    const C = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[3 * i + j] = A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j];
    return C;
};
export const turnBack = (R) => [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
/** R v; a pose serves as its own turn. */
export const turn = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
export const unturn = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
/** A turn as a unit quaternion [x, y, z, w], w not below zero. */
export function quaternion(R) {
    const t = R[0] + R[4] + R[8];
    let q;
    if (t > 0) { const s = 2 * Math.sqrt(t + 1); q = [(R[7] - R[5]) / s, (R[2] - R[6]) / s, (R[3] - R[1]) / s, s / 4]; }
    else if (R[0] >= R[4] && R[0] >= R[8]) { const s = 2 * Math.sqrt(1 + R[0] - R[4] - R[8]); q = [s / 4, (R[1] + R[3]) / s, (R[2] + R[6]) / s, (R[7] - R[5]) / s]; }
    else if (R[4] >= R[8]) { const s = 2 * Math.sqrt(1 + R[4] - R[0] - R[8]); q = [(R[1] + R[3]) / s, s / 4, (R[5] + R[7]) / s, (R[2] - R[6]) / s]; }
    else { const s = 2 * Math.sqrt(1 + R[8] - R[0] - R[4]); q = [(R[2] + R[6]) / s, (R[5] + R[7]) / s, s / 4, (R[3] - R[1]) / s]; }
    const l = (q[3] < 0 ? -1 : 1) * Math.hypot(...q);
    return q.map((v) => v / l);
}
/** A turn as one vector: its axis, as long as its angle (0 to pi). */
export function turnVector(R) {
    const q = quaternion(R), s = Math.hypot(q[0], q[1], q[2]), k = s < 1e-12 ? 2 : (2 * Math.atan2(s, q[3])) / s;
    return [q[0] * k, q[1] * k, q[2] * k];
}
/** The turn of such a vector. */
export const vectorTurn = (v) => { const a = len(v); return a < 1e-15 ? [...STILL] : about(times(v, 1 / a), a); };

// --- poses ------------------------------------------------------------------------------------

export const pose = (p = [0, 0, 0], R = STILL) => [R[0], R[1], R[2], R[3], R[4], R[5], R[6], R[7], R[8], p[0], p[1], p[2]];
export const placeOf = (T) => [T[9], T[10], T[11]];
export const compose = (A, B) => {
    const C = new Array(12);
    for (let i = 0; i < 3; i++) {
        const a = A[3 * i], b = A[3 * i + 1], c = A[3 * i + 2];
        C[3 * i] = a * B[0] + b * B[3] + c * B[6]; C[3 * i + 1] = a * B[1] + b * B[4] + c * B[7]; C[3 * i + 2] = a * B[2] + b * B[5] + c * B[8];
        C[9 + i] = a * B[9] + b * B[10] + c * B[11] + A[9 + i];
    }
    return C;
};
export const apply = (T, p) => [T[0] * p[0] + T[1] * p[1] + T[2] * p[2] + T[9], T[3] * p[0] + T[4] * p[1] + T[5] * p[2] + T[10], T[6] * p[0] + T[7] * p[1] + T[8] * p[2] + T[11]];
export const invert = (T) => { const R = turnBack(T); return pose(times(turn(R, placeOf(T)), -1), R); };
/** A pose with z straight down, as a gripper stands over a table, its x turned by `angle` from the world's x. */
export const down = (p, angle = 0) => pose(point(p, 'the place'), turnMul(about([0, 0, 1], angle), [1, 0, 0, 0, -1, 0, 0, 0, -1]));
/** What takes pose A to pose B, in the world's axes: [the way of the place, the vector of the turn]. */
export const between = (A, B) => [sub(placeOf(B), placeOf(A)), turnVector(turnMul(B, turnBack(A)))];
/** A pose on the straight way from A to B, turning evenly, at `t` from 0 to 1. */
export function blend(A, B, t) { const [d, r] = between(A, B); return pose(add(placeOf(A), d, t), turnMul(vectorTurn(times(r, t)), A)); }

/** A pose from what was given: twelve numbers, a place (then `else` gives its turn), or { at, rpy } or { at, quaternion }. */
export function poseOf(given, what = 'the pose', turned = STILL) {
    if (given && given.length === 12) return Array.from(given);
    if (given && given.length === 3) return pose(point(given, what), turned);
    if (given && given.at && given.length === undefined) {
        only(what, given, ['at', 'rpy', 'quaternion']);
        if (given.quaternion) {
            const l = Math.hypot(...given.quaternion), [x, y, z, w] = given.quaternion.map((v) => v / l), s = Math.hypot(x, y, z);
            return pose(point(given.at, what), s < 1e-15 ? STILL : about([x / s, y / s, z / s], 2 * Math.atan2(s, w)));
        }
        return pose(point(given.at, what), given.rpy ? rpy(...given.rpy) : turned);
    }
    return fail('input', `${what} is twelve numbers (pose()), a place [x, y, z], or { at, rpy }`);
}

/** A place for a sentence. */
export const sayPlace = (p) => `(${Array.from(p, (v) => (Math.abs(v) < 5e-4 ? '0' : String(+v.toFixed(3)))).join(', ')})`;
export const sayAngle = (a) => `${+(a / RAD).toFixed(Math.abs(a / RAD) < 10 ? 1 : 0)} degrees`;
