// deer.js — a small herd of red deer, a stag and his hinds, in the meadow
// over the stream: they graze a step at a time, look up, drift on, come down
// now and then to drink, and run when one comes near (beast.js walks them).
import { Beast, bodyOf, frameOf } from "/lib/nature/beast.js";
import { hook } from "/lib/nature/build.js";
import { footing } from "/lib/nature/footing.js";
import { random, smooth, noise, middle, halfWidth, pastEdge, landAt, slopeAt, grassAt } from "/app/land.js";

const mix = (a, b, t) => a + (b - a) * t;

const FRAME = frameOf({
    spine: [
        ['pelvis', [0, 1, -0.5], -1], ['loin', [0, 1, -0.12], 0], ['chest', [0, 0.95, 0.28], 1],
        ['neck0', [0, 1, 0.41], 2], ['neck1', [0, 1.19, 0.57], 3], ['neck2', [0, 1.36, 0.69], 4], ['head', [0, 1.515, 0.79], 5],
        ['ear+', [0.042, 1.565, 0.775], 6], ['ear-', [-0.042, 1.565, 0.775], 6], ['tail', [0, 1.05, -0.75], 0],
    ],
    fore: [[0.1, 0.9, 0.34], [0.112, 0.665, 0.265], [0.1, 0.385, 0.315], [0.1, 0.1, 0.3], [0.1, 0.012, 0.345]],
    hind: [[0.1, 0.93, -0.55], [0.125, 0.69, -0.42], [0.105, 0.465, -0.7], [0.105, 0.1, -0.655], [0.105, 0.012, -0.61]],
    neck: { up: [0.16, 0.04, 0, -0.12], down: [1.02, 0.58, 0.3, -1.12] },
});

/** What it is made of, as bro.creature.flesh takes it. A stag is deeper in the chest and neck. */
function build(stag) {
    const g = stag ? 1.1 : 1, n = stag ? 1.38 : 1, parts = [];
    const add = (bone, a, b, ra, rb, flat = 1) => parts.push({ bone: FRAME.of[bone] ?? bone, a, b, ra, rb, flat });
    add('pelvis', [0, 0.975, -0.6], [0, 0.955, -0.42], 0.135, 0.18, 0.78);
    add('pelvis', [0, 0.955, -0.42], [0, 0.93, -0.2], 0.18, 0.205, 0.74);
    add('loin', [0, 0.93, -0.2], [0, 0.91, 0.06], 0.205, 0.225, 0.74);
    add('chest', [0, 0.9, 0.06], [0, 0.89, 0.27], 0.235 * g, 0.235 * g, 0.68);
    add('chest', [0, 0.89, 0.27], [0, 0.95, 0.42], 0.23 * g, 0.15 * g, 0.68);
    add('chest', [0, 1.06, 0.12], [0, 1.09, 0.27], 0.1, 0.09, 0.6);
    add('neck0', [0, 0.98, 0.39], [0, 1.16, 0.55], 0.155 * g, 0.108 * n, 0.68);
    add('neck1', [0, 1.16, 0.55], [0, 1.34, 0.68], 0.108 * n, 0.085 * n, 0.74);
    add('neck2', [0, 1.34, 0.68], [0, 1.48, 0.77], 0.085 * n, 0.068 * (stag ? 1.15 : 1), 0.8);
    add('head', [0, 1.525, 0.8], [0, 1.51, 0.87], 0.062, 0.056, 0.88);
    add('head', [0, 1.505, 0.87], [0, 1.44, 1.02], 0.052, 0.03, 0.8);
    add('head', [0, 1.44, 1.02], [0, 1.418, 1.065], 0.03, 0.026, 0.95);
    add('head', [0, 1.47, 0.84], [0, 1.43, 0.95], 0.045, 0.024, 0.75);
    add('tail', [0, 1.045, -0.75], [0, 0.9, -0.8], 0.026, 0.018);
    for (const { at: [a, b, c, d, e], bone, fore, side } of FRAME.legs) {
        if (fore) {
            add(bone, [a[0] * 0.95, a[1] + 0.06, a[2] + 0.02], b, 0.115, 0.062, 0.62);
            add(bone + 1, b, c, 0.056, 0.03, 0.85);
        } else {
            add(bone, [a[0] * 0.8, a[1], a[2]], b, 0.155, 0.082, 0.66);
            add(bone, [0.1 * side, 0.82, -0.62], [0.115 * side, 0.66, -0.55], 0.09, 0.05, 0.7);
            add(bone + 1, b, c, 0.074, 0.029, 0.72);
            add(bone + 1, [c[0], c[1] + 0.035, c[2] - 0.02], c, 0.02, 0.024);
        }
        add(bone + 2, c, d, 0.0265, 0.0195, 0.9);
        add(bone + 2, d, d, 0.0245, 0.0245);
        add(bone + 3, d, [e[0], e[1] + 0.03, e[2] - 0.02], 0.022, 0.024);
        add(bone + 3, [e[0], e[1] + 0.012, e[2] - 0.03], e, 0.023, 0.012, 1.15);
    }
    return parts;
}

