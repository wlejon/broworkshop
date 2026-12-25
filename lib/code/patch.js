// patch.js — two texts as a patch that git and patch read, and as the edits that make
// one of the other.

import { diffLines } from './diff.js';

// Lines, the last one marked when no line end follows it.
function linesOf(text) {
    if (!text) return [];
    const lines = text.split('\n');
    if (lines[lines.length - 1] === '') lines.pop(); else lines[lines.length - 1] += '\0';
    return lines;
}

/** What makes `before` into `after`, as a patch for the file `name`; null is a text for one that is not there. '' when they are the same. */
export function patchText(name, before, after, { context = 3 } = {}) {
    const a = linesOf(before || ''), b = linesOf(after || ''), hunks = diffLines(a, b);
    if (!hunks.length && (before === null) === (after === null)) return '';
    const out = [`--- ${before === null ? '/dev/null' : `a/${name}`}`, `+++ ${after === null ? '/dev/null' : `b/${name}`}`], row = (mark, line) => { out.push(mark + (line.endsWith('\0') ? `${line.slice(0, -1)}\n\\ No newline at end of file` : line)); };
    for (let i = 0; i < hunks.length;) {
        // Those that are close together share their context.
        let k = i;
        while (k + 1 < hunks.length && hunks[k + 1].a0 - hunks[k].a1 <= 2 * context) k++;
        const lead = Math.min(context, hunks[i].a0), a0 = hunks[i].a0 - lead, b0 = hunks[i].b0 - lead, a1 = Math.min(a.length, hunks[k].a1 + context), b1 = hunks[k].b1 + a1 - hunks[k].a1;
        const range = (from, to) => `${to > from ? from + 1 : from}${to - from === 1 ? '' : `,${to - from}`}`;
        out.push(`@@ -${range(a0, a1)} +${range(b0, b1)} @@`);
        let at = a0;
        for (; i <= k; i++) {
            const h = hunks[i];
            for (; at < h.a0; at++) row(' ', a[at]);
            for (; at < h.a1; at++) row('-', a[at]);
            for (let j = h.b0; j < h.b1; j++) row('+', b[j]);
        }
        for (; at < a1; at++) row(' ', a[at]);
    }
    return `${out.join('\n')}\n`;
}

/** A plan of js/refactor.js and its like as one patch; `name(file)` is what each file is called in it. */
export const patchOf = (plan, name = (file) => file) => plan.changes.map((c) => patchText(name(c.file), c.before, c.after)).join('');

/** The edits, whole lines, that make one text of another: [{ from, to, text }]. */
export function editsBetween(before, after) {
    const a = before.split('\n'), b = after.split('\n'), starts = [0];
    for (const line of a) starts.push(starts[starts.length - 1] + line.length + 1);
    return diffLines(a, b).map(({ a0, a1, b0, b1 }) => {
        if (a1 < a.length) return { from: starts[a0], to: starts[a1], text: b.slice(b0, b1).map((l) => `${l}\n`).join('') };
        return a0 ? { from: starts[a0] - 1, to: before.length, text: b.slice(b0, b1).map((l) => `\n${l}`).join('') } : { from: 0, to: before.length, text: after };
    });
}
