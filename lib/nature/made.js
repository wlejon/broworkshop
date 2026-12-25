// made.js — the shapes of things that are made: turned, sawn, cut from plate,
// drawn to wire, run as moulding; and what gathers them to one mesh.
//
// A shape is { p, n, q, i }: places and ways out, flat, three a vertex; `q`,
// where each vertex lies in the piece it was made from (m), x along its grain
// or the marks of its tool, so that what it is made of (a hook's) goes with it
// however it is turned; and its triangles.

const empty = () => ({ p: [], n: [], q: [], i: [] });
const push = (s, p, n, q) => { s.p.push(p[0], p[1], p[2]); s.n.push(n[0], n[1], n[2]); s.q.push(q[0], q[1], q[2]); return s.p.length / 3 - 1; };
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A shape of several. */
export function join(...shapes) {
    const s = empty();
    for (const o of shapes.flat()) {
        const from = s.p.length / 3;
        for (const k of ['p', 'n', 'q']) for (const v of o[k]) s[k].push(v);
        for (const v of o.i) s.i.push(v + from);
    }
    return s;
}

/** `shape` put somewhere: scaled, turned by roll (about z), tilt (about x) and yaw (about y) in that order, and moved. */
export function put(shape, [x, y, z] = [0, 0, 0], { yaw = 0, tilt = 0, roll = 0, scale = 1 } = {}) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(tilt), sx = Math.sin(tilt), cz = Math.cos(roll), sz = Math.sin(roll);
    const turn = (a, b, c) => {
        const x1 = a * cz - b * sz, y1 = a * sz + b * cz, y2 = y1 * cx - c * sx, z2 = y1 * sx + c * cx;
        return [x1 * cy + z2 * sy, y2, z2 * cy - x1 * sy];
    };
    const p = new Array(shape.p.length), n = new Array(shape.n.length), k = Array.isArray(scale) ? scale : [scale, scale, scale];
    for (let j = 0; j < p.length; j += 3) {
        const a = turn(shape.p[j] * k[0], shape.p[j + 1] * k[1], shape.p[j + 2] * k[2]), b = unit(turn(shape.n[j] / k[0], shape.n[j + 1] / k[1], shape.n[j + 2] / k[2]));
        p[j] = a[0] + x; p[j + 1] = a[1] + y; p[j + 2] = a[2] + z;
        n[j] = b[0]; n[j + 1] = b[1]; n[j + 2] = b[2];
    }
    return { p, n, q: shape.q, i: shape.i };
}

/** The triangles of `s`, each wound the way its corners face. */
function wound({ p, n, i }) {
    const out = i.slice(), at = (a, k) => p[3 * a + k];
    for (let j = 0; j < i.length; j += 3) {
        const [a, b, c] = [i[j], i[j + 1], i[j + 2]], f = cross([0, 1, 2].map((k) => at(b, k) - at(a, k)), [0, 1, 2].map((k) => at(c, k) - at(a, k)));
        let on = 0;
        for (const v of [a, b, c]) on += f[0] * n[3 * v] + f[1] * n[3 * v + 1] + f[2] * n[3 * v + 2];
        if (on < 0) { out[j + 1] = c; out[j + 2] = b; }
    }
    return out;
}

