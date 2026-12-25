// lib/diagram/layered.js — the layered layout (Sugiyama's): layers by network
// simplex, order by sweeps (order.js), places by Brandes and Koepf (place.js),
// edges on levels of their own between the layers (channel.js).
//
// Everything here is laid out as if the edges ran down, `x` across the layers and
// `y` along them; `turn` makes that right, up or left. A group is laid out by
// itself first, the edges that leave it led to its border, and is then one node
// with fixed ports to what is round it. So groups never overlap, at any depth.

import { tidy } from "./geometry.js";
import { packWithLone } from "./pack.js";
import { Order } from "./order.js";
import { place, placeInLanes } from "./place.js";
import { levels } from "./channel.js";
import { backEdges, components, simplex } from "./rank.js";
import { rowAt } from "./shapes.js";
import { sideOf } from "./model.js";

const across = (dir) => dir === 'right' || dir === 'left';
/** From "down" within a box of w by h to a direction. */
export function turn(dir, w, h) {
    if (dir === 'down') return (x, y) => [x, y];
    if (dir === 'up') return (x, y) => [x, h - y];
    if (dir === 'right') return (x, y) => [y, x];
    return (x, y) => [h - y, x];
}
/** And back: from a box w by h on the page to "down". */
function unturn(dir, w, h) {
    if (dir === 'down') return (x, y) => [x, y];
    if (dir === 'up') return (x, y) => [x, h - y];
    if (dir === 'right') return (x, y) => [y, x];
    return (x, y) => [y, w - x];
}
const SIDE = {
    down: { top: 'N', bottom: 'S', left: 'W', right: 'E' }, up: { top: 'S', bottom: 'N', left: 'W', right: 'E' },
    right: { left: 'N', right: 'S', top: 'W', bottom: 'E' }, left: { right: 'N', left: 'S', top: 'W', bottom: 'E' },
};

/** Part of a drawing with all that is placed in it, moved and turned as one. */
class Part {
    constructor() { this.w = 0; this.h = 0; this.boxes = []; this.points = []; this.ports = new Map(); }
    add(p) { this.boxes.push(...p.boxes); this.points.push(...p.points); }
    apply(f) {
        for (const p of this.points) { const q = f(p[0], p[1]); p[0] = q[0]; p[1] = q[1]; }
        for (const b of this.boxes) { const p = f(b.x, b.y), q = f(b.x + b.w, b.y + b.h); b.x = Math.min(p[0], q[0]); b.y = Math.min(p[1], q[1]); b.w = Math.abs(p[0] - q[0]); b.h = Math.abs(p[1] - q[1]); }
    }
    move(dx, dy) { if (dx || dy) this.apply((x, y) => [x + dx, y + dy]); }
}

/**
 * Lays out a Model whose nodes are measured. `o` is { gap: { layer, node, edge },
 * pad, routing, aspect, prev: Map(id -> [x, y] of its middle before) }. Gives
 * `{ boxes, ways, lines, w, h }`: boxes for nodes, groups (`group: true`) and edge labels
 * (`edge`), and for each edge `{ pts, dir, redo }`; `redo` where a way has to be found by route.js.
 */
export function layered(m, o) {
    const L = new Layering(m, o), root = L.level(null, m.direction), t = turn(m.direction, root.w, root.h);
    root.apply(t);
    const ways = new Map();
    for (const [e, w] of L.ways) {
        const pts = [...w.a, ...w.mid, ...w.b];
        ways.set(e, { pts: pts.length > 1 ? tidy(pts) : pts, dir: w.dir, redo: w.redo || pts.length < 2 });
    }
    return { boxes: root.boxes, ways, lines: L.lines, w: across(m.direction) ? root.h : root.w, h: across(m.direction) ? root.w : root.h };
}

