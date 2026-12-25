// snippets.js — text with places to fill in, in the form that VS Code and language
// servers have: $1, ${1:text}, ${1|a,b|}, $TM_FILENAME, ${NAME:else} and
// ${NAME/expression/format/flags}. Tab goes from place to place.

import * as motion from './motion.js';
import { indentText } from './structure.js';

const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const pascal = (s) => (s.match(/[a-z0-9]+/gi) || []).map((w) => upper(w)).join('');
const CASES = {
    upcase: (s) => s.toUpperCase(), downcase: (s) => s.toLowerCase(), capitalize: upper,
    pascalcase: pascal, camelcase: (s) => { const p = pascal(s); return p.charAt(0).toLowerCase() + p.slice(1); },
};

/** The text a transform's format makes of a match: $1, ${1:/upcase}, ${1:+if}, ${1:?if:else}, ${1:-else}. */
function formatted(format, m) {
    return format.replace(/\\([\\$}/nt])|\$(\d+)|\$\{(\d+)(?::(?:\/(\w+)|\+([^}]*)|\?([^:}]*):([^}]*)|-?([^}]*)))?\}/g, (all, esc, n, k, way, then, yes, no, other) => {
        if (esc) return esc === 'n' ? '\n' : esc === 't' ? '\t' : esc;
        const had = m[Number(n ?? k)] || '';
        if (way !== undefined) return CASES[way] ? CASES[way](had) : had;
        if (then !== undefined) return had ? then : '';
        if (yes !== undefined) return had ? yes : no;
        return had || other || '';
    });
}

/**
 * A snippet's text and its stops: 'for (${1:i}) { $0 }' → { text, stops: [{ n, from, to }] }.
 * `resolve(name)` gives a variable: a text, or undefined for one that is not known.
 */
