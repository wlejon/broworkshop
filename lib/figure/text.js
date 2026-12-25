// lib/figure/text.js — text measured before it is placed: widths, wrapping,
// the box of a turned label, and labels moved apart.

export const FONT = 'system-ui, "Segoe UI", "Helvetica Neue", Arial, sans-serif';
const LINE = 1.2, ASCENT = 0.74, DESCENT = 0.2;

let ctx = null;
const widths = new Map();

/** The width of the widest line, in px. */
export function textWidth(text, size, weight = 400) {
    const key = weight + '|' + text;
    let w = widths.get(key);
    if (w === undefined) {
        if (!ctx) ctx = document.createElement('canvas').getContext('2d');
        // Measured large, and scaled: hinting at small sizes would tell each size its own story.
        ctx.font = `${weight} 100px ${FONT}`;
        w = 0;
        for (const l of String(text).split('\n')) w = Math.max(w, ctx.measureText(l).width / 100);
        if (widths.size > 20000) widths.clear();
        widths.set(key, w);
    }
    return w * size;
}

export const textHeight = (text, size) => (String(text).split('\n').length - 1) * size * LINE + size * (ASCENT + DESCENT);

/** Each line of a text item with its baseline's distance below the item's y. */
export function textLines(it) {
    const lines = String(it.text).split('\n'), h = (lines.length - 1) * it.size * LINE;
    const top = it.base === 'top' ? ASCENT * it.size : it.base === 'middle' ? (ASCENT / 2 - 0.02) * it.size - h / 2 : it.base === 'bottom' ? -DESCENT * it.size - h : 0;
    return lines.map((l, i) => [l, top + i * it.size * LINE]);
}

/** The four corners of a text item, moved by dx, dy. */
export function textCorners(it, dx = 0, dy = 0) {
    const w = textWidth(it.text, it.size, it.weight), l = textLines(it);
    const x0 = it.anchor === 'middle' ? -w / 2 : it.anchor === 'end' ? -w : 0, y0 = l[0][1] - ASCENT * it.size, y1 = l[l.length - 1][1] + DESCENT * it.size;
    const a = ((it.rotate || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    return [[x0, y0], [x0 + w, y0], [x0 + w, y1], [x0, y1]].map(([x, y]) => [it.x + dx + x * c - y * s, it.y + dy + x * s + y * c]);
}

/** The upright box round corners: [x, y, w, h]. */
export function boxOf(corners) {
    const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys);
    return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
}

/** How deep two turned boxes lie in each other, in px; 0 or less where a line parts them. */
export function overlapDepth(a, b) {
    let least = Infinity;
    for (const q of [a, b]) for (let i = 0; i < 2; i++) {
        const nx = q[i + 1][1] - q[i][1], ny = q[i][0] - q[i + 1][0], l = Math.hypot(nx, ny);
        if (!l) continue;
        const side = (r) => { const v = r.map((p) => (p[0] * nx + p[1] * ny) / l); return [Math.min(...v), Math.max(...v)]; };
        const [p0, p1] = side(a), [r0, r1] = side(b);
        least = Math.min(least, Math.min(p1, r1) - Math.max(p0, r0));
        if (least <= 0) return least;
    }
    return least;
}

/** Text broken at spaces to fit a width; a word that does not fit alone stands alone. */
export function wrap(text, width, size, weight = 400) {
    return String(text).split('\n').map((para) => {
        const lines = [];
        let line = '';
        for (const word of para.split(' ')) {
            const more = line ? line + ' ' + word : word;
            if (line && textWidth(more, size, weight) > width) { lines.push(line); line = word; } else line = more;
        }
        lines.push(line);
        return lines.join('\n');
    }).join('\n');
}

/** Cut to a width, with an ellipsis. */
export function clip(text, width, size, weight = 400) {
    if (textWidth(text, size, weight) <= width) return text;
    const letters = [...text];
    let lo = 0, hi = letters.length;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (textWidth(letters.slice(0, m).join('') + '\u2026', size, weight) <= width) lo = m; else hi = m - 1; }
    return letters.slice(0, lo).join('').trimEnd() + '\u2026';
}

/**
 * Places along a line moved apart as little as can be, so that each has its
 * `gap`, all between lo and hi. Gives the new places in the order given, or
 * null when they do not fit.
 */
export function spread(at, gap, lo, hi) {
    const n = at.length;
    if (n * gap > hi - lo + 1e-6) return null;
    const idx = at.map((_, i) => i).sort((a, b) => at[a] - at[b]), blocks = [];
    // Runs that touch become one block about the middle of what each wants.
    for (const i of idx) {
        let b = { items: [i], want: at[i], n: 1 };
        for (;;) {
            b.at = Math.max(lo + (b.n * gap) / 2, Math.min(hi - (b.n * gap) / 2, b.want));
            const p = blocks[blocks.length - 1];
            if (!p || p.at + (p.n * gap) / 2 <= b.at - (b.n * gap) / 2 + 1e-9) break;
            blocks.pop();
            b = { items: [...p.items, ...b.items], n: p.n + b.n, want: (p.want * p.n + b.want * b.n) / (p.n + b.n) };
        }
        blocks.push(b);
    }
    const out = new Array(n);
    for (const b of blocks) b.items.forEach((i, k) => { out[i] = b.at + (k - (b.n - 1) / 2) * gap; });
    return out;
}

