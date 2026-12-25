// three.js — three versions of a text merged by what is in them: what is declared, imported or listed is found
// again in each by what it is and not by its line. Only inside a body does it go by lines, and then by words.
//
// It works on the lists that the readers beside it make (items.js): each item knows its key, the space
// before it, and the lists inside it, its `holes`. What is between two lines of code is never lost: every
// character of a text is in an item, in the space before one, or after the last.

import { diffLines, mergeLists } from '../diff.js';

const WORDS = /[A-Za-z_$\u0080-\uffff][\w$\u0080-\uffff]*|\d[\w.]*/g, HOLE = /\u0001(\d+)\u0001/g;
const COMMON = new Set('async await auto bool case class const default else export for function if import int let new null private public return static string this type undefined var void while'.split(' '));
const PIECE = /\s*(?:\u0001\d+\u0001|[\w$\u0080-\uffff]+|[^\w\s])|\s+$/g;
const EMPTY = /^(?:import|export)\s*(?:type\s*)?\{\s*\}/m;

export const textOf = (x) => x.src.slice(x.start, x.end);
const flat = (text) => text.replace(/[ \t]*\n[ \t]*/g, '\n');
const packed = (list) => list.map((s) => s.replace(/\n/g, '\u2424'));
// Of three things, of which any may not be there: what was changed, else what is.
const three = (b, o, t) => (o === undefined ? t : t === undefined ? o : b === undefined || o !== b ? o : t);

/** The lists inside an item: [{ key, from, to, list }]; those that cannot be told apart by their keys are none. */
export function holesOf(x) {
    if (!x.made) { const all = x.holes ? x.holes() : [], n = new Map(); for (const h of all) n.set(h.key, (n.get(h.key) || 0) + 1); x.made = all.filter((h) => n.get(h.key) === 1); }
    return x.made;
}

// ── What is the same thing in two versions ──────────────────────────────────

function wordsOf(x) {
    if (!x.words) { x.words = new Map(); for (const [w] of textOf(x).matchAll(WORDS)) if (!COMMON.has(w)) x.words.set(w, (x.words.get(w) || 0) + 1); }
    return x.words;
}

/** How much two items have in common but their own names, from 0 to 1. */
export function alike(a, b) {
    const p = wordsOf(a), q = wordsOf(b);
    let both = 0, all = 0;
    for (const [w, n] of p) if (w !== a.id) { all += n; if (w !== b.id) both += Math.min(n, q.get(w) || 0); }
    for (const [w, n] of q) if (w !== b.id) all += n;
    return all ? 2 * both / all : 0.5;
}

const grouped = (items) => { const by = new Map(); for (const x of items) { const k = `${x.kind} ${x.key}`; if (by.has(k)) by.get(k).push(x); else by.set(k, [x]); } return by; };

/** Which item of `base` each of `side` was: a Map. By key; what stands in its place; what is much like it, renamed. */
export function match(base, side) {
    const to = new Map(), taken = new Set(), by = grouped(base), pair = (s, b) => { to.set(s, b); taken.add(b); };
    for (const [key, list] of grouped(side)) {
        const from = by.get(key);
        if (!from) continue;
        if (from.length === 1 && list.length === 1) { pair(list[0], from[0]); continue; }
        // Several of one key: those that are the same first, and what is between them in turn.
        let i = 0, j = 0;
        for (const h of [...diffLines(packed(from.map(textOf)), packed(list.map(textOf))), { a0: from.length, a1: from.length, b0: list.length, b1: list.length }]) {
            while (i < h.a0) pair(list[j++], from[i++]);
            const olds = from.slice(h.a0, h.a1), news = list.slice(h.b0, h.b1);
            if (olds.length === news.length) news.forEach((s, n) => pair(s, olds[n]));
            else for (const s of news) { const b = olds.find((x) => !taken.has(x) && alike(x, s) >= 0.5); if (b) pair(s, b); }
            i = h.a1;
            j = h.b1;
        }
    }
    const at = new Map(base.map((x, i) => [x, i]));
    for (let i = 0; i < side.length; i++) {
        if (to.has(side[i])) continue;
        let k = i;
        while (k < side.length && !to.has(side[k])) k++;
        const a = i ? at.get(to.get(side[i - 1])) + 1 : 0, z = k < side.length ? at.get(to.get(side[k])) : base.length;
        if (z - a === k - i) for (let n = 0; n < k - i; n++) { const s = side[i + n], b = base[a + n]; if (!taken.has(b) && b.kind === s.kind && ((b.weak && s.weak && k - i === 1) || alike(b, s) >= 0.4)) pair(s, b); }
        i = k;
    }
    const left = base.filter((b) => !taken.has(b)), fresh = side.filter((s) => !to.has(s));
    if (left.length * fresh.length > 40000) return to;
    const near = [];
    for (const s of fresh) for (const b of left) if (s.kind === b.kind) { const n = alike(b, s); if (n >= 0.6) near.push([n, s, b]); }
    for (const [, s, b] of near.sort((p, q) => q[0] - p[0])) if (!to.has(s) && !taken.has(b)) pair(s, b);
    return to;
}

