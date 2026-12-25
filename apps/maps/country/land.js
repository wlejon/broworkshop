// country/land.js: the lie of a made-up land. An outline and an uplift from noise,
// worn down by its own rivers until valleys, ridges and divides are where water
// puts them, then a little drowned, which makes estuaries and bays; and lakes.

export const W = 512, H = 428, CELL = 0.375;  // cells, and kilometres to one
export const N = W * H;

/** Random numbers that are the same every time. */
export function dice(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Smooth noise in the plane, about -1 to 1, and sums of it at finer and finer sizes. */
export function noises(seed) {
    const roll = dice(seed), p = new Uint8Array(512);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
        const j = Math.floor(roll() * (i + 1)), t = p[i];
        p[i] = p[j];
        p[j] = t;
    }
    for (let i = 0; i < 256; i++) p[i + 256] = p[i];
    const gx = new Float64Array(256), gy = new Float64Array(256);
    for (let i = 0; i < 256; i++) {
        const a = roll() * Math.PI * 2;
        gx[i] = Math.cos(a);
        gy[i] = Math.sin(a);
    }
    const noise = (x, y) => {
        const fx = Math.floor(x), fy = Math.floor(y), u = x - fx, v = y - fy, X = fx & 255, Y = fy & 255;
        const a = p[p[X] + Y], b = p[p[X + 1] + Y], c = p[p[X] + Y + 1], d = p[p[X + 1] + Y + 1];
        const s = u * u * u * (u * (u * 6 - 15) + 10), t = v * v * v * (v * (v * 6 - 15) + 10);
        const top = gx[a] * u + gy[a] * v, right = gx[b] * (u - 1) + gy[b] * v;
        const low = gx[c] * u + gy[c] * (v - 1), far = gx[d] * (u - 1) + gy[d] * (v - 1);
        const m = top + (right - top) * s, n = low + (far - low) * s;
        return (m + (n - m) * t) * 1.5;
    };
    const sum = (x, y, octaves) => {
        let total = 0, weight = 0.5;
        for (let o = 0; o < octaves; o++) {
            total += noise(x, y) * weight;
            x = x * 2.03 + 17.1;
            y = y * 2.03 + 5.7;
            weight *= 0.5;
        }
        return total;
    };
    return { noise, sum };
}

/** The lowest first. */
export class Queue {
    constructor(size) {
        this.keys = new Float64Array(size + 1);
        this.items = new Int32Array(size + 1);
        this.size = 0;
    }
    push(key, item) {
        const { keys, items } = this;
        let i = this.size++;
        while (i > 0) {
            const up = (i - 1) >> 1;
            if (keys[up] <= key) break;
            keys[i] = keys[up];
            items[i] = items[up];
            i = up;
        }
        keys[i] = key;
        items[i] = item;
    }
    /** Takes the first off; its key is in `key`. */
    pop() {
        const { keys, items } = this, out = items[0];
        this.key = keys[0];
        const key = keys[--this.size], item = items[this.size], n = this.size;
        let i = 0;
        for (;;) {
            let c = i * 2 + 1;
            if (c >= n) break;
            if (c + 1 < n && keys[c + 1] < keys[c]) c++;
            if (keys[c] >= key) break;
            keys[i] = keys[c];
            items[i] = items[c];
            i = c;
        }
        keys[i] = key;
        items[i] = item;
        return out;
    }
}

export const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];
const smooth = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
};
const bump = (x, y, cx, cy, rx, ry) => Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));

// At a place, -1 to 1 across the sheet with y to the south: how far inside the land
// it is (below 0 is sea), and how fast the ground there rises.
function plan(seed) {
    const a = noises(seed), b = noises(seed + 1), c = noises(seed + 2);
    return (x, y) => {
        const wx = x + 0.2 * a.sum(x * 1.4 + 3, y * 1.4, 3), wy = y + 0.2 * a.sum(x * 1.4 - 8, y * 1.4 + 9, 3);
        let inside = 0.63 - Math.hypot(wx * 0.94, wy * 0.98) + 0.5 * b.sum(x * 2.1, y * 2.1, 5);
        inside += 0.42 * bump(wx, wy, 0.52, -0.6, 0.26, 0.2) + 0.4 * bump(wx, wy, -0.58, 0.5, 0.26, 0.16);
        inside -= 0.52 * bump(wx, wy, -0.68, -0.12, 0.26, 0.2) + 0.34 * bump(wx, wy, 0.16, 0.8, 0.2, 0.22);
        inside -= 2 * smooth(0.8, 0.98, Math.max(Math.abs(x), Math.abs(y)));
        // A range down the east, bent, higher in the north; and hills in the south-west.
        const off = wx - (0.24 + 0.17 * Math.sin(wy * 2.4 + 0.5));
        const crest = Math.exp(-((off / (off > 0 ? 0.15 : 0.22)) ** 2)) * (1 - 0.6 * smooth(-0.1, 0.75, wy)) * smooth(-0.95, -0.55, wy);
        const rough = 0.75 + 0.9 * c.sum(x * 3.2, y * 3.2, 4);
        const hills = 0.3 * bump(wx, wy, -0.38, 0.32, 0.26, 0.2) + 0.12 * bump(wx, wy, -0.2, -0.5, 0.25, 0.2);
        const rise = 4 + 100 * Math.max(0, (crest + hills) * rough) * smooth(0, 0.16, inside) + 9 * Math.max(0, c.sum(x * 5 + 40, y * 5, 3) + 0.2);
        return [inside, rise];
    };
}