/** A board w x h x d (m) about the origin, its edges rounded by `ease`, its grain along 'x', 'y' or 'z' (by default its longest way). */
export function board(w, h, d, { ease = 0.0015, grain } = {}) {
    const s = empty(), half = [w / 2, h / 2, d / 2], e = Math.min(ease, ...half.map((v) => v * 0.98));
    const first = grain ? 'xyz'.indexOf(grain) : half.indexOf(Math.max(...half)), order = [first, (first + 1) % 3, (first + 2) % 3];
    const at = (p, n) => push(s, p, n, order.map((k) => p[k]));
    const quad = (a, b, c, d2) => {
        // (Whichever way round faces out.)
        const P = (v) => [s.p[3 * v], s.p[3 * v + 1], s.p[3 * v + 2]], A = P(a), B = P(b), C = P(c), f = cross(B.map((x, k) => x - A[k]), C.map((x, k) => x - A[k]));
        const out = f[0] * s.n[3 * a] + f[1] * s.n[3 * a + 1] + f[2] * s.n[3 * a + 2];
        if (out >= 0) s.i.push(a, b, c, a, c, d2); else s.i.push(a, c, b, a, d2, c);
    };
    for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
        const u = (ax + 1) % 3, v = (ax + 2) % 3, n = [0, 0, 0];
        n[ax] = sg;
        const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const p = [0, 0, 0]; p[ax] = sg * half[ax]; p[u] = a * (half[u] - e); p[v] = b * (half[v] - e); return at(p, n); });
        quad(...c);
    }
    if (e > 0) {
        for (let ax = 0; ax < 3; ax++) for (const a of [-1, 1]) for (const b of [-1, 1]) {
            const u = (ax + 1) % 3, v = (ax + 2) % 3, nu = [0, 0, 0], nv = [0, 0, 0];
            nu[u] = a; nv[v] = b;
            const mk = (end, onU) => { const p = [0, 0, 0]; p[ax] = end * (half[ax] - e); p[u] = a * (half[u] - (onU ? 0 : e)); p[v] = b * (half[v] - (onU ? e : 0)); return at(p, onU ? nu : nv); };
            quad(mk(-1, true), mk(1, true), mk(1, false), mk(-1, false));
        }
        for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) {
            const sg = [a, b, c], v = [0, 1, 2].map((k) => { const n = [0, 0, 0]; n[k] = sg[k]; return at([0, 1, 2].map((j) => sg[j] * (half[j] - (j === k ? 0 : e))), n); });
            s.i.push(...(a * b * c > 0 ? v : [v[0], v[2], v[1]]));
        }
    }
    return s;
}

/**
 * Turned on a lathe about y: `line` is [radius, height] from the bottom of its
 * outside to the top (a point on the axis closes an end). Corners sharper than
 * `crease` degrees stay sharp. q is round it, up it, and out from the axis.
 */
export function turned(line, sides = 32, { crease = 32, part = 1 } = {}) {
    const s = empty(), n = line.length;
    const ways = [];
    for (let k = 0; k + 1 < n; k++) { const dr = line[k + 1][0] - line[k][0], dy = line[k + 1][1] - line[k][1], l = Math.hypot(dr, dy) || 1; ways.push([dy / l, -dr / l]); }
    const least = Math.cos(crease * Math.PI / 180), dot = (a, b) => a[0] * b[0] + a[1] * b[1];
    let run = 0;
    for (let k = 0; k + 1 < n; k++) {
        const w = ways[k], a = k > 0 && dot(ways[k - 1], w) > least ? unit([w[0] + ways[k - 1][0], w[1] + ways[k - 1][1]]) : w, b = k + 2 < n && dot(ways[k + 1], w) > least ? unit([w[0] + ways[k + 1][0], w[1] + ways[k + 1][1]]) : w;
        const len = Math.hypot(line[k + 1][0] - line[k][0], line[k + 1][1] - line[k][1]);
        if (len < 1e-9) continue;
        const base = s.p.length / 3, wide = Math.max(line[k][0], line[k + 1][0]);
        for (let j = 0; j <= sides; j++) {
            const t = j / sides * 2 * Math.PI * part, c = Math.cos(t), si = Math.sin(t);
            push(s, [line[k][0] * c, line[k][1], line[k][0] * si], [a[0] * c, a[1], a[0] * si], [t * wide, run, line[k][0]]);
            push(s, [line[k + 1][0] * c, line[k + 1][1], line[k + 1][0] * si], [b[0] * c, b[1], b[0] * si], [t * wide, run + len, line[k + 1][0]]);
        }
        for (let j = 0; j < sides; j++) {
            const v = base + 2 * j;
            if (line[k][0] > 1e-9) s.i.push(v, v + 1, v + 2);
            if (line[k + 1][0] > 1e-9) s.i.push(v + 1, v + 3, v + 2);
        }
        run += len;
    }
    return s;
}
/** A plain rod along y from 0 to h, its ends eased. */
export const rod = (r, h, sides = 20, ease = Math.min(r * 0.2, 0.0006)) => turned([[0, 0], [r - ease, 0], [r, ease], [r, h - ease], [r - ease, h], [0, h]], sides);

