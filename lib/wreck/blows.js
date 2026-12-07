// lib/wreck/blows.js — the wreck's balls heard striking, and read for how they roll (solver.js's
// balls: their poses and velocities read back, `raw`, 12 floats a ball: pose, state (-1 gone or
// not yet placed), velocity).
//
//   const blows = createBlows(NBALL, city.groundGrid);
//   blows.thrown(id, velocity, mass, radius)       a ball thrown, its number taken
//   blows.strikes(raw, t, drawT, heard, n)         the last n of `heard` (sounds) read: a ball's
//                                                  first break pushed onto it as IMPACT
//   blows.read(raw, t, heard)                      its velocity read: a blow that broke nothing (a
//                                                  ball come down on the ground) pushed as IMPACT
//   blows.motion(raw, id)                          [vx, vy, vz, on the ground 1/0, mass, radius] or null
//
// A sound is [x, y, z, radius, kind, how hard, how many] (sound.bk's); IMPACT's how hard is the
// energy of the blow, J.

export const IMPACT = 30;
const IMPACT_DV = 6;        // m/s lost between reads: a blow
const IMPACT_GAP = 0.35;    // s: a ball tunnelling on through a tower heard again only past this
const IMPACT_NEAR = 15;     // m ahead of a ball its breaks may be (its look-ahead reaches ahead)
const IMPACT_SHARE = 0.3;   // of what it carries, a strike's blow let go at once
const GROUNDED = 0.6;       // m: its bottom this near the ground, it rolls on it

export function createBlows(NBALL, ground) {
    const { ox, oz, cell, n: HN, h: H } = ground;
    const mass = new Float32Array(NBALL), rad = new Float32Array(NBALL), vel = new Float32Array(NBALL * 3);
    const hit = new Float64Array(NBALL).fill(-1e9), seen = new Uint8Array(NBALL);
    const groundAt = (x, z) => {
        const u = Math.min(Math.max((x - ox) / cell, 0), HN - 1.001), w = Math.min(Math.max((z - oz) / cell, 0), HN - 1.001);
        const iu = Math.floor(u), iv = Math.floor(w), fu = u - iu, fv = w - iv, at = (a, b) => H[b * HN + a];
        return (at(iu, iv) * (1 - fu) + at(iu + 1, iv) * fu) * (1 - fv) + (at(iu, iv + 1) * (1 - fu) + at(iu + 1, iv + 1) * fu) * fv;
    };
    return {
        thrown(id, v, m, r) {
            mass[id] = m; rad[id] = r; hit[id] = -1e9; seen[id] = 0;
            vel[3 * id] = v[0]; vel[3 * id + 1] = v[1]; vel[3 * id + 2] = v[2];
        },
        // A ball's blow heard as it strikes: the first of its breaks (a strike or a dent, at most
        // IMPACT_NEAR m ahead of it) heard as IMPACT where it broke, as hard as IMPACT_SHARE of
        // what it carried. (Heard by its speed lost, a 400 t shot was heard 0.3 s in, tunnelled a
        // storey deep: it barely slows going in.)
        strikes(raw, t, drawT, heard, n) {
            for (let id = 0; id < NBALL; id++) {
                const o = 12 * id;
                if (raw[o + 3] < 0 || !mass[id] || t - hit[id] < IMPACT_GAP) continue;
                const v2 = raw[o + 8] ** 2 + raw[o + 9] ** 2 + raw[o + 10] ** 2;
                if (v2 < 100) continue;
                const reach = Math.max(IMPACT_NEAR, 4 * rad[id]), dt = drawT - t;
                const bx = raw[o] + raw[o + 8] * dt, by = raw[o + 1] + raw[o + 9] * dt, bz = raw[o + 2] + raw[o + 10] * dt;
                for (let k = heard.length - n; k < heard.length; k++) {
                    const s = heard[k], kind = s[4] | 0;
                    if (kind !== 0 && kind !== 4) continue;
                    if (Math.hypot(s[0] - bx, s[1] - by, s[2] - bz) > reach) continue;
                    hit[id] = t;
                    heard.push(Float32Array.of(s[0], s[1], s[2], rad[id], IMPACT, IMPACT_SHARE * 0.5 * mass[id] * v2, 1));
                    break;
                }
            }
        },
        // A blow that broke nothing: IMPACT_DV m/s or more lost since the last read, heard at
        // once, as hard as the energy it lost.
        read(raw, t, heard) {
            for (let id = 0; id < NBALL; id++) {
                const o = 12 * id;
                if (raw[o + 3] < 0 || !mass[id]) continue;
                const v = [raw[o + 8], raw[o + 9], raw[o + 10]], w = [vel[3 * id], vel[3 * id + 1], vel[3 * id + 2]];
                vel[3 * id] = v[0]; vel[3 * id + 1] = v[1]; vel[3 * id + 2] = v[2];
                // (Its first read only kept: the snapshot before it was placed has no velocity for it.)
                if (!seen[id]) { seen[id] = 1; continue; }
                const dv = Math.hypot(v[0] - w[0], v[1] - w[1], v[2] - w[2]);
                const lost = 0.5 * mass[id] * ((w[0] ** 2 + w[1] ** 2 + w[2] ** 2) - (v[0] ** 2 + v[1] ** 2 + v[2] ** 2));
                if (dv < IMPACT_DV || lost <= 0 || t - hit[id] < IMPACT_GAP) continue;
                hit[id] = t;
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
