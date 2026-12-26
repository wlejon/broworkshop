// seen.js — the box as it stands on a table or is turned in the hand, from the sheet that would be printed.
//
//   const print = await ink.printed(svg, { ...net.sheet, per: 12 });
//   const a = see([{ net, print, open: { lid: 0.3 }, at: [0, 0, 0], turn: 25 }], { eye: [80, 180, 420], look: [0, 55, 0], width: 1600, height: 1100 });      // RGBA
//
// mm, y up. A box's 0 is the middle of its base; `turn` about the upright, `tip` toward us, `roll` to the right, degrees, about its own middle if `held` (then `at` is where that is).
// Light: a window's (`sun`, as broad as `soft`) and a room's, less where something is near. Every place of the sheet keeps its colour, so a small word can be read if there are pixels for it.
const RAD = Math.PI / 180, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lin = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), coded = Float32Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); }), of = (h) => [1, 3, 5].map((i) => lin[parseInt(h.slice(i, i + 2), 16)]);

/** Half size, for what is far off and would shimmer. */
function smaller({ data, width: w, height: h, per }) { const W = w >> 1, H = h >> 1, out = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * 2 * w + x * 2) * 4, o = (y * W + x) * 4; for (let e = 0; e < 4; e++) out[o + e] = (data[i + e] + data[i + 4 + e] + data[i + w * 4 + e] + data[i + w * 4 + 4 + e]) / 4; } return { data: out, width: W, height: H, per: per / 2 }; }
const sizes = new WeakMap();
const ladder = (p) => { let l = sizes.get(p.data); if (!l) { l = [p]; while (l.at(-1).per > 1.4) l.push(smaller(l.at(-1))); sizes.set(p.data, l); } return l; };

/** The folded sides of one box as flat pieces in the room. */
function pieces({ net, print, open = {}, at = [0, 0, 0], turn = 0, tip = 0, roll = 0, held = false }) {
    const c = (a) => Math.cos(a * RAD), s = (a) => Math.sin(a * RAD), mid = [net.wide / 2, held ? net.tall / 2 : 0, -net.deep / 2];
    const way = ([x, y, z]) => { [x, y] = [x * c(roll) + y * s(roll), -x * s(roll) + y * c(roll)]; [y, z] = [y * c(tip) - z * s(tip), y * s(tip) + z * c(tip)]; return [x * c(turn) + z * s(turn), y, -x * s(turn) + z * c(turn)]; };
    return Object.values(net.folded(open)).map((q) => {
        const p = net.panels[q.name], O = way(sub(q.at(0, 0), mid)).map((v, i) => v + at[i]), ex = way(q.ex), ey = way(q.ey), n = way(q.n), xs = p.outline.map((v) => v[0]), ys = p.outline.map((v) => v[1]), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
        const plain = p.outline.length === 4, corners = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]].map(([x, y]) => O.map((v, i) => v + ex[i] * x + ey[i] * y));
        return { O, ex, ey, n, d: dot(n, O), box, outline: plain ? null : p.outline, print: ladder(print), corners };
    });
}
const inside = (poly, x, y) => { let on = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) on = !on; } return on; };

