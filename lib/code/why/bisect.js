// bisect.js — which commit made something fail, asked with as few runs as can be, over merges too; and which of the changes in
// that commit did it: the hunks of each declaration are put into the state before it, until the fewest are found that make it fail.

import { hunksOf } from '../agent.js';
import { factsOf, isType } from '../changes/facts.js';
import { fewest } from './fewer.js';

/**
 * Find the first bad commit. `commits` are those that `bad` has and `good` has not, [{ hash, parents: [hash] }], in any order; `test(hash)` answers a promise of 'good',
 * 'bad' or 'skip'. That `bad` is bad and `good` good is taken as known.
 * Answers { hash, others, tried: [{ hash, how }] }: `others` are commits that could not be tested and can as well be it.
 */
export async function firstBad(commits, bad, test, { signal = null } = {}) {
    const by = new Map(commits.map((c) => [c.hash, c])), tried = [], skipped = new Set();
    if (!by.has(bad)) throw new Error('The bad commit is not after the good one');
    const above = (hash, of) => { const seen = new Set([hash]), todo = [hash]; while (todo.length) for (const p of by.get(todo.pop()).parents) if (of.has(p) && !seen.has(p)) { seen.add(p); todo.push(p); } return seen; };
    let left = above(bad, by);
    while (left.size > 1) {
        if (signal && signal.aborted) throw new Error('It was stopped');
        // How many of those that are left each one has in it: the best is the one that halves them.
        const counts = new Map(), order = [], seen = new Set();
        for (const start of left) {
            const todo = [start];
            while (todo.length) {
                const h = todo[todo.length - 1], wait = seen.has(h) ? [] : by.get(h).parents.filter((p) => left.has(p) && !seen.has(p));
                if (wait.length) { todo.push(...wait); continue; }
                todo.pop();
                if (!seen.has(h)) { seen.add(h); order.push(h); }
            }
        }
        for (const h of order) { const up = by.get(h).parents.filter((p) => left.has(p)); counts.set(h, !up.length ? 1 : up.length === 1 ? counts.get(up[0]) + 1 : above(h, left).size); }
        const half = left.size / 2, open = order.filter((h) => h !== bad && !skipped.has(h));
        if (!open.length) break;
        const next = open.reduce((a, b) => (Math.abs(counts.get(b) - half) < Math.abs(counts.get(a) - half) ? b : a)), how = await test(next);
        tried.push({ hash: next, how });
        if (how === 'skip') { skipped.add(next); continue; }
        const own = above(next, left);
        if (how === 'bad') { bad = next; left = own; } else for (const h of own) left.delete(h);
    }
    return { hash: bad, others: [...left].filter((h) => h !== bad), tried };
}

// ── In the commit ───────────────────────────────────────────────────────────

/**
 * A change as pieces that can be made one by one: [{ file, name, kind, line, hunks }], the hunks of one declaration together, `name` '' for what is in none, `hunks` null for a
 * file that is new, gone or renamed. `files` are { file, from, before, after }, as reviewChange() takes them.
 */
export function piecesOf(files) {
    const out = [];
    for (const f of files) {
        if (f.before === null || f.after === null || (f.from && f.from !== f.file)) { out.push({ file: f.file, name: '', kind: 'file', line: 1, hunks: null, how: f.before === null ? 'new' : f.after === null ? 'gone' : 'moved' }); continue; }
        const old = factsOf(f.before, f.from || f.file).decls, now = factsOf(f.after, f.file).decls, by = new Map();
        const narrow = (decls, a, b) => { let best = null; for (const d of decls) if (d.line <= a && d.end >= b && (!best || d.end - d.line <= best.end - best.line)) best = d; return best; };
        for (const at of hunksOf(f.before, f.after).flatMap((h) => parted(h.at, old, now))) {
            // What is put into a class is one of its members more, and no change of the class.
            const gone = at.b0 === at.b1, list = gone ? old : now, a = gone ? at.a0 + 1 : at.b0 + 1, b = gone ? Math.max(at.a1, a) : at.b1, round = narrow(list, a, b), d = round && !isType(round.kind) ? round : firstIn(list, a, b) || round, key = d ? d.id : '';
            if (!by.has(key)) by.set(key, { file: f.file, name: d ? (d.within ? `${d.within}.${d.name}` : d.names.join(', ')) : '', kind: d ? d.kind : 'file', line: d && !gone ? d.line : at.b0 + 1, hunks: [], how: 'changed' });
            by.get(key).hunks.push(at);
        }
        out.push(...by.values());
    }
    return out;
}
// A hunk over neighbours that all changed, cut where each of them begins in both texts.
function parted(h, old, now) {
    const cuts = [{ a: h.a0, b: h.b0 }];
    for (const d of now) {
        const last = cuts[cuts.length - 1], o = d.line - 1 > last.b && d.line - 1 < h.b1 && old.find((x) => x.id === d.id);
        if (o && o.line - 1 > last.a && o.line - 1 < h.a1) cuts.push({ a: o.line - 1, b: d.line - 1 });
    }
    return cuts.map((c, i) => { const next = cuts[i + 1] || { a: h.a1, b: h.b1 }; return { a0: c.a, a1: next.a, b0: c.b, b1: next.b }; });
}
// Of a stretch that has more than one declaration, or lines round it: what is declared first in it.
const firstIn = (decls, a, b) => decls.find((d) => d.line >= a && d.line <= b) || null;

/** The files with only some of the pieces made: Map file → text, null for one that is not there. */
export function withPieces(files, chosen) {
    const out = new Map();
    for (const f of files) {
        const own = chosen.filter((p) => p.file === f.file), moved = f.from && f.from !== f.file;
        if (f.before === null || f.after === null || moved) { const made = own.length > 0; if (moved) out.set(f.from, made ? null : f.before); out.set(f.file, made ? f.after : moved ? null : f.before); continue; }
        const a = f.before.split('\n'), b = f.after.split('\n'), rows = [], hunks = own.flatMap((p) => p.hunks).sort((x, y) => x.a0 - y.a0);
        let i = 0;
        for (const h of hunks) { rows.push(...a.slice(i, h.a0), ...b.slice(h.b0, h.b1)); i = h.a1; }
        out.set(f.file, [...rows, ...a.slice(i)].join('\n'));
    }
    return out;
}

/**
 * The fewest pieces that make it fail when they alone are put into the state before: { pieces, runs, sure }. `fails(texts)` answers whether it fails as the commit does, with the texts of withPieces().
 * Not `sure` when all of them together do not, or `most` runs were not enough.
 */
export async function guilty(files, fails, { most = 40, signal = null } = {}) {
    const all = piecesOf(files);
    let runs = 0;
    const holds = async (list) => { if (signal && signal.aborted) throw new Error('It was stopped'); if (runs >= most) return false; runs++; return !!await fails(withPieces(files, list)); };
    if (all.length === 1) return { pieces: all, runs, sure: true };
    if (!all.length || !await holds(all)) return { pieces: all, runs, sure: false };
    const pieces = await fewest(all, holds, { whole: false });
    return { pieces, runs, sure: runs < most };
}
