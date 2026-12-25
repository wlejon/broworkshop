// balloon.js — words set in a balloon, and balloons put where they cover nothing and are read in their order.
//
//   import { fitWords, placeBalloons, drawBalloon } from '/lib/comic/balloon.js';
//   const { balloons, report } = placeBalloons(panel, [{ by: [420, 300], text: 'WAIT!', how: 'shout' }, ...], { pen, keep: [{ box, much }] });
//   for (const b of balloons) drawBalloon(ctx, b, { pen });
//
// A balloon: { text, by, head, how, at, join }. `by` is the mouth it comes from, [x, y], and `head` the box round that head (one of
// `keep`'s), at whose edge the tail stops; `how`:
//   say       an oval and a tail                    whisper  the same, its line broken
//   shout     points all round                     think    a cloud, and small ones on the way
//   caption   a box, from nobody                   off      somebody who is not in the picture: the tail goes to its edge by `by`
//   bare      letters on the picture and nothing round them
// `join: true` it goes on from the one before, by the same mouth: a neck between the two and no second tail.
// `at` [x, y] its middle, in shares of the panel, where one wants it there.
import { chance, handLine } from '/lib/draw/line.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Text in lines for an oval: the middle ones the longest. Every number of lines is tried; { lines, width, height, rx, ry }, the half sizes round it. '\n' in the text breaks where it stands. */
export function fitWords(text, pen, { lead = 1.62, wide = 1.75, box = false, pad = 0.75, most = 9 } = {}) {
    const size = pen.size, out = [];
    // What is said hard stays so over a line's end: each word has its own stars.
    let on = false; const words = []; for (const part of text.split(/( |\n)/)) { if (part === ' ') continue; if (part === '\n') { if (words.length) words.at(-1).stop = true; continue; } if (!part) continue; const stars = (part.match(/\*/g) ?? []).length, start = on; if (stars % 2) on = !on; words.push({ t: (start ? '*' : '') + part + (on ? '*' : '') }); }
    const n = words.length, W = words.map((w) => pen.width(w.t)), sp = pen.width('A A') - 2 * pen.width('A');
    const widthOf = (i, j) => { let w = 0; for (let k = i; k < j; k++) w += W[k] + (k > i ? sp : 0); return w; };
    for (let count = 1; count <= Math.min(n, most); count++) {
        const share = Array.from({ length: count }, (_, i) => (box ? 1 : Math.sqrt(Math.max(0.05, 1 - ((i + 0.5 - count / 2) / (count / 2 + 0.55)) ** 2))));
        // The least width that takes the words in so many lines of that shape, and of the ways to break there, the evenest.
        let best = null; const total = widthOf(0, n), base = total / share.reduce((a, b) => a + b, 0);
        const memo = new Map(), go = (i, line) => { if (line === count) return i === n ? { cost: 0, cuts: [] } : null; const key = i * 20 + line; if (memo.has(key)) return memo.get(key); let b = null; for (let j = i + 1; j <= n; j++) { if (j > i + 1 && words[j - 2].stop) break; const w = widthOf(i, j), want = base * share[line], rest = go(j, line + 1); if (!rest) continue; const off = (w - want) / base, last = words[j - 1].t.replace(/\*/g, ''), c = off * off * (off > 0 ? 1.5 : 1) + (j < n && /^(A|AN|THE|I|TO|OF|MY)$/i.test(last) ? 0.03 : 0) - (/[.,!?]$/.test(last) && j < n ? 0.02 : 0) + rest.cost; if (!b || c < b.cost) b = { cost: c, cuts: [j, ...rest.cuts] }; } memo.set(key, b); return b; };
        best = go(0, 0); if (!best) continue;
        let from = 0; const lines = best.cuts.map((to) => { const l = { text: words.slice(from, to).map((w) => w.t).join(' ').replace(/\* \*/g, ' '), width: widthOf(from, to) }; from = to; return l; });
        const height = size + (count - 1) * lead * size, width = Math.max(...lines.map((l) => l.width)), p = pad * size;
        // An oval, a little square, that goes round every line's corners with room to spare.
        let rx = width / 2 + p, ry = height / 2 + p; if (!box) { const need = (k) => lines.every((l, i) => { const y0 = -height / 2 + i * lead * size, x = l.width / 2 + p * 0.55, y = Math.max(Math.abs(y0), Math.abs(y0 + size)) + p * 0.45; return (x / (rx * k)) ** SQUARE + (y / (ry * k)) ** SQUARE <= 1; }); let k = 1; while (!need(k)) k += 0.02; rx *= k; ry *= k; }
        const shape = Math.log(rx / ry / wide); out.push({ lines, width, height, rx, ry, lead: lead * size, cost: best.cost * 3 + shape * shape + rx * ry / (size * size) * 0.004 });
    }
    return out.sort((a, b) => a.cost - b.cost);
}
const SQUARE = 2.35;

