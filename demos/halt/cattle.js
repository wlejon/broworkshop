// cattle.js — a few black and white cows in the field behind the platform, out
// from spring to autumn: they graze a step at a time, stand and chew, and look
// up as a car goes by; two of them lie. (beast.js walks them.)
import { Beast, frameOf, skinned } from "/lib/nature/beast.js";
import { hook } from "/lib/nature/build.js";
import { landAt, noise, random, smooth } from "/app/land.js";

const mix = (a, b, t) => a + (b - a) * t;

const FRAME = frameOf({
    spine: [
        ['pelvis', [0, 1.20, -0.62], -1], ['loin', [0, 1.20, -0.12], 0], ['chest', [0, 1.10, 0.42], 1],
        ['neck0', [0, 1.14, 0.66], 2], ['neck1', [0, 1.23, 0.90], 3], ['neck2', [0, 1.33, 1.11], 4], ['head', [0, 1.43, 1.29], 5],
        ['ear+', [0.095, 1.455, 1.275], 6], ['ear-', [-0.095, 1.455, 1.275], 6], ['tail', [0, 1.33, -0.96], 0],
    ],
    fore: [[0.17, 1.02, 0.44], [0.185, 0.76, 0.37], [0.165, 0.43, 0.43], [0.165, 0.115, 0.42], [0.165, 0.014, 0.475]],
    hind: [[0.17, 1.08, -0.66], [0.21, 0.78, -0.50], [0.17, 0.52, -0.84], [0.17, 0.125, -0.80], [0.17, 0.014, -0.74]],
    neck: { up: [0.02, 0.04, 0.02, -0.05], down: [0.78, 0.42, 0.26, -0.62] },
    stride: 1.05,
});
/** The same, with its legs under it: how far down its body is, let into the grass. */
const DOWN = 0.60;

function build(lies) {
    const parts = [], add = (bone, a, b, ra, rb, flat = 1) => parts.push({ bone: FRAME.of[bone] ?? bone, a, b, ra, rb, flat });
    // Square behind, its hips and its backbone showing, deep in the barrel.
    add('pelvis', [0, 1.13, -0.86], [0, 1.11, -0.58], 0.20, 0.265, 0.98);
    add('pelvis', [0, 1.30, -0.90], [0, 1.335, -0.52], 0.065, 0.070, 1.2);
    for (const s of [-1, 1]) { add('pelvis', [0.19 * s, 1.275, -0.50], [0.17 * s, 1.21, -0.66], 0.062, 0.080); add('pelvis', [0.10 * s, 1.25, -0.92], [0.12 * s, 1.16, -0.86], 0.055, 0.09); }
    add('pelvis', [0, 1.08, -0.58], [0, 1.015, -0.22], 0.275, 0.345, 0.94);
    add('loin', [0, 1.015, -0.22], [0, 0.985, 0.16], 0.345, 0.365, 0.94);
    add('chest', [0, 0.985, 0.16], [0, 0.99, 0.46], 0.365, 0.305, 0.80);
    add('chest', [0, 0.97, 0.46], [0, 0.97, 0.66], 0.285, 0.19, 0.74);
    add('loin', [0, 1.335, -0.50], [0, 1.325, 0.12], 0.045, 0.045, 1.4);
    add('chest', [0, 1.325, 0.12], [0, 1.33, 0.44], 0.050, 0.065, 1.2);
    add('neck0', [0, 1.12, 0.58], [0, 1.20, 0.88], 0.205, 0.160, 0.60);
    add('neck0', [0, 0.92, 0.66], [0, 1.02, 0.90], 0.10, 0.07, 0.35);
    add('neck1', [0, 1.20, 0.88], [0, 1.31, 1.10], 0.160, 0.130, 0.62);
    add('neck2', [0, 1.31, 1.10], [0, 1.39, 1.26], 0.130, 0.105, 0.72);
    add('head', [0, 1.435, 1.29], [0, 1.385, 1.45], 0.105, 0.090, 0.90);
    add('head', [0, 1.385, 1.45], [0, 1.265, 1.70], 0.085, 0.062, 0.86);
    add('head', [0, 1.265, 1.70], [0, 1.235, 1.765], 0.066, 0.060, 1.12);
    add('head', [0, 1.315, 1.36], [0, 1.225, 1.66], 0.070, 0.044, 0.78);
    add('head', [0, 1.505, 1.265], [0, 1.50, 1.30], 0.050, 0.045, 1.3);
    add('tail', [0, 1.33, -0.95], [0, 1.20, -1.045], 0.035, 0.024);
    add('tail', [0, 1.20, -1.045], [0, 0.72, -1.055], 0.022, 0.015);
    add('tail', [0, 0.72, -1.055], [0, 0.50, -1.05], 0.030, 0.016);
    // Her bag.
    if (!lies) { add('pelvis', [0, 0.80, -0.50], [0, 0.76, -0.38], 0.155, 0.13, 1.05); for (const [x, z] of [[0.07, -0.50], [-0.07, -0.50], [0.07, -0.38], [-0.07, -0.38]]) add('pelvis', [x, 0.64, z], [x, 0.585, z], 0.016, 0.011); }
    for (const { at: [a, b, c, d, e], bone, fore, side } of FRAME.legs) {
        if (lies) {
            // Folded under: the fore shanks back beside the brisket, a hind one out along the flank.
            if (fore) { add('chest', [0.20 * side, 0.92, 0.46], [0.25 * side, 0.70, 0.56], 0.13, 0.075); add('chest', [0.25 * side, 0.68, 0.58], [0.23 * side, 0.665, 0.28], 0.060, 0.040); } else { add('pelvis', [0.22 * side, 1.02, -0.66], [0.40 * side, 0.80, -0.36], 0.19, 0.11); add('pelvis', [0.40 * side, 0.78, -0.36], [0.42 * side, 0.675, -0.72], 0.085, 0.048); add('pelvis', [0.42 * side, 0.665, -0.72], [0.42 * side, 0.655, -0.38], 0.042, 0.038); }
            continue;
        }
        if (fore) {
            add(bone, [a[0] * 0.95, a[1] + 0.10, a[2] + 0.04], b, 0.165, 0.095, 0.62);
            add(bone + 1, b, c, 0.086, 0.050, 0.88);
            add(bone + 1, c, c, 0.056, 0.056);
        } else {
            add(bone, [a[0] * 0.9, a[1], a[2]], b, 0.225, 0.125, 0.62);
            add(bone, [0.16 * side, 0.95, -0.80], [0.18 * side, 0.72, -0.72], 0.12, 0.075, 0.7);
            add(bone + 1, b, c, 0.110, 0.050, 0.70);
            add(bone + 1, [c[0], c[1] + 0.05, c[2] - 0.035], c, 0.032, 0.042);
        }
        add(bone + 2, c, d, 0.043, 0.034, 0.9);
        add(bone + 2, d, d, 0.043, 0.043);
        add(bone + 3, d, [e[0], e[1] + 0.045, e[2] - 0.03], 0.038, 0.044);
        add(bone + 3, [e[0], e[1] + 0.022, e[2] - 0.045], [e[0], e[1] + 0.010, e[2]], 0.046, 0.030, 1.15);
    }
    return parts;
}

