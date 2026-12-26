// hand.js — small pictures (icons) written as the ways of a pen, and fitted to the pixels they are shown on.
//
//   import { createHand } from '/lib/signs/hand.js';
//   const hand = createHand({ thick: 2, thin: 1 });
//   const o = hand.draw({ line: 'M12 3V12', ink: 'M12 17L6.5 10H17.5Z' }, { box: 24, size: 24, density: 2 });
//   o.line; o.ink;            // two paths ('M..Z', to be filled), in CSS px of a square `size` wide
//
// A drawing is made in a box (24 or 16 wide, say), y down, of
//   line   what the pen goes along. The pen is flat and held upright: `thick` going down, `thin` going across, between them aslant
//   ink    shapes that are full
//   over   lines that lie over the others, which are lifted round them (a stroke through a bell); `clear` is how far
//   hole   'O18 8 5': where the lines leave room for something else
// written as SVG paths are (M L H V C Q A Z, small letters from where the pen is), and shorter for what is common:
//   O x y r        a ring that is round outside, whatever the pen        E x y rx ry    an ellipse
//   R x y w h r    a frame: its first corner, top left, hard, the others round by r
//   G x y r R n    a wheel of n teeth                                     S x y R r n    a star
//
// `density` is device pixels to a CSS px. The pen's two widths are made whole numbers of those, and every upright, level or
// outermost place of a line is moved, by less than half of one, to where its edges fall between pixels; what is between goes
// along. So a sign is sharp at every size, though a size far from the one it was drawn for needs a drawing of its own.

const RAD = Math.PI / 180, COUNT = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, A: 7, Z: 0, O: 3, E: 4, R: 5, G: 5, S: 5 };

