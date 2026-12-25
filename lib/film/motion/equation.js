// equation.js — an equation that changes step by step: what stays goes to its new place, what goes
// fades, what is new comes in.
//
//   params: {
//     steps: [{ tex: '2x + 3 = 11', at: 0 }, { tex: '2x = 8', at: 2, note: 'take 3 from both sides' }],
//     mode: 'change',      // one equation in one place; or 'stack', each step under the one before
//     time: 0.8,           // of a change, in seconds
//     every: 2,            // between steps that have no `at`
//     size: 0.12,          // a part of the picture's height; less when it would not fit the box
//     align: '=',          // the relation keeps its place; or 'center', 'left'
//     fresh: '#e4572e',    // the colour of what is new, until the next step
//     colour, noteColour, noteSize: 0.045, font, weight, box, ground,
//   }
//
// Parts keep their own colours from \textcolor. workOut() in steps.js makes steps that are true.

import { ease } from '../ease.js';
import { boxIn, fontAt, ground, once, progress, SANS } from './common.js';
import { paintItem, typesetTex } from './typeset.js';

const nameOf = (i) => (i.kind === 'glyph' ? 'g' + i.text + (i.italic ? '/' : '') : i.kind === 'rule' ? 'rule' : 'stroke' + i.name);

/**
 * Which item of `b` each of `a` becomes: a list of indices, -1 for what goes. Those in the same
 * order are found first (the longest run of them), then what has changed places, the nearest first.
 */
export function matchItems(a, b) {
    const x = a.map(nameOf), y = b.map(nameOf), n = x.length, m = y.length, best = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i][j] = x[i] === y[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
    const out = Array(n).fill(-1), used = new Set();
    for (let i = 0, j = 0; i < n && j < m;) {
        if (x[i] === y[j]) { out[i] = j; used.add(j); i++; j++; } else if (best[i + 1][j] >= best[i][j + 1]) i++; else j++;
    }
    const middle = (p) => (p.kind === 'stroke' ? p.points[0][0] : p.x);
    for (let i = 0; i < n; i++) {
        if (out[i] >= 0) continue;
        let near = -1;
        for (let j = 0; j < m; j++) if (!used.has(j) && x[i] === y[j] && (near < 0 || Math.abs(middle(b[j]) - middle(a[i])) < Math.abs(middle(b[near]) - middle(a[i])))) near = j;
        if (near >= 0) { out[i] = near; used.add(near); }
    }
    return out;
}

const RELATION = /^[=<>≤≥≈≠≡∼→⇒]$/;

const planOf = once(({ steps, every = 2, size: part = 0.12, align = '=', mode = 'change', font, weight, box, height, noteSize = 0.045 }) => {
    if (!steps || !steps.length) return { lines: [], links: [], size: 0 };
    let size = part * height;
    const texts = steps.map((s) => s.tex), notes = steps.some((s) => s.note), low = noteSize * height, set = () => texts.map((tex) => typesetTex(tex, { size, font, weight }));
    // Where the relation stands in a line, for the lines to stand by it.
    const pivot = (l) => { const r = align === '=' ? l.items.find((i) => i.kind === 'glyph' && RELATION.test(i.text)) : null; return r ? r.x + r.w / 2 : align === 'left' ? 0 : l.width / 2; };
    let lines = set();
    const measure = () => {
        const left = Math.max(...lines.map(pivot)), right = Math.max(...lines.map((l) => l.width - pivot(l))), gap = size * 0.42;
        const under = notes ? low * 1.7 : 0;
        const high = mode === 'stack' ? lines.reduce((n, l) => n + l.above + l.below, gap * (lines.length - 1)) : Math.max(...lines.map((l) => l.above)) + Math.max(...lines.map((l) => l.below)) + under;
        return { left, right, high, gap, wide: left + right };
    };
    let m = measure();
    // Notes of a stack stand to the right of their lines.
    const aside = notes && mode === 'stack' ? 0.36 * box.w : 0, k = Math.min(1, (box.w - aside) / m.wide, box.h / m.high);
    if (k < 1) { size *= k; lines = set(); m = measure(); }
    const free = box.w - aside - m.wide, x0 = box.x + (align === 'left' ? 0 : free / 2) + m.left, top = box.y + (box.h - m.high) / 2;
    let y = top;
    const placed = lines.map((l, i) => {
        const x = x0 - pivot(l);
        if (mode === 'stack') { y += l.above; const at = { ...l, x, y }; y += l.below + m.gap; return at; }
        return { ...l, x, y: top + Math.max(...lines.map((o) => o.above)), index: i };
    });
    let last = 0;
    const times = steps.map((s, i) => (last = s.at === undefined ? (i ? last + every : 0) : s.at));
    return {
        lines: placed, times, size, low, steps, links: placed.slice(1).map((l, i) => matchItems(placed[i].items, l.items)),
        noteY: top + m.high - low * 0.4, noteX: x0 + m.right + 0.05 * box.w,
    };
});