// From the sea inward, on from the lowest place reached: the order in which cells
// can be worked through, and the one each drains to (-1 is the sea).
function drain(z, land, w, h, queue, order, to) {
    const n = w * h, filled = new Float32Array(z), done = new Uint8Array(n);
    let count = 0;
    for (let i = 0; i < n; i++) {
        if (!land[i]) continue;
        const x = i % w, y = (i - x) / w;
        let shore = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        for (let k = 0; k < 8 && !shore; k++) shore = !land[i + DX[k] + DY[k] * w];
        if (!shore) continue;
        done[i] = 1;
        to[i] = -1;
        queue.push(filled[i], i);
    }
    while (queue.size) {
        const i = queue.pop();
        order[count++] = i;
        const x = i % w, y = (i - x) / w;
        for (let k = 0; k < 8; k++) {
            const cx = x + DX[k], cy = y + DY[k];
            if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
            const o = cy * w + cx;
            if (!land[o] || done[o]) continue;
            done[o] = 1;
            to[o] = i;
            if (filled[o] < filled[i]) filled[o] = filled[i];
            queue.push(filled[o], o);
        }
    }
    // The steepest way down, where there is one.
    for (let c = 0; c < count; c++) {
        const i = order[c];
        if (to[i] < 0) continue;
        let best = 0;
        for (let k = 0; k < 8; k++) {
            const o = i + DX[k] + DY[k] * w;
            const fall = land[o] ? (filled[i] - filled[o]) / (k & 1 ? 1.41421 : 1) : 0;
            if (fall > best) {
                best = fall;
                to[i] = o;
            }
        }
    }
    return count;
}

// Rivers cut as their water allows, slopes creep, and the ground rises: the implicit
// scheme of Braun and Willett, which takes long steps.
function wear(z, land, rise, w, h, cell, steps) {
    const n = w * h, queue = new Queue(n), order = new Int32Array(n), to = new Int32Array(n), area = new Float64Array(n), was = new Float32Array(n);
    for (let s = 0; s < steps; s++) {
        const count = drain(z, land, w, h, queue, order, to);
        area.fill(cell * cell);
        for (let c = count - 1; c >= 0; c--) if (to[order[c]] >= 0) area[to[order[c]]] += area[order[c]];
        for (let c = 0; c < count; c++) {
            const i = order[c], t = to[i], d = t < 0 ? 0 : Math.abs(t - i);
            const cut = area[i] ** 0.45 / (d === 0 || d === 1 || d === w ? cell : cell * 1.41421);
            z[i] = (z[i] + rise[i] + cut * (t < 0 ? 0 : z[t])) / (1 + cut);
        }
        was.set(z);
        for (let i = w; i < n - w; i++) if (land[i]) z[i] += 0.09 * (was[i - 1] + was[i + 1] + was[i - w] + was[i + w] - 4 * was[i]);
    }
}

// Cells that hang together, by a test: calls back with each such patch.
function patches(test, w, h, take) {
    const seen = new Uint8Array(w * h), list = new Int32Array(w * h);
    for (let s = 0; s < w * h; s++) {
        if (seen[s] || !test(s)) continue;
        let count = 1, edge = false;
        list[0] = s;
        seen[s] = 1;
        for (let c = 0; c < count; c++) {
            const i = list[c], x = i % w, y = (i - x) / w;
            for (let k = 0; k < 8; k += 2) {
                const cx = x + DX[k], cy = y + DY[k];
                if (cx < 0 || cy < 0 || cx >= w || cy >= h) {
                    edge = true;
                    continue;
                }
                const o = cy * w + cx;
                if (seen[o] || !test(o)) continue;
                seen[o] = 1;
                list[count++] = o;
            }
        }
        take(list.subarray(0, count), edge);
    }
}

/** Kilometres to the nearest cell that is set. */
export function distance(set, w, h, cell) {
    const d = new Float32Array(w * h).fill(1e6);
    for (let i = 0; i < d.length; i++) if (set[i]) d[i] = 0;
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 1e6 : d[y * w + x]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = Math.min(at(x, y), at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.414, at(x + 1, y - 1) + 1.414);
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) d[y * w + x] = Math.min(at(x, y), at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.414, at(x - 1, y + 1) + 1.414);
    for (let i = 0; i < d.length; i++) d[i] *= cell;
    return d;
}

