// join.js — shapes that lie over one another, made one outline.
//
//   import { join } from '/lib/type/join.js';
//   const outline = join([contourA, contourB]);      // [[x, y], ...] each; clockwise fills, the other way cuts
//
// What is filled (by winding, as a font fills) stays the same; only its edge is left.
// Pieces drawn over each other are each smoothed at their own edge, which shows
// as nicks along a stem. Edges that lie along one another, as a foot's and its stem's
// do, are common in letters, and are one edge here.
const FINE = 32, near = 2 / FINE;   // places are kept to 1/32 of a unit
const fix = (v) => Math.round(v * FINE) / FINE;

/** Which edges are at a height: `at(y)` all that could be there, `from(y0, y1)` the numbers, in order, of all that could be between. */
const BAND = 16;
function bands(edges) {
    const rows = new Map(), seen = new Int32Array(edges.length).fill(-1), none = []; let asked = 0;
    edges.forEach(([, ay, , by], i) => { for (let k = Math.floor(Math.min(ay, by) / BAND), e = Math.floor(Math.max(ay, by) / BAND); k <= e; k++) { let r = rows.get(k); if (!r) rows.set(k, r = { edges: [], numbers: [] }); r.edges.push(edges[i]); r.numbers.push(i); } });
    return {
        at: (y) => rows.get(Math.floor(y / BAND))?.edges ?? none,
        from(y0, y1) { const out = []; asked++; for (let k = Math.floor(y0 / BAND), e = Math.floor(y1 / BAND); k <= e; k++) for (const i of rows.get(k)?.numbers ?? none) if (seen[i] !== asked) { seen[i] = asked; out.push(i); } return out.sort((a, b) => a - b); },
    };
}

function winding(rows, x, y) {
    let w = 0;
    for (const [ax, ay, bx, by] of rows.at(y)) if ((ay > y) !== (by > y) && ax + (y - ay) / (by - ay) * (bx - ax) > x) w += by > ay ? 1 : -1;
    return w;
}

/** One attempt: the outline, or null when it does not close (edges that all but lie along one another). */
function attempt(contours) {
    // Places next to one another are one place.
    const known = new Map(), place = (x, y) => {
        const i = Math.round(x * 8), j = Math.round(y * 8);
        for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) for (const p of known.get(u + ',' + v) ?? []) if (Math.hypot(p[0] - x, p[1] - y) < near) return p;
        const p = [fix(x), fix(y)], k = Math.round(p[0] * 8) + ',' + Math.round(p[1] * 8);
        if (!known.has(k)) known.set(k, []);
        known.get(k).push(p);
        return p;
    };
    const edges = [];
    for (const c of contours) for (let i = 0; i < c.length; i++) {
        const [a, b] = [c[i], c[(i + 1) % c.length]], e = [...place(...a), ...place(...b)];
        if (e[0] !== e[2] || e[1] !== e[3]) edges.push(e);
    }
    // Every edge cut wherever another meets it.
    const pieces = new Map(), rows = bands(edges);
    for (let i = 0; i < edges.length; i++) {
        const [ax, ay, bx, by] = edges[i], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), at = [];
        const [x0, x1, y0, y1] = [Math.min(ax, bx) - near, Math.max(ax, bx) + near, Math.min(ay, by) - near, Math.max(ay, by) + near];
        for (const j of rows.from(y0, y1)) {
            if (i === j) continue;
            const [cx, cy, ex, ey] = edges[j];
            if (Math.max(cx, ex) < x0 || Math.min(cx, ex) > x1 || Math.max(cy, ey) < y0 || Math.min(cy, ey) > y1) continue;
            // An end of the other on this one,
            for (const [px, py] of [[cx, cy], [ex, ey]]) { const t = ((px - ax) * dx + (py - ay) * dy) / (l * l); if (t > 0 && t < 1 && Math.abs((px - ax) * dy - (py - ay) * dx) / l < near) at.push([t, px, py]); }
            // or the two crossing (worked out the same way round for both, so that both are cut at one place).
            const [p, q] = i < j ? [edges[i], edges[j]] : [edges[j], edges[i]], [ux, uy, vx, vy] = [p[2] - p[0], p[3] - p[1], q[2] - q[0], q[3] - q[1]], k = ux * vy - uy * vx;
            if (Math.abs(k) < 1e-9) continue;
            const s = ((q[0] - p[0]) * vy - (q[1] - p[1]) * vx) / k, r = ((q[0] - p[0]) * uy - (q[1] - p[1]) * ux) / k;
            if (s <= 0 || s >= 1 || r <= 0 || r >= 1) continue;
            const [x, y] = place(p[0] + ux * s, p[1] + uy * s);
            at.push([((x - ax) * dx + (y - ay) * dy) / (l * l), x, y]);
        }
        at.sort((a, b) => a[0] - b[0]);
        let from = [ax, ay];
        for (const [, x, y] of [...at, [1, bx, by]]) {
            if (x === from[0] && y === from[1]) continue;
            const key = from[0] < x || (from[0] === x && from[1] < y) ? `${from[0]},${from[1]},${x},${y}` : `${x},${y},${from[0]},${from[1]}`;
            if (!pieces.has(key)) pieces.set(key, [from[0], from[1], x, y]);
            from = [x, y];
        }
    }
    // Those with ink on one side only are the edge; the ink goes on the right.
    const out = new Map(), put = (ax, ay, bx, by) => { const k = ax + ',' + ay; if (!out.has(k)) out.set(k, []); out.get(k).push([ax, ay, bx, by]); };
    for (const [ax, ay, bx, by] of pieces.values()) {
        const l = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / l * 0.02, ny = (bx - ax) / l * 0.02, mx = (ax + bx) / 2 + 1.7e-5, my = (ay + by) / 2 + 2.3e-5;
        const left = winding(rows, mx + nx, my + ny) !== 0, right = winding(rows, mx - nx, my - ny) !== 0;
        if (left !== right) { if (right) put(ax, ay, bx, by); else put(bx, by, ax, ay); }
    }
    const loops = [];
    for (const list of out.values()) while (list.length) {
        let e = list.pop(); const loop = [[e[0], e[1]]], start = e[0] + ',' + e[1];
        for (;;) {
            const k = e[2] + ',' + e[3]; if (k === start) break;
            const next = out.get(k); loop.push([e[2], e[3]]);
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
