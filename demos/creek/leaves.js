// leaves.js — the willows' fallen leaves: lying about the shingle and the
// banks, coming down when the breeze stirs, and carried along on the stream.
import { grid, hook, Rows } from "/lib/nature/build.js";
import { random, smooth, middle, halfWidth, landAt, pastEdge } from "/app/land.js";

/** A willow's leaf, 1 long, +Z its tip: folded along its rib and curled over its length. */
function leafMesh() {
    return grid(2, 7, (u, v, o) => {
        const across = u * 2 - 1, wide = 0.115 * Math.sin(Math.PI * Math.min(1, v * 0.96 + 0.05) ** 0.8) + 0.004;
        o.p[0] = across * wide; o.p[1] = Math.abs(across) * wide * 0.45 + 0.16 * (v - 0.45) ** 2; o.p[2] = v - 0.5;
        o.uv[0] = across; o.uv[1] = v;
    });
}

/** A birch's, 1 long: broad near its foot, drawn to a point. */
function birchLeafMesh() {
    return grid(2, 6, (u, v, o) => {
        const across = u * 2 - 1, wide = 0.37 * (v < 0.3 ? Math.sin(v / 0.3 * 1.571) ** 0.7 : (1 - (v - 0.3) / 0.7) ** 0.85) + 0.004;
        o.p[0] = across * wide; o.p[1] = Math.abs(across) * wide * 0.3 + 0.25 * (v - 0.4) ** 2; o.p[2] = v - 0.5;
        o.uv[0] = across; o.uv[1] = v;
    });
}

/** Those lying by the stream; those on the move about it; the birches' own to shed; and how far along the stream it goes, m. */
const LYING = 1100, ABOUT = 240, SHED = 560, REACH = 34;
/** How many lie under a birch, and how far from the creek's middle a birch is given them, m. */
const UNDER = 420, WITHIN = 150;

/**
 * The leaves; `current` is the stream's (x, z, across, depth, out),
 * `birches` where each of those stands: x, y, z and its height. Gives
 * `update` and, of each on the move, where it is and how (`each`: p, how
 * `aloft` | `afloat` | `lying`).
 */
