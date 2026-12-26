// thin.js — thin things in the round: leaves, petals, stems, roots, ribbons. A blade has two sides, folds, cups, waves, turns
// over and passes behind itself, and knows at every place on the page where on the blade that is, so that its veins, its
// colour and the strokes of a brush can follow it.
//
//   const leaf = blade({ name: 'leaf', spine: [[0, 0, 0], [0.4, -0.6, 0.3], [1, -0.8, 0]], wide: 0.3, outline: ovate(0.4), fold: 0.3, turn: [[0, 0], [1, 1.2]] });
//   const s = seen([leaf, tube({ name: 'stem', spine: [[0, 0, 0, 0.03], [0, 2, 0, 0.05]] })], { at: [400, 300], scale: 200, within: [0, 0, 800, 900], light: [-0.6, -0.6, 0.6] });
//   s.each((k, x, y) => ...)                 // every place where there is something
//   s.name[s.which[k]], s.back[k]            // what is there, and whether it is its under side
//   washIn(page, s.field((k) => s.shade[k]), { sap: 0.5 }, { within: s.within });     // wash.js
//
// Places are [right, down, toward us], as solid.js has them, in whatever unit `scale` says the px of.
import { zeroLines } from '/lib/paint/form.js';
import { curved } from '/lib/paint/solid.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A number, a function of t, or a list of [t, value] eased between, as a function of t. */
export function along(v) {
    if (typeof v === 'function') return v;
    if (!Array.isArray(v)) return () => v;
    return (t) => { let i = 0; while (i < v.length - 1 && v[i + 1][0] < t) i++; const [a, b] = [v[i], v[Math.min(v.length - 1, i + 1)]]; return a[0] >= t || a === b ? a[1] : a[1] + (b[1] - a[1]) * ease(a[0], b[0], t); };
}

/** How wide a blade is from its foot (t 0) to its tip (1), 1 at its widest, which is at `most`; `foot` and `tip` under 1 are blunt, over 1 drawn out. */
export const ovate = (most = 0.4, { foot = 0.75, tip = 0.9 } = {}) => (t) => (t <= 0 || t >= 1 ? 0 : t < most ? Math.sin(Math.PI / 2 * t / most) ** foot : Math.cos(Math.PI / 2 * (t - most) / (1 - most)) ** tip);
/** Teeth along the edge that point to the tip, for a blade's `teeth`: `n` a side, `deep` of the width there, between `from` and `to`. */
export const toothed = (n = 14, { deep = 0.08, from = 0.3, to = 0.97 } = {}) => (t, side = 1) => { const q = (t * n + (side < 0 ? 0.37 : 0)) % 1; return deep * ease(from, from + 0.12, t) * (1 - ease(to, 1, t)) * (1 - q ** 1.3); };

/**
 * Lines along a spine: places, the way it goes, the way across, and the way its face looks, carried along without twisting
 * more than the spine bends, then turned by `turn` (radians, along t).
 */
function carriage(spine, n, face, turn) {
    const line = curved(spine.map((p) => p.slice()), Math.max(4, Math.ceil(80 / spine.length))), far = [0];
    for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1], line[i][2] - line[i - 1][2]));
    const long = far.at(-1), out = []; let j = 0;
    for (let i = 0; i <= n; i++) {
        const want = long * i / n; while (j < line.length - 2 && far[j + 1] < want) j++;
        const f = clamp((want - far[j]) / (far[j + 1] - far[j] || 1)); out.push({ at: line[j].map((v, e) => v + (line[j + 1][e] - v) * f) });
    }
    for (let i = 0; i <= n; i++) { const a = out[Math.max(0, i - 1)].at, b = out[Math.min(n, i + 1)].at; out[i].go = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]); }
    let up = face;
    for (let i = 0; i <= n; i++) {
        const { go } = out[i], d = dot(up, go); up = unit([up[0] - go[0] * d, up[1] - go[1] * d, up[2] - go[2] * d]);
        const a = turn(i / n), side = cross(go, up), c = Math.cos(a), s = Math.sin(a);
        out[i].side = side.map((v, e) => v * c + up[e] * s); out[i].up = up.map((v, e) => v * c - side[e] * s);
    }
    return { rows: out, long };
}

