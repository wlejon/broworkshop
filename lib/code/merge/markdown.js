// markdown.js — Markdown as lists for three.js: sections by their headings, and in them paragraphs, the entries of
// lists and the rows of tables.

import { lineList, named } from './items.js';

const HEAD = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/, ENTRY = /^([ \t]*)(?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$)/, FENCE = /^ {0,3}(`{3,}|~{3,})/, RULE = /^\s*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const spaced = (s) => s.replace(/\s+/g, ' ').trim();
// What an entry begins with, when that is a name: **name**, `name` or [name](where).
const NAME = /^(?:\[[ xX]\][ \t]+)?(?:\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\()/;

export function readMarkdown(text) {
    const T = { text, comments: [] }, lines = [];
    for (let at = 0; at <= text.length;) { const end = text.indexOf('\n', at), stop = end < 0 ? text.length : end; lines.push({ start: at, end: stop, text: text.slice(at, stop), code: false, level: 0 }); at = stop + 1; }
    let fence = '', i = 0;
    // What a file says of itself before its text.
    if (lines[0].text === '---') { const end = lines.findIndex((l, n) => n && l.text === '---'); if (end > 0) { for (let n = 0; n <= end; n++) lines[n].code = true; i = end + 1; } }
    for (; i < lines.length; i++) {
        const l = lines[i], f = FENCE.exec(l.text);
        if (fence) { l.code = true; if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !l.text.slice(f[0].length).trim()) fence = ''; continue; }
        if (f) { fence = f[1]; l.code = true; continue; }
        const h = HEAD.exec(l.text);
        if (h) { l.level = h[1].length; l.title = h[2] || ''; }
    }
    return lineList(T, 0, text.length, blocks(T, lines, 0, lines.length));
}

const endOf = (l) => l.start + l.text.trimEnd().length;
const node = (lines, a, b, more) => ({ start: lines[a].start + /^\s*/.exec(lines[a].text)[0].length, end: endOf(lines[b - 1]), ...more });

// The lines from a to b as sections and what stands before them.
function blocks(T, lines, a, b) {
    const out = [];
    for (let i = a; i < b;) {
        const l = lines[i];
        if (!l.code && !l.text.trim()) { i++; continue; }
        let e = i + 1;
        if (l.level) {
            while (e < b && !(lines[e].level && lines[e].level <= l.level)) e++;
            const from = i, last = e;
            let z = e;
            while (z > i + 1 && !lines[z - 1].text.trim()) z--;
            out.push(node(lines, i, z, { kind: 'section', key: spaced(l.title), id: spaced(l.title), name: l.title, holes: () => { const at = endOf(lines[from]), to = endOf(lines[z - 1]); return [{ key: 'body', from: at, to, list: lineList(T, at, to, blocks(T, lines, from + 1, Math.min(z, last))) }]; } }));
            i = e;
            continue;
        }
        if (l.code) { while (e < b && lines[e].code && !(FENCE.test(lines[e - 1].text) && e - 1 > i)) e++; } else {
            const list = ENTRY.test(l.text);
            for (; e < b && !lines[e].level; e++) {
                const { text, code } = lines[e];
                if (text.trim()) { if (code && !list) break; continue; }
                // A list goes on after an empty line when what follows is in it.
                const next = lines.slice(e, b).find((x) => x.text.trim());
                if (!list || !next || next.level || !(ENTRY.test(next.text) || /^(?: {2,}|\t)/.test(next.text))) break;
            }
        }
        while (!lines[e - 1].text.trim()) e--;
        const from = i, to = e, said = T.text.slice(l.start, lines[e - 1].end), common = { key: spaced(said), name: named(said), weak: true };
        if (l.code) out.push(node(lines, i, e, { kind: 'code', ...common }));
        else if (ENTRY.test(l.text)) out.push(node(lines, i, e, { kind: 'list', ...common, holes: () => entries(T, lines, from, to) }));
        else if (e - i > 1 && RULE.test(lines[i + 1].text) && l.text.includes('|')) out.push(node(lines, i, e, { kind: 'table', ...common, key: spaced(l.text), weak: false, holes: () => rows(T, lines, from, to) }));
        else out.push(node(lines, i, e, { kind: 'paragraph', ...common }));
        i = e;
    }
    return out;
}

function entries(T, lines, a, b) {
    const deep = ENTRY.exec(lines[a].text)[1].length, starts = [], from = lines[a].start + deep, to = endOf(lines[b - 1]);
    for (let i = a; i < b; i++) { const m = !lines[i].code && ENTRY.exec(lines[i].text); if (m && m[1].length <= deep) starts.push(i); }
    const nodes = starts.map((s, n) => {
        let e = n + 1 < starts.length ? starts[n + 1] : b;
        while (!lines[e - 1].text.trim()) e--;
        const said = T.text.slice(lines[s].start, lines[e - 1].end).replace(ENTRY, ''), m = NAME.exec(said), id = m ? m[1] || m[2] || m[3] : '';
        return node(lines, s, e, { kind: 'entry', key: id || spaced(said), id, name: id || named(said), weak: !id });
    });
    return [{ key: 'entries', from, to, list: lineList(T, from, to, nodes) }];
}

function rows(T, lines, a, b) {
    if (b - a < 3) return [];
    const from = endOf(lines[a + 1]), to = endOf(lines[b - 1]);
    const nodes = lines.slice(a + 2, b).map((l, i) => { const id = spaced(l.text.trim().replace(/^\|/, '').split(/(?<!\\)\|/)[0]); return node(lines, a + 2 + i, a + 3 + i, { kind: 'row', key: id || spaced(l.text), id, name: id || named(l.text) }); });
    return [{ key: 'rows', from, to, list: lineList(T, from, to, nodes) }];
}
