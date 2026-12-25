// index.js — why something failed, from what it printed: the frames of its stack in the files as they are, the values of each
// that could be the cause and where those came from, what changed there lately, and the tests that reach it.
//
//   const r = await why(stack, { open, history, tests });
//   console.log(r.text);
//
// It reads and runs nothing: a cause is one that the text allows, and what it does not know it does not say.

import { checkedAt, placeOfFrame, sayStep, sourceOf, suspectsOf, trailOf } from './cause.js';
import { problemOf, readStack, textOfError } from './stack.js';
import { canBeNothing, cut, many } from './words.js';

const nameOf = (d) => (d.within ? `${d.within}${d.how === 'cpp' ? '::' : '.'}${d.name}` : d.name);

/**
 * Read an error or a stack. `open(file, frame)` answers { file, text } for a file of the folder, null for any other. `history({ file, text, line, from, to })`, where there
 * is one, answers { line, commits: [{ hash, author, time, subject, lines }] }, the newest first, `line` the commit that wrote the line or { none: true } for one that is not
 * committed. `tests([{ file, line }])` answers { tests: [{ file, distance }], more }.
 *
 * Answers { message, problem, frames, also, outside, tests, moreTests, text }. A frame is { name, file, line, column, declaration: { name, kind, line, end }, moved, code: [{ line, text }], values,
 * suspects: [{ expr, why, checked, nothing, trail: [{ file, line, name, how, value, nothing, says }] }], history }.
 */
export async function why(error, { open, history = null, tests = null, path = (f) => f, most = 8, around = 2 }) {
    const read = readStack(textOfError(error)), problem = problemOf(read.message), files = new Map();
    const sourceFor = async (f) => {
        if (!files.has(f.file)) { const r = await open(f.file, f); files.set(f.file, r ? sourceOf(r.file, r.text) : null); }
        return files.get(f.file);
    };
    const place = async (f) => { const source = await sourceFor(f); return { source, frame: f, name: f.name, line: f.line, ...(source ? placeOfFrame(source, f) : { decl: null, moved: false }) }; };
    const all = [];
    for (const f of read.frames) all.push(await place(f));
    const own = all.filter((x) => x.source), out = { message: read.message, problem, frames: [], also: [], outside: all.length - own.length + read.hidden, tests: [], text: '' };
    const told = (x, deep) => {
        const { source: s, decl: d, line, moved, frame } = x, lines = s.text.split('\n'), first = Math.max(1, line - around), code = [];
        for (let l = first; l <= Math.min(lines.length, line + around); l++) code.push({ line: l, text: lines[l - 1] });
        const f = { name: frame.name || (d ? nameOf(d) : ''), file: s.file, line, column: moved ? 0 : frame.column, declaration: d && { name: nameOf(d), kind: d.kind, line: d.line, end: d.end }, moved, code, values: frame.values || [], suspects: [], history: null };
        // In the frames that called it the line is a call, which the trail tells of. Where other code failed, all that this line gave it could be the cause.
        if (deep && !moved) f.suspects = suspectsOf(s, line, x === all[0] || !read.told ? problem : { how: '', expr: '', prop: '', value: '' }, frame.column).map((u) => {
            const held = f.values.find((v) => v.name === u.expr), trail = u.names ? trailOf(all.slice(all.indexOf(x)), u.names) : [];
            return { expr: u.expr, why: u.why.trim(), ...(held ? { value: held.value } : {}), checked: u.names ? checkedAt(s, u.expr, line) : 0, nothing: canBeNothing(u.expr, s.kind), trail: trail.map((p) => ({ ...p, says: sayStep(p) })) };
        });
        return f;
    };
    for (const [i, x] of own.slice(0, most).entries()) out.frames.push(told(x, i === 0 || !read.told));
    if (own.length > most) out.more = own.length - most;
    for (const p of read.also) { const list = []; for (const f of p.frames) { const x = await place(f); if (x.source && list.length < most) list.push(told(x, false)); } if (list.length) out.also.push({ title: p.title, frames: list }); }
    if (history) for (const [i, f] of out.frames.entries()) if (i < 4) f.history = await history({ file: f.file, text: own[i].source.text, line: f.line, from: f.declaration ? f.declaration.line : f.line, to: f.declaration ? f.declaration.end : f.line }).catch((e) => ({ line: null, commits: [], why: e.message }));
    if (tests && out.frames.length) { const r = await tests(out.frames.slice(0, 1).map(({ file, line }) => ({ file, line }))).catch((e) => ({ tests: [], why: e.message })); out.tests = r.tests; if (r.more) out.moreTests = true; if (r.why) out.testsWhy = r.why; }
    out.text = sayWhy(out, { path });
    return out;
}