// Its coat, red over the back, pale beneath and round the tail, grey down the legs.
const RED = [0.043, 0.0255, 0.0165], FLANK = [0.056, 0.0345, 0.0225], BELLY = [0.088, 0.072, 0.056], RUMP = [0.2, 0.16, 0.11], SHANK = [0.068, 0.05, 0.037];
const MANE = [0.036, 0.023, 0.016], NOSE = [0.009, 0.008, 0.0075], FACE = [0.05, 0.037, 0.028], HOOF = [0.014, 0.012, 0.011], HORN = [0.075, 0.053, 0.036], TIP = [0.3, 0.26, 0.2];
const over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
function coat([x, y, z], [, ny, nz], stag) {
    let c = over(RED, FLANK, smooth(0.5, -0.3, ny));
    c = over(c, BELLY, smooth(0.86, 0.72, y) * smooth(-0.1, -0.75, ny) * smooth(0.5, 0.35, z));
    c = over(c, SHANK, smooth(0.72, 0.5, y));
    c = over(c, over(c, [0.05, 0.027, 0.017], 0.6), smooth(0.35, 0.9, ny) * smooth(0.06, 0.0, Math.abs(x)) * smooth(0.6, 0.3, z));
    if (z < -0.5) c = over(c, RUMP, smooth(-0.35, -0.75, nz) * smooth(0.74, 0.84, y) * smooth(0.14, 0.1, Math.abs(x)));
    if (z > 0.35 && y > 0.85) {
        if (stag) c = over(c, MANE, smooth(0.4, 0.52, z) * smooth(1.5, 1.38, y) * (0.5 + 0.5 * smooth(0.5, -0.4, ny)));
        const face = smooth(0.8, 0.95, z) * smooth(1.3, 1.36, y);
        c = over(c, FACE, face);
        c = over(c, BELLY, smooth(0.0, -0.7, ny) * smooth(0.8, 0.88, z) * smooth(1.3, 1.36, y) * 0.8);
        c = over(c, NOSE, smooth(1.05, 1.075, z));
        // (Dark about the eye.)
        c = over(c, NOSE, smooth(0.034, 0.016, Math.hypot(Math.abs(x) - 0.05, y - 1.528, z - 0.872)));
    }
    return [...(y < 0.045 ? HOOF : c), y < 0.045 || z > 1.06 ? 0 : 1];
}

/** Its body, at levels of detail every deer of its kind shares. */
const body = (scene, stag) => bodyOf(scene, FRAME, build(stag), {
    // (A summer coat, short and close; his mane longer.)
    hair: { length: stag ? 0.022 : 0.016, shells: 14, density: 260, maxDist: 11 },
    coat: (at, n) => coat(at, n, stag),
    more: ({ vertex, sheet, ear, ball }) => {
        for (const side of [-1, 1]) {
            ear({ side, way: [side * 0.72, 0.64, -0.26], wide: [side * 0.3, 0.05, 0.95], long: 0.155, half: 0.036, cup: 0.028, inner: (u) => over(BELLY, SHANK, 0.45 * Math.abs(u)), outer: over(RED, SHANK, 0.6) });
            ball([side * 0.0475, 1.53, 0.872], [0.0075, 0.0095, 0.013], [0.004, 0.003, 0.003]);
            if (stag) antler(side, vertex, sheet);
        }
    },
});