/** A path as lists of places: [{ p: [[x, y], ...], closed }]. `step` is how far apart on a bend; `fat` thick less thin, halved. */
export function parse(text, { step = 0.2, fat = 0 } = {}) {
    const out = [], words = String(text ?? '').match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? []; let i = 0, x = 0, y = 0, sx = 0, sy = 0, now = null, last = '';
    const go = (u, v) => { x = u; y = v; now.p.push([u, v]); }, bend = (f, long) => { const n = Math.max(3, Math.ceil(long / step)); for (let k = 1; k <= n; k++) now.p.push(f(k / n)); [x, y] = now.p.at(-1); }, loop = (f, long) => { const n = Math.max(12, Math.ceil(long / step / 4) * 4); out.push({ closed: true, p: Array.from({ length: n }, (_, k) => f(k / n)) }); now = null; };
    while (i < words.length) {
        let c = words[i]; if (/[A-Za-z]/.test(c)) i++; else c = last === 'M' ? 'L' : last === 'm' ? 'l' : last;
        const C = c.toUpperCase(), rel = c !== C; if (!(C in COUNT) || (rel && 'OERGS'.includes(C))) throw new Error(`a sign's path has no '${c}': ${text}`);
        const a = words.slice(i, i + COUNT[C]).map(Number); if (a.length < COUNT[C] || a.some(Number.isNaN)) throw new Error(`'${c}' wants ${COUNT[C]} numbers: ${text}`); i += COUNT[C]; last = c;
        const X = (v) => (rel ? x + v : v), Y = (v) => (rel ? y + v : v); if (!now && 'LHVCQAZ'.includes(C)) { if (C === 'Z') continue; out.push(now = { p: [[x, y]], closed: false }); }
        if (C === 'M') { x = X(a[0]); y = Y(a[1]); sx = x; sy = y; out.push(now = { p: [[x, y]], closed: false }); }
        else if (C === 'L') go(X(a[0]), Y(a[1])); else if (C === 'H') go(X(a[0]), y); else if (C === 'V') go(x, Y(a[0]));
        else if (C === 'Z') { now.closed = true; const e = now.p.at(-1); if (now.p.length > 1 && Math.hypot(e[0] - sx, e[1] - sy) < 1e-6) now.p.pop(); x = sx; y = sy; now = null; }
        else if (C === 'C' || C === 'Q') {
            const q = []; for (let k = 0; k < a.length; k += 2) q.push([X(a[k]), Y(a[k + 1])]); const [p0, b, c2, p3] = C === 'C' ? [[x, y], ...q] : [[x, y], [x + (q[0][0] - x) * 2 / 3, y + (q[0][1] - y) * 2 / 3], [q[1][0] + (q[0][0] - q[1][0]) * 2 / 3, q[1][1] + (q[0][1] - q[1][1]) * 2 / 3], q[1]];
            const d = (m, n) => Math.hypot(m[0] - n[0], m[1] - n[1]); bend((t) => [0, 1].map((e) => (1 - t) ** 3 * p0[e] + 3 * (1 - t) ** 2 * t * b[e] + 3 * (1 - t) * t * t * c2[e] + t ** 3 * p3[e]), (d(p0, b) + d(b, c2) + d(c2, p3) + d(p0, p3)) / 2);
        } else if (C === 'A') {
            let [rx, ry, tilt, big, way] = a; const u = X(a[5]), v = Y(a[6]), co = Math.cos(tilt * RAD), si = Math.sin(tilt * RAD), dx = (x - u) / 2, dy = (y - v) / 2, m = co * dx + si * dy, n = co * dy - si * dx, more = Math.sqrt(m * m / (rx * rx) + n * n / (ry * ry)); if (more > 1) { rx *= more; ry *= more; }
            const k = (big === way ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * n * n - ry * ry * m * m) / (rx * rx * n * n + ry * ry * m * m))), cx = k * rx * n / ry, cy = -k * ry * m / rx, mx = co * cx - si * cy + (x + u) / 2, my = si * cx + co * cy + (y + v) / 2;
            const from = Math.atan2((n - cy) / ry, (m - cx) / rx); let turn = Math.atan2((-n - cy) / ry, (-m - cx) / rx) - from; if (way && turn < 0) turn += 2 * Math.PI; if (!way && turn > 0) turn -= 2 * Math.PI;
            bend((t) => { if (t === 1) return [u, v]; const p = from + turn * t, ex = rx * Math.cos(p), ey = ry * Math.sin(p); return [mx + co * ex - si * ey, my + si * ex + co * ey]; }, Math.abs(turn) * Math.max(rx, ry));
        } else if (C === 'O' || C === 'E') { const [cx, cy, rx] = a, ry = C === 'E' ? a[3] : rx + fat; loop((t) => [cx + rx * Math.sin(t * 2 * Math.PI), cy - ry * Math.cos(t * 2 * Math.PI)], 2 * Math.PI * Math.max(rx, ry)); if (C === 'O') out.at(-1).round = [cx, cy, rx]; }
        else if (C === 'R') { const [l, t, w, h, r] = a, p = [[l, t]], n = Math.max(3, Math.ceil(r * 1.6 / step)); if (r > 0) for (const [cx, cy, q] of [[l + w - r, t + r, -90], [l + w - r, t + h - r, 0], [l + r, t + h - r, 90]]) for (let k = 0; k <= n; k++) p.push([cx + r * Math.cos((q + 90 * k / n) * RAD), cy + r * Math.sin((q + 90 * k / n) * RAD)]); else p.push([l + w, t], [l + w, t + h], [l, t + h]); out.push({ closed: true, p }); now = null; }
        else if (C === 'G') { const [cx, cy, r, R, n] = a, p = []; for (let k = 0; k < n; k++) for (const [q, s] of [[-0.29, r], [-0.19, R], [0.19, R], [0.29, r]]) { const t = (k + q) / n * 2 * Math.PI; p.push([cx + s * Math.sin(t), cy - s * Math.cos(t)]); } out.push({ closed: true, p }); now = null; }
        else { const [cx, cy, R, r, n] = a; out.push({ closed: true, p: Array.from({ length: 2 * n }, (_, k) => { const t = k / n * Math.PI, s = k % 2 ? r : R; return [cx + s * Math.sin(t), cy - s * Math.cos(t)]; }) }); now = null; }
    }
    return out.filter((s) => s.p.length > 1);
}

/** The place of the pen's edge that looks the way `t`: the pen is an ellipse all but squared, `a` and `b` its halves. */
const edge = (a, b, t, full) => { const q = full / (full - 1), c = Math.cos(t), s = Math.sin(t), h = (Math.abs(a * c) ** q + Math.abs(b * s) ** q) ** (1 / q) || 1; return [a * Math.sign(c) * (Math.abs(a * c) / h) ** (q - 1), b * Math.sign(s) * (Math.abs(b * s) / h) ** (q - 1)]; };