class Layering {
    constructor(m, o) {
        this.m = m; this.o = o; this.ways = new Map(); this.lines = null;
        const order = new Map(); let i = 0;
        for (const id of m.nodes.keys()) order.set(id, i++);
        // What is directly in each group, in the order it was first named.
        this.inside = new Map([[null, []]]);
        for (const g of m.groups.values()) this.inside.set(g.id, []);
        for (const n of m.nodes.values()) this.inside.get(n.group ?? null).push({ id: n.id, n });
        const first = (id) => Math.min(...this.inside.get(id).map((c) => (c.n ? order.get(c.id) : first(c.id))));
        const deep = [...m.groups.values()].sort((a, b) => m.chain(b.id).length - m.chain(a.id).length);
        for (const g of deep) this.inside.get(g.parent ?? null).push({ id: g.id, g });
        for (const l of this.inside.values()) l.sort((a, b) => (a.n ? order.get(a.id) : first(a.id)) - (b.n ? order.get(b.id) : first(b.id)));
        // Each edge belongs to the innermost group round both ends, and leads out of those below it.
        this.at = new Map([...this.inside.keys()].map((k) => [k, { own: [], out: [] }]));
        this.loops = new Map();
        for (const e of m.edges) {
            const w = { a: [], mid: [], b: [], dir: null, redo: false, back: false };
            this.ways.set(e, w);
            if (e.from === e.to) { if (!this.loops.has(e.from)) this.loops.set(e.from, []); this.loops.get(e.from).push(e); w.dir = this.dirOf(m.nodes.get(e.from).group); continue; }
            const up = m.chain(e.from), down = m.chain(e.to), top = up.find((g) => down.includes(g)) ?? null;
            const ga = m.groups.has(e.from) ? [e.from] : [], gb = m.groups.has(e.to) ? [e.to] : [];
            w.up = [...ga, ...up.slice(0, top == null ? up.length : up.indexOf(top))]; w.down = [...gb, ...down.slice(0, top == null ? down.length : down.indexOf(top))];
            w.dir = this.dirOf(top);
            w.redo = [...w.up, ...w.down].some((g) => g !== e.from && g !== e.to && this.loose(g));
            this.at.get(top).own.push(e);
            w.up.forEach((g, k) => this.at.get(g).out.push({ e, end: 'from', inner: k ? w.up[k - 1] : ga.length ? null : e.from }));
            w.down.forEach((g, k) => this.at.get(g).out.push({ e, end: 'to', inner: k ? w.down[k - 1] : gb.length ? null : e.to }));
        }
        // Which edges run against the layers, level by level.
        for (const [id, { own }] of this.at) {
            const items = this.inside.get(id), at = this.index(items), same = this.merged(items, at), q = own.map((e) => { const w = this.ways.get(e); return [same[at.get(w.up.length ? w.up[w.up.length - 1] : e.from)], same[at.get(w.down.length ? w.down[w.down.length - 1] : e.to)]]; });
            backEdges(items.length, q).forEach((b, k) => { this.ways.get(own[k]).back = !!b; });
        }
    }
    index(items) { return new Map(items.map((c, i) => [c.id, i])); }
    /** For each item the first of those that have to share its layer. */
    merged(items, at) {
        const to = items.map((_, i) => i);
        for (const s of this.m.same || []) { const q = s.map((id) => at.get(id)).filter((i) => i !== undefined); const r = Math.min(...q.map((i) => to[i])); for (const i of q) { const was = to[i]; to.forEach((t, k) => { if (t === was) to[k] = r; }); } }
        return to;
    }
    dirOf(g) { for (; g != null; g = this.m.groups.get(g).parent) if (this.m.groups.get(g).direction) return this.m.groups.get(g).direction; return this.m.direction; }
    loose(g) { return this.dirOf(g) !== this.dirOf(this.m.groups.get(g).parent ?? null); }