// Which of some numbers are the longest run that goes up: a Set of where they stand.
function rising(list) {
    const ends = [], prev = [];
    list.forEach((v, i) => {
        let lo = 0, hi = ends.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (list[ends[mid]] < v) lo = mid + 1; else hi = mid; }
        prev[i] = lo ? ends[lo - 1] : -1;
        ends[lo] = i;
    });
    const out = new Set();
    for (let i = ends.length ? ends[ends.length - 1] : -1; i >= 0; i = prev[i]) out.add(i);
    return out;
}

// ── Merging ─────────────────────────────────────────────────────────────────

/** A merge of words in what is one line, or a few: null where both changed the same or what stands side by side. */
export function byWords(b, o, t) {
    if (o === t || t === b) return o;
    if (o === b) return t;
    if (b.length + o.length + t.length > 30000 || /\u2424/.test(b + o + t)) return null;
    const parts = mergeLists(...[b, o, t].map((s) => packed(s.match(PIECE) || [])));
    return parts.some((p) => p.kind === 'conflict') ? null : parts.map((p) => p.lines.join('')).join('').replace(/\u2424/g, '\n');
}

function finer(b, o, t) {
    if (!b.length) return null;
    if (o.length === b.length && t.length === b.length) {
        const out = b.map((l, i) => byWords(l, o[i], t[i]));
        if (out.every((l) => l !== null)) return out;
    }
    const all = byWords(b.join('\n'), o.join('\n'), t.join('\n'));
    return all === null ? null : all.split('\n');
}

export class Merger {
    /** `near` gets the names of what both changed in one line or right beside each other, and that was still merged. */
    constructor({ oursName = 'ours', theirsName = 'theirs', baseName = 'base' } = {}) { Object.assign(this, { oursName, theirsName, baseName, near: new Set(), gone: 0 }); }

    // Texts by lines: { parts, conflicts }, a part a text or { name, ours, base, theirs }, lists of lines.
    lines(b, o, t, name) {
        const parts = [];
        let conflicts = 0;
        const add = (lines) => { if (!lines.length) return; const n = parts.length - 1; if (typeof parts[n] === 'string') parts[n] += '\n' + lines.join('\n'); else parts.push(lines.join('\n')); };
        for (const p of mergeLists(b.split('\n'), o.split('\n'), t.split('\n'))) {
            if (p.kind !== 'conflict') { add(p.lines); continue; }
            const r = finer(p.base, p.ours, p.theirs);
            if (r) { add(r); this.near.add(name); } else { conflicts++; parts.push({ name, ours: p.ours, base: p.base, theirs: p.theirs }); }
        }
        return { parts, conflicts };
    }

    // One thing in its three versions; `b` null for one that both have added.
    item(b, o, t, where) {
        const O = textOf(o), T = textOf(t), B = b ? textOf(b) : null, whole = (text) => ({ parts: [text], conflicts: 0 });
        if (O === T || T === B) return whole(O);
        if (O === B) return whole(T);
        const names = [...where, (b || o).name], name = names.filter(Boolean).join(', '), done = [];
        for (const h of holesOf(o)) {
            const same = (x) => holesOf(x).find((y) => y.key === h.key), ht = same(t), hb = b ? same(b) : null;
            if (!ht || (b && !hb)) continue;
            const r = this.list(hb ? hb.list : null, h.list, ht.list, names);
            if (r) done.push({ o: h, t: ht, b: hb, ...r });
        }
        return (done.length && this.around(b, o, t, done, name)) || (b ? this.lines(B, O, T, name) : { parts: [{ name, ours: O.split('\n'), base: [], theirs: T.split('\n') }], conflicts: 1 });
    }

