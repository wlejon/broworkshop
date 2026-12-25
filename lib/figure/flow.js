// lib/figure/flow.js — things joined to things: sankey, chord, network, tree,
// treemap. Links are rows of { source, target, value }; hierarchies are rows
// with a `path` ('a/b/c') or an `id` and its `parent`.

import { band } from "./data.js";
import { def } from "./marks.js";
import { Path } from "./list.js";
import { CATEGORICAL, inkOn, mix } from "./color.js";
import { say } from "./scales.js";
import { textIn } from "./draw.js";
import { placeLabels, textWidth } from "./text.js";

/** Rows as links between numbered nodes; rows of one pair are summed. */
function graph(env, merge = true) {
    const { o, t } = env, s = env.ch('source', o.source ?? 'source'), d = env.ch('target', o.target ?? 'target'), ref = o.value ?? (t.has('value') ? 'value' : null), v = ref != null ? env.ch('value', ref) : null;
    const names = [], at = new Map(), node = (k) => { if (!at.has(k)) { at.set(k, names.length); names.push(k); } return at.get(k); };
    const links = [], pairs = new Map();
    for (let i = 0; i < t.n; i++) {
        if (s.values[i] == null || d.values[i] == null) continue;
        const a = node(s.values[i]), b = node(d.values[i]), w = v ? v.values[i] : 1, k = a + ',' + b;
        if (!(w > 0)) continue;
        if (merge && pairs.has(k)) { const l = pairs.get(k); l.v += w; l.from.push(i); } else { const l = { a, b, v: w, from: [i] }; pairs.set(k, l); links.push(l); }
    }
    return { names: names.map(String), keys: names, links, label: v ? v.label : 'links' };
}

/** Colours for nodes: the option's map or function, else the palette in turn. */
function nodeColor(env, names) {
    const c = env.o.colors, pal = CATEGORICAL[env.theme.dark ? 'dark' : 'light'];
    return names.map((n, i) => (typeof c === 'function' ? c(n) : c && c[n]) || (env.paint ? env.paint : pal[i % pal.length]));
}

const linkTip = (g) => [{ label: 'from', values: g.links.map((l) => g.names[l.a]) }, { label: 'to', values: g.links.map((l) => g.names[l.b]) }, { label: g.label || 'value', values: g.links.map((l) => l.v) }];

/** A second layer, for the tooltips of nodes beside those of links. */
const nodes = (env, g, values, label) => env.layer('own', g.names.length, { legend: false, tip: [{ label: 'node', values: g.names }, { label, values }], draw() {} });

// --- sankey ------------------------------------------------------------------------------------