/** An antler: a beam swept back, out and up, its tines to the front, and a crown. */
function antler(side, vertex, sheet) {
    const horn = (line, r0, r1) => {
        const rows = line.map((at, k) => {
            const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), w = d.map((v) => v / l);
            let e = Math.abs(w[0]) < 0.8 ? [0, -w[2], w[1]] : [w[2], 0, -w[0]];
            const m = Math.hypot(...e); e = e.map((v) => v / m);
            const f = [w[1] * e[2] - w[2] * e[1], w[2] * e[0] - w[0] * e[2], w[0] * e[1] - w[1] * e[0]], t = k / (line.length - 1), r = mix(r0, r1, t);
            return Array.from({ length: 8 }, (_, i) => {
                const q = i / 7 * 2 * Math.PI, o = e.map((v, j) => v * Math.cos(q) + f[j] * Math.sin(q));
                return vertex(at.map((v, j) => v + o[j] * r), o, over(HORN, TIP, smooth(0.6, 1, t) * (r1 < 0.005 ? 1 : 0)), 0, FRAME.of.head);
            });
        });
        sheet(rows, false);
    };
    const curve = (pts) => Array.from({ length: 13 }, (_, k) => {
        const t = k / 12 * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(t)), f = t - i, q = (j, c) => pts[Math.max(0, Math.min(pts.length - 1, j))][c];
        return [0, 1, 2].map((c) => 0.5 * (2 * q(i, c) + (q(i + 1, c) - q(i - 1, c)) * f + (2 * q(i - 1, c) - 5 * q(i, c) + 4 * q(i + 1, c) - q(i + 2, c)) * f * f + (3 * q(i, c) - q(i - 1, c) - 3 * q(i + 1, c) + q(i + 2, c)) * f ** 3) * (c ? 1 : side));
    });
    horn(curve([[0.03, 1.56, 0.83], [0.07, 1.68, 0.77], [0.2, 1.87, 0.66], [0.31, 2.08, 0.63], [0.32, 2.27, 0.71]]), 0.0185, 0.011);
    horn(curve([[0.04, 1.6, 0.82], [0.07, 1.62, 0.95], [0.1, 1.72, 1.05]]), 0.012, 0.003);
    horn(curve([[0.09, 1.71, 0.75], [0.13, 1.74, 0.87], [0.17, 1.83, 0.95]]), 0.011, 0.003);
    horn(curve([[0.24, 1.94, 0.64], [0.29, 1.97, 0.77], [0.33, 2.06, 0.84]]), 0.011, 0.003);
    horn(curve([[0.32, 2.24, 0.69], [0.28, 2.36, 0.73], [0.23, 2.45, 0.75]]), 0.011, 0.003);
    horn(curve([[0.32, 2.25, 0.7], [0.36, 2.35, 0.74], [0.39, 2.46, 0.74]]), 0.01, 0.003);
    horn(curve([[0.32, 2.24, 0.7], [0.32, 2.32, 0.8], [0.31, 2.42, 0.86]]), 0.01, 0.003);
}

const HERD = 6, SHY = 24, RUN = 5.2;
/** s between one time they come down to the stream to drink and the next. */
const DRINKS = [150, 320];

