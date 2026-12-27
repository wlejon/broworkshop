// form.js — things in the round, drawn with a pen as an engraver would, and drawn again as they move.
//
//   import { createForm, tube, blob } from '/lib/draw/form.js';
//   const form = createForm({ width: 480, height: 320 });
//   form.draw(ctx, [
//       tube({ path: (v) => [v * 200 - 100, 0, 0], radius: (v, a) => 40 * Math.sin(Math.PI * v) ** 0.5, up: [0, -1, 0],
//              lines: 60, tint: (u, v) => 1, tone: (u, v) => 0 }),
//       blob({ at: [120, -20, 10], size: [30, 26, 24] }),
//   ], { x: 240, y: 160, palette: [null, '#d9b48a', '#f4ead8'], ink: '#2b2320' });
//
// A thing is a surface: `at(u, v)` is a place, x to the right, y down, z toward us; u goes round it and v along it, both 0 to 1.
// Lines go round it, closer or thicker where it is dark, so they say which way it is bent. What stands before something else hides
// it, line by line, and an outline is drawn wherever a surface turns away, inside the shape too. `tone` is dark that belongs to
// the thing (a stripe, a spot), added to its shade, 0 to 1; `tint` is a number whose nearest whole one is its colour in `palette`: the colour is
// laid flat under the lines, as a second block is printed, and `null` lays none; the first is for where nothing is, and is `null`. `line` is how wide its outline is, or `line(v)`: 0 where it
// grows out of something and has none. `see` turns everything before it is drawn: `seenFrom(0.4, 0.2)` from a little to its right and above.

import { whole } from '/lib/kit/steps.js';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** `v` turned by `a` radians about the unit vector `k`. */
export function turned(v, k, a) {
    const c = Math.cos(a), s = Math.sin(a), d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c), x = cross(k, v);
    return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
}

/**
 * Frames along a path that do not twist by themselves: [{ p, along, up, side }], `n` + 1 of them. `up` is where up is at the first,
 * or at the one `from` (0 to 1) along; `twist(v)` radians turn it further.
 */
export function framesOf(path, { n = 40, up = [0, -1, 0], twist = null, from = 0 } = {}) {
    const p = Array.from({ length: n + 1 }, (_, i) => path(i / n)), along = p.map((_, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n, i + 1)]; return unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]); });
    const out = new Array(n + 1), first = Math.round(from * n), level = (u, t) => { const d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2]; return unit([u[0] - t[0] * d, u[1] - t[1] * d, u[2] - t[2] * d]); };
    const go = (step) => { let u = level(up, along[first]); for (let i = first; i >= 0 && i <= n; i += step) { u = level(u, along[i]); const own = twist ? turned(u, along[i], twist(i / n)) : u; out[i] = { p: p[i], along: along[i], up: own, side: cross(along[i], own) }; } };
    go(1); go(-1); return out;
}

/** The frame at any place between them. */
export function frameAt(frames, v) {
    const n = frames.length - 1, t = Math.min(n - 1e-9, Math.max(0, v * n)), i = Math.floor(t), k = t - i, a = frames[i], b = frames[i + 1], mix = (p, q) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
    return { p: mix(a.p, b.p), along: unit(mix(a.along, b.along)), up: unit(mix(a.up, b.up)), side: unit(mix(a.side, b.side)) };
}

/**
 * Something long and round about a path: a body, a leg, a tail. `radius(v, a)` how far out at `a`, radians round from `up`: 0 at its ends
 * closes them. `frames` instead of `path` when they are already known.
 */
export function tube({ path, frames = null, radius, up, twist = null, from = 0, nu = 32, nv = 40, ...rest }) {
    const f = frames ?? framesOf(path, { n: nv, up, twist, from });
    let last = -1, q = null;       // asked for ring by ring
    return { nu, nv, ...rest, at(u, v) { if (v !== last) { last = v; q = frameAt(f, v); } const a = u * 2 * Math.PI, r = radius(v, a), c = Math.cos(a) * r, s = Math.sin(a) * r; return [q.p[0] + q.up[0] * c + q.side[0] * s, q.p[1] + q.up[1] * c + q.side[1] * s, q.p[2] + q.up[2] * c + q.side[2] * s]; } };
}

/** An egg: `size` [along, up, side], and `shape(v)` how wide it is along itself where it is not one. */
export function blob({ at, size, along = [1, 0, 0], up = [0, -1, 0], shape = null, nu = 24, nv = 16, ...rest }) {
    const t = unit(along), side = unit(cross(t, up)), top = cross(side, t);
    return { nu, nv, ...rest, at(u, v) { const a = u * 2 * Math.PI, b = v * Math.PI, w = Math.sin(b) * (shape ? shape(v) : 1), l = -Math.cos(b) * size[0], c = Math.cos(a) * w * size[1], s = Math.sin(a) * w * size[2]; return [0, 1, 2].map((i) => at[i] + t[i] * l + top[i] * c + side[i] * s); } };
}