/** sankey({ source, target, value, colors, align: 'justify' | 'left' }): flows between columns, as wide as their values. */
export const sankey = def('sankey', (env) => {
    const { o, theme: th } = env, g = graph(env), n = g.names.length, out = Array.from({ length: n }, () => []), into = Array.from({ length: n }, () => []);
    g.links.forEach((l) => { out[l.a].push(l); into[l.b].push(l); });
    // A node's column is the longest way to it; a ring of flows has none.
    const col = new Int32Array(n), wait = into.map((l) => l.length), queue = [];
    for (let i = 0; i < n; i++) if (!wait[i]) queue.push(i);
    for (let q = 0; q < queue.length; q++) for (const l of out[queue[q]]) { col[l.b] = Math.max(col[l.b], col[l.a] + 1); if (--wait[l.b] === 0) queue.push(l.b); }
    if (queue.length < n) throw new Error(`figure: sankey() needs flows that never come back, and ${g.names.filter((_, i) => wait[i] > 0).slice(0, 4).join(', ')} are in a ring; chord() shows those`);
    const cols = Math.max(0, ...col) + 1;
    if (o.align !== 'left') for (let i = 0; i < n; i++) if (!out[i].length) col[i] = cols - 1;
    const sum = (ls) => ls.reduce((s, l) => s + l.v, 0), size = Float64Array.from({ length: n }, (_, i) => Math.max(sum(out[i]), sum(into[i]))), colors = nodeColor(env, g.names);
    const lay = env.layer('own', g.links.length, { legend: false, tip: linkTip(g), values: g.links.map((l) => l.v), names: g.names, sizes: size, members: env.behind(g.links.map((l) => l.from)), draw(p) {
        const T = th.text, W = Math.max(T * 0.9, 8), side = Math.min(p.box.w * 0.22, Math.max(...g.names.filter((_, i) => col[i] === cols - 1).map((s) => textWidth(s, T))) + T * 0.8), step = (p.box.w - W - side) / Math.max(1, cols - 1);
        const by = Array.from({ length: cols }, (_, c) => Array.from({ length: n }, (_, i) => i).filter((i) => col[i] === c)), most = Math.max(...by.map((b) => b.length)), gap = Math.min(T * 1.3, (p.box.h * 0.5) / Math.max(1, most - 1));
        const ky = Math.min(...by.filter((b) => b.length).map((b) => (p.box.h - gap * (b.length - 1)) / b.reduce((s, i) => s + size[i], 0))), h = size.map((s) => Math.max(1, s * ky)), y = new Float64Array(n);
        for (const b of by) { let q = p.box.y; for (const i of b) { y[i] = q; q += h[i] + gap; } }
        // Each node drifts to where its flows come from and go to, and its column makes room.
        const settle = (b) => {
            b.sort((a, c) => y[a] - y[c]);
            let q = p.box.y;
            for (const i of b) { y[i] = Math.max(y[i], q); q = y[i] + h[i] + gap; }
            q = p.box.y + p.box.h;
            for (let k = b.length - 1; k >= 0; k--) { y[b[k]] = Math.min(y[b[k]], q - h[b[k]]); q = y[b[k]] - gap; }
        };
        for (let round = 0; round < 32; round++) {
            const pull = 0.99 ** round * 0.8, right = round % 2 === 0;
            for (let c = right ? 1 : cols - 2; c >= 0 && c < cols; c += right ? 1 : -1) {
                for (const i of by[c]) {
                    const ls = right ? into[i] : out[i], w = sum(ls);
                    if (w) y[i] += (ls.reduce((s, l) => { const j = right ? l.a : l.b; return s + (y[j] + h[j] / 2) * l.v; }, 0) / w - (y[i] + h[i] / 2)) * pull;
                }
                settle(by[c]);
            }
        }
        const x = (i) => p.box.x + col[i] * step, from = y.slice(), to = y.slice(), ends = new Map();
        for (let i = 0; i < n; i++) {
            out[i].slice().sort((a, b) => y[a.b] - y[b.b]).forEach((l) => { ends.set(l, [from[i]]); from[i] += l.v * ky; });
        }
        for (let i = 0; i < n; i++) into[i].slice().sort((a, b) => y[a.a] - y[b.a]).forEach((l) => { ends.get(l).push(to[i]); to[i] += l.v * ky; });
        g.links.forEach((l, i) => {
            const [a, b] = ends.get(l), w = l.v * ky, x0 = x(l.a) + W, x1 = x(l.b), m = (x0 + x1) / 2;
            p.shape(lay, i, new Path().M(x0, a).C(m, a, m, b, x1, b).L(x1, b + w).C(m, b + w, m, a + w, x0, a + w).Z(), { fill: colors[l.a], alpha: 0.38 }, [m, (a + b + w) / 2]);
        });
        for (let i = 0; i < n; i++) p.shape(own, i, new Path().poly([x(i), y[i], x(i) + W, y[i], x(i) + W, y[i] + h[i], x(i), y[i] + h[i]]), { fill: colors[i] });
        for (let i = 0; i < n; i++) p.text(x(i) + W + T * 0.4, y[i] + h[i] / 2, g.names[i], { halo: th.bg });
    } });
    const own = nodes(env, g, size, 'through it');
    return [lay, own];
});