    /** Lays out what is in a group (null for the whole) and gives its Part, the group's border and title about it. */
    level(id, dir) {
        const { m, o } = this, group = id == null ? null : m.groups.get(id), items = this.inside.get(id), at = this.index(items), flat = across(dir);
        const subs = items.map((c) => {
            if (!c.g) return null;
            const own = this.dirOf(c.id), p = this.level(c.id, own);
            if (own === dir) return p;
            // Another direction inside: turned to the page and then to ours, a plain box to what is round it.
            p.apply(turn(own, p.w, p.h));
            const w = across(own) ? p.h : p.w, h = across(own) ? p.w : p.h;
            p.apply(unturn(dir, w, h)); p.w = flat ? h : w; p.h = flat ? w : h; p.ports = null;
            return p;
        });
        const { own, out } = this.at.get(id), outs = this.loose1(id) ? [] : out;
        const ends = (e) => { const w = this.ways.get(e); return [at.get(w.up.length ? w.up[w.up.length - 1] : e.from), at.get(w.down.length ? w.down[w.down.length - 1] : e.to)]; };
        const title = group && group.title, pad = o.pad, frame = group && { side: flat ? pad + (title ? title.h : 0) : pad, right: pad, top: pad + (title && dir === 'down' ? title.h : 0), bottom: pad + (title && dir === 'up' ? title.h : 0), title, titleAt: !title || flat ? null : dir === 'down' ? 'top' : 'bottom' };
        const whole = new Part(), linked = own.map(ends).concat(this.pairs(items, at)), busy = new Set(linked.flat()), parts = outs.length || m.lanes.length ? { of: new Int32Array(items.length), count: 1 } : components(items.length, linked), blocks = [], lone = [];
        for (const q of outs) if (q.inner != null) busy.add(at.get(q.inner));
        // In a group with ways out, what nothing is joined to stands under the rest too, if it is no
        // longer than that and out of the way: where the ways out are at the sides.
        const held = { top: false, bottom: false }, long = (i) => (subs[i] ? subs[i].h : flat ? items[i].n.w : items[i].n.h);
        if (outs.length && flat && busy.size) { const most = Math.max(...[...busy].map(long)); items.forEach((_, i) => { if (!busy.has(i) && long(i) <= most) parts.of[i] = parts.count++; }); }
        for (let k = 0; k < parts.count; k++) {
            const mine = items.map((_, i) => i).filter((i) => parts.of[i] === k), name = new Map(mine.map((i, j) => [i, j]));
            const edges = own.filter((e) => parts.of[ends(e)[0]] === k).map((e) => ({ e, ends: ends(e).map((i) => name.get(i)) }));
            const alone = mine.length === 1 && !busy.has(mine[0]) && !m.lanes.length && (k > 0 || !outs.length), b = new Block(this, mine.map((i) => items[i]), mine.map((i) => subs[i]), edges, alone ? [] : outs.map((q) => ({ ...q, at: q.inner == null ? -1 : name.get(at.get(q.inner)) })), dir, frame);
            (alone ? lone : blocks).push(b.part);
            // Where edges leave, the block itself reaches to the border.
            if (frame && b.top) held.top = true;
            if (frame && b.bottom) held.bottom = true;
        }
        const ends2 = outs.length && blocks.length ? [held.top ? frame.top : 0, held.bottom ? frame.bottom : 0] : null;
        if (held.top) frame.top = 0;
        if (held.bottom) frame.bottom = 0;
        // Unconnected parts stand side by side in rows across the page, whatever the direction, and single things under them.
        const size = (b) => (flat ? { w: b.h, h: b.w } : b), p = packWithLone(blocks.map(size), lone.map(size), { gap: o.gap.node * 1.4, aspect: o.aspect, held: ends2 && dir === 'left' ? ends2.reverse() : ends2 });
        blocks.push(...lone);
        blocks.forEach((b, i) => { const [x, y] = p.at[i]; if (dir === 'left' || dir === 'up') { if (flat) b.move(y, p.w - x - b.h); else b.move(x, p.h - y - b.h); } else if (flat) b.move(y, x); else b.move(x, y); whole.add(b); for (const [e, x0] of b.ports) whole.ports.set(e, x0); });
        whole.w = flat ? p.h : p.w; whole.h = flat ? p.w : p.h;
        if (!group) return whole;
        const wide = title ? title.w + 2 * pad : 0;
        let dx = frame.side, dy = frame.top, w = whole.w + frame.side + frame.right, h = whole.h + frame.top + frame.bottom;
        if (!flat && w < wide) { dx += (wide - w) / 2; w = wide; }
        if (flat && h < wide && !outs.length) { dy += (wide - h) / 2; h = wide; }
        whole.move(dx, dy);
        for (const [e, x] of whole.ports) whole.ports.set(e, x + dx);
        whole.w = w; whole.h = h;
        whole.boxes.unshift({ id, group: true, x: 0, y: 0, w, h });
        return whole;
    }
    loose1(id) { return id != null && this.loose(id); }
    pairs(items, at) { const out = []; for (const s of this.m.same || []) { const q = s.map((id) => at.get(id)).filter((i) => i !== undefined); for (let i = 1; i < q.length; i++) out.push([q[0], q[i]]); } return out; }
}