/** Wire bent along the points of `line`, `r` thick (or r(t) along it). */
export function wire(line, r, sides = 10, closed = false) {
    const s = empty(), n = line.length, radius = typeof r === 'function' ? r : () => r;
    let e = null, run = 0;
    for (let k = 0; k < n + (closed ? 1 : 0); k++) {
        const at = line[k % n], a = line[closed ? (k + n - 1) % n : Math.max(0, k - 1)], b = line[closed ? (k + 1) % n : Math.min(n - 1, k + 1)], d = unit(b.map((x, j) => x - a[j]));
        const e1 = unit(cross(e ?? (Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), d)), e2 = cross(d, e1), R = radius(k / (n - 1 + (closed ? 1 : 0)));
        e = e2;
        if (k) run += Math.hypot(...at.map((x, j) => x - line[(k - 1) % n][j]));
        for (let j = 0; j <= sides; j++) {
            const t = j / sides * 2 * Math.PI, nn = e1.map((x, m) => x * Math.cos(t) + e2[m] * Math.sin(t));
            push(s, at.map((x, m) => x + nn[m] * R), nn, [run, t * R, R]);
        }
        if (k) for (let j = 0, v = s.p.length / 3 - 2 * (sides + 1); j < sides; j++, v++) s.i.push(v, v + 1, v + sides + 1, v + 1, v + sides + 2, v + sides + 1);
    }
    if (!closed) for (const [from, dir] of [[0, -1], [s.p.length / 3 - sides - 1, 1]]) {
        const at = line[dir < 0 ? 0 : n - 1], d = unit(at.map((x, j) => x - line[dir < 0 ? 1 : n - 2][j])), mid = push(s, at, d, [run, 0, 0]), ring = mid + 1;
        for (let j = 0; j <= sides; j++) push(s, [0, 1, 2].map((m) => s.p[3 * (from + j) + m]), d, [run, 0, 0]);
        for (let j = 0; j < sides; j++) if (dir > 0) s.i.push(mid, ring + j, ring + j + 1); else s.i.push(mid, ring + j + 1, ring + j);
    }
    return s;
}

/**
 * Moulding: `profile`, [out, up] from its foot to its head, run along `line`
 * ([x, z] points on the level), mitred at the corners; out is to the right of
 * the way it runs.
 */