// --- chord --------------------------------------------------------------------------------------

/** chord({ source, target, value, colors }): flows both ways between things set round a ring. */
export const chord = def('chord', (env) => {
    const { theme: th } = env, g = graph(env), n = g.names.length, colors = nodeColor(env, g.names), total = new Float64Array(n);
    g.links.forEach((l) => { total[l.a] += l.v; total[l.b] += l.v; });
    const all = total.reduce((a, b) => a + b, 0) || 1;
    const lay = env.layer('own', g.links.length, { legend: false, tip: linkTip(g), values: g.links.map((l) => l.v), names: g.names, sizes: total, members: env.behind(g.links.map((l) => l.from)), draw(p) {
        const T = th.text, cx = p.box.x + p.box.w / 2, cy = p.box.y + p.box.h / 2, wide = Math.max(...g.names.map((s) => textWidth(s, T))), R = Math.max(T * 3, Math.min(p.box.h / 2 - T * 1.6, p.box.w / 2 - wide - T)), r = R * 0.93, gap = Math.min(0.05, 1 / n), k = (2 * Math.PI - gap * n) / all;
        let a = 0;
        const start = Array.from(total, (v) => { const s = a; a += v * k + gap; return s; }), next = start.slice(), at = (u, q) => [cx + q * Math.sin(u), cy - q * Math.cos(u)], ends = g.links.map(() => []);
        // Round each node its flows leave in the order of where they go, so few cross.
        for (let i = 0; i < n; i++) {
            const mine = [];
            g.links.forEach((l, j) => { if (l.a === i) mine.push([j, 0, l.b]); if (l.b === i) mine.push([j, 1, l.a]); });
            mine.sort((q, s) => ((i - q[2] + n) % n) - ((i - s[2] + n) % n));
            for (const [j, e] of mine) { const w = g.links[j].v * k; ends[j][e] = [next[i], next[i] + w]; next[i] += w; }
        }
        const order = g.links.map((_, j) => j).sort((q, s) => g.links[s].v - g.links[q].v);
        for (const j of order) {
            const [s, d] = ends[j], q = Math.PI / 2, c = new Path(), p0 = at(s[0], r), p1 = at(d[0], r);
            const bend = (u, v) => c.C(u[0] + (cx - u[0]) * 0.67, u[1] + (cy - u[1]) * 0.67, v[0] + (cx - v[0]) * 0.67, v[1] + (cy - v[1]) * 0.67, v[0], v[1]);
            c.M(...p0).arc(cx, cy, r, s[0] - q, s[1] - q); bend(at(s[1], r), p1); c.arc(cx, cy, r, d[0] - q, d[1] - q); bend(at(d[1], r), p0); c.Z();
            p.shape(lay, j, c, { fill: colors[g.links[j].a], alpha: 0.55, stroke: th.bg, width: th.line * 0.3 });
        }
        for (let i = 0; i < n; i++) {
            const b = start[i] + total[i] * k, m = (start[i] + b) / 2, [x, y] = at(m, R + T * 0.6);
            p.shape(own, i, new Path().sector(cx, cy, r * 1.01, R, start[i], b), { fill: colors[i] });
            p.text(x, y, g.names[i], { anchor: Math.abs(Math.sin(m)) < 0.12 ? 'middle' : Math.sin(m) > 0 ? 'start' : 'end' });
        }
    } });
    const own = nodes(env, g, total, 'in and out');
    return [lay, own];
});

// --- network --------------------------------------------------------------------------------------

