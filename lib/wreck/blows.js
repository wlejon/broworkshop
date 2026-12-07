// lib/wreck/blows.js — the wreck's balls heard striking, and read for how they roll (solver.js's
// balls: their poses and velocities read back, `raw`, 12 floats a ball: pose, state (-1 gone or
// not yet placed), velocity).
//
//   const blows = createBlows(NBALL, city.groundGrid, city.masses);
//   blows.thrown(id, position, velocity, mass, radius, t)   a ball thrown at the wreck's time t:
//                                                  its first blow foreseen (the buildings still
//                                                  whole and the ground along its falling way)
//   blows.due(drawT, heard)                        that blow pushed as IMPACT once the frame's time
//                                                  reaches it (as the ball drawn reaches the face:
//                                                  the breaks are read back frames after they are made)
//   blows.strikes(raw, t, drawT, heard, n)         the last n of `heard` (sounds) read: the breaks
//                                                  near a foreseen blow held till it; with none
//                                                  foreseen (a building already broken), a ball's
//                                                  first break pushed onto it as IMPACT
//   blows.read(raw, t, drawT, heard)               its velocity read: a blow that broke nothing
//                                                  (a ball come down on the ground) pushed as IMPACT
// (t: the poses' snapshot time read back; drawT: the frame's.)
//   blows.motion(raw, id)                          [vx, vy, vz, on the ground 1/0, mass, radius] or null
//
// A sound is [x, y, z, radius, kind, how hard, how many] (sound.bk's); IMPACT's how hard is the
// energy of the blow, J.

import { rayMasses, MASS_FLOATS } from "../city/buildings.js";

export const IMPACT = 30;
const AIM_DT = 0.05;        // s: the chords a throw's way is followed along
const AIM_T = 4;            // s of it followed
const AIM_CELL = 64;        // m: the squares the masses are found by along it
const HOLD_NEAR = 20;       // m from where a ball's blow is to come its breaks are held till it
const IMPACT_DV = 6;        // m/s lost between reads: a blow
const IMPACT_GAP = 0.35;    // s: a ball tunnelling on through a tower heard again only past this
const IMPACT_NEAR = 15;     // m ahead of a ball its breaks may be (its look-ahead reaches ahead)
const PATH_BACK = 0.3;      // s of its way behind it a break read back may lie
const PATH_AHEAD = 15;      // m of its way ahead
const PATH_SIDE = 4;        // m off its way, and its diameter
const IMPACT_SHARE = 0.3;   // of what it carries, a strike's blow let go at once
const GROUNDED = 0.6;       // m: its bottom this near the ground, it rolls on it