const mesh = (name, n, m, place, o) => {
    const at = new Float32Array((n + 1) * (m + 1) * 3), t = new Float32Array((n + 1) * (m + 1)), v = new Float32Array((n + 1) * (m + 1));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const k = i * (m + 1) + j, [p, a, b] = place(i, j); at.set(p, k * 3); t[k] = a; v[k] = b; }
    return { name, n, m, at, t, v, ...o };
};

/**
 * A leaf or a petal. `spine` its middle line from foot to tip; `wide` half its width at the widest and `outline` (t, side) => 0 to 1
 * how much of that there is along it, less the `teeth` (`toothed`), which are cut into the edge alone; `face` the way its upper side looks at the foot. By t, each a number, a function or [[t, v], ...]:
 * `turn` how far it is turned about its spine, `fold` how much its halves are raised at the middle (radians), `cup` how much further they bend
 * by the edge (under 0 the edges go down); either may be { left, right }. `wave` how much the edge goes up and down, of its width, `waves` times.
 * `puff` how far the blade stands up between veins `veins` (t, v) => a number that is whole on each vein (see `pinnate`, `fanned`).
 */
export function blade({ name = 'leaf', spine, wide = 0.3, outline = ovate(), teeth = null, face = [0, 0, 1], turn = 0, fold = 0, cup = 0, wave = 0, waves = 3, phase = 0, puff = 0, veins = null, n = 150, m = 36, ...more }) {
    const { rows, long } = carriage(spine, n, face, along(turn)), each = (v) => { const own = v && typeof v === 'object' && !Array.isArray(v) ? v : { left: v, right: v }; return [along(own.left ?? 0), along(own.right ?? 0)]; }, folds = each(fold), cups = each(cup), waving = along(wave);
    return mesh(name, n, m, (i, j) => {
        const v = j / m * 2 - 1, a = Math.abs(v), h = v < 0 ? 0 : 1, t = i / n, { at, side, up } = rows[i], w = wide * outline(t, v < 0 ? -1 : 1) * (teeth ? 1 - teeth(t, v < 0 ? -1 : 1) * a ** 9 : 1), f = folds[h](t), c = cups[h](t) || 1e-4;
        const x = (Math.sin(f + c * a) - Math.sin(f)) / c * w, z = (Math.cos(f) - Math.cos(f + c * a)) / c * w + waving(t) * wide * a * a * Math.sin(phase + (h ? 0 : 1.9) + t * waves * 2 * Math.PI) * Math.sin(Math.PI * clamp(t * 1.1)) + (puff && veins ? puff * w * Math.abs(Math.sin(Math.PI * veins(t, v))) * Math.min(1, 4 * a) * (1 - a ** 4) : 0), s = Math.sign(v);
        return [[0, 1, 2].map((e) => at[e] + side[e] * x * s + up[e] * z), t, v];
    }, { long, veins, wide, ...more });
}

/** Side veins from a middle one: `n` of them a side, running forward by `rise` of the blade by the edge, `bend` more the nearer that. A whole number is a vein. */
export const pinnate = (n = 8, { rise = 0.22, bend = 1.5 } = {}) => (t, v) => (t - rise * Math.abs(v) ** bend) * n + (v < 0 ? 0.4 : 0);
/** Veins that leave the foot together and run to the edge as fingers do: `n` over the whole width. */
export const fanned = (n = 9) => (t, v) => v * n / 2 * (1 - 0.25 * t) + 0.5;

