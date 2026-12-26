// plan.js — what a painter works out before painting: where the big shapes are, how light each is,
// and the lines things are built on. It is drawn in light pencil under the painting, laid over it to
// look at, and what look.js measures the painting against.
//
//   const plan = createPlan({ width: 1200, height: 900 });
//   plan.shape('sky', box(0, 0, 1200, 420), { color: '#c9d6e0', order: 0 });
//   plan.shape('hill', [[0, 430], [500, 360], [1200, 440], [1200, 600], [0, 600]], { color: '#8a9a78', edges: 'soft', order: 1 });
//   const eye = plan.horizon(420), road = plan.vanishing([700, 420]);
//   plan.guide(road.to([300, 900])); plan.guide(plan.thirds());
//   plan.sketch(painting);                          // in pencil, on the layer 'sketch'
//   canvasContext.drawImage(...); plan.overlay(ctx);  // its lines and names over a picture
//   const wanted = plan.picture();                   // flat shapes in their colours, ImageData
import { valueOf, colorOf, labOf } from '/lib/paint/palette.js';
import { within, sizeOf } from '/lib/paint/form.js';

/** An outline from corners. */
export const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

/** An ellipse seen as a circle lying down is: a jug's mouth, a plate; `turn` in radians. */
export function ellipse(x, y, rx, ry, { turn = 0, from = 0, to = Math.PI * 2, points = 40 } = {}) {
    const c = Math.cos(turn), s = Math.sin(turn), whole = Math.abs(to - from) >= Math.PI * 2 - 1e-6;
    return Array.from({ length: points }, (_, i) => { const a = from + (to - from) * i / (whole ? points : points - 1), u = rx * Math.cos(a), v = ry * Math.sin(a); return [x + u * c - v * s, y + u * s + v * c]; });
}

/** The outline of something turned on a wheel: half widths [y, half width] down its axis at `x`. `flat` how round its foot looks. */
export function turned(x, profile, { flat = 0.22, steps = 5 } = {}) {
    const side = [];
    for (let i = 0; i + 1 < profile.length; i++) {
        const at = (k) => profile[Math.min(profile.length - 1, Math.max(0, k))], [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        for (let k = 0; k < steps; k++) { const t = k / steps; side.push([0, 1].map((e) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t * t * t))); }
    }
    const [ty, tw] = profile[0], [by, bw] = profile[profile.length - 1];
    const right = side.slice(1).map(([y, w]) => [x + w, y]), left = side.slice(1).reverse().map(([y, w]) => [x - w, y]);
    const foot = ellipse(x, by, bw, bw * flat, { from: 0, to: Math.PI, points: 12 }), mouth = ellipse(x, ty, tw, tw * flat, { from: Math.PI, to: Math.PI * 2, points: 14 });
    return [...right, ...foot, ...left, ...mouth];
}

/** Where a line leaves a frame [w, h], from a point toward another. */
function toEdge([ax, ay], [bx, by], w, h) {
    const dx = bx - ax, dy = by - ay, ts = [dx > 0 ? (w - ax) / dx : dx < 0 ? -ax / dx : Infinity, dy > 0 ? (h - ay) / dy : dy < 0 ? -ay / dy : Infinity], t = Math.min(...ts);
    return [ax + dx * t, ay + dy * t];
}

/** Boxes, circles on the ground and even spacing, from an eye and a horizon: one place in space is one place on the page. */
export function camera({ horizon, center, height = 1.6, focal = 900 }) {
    /** A point on the ground or above it: [across, up, away] in metres, on the page. Nearer than 0.1 it is at 0.1. */
    const at = ([x, y, z]) => { const d = Math.max(z, 0.1); return [center + x / d * focal, horizon + (height - y) / d * focal]; };
    return {
        at, horizon, center, height, focal,
        /** How long a metre is, so far away (px). */
        size: (z) => focal / Math.max(z, 0.1),
        /** A box's faces that are seen: { front, side, top }, outlines; `side` and `top` null when they are hidden. */
        box([x, y, z], [w, h, d]) {
            const p = (i, j, k) => at([x + i * w, y + j * h, z + k * d]);
            const left = x > 0, right = x + w < 0, i = left ? 0 : 1;
            return { front: [p(0, 1, 0), p(1, 1, 0), p(1, 0, 0), p(0, 0, 0)], side: left || right ? [p(i, 1, 0), p(i, 1, 1), p(i, 0, 1), p(i, 0, 0)] : null, top: y + h < height ? [p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0)] : null };
        },
        /** A circle lying at a height, as an outline. */
        circle: ([x, y, z], r, points = 32) => Array.from({ length: points }, (_, i) => { const a = i / points * Math.PI * 2; return at([x + r * Math.cos(a), y, z + r * Math.sin(a)]); }),
    };
}

