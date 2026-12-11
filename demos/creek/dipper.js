// dipper.js — the dipper of this reach: a stout brown bird with a white bib
// that stands on the stones in the water, curtseying, looks about it, and
// whirs off low over the stream to another when its time or the eye comes.
import { hook, Rows } from "/lib/nature/build.js";
import { random, smooth, middle, landAt } from "/app/land.js";
import { flier, mix, standing } from "/lib/nature/plumage.js";
import { fair } from "/lib/nature/weather.js";

const COAT = [0.021, 0.016, 0.013], HEAD = [0.038, 0.023, 0.015], BIB = [0.55, 0.53, 0.48], RUFOUS = [0.055, 0.023, 0.012], BILL = [0.012, 0.011, 0.011];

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
    await hook(still, 'standing', { tall: 0 });
    await hook(flying, 'bird', { shoulder: FLYING.shoulder, wrist: 0.06, gloss: 0.1, thin: 0.15 });
    for (const node of [still, flying]) { node.cullMargin = 0.2; node.visible = false; node.followInstances = true; }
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