export function moulding(profile, line, { closed = false } = {}) {
    const s = empty(), n = line.length, runs = closed ? n : n - 1;
    const ways = Array.from({ length: runs }, (_, k) => unit([line[(k + 1) % n][0] - line[k][0], line[(k + 1) % n][1] - line[k][1]]));
    // (At a corner it goes out along the mitre.)
    const out = line.map((_, k) => {
        const a = ways[closed ? (k + runs - 1) % runs : Math.max(0, k - 1)], b = ways[Math.min(k, runs - 1)], m = unit([-(a[1] + b[1]), a[0] + b[0]]), c = -a[1] * m[0] + a[0] * m[1];
        return m.map((x) => x / Math.max(c, 0.2));
    });
    let run = 0;
    for (let k = 0; k < runs; k++) {
        const A = line[k], B = line[(k + 1) % n], oa = out[k], ob = out[(k + 1) % n], w = ways[k], side = [-w[1], w[0]], len = Math.hypot(B[0] - A[0], B[1] - A[1]);
        let up = 0;
        for (let j = 0; j + 1 < profile.length; j++) {
            const [o0, y0] = profile[j], [o1, y1] = profile[j + 1], l = Math.hypot(o1 - o0, y1 - y0) || 1, nn = [side[0] * (y1 - y0) / l, -(o1 - o0) / l, side[1] * (y1 - y0) / l];
            const v = [[A, oa, o0, y0, run, up], [B, ob, o0, y0, run + len, up], [B, ob, o1, y1, run + len, up + l], [A, oa, o1, y1, run, up + l]].map(([P, o, r, y, along, over]) => push(s, [P[0] + o[0] * r, y, P[1] + o[1] * r], nn, [along, over, 0]));
            s.i.push(v[0], v[2], v[1], v[0], v[3], v[2]);
            up += l;
        }
        run += len;
    }
    // (Sawn ends.)
    if (!closed) for (const [k, dir] of [[0, -1], [n - 1, 1]]) {
        const w = ways[dir < 0 ? 0 : runs - 1], d = [w[0] * dir, 0, w[1] * dir], tri = triangles([profile.map(([o, y]) => [o, y])]), from = s.p.length / 3;
        for (const [o, y] of profile) push(s, [line[k][0] + out[k][0] * o, y, line[k][1] + out[k][1] * o], d, [0, o, y]);
        for (let j = 0; j < tri.length; j += 3) if (dir > 0) s.i.push(from + tri[j], from + tri[j + 1], from + tri[j + 2]); else s.i.push(from + tri[j], from + tri[j + 2], from + tri[j + 1]);
    }
    return s;
}

const area = (c) => { let a = 0; for (let i = 0, j = c.length - 1; i < c.length; j = i++) a += c[j][0] * c[i][1] - c[i][0] * c[j][1]; return a / 2; };

/** The triangles, anticlockwise, of the outline contours[0] with the rest cut out of it: indices into their points end to end. */
export function triangles(contours) {
    const at = contours.flat(), ring = [];
    let from = 0;
    const rings = contours.map((c, k) => { const r = c.map((_, i) => from + i); from += c.length; return (area(c) > 0) === (k === 0) ? r : r.reverse(); });
    ring.push(...rings[0]);
    const turn = (a, b, c) => (at[b][0] - at[a][0]) * (at[c][1] - at[a][1]) - (at[b][1] - at[a][1]) * (at[c][0] - at[a][0]);
    const right = (r) => Math.max(...r.map((i) => at[i][0]));
    const inside = (a, b, c, p) => turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0;
    // (Each hole is joined to the outline, and to those that have been, by a cut from its rightmost point to the nearest corner it can see.)
    const waiting = new Set(rings.slice(1));
    for (const hole of rings.slice(1).sort((a, b) => right(b) - right(a))) {
        const k = hole.reduce((m, i, j) => (at[i][0] > at[hole[m]][0] ? j : m), 0), [hx, hy] = at[hole[k]];
        waiting.delete(hole);
        const edges = [ring, hole, ...waiting].flatMap((r) => r.map((v, i) => [v, r[(i + 1) % r.length]])), p = hole[k];
        const same = (a, b) => at[a][0] === at[b][0] && at[a][1] === at[b][1];
        // (Where cuts have met at a corner it is in the ring as often: the one is meant that opens on the hole.)
        const opens = (i) => {
            const A = ring[(i + ring.length - 1) % ring.length], B = ring[i], C = ring[(i + 1) % ring.length];
            return turn(A, B, C) > 0 ? turn(A, B, p) > 0 && turn(B, C, p) > 0 : !(turn(C, B, p) >= 0 && turn(B, A, p) >= 0);
        };
        const clear = (v) => edges.every(([a, b]) => {
            const a0 = turn(p, v, a), b0 = turn(p, v, b);
            // (No corner lies on the way there, and no side goes over it.)
            if (a0 === 0 && !same(a, p) && !same(a, v) && (at[a][0] - hx) * (at[a][0] - at[v][0]) + (at[a][1] - hy) * (at[a][1] - at[v][1]) < 0) return false;
            return !(a0 * b0 < 0 && turn(a, b, p) * turn(a, b, v) < 0);
        });
        const far = (i) => Math.hypot(at[ring[i]][0] - hx, at[ring[i]][1] - hy);
        const seen = ring.map((_, i) => i).sort((a, b) => far(a) - far(b)).find((i) => opens(i) && clear(ring[i]));
        if (seen === undefined) throw new Error('a hole outside its outline');
        ring.splice(seen + 1, 0, ...hole.slice(k), ...hole.slice(0, k + 1), ring[seen]);
    }
    const out = [], n = ring.length, next = ring.map((_, i) => (i + 1) % n), prev = ring.map((_, i) => (i + n - 1) % n);
    let left = n, i = 0, idle = 0;
    while (left > 3 && idle <= 2 * left) {
        const a = prev[i], c = next[i], A = ring[a], B = ring[i], C = ring[c], t = turn(A, B, C);
        let ear = t > 1e-16;
        if (ear) for (let j = next[c]; j !== a; j = next[j]) {
            const p = ring[j];
            if (turn(ring[prev[j]], p, ring[next[j]]) > 0) continue;
            const P = at[p];
            if ((P[0] === at[A][0] && P[1] === at[A][1]) || (P[0] === at[B][0] && P[1] === at[B][1]) || (P[0] === at[C][0] && P[1] === at[C][1])) continue;
            if (inside(A, B, C, p)) { ear = false; break; }
        }
        // (A sliver left by a cut is let go; and, if there is no ear, so is whatever is here.)
        if (ear || Math.abs(t) <= 1e-16 || idle > left) {
            if (ear || idle > left) out.push(A, B, C);
            next[a] = c; prev[c] = a; left--; idle = 0; i = next[c];
        } else { i = next[i]; idle++; }
    }
    if (left === 3) out.push(ring[prev[i]], ring[i], ring[next[i]]);
    return out;
}