/** `eye`, `look`, `focal` as if on 36 mm of film; `table` its colour or null for none (then `back` alone); `rays` a pixel is seen by, squared; `shade` how many times the light is asked for. `board` the colour of the unprinted side. */
export function see(boxes, { eye = [0, 200, 500], look = [0, 50, 0], focal = 60, width = 1200, height = 900, rays = 2, shade = 10, sun = [-0.55, 0.75, 0.5], soft = 0.16, table = '#cfc6b8', back = '#cfc6b8', far = 900, board = '#e9e2d3', lamp = 0.62, seed = 1 } = {}) {
    // Each box in a ball round it: middle, the square of how far it reaches, its pieces from and to. What misses the ball misses the box.
    const all = [], balls = Float64Array.from(boxes.flatMap((box) => { const own = pieces(box), pts = own.flatMap((p) => p.corners), mid = [0, 1, 2].map((i) => (Math.min(...pts.map((p) => p[i])) + Math.max(...pts.map((p) => p[i]))) / 2), from = all.length; all.push(...own); return [...mid, Math.max(...pts.map((p) => (p[0] - mid[0]) ** 2 + (p[1] - mid[1]) ** 2 + (p[2] - mid[2]) ** 2)) + 1, from, all.length]; })), N = all.length, fw = unit(sub(look, eye)), rt = unit(cross(fw, [0, 1, 0])), up = cross(rt, fw), k = 36 / focal / width, L = unit(sun), a1 = unit(cross(L, [0.31, 0.2, 0.93])), a2 = cross(L, a1), out = new Uint8ClampedArray(width * height * 4), T = table && of(table), B = of(back), I = of(board);
    let s = seed >>> 0; const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; let hit = -1, hu = 0, hv = 0, ht = 0;
    // The nearest piece along a way, or for shade any at all.
    const NX = new Float64Array(N * 16); all.forEach((q, i) => NX.set([...q.n, q.d, ...q.ex, dot(q.ex, q.O), ...q.ey, dot(q.ey, q.O), ...q.box], i * 16));
    const cast = (ox, oy, oz, dx, dy, dz, most, any, but) => { hit = -1; ht = most; const dd = dx * dx + dy * dy + dz * dz; for (let q = 0; q < balls.length; q += 6) { const bx = balls[q] - ox, by = balls[q + 1] - oy, bz = balls[q + 2] - oz, along = bx * dx + by * dy + bz * dz, away = bx * bx + by * by + bz * bz - balls[q + 3]; if (away > 0 && (along <= 0 || along * along < away * dd)) continue; for (let i = balls[q + 4]; i < balls[q + 5]; i++) { if (i === but) continue; const o = i * 16, w = NX[o] * dx + NX[o + 1] * dy + NX[o + 2] * dz; if (w > -1e-7 && w < 1e-7) continue; const t = (NX[o + 3] - NX[o] * ox - NX[o + 1] * oy - NX[o + 2] * oz) / w; if (t < 0.02 || t >= ht) continue; const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t, u = NX[o + 4] * x + NX[o + 5] * y + NX[o + 6] * z - NX[o + 7]; if (u < NX[o + 12] || u > NX[o + 14]) continue; const v = NX[o + 8] * x + NX[o + 9] * y + NX[o + 10] * z - NX[o + 11]; if (v < NX[o + 13] || v > NX[o + 15]) continue; const poly = all[i].outline; if (poly && !inside(poly, u, v)) continue; hit = i; ht = t; hu = u; hv = v; if (any) return true; } } return hit >= 0; };
    let r = 0, g = 0, b = 0;
    // What is worked out once, since it is asked for by every ray: the ways to the window and up into the room, in 256 throws of `shade` each; for each piece's two sides, and last for the table, its upright and two ways along it.
    const THROWS = 256, ways = new Float64Array(THROWS * shade * 6), sides = new Float64Array((2 * N + 1) * 9);
    for (let n = 0; n < THROWS; n++) { const turn = rnd(), lift = rnd(); for (let i = 0; i < shade; i++) { const a = (i * 0.618034 + turn) % 1 * 6.283185, q = Math.sqrt((i + lift) / shade), ca = Math.cos(a) * q, sa = Math.sin(a) * q; ways.set([ca, sa, Math.sqrt(1 - q * q), ...[0, 1, 2].map((e) => L[e] + soft * (ca * a1[e] + sa * a2[e]))], (n * shade + i) * 6); } }
    for (let i = 0; i <= 2 * N; i++) { const n = i === 2 * N ? [0, 1, 0] : all[i >> 1].n.map((v) => (i & 1 ? -v : v)), e1 = unit(cross(n, Math.abs(n[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0])); sides.set([...n, ...e1, ...cross(n, e1)], i * 9); }
    /** How light a place is on one of those sides. */
    const light = (x, y, z, side, but) => {
        const f = side * 9, nx = sides[f], ny = sides[f + 1], nz = sides[f + 2], face = nx * L[0] + ny * L[1] + nz * L[2]; let near = false;
        for (let q = 0; q < balls.length; q += 6) { const dx = x - balls[q], dy = y - balls[q + 1], dz = z - balls[q + 2], d2 = dx * dx + dy * dy + dz * dz, on = -(dx * L[0] + dy * L[1] + dz * L[2]), wide = 1.2 * Math.sqrt(balls[q + 3]) + soft * on; if (d2 < balls[q + 3] * 9 || (on > 0 && d2 - on * on < wide * wide)) near = true; } if (!near) return lamp * Math.max(0, face) + (1 - lamp) * (0.86 + 0.14 * ny);
        let sunny = 0, open = 0, o = (rnd() * THROWS | 0) * shade * 6; for (let i = 0; i < shade; i++, o += 6) { if (face > 0 && !cast(x, y, z, ways[o + 3], ways[o + 4], ways[o + 5], 1e4, true, but)) sunny++; const ca = ways[o], sa = ways[o + 1], w = ways[o + 2]; if (!cast(x, y, z, sides[f + 3] * ca + sides[f + 6] * sa + nx * w, sides[f + 4] * ca + sides[f + 7] * sa + ny * w, sides[f + 5] * ca + sides[f + 8] * sa + nz * w, 260, true, but)) open++; }
        return lamp * Math.max(0, face) * sunny / shade + (1 - lamp) * (0.34 + 0.66 * open / shade) * (0.86 + 0.14 * ny);
    };
    const sharp = (q, u, v, wide) => { let l = 0; while (l < q.print.length - 1 && 1 / q.print[l].per < wide * 0.6) l++; const m = q.print[l], x = Math.min(m.width - 1.01, Math.max(0, u * m.per - 0.5)), y = Math.min(m.height - 1.01, Math.max(0, v * m.per - 0.5)), i = x | 0, j = y | 0, fx = x - i, fy = y - j, o = (j * m.width + i) * 4, p = o + m.width * 4, d = m.data, w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy; r = lin[d[o]] * w0 + lin[d[o + 4]] * w1 + lin[d[p]] * w2 + lin[d[p + 4]] * w3; g = lin[d[o + 1]] * w0 + lin[d[o + 5]] * w1 + lin[d[p + 1]] * w2 + lin[d[p + 5]] * w3; b = lin[d[o + 2]] * w0 + lin[d[o + 6]] * w1 + lin[d[p + 2]] * w2 + lin[d[p + 6]] * w3; };
    const full = 1 / (lamp * 0.86 + (1 - lamp));
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
        let R = 0, G = 0, Bl = 0, same = -1, lit = 0;        // (Light changes slowly over a side: it is asked for once a pixel, the colour with every ray.)
        for (let q = 0; q < rays * rays; q++) {
            const px = (i + (q % rays + 0.5) / rays - width / 2) * k, py = (height / 2 - j - ((q / rays | 0) + 0.5) / rays) * k, l = 1 / Math.sqrt(1 + px * px + py * py), dx = (fw[0] + rt[0] * px + up[0] * py) * l, dy = (fw[1] + rt[1] * px + up[1] * py) * l, dz = (fw[2] + rt[2] * px + up[2] * py) * l; const ground = T && dy < 0 ? -eye[1] / dy : 1e6; cast(eye[0], eye[1], eye[2], dx, dy, dz, ground, false, -1); let m;
            if (hit >= 0) { const own = hit, w = NX[own * 16] * dx + NX[own * 16 + 1] * dy + NX[own * 16 + 2] * dz, x = eye[0] + dx * ht, y = eye[1] + dy * ht, z = eye[2] + dz * ht, front = w < 0; if (front) sharp(all[own], hu, hv, ht * k * l / rays / Math.max(0.25, -w)); else { r = I[0]; g = I[1]; b = I[2]; } const side = own * 2 + (front ? 0 : 1); if (side !== same) { lit = light(x, y, z, side, own) * full; same = side; } m = lit; }
            else if (ground < 1e6) { const x = eye[0] + dx * ground, z = eye[2] + dz * ground; if (same !== 2 * N) { lit = light(x, 0, z, 2 * N, -1) * full; same = 2 * N; } m = lit; const away = Math.min(1, Math.max(0, (Math.sqrt(x * x + z * z) - far * 0.4) / far)); r = T[0] + (B[0] - T[0]) * away; g = T[1] + (B[1] - T[1]) * away; b = T[2] + (B[2] - T[2]) * away; m += (1 - m) * away; }
            else { r = B[0]; g = B[1]; b = B[2]; m = 1; }
            R += r * m; G += g * m; Bl += b * m;
        }
        const o = (j * width + i) * 4, v = 4096 / (rays * rays), e = rnd() - 0.5; out[o] = coded[Math.min(4096, R * v | 0)] + e; out[o + 1] = coded[Math.min(4096, G * v | 0)] + e; out[o + 2] = coded[Math.min(4096, Bl * v | 0)] + e; out[o + 3] = 255;
    }
    return { data: out, width, height };
}

