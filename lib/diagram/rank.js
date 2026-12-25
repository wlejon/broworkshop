// lib/diagram/rank.js — which edges to turn round so that none go in circles,
// and the network simplex: numbers for nodes that keep every edge at least its
// length and the weighted sum of the lengths least (Gansner et al. 1993). It
// gives the layers of a layered layout, and the places across them in lanes.

/** Flags for the edges that close a circle, found from the nodes in their given order, sources first. */
export function backEdges(n, edges) {
    const out = Array.from({ length: n }, () => []), into = new Int32Array(n), back = new Uint8Array(edges.length), state = new Uint8Array(n);
    edges.forEach(([u, v], i) => { if (u !== v) { out[u].push(i); into[v]++; } });
    const visit = (root) => {
        const stack = [[root, 0]];
        state[root] = 1;
        while (stack.length) {
            const top = stack[stack.length - 1], [u, k] = top;
            if (k >= out[u].length) { state[u] = 2; stack.pop(); continue; }
            top[1]++;
            const i = out[u][k], v = edges[i][1];
            if (state[v] === 1) back[i] = 1; else if (!state[v]) { state[v] = 1; stack.push([v, 0]); }
        }
    };
    for (let u = 0; u < n; u++) if (!into[u] && !state[u]) visit(u);
    for (let u = 0; u < n; u++) if (!state[u]) visit(u);
    return back;
}

/** Which connected part each of n nodes is in: `{ of, count }`. */
export function components(n, edges) {
    const root = Int32Array.from({ length: n }, (_, i) => i), find = (a) => { while (root[a] !== a) a = root[a] = root[root[a]]; return a; };
    for (const e of edges) { const a = find(e[0]), b = find(e[1]); if (a !== b) root[Math.max(a, b)] = Math.min(a, b); }
    const of = new Int32Array(n), names = new Map();
    for (let i = 0; i < n; i++) { const r = find(i); if (!names.has(r)) names.set(r, names.size); of[i] = names.get(r); }
    return { of, count: names.size };
}

/**
 * Edges are [u, v, least length, weight], without circles; whole weights, any
 * lengths. Gives a number to each node, the least of them 0. `even` moves nodes
 * that could be in several layers to the emptiest.
 */
