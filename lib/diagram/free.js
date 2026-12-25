// lib/diagram/free.js — layouts without a direction: stress (every distance on
// the page as near as can be to the distance along the edges), force, a circle, and
// packing. Groups are laid out by themselves and are then one box, at any depth.

import { pack } from "./pack.js";
import { components } from "./rank.js";
import { random } from "./geometry.js";

/** Lays out a Model by `kind`: 'stress', 'force', 'circle' or 'pack'. Gives `{ boxes, w, h }`; its edges are route.js's. */
export function free(m, o, kind) {
    const inside = new Map([[null, []]]);
    for (const g of m.groups.values()) inside.set(g.id, []);
    for (const n of m.nodes.values()) inside.get(n.group ?? null).push({ id: n.id, n });
    for (const g of m.groups.values()) inside.get(g.parent ?? null).push({ id: g.id, g });
    const level = (id) => {
        const items = inside.get(id), subs = items.map((c) => (c.g ? level(c.id) : null)), at = new Map(items.map((c, i) => [c.id, i])), edges = [];
        const up = (x) => { for (const y of [x, ...m.chain(x)]) if (at.has(y)) return at.get(y); return -1; };
        for (const e of m.edges) { const a = up(e.from), b = up(e.to); if (a >= 0 && b >= 0 && a !== b) edges.push([a, b, e]); }
        const boxes = items.map((c, i) => { const p = o.prev && o.prev.get(c.id); return { id: c.id, w: subs[i] ? subs[i].w : c.n.w, h: subs[i] ? subs[i].h : c.n.h, prev: p || null }; });
        const group = id == null ? null : m.groups.get(id), at0 = arrange(boxes, edges, o, kind, group), out = [];
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        boxes.forEach((b, i) => { const [x, y] = at0[i]; x0 = Math.min(x0, x - b.w / 2); y0 = Math.min(y0, y - b.h / 2); x1 = Math.max(x1, x + b.w / 2); y1 = Math.max(y1, y + b.h / 2); });
        if (!boxes.length) x0 = y0 = x1 = y1 = 0;
        const title = group && group.title, pad = group ? o.pad : 0, top = pad + (title ? title.h : 0), w = Math.max(x1 - x0 + 2 * pad, title ? title.w + 2 * pad : 0), dx = (w - (x1 - x0)) / 2 - x0, dy = top - y0;
        boxes.forEach((b, i) => {
            const x = at0[i][0] - b.w / 2 + dx, y = at0[i][1] - b.h / 2 + dy;
            if (subs[i]) for (const s of subs[i].boxes) out.push({ ...s, x: s.x + x, y: s.y + y }); else out.push({ id: b.id, x, y, w: b.w, h: b.h });
        });
        const h = y1 - y0 + top + pad;
        if (group) out.unshift({ id, group: true, x: 0, y: 0, w, h });
        return { boxes: out, w, h };
    };
    return level(null);
}

