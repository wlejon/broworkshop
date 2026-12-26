// solids.js — what stands on a table, as exact surfaces with the lines somebody would draw of them.
//
//   import { box, flat, posed, tube, turned } from '/lib/still/solids.js';
//   const cup = [turned([[0, 0], [0.026, 0], [0.036, 0.03], [0.038, 0.07, 'rim'], [0.035, 0.07], [0.03, 0.01], [0, 0.008]], { part: 'cup' }),
//       tube([[0.037, 0.058, 0], [0.066, 0.052, 0], [0.06, 0.022, 0], [0.032, 0.018, 0]], 0.004, { part: 'cup' })];
//   posed(cup, { at: [0.2, 0, 0.1], turn: 0.6 });
//
// Metres: x to the right, y up from the table top, z toward us. A solid is { part, own, faces, lines, round }: `own` is how dark it is by itself, 0 to 1; faces are
// { ring: [[x, y, z], ...], holes, n } flat, or { grid, rows, cols } of [x, y, z] in rows, smooth; lines are { kind, points, closed }, kinds 'edge', 'rim' (round something), and 'mark' (what is on
// a surface: print, a grain, a crack); `round` that its outline must be looked for, for it has no edges of its own.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

/** Something made on a wheel: [radius, height, 'rim' if there is a line to draw round it], from the foot outside, over the lip and down inside. */
export function turned(profile, { part = 'pot', own = 0.05, n = 56 } = {}) {
    const p = smooth(profile), grid = p.flatMap(([r, y]) => Array.from({ length: n + 1 }, (_, i) => [r * Math.cos(i / n * 2 * Math.PI), y, r * Math.sin(i / n * 2 * Math.PI)]));
    return { part, own, round: true, faces: [{ grid, rows: p.length, cols: n + 1 }], lines: profile.filter((q) => q[2]).map(([r, y, kind]) => ({ kind, closed: true, points: Array.from({ length: 72 }, (_, i) => [r * Math.cos(i * Math.PI / 36), y, r * Math.sin(i * Math.PI / 36)]) })) };
}
/** A profile with rounder ways between its places; a place said to be a 'rim' stays a corner. */
function smooth(p) { const out = []; for (let i = 0; i < p.length - 1; i++) { const a = p[i][2] ? p[i] : p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[i + 1][2] ? p[i + 1] : p[Math.min(p.length - 1, i + 2)]; for (let k = 0; k < 4; k++) { const t = k / 4, q = (e) => b[e] + (c[e] - b[e]) * t + t * (1 - t) * ((1 - t) * (b[e] - a[e] - (c[e] - b[e])) * 0.5 + t * (c[e] - b[e] - (d[e] - c[e])) * 0.5) * 0.6; out.push([Math.max(0, q(0)), q(1)]); } } out.push(p.at(-1)); return out; }

