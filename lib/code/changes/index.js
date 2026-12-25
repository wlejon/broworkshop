// index.js — what a change of many files does, by what the files declare and not by their lines: what moved, what has another
// name, what asks for something else, what acts differently, who was not changed along with it, which tests reach it, and what
// others can no longer have. `text` says it in a few lines, to be read before the change itself.
//
//   const r = await reviewChange({ files: [{ file, before, after, from }], names, root });
//   console.log(r.text);
//
// A review goes by the text: "acts differently" is code that differs, and that nothing is said does not make a change right.

import { diffLines } from '../diff.js';
import { isTestFile, risksIn } from '../review.js';
import { judge, pair } from './compare.js';
import { factsOf, isType } from './facts.js';
import { After } from './stale.js';

const plain = (text) => text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const pause = () => new Promise((go) => { setTimeout(go, 0); });
const cut = (s, most = 110) => (s.length > most ? `${s.slice(0, most - 3)}...` : s);
const fullName = (d) => (d.within ? `${d.within}${d.how === 'cpp' ? '::' : '.'}${d.name}` : d.names.length > 1 ? d.names.join(', ') : d.name);
const takes = (d) => `${fullName(d)}(${d.params.map((p) => p.text).join(', ')})${d.returns ? `${d.how === 'cpp' ? ':' : d.how === 'python' ? ' ->' : ''} ${d.returns}` : ''}`;

/**
 * Read a change. `files` are { file, before, after, from }, a text null where there is no file, `from` the path it had before. `names` is the index of
 * the folder as it is after the change, or null; `tests(file)` tells test files, and `reach(files)`, where there is one, answers which tests a change can
 * reach: { tests: [{ file, distance }], more, why }.
 *
 * Answers { text, files, moved, renamed, signatures, behaviour, added, removed, exports, stale, risks, tests, quiet }:
 *   moved       [{ name, kind, from: { file, line }, to: { file, line }, changed }]
 *   renamed     [{ kind, from, to, file, line }]
 *   signatures  [{ name, file, line, before, after, note, calls: { count, wrong: [{ file, line, text }], sure } }]
 *   behaviour   [{ name, kind, file, line, what: [text], tests: [file] }], `name` '' for code that is in no function
 *   added, removed  [{ name, kind, file, line }], what is in a class that is new or gone with it is not listed
 *   exports     [{ file, removed: [name], added: [name] }], of files that were there before
 *   stale       [{ name, why, sure, places: [{ file, line, text }], more }], who uses what is no longer so
 *   risks       [{ file, line, side, kind, why, text }], as review.js has them
 *   quiet       { comments, follows, adapts }, how many differ in comments and spaces alone, in names that changed elsewhere, in what they
 *               give to functions that ask for something else now
 */
