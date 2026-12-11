// round.js — the way a large creature goes about the reef: a closed round of
// places, gone along smoothly, the rock kept off, leaning into its turns.

/** Turned by yaw about the upright, its nose (+z) up by pitch, leant over by roll: a quaternion. */
function facing({ yaw, pitch, roll }) {
    const [sy, cy, sx, cx, sz, cz] = [yaw, -pitch, roll].flatMap((a) => [Math.sin(a / 2), Math.cos(a / 2)]);
    const x = cy * sx, y = sy * cx, z = -sy * sx, w = cy * cx;
    return [x * cz + y * sz, y * cz - x * sz, z * cz + w * sz, w * cz - z * sz];
}

/** A place on the closed `way`, u on from its i-th to the next. */
export function onWay(way, i, u) {
    const n = way.length, [a, b, c, d] = [-1, 0, 1, 2].map((o) => way[(i + o + n) % n]);
    return [0, 1, 2].map((x) => b[x] + 0.5 * u * (c[x] - a[x] + u * (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x] + u * (3 * (b[x] - c[x]) + d[x] - a[x]))));
}

/** How long each leg of `way` is (m). */
export const legsOf = (way) => way.map((_, i) => { let l = 0; for (let k = 0, p = onWay(way, i, 0); k < 16; k++) { const q = onWay(way, i, (k + 1) / 16); l += Math.hypot(...q.map((v, a) => v - p[a])); p = q; } return l; });

/**
 * One that goes round `way` at `pace` (m/s), `keeps` m off the rock of `shape`,
 * slow to turn by `heavy` (s), banking by `banks`: { pose ({ p, yaw, pitch,
 * roll }), facing (that as a quaternion), climbs (m/s), turns (radians/s),
 * update(dt) }.
 */
export function createRound(way, { shape, pace, keeps, heavy = 1.6, banks = 1.3, from = 0 }) {
    const legs = legsOf(way), pose = { p: onWay(way, from, 0), yaw: 0, pitch: 0, roll: 0 }, clamp = (v, m) => Math.max(-m, Math.min(m, v));
    const next = onWay(way, from, 0.1);
    pose.yaw = Math.atan2(next[0] - pose.p[0], next[2] - pose.p[2]);
    // (Bound for a place a little ahead on its way, it cuts its corners.)
    let leg = from, u = Math.min(0.9, pace * heavy / legs[from]);
    const round = {
        pose, climbs: 0, turns: 0,
        get facing() { return facing(pose); },
        update(dt) {
            if (dt <= 0) return;
            u += pace * dt / legs[leg];
            if (u >= 1) { u = (u - 1) * legs[leg] / legs[(leg + 1) % way.length]; leg = (leg + 1) % way.length; }
            const to = shape.off(onWay(way, leg, u), keeps), v = to.map((x, i) => (x - pose.p[i]) / heavy), flat = Math.hypot(v[0], v[2]), ease = 1 - Math.exp(-dt / heavy);
            pose.p = pose.p.map((x, i) => x + v[i] * dt);
            const off = ((Math.atan2(v[0], v[2]) - pose.yaw + 3 * Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI, turned = flat > 0.05 ? off * ease : 0;
            pose.yaw += turned;
            round.turns = turned / dt;
            round.climbs = v[1];
            pose.roll += (clamp(-round.turns * banks, 0.6) - pose.roll) * ease;
            pose.pitch += (clamp(Math.atan2(v[1], Math.max(flat, 0.1)), 0.5) - pose.pitch) * ease;
        },
    };
    return round;
}
