// fold.js — a bent surface as a drawing: its outline, the lines where it turns away from us, its two sides, and one flat tone.
//
//   import { drawSurface } from '/lib/draw/fold.js';
//   drawSurface(ctx, sheet.at(t), { x: 960, y: 900, scale: 1.4, fill: '#f6f1e4', back: '#e4dfd6', tone: '#b9c3d2', light: [-0.4, -0.8, 0.45], seed: drawing });
//
// The surface is { cols, rows, closed, p }: rows of places [x, y, z], y down, z toward us, as drape.js gives it. It is seen
// from straight ahead, `tilt` of the depth going down the page. A line ends where it goes behind the cloth; a fold's line is
// thick where the fold is deep and runs out where it opens.
//
// `bodies` ([from, to, thick], as for a drape) hide what is behind them: draw the whole cloth, then the figure, and then the cloth
// again with `before: true`, and it is round the figure. `tone` lies where the light does not come; `at` how little is too little.
import { ink, even } from '/lib/draw/line.js';
import { normals } from '/lib/draw/drape.js';

const hex = (c) => { if (!/^#[0-9a-f]{6}$/i.test(c)) throw new Error(`a surface's colours are #rrggbb, not ${c}`); return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); };

/** Each of `m` lines of `n` numbers, `next` apart and the lines `line` apart, made the sum of those up to `r` away. */
function blur(f, n, m, r, next, line) {
    const o = new Float32Array(n);
    for (let j = 0; j < m; j++) { const at = j * line; let s = 0; for (let i = 0; i < n; i++) { o[i] = f[at + i * next]; if (i < r) s += o[i]; } for (let i = 0; i < n; i++) { if (i + r < n) s += o[i + r]; if (i - r - 1 >= 0) s -= o[i - r - 1]; f[at + i * next] = s; } }
}

let Z = new Float32Array(0), PIX = null;

export function drawSurface(ctx, surface, { x = 0, y = 0, scale = 1, tilt = 0, fill = '#ffffff', back = fill, tone = null, backTone = tone, at = 0.12, light = [-0.4, -0.8, 0.45], line = '#2b2a38', width = 3, folds = 1, seed = 1, bodies = null, before = false, wander = 0.7, paint = true, lines = true, bands = [] } = {}) {
    const { cols, rows, closed, p } = surface, N = cols * rows, nr = normals(surface), X = new Float32Array(N), Y = new Float32Array(N), D = new Float32Array(N), face = new Float32Array(N), lit = new Float32Array(N), ll = Math.hypot(...light), c0 = closed ? cols : cols - 1;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < N; i++) { const q = i * 3; X[i] = x + p[q] * scale; Y[i] = y + (p[q + 1] + p[q + 2] * tilt) * scale; D[i] = (p[q + 2] - p[q + 1] * tilt) * scale; face[i] = nr[q + 2] - nr[q + 1] * tilt; lit[i] = (nr[q] * light[0] + nr[q + 1] * light[1] + nr[q + 2] * light[2]) / ll; if (X[i] < x0) x0 = X[i]; if (X[i] > x1) x1 = X[i]; if (Y[i] < y0) y0 = Y[i]; if (Y[i] > y1) y1 = Y[i]; }
    // The light goes over it more softly than it is bent, else the edge of the tone shows how it is made: in little squares.
    for (let k = 0; k < 3; k++) { const o = lit.slice(); for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const at = (cc, rr) => o[Math.min(rows - 1, Math.max(0, rr)) * cols + (closed ? (cc + cols) % cols : Math.min(cols - 1, Math.max(0, cc)))]; lit[r * cols + c] = (at(c - 1, r) + at(c + 1, r) + at(c, r - 1) + at(c, r + 1) + 2 * at(c, r)) / 6; } }
    const CW = ctx.canvas.width, CH = ctx.canvas.height; x0 = Math.max(0, Math.floor(x0) - 2); y0 = Math.max(0, Math.floor(y0) - 2); x1 = Math.min(CW, Math.ceil(x1) + 2); y1 = Math.min(CH, Math.ceil(y1) + 2);
    if (x1 - x0 < 2 || y1 - y0 < 2) return { lines: 0 };
    // Twice as fine as the page, so that the edge of a tone is clean.
    const S = 2, W = (x1 - x0) * S, H = (y1 - y0) * S, M = W * H; if (Z.length < M) Z = new Float32Array(M); Z.fill(-1e9, 0, M);
    if (!PIX || PIX.width < W || PIX.height < H) { PIX = document.createElement('canvas'); PIX.width = Math.max(W, PIX?.width ?? 0); PIX.height = Math.max(H, PIX?.height ?? 0); }
    const pg = PIX.getContext('2d'), im = pg.createImageData(W, H), px = im.data, [F, B, T, BT] = [fill, back, tone ?? fill, backTone ?? back].map(hex), stripes = bands.map((b) => ({ ...b, c: hex(b.fill), t: hex(b.tone ?? tone ?? b.fill) }));
    const stand = (Z) => { for (const [a, b, thick] of bodies) {   // what stands before the cloth: only its depth
        const r = thick * scale * S, steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (thick * 0.25)));
        for (let k = 0; k <= steps; k++) { const q = [0, 1, 2].map((e) => a[e] + (b[e] - a[e]) * k / steps), cx = (x + q[0] * scale - x0) * S, cy = (y + (q[1] + q[2] * tilt) * scale - y0) * S, d = (q[2] - q[1] * tilt) * scale; for (let v = Math.max(0, Math.ceil(cy - r)); v <= Math.min(H - 1, cy + r); v++) for (let u = Math.max(0, Math.ceil(cx - r)); u <= Math.min(W - 1, cx + r); u++) { const h2 = r * r - (u - cx) ** 2 - (v - cy) ** 2; if (h2 > 0) { const z = d + Math.sqrt(h2) / S * 0.9; if (z > Z[v * W + u]) Z[v * W + u] = z; } } }
    } };
    const tri = (a, b, c, va, vb, vc) => {
        const ax = (X[a] - x0) * S, ay = (Y[a] - y0) * S, bx = (X[b] - x0) * S, by = (Y[b] - y0) * S, cx = (X[c] - x0) * S, cy = (Y[c] - y0) * S, area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(area) < 1e-6) return;
        const ya = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), yb = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) + 0.5)), xa = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), xb = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) + 0.5)), e = -0.004;
        for (let v = ya; v <= yb; v++) for (let u = xa; u <= xb; u++) {
            const wb = ((u - ax) * (cy - ay) - (v - ay) * (cx - ax)) / area, wc = ((bx - ax) * (v - ay) - (by - ay) * (u - ax)) / area, wa = 1 - wb - wc; if (wa < e || wb < e || wc < e) continue;
            const z = wa * D[a] + wb * D[b] + wc * D[c], i = v * W + u; if (z <= Z[i]) continue; Z[i] = z;
            const f = wa * face[a] + wb * face[b] + wc * face[c], l = (wa * lit[a] + wb * lit[b] + wc * lit[c]) * (f < 0 ? -1 : 1), dark = tone && l < at, q = i * 4; let col = f < 0 ? (dark ? BT : B) : dark ? T : F;
            if (stripes.length) { const w = wa * va + wb * vb + wc * vc; for (const s of stripes) if (w >= s.v[0] && w <= s.v[1]) col = dark ? s.t : s.c; }
            px[q] = col[0]; px[q + 1] = col[1]; px[q + 2] = col[2]; px[q + 3] = 255;
        }
    };
    for (let r = 0; r + 1 < rows; r++) for (let c = 0; c < c0; c++) { const a = r * cols + c, b = r * cols + (c + 1) % cols, d = a + cols, e = b + cols, v0 = r / (rows - 1), v1 = (r + 1) / (rows - 1); tri(a, b, d, v0, v0, v1); tri(b, e, d, v0, v1, v1); }
    // Its tone and its other side, as a brush leaves them: no specks, and no little steps along their edges.
    if (!stripes.length && (tone || back !== fill)) {
        const all = new Float32Array(M), dark = new Float32Array(M), away = new Float32Array(M), R = Math.max(1, Math.round(1.8 * scale * S)), is = (q, c) => px[q] === c[0] && px[q + 1] === c[1] && px[q + 2] === c[2];
        for (let i = 0, q = 0; i < M; i++, q += 4) if (px[q + 3]) { all[i] = 1; const b = is(q, BT) && !is(q, T) || is(q, B) && !is(q, F); if (b) away[i] = 1; if (is(q, b ? BT : T)) dark[i] = 1; }
        for (const f of [all, dark, away]) for (let k = 0; k < 2; k++) { blur(f, W, H, R, 1, W); blur(f, H, W, R, W, 1); }
        for (let i = 0, q = 0; i < M; i++, q += 4) if (px[q + 3]) { const b = away[i] * 2 > all[i], d = dark[i] * 2 > all[i], c = b ? (d ? BT : B) : d ? T : F; px[q] = c[0]; px[q + 1] = c[1]; px[q + 2] = c[2]; }
    }
    // What it goes round hides what is behind it: along one soft line, as a hand would draw it, and not wherever the two happen to
    // touch. A bit that comes through, narrow and with cloth on both sides, is no hole.
    let cut = null;
    if (bodies && before) {
        const B = new Float32Array(M).fill(-1e9), hid = new Float32Array(M), all = new Float32Array(M), most = 11 * scale * S, R = Math.max(1, Math.round(4.5 * scale * S)); stand(B);
        for (let i = 0; i < M; i++) if (px[i * 4 + 3]) { all[i] = 1; hid[i] = B[i] > Z[i] ? 1 : 0; }
        for (let v = 0; v < H; v++) for (let u = 1, a = -1; u < W; u++) { const i = v * W + u; if (!all[i]) a = -1; else if (hid[i]) { if (a < 0 && all[i - 1]) a = u; } else { if (a > 0 && u - a <= most) hid.fill(0, v * W + a, i); a = -1; } }
        for (const f of [hid, all]) for (let k = 0; k < 2; k++) { blur(f, W, H, R, 1, W); blur(f, H, W, R, W, 1); }
        cut = new Float32Array(M).fill(NaN); for (let i = 0; i < M; i++) if (px[i * 4 + 3]) cut[i] = hid[i] / all[i] - 0.5;
        // Nor is a small one in the midst of it, an elbow's or a knee's: the cloth lies over that.
        const been = new Uint8Array(M), least = (26 * scale * S) ** 2;
        for (let i = 0; i < M; i++) {
            if (been[i] || !(cut[i] > 0)) continue; const isle = [i]; let edge = false; been[i] = 1;
            for (let k = 0; k < isle.length; k++) { const q = isle[k], u = q % W; for (const o of [u ? q - 1 : -1, u < W - 1 ? q + 1 : -1, q - W, q + W]) { if (o < 0 || o >= M || Number.isNaN(cut[o])) edge = true; else if (!been[o] && cut[o] > 0) { been[o] = 1; isle.push(o); } } }
            if (!edge && isle.length < least) for (const q of isle) cut[q] = -0.5;
        }
        for (let i = 0; i < M; i++) if (!px[i * 4 + 3]) Z[i] = B[i]; else { if (cut[i] > 0) { px[i * 4 + 3] = 0; Z[i] = 1e9; } }
    }
    if (paint) { pg.putImageData(im, 0, 0); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = true; ctx.drawImage(PIX, 0, 0, W, H, x0, y0, W / S, H / S); ctx.restore(); }
    if (!lines) return { lines: 0 };

    // Its lines. The edges as they are, and wherever it turns from us: between the places that face us and those that do not.
    const chains = [], turn = new Map(), join = (ka, a, kb, b) => { for (const [k, o] of [[ka, kb], [kb, ka]]) { if (!turn.has(k)) turn.set(k, { at: k === ka ? a : b, to: [] }); turn.get(k).to.push(o); } };
    const cross = (a, b) => { if ((face[a] < 0) === (face[b] < 0)) return null; const k = face[a] / (face[a] - face[b]), g = (A) => A[a] + (A[b] - A[a]) * k; return [Math.min(a, b) * N + Math.max(a, b), [g(X), g(Y), g(D)]]; };
    for (let r = 0; r + 1 < rows; r++) for (let c = 0; c < c0; c++) { const a = r * cols + c, b = r * cols + (c + 1) % cols, d = a + cols, e = b + cols; for (const [i, j, k] of [[a, b, d], [b, e, d]]) { const hit = [cross(i, j), cross(j, k), cross(k, i)].filter(Boolean); if (hit.length === 2) join(hit[0][0], hit[0][1], hit[1][0], hit[1][1]); } }
    // And where it goes behind what it is round, that line too.
    if (cut) {
        const G = 3 * S, gw = Math.floor(W / G), from = N * N, f = (a, b) => cut[b * G * W + a * G];
        const over = (a, b, c, d) => { const p = f(a, b), q = f(c, d); if ((p < 0) === (q < 0)) return null; const k = p / (p - q); return [from + (b * gw + a) * 2 + (d > b ? 1 : 0), [x0 + (a + (c - a) * k) * G / S, y0 + (b + (d - b) * k) * G / S, 1e9]]; };
        for (let b = 0; (b + 1) * G < H; b++) for (let a = 0; a + 1 < gw; a++) { if (Number.isNaN(f(a, b) + f(a + 1, b) + f(a, b + 1) + f(a + 1, b + 1))) continue; const hit = [over(a, b, a + 1, b), over(a + 1, b, a + 1, b + 1), over(a, b + 1, a + 1, b + 1), over(a, b, a, b + 1)].filter(Boolean); for (let i = 0; i + 1 < hit.length; i += 2) join(hit[i][0], hit[i][1], hit[i + 1][0], hit[i + 1][1]); }
    }
    const done = new Set(), walk = (k) => { const out = []; let at = k; while (at !== undefined && !done.has(at)) { done.add(at); const n = turn.get(at); out.push(n.at); at = n.to.find((o) => !done.has(o)); } return out; };
    for (const [k, n] of turn) if (n.to.length === 1 && !done.has(k)) chains.push({ pts: walk(k), fold: true }); for (const k of turn.keys()) if (!done.has(k)) chains.push({ pts: walk(k), fold: true });
    const side = (l) => chains.push({ pts: l.map((i) => [X[i], Y[i], D[i]]), fold: false }), row = (r) => Array.from({ length: c0 + 1 }, (_, c) => r * cols + c % cols), col = (c) => Array.from({ length: rows }, (_, r) => r * cols + c);
    if (surface.top !== false) side(row(0)); side(row(rows - 1)); if (!closed) { side(col(0)); side(col(cols - 1)); }
    const near = 3 * scale, shows = ([u, v, d]) => { const cu = Math.round((u - x0) * S), cv = Math.round((v - y0) * S); if (cu < 2 || cv < 2 || cu >= W - 2 || cv >= H - 2) return false; for (const [a, b] of [[0, 0], [-3, 0], [3, 0], [0, -3], [0, 3]]) { const i = Math.min(H - 1, Math.max(0, cv + b)) * W + Math.min(W - 1, Math.max(0, cu + a)); if (Z[i] <= d + near) return true; } return false; };
    let drawn = 0;
    chains.forEach((chain, q) => {
        if (chain.pts.length < 3) return; const pts = []; let from = chain.pts[0]; pts.push(from);
        for (const b of chain.pts.slice(1)) { const l = Math.hypot(b[0] - from[0], b[1] - from[1]), m = Math.max(1, Math.round(l / 3)); for (let k = 1; k <= m; k++) pts.push([0, 1, 2].map((e) => from[e] + (b[e] - from[e]) * k / m)); from = b; }
        // What shows, without the crumbs: a gap or a scrap of a few pixels is neither.
        const seen = pts.map(shows), flat = (want, most) => { for (let i = 0; i < seen.length;) { let j = i; while (j < seen.length && seen[j] === seen[i]) j++; if (seen[i] === want && j - i < most && (want || (i > 0 && j < seen.length))) for (let k = i; k < j; k++) seen[k] = !want; i = j; } }; flat(false, 4); flat(true, chain.fold ? 7 : 4);
        for (let i = 0; i < pts.length;) {
            if (!seen[i]) { i++; continue; } let j = i; while (j < pts.length && seen[j]) j++;
            const run = even(pts.slice(i, j).map((a) => [a[0], a[1]]), { step: 5, smooth: chain.fold ? 3 : 1 }), all = run.length * 5;
            if (all > (chain.fold ? 16 : 6)) { drawn++; ink(ctx, run, { width: width * (chain.fold ? 0.82 * folds : 1) * Math.min(1, 0.55 + all / 160), taper: chain.fold ? [0.22, 0.4] : Math.min(0.2, 14 / run.length), wander, color: line, seed: seed * 31 + q }); }
            i = j;
        }
    });
    return { lines: drawn };
}
