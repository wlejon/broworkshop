// scan.js — searching a document with a regular expression without making one string
// of all its text, and keeping what was found right as the text changes: an edit
// is searched again in its own lines, however long the rest is.

const WINDOW = 1 << 19;      // characters looked at in one go
const REACH = 200;           // lines a match of several lines can go over
const MANY = 200;            // edits at once after which all is searched again

/** Whether a match of an expression could hold a line end. */
export const crosses = (re) => /\\[nrsWDSpPcux0]|\[\^/.test(re.source) || re.dotAll;

/**
 * The matches that begin in [from, to] and end at `bound` or before it:
 * [{ from, to, match }]. `re` has the flag g; `reach` is how many lines past its
 * own a match may see.
 */
export function scan(doc, re, { from = 0, to = doc.length, bound = doc.length, limit = Infinity, reach = crosses(re) ? REACH : 0 } = {}) {
    const out = [];
    for (let at = from; at <= to;) {
        const first = doc.lineOf(at), end = Math.min(to, doc.lineEnd(doc.lineOf(Math.min(doc.length, at + WINDOW))));
        const base = doc.lineStart(Math.max(0, first - reach));
        const text = doc.slice(base, doc.lineEnd(Math.min(doc.lines - 1, doc.lineOf(end) + reach)));
        let next = end + 1;
        re.lastIndex = at - base;
        for (let m = re.exec(text); m; m = re.exec(text)) {
            const a = base + m.index, b = a + m[0].length;
            if (a > end) break;
            if (!m[0]) { re.lastIndex++; continue; }
            if (b > bound || out.length >= limit) return out;
            // Its own copy: the match as it is would hold on to the whole window.
            const match = Array.from(m);
            match.groups = m.groups;
            out.push({ from: a, to: b, match });
            next = Math.max(next, b);
        }
        at = next;
    }
    return out;
}

/** What an expression finds in a document, in order, in `list`. Tell it of every change. */
export class LiveMatches {
    /** `scope` { from, to } keeps to a part of the text. */
    constructor(doc, re, { limit = Infinity, scope = null } = {}) {
        Object.assign(this, { doc, re, limit });
        this.all(scope);
    }

    all(scope) { this.list = scan(this.doc, this.re, { from: scope ? scope.from : 0, to: scope ? scope.to : undefined, bound: scope ? scope.to : undefined, limit: this.limit }); }

    /** The document was changed by `edits` (as its 'change' event has them); `scope` is where the scope is now. */
    change(edits, scope = null) {
        if (edits.length > MANY) { this.all(scope); return; }
        const { doc, re, limit } = this, reach = crosses(re) ? REACH : 0;
        const low = scope ? scope.from : 0, bound = scope ? scope.to : doc.length;
        const full = this.list.length >= limit;

        // The lines the edits are in, in the new text.
        const dirty = [];
        let shift = 0;
        for (const e of edits) {
            const a = e.from + shift, b = a + e.text.length;
            shift += e.text.length - (e.to - e.from);
            const from = doc.lineStart(Math.max(0, doc.lineOf(a) - reach)), to = doc.lineEnd(Math.min(doc.lines - 1, doc.lineOf(b) + reach));
            const last = dirty[dirty.length - 1];
            if (last && from <= last.to + 1) last.to = Math.max(last.to, to); else dirty.push({ from, to });
        }

        // The matches that no edit is in, where they are now.
        const kept = [];
        let i = 0;
        shift = 0;
        for (const m of this.list) {
            for (; i < edits.length && edits[i].to <= m.from; i++) shift += edits[i].text.length - (edits[i].to - edits[i].from);
            if (i < edits.length && edits[i].from < m.to) continue;
            kept.push(shift ? { ...m, from: m.from + shift, to: m.to + shift } : m);
        }

        const out = [];
        const end = () => (out.length ? out[out.length - 1].to : 0);
        let k = 0;
        for (const d of dirty) {
            while (k < kept.length && kept[k].from < d.from) out.push(kept[k++]);
            while (k < kept.length && kept[k].from <= d.to) k++;
            const from = Math.max(d.from, low, end()), to = Math.min(d.to, bound);
            if (from <= to) for (const m of scan(doc, re, { from, to, bound, limit })) out.push(m);
            // One that was found may go over some that come after.
            while (k < kept.length && kept[k].from < end()) k++;
        }
        while (k < kept.length) out.push(kept[k++]);
        // There were more than were kept: go on from the last.
        if (full && out.length < limit) for (const m of scan(doc, re, { from: Math.max(low, end()), to: bound, bound, limit: limit - out.length })) out.push(m);
        if (out.length > limit) out.length = limit;
        this.list = out;
    }
}