export async function reviewChange({ files, names = null, root = '', tests = isTestFile, reach = null }) {
    const read = [], risks = [];
    for (const f of files) {
        const before = f.before === null ? null : plain(f.before), after = f.after === null ? null : plain(f.after), hunks = diffLines((before || '').split('\n'), (after || '').split('\n'));
        const lines = (text) => (text ? text.split('\n').length - (text.endsWith('\n') ? 1 : 0) : 0);
        const x = { file: f.file, from: f.from || f.file, before, after, test: tests(f.file), a: before === null ? null : factsOf(before, f.from || f.file), b: after === null ? null : factsOf(after, f.file) };
        // Where one of the two cannot be read as its language, both go by their names.
        if (x.a && x.b && x.a.how !== x.b.how) { x.a = factsOf(before, x.from, true); x.b = factsOf(after, f.file, true); }
        x.added = before === null ? lines(after) : after === null ? 0 : hunks.reduce((n, h) => n + h.b1 - h.b0, 0);
        x.removed = after === null ? lines(before) : before === null ? 0 : hunks.reduce((n, h) => n + h.a1 - h.a0, 0);
        read.push(x);
        if (before !== null && after !== null) for (const r of risksIn(before, after, { file: f.file })) risks.push({ file: f.file, ...r });
        await pause();
    }
    const code = read.filter((x) => !x.test), { pairs, gone, fresh } = pair(code), judged = judge(pairs), after = new After(names, root);
    const place = (d) => ({ file: d.file, line: d.line }), out = { text: '', files: read.map((x) => ({ file: x.file, ...(x.from !== x.file ? { from: x.from } : {}), how: x.before === null ? 'new' : x.after === null ? 'gone' : x.from !== x.file ? 'moved' : 'changed', added: x.added, removed: x.removed, test: x.test })) };
    const byFile = new Map(code.filter((x) => x.b).map((x) => [x.file, x.b])), homes = new Map(code.map((x) => [x.from, x.b ? x.file : '']));
    const quiet = { comments: 0, follows: 0, adapts: 0 }, moved = [], renamed = [], signatures = [], behaviour = [], stale = [];
    const strand = (name, why, r) => { if (r.places.length) stale.push({ name, why, sure: r.sure, places: [...r.places], ...(r.places.more ? { more: r.places.more } : {}) }); };
    // Whether a file still gives a name to others, or uses it itself: of that name another thing may be there now.
    const gives = (file, name) => { const b = byFile.get(homes.has(file) ? homes.get(file) : file); return !!b && b.gives.has(name); };

    for (const j of judged) {
        const { old, now } = j, name = fullName(now);
        if (j.how === 'comment' || j.how === 'names') quiet.comments++; else if (j.how === 'follows') quiet.follows++; else if (j.how === 'adapts') quiet.adapts++;
        // A whole file that has another name took all of it along.
        const along = j.moved && old.within === now.within && homes.get(old.file) === now.file;
        if (j.moved && !along) moved.push({ name, kind: now.kind, from: { ...place(old), ...(old.within !== now.within ? { within: old.within } : {}) }, to: place(now), changed: j.how === 'changed' });
        if (j.renamed) renamed.push({ kind: now.kind, from: fullName(old), to: now.name, ...place(now) });
        if ((j.renamed || j.moved) && !isLocalName(old)) {
            const why = j.renamed ? `is called ${now.name} now` : along ? `is in ${short(now.file)} now` : old.file !== now.file ? `is in ${short(now.file)} now` : `is ${now.within ? `in ${now.within}` : 'outside'} now`;
            if (j.renamed || old.file !== now.file) strand(fullName(old), why, await after.left(old, !j.renamed && along ? false : gives(old.file, old.name)));
        }
        if (j.asks || j.mods) {
            const calls = j.asks ? await after.calls(old, now) : { count: 0, wrong: [], sure: false }, note = j.mods ? [j.mods[1].length ? `now ${j.mods[1].join(' ')}` : '', j.mods[0].length ? `no longer ${j.mods[0].join(' ')}` : ''].filter(Boolean).join(', ') : '';
            // What a header and a source file say of one function is said once.
            if (!signatures.some((s) => s.name === name && s.after === takes(now))) signatures.push({ name, ...place(now), before: takes(old), after: takes(now), note, calls: { count: calls.count, wrong: [...calls.wrong], sure: calls.sure } });
            if (calls.wrong.length && !stale.some((s) => s.name === name && s.why === 'is called with what it does not take')) strand(name, 'is called with what it does not take', { places: calls.wrong, sure: calls.sure });
        }
        const brief = !old.params && old.text.length < 70 && !old.text.includes('\n') ? [`was ${old.text.replace(/[;,]$/, '')}`] : j.what;
        if (j.how === 'changed') behaviour.push({ name, kind: now.kind, ...place(now), what: brief, tests: after.testing(now.name, tests) });
    }
    // The code between the declarations.
    for (const x of code) if (x.a && x.b && x.a.how === x.b.how && x.a.loose.join('\0') !== x.b.loose.join('\0')) {
        const map = new Map(renamed.map((r) => [r.from, r.to]));
        if (x.a.loose.map((v) => map.get(v) || v).join('\0') === x.b.loose.join('\0')) quiet.follows++; else behaviour.push({ name: '', kind: 'file', file: x.file, line: 1, what: [], tests: [] });
    }

    // What is in something new, or in something that is gone, is not said again.
    const inside = (list) => { const all = new Set(list.filter((d) => isType(d.kind)).map((d) => `${d.file}\n${fullName(d)}`)); return (d) => !!d.within && all.has(`${d.file}\n${d.within}`); };
    const inFresh = inside(fresh), inGone = inside(gone), left = gone.filter((d) => !inGone(d)), kept = new Set(judged.filter((j) => j.now.how === 'cpp').map((j) => `${j.now.abstract} ${fullName(j.now)}`));
    // A declaration in C++ whose definition stays, or a definition that got one, is neither gone nor new.
    const real = (d) => !(d.how === 'cpp' && kept.has(`${!d.abstract} ${fullName(d)}`));
    const added = fresh.filter((d) => !inFresh(d) && real(d)).map((d) => ({ name: fullName(d), kind: d.kind, ...place(d) })), removed = left.filter(real).map((d) => ({ name: fullName(d), kind: d.kind, ...place(d) }));
    for (const d of left.filter(real)) if (!isLocalName(d)) for (const name of d.names) strand(d.names.length > 1 ? name : fullName(d), 'is gone', await after.left(d.names.length > 1 ? { ...d, name } : d, gives(d.file, name)));

    const exports = [];
    for (const x of code) {
        if (!x.a || (x.b && x.a.how !== x.b.how)) continue;
        const now = x.b ? x.b.exports : new Set(), less = [...x.a.exports].filter((n) => !now.has(n)), more = [...now].filter((n) => !x.a.exports.has(n));
        if (less.length || more.length) exports.push({ file: x.file, removed: less, added: more });
        // Still there, and no longer given to others.
        const has = (facts, name) => facts.decls.some((d) => !d.within && d.names.includes(name));
        if (names && x.b && x.b.how === 'js') for (const name of less) if (has(x.b, name) || !has(x.a, name)) strand(name, 'is no longer exported', { places: await after.importing(x.file, name), sure: true });
    }
    stale.sort((a, b) => b.sure - a.sure);
    const reached = reach ? await reach(files).catch((e) => ({ tests: [], more: false, why: `Which tests reach it is not known: ${e.message}` })) : null;
    const direct = [...new Set(behaviour.flatMap((b) => b.tests))].map((file) => ({ file, distance: 1 }));
    Object.assign(out, { moved, renamed, signatures, behaviour, added, removed, exports, stale, risks, tests: reached ? reached.tests : direct, ...(reached && reached.more ? { moreTests: true } : {}), ...(reached && reached.why ? { testsWhy: reached.why } : {}), quiet });
    out.text = tell(out, { known: !!names, root });
    return out;
}

