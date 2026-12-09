// lib/impact/blast.js — a strike's blast over a city's masses, each met as the energy that
// reaches it lets it be: what stands in the crater is thrown out of it, aglow; what the blast
// overwhelms (faster than `vFlow` where it stands) goes as a flow (flow.js), in chunks the
// smaller the more it was hit with, from storey-sized blocks just past bearing it to lumps a
// few metres across near the crater; what it pushes hard but does not overwhelm (`vYield` to
// `vFlow`) is told to the host (yielded: a near one may be woken and struck as a structure);
// the rest stands, its glass broken. The blast front reaches each mass at `front` m/s, and
// each is broken then, so the work is spread over the frames the front takes.
//
// createBlast({ masses, count, flow, ground, onGone, onYield, fill, budget }) ->
//   { strike({ at, r0, speed, t, front, vFlow, vYield }), update(t), pending }
//   masses     the city's mass records (lib/city/buildings.js MASS_FLOATS each)
//   ground     (x, z) -> the height a chunk lands on
//   onGone(ids)          masses broken, the frame each is: drawn and met no more
//   onYield(i, dir, v)   mass i pushed along dir at v m/s, below what overwhelms it
//   fill       the share of a mass's box that is matter (buildings are mostly air)
//   budget     chunks one strike throws at most (past it, they are bigger)
//
// The blast's speed falls as the square of the way out: v(d) = speed (r0 / d)^2 past the
// crater's rim r0.

import { MASS_FLOATS } from "../city/buildings.js";

let seedN = 0;
const rnd = () => { seedN = (seedN * 1664525 + 1013904223) >>> 0; return seedN / 4294967296; };