const alpha = (ctx, a, paint) => { if (a <= 0.004) return; const was = ctx.globalAlpha; ctx.globalAlpha = was * a; paint(); ctx.globalAlpha = was; };

// An item on its way from one place to another; one of another size grows or shrinks on it.
function between(a, b, u, from, to) {
    const mix = (p, q) => p + (q - p) * u;
    if (a.kind === 'stroke') {
        return { ...b, width: mix(a.width, b.width), points: b.points.map(([x, y], i) => [mix(a.points[i][0] + from.x, x + to.x), mix(a.points[i][1] + from.y, y + to.y)]) };
    }
    const out = { ...b, x: mix(a.x + from.x, b.x + to.x), y: mix(a.y + from.y, b.y + to.y), w: mix(a.w, b.w) };
    if (a.kind === 'rule') out.h = mix(a.h, b.h);
    else { out.size = mix(a.size, b.size); out.sx = mix(a.sx, b.sx); out.sy = mix(a.sy, b.sy); }
    return out;
}

export function draw(ctx, { t, width, height, params }) {
    ground(ctx, params, width, height);
    const { colour = '#17181c', fresh = null, time = 0.8, mode = 'change', font, weight, noteColour } = params, box = boxIn(params, width, height);
    const { ground: _, colour: _1, fresh: _2, noteColour: _3, time: _4, ...fixed } = params, plan = planOf({ ...fixed, box, height }), { lines, times, links } = plan;
    if (!lines.length || t < times[0]) return;
    let k = 0;
    while (k + 1 < lines.length && t >= times[k + 1]) k++;
    const look = { font, weight }, now = lines[k], put = (item, x, y, c = colour) => paintItem(ctx, item, x, y, c, look);
    const note = (i, a) => {
        const s = plan.steps[i];
        if (!s.note) return;
        alpha(ctx, a, () => {
            ctx.font = fontAt(plan.low, { font: SANS, weight: 500 });
            ctx.fillStyle = noteColour || colour;
            ctx.textBaseline = 'alphabetic';
            ctx.textAlign = mode === 'stack' ? 'left' : 'center';
            if (mode === 'stack') ctx.fillText(s.note, plan.noteX, lines[i].y); else ctx.fillText(s.note, box.x + box.w / 2, plan.noteY);
        });
    };
    if (mode === 'stack') for (let i = 0; i < k; i++) { for (const item of lines[i].items) put(item, lines[i].x, lines[i].y); note(i, 1); }
    if (k === 0) {
        // The first comes from the left to the right.
        const all = Math.min(time, 0.05 * now.items.length + 0.3), step = now.items.length > 1 ? (all - 0.3) / (now.items.length - 1) : 0;
        const order = now.items.map((_x, i) => i).sort((a, b) => left(now.items[a]) - left(now.items[b]));
        order.forEach((i, n) => { const u = progress(t, times[0] + Math.max(0, step) * n, 0.3); alpha(ctx, u, () => put(now.items[i], now.x, now.y + (1 - u) * plan.size * 0.25)); });
        note(0, progress(t, times[0] + all, 0.3));
        return;
    }
    const was = lines[k - 1], link = links[k - 1], since = t - times[k], u = progress(since, 0, time, 'inOutCubic'), came = new Set(link.filter((j) => j >= 0));
    was.items.forEach((item, i) => {
        if (link[i] < 0) {
            // What goes is gone before the rest arrives; in a stack it stays on its own line.
            if (mode !== 'stack') alpha(ctx, 1 - progress(since, 0, time * 0.4, 'linear'), () => put(item, was.x, was.y - ease('inCubic', Math.min(1, since / time)) * plan.size * 0.2));
            return;
        }
        put(between(item, now.items[link[i]], u, was, now), 0, 0);
    });
    now.items.forEach((item, j) => {
        if (came.has(j)) return;
        const v = progress(since, time * 0.55, time * 0.45);
        alpha(ctx, v, () => put(item, now.x, now.y + (1 - v) * plan.size * 0.2, fresh || colour));
    });
    if (mode !== 'stack') note(k - 1, 1 - progress(since, 0, 0.2));
    note(k, progress(since, time * 0.6, 0.3));
}

function left(item) { return item.kind === 'stroke' ? item.points[0][0] : item.x; }
