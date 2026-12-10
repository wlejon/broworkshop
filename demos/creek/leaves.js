// leaves.js — the willows' fallen leaves: lying about the shingle and the
// banks, coming down when the breeze stirs, and carried along on the stream.
import { grid, hook, Rows } from "/app/build.js";
import { random, smooth, middle, halfWidth, landAt, pastEdge } from "/app/land.js";

/** A willow's leaf, 1 long, +Z its tip: folded along its rib and curled over its length. */
function leafMesh() {
    return grid(2, 7, (u, v, o) => {
        const across = u * 2 - 1, wide = 0.115 * Math.sin(Math.PI * Math.min(1, v * 0.96 + 0.05) ** 0.8) + 0.004;
        o.p[0] = across * wide; o.p[1] = Math.abs(across) * wide * 0.45 + 0.16 * (v - 0.45) ** 2; o.p[2] = v - 0.5;
        o.uv[0] = across; o.uv[1] = v;
    });
}

const LYING = 1100, ABOUT = 240, REACH = 34;

/**
 * The leaves; `current` is the stream's (x, z, across, depth, out). Gives
 * `update` and, of each on the move, where it is and how (`each`: p, how
 * `aloft` | `afloat` | `lying`).
 */
export async function createLeaves(scene, { current, breeze, groundAt }) {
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
    await hook(lying, 'leaf');

    const node = scene.createInstancedMesh({ name: 'leaves', mesh, capacity: ABOUT, instances: new Float32Array(16 * ABOUT), doubleSided: true, castsShadow: false });
    node.cullMargin = 60;
    await hook(node, 'leaf');

    const flow = [0, 0, 0];
    /** Put one down on the stream, z m along it. */
    const launch = (l, z) => {
        const across = (rnd() - 0.5) * 1.5 * halfWidth(z), x = middle(z) + across;
        Object.assign(l, { how: 'afloat', p: [x, 0.004, z], tilt: 0, roll: 0, turn: (rnd() - 0.5) * 0.5, age: 0 });
    };
    const each = Array.from({ length: ABOUT }, (_, i) => {
        const l = { size: size(), tone: tone(), yaw: rnd() * 6.283, own: rnd() * 100, how: 'lying', p: [0, -50, 0], tilt: 0, roll: 0, turn: 0, age: 1e9 };
        if (i < 0.6 * ABOUT) launch(l, (rnd() - 0.5) * 2 * REACH);
        return l;
    });
    let due = 0;
    return {
        each, lying,
        update(dt, eye) {
            if (dt <= 0) return;
            // One comes loose now and then, and a flurry in a gust.
            due += dt * (0.3 + 9 * smooth(0.6, 1.5, breeze.strength));
            while (due > 1) {
                due--;
                // (The one longest down is let go of for it.)
                const l = each.filter((l) => l.how === 'lying').sort((a, b) => b.age - a.age)[0];
                if (!l) break;
                const a = rnd() * 6.283, r = 2 + 18 * rnd(), x = eye[0] + r * Math.cos(a), z = eye[2] + r * Math.sin(a);
                if (pastEdge(x, z) > 14) continue;
                Object.assign(l, { how: 'aloft', p: [x, landAt(x, z) + 1.6 + 2.6 * rnd(), z], turn: (rnd() - 0.5) * 9, age: 0 });
            }
            const blow = 0.2 + 1.5 * breeze.strength, rows = new Rows();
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
                    if (p[2] > eye[2] + REACH || p[2] < eye[2] - REACH - 2) launch(l, p[2] > eye[2] + REACH && l.age > 5 ? eye[2] - REACH + 3 * rnd() : eye[2] + (rnd() - 0.5) * 2 * REACH);
                }
                rows.add(l.yaw, l.tilt, l.roll, l.size, ...p, ...l.tone, l.how === 'afloat' ? 1 : 0.5);
            }
            node.setInstances(rows.data);
        },
    };
}