/**
 * Labels beside their points, none over another, a point in `avoid` or the
 * edge of `bounds` ([x0, y0, x1, y1]); `bro.geo.placeLabels` finds the
 * places. A label is { x, y, text, size, weight, radius, priority }. One that
 * would stand nearer to another point (`avoid` has them all) than to its own,
 * or finds no room beside it, goes a little way off with a leader, unless
 * `leaders` is false. Gives `{ placed: [{ i, x, y, lead }], dropped }`, x and
 * y the middle of the text, `lead` null or the leader's ends.
 */
export function placeLabels(labels, { bounds, avoid = [], spots, leaders = true } = {}) {
    const sizes = labels.map((l) => [textWidth(l.text, l.size, l.weight), textHeight(l.text, l.size)]);
    const near = bro.geo.placeLabels(labels.map((l, i) => ({
        x: l.x, y: l.y, text: l.text, width: sizes[i][0], height: sizes[i][1], radius: l.radius || 0, priority: l.priority || 0, spots: l.spots || spots,
    })), { bounds, avoid, padding: 1.5 });
    const boxAt = (i, x, y) => [x - sizes[i][0] / 2, y - sizes[i][1] / 2, x + sizes[i][0] / 2, y + sizes[i][1] / 2];
    const apart = (a, b) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
    const mine = (l, q) => Math.abs((q[0] + q[2]) / 2 - l.x) < 0.01 && Math.abs((q[1] + q[3]) / 2 - l.y) < 0.01;
    const placed = [], taken = [], left = new Set(labels.keys());
    for (const p of near) {
        const i = p.index, l = labels[i], b = boxAt(i, p.x, p.y), r = l.radius || 0, own = apart(b, avoid.find((q) => mine(l, q)) || [l.x - r, l.y - r, l.x + r, l.y + r]);
        if (avoid.some((q) => !mine(l, q) && apart(b, q) < own * 0.9)) continue;
        placed.push({ i, x: p.x, y: p.y, lead: null }); taken.push(b); left.delete(i);
    }
    // Looking round is for the few that are left, not for thousands.
    const leads = [];
    if (leaders && labels.length <= 300) for (const i of [...left].filter((k) => labels[k].radius > 0).sort((a, b) => (labels[b].priority || 0) - (labels[a].priority || 0))) {
        const l = labels[i], [w, h] = sizes[i], r = l.radius || 0, others = avoid.filter((q) => !mine(l, q));
        search: for (let far = 1.1; far <= 3.2; far += 0.7) for (let k = 0; k < 16; k++) {
            const a = (k * Math.PI) / 8, ux = Math.cos(a), uy = Math.sin(a), from = [l.x + ux * (r + 1), l.y + uy * (r + 1)], to = [l.x + ux * (r + far * l.size), l.y + uy * (r + far * l.size)];
            // The text begins where its leader ends: at a side for a flat one, at its top or foot for a steep one.
            const flat = Math.abs(ux) > 0.35, x = to[0] + (flat ? Math.sign(ux) * (w / 2 + 2) : 0), y = to[1] + (flat ? 0 : Math.sign(uy) * (h / 2 + 1)), b = boxAt(i, x, y), pad = [b[0] - 1.5, b[1] - 1.5, b[2] + 1.5, b[3] + 1.5];
            if (b[0] < bounds[0] || b[1] < bounds[1] || b[2] > bounds[2] || b[3] > bounds[3]) continue;
            if (others.some((q) => apart(pad, q) === 0 || strikes(from, to, q)) || taken.some((q) => apart(pad, q) === 0 || strikes(from, to, q)) || leads.some((s) => strikes(s[0], s[1], pad) || crosses(from, to, s[0], s[1]))) continue;
            placed.push({ i, x, y, lead: [from, to] }); taken.push(b); leads.push([from, to]); left.delete(i);
            break search;
        }
    }
    return { placed, dropped: left.size };
}

/** Whether a straight stroke passes through an upright box. */
function strikes([x0, y0], [x1, y1], [a, b, c, d]) {
    let t0 = 0, t1 = 1;
    for (const [p, v, lo, hi] of [[x0, x1 - x0, a, c], [y0, y1 - y0, b, d]]) {
        if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) return false; continue; }
        const u = (lo - p) / v, w = (hi - p) / v;
        t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w));
    }
    return t0 <= t1;
}
function crosses(a, b, c, d) {
    const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}