    // What is round the lists of an item, by lines, with each list as one word; null when a list would be lost by that.
    around(b, o, t, done, name) {
        const bare = (x, side) => {
            let out = '', pos = x.start;
            for (const [h, i] of done.map((d, i) => [d[side], i]).sort((p, q) => p[0].from - q[0].from)) { out += `${x.src.slice(pos, h.from)}\u0001${i}\u0001`; pos = h.to; }
            return out + x.src.slice(pos, x.end);
        };
        const O = bare(o, 'o'), T = bare(t, 't');
        if (!b && O !== T) return null;
        const r = b ? this.lines(bare(b, 'b'), O, T, name) : { parts: [O], conflicts: 0 }, seen = new Set();
        let { conflicts } = r;
        const own = (lines, side, x) => (lines.length ? lines.join('\n').replace(HOLE, (m, i) => { seen.add(i); const h = done[i][side]; return x.src.slice(h.from, h.to); }).split('\n') : lines);
        const parts = r.parts.map((p) => (typeof p === 'string'
            ? p.replace(HOLE, (m, i) => { seen.add(i); conflicts += done[i].conflicts; return done[i].text; })
            : { ...p, ours: own(p.ours, 'o', o), base: own(p.base, 'b', b), theirs: own(p.theirs, 't', t) }));
        return seen.size < done.length ? null : { parts, conflicts };
    }

    /** Lists in their three versions, `b` may be null: { text, conflicts }, or null where a conflict in it could not be shown as whole lines. */
    list(b, o, t, where = []) {
        const inner = (l) => l.src.slice(l.from, l.to), O = inner(o), T = inner(t), B = b && inner(b);
        if (O === T || T === B) return { text: O, conflicts: 0 };
        if (O === B) return { text: T, conflicts: 0 };
        const olds = b ? b.items : [], mo = match(olds, o.items), mt = match(olds, t.items), entries = new Map(olds.map((x) => [x, { b: x }]));
        const eo = o.items.map((x) => { const e = mo.has(x) ? entries.get(mo.get(x)) : {}; e.o = x; return e; });
        const et = t.items.map((x) => {
            const e = mt.has(x) ? entries.get(mt.get(x)) : eo.find((f) => !f.b && !f.t && f.o.kind === x.kind && f.o.key === x.key && (!x.weak || textOf(f.o) === textOf(x))) || {};
            e.t = x;
            return e;
        });
        const order = this.order(olds, eo, et), out = [];
        for (const e of order) {
            const x = e.o || e.t;
            if (e.o && e.t) {
                const r = this.item(e.b, e.o, e.t, where);
                // Each took another half of the names that were brought in.
                if (e.b && x.kind === 'import' && typeof r.parts[0] === 'string' && EMPTY.test(r.parts[0]) && !EMPTY.test(textOf(e.b))) continue;
                out.push({ e, ...r });
            } else if (!e.b) out.push({ e, parts: [textOf(x)], conflicts: 0 });
            else if (flat(textOf(x)) !== flat(textOf(e.b))) {
                // Taken out by one and changed by the other.
                this.gone++;
                const lines = (y) => (y ? textOf(y).split('\n') : []);
                out.push({ e, parts: [{ name: [...where, e.b.name].filter(Boolean).join(', '), ours: lines(e.o), base: lines(e.b), theirs: lines(e.t) }], conflicts: 1 });
            }
        }
        return this.write(b, o, t, out);
    }

    // Ours in its order, with what theirs added or moved after what it stands after there.
    order(olds, eo, et) {
        const at = new Map(olds.map((x, i) => [x, i]));
        const moved = (list) => { const known = list.filter((e) => e.b), stay = rising(known.map((e) => at.get(e.b))); return new Set(known.filter((e, i) => !stay.has(i))); };
        const mo = moved(eo), mt = moved(et), out = eo.slice(), there = new Set(eo);
        et.forEach((e, i) => {
            if (there.has(e)) {
                if (!mt.has(e) || mo.has(e)) return;
                out.splice(out.indexOf(e), 1);
            }
            there.delete(e);
            let k = i - 1;
            while (k >= 0 && (!there.has(et[k]) || mo.has(et[k]))) k--;
            let to = k < 0 ? 0 : out.indexOf(et[k]) + 1;
            // Where both add, ours come first.
            while (to < out.length && !out[to].b && !out[to].t) to++;
            out.splice(to, 0, e);
            there.add(e);
        });
        return out;
    }

