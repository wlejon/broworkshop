// dipper.js — the dipper of this reach: a stout brown bird with a white bib
// that stands on the stones in the water, curtseying, looks about it, and
// whirs off low over the stream to another when its time or the eye comes.
import { hook, Rows } from "/lib/nature/build.js";
import { random, smooth, middle, landAt } from "/app/land.js";
import { Shape, flier, mix } from "/app/birds.js";
import { fair } from "/lib/nature/weather.js";

const COAT = [0.021, 0.016, 0.013], HEAD = [0.038, 0.023, 0.015], BIB = [0.55, 0.53, 0.48], RUFOUS = [0.055, 0.023, 0.012], BILL = [0.012, 0.011, 0.011], LEG = [0.05, 0.042, 0.038];

/**
 * A small bird standing, its feet at the origin, +Z its way. A vertex's colour
 * has its plumage's (w: how ruffled it is, 0 the bill, the eye and the legs),
 * its uv what moves it: x how much it goes with the head, y 1 on a leg. The
 * dipper, or what is told of another: coat(k) the [back, belly] of ring k of
 * it, tail to bill; wing(t, u) its colour at t towards its tip, u down it;
 * the bill's colour and the tail's, and how long the tail is for a dipper's.
 */
export function standing({ coat, wing = (t, u) => mix(COAT, [0.032, 0.024, 0.018], 0.5 + 0.5 * Math.sin(u * 9 + t * 4)), bill = BILL, tail = COAT, long = 1 } = {}) {
    const s = new Shape(), SIDES = 20;
    // Along it from tail to bill: z, y, half width, half height, back, breast.
    const line = [
        [-0.06, 0.054, 0.0002, 0.0002, COAT, COAT], [-0.05, 0.055, 0.013, 0.01, COAT, COAT], [-0.036, 0.057, 0.024, 0.021, COAT, COAT], [-0.018, 0.06, 0.0325, 0.03, COAT, COAT],
        [0.002, 0.065, 0.0365, 0.035, COAT, RUFOUS], [0.02, 0.072, 0.0355, 0.0355, COAT, BIB], [0.034, 0.081, 0.031, 0.032, COAT, BIB], [0.0425, 0.0915, 0.0245, 0.026, HEAD, BIB],
        [0.047, 0.101, 0.0205, 0.022, HEAD, BIB], [0.0535, 0.109, 0.019, 0.0195, HEAD, BIB], [0.062, 0.1135, 0.0165, 0.016, HEAD, BIB], [0.069, 0.1145, 0.0115, 0.0105, HEAD, BIB],
        [0.0735, 0.1142, 0.006, 0.0055, BILL, BILL], [0.082, 0.1128, 0.0028, 0.003, BILL, BILL], [0.0905, 0.1108, 0.0008, 0.0009, BILL, BILL],
    ];
    const at = (k) => line[Math.max(0, Math.min(line.length - 1, k))];
    // A ring's place at angle a from over it, `out` times its size.
    const round = (k, a, out = 1) => {
        const lo = Math.floor(k), t = k - lo, [z, y, w, h] = at(lo).slice(0, 4).map((v, i) => v + (at(lo + 1)[i] - v) * t);
        const from = Math.min(lo, line.length - 2), d = [0, 1].map((i) => at(from + 1)[i] - at(from)[i]), l = Math.hypot(...d);
        const up = [-d[1] / l * 0.75, d[0] / l + 0.25], u = h * out * Math.cos(a);
        return [w * out * Math.sin(a), y + up[1] * u, z + up[0] * u];
    };
    const headward = (z, y) => smooth(0.086, 0.104, y + 0.15 * (z - 0.045));
    s.sheet(line.map(([z, y, , , ...own], k) => Array.from({ length: SIDES + 1 }, (_, i) => {
        const a = i / SIDES * 2 * Math.PI, up = Math.cos(a), p = round(k, a), beak = k > 11, [back, belly] = coat ? coat(k) : own;
        return s.vertex(p, beak ? bill : mix(belly, back, smooth(-0.1, 0.2, up)), beak ? 0 : 1, [headward(z, y), 0]);
    })), false);
    // Its wings folded on its sides, over the rump and short of the tail.
    for (const side of [-1, 1]) {
        const rows = [];
        for (let j = 0; j <= 10; j++) {
            const t = j / 10, k = 5.9 - 5.6 * t, wide = Math.sin(Math.PI * Math.min(1, 0.16 + 0.8 * t)) ** 0.7;
            rows.push([0, 0.25, 0.5, 0.75, 1].map((u) => {
                const a = 0.75 + 0.35 * t + (1.35 - 0.55 * t) * wide * (u - 0.1), p = round(Math.max(0.02, k), side * a, 1.03 + 0.07 * Math.sin(Math.PI * u) + 0.25 * t * t);
                return s.vertex(p, wing(t, u), 1);
            }));
        }
        s.sheet(rows, side > 0);
    }
    // Its tail, short and a little cocked.
    for (const top of [true, false]) {
        s.sheet([0, 0.5, 1].map((k) => [-1, -0.5, 0, 0.5, 1].map((u) => s.vertex([u * (0.011 + 0.006 * k), 0.0575 + 0.009 * k - 0.003 * u * u + (top ? 0.0012 : 0), -0.032 - 0.054 * long * k * (1 - 0.07 * u * u)], tail, 1))), top);
    }
    // Eyes, and legs with three toes before and one behind.
    const rod = (a, b, r0, r1, color, uv) => {
        const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), ux = Math.abs(d[1]) > 0.7 * l ? [1, 0, 0] : [0, 1, 0];
        let e = [d[1] * ux[2] - d[2] * ux[1], d[2] * ux[0] - d[0] * ux[2], d[0] * ux[1] - d[1] * ux[0]];
        const m = Math.hypot(...e); e = e.map((v) => v / m);
        const f = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]].map((v) => v / l);
        s.sheet([[a, r0], [b, r1]].map(([p, r]) => Array.from({ length: 7 }, (_, i) => {
            const g = i / 6 * 2 * Math.PI;
            return s.vertex(p.map((v, j) => v + r * (e[j] * Math.cos(g) + f[j] * Math.sin(g))), color, 0, uv);
        })), false);
    };
    for (const side of [-1, 1]) {
        const c = [side * 0.0168, 0.1145, 0.0575], rings = [];
        for (let j = 0; j <= 4; j++) rings.push(Array.from({ length: 9 }, (_, i) => {
            const a = j / 4 * 1.57, b = i / 8 * 2 * Math.PI, r = 0.0026;
            return s.vertex([c[0] + side * r * Math.cos(a), c[1] + r * Math.sin(a) * Math.cos(b), c[2] + r * Math.sin(a) * Math.sin(b)], [0.004, 0.004, 0.005], 0, [1, 0]);
        }));
        s.sheet(rings, side < 0);
        const hip = [side * 0.013, 0.04, 0.002], foot = [side * 0.015, 0.0035, 0.004];
        rod(hip, foot, 0.0019, 0.0013, LEG, [0, 1]);
        for (const a of [-0.5, 0, 0.5, Math.PI]) rod(foot, [foot[0] + 0.017 * Math.sin(a), 0.0008, foot[2] + (a > 2 ? 0.011 : 0.019) * Math.cos(a)], 0.0013, 0.0007, LEG, [0, 1]);
    }
    return s.mesh(true);
}

