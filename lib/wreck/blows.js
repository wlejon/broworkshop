// lib/wreck/blows.js — the wreck's balls heard striking, and read for how they roll (solver.js's
// balls: their poses and velocities read back, `raw`, 12 floats a ball: pose, state (-1 gone or
// not yet placed), velocity).
//
//   const blows = createBlows(NBALL, city.groundGrid);
//   blows.thrown(id, position, velocity, mass, radius, t)   a ball thrown at the wreck's time t
//   blows.strikes(raw, t, drawT, heard, n)         the last n of `heard` (sounds) read: a ball's
//                                                  first break pushed onto it as IMPACT
//   blows.read(raw, t, drawT, heard)               its velocity read: a blow that broke nothing
//                                                  (a ball come down on the ground) pushed as IMPACT
// (t: the poses' snapshot time read back; drawT: the frame's.)
//   blows.motion(raw, id)                          [vx, vy, vz, on the ground 1/0, mass, radius] or null
//
// A sound is [x, y, z, radius, kind, how hard, how many] (sound.bk's); IMPACT's how hard is the
// energy of the blow, J.

export const IMPACT = 30;
const IMPACT_DV = 6;        // m/s lost between reads: a blow
const IMPACT_GAP = 0.35;    // s: a ball tunnelling on through a tower heard again only past this
const IMPACT_NEAR = 15;     // m ahead of a ball its breaks may be (its look-ahead reaches ahead)
const PATH_BACK = 0.3;      // s of its way behind it a break read back may lie
const PATH_AHEAD = 15;      // m of its way ahead
const PATH_SIDE = 4;        // m off its way, and its diameter
const IMPACT_SHARE = 0.3;   // of what it carries, a strike's blow let go at once
const GROUNDED = 0.6;       // m: its bottom this near the ground, it rolls on it

export function createBlows(NBALL, ground) {
    const { ox, oz, cell, n: HN, h: H } = ground;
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
    return {
        thrown(id, p, v, m, r, t) {
            mass[id] = m; rad[id] = r; hit[id] = -1e9; seen[id] = 0;
            vel[3 * id] = v[0]; vel[3 * id + 1] = v[1]; vel[3 * id + 2] = v[2];
            from[3 * id] = p[0]; from[3 * id + 1] = p[1]; from[3 * id + 2] = p[2]; at[id] = t;
            v0[3 * id] = v[0]; v0[3 * id + 1] = v[1]; v0[3 * id + 2] = v[2];
        },
        // A ball's blow heard as it strikes: the first of its breaks (a strike or a dent, at most
        // IMPACT_NEAR m ahead of it) heard as IMPACT where it broke, as hard as IMPACT_SHARE of
        // what it carried. (Heard by its speed lost, a 400 t shot was heard 0.3 s in, tunnelled a
        // storey deep: it barely slows going in.)
        strikes(raw, t, drawT, heard, n) {
            for (let id = 0; id < NBALL; id++) {
                const o = 12 * id;
                if (!mass[id] || drawT - hit[id] < IMPACT_GAP) continue;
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
                if (dv < IMPACT_DV || lost <= 0 || drawT - hit[id] < IMPACT_GAP) continue;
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
