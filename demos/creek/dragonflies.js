// dragonflies.js — golden-ringed dragonflies that patrol the stream low over
// the water, and blue damselflies that flutter along its edge, a way up from
// where one starts: out while the sun is up and it is dry, each resting by turns.
import { hook, Rows } from "/lib/nature/build.js";
import { Shape } from "/lib/nature/plumage.js";
import { random, smooth, middle, halfWidth, pastEdge, landAt } from "/app/land.js";
import { fair } from "/lib/nature/weather.js";

/**
 * One 8 cm long, +Z its way. A body's vertex's colour: which part (0 abdomen,
 * 1 thorax, 2 eyes, 3 legs), how far along the part from its front, how much
 * it faces up.
 */
function bodyMesh() {
    const s = new Shape(), SIDES = 8;
    const tube = (part, rings) => s.sheet(rings.map(([z, w, h, y], k) => Array.from({ length: SIDES + 1 }, (_, i) => {
        const a = i / SIDES * 2 * Math.PI;
        return s.vertex([w * Math.sin(a), y + h * Math.cos(a), z], [part, k / (rings.length - 1), 0.5 + 0.5 * Math.cos(a)], 0);
    })), true);
    // The abdomen: waisted behind the thorax, long and even, a little clubbed at its end.
    tube(0, [[0.004, 0.0026, 0.003, 0], [0, 0.0018, 0.002, 0], [-0.007, 0.0014, 0.0015, 0], [-0.016, 0.0015, 0.0015, -0.0001], [-0.026, 0.0016, 0.0015, -0.0004], [-0.036, 0.0018, 0.0015, -0.0008], [-0.045, 0.0021, 0.0016, -0.0011], [-0.051, 0.0017, 0.0014, -0.0013], [-0.055, 0.0005, 0.0005, -0.0014]]);
    tube(1, [[0.0185, 0.0011, 0.0011, 0.0002], [0.017, 0.0024, 0.0028, 0.0003], [0.013, 0.0036, 0.0046, 0.0006], [0.008, 0.0038, 0.005, 0.0007], [0.004, 0.0033, 0.004, 0.0002], [0.0005, 0.0012, 0.0014, 0]]);
    // Two great eyes that meet over its face.
    for (const side of [-1, 1]) {
        s.sheet([0.0182, 0.0192, 0.021, 0.0228, 0.0238].map((z) => Array.from({ length: SIDES + 1 }, (_, i) => {
            const a = i / SIDES * 2 * Math.PI, r = 0.0026 * Math.sqrt(Math.max(0, 1 - ((z - 0.021) / 0.0028) ** 2));
            return s.vertex([side * 0.0017 + r * Math.sin(a), 0.0006 + 1.15 * r * Math.cos(a), z], [2, (z - 0.0182) / 0.0056, 0.5 + 0.5 * Math.cos(a)], 0);
        })), true);
    }
    // Legs, held forward under it.
    for (const side of [-1, 1]) for (const [z, ahead] of [[0.015, 0.008], [0.012, 0.004], [0.009, -0.002]]) {
        const at = [[side * 0.002, -0.003, z], [side * 0.0055, -0.0045, z + ahead * 0.5], [side * 0.005, -0.009, z + ahead]];
        s.sheet(at.map(([x, y, q]) => [0, 1, 2, 3].map((i) => s.vertex([x + 0.0003 * Math.sin(i * 2.094), y, q + 0.0003 * Math.cos(i * 2.094)], [3, 0, 0.5], 0))), true);
    }
    return s.mesh(true);
}

/**
 * Its four wings, each drawn three times, so that beating it is a blur
 * between where they are and where they were. A vertex's colour: how far out
 * (m), where the wing is hinged along the body (m), which drawing (-1, 0, 1).
 */
function wingMesh() {
    const s = new Shape();
    for (const copy of [0, -1, 1]) for (const side of [-1, 1]) for (const [root, half, chord, back] of [[0.0125, 0.049, 0.0105, 0.002], [0.0075, 0.047, 0.0135, -0.003]]) {
        s.sheet(Array.from({ length: 13 }, (_, j) => {
            const t = j / 12, x = 0.0025 + (half - 0.0025) * t;
            // Narrow at its root, broadest past the middle, round at its tip; its front edge straight.
            const wide = chord * (0.28 + 0.72 * smooth(0, root < 0.01 ? 0.3 : 0.55, t)) * Math.sqrt(Math.max(0.01, 1 - Math.max(0, (t - 0.72) / 0.28) ** 2.4));
            const lead = root + 0.002 + back * t - (t > 0.9 ? 0.002 * ((t - 0.9) / 0.1) ** 2 : 0);
            return [0, 0.33, 0.67, 1].map((k) => s.vertex([side * x, 0.0045, lead - wide * k], [x, root, copy], 1, [t, k]));
        }), side < 0);
    }
    return s.mesh();
}