/** One connected part of a level: a layered graph with bends, labels, ports and all. */
class Block {
    constructor(L, items, subs, edges, outs, dir, frame) {
        Object.assign(this, { L, o: L.o, dir, flat: across(dir), frame, nodes: [], segs: [], chains: [], flats: [], part: new Part() });
        const { m } = L;
        items.forEach((c, i) => {
            const s = subs[i], w = s ? s.w : this.flat ? c.n.h : c.n.w, h = s ? s.h : this.flat ? c.n.w : c.n.h, was = this.o.prev && this.o.prev.get(c.id);
            this.nodes.push({ kind: 'item', item: c, sub: s, bw: w, bh: h, halo: { l: 0, r: 0, t: 0, b: 0 }, band: c.n && m.lanes.length ? m.lanes.findIndex((l) => l.id === String(c.n.lane)) : 0, prev: was ? was[this.flat ? 1 : 0] : null, N: [], S: [], sides: { W: 0, E: 0 } });
        });
        this.rank(items, edges, outs);
        for (const v of this.nodes) if (v.kind === 'item') this.loops(v);
        for (const v of this.nodes) { if (v.kind === 'item') { v.w = v.bw + v.halo.l + v.halo.r; v.h = v.bh + v.halo.t + v.halo.b; v.mid = (v.halo.l - v.halo.r) / 2; } else v.mid = 0; }
        for (const s of this.segs) { s.fu = this.share(s.u, s.from); s.fv = this.share(s.v, s.to); }
        this.order = new Order({ nodes: this.nodes, segs: this.segs, flats: this.flats.map((f) => [f.u, f.v]) }).run();
        this.layers = this.order.layers;
        this.spread();
        this.across();
        this.along();
        this.draw(outs);
    }
    /** Where a settled end stands along its node, 0 to 1. */
    share(v, end) { const n = this.nodes[v]; return end && end.off != null && n.w ? (end.off + n.mid + n.w / 2) / n.w : null; }

    /**
     * With `fold`, a layer that makes a strip of the whole is cut into several, until that is no more than `fold` times as
     * broad as deep: what leads on comes last, so that its edges stay short.
     */
    folded(rank, rows, same) {
        const { nodes, o } = this;
        if (!o.fold || this.L.m.lanes.length || same.some((s, i) => s !== i)) return rank;
        const layers = [], leads = new Uint8Array(rank.length), broad = (l) => l.items.reduce((s, i) => s + nodes[i].bw + o.gap.node, 0) / l.cuts, deep = (l) => l.cuts * (Math.max(...l.items.map((i) => nodes[i].bh)) + o.gap.layer);
        for (const [u] of rows) leads[u] = 1;
        rank.forEach((k, i) => { (layers[k] ||= { items: [], cuts: 1 }).items.push(i); });
        for (let turn = 0; turn < rank.length; turn++) {
            const widest = layers.reduce((a, l) => (broad(l) > broad(a) ? l : a));
            if (widest.cuts >= widest.items.length || broad(widest) <= o.fold * layers.reduce((s, l) => s + deep(l), 0)) break;
            widest.cuts++;
        }
        let first = 0;
        for (const l of layers) {
            const each = broad(l);
            let at = 0;
            for (const i of [...l.items].sort((a, b) => leads[a] - leads[b] || a - b)) { const w = nodes[i].bw + o.gap.node; rank[i] = first + Math.min(l.cuts - 1, Math.floor((at + w / 2) / each)); at += w; }
            first += l.cuts;
        }
        return rank;
    }

