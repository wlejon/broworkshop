// lib/geometry/draw.js: a placement as a drawing: strokes, marks, and names put where no line runs through them.
//
// `layout` gives a list of shapes in pixels, which `paint` draws on a canvas and `toSVG` writes down:
//
//     { t: 'path', d: [[x, y], ...], close, stroke, width, dash, fill }
//     { t: 'dot', x, y, r, stroke, fill, name }        { t: 'ring', x, y, r, stroke, width }
//     { t: 'text', x, y, base, sub, fill, box, name }  its left end on the line it is written on; box [x0, y0, x1, y1]

import * as G from './plane.js';

const INK = '#2b2f36', FAINT = '#9aa1ab', FREE = '#0a66c2', PATH = '#b4511b', FILL = 'rgba(10, 102, 194, 0.07)', PAPER = '#ffffff';
const SERIF = "'Cambria', 'Times New Roman', 'DejaVu Serif', serif", BIG = 16, SMALL = 11;
export const FONT = `italic ${BIG}px ${SERIF}`;
const isPoint = (v) => Array.isArray(v) && typeof v[0] === 'number';

// ---- The part of the plane that is seen ----

/** The window { x, y, scale, width, height } about all that is drawn: (x, y) is its middle, `scale` the pixels of one unit. */
export function windowOf(g, at, { width = 480, height = 360, margin = 34 } = {}) {
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], take = (x, y) => { lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y); hi[0] = Math.max(hi[0], x); hi[1] = Math.max(hi[1], y); };
    const free = g.free.map((i) => at.get(i.name)).filter(Boolean), middle = [0, 1].map((i) => free.reduce((s, p) => s + p[i], 0) / (free.length || 1)), reach = Math.max(1e-6, ...free.map((p) => G.dist(p, middle)));
    // What lies very far from the points that are placed by hand is left outside.
    const near = (p, k) => !free.length || free.length < 2 || G.dist(p, middle) < k * reach;
    for (const item of g.items) {
        const v = at.get(item.name);
        if (!v || g.hidden.has(item.name)) continue;
        if (isPoint(v)) { if (near(v, 6)) take(...v); } else if (v.o && near(v.o, 6) && v.r < 6 * reach) { take(v.o[0] - v.r, v.o[1] - v.r); take(v.o[0] + v.r, v.o[1] + v.r); }
        else if (v.of) for (const run of g.trace(...v.of, 60)) for (const p of run) if (near(p, 3)) take(...p);
    }
    if (!(hi[0] >= lo[0])) { lo[0] = lo[1] = -1; hi[0] = hi[1] = 1; }
    const w = hi[0] - lo[0], h = hi[1] - lo[1], scale = Math.min((width - 2 * margin) / (w || 1e-9), (height - 2 * margin) / (h || 1e-9));
    return { x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, scale: w || h ? scale : 40, width, height };
}
export const toPixels = (w, p) => [w.width / 2 + (p[0] - w.x) * w.scale, w.height / 2 - (p[1] - w.y) * w.scale];
export const toPlane = (w, x, y) => [w.x + (x - w.width / 2) / w.scale, w.y - (y - w.height / 2) / w.scale];

/** The part of a - b inside a box, as [t0, t1] along it, or null (Liang and Barsky). */
function inside(a, b, [x0, y0, x1, y1]) {
    let t0 = 0, t1 = 1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]]) {
        if (p === 0) { if (q < 0) return null; continue; }
        const t = q / p;
        if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
        if (t0 > t1) return null;
    }
    return [t0, t1];
}
const along = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// ---- Shapes ----

