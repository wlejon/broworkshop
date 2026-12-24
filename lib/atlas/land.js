// land.js — ground cut by its own rivers: say where it is pushed up and where the sea is, and the rain does the rest.
//
//   import { land } from '/lib/atlas/land.js';
//   const L = land({ wide: 240, high: 170, cell: 0.4, seed: 7, peak: 2900,
//       ground: (x, y) => ...,        // more than 0 where there is land, less in the sea; km from the top left
//       rise: (x, y) => ...,          // how fast it is pushed up, 0 to 1: a range of hills, a plain
//       hard: (x, y) => 1 });         // how slowly it wears: hard rock stands up as crags and falls
//   L.z                               // metres above the sea, below it where negative, L.nx by L.ny cells
//   L.to, L.area                      // the cell each drains to (-1: the sea's), and the square km that drain through it
//   L.height(x, y), L.slope(x, y)     // anywhere between, smoothly; metres, and metres of rise a metre
//
// It is worn by the stream-power law (Braun and Willett 2013): water takes the steepest way down, and a stream
// cuts as the ground it drains and its slope let it. So valleys join as valleys do, and every one reaches the sea.
// First coarse, then twice as fine with new small shapes for the streams to find, `levels` times over.

/** Smooth noise about 0, -1 to 1, one bump a unit; `noise(x, y, octaves)` adds finer ones, each half the last. */
export function noiseOf(seed) {
    const hash = (i, j) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed + 1, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const one = (x, y) => {
        const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
        // Gradients at the corners, so that it does not line up with the grid as values would.
        const g = (a, b) => { const t = hash(i + a, j + b) * 2 * Math.PI; return Math.cos(t) * (u - a) + Math.sin(t) * (v - b); };
        const s = u * u * u * (u * (u * 6 - 15) + 10), t = v * v * v * (v * (v * 6 - 15) + 10);
        const top = g(0, 0) * (1 - s) + g(1, 0) * s, low = g(0, 1) * (1 - s) + g(1, 1) * s;
        return 1.5 * (top * (1 - t) + low * t);
    };
    return (x, y, octaves = 1) => { let sum = 0, amp = 1, all = 0; for (let o = 0; o < octaves; o++) { sum += amp * one(x + o * 17.3, y - o * 9.7); all += amp; amp /= 2; x *= 2; y *= 2; } return sum / all; };
}

const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];

/**
 * Where water goes on `z`: `to`, `order` (the sea first, each cell after the one it drains to), and `full`, the ground
 * with its hollows filled to the brim. Cells where `sea` is set take what comes. Eight ways to go are few, and on even
 * ground the water would run ruled lines: `wander` (0 to 1 for each cell and way, 8 a cell) makes some ways easier.
 */
export function drain(z, nx, ny, sea, wander = null) {
    const n = nx * ny, to = new Int32Array(n).fill(-1), order = new Int32Array(n), full = Float32Array.from(z), done = new Uint8Array(n);
    // Priority flood (Barnes 2014): in from the sea, always over the lowest rim. A heap of cells by height.
    const heap = new Int32Array(n + 1); let size = 0, count = 0;
    const push = c => { let i = ++size; const k = full[c]; while (i > 1 && full[heap[i >> 1]] > k) { heap[i] = heap[i >> 1]; i >>= 1; } heap[i] = c; };
    const pop = () => { const top = heap[1], c = heap[size--], k = full[c]; let i = 1; for (;;) { let s = 2 * i; if (s > size) break; if (s < size && full[heap[s + 1]] < full[heap[s]]) s++; if (full[heap[s]] >= k) break; heap[i] = heap[s]; i = s; } heap[i] = c; return top; };
    for (let c = 0; c < n; c++) {
        const x = c % nx, y = (c / nx) | 0;
        if (sea[c]) { done[c] = 1; order[count++] = c; for (let d = 0; d < 8; d++) { const u = x + DX[d], v = y + DY[d]; if (u >= 0 && v >= 0 && u < nx && v < ny && !sea[v * nx + u]) { push(c); break; } } }
        else if (x === 0 || y === 0 || x === nx - 1 || y === ny - 1) { done[c] = 1; push(c); }   // off the sheet, as over a border
    }
    while (size) {
        const c = pop(), x = c % nx, y = (c / nx) | 0; if (!sea[c]) order[count++] = c;
        for (let d = 0; d < 8; d++) {
            const u = x + DX[d], v = y + DY[d]; if (u < 0 || v < 0 || u >= nx || v >= ny) continue;
            const e = v * nx + u; if (done[e]) continue;
            done[e] = 1; to[e] = c; if (full[e] <= full[c]) full[e] = full[c] + (wander ? 1e-4 + 4e-4 * wander[e * 8 + d] : 1e-4); push(e);
        }
    }
    // The steepest way down, not just the first the flood found.
    for (let c = 0; c < n; c++) {
        if (to[c] < 0) continue; const x = c % nx, y = (c / nx) | 0; let best = 0, at = to[c];
        for (let d = 0; d < 8; d++) { const u = x + DX[d], v = y + DY[d]; if (u < 0 || v < 0 || u >= nx || v >= ny) continue; const s = (full[c] - full[v * nx + u]) / (d & 1 ? Math.SQRT2 : 1) * (wander ? 0.35 + wander[c * 8 + d] : 1); if (s > best) { best = s; at = v * nx + u; } }
        to[c] = at;
    }
    return { to, order, full };
}

