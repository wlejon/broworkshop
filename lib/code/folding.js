// folding.js — the commands that fold and unfold.

import { caret, empty, from, to } from './motion.js';

/** Fold at a line, or unfold there; a caret that would be hidden goes to the line's end. */
export function toggleFold(ed, line) {
    const { layout } = ed.view, there = layout.foldAt(line);
    const top = ed.view.anchor();
    if (there) layout.unfold(there);
    else {
        const end = ed.foldable(line);
        if (!end || !layout.fold(line, end)) return false;
        showCarets(ed);
    }
    ed.view.restore(top);
    ed.emit('fold');
    return true;
}

/** Carets in lines that were folded away go to the end of the line that is seen. */
export function showCarets(ed) {
    const { layout } = ed.view;
    const place = (pos) => { const f = layout.foldOver(ed.doc.lineOf(pos)); return f ? ed.doc.lineEnd(f.line) : pos; };
    if (ed.selections.some((s) => place(s.head) !== s.head || place(s.anchor) !== s.anchor)) {
        ed.select(ed.selections.map((s) => (empty(s) ? caret(place(s.head)) : { anchor: place(s.anchor), head: place(s.head) })), { main: ed.mainIndex, reveal: false });
    }
}

// The line at or above a place whose fold holds it.
function holder(ed, line) {
    if (ed.foldable(line)) return line;
    for (let l = line - 1; l >= 0 && l > line - 5000; l--) if (ed.foldable(l) >= line) return l;
    return -1;
}

const foldEach = (test) => (ed) => {
    const { layout } = ed.view, { doc } = ed;
    ed.hl.work(2000);
    const top = ed.view.anchor();
    for (let line = 0; line < doc.lines; line++) {
        const there = layout.foldAt(line);
        if (there) { line = there.end; continue; }
        const end = ed.foldable(line);
        if (end && test(ed, line, end)) { layout.fold(line, end); line = end; }
    }
    showCarets(ed);
    ed.view.restore(top);
    ed.emit('fold');
};

export const foldCommands = {
    fold: (ed) => { const line = holder(ed, ed.doc.lineOf(ed.main.head)); return line >= 0 && !ed.view.layout.foldAt(line) && toggleFold(ed, line); },
    unfold: (ed) => { const line = ed.doc.lineOf(ed.main.head); return !!ed.view.layout.foldAt(line) && toggleFold(ed, line); },
    toggleFold: (ed) => { const line = holder(ed, ed.doc.lineOf(ed.main.head)); return line >= 0 && toggleFold(ed, line); },
    foldAll: foldEach(() => true),
    foldAllBlockComments: foldEach((ed, line) => /^\s*\/\*/.test(ed.doc.line(line))),
    unfoldAll: (ed) => {
        const top = ed.view.anchor();
        for (const f of ed.view.layout.folds.slice()) ed.view.layout.unfold(f);
        ed.view.restore(top);
        ed.emit('fold');
    },
    // The selected lines, whatever they are.
    createFoldingRangeFromSelection: (ed) => {
        const a = ed.doc.lineOf(from(ed.main)), b = ed.doc.lineOf(to(ed.main));
        if (b <= a || !ed.view.layout.fold(a, b)) return false;
        showCarets(ed);
        ed.view.invalidate();
        ed.emit('fold');
    },
};