const day = (time) => (time ? new Date(time).toISOString().slice(0, 10) : '');

/** The answer of why() in words: what failed, the likely values with where they came from, then the other frames. */
export function sayWhy(r, { path = (f) => f } = {}) {
    const out = [r.message || 'It failed'], at = (p) => `${path(p.file)}:${p.line}`;
    const [first] = r.frames;
    if (!first) { out.push('', r.outside ? `None of its ${many(r.outside, 'frame')} is in a file of this folder.` : 'It names no place in a file of this folder.'); return `${out.join('\n')}\n`; }
    r.frames.forEach((f, i) => {
        if (i > 3) { if (i === 4) out.push(''); out.push(`Called from ${at(f)}${f.name ? `, ${f.name}` : ''}`); return; }
        out.push('', `${i ? 'Called from ' : ''}${at(f)}${f.name ? `, in ${f.name}` : ''}`);
        if (f.moved) out.push(`  The stack is of another version: its line is no longer in ${f.name}, which begins here.`);
        for (const c of i ? f.code.filter((x) => x.line === f.line) : f.code) out.push(`  ${c.line === f.line ? '>' : ' '} ${String(c.line).padStart(4)}  ${cut(c.text, 160)}`);
        for (const v of f.values) out.push(`  ${v.name} was ${cut(v.value, 120)}${v.line ? `, written at line ${v.line}` : ''}`);
        for (const s of f.suspects) {
            out.push(`  ${s.expr} ${s.why}${s.nothing && !s.trail.length ? `, ${s.nothing}` : ''}.${s.trail.length ? '' : ' Where it comes from the text does not tell.'}`);
            for (const p of s.trail) out.push(`    ${at(p)}: ${p.says}`);
            if (s.trail.length && !s.checked && /^(?:member|null|iterate|call)$/.test(r.problem.how)) out.push('    Nothing in the function asks whether it is there.'); else if (s.checked && s.checked !== f.line) out.push(`    Line ${s.checked} asks about it.`);
        }
        const h = f.history;
        if (h && h.line && h.line.none) out.push(`  Line ${f.line} is changed and not committed.`);
        else if (h && h.line) out.push(`  Line ${f.line} is of ${h.line.hash.slice(0, 9)}, ${day(h.line.time)}: ${h.line.subject}`);
        if (h) for (const c of h.commits.filter((x) => !h.line || x.hash !== h.line.hash).slice(0, i ? 1 : 3)) out.push(`  Before that or beside it: ${c.none ? 'changes that are not committed' : `${c.hash.slice(0, 9)}, ${day(c.time)}: ${c.subject}`}`);
    });
    if (r.more) out.push(`and ${r.more} more`);
    for (const p of r.also) out.push('', p.title, ...p.frames.slice(0, 4).map((f) => `  ${at(f)}${f.name ? `, in ${f.name}` : ''}: ${cut((f.code.find((c) => c.line === f.line) || { text: '' }).text.trim(), 120)}`));
    if (r.outside) out.push('', `${many(r.outside, 'frame')} in other code ${r.outside === 1 ? 'is' : 'are'} left out.`);
    if (r.tests.length) out.push('', `Tests that reach it: ${r.tests.slice(0, 6).map((t) => path(t.file)).join(', ')}${r.tests.length > 6 || r.moreTests ? ' and more' : ''}.`);
    else if (r.testsWhy) out.push('', `Which tests reach it is not known: ${r.testsWhy}`);
    return `${out.join('\n')}\n`;
}