const FLYING = {
    body: [[0.088, 0.0008, 0.0008, 0, BILL, BILL], [0.072, 0.005, 0.005, 0.001, BILL, BILL], [0.066, 0.013, 0.0125, 0.002, HEAD, BIB], [0.052, 0.0185, 0.0185, 0.002, HEAD, BIB], [0.034, 0.025, 0.025, 0, COAT, BIB], [0.01, 0.033, 0.0325, -0.002, COAT, RUFOUS], [-0.018, 0.03, 0.029, -0.002, COAT, COAT], [-0.045, 0.016, 0.015, 0, COAT, COAT], [-0.06, 0.004, 0.004, 0, COAT, COAT]],
    shoulder: 0.022, half: 0.14,
    lead: (t) => 0.036 + 0.014 * smooth(0, 0.35, t) - 0.07 * Math.max(0, t - 0.45) ** 1.6,
    trail: (t) => -0.034 - 0.004 * t + 0.045 * t ** 5,
    upper: () => COAT, under: (t, k) => mix(COAT, [0.07, 0.055, 0.045], smooth(0.2, 0.8, k)),
    tail: [-0.046, -0.092, 0.017, 0.05, COAT, COAT],
};

/**
 * The dipper over `stones`, the places on them it may stand ([x, y, z]):
 * update(dt, eye, day), and onFlush, called with where it is as it takes off.
 */
