// plan.js — what is about to matter to a small boat, before it does: whether there will be water when it gets there, where the way goes, when the wind gets up.
//
//   import { createPassage } from '/lib/passage/plan.js';
//   const p = createPassage({ bed, tide, stream, wind, home: { x: 300, y: 9000 }, land: [-2500, -500, 2500, 9500] }, { draws: 1.5, speed: 160 });
//   const v = p.look({ x, y, heading, t });      // v.says -> ['COME LEFT', 'Sand ahead in 14 minutes']
//   p.sounded(3.1, { x, y, t });                 // what the lead finds: if there is less than the chart has, there is less everywhere ahead
//   p.reefed();                                  // it is done, do not ask again until there is more wind still
//
// Metres, minutes and degrees from north. `bed(x, y)` is the water at the lowest tide (below zero it dries), `tide(t)` what stands on top of it, `stream(t, x, y)` how the
// water itself goes, [east, north] a minute, `wind(t, x, y)` { kn, from }. All is judged for the minute one is there, not for now: a way that is open now and shut in half
// an hour is shut. The way home is looked for over the whole of `land`, the soonest that keeps `spare` under the keel; if there is none, how long to wait for one.
//
// One thing is said at a time, and always something one can do. It never says that all is well, which no instrument can know: when there is nothing to do it says HOLD THIS.
const RAD = Math.PI / 180, wrap = (a) => ((a + 540) % 360 + 360) % 360 - 180, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** Minutes after midnight as a clock on a boat has them: 2.05 */
export const hour = (t) => { const m = Math.round(t), h = Math.floor(m / 60) % 24; return `${h}.${String(m % 60).padStart(2, '0')}`; };
const minutes = (m) => { const n = Math.max(1, Math.round(m)); return n === 1 ? 'a minute' : `${n} minutes`; };