// Of a place on her (cow.bk): how far it is black whatever the patches are (1) or white (0; 0.5: as they are), and how pink.
function coat([x, y, z], [, ny], lies) {
    let black = 0.5, pink = 0;
    if (z > 1.10) black = Math.abs(x) < 0.030 + 0.02 * smooth(1.45, 1.30, z) && ny > 0.2 && z < 1.66 ? 0.1 : 1;
    if (!lies) { black = Math.min(black, mix(0.5, 0, smooth(0.50, 0.40, y))); if (Math.hypot(x / 1.05, y - 0.77, (z + 0.44) * 0.8) < 0.20 && y < 0.82) { pink = 1; black = 0; } }
    if (z < -1.0 && y < 0.74) black = 0.05;
    const hoof = !lies && y < 0.055, nose = z > 1.735;
    return [hoof || nose ? 0.95 : black, nose ? 0.35 : pink, 0, hoof || nose ? 0 : 1];
}

const body = (lies) => skinned(FRAME, build(lies), {
    cell: 0.021, melt: 0.017, share: 0.04,
    coat: (at, n) => coat(at, n, lies),
    more: ({ ear, ball }) => {
        for (const side of [-1, 1]) {
            ear({ side, way: [side * 0.95, 0.02, -0.16], wide: [side * 0.12, 0.35, 0.92], long: 0.185, half: 0.052, cup: 0.030, inner: (u) => [0.6 + 0.4 * Math.abs(u), 0.7 * (1 - Math.abs(u)), 0], outer: [1, 0, 0] });
            ball([side * 0.0815, 1.415, 1.42], [0.012, 0.017, 0.021], [0.97, 0, 0]);
        }
    },
});

const HERD = 8, LYING = 2, ROAMS = 13;
/** The middle of where they are, and the field they keep to: [x0, z0, x1, z1]. */
const HOME = [38, 9], FIELD = [19, -38, 100, 52];