/** A stem or a root through [x, y, z, radius]; `rough` how uneven its thickness is and `rings` how much it is ringed (both of its radius), `ribs` how many ridges run along it, `deep` of its radius. */
export function tube({ name = 'stem', spine, rough = 0, rings = 0, ribs = 0, deep = 0.1, seed = 1, n = 120, m = 24, ...more }) {
    const { rows, long } = carriage(spine, n, Math.abs(spine.at(-1)[1] - spine[0][1]) > Math.abs(spine.at(-1)[2] - spine[0][2]) ? [0, 0, 1] : [0, 1, 0], along(0));
    const radii = long / (spine.reduce((s, p) => s + p[3], 0) / spine.length), ring = (u) => { const f = u - Math.floor(u); return f < 0.75 ? 0.5 - f * 1.1 : (f - 0.75) * 3.3 - 0.325; };
    const bump = (t, a) => 1 + rough * (Math.sin(t * radii * 1.7 + seed * 7 + 1.5 * Math.sin(a + seed)) * 0.6 + Math.sin(t * radii * 4.1 + seed * 3 + 2 * Math.cos(a)) * 0.35 + Math.sin(t * radii * 0.7 + seed) * 0.6) + (rings ? rings * ring(t * radii * 1.9 + 0.35 * Math.sin(a * 2 + seed) + 0.5 * Math.sin(t * radii * 0.9)) : 0) + (ribs ? deep * Math.cos(a * ribs) : 0);
    return mesh(name, n, m, (i, j) => { const { at, side, up } = rows[i], a = j / m * 2 * Math.PI, t = i / n, r = at[3] * bump(t, a); return [[0, 1, 2].map((e) => at[e] + (side[e] * Math.cos(a) + up[e] * Math.sin(a)) * r), t, j / m * 2 - 1]; }, { long, round: true, ...more });
}

/** A seed, an anther, a bud: from one end to the other, `r` thick at its thickest, which is at `most`; `line` places it bends through on the way. */
export const egg = ({ from, to, r, most = 0.5, line = [], blunt = 0.55, ...more }) => {
    const mid = [from, ...line, to], way = curved(mid.map((p) => p.slice(0, 3)), Math.max(3, Math.ceil(14 / mid.length))), last = way.length - 1;
    return tube({ n: 36, m: 18, ...more, spine: way.map((p, i) => { const t = i / last, u = t < most ? t / most / 2 : 0.5 + (t - most) / (1 - most) / 2; return [...p, r * Math.max(0.02, Math.sin(Math.PI * u) ** blunt)]; }) });
};

/** Meshes moved: each place given to `go`, as solid.js's `pose()` makes one. */
export const moved = (list, go) => list.map((q) => { const at = new Float32Array(q.at.length); for (let k = 0; k < at.length; k += 3) at.set(go([q.at[k], q.at[k + 1], q.at[k + 2]]), k); return { ...q, at }; });

/**
 * What of the meshes is seen from in front, place by place over `within` [x, y, w, h] of the page, a cell every `step` px. Arrays by cell k:
 * `which` (the mesh, or -1), `back` 1 on an under side, `t` and `v` on it, `nx ny nz` how it faces, `z` how near (px), `shade` 0 in full light to 1,
 * `cast` 0 to 1 what stands in its light, `close` 0 to 1 how much it is tucked behind something. `light` as for solids.
 */
