// compare.js — two versions of a document as one: the newer, with what was put
// in and taken out marked as tracked changes (review.js), to be read, accepted
// or rejected like any others.
//
// Blocks that are the same are paired first; between those, blocks of one kind
// whose words are mostly the same are paired and compared by words, and lists,
// quotes and items by what they hold. What cannot be tracked (a table's grid, a
// picture, a look) is as in the newer version, and listed.

import { diffLines, diffWords } from '/lib/code/diff.js';
import { Node, joined, node } from '/lib/prose/node.js';
import { mark, sameAttrs, withMark } from '/lib/prose/schema.js';
import { settled } from '/lib/prose/review.js';

const keys = new WeakMap();

/** The same for nodes that are the same. */
function keyOf(n) {
    let key = keys.get(n);
    if (key === undefined) keys.set(n, key = JSON.stringify(n.toJSON()));
    return key;
}

const TRACKS = new Set(['paragraph', 'heading']);
const HOLDS = new Set(['list', 'item', 'quote']);

/**
 * `before` and `after` as `{ doc, outright, changes }`: a document with the changes
 * of `author`, what differs and could not be marked as `[{ type, what }]`, and
 * how many places differ. Changes that were tracked in either count as accepted.
 */
export function compared(before, after, author = 'The new version', at = Date.now()) {
    const who = { author, at: Math.floor(at / 60000) * 60000 }, state = {
        who, inserted: mark('inserted', who), deleted: mark('deleted', who), outright: [], changes: 0,
    };
    const kids = blocks(settled(before).children, settled(after).children, state);
    return { doc: node('doc', null, kids), outright: state.outright, changes: state.changes };
}

function blocks(a, b, state) {
    const out = [];
    let j = 0;
    for (const d of diffLines(a.map(keyOf), b.map(keyOf))) {
        while (j < d.b0) out.push(b[j++]);
        out.push(...stretch(a.slice(d.a0, d.a1), b.slice(d.b0, d.b1), state));
        j = d.b1;
    }
    while (j < b.length) out.push(b[j++]);
    return out;
}

/** The words of a block, for how alike two are. */
function bag(n) {
    const out = new Map();
    for (const w of n.textContent.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []) out.set(w, (out.get(w) || 0) + 1);
    return out;
}

function alike(a, b) {
    let same = 0, all = 0;
    for (const [w, n] of a) same += Math.min(n, b.get(w) || 0);
    for (const n of a.values()) all += n;
    for (const n of b.values()) all += n;
    return all ? 2 * same / all : 1;
}

/** Blocks that changed: the best pairs in order, and between them those that are only in one. */
function stretch(a, b, state) {
    const out = [], pairs = pairsOf(a, b);
    let i = 0, j = 0;
    const alone = (toA, toB) => {
        while (i < toA) out.push(...gone(a[i++], state));
        while (j < toB) out.push(added(b[j++], state));
    };
    for (const [p, q] of pairs) {
        alone(p, q);
        out.push(paired(a[p], b[q], state));
        i = p + 1;
        j = q + 1;
    }
    alone(a.length, b.length);
    return out;
}

function pairsOf(a, b) {
    // Very long stretches that share nothing are two texts, not one that was changed.
    if (!a.length || !b.length || a.length * b.length > 90000) return [];
    const A = a.map(bag), B = b.map(bag), n = a.length, m = b.length;
    const score = (i, j) => {
        if (a[i].type !== b[j].type) return 0;
        const s = alike(A[i], B[j]);
        return s >= 0.4 || (n === 1 && m === 1 && !TRACKS.has(a[i].type)) ? s + 0.01 : 0;
    };
    const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)), scores = a.map((_, i) => Float64Array.from(b, (__, j) => score(i, j)));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], scores[i][j] ? scores[i][j] + best[i + 1][j + 1] : 0);
    const out = [];
    for (let i = 0, j = 0; i < n && j < m;) {
        if (scores[i][j] && best[i][j] === scores[i][j] + best[i + 1][j + 1]) out.push([i++, j++]);
        else if (best[i + 1][j] >= best[i][j + 1]) i++;
        else j++;
    }
    return out;
}