// Springs along links and a push between all, from a spiral, so it is the same each time.
function springs(n, links) {
    const x = new Float64Array(n), y = new Float64Array(n), vx = new Float64Array(n), vy = new Float64Array(n), deg = new Float64Array(n);
    for (let i = 0; i < n; i++) { const r = Math.sqrt(i + 0.5), a = i * 2.399963; x[i] = r * Math.cos(a); y[i] = r * Math.sin(a); }
    for (const l of links) { deg[l.a]++; deg[l.b]++; }
    const rounds = n > 1500 ? 80 : n > 600 ? 160 : 320, cell = 4;
    for (let k = 0, heat = 1; k < rounds; k++, heat *= 0.01 ** (1 / rounds)) {
        for (const l of links) {
            const dx = x[l.b] - x[l.a], dy = y[l.b] - y[l.a], d = Math.hypot(dx, dy) || 1e-3, s = ((d - 1.6) / d) * heat * 0.6 / Math.min(deg[l.a], deg[l.b]), q = deg[l.a] / (deg[l.a] + deg[l.b]);
            vx[l.b] -= dx * s * q; vy[l.b] -= dy * s * q; vx[l.a] += dx * s * (1 - q); vy[l.a] += dy * s * (1 - q);
        }
        if (n <= 600) {
            for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) push(i, j, heat);
        } else {
            // Past a few hundred only near ones push; gravity holds the rest.
            const grid = new Map(), key = (a, b) => a * 73856093 ^ b * 19349663;
            for (let i = 0; i < n; i++) { const q = key(Math.floor(x[i] / cell), Math.floor(y[i] / cell)); if (!grid.has(q)) grid.set(q, []); grid.get(q).push(i); }
            for (let i = 0; i < n; i++) { const a = Math.floor(x[i] / cell), b = Math.floor(y[i] / cell); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of grid.get(key(a + u, b + v)) || []) if (j < i) push(i, j, heat); }
        }
        for (let i = 0; i < n; i++) { vx[i] -= x[i] * 0.012 * heat; vy[i] -= y[i] * 0.012 * heat; x[i] += vx[i] *= 0.6; y[i] += vy[i] *= 0.6; }
    }
    function push(i, j, heat) { const dx = x[i] - x[j], dy = y[i] - y[j], d2 = Math.max(0.05, dx * dx + dy * dy), f = (0.9 * heat) / d2; vx[i] += dx * f; vy[i] += dy * f; vx[j] -= dx * f; vy[j] -= dy * f; }
    return { x, y, deg };
}