export function createPlan({ width, height }) {
    const shapes = new Map(), lines = [], marks = [];
    let picture = null;
    const inOrder = () => [...shapes.values()].sort((a, b) => a.order - b.order);
    const surface = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const trace = (ctx, outline, closed = true) => { ctx.beginPath(); outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); if (closed) ctx.closePath(); };

    const plan = {
        width, height,
        /**
         * A shape by name: its outline, a `color` ('#rrggbb') or a `value` (0 black to 1 white), `edges`
         * 'hard', 'soft' or 'lost', and `order` from the back forward.
         */
        shape(name, outline, { color = null, value = null, edges = 'hard', order = shapes.size } = {}) {
            if (!['hard', 'soft', 'lost'].includes(edges)) throw new TypeError(`edges are hard, soft or lost, not '${edges}'`);
            const v = value ?? (color ? valueOf(color) : 0.6);
            shapes.set(name, { name, outline, value: v, color: color ?? colorOf([v, 0, 0]), edges, order });
            picture = null;
            return outline;
        },
        get shapes() { return inOrder(); },
        get: (name) => { const s = shapes.get(name); if (!s) throw new Error(`the plan has no '${name}'; it has ${[...shapes.keys()].join(', ')}`); return s; },
        /** What shape is seen at a place: the foremost there, or null. */
        at: (x, y) => inOrder().reverse().find((s) => within(s.outline, x, y)) ?? null,

        // ── construction ──
        /** Lines to build on: one line of points, or a list of them. They are in the sketch only if asked, and in the overlay. */
        guide(line, { name = '' } = {}) { for (const l of Array.isArray(line[0]?.[0]) ? line : [line]) lines.push({ line: l, name }); return line; },
        get guides() { return lines; },
        /** The height of the eye across the page. */
        horizon(y) { plan.guide([[0, y], [width, y]], { name: 'horizon' }); return y; },
        /** A point lines run to: `to(place)` the line from it to the edge through a place; `fan(n)` that many about it; `toward(place, t)` a point `t` of the way back to it. */
        vanishing([x, y]) {
            return {
                at: [x, y],
                to: (place) => [[x, y], toEdge([x, y], place, width, height)],
                toward: (place, t) => [place[0] + (x - place[0]) * t, place[1] + (y - place[1]) * t],
                fan: (n = 8, from = 0, to = Math.PI) => Array.from({ length: n }, (_, i) => { const a = from + (to - from) * (i + 0.5) / n; return [[x, y], toEdge([x, y], [x + Math.cos(a), y + Math.sin(a)], width, height)]; }),
                /** Places along a line from `near` toward it that look evenly spaced in space, `first` the way to the second (0 to 1): fence posts, windows. */
                paces: (near, first, n) => Array.from({ length: n }, (_, i) => { const t = 1 - 1 / (1 + i * first / (1 - first)); return [near[0] + (x - near[0]) * t, near[1] + (y - near[1]) * t]; }),
            };
        },
        /** The lines at the thirds of the page; `halves` and `diagonals` for others. */
        thirds: () => [1, 2].flatMap((i) => [[[width * i / 3, 0], [width * i / 3, height]], [[0, height * i / 3], [width, height * i / 3]]]),
        halves: () => [[[width / 2, 0], [width / 2, height]], [[0, height / 2], [width, height / 2]]],
        diagonals: () => [[[0, 0], [width, height]], [[width, 0], [0, height]]],
        /** A thing's middle line and the boxes of its parts: [[y or share, half width], ...] down an axis. */
        axis: (x, from, to, widths = []) => [[[x, from], [x, to]], ...widths.map(([t, w]) => [[x - w, from + (to - from) * t], [x + w, from + (to - from) * t]])],
        /** A place to keep in mind, shown as a dot in the overlay. */
        mark(name, at) { marks.push({ name, at }); return at; },
        get marks() { return marks; },

        // ── what it is used for ──
        /** The plan as flat colour, ImageData. */
        picture() {
            if (picture) return picture;
            const c = surface(width, height), ctx = c.getContext('2d');
            ctx.fillStyle = '#ece7dc'; ctx.fillRect(0, 0, width, height);
            for (const s of inOrder()) { ctx.fillStyle = s.color; trace(ctx, s.outline); ctx.fill(); }
            return picture = ctx.getImageData(0, 0, width, height);
        },
        /** The plan as greys, `steps` of them if given: the big shapes by value. */
        values(steps = 0) {
            const src = plan.picture(), out = new Uint8ClampedArray(src.data.length), known = new Map();
            for (let i = 0; i < out.length; i += 4) {
                const key = src.data[i] << 16 | src.data[i + 1] << 8 | src.data[i + 2];
                let g = known.get(key);
                if (g === undefined) { let v = valueOf([src.data[i], src.data[i + 1], src.data[i + 2]]); if (steps) v = Math.round(v * (steps - 1)) / (steps - 1); known.set(key, g = Math.round(v * 255)); }
                out[i] = out[i + 1] = out[i + 2] = g; out[i + 3] = 255;
            }
            return new ImageData(out, width, height);
        },
        /**
         * Drawn lightly in pencil on a painting, on the layer 'sketch' (hide or drop it when it has done
         * its work): each outline in several strokes felt for twice, and with `guides` the construction.
         */
        sketch(painting, { medium = 'pencil', paint = { graphite: 0.8 }, size = 2.4, press = 0.95, guides = false, twice = true, layer = 'sketch', only = null } = {}) {
            const how = { medium, size, layer, press };
            painting.passage('sketch', () => {
                if (guides) for (const { line } of lines) painting.brush(line, paint, { ...how, press: press * 0.55, manner: 'drag lightly' });
                for (const s of inOrder()) {
                    if (only && !only.includes(s.name)) continue;
                    for (const run of strokesOf(s.outline, size * 90)) for (let k = 0; k < (twice ? 2 : 1); k++) painting.brush(run, paint, { ...how, press: press * (k ? 1 : 0.6), manner: k ? 'stroke' : 'feel for it' });
                }
            });
            return plan;
        },
        /** Its lines over a picture, on a 2D context whose px are the page's: outlines, guides, and names where there is room. */
        overlay(ctx, { color = '#e01060', guide = '#1070e0', names = true, thick = 1.5 } = {}) {
            ctx.save();
            ctx.lineWidth = thick; ctx.strokeStyle = guide;
            for (const { line } of lines) { trace(ctx, line, false); ctx.stroke(); }
            ctx.strokeStyle = color;
            for (const s of inOrder()) { trace(ctx, s.outline); ctx.stroke(); }
            if (names) {
                ctx.font = '600 15px sans-serif';
                for (const s of inOrder()) {
                    if (Math.abs(sizeOf(s.outline)) < 1600) continue;
                    const x = s.outline.reduce((a, p) => a + p[0], 0) / s.outline.length, y = s.outline.reduce((a, p) => a + p[1], 0) / s.outline.length;
                    ctx.fillStyle = '#ffffff'; ctx.fillText(s.name, x + 1, y + 1);
                    ctx.fillStyle = color; ctx.fillText(s.name, x, y);
                }
            }
            for (const m of marks) { ctx.fillStyle = guide; ctx.fillRect(m.at[0] - 2, m.at[1] - 2, 4, 4); }
            ctx.restore();
        },
        /** Each shape's colour moved in lightness to one of `steps`: fewer, clearer values. */
        simplify(steps = 5) {
            for (const s of shapes.values()) { const [, a, b] = labOf(s.color), v = Math.round(s.value * (steps - 1)) / (steps - 1), L = 0.12 + v * 0.83; s.value = L; s.color = colorOf([L, a, b]); }
            picture = null;
            return plan;
        },
    };
    return plan;
}

/** An outline cut into the strokes a hand would draw it in: at its corners, and where it has gone on too long. */
export function strokesOf(outline, longest = 220) {
    const n = outline.length, out = [];
    const turn = (i) => { const a = outline[(i + n - 1) % n], b = outline[i], c = outline[(i + 1) % n], d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
    const first = outline.reduce((m, _, i) => (turn(i) > turn(m) ? i : m), 0);
    let run = [outline[first]], long = 0;
    for (let k = 1; k <= n; k++) {
        const i = (first + k) % n, p = outline[i], q = run[run.length - 1];
        long += Math.hypot(p[0] - q[0], p[1] - q[1]);
        run.push(p);
        if (k === n || turn(i) > 0.7 || long > longest) { out.push(run); run = [p]; long = 0; }
    }
    return out.filter((r) => r.length > 1);
}