/** The way from a balloon's edge toward its mouth: where it begins, and where it ends: before it comes to the head, never over a face; or `short` of the mouth. */
const tailOf = (b, short) => {
    const h = b.head, [x, y] = h ? [0, 1].map((e) => clamp(b.by[e], h[e] * 0.8 + h[e + 2] * 0.2, h[e] * 0.2 + h[e + 2] * 0.8)) : b.by, dx = x - b.x, dy = y - b.y, l = Math.hypot(dx, dy) || 1, k = 1 / Math.pow(Math.abs(dx / b.rx) ** SQUARE + Math.abs(dy / b.ry) ** SQUARE, 1 / SQUARE), from = [b.x + dx * k, b.y + dy * k], way = (t) => [from[0] + (x - from[0]) * t, from[1] + (y - from[1]) * t], long = Math.max(0, l - k * l); let t = 1 - Math.min(short / (long || 1), 0.45);
    if (b.head) { const [x0, y0, x1, y1] = b.head, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, a = (x1 - x0) / 2 + short * 0.25, c = (y1 - y0) / 2 + short * 0.25; for (let i = 0; i <= 40; i++) { const [u, v] = way(i / 40); if (((u - cx) / a) ** 2 + ((v - cy) / c) ** 2 < 1) { t = Math.min(t, i / 40); break; } } }
    return { from, to: way(t), long: long * t };
};
const cutsBox = ([ax, ay], [bx, by], [x0, y0, x1, y1]) => { let t0 = 0, t1 = 1; for (const [p, q] of [[ax - bx, ax - x0], [bx - ax, x1 - ax], [ay - by, ay - y0], [by - ay, y1 - ay]]) { if (Math.abs(p) < 1e-9) { if (q < 0) return 0; } else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); } } return Math.max(0, t1 - t0); };
const crosses = (a, b, c, d) => { const s = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return s(a, b, c) !== s(a, b, d) && s(c, d, a) !== s(c, d, b); };
const boxOf = (b) => [b.x - b.rx, b.y - b.ry, b.x + b.rx, b.y + b.ry];
const over = ([a, b, c, d], [e, f, g, h]) => Math.max(0, Math.min(c, g) - Math.max(a, e)) * Math.max(0, Math.min(d, h) - Math.max(b, f));

/** Is `a` read before `b`? Above it, or level with it and to its left. The answer is how far from it, 0 when it is. */
export function misread(a, b) {
    const A = boxOf(a), B = boxOf(b), level = Math.max(0, Math.min(A[3], B[3]) - Math.max(A[1], B[1])) / Math.min(A[3] - A[1], B[3] - B[1]);
    // Much on one level, the left one is first; else the upper one is.
    if (level > 0.55) return a.x < b.x ? 0 : 1;
    if (b.y > a.y) return b.x + b.rx * 0.6 < a.x - a.rx && level > 0.25 ? 0.4 : 0;
    return 1;
}