/** network({ source, target, value, group, labels }): nodes held by springs, larger with more links. `group` ({ node: category } or a function) colours them; `labels` false, true or how many. */
export const network = def('network', (env) => {
    const { o, theme: th } = env, g = graph(env), n = g.names.length, s = springs(n, g.links);
    const group = typeof o.group === 'function' ? g.keys.map(o.group) : o.group ? g.keys.map((k) => o.group[k] ?? null) : null, color = group ? band(group, o.groupLabel || null) : null;
    const top = Math.max(1, ...s.deg), radius = Array.from(s.deg, (d) => th.size * (0.9 + 1.8 * Math.sqrt(d / top)));
    const lay = env.layer('own', n, { color, swatch: 'dot', names: g.names, sizes: s.deg, links: g.links.length, tip: [{ label: 'node', values: g.names }, { label: 'links', values: s.deg }, ...(group ? [{ label: 'group', values: group }] : [])], draw(p, l) {
        const T = th.text, ex = [Math.min(...s.x), Math.max(...s.x)], ey = [Math.min(...s.y), Math.max(...s.y)], m = T * 1.6, k = Math.min((p.box.w - 2 * m) / (ex[1] - ex[0] || 1), (p.box.h - 2 * m) / (ey[1] - ey[0] || 1));
        // Spread to the frame's own shape, not much: distances still mean something.
        const kx = Math.min(k * 1.5, (p.box.w - 2 * m) / (ex[1] - ex[0] || 1)), ky = Math.min(k * 1.5, (p.box.h - 2 * m) / (ey[1] - ey[0] || 1)), cx = p.box.x + p.box.w / 2, cy = p.box.y + p.box.h / 2;
        const X = s.x.map((v) => cx + (v - (ex[0] + ex[1]) / 2) * kx), Y = s.y.map((v) => cy + (v - (ey[0] + ey[1]) / 2) * ky), wide = Math.max(...g.links.map((q) => q.v)), by = new Map();
        for (const q of g.links) { const w = Math.max(0.4, (Math.round(4 * Math.sqrt(q.v / wide)) / 4) * th.line); if (!by.has(w)) by.set(w, new Path()); by.get(w).M(X[q.a], Y[q.a]).L(X[q.b], Y[q.b]); }
        for (const [w, d] of by) p.add({ k: 'path', d, stroke: th.unknown, width: w, layer: l });
        const cols = p.colors(l);
        p.add({ k: 'dots', x: X, y: Y, r: Float64Array.from(radius), fill: cols, stroke: th.bg, width: th.line * 0.5, layer: l });
        p.targets.push({ k: 'points', layer: l, x: X, y: Y, r: radius });
        const want = o.labels === false ? 0 : typeof o.labels === 'number' ? o.labels : o.labels ? n : 24, order = Array.from({ length: n }, (_, i) => i).sort((a, b) => s.deg[b] - s.deg[a]).slice(0, want);
        const b = p.box, placed = placeLabels(order.map((i) => ({ x: X[i], y: Y[i], text: g.names[i], size: T * 0.92, radius: radius[i], priority: s.deg[i] })), { bounds: [b.x, b.y, b.x + b.w, b.y + b.h], avoid: n < 400 ? Array.from(X, (x, i) => [x - radius[i], Y[i] - radius[i], x + radius[i], Y[i] + radius[i]]) : [], spots: ['right', 'left', 'top', 'bottom', 'topRight', 'bottomRight', 'topLeft', 'bottomLeft'], leaders: false });
        for (const q of placed.placed) p.text(q.x, q.y, g.names[order[q.i]], { size: T * 0.92, anchor: 'middle', halo: th.bg });
        if (o.labels && placed.dropped) p.note('labels', { left: placed.dropped, of: order.length, why: 'there was no room beside their nodes' });
    } });
    return [lay];
});

// --- hierarchies --------------------------------------------------------------------------------------

/** Rows as a tree: nodes `{ name, kids, value, depth, up, row }`, values summed upward. */
function hierarchy(env) {
    const { o, t } = env, root = { name: o.rootName || '', kids: [], own: 0, row: -1 };
    if (o.root) { const walk = (q) => ({ name: String(q.name ?? ''), kids: (q.children || []).map(walk), own: q.children ? 0 : q.value ?? 1, row: -1, data: q }); Object.assign(root, walk(o.root)); } else {
        const ref = o.value ?? (t.has('value') ? 'value' : null), v = ref != null ? env.ch('value', ref).values : null;
        if (o.path != null || t.has('path')) {
            const paths = env.ch('path', o.path ?? 'path').values, sep = o.separator || '/', at = new Map([['', root]]);
            for (let i = 0; i < t.n; i++) {
                const parts = String(paths[i]).split(sep).filter(Boolean);
                let q = root, key = '';
                for (const s of parts) { key += sep + s; if (!at.has(key)) { const k = { name: s, kids: [], own: 0, row: -1 }; at.set(key, k); q.kids.push(k); } q = at.get(key); }
                q.own += v ? v[i] : 1; q.row = i;
            }
        } else {
            const id = env.ch('id', o.id ?? 'id').values, up = env.ch('parent', o.parent ?? 'parent').values, at = new Map();
            for (let i = 0; i < t.n; i++) at.set(id[i], { name: String(id[i]), kids: [], own: v ? v[i] || 0 : 0, row: i });
            for (let i = 0; i < t.n; i++) { const q = at.get(id[i]), u = up[i] == null || up[i] === '' ? null : at.get(up[i]); (u || root).kids.push(q); }
            if (!v) for (const q of at.values()) if (!q.kids.length) q.own = 1;
        }
    }
    let r = root;
    while (r.kids.length === 1 && !r.name) r = r.kids[0];
    const all = [], visit = (q, depth, up, seen) => { if (seen > 200) throw new Error('figure: this tree goes round in a ring'); q.depth = depth; q.up = up; all.push(q); q.value = q.own; for (const k of q.kids) { visit(k, depth + 1, q, seen + 1); q.value += k.value; } };
    visit(r, 0, null, 0);
    return { root: r, all, label: o.value ? (typeof o.value === 'string' ? o.value : 'value') : 'value' };
}
const pathOf = (q) => { const s = []; for (let k = q; k; k = k.up) if (k.name) s.unshift(k.name); return s.join(' / '); };