/** Cut from plate `deep` thick, lying in the plane of x and y with its middle at z = 0: an outline, and holes in it; its edges broken by `ease`. Corners under `crease` degrees are round. */
export function plate(contours, deep, { ease = 0.0002, crease = 40, grain = 'x' } = {}) {
    const s = empty(), cs = contours.map((c, k) => ((area(c) > 0) === (k === 0) ? c : [...c].reverse())), least = Math.cos(crease * Math.PI / 180);
    const q = (x, y, z) => (grain === 'x' ? [x, y, z] : [y, x, z]);
    const outs = cs.map((c) => c.map((p, i) => {
        const a = c[(i + c.length - 1) % c.length], b = c[(i + 1) % c.length], u = unit([p[1] - a[1], a[0] - p[0]]), v = unit([b[1] - p[1], p[0] - b[0]]), m = unit([u[0] + v[0], u[1] + v[1]]), d = Math.max(0.35, m[0] * u[0] + m[1] * u[1]);
        return { u, v, m: [m[0] / d, m[1] / d], soft: u[0] * v[0] + u[1] * v[1] > least };
    }));
    const tri = triangles(cs), half = deep / 2;
    for (const z of [1, -1]) {
        const from = s.p.length / 3;
        cs.forEach((c, k) => c.forEach((p, i) => { const { m } = outs[k][i], x = p[0] - m[0] * ease, y = p[1] - m[1] * ease; push(s, [x, y, z * half], [0, 0, z], q(x, y, z * half)); }));
        for (let j = 0; j < tri.length; j += 3) if (z > 0) s.i.push(from + tri[j], from + tri[j + 1], from + tri[j + 2]); else s.i.push(from + tri[j], from + tri[j + 2], from + tri[j + 1]);
    }
    cs.forEach((c, k) => c.forEach((p, i) => {
        const j = (i + 1) % c.length, a = outs[k][i], b = outs[k][j], na = a.soft ? unit(a.m) : a.v, nb = b.soft ? unit(b.m) : a.v;
        const ring = [[ease, half], [0, half - ease], [0, ease - half], [ease, -half]], ups = [0.7, 0, 0, -0.7], v = [];
        ring.forEach(([o, z], r) => { for (const [P, m, nn] of [[p, a.m, na], [c[j], b.m, nb]]) { const x = P[0] - m[0] * o, y = P[1] - m[1] * o; v.push(push(s, [x, y, z], unit([nn[0], nn[1], ups[r]]), q(x, y, z))); } });
        for (let r = 0; r < 3; r++) { const [A, B, C, D] = [v[2 * r], v[2 * r + 1], v[2 * r + 2], v[2 * r + 3]]; s.i.push(A, C, B, B, C, D); }
    }));
    return s;
}