/** The herd; `stands` are the trees it goes round (x, y, z, height). */
export async function createDeer(scene, stands) {
    const rnd = random(1812), kinds = [body(scene, true), body(scene, false)], each = [], land = footing(landAt);
    // (The trees by cells of 8 m, so a place is asked of only those by it.)
    const CELL = 8, trees = new Map(), keyOf = (i, j) => i * 100003 + j;
    for (const s of stands) { const k = keyOf(Math.floor(s[0] / CELL), Math.floor(s[2] / CELL)); if (trees.has(k)) trees.get(k).push(s); else trees.set(k, [s]); }
    /** Whether no tree stands within r (8 at the most) m of it. */
    const clear = (x, z, r) => {
        for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++)
            for (const s of trees.get(keyOf(i, j)) ?? []) if (Math.abs(s[0] - x) <= r && Math.abs(s[2] - z) <= r) return false;
        return true;
    };
    const fit = (x, z) => { const e = pastEdge(x, z); return e > 5 && e < 60 && landAt(x, z) < 26 && slopeAt(x, z, 0.8) < 0.42; };
    /** Good grazing from `least` to `most` m off the eye, on from where they are. */
    const pasture = (eye, least, most, from) => {
        let best = null, good = -1e9;
        for (let i = 0; i < 160; i++) {
            const a = rnd() * 6.283, r = mix(least, most, rnd()), x = eye[0] + r * Math.sin(a), z = eye[2] + r * Math.cos(a);
            if (!clear(x, z, 5) || !fit(x, z)) continue;
            const worth = 2 * grassAt(x, z) + noise(x / 20, 4, z / 20) - 0.12 * Math.abs(pastEdge(x, z) - 14) - (from ? 0.03 * Math.hypot(x - from[0], z - from[1]) : 0);
            if (worth > good) { good = worth; best = [x, z]; }
        }
        return best;
    };
    // (To begin with, in sight from the bank.)
    let home = pasture([13, 0, -27], 0, 12) ?? [20, -40], near = [], count = 0, fled = 0, stay = 60, thirst = 45;
    /** Where the bank by them lets them down to the stream, well off the eye: the foot of the way down, and which side of the stream it is. */
    const ford = (eye) => {
        const side = Math.sign(home[0] - middle(home[1]));
        let best = null, good = 1e9;
        for (let i = 0; i < 120; i++) {
            const z = home[1] + 60 * (rnd() - 0.5), x = (e) => middle(z) + side * (halfWidth(z) + e);
            if (Math.hypot(x(1) - eye[0], z - eye[2]) < 1.3 * SHY) continue;
            let steep = 0;
            for (let e = 0; e < 8; e += 0.5) steep = Math.max(steep, Math.abs(landAt(x(e + 0.5), z) - landAt(x(e), z)));
            if (steep > 0.24 || ![2, 4, 6].every((e) => clear(x(e), z, 3))) continue;
            const worth = Math.abs(z - home[1]) + 60 * steep;
            if (worth < good) { good = worth; best = { z, side }; }
        }
        return best;
    };
    /** A place for one of them, within r m of home, off the trees and the others. */
    const spot = (r) => {
        for (let i = 0; i < 40; i++) {
            const a = rnd() * 6.283, q = r * Math.sqrt(rnd()), x = home[0] + q * Math.cos(a), z = home[1] + q * Math.sin(a);
            if (fit(x, z) && clear(x, z, 3.2) && each.every((d) => Math.hypot((d.to?.[0] ?? d.x) - x, (d.to?.[1] ?? d.z) - z) > 2)) return [x, z];
        }
        return home;
    };
    for (let i = 0; i < HERD; i++) {
        const kind = kinds[i ? 1 : 0], tone = 0.86 + 0.28 * rnd();
        const one = new Beast(scene, { name: `deer ${i}`, ...kind }, FRAME, land, ...spot(9), { yaw: rnd() * 6.283 });
        await hook(one.node, 'deer', { tone, own: i * 7.3 });
        each.push(Object.assign(one, { stag: i === 0, left: 2 + 9 * rnd() }));
    }
    const herd = {
        each,
        get home() { return home; },
        get fleeing() { return fled > 0; },
        /** Called with the one that barks as they take fright. */
        onFright: null,
        /** Called with one as it lets its head down to drink. */
        onDrink: null,
        /** Let one lift its head and call for s seconds. */
        call(d, s) { if (!d.run) Object.assign(d, { calling: s, down: 0, look: 0, to: null, left: s + 1.5 }); },
        update(dt, eye, { dark }) {
            if (dt <= 0) return;
            const off = each.map((d) => Math.hypot(d.x - eye[0], d.z - eye[2])), least = Math.min(...off);
            if (least > 150) {
                // Others, farther on.
                home = pasture(eye, 80, 125) ?? home;
                for (const d of each) d.put(...spot(9));
                count = 0;
            }
            fled -= dt;
            if (least < SHY * (1 - 0.3 * dark) && fled <= 0) {
                home = pasture(eye, 52, 80, [each[0].x, each[0].z]) ?? home;
                for (const d of each) { d.to = spot(8); d.run = true; d.left = 0.5 * rnd(); d.down = 0; d.way = d.back = null; }
                fled = 9;
                herd.onFright?.(each[off.indexOf(least)]);
            }
            if ((thirst -= dt) < 0 && fled <= 0) {
                // They come down to drink, two or three of them at a time, the rest close behind.
                const at = ford(eye);
                thirst = at ? DRINKS[0] + (DRINKS[1] - DRINKS[0]) * rnd() : 20;
                if (at) {
                    const by = (e, z) => [middle(z) + at.side * (halfWidth(z) + e), z], first = each.map((_, i) => i).sort(() => rnd() - 0.5).slice(0, 2 + Math.round(rnd()));
                    home = by(9, at.z);
                    stay = 75;
                    for (const [k, i] of first.entries()) {
                        const z = at.z + (k - (first.length - 1) / 2) * 2.6;
                        Object.assign(each[i], { way: [by(3.5, z), by(0.25 + 0.2 * rnd(), z)], to: by(7, z), back: by(7, z), run: false, down: 0, look: 0, left: 60 });
                    }
                }
            }
            if ((stay -= dt) < 0) { home = pasture([home[0], 0, home[1]], 8, 22) ?? home; stay = 50 + 60 * rnd(); }
            // (The trees about them, looked up now and then.)
            if (count++ % 30 === 0) {
                let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
                for (const { x, z } of each) { x0 = Math.min(x0, x - 9); x1 = Math.max(x1, x + 9); z0 = Math.min(z0, z - 9); z1 = Math.max(z1, z + 9); }
                near = stands.filter(([x, , z]) => x > x0 && x < x1 && z > z0 && z < z1);
            }
            for (const [i, d] of each.entries()) {
                d.left -= dt;
                const alert = off[i] < 2 * SHY;
                if (d.left < 0 && !d.run && d.back && !d.way && !d.face) {
                    // It has drunk its fill: back up the bank.
                    Object.assign(d, { to: d.back, back: null, down: 0, left: 30 });
                }
                else if (d.left < 0 && !d.run) {
                    // Graze on a step or two, look up, or come along with the rest.
                    d.way = null;
                    const strayed = Math.hypot(d.x - home[0], d.z - home[1]) > 11, roll = rnd();
                    if (strayed) { d.to = spot(8); d.down = 0.1; d.left = 30; }
                    else if (roll < (alert ? 0.6 : 0.3)) { d.down = 0; d.to = null; d.left = 4 + 7 * rnd(); d.look = (rnd() - 0.5) * 2; }
                    else { const a = d.yaw + (rnd() - 0.5) * 1.6, r = 0.4 + 1.1 * rnd(), x = d.x + r * Math.sin(a), z = d.z + r * Math.cos(a); d.to = fit(x, z) ? [x, z] : null; d.down = 1; d.left = 5 + 9 * rnd(); }
                }
                if (alert && d.down < 0.5) {
                    // It looks at what comes.
                    const a = Math.atan2(eye[0] - d.x, eye[2] - d.z) - d.yaw;
                    d.look = Math.max(-1.3, Math.min(1.3, Math.atan2(Math.sin(a), Math.cos(a))));
                }
                d.going = 0; d.turn = 0;
                if (d.to) d.face = null;
                if (d.face) {
                    // Come to the water, it turns to it, and lets its head down.
                    const a = d.face - d.yaw, bend = Math.atan2(Math.sin(a), Math.cos(a));
                    d.turn = Math.max(-0.8, Math.min(0.8, 2.5 * bend));
                    if (Math.abs(bend) < 0.12) { d.face = null; d.down = 1; d.left = 12 + 9 * rnd(); herd.onDrink?.(d); }
                }
                if (d.to && !(d.run && d.left > 0)) {
                    let wx = d.to[0] - d.x, wz = d.to[1] - d.z;
                    const far = Math.hypot(wx, wz);
                    if (d.way && far < (d.way.length ? 1 : 0.25)) {
                        // Down the bank by way of each place, and at the last its lips are in the water.
                        d.to = d.way.shift() ?? null;
                        if (!d.to) { d.way = null; d.face = d.x < middle(d.z) ? Math.PI / 2 : -Math.PI / 2; d.left = 20; }
                    }
                    else if (far < (d.run ? 1.5 : 0.25)) { d.to = null; d.run = false; d.left = 1 + 5 * rnd(); }
                    else {
                        wx /= far; wz /= far;
                        const keep = (x, z, r, hard) => { const ox = d.x - x, oz = d.z - z, o = Math.hypot(ox, oz); if (o < r && o > 1e-3) { const k = hard * (1 - o / r) / o; wx += ox * k; wz += oz * k; } };
                        for (const s of near) keep(s[0], s[2], 3.4, 2.4);
                        for (const other of each) if (other !== d) keep(other.x, other.z, 2.4, 1.6);
                        const a = Math.atan2(wx, wz) - d.yaw, bend = Math.atan2(Math.sin(a), Math.cos(a)), most = d.run ? 2.2 : 0.8;
                        d.turn = Math.max(-most, Math.min(most, 2.5 * bend));
                        const pace = d.run ? RUN * (0.85 + 0.05 * i) * smooth(0, 7, far + 1.5) + 0.8 : d.down > 0.5 ? 0.35 : 0.95;
                        // (Slowing as it comes to the place, so as not to go round and round it.)
                        d.going = pace * smooth(2, 0.6, Math.abs(bend)) * (d.run ? 1 : 0.25 + 0.75 * smooth(0, 1.5, far));
                        if (d.run) d.look = 0;
                    }
                }
                // (At a run it cannot always turn in time: it goes by a trunk, never through it.)
                for (const s of near) {
                    const ox = d.x - s[0], oz = d.z - s[2], o = Math.hypot(ox, oz);
                    if (o < 0.95 && o > 1e-3) d.shift(ox / o * (0.95 - o), oz / o * (0.95 - o));
                }
                d.step(dt);
            }
            land.tidy();
        },
    };
    return herd;
}
