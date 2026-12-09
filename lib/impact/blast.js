// lib/impact/blast.js — a strike's blast over a city's masses, each met as the energy that
// reaches it lets it be: what stands in the crater is thrown out of it, aglow; what the blast
// overwhelms (faster than `vFlow` where it stands) goes as a flow (flow.js), in chunks the
// smaller the more it was hit with, from storey-sized blocks just past bearing it to lumps a
// few metres across near the crater; what it pushes hard but does not overwhelm (`vYield` to
// `vFlow`) is told to the host (yielded: a near one may be woken and struck as a structure);
// the rest stands, its glass broken. The blast front reaches each mass at `front` m/s (the
// crater is dug from its middle out over a second or two), and each is broken then, so the
// work is spread over the frames the front takes; and no frame spends more than `frameMs`
// of the wall's clock on it, what is left waiting a frame.
//
// createBlast({ masses, count, flow, ground, onGone, onYield, fill, budget, frameMs }) ->
//   { strike({ at, r0, speed, t, front, vFlow, vYield }), update(t, ms), pending }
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

export function createBlast({ masses, count, flow, ground, onGone, onYield, fill = 0.12, budget = 120000, frameMs = 1.5 }) {
    const D = masses;
    // (On the wall's clock: a headless run's performance.now() rides its virtual one.)
    const now = () => (globalThis.perf?.now ? globalThis.perf.now() : performance.now());
    // Masses waiting for the front: { t, i, v, dir, inCrater, size }.
    let due = [];
    // (A broken mass's chunks not yet thrown, and how many of them are.)
    let queue = [], queued = 0;
    // The masses in a grid of CELL m squares, built once here and not in a strike's frame: a
    // strike looks at the squares its reach covers, not the city (a strike runs once, so its
    // code is not compiled hot; a loop over every mass would be its frame's whole cost).
    const CELL = 100;
    let wide = 0, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < count * MASS_FLOATS; k += MASS_FLOATS) {
        wide = Math.max(wide, D[k + 4], D[k + 6]);
        x0 = Math.min(x0, D[k]); x1 = Math.max(x1, D[k]); z0 = Math.min(z0, D[k + 2]); z1 = Math.max(z1, D[k + 2]);
    }
    const gw = Math.max(1, Math.ceil((x1 - x0) / CELL) + 1), gh = Math.max(1, Math.ceil((z1 - z0) / CELL) + 1);
    const cellOf = (k) => Math.floor((D[k + 2] - z0) / CELL) * gw + Math.floor((D[k] - x0) / CELL);
    const starts = new Int32Array(gw * gh + 1), inCell = new Int32Array(count);
    for (let i = 0; i < count; i++) starts[cellOf(i * MASS_FLOATS) + 1]++;
    for (let c = 0; c < gw * gh; c++) starts[c + 1] += starts[c];
    {
        const fill = starts.slice(0, gw * gh);
        for (let i = 0; i < count; i++) inCell[fill[cellOf(i * MASS_FLOATS)]++] = i;
    }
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
                    // What is dug from nearer its middle goes faster (as (r/R)^-1.2, the scaling
                    // craters' ejecta follow), each lump its own way: a curtain, not the
                    // building's column carried whole.
                    const rr = Math.max(0.25, Math.hypot(p[0] - e.at[0], p[2] - e.at[2]) / e.r0);
                    const el = (30 + 40 * rnd()) * Math.PI / 180;
                    const sp = Math.sqrt(9.81 * e.r0) * Math.min(1.6, rr ** -1.2) * (0.6 + 0.6 * rnd() + 0.6 * rnd() ** 4);
                    const b = Math.atan2(p[2] - e.at[2], p[0] - e.at[0]) + (rnd() - 0.5) * 1.4;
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
                out.push({ p, v, half, t0: e.t + (e.inCrater ? 0.4 * rnd() : rnd() * 0.05 + 0.4 * (1 - up) * rnd()), seed: rnd(), hot: e.inCrater ? 0.6 + 0.4 * rnd() : 0, ground });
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
            // (Most of a city is past where the blast yields anything: those are passed over on
            // their middle's squared distance alone, the reach plus the widest mass's half.)
            const reach = r0 * Math.sqrt(speed / vYield) + wide, reach2 = reach * reach;
            const cx0 = Math.max(0, Math.floor((at[0] - reach - x0) / CELL)), cx1 = Math.min(gw - 1, Math.floor((at[0] + reach - x0) / CELL));
            const cz0 = Math.max(0, Math.floor((at[2] - reach - z0) / CELL)), cz1 = Math.min(gh - 1, Math.floor((at[2] + reach - z0) / CELL));
            const near = [];
            for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
                for (let j = starts[cz * gw + cx]; j < starts[cz * gw + cx + 1]; j++) near.push(inCell[j]);
            }
            for (const i of near) {
                if (gone[i]) continue;
                const k = i * MASS_FLOATS, dx = D[k] - at[0], dz = D[k + 2] - at[2], l2 = dx * dx + dz * dz;
                if (l2 > reach2) continue;
                const l = Math.sqrt(l2) || 1, d = Math.max(0, l - Math.max(D[k + 4], D[k + 6]));
                const inCrater = d < r0;
                const v = inCrater ? speed * 1.2 : speed * (r0 / d) * (r0 / d);
                if (v < vYield) continue;
                const dir = [dx / l, 0, dz / l];
                // (The front reaches it, past the crater; in it the crater is dug from its middle
                // out over about half its sqrt(R/g), a couple of seconds.)
                const tt = inCrater ? t + 0.5 * Math.sqrt(r0 / 9.81) * (d / r0) : t + (d - r0) / front;
                if (v < vFlow) { out.yielded++; onYield?.(i, dir, v, tt); continue; }
                inCrater ? out.crater++ : out.flow++;
                // The harder it was hit, the smaller it breaks: a storey's block (12 m) just past
                // bearing it, down to 2 m in the crater.
                const size = inCrater ? 2.5 : Math.max(2, 12 * vFlow / v);
                list.push({ t: tt, i, v, dir, inCrater, size, r0, at });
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
        /**
         * The masses the front has reached by time t broken and thrown, for `ms` of the wall's
         * clock at most (a few hundred chunks or more each call): what is left goes the next,
         * a frame late, met where its path has it by then. Each mass is gone (onGone) as it breaks.
         */
        update(t, ms = frameMs) {
            const t0 = now();
            // (Chunks broken and not yet thrown first, a few hundred at a time; then the next
            // masses due, each gone as it breaks.)
            for (;;) {
                if (queued < queue.length) {
                    const end = Math.min(queue.length, queued + 300);
                    flow.throwChunks(queue.slice(queued, end));
                    queued = end;
                    if (queued === queue.length) { queue = []; queued = 0; }
                } else if (due.length && due[0].t <= t) {
                    const e = due.shift();
                    queue = breakMass(e);
                    queued = 0;
                    onGone?.([e.i]);
                } else break;
                if (now() - t0 >= ms) break;
            }
        },
        get pending() { return due.length + (queue.length - queued > 0 ? 1 : 0); },
    };
}
