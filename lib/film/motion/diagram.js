// diagram.js — a diagram of lib/diagram that builds up: a node comes, then what joins it.
//
//   params: {
//     spec: { direction: 'right', nodes: [...], edges: ['shop -> api: buy'] },    // or text; as lib/diagram takes it
//     options: { theme: 'light' },
//     start: 0.2, every: 0.5,      // seconds between steps
//     order: ['shop', ['api', 'db'], 'api->db'],    // ids that come together in a list; the rest come after, in the flow's order
//     at: [0.2, 1.4, 3],           // a time for each step instead
//     time: 0.4,                   // for one thing to come
//     focus: ['api'],              // all but these, and what joins them, are pale; keyed with 'hold' it goes round
//     box, ground,
//   }
//
// Its smallest letters are about 13 px of the diagram: small(params, width, height) says how high that is
// in the picture, as a part of its height.

import { diagram } from '../../diagram/index.js';
import { boxOf, flatten, lengthOf, pathData, shorten } from '../../diagram/geometry.js';
import { HEADS, attributes, partsOf, penOf } from '../../diagram/render.js';
import { FONT } from '../../diagram/text.js';
import { boxIn, ground, once, progress } from './common.js';

const EDGE = 8;

// A part of the diagram as a picture of its own, at the size it is shown.
function pictureOf(part, box, scale) {
    const x = box.x - EDGE, y = box.y - EDGE, w = box.w + 2 * EDGE, h = box.h + 2 * EDGE, { transform } = attributes(part);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(w * scale)}" height="${Math.ceil(h * scale)}" viewBox="${x} ${y} ${Math.ceil(w * scale) / scale} ${Math.ceil(h * scale) / scale}" font-family="${FONT.replace(/"/g, '&quot;')}"><g${transform ? ` transform="${transform}"` : ''}>${part.body}</g></svg>`;
    const p = bro.image.decodeOriented(new TextEncoder().encode(svg));
    if (!p.width) throw new Error(`film: part of a diagram could not be drawn: ${p.error || part.key}`);
    const c = new OffscreenCanvas(p.width, p.height);
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.pixels.buffer, p.pixels.byteOffset, p.width * p.height * 4), p.width, p.height), 0, 0);
    return { image: c, x, y, w: p.width / scale, h: p.height / scale };
}

const flat = (list) => list.map((x) => [].concat(x).map(String));

/** The steps in which a scene's nodes come: those that are given, then the rest as the flow goes. */
function stepsOf(d, order) {
    const s = d.scene, given = flat(order || []), known = new Set([...s.nodes, ...s.edges, ...s.groups].map((x) => x.id)), named = new Set(given.flat());
    for (const id of named) if (!known.has(id)) throw new Error(`film: nothing in the diagram is called "${id}"`);
    const way = d.options.direction || d.spec.direction || 'down', across = way === 'left' || way === 'right', back = way === 'left' || way === 'up' ? -1 : 1;
    const along = (n) => back * (across ? n.x + n.w / 2 : n.y + n.h / 2), beside = (n) => (across ? n.y : n.x);
    const rest = s.nodes.filter((n) => !named.has(n.id)).sort((a, b) => (Math.abs(along(a) - along(b)) > 4 ? along(a) - along(b) : beside(a) - beside(b)));
    return given.concat(rest.map((n) => [n.id]));
}

const planOf = once(({ spec, options = {}, order, at, start = 0.2, every = 0.5, time = 0.4, box }) => {
    const d = diagram(spec, { ...options, transparent: true }), s = d.scene, scale = Math.min(box.w / s.width, box.h / s.height), steps = stepsOf(d, order), when = new Map();
    steps.forEach((ids, i) => { for (const id of ids) when.set(id, at && at[i] !== undefined ? at[i] : start + every * (at ? i - at.length + 1 : i) + (at ? at[at.length - 1] : 0)); });
    // An edge follows the later of its two ends, unless it has a step of its own; a group comes with its first node.
    const groupAt = (id) => Math.min(...s.nodes.filter((n) => d.model.chain(n.id).includes(id)).map((n) => when.get(n.id)));
    for (const g of s.groups) if (!when.has(g.id)) { const w = groupAt(g.id); when.set(g.id, Number.isFinite(w) ? w : start); }
    for (const e of s.edges) if (!when.has(e.id)) when.set(e.id, Math.max(when.get(e.from), when.get(e.to)) + time * 0.5);
    const whole = { x: 0, y: 0, w: s.width, h: s.height }, first = steps.length ? when.get(steps[0][0]) : start, parts = [];
    const around = (list) => { const x = Math.min(...list.map((l) => l.x)), y = Math.min(...list.map((l) => l.y)); return { x, y, w: Math.max(...list.map((l) => l.x + l.w)) - x, h: Math.max(...list.map((l) => l.y + l.h)) - y }; };
    for (const p of partsOf(s, d.theme)) {
        const of = { node: s.nodes, group: s.groups, edge: s.edges, label: s.edges }[p.kind], own = of && of.find((x) => x.id === p.id);
        const bounds = p.kind === 'edge' ? boxOf(flatten(own)) : p.kind === 'label' ? around(own.labels) : own || whole;
        const part = { kind: p.kind, id: p.id, at: of ? when.get(p.id) : first, box: bounds, ...pictureOf(p, bounds, scale) };
        if (p.kind === 'edge') {
            const pen = penOf(own.e, d.theme), k = pen.width > 2 ? 1.25 : 1, way = shorten(own, (HEADS[own.e.head || 'none'] || 0) * k);
            Object.assign(part, { pen, path: new Path2D(pathData(way, own.round)), long: lengthOf(flatten(way)), ends: [own.from, own.to] });
        }
        if (p.kind === 'label') part.ends = [own.from, own.to];
        parts.push(part);
    }
    return { parts, scale, x: box.x + (box.w - s.width * scale) / 2, y: box.y + (box.h - s.height * scale) / 2, size: d.o.size, ends: Math.max(first, ...when.values()) + time * 1.6, chain: (id) => d.model.nodes.has(id) ? d.model.chain(id) : [] };
}, 6);

const planFor = (params, width, height) => {
    const { focus, ground: _, ...fixed } = params;
    return planOf({ ...fixed, box: boxIn(params, width, height) });
};

/** How high the smaller letters of the diagram are, as a part of the picture's height. */
export function small(params, width, height) {
    const p = planFor(params, width, height);
    return 0.7 * (p.size - 1) * p.scale / height;
}

/** When everything is there, in seconds of the clip. */
export const buildEnds = (params, width = 1920, height = 1080) => planFor(params, width, height).ends;

export function draw(ctx, { t, width, height, params }) {
    ground(ctx, params, width, height);
    const plan = planFor(params, width, height), { time = 0.4 } = params, focus = params.focus && params.focus.length ? new Set([].concat(params.focus).map(String)) : null;
    const lit = (p) => {
        if (!focus || p.kind === 'mark' || focus.has(p.id)) return 1;
        if (p.ends) return p.ends.some((id) => focus.has(id)) ? 1 : 0.18;
        if (p.kind === 'group') return plan.parts.some((q) => q.kind === 'node' && focus.has(q.id) && plan.chain(q.id).includes(p.id)) ? 1 : 0.3;
        return plan.parts.some((q) => q.kind === 'edge' && q.ends.includes(p.id) && q.ends.some((id) => focus.has(id))) || plan.chain(p.id).some((g) => focus.has(g)) ? 1 : 0.18;
    };
    ctx.save();
    ctx.translate(plan.x, plan.y);
    ctx.scale(plan.scale, plan.scale);
    const base = ctx.globalAlpha;
    for (const p of plan.parts) {
        if (t < p.at) continue;
        const shown = base * lit(p), put = (a) => { ctx.globalAlpha = shown * a; ctx.drawImage(p.image, p.x, p.y, p.w, p.h); };
        if (p.kind === 'edge') {
            const u = progress(t, p.at, time * 1.1, 'inOut');
            // Drawn from its one end to its other, and only then with its heads; a dashed one is only faded in.
            if (u >= 1 || p.pen.dash) { put(p.pen.dash ? u : 1); continue; }
            ctx.globalAlpha = shown;
            ctx.strokeStyle = p.pen.color;
            ctx.lineWidth = p.pen.width;
            ctx.lineJoin = 'round';
            ctx.setLineDash([p.long * u, p.long * 2]);
            ctx.stroke(p.path);
            ctx.setLineDash([]);
            if (u > 0.85) put((u - 0.85) / 0.15);
        } else if (p.kind === 'node') {
            const u = progress(t, p.at, time, 'outBack'), x = p.box.x + p.box.w / 2, y = p.box.y + p.box.h / 2, k = 0.7 + 0.3 * u;
            ctx.save();
            ctx.translate(x, y);
            ctx.scale(k, k);
            ctx.translate(-x, -y);
            put(progress(t, p.at, time * 0.6));
            ctx.restore();
        } else put(progress(t, p.at + (p.kind === 'label' ? time * 0.6 : 0), time));
    }
    ctx.restore();
}
