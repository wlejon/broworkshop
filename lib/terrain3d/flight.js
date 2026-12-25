// flight.js: the ways of a camera over the land, as data: keys of where it is and where it
// looks, smooth between them and never under the ground.

import { Camera } from '/lib/kit/camera.js';
import { boxAround, metresAlong } from './ways.js';

const RAD = Math.PI / 180, STEP = 1 / 15;

/** The turn of a camera that looks from one point to another. */
export const looking = (eye, target) => Camera.quatLook([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]], [0, 1, 0]);

/** The direction of a heading (degrees clockwise from north) and a pitch (up from level). */
export const facing = (heading, pitch) => [Math.sin(heading * RAD) * Math.cos(pitch * RAD), Math.sin(pitch * RAD), -Math.cos(heading * RAD) * Math.cos(pitch * RAD)];

// Through values at times, as smooth as a hand: the slope at each is that of the
// parabola through it and those beside it.
function curve(times, values) {
    const n = times.length, dims = values[0].length, slopes = values.map(() => new Array(dims).fill(0));
    for (let i = 1; i + 1 < n; i++) {
        const a = times[i] - times[i - 1], b = times[i + 1] - times[i];
        for (let d = 0; d < dims; d++) slopes[i][d] = ((values[i][d] - values[i - 1][d]) / a * b + (values[i + 1][d] - values[i][d]) / b * a) / (a + b);
    }
    return (t) => {
        if (n === 1 || t <= times[0]) return values[0].slice();
        if (t >= times[n - 1]) return values[n - 1].slice();
        let i = 0;
        while (times[i + 1] < t) i++;
        const h = times[i + 1] - times[i], u = (t - times[i]) / h, uu = u * u, w = uu * u;
        return values[i].map((p, d) => (2 * w - 3 * uu + 1) * p + (w - 2 * uu + u) * h * slopes[i][d] + (3 * uu - 2 * w) * values[i + 1][d] + (w - uu) * h * slopes[i + 1][d]);
    };
}

export class Flight {
    /**
     * `keys`: { t, at: [lon, lat], and `over` (metres above the ground there) or `metres`
     * (above the sea); `look`: [lon, lat] or [lon, lat, metres above its ground], or
     * `heading` and `pitch`; `fov` }, or a function from the landscape to them. `over` is
     * told as the ground is drawn, stretched or not. `clear`: metres it always stays above it.
     */
    constructor(land, keys, { clear = 25, fov = 50 } = {}) {
        if (typeof keys === 'function') keys = keys(land);
        if (!keys.length) throw new Error('a flight needs at least one key');
        this.keys = keys;
        this.seconds = keys[keys.length - 1].t - keys[0].t;
        this.start = keys[0].t;
        const { frame } = land, times = keys.map((k) => k.t);
        for (let i = 1; i < times.length; i++) if (!(times[i] > times[i - 1])) throw new Error('the keys of a flight go forward in time');
        const eyes = keys.map((k) => {
            const [x, z] = frame.xz(k.at);
            return [x, k.metres !== undefined ? frame.y(k.metres, x, z) : land.ground(x, z) + (k.over === undefined ? 200 : k.over), z];
        });
        const targets = keys.map((k, i) => {
            if (k.look) {
                const [x, z] = frame.xz(k.look);
                return [x, land.ground(x, z) + (k.look[2] || 0), z];
            }
            const d = facing(k.heading || 0, k.pitch === undefined ? -15 : k.pitch), far = Math.max(500, eyes[i][1] - frame.y(land.heights.low, eyes[i][0], eyes[i][2])) * 2;
            return eyes[i].map((v, c) => v + d[c] * far);
        });
        this.eye = curve(times, eyes);
        this.target = curve(times, targets);
        this.angle = curve(times, keys.map((k) => [k.fov || fov]));
        // Where the way comes too low it is raised, gently before and after.
        const n = Math.max(1, Math.ceil(this.seconds / STEP)) + 1, short = new Float64Array(n), reach = Math.round(1.6 / STEP);
        for (let i = 0; i < n; i++) {
            const [x, y, z] = this.eye(this.start + this.seconds * i / Math.max(1, n - 1));
            short[i] = Math.max(0, land.ground(x, z) + clear - y);
        }
        const most = short.map((_, i) => Math.max(...short.subarray(Math.max(0, i - reach), i + reach + 1)));
        this.raise = most.map((_, i) => {
            const part = most.subarray(Math.max(0, i - reach), i + reach + 1);
            return part.reduce((a, b) => a + b, 0) / part.length;
        });
    }