/** The middles of boxes. */
function arrange(boxes, edges, o, kind, group) {
    const n = boxes.length;
    if (!n) return [];
    if (kind === 'pack') {
        const p = pack(boxes, { gap: o.gap.node, aspect: group ? 1.5 : o.aspect, columns: (group ? group.columns : o.columns) || 0 });
        return p.at.map(([x, y], i) => [x + boxes[i].w / 2, y + boxes[i].h / 2]);
    }
    const parts = components(n, edges), out = new Array(n);
    // Parts are packed, but where they stood before they stay.
    const stay = boxes.some((b) => b.prev) && parts.count > 1, done = [];
    for (let k = 0; k < parts.count; k++) {
        const who = [];
        for (let i = 0; i < n; i++) if (parts.of[i] === k) who.push(i);
        const name = new Map(who.map((i, j) => [i, j])), bs = who.map((i) => boxes[i]), es = edges.filter((e) => name.has(e[0])).map(([a, b, e]) => [name.get(a), name.get(b), e]);
        const pts = who.length === 1 ? [bs[0].prev ? bs[0].prev.slice() : [0, 0]] : kind === 'circle' ? circle(bs, es, o) : kind === 'force' || who.length > 420 ? force(bs, es, o) : stress(bs, es, o);
        if (kind !== 'circle') apart(bs, pts, o.gap.node * 0.8);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        pts.forEach(([x, y], j) => { x0 = Math.min(x0, x - bs[j].w / 2); y0 = Math.min(y0, y - bs[j].h / 2); x1 = Math.max(x1, x + bs[j].w / 2); y1 = Math.max(y1, y + bs[j].h / 2); });
        done.push({ who, pts, x: x0, y: y0, w: x1 - x0, h: y1 - y0, kept: bs.some((b) => b.prev) });
    }
    if (stay) {
        const blocks = done.map((d) => ({ w: d.w, h: d.h })), pts = done.map((d) => [d.x + d.w / 2, d.y + d.h / 2]);
        // A new part begins at the right of what was there.
        const right = Math.max(...done.filter((d) => d.kept).map((d) => d.x + d.w));
        done.forEach((d, i) => { if (!d.kept) pts[i] = [right + o.gap.node + d.w / 2, d.y + d.h / 2]; });
        apart(blocks, pts, o.gap.node);
        done.forEach((d, i) => d.who.forEach((v, j) => { out[v] = [d.pts[j][0] + pts[i][0] - d.x - d.w / 2, d.pts[j][1] + pts[i][1] - d.y - d.h / 2]; }));
        return out;
    }
    const p = pack(done, { gap: o.gap.node * 1.6, aspect: o.aspect });
    done.forEach((d, i) => d.who.forEach((v, j) => { out[v] = [d.pts[j][0] - d.x + p.at[i][0], d.pts[j][1] - d.y + p.at[i][1]]; }));
    return out;
}

const reach = (b) => (b.w + b.h) / 4;
const wants = (a, b, e, o) => reach(a) + reach(b) + o.gap.layer * 0.9 * (e && e.length ? e.length : 1) + (e && e.block ? e.block.w * 0.5 : 0);

// --- stress ----------------------------------------------------------------------------------------

function distances(boxes, edges, o) {
    const n = boxes.length, near = boxes.map(() => []), D = new Float64Array(n * n).fill(Infinity);
    for (const [a, b, e] of edges) { const l = wants(boxes[a], boxes[b], e, o); near[a].push([b, l]); near[b].push([a, l]); }
    for (let s = 0; s < n; s++) {
        const at = s * n, done = new Uint8Array(n);
        D[at + s] = 0;
        for (let k = 0; k < n; k++) {
            let u = -1;
            for (let i = 0; i < n; i++) if (!done[i] && D[at + i] < Infinity && (u < 0 || D[at + i] < D[at + u])) u = i;
            if (u < 0) break;
            done[u] = 1;
            for (const [v, l] of near[u]) if (D[at + u] + l < D[at + v]) D[at + v] = D[at + u] + l;
        }
    }
    return D;
}

/** The first two axes of classical scaling: a good place to begin. */
function scaling(D, n) {
    const B = new Float64Array(n * n), row = new Float64Array(n), rnd = random(7), axes = [];
    let all = 0;
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) row[i] += D[i * n + j] ** 2; row[i] /= n; all += row[i] / n; }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) B[i * n + j] = -0.5 * (D[i * n + j] ** 2 - row[i] - row[j] + all);
    for (let k = 0; k < 2; k++) {
        let v = Float64Array.from({ length: n }, () => rnd() - 0.5), size = 0;
        for (let it = 0; it < 60; it++) {
            for (const a of axes) { let d = 0; for (let i = 0; i < n; i++) d += v[i] * a.v[i]; for (let i = 0; i < n; i++) v[i] -= d * a.v[i]; }
            const w = new Float64Array(n);
            for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += B[i * n + j] * v[j]; w[i] = s; }
            size = Math.hypot(...w) || 1e-9;
            for (let i = 0; i < n; i++) w[i] /= size;
            v = w;
        }
        axes.push({ v, s: Math.sqrt(size) });
    }
    return Array.from({ length: n }, (_, i) => [axes[0].v[i] * axes[0].s + (rnd() - 0.5), axes[1].v[i] * axes[1].s + (rnd() - 0.5)]);
}