/** A name as it is written: its letters and what stands lower. */
export function partsOf(name) {
    const m = /^(.+?)(?:_([\p{L}\p{N}]+)|(\d+))('*)$/u.exec(name);
    return m ? { base: `${m[1]}${m[4]}`, sub: m[2] || m[3] } : { base: name, sub: '' };
}
let ruler = null;
function sizeOfName({ base, sub }) {
    if (!ruler) ruler = document.createElement('canvas').getContext('2d');
    ruler.font = FONT;
    const w = ruler.measureText(base).width;
    if (!sub) return [w, w];
    ruler.font = `${SMALL}px ${SERIF}`;
    return [w, w + 1 + ruler.measureText(sub).width];
}

/**
 * The drawing of a placement. `at` is what `g.place()` gave; `window` the part of the plane; `chosen` the name of a
 * point that is marked. { shapes, window }.
 */
export function layout(g, { at = g.place(), window: w = null, width = 480, height = 360, chosen = '' } = {}) {
    w = w || windowOf(g, at, { width, height });
    const px = (p) => toPixels(w, p), frame = [0, 0, w.width, w.height], wide = [-20, -20, w.width + 20, w.height + 20], far = 4 * (w.width + w.height);
    const under = [], strokes = [], marks = [], dots = [], walls = [], named = [];
    const wall = (a, b) => walls.push([a, b]);
    const seen = g.items.filter((i) => !g.hidden.has(i.name) && at.get(i.name));
    for (const item of seen) {
        const v = at.get(item.name), helper = ['mediator', 'perpendicular', 'parallel', 'bisector'].includes(item.kind), stroke = helper ? FAINT : INK, width_ = helper ? 1 : 1.4;
        if (item.type === 'polygon') {
            const d = v.map(px);
            under.push({ t: 'path', d, close: true, fill: FILL, stroke: INK, width: 1.6 });
            d.forEach((p, i) => wall(p, d[(i + 1) % d.length]));
        } else if (item.type === 'line') {
            let a = px(v.p), b = px(G.plus(v.p, v.d));
            if (!v.ends) { const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / n, (b[1] - a[1]) / n], span = far + Math.hypot(a[0], a[1]); b = [a[0] + u[0] * span, a[1] + u[1] * span]; if (!v.ray) a = [2 * a[0] - b[0], 2 * a[1] - b[1]]; }
            const t = inside(a, b, wide);
            if (!t) continue;
            [a, b] = [along(a, b, t[0]), along(a, b, t[1])];
            strokes.push({ t: 'path', d: [a, b], stroke, width: v.ends ? 1.6 : width_ });
            wall(a, b);
            named.push({ item, spots: () => [0.86, 0.14, 0.72, 0.28, 0.5, 0.94].flatMap((s) => { const p = along(a, b, s), n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(a[1] - b[1]) / n, (b[0] - a[0]) / n]; return [1, -1].map((k) => ({ p, u: [u[0] * k, u[1] * k] })); }) });
        } else if (item.type === 'circle') {
            const o = px(v.o), r = v.r * w.scale;
            strokes.push({ t: 'ring', x: o[0], y: o[1], r, stroke: INK, width: 1.4 });
            const point = (k, n) => [o[0] + r * Math.cos(2 * Math.PI * k / n), o[1] + r * Math.sin(2 * Math.PI * k / n)];
            for (let k = 0; k < 60; k++) wall(point(k, 60), point(k + 1, 60));
            named.push({ item, spots: () => Array.from({ length: 24 }, (_, k) => k).flatMap((k) => { const p = point(k + 0.5, 24), u = [(p[0] - o[0]) / r, (p[1] - o[1]) / r]; return [{ p, u }, { p, u: [-u[0], -u[1]] }]; }) });
        } else if (item.type === 'locus') {
            for (const run of g.trace(...v.of)) {
                let d = [];
                const put = () => { if (d.length > 1) strokes.push({ t: 'path', d, stroke: PATH, width: 1.8 }); d = []; };
                const list = run.map(px);
                list.forEach((p, i) => {
                    const last = list[i - 1];
                    // Out of sight, or gone through the far end of the plane to the other side.
                    if (!last || !inside(last, p, wide) || Math.hypot(p[0] - last[0], p[1] - last[1]) > far / 4) { put(); d = [p]; return; }
                    d.push(p);
                    if (i % 4 === 0 || list.length < 80) wall(list[Math.max(0, i - 4)], p);
                });
                put();
            }
        }
    }
    marksOf(g, seen, at, px, marks);
    for (const m of marks) m.d.forEach((p, i) => { if (i) wall(m.d[i - 1], p); });
    for (const item of seen) {
        if (item.type !== 'point') continue;
        const [x, y] = px(at.get(item.name));
        if (x < -10 || y < -10 || x > w.width + 10 || y > w.height + 10) continue;
        const free = item.rule.free && !item.bound;
        if (item.name === chosen) dots.push({ t: 'ring', x, y, r: 9, stroke: FREE, width: 1.5 });
        dots.push({ t: 'dot', x, y, r: free ? 4.6 : 3.2, fill: free ? FREE : INK, stroke: PAPER, name: item.name });
    }
    return { shapes: [...under, ...strokes, ...marks, ...dots, ...names(g, dots.filter((d) => d.t === 'dot'), named, walls, frame)], window: w };
}