/** What a pen a wide and b high covers along a way: one outline, to be filled by winding. */
export function sweep({ p, closed }, a, b, { full = 3 } = {}) {
    const round = closed ? [...p, p[0]] : p, way = round.concat(round.slice(1, -1).reverse()), n = way.length, out = [];
    if (closed) way.splice(round.length - 1, way.length, ...[...round].reverse().slice(0, -1));
    const m = way.length, dir = way.map((q, i) => { const r = way[(i + 1) % m]; return Math.atan2(r[1] - q[1], r[0] - q[0]); });
    for (let i = 0; i < m; i++) {
        const q = way[i], r = way[(i + 1) % m]; if (q[0] === r[0] && q[1] === r[1]) { dir[i] = i ? dir[i - 1] : dir[0]; }
        let from = dir[(i + m - 1) % m], turn = dir[i] - from; while (turn <= -Math.PI + 1e-9) turn += 2 * Math.PI; while (turn > Math.PI + 1e-9) turn -= 2 * Math.PI;
        const k = Math.max(1, Math.ceil(Math.abs(turn) / 0.16)); for (let e = Math.abs(turn) < 1e-6 ? k : 0; e <= k; e++) { const [u, v] = edge(a, b, from + turn * e / k - Math.PI / 2, full); out.push([q[0] + u, q[1] + v]); }
    }
    return n ? out : [];
}

/** What is left of ways when there is none nearer than `clear` to the ways `over`, or in the rings `holes` ([x, y, r]). */
export function lift(ways, over, clear, holes = [], step = 0.1) {
    const segs = over.flatMap(({ p, closed }) => (closed ? [...p, p[0]] : p).slice(1).map((q, i) => [p[i], q])), near = (x, y) => segs.some(([[ax, ay], [bx, by]]) => { const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - dx * t, y - ay - dy * t) < clear; }) || holes.some(([u, v, r]) => Math.hypot(x - u, y - v) < r);
    return ways.flatMap((way) => {
        const { p, closed } = way;
        const all = closed ? [...p, p[0]] : p, fine = [all[0]]; for (let i = 1; i < all.length; i++) { const [a, b] = [all[i - 1], all[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 1; k <= n; k++) fine.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
        const gone = fine.map(([x, y]) => near(x, y)); if (!gone.includes(true)) return [way];
        const runs = []; let run = null; fine.forEach((q, i) => { if (gone[i]) run = null; else { if (!run) runs.push(run = []); run.push(q); } });
        if (closed && runs.length > 1 && !gone[0] && !gone.at(-1)) { const first = runs.shift(); runs.at(-1).push(...first.slice(1)); }
        return runs.filter((r) => r.length * step > 0.6).map((r) => ({ p: r, closed: false }));
    });
}

/** Where places along one direction go, so that edges fall between pixels: a function. `wants` is [{ at, half, first }], in device px. */
export function settle(wants, middle) {
    const kept = []; for (const w of [...wants].sort((a, b) => a.first - b.first || Math.abs(b.at - middle) - Math.abs(a.at - middle))) if (!kept.some((k) => Math.abs(k.at - w.at) < 1)) {
        // The same on both sides of the middle: a half goes outward on either.
        const s = w.at < middle ? -1 : 1, d = Math.abs(w.at - middle), o = ((middle + w.half) % 1 + 1) % 1, off = o < 1e-6 || o > 1 - 1e-6 ? 0 : 0.5; kept.push({ ...w, to: middle + s * (Math.round(d - off + 1e-6) + off) });
    }
    kept.sort((a, b) => a.at - b.at); if (!kept.length) return (v) => v;
    for (let i = 1; i < kept.length; i++) if (kept[i].to < kept[i - 1].to) kept[i].to = kept[i - 1].to;
    return (v) => { if (v <= kept[0].at) return v + kept[0].to - kept[0].at; const e = kept.at(-1); if (v >= e.at) return v + e.to - e.at; const i = kept.findIndex((k) => k.at > v), a = kept[i - 1], b = kept[i]; return a.to + (v - a.at) / (b.at - a.at) * (b.to - a.to); };
}
/** The places of ways that an eye sees as edges: uprights first, then where a bend goes furthest, then ends. */
function marks(ways, e, half) {
    const out = []; for (const { p, closed } of ways) {
        const n = p.length, at = (i) => (closed ? p[(i + n) % n] : p[Math.min(n - 1, Math.max(0, i))]);
        for (let i = 0; i < n; i++) {
            const v = p[i][e], next = at(i + 1); if ((closed || i + 1 < n) && Math.abs(next[e] - v) < 1e-3 && Math.abs(next[1 - e] - p[i][1 - e]) > 2) { out.push({ at: v, half, first: 0 }); continue; }
            const a = at(i - 1)[e] - v, b = next[e] - v; if (a * b >= 0 && (a || b)) out.push({ at: v, half, first: !closed && (i === 0 || i === n - 1) ? 2 : 1 });
        }
    }
    return out;
}

const written = (shapes, k) => shapes.map((s) => { let was = ''; return 'M' + s.map(([x, y]) => `${+(x * k).toFixed(3)} ${+(y * k).toFixed(3)}`).filter((t) => { const same = t === was; was = t; return !same; }).join('L') + 'Z'; }).join('');
const clockwise = (p) => (p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0) < 0 ? [...p].reverse() : p);