    rank(items, edges, outs) {
        const { L, nodes } = this, at = L.index(items), same = L.merged(items, at), rows = [];
        for (const q of edges) { q.w = L.ways.get(q.e); [q.u, q.v] = q.w.back ? [q.ends[1], q.ends[0]] : q.ends; if (same[q.u] !== same[q.v]) rows.push([same[q.u], same[q.v], q.e.length || 1, q.e.weight]); }
        const r = simplex(items.length, rows, { even: true }), rank = this.folded(same.map((s) => Math.round(r[s])), rows, same), depth = Math.max(...rank) + 1;
        // A gap where an edge says something gets a layer for what is said, next to where the edge begins.
        const says = new Array(depth).fill(false);
        for (const q of edges) if (q.e.block && same[q.u] !== same[q.v]) { q.gap = q.w.back ? rank[q.v] - 1 : rank[q.u]; says[q.gap] = true; }
        const top = outs.some((q) => !this.exits(q)), bottom = outs.some((q) => this.exits(q)), layerOf = [];
        this.kinds = top ? ['port'] : [];
        for (let k = 0; k < depth; k++) { layerOf.push(this.kinds.length); this.kinds.push('item'); if (says[k]) this.kinds.push('label'); }
        if (bottom) this.kinds.push('port');
        this.top = top; this.bottom = bottom;
        items.forEach((_, i) => { nodes[i].layer = layerOf[rank[i]]; });
        for (const q of edges) {
            if (same[q.u] === same[q.v]) { this.flats.push({ e: q.e, w: q.w, u: q.ends[0], v: q.ends[1] }); continue; }
            this.chain(q.e, q.w, 'mid', q.u, q.v, q.gap === undefined ? -1 : layerOf[q.gap] + 1, q.w.back);
        }
        const last = this.kinds.length - 1;
        if (this.frame && (this.frame.titleAt === 'top' && top || this.frame.titleAt === 'bottom' && bottom)) nodes.push({ kind: 'title', w: this.frame.title.w + 8, h: 0, bw: 0, layer: this.frame.titleAt === 'top' ? 0 : last, band: -1, prev: null });
        // Edges of one trunk come through one port, and those that go on to one node from there are one line.
        const trunks = new Map(), lines = new Map();
        for (const q of outs) {
            const low = this.exits(q), trunk = q.e.trunk && `${q.e.trunk}\n${low}`, port = { kind: 'port', w: trunk ? 20 : 1, h: 0, bw: 0, layer: low ? last : 0, band: 0, prev: null, out: q };
            q.port = trunks.has(trunk) ? trunks.get(trunk) : nodes.push(port) - 1;
            if (trunk) trunks.set(trunk, q.port);
            if (q.at < 0) continue;
            const w = L.ways.get(q.e), part = q.end === 'from' ? 'a' : 'b', key = trunk && `${q.port}\n${q.at}\n${part}`, had = lines.get(key);
            if (had) { this.chains.push({ ...had, e: q.e, w }); continue; }
            if (low) this.chain(q.e, w, part, q.at, q.port, -1, part === 'b'); else this.chain(q.e, w, part, q.port, q.at, -1, part === 'a');
            if (trunk) lines.set(key, this.chains[this.chains.length - 1]);
        }
    }
    /** Whether an edge leaves its group below: as its source where the edge runs down, as its target where it runs up. */
    exits(q) { return (q.end === 'from') !== this.L.ways.get(q.e).back; }

    chain(e, w, part, u, v, label, back) {
        const { nodes } = this, to = nodes[v].layer, c = { e, w, part, back, segs: [], label: -1 }, pull = e.weight;
        const start = nodes[u].kind === 'item' ? this.end(nodes[u], e, w, part, true, back) : { off: 0 }, stop = nodes[v].kind === 'item' ? this.end(nodes[v], e, w, part, false, back) : { off: 0 };
        let a = u;
        for (let l = nodes[u].layer + 1; l <= to; l++) {
            let b = v;
            if (l < to) {
                const say = l === label, t = e.block, src = back ? v : u, dst = back ? u : v;
                b = nodes.push({ kind: say ? 'label' : 'bend', w: say ? (this.flat ? t.h : t.w) + 10 : 1, h: say ? (this.flat ? t.w : t.h) + 6 : 0, bw: 0, layer: l, band: nodes[say ? src : dst].band, prev: null }) - 1;
                if (say) c.label = b;
            }
            const s = { u: a, v: b, pull, trunk: e.trunk || null, from: a === u ? start : { off: 0 }, to: b === v ? stop : { off: 0 } };
            c.segs.push(this.segs.push(s) - 1);
            a = b;
        }
        const first = this.segs[c.segs[0]], final = this.segs[c.segs[c.segs.length - 1]];
        if (nodes[u].kind === 'item') nodes[u].S.push({ end: start, other: () => first.v, e });
        if (nodes[v].kind === 'item') nodes[v].N.push({ end: stop, other: () => final.u, e });
        c.start = start; c.stop = stop; c.u = u; c.v = v;
        this.chains.push(c);
    }

    /**
     * How an edge meets a node: `off`, the px right of its middle, or null where
     * that is still to be chosen; `lead`, the points from the node's border to there.
     */
    end(node, e, w, part, out, back) {
        const { item, sub, bw, bh, halo, sides } = node;
        if (sub) return sub.ports && sub.ports.has(e) ? { off: sub.ports.get(e) - bw / 2 } : { off: null };
        // The upper end of an edge is its source, unless it runs back.
        const port = part === 'a' || (part === 'mid' && out !== back) ? e.fromPort : e.toPort;
        if (port == null) return { off: null };
        const n = item.n, r = rowAt(n, port), natural = out ? 'S' : 'N';
        let side, along = null;
        if (r != null) {
            if (this.flat) return { off: r - n.h / 2, row: true };
            side = out ? 'E' : 'W'; along = this.dir === 'up' ? n.h - r : r;
        } else side = SIDE[this.dir][sideOf(port)];
        if (!side || side === natural) return { off: null };
        if (side === 'W' || side === 'E') {
            const k = sides[side]++, s = side === 'E' ? 1 : -1, margin = (halo[side === 'E' ? 'r' : 'l'] += k ? 8 : 14);
            along ??= bh / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.min(12, bh / 5);
            const x = s > 0 ? bw : 0;
            return { off: s * (bw / 2 + margin), lead: [[x, along], [x + s * margin, along]] };
        }
        const d = (halo[out ? 't' : 'b'] += 14), margin = (halo.r += 14), y = out ? 0 : bh;
        return { off: bw / 2 + margin, lead: [[bw / 2, y], [bw / 2, y + (out ? -d : d)], [bw + margin, y + (out ? -d : d)]] };
    }