/** How many, how many of them the large sort, and the reach of the stream they keep to (z), up from where one starts. */
const COUNT = 5, PATROLS = 2, REACH = [-48, -13];

/** Out by day over `groundAt`'s stream, settling on the stones at its edge: update(dt, eye, day). */
export async function createDragonflies(scene, groundAt) {
    const rnd = random(5077), perches = Array.from({ length: 24 }, (_, i) => {
        const z = REACH[0] + (REACH[1] - REACH[0]) * (i + rnd()) / 24;
        let x = middle(z);
        while (pastEdge(x, z) < 0.12 + 0.3 * (i % 3)) x += i % 2 ? 0.05 : -0.05;
        return [x, groundAt(x, z) + 0.015, z];
    });
    const body = scene.createInstancedMesh({ name: 'dragonflies', mesh: bodyMesh(), capacity: COUNT, castsShadow: false, followInstances: true });
    const wings = scene.createInstancedMesh({ name: 'dragonfly-wings', mesh: wingMesh(), capacity: COUNT, color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true });
    for (const node of [body, wings]) { node.cullMargin = 0.1; node.visible = false; }
    await hook(body, 'dragonfly', { wings: 0 });
    await hook(wings, 'dragonfly', { wings: 1 });
    const each = Array.from({ length: COUNT }, (_, i) => ({
        large: i < PATROLS, size: i < PATROLS ? 1 : 0.42 + 0.06 * rnd(), p: [0, 0, 0], v: [0, 0, 0], to: [0, 0, 0], yaw: 0, tilt: 0, roll: 0, t: rnd() * 60,
        perch: -1, rest: 0, hover: 0, left: 15 + 30 * rnd(), up: rnd() < 0.5 ? 1 : -1, still: 0, late: 0, out: false,
    }));
    const taken = (k, but) => each.some((d) => d !== but && d.perch === k);
    const free = (near, reach, but, eye) => {
        const at = perches.map((p, k) => [k, Math.hypot(p[0] - near[0], p[2] - near[2]), Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2])]).filter(([k, off, seen]) => off < reach && seen > 1 && !taken(k, but));
        return at.length ? at[Math.floor(rnd() * at.length)][0] : -1;
    };
    /** Somewhere over the stream, `on` m along it from where d is. */
    const over = (d, on, high) => {
        const z = Math.min(REACH[1], Math.max(REACH[0], d.p[2] + on)), x = middle(z) + (rnd() - 0.5) * 1.5 * halfWidth(z);
        return [x, Math.max(0, landAt(x, z)) + high, z];
    };
    return {
        body, wings, each, perches,
        update(dt, eye, day) {
            const out = day.elevation > 9 && fair(day) && (day.warm ?? 1) > 0.4, rows = new Rows();
            for (const [i, d] of each.entries()) {
                // (In from the rain or the dusk once it has settled, or flown a while to.)
                d.late = out ? 0 : d.late + dt;
                if (!out && (!d.out || (d.perch >= 0 && d.rest > 0) || d.late > 12)) { d.out = false; continue; }
                if (!out && d.perch < 0) { d.left = 0; d.hover = 0; }
                d.t += dt;
                if (!d.out) {
                    // (They come out where the eye does not see them come: at rest.)
                    d.out = true;
                    d.perch = -1;
                    d.perch = free([0, 0, (REACH[0] + REACH[1]) / 2], 40, d, eye);
                    d.p = [...perches[Math.max(0, d.perch)]];
                    Object.assign(d, { v: [0, 0, 0], yaw: rnd() * 6.283, rest: 8 * rnd() });
                }
                if (d.perch >= 0 && d.rest > 0) {
                    d.rest -= dt;
                    const near = Math.hypot(...d.p.map((v, j) => v - eye[j])) < (d.large ? 0.9 : 0.45);
                    if (d.rest <= 0 || near) { d.perch = -1; d.rest = 0; d.left = d.large ? 20 + 40 * rnd() : 3 + 7 * rnd(); d.to = over(d, 0, 0.5); d.v[1] = 0.8; }
                }
                const sits = d.perch >= 0 && d.rest > 0;
                if (!sits) {
                    d.left -= dt;
                    const off = d.to.map((v, j) => v - d.p[j]), far = Math.hypot(...off);
                    if (d.perch >= 0) {
                        if (far < 0.015) { d.p = [...perches[d.perch]]; d.v = [0, 0, 0]; d.rest = (d.large ? 8 : 5) + 16 * rnd(); }
                    } else if (d.left < 0) {
                        d.perch = free(d.p, d.large ? 8 : 5, d, eye);
                        if (d.perch < 0) d.left = 5;
                        else d.to = perches[d.perch];
                    } else if (d.hover > 0) {
                        d.hover -= dt;
                        if (d.hover <= 0) d.to = over(d, d.large ? d.up * (2 + 4 * rnd()) : (rnd() - 0.5) * 2.5, d.large ? 0.25 + 0.4 * rnd() : 0.12 + 0.3 * rnd());
                    } else if (far < 0.15) {
                        // It turns back at its beat's end; it stops in the air, or goes straight on.
                        if (d.p[2] < REACH[0] + 2 || d.p[2] > REACH[1] - 2 || rnd() < 0.08) d.up = d.p[2] > (REACH[0] + REACH[1]) / 2 ? -1 : 1;
                        d.hover = rnd() < (d.large ? 0.35 : 0.7) ? 0.4 + 1.4 * rnd() : 1e-4;
                    }
                    const pace = d.hover > 0 ? 0 : (d.large ? 3.2 : 0.7) * smooth(0, d.large ? 0.9 : 0.3, far) + 0.1, w = d.large ? 0.12 : 0.22;
                    const want = off.map((v) => v / Math.max(far, 1e-3) * pace), settle = d.perch >= 0 ? smooth(0, 0.4, far) : 1;
                    want[0] += settle * w * (Math.sin(d.t * 4.3 + i) + 0.6 * Math.sin(d.t * 9.7 + 3 * i));
                    want[1] += settle * w * (Math.sin(d.t * 6.1 + 2 * i) + 0.5 * Math.sin(d.t * 12.3 + i));
                    want[2] += settle * w * (Math.cos(d.t * 5.2 + 4 * i) + 0.6 * Math.sin(d.t * 8.9 + i));
                    const before = [...d.v], quick = 1 - Math.exp(-dt * (d.large ? 7 : 9));
                    for (const j of [0, 1, 2]) { d.v[j] += (want[j] - d.v[j]) * quick; d.p[j] += d.v[j] * dt; }
                    d.p[1] = Math.max(d.p[1], Math.max(0, landAt(d.p[0], d.p[2])) + (d.perch < 0 ? 0.05 : 0.005));
                    const speed = Math.hypot(d.v[0], d.v[2]);
                    if (speed > 0.2) {
                        const turn = Math.atan2(d.v[0], d.v[2]) - d.yaw, by = Math.atan2(Math.sin(turn), Math.cos(turn));
                        d.yaw += by * (1 - Math.exp(-dt * 8));
                        d.roll += (Math.max(-0.7, Math.min(0.7, -by * speed * 0.35)) - d.roll) * (1 - Math.exp(-dt * 8));
                    } else d.roll *= Math.exp(-dt * 6);
                    // Its nose goes down as it gathers speed.
                    const gain = ((d.v[0] - before[0]) * Math.sin(d.yaw) + (d.v[2] - before[2]) * Math.cos(d.yaw)) / Math.max(dt, 1e-3);
                    d.tilt += (Math.max(-0.5, Math.min(0.5, 0.05 * gain)) - d.tilt) * (1 - Math.exp(-dt * 9));
                } else { d.tilt += (-0.12 - d.tilt) * (1 - Math.exp(-dt * 6)); d.roll *= Math.exp(-dt * 6); }
                d.still += ((sits ? 1 : 0) - d.still) * (1 - Math.exp(-dt * 14));
                // (The legs reach 9 mm under its heart.)
                rows.add(d.yaw, d.tilt, d.roll, d.size, d.p[0], d.p[1] + 0.009 * d.size, d.p[2], d.still, d.large ? 0 : 1, d.t % 100, i);
            }
            body.visible = wings.visible = rows.count > 0;
            if (!rows.count) return;
            body.setInstances(rows.data);
            wings.setInstances(rows.data);
        },
    };
}