/** tree({ path } or { id, parent } or { root }): a tree from left to right. `align: true` sets every leaf in the last column. */
export const tree = def('tree', (env) => {
    const { o, theme: th } = env, h = hierarchy(env), { all, root } = h, leaves = all.filter((q) => !q.kids.length), depth = Math.max(...all.map((q) => q.depth));
    let k = 0;
    const set = (q) => { if (!q.kids.length) { q.y = k++; } else { q.kids.forEach(set); q.y = (q.kids[0].y + q.kids[q.kids.length - 1].y) / 2; } k += q.kids.length && q.depth < depth - 1 ? 0.35 : 0; };
    set(root);
    return [env.layer('own', all.length, { legend: false, names: all.map((q) => q.name), sizes: all.map((q) => q.value), tip: [{ label: 'node', values: all.map(pathOf) }, { label: 'leaves', values: all.map((q) => { let c = 0; const w = (z) => { if (!z.kids.length) c++; z.kids.forEach(w); }; w(q); return c; }) }], draw(p, l) {
        const T = th.text, size = Math.min(T * 0.95, ((p.box.h / Math.max(1, k)) / 1.15)), right = Math.max(...leaves.map((q) => textWidth(q.name, size))) + T * 0.8, lead = root.name ? textWidth(root.name, size) + T * 0.8 : T * 0.4, step = (p.box.w - right - lead) / Math.max(1, depth), dy = p.box.h / Math.max(1, k);
        const X = Float64Array.from(all, (q) => p.box.x + lead + (o.align && !q.kids.length ? depth : q.depth) * step), Y = Float64Array.from(all, (q) => p.box.y + (q.y + 0.5) * dy), d = new Path(), at = new Map(all.map((q, i) => [q, i]));
        all.forEach((q, i) => { if (!q.up) return; const j = at.get(q.up), m = (X[i] + X[j]) / 2; d.M(X[j], Y[j]).C(m, Y[j], m, Y[i], X[i], Y[i]); });
        p.add({ k: 'path', d, stroke: th.unknown, width: th.line * 0.7, layer: l });
        const color = p.colorAt(l, 0), r = Math.min(th.size * 0.8, dy * 0.35);
        p.add({ k: 'dots', x: X, y: Y, r, fill: all.map((q) => (q.kids.length ? color : th.bg)), stroke: color, width: th.line * 0.6, layer: l });
        p.targets.push({ k: 'points', layer: l, x: X, y: Y });
        if (size < th.least * 0.7) { p.note('labels', { left: all.length, of: all.length, why: 'the tree has more leaves than the height has lines' }); return; }
        all.forEach((q, i) => { const inner = q.kids.length > 0; if (q.name) p.text(X[i] + (inner ? -T * 0.5 : T * 0.5), Y[i] - (inner && q.up ? size * 0.55 : 0), q.name, { size, anchor: inner ? 'end' : 'start', halo: th.bg }); });
    } })];
});

