// lib/frame/cluster.js — rows that lie together, and the few directions many
// columns go in. All take a table (its number columns, or `columns`) or a list
// of lists, one for each column; rows with something missing get cluster -1.

import { Column, isNumeric, isTyped } from './column.js';
import { eigenSymmetric } from './linalg.js';
import { Random } from './random.js';
import { mean, numbers, variance } from './summary.js';
import { frame } from './table.js';

/** The points: columns side by side in one array, with what was taken off and divided by. */
function points(data, { columns, scale = true } = {}) {
    let names, lists;
    if (Array.isArray(data) && data.length && (isTyped(data[0]) || Array.isArray(data[0]) || data[0] instanceof Column)) { lists = data.map(numbers); names = columns || lists.map((_, i) => `x${i + 1}`); }
    else { const t = frame(data).table(); names = columns || t.schema.filter((c) => isNumeric(c.type)).map((c) => c.name); lists = names.map((k) => t.column(k).toFloat64()); }
    if (!lists.length) throw new Error('frame: there are no number columns to go by');
    const all = lists[0].length, d = lists.length, rows = [];
    for (let i = 0; i < all; i++) { let ok = true; for (const v of lists) if (!Number.isFinite(v[i])) { ok = false; break; } if (ok) rows.push(i); }
    const n = rows.length, x = new Float64Array(n * d), center = new Float64Array(d), size = new Float64Array(d).fill(1);
    lists.forEach((v, j) => { const own = Float64Array.from(rows, (i) => v[i]); if (scale) { center[j] = mean(own); size[j] = Math.sqrt(variance(own)) || 1; } for (let i = 0; i < n; i++) x[i * d + j] = (own[i] - center[j]) / size[j]; });
    return { x, n, d, names, rows, all, center, size };
}
const apart = (x, i, y, j, d) => { let s = 0; for (let k = 0; k < d; k++) { const e = x[i * d + k] - y[j * d + k]; s += e * e; } return s; };
/** Each row's cluster over all rows, numbered from the greatest down. */
function numbered(labels, p, k) {
    const sizes = new Int32Array(k);
    for (const c of labels) if (c >= 0) sizes[c]++;
    const order = Array.from({ length: k }, (_, c) => c).sort((a, b) => sizes[b] - sizes[a]), place = new Int32Array(k), out = new Int32Array(p.all).fill(-1);
    order.forEach((c, i) => { place[c] = i; });
    labels.forEach((c, i) => { out[p.rows[i]] = c < 0 ? -1 : place[c]; });
    return { labels: out, sizes: order.map((c) => sizes[c]), order };
}

/**
 * `k` clusters about their means: `{ labels, centers, sizes, within, explained,
 * silhouette }`. Columns are brought to one scale unless `scale: false`;
 * centers are in the columns' own. The best of `starts` tries (k-means++).
 */