// Valleys dammed here and there, as ice leaves them.
function dam(z, land, seed) {
    const queue = new Queue(N), order = new Int32Array(N), to = new Int32Array(N), area = new Float64Array(N).fill(CELL * CELL);
    const count = drain(z, land, W, H, queue, order, to);
    for (let c = count - 1; c >= 0; c--) if (to[order[c]] >= 0) area[to[order[c]]] += area[order[c]];
    const roll = dice(seed), lakes = [], depth = new Float32Array(N).fill(-50);
    for (let tries = 0; tries < 60000 && lakes.length < 9; tries++) {
        const i = Math.floor(roll() * N);
        if (!land[i] || area[i] < 25 || area[i] > 700 || z[i] < 35 || z[i] > 900) continue;
        const x = i % W, y = (i - x) / W, large = lakes.length === 0;
        if (lakes.some((l) => Math.hypot(l.x - x, l.y - y) * CELL < 17)) continue;
        const level = z[i] + (large ? 22 : 14 + roll() * 26), cells = [i], held = new Set(cells);
        for (let c = 0; c < cells.length && cells.length < 420; c++) {
            for (let k = 0; k < 8; k += 2) {
                const o = cells[c] + DX[k] + DY[k] * W;
                if (land[o] && !held.has(o) && z[o] < level && z[o] >= z[i] - 0.01) {
                    held.add(o);
                    cells.push(o);
                }
            }
        }
        if (cells.length < (large ? 170 : 22) || cells.length > (large ? 400 : 150)) continue;
        lakes.push({ x, y, level, size: cells.length });
        // Its shore lies between cells, as the ground beside it does.
        for (const c of cells) {
            for (let k = 0; k < 8; k++) {
                const o = c + DX[k] + DY[k] * W;
                if (!held.has(o)) depth[o] = Math.max(depth[o], Math.min(-2, level - z[o]));
            }
        }
        for (const c of cells) depth[c] = Math.max(2, level - z[c]);
        for (const c of cells) z[c] = level;
    }
    return { lakes, depth };
}

/**
 * Heights in metres on the grid, sea below 0; `land`, 1 where it is; and the lakes,
 * with a grid that is above 0 in them.
 */
export function shapeLand(seed) {
    const at = plan(seed), roll = dice(seed + 9);
    const grid = (w, h) => {
        const land = new Uint8Array(w * h), rise = new Float32Array(w * h);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const [inside, up] = at((x + 0.5) / w * 2 - 1, (y + 0.5) / h * 2 - 1);
                land[y * w + x] = inside > 0 && x > 0 && y > 0 && x < w - 1 && y < h - 1 ? 1 : 0;
                rise[y * w + x] = up;
            }
        }
        return { land, rise };
    };
    // Lengths in the rule for rivers are in metres with an exponent that does not
    // cancel, so kilometres need this.
    const units = (1e6 ** 0.45) / 1000;
    const scale = (g) => { for (let i = 0; i < g.rise.length; i++) g.rise[i] /= units; };

    // The large forms on every second cell, and the small ones on all.
    const w = W / 2, h = H / 2, coarse = grid(w, h), rough = new Float32Array(w * h);
    scale(coarse);
    for (let i = 0; i < rough.length; i++) if (coarse.land[i]) rough[i] = roll() * 12 / units;
    wear(rough, coarse.land, coarse.rise, w, h, CELL * 2, 34);
    const fine = grid(W, H), z = new Float32Array(N), { land } = fine;
    scale(fine);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const u = Math.min(w - 1.001, Math.max(0, x / 2 - 0.25)), v = Math.min(h - 1.001, Math.max(0, y / 2 - 0.25));
            const a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b, i = b * w + a;
            if (land[y * W + x]) z[y * W + x] = (rough[i] * (1 - s) + rough[i + 1] * s) * (1 - t) + (rough[i + w] * (1 - s) + rough[i + w + 1] * s) * t + roll() * 0.6 / units;
        }
    }
    wear(z, land, fine.rise, W, H, CELL, 9);

    let top = 0;
    for (let i = 0; i < N; i++) top = Math.max(top, z[i]);
    for (let i = 0; i < N; i++) z[i] = land[i] ? z[i] * 2160 / top - 9 : -9;
    // Low ground the sea cannot come to stays dry, and rocks too small to draw go under.
    patches((i) => z[i] <= 0, W, H, (cells, edge) => { if (!edge) for (const i of cells) z[i] = 0.8; });
    patches((i) => z[i] > 0, W, H, (cells) => { if (cells.length < 10) for (const i of cells) z[i] = -9; });
    for (let i = 0; i < N; i++) land[i] = z[i] > 0 ? 1 : 0;
    const off = distance(land, W, H, CELL);
    for (let i = 0; i < N; i++) if (!land[i]) z[i] = -1 - 5.5 * off[i];
    const { lakes, depth } = dam(z, land, seed + 4);
    return { z, land, lakes, depth };
}
