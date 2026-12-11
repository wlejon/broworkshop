// life.js — the small life of the stream: midges dancing in columns over the
// water, butterflies going from flower to flower, trout holding in the
// current over the bed, and by night moths about the fire. By day the insects
// keep off from where one starts (land.js's insectsAt), and none fly in rain.
import { hook, Rows, Soup } from "/lib/nature/build.js";
import { Shape, mix } from "/lib/nature/plumage.js";
import { random, smooth, middle, halfWidth, landAt, pastEdge, soilAt, insectsAt } from "/app/land.js";
import { fair } from "/lib/nature/weather.js";

/** A few columns of midges up and down the stream, each gnat's dance its hook's (midge.bk). */
async function createMidges(scene) {
    const rnd = random(404), rows = new Rows(), columns = [];
    for (const z of [-23, -41, 27, 46]) {
        const x = middle(z) + (rnd() - 0.5) * halfWidth(z), y = 0.75 + 0.5 * rnd(), count = 70 + 60 * rnd();
        columns.push([x, y, z]);
        for (let i = 0; i < count; i++) {
            // Thick at the heart of the column, some strayed from it.
            const a = rnd() * 6.283, r = 0.42 * rnd() ** 0.8, h = (rnd() + rnd() + rnd() - 1.5) * 0.75;
            const at = [x + r * Math.cos(a), y + h, z + r * Math.sin(a)];
            rows.add(0, 0, 0, 1, ...at, at[0], at[2], at[1], rnd() * 100);
        }
    }
    const p = [[0, 0, 1.3], [0, 0, -1.1], [0.35, 0.1, 0], [-0.35, 0.1, 0], [0, -0.3, 0], [1.2, 0.8, -0.3], [-1.2, 0.8, -0.3], [0.9, 0.8, -1], [-0.9, 0.8, -1]];
    const mesh = new Mesh({
        positions: new Float32Array(p.flat()), uvs: new Float32Array(18), normals: new Float32Array(p.map(() => [0, 1, 0]).flat()),
        colors: new Float32Array(p.map((_, i) => [i > 4 ? 1 : 0, 0, 0, 1]).flat()), indices: new Uint32Array([0, 2, 4, 0, 4, 3, 1, 4, 2, 1, 3, 4, 0, 3, 2, 1, 2, 3, 2, 5, 7, 3, 8, 6]),
    });
    const node = scene.createInstancedMesh({ name: 'midges', mesh, capacity: rows.count, instances: rows.data, doubleSided: true, castsShadow: false });
    node.cullMargin = 1;
    await hook(node, 'midge');
    return Object.assign(node, { columns });
}

// Where a butterfly's wings end, out from its shoulder (x out, z ahead), the
// fore wing's and then the hind wing's, drawn round from front to back.
const FORE = [[0, 0.004], [0.006, 0.0105], [0.0135, 0.0165], [0.0195, 0.0185], [0.0215, 0.016], [0.0205, 0.0105], [0.0185, 0.005], [0.0165, 0.0005], [0.002, -0.002]];
const HIND = [[0, 0.001], [0.0155, 0.0015], [0.0175, -0.0035], [0.0165, -0.0095], [0.0125, -0.0145], [0.0075, -0.016], [0.003, -0.0135], [0, -0.004]];