    loops(v) {
        const list = v.item.n ? this.L.loops.get(v.item.id) || [] : [];
        v.loops = list.map((e, i) => {
            const t = e.block, tw = t ? (this.flat ? t.h : t.w) : 0, d = Math.min(v.bh / 2 - 2, 9 + 7 * i), x = v.halo.r + (i ? 9 : 18);
            v.halo.r = x + (t ? tw + 5 : 0);
            return { e, d, x };
        });
        if (list.length) v.halo.r += 4;
    }

    /** Spreads the ends that may stand anywhere along their side, in the order of where they go. */
    spread() {
        const { nodes, order: { pos } } = this;
        for (const f of this.flats) {
            f.near = Math.abs(pos[f.u] - pos[f.v]) === 1;
            if (f.near) continue;
            for (const [a, b, key] of [[f.u, f.v, 'pu'], [f.v, f.u, 'pv']]) { const end = { off: null }; f[key] = end; nodes[a].N.push({ end, other: () => b, e: f.e }); }
        }
        for (const v of nodes) {
            if (v.kind !== 'item') continue;
            const narrow = v.item.n && ['diamond', 'ellipse', 'circle', 'hexagon', 'start', 'end', 'person'].includes(v.item.n.shape) ? 0.4 : 0.78;
            for (const side of [v.N, v.S]) {
                const free = side.filter((q) => q.end.off == null), k = free.length;
                if (!k) continue;
                const main = free[0];
                free.sort((a, b) => pos[a.other()] - pos[b.other()]);
                const step = k > 1 ? Math.min(24, (v.bw * narrow) / (k - 1)) : 0, held = side.filter((q) => q.end.off != null && !q.end.lead).length;
                // Of two, the one named first goes straight on from the middle where the other then still keeps off
                // the corner; on a short side they stand on either side of the middle.
                const room = Math.min((v.bw * narrow) / 2, v.bw / 2 - Math.min(10, v.bw * 0.28)), mid = k === 2 && room >= 14 && !held ? free.indexOf(main) : (k - 1) / 2;
                free.forEach((q, i) => { q.end.off = (i - mid) * (k !== 2 ? step : mid === 0.5 ? Math.min(step, 2 * room) : Math.min(step, room)); q.end.free = !v.sub; });
            }
        }
    }

    across() {
        const { nodes, segs, layers, o } = this, { node, edge } = o.gap, beside = new Map();
        for (const s of segs) { s.pu = s.from.off + nodes[s.u].mid; s.pv = s.to.off + nodes[s.v].mid; }
        for (const f of this.flats) if (f.near) beside.set(Math.min(f.u, f.v) + ':' + Math.max(f.u, f.v), 30 + (f.e.block ? (this.flat ? f.e.block.h : f.e.block.w) + 12 : 0));
        const thin = (v) => v.kind === 'bend' || v.kind === 'port';
        const room = (a, b) => {
            const p = nodes[a], q = nodes[b], gap = beside.get(Math.min(a, b) + ':' + Math.max(a, b)) || (p.kind === 'item' && q.kind === 'item' ? node : thin(p) && thin(q) ? edge : Math.max(edge, 12));
            return p.w / 2 + q.w / 2 + Math.max(gap, p.kind === 'item' && q.kind === 'item' ? node : 0);
        };
        const { lanes } = this.L.m;
        if (lanes.length) {
            const r = placeInLanes({ nodes, segs }, layers, room, lanes.length, 16, lanes.map((l) => l.room || 60));
            this.x = r.x; this.L.lines = r.lines;
        } else this.x = place({ nodes, segs }, layers, room);
        // A port no edge leads to inside stands over the middle, or as near as there is room.
        for (const l of layers) l.forEach((v, i) => {
            if (nodes[v].kind !== 'port' || nodes[v].out.at >= 0) return;
            let lo = Infinity, hi = -Infinity;
            nodes.forEach((n, k) => { if (n.kind === 'item') { lo = Math.min(lo, this.x[k] - n.w / 2); hi = Math.max(hi, this.x[k] + n.w / 2); } });
            const least = i ? this.x[l[i - 1]] + room(l[i - 1], v) : -Infinity, most = i + 1 < l.length ? this.x[l[i + 1]] - room(v, l[i + 1]) : Infinity;
            this.x[v] = Math.max(least, Math.min(most, (lo + hi) / 2));
        });
        this.slip();
        let lo = Infinity, hi = -Infinity;
        nodes.forEach((n, i) => { lo = Math.min(lo, this.x[i] - n.w / 2); hi = Math.max(hi, this.x[i] + n.w / 2); });
        if (lanes.length) { lo = this.L.lines[0]; hi = this.L.lines[lanes.length]; this.L.lines = this.L.lines.map((v) => v - lo); }
        for (let i = 0; i < nodes.length; i++) this.x[i] -= lo;
        this.part.w = hi - lo;
    }