/** For `see`: from `round` radians to the right of straight before it, and `above` radians up; near things are no larger. */
export function seenFrom(round, above = 0) { const c = Math.cos(round), s = Math.sin(round), C = Math.cos(above), S = Math.sin(above); return ([x, y, z]) => { const X = x * c - z * s, Z = x * s + z * c; return [X, y * C + Z * S, Z * C - y * S]; }; }

/** A CSS colour as a picture's four bytes. */
function colourOf(name) { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = name; x.fillRect(0, 0, 1, 1); return new Uint32Array(x.getImageData(0, 0, 1, 1).data.buffer)[0]; }

/** `width`, `height`: the picture, in the canvas's own lengths; `fine` how many places a length is looked at in for what hides what. */
export function createForm({ width, height, fine = 1.5 }) {
    const W = Math.ceil(width * fine), H = Math.ceil(height * fine), deep = new Float32Array(W * H), tints = new Uint8Array(W * H), flat = document.createElement('canvas'); flat.width = W; flat.height = H;
    const under = flat.getContext('2d'), picture = under.createImageData(W, H), dots = new Uint32Array(picture.data.buffer), known = new Map();

    /** A surface as points with their normals: [x, y, z, nx, ny, nz, tint] each. */
    function mesh(s, x, y, see) {
        const { nu, nv } = s, row = nu + 1, m = new Float32Array(row * (nv + 1) * 7); let sum = 0;
        for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const k = (j * row + i) * 7; if (i === nu) { const f = j * row * 7; m[k] = m[f]; m[k + 1] = m[f + 1]; m[k + 2] = m[f + 2]; } else { const q = s.at(i / nu, j / nv), p = see ? see(q) : q; m[k] = p[0] + x; m[k + 1] = p[1] + y; m[k + 2] = p[2]; } m[k + 6] = s.tint ? s.tint(i / nu, j / nv) : 1; }
        for (let j = 0; j <= nv; j++) {
            let cx = 0, cy = 0, cz = 0; for (let i = 0; i < nu; i++) { const k = (j * row + i) * 7; cx += m[k]; cy += m[k + 1]; cz += m[k + 2]; } cx /= nu; cy /= nu; cz /= nu;
            for (let i = 0; i <= nu; i++) {
                const k = (j * row + i) * 7, a = (j * row + (i + 1) % nu) * 7, b = (j * row + (i - 1 + nu) % nu) * 7;
                // At a closed end the ring next to it says where it looks.
                const jj = Math.min(nv - 1, Math.max(1, j)), e = ((jj === j ? j + 1 : jj + (j ? 1 : 0)) * row + i) * 7, d = ((jj === j ? j - 1 : jj - (j ? 0 : 1)) * row + i) * 7, tight = Math.hypot(m[a] - m[b], m[a + 1] - m[b + 1], m[a + 2] - m[b + 2]) < 1e-3;
                let ux = m[a] - m[b], uy = m[a + 1] - m[b + 1], uz = m[a + 2] - m[b + 2]; const vx = m[e] - m[d], vy = m[e + 1] - m[d + 1], vz = m[e + 2] - m[d + 2];
                if (tight) { const q = (jj * row + (i + 1) % nu) * 7, r = (jj * row + (i - 1 + nu) % nu) * 7; ux = m[q] - m[r]; uy = m[q + 1] - m[r + 1]; uz = m[q + 2] - m[r + 2]; }
                const X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx, l = Math.hypot(X, Y, Z) || 1; m[k + 3] = X / l; m[k + 4] = Y / l; m[k + 5] = Z / l;
                sum += m[k + 3] * (m[k] - cx) + m[k + 4] * (m[k + 1] - cy) + m[k + 5] * (m[k + 2] - cz);
            }
        }
        if (sum < 0) for (let k = 0; k < m.length; k += 7) { m[k + 3] *= -1; m[k + 4] *= -1; m[k + 5] *= -1; }
        return { s, m, nu, nv, row };
    }

    /** A triangle of it into the depths. */
    function fill(m, a, b, c) {
        const ax = m[a] * fine, ay = m[a + 1] * fine, bx = m[b] * fine, by = m[b + 1] * fine, cx = m[c] * fine, cy = m[c + 1] * fine, area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (Math.abs(area) < 1e-6) return;
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - 0.5)), k = 1 / area;
        const u1 = (cy - ay) * k, u2 = -(cx - ax) * k, v1 = -(by - ay) * k, v2 = (bx - ax) * k, za = m[a + 2], zb = m[b + 2] - za, zc = m[c + 2] - za, ta = m[a + 6], tb = m[b + 6] - ta, tc = m[c + 6] - ta;
        for (let y = y0; y <= y1; y++) for (let x = x0, o = y * W + x0; x <= x1; x++, o++) {
            const dx = x + 0.5 - ax, dy = y + 0.5 - ay, u = dx * u1 + dy * u2, v = dx * v1 + dy * v2; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
            const z = za + u * zb + v * zc; if (z > deep[o]) { deep[o] = z; tints[o] = Math.round(ta + u * tb + v * tc); }
        }
    }

    /** Whether a place on a surface is before all else; `near` how far it may lie behind and still be itself. */
    function seen(x, y, z, near) {
        const px = Math.floor(x * fine), py = Math.floor(y * fine); if (px < 1 || py < 1 || px >= W - 1 || py >= H - 1) return px >= 0 && py >= 0 && px < W && py < H;
        const o = py * W + px, low = Math.min(deep[o], deep[o - 1], deep[o + 1], deep[o - W], deep[o + W]); return z + near > low;
    }

    /** A line of points [x, y, width] as an outline that swells, into the path that is open. */
    function swell(ctx, line) {
        const n = line.length; if (n < 2) return; const back = [];
        for (let i = 0; i < n; i++) {
            const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = line[i][2] / 2, nx = -(b[1] - a[1]) / l * w, ny = (b[0] - a[0]) / l * w, x = line[i][0], y = line[i][1];
            if (i) ctx.lineTo(x + nx, y + ny); else ctx.moveTo(x + nx, y + ny); back.push(x - nx, y - ny);
        }
        for (let i = back.length - 2; i >= 0; i -= 2) ctx.lineTo(back[i], back[i + 1]);
        ctx.closePath();
    }

    /** The lines round a surface, thick where it is dark. */
    function* hatch(ctx, { s, m, nu, nv, row }, { light, thin, most, dark }) {
        const lines = s.lines ?? 30, steps = nu * 2, own = s.tone; if (!lines) return;
        const read = (i, t, out) => { const a = Math.floor(i / 2) % nu, h = i % 2, j = Math.min(nv - 1, Math.floor(t)), f = t - j, k = (j * row + a) * 7, r = row * 7; for (let q = 0; q < 6; q++) { const lo = m[k + q] + (h ? (m[k + 7 + q] - m[k + q]) * 0.5 : 0), hi = m[k + r + q] + (h ? (m[k + r + 7 + q] - m[k + r + q]) * 0.5 : 0); out[q] = lo + (hi - lo) * f; } };
        const p = new Float64Array(6), a = new Float64Array(6), b = new Float64Array(6);
        for (let k = 0; k < lines; k++) {
            const v = (k + 0.5) / lines, t = v * nv, d = nv / lines / 2; let run = []; const runs = []; let first = false;
            for (let i = 0; i <= steps; i++) {
                read(i, t, p); let w = 0;
                if (p[5] > 0.03 && seen(p[0], p[1], p[2], 0.7 + 0.7 / Math.max(0.15, p[5]))) {
                    read(i, Math.max(0, t - d), a); read(i, Math.min(nv, t + d), b); const lit = p[3] * light[0] + p[4] * light[1] + p[5] * light[2], shade = (lit > 0 ? (1 - lit) ** 1.5 : 1) * dark, u = (i % steps) / steps;
                    const room = Math.hypot(b[0] - a[0], b[1] - a[1]), tone = Math.min(most, Math.max(0, shade - 0.05 + (own ? own(u, v) : 0))); w = room * tone;
                    if (w < thin) w = w < thin * 0.45 ? 0 : thin;
                }
                if (w) { if (!i) first = true; run.push([p[0], p[1], w]); } else if (run.length) { runs.push(run); run = []; }
            }
            // A line that goes on through where the round begins is one line.
            if (run.length) { if (first && runs.length) runs[0] = [...run, ...runs[0].slice(1)]; else runs.push(run); }
            if (k % 4 === 3) yield;
            for (const r of runs) { if (r.length < 2) continue; if (r.length < steps) { r[0][2] *= 0.25; r[r.length - 1][2] *= 0.25; } swell(ctx, r); }
        }
    }

    /** Where a surface turns away from us, as lines. */
    function outline(ctx, { s, m, nu, nv, row }, { light, line }) {
        const wide = typeof s.line === 'function' ? s.line : () => s.line ?? line, along = (o) => Math.floor(o / 7 / row) / nv, ends = new Map(), segments = [], edge = (p, q, key) => { const a = m[p + 5], b = m[q + 5]; if ((a >= 0) === (b >= 0)) return null; const t = a / (a - b), f = (o) => m[p + o] + (m[q + o] - m[p + o]) * t; return { key, x: f(0), y: f(1), z: f(2), nx: f(3), ny: f(4), v: along(p) + (along(q) - along(p)) * t }; };
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
            const o = j * row + i, a = o * 7, b = a + 7, c = a + row * 7, d = c + 7, near = m[a + 5] >= 0; if (near === (m[b + 5] >= 0) && near === (m[c + 5] >= 0) && near === (m[d + 5] >= 0)) continue;
            const cuts = [edge(a, b, o * 2), edge(c, d, (o + row) * 2), edge(a, c, o * 2 + 1), edge(b, d, (j * row + (i + 1) % nu) * 2 + 1)].filter(Boolean);
            for (let k = 0; k + 1 < cuts.length; k += 2) { const id = segments.push([cuts[k], cuts[k + 1]]) - 1; for (const q of [cuts[k], cuts[k + 1]]) { if (!ends.has(q.key)) ends.set(q.key, []); ends.get(q.key).push(id); } }
        }
        const used = new Uint8Array(segments.length), follow = (from, id) => { const out = []; let key = from; for (;;) { used[id] = 1; const [p, q] = segments[id], next = p.key === key ? q : p; out.push(next); key = next.key; const more = ends.get(key).find((k) => !used[k]); if (more === undefined) return out; id = more; } };
        for (let id = 0; id < segments.length; id++) {
            if (used[id]) continue;
            const [p, q] = segments[id], on = [p, ...follow(p.key, id)], other = ends.get(p.key).find((k) => !used[k]), whole = other === undefined ? on : [...follow(p.key, other).reverse(), ...on]; let run = []; void q;
            const put = () => { if (run.length > 2) { const n = run.length, soft = Math.min(6, n / 3); run.forEach((r, i) => { r[2] *= Math.min(1, 0.3 + 0.7 * Math.min(i, n - 1 - i) / soft); }); swell(ctx, run); } run = []; };
            for (const c of whole) { const w = wide(c.v); if (w > 0.05 && seen(c.x, c.y, c.z, 5)) run.push([c.x, c.y, w * (1 - 0.55 * (c.nx * light[0] + c.ny * light[1]))]); else put(); }
            put();
        }
    }

    return {
        width, height,
        /**
         * Draws the things about (x, y). `light` comes from there; `line` is the outline's width, `thin` the least a line has, `most` the
         * greatest share of the paper lines cover, `dark` how much of it the shade does. `shift` puts the colour a little beside the lines.
         */
        draw(ctx, things, options) { whole(this.steps(ctx, things, { ...options, seen: false })); },
        /** The same as a generator, for lib/kit/steps.js: the colours first, then line after line, each seen as soon as it is there. */
        *steps(ctx, things, { x = width / 2, y = height / 2, light = [-0.5, -0.62, 0.6], palette = [null, null], ink = '#2b2320', line = 1.7, thin = 0.35, most = 0.82, dark = 0.6, shift = [0, 0], see = null, seen: watched = true } = {}) {
            const to = unit(light); deep.fill(-Infinity); tints.fill(0); const all = []; for (const s of things) { all.push(mesh(s, x, y, see)); yield; }
            for (const { m, nu, nv, row } of all) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
                if (!i) yield;
                const a = (j * row + i) * 7, b = a + 7, c = a + row * 7, d = c + 7; if (m[a + 5] < -0.1 && m[b + 5] < -0.1 && m[c + 5] < -0.1 && m[d + 5] < -0.1) continue;       // its far side
                fill(m, a, b, d); fill(m, a, d, c);
            }
            if (palette.some(Boolean)) {
                const table = new Uint32Array(256); palette.forEach((c, i) => { if (c && !known.has(c)) known.set(c, colourOf(c)); table[i] = c ? known.get(c) : 0; });
                const n = tints.length; for (let o = 0; o < n; o++) dots[o] = table[tints[o]];
                under.putImageData(picture, 0, 0); ctx.drawImage(flat, shift[0], shift[1], W / fine, H / fine);
            }
            const lay = () => { ctx.fillStyle = ink; ctx.fill('nonzero'); ctx.beginPath(); };
            ctx.beginPath(); for (const one of all) for (const _ of hatch(ctx, one, { light: to, thin, most, dark })) { if (watched) lay(); yield; } lay();
            for (const one of all) if (one.s.outline !== false) { outline(ctx, one, { light: to, line }); if (watched) lay(); yield; } lay();
        },
        /** How near to us the last picture is at a place: -Infinity where nothing is. To know what a pointer is on. */
        near: (x, y) => deep[Math.floor(y * fine) * W + Math.floor(x * fine)] ?? -Infinity,
    };
}
