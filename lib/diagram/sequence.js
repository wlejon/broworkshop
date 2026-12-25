// lib/diagram/sequence.js — who says what to whom, in order: a column for each
// participant, as far apart as what is said between them needs, and a row for each step.
//
// A step is 'a -> b: text' ('-->' for an answer), or an object:
//   { from, to, label, line, head, activate, deactivate }   a message
//   { note: 'text', over: 'a' | ['a', 'b'] } or { note, left: 'a' }, { note, right: 'a' }
//   { activate: 'a' }, { deactivate: 'a' }, { divider: 'text' }
//   { loop: 'label', steps }, and the same for opt, critical, break, box
//   { alt: [{ label, steps }, ...] }, and the same for par

import { measure } from "./shapes.js";
import { Model, parseEdge } from "./model.js";
import { block } from "./text.js";

const FRAMES = ['loop', 'opt', 'alt', 'par', 'critical', 'break', 'box'];

/** Reads the spec to a Model with `steps`, participants as nodes in their order. */
export function sequenceModel(spec) {
    const m = new Model('sequence');
    m.title = spec.title || '';
    for (const p of spec.participants || spec.nodes || []) { const n = m.addNode(typeof p === 'string' ? { id: p } : p); if (!n.shape) n.shape = 'box'; }
    const told = m.nodes.size > 0;
    const who = (id) => {
        id = String(id);
        if (!m.nodes.has(id)) { if (told) m.odd(`A step names "${id}", which is not among the participants; it was added.`, 'Correct the name, or add it to `participants`.'); m.addNode(id).shape = 'box'; }
        return id;
    };
    const read = (steps) => (typeof steps === 'string' ? steps.split('\n').filter((l) => l.trim()) : steps || []).flatMap((s) => {
        if (typeof s === 'string') return parseEdge(s).map((e) => ({ kind: 'message', ...e, from: who(e.from), to: who(e.to) }));
        if (s.from != null) return [{ line: 'solid', head: 'arrow', tail: 'none', ...s, kind: 'message', from: who(s.from), to: who(s.to), label: s.label == null ? '' : String(s.label) }];
        if (s.note != null) { const over = [s.over ?? s.left ?? s.right ?? s.at].flat().filter((v) => v != null).map(who); if (!over.length) throw new Error('diagram: a note needs `over`, `left` or `right`'); return [{ kind: 'note', text: String(s.note), over, side: s.left != null ? 'left' : s.right != null ? 'right' : 'over' }]; }
        for (const f of FRAMES) if (s[f] !== undefined) {
            const parts = Array.isArray(s[f]) ? s[f] : [{ label: s[f], steps: s.steps }, ...(s.else ? [].concat(s.else) : [])];
            return [{ kind: 'frame', type: f, parts: parts.map((p) => ({ label: p.label === true ? '' : String(p.label ?? ''), steps: read(p.steps) })) }];
        }
        if (s.divider != null) return [{ kind: 'divider', text: String(s.divider) }];
        if (s.activate != null) return [{ kind: 'activate', who: who(s.activate) }];
        if (s.deactivate != null) return [{ kind: 'deactivate', who: who(s.deactivate) }];
        throw new Error(`diagram: a step that says nothing known: ${JSON.stringify(s)}`);
    });
    m.steps = read(spec.steps || spec.messages || spec.edges);
    m.feet = !!spec.feet; m.numbers = !!spec.numbers;
    return m;
}

const BAR = 5;

