// pane.js — rain on a window: every drop stays where the glass holds it until it is too heavy, and what is behind is seen in it upside down.
//
//   import { createPane, seeThrough } from '/lib/draw/pane.js';
//   const pane = createPane({ wide: 1600, high: 900, seconds: 60, rain: 60 });          // the same again every 60 s, without a seam
//   const now = pane.at(t);                                                             // { drops, clear }
//   seeThrough(out, { sharp, soft, dull, drops: now.drops, clear: now.clear, pane });    // pictures as ImageData, into another
//   pane.runs  pane.hits                                                                // what ran and what fell, to be heard or looked after
//
// Pixels, y down. Glass holds a drop by its edge, and weight goes with its bulk: so small ones stay and great ones run. A drop grows by what
// falls on it and by those it touches; one that runs leaves beads behind and so gets lighter, slower, and stops, until something meets it.
// Where one has run the glass is wet and clear, and the next goes that way more easily.
//
// The same rain falls in every round, but drops are not so obedient: one that misses another alters all that lies below. So the end of a round
// and the seconds before its beginning are two stories of the same glass under the same rain, and it goes from the one to the other drop by
// drop: what is alike in both stays as it is; what is not dries up, is swallowed by what runs over it, or comes as rain comes.

const hash = (x, y, s) => { let h = Math.imul(Math.round(x) ^ 0x5bd1e995, 0x27d4eb2d) ^ Math.imul(Math.round(y) + 0x165667b1, 0x85ebca6b) ^ Math.imul(s + 1, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
const dice = (seed) => { let k = 0; return () => hash(k++, seed * 7919, 77); };
const soft = (u) => u * u * (3 - 2 * u), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
function field(x, y, size, seed) { const a = x / size, b = y / size, i = Math.floor(a), j = Math.floor(b), u = soft(a - i), v = soft(b - j), p = hash(i, j, seed), q = hash(i + 1, j, seed), r = hash(i, j + 1, seed), s = hash(i + 1, j + 1, seed); return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v; }

export const STEP = 1 / 48, CELL = 8, FPS = 24, KEEP = 8;

/**
 * A pane of `wide` by `high` px for `seconds` that come round again. `rain` drops a second, `size` [least, most] their radius; `grip` the radius a
 * drop may have before clean glass lets it go; `dries` s for a bead to go; `mists` s until a cleared place is dull again; `falls`
 * [{ at, x, y, r }] are more drops, put where one wants them. In the last `over` s it goes over into its beginning. `at(t)` gives `drops`, KEEP
 * numbers each: x, y, radius, how fast it runs, which way it leans, how much it still trembles, how long it is drawn out, and who it is.
 */
export function createPane({ wide = 1600, high = 900, seconds = 60, rain = 60, size = [1.6, 5.5], grip = 11.5, dries = 45, mists = 16, falls = [], seed = 1, over = 16 } = {}) {
    const steps = Math.round(seconds / STEP), rnd = dice(seed), come = Array.from({ length: steps }, () => []), GW = Math.ceil(wide / CELL), GH = Math.ceil(high / CELL), hold = (x, y) => 0.62 + 0.5 * field(x, y, 46, seed) + 0.42 * field(x, y, 13, seed + 9);
    for (let i = 0, n = Math.round(rain * seconds); i < n; i++) come[Math.floor(rnd() * steps)].push({ x: rnd() * wide, y: rnd() * high, r: size[0] + (size[1] - size[0]) * rnd() ** 3.2 });
    for (const f of falls) come[Math.floor(((f.at % seconds) + seconds) % seconds / STEP)].push({ x: f.x, y: f.y, r: f.r });
    let drops = [], runs = [], hits = [], shots = [], clears = [], names = 1; const dry = new Float32Array(GW * GH).fill(0), B = 40, BW = Math.ceil(wide / B) + 1, BH = Math.ceil(high / B) + 2;
    const wet = (x, y) => { const i = Math.floor(x / CELL), j = Math.floor(y / CELL); return i < 0 || j < 0 || i >= GW || j >= GH ? 0 : dry[j * GW + i]; };
    const join = (a, b) => { const va = a.r ** 3, vb = b.r ** 3, v = va + vb; if (!a.run) { a.x += (b.x - a.x) * vb / v; a.y = Math.max(a.y, a.y + (b.y - a.y) * vb / v); } a.push = clamp(a.push + 0.6 * Math.min(1, vb / va * 3), 0, 1); a.r = Math.cbrt(v); b.r = 0; };
    const step = (n, last, keep_it) => {
        const t = n * STEP; for (const c of come[n]) { const d = { x: c.x, y: c.y, r: c.r, v: 0, side: 0, run: false, next: 0, push: 0.8, from: null, tail: 0, who: names++ }; drops.push(d); if (last && c.r > size[1] * 0.45) hits.push({ at: t, x: c.x, y: c.y, r: c.r }); }
        for (let i = 0; i < dry.length; i++) if (dry[i] > 0) dry[i] = Math.max(0, dry[i] - STEP / mists);
        // Who is near whom.
        const bins = Array.from({ length: BW * BH }, () => null); for (const d of drops) { const i = clamp(Math.floor(d.x / B), 0, BW - 1), j = clamp(Math.floor(d.y / B), 0, BH - 1), k = j * BW + i; (bins[k] ??= []).push(d); }
        const about = (d, reach, f) => { const i0 = Math.max(0, Math.floor((d.x - reach) / B)), i1 = Math.min(BW - 1, Math.floor((d.x + reach) / B)), j0 = Math.max(0, Math.floor((d.y - reach) / B)), j1 = Math.min(BH - 1, Math.floor((d.y + reach) / B)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const e of bins[j * BW + i] ?? []) if (e !== d && e.r > 0 && d.r > 0) f(e); };
        const born = [];
        for (const d of drops) {
            if (d.r <= 0) continue; const h = grip * hold(d.x, d.y) * (1 - 0.4 * Math.min(1, wet(d.x, d.y + d.r + CELL) * 1.4)), let_go = h * h, keep = (0.6 * h) ** 2, w = d.r * d.r;
            if (!d.run && w > let_go) { d.run = true; d.next = d.y + 8; if (last) { d.from = { at: t, x: d.x, y: d.y, r: d.r, path: [] }; runs.push(d.from); } }
            if (d.run) {
                const want = clamp((w / keep - 1) * 150, 0, 640); d.v += (want - d.v) * (want > d.v ? 0.06 : 0.16); if (d.v < 7 && w < keep * 1.02) { d.run = false; d.v = 0; d.side = 0; if (d.from) { d.from.to = t; d.from.end = [d.x, d.y]; d.from = null; } }
                // It leans to the side that holds it less, and to a drop it nearly touches.
                const l = hold(d.x - d.r - 5, d.y + d.r + 6) - 0.5 * wet(d.x - d.r - 5, d.y + d.r * 2), r = hold(d.x + d.r + 5, d.y + d.r + 6) - 0.5 * wet(d.x + d.r + 5, d.y + d.r * 2); let lean = clamp((l - r) * 1.5, -0.8, 0.8); about(d, d.r * 2 + 12, (e) => { const dx = e.x - d.x, dy = e.y - d.y; if (dy > 0 && Math.abs(dx) < d.r + e.r + 9 && dy < 40) lean += 0.5 * Math.sign(dx) * e.r / d.r; });
                d.side += (clamp(lean, -0.9, 0.9) - d.side) * 0.12; d.y += d.v * STEP; d.x += d.v * d.side * STEP;
                // It leaves a film, and beads where the glass took them from it.
                d.r = Math.cbrt(Math.max(0, d.r ** 3 - 0.022 * w * d.v * STEP)); { const a = Math.ceil(d.r / CELL) + 1, i = Math.floor(d.x / CELL), j = Math.floor(d.y / CELL); for (let q = -a; q <= a; q++) for (let p = -a; p <= a; p++) if (i + p >= 0 && i + p < GW && j + q >= 0 && j + q < GH) { const k = (j + q) * GW + i + p; dry[k] = Math.max(dry[k], clamp((d.r - Math.hypot((i + p + 0.5) * CELL - d.x, (j + q + 0.5) * CELL - d.y)) / CELL + 0.7)); } }
                if (d.y > d.next) { const c = hash(d.x, d.next, seed + 3), b = d.r * (0.1 + 0.26 * hash(d.next, d.x, seed + 4) ** 2); d.next = d.y + d.r * (0.6 + 2.6 * c); if (b > 1) { born.push({ x: d.x + (c - 0.5) * d.r * 0.7, y: d.y - d.r * 1.55, r: b, v: 0, side: 0, run: false, next: 0, push: 0.3, from: null, tail: 0, who: names++ }); d.r = Math.cbrt(d.r ** 3 - b ** 3); } }
                if (d.from && n % 2 === 0) d.from.path.push([d.x, d.y, d.r, d.v]);
            } else { const slow = 1.6 / Math.max(1.6, d.r); d.r -= d.r > 3.2 ? 0.05 * STEP * slow : 4.5 / dries * STEP; if (d.r < 0.5) d.r = 0; }
            d.push *= 1 - STEP * 5; d.tail += ((d.run ? clamp(d.v / 260, 0, 1) : 0) - d.tail) * 0.1;
            about(d, d.r + 16, (e) => { if ((d.run || !e.run) && Math.hypot(e.x - d.x, (e.y - d.y) * 0.92) < (d.r + e.r) * (d.run ? 0.95 : 0.82) && (d.r >= e.r || d.run)) { if (e.from) { e.from.to = t; e.from.end = [e.x, e.y]; } join(d, e); } });
            if (d.y - d.r * 2 > high) { d.r = 0; if (d.from) { d.from.to = t; d.from.end = [d.x, high]; d.from.off = true; } }
        }
        drops = drops.concat(born).filter((d) => d.r > 0);
        if (keep_it && (n + 1) % (1 / STEP / FPS) === 0) { const s = new Float32Array(drops.length * KEEP); drops.forEach((d, i) => s.set([d.x, d.y, d.r, d.run ? Math.max(1, d.v) : 0, d.side, d.push, d.tail, d.who], i * KEEP)); shots.push(s); clears.push(Uint8Array.from(dry, (v) => v * 255)); }
    };
    const frames = Math.round(seconds * FPS), turn = Math.min(Math.round(over * FPS), frames - 1), before = steps - turn * Math.round(1 / STEP / FPS);
    for (let n = 0; n < steps * 2; n++) step(n % steps, false, n >= steps + before);
    for (let n = 0; n < steps; n++) step(n, true, true);
    const early = shots.splice(0, turn), cleared = clears.splice(0, turn), own = frames - turn, changed = goOver(shots, early, own, seed);
    for (let f = 0; f < turn; f++) { const k = soft(f / (turn - 1)), a = clears[own + f], b = cleared[f]; for (let i = 0; i < a.length; i++) a[i] = a[i] * (1 - k) + b[i] * k; }
    return { wide, high, seconds, runs, hits, frames, changed, GW, GH, at(t) { const i = (Math.round(t * FPS) % frames + frames) % frames; return { drops: shots[i], clear: clears[i] }; } };
}

// The story of each drop in some frames: when it is first and last there, and from when to when it runs.
function stories(some) {
    const all = new Map(); some.forEach((s, f) => { for (let i = 0; i < s.length; i += KEEP) { const who = s[i + 7]; let d = all.get(who); if (!d) all.set(who, d = { first: f, last: f, runs: [] }); d.last = f; if (s[i + 3] > 0) { const r = d.runs.at(-1); if (r && r[1] === f - 1) r[1] = f; else d.runs.push([f, f]); } } }); return all;
}

// From `shots` (from frame `own` on) into `early`, which the first frame of `shots` follows. Says how many drops had to go and to come.
function goOver(shots, early, own, seed) {
    const n = early.length, A = stories(shots.slice(own)), B = stories(early), tidy = { go: 0, come: 0, same: 0 }, luck = (who, s) => hash(who, s, seed + 21);
    for (const [who, d] of A) {
        // It goes when it is at rest: after its run, or before one that would not be over in time.
        d.dries = 44; let go = Math.max(d.first + 24, (0.06 + 0.7 * luck(who, 1)) * n); for (const [a, b] of d.runs) if (go + d.dries > a && go <= b) go = b < n * 0.8 ? b + 6 : Math.max(0, a - d.dries); d.go = Math.min(go, n - d.dries - 4);
    }
    for (const [who, d] of B) {
        d.come = d.first > 0 ? d.first : Math.floor(luck(who, 2) * n * 0.72);
        for (const [a, b] of d.runs) if (d.come > a - 16 && d.come <= b && d.first === 0) d.come = a > 16 ? Math.min(d.come, a - 16) : b + 4;
        d.grows = 4; if (d.last === n - 1) d.come = Math.max(d.first, Math.min(d.come, n - 62)); else if (d.last < d.come) d.come = Infinity;
    }
    for (let f = 0; f < n; f++) {
        const s = shots[own + f], e = early[f], out = [], bins = new Map(), key = (x, y) => Math.floor(x / 40) * 4096 + Math.floor(y / 40);
        for (let i = 0; i < s.length; i += KEEP) { const k = key(s[i], s[i + 1]); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(i); }
        for (let i = 0; i < e.length; i += KEEP) {
            const d = B.get(e[i + 7]), x = e[i], y = e[i + 1], r = e[i + 2]; let under = false;
            for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) for (const j of bins.get(key(x + 40 * p, y + 40 * q)) ?? []) {
                const a = A.get(s[j + 7]), apart = Math.hypot(s[j] - x, s[j + 1] - y);
                if (a.gone === undefined && apart < 1.6 && Math.abs(s[j + 2] - r) < 0.9) { a.gone = f; a.dries = 0; if (d.come > f || d.shown === undefined) { d.come = f; d.shown = f - 9; } tidy.same++; }
                else if (apart < (s[j + 2] + r) * 0.85 && a.gone === undefined && d.come <= f) { if (r >= s[j + 2] || e[i + 3] > 0) { a.gone = f; a.dries = 5; tidy.go++; } else under = true; }
            }
            if (d.come > f || (under && f < n - 62)) continue;
            if (d.shown === undefined) { d.shown = f; d.grows = d.first > 0 ? 1 : r > 5 ? 56 : 4; if (d.first === 0) tidy.come++; }
            const u = Math.min(1, (f - d.shown + 1) / d.grows), g = r > 5 ? 0.5 + 0.5 * soft(u) : 0.6 + 0.4 * u; out.push(x, y, r * g, e[i + 3], e[i + 4], Math.max(e[i + 5], d.first === 0 && f - d.shown < 12 ? 0.7 - (f - d.shown) * 0.06 : 0), e[i + 6], e[i + 7]);
        }
        for (let i = 0; i < s.length; i += KEEP) { const a = A.get(s[i + 7]); if (a.gone === undefined && f >= a.go) { a.gone = f; tidy.go++; } const g = a.gone === undefined ? 1 : a.dries ? 1 - (f - a.gone) / a.dries : 0; if (g > 0) out.push(s[i], s[i + 1], s[i + 2] * Math.sqrt(g), s[i + 3], s[i + 4], s[i + 5], s[i + 6], -s[i + 7]); }
        shots[own + f] = Float32Array.from(out);
    }
    return tidy;
}

/**
 * What one sees through the pane, into `out` (ImageData as large as the pane). `soft` is what is behind out of focus, `dull` the same through fine
 * mist, both as large; `sharp` a small picture of it, `at` [x, y, wide, high] the pane's pixels it covers. `view` [across, down] is how much of that
 * a drop shows, `lamp` the colour of the light on this side that glints in it.
 */
export function seeThrough(out, { sharp, soft: far, dull, drops, clear, pane, at = [0, 0, pane.wide, pane.high], view = [900, 620], lamp = [255, 214, 150] }) {
    const W = pane.wide, H = pane.high, o = out.data, s = far.data, m = dull.data, { GW, GH } = pane, sw = sharp.width, sh = sharp.height, p = sharp.data;
    for (let y = 0, k = 0; y < H; y++) {
        const b = Math.max(0, y / CELL - 0.5), j = Math.min(GH - 1, Math.floor(b)), j1 = Math.min(GH - 1, j + 1), v = b - j;
        for (let i = 0, i1 = 0; i < GW; i++) {
            i1 = Math.min(GW - 1, i + 1); const c0 = clear[j * GW + i] * (1 - v) + clear[j1 * GW + i] * v, c1 = clear[j * GW + i1] * (1 - v) + clear[j1 * GW + i1] * v;
            const from = i === 0 ? 0 : i * CELL + CELL / 2, to = i === GW - 1 ? W : Math.min(W, (i + 1) * CELL + CELL / 2); k = (y * W + from) * 4;
            for (let x = from; x < to; x++, k += 4) { let c = c0 + (c1 - c0) * clamp((x - i * CELL - CELL / 2) / CELL); c = c >= 210 ? 1 : c / 210; c *= c * (3 - 2 * c); o[k] = m[k] + (s[k] - m[k]) * c; o[k + 1] = m[k + 1] + (s[k + 1] - m[k + 1]) * c; o[k + 2] = m[k + 2] + (s[k + 2] - m[k + 2]) * c; o[k + 3] = 255; }
        }
    }
    const order = Array.from({ length: drops.length / KEEP }, (_, i) => i * KEEP).sort((a, b) => drops[a + 2] - drops[b + 2]);
    for (const i of order) {
        const X = drops[i], Y = drops[i + 1], R = drops[i + 2], push = drops[i + 5], tail = drops[i + 6], who = Math.abs(drops[i + 7]), side = drops[i + 4]; if (R < 0.6) continue;
        // Never round: each has its own outline, hangs a little, trembles when something met it, and is long when it runs.
        const own = 1 - tail, a1 = 6.28 * hash(who, 1, 5), a2 = 6.28 * hash(who, 2, 5), rough = Math.min(1, R / 6) * (0.6 + 0.4 * own), tremble = 0.16 * push * Math.sin(push * 26), rx = R * (1.02 - 0.1 * tail + tremble), up = R * (1 + 0.12 * own + 1.15 * tail - tremble), down = R * (0.98 - tremble), pad = 1.25;
        const y0 = Math.max(0, Math.floor(Y - up * pad)), y1 = Math.min(H - 1, Math.ceil(Y + down * pad)), x0 = Math.max(0, Math.floor(X - rx * pad - Math.abs(side) * up)), x1 = Math.min(W - 1, Math.ceil(X + rx * pad + Math.abs(side) * up)), cx = at[0] + at[2] * (0.5 + 0.55 * (X / W - 0.5)), cy = at[1] + at[3] * (0.5 + 0.3 * (Y / H - 0.5));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const dy = y - Y, ly = dy < 0 ? dy / up : dy / down, dx = x - X - side * Math.min(0, dy) * tail * 0.8, thin = dy < 0 ? 1 - 0.42 * tail * ly * ly : 1, lx = dx / rx / thin, l = Math.sqrt(lx * lx + ly * ly); if (l > 1.25) continue;
            const c = l ? lx / l : 0, e = l ? ly / l : 0, q = l / (1 + rough * (0.075 * ((2 * c * c - 1) * Math.cos(a1) + 2 * c * e * Math.sin(a1)) + 0.05 * ((4 * c * c * c - 3 * c) * Math.cos(a2) + (3 * e - 4 * e * e * e) * Math.sin(a2)))), cover = clamp((1 - q) * R * 0.9 + 0.5); if (cover <= 0) continue;
            const bend = 0.5 + 0.5 * q * q * q, u = clamp((cx - lx * bend * view[0] / 2 - at[0]) / at[2] * sw - 0.5, 0, sw - 1.01), w = clamp((cy - ly * bend * view[1] / 2 - at[1]) / at[3] * sh - 0.5, 0, sh - 1.01), i0 = Math.floor(u), j0 = Math.floor(w), fu = u - i0, fw = w - j0, g = (j0 * sw + i0) * 4, h = g + sw * 4;
            // Dark where it turns away at its edge, above more than below; a glint of the lamp behind us.
            const edge = q > 0.62 ? (q - 0.62) / 0.38 : 0, shade = 1.12 - edge * edge * (0.62 - 0.34 * ly), glint = R > 3.4 ? Math.max(0, 1 - ((lx + 0.34) ** 2 + (ly + 0.42) ** 2 * 1.7) * 26) * 0.85 : 0, k = (y * W + x) * 4;
            for (let n = 0; n < 3; n++) { const a = p[g + n] + (p[g + 4 + n] - p[g + n]) * fu, b = p[h + n] + (p[h + 4 + n] - p[h + n]) * fu; let v = (a + (b - a) * fw) * shade; v += (lamp[n] - v) * glint; o[k + n] += (v - o[k + n]) * cover; }
        }
    }
    return out;
}