/** Sheet metal beaten to a shape: at(u, v) is where each of (nu + 1) by (nv + 1) points of it is (u, v 0 to 1); it faces the way u x v does. q is along u, along v. */
export function skin(nu, nv, at) {
    const s = empty(), place = Array.from({ length: nv + 1 }, (_, j) => Array.from({ length: nu + 1 }, (_, i) => at(i / nu, j / nv)));
    const gone = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), along = new Array(nu + 1).fill(0);
    for (let j = 0; j <= nv; j++) {
        let run = 0;
        for (let i = 0; i <= nu; i++) {
            const p = place[j][i], e = 1e-3, u = i / nu, v = j / nv, less = (a, b) => [0, 1, 2].map((k) => a[k] - b[k]);
            const n = cross(less(at(Math.min(1, u + e), Math.min(1 - e, Math.max(e, v))), at(Math.max(0, u - e), Math.min(1 - e, Math.max(e, v)))), less(at(u, Math.min(1, v + e)), at(u, Math.max(0, v - e))));
            if (i) run += gone(p, place[j][i - 1]);
            if (j) along[i] += gone(p, place[j - 1][i]);
            push(s, p, unit(n), [run, along[i], 0]);
            if (i && j) { const a = (j - 1) * (nu + 1) + i - 1, b = a + nu + 1; s.i.push(a, a + 1, b, a + 1, b + 1, b); }
        }
    }
    return s;
}

/** Points round a circle, or an arc of one, for an outline. */
export const ring = (r, n = 24, [x, y] = [0, 0], from = 0, to = 2 * Math.PI) => Array.from({ length: n + (to - from < 6.28 ? 1 : 0) }, (_, i) => { const a = from + (to - from) * i / n; return [x + r * Math.cos(a), y + r * Math.sin(a)]; });
/** An oblong with its corners rounded, for one. */
export const oblong = (w, h, r = 0, n = 5, [x, y] = [0, 0]) => (r <= 0 ? [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]] : [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]].flatMap(([a, b, t]) => ring(r, n, [x + a * (w / 2 - r), y + b * (h / 2 - r)], t * Math.PI / 180, (t + 90) * Math.PI / 180)));

/**
 * A clock wheel's outline: `teeth` of module `m` (m: its pitch circle is
 * teeth * m across), as clockmakers cut them, straight to the pitch circle and
 * coming to a point beyond it; `spokes` crossings between a rim and a hub, and
 * a hole `bore` in radius.
 */
export function wheel(teeth, m, { spokes = 5, rim, hub, bore = 0.001, tip = 1.25, root = 1.45, broad = 0.5 } = {}) {
    const R = teeth * m / 2, a = 2 * Math.PI / teeth, out = [];
    const at = (r, t) => out.push([r * Math.cos(t), r * Math.sin(t)]);
    for (let k = 0; k < teeth; k++) {
        const t = k * a, w = a * broad / 2, low = R - root * m;
        at(low, t - a / 2); at(low, t - w * 1.04); at(R, t - w);
        at(R + 0.62 * tip * m, t - w * 0.66); at(R + tip * m, t - w * 0.16); at(R + tip * m, t + w * 0.16); at(R + 0.62 * tip * m, t + w * 0.66);
        at(R, t + w); at(low, t + w * 1.04);
    }
    const holes = [ring(bore, 16)], inner = (R - root * m) - (rim ?? Math.max(1.6 * m, 0.05 * R)), nave = hub ?? Math.max(0.16 * R, 2.2 * bore);
    if (spokes && inner > nave * 1.6) holes.push(...crossings(inner, nave, spokes, 0.055 * R));
    return [out, ...holes];
}

