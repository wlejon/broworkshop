// lib/tailor/lay.js — pieces laid on cloth, folded along its length or flat, with the grain, the nap
// and the pattern of the cloth minded, and how much to buy; and pieces laid on paper for printing.

import { box, cm, turned } from './curve.js';
import { fabricOf } from './measures.js';

const flip = ([x, y]) => [-x, y];
// From where to where a ring reaches in each centimetre of height: what is between is taken for full.
function rowsOf(ring) {
    const { hi } = box(ring), rows = Array.from({ length: Math.max(1, Math.ceil(hi[1] - 1e-6)) }, () => [Infinity, -Infinity]);
    ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length], lo = Math.min(a[1], b[1]), up = Math.max(a[1], b[1]), at = (y) => (up - lo < 1e-9 ? a[0] : a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]));
        for (let j = Math.max(0, Math.floor(lo)); j < rows.length && j <= up; j++) for (const x of up - lo < 1e-9 ? [a[0], b[0]] : [at(Math.max(lo, j)), at(Math.min(up, j + 1))]) { if (x < rows[j][0]) rows[j][0] = x; if (x > rows[j][1]) rows[j][1] = x; }
    });
    return rows;
}
/** A piece as it can be put down: turned by `degrees`, mirrored or not, its lowest left corner at [0, 0]. `to` takes its own points there. */
function item(piece, ring, { degrees = 0, mirror = false, ...more } = {}) {
    const way = (p) => turned(mirror ? flip(p) : p, degrees), moved = ring.map(way), { lo, size } = box(moved), to = (p) => { const q = way(p); return [q[0] - lo[0], q[1] - lo[1]]; }, own = ring.map(to);
    return { piece, ring: own, rows: rowsOf(own), size, to, degrees, mirror, ...more };
}
// Whether two lie over each other with less than `gap` between them.
function hit(a, ax, ay, b, bx, by, gap) {
    if (ax >= bx + b.size[0] + gap || bx >= ax + a.size[0] + gap || ay >= by + b.size[1] + gap || by >= ay + a.size[1] + gap) return false;
    for (let j = 0; j < a.rows.length; j++) {
        const [l, r] = a.rows[j], from = Math.max(0, Math.floor(ay + j - gap - by)), to = Math.min(b.rows.length - 1, Math.floor(ay + j + 1 + gap - by));
        for (let i = from; i <= to; i++) if (ax + l < bx + b.rows[i][1] + gap && bx + b.rows[i][0] < ax + r + gap) return true;
    }
    return false;
}
/**
 * Items put down one after another, each as low as it goes. An item is a list of the ways it can lie. `page`: none
 * lies over the end of a page of this height. `repeat`: the cloth's pattern, which all `match` points fall on.
 */
function put(items, width, { gap = 0.4, page = 0, repeat = null } = {}) {
    const placed = [], missing = [];
    let top = 0;
    for (const ways of items) {
        let best = null;
        for (const w of ways) {
            const room = width - w.size[0];
            if (room < -1e-6 || (page && w.size[1] > page + 1e-6)) continue;
            const m = repeat && w.piece.match ? w.to(w.piece.match) : null, [rx, ry] = m ? repeat : [0, 0], xs = [];
            if (w.onFold) xs.push(0); else if (rx) for (let x = (((-m[0]) % rx) + rx) % rx; x <= room; x += Math.max(rx, Math.ceil(1.5 / rx) * rx)) xs.push(x); else { for (let x = 0; x < room; x += 1.5) xs.push(x); xs.push(Math.max(0, room)); }
            const step = ry || 1, first = ry ? (((-m[1]) % ry) + ry) % ry : 0;
            for (const x of xs) {
                for (let y = first; ; y += step) {
                    if (best && y + w.size[1] >= best.end - 1e-6) break;
                    // What would lie over the end of a page goes to the start of the next.
                    if (page) { const next = (Math.floor(y / page + 1e-9) + 1) * page; if (y + w.size[1] > next + 1e-6) { y = next - step; continue; } }
                    if (placed.some((q) => hit(w, x, y, q.item, q.x, q.y, gap))) continue;
                    best = { item: w, x, y, end: y + w.size[1] };
                    break;
                }
            }
        }
        if (!best) { missing.push(ways[0].piece.name); continue; }
        placed.push(best);
        top = Math.max(top, best.end);
    }
    return { placed: placed.map(({ item: w, x, y }) => ({ name: w.piece.name, piece: w.piece, ring: w.ring.map((p) => [p[0] + x, p[1] + y]), to: (p) => { const q = w.to(p); return [q[0] + x, q[1] + y]; }, x, y, size: w.size, turned: w.degrees, mirrored: w.mirror, onFold: !!w.onFold, once: !!w.once, half: !!w.half })), missing: [...new Set(missing)], length: top };
}
// Several orders are tried, and the shortest is kept.
function shortest(items, width, options) {
    const big = (w) => w[0].size[0] * w[0].size[1], keys = [big, (w) => w[0].size[1], (w) => w[0].size[0] + (w[0].onFold ? 100 : 0)];
    return keys.map((k) => put(items.slice().sort((a, b) => k(b) - k(a)), width, options)).reduce((a, b) => (b.missing.length < a.missing.length || (b.missing.length === a.missing.length && b.length < a.length - 0.05) ? b : a));
}

