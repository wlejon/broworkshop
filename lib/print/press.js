// press.js — blocks inked and printed one over another on damp paper, and the blocks themselves to be looked at.
//
//   const sheet = print([
//       { block: yellow, ink: { gamboge: 1, ochre: 0.3 } },
//       { block: blue, ink: { cobalt: 0.8 }, off: [0.5, -0.3], turn: 0.001, much: (x, y) => 1 - y / 320 },
//   ], { warmth: 0.6 });
//   ctx.putImageData(sheet.image, 0, 0);
//   seen(blue, { ink: { cobalt: 0.8 } })                    // the block as it lies on the bench: the other way round, cut, and inked
//
// A roller lays a film on what stands, more on the hard lines of the grain than between them, and sags over wide cleared places, where it finds
// the ridges the gouge left. Pressed, a film is squeezed out to a dark rim. Each ink takes its own part of the light and throws some back,
// band by band (paint/pigments.js), over whatever lies under it: four inks are up to sixteen colours. A block that is not laid quite true is
// `off` by mm, `turn`ed by radians and `grown` by a share (damp paper stretches); nothing else about it is out.
import { lightOf, eyeTable, paperBands } from '/lib/paint/pigments.js';
import { away } from '/lib/print/block.js';
import { noise2 } from '/lib/print/wood.js';

const BANDS = 12, LEVELS = 15, FULL = 1.4, clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, srgb = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
let eye = null;

/** An ink of pigments { name: how much } as [takes, throws] on each band; `thin` 1 as it comes from the tin, more with more medium in it. */
export function inkOf(recipe, thin = 1) {
    const out = new Float32Array(BANDS * 2); for (const [name, much] of Object.entries(recipe)) { const l = lightOf(name); for (let i = 0; i < out.length; i++) out[i] += l[i] * much / thin; } return out;
}
/** What a paper of light `under` (bands) sends back through a film of ink `much` thick. */
export function over(under, ink, much) {
    const out = new Float32Array(BANDS); for (let j = 0; j < BANDS; j++) { const K = ink[j * 2] * much, S = Math.max(1e-5, ink[j * 2 + 1] * much), a = 1 + K / S, b = Math.sqrt(a * a - 1), x = b * S, c = x < 1e-4 ? 1 / Math.max(1e-9, S) : b / Math.tanh(x); out[j] = (1 - under[j] * (a - c)) / (a - under[j] + c); } return out;
}
/** Bands to linear light [r, g, b]. */
export const colorOf = (bands) => { eye ??= eyeTable(); const c = [0, 0, 0]; for (let j = 0; j < BANDS; j++) for (let k = 0; k < 3; k++) c[k] += bands[j] * eye[j * 4 + k]; return c; };

/**
 * The film on a block, 0 to about 1.3 at each place. `grain` how much of it the soft wood misses, `sag` how far a roller reaches into what
 * is cleared, `much(x, y)` a film wiped or blended by hand, `dry` how much the paper's own roughness breaks it.
 */
export function inked(b, { grain = 0.35, sag = 1, much = null, squeeze = 0.22, dry = 0.12, seed = 1 } = {}) {
    const { W, H, per, edge, deep, wood } = b, n = W * H, film = new Float32Array(n), up = new Uint8Array(n), down = new Uint8Array(n); for (let i = 0; i < n; i++) { up[i] = edge[i] < 0 ? 1 : 0; down[i] = 1 - up[i]; }
    const out = away(up, W, H), within = away(down, W, H), a = noise2(seed), c = noise2(seed + 5), tooth = noise2(seed + 9);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const k = j * W + i, x = i / per, y = j / per, stands = clamp(0.5 - edge[k] * per); let f = 0;
        if (stands > 0) { const d = within[k] / per; f = stands * (1 + squeeze * (Math.exp(-((d / 0.13) ** 2)) - 0.7 * Math.exp(-(((d - 0.42) / 0.2) ** 2)))); }
        else if (sag) { const d = out[k] / per, reach = sag * Math.min(0.42, 0.0085 * d * d), z = deep[k] + 0.12 * wood.soft[k]; if (reach > z - 0.05) f = 0.75 * smooth(z - 0.05, z + 0.07, reach); }
        if (f <= 0) continue;
        const soft = wood.soft[k], rough = tooth(x * 6.5, y * 6.5) * 0.6 + c(x * 14, y * 14) * 0.4; f *= (1 - grain * soft * (1 + 0.5 * a(x / 24, y / 24))) * (1 + 0.07 * a(x / 9 + 30, y / 9)); if (much) f *= Math.max(0, much(x, y));
        film[k] = f * (1 - dry * 3.2 * smooth(0.3, 0.9, rough) * (0.4 + 0.6 * soft));
    }
    return film;
}