/** The gaps between `n` spokes, each `wide` (m) and flaring where it meets rim and hub: from radius `nave` to `inner`, its outer side drawn in `fine` steps. */
export function crossings(inner, nave, n, wide, fine = 8) {
    const gaps = [];
    for (let k = 0; k < n; k++) {
        const a0 = (k + 0.5) / n * 2 * Math.PI, half = Math.PI / n, hole = [], flare = (r) => { const t = (r - nave) / (inner - nave); return wide * (0.5 + 0.18 * (1 - t) + 0.5 * Math.max(0, 1 - t / 0.1) ** 2 + 0.6 * Math.max(0, (t - 0.88) / 0.12) ** 2); };
        const side = (sg, r) => a0 + sg * (half - Math.asin(Math.min(0.95, flare(r) / r)));
        const rows = [0, 0.04, 0.1, 0.3, 0.6, 0.85, 0.93, 0.97, 1].map((t) => nave + (inner - nave) * t);
        for (const r of rows) { const t = side(1, r); hole.push([r * Math.cos(t), r * Math.sin(t)]); }
        const o1 = side(1, inner), o0 = side(-1, inner), i0 = side(-1, nave), i1 = side(1, nave);
        for (let j = 1; j < fine; j++) { const t = o1 + (o0 - o1) * j / fine; hole.push([inner * Math.cos(t), inner * Math.sin(t)]); }
        for (const r of [...rows].reverse()) { const t = side(-1, r); hole.push([r * Math.cos(t), r * Math.sin(t)]); }
        for (let j = 1; j < 4; j++) { const t = i0 + (i1 - i0) * j / 4; hole.push([nave * Math.cos(t), nave * Math.sin(t)]); }
        gaps.push(hole);
    }
    return gaps;
}

/** How far on a wheel of `n2` teeth is turned when the one that drives it, of `n1`, is at `a1`, the second lying along `way` from the first. */
export const meshed = (a1, n1, n2, way) => way + Math.PI + Math.PI / n2 - (a1 - way) * n1 / n2;

/** A spiral in the plane of x and y, `turns` from radius r0 to r1, for a spring. */
export const spiral = (r0, r1, turns, per = 28) => Array.from({ length: Math.round(turns * per) + 1 }, (_, i) => { const t = i / per * 2 * Math.PI, r = r0 + (r1 - r0) * i / (turns * per); return [r * Math.cos(t), r * Math.sin(t), 0]; });

/**
 * What shapes are gathered into, one mesh in the end: add(shape, of, { own,
 * at, yaw, ... }) puts one there (put), of matter number `of`, `own` what
 * tells it from others of the same (0 to 1). Its vertices carry, for the
 * hook: uv and colour y where they lie in their piece (q), colour x the
 * matter's number, z `own`, w 1.
 */
export class Gathered {
    constructor() { this.s = empty(); this.c = []; }
    add(shape, of, { own = 0.5, at, ...turn } = {}) {
        const o = at || Object.keys(turn).length ? put(shape, at, turn) : shape, from = this.s.p.length / 3;
        for (const k of ['p', 'n', 'q']) for (const v of o[k]) this.s[k].push(v);
        for (const v of wound(o)) this.s.i.push(v + from);
        for (let j = 0; j < o.q.length; j += 3) this.c.push(of, o.q[j + 2], own, 1);
        return this;
    }
    get count() { return this.s.p.length / 3; }
    mesh() {
        const { p, n, q, i } = this.s, uvs = new Float32Array(p.length / 3 * 2);
        for (let j = 0; j < uvs.length / 2; j++) { uvs[2 * j] = q[3 * j]; uvs[2 * j + 1] = q[3 * j + 1]; }
        return new Mesh({ positions: new Float32Array(p), normals: new Float32Array(n), uvs, colors: new Float32Array(this.c), indices: new Uint32Array(i) });
    }
}