/** Where nodes begin that were there before, and where new ones do: by their neighbours. */
function begin(boxes, edges, else_) {
    if (!boxes.some((b) => b.prev)) return else_();
    const pts = boxes.map((b) => (b.prev ? b.prev.slice() : null)), rnd = random(3);
    for (let pass = 0; pass < boxes.length && pts.includes(null); pass++) boxes.forEach((b, i) => {
        if (pts[i]) return;
        const q = edges.filter((e) => (e[0] === i && pts[e[1]]) || (e[1] === i && pts[e[0]])).map((e) => pts[e[0] === i ? e[1] : e[0]]);
        if (!q.length) return;
        // Beside its neighbours, on the side away from the middle of everything.
        const c = [0, 1].map((k) => q.reduce((a, p) => a + p[k], 0) / q.length), known = pts.filter(Boolean), g = [0, 1].map((k) => known.reduce((a, p) => a + p[k], 0) / known.length), dx = c[0] - g[0] + rnd() - 0.5, dy = c[1] - g[1] + rnd() - 0.5, l = Math.hypot(dx, dy) || 1;
        pts[i] = [c[0] + (dx / l) * 90, c[1] + (dy / l) * 90];
    });
    return pts.map((p) => p || [rnd() * 100, rnd() * 100]);
}

function stress(boxes, edges, o) {
    const n = boxes.length, D = distances(boxes, edges, o), pts = begin(boxes, edges, () => scaling(D, n)), had = boxes.some((b) => b.prev);
    for (let it = 0; it < 160; it++) {
        let moved = 0;
        for (let i = 0; i < n; i++) {
            let sx = 0, sy = 0, sum = 0;
            for (let j = 0; j < n; j++) {
                if (i === j) continue;
                const d = D[i * n + j], w = 1 / (d * d), dx = pts[i][0] - pts[j][0], dy = pts[i][1] - pts[j][1], l = Math.hypot(dx, dy) || 1e-3;
                sx += w * (pts[j][0] + (d * dx) / l); sy += w * (pts[j][1] + (d * dy) / l); sum += w;
            }
            // What was there before holds on to its place, four times as hard as all else pulls.
            if (had && boxes[i].prev) { const w = sum * 4; sx += w * boxes[i].prev[0]; sy += w * boxes[i].prev[1]; sum += w; }
            const x = sx / sum, y = sy / sum;
            moved += Math.abs(x - pts[i][0]) + Math.abs(y - pts[i][1]);
            pts[i][0] = x; pts[i][1] = y;
        }
        if (moved / n < 0.05) break;
    }
    return pts;
}

// --- force -------------------------------------------------------------------------------------------

function force(boxes, edges, o) {
    const n = boxes.length, k = o.gap.layer + 2 * boxes.reduce((a, b) => a + reach(b), 0) / n, had = boxes.some((b) => b.prev);
    const pts = begin(boxes, edges, () => Array.from({ length: n }, (_, i) => { const r = k * 0.6 * Math.sqrt(i + 0.5), a = i * 2.39996; return [r * Math.cos(a), r * Math.sin(a)]; }));
    const cell = 3 * k, steps = had ? 60 : n > 1500 ? 120 : 260;
    let heat = had ? k * 0.3 : k * Math.sqrt(n) * 0.25;
    const F = new Float64Array(2 * n);
    for (let it = 0; it < steps; it++) {
        F.fill(0);
        const grid = new Map();
        pts.forEach(([x, y], i) => { const key = Math.floor(x / cell) * 65536 + Math.floor(y / cell); if (!grid.has(key)) grid.set(key, []); grid.get(key).push(i); });
        let cx = 0, cy = 0;
        for (const [x, y] of pts) { cx += x / n; cy += y / n; }
        for (let i = 0; i < n; i++) {
            const [x, y] = pts[i], gx = Math.floor(x / cell), gy = Math.floor(y / cell);
            for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of grid.get((gx + u) * 65536 + gy + v) || []) {
                if (j === i) continue;
                const dx = x - pts[j][0] || (i < j ? 0.1 : -0.1), dy = y - pts[j][1] || 0.05, l2 = dx * dx + dy * dy, f = (k * k) / l2;
                if (l2 < cell * cell) { F[2 * i] += dx * f; F[2 * i + 1] += dy * f; }
            }
            F[2 * i] -= (x - cx) * 0.03; F[2 * i + 1] -= (y - cy) * 0.03;
        }
        for (const [a, b, e] of edges) {
            const dx = pts[a][0] - pts[b][0], dy = pts[a][1] - pts[b][1], l = Math.hypot(dx, dy) || 1e-3, f = l / wants(boxes[a], boxes[b], e, o);
            F[2 * a] -= dx * f; F[2 * a + 1] -= dy * f; F[2 * b] += dx * f; F[2 * b + 1] += dy * f;
        }
        for (let i = 0; i < n; i++) { const l = Math.hypot(F[2 * i], F[2 * i + 1]) || 1, s = (Math.min(l, heat) / l) * (had && boxes[i].prev ? 0.2 : 1); pts[i][0] += F[2 * i] * s; pts[i][1] += F[2 * i + 1] * s; }
        heat = Math.max(heat * 0.97, 0.5);
    }
    return pts;
}

