// lib/diagram/tree.js — trees: tidy ones, whose subtrees keep their shape
// wherever they are and stand as near each other as they can (Reingold and
// Tilford, Buchheim's even spacing), mind maps to both sides, and rings round a root.

import { turn } from "./layered.js";
import { pack } from "./pack.js";

/** The nodes as trees: the first edge into a node is the branch it hangs on, the others are `extra`. */
export function forest(m) {
    const kids = new Map(), into = new Map(), extra = new Set(), branch = new Map(), seen = new Set(), roots = [];
    for (const id of m.nodes.keys()) kids.set(id, []);
    for (const e of m.edges) if (m.nodes.has(e.to) && e.from !== e.to) into.set(e.to, (into.get(e.to) || 0) + 1);
    const grow = (root) => {
        roots.push(root); seen.add(root);
        const queue = [root];
        for (let h = 0; h < queue.length; h++) for (const e of m.edges) {
            if (e.from !== queue[h] || !m.nodes.has(e.to) || seen.has(e.to)) continue;
            seen.add(e.to); kids.get(e.from).push(e.to); branch.set(e.to, e); queue.push(e.to);
        }
    };
    for (const id of m.nodes.keys()) if (!into.get(id)) grow(id);
    for (const id of m.nodes.keys()) if (!seen.has(id)) grow(id);
    const used = new Set(branch.values());
    for (const e of m.edges) if (!used.has(e)) extra.add(e);
    return { roots, kids, branch, extra };
}

/** One tree from `root`, its layers running down. `only` limits the root's own branches. */
function tidyTree(m, f, root, o, dir, only) {
    const flat = dir === 'right' || dir === 'left', high = [], says = [], gap = o.gap.node;
    const make = (id, depth) => {
        const n = m.nodes.get(id), t = { id, w: flat ? n.h : n.w, h: flat ? n.w : n.h, depth, x: 0, kids: [] }, e = f.branch.get(id), b = depth && e.block;
        t.wide = Math.max(t.w, b ? (flat ? b.h : b.w) + 10 : 0);
        high[depth] = Math.max(high[depth] || 0, t.h); says[depth] = Math.max(says[depth] || 0, b ? (flat ? b.w : b.h) + 14 : 0);
        t.kids = (depth ? f.kids.get(id) : only || f.kids.get(id)).map((k) => make(k, depth + 1));
        return t;
    };
    const fit = (t) => {
        const own = [-t.wide / 2, t.wide / 2];
        if (!t.kids.length) return { lo: [own[0]], hi: [own[1]] };
        const c = t.kids.map(fit), at = [0];
        for (let i = 1; i < c.length; i++) {
            // How far right this subtree has to stand, and which one before it says so.
            let far = -Infinity, by = i - 1;
            for (let j = i - 1; j >= 0; j--) {
                let d = -Infinity;
                for (let k = 0; k < Math.min(c[i].lo.length, c[j].hi.length); k++) d = Math.max(d, at[j] + c[j].hi[k] + gap * (k ? 1.25 : 1) - c[i].lo[k]);
                if (d > far + 0.01) { far = d; by = j; }
            }
            at.push(far);
            // Small ones between two large ones share the room there is.
            const near = by < i - 1 ? Math.max(...c[i].lo.slice(0, c[i - 1].hi.length).map((lo, k) => at[i - 1] + c[i - 1].hi[k] + gap * (k ? 1.25 : 1) - lo)) : far;
            for (let j = by + 1; j < i; j++) at[j] += ((far - near) * (j - by)) / (i - by);
        }
        const mid = (at[0] + at[at.length - 1]) / 2, lo = [own[0]], hi = [own[1]];
        t.kids.forEach((k, i) => {
            k.x = at[i] - mid;
            c[i].lo.forEach((v, d) => { lo[d + 1] = Math.min(lo[d + 1] ?? Infinity, v + k.x); });
            c[i].hi.forEach((v, d) => { hi[d + 1] = Math.max(hi[d + 1] ?? -Infinity, v + k.x); });
        });
        return { lo, hi };
    };
    const t = make(root, 0), s = fit(t), left = Math.min(...s.lo), right = Math.max(...s.hi), y = [0], list = [];
    for (let d = 1; d < high.length; d++) y.push(y[d - 1] + high[d - 1] + o.gap.layer + says[d]);
    const walk = (q, x) => { q.x = x; q.y = y[q.depth]; list.push(q); for (const k of q.kids) walk(k, x + k.x); };
    walk(t, -left);
    const w = right - left, h = y[y.length - 1] + high[high.length - 1], to = turn(dir, w, h), boxes = [], ways = new Map();
    for (const q of list) {
        const [ax, ay] = to(q.x - q.w / 2, q.y), [bx, by] = to(q.x + q.w / 2, q.y + q.h);
        boxes.push({ id: q.id, x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(ax - bx), h: Math.abs(ay - by) });
        for (const k of q.kids) {
            const e = f.branch.get(k.id), foot = q.y + q.h, row = q.y + high[q.depth], b = e.block, say = b ? (flat ? b.w : b.h) + 14 : 0;
            let pts;
            if (o.routing === 'ortho') { const m2 = k.y - says[k.depth] - o.gap.layer / 2; pts = Math.abs(q.x - k.x) < 0.5 ? [[q.x, foot], [k.x, k.y]] : [[q.x, foot], [q.x, m2], [k.x, m2], [k.x, k.y]]; }
            else if (o.routing === 'spline') pts = [[q.x, foot], ...(row > foot + 0.5 ? [[q.x, row]] : []), ...(say ? [[k.x, k.y - say]] : []), [k.x, k.y]];
            else pts = [[q.x, foot], [k.x, k.y]];
            ways.set(e, { pts: pts.map(([px, py]) => to(px, py)), dir, shared: true });
            if (b && o.routing !== 'straight') {
                const [cx, cy] = to(k.x, k.y - 11 - (flat ? b.w : b.h) / 2);
                boxes.push({ edge: e, x: cx - b.w / 2, y: cy - b.h / 2, w: b.w, h: b.h });
            }
        }
    }
    const [rx, ry] = to(t.x, t.y + t.h / 2);
    return { boxes, ways, w: flat ? h : w, h: flat ? w : h, root: [rx, ry], size: w };
}