export function kmeans(data, k, { columns, scale = true, starts = 10, most = 300, seed = 1 } = {}) {
    const p = points(data, { columns, scale }), { x, n, d } = p, r = new Random(seed);
    if (!(k >= 1 && k <= n)) throw new Error(`frame: ${k} clusters of ${n} rows`);
    let best = null;
    for (let s = 0; s < starts; s++) {
        const c = new Float64Array(k * d), near = new Float64Array(n).fill(Infinity), labels = new Int32Array(n);
        let pick = r.int(n);
        for (let j = 0; j < k; j++) {
            for (let q = 0; q < d; q++) c[j * d + q] = x[pick * d + q];
            let all = 0;
            for (let i = 0; i < n; i++) { near[i] = Math.min(near[i], apart(x, i, c, j, d)); all += near[i]; }
            // The next one is drawn the likelier the farther it lies from those there are.
            let u = r.uniform() * all;
            pick = n - 1;
            for (let i = 0; i < n; i++) { u -= near[i]; if (u < 0) { pick = i; break; } }
        }
        let within = Infinity;
        for (let it = 0; it < most; it++) {
            const m = new Float64Array(k * d), size = new Int32Array(k);
            let now = 0, far = 0, farthest = -1;
            for (let i = 0; i < n; i++) { let b = 0, bd = Infinity; for (let j = 0; j < k; j++) { const e = apart(x, i, c, j, d); if (e < bd) { bd = e; b = j; } } labels[i] = b; size[b]++; now += bd; if (bd > farthest) { farthest = bd; far = i; } for (let q = 0; q < d; q++) m[b * d + q] += x[i * d + q]; }
            // One left empty begins again at the row farthest from its own.
            let empty = false;
            for (let j = 0; j < k; j++) for (let q = 0; q < d; q++) { if (!size[j]) empty = true; c[j * d + q] = size[j] ? m[j * d + q] / size[j] : x[far * d + q]; }
            const still = !empty && within - now <= 1e-12 * now;
            within = now;
            if (still) break;
        }
        if (!best || within < best.within) best = { c, labels, within };
    }
    const o = numbered(best.labels, p, k), mid = new Float64Array(d);
    let total = 0;
    for (let i = 0; i < n; i++) for (let q = 0; q < d; q++) mid[q] += x[i * d + q] / n;
    for (let i = 0; i < n; i++) total += apart(x, i, mid, 0, d);
    return { labels: o.labels, sizes: o.sizes, centers: o.order.map((j) => Object.fromEntries(p.names.map((name, q) => [name, best.c[j * d + q] * p.size[q] + p.center[q]]))), within: best.within, explained: total > 0 ? 1 - best.within / total : 1, silhouette: k > 1 ? silhouetteOf(x, n, d, best.labels, k, r) : NaN };
}

/** How much nearer rows are to their own cluster than to the next, from -1 to 1; of 2000 rows when there are more. */
function silhouetteOf(x, n, d, labels, k, r) {
    const some = n <= 2000 ? null : r.shuffle(Array.from({ length: n }, (_, i) => i)).slice(0, 2000), at = (i) => (some ? some[i] : i), m = some ? 2000 : n, size = new Int32Array(k);
    for (let i = 0; i < m; i++) if (labels[at(i)] >= 0) size[labels[at(i)]]++;
    let s = 0, count = 0;
    for (let i = 0; i < m; i++) {
        const own = labels[at(i)], sum = new Float64Array(k);
        if (own < 0) continue;
        count++;
        if (size[own] < 2) continue;
        for (let j = 0; j < m; j++) if (labels[at(j)] >= 0) sum[labels[at(j)]] += Math.sqrt(apart(x, at(i), x, at(j), d));
        let b = Infinity;
        for (let c = 0; c < k; c++) if (c !== own && size[c]) b = Math.min(b, sum[c] / size[c]);
        const a = sum[own] / (size[own] - 1);
        if (b < Infinity) s += Math.max(a, b) > 0 ? (b - a) / Math.max(a, b) : 0;
    }
    return s / count;
}
/** The silhouette of any labels over data. */
export function silhouette(data, labels, options) { const p = points(data, options), own = Int32Array.from(p.rows, (i) => labels[i]); return silhouetteOf(p.x, p.n, p.d, own, own.reduce((a, b) => Math.max(a, b), 0) + 1, new Random(1)); }

/** k-means for each k of a range, to choose by: rows of `{ k, within, explained, silhouette }`. */
export function chooseK(data, { from = 2, to = 8, ...options } = {}) { return Array.from({ length: to - from + 1 }, (_, i) => { const { within, explained, silhouette: s } = kmeans(data, from + i, options); return { k: from + i, within, explained, silhouette: s }; }); }

/**
 * Clusters as places where rows lie dense: those with `least` rows within
 * `radius` (themselves among them) and all they reach; the rest are -1, noise.
 * The radius is in standard deviations unless `scale: false`.
 */