export function seen(meshes, { at: [ox, oy] = [0, 0], scale = 1, within, step = 1, light = [-0.6, -0.6, 0.55], soft = 5, near = 9 } = {}) {
    const [x0, y0, w, h] = within, wide = Math.ceil(w / step), tall = Math.ceil(h / step), cells = wide * tall, f = () => new Float32Array(cells);
    const which = new Int16Array(cells).fill(-1), back = new Uint8Array(cells), z = f().fill(-1e9), t = f(), v = f(), nx = f(), ny = f(), nz = f(), tx = f(), ty = f(), vx = f(), vy = f(), L = unit(light);
    const draw = (q, id, to, put) => {
        // (Each corner: its place, then what is carried across.)
        const { n, m } = q, row = m + 1, count = (n + 1) * row, p = new Float32Array(count * 3); for (let k = 0; k < count; k++) to(q.at, k * 3, p);
        const tri = (a, b, c) => {
            const ax = p[a * 3], ay = p[a * 3 + 1], bx = p[b * 3], by = p[b * 3 + 1], cx = p[c * 3], cy = p[c * 3 + 1], area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
            if (Math.abs(area) < 1e-9) return;
            const l = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), r = Math.min(put.wide - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), u = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), d = Math.min(put.tall - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
            for (let y = u; y <= d; y++) for (let x = l; x <= r; x++) {
                const g = x + 0.5, e = y + 0.5, wb = ((g - ax) * (cy - ay) - (e - ay) * (cx - ax)) / area, wc = ((bx - ax) * (e - ay) - (by - ay) * (g - ax)) / area, wa = 1 - wb - wc;
                if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
                const k = y * put.wide + x, far = wa * p[a * 3 + 2] + wb * p[b * 3 + 2] + wc * p[c * 3 + 2]; if (far > put.z[k]) { put.z[k] = far; put.keep?.(k, id, a, b, c, wa, wb, wc); }
            }
        };
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * row + j; tri(a, a + 1, a + row); tri(a + 1, a + row + 1, a + row); }
    };
    // The way each corner's surface faces, and the way t and v go across the page from it.
    const about = meshes.map((q) => {
        const { n, m, at } = q, row = m + 1, N = new Float32Array(at.length), G = new Float32Array((n + 1) * row * 4), g = (i, j, e) => at[(i * row + j) * 3 + e];
        for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
            const k = i * row + j, i0 = Math.max(0, i - 1), i1 = Math.min(n, i + 1), j0 = q.round && j === 0 ? m - 1 : Math.max(0, j - 1), j1 = q.round && j === m ? 1 : Math.min(m, j + 1), dt = [0, 1, 2].map((e) => g(i1, j, e) - g(i0, j, e)), dv = [0, 1, 2].map((e) => g(i, j1, e) - g(i, j0, e)), c = cross(dv, dt), l = Math.hypot(...c);
            if (l > 1e-12) N.set([c[0] / l, c[1] / l, c[2] / l], k * 3); else if (i) N.set(N.subarray((k - row) * 3, (k - row) * 3 + 3), k * 3);
            const a = scale * n / (i1 - i0), b = scale * m / 2 / (q.round && (j === 0 || j === m) ? 2 : j1 - j0); G.set([dt[0] * a, dt[1] * a, dv[0] * b, dv[1] * b], k * 4);
        }
        for (let j = 0; j <= m; j++) if (!N[j * 3] && !N[j * 3 + 1] && !N[j * 3 + 2]) N.set(N.subarray((row + j) * 3, (row + j) * 3 + 3), j * 3);
        return { N, G };
    });
    const front = { wide, tall, z, keep(k, id, a, b, c, wa, wb, wc) {
        const q = meshes[id], { N, G } = about[id], mix = (s, w, e) => s[a * w + e] * wa + s[b * w + e] * wb + s[c * w + e] * wc;
        let n0 = mix(N, 3, 0), n1 = mix(N, 3, 1), n2 = mix(N, 3, 2); const under = !q.round && n2 < 0, l = (under || (q.round && n2 < 0) ? -1 : 1) / (Math.hypot(n0, n1, n2) || 1);
        which[k] = id; back[k] = under ? 1 : 0; t[k] = mix(q.t, 1, 0); v[k] = q.v[b] === q.v[a] ? mix(q.v, 1, 0) : q.v[a] * wa + q.v[b] * wb + q.v[c] * wc; nx[k] = n0 * l; ny[k] = n1 * l; nz[k] = n2 * l; tx[k] = mix(G, 4, 0); ty[k] = mix(G, 4, 1); vx[k] = mix(G, 4, 2); vy[k] = mix(G, 4, 3);
    } };
    const to = (p, k, out) => { out[k] = (p[k] * scale + ox - x0) / step; out[k + 1] = (p[k + 1] * scale + oy - y0) / step; out[k + 2] = p[k + 2] * scale; };
    meshes.forEach((q, id) => draw(q, id, to, front));
    // What the light sees: the same, from where it is, in larger cells.
    const cell = Math.max(2, step * 1.5), side = unit(cross(Math.abs(L[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], L)), down = cross(L, side); let [a0, b0, a1, b1] = [1e9, 1e9, -1e9, -1e9];
    for (const q of meshes) for (let k = 0; k < q.at.length; k += 3) { const p = [q.at[k] * scale, q.at[k + 1] * scale, q.at[k + 2] * scale], a = dot(p, side), b = dot(p, down); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const lw = Math.ceil((a1 - a0) / cell) + 2, lh = Math.ceil((b1 - b0) / cell) + 2, lit = { wide: lw, tall: lh, z: new Float32Array(lw * lh).fill(-1e9) };
    meshes.forEach((q, id) => { if (q.name) draw(q, id, (p, k, out) => { const g = [p[k] * scale, p[k + 1] * scale, p[k + 2] * scale]; out[k] = (dot(g, side) - a0) / cell; out[k + 1] = (dot(g, down) - b0) / cell; out[k + 2] = dot(g, L); }, lit); });
    const cast = f(), close = f(), shade = f();
    for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) {
        const k = j * wide + i; if (which[k] < 0) continue;
        const p = [x0 + (i + 0.5) * step - ox, y0 + (j + 0.5) * step - oy, z[k]], u = Math.floor((dot(p, side) - a0) / cell), b = Math.floor((dot(p, down) - b0) / cell), d = dot(p, L); let s = 0;
        for (const [e, g] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = lit.z[clamp(b + g, 0, lh - 1) * lw + clamp(u + e, 0, lw - 1)] - d; s += ease(near * 0.6, near * 1.6, c) * (1 - 0.6 * ease(120, 500, c)); }
        cast[k] = s / 5;
        let c = 0; const r = Math.round(near / step);
        for (const [e, g] of [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]]) for (const m of [0.35, 1]) { const q = clamp(j + Math.round(g * r * m), 0, tall - 1) * wide + clamp(i + Math.round(e * r * m), 0, wide - 1); if (which[q] >= 0 && z[q] - z[k] > near * 0.45) c += m < 1 ? 0.13 : 0.07; }
        close[k] = Math.min(1, c);
    }
    for (const g of [cast, close]) blurred(g, which, wide, tall, Math.max(1, Math.round(soft / step)));
    for (let k = 0; k < cells; k++) if (which[k] >= 0) shade[k] = clamp(1 - Math.max(0, 0.12 + 0.88 * (nx[k] * L[0] + ny[k] * L[1] + nz[k] * L[2])) * (1 - 0.75 * cast[k]));
    const cellAt = (x, y) => { const i = Math.floor((x - x0) / step), j = Math.floor((y - y0) / step); return i < 0 || j < 0 || i >= wide || j >= tall ? -1 : j * wide + i; };
    const s = {
        within, step, wide, tall, which, back, t, v, nx, ny, nz, z, tx, ty, vx, vy, cast, close, shade, meshes, name: meshes.map((q) => q.name), scale,
        /** The cell at a place on the page, or -1 where there is nothing. */
        cell: (x, y) => { const k = cellAt(x, y); return k >= 0 && which[k] >= 0 ? k : -1; },
        each(go) { for (let k = 0; k < cells; k++) if (which[k] >= 0) go(k, x0 + (k % wide + 0.5) * step, y0 + (Math.floor(k / wide) + 0.5) * step); },
        /** A tone for a wash: `much` (k) => 0 to 1 at each cell where there is something, nothing elsewhere, `soft` px eased within each piece. */
        field(much, { soft: ease = 0 } = {}) { const values = f(); for (let k = 0; k < cells; k++) if (which[k] >= 0) values[k] = much(k) || 0; if (ease) blurred(values, which, wide, tall, Math.max(1, Math.round(ease / step))); return { at: [x0, y0], step, wide, values }; },
        /** The way a line on the surface goes that runs `a` along and `b` across it: (x, y) => radians on the page, or null. `a`, `b` may be functions of k. */
        way: (a = 1, b = 0) => (x, y) => { const k = s.cell(x, y); if (k < 0) return null; const p = typeof a === 'function' ? a(k) : a, q = typeof b === 'function' ? b(k) : b; return Math.atan2(ty[k] * p + vy[k] * q, tx[k] * p + vx[k] * q); },
        /** How many px it is from cell k to the nearest line where `q` (t, v) is whole. */
        toLine(k, q) {
            const e = 0.004, c = q(t[k], v[k]), qt = (q(t[k] + e, v[k]) - q(t[k] - e, v[k])) / 2 / e, qv = (q(t[k], v[k] + e) - q(t[k], v[k] - e)) / 2 / e, det = tx[k] * vy[k] - vx[k] * ty[k]; if (Math.abs(det) < 1e-6) return 99;
            return Math.abs(c - Math.round(c)) / (Math.hypot((qt * vy[k] - qv * ty[k]) / det, (qv * tx[k] - qt * vx[k]) / det) || 1e-6);
        },
        /** The line round each piece that is seen, and where a blade turns over: [{ id, back, line }], points in the page's px. Each edge is given once, by what is in front. */
        edges({ least = 8, off = 2.5 } = {}) {
            const boxes = new Map(); for (let k = 0; k < cells; k++) if (which[k] >= 0) { const key = which[k] * 2 + back[k], i = k % wide, j = Math.floor(k / wide), b = boxes.get(key); if (!b) boxes.set(key, [i, j, i, j]); else { b[0] = Math.min(b[0], i); b[1] = Math.min(b[1], j); b[2] = Math.max(b[2], i); b[3] = Math.max(b[3], j); } }
            const out = [];
            for (const [key, [l, u, r, d]] of boxes) {
                const id = key >> 1, under = key & 1, nw = r - l + 4, nh = d - u + 4, grid = new Float32Array((nw + 1) * (nh + 1)).fill(1);
                for (let j = u; j <= d; j++) for (let i = l; i <= r; i++) { const k = j * wide + i; if (which[k] === id && back[k] === under) grid[(j - u + 2) * (nw + 1) + i - l + 2] = -1; }
                for (const loop of zeroLines(grid, nw, nh, x0 + (l - 1.5) * step, y0 + (u - 1.5) * step, step)) {
                    if (loop.length * step < least) continue;
                    // (Outward is to one side all the way round; an edge is this piece's own where what is past it is farther off, or nothing.)
                    const n = loop.length, own = loop.map((p, i) => { const a = loop[(i + n - 2) % n], b = loop[(i + 2) % n], g = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ex = (b[1] - a[1]) / g * off, ey = -(b[0] - a[0]) / g * off, one = cellAt(p[0] + ex, p[1] + ey), two = cellAt(p[0] - ex, p[1] - ey), mine = (q) => q >= 0 && which[q] === id && back[q] === under, inside = mine(one) ? one : mine(two) ? two : -1, past = inside === one ? two : one; return past < 0 || which[past] < 0 || inside < 0 || z[past] < z[inside] || (which[past] === id && !under); });
                    let first = own.indexOf(false); if (first < 0) { out.push({ id, back: under, line: [...loop, loop[0]], whole: true }); continue; }
                    let run = []; for (let i = 0; i <= n; i++) { const q = (first + i) % n; if (own[q] && i < n) run.push(loop[q]); else { if (run.length * step >= least) out.push({ id, back: under, line: run, whole: false }); run = []; } }
                }
            }
            return out;
        },
    };
    return s;
}

/** Eased over r cells, never from one piece into another. */
function blurred(a, which, wide, tall, r) {
    const was = new Float32Array(a.length);
    for (let n = 0; n < 2; n++) for (const [run, rows, hop, next] of [[wide, tall, 1, wide], [tall, wide, wide, 1]]) {
        was.set(a);
        for (let j = 0; j < rows; j++) {
            let from = 0; const base = j * next;
            while (from < run) {
                const id = which[base + from * hop]; let to = from; while (to < run && which[base + to * hop] === id) to++;
                if (id >= 0) { let s = 0, m = 0; for (let i = from; i < Math.min(to, from + r); i++) { s += was[base + i * hop]; m++; } for (let i = from; i < to; i++) { if (i + r < to) { s += was[base + (i + r) * hop]; m++; } if (i - r - 1 >= from) { s -= was[base + (i - r - 1) * hop]; m--; } a[base + i * hop] = s / m; } }
                from = to;
            }
        }
    }
}
