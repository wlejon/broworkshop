// visual.js — the left and right keys in a line that has right-to-left text: a caret
// goes to the next place as it is seen. Where the direction changes one offset has
// two places: beside the letter after it, and (`end`) beside the one before it.

import * as motion from './motion.js';

const NEAR = 0.5;

// The places a caret can be on one row of a line: [{ col, end, x }].
function stops(ed, line, l, row) {
    const { doc, view: { layout } } = ed, start = doc.lineStart(line), out = [];
    const a = l.starts[row], b = l.starts[row + 1] ?? l.text.length;
    for (const r of l.runs) {
        if (r.kind === 3 || r.from < a || r.to > b) continue;
        for (let c = r.from; c < r.to; c = Math.min(r.to, motion.nextChar(doc, start + c) - start)) out.push({ col: c, end: false, x: layout.xOf(r, c) });
        out.push({ col: r.to, end: true, x: layout.xOf(r, r.to) });
    }
    return out;
}

// The last place of a row on one side.
function edge(ed, line, row, dir) {
    const { doc, view: { layout } } = ed, l = layout.line(line), start = doc.lineStart(line);
    if (row < 0) row = l.starts.length - 1;
    if (!l.rowX) return dir < 0 ? { pos: start + l.starts[row] } : { pos: start + (l.starts[row + 1] ?? l.text.length), end: row + 1 < l.starts.length };
    let best = null;
    for (const s of stops(ed, line, l, row)) if (!best || (s.x - best.x) * dir > NEAR || (Math.abs(s.x - best.x) <= NEAR && best.end && !s.end)) best = s;
    return best ? { pos: start + best.col, end: best.end } : { pos: start };
}

/** Where a caret goes by one letter to the left (-1) or right (1): { pos, end }. */
export function sideways(ed, s, dir) {
    const { doc, view: { layout } } = ed, { line, col } = doc.at(s.head), l = layout.line(line);
    const plain = { pos: dir < 0 ? motion.prevChar(doc, s.head) : motion.nextChar(doc, s.head) };
    if (!l.rowX) {
        // Coming to a line of the other kind from beside it.
        const other = dir < 0 ? line - 1 : line + 1;
        if (dir < 0 ? col > 0 : col < l.text.length) return plain;
        return other >= 0 && other < doc.lines && layout.line(other).rowX ? edge(ed, other, dir < 0 ? -1 : 0, -dir) : plain;
    }
    const row = layout.segmentOf(l, col, s.end), here = layout.xIn(l, col, s.end);
    let best = null;
    for (const p of stops(ed, line, l, row)) {
        const far = (p.x - here) * dir;
        if (far <= NEAR) continue;
        const gain = best ? (best.x - p.x) * dir : 1;
        // Of two in one place, the one nearer in the text.
        if (gain > NEAR || (gain >= -NEAR && Math.abs(p.col - col) < Math.abs(best.col - col))) best = p;
    }
    if (best) return { pos: doc.lineStart(line) + best.col, end: best.end };
    if (dir < 0) return row ? edge(ed, line, row - 1, 1) : line ? edge(ed, line - 1, -1, 1) : { pos: s.head, end: s.end };
    return row + 1 < l.starts.length ? edge(ed, line, row + 1, -1) : line + 1 < doc.lines ? edge(ed, line + 1, 0, -1) : { pos: s.head, end: s.end };
}

/** The end of a selection that is on one side as it is seen. */
export function sideOf(ed, s, dir) {
    const a = motion.from(s), b = motion.to(s), { layout } = ed.view, p = ed.doc.at(a), q = ed.doc.at(b), l = layout.line(p.line);
    const turned = p.line === q.line && l.rowX && layout.xIn(l, p.col) > layout.xIn(l, q.col, true);
    return (dir < 0) !== !!turned ? a : b;
}

/** Whether the letter a caret is at goes right to left. */
export function isRtl(ed, pos) {
    const { layout } = ed.view, { line, col } = ed.doc.at(pos), l = layout.line(line);
    if (!l.rowX) return false;
    const r = l.runs[layout.runFor(l, Math.min(col, l.text.length - 1))];
    return !!r && r.level % 2 === 1;
}