/** A block [wide, high, deep] standing on its own middle. */
export function box([w, h, d], { part = 'box', own = 0.1, marks = [] } = {}) {
    const x = w / 2, z = d / 2, c = [[-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z], [-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z]], f = (...i) => { const ring = i.map((k) => c[k]); return { ring, n: unit(cross(sub(ring[1], ring[0]), sub(ring[2], ring[0]))) }; };
    return { part, own, round: false, faces: [f(0, 1, 5, 4), f(1, 2, 6, 5), f(2, 3, 7, 6), f(3, 0, 4, 7), f(4, 5, 6, 7), f(3, 2, 1, 0)], lines: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].map((e) => ({ kind: 'edge', closed: false, points: e.map((k) => c[k]) })).concat(marks.map((points) => ({ kind: 'mark', closed: false, points }))) };
}
/** Something cut out of a sheet `high` thick, lying: its outline as [x, z], with `holes`; `lift(x, z)` raises places of it, for what is not quite flat. */
export function flat(outline, { part = 'sheet', own = 0.05, high = 0.004, holes = [], marks = [], lift = null } = {}) {
    const up = lift ?? (() => 0), at = (y) => ([x, z]) => [x, y + up(x, z), z], turnedUp = (c) => (c.reduce((s, [x, z], i) => { const [u, v] = c[(i + 1) % c.length]; return s + x * v - u * z; }, 0) < 0 ? c : [...c].reverse()), o = turnedUp(outline), faces = [], side = (c) => { const a = c.map(at(high)), b = c.map(at(0)), m = c.length; faces.push({ grid: [...a, a[0], ...b, b[0]], rows: 2, cols: m + 1 }); };
    if (lift) { const xs = o.map((p) => p[0]), zs = o.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), n = 22; faces.push({ grid: Array.from({ length: (n + 1) * (n + 1) }, (_, k) => at(high)([x0 + (x1 - x0) * (k % (n + 1)) / n, z0 + (z1 - z0) * Math.floor(k / (n + 1)) / n])), rows: n + 1, cols: n + 1, within: [o, ...holes] }); } else faces.push({ ring: o.map(at(high)), holes: holes.map((h) => h.map(at(high))), n: [0, 1, 0] });
    side(o); for (const h of holes) side(h); const line = (kind, y) => (c) => ({ kind, closed: true, points: c.map(at(y)) }); return { part, own, round: false, faces, lines: [o, ...holes].map(line('edge', high)).concat(high > 0.003 ? [line('edge', 0)(o)] : [], marks.map((m) => ({ kind: 'mark', closed: false, points: m.map(at(high + 0.0004)) }))) };
}
/** A rod along places, `r` thick or r(t); `press` flattens it across. What is thinner than 4 mm is drawn as one line, as wire and string are. */
export function tube(points, r, { part = 'rod', own = 0.1, n = 12, each = 6, press = 1 } = {}) {
    const way = curve(points, each), last = way.length - 1, R = typeof r === 'function' ? r : () => r, grid = []; let side = null;
    way.forEach((p, i) => { const t = unit(sub(way[Math.min(last, i + 1)], way[Math.max(0, i - 1)])); side = unit(cross(side ? cross(t, side) : Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t)); if (!Number.isFinite(side[0])) side = [1, 0, 0]; const up = cross(t, side), q = R(i / last); for (let k = 0; k <= n; k++) { const a = k / n * 2 * Math.PI, c = Math.cos(a) * q, s = Math.sin(a) * q * press; grid.push([0, 1, 2].map((e) => p[e] + side[e] * c + up[e] * s)); } });
    const caps = [0, last].map((i) => ({ ring: grid.slice(i * (n + 1), i * (n + 1) + n), n: unit(sub(way[i], way[i ? last - 1 : 1])) })), wire = R(0.5) < 0.0022; return { part, own, round: !wire, faces: [{ grid, rows: way.length, cols: n + 1 }, ...caps], lines: wire ? [{ kind: 'edge', closed: false, points: way }] : [] };
}
/** A ball or an egg of three radii; `shape(up, round)` makes it something else: 1 is as it was. */
export function blob([a, b, c], { part = 'ball', own = 0.1, shape = () => 1, n = 36 } = {}) { const m = 24, grid = []; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const u = i / n * 2 * Math.PI, v = -Math.PI / 2 + Math.PI * j / m, k = shape(Math.sin(v), u); grid.push([a * k * Math.cos(v) * Math.cos(u), b * k * Math.sin(v), c * k * Math.cos(v) * Math.sin(u)]); } return { part, own, round: true, faces: [{ grid, rows: m + 1, cols: n + 1 }], lines: [] }; }
/** A sheet that hangs or lies as a function says: at(u, v), 0 to 1 each; its borders are drawn, and `folds` lines [[u, v], ...] on it. */
export function cloth(at, { part = 'cloth', own = 0.15, folds = [], n = 28 } = {}) { const e = Array.from({ length: n + 1 }, (_, i) => i / n), border = [...e.map((u) => [u, 0]), ...e.map((v) => [1, v]), ...[...e].reverse().map((u) => [u, 1]), ...[...e].reverse().map((v) => [0, v])]; return { part, own, round: true, faces: [{ grid: e.flatMap((v) => e.map((u) => at(u, v))), rows: n + 1, cols: n + 1, both: true }], lines: [{ kind: 'edge', closed: true, points: border.map(([u, v]) => at(u, v)) }, ...folds.map((f) => ({ kind: 'mark', closed: false, points: curve(f.map(([u, v]) => at(u, v)), 4) }))] }; }

/** A smooth way through places. */
export function curve(p, each = 6) { if (p.length < 3) return p; const out = []; for (let i = 0; i < p.length - 1; i++) { const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]]; for (let k = 0; k < each; k++) { const t = k / each; out.push(b.map((_, e) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t * t * t))); } } out.push(p.at(-1)); return out; }
/** A smooth closed outline through places [x, z]. */
export function loop(p, each = 6) { const n = p.length, out = []; for (let i = 0; i < n; i++) { const [a, b, c, d] = [p[(i - 1 + n) % n], p[i], p[(i + 1) % n], p[(i + 2) % n]]; for (let k = 0; k < each; k++) { const t = k / each; out.push(b.map((_, e) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t * t * t))); } } return out; }

/** Solids moved: `lean` about the x axis (a thing tipped toward us), then `roll` about z (to the left), then `turn` about y, then put `at`. */
export function posed(solids, { at = [0, 0, 0], turn = 0, lean = 0, roll = 0, scale = 1 } = {}) {
    const [ct, st, cl, sl, cr, sr] = [turn, lean, roll].flatMap((a) => [Math.cos(a), Math.sin(a)]), way = ([x, y, z]) => { [y, z] = [y * cl - z * sl, y * sl + z * cl]; [x, y] = [x * cr - y * sr, x * sr + y * cr]; return [x * ct + z * st, y, -x * st + z * ct]; }, go = (p) => { const q = way(p); return [q[0] * scale + at[0], q[1] * scale + at[1], q[2] * scale + at[2]]; };
    return [solids].flat(3).map((s) => ({ ...s, faces: s.faces.map((f) => (f.grid ? { ...f, grid: f.grid.map(go), flat0: f.flat0 ?? (f.within ? f.grid.map((p) => [p[0], p[2]]) : undefined) } : { ...f, ring: f.ring.map(go), holes: f.holes?.map((h) => h.map(go)), n: way(f.n) })), lines: s.lines.map((l) => ({ ...l, points: l.points.map(go) })) }));
}
/** The same solids under a name, `thing`: what somebody cares for or not. */
export const named = (thing, solids, more = {}) => [solids].flat(3).map((s) => ({ ...s, thing, ...more }));
