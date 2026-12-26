// wet.js — a place in the rain: what stands in it seen through wet air, and seen again in the wet ground.
//
//   const at = wetPlace(cam, [standing({ z: 12, outline, color: '#4a5058' }), ...], { sky, lamps, clear: 25 });
//   flats(p, at.seen, [0, 0, W, 700], { n: 9 });                               // the place (flat.js)
//   flats(p, at.shone, [0, 640, W, 900], { n: 9 });                            // the ground before us
//
// Why a light stands long in a wet road and a mirror does not do it: the wet lies in a thousand little slopes. Each place on the ground shows what
// is met by the ray it turns up, and a slope along our way turns that ray up or down by twice itself, while one across our way hardly moves it to a side.
// So a light is drawn out toward us and stays narrow, the more so the lower we look over it, and where water lies still it is a mirror.
// Colours are linear light [r, g, b], 1 for white paper (`light()` of flat.js), and a lamp has more.
import { within } from '/lib/paint/form.js';
import { light } from '/lib/paint/flat.js';
import { chance } from '/lib/draw/line.js';

const rgb = (c) => (typeof c === 'string' ? light(c) : c), blend = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], clamp = (v) => Math.min(1, Math.max(0, v));

/**
 * Something that stands: at `z` metres away, or a function of the page's x for a wall that runs away from us. What it looks like is `at` (x, y) => light
 * or null where it is not, or an `outline` in a `color`, `bright` times. `box` [x, y, w, h] of the page is all that is asked of `at`; it may go off the
 * page, above it above all, for the ground shows what we do not see. `air` 0 to 1 is how much of the wet air it is seen through.
 */