/** Right angles where they were made, and strokes on halves that are the same. */
function marksOf(g, seen, at, px, out) {
    const lines = seen.filter((i) => i.type === 'line'), polygons = seen.filter((i) => i.type === 'polygon');
    const corner = (p, u, v) => {
        const a = px(p), unit = (d) => { const b = px(G.plus(p, d)), n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / n * 8, (b[1] - a[1]) / n * 8]; }, s = unit(u), t = unit(v);
        out.push({ t: 'path', d: [[a[0] + s[0], a[1] + s[1]], [a[0] + s[0] + t[0], a[1] + s[1] + t[1]], [a[0] + t[0], a[1] + t[1]]], stroke: FAINT, width: 1 });
    };
    const drawn = (p, q) => lines.some((l) => g.holding(l.name).has(p) && g.holding(l.name).has(q)) || polygons.some((k) => k.args.some((a, i) => { const b = k.args[(i + 1) % k.args.length]; return (a === p && b === q) || (a === q && b === p); }));
    let ticks = 0;
    for (const item of seen) {
        const v = at.get(item.name);
        if (item.kind === 'foot') { const p = at.get(item.args[0]), l = at.get(item.args[1]); if (p && l && drawn(item.args[0], item.name) && G.dist(p, v) > 1e-9) corner(v, G.sub(p, v), l.d); }
        if (item.kind === 'perpendicular' && !g.hidden.has(item.args[1])) { const l = at.get(item.args[1]), x = l && G.meetLines(l, v); if (x) corner(x, v.d, l.d); }
        if (item.kind === 'midpoint' && drawn(...item.args)) {
            ticks++;
            if (ticks > 3) continue;
            for (const end of item.args) {
                const a = px(at.get(end)), b = px(v), n = Math.hypot(b[0] - a[0], b[1] - a[1]);
                if (n < 24) continue;
                const u = [(b[0] - a[0]) / n, (b[1] - a[1]) / n], c = along(a, b, 0.5);
                for (let k = 0; k < ticks; k++) { const s = (k - (ticks - 1) / 2) * 4, m = [c[0] + u[0] * s, c[1] + u[1] * s]; out.push({ t: 'path', d: [[m[0] - u[1] * 5, m[1] + u[0] * 5], [m[0] + u[1] * 5, m[1] - u[0] * 5]], stroke: INK, width: 1 }); }
            }
        }
    }
}

// ---- Names ----

/** Whether a line or circle has its name written: those of one or two characters that nobody asked to leave plain. */
const isNamed = (g, name) => !g.plain.has(name) && [...name.replace(/_/g, '')].length <= 2;

/**
 * Where each name goes: of the places about its point (or along its line) the one that costs least. What costs is the
 * length of line that would run through it, points and other names under it, the edge of the drawing, and distance.
 */