/**
 * Finds each balloon's shape and place in a panel { x, y, width, height }, all of them together. `keep` is what they are not to cover:
 * { box: [x0, y0, x1, y1], much } (1 a face, 0.3 a hand, 0.05 what is only nice to see). `margin` to the panel's edge, px.
 * { balloons, report: { covered: share of what matters most that is under one, misread, crossed } }.
 */
export function placeBalloons(panel, list, { pen, keep = [], margin = pen.size * 0.45, short = pen.size * 1.1, step = pen.size * 0.8, width = 1 } = {}) {
    if (!list.length) return { balloons: [], report: { covered: 0, misread: 0, crossed: 0 } };
    const { x: X, y: Y, width: PW, height: PH } = panel, area = PW * PH, faces = keep.filter((k) => (k.much ?? 1) >= 0.8);
    const cands = list.map((b, n) => {
        const box = b.how === 'caption', bare = b.how === 'bare', shapes = fitWords(b.text, pen, { box: box || bare, wide: box ? 3 : 1.75, pad: box ? 0.6 : b.how === 'shout' ? 1.25 : 0.8 }).filter((s) => 2 * s.rx * width <= PW - 2 * margin && 2 * s.ry <= PH - 2 * margin); if (!shapes.length) throw new Error(`balloon: '${b.text}' does not fit in a panel ${Math.round(PW)} by ${Math.round(PH)}`);
        const out = []; for (const s of shapes.slice(0, 4)) {
            const x0 = X + margin + s.rx, x1 = X + PW - margin - s.rx, y0 = Y + margin + s.ry, y1 = Y + PH - margin - s.ry, nx = Math.max(1, Math.round((x1 - x0) / step)), ny = Math.max(1, Math.round((y1 - y0) / step));
            const spots = b.at ? [[clamp(X + b.at[0] * PW, x0, x1), clamp(Y + b.at[1] * PH, y0, y1)]] : Array.from({ length: (nx + 1) * (ny + 1) }, (_, i) => [x0 + (x1 - x0) * (i % (nx + 1)) / nx, y0 + (y1 - y0) * Math.floor(i / (nx + 1)) / ny]);
            for (const [x, y] of spots) {
                const c = { ...b, ...s, x, y, by: b.by ?? null }, B = boxOf(c); let cost = s.cost * 60 + 26 * (y - Y) / PH + 8 * n * Math.max(0, 0.4 - (y - Y) / PH);
                for (const k of keep) { const hit = over(B, k.box) / ((k.box[2] - k.box[0]) * (k.box[3] - k.box[1])); if (hit) cost += (k.much ?? 1) * (120 * (hit > 0.02 ? 1 : 0) + 900 * hit); }
                if (c.by && !box && !bare) {
                    if (B[0] < c.by[0] && B[2] > c.by[0] && B[1] < c.by[1] && B[3] > c.by[1]) cost += 900;
                    const t = tailOf(c, short); c.tail = t; cost += 60 * t.long / Math.sqrt(area) + (t.long < pen.size * 0.9 ? 40 : 0) + (y > c.by[1] - s.ry * 0.5 ? 34 : 0) + 22 * Math.abs(x - c.by[0]) / PW;
                    for (const k of faces) if (k.box !== b.head) cost += 260 * cutsBox(t.from, t.to, k.box);
                }
                out.push({ c, cost });
            }
        }
        return out.sort((p, q) => p.cost - q.cost).slice(0, 700);
    });
    // One after another, the best few dozen beginnings kept.
    const air = pen.size * 0.35; let beams = [{ cost: 0, set: [] }];
    cands.forEach((of, n) => {
        const next = [];
        for (const beam of beams) {
            let taken = 0; for (const { c, cost } of of) {
                let more = 0; const B = boxOf(c), joined = list[n].join && beam.set[n - 1];
                for (const [i, a] of beam.set.entries()) {
                    const near = joined && i === n - 1, A = boxOf(a), g = near ? -air * 1.5 : air;
                    if (over([A[0] - g, A[1] - g, A[2] + g, A[3] + g], B) > 0) { const u = Math.abs(c.x - a.x) / (a.rx + c.rx + g), v = Math.abs(c.y - a.y) / (a.ry + c.ry + g); if (u ** SQUARE + v ** SQUARE < 1) { more = Infinity; break; } }
                    more += 420 * misread(a, c); if (near) more += 160 * Math.max(0, Math.hypot((c.x - a.x) / (a.rx + c.rx), (c.y - a.y) / (a.ry + c.ry)) - 1.05);
                    const t = c.tail && !joined ? c.tail : null; if (t) more += 500 * cutsBox(t.from, t.to, A); if (a.tail) more += 500 * cutsBox(a.tail.from, a.tail.to, B); if (t && a.tail && crosses(t.from, t.to, a.tail.from, a.tail.to)) more += 300;
                }
                if (more < Infinity) { next.push({ cost: beam.cost + cost + more, set: [...beam.set, joined ? { ...c, tail: null } : c] }); if (++taken > 60) break; }
            }
        }
        if (!next.length) throw new Error(`balloon: no room for '${list[n].text}'`);
        beams = next.sort((a, b) => a.cost - b.cost).slice(0, 48);
    });
    const balloons = beams[0].set, covered = Math.max(0, ...faces.map((k) => balloons.reduce((s, b) => s + over(boxOf(b), k.box), 0) / ((k.box[2] - k.box[0]) * (k.box[3] - k.box[1]))));
    let wrong = 0, crossed = 0; balloons.forEach((b, j) => balloons.slice(0, j).forEach((a) => { if (misread(a, b) >= 1) wrong++; if (a.tail && b.tail && crosses(a.tail.from, a.tail.to, b.tail.from, b.tail.to)) crossed++; }));
    return { balloons, report: { covered, misread: wrong, crossed } };
}

