// items.js — a stretch of text as a list of things, for three.js to merge: every character is in one of them, in the space
// before one, or after the last. A comment goes with what it stands above or behind.
//
// A list is { src, from, to, sep, root, items, tail, comma }; an item { src, start, end, gap, trail, kind, key, name, id, weak, holes }.
// `key` is what a thing is known by, `weak` where that is only its text, `id` its own name alone, `trail` a comment after its comma, and
// holes() gives the lists inside it: [{ key, from, to, list }].

/** The tokens of a text without its comments, and which bracket belongs to which. */
export class Tokens {
    constructor(text, tokens, comments) {
        Object.assign(this, { text, t: tokens, comments, to: new Int32Array(tokens.length).fill(-1) });
        const open = [];
        tokens.forEach((k, i) => {
            const { type, value } = k;
            if (type === 'template') { if (value[0] === '}' && open.length) this.to[open.pop()] = i; if (value.endsWith('${')) open.push(i); return; }
            if (type !== 'mark') return;
            if (value === '(' || value === '[' || value === '{') open.push(i);
            else if (value === ')' || value === ']' || value === '}') { if (!open.length) throw new Error(`${value} closes nothing`); this.to[open.pop()] = i; }
        });
        if (open.length) throw new Error('a bracket is not closed');
    }

    v(i) { const k = this.t[i]; return k && k.type !== 'string' && k.type !== 'template' && k.type !== 'regexp' ? k.value : ''; }
    type(i) { return this.t[i] ? this.t[i].type : ''; }
    word(i) { const k = this.type(i); return k === 'name' || k === 'word'; }
    /** The token after one, past what is in its brackets. */
    next(i) { while (this.to[i] > i) i = this.to[i]; return i + 1; }
    /** Whether a line ends before a token. */
    nl(i) { return i > 0 && this.text.slice(this.t[i - 1].end, this.t[i].start).includes('\n'); }
    slice(a, b) { return b > a ? this.text.slice(this.t[a].start, this.t[b - 1].end) : ''; }
    start(i) { return i < this.t.length ? this.t[i].start : this.text.length; }
}

const spaced = (s) => s.replace(/\s+/g, ' ').trim();
/** What a thing without a name is called: how it begins. */
export const named = (text) => { const s = spaced(text); return s.length > 60 ? `${s.slice(0, 57)}...` : s; };

// The comments between two places that are in none of the nodes.
function looseIn({ comments }, from, to, nodes) {
    const out = [];
    let lo = 0, hi = comments.length, n = 0;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (comments[mid].start < from) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < comments.length && comments[i].end <= to; i++) {
        while (n < nodes.length && nodes[n].end <= comments[i].start) n++;
        if (n >= nodes.length || comments[i].start < nodes[n].start) out.push(comments[i]);
    }
    return out;
}

/** Things that stand on lines: statements, members, rules. `nodes` are in order: { start, end, kind, key, name, id, weak, holes }. */
export function lineList(T, from, to, nodes) {
    const { text } = T, root = from === 0 && to === text.length, things = [...nodes, ...looseIn(T, from, to, nodes).map((c) => ({ start: c.start, end: c.end, comment: true }))].sort((a, b) => a.start - b.start);
    // What no reader knew is a thing too, by its text.
    let pos = from;
    const all = [], stray = (a, b) => { const s = text.slice(a, b), t = s.trim(); if (t) all.push({ start: a + s.indexOf(t), end: a + s.indexOf(t) + t.length, kind: 'text', key: spaced(t), name: named(t), weak: true, stray: true }); };
    for (const x of things) { stray(pos, x.start); all.push(x); pos = Math.max(pos, x.end); }
    stray(pos, to);
    const wide = root || (all.length > 0 && text.slice(from, all[0].start).includes('\n')), items = [];
    let last = null;
    const become = (item, x) => { const { start, end, comment, stray: s, ...own } = x; Object.assign(item, own, { main: true }); };
    for (const x of all) {
        const between = last ? text.slice(last.end, x.start) : '', lines = between.split('\n').length - 1;
        // What goes on in the line, and what stands right below its comment.
        if (last && ((!lines && (wide || x.comment || x.stray || !last.main)) || (lines === 1 && !last.main && !x.stray))) {
            last.end = x.end;
            if (!last.main && !x.comment) become(last, x);
            continue;
        }
        last = { src: text, start: x.start, end: x.end, gap: '', trail: '', main: false };
        if (!x.comment) become(last, x);
        items.push(last);
    }
    let end = from;
    for (const x of items) {
        x.gap = text.slice(end, x.start);
        end = x.end;
        if (!x.main) Object.assign(x, { kind: 'comment', key: spaced(text.slice(x.start, x.end)), name: 'a comment', weak: true });
    }
    return { src: text, from, to, sep: '', root, items, tail: text.slice(end, to), comma: false };
}

/** Things with a comma, or another `sep`, between them; null where the text is not that. */
export function sepList(T, from, to, nodes, sep = ',') {
    const { text } = T, loose = looseIn(T, from, to, nodes), items = [];
    let end = from, comma = false;
    for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i], stop = i + 1 < nodes.length ? nodes[i + 1].start : to, lead = loose.find((c) => c.start >= end && c.end <= n.start), start = lead ? lead.start : n.start;
        if (text.slice(end, start).trim()) return null;
        let own = n.end, at = n.end, mark = -1;
        for (;;) {
            while (at < stop && /\s/.test(text[at])) at++;
            const c = loose.find((x) => x.start === at);
            if (c && mark < 0 && text.startsWith('/*', at) && !text.slice(own, at).includes('\n')) { own = at = c.end; continue; }
            if (at < stop && mark < 0 && text.startsWith(sep, at)) { mark = at; at++; continue; }
            break;
        }
        if (mark < 0 && i + 1 < nodes.length) return null;
        // A comment behind it in its line.
        const past = mark < 0 ? own : mark + sep.length, c = loose.find((x) => x.start >= past && x.end <= stop), behind = c && !text.slice(past, c.start).includes('\n') && /^[ \t]*(?:\n|$)/.test(text.slice(c.end, to)) ? c.end : past;
        const { start: s, end: e, ...props } = n;
        items.push({ src: text, start, end: own, gap: text.slice(end, start), trail: text.slice(past, behind), ...props });
        end = behind;
        comma = mark >= 0;
    }
    const tail = text.slice(end, to), rest = tail.trim();
    if (rest && !loose.some((c) => text.startsWith(rest, c.start) || (c.start >= end && rest.startsWith(text.slice(c.start, c.end))))) return null;
    return { src: text, from, to, sep, root: false, items, tail, comma };
}

/** What stands between commas from token a to b: [[from, to]] in tokens, or null where one is empty. */
export function between(T, a, b, sep = ',') {
    const out = [];
    let from = a;
    for (let i = a; i < b; i = T.next(i)) if (T.v(i) === sep) { if (i === from) return null; out.push([from, i]); from = i + 1; }
    if (from < b) out.push([from, b]);
    return out;
}

/** Names between brackets, as in an import or an enum: each by its first words. `open` is the bracket's token. */
export function nameList(T, open, kind = 'name') {
    const ranges = between(T, open + 1, T.to[open]);
    return ranges && sepList(T, T.t[open].end, T.t[T.to[open]].start, ranges.map(([a, b]) => {
        const key = T.t[a].value === 'type' && b > a + 1 ? T.t[a + 1].value : T.t[a].value;
        return { start: T.t[a].start, end: T.t[b - 1].end, kind, key, name: key, id: key };
    }));
}