    /** Takes out the smallest bends by moving an end along its node. */
    slip() {
        for (const s of this.segs) {
            const jog = this.x[s.v] + s.pv - this.x[s.u] - s.pu;
            if (Math.abs(jog) < 0.5 || Math.abs(jog) > 9) continue;
            for (const [v, end, by, key, side] of [[s.v, s.to, -jog, 'pv', 'N'], [s.u, s.from, jog, 'pu', 'S']]) {
                const n = this.nodes[v];
                if (!end.free || Math.abs(end.off + by) > Math.max(n.bw / 2 - 10, n.bw * 0.22) || n[side].some((q) => q.end !== end && Math.abs(q.end.off - end.off - by) < 9)) continue;
                end.off += by; s[key] += by;
                break;
            }
        }
    }

    along() {
        const { nodes, segs, kinds, frame, o } = this, count = kinds.length, high = new Array(count).fill(0), wires = Array.from({ length: count + 1 }, () => []);
        nodes.forEach((n) => { high[n.layer] = Math.max(high[n.layer], n.h); });
        if (frame && this.top) high[0] = frame.top;
        if (frame && this.bottom) high[count - 1] = frame.bottom;
        // Those of a trunk that begin or end at one place run across on one level.
        const trunks = new Map();
        segs.forEach((s) => {
            s.p = this.x[s.u] + s.pu; s.q = this.x[s.v] + s.pv;
            const key = !s.trunk ? null : nodes[s.u].kind === 'port' ? `u${s.u}` : nodes[s.v].kind === 'bend' ? null : `v${s.v}:${Math.round(s.q)}:${s.trunk}`, had = trunks.get(key);
            if (had) { s.wire = had; had.top.push(s.p); had.bottom.push(s.q); return; }
            s.wire = { top: [s.p], bottom: [s.q] }; wires[nodes[s.v].layer].push(s.wire);
            if (key) trunks.set(key, s.wire);
        });
        for (const f of this.flats) if (!f.near) { f.wire = { top: [], bottom: [this.x[f.u] + f.pu.off + nodes[f.u].mid, this.x[f.v] + f.pv.off + nodes[f.v].mid] }; wires[nodes[f.u].layer].push(f.wire); }
        this.y0 = []; this.y1 = []; this.lines = [];
        let y = 0;
        const step = Math.max(8, o.gap.edge * 0.75);
        for (let l = 0; l < count; l++) {
            const n = levels(wires[l], step), plain = kinds[l] === 'item' && kinds[l - 1] === 'item';
            let gap = l ? (plain ? o.gap.layer : kinds[l] === 'port' || kinds[l - 1] === 'port' ? 12 : 18) : 0;
            if (n) gap = Math.max(gap, 30 + (n - 1) * step);
            if (o.routing === 'spline' && l) { let far = 0; for (const w of wires[l]) if (w.levels.length) far = Math.max(far, Math.abs(w.bottom[0] - (w.top[0] ?? w.bottom[1]))); gap = Math.max(gap, Math.min(120, far * 0.24)); }
            this.lines.push((k) => this.y0[l] - gap + (gap - (n - 1) * step) / 2 + k * step - (gap > 34 && n ? Math.min(6, (gap - 34) / 4) : 0));
            y += gap; this.y0.push(y); y += high[l]; this.y1.push(y);
        }
        // A group whose edges run sideways is at least as long as its title.
        const short = frame && frame.title && this.flat && (this.top || this.bottom) ? frame.title.w + 2 * o.pad - y - (this.top ? 0 : frame.top) - (this.bottom ? 0 : frame.bottom) : 0;
        if (short > 0) {
            for (let l = 0; l < count; l++) { if (l || !this.top) this.y0[l] += short / 2; this.y1[l] += short / 2; }
            y += short;
            if (this.bottom) this.y1[count - 1] = y;
        }
        this.part.h = y;
    }