const twice = (a, nx, ny, mx, my) => { const out = new Float32Array(mx * my); for (let y = 0; y < my; y++) for (let x = 0; x < mx; x++) { const u = Math.min(nx - 1.001, x * (nx - 1) / (mx - 1)), v = Math.min(ny - 1.001, y * (ny - 1) / (my - 1)), i = u | 0, j = v | 0, s = u - i, t = v - j, c = j * nx + i; out[y * mx + x] = (a[c] * (1 - s) + a[c + 1] * s) * (1 - t) + (a[c + nx] * (1 - s) + a[c + nx + 1] * s) * t; } return out; };

export function land({ wide, high, cell = 0.4, seed = 1, peak = 2000, ground, rise, hard = () => 1, levels = 2, steps = 50, shelf = 4, beyond = 30 }) {
    if (!(wide > 0 && high > 0)) throw new TypeError('land: wide and high are the sheet in km');
    if (typeof ground !== 'function' || typeof rise !== 'function') throw new TypeError('land: ground(x, y) says where the land is, rise(x, y) where it is pushed up');
    const noise = noiseOf(seed);
    // The ground goes on past the sheet, `beyond` km, so that rivers do not know where it ends.
    const W = wide + 2 * beyond, H = high + 2 * beyond;
    let z = null, nx = 0, ny = 0, size = 0, sea, flow, area;
    for (let level = 0; level < levels; level++) {
        const px = nx, py = ny; size = cell * 2 ** (levels - 1 - level); nx = Math.round(W / size) + 1; ny = Math.round(H / size) + 1;
        const n = nx * ny, up = new Float32Array(n), k = new Float32Array(n); sea = new Uint8Array(n);
        z = z ? twice(z, px, py, nx, ny) : new Float32Array(n);
        for (let y = 0, c = 0; y < ny; y++) for (let x = 0; x < nx; x++, c++) {
            const u = x * size - beyond, v = y * size - beyond; sea[c] = ground(u, v) <= 0 ? 1 : 0;
            up[c] = sea[c] ? 0 : Math.max(0.004, rise(u, v)); k[c] = 1 / hard(u, v);
            if (sea[c]) z[c] = 0; else z[c] = Math.max(0.01, z[c] + (level ? 0.05 * (1 + noise(u / (size * 5), v / (size * 5), 3)) * up[c] : 0.5 * (1 + noise(u / 22, v / 22, 6)) * (0.1 + up[c])));
        }
        const wander = new Float32Array(8 * n); let roll = (seed * 7919 + level + 1) >>> 0; for (let i = 0; i < wander.length; i++) { roll = (Math.imul(roll, 1664525) + 1013904223) >>> 0; wander[i] = (roll >>> 8) / 16777216; }
        const turns = level ? Math.round(steps / 4) : steps, dt = level ? 0.25 : 1;
        for (let t = 0; t < turns; t++) {
            flow = drain(z, nx, ny, sea, wander); const { to, order } = flow; area = new Float32Array(n).fill(size * size);
            for (let i = n - 1; i >= 0; i--) { const c = order[i]; if (to[c] >= 0) area[to[c]] += area[c]; }
            for (let i = 0; i < n; i++) {
                const c = order[i], r = to[c]; if (sea[c]) continue;
                if (r < 0) { z[c] += up[c] * dt * 0.02; continue; }
                const far = (r === c + 1 || r === c - 1 || r === c + nx || r === c - nx ? 1 : Math.SQRT2) * size, f = 0.55 * k[c] * dt * Math.sqrt(area[c]) / far;
                z[c] = (z[c] + up[c] * dt + f * z[r]) / (1 + f);
            }
            // Slopes creep, which rounds the tops.
            const creep = 0.09, old = Float32Array.from(z);
            for (let y = 1; y < ny - 1; y++) for (let x = 1, c = y * nx + 1; x < nx - 1; x++, c++) if (!sea[c]) z[c] += creep * (old[c - 1] + old[c + 1] + old[c - nx] + old[c + nx] - 4 * old[c]) * 0.5;
        }
    }
    // The law is linear in height, so the whole may be stood as high as is wanted.
    let top = 0; for (const h of z) if (h > top) top = h; const by = peak / top; for (let c = 0; c < z.length; c++) z[c] *= by;
    flow = drain(z, nx, ny, sea); const { to, order, full } = flow; area = new Float32Array(z.length).fill(size * size);
    for (let i = z.length - 1; i >= 0; i--) { const c = order[i]; if (to[c] >= 0) area[to[c]] += area[c]; }
    for (let c = 0; c < z.length; c++) z[c] = sea[c] ? 0 : full[c];
    // Down to the sheet. A river that leaves it has nowhere to go (-1), and one that comes in brings its water.
    const m = Math.round(beyond / size), mx = nx - 2 * m, my = ny - 2 * m, cut = (a, T) => { const out = new T(mx * my); for (let y = 0; y < my; y++) for (let x = 0; x < mx; x++) out[y * mx + x] = a[(y + m) * nx + x + m]; return out; };
    const into = cut(to, Int32Array); for (let c = 0; c < into.length; c++) { if (into[c] < 0) continue; const x = into[c] % nx - m, y = ((into[c] / nx) | 0) - m; into[c] = x >= 0 && y >= 0 && x < mx && y < my ? y * mx + x : -1; }
    z = cut(z, Float32Array); sea = cut(sea, Uint8Array); area = cut(area, Float32Array); nx = mx; ny = my;
    // The sea's floor falls away from the shore: how far off it is, by two sweeps.
    const off = new Float32Array(z.length); for (let c = 0; c < off.length; c++) off[c] = sea[c] ? 1e9 : 0;
    const near = (c, d, by) => { if (off[d] + by < off[c]) off[c] = off[d] + by; }, D = size * Math.SQRT2;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const c = y * nx + x; if (x) near(c, c - 1, size); if (y) { near(c, c - nx, size); if (x) near(c, c - nx - 1, D); if (x < nx - 1) near(c, c - nx + 1, D); } }
    for (let y = ny - 1; y >= 0; y--) for (let x = nx - 1; x >= 0; x--) { const c = y * nx + x; if (x < nx - 1) near(c, c + 1, size); if (y < ny - 1) { near(c, c + nx, size); if (x) near(c, c + nx - 1, D); if (x < nx - 1) near(c, c + nx + 1, D); } }
    for (let c = 0; c < z.length; c++) if (sea[c]) { const d = off[c], u = (c % nx) * size, v = ((c / nx) | 0) * size; z[c] = -1 - 12 * d - 260 * (1 - Math.exp(-((d / (shelf * 4)) ** 2))) * (1 + 0.5 * noise(u / 14, v / 14, 3)); }

    const made = { wide, high, cell: size, nx, ny, z, sea, to: into, area }; return { ...made, ...surface(made), noise };
}

/** `height(x, y)` and `slope(x, y)` between the cells of land that was kept: cubic (Catmull-Rom), so contours are curves at any size. */
export function surface({ z, nx, ny, cell: size }) {
    const height = (x, y) => {
        const u = Math.min(nx - 1.0001, Math.max(0, x / size)), v = Math.min(ny - 1.0001, Math.max(0, y / size)), i = u | 0, j = v | 0, s = u - i, t = v - j;
        const row = q => { const r = Math.min(ny - 1, Math.max(0, q)) * nx, a = z[r + Math.max(0, i - 1)], b = z[r + i], c = z[r + i + 1], d = z[r + Math.min(nx - 1, i + 2)]; return b + 0.5 * s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * (b - c) + d - a))); };
        const a = row(j - 1), b = row(j), c = row(j + 1), d = row(j + 2);
        return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    };
    const slope = (x, y) => { const e = size / 2; return Math.hypot(height(x + e, y) - height(x - e, y), height(x, y + e) - height(x, y - e)) / (2000 * e); };
    return { height, slope };
}