export function createBlast({ masses, count, flow, ground, onGone, onYield, fill = 0.12, budget = 120000 }) {
    const D = masses;
    // Masses waiting for the front: { t, i, v, dir, inCrater, size }.
    let due = [];
    const gone = new Uint8Array(count);

    // Mass i broken into chunks of about `size` m, thrown along dir (unit, flat) at v.
    function breakMass(e) {
        const k = e.i * MASS_FLOATS;
        const cx = D[k], y0 = D[k + 1], cz = D[k + 2], yaw = D[k + 3];
        const hw = D[k + 4], h = D[k + 5], hd = D[k + 6];
        const c = Math.cos(yaw), s = Math.sin(yaw);
        const nx = Math.max(1, Math.round(2 * hw / e.size)), ny = Math.max(1, Math.round(h / e.size)), nz = Math.max(1, Math.round(2 * hd / e.size));
        // (A box this many across is mostly air: each cell keeps one chunk of `fill` its matter.)
        const keep = Math.min(1, fill * 4);
        const side = Math.cbrt(fill / keep);
        const out = [];
        for (let iy = 0; iy < ny; iy++) {
            const up = (iy + 0.5) / ny;
            for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
                if (rnd() > keep) continue;
                const lx = ((ix + 0.5) / nx * 2 - 1) * hw, lz = ((iz + 0.5) / nz * 2 - 1) * hd;
                const p = [cx + c * lx + s * lz, y0 + up * h, cz - s * lx + c * lz];
                const half = [0.5 * side * 2 * hw / nx * (0.6 + 0.8 * rnd()), 0.5 * side * h / ny * (0.5 + 0.6 * rnd()), 0.5 * side * 2 * hd / nz * (0.6 + 0.8 * rnd())];
                const a = Math.atan2(e.dir[2], e.dir[0]);
                let v;
                if (e.inCrater) {
                    // Thrown out of the crater as a crater throws: at about sqrt(g R) (40 m/s
                    // for a 300 m crater), 40-60 degrees up, the odd one twice that; most comes
                    // down within a few radii of the rim, aglow.
                    const el = (40 + 20 * rnd()) * Math.PI / 180, sp = Math.sqrt(9.81 * e.r0) * (0.8 + 1.2 * rnd() ** 3);
                    const b = a + (rnd() - 0.5) * 0.8;
                    v = [Math.cos(b) * Math.cos(el) * sp, Math.sin(el) * sp, Math.sin(b) * Math.cos(el) * sp];
                } else {
                    // A blast's wind does not throw a building's mass far: on a block of tonnes
                    // its drag over the second it blows is a few m/s. What it overwhelms comes
                    // down where it stood, the higher floors pushed further over downwind (a
                    // block falling 100 m is pushed some 20 m), spread a little.
                    const sp = Math.min(25, 0.12 * e.v) * up * (0.5 + 0.8 * rnd());
                    const b = a + (rnd() - 0.5) * 0.5;
                    v = [Math.cos(b) * sp + (rnd() - 0.5) * 2, (rnd() - 0.3) * 3, Math.sin(b) * sp + (rnd() - 0.5) * 2];
                }
                out.push({ p, v, half, t0: e.t + rnd() * 0.05 + (e.inCrater ? 0 : 0.4 * (1 - up) * rnd()), seed: rnd(), hot: e.inCrater ? 0.6 + 0.4 * rnd() : 0, ground });
                // What is light (cladding, glass, what was in the rooms) the wind carries: a few
                // small pieces a chunk, at near the wind's speed, slowed by the air in seconds.
                if (!e.inCrater && rnd() < 0.5) {
                    const sp = e.v * (0.3 + 0.5 * rnd()), b = a + (rnd() - 0.5) * 0.7, s = 0.3 + 0.5 * rnd();
                    out.push({ p: [p[0], p[1], p[2]], v: [Math.cos(b) * sp, sp * (0.1 + 0.3 * rnd()), Math.sin(b) * sp],
                               half: [s, 0.08 * s + 0.03, 0.7 * s], drag: 0.4 + 0.6 * rnd(),
                               t0: e.t + rnd() * 0.1, seed: rnd(), hot: 0, ground });
                }
            }
        }
        return out;
    }

    return {
        /**
         * A strike at `at` ([x, y, z]) at time t: its crater r0 m across its rim (a radius),
         * `speed` m/s at the rim. Returns { crater, flow, yielded, chunks } (the masses each
         * way, the chunks to be thrown).
         */
        strike({ at, r0, speed, t, front = 500, vFlow = 30, vYield = 10 }) {
            const out = { crater: 0, flow: 0, yielded: 0, chunks: 0 };
            const list = [];
            let volume = 0;
            const dOf = (k) => Math.max(0, Math.hypot(D[k] - at[0], D[k + 2] - at[2]) - Math.max(D[k + 4], D[k + 6]));
            for (let i = 0; i < count; i++) {
                if (gone[i]) continue;
                const k = i * MASS_FLOATS, d = dOf(k);
                const inCrater = d < r0;
                const v = inCrater ? speed * 1.2 : speed * (r0 / d) * (r0 / d);
                if (v < vYield) continue;
                const dx = D[k] - at[0], dz = D[k + 2] - at[2], l = Math.hypot(dx, dz) || 1;
                const dir = [dx / l, 0, dz / l];
                const tt = t + Math.max(0, d - r0) / front;
                if (v < vFlow) { out.yielded++; onYield?.(i, dir, v, tt); continue; }
                inCrater ? out.crater++ : out.flow++;
                // The harder it was hit, the smaller it breaks: a storey's block (12 m) just past
                // bearing it, down to 2 m in the crater.
                const size = inCrater ? 2.5 : Math.max(2, 12 * vFlow / v);
                list.push({ t: tt, i, v, dir, inCrater, size, r0 });
                volume += fill * 8 * D[k + 4] * D[k + 5] * D[k + 6];
                gone[i] = 1;
            }
            // (Past the budget, every chunk bigger by as much as it takes.)
            let n = 0;
            // (A chunk a cell kept, and half as many light pieces again out of the crater.)
            for (const e of list) n += (e.inCrater ? 1 : 1.5) * 8 * D[e.i * MASS_FLOATS + 4] * D[e.i * MASS_FLOATS + 5] * D[e.i * MASS_FLOATS + 6] / (e.size ** 3 * 4);
            const grow = n > budget ? Math.cbrt(n / budget) : 1;
            for (const e of list) e.size *= grow;
            out.chunks = Math.round(Math.min(n, budget));
            due.push(...list);
            due.sort((a, b) => a.t - b.t);
            return out;
        },
        /** The masses the front has reached by time t broken and thrown. */
        update(t) {
            if (!due.length || due[0].t > t) return;
            let m = 0;
            while (m < due.length && due[m].t <= t) m++;
            const now = due.slice(0, m);
            due = due.slice(m);
            const chunks = [];
            for (const e of now) chunks.push(...breakMass(e));
            flow.throwChunks(chunks);
            onGone?.(now.map((e) => e.i));
        },
        get pending() { return due.length; },
    };
}