const marked = (list, m) => list.map((n) => n.withMarks(withMark(n.marks.filter((o) => o.type !== 'inserted' && o.type !== 'deleted'), m)));

/** All in a node marked, and its lines' breaks. */
function all(n, m, kind, state) {
    if (n.isInline) return marked([n], m)[0];
    const kids = n.type === 'code' ? n.children : joined(n.children.map((c) => all(c, m, kind, state)));
    return new Node(n.type, 'change' in n.attrs ? { ...n.attrs, change: { kind, ...state.who } } : n.attrs, kids, n.marks, n.text);
}

const trackable = (n) => TRACKS.has(n.type) || (HOLDS.has(n.type) && n.children.every(trackable));

function added(n, state) {
    state.changes++;
    if (trackable(n)) return all(n, state.inserted, 'insert', state);
    state.outright.push({ type: n.type, what: 'new' });
    return n;
}

function gone(n, state) {
    state.changes++;
    if (trackable(n)) return [all(n, state.deleted, 'delete', state)];
    state.outright.push({ type: n.type, what: 'gone' });
    return [];
}

function paired(a, b, state) {
    if (HOLDS.has(b.type) && a.type === b.type) {
        if (!sameAttrs(a.attrs, b.attrs)) state.outright.push({ type: b.type, what: 'changed' });
        const kids = blocks(a.children, b.children, state);
        return b.copy(kids);
    }
    if (!TRACKS.has(b.type)) {
        state.changes++;
        state.outright.push({ type: b.type, what: 'changed' });
        return b;
    }
    return b.copy(line(a, b, state));
}

/** A line's children, each letter as itself and each atom as one that only its equals have. */
function spell(n, names) {
    let out = '';
    for (const c of n.children) {
        if (c.isText) out += c.text;
        else {
            const key = keyOf(c.withMarks([]));
            // Private letters stand for atoms.
            if (!names.has(key)) names.set(key, String.fromCharCode(0xE000 + names.size % 6000));
            out += names.get(key);
        }
    }
    return out;
}

/** The pieces of a line from `from` to `to`. */
function piece(n, from, to) {
    const out = [];
    let at = 0;
    for (const c of n.children) {
        const a = Math.max(from, at), b = Math.min(to, at + c.size);
        if (a < b) out.push(c.isText ? c.cutText(a - at, b - at) : c);
        at += c.size;
    }
    return out;
}

function line(a, b, state) {
    const names = new Map(), was = spell(a, names), now = spell(b, names);
    if (was === now) {
        state.changes++;
        state.outright.push({ type: b.type, what: 'looks' });
        return b.children;
    }
    const out = [];
    let j = 0;
    for (const s of stretches(was, now)) {
        out.push(...piece(b, j, s.b0), ...marked(piece(a, s.a0, s.a1), state.deleted), ...marked(piece(b, s.b0, s.b1), state.inserted));
        j = s.b1;
        state.changes++;
    }
    return joined([...out, ...piece(b, j, now.length)]);
}

/** Where two lines differ: `a0`..`a1` of the one is `b0`..`b1` of the other. Words changed one after another are one change. */
function stretches(was, now) {
    const found = diffWords(was, now) || { a: [[0, was.length]], b: [[0, now.length]] }, out = [];
    // What is the same runs side by side in both.
    for (let p = 0, q = 0, i = 0, j = 0; p < found.a.length || q < found.b.length;) {
        const A = found.a[p], B = found.b[q], step = Math.min(A ? A[0] - i : Infinity, B ? B[0] - j : Infinity);
        const s = { a0: i + step, a1: i + step, b0: j + step, b1: j + step }, last = out[out.length - 1];
        if (A && A[0] === s.a0) [, s.a1] = found.a[p++];
        if (B && B[0] === s.b0) [, s.b1] = found.b[q++];
        [i, j] = [s.a1, s.b1];
        if (last && !was.slice(last.a1, s.a0).trim()) [last.a1, last.b1] = [i, j];
        else out.push(s);
    }
    return out;
}