function names(g, dots, named, walls, frame) {
    const out = [], taken = [], points = dots.map((d) => [d.x - d.r - 1, d.y - d.r - 1, d.x + d.r + 1, d.y + d.r + 1]);
    const lap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const cost = (box) => {
        let c = 0;
        const wide = [box[0] - 2, box[1] - 1, box[2] + 2, box[3] + 1];
        for (const [a, b] of walls) { const t = inside(a, b, wide); if (t) c += 12 + (t[1] - t[0]) * Math.hypot(b[0] - a[0], b[1] - a[1]); }
        for (const p of points) if (lap(wide, p)) c += 40;
        for (const o of taken) c += lap(wide, o) ? 80 + lap(wide, o) : 0;
        const area = (box[2] - box[0]) * (box[3] - box[1]);
        return c + 3 * (area - lap(box, frame));
    };
    const place = (name, fill, spots) => {
        const parts = partsOf(name), [, wide] = sizeOfName(parts), high = BIG * 0.72, low = parts.sub ? 4 : /[gjpqy]/.test(parts.base) ? 4 : 0;
        let best = null;
        for (const { p, u, gap, extra = 0 } of spots) {
            // The box touches the circle of radius `gap` about p, on the side of u.
            const cx = p[0] + u[0] * (gap + wide / 2), cy = p[1] + u[1] * (gap + (high + low) / 2), box = [cx - wide / 2, cy - (high + low) / 2, cx + wide / 2, cy + (high + low) / 2], c = cost(box) + extra;
            if (!best || c < best.c) best = { c, box };
        }
        if (!best) return;
        taken.push(best.box);
        out.push({ t: 'text', x: best.box[0], y: best.box[3] - low, ...parts, fill, box: best.box, name });
    };
    const ring = (p, r) => [6, 11, 18].flatMap((d) => Array.from({ length: 16 }, (_, k) => { const t = Math.PI * (k / 8 + 0.25); return { p, u: [Math.cos(t), -Math.sin(t)], gap: r + d - 3, extra: (d - 6) * 0.8 + (k < 8 ? k : 16 - k) * 0.15 }; }));
    // Those with the most about them choose first.
    const crowd = (d) => walls.filter(([a, b]) => inside(a, b, [d.x - 24, d.y - 24, d.x + 24, d.y + 24])).length;
    for (const d of dots.map((dot) => [dot, crowd(dot)]).sort((a, b) => b[1] - a[1]).map(([dot]) => dot)) place(d.name, INK, ring([d.x, d.y], d.r));
    for (const { item, spots } of named) if (isNamed(g, item.name)) place(item.name, '#5d6470', spots().map(({ p, u }, i) => ({ p, u, gap: 6, extra: i * 0.4 })));
    return out;
}

/** How many pixels of line run through names, and how many names lie on each other: { crossed, stacked, outside }. For tests. */
export function faults({ shapes, window: w }) {
    const boxes = shapes.filter((s) => s.t === 'text').map((s) => s.box), lines = [];
    for (const s of shapes) {
        if (s.t === 'path') { const d = s.close ? [...s.d, s.d[0]] : s.d; d.forEach((p, i) => { if (i) lines.push([d[i - 1], p]); }); }
        if (s.t === 'ring') for (let k = 0; k < 90; k++) lines.push([k, k + 1].map((q) => [s.x + s.r * Math.cos(q * Math.PI / 45), s.y + s.r * Math.sin(q * Math.PI / 45)]));
    }
    let crossed = 0, stacked = 0, outside = 0;
    boxes.forEach((b, i) => {
        for (const [p, q] of lines) { const t = inside(p, q, b); if (t) crossed += (t[1] - t[0]) * Math.hypot(q[0] - p[0], q[1] - p[1]); }
        for (const o of boxes.slice(0, i)) if (Math.min(b[2], o[2]) > Math.max(b[0], o[0]) && Math.min(b[3], o[3]) > Math.max(b[1], o[1])) stacked++;
        if (b[0] < 0 || b[1] < 0 || b[2] > w.width || b[3] > w.height) outside++;
    });
    return { crossed, stacked, outside };
}

// ---- Out ----