export async function createDipper(scene, stones) {
    const rnd = random(1771), shape = { name: 'dipper', capacity: 1, castsShadow: true };
    const still = scene.createInstancedMesh({ ...shape, mesh: standing() }), flying = scene.createInstancedMesh({ ...shape, name: 'dipper flying', mesh: flier(FLYING) });
    await hook(still, 'dipper');
    await hook(flying, 'bird', { shoulder: FLYING.shoulder, wrist: 0.06, gloss: 0.1, thin: 0.15 });
    for (const node of [still, flying]) { node.cullMargin = 0.2; node.visible = false; }
    let on = stones[0], to = null, t = 0, whole = 1, left = 5, yaw = 1, wants = 1, beat = 0;
    // A curtsey runs its course in a third of a second; the head is turned in jumps.
    let dip = 0, dips = 0, rest = 1, look = [0, 0], looks = [0, 0], glance = 0.5;
    const leave = (eye, bound) => {
        // To a stone some way off, not the nearest nor beside the eye: or to `bound`, where one is named.
        const far = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]);
        const open = stones.filter((p) => p !== on && far(p, eye) > 2.6), pool = open.length ? open : stones.filter((p) => p !== on);
        to = bound ?? pool[Math.floor(rnd() * pool.length)];
        whole = 0.5 + far(on, to) / 7;
        t = 0;
        dipper.onFlush?.(on);
    };
    const way = (u) => {
        // Low along the water between the two, and up onto the stone.
        const k = u * u * (3 - 2 * u), z = on[2] + (to[2] - on[2]) * k, bow = Math.sin(Math.PI * k), x = on[0] + (to[0] - on[0]) * k;
        const low = Math.max(0.32, landAt(x, z) + 0.3), y = on[1] + (to[1] - on[1]) * k;
        return [x + (middle(z) - x) * 0.5 * bow, y + 0.05 + (Math.max(low, y) - y) * Math.min(1, bow * 2), z];
    };
    const dipper = {
        still, flying,
        /** Where it is. */
        get at() { return to ? way(t / whole) : on; },
        get aloft() { return Boolean(to); },
        /** Which way it faces, standing. */
        get yaw() { return yaw; },
        onFlush: null,
        leave,
        update(dt, eye, day) {
            const out = day.elevation > -3;
            if (!out) { still.visible = flying.visible = false; return; }
            if (!to) {
                // (It sits out the rain where it is.)
                if (fair(day)) left -= dt;
                const near = Math.hypot(on[0] - eye[0], on[1] - eye[1], on[2] - eye[2]);
                if (left < 0 || near < 1.5) { leave(eye); left = 9 + 26 * rnd(); }
            }
            if (to && (t += dt) >= whole) {
                on = to;
                to = null;
                yaw = wants;
                wants = rnd() * 2 * Math.PI;
                dips = 2;
                rest = 0.15;
            }
            still.visible = !to;
            flying.visible = Boolean(to);
            const rows = new Rows();
            if (to) {
                const p = way(t / whole), q = way(Math.min(1, t / whole + 0.02)), d = q.map((v, i) => v - p[i]), l = Math.hypot(...d);
                if (l > 1e-5) wants = Math.atan2(d[0], d[2]);
                // It whirs all the way, and rears to land.
                beat += dt * 2 * Math.PI * 11;
                const rear = smooth(0.86, 1, t / whole);
                rows.add(wants, (l > 1e-5 ? -Math.asin(d[1] / l) * 0.8 : 0) - 0.9 * rear, 0, 1, ...p, 0.12 + 0.8 * Math.sin(beat), 0.35 * Math.sin(beat - 1), 0.12, 0.1 + 0.6 * rear);
                flying.setInstances(rows.data);
                return;
            }
            rest -= dt;
            if (rest < 0) {
                dip += dt / 0.34;
                if (dip >= 1) { dip = 0; dips--; if (dips <= 0) { dips = 1 + Math.floor(2.5 * rnd()); rest = 0.8 + 3.6 * rnd() ** 2; } else rest = 0.12; }
            }
            glance -= dt;
            if (glance < 0) {
                looks = [(rnd() - 0.5) * 2.2, rnd() < 0.3 ? 0.55 * rnd() : (rnd() - 0.6) * 0.3];
                glance = 0.35 + 2.2 * rnd() ** 1.5;
                // (And now and then it turns about.)
                if (rnd() < 0.12) wants = yaw + (rnd() - 0.5) * 2.4;
            }
            for (const i of [0, 1]) look[i] += (looks[i] - look[i]) * (1 - Math.exp(-dt * 26));
            yaw += (wants - yaw) * (1 - Math.exp(-dt * 9));
            // (On the snow, where that caps its stone: stone.bk's.)
            rows.add(yaw, 0, 0, 1, on[0], on[1] + 0.066 * (day.white ?? 0), on[2], Math.sin(Math.PI * dip) ** 2, look[0], look[1], 0);
            still.setInstances(rows.data);
        },
    };
    return dipper;
}

/** The highest place of an instance's mesh, where a bird would stand: `row` its 16 floats. */
export function topOf({ mesh, row }) {
    const P = mesh.positions;
    let best = [0, -Infinity, 0];
    for (let i = 0; i < P.length; i += 3) {
        const y = row[4] * P[i] + row[5] * P[i + 1] + row[6] * P[i + 2] + row[7];
        if (y > best[1]) best = [row[0] * P[i] + row[1] * P[i + 1] + row[2] * P[i + 2] + row[3], y, row[8] * P[i] + row[9] * P[i + 1] + row[10] * P[i + 2] + row[11]];
    }
    return best;
}
