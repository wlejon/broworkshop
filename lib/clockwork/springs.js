// springs.js — a mainspring in its barrel and a hairspring on its balance, each always as long as it was made.
//
//   import { mainspring, hairspring, ribbon } from '/lib/clockwork/springs.js';
//   const M = mainspring({ arbor: 1.3, wall: 5, thick: 0.11, high: 1.2 });
//   ribbon(M.line(0.7), 0.11, 1.2)                          // seven tenths wound: a mesh's { positions, ... }
//   M.turns(0.7)                                             // how many turns the arbor has been wound by
//   const H = hairspring({ inner: 0.5, outer: 2.6, turns: 11 });
//   ribbon(H.line(psi), 0.03, 0.2)                           // its inner end turned by psi, anticlockwise
//
// Wound, a mainspring lies coil on coil about its arbor; run down, coil on coil against the wall; between,
// some of each, and a loose stretch from the one to the other. That is not drawn from memory but follows from
// two things: it has the same length throughout, and no coil goes through the next.
const TAU = 2 * Math.PI, ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
/** The length of a line. */
export const long = (l) => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s; };
const solve = (f, lo, hi) => { const up = f(hi) > f(lo); for (let i = 0; i < 46; i++) { const m = (lo + hi) / 2; if (f(m) > 0 === up) hi = m; else lo = m; } return (lo + hi) / 2; };

/**
 * `arbor` and `wall` radii (to where it may lie), `thick` of the strip. `fill` is how much of the room it
 * takes (a half gives most turns). `line(wound)`, wound 0 to 1, runs from the arbor out to the wall, where
 * its outer end is always at the same angle, `hook`.
 */
export function mainspring({ arbor, wall, thick, fill = 0.5, loose = 1.12, hook = 0, per = 40 }) {
    const pitch = thick * loose, room = Math.PI * (wall * wall - arbor * arbor), length = room * fill / pitch;
    // Coil on coil from the arbor out it has this many turns; from the wall in, this many.
    const tight = (Math.sqrt(arbor * arbor + length * pitch / Math.PI) - arbor) / pitch, slack = (wall - Math.sqrt(wall * wall - length * pitch / Math.PI)) / pitch, full = tight * 0.95 + 0.4, least = slack + 0.9;
    if (full - least < 1) throw new Error(`mainspring: it can be wound only ${(full - least).toFixed(1)} turns; a thinner strip, a wider barrel, or a fill nearer 0.5`);
    // u from 0 at the arbor to 1 at the wall; the loose stretch, about a turn and a half of it, is centred on c.
    const radius = (n, c) => { const spare = wall - arbor - pitch * n, w = Math.min(0.5, 1.5 / n), a = ease((0 - c) / w + 0.5), b = ease((1 - c) / w + 0.5); return (u) => arbor + pitch * n * u + spare * (ease((u - c) / w + 0.5) - a) / Math.max(1e-6, b - a); };
    const made = (n, c) => { const r = radius(n, c), k = Math.round(n * per), out = []; for (let i = 0; i <= k; i++) { const u = i / k, a = hook - (1 - u) * n * TAU; out.push([r(u) * Math.cos(a), r(u) * Math.sin(a)]); } return out; }, measured = (n, c) => { const r = radius(n, c); let s = 0; for (let i = 0; i < 400; i++) s += r((i + 0.5) / 400); return s * n * TAU / 400; };
    const turns = (wound) => least + (full - least) * Math.max(0, Math.min(1, wound));
    return { length, turns: (wound) => turns(wound) - least, most: full - least, line: (wound) => { const n = turns(wound); return made(n, solve((c) => measured(n, c) - length, 0.0, 1.0)); }, angle: (wound) => hook - turns(wound) * TAU };
}

/** From a collet of radius `inner` to a stud at `outer`, at rest in even coils. `line(turned)`: its inner end turned that much, its outer held at the angle `stud`. */
export function hairspring({ inner, outer, turns, stud = 0, per = 48 }) {
    const at = (n, b) => (u) => inner + (outer - inner) * (u + b * u * (1 - u)), length = (n, b) => { const r = at(n, b); let s = 0; for (let i = 0; i < 200; i++) s += r((i + 0.5) / 200); return s * n * TAU / 200; }, whole = length(turns, 0);
    return { length: whole, line: (turned = 0) => { const n = turns - turned / TAU; if (n < 1) throw new Error('hairspring: turned further than it has coils'); const b = solve((q) => length(n, q) - whole, -1, 1), r = at(n, b), k = Math.round(turns * per), out = []; for (let i = 0; i <= k; i++) { const u = i / k, a = stud - (1 - u) * n * TAU; out.push([r(u) * Math.cos(a), r(u) * Math.sin(a)]); } return out; } };
}

/** A strip `thick` across and `high` along z (its middle at 0) that follows `line`: streams for a mesh. */
export function ribbon(line, thick, high) {
    const n = line.length, positions = new Float32Array(n * 24), normals = new Float32Array(n * 24), uvs = new Float32Array(n * 16), indices = new Uint32Array((n - 1) * 24 + 12); let run = 0, k = 0;
    for (let i = 0; i < n; i++) {
        const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = dy / l, ny = -dx / l, h = thick / 2, z = high / 2; if (i) run += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
        // Outside, top, inside, underneath: two corners of each, with a way out of its own.
        [[1, -1, nx, ny, 0], [1, 1, nx, ny, 0], [1, 1, 0, 0, 1], [-1, 1, 0, 0, 1], [-1, 1, -nx, -ny, 0], [-1, -1, -nx, -ny, 0], [-1, -1, 0, 0, -1], [1, -1, 0, 0, -1]].forEach(([s, t, u, v, w], j) => { const q = (i * 8 + j) * 3; positions[q] = line[i][0] + nx * h * s; positions[q + 1] = line[i][1] + ny * h * s; positions[q + 2] = z * t; normals[q] = u; normals[q + 1] = v; normals[q + 2] = w; uvs[(i * 8 + j) * 2] = run; uvs[(i * 8 + j) * 2 + 1] = t * z; });
        if (i) for (let j = 0; j < 4; j++) { const p = (i - 1) * 8 + 2 * j, q = i * 8 + 2 * j; indices[k++] = p; indices[k++] = q; indices[k++] = q + 1; indices[k++] = p; indices[k++] = q + 1; indices[k++] = p + 1; }
    }
    const e = (n - 1) * 8; for (const v of [0, 1, 4, 0, 4, 5, e, e + 4, e + 1, e, e + 5, e + 4]) indices[k++] = v; return { positions, normals, uvs, indices };
}