    write(b, o, t, out) {
        const { sep } = o, lists = [b, o, t], of = (get) => three(...lists.map((l) => (l && l.items.length ? get(l) : undefined)));
        const conflicts = out.reduce((n, r) => n + r.conflicts, 0);
        if (!out.length) { const none = [o, t].find((l) => !l.items.length); return { text: none ? none.src.slice(none.from, none.to) : o.tail, conflicts }; }
        const first = of((l) => l.items[0].gap), tail = of((l) => l.tail), comma = of((l) => l.comma), second = (l) => (l && l.items[1] ? l.items[1].gap : undefined);
        // The space before one that is not the first: its own, but where it was the first itself.
        const own = (l, x) => (l && x && x !== l.items[0] ? x.gap : undefined);
        const gapOf = ({ e }) => three(own(b, e.b), own(o, e.o), own(t, e.t)) ?? second(e.o ? o : t) ?? second(o) ?? second(t) ?? second(b) ?? (sep && !first.includes('\n') ? ' ' : `\n${first.slice(first.lastIndexOf('\n') + 1)}`);
        let text = '', noted = false;
        for (let i = 0; i < out.length; i++) {
            const { e, parts } = out[i], last = i === out.length - 1, trail = three(e.b && e.b.trail, e.o && e.o.trail, e.t && e.t.trail) || '', after = (sep && (!last || comma) ? sep : '') + trail;
            let gap = i ? gapOf(out[i]) : first;
            if (noted && !gap.includes('\n')) gap = `\n${gap}`;
            noted = /^\s*\/\//.test(trail);
            if (parts.some((p) => typeof p !== 'string')) {
                const next = last ? tail : gapOf(out[i + 1]);
                if ((!gap.includes('\n') && !(o.root && !i)) || (!next.includes('\n') && !(o.root && last && !next))) return null;
            }
            const cut = gap.lastIndexOf('\n') + 1, indent = gap.slice(cut);
            text += gap.slice(0, cut);
            parts.forEach((p, n) => {
                const before = n ? '' : indent, behind = n === parts.length - 1 ? after : '';
                text += (n ? '\n' : '') + (typeof p === 'string' ? before + p + behind : this.marks(p, before, behind));
            });
        }
        return { text: text + tail, conflicts };
    }

    marks({ name, ours, base, theirs }, before, behind) {
        const side = (lines) => lines.map((l, i) => (i ? '' : before) + l + (i === lines.length - 1 ? behind : '')), about = name ? `: ${name.replace(/\s+/g, ' ').slice(0, 100)}` : '';
        return [`<<<<<<< ${this.oursName}${about}`, ...side(ours), `||||||| ${this.baseName}`, ...side(base), '=======', ...side(theirs), `>>>>>>> ${this.theirsName}`].join('\n');
    }
}

// ── What went into another list ─────────────────────────────────────────────

const PLACED = /^(?:decl|member)$/;
function placed(list, path = '', out = []) {
    for (const x of list.items) {
        if (x.weak || !PLACED.test(x.kind)) continue;
        out.push({ id: `${path}/${x.key}`, x });
        for (const h of holesOf(x)) if (h.list.items.some((y) => PLACED.test(y.kind))) placed(h.list, `${path}/${x.key}`, out);
    }
    return out;
}
const indentOf = (x) => /[ \t]*$/.exec(x.src.slice(0, x.start))[0];
const shifted = (text, from, to) => text.split('\n').map((l, i) => (i && l.startsWith(from) ? to + l.slice(from.length) : l)).join('\n');
const spliced = (x, text) => x.src.slice(0, x.start) + text + x.src.slice(x.end);

/**
 * Where one side took something to another list, from a class to the file say, and the other changed it where it was: the change
 * goes along. Answers the texts [ours, theirs] with one such thing settled, or null when there is none. Takes what was read.
 */
export function follow(base, ours, theirs, merger) {
    const B = placed(base), known = new Set(B.map((p) => p.id));
    for (const [side, other, flip] of [[placed(ours), placed(theirs), false], [placed(theirs), placed(ours), true]]) {
        const here = new Set(side.map((p) => p.id));
        for (const { id, x: b } of B) {
            if (here.has(id)) continue;
            const there = side.filter((p) => p.x.key === b.key && !known.has(p.id)), changed = other.find((p) => p.id === id);
            if (there.length !== 1 || !changed || textOf(changed.x) === textOf(b) || alike(b, there[0].x) < 0.5) continue;
            const { x } = there[0], r = merger.lines(textOf(b), shifted(textOf(x), indentOf(x), indentOf(b)), textOf(changed.x), b.name);
            if (r.conflicts) continue;
            const out = [spliced(x, shifted(r.parts.join('\n'), indentOf(b), indentOf(x))), spliced(changed.x, textOf(b))];
            return flip ? out.reverse() : out;
        }
    }
    return null;
}