export function standing({ z, at = null, outline = null, color = null, bright = 1, box = null, air = 1, name = '' }) {
    if (outline) { const xs = outline.map((q) => q[0]), ys = outline.map((q) => q[1]); box ??= [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; if (!at) { const c = rgb(color).map((v) => v * bright); at = (x, y) => (within(outline, x, y) ? c : null); } }
    if (!at || !box) throw new TypeError('what stands has an outline and a colour, or `at` and the `box` it is in');
    return { name, away: typeof z === 'function' ? z : () => z, at, box, air };
}

/**
 * What stands in a place, in its air. `sky` (x, y) is what is behind it all, and the colour the air has; `clear` at how many metres a thing is two thirds gone in
 * it. `lamps` [{ at: [across, up, away], color, bright, reach, shines, wide }] make the air about them shine, `bright` times paper and `reach` metres round them, and
 * stand long in the ground: `shines` is how bright the lamp itself is there and `wide` its radius in metres. What a lamp looks like is one of the `things`.
 * `own` (x, y, across, away) is the ground's colour in this light, and `rough` (across, away) how steep its little slopes are: 0.004 a puddle, 0.05 smooth asphalt with rain on it, 0.12
 * stones. `shine` is how much of what stands over it the ground gives back when we look steeply down on it; far off it gives nearly all.
 */
export function wetPlace(cam, things, { sky, lamps = [], clear = 30, own = () => light('#2a2f35'), rough = () => 0.06, shine = 0.3, fine = 3, slopes = 22 } = {}) {
    const { horizon: hy, center: cx, height: H, focal: f } = cam, base = typeof sky === 'function' ? sky : () => rgb(sky);
    const glows = lamps.map((l) => { const [x, y] = cam.at(l.at); return { x, y, z: l.at[2], r: (l.reach ?? 1.2) * cam.size(l.at[2]), c: rgb(l.color).map((v) => v * (l.bright ?? 1)) }; });
    const streaks = lamps.map((l) => ({ x: cam.at(l.at)[0], up: l.at[1], z: l.at[2], r: l.wide ?? 0.15, c: rgb(l.color).map((v) => v * (l.shines ?? 14)) }));
    /** Light added by the air about the lamps nearer than `z`. */
    const glow = (x, y, z, c) => { let out = c; for (const g of glows) { if (g.z > z) continue; const d = Math.hypot(x - g.x, y - g.y) / g.r; if (d > 6) continue; const k = 0.5 * Math.exp(-d * 1.6) + 0.35 * Math.exp(-d * d * 4); out = [out[0] + g.c[0] * k, out[1] + g.c[1] * k, out[2] + g.c[2] * k]; } return out; };
    const near = things.map((t) => {
        // (Looked at once, on a grid: the ground asks for each place many times.)
        const [x, y, w, h] = t.box, nx = Math.ceil(w / fine) + 1, ny = Math.ceil(h / fine) + 1;
        return { ...t, x, y, nx, ny, grid: new Array(nx * ny) };
    }), columns = new Map();
    /** What stands at x across the page, the nearest first: a wall may be before a thing at one end and behind it at the other. */
    const inColumn = (x) => { const k = Math.round(x / 2); let c = columns.get(k); if (!c) { c = near.filter((t) => 2 * k >= t.box[0] - 2 && 2 * k <= t.box[0] + t.box[2] + 2).sort((a, b) => a.away(2 * k) - b.away(2 * k)); columns.set(k, c); } return c; };
    const through = (t, x, y, c) => { const z = t.away(x); return glow(x, y, z, blend(c, base(x, y), (1 - Math.exp(-Math.max(0, z - 2) / clear)) * t.air)); };
    const look = (t, x, y) => {
        const i = Math.round((x - t.x) / fine), j = Math.round((y - t.y) / fine);
        if (i < 0 || j < 0 || i >= t.nx || j >= t.ny) return null;
        const k = j * t.nx + i; let c = t.grid[k];
        if (c === undefined) { const u = t.x + i * fine, v = t.y + j * fine, raw = t.at(u, v); c = t.grid[k] = raw ? through(t, u, v, raw) : null; }
        return c;
    };
    const seen = (x, y) => {
        for (const t of inColumn(x)) { if (x < t.box[0] || y < t.box[1] || x > t.box[0] + t.box[2] || y > t.box[1] + t.box[3]) continue; const c = t.at(x, y); if (c) return through(t, x, y, c); }
        return glow(x, y, Infinity, base(x, y));
    };
    // Slopes as rain leaves them: most small, a few steep. Evenly through what is likely, so that a few are enough.
    const set = Array.from({ length: slopes }, (_, i) => { const u = (i + 0.5) / slopes * 2 - 1; return Math.sign(u) * Math.abs(Math.log((1 + Math.abs(u)) / (1 - Math.abs(u)))) * 0.62; });
    /** What the ground shows at a place of the page, by slopes `s` steep: the mean of what its rays meet. */
    const mirrored = (x, y, s = null) => {
        if (y <= hy + 0.5) return null;
        const z = H * f / (y - hy), X = (x - cx) / f * z, rise = s ?? rough(X, z), up = Math.atan2(H, z), sum = [0, 0, 0], n = rise < 0.006 ? 5 : slopes, jog = chance(Math.round(x), Math.round(y), 5) - 0.5;
        const row = inColumn(x).filter((t) => t.away(x) > z + 0.02);
        for (let i = 0; i < n; i++) {
            const q = n === slopes ? set[i] : (i - 2) * 0.7, e = Math.abs(up + 2 * rise * q), t = Math.tan(Math.min(1.45, e)), side = x + (chance(i, Math.round(y), 7) - 0.5 + jog * 0.3) * rise * 2 * H * f / z * 0.25;
            let c = null;
            for (const k of row) { const w = k.away(x); c = look(k, side, hy + (H - (w - z) * t) * f / w); if (c) break; }
            c ??= base(side, hy - t * f);
            sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2];
        }
        const all = sum.map((v) => v / n);
        // A lamp is small and very bright: rays sent here and there miss it, so it is asked for by itself, how likely a slope is that shows it.
        if (rise >= 0.006) for (const l of streaks) {
            const far = l.z - z, high = l.up / far, q = (Math.atan(high) - up) / (2 * rise), wide = (l.r / l.z + rise * 0.05 * Math.min(1, far / l.z)) * f, off = (x - l.x + (chance(Math.round(y / 3), l.x, 9) - 0.5) * wide * 1.1) / wide;
            if (far < 0.3 || Math.abs(off) > 3 || Math.abs(q) > 4) continue;
            if (row.some((k) => { const w = k.away(x); return w < l.z - 0.4 && look(k, x, hy + (H - (w - z) * high) * f / w); })) continue;
            const v = Math.exp(-q * q / 2 - off * off) / (2.5 * 2 * rise) * 2 * l.r / far;
            for (let i = 0; i < 3; i++) all[i] += l.c[i] * v * Math.exp(-l.z / clear / 2);
        }
        return all;
    };
    return {
        cam, seen, mirrored,
        /** The name of what is seen at x, y, or null where it is the sky or the ground. */
        stands(x, y) { for (const t of inColumn(x)) if (x >= t.box[0] && y >= t.box[1] && x <= t.box[0] + t.box[2] && y <= t.box[1] + t.box[3] && t.at(x, y)) return t.name; return null; },
        /** The place on the ground that is seen at x, y: [across, away], or null above the horizon. */
        ground: (x, y) => { if (y <= hy + 0.5) return null; const z = H * f / (y - hy); return [(x - cx) / f * z, z]; },
        /** The wet ground as it is seen: its own colour, and over it what stands in the place, the more of it the lower we look. */
        shone(x, y) {
            if (y <= hy + 0.5) return null;
            const z = H * f / (y - hy), X = (x - cx) / f * z, low = 1 - H / Math.hypot(H, z), much = shine + (1 - shine) * low ** 4, c = mirrored(x, y), o = own(x, y, X, z);
            const k = clamp((1 - Math.exp(-Math.max(0, z - 2) / clear))), wet = [0, 1, 2].map((i) => o[i] * (1 - much) + c[i] * much);
            // (What the ground shows has come through the air already; its own colour has yet to.)
            return blend(wet, base(x, hy), k * (1 - much));
        },
    };
}