/** The same print after `much` (0..1) of being carried, opened and put back: the folds rubbed to the board, corners most, the lid's front edge by the thumb. */
export function worn(net, print, much = 0.5, { board = '#f3ecdd', seed = 3 } = {}) {
    const { width: W, height: H, per } = print, data = new Uint8ClampedArray(print.data), c = [1, 3, 5].map((i) => parseInt(board.slice(i, i + 2), 16)); let s = seed >>> 0; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const often = { lid: 0.7, lidTuck: 2.2, leftFlap: 0.9, rightFlap: 0.9, base: 1.1, glue: 0.8 };
    for (const p of Object.values(net.panels)) { if (!p.parent) continue; const flatwise = p.side === 'left' || p.side === 'right', line = p.side === 'left' ? p.x + p.w : p.side === 'right' ? p.x : p.side === 'top' ? p.y + p.h : p.y, from = flatwise ? p.y : p.x, long = flatwise ? p.h : p.w, hard = (often[p.name] ?? 1) * much; let a = 0, b = 0;
        for (let i = 0; i < long * per; i++) { if (i % Math.round(per * 0.5) === 0) b = rnd(); a += (b - a) * 0.12; const u = i / per / long, end = Math.exp(-Math.min(u, 1 - u) * long / 5), w = hard * (0.25 + 1.5 * end + 0.9 * Math.max(0, a - 0.45)) * 0.55 * per; for (let q = Math.floor(-w - 2); q <= w + 2; q++) { const k = Math.min(1, Math.max(0, (w - Math.abs(q)) / (0.35 * per) + 0.2)) * Math.min(1, 1.5 * hard) * (0.55 + 0.45 * rnd()); if (k <= 0) continue; const x = Math.round(flatwise ? line * per + q : (from * per) + i), y = Math.round(flatwise ? from * per + i : line * per + q); if (x < 0 || y < 0 || x >= W || y >= H) continue; const o = (y * W + x) * 4; for (let e = 0; e < 3; e++) data[o + e] += (c[e] - data[o + e]) * k; } } }
    return { ...print, data };
}