/** The line round a balloon. */
export function outlineOf(b, seed = 1) {
    const n = 72, at = (a, k = 1) => { const c = Math.cos(a), s = Math.sin(a), r = 1 / Math.pow(Math.abs(c / b.rx) ** SQUARE + Math.abs(s / b.ry) ** SQUARE, 1 / SQUARE); return [b.x + c * r * k, b.y + s * r * k]; };
    if (b.how === 'caption') return [[b.x - b.rx, b.y - b.ry], [b.x + b.rx, b.y - b.ry], [b.x + b.rx, b.y + b.ry], [b.x - b.rx, b.y + b.ry]];
    if (b.how === 'shout') { const p = Math.max(11, Math.round((b.rx + b.ry) / (b.lead * 0.62))); return Array.from({ length: p * 2 }, (_, i) => at((i + 0.35 * (chance(seed, i) - 0.5)) / (p * 2) * 2 * Math.PI, i % 2 ? 0.9 : 1.12 + 0.2 * chance(seed, i, 2))); }
    if (b.how === 'think') { const p = Math.max(8, Math.round((b.rx + b.ry) / (b.lead * 0.8))), out = []; for (let i = 0; i < p; i++) for (let k = 0; k < 9; k++) out.push(at((i + k / 9) / p * 2 * Math.PI, 0.96 + 0.13 * Math.sin(Math.PI * k / 9))); return out; }
    return Array.from({ length: n }, (_, i) => at(i / n * 2 * Math.PI, 1 + 0.012 * Math.sin(3 * i / n * 2 * Math.PI + seed)));
}

