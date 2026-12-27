// lines.js — rivers as lines, from the ground land.js made; and what any line over a grid of cells needs to look drawn.
//
//   import { rivers, ease } from '/lib/atlas/lines.js';
//   const all = whole(rivers(L, { from: 12 }));   // every stream that drains 12 square km or more, longest first
//   for (const r of rivers(L)) show(r);      // or each as it is found, the greatest and what flows into it first
//   all[0].line                              // [[x, y, wide], ...] from its source down, km and metres
//   all[0].into, all[0].area, all[0].long    // the river it joins (null: the sea, or off the sheet), square km, km
//
// A river is one line from its farthest source to where it ends, and a side stream ends on the line it joins.

/** What a generator of this library comes to, run to its end at once. */
export const whole = work => { for (;;) { const { value, done } = work.next(); if (done) return value; } };

/** How wide a river is, in metres, that drains so many square km. */
export const widthOf = area => 1.7 * Math.sqrt(area);

/** A line drawn over cells, eased into curves: its ends stay, and `keep(i)` may hold others. `fine` points for each. */
export function ease(line, { passes = 3, fine = 4, keep = null } = {}) {
    let p = line.map(q => q.slice());
    for (let k = 0; k < passes; k++) { const o = p.map(q => q.slice()); for (let i = 1; i < p.length - 1; i++) if (!keep?.(i)) for (let d = 0; d < 2; d++) p[i][d] = o[i][d] * 0.5 + (o[i - 1][d] + o[i + 1][d]) * 0.25; }
    if (fine < 2 || p.length < 3) return p;
    const out = [];
    for (let i = 0; i < p.length - 1; i++) {
        const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
        for (let k = 0; k < fine; k++) { const t = k / fine; out.push(b.map((_, j) => j > 1 ? b[j] + (c[j] - b[j]) * t : b[j] + 0.5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + t * (3 * (b[j] - c[j]) + d[j] - a[j]))))); }
    }
    out.push(p.at(-1)); return out;
}

/** The same line with no more points than show: none is moved further than `by`. */
export function thin(line, by) {
    if (line.length < 3) return line; const keep = new Uint8Array(line.length), todo = [[0, line.length - 1]]; keep[0] = keep[line.length - 1] = 1;
    while (todo.length) {
        const [a, b] = todo.pop(), [ax, ay] = line[a], dx = line[b][0] - ax, dy = line[b][1] - ay, l = Math.hypot(dx, dy) || 1e-9; let far = by, at = -1;
        for (let i = a + 1; i < b; i++) { const u = line[i][0] - ax, v = line[i][1] - ay, t = Math.max(0, Math.min(1, (u * dx + v * dy) / (l * l))), d = Math.hypot(u - t * dx, v - t * dy); if (d > far) { far = d; at = i; } }
        if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
    }
    return line.filter((_, i) => keep[i]);
}

export const lengthOf = line => { let l = 0; for (let i = 1; i < line.length; i++) l += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); return l; };

/** On flat ground a river swings from side to side, about 11 of its widths to a swing. */
function swing(line, L, seed) {
    let run = 0; const out = [], steps = []; let phase = L.noise(seed * 3.7, 0.5) * 9;
    for (let i = 0; i < line.length; i++) {
        const [x, y, w] = line[i], a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9, wide = Math.max(w, 24) / 1000;
        if (i) { const s = Math.hypot(x - line[i - 1][0], y - line[i - 1][1]); run += s; phase += s / (wide * 11) * 2 * Math.PI * (1 + 0.5 * L.noise(run * 0.8, seed)); }
        const flat = Math.exp(-L.slope(x, y) * 90), ends = Math.min(1, i / 8, (line.length - 1 - i) / 8), off = wide * 2.6 * flat * ends * (0.75 + 0.6 * L.noise(run * 0.5, seed + 0.5)) * Math.sin(phase + 0.6 * Math.sin(phase));
        steps.push(off); out.push([x - (b[1] - a[1]) / l * off, y + (b[0] - a[0]) / l * off, w]);
    }
    return out;
}

export function* rivers(L, { from = 10, fine = 10 } = {}) {
    const { nx, ny, cell, to, area, sea } = L, n = nx * ny, first = new Int32Array(n).fill(-1), next = new Int32Array(n).fill(-1), ends = [];
    const is = c => !sea[c] && area[c] >= from;
    for (let c = 0; c < n; c++) if (is(c)) { const r = to[c]; if (r < 0 || sea[r]) ends.push([c, r, null]); else { next[c] = first[r]; first[r] = c; } }
    yield;
    // Eight ways from a cell to the next still show in a small stream on low ground: it strays, and all that meets it there too.
    const stray = ([x, y, w]) => { const k = 0.3 * Math.exp(-L.slope(x, y) * 40); return [x + k * L.noise(x / 1.7, y / 1.7 + 90, 3), y + k * L.noise(x / 1.7 + 60, y / 1.7, 3), w]; };
    const at = new Map(), out = [], todo = ends.sort((a, b) => area[b[0]] - area[a[0]]);
    // Cell by cell up the largest branch; the others wait, to be lines of their own.
    for (let q = 0; q < todo.length; q++) {
        const [mouth, end, into] = todo[q], up = [mouth];
        for (let c = mouth; ;) { let best = -1; for (let s = first[c]; s >= 0; s = next[s]) if (best < 0 || area[s] > area[best]) best = s; if (best < 0) break; for (let s = first[c]; s >= 0; s = next[s]) if (s !== best) todo.push([s, c, q]); up.push(best); c = best; }
        if (q < 8) yield; up.reverse(); let cells = up.map(c => [(c % nx) * cell, ((c / nx) | 0) * cell, widthOf(area[c])]);
        const last = end < 0 ? null : into === null ? [(end % nx) * cell, ((end / nx) | 0) * cell, widthOf(area[mouth])] : [...at.get(end).slice(0, 2), widthOf(area[mouth])];
        if (last) cells.push(last);
        const eased = ease(cells, { passes: 9, fine: 1 }); if (q < 8) yield; const bare = swing(ease(eased, { passes: 0, fine }), L, q + 1); if (q < 8) yield; const line = bare.map(stray);
        // Where each cell came to lie, for what joins it there.
        up.forEach((c, i) => at.set(c, bare[Math.min(bare.length - 1, i * (eased.length > 2 ? fine : 1))]));
        out.push({ line, into, area: area[mouth], long: lengthOf(line), mouth: end < 0 ? 'edge' : into === null ? 'sea' : 'river' }); yield out.at(-1);
    }
    for (const r of out) if (r.into !== null) r.into = out[r.into];
    return out.sort((a, b) => b.long - a.long);
}
