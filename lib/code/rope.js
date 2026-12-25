// rope.js — text as a balanced tree of short strings that never change.
//
// An edit makes a new tree that shares all but a few nodes with the old one, so
// a keystroke in a 40 MB file costs microseconds and an old text (a snapshot, a
// file as it was saved) is kept by keeping its root. Every node knows how many
// characters and newlines are below it: a line's start is found by descent.
//
//   let t = fromString('one\ntwo');
//   t = replace(t, 0, 3, 'ONE');
//   toString(t);  slice(t, 4, 7);  lineStart(t, 1);  lineAt(t, 5);
//
// Lines end in '\n' alone here; document.js takes out '\r' and puts it back.

const LEAF = 1024, MAX = 2048;

class Node {
    constructor(left, right, text, len, breaks, height) {
        this.left = left;
        this.right = right;
        this.text = text;
        this.len = len;
        this.breaks = breaks;
        this.height = height;
    }
}

/** Newlines in a string. */
export function countBreaks(s) {
    let n = 0;
    for (let i = s.indexOf('\n'); i >= 0; i = s.indexOf('\n', i + 1)) n++;
    return n;
}

const leaf = (s) => new Node(null, null, s, s.length, countBreaks(s), 0);
const branch = (l, r) => new Node(l, r, '', l.len + r.len, l.breaks + r.breaks, Math.max(l.height, r.height) + 1);

export const EMPTY = leaf('');

export function fromString(s) {
    if (s.length <= MAX) return s.length ? leaf(s) : EMPTY;
    const leaves = [];
    for (let i = 0; i < s.length;) {
        let end = Math.min(s.length, i + LEAF);
        // A surrogate pair stays in one leaf.
        const c = s.charCodeAt(end - 1);
        if (end < s.length && c >= 0xd800 && c < 0xdc00) end++;
        leaves.push(leaf(s.slice(i, end)));
        i = end;
    }
    const build = (a, b) => {
        if (b - a === 1) return leaves[a];
        const mid = (a + b) >> 1;
        return branch(build(a, mid), build(mid, b));
    };
    return build(0, leaves.length);
}

// Two trees whose heights differ by at most two, made one.
function balance(l, r) {
    if (l.height > r.height + 1) {
        if (l.left.height >= l.right.height) return branch(l.left, branch(l.right, r));
        return branch(branch(l.left, l.right.left), branch(l.right.right, r));
    }
    if (r.height > l.height + 1) {
        if (r.right.height >= r.left.height) return branch(branch(l, r.left), r.right);
        return branch(branch(l, r.left.left), branch(r.left.right, r.right));
    }
    return branch(l, r);
}

/** The two texts one after the other. */
export function concat(l, r) {
    if (!l.len) return r;
    if (!r.len) return l;
    if (!l.height && !r.height && l.len + r.len <= MAX) return leaf(l.text + r.text);
    if (l.height > r.height + 1) return balance(l.left, concat(l.right, r));
    if (r.height > l.height + 1) return balance(concat(l, r.left), r.right);
    return branch(l, r);
}

/** [the text before pos, the text from it on]. */
export function split(t, pos) {
    if (pos <= 0) return [EMPTY, t];
    if (pos >= t.len) return [t, EMPTY];
    if (!t.height) return [leaf(t.text.slice(0, pos)), leaf(t.text.slice(pos))];
    if (pos < t.left.len) {
        const [a, b] = split(t.left, pos);
        return [a, concat(b, t.right)];
    }
    const [a, b] = split(t.right, pos - t.left.len);
    return [concat(t.left, a), b];
}

export function replace(t, from, to, text) {
    const [head, rest] = split(t, from);
    const tail = to > from ? split(rest, to - from)[1] : rest;
    return concat(text ? concat(head, fromString(text)) : head, tail);
}

/** Call fn(string, offset) for the pieces of [from, to) in order; fn returning false ends it. */
export function pieces(t, from, to, fn, base = 0) {
    if (from >= to || !t.len) return true;
    if (!t.height) {
        const a = Math.max(0, from), b = Math.min(t.len, to);
        return a >= b || fn(a === 0 && b === t.len ? t.text : t.text.slice(a, b), base + a) !== false;
    }
    const n = t.left.len;
    if (from < n && !pieces(t.left, from, Math.min(to, n), fn, base)) return false;
    return to <= n || pieces(t.right, Math.max(0, from - n), to - n, fn, base + n);
}

export function slice(t, from, to) {
    while (t.height) {
        if (to <= t.left.len) t = t.left;
        else if (from >= t.left.len) { from -= t.left.len; to -= t.left.len; t = t.right; }
        else break;
    }
    if (!t.height) return t.text.slice(Math.max(0, from), Math.max(0, to));
    const out = [];
    pieces(t, from, to, (s) => { out.push(s); });
    return out.join('');
}

export const toString = (t) => slice(t, 0, t.len);

/** The offset of the first character of a line (0-based); past the last line, the end. */
export function lineStart(t, line) {
    if (line <= 0) return 0;
    if (line > t.breaks) return t.len;
    let base = 0;
    while (t.height) {
        if (line <= t.left.breaks) t = t.left;
        else { line -= t.left.breaks; base += t.left.len; t = t.right; }
    }
    let i = -1;
    while (line-- > 0) i = t.text.indexOf('\n', i + 1);
    return base + i + 1;
}

/** The line an offset is in. */
export function lineAt(t, pos) {
    if (pos >= t.len) return t.breaks;
    let line = 0;
    while (t.height) {
        if (pos < t.left.len) t = t.left;
        else { pos -= t.left.len; line += t.left.breaks; t = t.right; }
    }
    for (let i = t.text.indexOf('\n'); i >= 0 && i < pos; i = t.text.indexOf('\n', i + 1)) line++;
    return line;
}

/** Whether two trees hold the same text; quick where they share nodes. */
export function same(a, b) {
    if (a === b) return true;
    if (a.len !== b.len || a.breaks !== b.breaks) return false;
    if (a.height && b.height && a.left.len === b.left.len) return same(a.left, b.left) && same(a.right, b.right);
    let equal = true;
    pieces(a, 0, a.len, (s, at) => (equal = slice(b, at, at + s.length) === s));
    return equal;
}