/** A butterfly's body and wings, +Z its way; a wing's uv is its place on it, its colour's x which it is (1 fore, 2 hind). */
function butterflyMesh() {
    const s = new Shape(), BODY = [0.5, 0, 0];
    s.sheet([[0.0075, 0.0002], [0.0065, 0.0011], [0.004, 0.0013], [0, 0.0015], [-0.005, 0.0009], [-0.0095, 0.0003]].map(([z, r]) => Array.from({ length: 7 }, (_, i) => {
        const a = i / 6 * 2 * Math.PI;
        return s.vertex([r * Math.sin(a), r * Math.cos(a), z], BODY, 0);
    })), true);
    for (const side of [-1, 1]) for (const [k, line] of [FORE, HIND].entries()) {
        // (Drawn round smoothly through its points.)
        const p = (i, j) => line[Math.max(0, Math.min(line.length - 1, i))][j];
        const dense = line.flatMap((at, i) => (i + 1 === line.length ? [at] : [0, 0.25, 0.5, 0.75].map((t) => at.map((_, j) =>
            0.5 * (2 * p(i, j) + (p(i + 1, j) - p(i - 1, j)) * t + (2 * p(i - 1, j) - 5 * p(i, j) + 4 * p(i + 1, j) - p(i + 2, j)) * t * t + (3 * p(i, j) - p(i - 1, j) - 3 * p(i + 1, j) + p(i + 2, j)) * t ** 3)))));
        // (From a spine within the wing, so it may cup.)
        const hub = s.vertex([side * 0.0008, 0.0006 - 0.0003 * k, k ? -0.002 : 0.002], [1 + k, 0, 0], 1, [0, 0]);
        const rim = dense.map(([x, z]) => s.vertex([side * (0.0008 + x), 0.0006 - 0.0003 * k + 3 * x * x, z], [1 + k, Math.hypot(x, z - 0.002), 1], 1, [x * 50, z * 50]));
        for (let i = 0; i + 1 < rim.length; i++) s.i.push(...(side > 0 ? [hub, rim[i], rim[i + 1]] : [hub, rim[i + 1], rim[i]]));
    }
    return s.mesh();
}

/**
 * Butterflies about the eye by day and moths about the fire by night: each
 * flits on an unsteady way to where it is bound, rests there with its wings
 * over its back, and goes on.
 */