    draw(outs) {
        const { nodes, part, x, y0, y1, o } = this, curved = o.routing === 'spline', point = (px, py) => { const p = [px, py]; part.points.push(p); return p; };
        for (const [i, v] of nodes.entries()) {
            if (v.kind !== 'item') continue;
            const l = v.layer, bx = x[i] - v.w / 2 + v.halo.l, by = y0[l] + (y1[l] - y0[l] - v.h) / 2 + v.halo.t;
            v.bx = bx; v.by = by;
            if (v.sub) { v.sub.move(bx, by); part.add(v.sub); } else part.boxes.push({ id: v.item.id, x: bx, y: by, w: v.bw, h: v.bh });
            for (const { e, d, x: out } of v.loops) {
                const cy = by + v.bh / 2, r = bx + v.bw, w = this.L.ways.get(e);
                w.mid = [point(r, cy - d), point(r + out, cy - d), point(r + out, cy + d), point(r, cy + d)];
                if (e.block) this.label(e, r + out + 5 + (this.flat ? e.block.h : e.block.w) / 2, cy);
            }
        }
        for (const c of this.chains) {
            const u = nodes[c.u], v = nodes[c.v], pts = [], a = this.segs[c.segs[0]];
            if (u.kind === 'item') { if (c.start.lead) for (const [px, py] of c.start.lead) pts.push(point(u.bx + px, u.by + py)); else pts.push(point(x[c.u] + a.pu, u.by + u.bh)); } else pts.push(point(x[c.u], 0));
            for (const i of c.segs) {
                const s = this.segs[i], l = nodes[s.v].layer, { p, q } = s, many = s.wire.top.length > 1;
                if (many && Math.abs(p - q) < 0.5) continue;
                if (curved) { if (s.wire.levels.length) pts.push(point(p, y1[l - 1]), point(q, y0[l])); } else if (many) { const yy = this.lines[l](s.wire.levels[0][2]); pts.push(point(p, yy), point(q, yy)); } else for (const [x0, x1, k] of s.wire.levels) pts.push(point(x0, this.lines[l](k)), point(x1, this.lines[l](k)));
            }
            const z = this.segs[c.segs[c.segs.length - 1]];
            if (v.kind === 'item') { if (c.stop.lead) for (const [px, py] of c.stop.lead.slice().reverse()) pts.push(point(v.bx + px, v.by + py)); else pts.push(point(x[c.v] + z.pv, v.by)); } else pts.push(point(x[c.v], part.h));
            if (c.back) pts.reverse();
            // What leads out of a group is added to what led out of the groups in it.
            if (c.part === 'a') c.w.a.push(...pts); else if (c.part === 'b') c.w.b.unshift(...pts); else c.w.mid = pts;
            if (c.label >= 0) this.label(c.e, x[c.label], (y0[nodes[c.label].layer] + y1[nodes[c.label].layer]) / 2);
        }
        for (const f of this.flats) {
            const u = nodes[f.u], v = nodes[f.v], l = u.layer;
            if (f.near) {
                const right = v.bx > u.bx, cy = (Math.max(u.by, v.by) + Math.min(u.by + u.bh, v.by + v.bh)) / 2, p = right ? u.bx + u.bw : u.bx, q = right ? v.bx : v.bx + v.bw;
                f.w.mid = [point(p, cy), point(q, cy)];
                if (f.e.block) this.label(f.e, (p + q) / 2, cy);
            } else {
                const [[p, q, k]] = f.wire.levels, yy = this.lines[l](k);
                f.w.mid = [point(p, u.by), point(p, yy), point(q, yy), point(q, v.by)];
            }
        }
        for (const q of outs) part.ports.set(q.e, x[q.port]);
    }
    label(e, cx, cy) {
        if (this.L.ways.get(e).redo) return;
        const w = this.flat ? e.block.h : e.block.w, h = this.flat ? e.block.w : e.block.h;
        this.part.boxes.push({ edge: e, x: cx - w / 2, y: cy - h / 2, w, h });
    }
}