/** Draws a layout on a 2D context. */
export function paint(c, { shapes }) {
    c.lineJoin = 'round'; c.lineCap = 'round'; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    for (const s of shapes) {
        if (s.t === 'text') {
            const [w] = sizeOfName(s);
            // A rim of paper, for where a line could not be avoided.
            c.strokeStyle = PAPER; c.lineWidth = 3; c.fillStyle = s.fill;
            c.font = FONT;
            c.strokeText(s.base, s.x, s.y); c.fillText(s.base, s.x, s.y);
            if (s.sub) { c.font = `${SMALL}px ${SERIF}`; c.fillText(s.sub, s.x + w + 1, s.y + 4); }
            continue;
        }
        c.beginPath();
        if (s.t === 'path') { s.d.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); if (s.close) c.closePath(); } else c.arc(s.x, s.y, s.r, 0, 2 * Math.PI);
        if (s.t === 'dot') { c.strokeStyle = s.stroke; c.lineWidth = 2; c.stroke(); }
        if (s.fill) { c.fillStyle = s.fill; c.fill(); }
        if (s.t !== 'dot' && s.stroke) { c.strokeStyle = s.stroke; c.lineWidth = s.width; c.stroke(); }
    }
}
/** A canvas with the layout on it, `scale` pixels to each of the drawing's. */
export function toCanvas(drawing, scale = 1, canvas = document.createElement('canvas')) {
    const { width, height } = drawing.window, c = canvas.getContext('2d');
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.fillStyle = PAPER;
    c.fillRect(0, 0, width, height);
    paint(c, drawing);
    return canvas;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n2 = (x) => String(Number(x.toFixed(2)));
/** The layout as the text of an SVG file. */
export function toSVG({ shapes, window: { width, height } }, title = '') {
    const out = shapes.map((s) => {
        if (s.t === 'text') return `<text x="${n2(s.x)}" y="${n2(s.y)}" fill="${s.fill}" stroke="${PAPER}" stroke-width="3" paint-order="stroke">${esc(s.base)}${s.sub ? `<tspan dx="1" dy="4" font-size="${SMALL}" font-style="normal">${esc(s.sub)}</tspan>` : ''}</text>`;
        const pen = `fill="${s.fill || 'none'}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.width || 1}"` : ''}`;
        return s.t === 'path' ? `<path d="M${s.d.map((p) => p.map(n2).join(' ')).join('L')}${s.close ? 'Z' : ''}" ${pen}/>` : `<circle cx="${n2(s.x)}" cy="${n2(s.y)}" r="${n2(s.r)}" ${pen}/>`;
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" font-family="${esc(SERIF)}" font-size="${BIG}" font-style="italic" stroke-linejoin="round" stroke-linecap="round">${title ? `<title>${esc(title)}</title>` : ''}<rect width="${width}" height="${height}" fill="${PAPER}"/>${out.join('')}</svg>`;
}

// ---- In words ----

/** What a figure shows, a line for each thing: for those who cannot see it. */
export function describe(g, at = g.place()) {
    const at2 = (x) => String(Number(x.toPrecision(4))), out = [];
    for (const i of g.items) {
        if (g.hidden.has(i.name)) continue;
        const v = at.get(i.name), args = i.args.map((a) => (typeof a === 'number' ? at2(a) : a)).join(', ');
        if (!v) out.push(`${i.name}, ${i.kind}(${args}), does not exist here`);
        else if (i.type === 'point') out.push(`${i.name} at (${v.map(at2).join(', ')})${i.kind === 'point' ? '' : `, ${i.kind}(${args})`}`);
        else if (i.type === 'locus') { const s = G.shapeOf(g.trace(...v.of).flat()); out.push(`${i.name}, the path of ${i.args[0]} as ${i.args[1]} moves${s ? `: it looks like ${s.kind === 'ellipse' ? 'an' : 'a'} ${s.kind}` : ''}`); } else out.push(`${i.name}, ${i.kind}(${args})${v.o ? `, of radius ${at2(v.r)}` : ''}`);
    }
    return out.join('\n');
}
