// diff.js — what changed between two texts, by lines and by characters, and the
// merge of two that come from one. No screen here; diffview.js shows it.

import { lineDiff } from '../linediff.js';

/**
 * Changed stretches of two lists of lines: [{ a0, a1, b0, b1 }], lines a0..a1-1 of
 * the old one having become b0..b1-1 of the new one.
 */
export function diffLines(a, b) {
    const out = [];
    compare(a, 0, a.length, b, 0, b.length, out, 0);
    // Stretches that touch are one.
    const joined = [];
    for (const h of out) {
        const last = joined[joined.length - 1];
        if (last && last.a1 === h.a0 && last.b1 === h.b0) { last.a1 = h.a1; last.b1 = h.b1; } else joined.push(h);
    }
    return joined;
}

function compare(a, a0, a1, b, b0, b1, out, depth) {
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) { a0++; b0++; }
    while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) { a1--; b1--; }
    if (a0 === a1 && b0 === b1) return;
    if (a0 === a1 || b0 === b1) { out.push({ a0, a1, b0, b1 }); return; }
    // Long stretches are cut at lines that are in each just once.
    if ((a1 - a0) * (b1 - b0) > 250000 && depth < 40) {
        const cuts = anchors(a, a0, a1, b, b0, b1);
        if (cuts.length) {
            let i = a0, j = b0;
            for (const [p, q] of cuts) { compare(a, i, p, b, j, q, out, depth + 1); i = p + 1; j = q + 1; }
            compare(a, i, a1, b, j, b1, out, depth + 1);
            return;
        }
    }
    let i = a0, j = b0, open = null;
    for (const op of lineDiff(a.slice(a0, a1).join('\n') + '\n', b.slice(b0, b1).join('\n') + '\n')) {
        if (op.type === 'ctx') { i++; j++; open = null; continue; }
        if (!open) out.push(open = { a0: i, a1: i, b0: j, b1: j });
        if (op.type === 'del') open.a1 = ++i; else open.b1 = ++j;
    }
}

// Lines that are once in both, in the longest run of pairs that go the same way.
function anchors(a, a0, a1, b, b0, b1) {
    const seen = new Map();
    for (let i = a0; i < a1; i++) { const s = seen.get(a[i]); if (s) s.n = 2; else seen.set(a[i], { n: 1, i, m: 0, j: 0 }); }
    for (let j = b0; j < b1; j++) { const s = seen.get(b[j]); if (s) { s.m++; s.j = j; } }
    const pairs = [...seen.values()].filter((s) => s.n === 1 && s.m === 1);
    const ends = [], prev = new Map();
    for (const p of pairs) {
        let lo = 0, hi = ends.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (ends[mid].j < p.j) lo = mid + 1; else hi = mid; }
        prev.set(p, lo ? ends[lo - 1] : null);
        ends[lo] = p;
    }
    const out = [];
    for (let p = ends[ends.length - 1]; p; p = prev.get(p)) out.push([p.i, p.j]);
    return out.reverse();
}

const PARTS = /[\w\u0080-\uffff]+|\s|[^\w\s]/g;

/**
 * What differs in two short texts, by words: { a: [[from, to]], b: [[from, to]] },
 * or null when so little is the same that marking it would say nothing.
 */
export function diffWords(a, b) {
    if (a.length + b.length > 20000) return null;
    const p = a.match(PARTS) || [], q = b.match(PARTS) || [];
    if (!p.length || !q.length) return null;
    // lineDiff compares lists of lines: a word is a line, with its newline by another name.
    const pack = (list) => list.map((s) => (s === '\n' ? '\u2424' : s)).join('\n') + '\n';
    const out = { a: [], b: [] };
    let i = 0, j = 0, same = 0;
    const add = (list, from, to) => { const last = list[list.length - 1]; if (last && last[1] === from) last[1] = to; else list.push([from, to]); };
    for (const op of lineDiff(pack(p), pack(q))) {
        const n = op.text.length;
        if (op.type === 'ctx') { i += n; j += n; if (op.text.trim()) same += n; } else if (op.type === 'del') { add(out.a, i, i + n); i += n; } else { add(out.b, j, j + n); j += n; }
    }
    return same * 4 < Math.min(a.trim().length, b.trim().length) ? null : out;
}

/**
 * Merge two texts that both come from `base`: [{ kind, lines }] with kind 'same',
 * 'ours' or 'theirs' where one side alone changed it (or both did alike), and
 * { kind: 'conflict', ours, base, theirs } where they disagree.
 */
export const merge3 = (base, ours, theirs) => mergeLists(base.split('\n'), ours.split('\n'), theirs.split('\n'));

/** The same for lists of any strings that have no line ends in them. */
export function mergeLists(A, O, H) {
    const x = diffLines(A, O), y = diffLines(A, H), out = [];
    let at = 0, i = 0, j = 0, dx = 0, dy = 0;
    while (i < x.length || j < y.length) {
        // The next stretch of base that either changed, grown while the other's touch it.
        const start = Math.min(i < x.length ? x[i].a0 : Infinity, j < y.length ? y[j].a0 : Infinity);
        let end = start, moved = true;
        const i0 = i, j0 = j;
        while (moved) {
            moved = false;
            while (i < x.length && (x[i].a0 < end || x[i].a0 === start || (x[i].a0 === end && j > j0))) { end = Math.max(end, x[i++].a1); moved = true; }
            while (j < y.length && (y[j].a0 < end || y[j].a0 === start || (y[j].a0 === end && i > i0))) { end = Math.max(end, y[j++].a1); moved = true; }
        }
        if (start > at) out.push({ kind: 'same', lines: A.slice(at, start) });
        const grow = (list, from, to) => list.slice(from, to).reduce((n, h) => n + (h.b1 - h.b0) - (h.a1 - h.a0), 0);
        const o1 = dx + grow(x, i0, i), h1 = dy + grow(y, j0, j);
        const o = O.slice(start + dx, end + o1), h = H.slice(start + dy, end + h1);
        dx = o1;
        dy = h1;
        if (j === j0) out.push({ kind: 'ours', lines: o });
        else if (i === i0) out.push({ kind: 'theirs', lines: h });
        else if (o.join('\n') === h.join('\n')) out.push({ kind: 'ours', lines: o });
        else out.push({ kind: 'conflict', ours: o, base: A.slice(start, end), theirs: h });
        at = end;
    }
    if (at < A.length) out.push({ kind: 'same', lines: A.slice(at) });
    return out;
}

/** A merge as text, conflicts between the marks that git puts around them; with `baseName` what both were made from is there too. */
export function mergeText(base, ours, theirs, { oursName = 'ours', theirsName = 'theirs', baseName = '' } = {}) {
    const lines = [];
    let conflicts = 0;
    for (const part of merge3(base, ours, theirs)) {
        if (part.kind !== 'conflict') { for (const l of part.lines) lines.push(l); continue; }
        conflicts++;
        lines.push('<<<<<<< ' + oursName, ...part.ours, ...(baseName ? ['||||||| ' + baseName, ...part.base] : []), '=======', ...part.theirs, '>>>>>>> ' + theirsName);
    }
    return { text: lines.join('\n'), conflicts };
}