/** Lays a sequence out: the scene's nodes, edges and marks. */
export function sequence(m, o) {
    const { size, theme } = o, people = [...m.nodes.values()], at = new Map(people.map((p, i) => [p.id, i])), n = people.length, small = size - 1, bounds = [];
    for (const p of people) measure(p, size);
    // --- how far apart: each thing between or beside columns asks for its room ---
    const ask = (i, j, d) => { if (i >= 0 && j < n) bounds.push([i, j, d]); };
    let count = 0, left = 0, right = 0, notes = 0;
    const size1 = (steps, depth) => {
        for (const s of steps) {
            if (s.kind === 'message') {
                const i = at.get(s.from), j = at.get(s.to), text = (m.numbers ? `${++count}. ` : '') + s.label;
                s.block = text ? block(text, { size: small, max: 260 }) : null;
                const w = s.block ? s.block.w : 0;
                if (i === j) { ask(i, i + 1, w + 52); if (i === n - 1) right = Math.max(right, w + 48); } else ask(Math.min(i, j), Math.max(i, j), Math.max(w + 34, 60));
            } else if (s.kind === 'note') {
                s.shape = { id: `note ${++notes}`, label: s.text, shape: 'note', max: 200, tone: 'note' };
                measure(s.shape, small);
                const is = s.over.map((w) => at.get(w)), lo = Math.min(...is), hi = Math.max(...is), w = s.shape.w;
                s.lo = lo; s.hi = hi;
                if (s.side === 'right') { ask(lo, lo + 1, w + 34); if (lo === n - 1) right = Math.max(right, w + 26); }
                else if (s.side === 'left') { ask(lo - 1, lo, w + 34); if (!lo) left = Math.max(left, w + 26); }
                else if (lo === hi) { ask(lo - 1, lo, w / 2 + 24); ask(lo, lo + 1, w / 2 + 24); if (!lo) left = Math.max(left, w / 2 + 8); if (lo === n - 1) right = Math.max(right, w / 2 + 8); }
                else ask(lo, hi, w - 40);
            } else if (s.kind === 'frame') {
                s.depth = depth;
                for (const p of s.parts) { p.block = p.label ? block(`[${p.label}]`, { size: small, max: 300 }) : null; size1(p.steps, depth + 1); }
                s.tab = block(s.type, { size: small - 1, weight: 600 });
                const who = involved(s.parts.flatMap((p) => p.steps), at);
                s.lo = who.length ? Math.min(...who) : 0; s.hi = who.length ? Math.max(...who) : n - 1;
                s.inset = 1 + inner(s);
                const wide = s.tab.w + 24 + Math.max(0, ...s.parts.map((p) => (p.block ? p.block.w : 0))), pad = 18 + 9 * s.inset;
                if (s.hi > s.lo) ask(s.lo, s.hi, wide - 2 * pad); else { ask(s.lo, s.lo + 1, wide - pad + 20); if (s.lo === n - 1) right = Math.max(right, wide - pad); }
                ask(s.lo - 1, s.lo, pad + 24); ask(s.hi, s.hi + 1, pad + 24);
                if (!s.lo) left = Math.max(left, pad);
                if (s.hi === n - 1) right = Math.max(right, pad);
            }
        }
    };
    size1(m.steps, 0);
    for (let i = 1; i < n; i++) ask(i - 1, i, (people[i - 1].w + people[i].w) / 2 + 26);
    bounds.sort((a, b) => a[1] - b[1]);
    const x = new Array(n).fill(0);
    if (n) x[0] = Math.max(left, people[0].w / 2);
    // Bounds by their right end: when a column is reached, what it leans on stands.
    for (const [i, j, d] of bounds) x[j] = Math.max(x[j], x[i] + d);

    // --- down the page ---
    const nodes = [], edges = [], marks = [], tall = Math.max(0, ...people.map((p) => p.h)), open = people.map(() => []), bars = [];
    people.forEach((p, i) => nodes.push({ id: p.id, n: p, x: x[i] - p.w / 2, y: tall - p.h, w: p.w, h: p.h, shape: p.shape }));
    let y = tall + 16, k = 0;
    const edgeOf = (i, toward) => { const d = open[i].length; return x[i] + (d ? (toward > 0 ? BAR + (d - 1) * 4 : -BAR + (d - 1) * 4) : 0); };
    const start = (i, at0) => open[i].push(at0), stop = (i, at1) => { if (!open[i].length) return; const y0 = open[i].pop(), d = open[i].length; bars.push({ k: 'rect', x: x[i] - BAR + d * 4, y: y0, w: 2 * BAR, h: Math.max(6, at1 - y0), r: 1.5, fill: theme.tones.grey[0], stroke: theme.line, width: 1, role: 'activation', depth: d }); };
    const go = (steps) => {
        for (const s of steps) {
            if (s.kind === 'activate') start(at.get(s.who), y - 8);
            else if (s.kind === 'deactivate') stop(at.get(s.who), y - 4);
            else if (s.kind === 'message') {
                const i = at.get(s.from), j = at.get(s.to), b = s.block, id = `${s.from}->${s.to} ${++k}`, e = { id, e: s, from: s.from, to: s.to, labels: [], curve: false, round: 0 };
                if (i === j) {
                    const h = Math.max(18, b ? b.h : 0), x0 = edgeOf(i, 1);
                    y += 6;
                    if (s.activate) start(i, y + h);
                    const x1 = edgeOf(i, 1);
                    e.pts = [[x0, y], [x0 + 26, y], [x0 + 26, y + h], [x1, y + h]]; e.round = 5;
                    if (b) e.labels.push({ x: x0 + 32, y: y + h / 2 - b.h / 2, w: b.w + 2, h: b.h, block: b, role: 'label' });
                    y += h + 16;
                    if (s.deactivate) stop(i, y - 14);
                } else {
                    const way = Math.sign(x[j] - x[i]);
                    if (b) y += b.h + 4;
                    if (s.activate) start(j, y);
                    e.pts = [[edgeOf(i, way), y], [edgeOf(j, -way), y]];
                    if (b) e.labels.push({ x: (e.pts[0][0] + e.pts[1][0]) / 2 - b.w / 2 - 2, y: y - b.h - 4, w: b.w + 4, h: b.h, block: b, role: 'label' });
                    if (s.deactivate) stop(i, y);
                    y += 18;
                }
                edges.push(e);
            } else if (s.kind === 'note') {
                const { w, h } = s.shape, wide = s.side === 'over' && s.hi > s.lo ? Math.max(w, x[s.hi] - x[s.lo] + 40) : w, cx = s.side === 'right' ? x[s.lo] + 14 + w / 2 : s.side === 'left' ? x[s.lo] - 14 - w / 2 : (x[s.lo] + x[s.hi]) / 2;
                s.shape.w = wide;
                nodes.push({ id: s.shape.id, n: s.shape, x: cx - wide / 2, y, w: wide, h, shape: 'note', note: true });
                y += h + 14;
            } else if (s.kind === 'divider') {
                const b = block(s.text, { size: small, weight: 600 }), x0 = x[0] - left, x1 = x[n - 1] + Math.max(right, people[n - 1].w / 2), cx = (x0 + x1) / 2;
                y += 6;
                marks.push({ k: 'line', pts: [[x0, y + b.h / 2], [x1, y + b.h / 2]], stroke: theme.line, width: 1, role: 'divider' }, { k: 'text', block: b, x: cx - b.w / 2, y, align: 'middle', ink: theme.ink, over: theme.bg, role: 'text' });
                y += b.h + 16;
            } else if (s.kind === 'frame') {
                const pad = 18 + 9 * s.inset, x0 = x[s.lo] - pad, y0 = y + 2;
                // What stands beside the last column inside has to be inside too.
                const x1 = Math.max(x[s.hi] + pad, ...reaches(s, x, at).map((v) => v + 8)), tw = s.tab.w + 16, th = s.tab.h + 5, slot = marks.length, box = { k: 'rect', x: x0, y: y0, w: x1 - x0, h: 0, r: 4, fill: s.type === 'box' ? theme.group.fill : 'none', stroke: theme.group.stroke, width: 1.2, role: 'frame' };
                marks.push(box);
                y = y0;
                s.parts.forEach((p, q) => {
                    if (q) { y += 2; marks.push({ k: 'line', pts: [[x0, y], [x1, y]], stroke: theme.group.stroke, width: 1.2, dash: [5, 4], role: 'frame' }); }
                    const b = p.block;
                    if (b) marks.push({ k: 'text', block: b, x: x0 + (q ? 10 : tw + 10), y: y + 4, align: 'start', ink: theme.muted, over: theme.bg, role: 'text' });
                    y += Math.max(q ? 0 : th, b ? b.h + 6 : 0) + 10;
                    go(p.steps);
                });
                box.h = y - y0 + 2;
                marks.splice(slot + 1, 0, { k: 'path', d: `M${x0} ${y0}H${x0 + tw}V${y0 + th - 6}L${x0 + tw - 6} ${y0 + th}H${x0}Z`, fill: theme.group.fill, stroke: theme.group.stroke, width: 1.2, role: 'frame' }, { k: 'text', block: s.tab, x: x0 + 7, y: y0 + 2, align: 'start', ink: theme.group.ink, role: 'text' });
                y += 16;
            }
        }
    };
    go(m.steps);
    people.forEach((_, i) => { while (open[i].length) stop(i, y); });
    y += 8;
    const lines = people.map((p, i) => ({ k: 'line', pts: [[x[i], tall], [x[i], y]], stroke: theme.line, width: 1, dash: [3, 4], role: 'lifeline' }));
    if (m.feet) people.forEach((p, i) => nodes.push({ id: `${p.id} `, n: p, x: x[i] - p.w / 2, y, w: p.w, h: p.h, shape: p.shape }));
    bars.sort((a, b) => a.depth - b.depth);
    // Frames that are filled lie under the lifelines, the bars over them.
    return { nodes, edges, groups: [], marks: [...marks.filter((q) => q.role === 'frame' && q.k === 'rect'), ...lines, ...marks.filter((q) => !(q.role === 'frame' && q.k === 'rect')), ...bars] };
}

const inner = (s) => Math.max(0, ...s.parts.flatMap((p) => p.steps).filter((q) => q.kind === 'frame').map((q) => 1 + inner(q)));
function involved(steps, at) {
    return steps.flatMap((s) => (s.kind === 'message' ? [at.get(s.from), at.get(s.to)] : s.kind === 'note' ? s.over.map((w) => at.get(w)) : s.kind === 'frame' ? involved(s.parts.flatMap((p) => p.steps), at) : []));
}
function reaches(f, x, at) {
    return f.parts.flatMap((p) => p.steps).flatMap((s) => (s.kind === 'message' && s.from === s.to ? [x[at.get(s.from)] + 40 + (s.block ? s.block.w : 0)] : s.kind === 'note' && s.side === 'right' ? [x[s.lo] + 14 + s.shape.w] : s.kind === 'frame' ? reaches(s, x, at).map((v) => v + 8) : []));
}