async function createFlutterers(scene, { fire }) {
    const rnd = random(8080), COUNT = 7, MOTHS = 3;
    const each = Array.from({ length: COUNT }, (_, i) => ({ p: [0, -9, 0], v: [0, 0, 0], to: [0, 0, 0], rest: 0, yaw: rnd() * 6, beat: rnd() * 6, open: 0, size: 0.85 + 0.4 * rnd(), kind: [0, 1, 0, 2, 1, 0, 3][i % 7], t: rnd() * 50, lost: true }));
    const node = scene.createInstancedMesh({ name: 'butterflies', mesh: butterflyMesh(), capacity: COUNT, doubleSided: true, castsShadow: true, followInstances: true });
    node.cullMargin = 0.1;
    node.visible = false;
    await hook(node, 'butterfly');
    const bound = (eye, reach) => {
        // A flower: on soil, off the water, before long in the sun.
        for (let i = 0; i < 12; i++) {
            const a = rnd() * 6.283, r = 3 + reach * rnd() ** 0.7, x = eye[0] + r * Math.cos(a), z = eye[2] + r * Math.sin(a);
            if (insectsAt(x, z) && pastEdge(x, z) > 0.8 && soilAt(x, z) > 0.8) return [x, landAt(x, z) + 0.2 + 0.16 * rnd(), z];
        }
        return null;
    };
    return {
        node, each,
        update(dt, eye, now, breeze) {
            // (Of the summer's, half are about in spring and autumn, and none in the cold.)
            const { warm = 1 } = now, most = Math.ceil(COUNT * smooth(0.05, 0.9, warm));
            const day = now.elevation > 3 && most > 0, dry = fair(now), night = now.dark > 0.5 && fire.lit > 0.3 && dry && most > 0;
            node.visible = day || night;
            if (!node.visible) { for (const b of each) b.lost = true; return; }
            // (A moth's shadow, so near so broad a flame, is a blur not worth
            // drawing the fire's shadows over for.)
            if (node.castsShadow !== day) node.castsShadow = day;
            const rows = new Rows(), foot = fire.foot;
            for (const [i, b] of each.entries()) {
                if ((night && i >= MOTHS) || i >= most) { b.lost = true; continue; }
                const home = night ? foot : eye;
                if (b.lost || Math.hypot(b.p[0] - home[0], b.p[2] - home[2]) > 26) {
                    const at = night ? [foot[0] + 1.4 * (rnd() - 0.5), foot[1] + 0.8, foot[2] + 1.4 * (rnd() - 0.5)] : bound(eye, 13);
                    if (!at) continue;
                    Object.assign(b, { p: at, to: at, v: [0, 0, 0], rest: day ? 6 * rnd() : 0, lost: false });
                }
                b.t += dt;
                const off = b.to.map((v, j) => v - b.p[j]), far = Math.hypot(...off);
                if (night) {
                    // Round the light, in and out, never long on one way.
                    const a = b.t * (2.1 + 0.4 * i) + i * 2, r = 0.55 + 0.35 * Math.sin(b.t * 1.3 + i) + 0.15 * Math.sin(b.t * 4.1 + 2 * i);
                    b.to = [foot[0] + r * Math.cos(a), foot[1] + 0.55 + 0.4 * Math.sin(b.t * 1.7 + 3 * i), foot[2] + r * Math.sin(a)];
                } else if (b.rest > 0) {
                    // (It sits out the rain.)
                    if (!dry) b.rest = Math.max(b.rest, 1 + i);
                    b.rest -= dt;
                    // Wings over its back, opened to the sun and shut again.
                    const want = !dry ? 1.45 : 0.5 + 0.5 * Math.sin(b.t * 0.9 + i) > 0.55 ? 0.15 : 1.35;
                    b.open += (want - b.open) * (1 - Math.exp(-dt * 5));
                    rows.add(b.yaw, 0, 0, b.size, ...b.p, b.open, b.kind, 0, i);
                    if (b.rest <= 0 || Math.hypot(...b.p.map((v, j) => v - eye[j])) < 0.5) { b.rest = 0; b.to = bound(eye, 13) ?? b.p; b.v[1] = 0.6; }
                    continue;
                } else if (far < 0.06) {
                    b.rest = 3 + 11 * rnd();
                    b.p = [...b.to];
                    b.v = [0, 0, 0];
                    rows.add(b.yaw, 0, 0, b.size, ...b.p, b.open, b.kind, 0, i);
                    continue;
                }
                // Its way wavers side to side and jerks up with each few beats.
                // (As a shower comes over it goes down where it is.)
                if (!dry && far > 1.5) { b.to = [b.p[0] + 0.5 * b.v[0], 0, b.p[2] + 0.5 * b.v[2]]; b.to[1] = Math.max(0, landAt(b.to[0], b.to[2])) + 0.25; }
                const near = smooth(0, 0.8, far), pace = night ? 1.6 : 0.25 + 1.0 * near, lift = night ? 0 : 0.45 * smooth(0.3, 2, far);
                const want = off.map((v) => v / Math.max(far, 1e-3) * pace), w = 0.9 * near;
                want[0] += w * (Math.sin(b.t * 5.3 + i) + 0.8 * Math.sin(b.t * 9.1 + 4 * i));
                want[2] += w * (Math.cos(b.t * 4.7 + 2 * i) + 0.8 * Math.sin(b.t * 8.3 + 5 * i));
                want[1] += lift * (b.p[1] < b.to[1] + 0.55 ? 1 : -0.2) + w * 0.8 * Math.sin(b.t * 12 + 3 * i);
                if (day) { want[0] += 0.35 * near * breeze.strength * breeze.way[0]; want[2] += 0.35 * near * breeze.strength * breeze.way[1]; }
                for (const j of [0, 1, 2]) { b.v[j] += (want[j] - b.v[j]) * (1 - Math.exp(-dt * 7)); b.p[j] += b.v[j] * dt; }
                b.p[1] = Math.max(b.p[1], Math.max(0, landAt(b.p[0], b.p[2])) + 0.12);
                const turn = Math.atan2(b.v[0], b.v[2]) - b.yaw;
                b.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 9));
                b.beat += dt * 6.283 * (night ? 22 : 10 + 2 * Math.sin(b.t * 2 + i));
                b.open = 0.45 + 0.95 * Math.sin(b.beat);
                rows.add(b.yaw, -0.25, 0.25 * Math.sin(b.t * 5 + i), b.size * (night ? 0.75 : 1), ...b.p, b.open, night ? 4 : b.kind, 0, i);
            }
            node.setInstances(rows.data);
        },
    };
}