/** The cattle; `trees` are what they go round ([x, y, z, height]). */
export async function createCattle(scene, trees) {
    const rnd = random(6120), bodies = [body(false), body(true)], each = [], ground = (x, z) => landAt(x, z);
    const near = trees.filter(([x, , z]) => x > FIELD[0] - 5 && x < FIELD[2] + 5 && z > FIELD[1] - 5 && z < FIELD[3] + 5);
    const fit = (x, z) => x > FIELD[0] && x < FIELD[2] && z > FIELD[1] && z < FIELD[3] && near.every((t) => Math.hypot(t[0] - x, t[2] - z) > 2.6);
    let home = [...HOME], stay = 90, out = true;
    const spot = (r) => {
        for (let i = 0; i < 60; i++) {
            const a = rnd() * 6.283, q = r * Math.sqrt(rnd()), x = home[0] + q * Math.cos(a), z = home[1] + q * Math.sin(a);
            if (fit(x, z) && each.every((c) => Math.hypot((c.to?.[0] ?? c.x) - x, (c.to?.[1] ?? c.z) - z) > 3.6)) return [x, z];
        }
        return [...home];
    };
    for (let i = 0; i < HERD; i++) {
        const lies = i < LYING, { mesh, skin } = bodies[lies ? 1 : 0], size = 0.96 + 0.07 * rnd();
        const node = scene.createSkinnedMesh({ name: `cow ${i}`, mesh, skin, castsShadow: true });
        node.castsShadow = true;
        await hook(node, 'cow', { own: 3.1 + i * 7.7, black: 0.44 + 0.16 * rnd(), rain: 0 });
        const one = new Beast(node, FRAME, ground, rnd, ...spot(ROAMS));
        Object.assign(one, { lies, size, chews: 1.4 + 0.3 * rnd() });
        if (lies) Object.assign(one, { down: 0, head: 0.18, landAt: (x, z) => landAt(x, z) - DOWN });
        one.put(one.x, one.z);
        one.step(1e-3); one.set();
        each.push(one);
    }
    return {
        each,
        nodes: each.map((c) => c.node),
        get home() { return home; },
        /** `car` is the railcar; `year` whether they are out at all. */
        update(dt, eye, { car, speed, year, rain }) {
            const now = year.cold < 0.3 && year.leaf > 0.3;
            if (now !== out) { out = now; for (const c of each) c.node.visible = out; }
            if (!out || dt <= 0) return;
            const far = Math.hypot(home[0] - eye[0], home[1] - eye[2]);
            if ((stay -= dt) < 0) { const a = rnd() * 6.283, x = home[0] + 14 * Math.cos(a), z = home[1] + 14 * Math.sin(a); if (x > FIELD[0] + 9 && x < FIELD[2] - 9 && z > FIELD[1] + 9 && z < FIELD[3] - 9) home = [x, z]; stay = 80 + 80 * rnd(); }
            const passing = car.visible && speed > 2 && Math.abs(car.z - home[1]) < 70;
            for (const c of each) {
                c.left -= dt;
                if (passing && !c.watched && rnd() < dt * 0.5) { c.watched = true; if (!c.lies) c.down = 0; c.to = null; c.left = 5 + 6 * rnd(); }
                if (!passing) c.watched = false;
                const seen = c.watched ? [0, car.z] : Math.hypot(eye[0] - c.x, eye[2] - c.z) < 16 ? [eye[0], eye[2]] : null;
                if (seen && (c.lies || c.down < 0.5)) { const a = Math.atan2(seen[0] - c.x, seen[1] - c.z) - c.yaw; c.look = Math.max(-1.2, Math.min(1.2, Math.atan2(Math.sin(a), Math.cos(a)))); } else if (c.lies && c.left < 0) { c.look = 1.4 * (rnd() - 0.5); c.left = 6 + 14 * rnd(); }
                c.going = 0; c.turn = 0;
                if (!c.lies) {
                    if (c.left < 0) {
                        // On a step or two with her head down, or up to chew, or along after the rest.
                        if (Math.hypot(c.x - home[0], c.z - home[1]) > ROAMS + 3) { c.to = spot(ROAMS - 3); c.down = 0.15; c.left = 40; } else if (rnd() < 0.22) { c.to = null; c.down = 0; c.look = 0.9 * (rnd() - 0.5); c.left = 8 + 14 * rnd(); } else { const a = c.yaw + (rnd() - 0.5) * 1.3, r = 0.5 + 1.2 * rnd(), x = c.x + r * Math.sin(a), z = c.z + r * Math.cos(a); c.to = fit(x, z) ? [x, z] : spot(ROAMS - 3); c.down = 1; c.left = 6 + 10 * rnd(); }
                    }
                    if (c.to) {
                        let wx = c.to[0] - c.x, wz = c.to[1] - c.z;
                        const off = Math.hypot(wx, wz);
                        if (off < 0.3) c.to = null;
                        else {
                            wx /= off; wz /= off;
                            const keep = (x, z, r, hard) => { const ox = c.x - x, oz = c.z - z, o = Math.hypot(ox, oz); if (o < r && o > 1e-3) { const k = hard * (1 - o / r) / o; wx += ox * k; wz += oz * k; } };
                            for (const t of near) keep(t[0], t[2], 4, 2.4);
                            for (const other of each) if (other !== c) keep(other.x, other.z, 3.6, 1.8);
                            const a = Math.atan2(wx, wz) - c.yaw, bend = Math.atan2(Math.sin(a), Math.cos(a));
                            c.turn = Math.max(-0.5, Math.min(0.5, 1.6 * bend));
                            c.going = (c.down > 0.5 ? 0.28 : 0.75) * smooth(1.6, 0.5, Math.abs(bend));
                        }
                    }
                }
                // (Far off and standing, she need not be bent afresh each frame.)
                c.step(dt);
                if (far < 90 || c.speed > 0.02 || (c.skip = (c.skip ?? 0) + 1) % 4 === 0) c.set();
            }
            if (Math.abs((this.wet ?? -1) - rain) > 0.02) { this.wet = rain; for (const c of each) c.node.setShaderUniform('rain', rain); }
        },
    };
}