export function simplex(n, edges, { even = false, limit = 0 } = {}) {
    const rank = new Float64Array(n);
    if (n < 2) return rank;
    // Parts are tied together at no cost, so one tree spans them all.
    const parts = components(n, edges), all = edges.map(([u, v, len, w = 1]) => [u, v, len, w]);
    if (parts.count > 1) { const seen = new Set(); for (let i = 0; i < n; i++) if (!seen.has(parts.of[i])) { seen.add(parts.of[i]); if (i) all.push([0, i, -1e7, 0]); } }
    const m = all.length, U = new Int32Array(m), V = new Int32Array(m), L = new Float64Array(m), W = new Float64Array(m);
    all.forEach(([u, v, len, w], i) => { U[i] = u; V[i] = v; L[i] = len; W[i] = w; });
    const slack = (i) => rank[V[i]] - rank[U[i]] - L[i];
    longest(n, m, U, V, L, rank);

    // Each node's edges.
    const at = new Int32Array(n + 1), inc = new Int32Array(2 * m);
    for (let i = 0; i < m; i++) { at[U[i] + 1]++; at[V[i] + 1]++; }
    for (let i = 0; i < n; i++) at[i + 1] += at[i];
    const fill = at.slice();
    for (let i = 0; i < m; i++) { inc[fill[U[i]]++] = i; inc[fill[V[i]]++] = i; }

    // --- a spanning tree of edges at their least length ---
    const inTree = new Uint8Array(n), isTree = new Uint8Array(m), tree = [], reached = [0], EPS = 1e-6;
    inTree[0] = 1;
    let head = 0;
    for (;;) {
        for (; head < reached.length; head++) {
            const u = reached[head];
            for (let k = at[u]; k < at[u + 1]; k++) {
                const i = inc[k], v = U[i] === u ? V[i] : U[i];
                if (!inTree[v] && slack(i) < EPS) { inTree[v] = 1; reached.push(v); isTree[i] = 1; tree.push(i); }
            }
        }
        if (reached.length === n) break;
        let best = -1, least = Infinity;
        for (let i = 0; i < m; i++) if (inTree[U[i]] !== inTree[V[i]]) { const s = slack(i); if (s < least) { least = s; best = i; } }
        const by = inTree[U[best]] ? least : -least;
        for (const u of reached) rank[u] += by;
        // The edge is now as short as it may be: look again from its end in the tree.
        const v = inTree[U[best]] ? V[best] : U[best];
        inTree[v] = 1; reached.push(v); isTree[best] = 1; tree.push(best);
    }

    // --- exchanges, while a tree edge would gain by growing ---
    const gain = new Float64Array(n), own = new Float64Array(n), up = new Int32Array(n), low = new Int32Array(n), lim = new Int32Array(n), order = new Int32Array(n), tat = new Int32Array(n + 1), tinc = new Int32Array(2 * n), stack = new Int32Array(n), child = new Int32Array(n);
    for (let i = 0; i < m; i++) { own[U[i]] += W[i]; own[V[i]] -= W[i]; }
    const root = () => {
        tat.fill(0);
        for (const i of tree) { tat[U[i] + 1]++; tat[V[i] + 1]++; }
        for (let i = 0; i < n; i++) tat[i + 1] += tat[i];
        const f = tat.slice();
        for (const i of tree) { tinc[f[U[i]]++] = i; tinc[f[V[i]]++] = i; }
        let sp = 0, clock = 0;
        stack[sp++] = 0; up[0] = -1; low[0] = 0; child[0] = tat[0];
        while (sp) {
            const u = stack[sp - 1];
            if (child[u] < tat[u + 1]) {
                const i = tinc[child[u]++];
                if (i === up[u]) continue;
                const v = U[i] === u ? V[i] : U[i];
                up[v] = i; low[v] = clock; child[v] = tat[v]; stack[sp++] = v;
            } else { order[clock] = u; lim[u] = clock++; sp--; }
        }
        gain.set(own);
        for (let k = 0; k < n - 1; k++) { const v = order[k], i = up[v]; gain[U[i] === v ? V[i] : U[i]] += gain[v]; }
    };
    const most = limit || 60 + 6 * n;
    let from = 0;
    for (let turn = 0; turn < most; turn++) {
        root();
        // What leaves the subtree below v less what enters it is the cut value of its edge.
        let leave = -1, worst = -1e-9;
        for (let q = 0; q < n; q++) {
            const v = (from + q) % n;
            if (up[v] < 0) continue;
            const c = U[up[v]] === v ? gain[v] : -gain[v];
            if (c < worst) { worst = c; leave = v; }
        }
        if (leave < 0) break;
        from = (leave + 1) % n;
        const lo = low[leave], hi = lim[leave], below = (x) => lim[x] >= lo && lim[x] <= hi, tail = U[up[leave]] === leave;
        // The edge that comes in runs the other way between the two halves.
        let enter = -1, least = Infinity;
        for (let i = 0; i < m; i++) {
            if (isTree[i]) continue;
            const a = below(U[i]), b = below(V[i]);
            if (a === b || a === tail) continue;
            const s = slack(i);
            if (s < least - 1e-9) { least = s; enter = i; }
        }
        if (enter < 0) break;
        const by = tail ? -least : least;
        if (least) for (let v = 0; v < n; v++) if (below(v)) rank[v] += by;
        const gone = up[leave];
        isTree[gone] = 0; isTree[enter] = 1; tree[tree.indexOf(gone)] = enter;
    }

    // Parts tied by the long edges each begin at 0.
    const least = new Float64Array(parts.count).fill(Infinity);
    for (let i = 0; i < n; i++) least[parts.of[i]] = Math.min(least[parts.of[i]], rank[i]);
    for (let i = 0; i < n; i++) rank[i] -= least[parts.of[i]];
    if (even) level(n, edges, rank);
    return rank;
}

function longest(n, m, U, V, L, rank) {
    const deg = new Int32Array(n), out = Array.from({ length: n }, () => []), queue = [];
    for (let i = 0; i < m; i++) { deg[V[i]]++; out[U[i]].push(i); }
    for (let i = 0; i < n; i++) if (!deg[i]) queue.push(i);
    const far = new Float64Array(n).fill(-Infinity);
    for (let h = 0; h < queue.length; h++) {
        const u = queue[h];
        rank[u] = far[u] === -Infinity ? 0 : far[u];
        for (const i of out[u]) { far[V[i]] = Math.max(far[V[i]], rank[u] + L[i]); if (!--deg[V[i]]) queue.push(V[i]); }
    }
    if (queue.length < n) throw new Error('diagram: the edges to rank go in a circle');
}

function level(n, edges, rank) {
    const count = new Map(), pull = new Float64Array(n), near = Array.from({ length: n }, () => []);
    let top = 0;
    for (let i = 0; i < n; i++) { count.set(rank[i], (count.get(rank[i]) || 0) + 1); top = Math.max(top, rank[i]); }
    for (const e of edges) { near[e[0]].push(e); near[e[1]].push(e); pull[e[0]] += e[3] ?? 1; pull[e[1]] -= e[3] ?? 1; }
    for (let i = 0; i < n; i++) {
        if (pull[i] || !near[i].length) continue;
        let a = 0, b = top;
        for (const [u, v, len] of near[i]) if (v === i) a = Math.max(a, rank[u] + len); else b = Math.min(b, rank[v] - len);
        let best = rank[i];
        for (let r = a; r <= b; r++) if ((count.get(r) || 0) < (count.get(best) || 0) - (best === rank[i] ? 1 : 0)) best = r;
        if (best !== rank[i]) { count.set(rank[i], count.get(rank[i]) - 1); count.set(best, (count.get(best) || 0) + 1); rank[i] = best; }
    }
}