/** A trout a metre long, +Z its way: its back olive, its flanks gold and spotted (trout.bk). */
function troutMesh() {
    const s = new Shape(), SIDES = 12, body = [[0.5, 0.004, 0.006, -0.01], [0.47, 0.026, 0.034, -0.008], [0.4, 0.048, 0.07, 0], [0.28, 0.062, 0.1, 0.002], [0.12, 0.062, 0.112, 0], [-0.05, 0.05, 0.1, 0], [-0.2, 0.034, 0.072, 0.002], [-0.32, 0.018, 0.044, 0.004], [-0.38, 0.011, 0.038, 0.004], [-0.4, 0.006, 0.036, 0.004]];
    s.sheet(body.map(([z, w, h, y]) => Array.from({ length: SIDES + 1 }, (_, i) => {
        const a = i / SIDES * 2 * Math.PI;
        return s.vertex([w * Math.sin(a), y + h * Math.cos(a), z], [0.5 + 0.5 * Math.cos(a), 0, 0], 0);
    })), true);
    // Fins: tail, back, fat and belly's, and a pair at the breast, each two skins.
    const fin = (pts) => { for (const turned of [false, true]) { const q = pts.map((p) => s.vertex(p, [0.6, 1, 0], 1)); for (let i = 1; i + 1 < q.length; i++) s.i.push(...(turned ? [q[0], q[i + 1], q[i]] : [q[0], q[i], q[i + 1]])); } };
    fin([[0, 0.004, -0.37], [0, 0.04, -0.39], [0, 0.1, -0.5], [0, 0.05, -0.485], [0, 0.004, -0.478], [0, -0.042, -0.485], [0, -0.092, -0.5], [0, -0.032, -0.39]]);
    fin([[0, 0.09, 0.1], [0, 0.175, 0.04], [0, 0.15, -0.03], [0, 0.085, -0.06]]);
    fin([[0, 0.06, -0.24], [0, 0.085, -0.28], [0, 0.048, -0.29]]);
    fin([[0, -0.07, -0.18], [0, -0.125, -0.24], [0, -0.05, -0.28]]);
    for (const side of [-1, 1]) {
        fin([[side * 0.045, -0.055, 0.3], [side * 0.14, -0.075, 0.2], [side * 0.11, -0.072, 0.17], [side * 0.045, -0.06, 0.26]]);
        fin([[side * 0.03, -0.095, 0.02], [side * 0.09, -0.115, -0.06], [side * 0.03, -0.095, -0.03]]);
    }
    return s.mesh(true);
}

