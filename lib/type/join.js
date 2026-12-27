// join.js — shapes that lie over one another, made one outline.
//
//   import { join } from '/lib/type/join.js';
//   const outline = join([contourA, contourB]);      // [[x, y], ...] each; clockwise fills, the other way cuts
//
// What is filled (by winding, as a font fills) stays the same; only its edge is left.
// Pieces drawn over each other are each smoothed at their own edge, which shows
// as nicks along a stem. Edges that lie along one another, as a foot's and its stem's
// do, are common in letters, and are one edge here.
const FINE = 32, near = 2 / FINE, BAND = 16;   // places are kept to 1/32 of a unit
const fix = (v) => Math.round(v * FINE) / FINE;

/** One attempt: the outline, or null when it does not close (edges that all but lie along one another). */
function attempt(contours) {
    // Places next to one another are one place, known by its number: X and Y are where it is.
    const X = [], Y = [], known = new Map(), cell = (i, j) => i * 262144 + j, place = (x, y) => {
        const i = Math.round(x * 8), j = Math.round(y * 8);
        for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) { const here = known.get(cell(u, v)); if (here) for (let n = 0; n < here.length; n++) { const p = here[n]; if (Math.hypot(X[p] - x, Y[p] - y) < near) return p; } }
        const p = X.length, px = fix(x), py = fix(y), k = cell(Math.round(px * 8), Math.round(py * 8)), here = known.get(k); X.push(px); Y.push(py);
        if (here) here.push(p); else known.set(k, [p]);
        return p;
    };
    const A = [], B = [];                       // the edges, from A to B
    for (const c of contours) { const at = c.map((p) => place(p[0], p[1])); for (let i = 0; i < at.length; i++) { const b = at[i + 1 < at.length ? i + 1 : 0]; if (at[i] !== b) { A.push(at[i]); B.push(b); } } }
    // Which edges there are at each height, so that nobody looks at them all.
    const rows = new Map(), seen = new Int32Array(A.length).fill(-1), row = (y) => Math.floor(y / BAND);
    for (let i = 0; i < A.length; i++) { const y0 = Y[A[i]], y1 = Y[B[i]]; for (let k = row(Math.min(y0, y1)), e = row(Math.max(y0, y1)); k <= e; k++) { const r = rows.get(k); if (r) r.push(i); else rows.set(k, [i]); } }
    const winding = (x, y) => {
        const r = rows.get(row(y)); let w = 0; if (!r) return 0;
        for (let n = 0; n < r.length; n++) { const i = r[n], ay = Y[A[i]], by = Y[B[i]]; if ((ay > y) !== (by > y)) { const ax = X[A[i]]; if (ax + (y - ay) / (by - ay) * (X[B[i]] - ax) > x) w += by > ay ? 1 : -1; } }
        return w;
    };
    // Every edge cut wherever another meets it.
    const from = [], to = [], had = new Set();
    for (let i = 0; i < A.length; i++) {
        const a = A[i], b = B[i], ax = X[a], ay = Y[a], bx = X[b], by = Y[b], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), at = [], others = [];
        const x0 = Math.min(ax, bx) - near, x1 = Math.max(ax, bx) + near, y0 = Math.min(ay, by) - near, y1 = Math.max(ay, by) + near;
        for (let k = row(y0), e = row(y1); k <= e; k++) { const r = rows.get(k); if (r) for (let n = 0; n < r.length; n++) { const j = r[n]; if (j === i || seen[j] === i) continue; seen[j] = i; const c = A[j], d = B[j]; if (Math.max(X[c], X[d]) < x0 || Math.min(X[c], X[d]) > x1 || Math.max(Y[c], Y[d]) < y0 || Math.min(Y[c], Y[d]) > y1) continue; others.push(j); } }
        if (others.length > 1) others.sort((p, q) => p - q);
        for (let n = 0; n < others.length; n++) {
            const j = others[n];
            // An end of the other on this one,
            for (let q = 0; q < 2; q++) { const p = q ? B[j] : A[j], px = X[p] - ax, py = Y[p] - ay, t = (px * dx + py * dy) / (l * l); if (t > 0 && t < 1 && Math.abs(px * dy - py * dx) / l < near) at.push([t, p]); }
            // or the two crossing (worked out the same way round for both, so that both are cut at one place).
            const p = i < j ? i : j, q = i < j ? j : i, px = X[A[p]], py = Y[A[p]], ux = X[B[p]] - px, uy = Y[B[p]] - py, vx = X[B[q]] - X[A[q]], vy = Y[B[q]] - Y[A[q]], k = ux * vy - uy * vx;
            if (Math.abs(k) < 1e-9) continue;
            const wx = X[A[q]] - px, wy = Y[A[q]] - py, s = (wx * vy - wy * vx) / k, r = (wx * uy - wy * ux) / k;
            if (s <= 0 || s >= 1 || r <= 0 || r >= 1) continue;
            const z = place(px + ux * s, py + uy * s);
            at.push([((X[z] - ax) * dx + (Y[z] - ay) * dy) / (l * l), z]);
        }
        if (at.length > 1) at.sort((p, q) => p[0] - q[0]);
        for (let n = 0, was = a; n <= at.length; n++) {
            const z = n < at.length ? at[n][1] : b; if (z === was) continue;
            const key = was < z ? was * 1048576 + z : z * 1048576 + was;
            if (!had.has(key)) { had.add(key); from.push(was); to.push(z); }
            was = z;
        }
    }
    // Those with ink on one side only are the edge; the ink goes on the right.
    const out = new Map(), put = (a, b) => { const e = [X[a], Y[a], X[b], Y[b], b], list = out.get(a); if (list) list.push(e); else out.set(a, [e]); };
    for (let i = 0; i < from.length; i++) {
        const a = from[i], b = to[i], ax = X[a], ay = Y[a], bx = X[b], by = Y[b], l = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / l * 0.02, ny = (bx - ax) / l * 0.02, mx = (ax + bx) / 2 + 1.7e-5, my = (ay + by) / 2 + 2.3e-5;
        const left = winding(mx + nx, my + ny) !== 0, right = winding(mx - nx, my - ny) !== 0;
        if (left !== right) { if (right) put(a, b); else put(b, a); }
    }
    const loops = [];
    for (const [start, list] of out) while (list.length) {
        let e = list.pop(); const loop = [[e[0], e[1]]];
        for (;;) {
            if (e[4] === start) break;
            const next = out.get(e[4]); loop.push([e[2], e[3]]);
            if (!next?.length) return null;
            // Where shapes only touch, keep to the ink: the sharpest turn right.
            const way = Math.atan2(e[3] - e[1], e[2] - e[0]); let best = 0, least = Infinity;
            next.forEach((n, i) => { let t = Math.atan2(n[3] - n[1], n[2] - n[0]) - way; while (t <= -Math.PI) t += 2 * Math.PI; while (t > Math.PI) t -= 2 * Math.PI; if (t < least) { least = t; best = i; } });
            e = next.splice(best, 1)[0];
        }
        // Splinters go, and places closer together than anything drawn.
        const c = loop.filter((p, i) => { const q = loop[(i + loop.length - 1) % loop.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.35; });
        const size = Math.abs(c.reduce((s, [x, y], i) => { const [u, v] = c[(i + 1) % c.length]; return s + x * v - u * y; }, 0) / 2);
        if (c.length > 2 && size > 6) loops.push(c);
    }
    return loops;
}

export function join(contours) {
    for (let k = 0; k < 6; k++) {
        // Moved a few hundredths apart, edges that would not settle do.
        const done = attempt(k ? contours.map((c, i) => c.map(([x, y]) => [x + k * 0.043 * ((i * 7) % 5 - 2), y + k * 0.037 * ((i * 3) % 5 - 2)])) : contours);
        if (done) return done;
    }
    throw new Error(`join: ${contours.length} contours do not make an outline that closes`);
}