// Rows of near-square tiles (Bruls, Huizing and van Wijk).
function squarify(kids, x, y, w, h, place) {
    const total = kids.reduce((s, q) => s + q.value, 0);
    if (!(total > 0) || w <= 0 || h <= 0) return;
    const k = (w * h) / total, list = kids.filter((q) => q.value > 0).sort((a, b) => b.value - a.value);
    for (let i = 0; i < list.length;) {
        const side = Math.min(w, h);
        let sum = 0, worst = Infinity, j = i;
        while (j < list.length) {
            const a = sum + list[j].value * k, big = list[i].value * k, small = list[j].value * k, r = Math.max((side * side * big) / (a * a), (a * a) / (side * side * small));
            if (r > worst) break;
            worst = r; sum = a; j++;
        }
        const deep = sum / side;
        let q = w < h ? x : y;
        for (; i < j; i++) { const len = (list[i].value * k) / deep; if (w < h) place(list[i], q, y, len, deep); else place(list[i], x, q, deep, len); q += len; }
        if (w < h) { y += deep; h -= deep; } else { x += deep; w -= deep; }
    }
}

/** treemap({ path, value } or { id, parent, value } or { root }, colors): tiles as large as their values, inside their parents'. */
export const treemap = def('treemap', (env) => {
    const { theme: th } = env, h = hierarchy(env), { root } = h, tops = root.kids.length ? root.kids : [root], colors = nodeColor(env, tops.map((q) => q.name)), leaves = h.all.filter((q) => !q.kids.length && q.value > 0);
    const topOf = (q) => { while (q.up && q.up !== root) q = q.up; return Math.max(0, tops.indexOf(q)); };
    return [env.layer('own', leaves.length, { legend: false, members: env.o.root ? null : env.behind(leaves.map((q) => (q.row < 0 ? [] : [q.row]))), names: leaves.map(pathOf), sizes: leaves.map((q) => q.value), values: leaves.map((q) => q.value), tip: [{ label: 'part', values: leaves.map(pathOf) }, { label: h.label, values: leaves.map((q) => q.value) }, { label: 'of the whole', values: leaves.map((q) => say((100 * q.value) / root.value) + '%') }], draw(p, l) {
        const T = th.text, at = new Map(leaves.map((q, i) => [q, i]));
        let unnamed = 0;
        const go = (q, x, y, w, hh) => {
            const color = colors[topOf(q)], i = at.get(q);
            if (i === undefined) {
                // A parent has a line of its own over its children, when it is large enough.
                const head = q !== root && q.name && hh > T * 4 && textIn(p, q.name, x + T * 0.35, y + T * 0.75, w - T * 0.7, T * 1.4, { size: T * 0.92, weight: 600 }) ? T * 1.45 : 0, g = q === root ? 0 : 1;
                squarify(q.kids, x + g, y + g + head, w - 2 * g, hh - 2 * g - head, go);
                return;
            }
            const fill = q.depth > 1 ? mix(color, th.bg, 0.12 + 0.3 * (q.up.kids.length > 1 ? q.up.kids.slice().sort((a, b) => b.value - a.value).indexOf(q) / (q.up.kids.length - 1) : 0)) : color;
            p.shape(l, i, new Path().poly([x, y, x + w, y, x + w, y + hh, x, y + hh]), { fill, stroke: th.bg, width: Math.max(0.8, th.line * 0.5) }, [x + w / 2, y + hh / 2]);
            const ink = inkOn(fill), two = hh > T * 2.9, ok = textIn(p, q.name, x + T * 0.4, y + (two ? T * 0.95 : hh / 2), w - T * 0.8, hh - T * 0.4, { fill: ink });
            if (!ok) unnamed++; else if (two) textIn(p, say(q.value), x + T * 0.4, y + T * 2.15, w - T * 0.8, T * 1.3, { size: T * 0.85, fill: ink });
        };
        go(root, p.box.x, p.box.y, p.box.w, p.box.h);
        if (unnamed) p.note('labels', { left: unnamed, of: leaves.length, why: 'their tiles are too small' });
    } })];
});