/** Trout where the water is deepest, heads to the current, now and then darting to another hold. */
async function createTrout(scene) {
    const rnd = random(313), holds = [], COUNT = 7;
    for (let z = -26; z <= 26; z += 0.35) {
        let best = [0, 0];
        for (let t = -0.7; t <= 0.7; t += 0.1) { const x = middle(z) + t * halfWidth(z), y = landAt(x, z); if (y < best[1]) best = [x, y]; }
        if (best[1] < -0.2) holds.push([best[0], best[1], z]);
    }
    const node = scene.createInstancedMesh({ name: 'trout', mesh: troutMesh(), capacity: COUNT, castsShadow: true, followInstances: true });
    node.cullMargin = 0.2;
    await hook(node, 'trout');
    const each = Array.from({ length: COUNT }, (_, i) => {
        const at = holds[Math.floor((i + rnd() * 0.9) / COUNT * holds.length)] ?? [0, -0.25, 0];
        return { at, p: [at[0] + (rnd() - 0.5) * 0.3, 0, at[2]], yaw: Math.PI, size: 0.17 + 0.13 * rnd(), beat: rnd() * 6, hard: 0, left: 4 + 20 * rnd(), t: rnd() * 60, up: 1, sipped: true };
    });
    let until = 3;
    const trout = {
        node, each, holds,
        /** Called with where one breaks the surface, and how big it is (1 a fair one). */
        onRise: null,
        /** One comes up and sips a fly from the surface: it, or any not startled. */
        rise(f = each[Math.floor(rnd() * each.length)]) { if (f.up >= 1) { f.up = 0; f.sipped = false; } },
        update(dt, eye, { elevation = 30, rain = 0, warm = 1 } = {}) {
            const rows = new Rows();
            // They rise most in the morning and the evening, when the flies are down on the water.
            until -= dt;
            if (until < 0) {
                const eager = (0.15 + smooth(30, 14, elevation)) * smooth(-9, -4, elevation) * smooth(0.2, 0, rain) * smooth(0, 0.5, warm);
                until = 4 + 5 * rnd() / Math.max(0.12, eager);
                if (eager > 0.05) trout.rise();
            }
            for (const [i, f] of each.entries()) {
                f.t += dt;
                f.left -= dt;
                // It shies from what stands over it, and takes another hold near by.
                const shy = Math.hypot(f.p[0] - eye[0], f.p[2] - eye[2]) < 1.1 && Math.hypot(f.at[0] - eye[0], f.at[2] - eye[2]) < 1.6;
                if (f.left < 0 || shy) {
                    const near = holds.filter((h) => Math.abs(h[2] - f.p[2]) < 5 && (!shy || Math.hypot(h[0] - eye[0], h[2] - eye[2]) > 2.2));
                    if (near.length) f.at = near[Math.floor(rnd() * near.length)];
                    f.left = 6 + 26 * rnd() ** 1.5;
                }
                // It holds its place in the water, never quite.
                const to = [f.at[0] + 0.09 * Math.sin(f.t * 0.7 + i) + 0.04 * Math.sin(f.t * 1.9), f.at[2] + 0.07 * Math.sin(f.t * 0.43 + 2 * i)], off = [to[0] - f.p[0], to[1] - f.p[2]], far = Math.hypot(...off);
                const speed = Math.min(1.5, far * 2.2);
                if (far > 1e-4) { f.p[0] += off[0] / far * speed * dt; f.p[2] += off[1] / far * speed * dt; }
                // Head upstream, or the way it darts.
                const want = far > 0.35 ? Math.atan2(off[0], off[1]) : Math.PI + 0.18 * Math.sin(f.t * 0.5 + i), turn = want - f.yaw;
                f.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 5));
                f.hard += (Math.min(1, 0.22 + speed) - f.hard) * (1 - Math.exp(-dt * 6));
                f.beat += dt * 6.283 * (1.3 + 3.4 * f.hard);
                // A little over the bed, under the surface.
                const bed = landAt(f.p[0], f.p[2]), low = Math.min(bed + 0.17 * f.size + 0.045 + 0.012 * Math.sin(f.t * 0.6 + i), -0.2 * f.size);
                // Up in half a second, its nose at the surface, and down with a turn of its tail.
                f.up = Math.min(1, f.up + dt / 1.3);
                const k = smooth(0, 0.4, f.up) * smooth(1, 0.5, f.up), y = low + (-0.13 * f.size - low) * k;
                if (!f.sipped && f.up > 0.4) { f.sipped = true; f.beat += 1; trout.onRise?.([f.p[0] + 0.45 * f.size * Math.sin(f.yaw), 0, f.p[2] + 0.45 * f.size * Math.cos(f.yaw)], f.size / 0.24); }
                rows.add(f.yaw, f.up < 0.4 ? -0.5 * k : 0.35 * k, 0, f.size, f.p[0], y, f.p[2], f.beat, 0.3 + 0.7 * f.hard, i, 0);
            }
            node.setInstances(rows.data);
        },
    };
    return trout;
}

export async function createLife(scene, { fire, breeze }) {
    const midges = await createMidges(scene), flutterers = await createFlutterers(scene, { fire }), trout = await createTrout(scene);
    return {
        midges, flutterers, trout,
        update(dt, eye, day) {
            // Out when it is light and the air is nearly still.
            midges.visible = day.elevation > -4 && day.warm > 0.05;
            midges.setShaderUniform('out', smooth(1.25, 0.7, breeze.strength) * smooth(0.45, 0.15, day.grey ?? 0) * smooth(0, 0.6, day.warm ?? 1));
            flutterers.update(dt, eye, day, breeze);
            // (By night the fire alone would cast them, on a bed too dark to show it.)
            const lit = day.dark < 0.5;
            if (trout.node.castsShadow !== lit) trout.node.castsShadow = lit;
            trout.update(dt, eye, day);
        },
    };
}
