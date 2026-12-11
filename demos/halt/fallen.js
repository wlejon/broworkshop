// fallen.js — the birches' leaves, down about the halt: thick under each
// tree, blown over the platform and up against its fence, caught between the
// sleepers; some coming down, and those by the rails thrown up in the wash
// of a car as it goes by.
import { birchLeafMesh } from "/lib/nature/birches.js";
import { hook, Rows } from "/lib/nature/build.js";
import { PLATFORM as P, landAt, lineAt, random, smooth, soilAt } from "/app/land.js";
import { ROOM } from "/app/platform.js";
import { floorAt } from "/app/walls.js";

/** How many lie under a birch, how far from the halt's middle a birch is given them (m); over the platform, at its fence's foot, and on the line; how many can be on the move at once. */
const UNDER = 1500, WITHIN = 75, OVER = 4200, DRIFT = 5200, LINE = 5200, LOOSE = 420;
const TAU = 2 * Math.PI;

/** `stands` are the birches ([x, y, z, height]). Gives `nodes`, for the year, and update(). */
export async function createFallen(scene, { stands, breeze }) {
    const rnd = random(1951), lying = new Rows(), gold = () => [0.30 + 0.45 * rnd() ** 1.5, rnd(), 0];
    // (On what is hard they lie all but flat, a tip or an edge curled up; in grass as they are caught.)
    const lay = (x, z, up = 0, flat = null) => {
        const hard = flat ?? 1 - soilAt(x, z), lean = 0.14 + 0.9 * (1 - hard);
        lying.add(rnd() * TAU, (rnd() - 0.5) * lean + (rnd() < 0.5 ? 0 : Math.PI), (rnd() - 0.5) * lean, 0.034 + 0.022 * rnd(), x, floorAt(x, z) + 0.006 + up + (1 - hard) * (0.03 + 0.10 * rnd()), z, ...gold(), 0.25 * rnd());
    };
    const inside = (x, z) => x > ROOM.x - 0.1 && x < ROOM.x + ROOM.deep + 0.2 && Math.abs(z - ROOM.z) < ROOM.long / 2 + 0.1, onTop = (x, z) => x > P.edge && x < P.edge + P.wide && z > P.z0 && z < P.z1;
    for (const [tx, , tz, h] of stands) {
        if (Math.hypot(tx, tz) > WITHIN) continue;
        for (let i = 0; i < UNDER; i++) {
            const r = 0.36 * h * Math.sqrt(-Math.log(1 - 0.96 * rnd())), a = rnd() * TAU, x = tx + r * Math.cos(a) + 0.5, z = tz + r * Math.sin(a);
            if (!inside(x, z) && !(onTop(x, z) && rnd() < 0.6)) lay(x, z);
        }
    }
    for (let i = 0; i < OVER; i++) {
        // Over the platform, in the lee of the room and at the canopy's drip the thicker.
        const x = P.edge + 0.1 + (P.wide - 0.3) * rnd() ** 0.8, z = P.z0 + 0.5 + (P.z1 - P.z0 - 1) * rnd();
        const keep = 0.25 + 0.75 * smooth(0.35, 0.75, 0.5 + 0.5 * Math.sin(z * 0.9 + 1.7 * Math.sin(x * 1.3 + z * 0.21)));
        if (inside(x, z) || rnd() > keep * (x < ROOM.x && x > ROOM.x - ROOM.canopy && Math.abs(z - ROOM.z) < ROOM.long / 2 ? 0.25 : 1)) continue;
        lay(x, z, 0, 1);
    }
    for (let i = 0; i < DRIFT; i++) {
        const z = P.z0 + 1 + (P.z1 - P.z0 - 2) * rnd(), deep = 0.5 + 0.5 * Math.sin(z * 0.55 + 2 * Math.sin(z * 0.19)), off = -Math.log(1 - 0.98 * rnd()) * (0.05 + 0.13 * deep);
        if (rnd() > 0.2 + 0.8 * deep || Math.abs(z + 9) < 1.4) continue;
        const by = Math.abs(z - ROOM.z) < ROOM.long / 2 + 0.1 ? null : P.edge + P.wide - 0.16 - off;
        if (by) lay(by, z, 0.02 * rnd() * deep * Math.exp(-off / 0.1), 0.8);
    }
    for (let i = 0; i < LINE; i++) { const z = (rnd() + rnd() - 1) * 70, u = (rnd() + rnd() - 1) * 2.6, x = lineAt(z) + u; lay(x, z, 0.035 + 0.035 * rnd(), 0.8); }

    const fine = birchLeafMesh(), plain = birchLeafMesh(false);
    const still = scene.createInstancedMesh({ name: 'fallen', mesh: fine, capacity: lying.count, instances: lying.data, doubleSided: true, castsShadow: false, lods: [{ mesh: fine, minDistance: 0, maxDistance: 7, castsShadow: false }, { mesh: plain, minDistance: 7, maxDistance: 58, fade: 0.3, castsShadow: false }] });
    await hook(still, 'leaf', { old: 0, strewn: 1, wet: 0 });
    still.yearly = ({ old, strewn }) => ({ old, strewn });
    const aloft = scene.createInstancedMesh({ name: 'leaves', mesh: plain, capacity: LOOSE, instances: new Float32Array(16 * LOOSE), doubleSided: true, castsShadow: false });
    aloft.cullMargin = 80;
    aloft.visible = false;
    await hook(aloft, 'leaf', { old: 0, strewn: 1, wet: 0 });

    const near = stands.filter(([x, , z]) => Math.hypot(x, z) < 60);
    let each = [], due = 0, wetted = -1;
    const free = (p, v) => { if (each.length < LOOSE) each.push({ p, v, yaw: rnd() * TAU, turn: (rnd() - 0.5) * 9, own: rnd() * 100, age: 0, down: 0, size: 0.036 + 0.02 * rnd(), tone: gold(), tilt: 0, roll: 0 }); };
    return {
        nodes: [still], aloft,
        /** Those on the move: { p, down (s since it came to rest) }. */
        get loose() { return each; },
        /** `car` at `speed`; the trees let go as readily as `falling`, 0 to 1. */
        update(dt, eye, { car, speed, falling, strewn, wet }) {
            if (dt <= 0) return;
            if (Math.abs(wet - wetted) > 0.02) { wetted = wet; for (const n of [still, aloft]) n.setShaderUniform('wet', 0.75 * wet); }
            due += dt * falling * (0.5 + 10 * smooth(0.5, 1.4, breeze.strength)) * (1 - 0.6 * wet);
            for (; due > 1; due--) {
                const [tx, ty, tz, h] = near[Math.floor(rnd() * near.length)], a = rnd() * TAU, r = 0.2 * h * Math.sqrt(rnd());
                free([tx + r * Math.cos(a), ty + h * (0.3 + 0.6 * rnd()), tz + r * Math.sin(a)], [0, 0, 0]);
            }
            // What a car drags after it.
            if (car.visible && speed > 3 && Math.abs(car.z - eye[2]) < 70) {
                let kick = dt * speed * 5 * strewn * (1 - 0.75 * wet);
                for (kick += rnd(); kick > 1; kick--) {
                    const z = car.z - car.way * (2 + 9 * rnd()), s = rnd() < 0.5 ? -1 : 1, x = lineAt(z) + s * (0.3 + 1.6 * rnd());
                    free([x, floorAt(x, z) + 0.05, z], [s * (0.2 + 1.1 * rnd()), (0.12 + 0.16 * rnd()) * speed, car.way * speed * (0.25 + 0.35 * rnd())]);
                }
            }
            const blow = 0.2 + 1.3 * breeze.strength, rows = new Rows();
            each = each.filter((l) => l.down < 14 && Math.hypot(l.p[0] - eye[0], l.p[2] - eye[2]) < 80);
            for (const l of each) {
                const { p, v } = l;
                if (l.down > 0) { l.down += dt; if (l.down > 12) l.size *= Math.exp(-3 * dt); } else {
                    l.age += dt;
                    const t = l.age * 5 + l.own, slip = Math.sin(t), take = 1 - Math.exp(-2.2 * dt), near_ = Math.min(1, Math.max(0.12, (p[1] - floorAt(p[0], p[2])) / 1.5));
                    v[0] += (breeze.way[0] * blow * near_ + 0.8 * slip * Math.cos(l.yaw) - v[0]) * take;
                    v[2] += (breeze.way[1] * blow * near_ + 0.8 * slip * Math.sin(l.yaw) - v[2]) * take;
                    v[1] += (-0.55 - 0.5 * Math.abs(Math.cos(t)) - v[1]) * take;
                    for (const j of [0, 1, 2]) p[j] += v[j] * dt;
                    l.yaw += l.turn * dt; l.roll = 1.1 * slip; l.tilt = 0.6 * Math.sin(t * 0.63 + 1);
                    const floor = Math.max(floorAt(p[0], p[2]), landAt(p[0], p[2]));
                    if (p[1] < floor + 0.012) { p[1] = floor + 0.012; l.down = 1e-3; l.roll *= 0.12; l.tilt *= 0.12; }
                }
                rows.add(l.yaw, l.tilt, l.roll, l.size, ...p, ...l.tone, 0.2);
            }
            aloft.visible = rows.count > 0;
            if (aloft.visible) aloft.setInstances(rows.data);
        },
    };
}