export async function createLeaves(scene, { current, breeze, groundAt, birches }) {
    const rnd = random(2718), mesh = leafMesh();
    const size = () => 0.042 + 0.034 * rnd(), tone = () => [rnd(), rnd(), 0];

    // Those long down, thickest where the stream's edge has left them.
    const litter = new Rows();
    for (let i = 0; litter.count < LYING && i < 20000; i++) {
        const z = 55 * (rnd() + rnd() - 1), side = rnd() < 0.5 ? -1 : 1, off = 4.5 * rnd() ** 2.2 - 0.05, x = middle(z) + side * (halfWidth(z) + off);
        if (pastEdge(x, z) < -0.05) continue;
        litter.add(rnd() * 6.283, (rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.9, size(), x, Math.max(groundAt(x, z) + 0.012 + 0.03 * rnd(), 0.006), z, ...tone(), 0.2 + 0.8 * rnd());
    }
    const lying = scene.createInstancedMesh({ name: 'litter', mesh, capacity: litter.count, instances: litter.data, doubleSided: true, castsShadow: false });
    await hook(lying, 'leaf', { old: 0, strewn: 1 });

    // Under each birch its own, thickest within its crown, most of them caught up in the grass.
    const birchLeaf = birchLeafMesh(), gold = () => [0.34 + 0.4 * rnd() ** 1.5, rnd(), 0], under = new Rows();
    for (const [tx, , tz, h] of birches) {
        if (Math.hypot(tx, tz) > WITHIN) continue;
        for (let i = 0; i < UNDER; i++) {
            const r = 0.36 * h * Math.sqrt(-Math.log(1 - 0.95 * rnd())), a = rnd() * 6.283, x = tx + r * Math.cos(a), z = tz + r * Math.sin(a);
            if (pastEdge(x, z) < 0.2) continue;
            under.add(rnd() * 6.283, (rnd() - 0.5) * 1.1, (rnd() - 0.5) * 1.1, 0.036 + 0.02 * rnd(), x, landAt(x, z) + 0.015 + 0.1 * rnd() ** 1.5, z, ...gold(), 0.35 * rnd());
        }
    }
    const fall = scene.createInstancedMesh({ name: 'birch litter', mesh: birchLeaf, capacity: under.count, instances: under.data, lods: [{ mesh: birchLeaf, minDistance: 0, maxDistance: 60, fade: 0.3, castsShadow: false }], doubleSided: true, castsShadow: false });
    await hook(fall, 'leaf', { old: 0, strewn: 1 });
    for (const node of [lying, fall]) node.yearly = ({ old, strewn }) => ({ old, strewn });

    const nodes = [];
    // (Those in the air are drawn each frame afresh: gathered over a dozen
    // frames, a thing so small and quick is lost in what is behind it.)
    for (const own of [{}, { color: [0.5, 0.5, 0.5, 0.5], fleeting: true }]) for (const [name, m] of [['leaves', mesh], ['birch leaves', birchLeaf]]) {
        const node = scene.createInstancedMesh({ name: own.fleeting ? `${name} aloft` : name, mesh: m, capacity: ABOUT + SHED, instances: new Float32Array(16 * (ABOUT + SHED)), doubleSided: true, castsShadow: false, ...own });
        node.cullMargin = 60;
        nodes.push(await hook(node, 'leaf', { old: 0, strewn: 1 }));
    }

    const flow = [0, 0, 0];
    /** Put one down on the stream, z m along it. */
    const launch = (l, z) => {
        const across = (rnd() - 0.5) * 1.5 * halfWidth(z), x = middle(z) + across;
        Object.assign(l, { how: 'afloat', p: [x, 0.004, z], tilt: 0, roll: 0, turn: (rnd() - 0.5) * 0.5, age: 0 });
    };
    const each = Array.from({ length: ABOUT + SHED }, (_, i) => {
        // (Of those about the stream every third is a birch's.)
        const birch = i >= ABOUT || i % 3 === 2, l = { birch, size: birch ? 0.04 + 0.016 * rnd() : size(), tone: birch ? gold() : tone(), yaw: rnd() * 6.283, own: rnd() * 100, how: 'lying', p: [0, -50, 0], tilt: 0, roll: 0, turn: 0, age: 1e9 };
        return l;
    });
    const sink = (l) => Object.assign(l, { how: 'lying', p: [0, -50, 0], age: 1e9 });
    /** So many are afloat as the trees let go of: by winter the stream has carried the last away. */
    const float = (eye, falling) => {
        const afloat = each.filter((l) => l.how === 'afloat'), short = Math.round(0.6 * ABOUT * falling) - afloat.length;
        if (short > 0) for (const l of each.filter((o, i) => i < ABOUT && o.how === 'lying').slice(0, short)) launch(l, eye[2] + (rnd() - 0.5) * 2 * REACH);
        else if (short < -0.2 * ABOUT) sink(afloat.reduce((far, l) => (Math.abs(l.p[2] - eye[2]) > Math.abs(far.p[2] - eye[2]) ? l : far)));
    };
    /** Of those of the kind lying, the one longest down, which is let go of for one that comes loose. */
    const spare = (birch) => {
        let best = null;
        for (const l of each) if (l.birch === birch && l.how === 'lying' && (!best || l.age > best.age)) best = l;
        return best;
    };
    const loose = (l, x, y, z) => Object.assign(l, { how: 'aloft', p: [x, y, z], turn: (rnd() - 0.5) * 9, age: 0 });
    let due = 0, shed = 0;
    return {
        each, lying, fall, birches,
        /** On dt s, the trees letting go of their leaves as readily as `falling` (year.js), 0 to 1. */
        update(dt, eye, falling = 1) {
            if (dt <= 0) return;
            float(eye, falling);
            // One comes loose now and then, and a flurry in a gust.
            due += dt * falling * (0.2 + 6 * smooth(0.6, 1.5, breeze.strength));
            for (; due > 1; due--) {
                const l = spare(false), a = rnd() * 6.283, r = 2 + 18 * rnd(), x = eye[0] + r * Math.cos(a), z = eye[2] + r * Math.sin(a);
                if (l && pastEdge(x, z) < 14) loose(l, x, landAt(x, z) + 1.6 + 2.6 * rnd(), z);
            }
            // The birches near shed theirs, each out of its own crown.
            const near = birches.filter((t) => Math.hypot(t[0] - eye[0], t[2] - eye[2]) < 34);
            shed += dt * falling * Math.min(4, near.length) * (0.12 + 24 * smooth(0.6, 1.6, breeze.strength) ** 1.5);
            for (; shed > 1; shed--) {
                const l = spare(true), [tx, ty, tz, h] = near[Math.floor(rnd() * near.length)] ?? [], a = rnd() * 6.283, r = 0.2 * h * Math.sqrt(rnd());
                if (l && h) loose(l, tx + r * Math.cos(a), ty + h * (0.3 + 0.6 * rnd()), tz + r * Math.sin(a));
            }
            const blow = 0.2 + 1.5 * breeze.strength, rows = nodes.map(() => new Rows());
            for (const l of each) {
                l.age += dt;
                const { p } = l;
                if (l.how === 'aloft') {
                    // It slips from side to side on the air as it spins down.
                    const t = l.age * 5 + l.own, slip = Math.sin(t);
                    const catching = Math.min(1, l.age * 1.5), hang = 0.55 + 0.5 * Math.abs(Math.cos(t));
                    p[0] += dt * (breeze.way[0] * blow * catching + 0.8 * slip * Math.cos(l.yaw));
                    p[2] += dt * (breeze.way[1] * blow * catching + 0.8 * slip * Math.sin(l.yaw));
                    p[1] -= dt * hang * catching;
                    l.yaw += l.turn * dt; l.roll = 1.1 * slip; l.tilt = 0.6 * Math.sin(t * 0.63 + 1);
                    const floor = landAt(p[0], p[2]);
                    if (floor < -0.03 && p[1] < 0.01) Object.assign(l, { how: 'afloat', tilt: 0, roll: 0, turn: 0.15 * l.turn });
                    else if (p[1] < floor + 0.03) { l.how = 'lying'; l.age = 0; p[1] = groundAt(p[0], p[2]) + 0.03; l.roll *= 0.4; l.tilt *= 0.4; }
                } else if (l.how === 'afloat') {
                    const across = p[0] - middle(p[2]), w = halfWidth(p[2]);
                    current(p[0], p[2], across, 0.2, flow);
                    // Eddies take it here and there; the slack by the bank hands it back.
                    const eddy = 0.05 + 0.09 * flow[2], t = l.age * 0.7 + l.own;
                    p[0] += dt * (flow[0] + eddy * (Math.sin(t) + Math.sin(2.3 * t + 1)) - 0.25 * Math.sign(across) * smooth(0.72, 0.95, Math.abs(across) / w) + 0.03 * blow * breeze.way[0]);
                    p[2] += dt * (flow[1] + eddy * Math.cos(1.4 * t) + 0.03 * blow * breeze.way[1]);
                    l.yaw += dt * (l.turn + 1.1 * flow[2] * Math.sin(t * 0.8));
                    p[1] = 0.004 + 0.002 * Math.sin(t * 5);
                    l.roll = 0.05 * Math.sin(t * 4); l.tilt = 0.05 * Math.cos(t * 3.1);
                    // Carried out of reach: another comes down from upstream.
                    if (p[2] > eye[2] + REACH || p[2] < eye[2] - REACH - 2) {
                        if (rnd() > falling) { sink(l); continue; }
                        launch(l, p[2] > eye[2] + REACH && l.age > 5 ? eye[2] - REACH + 3 * rnd() : eye[2] + (rnd() - 0.5) * 2 * REACH);
                    }
                }
                rows[(l.birch ? 1 : 0) + (l.how === 'aloft' ? 2 : 0)].add(l.yaw, l.tilt, l.roll, l.size, ...p, ...l.tone, l.how === 'afloat' ? 1 : 0.5);
            }
            nodes.forEach((node, k) => { node.visible = rows[k].count > 0; if (node.visible) node.setInstances(rows[k].data); });
        },
    };
}
