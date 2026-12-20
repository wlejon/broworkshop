// trims.js — what a beast (beast.js) has that is too fine for its flesh: tusks,
// smooth as horn is; broad ears that hang, thin as leaves; the locks of a mane.
// Each is drawn with the tools of lib/nature/beast.js's skinned().
const mix = (a, b, t) => a + (b - a) * t;
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const less = (a, b) => a.map((v, i) => v - b[i]);

/** A surface at(u, v) for u, v 0 to 1, `nu` by `nv` cells, seen from the side that `out(u, v)` points to. */
function surface({ vertex, sheet }, at, [nu, nv], out, bone, color, hair) {
    const e = 1e-3, rows = [];
    let turned = 0;
    for (let j = 0; j <= nv; j++) rows.push(Array.from({ length: nu + 1 }, (_, i) => {
        const u = i / nu, v = j / nv, along = less(at(Math.min(1, u + e), v), at(Math.max(0, u - e), v)), down = less(at(u, Math.min(1, v + e)), at(u, Math.max(0, v - e))), o = unit(out(u, v));
        let n = cross(along, down);
        const l = Math.hypot(...n);
        n = l < 1e-12 ? o : n.map((x) => x / l);
        const s = dot(n, o) < 0 ? -1 : 1;
        if (l >= 1e-12) turned += s;
        return vertex(at(u, v), n.map((x) => x * s), color(u, v), hair, bone);
    }));
    sheet(rows, turned < 0);
}

/** A tusk along on(t), t 0 to 1, `thick` (its radius) at its root and a point at its end. */
export function tuskDrawn(tools, on, thick, bone, color) {
    const way = (t) => unit(less(on(Math.min(1, t + 0.01)), on(Math.max(0, t - 0.01)))), across = unit(cross([0, 1, 0], way(0)));
    const round = (u, v) => { const a = 2 * Math.PI * u, w = way(v), x = unit(less(across, w.map((c) => c * dot(across, w)))), y = cross(w, x); return x.map((c, i) => c * Math.cos(a) + y[i] * Math.sin(a)); };
    // (Full for half its length, then narrowing; stained where it comes from its lip.)
    const r = (v) => thick * Math.sqrt(Math.max(0, 1 - v)) * (1 - 0.25 * v);
    surface(tools, (u, v) => { const d = round(u, v), p = on(v); return p.map((c, i) => c + d[i] * r(v)); }, [12, 22], round, bone, (u, v) => color.map((c) => c * mix(0.62, 1, Math.min(1, 4 * v))), 0);
}

/** A broad ear hanging at its head's `side` (1 its left) from `root`, `long` from top to bottom and `wide` from its root to its rim, `out` 0 laid back along its neck to 1 standing out. */
export function flapDrawn(tools, { side, root, long, wide, out, bone, color, inner }) {
    const a = mix(0.25, 1.25, out), away = [side * Math.sin(a), 0, -Math.cos(a)], face = [side * Math.cos(a), 0, Math.sin(a)];
    // (Its top edge rounded, its lower end drawn in to a lobe; folded back a little at its top, wavy at its rim.)
    const breadth = (v) => wide * Math.max(0.04, Math.sin(Math.PI * (0.16 + 0.8 * v ** 0.85))) ** 0.75, at = (u, v) => {
        const w = u * breadth(v), y = 0.22 * long * (1 - (1 - u) ** 2) * (1 - v) - long * v * (1 - 0.12 * u), bend = 0.1 * long * Math.sin(2.2 * u) * (1 - 0.5 * v) + 0.025 * long * u * u * Math.sin(9 * v);
        return root.map((c, i) => c + away[i] * w + face[i] * bend + (i === 1 ? y : i === 2 ? 0.16 * long * v * (1 - u) : 0));
    };
    for (const [s, tint] of [[1, inner], [-1, color]]) surface(tools, (u, v) => at(u, v).map((c, i) => c + s * 0.004 * long * face[i]), [12, 16], () => face.map((c) => c * s), bone, () => tint, 0.02);
}

/**
 * The locks of a mane `long`, along a neck: along(t) its middle, t 0 at its breast to 1 behind its ears, r(t) how thick it is, `hw` how much of
 * that to its sides. `full` 0 has them along its crest alone, falling to both sides, 1 all round it. bone(t) is the bone at t of the way along.
 */
export function maneDrawn(tools, { along, r, hw, long, full, color, bone }) {
    const dir = unit(less(along(1), along(0))), top = unit([0, dir[2], -dir[1]]), spread = mix(0.1, 1, full) * Math.PI;
    const turn = (q) => (2 * q - 1) * spread, off = (a) => [Math.sin(a), Math.cos(a) * top[1], Math.cos(a) * top[2]];
    tools.locks({
        count: Math.round(mix(260, 1100, full)), half: mix(0.05, 0.07, full) * long, seed: 11, droop: mix(0.5, 0.35, full),
        root: (t, q) => { const a = turn(q), d = off(a); return along(mix(-0.1, 1.08, t)).map((c, i) => c + d[i] * 0.86 * r(t) * (i ? 1 : hw)); },
        // (Off its neck and back along it; a crest's over to the side it is on, and down.)
        way: (t, s, q) => { const a = turn(q), d = off(a); return [0, 1, 2].map((i) => d[i] * mix(0.35, 0.75, full) - dir[i] * mix(0.25, 0.9, full) * (0.6 + 0.6 * s) + (i === 0 ? (1 - full) * (a < 0 ? -0.9 : 0.9) : i === 1 ? -0.3 * (1 - full) : 0)); },
        long: (t, s) => long * (0.65 + 0.5 * s) * mix(0.8, 1, Math.sin(Math.PI * Math.min(1, t + 0.15))),
        across: (t, q) => cross(off(turn(q)), dir).map((c, i) => c + 0.15 * dir[i]),
        color: (t, u) => { const lit = 0.7 + 0.5 * u + 0.25 * Math.sin(91 * t) * Math.cos(37 * t); return color.map((c) => Math.min(1, c * lit)); },
        bone,
    });
}