/** How the pieces of a cloth lie on it. `fold`: 'folded' (along its length, right sides in), 'flat', or 'best'. */
export function layOut(p, { cloth = 'main', fabric = cloth === 'main' ? p.fabric : fabricOf(cloth), fold = 'best', width = fabric.width, allow = p.allow, gap = 0.4 } = {}) {
    if (fold === 'best') { const [a, b] = ['folded', 'flat'].map((f) => layOut(p, { cloth, fabric, fold: f, width, allow, gap })); return b.missing.length < a.missing.length || (b.missing.length === a.missing.length && b.buy < a.buy) ? b : a; }
    if (!['folded', 'flat'].includes(fold)) throw new RangeError(`tailor: cloth is laid folded, flat or best, not '${fold}'`);
    // Washed, it is narrower; the selvedges are not used.
    const use = width * (1 - fabric.shrink / 200) - 2, folded = fold === 'folded', W = folded ? use / 2 : use, items = [], one = fabric.nap || (fabric.repeat && fabric.repeat[1]);
    for (const q of p.real) {
        const n = q.cuts[cloth] || 0;
        if (!n) continue;
        const half = q.cut(allow), whole = q.whole(allow), base = -q.grain - (q.bias ? 45 : 0), turns = one ? [0] : [0, 180], along = base % 180 === 0;
        const add = (ring, more, mirror = false) => items.push(turns.map((t) => item(q, ring, { degrees: base + t, mirror, ...more })));
        if (folded) {
            if (q.folded && along) {
                // Turned round, it lies on the fold mirrored.
                for (let i = 0; i < n; i++) items.push(turns.map((t) => item(q, half, { degrees: base + t, mirror: t !== 0, onFold: true, half: true })));
            } else {
                for (let i = 0; i < Math.floor(n / 2); i++) add(whole);
                if (n % 2) add(whole, { once: true });
            }
        } else for (let i = 0; i < n; i++) add(whole, {}, !q.folded && i % 2 === 1);
    }
    const r = shortest(items, W, { gap, repeat: fabric.repeat }), length = Math.max(0, r.length), area = r.placed.reduce((s, q) => s + Math.abs(q.ring.reduce((n, v, i) => { const u = q.ring[(i + 1) % q.ring.length]; return n + v[0] * u[1] - v[1] * u[0]; }, 0) / 2), 0);
    return { cloth, fabric, width, use: W, folded, ...r, buy: length ? Math.ceil((length / (1 - fabric.shrink / 100) + 5) / 10 - 1e-6) * 10 : 0, used: length ? area / (W * length) : 0, nap: !!one };
}
/** Pieces the cloth is too narrow for, in sentences. */
export function tooLarge(p, lay) {
    return lay.missing.map((name) => {
        const q = p.get(name), { size } = box(q.whole(p.allow)), across = q.grain % 180 === 0 ? size[0] : size[1];
        return `'${name}' is ${cm(across)} cm across with its allowances, and ${lay.fabric.name} of ${cm(lay.width)} cm has ${cm(lay.width * (1 - lay.fabric.shrink / 200) - 2)} cm once washed: take a wider cloth, less fullness, or give the piece a seam in the middle`;
    });
}

/** Each piece once, on paper `width` wide and in pages `page` high; pieces may lie either way. */
export function onPaper(p, { width, page = 0, allow = p.allow, gap = 1, pieces = p.real }) {
    const items = pieces.map((q) => { const ring = q.cut(allow); return [0, 90].map((degrees) => item(q, ring, { degrees, half: q.folded })); });
    return shortest(items, width, { gap, page });
}