export function createBlows(NBALL, ground, masses) {
    const { ox, oz, cell, n: HN, h: H } = ground;
    // (Its first blow, foreseen as it is thrown (aim): when, where, how hard; null once heard.)
    const due = new Array(NBALL).fill(null);
    const mass = new Float32Array(NBALL), rad = new Float32Array(NBALL), vel = new Float32Array(NBALL * 3);
    const hit = new Float64Array(NBALL).fill(-1e9), seen = new Uint8Array(NBALL);
    // (Where and when each was thrown: till its first pose is read back, a frame or two, where
    // it is is reckoned from there. A light shot holes a wall that soon: heard 0.1 s late.)
    const from = new Float32Array(NBALL * 3), v0 = new Float32Array(NBALL * 3), at = new Float64Array(NBALL);
    const groundAt = (x, z) => {
        const u = Math.min(Math.max((x - ox) / cell, 0), HN - 1.001), w = Math.min(Math.max((z - oz) / cell, 0), HN - 1.001);
        const iu = Math.floor(u), iv = Math.floor(w), fu = u - iu, fv = w - iv, at = (a, b) => H[b * HN + a];
        return (at(iu, iv) * (1 - fu) + at(iu + 1, iv) * fu) * (1 - fv) + (at(iu, iv + 1) * (1 - fu) + at(iu + 1, iv + 1) * fu) * fv;
    };
    // Where a ball thrown from p at v, radius r, first meets a building still whole or the
    // ground, falling as it flies (AIM_DT s chords, AIM_T s at most): [s after the throw, x, y,
    // z, speed then, ground 1/0, vertical speed] or null.
    // (The masses by AIM_CELL m square of the ground, each in every cell its footprint's circle
    // reaches: made as the wreck is, not at the first throw (some 80 ms).)
    let cells = null;
    function cellsOf() {
        if (cells) return cells;
        cells = new Map();
        const D = masses.data;
        for (let i = 0; i < masses.count; i++) {
            const k = i * MASS_FLOATS, e = Math.hypot(D[k + 4], D[k + 6]);
            for (let a = Math.floor((D[k] - e) / AIM_CELL); a <= Math.floor((D[k] + e) / AIM_CELL); a++) {
                for (let b = Math.floor((D[k + 2] - e) / AIM_CELL); b <= Math.floor((D[k + 2] + e) / AIM_CELL); b++) {
                    const key = a * 65536 + b, l = cells.get(key);
                    if (l) l.push(i); else cells.set(key, [i]);
                }
            }
        }
        return cells;
    }
    function aim(p, v, r) {
        if (!masses) return null;
        const C = cellsOf(), D = masses.data, near = [], tried = new Map();
        // (Not the one it is thrown from inside: an eye in a building opened about it.)
        const inside = (i) => {
            const k = i * MASS_FLOATS, c = Math.cos(D[k + 3]), sn = Math.sin(D[k + 3]);
            const rx = p[0] - D[k], rz = p[2] - D[k + 2], ry = p[1] - D[k + 1];
            return Math.abs(c * rx - sn * rz) <= D[k + 4] && Math.abs(sn * rx + c * rz) <= D[k + 6] && ry >= 0 && ry <= D[k + 5];
        };
        let x = p[0], y = p[1], z = p[2], vy = v[1];
        for (let s = 0; s < AIM_T; s += AIM_DT) {
            const nx = x + v[0] * AIM_DT, ny = y + vy * AIM_DT - 4.9 * AIM_DT * AIM_DT, nz = z + v[2] * AIM_DT;
            const dx = nx - x, dy = ny - y, dz = nz - z, l = Math.hypot(dx, dy, dz);
            // (The masses of the cells this chord crosses, and its radius about it.)
            near.length = 0;
            for (let a = Math.floor((Math.min(x, nx) - r) / AIM_CELL); a <= Math.floor((Math.max(x, nx) + r) / AIM_CELL); a++) {
                for (let b = Math.floor((Math.min(z, nz) - r) / AIM_CELL); b <= Math.floor((Math.max(z, nz) + r) / AIM_CELL); b++) {
                    for (const i of C.get(a * 65536 + b) ?? []) {
                        let ok = tried.get(i);
                        if (ok === undefined) { ok = !inside(i); tried.set(i, ok); }
                        if (ok) near.push(i);
                    }
                }
            }
            const h = l > 0 ? rayMasses(masses, [x, y, z], [dx / l, dy / l, dz / l], l + r, { whole: true, ids: near }) : null;
            if (h) {
                // (Its surface there: r short of where its middle's line meets the box.)
                const f = Math.max(0, h.t - r) / l;
                return [s + f * AIM_DT, x + dx * f, y + dy * f, z + dz * f, Math.hypot(v[0], vy, v[2]), 0, vy];
            }
            if (ny - r <= groundAt(nx, nz)) return [s + AIM_DT, nx, ny - r, nz, Math.hypot(v[0], vy, v[2]), 1, vy];
            x = nx; y = ny; z = nz; vy -= 9.81 * AIM_DT;
        }
        return null;
    }
    if (masses) cellsOf();
    return {
        thrown(id, p, v, m, r, t) {
            mass[id] = m; rad[id] = r; hit[id] = -1e9; seen[id] = 0;
            const a = aim(p, v, r);
            // (Into a building, IMPACT_SHARE of what it carries; onto the ground, what it brings
            // down: its fall's energy.)
            due[id] = a && { t: t + a[0], x: a[1], y: a[2], z: a[3], held: [],
                             e: a[5] ? 0.5 * m * a[6] * a[6] : IMPACT_SHARE * 0.5 * m * a[4] * a[4] };
            vel[3 * id] = v[0]; vel[3 * id + 1] = v[1]; vel[3 * id + 2] = v[2];
            from[3 * id] = p[0]; from[3 * id + 1] = p[1]; from[3 * id + 2] = p[2]; at[id] = t;
            v0[3 * id] = v[0]; v0[3 * id + 1] = v[1]; v0[3 * id + 2] = v[2];
        },
        // A ball's blow heard as it strikes: the first of its breaks (a strike or a dent, at most
        // IMPACT_NEAR m ahead of it) heard as IMPACT where it broke, as hard as IMPACT_SHARE of
        // what it carried. (Heard by its speed lost, a 400 t shot was heard 0.3 s in, tunnelled a
        // storey deep: it barely slows going in.)
        // Each ball's foreseen blow heard once the frame's time reaches it.
        due(drawT, heard) {
            for (let id = 0; id < NBALL; id++) {
                const d = due[id];
                if (!d || drawT < d.t) continue;
                due[id] = null;
                hit[id] = drawT;
                if (d.e > 0) heard.push(Float32Array.of(d.x, d.y, d.z, rad[id], IMPACT, d.e, 1));
                for (const s of d.held) heard.push(s);
            }
        },
        strikes(raw, t, drawT, heard, n) {
            // (What a ball's blow, still to come, breaks ahead of it (its look-ahead asks a break
            // LOOK_T s before it gets there, strike.bk), held till the blow: heard when the
            // ball drawn gets there, not as the face it is coming at.)
            for (let id = 0; id < NBALL; id++) {
                const d = due[id];
                if (!d) continue;
                for (let k = heard.length - 1; k >= heard.length - n && k >= 0; k--) {
                    const s = heard[k], kind = s[4] | 0;
                    if ((kind !== 0 && kind !== 4) || Math.hypot(s[0] - d.x, s[1] - d.y, s[2] - d.z) > HOLD_NEAR) continue;
                    d.held.push(s);
                    heard.splice(k, 1);
                    n--;
                }
            }
            for (let id = 0; id < NBALL; id++) {
                const o = 12 * id;
                if (!mass[id] || due[id] || drawT - hit[id] < IMPACT_GAP) continue;
                // (Where it is now: from its pose read back, or, not read yet, from its throw. Its
                // first read's velocity is the snapshot's before it was placed: none.)
                const read = raw[o + 3] >= 0 && seen[id] === 2;
                if (!read && (seen[id] === 2 || drawT - at[id] > 1)) continue;
                const v = read ? [raw[o + 8], raw[o + 9], raw[o + 10]] : [v0[3 * id], v0[3 * id + 1], v0[3 * id + 2]];
                const v2 = v[0] ** 2 + v[1] ** 2 + v[2] ** 2;
                if (v2 < 100) continue;
                // (Carried on to the frame's time as ballPose carries it, at most 0.1 s.)
                const reach = Math.max(IMPACT_NEAR, 4 * rad[id]), dt = read ? Math.min(Math.max(drawT - t, -0.1), 0.1) : Math.max(0, drawT - at[id]);
                const p = read ? [raw[o], raw[o + 1], raw[o + 2]] : [from[3 * id], from[3 * id + 1], from[3 * id + 2]];
                const bx = p[0] + v[0] * dt, by = p[1] + v[1] * dt - (read ? 0 : 4.9 * dt * dt), bz = p[2] + v[2] * dt;
                // (Near its way: the line it came along over PATH_BACK s and goes on along for
                // PATH_AHEAD m. A break is read back a job after it was made, the ball's pose a
                // frame or two; a light shot at 150 m/s was 17 m past the hole it made when the
                // hole was read.)
                const sp = Math.sqrt(v2), ux = v[0] / sp, uy = v[1] / sp, uz = v[2] / sp;
                const lo = -PATH_BACK * sp, hi = Math.max(reach, PATH_AHEAD);
                for (let k = heard.length - n; k < heard.length; k++) {
                    const s = heard[k], kind = s[4] | 0;
                    if (kind !== 0 && kind !== 4) continue;
                    const rx = s[0] - bx, ry = s[1] - by, rz = s[2] - bz;
                    const along = Math.min(hi, Math.max(lo, rx * ux + ry * uy + rz * uz));
                    if (Math.hypot(rx - along * ux, ry - along * uy, rz - along * uz) > PATH_SIDE + 2 * rad[id]) continue;
                    hit[id] = drawT;
                    heard.push(Float32Array.of(s[0], s[1], s[2], rad[id], IMPACT, IMPACT_SHARE * 0.5 * mass[id] * v2, 1));
                    break;
                }
            }
        },
        // A blow that broke nothing: IMPACT_DV m/s or more lost since the last read, heard at
        // once, as hard as the energy it lost.
        read(raw, t, drawT, heard) {
            for (let id = 0; id < NBALL; id++) {
                const o = 12 * id;
                if (raw[o + 3] < 0 || !mass[id]) continue;
                const v = [raw[o + 8], raw[o + 9], raw[o + 10]], w = [vel[3 * id], vel[3 * id + 1], vel[3 * id + 2]];
                vel[3 * id] = v[0]; vel[3 * id + 1] = v[1]; vel[3 * id + 2] = v[2];
                // (Its first read only kept: the snapshot before it was placed has no velocity for it.)
                if (!seen[id]) { seen[id] = 1; continue; }
                seen[id] = 2;
                const dv = Math.hypot(v[0] - w[0], v[1] - w[1], v[2] - w[2]);
                const lost = 0.5 * mass[id] * ((w[0] ** 2 + w[1] ** 2 + w[2] ** 2) - (v[0] ** 2 + v[1] ** 2 + v[2] ** 2));
                if (dv < IMPACT_DV || lost <= 0 || due[id] || drawT - hit[id] < IMPACT_GAP) continue;
                hit[id] = drawT;
                heard.push(Float32Array.of(raw[o], raw[o + 1], raw[o + 2], rad[id], IMPACT, lost, 1));
            }
        },
        motion(raw, id) {
            const o = 12 * id;
            if (raw[o + 3] < 0 || !mass[id]) return null;
            const down = raw[o + 1] - rad[id] < groundAt(raw[o], raw[o + 2]) + GROUNDED;
            return [raw[o + 8], raw[o + 9], raw[o + 10], down ? 1 : 0, mass[id], rad[id]];
        },
    };
}
