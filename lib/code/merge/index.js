// index.js — merge two texts that come from one by what is in them: functions, members, imports, cases, keys, elements,
// rules, sections. Two imports added at one place, or a function moved by one and changed by the other, are no conflict;
// where both changed the same, the marks name what it is and have all three versions.
//
//   const { text, conflicts, broken } = mergeCode(base, ours, theirs, { file: 'app.js' });
//
// JavaScript, TypeScript, JSON, CSS, C, C++ and Markdown; anything else, and what cannot be read, goes by lines. It
// imports nothing of a page, so that git can have it done: git-driver.js.

import { mergeText } from '../diff.js';
import { analyse, lookup } from '../js/scope.js';
import { readNative } from './cpp.js';
import { readCss } from './css.js';
import { readMarkdown } from './markdown.js';
import { readScript } from './script.js';
import { follow, match, Merger } from './three.js';

const READERS = {
    javascript: (text) => readScript(text, 'javascript'), typescript: (text) => readScript(text, 'typescript'), json: (text) => readScript(text, 'json'),
    css: readCss, cpp: readNative, c: readNative, markdown: readMarkdown,
};
const ENDINGS = [[/\.[mc]?js$/i, 'javascript'], [/\.[mc]?ts$/i, 'typescript'], [/\.(?:json|jsonc|webmanifest)$/i, 'json'], [/\.css$/i, 'css'], [/\.(?:c|cc|cpp|cxx|cu|mm|h|hh|hpp|hxx|inl|ipp)$/i, 'cpp'], [/\.(?:md|markdown)$/i, 'markdown']];

/** The language that a file is merged as, or '' for by lines. */
export const mergesAs = (file) => (ENDINGS.find(([re]) => re.test(file)) || ['', ''])[1];

/**
 * { text, conflicts, how, why, places, near, renamed, broken }, for texts whose lines end with \n. `conflicts` counts the marks in the
 * text and `places` has each, { line, name }. `how` is 'structure' or 'lines', `why` the reason for lines. `near` names what both changed
 * side by side and that was merged by its words. `renamed` has { from, to } of names that one side changed and the other used in
 * something new, which was changed with them. `broken` says what does not fit though no line clashes: { line, name, why }.
 */
export function mergeCode(base, ours, theirs, { file = '', language = mergesAs(file), oursName = 'ours', theirsName = 'theirs', baseName = 'base' } = {}) {
    const names = { oursName, theirsName, baseName }, told = (more) => ({ conflicts: 0, how: 'structure', why: '', near: [], renamed: [], broken: [], ...more, places: placesIn(more.text, oursName) });
    if (ours === theirs || theirs === base) return told({ text: ours });
    if (ours === base) return told({ text: theirs });
    const byLines = (why) => told({ ...mergeText(base, ours, theirs, names), how: 'lines', why }), read = READERS[language];
    if (!read) return byLines('');
    let B, O, T;
    try { [B, O, T] = [base, ours, theirs].map(read); } catch (e) { return byLines(e.message); }
    const renamed = [];
    if (language === 'javascript') {
        // Another name that one side gave something at the top is given to it in the other two first: then it clashes with nothing.
        const pairs = (side) => [...match(B.items, side.items)].filter(([s, b]) => s.kind === 'decl' && s.id && b.id && s.id !== b.id).map(([s, b]) => ({ from: b.id, to: s.id })), byOurs = pairs(O), byTheirs = pairs(T), texts = [base, ours, theirs];
        for (const [list, other] of [[byOurs, 2], [byTheirs, 1]]) for (const pair of list) {
            const own = calledSo(texts[0], pair), its = calledSo(texts[other], pair);
            if (!own || !its) continue;
            texts[0] = own.text;
            texts[other] = its.text;
            if (its.uses > own.uses) renamed.push(pair);
        }
        if (texts[0] !== base) [B, O, T] = texts.map(read);
    }
    let merger, r;
    for (let k = 0; k < 40; k++) {
        merger = new Merger(names);
        r = merger.list(B, O, T);
        if (!r) return byLines('a conflict in it could not be shown');
        if (!r.conflicts || !merger.gone) break;
        const next = follow(B, O, T, merger);
        if (!next) break;
        try { [O, T] = next.map(read); } catch { break; }
    }
    const out = { text: r.text, conflicts: r.conflicts, near: [...merger.near].filter(Boolean), renamed };
    if (r.conflicts) return told(out);
    try {
        if (language === 'javascript') out.broken = brokenIn(out.text, ours, theirs);
        else read(out.text);
    } catch (e) { return byLines(`by structure it became something that cannot be read: ${e.message}`); }
    return told(out);
}

function placesIn(text, oursName) {
    const out = [], mark = `<<<<<<< ${oursName}`;
    if (text.includes(mark)) text.split('\n').forEach((l, i) => { if (l === mark || l.startsWith(`${mark}: `)) out.push({ line: i + 1, name: l.slice(mark.length + 2) }); });
    return out;
}

// Names that only the merge left without a meaning, or with two. Throws when the text is no JavaScript.
function brokenIn(text, ...sides) {
    const m = analyse(text), [ours, theirs] = sides.map(analyse), broken = [], lineOf = (pos) => text.slice(0, pos).split('\n').length;
    for (const [name, refs] of m.globals) if (!ours.globals.has(name) && !theirs.globals.has(name)) broken.push({ line: lineOf(refs[0].node.start), name, why: `${name} is used here, and the other side took it out or calls it something else` });
    const twice = (x) => new Set(x.scopes.flatMap((s) => [...s.names.values()].filter((b) => b.decls.length > 1 && !/^(?:var|param)$/.test(b.kind)))), had = new Set([ours, theirs].flatMap((x) => [...twice(x)].map((b) => b.name)));
    for (const b of twice(m)) if (!had.has(b.name)) broken.push({ line: lineOf(b.decls[1].start), name: b.name, why: `${b.name} is declared twice: both sides added one` });
    return broken;
}

// A text with another name for what it declares at the top, { text, uses }; null where it has no such thing, or the new name is taken.
function calledSo(text, { from, to }) {
    if (!/^[\w$\u0080-\uffff]+$/.test(from + to)) return null;
    const m = analyse(text), b = m.top.names.get(from);
    if (!b || b.kind === 'import' || m.evals || m.globals.has(to) || b.refs.some((q) => lookup(q.scope, to)) || m.top.names.has(to)) return null;
    const edits = [...b.decls.map((id) => ({ at: id, text: b.shorts && b.shorts.has(id) ? `${from}: ${to}` : to })), ...b.refs.map((q) => ({ at: q.node, text: q.short ? `${from}: ${to}` : q.spec && q.spec.alone ? `${to} as ${from}` : to }))];
    let out = '', pos = 0;
    for (const e of edits.sort((p, q) => p.at.start - q.at.start)) { if (e.at.start < pos) continue; out += text.slice(pos, e.at.start) + e.text; pos = e.at.end; }
    return { text: out + text.slice(pos), uses: b.refs.length };
}