/** The neck from one to the next. A side of it that shows only as a speck between the two is moved out until it is a line, or is nothing. */
export function neckOf(a, b, size) {
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l * size, ny = dx / l * size, inside = (o, x, y) => Math.abs((x - o.x) / o.rx) ** SQUARE + Math.abs((y - o.y) / o.ry) ** SQUARE < 1;
    const shows = (w) => { let n = 0; for (let i = 0; i <= 200; i++) { const x = a.x + dx * i / 200 + nx * w, y = a.y + dy * i / 200 + ny * w; if (!inside(a, x, y) && !inside(b, x, y)) n++; } return n / 200 * l; };
    const [p, q] = [1, -1].map((s) => s * ([0.42, 0.52, 0.62, 0.74, 0.86, 1].find((w) => { const v = shows(s * w); return v === 0 || v > size * 0.4; }) ?? 0.42));
    return [[a.x + nx * p, a.y + ny * p], [b.x + nx * p, b.y + ny * p], [b.x + nx * q, b.y + ny * q], [a.x + nx * q, a.y + ny * q]];
}

/** Draws one, `after` the one it goes on from. `width` of its line, px; `paper` and `ink`, or the balloon's own `fill` and `color`. */
export function drawBalloon(ctx, b, { pen, width = 4, paper = '#fffdf6', ink = '#1f1a2b', seed = 1, after = null } = {}) {
    const fill = b.fill ?? paper, line = b.color ?? ink;
    if (b.how !== 'bare') {
        const shapes = [outlineOf(b, seed)], dots = [];
        if (b.how === 'think' && b.tail) { const { from, to } = b.tail; for (const [k, r] of [[0.22, 0.34], [0.56, 0.23], [0.86, 0.14]]) dots.push([from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, r * pen.size * 1.25]); }
        else if (b.tail && b.how !== 'caption') {
            // A tail bends a little on its way, and is wide where it leaves.
            const { from, to } = b.tail, dx = to[0] - from[0], dy = to[1] - from[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, w = Math.min(pen.size * 0.46, b.rx * 0.3), bend = (dx > 0 ? -1 : 1) * Math.min(l * 0.12, pen.size * 0.8), inside = [from[0] - dx / l * pen.size * 0.9, from[1] - dy / l * pen.size * 0.9], side = (s) => Array.from({ length: 12 }, (_, i) => { const t = i / 11, q = Math.sin(Math.PI * t) * bend, r = w * (1 - t) ** 0.85 * s; return [inside[0] + (to[0] - inside[0]) * t + nx * (q + r), inside[1] + (to[1] - inside[1]) * t + ny * (q + r)]; });
            shapes.push([...side(1), ...side(-1).reverse()]);
        }
        if (after) shapes.push(neckOf(after, b, pen.size));
        // All their lines first and then all their insides, so that they are one shape.
        const way = (p) => { ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
        for (const [i, p] of shapes.entries()) if (b.how === 'whisper') { ctx.save(); ctx.strokeStyle = line; ctx.lineWidth = width * 1.6; ctx.setLineDash([width * 3.2, width * 2.4]); way(p); ctx.stroke(); ctx.restore(); } else if (b.how === 'shout' || b.how === 'caption' || i) { ctx.save(); ctx.strokeStyle = line; ctx.lineWidth = width * 1.9; ctx.lineJoin = 'miter'; way(p); ctx.stroke(); ctx.restore(); } else handLine(ctx, p, { closed: true, width: width * 2, color: line, seed, wander: 0.6, heavy: 0.18 });
        ctx.fillStyle = fill; for (const p of shapes) { way(p); ctx.fill(); }
        if (after) { ctx.fillStyle = after.fill ?? paper; way(outlineOf(after, after.seed ?? seed - 1)); ctx.fill(); after.words?.(); }
        for (const [x, y, r] of dots) { ctx.beginPath(); ctx.ellipse(x, y, r * 1.2, r, 0, 0, 7); ctx.fillStyle = fill; ctx.strokeStyle = line; ctx.lineWidth = width; ctx.fill(); ctx.stroke(); }
    }
    b.seed = seed; b.words = () => b.lines.forEach((l, i) => pen.write(ctx, l.text, b.x - l.width / 2, b.y - b.height / 2 + pen.size + i * b.lead, { seed: seed * 7 + i, color: line })); b.words();
}