const short = (file) => file.split(/[\\/]/).pop();
// Parts of a class that only it can use.
const isLocalName = (d) => d.name[0] === '#' || /^(?:constructor|default)$/.test(d.name) || d.kind === 'operator' || /^__\w+__$/.test(d.name);

// ── In words ────────────────────────────────────────────────────────────────

/** The answer of reviewChange() as a short text: what has to be settled first, then what the change does, then what there is to look at. */
export function tell(r, { known = true, root = '', most = 6 } = {}) {
    const top = root ? `${root.replace(/\\/g, '/').replace(/\/$/, '')}/` : '', path = (file) => { const f = file.replace(/\\/g, '/'); return top && f.toLowerCase().startsWith(top.toLowerCase()) ? f.slice(top.length) : f; };
    const at = (p) => `${path(p.file)}:${p.line}`, out = [], list = (title, items, limit = most) => { if (!items.length) return; out.push('', `${title}${items.length > 1 ? ` (${items.length})` : ''}`, ...items.slice(0, limit).map((x) => `  ${cut(x, 220)}`)); if (items.length > limit) out.push(`  and ${items.length - limit} more`); };
    const code = r.files.filter((f) => !f.test), tests = r.files.filter((f) => f.test), sum = (files, k) => files.reduce((n, f) => n + f[k], 0);
    const functions = r.behaviour.filter((b) => b.name), sure = r.stale.filter((s) => s.sure), maybe = r.stale.filter((s) => !s.sure), lost = r.exports.filter((e) => e.removed.length);

    // What it is, in a sentence.
    const parts = [];
    if (functions.length) parts.push(`${many(functions.length, 'thing')} ${functions.length === 1 ? 'acts' : 'act'} differently`);
    if (r.behaviour.length > functions.length) parts.push(`code outside of functions changes in ${many(r.behaviour.length - functions.length, 'file')}`);
    if (r.signatures.length) parts.push(`${many(r.signatures.length, 'function')} ${r.signatures.length === 1 ? 'is' : 'are'} called in another way`);
    if (r.moved.length) parts.push(`${r.moved.length} moved`);
    if (r.renamed.length) parts.push(`${r.renamed.length} renamed`);
    if (r.added.length) parts.push(`${r.added.length} new`);
    if (r.removed.length) parts.push(`${r.removed.length} gone`);
    out.push(`${many(r.files.length, 'file')}, +${sum(r.files, 'added')} -${sum(r.files, 'removed')}${tests.length ? `, ${tests.length} of them ${tests.length === 1 ? 'a test' : 'tests'}` : ''}.${parts.length ? ` ${parts.join(', ')}.` : code.length ? ' Nothing that is declared acts differently.' : ' Only tests change.'}`);

    const strands = (s) => `${s.name} ${s.why}, and is still used in ${s.places.slice(0, 3).map(at).join(', ')}${s.places.length > 3 ? ` and ${s.places.length - 3 + (s.more || 0)} more` : ''}`.replace('does not take, and is still used in', 'does not take in');
    list('To settle first', sure.map(strands), 10);
    list('Moved', r.moved.map((m) => `${m.name}: ${m.from.file === m.to.file ? `${m.from.within || 'the file'} to where it is now, ${at(m.to)}` : `${path(m.from.file)} to ${at(m.to)}`}${m.changed ? ', and changed' : ''}`));
    list('Renamed', r.renamed.map((m) => `${m.from} is ${m.to}, ${at(m)}`));
    list('Called in another way', r.signatures.map((s) => `${s.before === s.after ? s.after : `${cut(s.before, 80)} is ${cut(s.after, 80)}`}${s.note ? `, ${s.note}` : ''}, ${at(s)}${s.calls.count ? `; ${many(s.calls.count, 'call')}${s.calls.wrong.length ? `, ${s.calls.wrong.length} that ${s.calls.wrong.length === 1 ? 'does' : 'do'} not fit` : ''}` : ''}`));
    list('Acts differently', r.behaviour.map((b) => `${b.name || 'Code outside of functions'}, ${b.name ? at(b) : path(b.file)}${b.what.length ? `: ${b.what.join(', ')}` : ''}`), 10);
    const plainList = (title, items) => { if (items.length) list(items.length > 1 ? `${title} (${items.length})` : title, [items.slice(0, 12).map((d) => d.name).join(', ') + (items.length > 12 ? ` and ${items.length - 12} more` : '')]); };
    plainList('New', r.added);
    plainList('Gone', r.removed);
    list('No longer exported', lost.map((e) => `${path(e.file)}: ${e.removed.slice(0, 10).join(', ')}${e.removed.length > 10 ? ` and ${e.removed.length - 10} more` : ''}`));
    list('Worth a second look', [...maybe.map((s) => `By its name alone: ${strands(s)}`), ...r.risks.map((x) => `${x.side === 'old' ? 'was ' : ''}${at(x)}: ${x.why}`)], 8);

    const end = [], untested = functions.filter((b) => !b.tests.length);
    if (r.testsWhy) end.push(r.testsWhy);
    else if (r.tests.length) end.push(`Tests that reach it: ${r.tests.slice(0, 5).map((t) => path(t.file)).join(', ')}${r.tests.length > 5 || r.moreTests ? ` and ${r.moreTests ? 'more' : `${r.tests.length - 5} more`}` : ''}.`);
    else if (known && functions.length) end.push('No test is known to reach it.');
    if (known && r.tests.length && untested.length) end.push(`No test names ${untested.slice(0, 5).map((b) => b.name).join(', ')}${untested.length > 5 ? ` and ${untested.length - 5} more` : ''}.`);
    if (!known) end.push('There is no index: who uses what changed is not known.');
    const { comments, follows, adapts } = r.quiet, still = [follows ? `${follows} only follow another name` : '', adapts ? `${adapts} only give what is asked for now` : '', comments ? `${comments} differ in comments, spaces or the names of parameters` : ''].filter(Boolean);
    if (still.length) end.push(`Nothing else in the rest: ${still.join(', ')}.`);
    if (end.length) out.push('', ...end);
    return `${out.join('\n')}\n`;
}