const shift = (p, dx, dy) => { for (const b of p.boxes) { b.x += dx; b.y += dy; } for (const w of p.ways.values()) w.pts = w.pts.map(([x, y]) => [x + dx, y + dy]); };

/** Trees side by side; a mind map's root has its branches on both sides. */
export function tree(m, o) {
    const f = forest(m), parts = f.roots.map((r) => {
        if (m.type !== 'mindmap') return tidyTree(m, f, r, o, m.direction);
        // The branches in their order, as many to the right as make both sides alike in height.
        const kids = f.kids.get(r), size = kids.map((k) => tidyTree(m, f, k, o, 'right').size + o.gap.node), all = size.reduce((a, b) => a + b, 0);
        let cut = kids.length, least = Infinity, sum = 0;
        if (kids.length > 2) for (let i = 0; i <= kids.length; i++) { if (Math.abs(all - 2 * sum) < least) { least = Math.abs(all - 2 * sum); cut = i; } sum += size[i] || 0; }
        const a = tidyTree(m, f, r, o, 'right', kids.slice(0, cut));
        if (cut === kids.length) return a;
        const b = tidyTree(m, f, r, o, 'left', kids.slice(cut));
        b.boxes = b.boxes.filter((q) => q.id !== r);
        const rw = m.nodes.get(r).w / 2;
        // Both halves know the root by the middle of its box.
        const pa = [rw, a.root[1]], pb = [b.w - rw, b.root[1]];
        shift(a, pb[0] - pa[0], 0); shift(b, 0, pa[1] - pb[1]);
        const top = Math.min(0, pa[1] - pb[1]);
        shift(a, 0, -top); shift(b, 0, -top);
        return { boxes: a.boxes.concat(b.boxes), ways: new Map([...a.ways, ...b.ways]), w: pb[0] - pa[0] + a.w, h: Math.max(a.h, b.h + pa[1] - pb[1]) - top };
    });
    const p = pack(parts, { gap: o.gap.node * 2, aspect: m.direction === 'down' || m.direction === 'up' ? 4 : 0.6 }), boxes = [], ways = new Map();
    parts.forEach((q, i) => { shift(q, ...p.at[i]); boxes.push(...q.boxes); for (const [e, w] of q.ways) ways.set(e, w); });
    for (const e of f.extra) ways.set(e, { pts: [], dir: m.direction, redo: true });
    return { boxes, ways, w: p.w, h: p.h };
}

/** Rings round the root: each branch has a part of the turn as wide as its leaves need. */
export function radial(m, o) {
    const f = forest(m), n = m.nodes, need = new Map(), at = new Map(), depth = new Map();
    const weigh = (id) => { const b = n.get(id), w = Math.max(b.h + 14, (b.w + b.h) * 0.45 + 10, f.kids.get(id).reduce((a, k) => a + weigh(k), 0)); need.set(id, w); return w; };
    // Several roots stand round a middle that is not drawn.
    const top = f.roots.length > 1 ? 1 : 0, all = f.roots.reduce((a, r) => a + weigh(r), 0);
    let deepest = 0;
    const lay = (id, a0, a1, d) => {
        at.set(id, (a0 + a1) / 2); depth.set(id, d); deepest = Math.max(deepest, d);
        const kids = f.kids.get(id), sum = kids.reduce((a, k) => a + need.get(k), 0), span = d ? Math.min(a1 - a0, ((a1 - a0) * sum) / need.get(id)) : a1 - a0;
        let a = (a0 + a1 - span) / 2;
        for (const k of kids) { const w = (span * need.get(k)) / sum; lay(k, a, a + w, d + 1); a += w; }
    };
    let turned = -Math.PI / 2;
    for (const r of f.roots) { const w = (2 * Math.PI * need.get(r)) / all; lay(r, turned, turned + w, top); turned += w; }
    const ids = [...n.keys()], ring = [0];
    for (let d = 1; d <= deepest; d++) ring.push(ring[d - 1] + o.gap.layer * 1.3 + 40);
    const place = () => ids.map((id) => { const b = n.get(id), r = ring[depth.get(id)], x = r * 1.12 * Math.cos(at.get(id)), y = r * Math.sin(at.get(id)); return { id, x: x - b.w / 2, y: y - b.h / 2, w: b.w, h: b.h }; });
    let boxes = place();
    // Each ring moves out until nothing on it touches anything on it or within.
    for (let d = 1; d <= deepest; d++) for (let k = 0; k < 80; k++) {
        const on = boxes.filter((b) => depth.get(b.id) === d), below = boxes.filter((b) => depth.get(b.id) <= d);
        const hit = on.some((a) => below.some((b) => a !== b && a.x < b.x + b.w + 14 && b.x < a.x + a.w + 14 && a.y < b.y + b.h + 12 && b.y < a.y + a.h + 12));
        if (!hit) break;
        const by = 0.05 * ring[d] + 4;
        for (let q = d; q <= deepest; q++) ring[q] += by;
        boxes = place();
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of boxes) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    for (const b of boxes) { b.x -= x0; b.y -= y0; }
    return { boxes, w: x1 - x0, h: y1 - y0 };
}
