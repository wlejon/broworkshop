// lib/diagram/order.js — the order within each layer: barycentre sweeps with
// neighbour swaps, from several beginnings, the fewest crossings kept.
//
// A layered graph is { nodes, segs, flats }: a node { layer, band, prev, ... }, a
// segment { u, v, fu, fv } from a node of one layer to one of the next. `fu` and
// `fv` say how far along its node an end stands (0 to 1) where that is settled,
// else null. Bands (lanes) are kept side by side; `prev` is where a node was.

/** Pairs in the wrong order, by merging. */
function inversions(a) {
    const n = a.length, b = new Float64Array(n);
    let count = 0;
    for (let w = 1; w < n; w *= 2) {
        for (let lo = 0; lo < n; lo += 2 * w) {
            const m = Math.min(lo + w, n), hi = Math.min(lo + 2 * w, n);
            let i = lo, j = m, k = lo;
            while (i < m && j < hi) if (a[i] <= a[j]) b[k++] = a[i++]; else { count += m - i; b[k++] = a[j++]; }
            while (i < m) b[k++] = a[i++];
            while (j < hi) b[k++] = a[j++];
        }
        a.set(b);
    }
    return count;
}

export class Order {
    constructor(g) {
        this.g = g;
        const n = g.nodes.length, depth = g.nodes.reduce((a, v) => Math.max(a, v.layer + 1), 0);
        this.pos = new Float64Array(n); this.layers = Array.from({ length: depth }, () => []);
        this.up = Array.from({ length: n }, () => []); this.down = Array.from({ length: n }, () => []); this.gaps = Array.from({ length: Math.max(0, depth - 1) }, () => []);
        for (const s of g.segs) {
            const fu = ((s.fu ?? 0.5) - 0.5) * 0.9, fv = ((s.fv ?? 0.5) - 0.5) * 0.9;
            this.down[s.u].push([s.v, fv]); this.up[s.v].push([s.u, fu]); this.gaps[g.nodes[s.u].layer].push([s.u, s.v, fu, fv]);
        }
    }

    /** Orders each layer by a number for each node, bands kept together. */
    set(key) {
        const { nodes } = this.g;
        for (const l of this.layers) l.length = 0;
        nodes.forEach((v, i) => this.layers[v.layer].push(i));
        for (const l of this.layers) { l.sort((a, b) => nodes[a].band - nodes[b].band || key[a] - key[b] || a - b); l.forEach((v, i) => { this.pos[v] = i; }); }
    }
    save() { return this.pos.slice(); }