export function dbscan(data, { radius, least = 5, columns, scale = true } = {}) {
    if (!(radius > 0)) throw new Error('frame: dbscan needs a radius above 0');
    const p = points(data, { columns, scale }), { x, n, d } = p, r2 = radius * radius, cells = new Map(), g = Math.min(d, 3);
    // Rows go in boxes as wide as the radius along the first few columns, so only boxes that touch are looked in.
    const key = (at) => at.join(), box = (i) => Array.from({ length: g }, (_, k) => Math.floor(x[i * d + k] / radius));
    for (let i = 0; i < n; i++) { const k = key(box(i)); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); }
    const steps = Array.from({ length: 3 ** g }, (_, s) => Array.from({ length: g }, (_, k) => (Math.floor(s / 3 ** k) % 3) - 1));
    const about = (i) => { const b = box(i), out = []; for (const s of steps) for (const j of cells.get(key(b.map((v, k) => v + s[k]))) || []) if (apart(x, i, x, j, d) <= r2) out.push(j); return out; };
    const labels = new Int32Array(n).fill(-2);
    let k = 0;
    for (let i = 0; i < n; i++) {
        if (labels[i] !== -2) continue;
        const first = about(i);
        if (first.length < least) { labels[i] = -1; continue; }
        const c = k++, queue = first;
        labels[i] = c;
        for (let q = 0; q < queue.length; q++) {
            const j = queue[q];
            if (labels[j] === -1) labels[j] = c;
            if (labels[j] !== -2) continue;
            labels[j] = c;
            const more = about(j);
            if (more.length >= least) for (const m of more) if (labels[m] < 0) queue.push(m);
        }
    }
    const o = numbered(labels, p, k);
    return { labels: o.labels, sizes: o.sizes, clusters: k, noise: labels.reduce((s, c) => s + (c === -1), 0) };
}

/**
 * Rows joined two by two into a tree: `{ merges, cut(k), cutAt(height), order }`,
 * merges `{ a, b, height, size }` with rows first (0 to n - 1), then the merges
 * themselves. `linkage` 'ward', 'average', 'complete' or 'single'. Up to 10,000 rows.
 */
export function hierarchy(data, { linkage = 'ward', columns, scale = true } = {}) {
    const p = points(data, { columns, scale }), { x, n, d } = p, L = { ward: 0, average: 1, complete: 2, single: 3 }[linkage];
    if (L === undefined) throw new Error(`frame: no linkage "${linkage}"; there are ward, average, complete and single`);
    if (n > 10000) throw new Error(`frame: a tree of ${n} rows is too great; sample them, or use kmeans`);
    // Distances above the diagonal, squared for Ward's.
    const D = new Float64Array((n * (n - 1)) / 2), at = (i, j) => (i < j ? i * n - (i * (i + 1)) / 2 + j - i - 1 : j * n - (j * (j + 1)) / 2 + i - j - 1);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const s = apart(x, i, x, j, d); D[at(i, j)] = L === 0 ? s : Math.sqrt(s); }
    const size = new Int32Array(n).fill(1), live = new Uint8Array(n).fill(1), made = [], chain = [];
    // Along a chain of nearest ones until two are each other's nearest (Murtagh).
    for (let left = n; left > 1; left--) {
        if (!chain.length) chain.push(live.indexOf(1));
        let a, b;
        for (;;) {
            a = chain[chain.length - 1]; b = chain.length > 1 ? chain[chain.length - 2] : -1;
            let best = b >= 0 ? D[at(a, b)] : Infinity, c = b;
            for (let j = 0; j < n; j++) if (live[j] && j !== a) { const v = D[at(a, j)]; if (v < best) { best = v; c = j; } }
            if (c === b) break;
            chain.push(c);
        }
        chain.length -= 2;
        const h = D[at(a, b)], sa = size[a], sb = size[b];
        for (let j = 0; j < n; j++) {
            if (!live[j] || j === a || j === b) continue;
            const u = D[at(a, j)], v = D[at(b, j)], sj = size[j];
            D[at(b, j)] = L === 0 ? ((sa + sj) * u + (sb + sj) * v - sj * h) / (sa + sb + sj) : L === 1 ? (sa * u + sb * v) / (sa + sb) : L === 2 ? Math.max(u, v) : Math.min(u, v);
        }
        live[a] = 0; size[b] += sa;
        made.push({ a, b, height: L === 0 ? Math.sqrt(h) : h });
    }
    // In order of height, the pairs named by what they had become by then.
    made.sort((s, t) => s.height - t.height);
    const up = Array.from({ length: n }, (_, i) => i), top = Array.from({ length: n }, (_, i) => i), many = new Array(n).fill(1), find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    const merges = made.map((m, k) => { const a = find(m.a), b = find(m.b), out = { a: Math.min(top[a], top[b]), b: Math.max(top[a], top[b]), height: m.height, size: many[a] + many[b] }; up[a] = b; many[b] += many[a]; top[b] = n + k; return out; });
    const cutAfter = (k) => { const own = Array.from({ length: n + k }, (_, i) => i), f = (i) => { while (own[i] !== i) i = own[i]; return i; }; for (let i = 0; i < k; i++) { own[f(merges[i].a)] = n + i; own[f(merges[i].b)] = n + i; } const seen = new Map(), labels = new Int32Array(n); for (let i = 0; i < n; i++) { const r = f(i); if (!seen.has(r)) seen.set(r, seen.size); labels[i] = seen.get(r); } return numbered(labels, p, seen.size); };
    const order = [], stack = n > 1 ? [n + merges.length - 1] : [0];
    while (stack.length) { const i = stack.pop(); if (i < n) order.push(p.rows[i]); else stack.push(merges[i - n].b, merges[i - n].a); }
    return { merges, order, rows: p.rows, cut: (k) => { if (!(k >= 1 && k <= n)) throw new Error(`frame: ${k} clusters of ${n} rows`); return cutAfter(n - k).labels; }, cutAt: (height) => cutAfter(merges.filter((m) => m.height <= height).length).labels };
}