/** A pen. `thick` and `thin` are for the box a sign is drawn in; `full` 2 is an oval, more is squarer; `least` device px it never goes under. */
export function createHand({ thick = 2, thin = 1, full = 3, clear = 2.4, least = 1 } = {}) {
    /** A sign as two paths and their outlines. `flip` turns it left to right; `on` fills what its lines go round; `fit` false leaves it where it was drawn. */
    function draw(sign, { box = 24, size = box, density = 1, fit = true, flip = false, on = false } = {}) {
        const scale = size / box * density, whole = size * density, step = Math.min(0.3, Math.max(0.03, 0.7 / scale)), fat = (thick - thin) / 2, read = (t, f = fat) => parse(t, { step, fat: f }), up = ({ p, closed, round }) => ({ closed, round, p: p.map(([x, y]) => [(flip ? box - x : x) * scale, y * scale]) });
        // The pen in whole pixels: thick as even as the page is, so that an upright can stand in the middle.
        const even = Math.round(whole) % 2, W = fit ? Math.max(least, 2 * Math.round((thick * scale - even) / 2) + even) : thick * scale, H = fit ? Math.max(least, Math.round(thin * scale)) : thin * scale;
        const over = read(sign.over), holes = read(sign.hole, 0).map(({ p }) => { const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs); return [(x0 + x1) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, (x1 - x0) / 2]; });
        const under = read(sign.line), lines = [...(over.length || holes.length ? lift(under, over, sign.clear ?? clear, holes) : under), ...over].map(up), full_ = [...read(sign.ink, 0), ...(on ? under.filter((s) => s.closed) : [])].map(up);
        if (fit) { const [fx, fy] = [0, 1].map((e) => settle([...marks(lines, e, (e ? H : W) / 2), ...marks(full_, e, 0)], whole / 2)); for (const s of [...lines, ...full_]) s.p = s.p.map(([x, y]) => [fx(x), fy(y)]); }
        // What is round stays so: it is moved as one, and is as many pixels wide as high.
        if (fit) for (const [list, w, h] of [[lines, W, H], [full_, 0, 0]]) for (const s of list) if (s.round) {
            const [cx, cy, r] = s.round, wide = 2 * r * scale + w, odd = [flip ? box - cx : cx, cy].some((c) => Math.abs(c * scale - whole / 2) < 0.1) ? Math.round(whole) % 2 : null, D = Math.max(1, odd === null ? Math.round(wide) : 2 * Math.round((wide - odd) / 2) + odd); for (const [e, pen] of [[0, w], [1, h]]) {
                const all = s.p.map((q) => q[e]), lo = Math.min(...all), hi = Math.max(...all), d = (lo + hi) / 2 - whole / 2, off = (D + Math.round(whole)) % 2 / 2, from = whole / 2 + Math.sign(d || 1) * (Math.round(Math.abs(d) - off - 1e-6) + off) - D / 2;
                for (const q of s.p) q[e] = from + pen / 2 + (q[e] - lo) / (hi - lo) * (D - pen);
            }
        }
        const L = lines.map((s) => sweep(s, W / 2, H / 2, { full })), I = full_.map((s) => clockwise(s.p));
        return { size, line: written(L, 1 / density), ink: written(I, 1 / density), pen: [W / density, H / density], shapes: { line: L, ink: I } };
    }
    return { draw, thick, thin };
}