export function parseSnippet(source, resolve = () => '') {
    const stops = [];
    let text = '', i = 0;
    // One of the parts of /expression/format/flags; in a format ${ } may hold a slash.
    const part = (format) => {
        let s = '';
        for (i++; i < source.length && source[i] !== '/'; i++) {
            if (source[i] === '\\' && i + 1 < source.length) { s += source[i + 1] === '/' ? '/' : source[i] + source[i + 1]; i++; continue; }
            if (format && source[i] === '$' && source[i + 1] === '{') { const end = source.indexOf('}', i); if (end > 0) { s += source.slice(i, end); i = end; } }
            s += source[i];
        }
        return s;
    };
    const transform = (value) => {
        const re = part(false), format = part(true);
        let flags = '';
        for (i++; i < source.length && source[i] !== '}'; i++) flags += source[i];
        if (value === null) return '';
        try { return value.replace(new RegExp(re, flags.replace(/[^gimsu]/g, '')), (...m) => formatted(format, m.slice(0, m.findIndex((x) => typeof x === 'number')))); } catch { return value; }
    };
    const read = (until) => {
        while (i < source.length && source[i] !== until) {
            const c = source[i];
            if (c === '\\' && i + 1 < source.length) { text += source[i + 1]; i += 2; continue; }
            const m = c === '$' ? /^\$(?:(\d+)|\{(\d+)|([A-Za-z_]\w*)|\{([A-Za-z_]\w*))/.exec(source.slice(i, i + 80)) : null;
            if (!m) { text += c; i++; continue; }
            i += m[0].length;
            const start = text.length, n = m[1] ?? m[2], name = m[3] ?? m[4], value = name ? resolve(name) : null;
            if (m[0][1] !== '{') { if (name) text += value ?? name; } else {
                if (source[i] === '/') text += transform(name ? value ?? '' : null);
                else if (source[i] === ':') {
                    i++;
                    read('}');
                    if (value) { text = text.slice(0, start) + value; while (stops.length && stops[stops.length - 1].to > start) stops.pop(); }
                } else {
                    if (name) text += value ?? name;
                    if (source[i] === '|') { const end = source.indexOf('|}', i + 1); text += source.slice(i + 1, end < 0 ? source.length : end).split(',')[0]; i = end < 0 ? source.length : end + 1; }
                    while (i < source.length && source[i] !== '}') i++;
                }
                i++;
            }
            if (n !== undefined) stops.push({ n: Number(n), from: start, to: text.length });
        }
    };
    read('');
    return { text, stops: stops.sort((a, b) => (a.n || 1e9) - (b.n || 1e9)) };
}

const two = (n) => String(n).padStart(2, '0');
const random = (digits, base) => Array.from({ length: digits }, () => Math.floor(Math.random() * base).toString(base)).join('');

/** What the variables of a snippet are in an editor, as the function parseSnippet takes. */
export function variables(ed, clipboard = '') {
    const { doc } = ed, pos = ed.main.head, now = new Date();
    const file = String(ed.path || '').replace(/\\/g, '/'), name = file.split('/').pop(), folder = String(ed.options.folder || '').replace(/\\/g, '/').replace(/\/$/, '');
    const inside = folder && file.toLowerCase().startsWith(folder.toLowerCase() + '/');
    const comments = () => ed.hl.languageAt(doc.lineOf(pos)).comments;
    const date = (options) => now.toLocaleDateString('en-US', options);
    const known = {
        TM_SELECTED_TEXT: () => doc.slice(motion.from(ed.main), motion.to(ed.main)),
        TM_CURRENT_LINE: () => doc.line(doc.lineOf(pos)),
        TM_CURRENT_WORD: () => { const w = motion.wordAt(doc, pos); return doc.slice(w.from, w.to).trim(); },
        TM_LINE_INDEX: () => String(doc.lineOf(pos)), TM_LINE_NUMBER: () => String(doc.lineOf(pos) + 1),
        TM_FILENAME: () => name, TM_FILENAME_BASE: () => name.replace(/(.)\.[^.]*$/, '$1'),
        TM_FILEPATH: () => file, TM_DIRECTORY: () => file.split('/').slice(0, -1).join('/'),
        RELATIVE_FILEPATH: () => (inside ? file.slice(folder.length + 1) : file),
        WORKSPACE_NAME: () => folder.split('/').pop(), WORKSPACE_FOLDER: () => folder,
        CLIPBOARD: () => clipboard, CURSOR_INDEX: () => String(ed.mainIndex), CURSOR_NUMBER: () => String(ed.mainIndex + 1),
        CURRENT_YEAR: () => String(now.getFullYear()), CURRENT_YEAR_SHORT: () => String(now.getFullYear()).slice(-2),
        CURRENT_MONTH: () => two(now.getMonth() + 1), CURRENT_MONTH_NAME: () => date({ month: 'long' }), CURRENT_MONTH_NAME_SHORT: () => date({ month: 'short' }),
        CURRENT_DATE: () => two(now.getDate()), CURRENT_DAY_NAME: () => date({ weekday: 'long' }), CURRENT_DAY_NAME_SHORT: () => date({ weekday: 'short' }),
        CURRENT_HOUR: () => two(now.getHours()), CURRENT_MINUTE: () => two(now.getMinutes()), CURRENT_SECOND: () => two(now.getSeconds()),
        CURRENT_SECONDS_UNIX: () => String(Math.floor(now / 1000)),
        CURRENT_TIMEZONE_OFFSET: () => { const m = -now.getTimezoneOffset(), a = Math.abs(m); return (m < 0 ? '-' : '+') + two(Math.floor(a / 60)) + ':' + two(a % 60); },
        RANDOM: () => random(6, 10), RANDOM_HEX: () => random(6, 16),
        UUID: () => `${random(8, 16)}-${random(4, 16)}-4${random(3, 16)}-${'89ab'[Math.floor(Math.random() * 4)]}${random(3, 16)}-${random(12, 16)}`,
        LINE_COMMENT: () => comments().line || '', BLOCK_COMMENT_START: () => (comments().block || [''])[0], BLOCK_COMMENT_END: () => (comments().block || ['', ''])[1],
    };
    return (key) => (Object.prototype.hasOwnProperty.call(known, key) ? known[key]() : undefined);
}

/** Put a snippet in place of [a, b); Tab then goes from stop to stop. One that wants the clipboard is a promise. */
export function insertSnippet(ed, source, a = motion.from(ed.main), b = motion.to(ed.main), clipboard = null) {
    if (clipboard === null && /\$\{?CLIPBOARD\b/.test(source)) {
        const { doc } = ed, { version } = doc;
        return Promise.resolve(navigator.clipboard.readText()).catch(() => '').then((text) => { if (ed.doc === doc && doc.version === version) insertSnippet(ed, source, a, b, text || ''); });
    }
    const lead = /^[ \t]*/.exec(ed.doc.line(ed.doc.lineOf(a)))[0], one = indentText(ed.indent.size, ed.indent);
    const { text, stops } = parseSnippet(source.replace(/\r\n?/g, '\n').replace(/\n(\t*)/g, (m, tabs) => '\n' + lead + one.repeat(tabs.length)), variables(ed, (clipboard || '').replace(/\r\n?/g, '\n')));
    ed.edit([{ from: a, to: b, text }], { select: motion.caret(a + text.length) });
    endSnippet(ed);
    if (!stops.length) return;
    // The last stop is after the snippet when it does not say where.
    if (!stops.some((s) => s.n === 0)) stops.push({ n: 0, from: text.length, to: text.length });
    ed.snippet = { at: -1, numbers: [...new Set(stops.map((s) => s.n))], point: stops.every((s) => s.n || s.from === s.to) };
    ed.setMarks('snippet', stops.map((s) => ({ n: s.n, from: a + s.from, to: a + s.to, keep: true, box: 'guideActive', fill: 'word' })));
    nextStop(ed, 1);
}

export function nextStop(ed, by) {
    const { snippet } = ed;
    const stops = ed.marks.get('snippet');
    if (!snippet || !stops) return false;
    snippet.at += by;
    if (snippet.at < 0) { snippet.at = 0; return true; }
    const n = snippet.numbers[snippet.at];
    const here = stops.filter((m) => m.n === n);
    if (here.length) ed.select(here.map((m) => ({ anchor: n === 0 && snippet.point ? m.to : m.from, head: m.to })), { main: 0 });
    if (n === 0 || snippet.at >= snippet.numbers.length - 1) endSnippet(ed);
    return true;
}

export function endSnippet(ed) {
    if (!ed.snippet) return false;
    ed.snippet = null;
    ed.setMarks('snippet', []);
    return true;
}
