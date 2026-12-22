// cattle.js — a few black and white cows in the field behind the platform, out
// from spring to autumn: they graze a step at a time, stand and chew, and look
// up as a car goes by; two of them lie. (lib/nature/cow.js is their body,
// beast.js walks them.)
import { Beast, bodyOf } from "/lib/nature/beast.js";
import { COW, COW_DOWN, cowOpts, cowParts } from "/lib/nature/cow.js";
import { hook } from "/lib/nature/build.js";
import { footing } from "/lib/nature/footing.js";
import { landAt, random, smooth } from "/app/land.js";

const body = (scene, lies) => bodyOf(scene, COW, cowParts(lies), cowOpts(lies));

const HERD = 8, LYING = 2, ROAMS = 13;
/** The middle of where they are, and the field they keep to: [x0, z0, x1, z1]. */
const HOME = [38, 9], FIELD = [19, -38, 100, 52];

/** The cattle; `trees` are what they go round ([x, y, z, height]). */
export async function createCattle(scene, trees) {
    const rnd = random(6120), bodies = [body(scene, false), body(scene, true)], each = [], land = footing(landAt);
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
        const lies = i < LYING, kind = bodies[lies ? 1 : 0], size = 0.96 + 0.07 * rnd(), black = 0.44 + 0.16 * rnd();
        const one = new Beast(scene, { name: `cow ${i}`, ...kind }, COW, land, ...spot(ROAMS), { yaw: rnd() * 6.283, height: lies ? -COW_DOWN : 0 });
        await hook(one.node, 'cow', { own: 3.1 + i * 7.7, black, rain: 0 });
        Object.assign(one, { lies, size, chews: 1.4 + 0.3 * rnd(), left: 2 + 9 * rnd() });
        if (lies) one.down = 0;
        one.step(1e-3);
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
                            // Right before another she stands, and only turns, until it is not ahead of her.
                            const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
                            if (each.some((o) => o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 2.4 && (o.x - c.x) * fx + (o.z - c.z) * fz > 0)) c.going = 0;
                        }
                    }
                }
                // (Far off and standing, the rig poses her every fourth step.)
                c.step(dt);
            }
            land.tidy();
            if (Math.abs((this.wet ?? -1) - rain) > 0.02) { this.wet = rain; for (const c of each) c.node.setShaderUniform('rain', rain); }
        },
    };
}