/** The passes [{ block, ink, off, turn, grown, thin, much, grain, sag, squeeze, dry }], first to last, on one sheet with `margin` mm of paper round them: { image, W, H, films }. */
export function print(passes, { margin = 0, warmth = 0.6, press = 1, take = 0.92, seed = 1 } = {}) {
    if (!passes.length || passes.length > 4) throw new RangeError(`print: one to four blocks, not ${passes.length}`); const { W: BW, H: BH, per } = passes[0].block, M = Math.round(margin * per), W = BW + 2 * M, H = BH + 2 * M, n = W * H, m = passes.length; for (const p of passes) if (p.block.W !== BW || p.block.H !== BH) throw new Error('print: the blocks are not of one size');
    const films = passes.map((p, i) => {
        const f = p.film ?? inked(p.block, { ...p, seed: seed * 10 + i }), [ox, oy] = p.off ?? [0, 0], t = p.turn ?? 0, g = 1 / (1 + (p.grown ?? 0)); if (!M && !ox && !oy && !t && g === 1) return f;
        const out = new Float32Array(n), c = Math.cos(t) * g, s = Math.sin(t) * g; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x - W / 2 - ox * per, v = y - H / 2 - oy * per, a = BW / 2 + c * u + s * v, b = BH / 2 - s * u + c * v, i = Math.floor(a), j = Math.floor(b); if (i < 0 || j < 0 || i >= BW - 1 || j >= BH - 1) continue; const p0 = a - i, q = b - j, k = j * BW + i; out[y * W + x] = (f[k] * (1 - p0) + f[k + 1] * p0) * (1 - q) + (f[k + BW] * (1 - p0) + f[k + BW + 1] * p0) * q; } return out;
    });
    // Every way the films can lie on each other, worked out once.
    const inks = passes.map((p) => inkOf(p.ink, p.thin)), size = LEVELS ** m, table = new Float32Array(size * 3), fill = (k, base, under, covered) => { if (k === m) { table.set(colorOf(under), base * 3); return; } for (let i = 0; i < LEVELS; i++) { const f = i / (LEVELS - 1) * FULL * (1 - (1 - take) * covered); fill(k + 1, base * LEVELS + i, i ? over(under, inks[k], f) : under, Math.max(covered, Math.min(1, i / (LEVELS - 1) * FULL))); } }; fill(0, 0, paperBands(warmth), 0);
    const strides = passes.map((_, k) => LEVELS ** (m - 1 - k)), corners = 1 << m, image = new ImageData(W, H), px = image.data, wave = noise2(seed + 70), fibre = noise2(seed + 71), fine = noise2(seed + 72), lo = new Int32Array(m), fr = new Float32Array(m);
    // The paper goes down into what was cut away, and shows it.
    const stood = (k) => { let s = 0; for (const f of films) s = Math.max(s, f[k]); return Math.min(1, s * 1.6); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const c = y * W + x; let r = 0, g = 0, b = 0, base = 0; for (let k = 0; k < m; k++) { const v = Math.min(FULL * 0.9999, films[k][c]) / FULL * (LEVELS - 1), i = Math.floor(v); lo[k] = i; fr[k] = v - i; base += i * strides[k]; }
        for (let q = 0; q < corners; q++) { let w = 1, at = base; for (let k = 0; k < m; k++) if (q >> k & 1) { w *= fr[k]; at += strides[k]; } else w *= 1 - fr[k]; if (w > 0) { r += w * table[at * 3]; g += w * table[at * 3 + 1]; b += w * table[at * 3 + 2]; } }
        const X = x / per, Y = y / per; let l = 1 + 0.012 * wave(X / 8, Y / 8) + 0.022 * fibre(X * 0.9 + 0.5 * wave(X / 4, Y / 4) * 3, Y * 5) + 0.014 * fine(X * 7, Y * 7); if (press && x > 2 && y > 2 && x < W - 3 && y < H - 3) l += press * 0.035 * (stood(c - 2 - 2 * W) - stood(c + 2 + 2 * W));
        px[c * 4] = srgb(clamp(r * l)); px[c * 4 + 1] = srgb(clamp(g * l)); px[c * 4 + 2] = srgb(clamp(b * l)); px[c * 4 + 3] = 255;
    }
    return { image, W, H, per, films };
}

/** The block on the bench, cut side up, so the other way round from its print; light falls from the upper left, low. `ink` what is left on it. */
export function seen(b, { ink = null, film = null, tone = [0.72, 0.5, 0.3], low = 1 } = {}) {
    const { W, H, deep, edge, per, wood } = b, n = W * H, image = new ImageData(W, H), px = image.data, f = ink ? film ?? inked(b, {}) : null, z = new Float32Array(n), inks = ink ? inkOf(ink) : null, bare = Float32Array.from({ length: BANDS }, (_, j) => { const t = j / (BANDS - 1); return t < 0.5 ? tone[2] + (tone[1] - tone[2]) * t * 2 : tone[1] + (tone[0] - tone[1]) * (t * 2 - 1); }), stained = ink ? Array.from({ length: 33 }, (_, i) => colorOf(i ? over(bare, inks, i / 32 * FULL) : bare)) : [colorOf(bare)];
    for (let i = 0; i < n; i++) z[i] = -(edge[i] > 0 ? Math.max(deep[i], 0.05) : 0) - 0.035 * wood.soft[i];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const c = y * W + x, o = (y * W + W - 1 - x) * 4, x0 = Math.max(0, x - 1), x1 = Math.min(W - 1, x + 1), y0 = Math.max(0, y - 1), y1 = Math.min(H - 1, y + 1), gx = -(z[y * W + x1] - z[y * W + x0]) * per / 2, gy = (z[y1 * W + x] - z[y0 * W + x]) * per / 2;
        // (Mirrored, so what rises to the right here falls to it there.)
        const l = 1 / Math.sqrt(1 + gx * gx + gy * gy), lit = Math.max(0, (0.62 * gx + 0.5 * gy + 0.6 * low) * l); let shade = 0.3 + 1.05 * lit; const u = Math.max(0, x + Math.min(W - 1 - x, 5)), v = Math.max(0, y - 5), high = z[v * W + u] - z[c]; if (high > 0.25) shade *= 1 - 0.45 * Math.min(1, (high - 0.25) / 0.7);
        const t = f ? stained[Math.round(Math.min(FULL, f[c]) / FULL * 32)] : stained[0], g = f && f[c] > 0.1 ? 1 : 0.72 + 0.28 * wood.soft[c]; for (let k = 0; k < 3; k++) px[o + k] = srgb(clamp(t[k] * g * shade + (f && f[c] > 0.3 ? 0.05 * Math.max(0, lit - 0.55) : 0))); px[o + 3] = 255;
    }
    return image;
}
