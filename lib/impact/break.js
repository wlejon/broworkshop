// lib/impact/break.js — a mass a strike's blast overwhelms broken into the chunks flow.js
// throws (blast.js decides which and when; blast_worker.js breaks them off the page's thread).
//
// breakMass(D, e, { fill, rnd, ground }) -> chunks ({ p, v, half, t0, seed, hot, ground, drag? })
//   D      the city's mass records (lib/city/buildings.js MASS_FLOATS each)
//   e      { i (the mass), t (when it goes), v (the blast's speed there), dir (unit, flat, out
//          from the strike), inCrater, size (m: the chunks'), r0 (the crater's radius), at }
//   fill   the share of a mass's box that is matter (buildings are mostly air)

import { MASS_FLOATS } from "../city/buildings.js";

export function breakMass(D, e, { fill, rnd, ground }) {
    const k = e.i * MASS_FLOATS;
    const cx = D[k], y0 = D[k + 1], cz = D[k + 2], yaw = D[k + 3];
    const hw = D[k + 4], h = D[k + 5], hd = D[k + 6];
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const nx = Math.max(1, Math.round(2 * hw / e.size)), ny = Math.max(1, Math.round(h / e.size)), nz = Math.max(1, Math.round(2 * hd / e.size));
    // (A box this many across is mostly air: each cell keeps one chunk of `fill` its matter.)
    const keep = Math.min(1, fill * 4);
    const side = Math.cbrt(fill / keep);
    const a = Math.atan2(e.dir[2], e.dir[0]);
    const out = [];
    for (let iy = 0; iy < ny; iy++) {
        const up = (iy + 0.5) / ny;
        for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
            if (rnd() > keep) continue;
            const lx = ((ix + 0.5) / nx * 2 - 1) * hw, lz = ((iz + 0.5) / nz * 2 - 1) * hd;
            const p = [cx + c * lx + s * lz, y0 + up * h, cz - s * lx + c * lz];
            const half = [0.5 * side * 2 * hw / nx * (0.6 + 0.8 * rnd()), 0.5 * side * h / ny * (0.5 + 0.6 * rnd()), 0.5 * side * 2 * hd / nz * (0.6 + 0.8 * rnd())];
            let v;
            if (e.inCrater) {
                // Thrown out of the crater as a crater throws: at about sqrt(g R) (40 m/s for a
                // 300 m crater), 30-70 degrees up, aglow; what is dug from nearer its middle
                // faster (as (r/R)^-1.2, the scaling craters' ejecta follow), each lump its own
                // way: a curtain, not the building's column carried whole. Most comes down
                // within a few radii of the rim.
                const rr = Math.max(0.25, Math.hypot(p[0] - e.at[0], p[2] - e.at[2]) / e.r0);
                const el = (30 + 40 * rnd()) * Math.PI / 180;
                const sp = Math.sqrt(9.81 * e.r0) * Math.min(1.6, rr ** -1.2) * (0.6 + 0.6 * rnd() + 0.6 * rnd() ** 4);
                const b = Math.atan2(p[2] - e.at[2], p[0] - e.at[0]) + (rnd() - 0.5) * 1.4;
                v = [Math.cos(b) * Math.cos(el) * sp, Math.sin(el) * sp, Math.sin(b) * Math.cos(el) * sp];
            } else {
                // A blast's wind does not throw a building's mass far: on a block of tonnes its
                // drag over the second it blows is a few m/s. What it overwhelms comes down
                // where it stood, the higher floors pushed further over downwind (a block
                // falling 100 m is pushed some 20 m), spread a little.
                const sp = Math.min(25, 0.12 * e.v) * up * (0.5 + 0.8 * rnd());
                const b = a + (rnd() - 0.5) * 0.5;
                v = [Math.cos(b) * sp + (rnd() - 0.5) * 2, (rnd() - 0.3) * 3, Math.sin(b) * sp + (rnd() - 0.5) * 2];
            }
            out.push({ p, v, half, t0: e.t + (e.inCrater ? 0.4 * rnd() : rnd() * 0.05 + 0.4 * (1 - up) * rnd()), seed: rnd(), hot: e.inCrater ? 0.6 + 0.4 * rnd() : 0, ground });
            // What is light (cladding, glass, what was in the rooms) the wind carries: a few
            // small pieces a chunk, at near the wind's speed, slowed by the air in seconds.
            if (!e.inCrater && rnd() < 0.5) {
                const sp = e.v * (0.3 + 0.5 * rnd()), b = a + (rnd() - 0.5) * 0.7, w = 0.3 + 0.5 * rnd();
                out.push({ p: [p[0], p[1], p[2]], v: [Math.cos(b) * sp, sp * (0.1 + 0.3 * rnd()), Math.sin(b) * sp],
                           half: [w, 0.08 * w + 0.03, 0.7 * w], drag: 0.4 + 0.6 * rnd(),
                           t0: e.t + rnd() * 0.1, seed: rnd(), hot: 0, ground });
            }
        }
    }
    return out;
}