/** Round a circle, in an order that keeps neighbours together and crosses little. */
function circle(boxes, edges) {
    const n = boxes.length, near = boxes.map(() => []);
    for (const [a, b] of edges) { near[a].push(b); near[b].push(a); }
    const order = [], seen = new Uint8Array(n);
    // Each next is the one with the most neighbours already placed.
    for (let k = 0; k < n; k++) {
        let best = -1, most = -Infinity;
        for (let i = 0; i < n; i++) { if (seen[i]) continue; const q = near[i].filter((j) => seen[j]).length * 100 - near[i].length + (order.length && near[i].includes(order[order.length - 1]) ? 150 : 0); if (q > most) { most = q; best = i; } }
        seen[best] = 1; order.push(best);
    }
    const gap = 26, round = boxes.reduce((a, b) => a + Math.max(b.w * 0.8, b.h) + gap, 0), pts = [];
    let r = Math.max(round / (2 * Math.PI), 60);
    for (let tries = 0; tries < 40; tries++, r *= 1.06) {
        order.forEach((v, i) => { const a = (i / n) * 2 * Math.PI - Math.PI / 2; pts[v] = [r * 1.15 * Math.cos(a), r * Math.sin(a)]; });
        if (!order.some((v, i) => { const w = order[(i + 1) % n], p = boxes[v], q = boxes[w]; return n > 1 && Math.abs(pts[v][0] - pts[w][0]) < (p.w + q.w) / 2 + 14 && Math.abs(pts[v][1] - pts[w][1]) < (p.h + q.h) / 2 + 14; })) break;
    }
    return pts;
}

/** Moves boxes apart until each has `gap` round it, by the shorter way each time. */
export function apart(boxes, pts, gap) {
    const n = boxes.length, idx = Array.from({ length: n }, (_, i) => i);
    const widest = boxes.reduce((a, b) => Math.max(a, b.w), 0) + gap;
    for (let it = 0; it < 400; it++) {
        let any = false;
        idx.sort((a, b) => pts[a][0] - pts[b][0] || a - b);
        for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
            const i = idx[p], j = idx[q], dx = pts[j][0] - pts[i][0], dy = pts[j][1] - pts[i][1];
            if (dx > widest + 1) break;
            const ox = (boxes[i].w + boxes[j].w) / 2 + gap - Math.abs(dx), oy = (boxes[i].h + boxes[j].h) / 2 + gap - Math.abs(dy);
            if (ox <= 0.01 || oy <= 0.01) continue;
            any = true;
            if (ox < oy) { const s = ((dx < 0 ? -1 : 1) * (ox + 0.02)) / 2; pts[i][0] -= s; pts[j][0] += s; } else { const s = ((dy < 0 ? -1 : 1) * (oy + 0.02)) / 2; pts[i][1] -= s; pts[j][1] += s; }
        }
        if (!any) return true;
    }
    return false;
}