    /** What the camera is at a moment: { position, quaternion, fov }. */
    pose(t) {
        const f = this.seconds ? Math.max(0, Math.min(1, (t - this.start) / this.seconds)) * (this.raise.length - 1) : 0, i = Math.min(this.raise.length - 1, Math.floor(f)), j = Math.min(this.raise.length - 1, i + 1);
        const eye = this.eye(t), target = this.target(t), up = this.raise[i] + (this.raise[j] - this.raise[i]) * (f - i);
        eye[1] += up;
        return { position: eye, quaternion: looking(eye, target), fov: this.angle(t)[0] };
    }
}

// ---- ready-made ways, as keys ------------------------------------------------------------------

/** Around a place: `radius` and `over` in metres, `turns` of the compass from `heading`, on which side it starts. */
export function orbit(at, { radius = 4000, over = 1500, turns = 1, seconds = 30, heading = 180, rise = 0 } = {}) {
    const n = Math.max(2, Math.ceil(Math.abs(turns) * 16));
    // Its height is told from the place, not from the ground under the camera.
    return (land) => {
        const base = land.heights.ground(at);
        return Array.from({ length: n + 1 }, (_, i) => ({ t: seconds * i / n, at: bro.geo.destination(at, heading + 360 * turns * i / n, radius), metres: base + (over + rise * i / n) / land.frame.steep, look: [at[0], at[1], 0] }));
    };
}

/**
 * Along a line of [lon, lat], such as a route: `over` metres above it and as far
 * `behind`, looking at a point that goes along it; as fast as `speed` (metres a second)
 * or in so many `seconds`.
 */
export function along(line, { over = 350, behind = 900, speed = 0, seconds = 0 } = {}) {
    const far = metresAlong(line), whole = far[far.length - 1], time = seconds || (speed ? whole / speed : Math.max(12, Math.min(90, whole / 250)));
    const n = Math.max(2, Math.min(240, Math.ceil(whole / Math.max(behind * 0.7, 150)))), smooth = Math.max(behind, 200);
    let k = 0;
    const spot = (d) => {
        d = Math.max(0, Math.min(whole, d));
        while (k > 0 && far[k] > d) k--;
        while (k + 2 < far.length && far[k + 1] < d) k++;
        const f = far[k + 1] > far[k] ? (d - far[k]) / (far[k + 1] - far[k]) : 0;
        return [line[k][0] + (line[k + 1][0] - line[k][0]) * f, line[k][1] + (line[k + 1][1] - line[k][1]) * f];
    };
    // The mean of the line about a point, so that its small bends do not shake the camera.
    const mean = (d) => {
        const p = [-1, -0.6, -0.2, 0.2, 0.6, 1].map((s) => spot(d + s * smooth));
        return [p.reduce((a, q) => a + q[0], 0) / 6, p.reduce((a, q) => a + q[1], 0) / 6];
    };
    return Array.from({ length: n + 1 }, (_, i) => {
        const d = whole * i / n, look = mean(d), ahead = mean(Math.min(whole, d + smooth)), back = d + smooth > whole ? bro.geo.bearing(mean(d - smooth), look) : bro.geo.bearing(look, ahead);
        return { t: time * i / n, at: bro.geo.destination(look, back + 180, behind), over, look };
    });
}

/** From high over a box down to a place in it. */
export function descend(bounds, at, { seconds = 14, radius = 2500, over = 900, heading = 200 } = {}) {
    const { middle, across } = boxAround(bounds);
    return [
        { t: 0, at: bro.geo.destination(middle, heading, across * 0.9), over: across * 0.75, look: middle },
        { t: seconds * 0.55, at: bro.geo.destination(at, heading, radius * 5), over: over * 4, look: at },
        { t: seconds, at: bro.geo.destination(at, heading, radius), over, look: at },
    ];
}