/**
 * Principal components: `{ components, scores, center, scale, notes }`, each
 * component `{ variance, share, total, loadings }`, total the share with those
 * before it. `scores` are the rows along each, NaN where one had something
 * missing. A component's greatest loading is made positive. `scale: false`
 * goes by the covariances and not the correlations.
 */
export function pca(data, { columns, scale = true, keep } = {}) {
    const p = points(data, { columns, scale: false }), { x, n, d } = p, center = new Float64Array(d), size = new Float64Array(d).fill(1), notes = [];
    if (n < 2) throw new Error('frame: too few rows for components');
    if (p.rows.length < p.all) notes.push(`${p.all - p.rows.length} of ${p.all} rows have something missing and are left out`);
    for (let j = 0; j < d; j++) { const own = Float64Array.from({ length: n }, (_, i) => x[i * d + j]); center[j] = mean(own); const v = variance(own); if (scale) { if (v > 0) size[j] = Math.sqrt(v); else notes.push(`"${p.names[j]}" is one value throughout`); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) x[i * d + j] = (x[i * d + j] - center[j]) / size[j];
    const C = Array.from({ length: d }, () => new Float64Array(d));
    for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) { const v = x[i * d + j]; for (let k = 0; k <= j; k++) C[j][k] += v * x[i * d + k]; }
    for (let j = 0; j < d; j++) for (let k = 0; k <= j; k++) C[k][j] = C[j][k] = C[j][k] / (n - 1);
    const { values, vectors } = eigenSymmetric(C), all = values.reduce((s, v) => s + Math.max(0, v), 0), m = Math.min(keep || d, d);
    let total = 0;
    const kept = vectors.slice(0, m).map((v) => { let b = 0; for (let j = 1; j < d; j++) if (Math.abs(v[j]) > Math.abs(v[b]) + 1e-12) b = j; return v[b] < 0 ? v.map((q) => -q) : v; });
    const components = kept.map((v, i) => { const share = Math.max(0, values[i]) / all; total += share; return { variance: Math.max(0, values[i]), share, total, loadings: Object.fromEntries(p.names.map((k, j) => [k, v[j]])) }; });
    const scores = kept.map((v) => { const out = new Float64Array(p.all).fill(NaN); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < d; j++) s += v[j] * x[i * d + j]; out[p.rows[i]] = s; } return out; });
    return { components, scores, names: p.names, center, scale: size, notes };
}
