// markup.js — HTML and Markdown put right as far as that changes nothing of what they show: spaces at
// the ends of lines, more than one empty line, the indentation of HTML's tags, and the
// scripts and styles in it by their own rules.

import { indentText } from '../structure.js';
import { layout, widthOf } from './layout.js';
import { tokensOf } from './tokens.js';

const TAG = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[!?][^>]*>|<(\/?)([A-Za-z][^\s>/]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const KEPT = new Set(['script', 'style', 'pre', 'textarea']);

// HTML as pieces: { type, name, start, end, attributes }, type 'open', 'close', 'single', 'text' or 'kept' (what is inside a script, a pre).
// `parent` is the open piece it is in. null when the tags do not close each other: then nothing says what is in what.
function pieces(text) {
    const out = [], stack = [];
    let pos = 0, whole = true;
    const add = (type, start, end, more) => { const p = { type, start, end, parent: stack[stack.length - 1] || null, ...more }; out.push(p); return p; };
    // Without the spaces around it.
    const words = (type, a, b) => { while (a < b && /\s/.test(text[a])) a++; while (b > a && /\s/.test(text[b - 1])) b--; if (b > a) add(type, a, b); };
    TAG.lastIndex = 0;
    for (let m = TAG.exec(text); m; m = TAG.exec(text)) {
        words('text', pos, m.index);
        pos = m.index + m[0].length;
        if (!m[2]) { add('single', m.index, pos, { quiet: true }); continue; }
        const name = m[2].toLowerCase();
        if (m[1]) {
            const open = stack.pop();
            if (!open || open.name !== name) { whole = false; if (open) stack.push(open); }
            add('close', m.index, pos, { name, open });
        } else if (VOID.has(name) || m[3].endsWith('/')) add('single', m.index, pos, { name });
        else {
            const p = add('open', m.index, pos, { name, attributes: m[3] });
            stack.push(p);
            if (!KEPT.has(name)) continue;
            const end = new RegExp(`</${name}\\s*>`, 'gi');
            end.lastIndex = pos;
            const e = end.exec(text);
            if (!e) return { list: out, whole: false, end: pos };
            if (name === 'pre' || name === 'textarea') { if (e.index > pos) add('kept', pos, e.index); } else words('kept', pos, e.index);
            pos = TAG.lastIndex = e.index;
        }
    }
    words('text', pos, text.length);
    return { list: out, whole: whole && !stack.length, end: text.length };
}

const JS = /^(?:|module|(?:text|application)\/(?:javascript|ecmascript|x-javascript))$/i, JSON_TYPE = /^(?:importmap|speculationrules|application\/(?:\w+\+)?json)$/i;

export function html(text, { indent }) {
    const edits = [], { list, whole, end } = pieces(text), put = (from, to, next) => { if (text.slice(from, to) !== next) edits.push({ from, to, text: next }); };
    let before = null, line = { old: 0, now: 0 };
    for (const [i, p] of list.entries()) {
        const from = before ? before.end : 0, gap = text.slice(from, p.start), lines = gap.split('\n').length - 1, fixed = p.type === 'kept' && p.parent && /^(?:pre|textarea)$/.test(p.parent.name) || before && before.type === 'kept' && !gap;
        if (!fixed && (!before || lines) && /^[ \t\n]*$/.test(gap)) {
            const space = gap.slice(gap.lastIndexOf('\n') + 1), was = widthOf(space, indent.size), { parent } = p, moved = (r) => Math.max(0, was + (r ? r.now - r.old : 0));
            let now = was;
            if (whole) {
                if (p.type === 'close') now = p.open.first && p.open.last ? p.open.line.now : moved(p.open.line);
                else if (p.type === 'kept') now = moved(parent.line);
                else if (!parent) now = p.type === 'text' || (before && before.type === 'text') ? moved(null) : 0;
                // What is right in <html> stands either way. After words come words: they are laid out by their author.
                else if (parent.name !== 'html' && parent.last && (before === parent || (p.type !== 'text' && before.type !== 'text'))) now = parent.line.now + indent.size;
                else now = moved(parent.child || parent.line);
            }
            line = { old: was, now };
            if (parent && p.type !== 'close') parent.child = line;
            put(from, p.start, '\n'.repeat(before ? Math.min(lines, 2) : 0) + (now === was ? space : indentText(now, indent)));
            p.first = true;
        }
        p.line = line;
        const by = line.now - line.old, next = list[i + 1];
        if (p.type === 'open') p.last = !next || text.slice(p.end, next.start).includes('\n');
        if (p.type === 'text') blanks(p.start, p.end, by);
        else if (p.type === 'open' || p.type === 'single') { if (by) inside(p.start, p.end, by, !!p.name); } else if (p.type === 'kept' && /^(?:script|style)$/.test(p.parent.name)) inner(p, by);
        before = p;
    }
    if (end === text.length) put(before ? before.end : 0, text.length, before ? '\n' : '');
    return edits.sort((a, b) => a.from - b.from);

    // Lines of words: no spaces at their ends, one empty line at most.
    function blanks(a, b, by) {
        const re = /[ \t]*\n[ \t\n]*/g;
        re.lastIndex = a;
        for (let m = re.exec(text); m && m.index < b; m = re.exec(text)) {
            const own = m[0].slice(m[0].lastIndexOf('\n') + 1), n = m[0].split('\n').length - 1;
            put(m.index, m.index + m[0].length, '\n'.repeat(Math.min(n, 2)) + (by ? indentText(Math.max(0, widthOf(own, indent.size) + by), indent) : own));
        }
    }

    // The other lines of a tag or a comment go along with the first; not those inside the value of an attribute.
    function inside(a, b, by, quotes) {
        let quote = '';
        for (let k = a; k < b; k++) {
            const c = text[k];
            if (quote) { if (c === quote) quote = ''; continue; }
            if (quotes && (c === '"' || c === "'")) quote = c;
            if (c !== '\n') continue;
            const own = /^[ \t]*/.exec(text.slice(k + 1, b))[0];
            if (text[k + 1 + own.length] !== '\n') put(k + 1, k + 1 + own.length, indentText(Math.max(0, widthOf(own, indent.size) + by), indent));
        }
    }

    // A script or a style. One that begins beside its tag, or that cannot be read, is left as it is: its lines may be in a template.
    function inner(p, by) {
        const { name, attributes: given } = p.parent, type = (/\btype\s*=\s*["']?([^"'\s>]*)/i.exec(given) || ['', ''])[1];
        const language = name === 'style' ? (!type || /css/i.test(type) ? 'css' : '') : JS.test(type) ? 'javascript' : JSON_TYPE.test(type) ? 'json' : '';
        if (!p.first) return;
        const body = text.slice(p.start, p.end);
        let own = null;
        if (language) try { own = layout(body, tokensOf(body, language), language, { indent, base: line.now, old: line.old }); } catch { /* left as it is */ }
        // Its first line does not move alone.
        if (!own) { if (by) edits.pop(); return; }
        for (const e of own) edits.push({ from: e.from + p.start, to: e.to + p.start, text: e.text });
    }
}

const FENCE = /^\s*(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}|~{3,})(.*)$/, RAW = /<(pre|textarea|script|style)\b/i;

export function markdown(text) {
    const edits = [], rows = text.split('\n');
    let at = 0, fence = '', raw = '', comment = false, empty = 0, first = 0, seen = false, front = rows[0].trimEnd() === '---' && rows.indexOf('---', 1) > 0;
    rows.forEach((row, i) => {
        const start = at, blank = !row.trim();
        at += row.length + 1;
        if (front) { if (i && row.trimEnd() === '---') front = false; seen = true; return; }
        if (fence) { const m = FENCE.exec(row); if (m && m[1].startsWith(fence) && !m[2].trim()) fence = ''; return; }
        if (raw) { if (row.toLowerCase().includes(`</${raw}`)) raw = ''; return; }
        if (blank && !comment) { if (!empty++) first = start; return; }
        // Empty lines before an indented line may be part of the code that it is.
        if (empty && !/^(?: {4}|\t)/.test(row)) { const next = seen ? '\n' : ''; if (text.slice(first, start) !== next) edits.push({ from: first, to: start, text: next }); }
        empty = 0;
        seen = true;
        if (comment) { comment = !row.includes('-->'); return; }
        const m = FENCE.exec(row);
        if (m && !(m[1][0] === '`' && m[2].includes('`'))) { [, fence] = m; return; }
        if (row.lastIndexOf('<!--') > row.lastIndexOf('-->') && !/`[^`]*<!--[^`]*`/.test(row)) { comment = true; return; }
        const kept = RAW.exec(row.replace(/`[^`]*`/g, ''));
        if (kept) { const name = kept[1].toLowerCase(); if (!row.toLowerCase().includes(`</${name}`)) raw = name; return; }
        // Two spaces at the end are a line break, where a line follows.
        const end = row.trimEnd(), broken = /[^\s] {2,}$/.test(row) && rows[i + 1] !== undefined && rows[i + 1].trim() && !/^ {0,3}#{1,6}\s/.test(row);
        if (!broken && end.length < row.length && !/^(?: {4}|\t)/.test(row)) edits.push({ from: start + end.length, to: start + row.length, text: '' });
        const title = /^( {0,3}#{1,6})([ \t]{2,}|\t)(?=\S)/.exec(row);
        if (title) edits.push({ from: start + title[1].length, to: start + title[0].length, text: ' ' });
    });
    if (fence || raw || comment || front) return edits.sort((a, b) => a.from - b.from);
    // One line end at the end.
    const last = text.trimEnd().length, tail = seen ? '\n' : '';
    const kept = edits.filter((e) => e.to <= last);
    if (text.slice(last) !== tail) kept.push({ from: last, to: text.length, text: tail });
    return kept.sort((a, b) => a.from - b.from);
}