export function createPassage({ bed, tide = () => 0, stream = () => [0, 0], wind = () => ({ kn: 0, from: 0 }), home, land, cell = 100 } = {}, { draws = 1.5, speed = 160, spare = 0.7, reefs = [18, 25, 32], far = 40, warn = 25 } = {}) {
    if (typeof bed !== 'function' || !home || land?.length !== 4) throw new Error('createPassage needs `bed(x, y)`, `home` { x, y } and `land` [west, south, east, north]');
    const [W, S, E, N] = land, nx = Math.round((E - W) / cell) + 1, ny = Math.round((N - S) / cell) + 1, deep = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) deep[j * nx + i] = bed(W + i * cell, S + j * cell);
    let short = 0, level = 0, way = null, turning = 0;
    /** The water under the keel there, when it is t. */
    const clear = (x, y, t) => bed(x, y) + tide(t) - short - draws;
    /** Over the ground, m a minute, going towards (ux, uy) through a stream that carries one off; and the heading that does it. */
    const makes = (ux, uy, t, x, y) => { const [a, b] = stream(t, x, y), along = a * ux + b * uy, off = a * uy - b * ux, q = speed * speed - off * off; return q <= 0 ? { v: 0, lean: 0 } : { v: Math.max(0, along + Math.sqrt(q)), lean: -Math.asin(off / speed) / RAD }; };

    const NEXT = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if ((i || j) && !(i % 2 === 0 && j % 2 === 0)) NEXT.push([i, j, Math.hypot(i, j)]);
    /** The soonest way from there to home with water all along it at the minute one gets to each part: [{ x, y, t }], or null. */
    function find(x, y, t0) {
        const at = new Float64Array(nx * ny).fill(Infinity), when = new Float64Array(nx * ny), from = new Int32Array(nx * ny).fill(-1), heap = [], put = (c, k) => { let i = heap.push([c, k]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= c) break; heap[i] = heap[p]; i = p; heap[i] = [c, k]; } }, take = () => { const top = heap[0], end = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= end[0]) break; heap[i] = heap[c]; i = c; } heap[i] = end; } return top; };
        const near = (v, a, n) => clamp(Math.round((v - a) / cell), 0, n - 1), k0 = near(y, S, ny) * nx + near(x, W, nx), goal = near(home.y, S, ny) * nx + near(home.x, W, nx); at[k0] = 0; when[k0] = t0; put(0, k0);
        const water = (i, j, t) => (i < 0 || j < 0 || i >= nx || j >= ny ? -9 : deep[j * nx + i] + tide(t) - short - draws);
        while (heap.length) {
            const [c, k] = take(); if (c > at[k]) continue; if (k === goal) break; const i = k % nx, j = (k - i) / nx, t = when[k];
            for (const [di, dj, d] of NEXT) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const { v } = makes(di / d, dj / d, t, W + i * cell, S + j * cell); if (v < speed * 0.1) continue; const dt = d * cell / v; let w = water(a, b, t + dt); if (d > 1.5) w = Math.min(w, water(i + Math.trunc(di / 2), j + Math.trunc(dj / 2), t + dt / 2), water(i + Math.sign(di), j + Math.sign(dj), t + dt / 2)); if (w < spare && k !== k0) continue; if (w < 0) continue; const q = b * nx + a, cost = c + dt * (1 + 5 * clamp((spare + 2 - w) / 2) ** 1.5); if (cost < at[q] - 1e-9) { at[q] = cost; when[q] = t + dt; from[q] = k; put(cost, q); } }
        }
        if (at[goal] === Infinity) return null; const out = []; for (let k = goal; k >= 0; k = from[k]) out.unshift({ x: W + (k % nx) * cell, y: S + Math.floor(k / nx) * cell, t: when[k] }); out[0] = { x, y, t: t0 }; if (out.length > 1) out[out.length - 1] = { x: home.x, y: home.y, t: out.at(-1).t }; return out;
    }
    /** Whether one can steer straight there: with as much water as the way itself has, or near it. (A corner cut is a corner over the sand.) */
    const straight = (a, b, t, spare) => { const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 40); for (let i = 1; i <= n; i++) { const k = i / n; if (clear(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, t + k * d / speed) < spare * 0.9) return false; } return true; };

    /** Where the boat goes if nobody does anything: each half minute, the water under it there and the wind. */
    function ahead({ x, y, heading, t }, long = far) { const out = [], h = 0.5; let px = x, py = y; for (let m = 0; m <= long; m += h) { out.push({ m, x: px, y: py, clear: clear(px, py, t + m), kn: wind(t + m, px, py).kn }); const [a, b] = stream(t + m, px, py); px += h * (speed * Math.sin(heading * RAD) + a); py += h * (speed * Math.cos(heading * RAD) + b); } return out; }

    function look(boat) {
        const { x, y, heading, t } = boat, track = ahead(boat), left = Math.hypot(home.x - x, home.y - y); let i = track.findIndex((p) => Math.hypot(home.x - p.x, home.y - p.y) < 150); const seen = i < 0 ? track : track.slice(0, i + 1), hit = seen.find((p) => p.clear < spare) ?? null, under = clear(x, y, t);
        // The way is looked for again now and then, and at once when one has left it.
        const off = way?.at ? Math.min(...way.at.map((p) => Math.hypot(p.x - x, p.y - y))) : 0; if (!way || Math.abs(t - way.t) >= 3 || way.short !== short || off > 2.2 * cell) { const at = find(x, y, t); let wait = null; if (!at) for (let w = 10; w <= 720 && wait === null; w += 10) if (find(x, y, t + w)) wait = t + w; way = { at, wait, t, short }; }
        let turn = 0, aim = null; if (way.at) { const here = way.at.reduce((b, p, k) => (Math.hypot(p.x - x, p.y - y) < Math.hypot(way.at[b].x - x, way.at[b].y - y) ? k : b), 0); aim = way.at[Math.min(way.at.length - 1, here + 1)]; let least = Infinity; for (let k = here + 1; k < way.at.length; k++) { const p = way.at[k]; least = Math.min(least, clear(p.x, p.y, p.t)); if (straight(boat, p, t, clamp(least - 0.3, spare * 0.9, spare + 1.2))) aim = p; else if (Math.hypot(p.x - x, p.y - y) > 25 * speed) break; } const d = Math.hypot(aim.x - x, aim.y - y) || 1, m = makes((aim.x - x) / d, (aim.y - y) / d, t, x, y); turn = wrap(Math.atan2(aim.x - x, aim.y - y) / RAD + m.lean - heading); }
        if (left < 250) turn = turning = 0;
        // More sail than the wind ahead allows: said while there is time.
        const wants = (kn) => reefs.filter((r) => kn >= r).length, blow = track.find((p) => p.m <= warn && wants(p.kn) > level) ?? null;
        if (Math.abs(turn) > (hit && hit.m < 5 ? 8 : 13)) turning = Math.sign(turn); else if (Math.abs(turn) < 3) turning = 0; const side = turning < 0 ? 'LEFT' : 'RIGHT', there = way.at ? way.at.at(-1).t + (t - way.t) * 0 : null; let says, weight, kind;
        if (left < 250) [says, weight, kind] = [['HOME', `${hour(t)}. Lines and fenders.`], 0.5, 'home'];
        else if (under < 0) [says, weight, kind] = [['AGROUND', tide(t + 5) > tide(t) ? 'The tide is rising. Stay in the boat.' : 'The tide is falling. Lean her inshore.'], 1, 'ground'];
        else if (hit && turning && hit.m < (Math.abs(turn) > 20 ? 6 : 2.5)) [says, weight, kind] = [[`${side} NOW`, `Sand in ${minutes(hit.m)}.`], 1, 'ground'];
        else if (!way.at) [says, weight, kind] = [['WAIT HERE', way.wait ? `Water enough at ${hour(way.wait)}.` : 'No water on this tide.'], 0.9, 'wait'];
        else if (blow) [says, weight, kind] = [['REEF NOW', blow.m < 2 ? 'The wind is here.' : `More wind in ${minutes(blow.m)}.`], 0.85, 'wind'];
        else if (turning) [says, weight, kind] = [[`COME ${side}`, hit ? `Sand ahead in ${minutes(hit.m)}.` : 'The way goes there.'], hit ? 0.9 : 0.6, 'turn'];
        else [says, weight, kind] = [['HOLD THIS', `Home at ${hour(there)}.`], 0.25, 'hold'];
        return { says, kind, weight, turn, turning, aim, way: way.at, track, hit, blow, under, wind: wind(t, x, y), tide: tide(t), home: there, short, reefs: level, left };
    }
    return {
        look, ahead, clear, find, draws, speed, spare, far, land, stream, wind, home,
        /** What the lead or the sounder finds from the surface to the ground. More than the chart has is not believed, less is, at once and everywhere. */
        sounded(metres, { x, y, t }) { const less = bed(x, y) + tide(t) - metres; short = Math.max(less > short ? less : short + (less - short) * 0.1, 0); if (short < 0.1) short = 0; return short; },
        reefed(n = level + 1) { level = clamp(n, 0, reefs.length); return level; },
    };
}