    crossings() {
        let sum = 0;
        const { pos } = this;
        for (const gap of this.gaps) {
            if (gap.length < 2) continue;
            const ends = gap.map(([u, v, fu, fv]) => [pos[u] + fu, pos[v] + fv]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
            sum += inversions(Float64Array.from(ends, (e) => e[1]));
        }
        return sum;
    }

    /** Sorts a layer by where its neighbours on one side stand; nodes without any keep their places. */
    sweep(layer, near, late) {
        const { pos } = this, { nodes } = this.g, key = new Map();
        for (const v of layer) {
            const q = near[v];
            if (!q.length) continue;
            let sum = 0;
            for (const [o, f] of q) sum += pos[o] + f;
            key.set(v, sum / q.length);
        }
        for (let a = 0; a < layer.length;) {
            let b = a;
            while (b < layer.length && nodes[layer[b]].band === nodes[layer[a]].band) b++;
            const slots = [];
            for (let i = a; i < b; i++) if (key.has(layer[i])) slots.push(i);
            const who = slots.map((i) => layer[i]).sort((p, q) => key.get(p) - key.get(q) || (late ? pos[q] - pos[p] : pos[p] - pos[q]));
            slots.forEach((i, k) => { layer[i] = who[k]; });
            a = b;
        }
        layer.forEach((v, i) => { pos[v] = i; });
    }

    /** Swaps neighbours wherever that takes crossings away. */
    swap() {
        const { pos } = this, { nodes } = this.g;
        const up = new Array(nodes.length), down = new Array(nodes.length);
        const at = (near) => {
            const out = new Array(near.length);
            for (let i = 0; i < near.length; i++) out[i] = pos[near[i][0]] + near[i][1];
            return out.length > 1 ? out.sort((a, b) => a - b) : out;
        };
        // A layer is worth another look only when it or one beside it has changed.
        let stale = this.layers.map(() => true);
        for (let pass = 0; pass < 8 && stale.includes(true); pass++) {
            const next = this.layers.map(() => false);
            for (let k = 0; k < this.layers.length; k++) {
                const layer = this.layers[k];
                if (!stale[k] || layer.length < 2) continue;
                for (const v of layer) { up[v] = at(this.up[v]); down[v] = at(this.down[v]); }
                let better = false;
                for (let i = 0; i + 1 < layer.length; i++) {
                    const v = layer[i], w = layer[i + 1];
                    if (nodes[v].band !== nodes[w].band) continue;
                    if (pairs(up[w], up[v]) + pairs(down[w], down[v]) < pairs(up[v], up[w]) + pairs(down[v], down[w])) { layer[i] = w; layer[i + 1] = v; pos[w] = i; pos[v] = i + 1; better = true; }
                }
                if (better) { next[k] = true; if (k) next[k - 1] = true; if (k + 1 < next.length) stale[k + 1] = next[k + 1] = true; }
            }
            stale = next;
        }
    }

    run() {
        const { g, layers } = this, n = g.nodes.length, had = g.nodes.some((v) => v.prev != null), starts = [this.walk(false), this.walk(true)];
        let best = null, least = Infinity, slack = 0;
        if (had) {
            // As it was, with what is new beside its neighbours, unless another way is clearly better.
            this.set(this.before()); this.swap();
            best = this.save(); least = this.crossings(); slack = Math.max(1, Math.floor(least * 0.2));
        }
        for (const start of starts) {
            if (least - slack <= 0) break;
            this.set(start);
            for (let i = 0, still = 0; i < (n > 1500 ? 6 : 24) && still < 5; i++) {
                const downward = i % 2 === 0, late = i % 4 > 1;
                if (downward) for (let k = 1; k < layers.length; k++) this.sweep(layers[k], this.up, late);
                else for (let k = layers.length - 2; k >= 0; k--) this.sweep(layers[k], this.down, late);
                this.swap();
                const c = this.crossings();
                if (c < least - slack) { least = c; slack = 0; best = this.save(); still = 0; } else still++;
                if (!c) break;
            }
        }
        if (!best) { this.set(starts[0]); best = this.save(); }
        this.set(best);
        this.join();
        return this;
    }

    /** Nodes in the order a walk along the edges comes to them. */
    walk(back) {
        const { nodes } = this.g, n = nodes.length, key = new Float64Array(n), seen = new Uint8Array(n), first = nodes.map((_, i) => i).sort((a, b) => nodes[a].layer - nodes[b].layer || a - b);
        let clock = 0;
        for (const s of first) {
            const stack = [s];
            while (stack.length) {
                const v = stack.pop();
                if (seen[v]) continue;
                seen[v] = 1; key[v] = clock++;
                const next = this.down[v].map(([o]) => o);
                stack.push(...(back ? next : next.reverse()));
            }
        }
        return key;
    }

    /** Where nodes were; one that is new goes by the mean of its neighbours. */
    before() {
        const { nodes } = this.g, key = nodes.map((v) => v.prev);
        for (let pass = 0; pass < 6; pass++) for (let i = 0; i < nodes.length; i++) {
            if (key[i] != null) continue;
            const q = [...this.up[i], ...this.down[i]].map(([o]) => key[o]).filter((k) => k != null);
            if (q.length) key[i] = q.reduce((a, b) => a + b, 0) / q.length + 0.01;
        }
        const most = key.reduce((a, k) => (k != null && k > a ? k : a), 0);
        return key.map((k) => k ?? most + 1);
    }

    /** Brings nodes of one layer that an edge joins side by side, where that crosses nothing more. */
    join() {
        for (const [u, v] of this.g.flats) {
            const layer = this.layers[this.g.nodes[u].layer];
            if (Math.abs(this.pos[u] - this.pos[v]) < 2 || this.g.nodes[u].band !== this.g.nodes[v].band) continue;
            const was = this.save(), c = this.crossings();
            for (const [a, b] of [[u, v], [v, u]]) for (const side of [0, 1]) {
                const rest = layer.filter((q) => q !== a);
                rest.splice(rest.indexOf(b) + side, 0, a);
                rest.forEach((q, i) => { layer[i] = q; this.pos[q] = i; });
                if (this.crossings() <= c && rest.every((q, i) => !i || this.g.nodes[rest[i - 1]].band <= this.g.nodes[q].band)) return this.join2(u, v);
                this.set(was);
            }
        }
    }
    join2(u, v) { this.g.flats = this.g.flats.filter(([a, b]) => a !== u || b !== v); this.join(); }
}

/** How many of a's ends lie beyond b's, both sorted. */
function pairs(a, b) {
    let c = 0, j = 0;
    for (const x of a) { while (j < b.length && b[j] < x) j++; c += j; }
    return c;
}
