// lib/grid/format.js — values as cells show them, what is typed as values, and
// blocks of cells as tab-separated text and HTML.

import { detectDates, formatDate, parseISO } from '/lib/frame/dates.js';

export const NUMBERS = new Set(['number', 'int']);
/** A type of lib/frame as the grid names it. */
export const typeOf = (c) => ({ f64: 'number', f32: 'number', i32: 'int', bool: 'bool', date: c.day ? 'date' : 'datetime' })[c.type] || 'text';

const isDate = (v) => v instanceof Date;
const dateText = (ms, day) => (day ? formatDate(ms, true) : formatDate(ms).replace('T', ' ').replace(/(:00)?(\.\d+)?Z$/, ''));

/** How many decimals tell these numbers apart, at most `most`. */
export function decimalsOf(values, most = 4) {
    let d = 0;
    for (const v of values) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        while (d < most && Math.abs(v - Number(v.toFixed(d))) > Math.abs(v) * 1e-9 + 1e-12) d++;
        if (d === most) break;
    }
    return d;
}

/**
 * What writes a column's values: `format` is a function, an Excel number format
 * ('#,##0.00', '0%', 'yyyy-mm-dd'), or a number of decimals; without one numbers
 * have `decimals` and dates are ISO.
 */
export function writerOf(column) {
    const { format } = column;
    if (typeof format === 'function') return (v) => (v === null || v === undefined ? '' : String(format(v)));
    const plain = (v) => {
        if (v === null || v === undefined || v !== v) return '';
        // Read each time: an edit may give a column more decimals.
        const { type, decimals = 0 } = column, d = typeof format === 'number' ? format : decimals;
        if (typeof format === 'string' && (typeof v === 'number' || isDate(v))) return bro.sheet.format(v, format);
        if (typeof v === 'number') return Math.abs(v) >= 1e15 || (v !== 0 && Math.abs(v) < 1e-6) ? v.toExponential(3) : type === 'int' && typeof format !== 'number' ? String(v) : v.toFixed(d);
        if (isDate(v)) return dateText(+v, type === 'date');
        if (typeof v === 'boolean') return v ? 'yes' : 'no';
        return String(v);
    };
    if (typeof format !== 'string') return plain;
    // Number formats cost more than a lookup, and the same cells are drawn again and again.
    const kept = new Map();
    return (v) => {
        const k = isDate(v) ? +v : v;
        let s = kept.get(k);
        if (s === undefined) { if (kept.size > 20000) kept.clear(); kept.set(k, s = plain(v)); }
        return s;
    };
}

/** A value as it is put into the field to be changed: every digit of it. */
export function editText(v, column) {
    if (v === null || v === undefined || v !== v) return '';
    if (isDate(v)) return dateText(+v, column.type === 'date');
    if (typeof v === 'boolean') return v ? 'yes' : 'no';
    return String(v);
}

const YES = /^(yes|y|true|1|on|x)$/i, NO = /^(no|n|false|0|off)$/i;

/** A number as people write it, or NaN: "1,200.50", "$12", "(3)", "45%", "1 200", "−4". */
export function readNumber(text) {
    let s = text.trim().replace(/[\u2212\u2013]/g, '-').replace(/[\u00a0\u202f ]/g, '');
    const paren = /^\((.*)\)$/.exec(s), percent = /%$/.test(s);
    if (paren) s = '-' + paren[1];
    s = s.replace(/%$/, '').replace(/^([+-]?)[$\u20ac\u00a3\u00a5]/, '$1').replace(/[$\u20ac\u00a3\u00a5]$/, '');
    if (/^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) s = s.replace(/,/g, '');
    if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN;
    const v = Number(s);
    return percent ? v / 100 : v;
}

/** What was typed as the column's kind of value: `{ value }`, or `{ error }` that says what is wanted. Nothing is a missing value. */
export function readValue(text, column) {
    if (typeof column.parse === 'function') return column.parse(text);
    const s = text.trim(), { type } = column;
    if (s === '') return { value: null };
    if (NUMBERS.has(type)) {
        const v = readNumber(s);
        if (v !== v) return { error: `"${s}" is not a number` };
        if (type === 'int' && !column.loose && (!Number.isInteger(v) || Math.abs(v) > 2147483647)) return { error: `${column.label} holds whole numbers` };
        return { value: v };
    }
    if (type === 'bool') return YES.test(s) ? { value: true } : NO.test(s) ? { value: false } : { error: `"${s}" is neither yes nor no` };
    if (type === 'date' || type === 'datetime') {
        let ms = parseISO(s);
        if (ms !== ms) { const form = detectDates([s]); if (form && !form.ambiguous) ms = form.parse(s); }
        if (ms !== ms) return { error: `"${s}" is not a date; write 2025-03-31` };
        return { value: new Date(type === 'date' ? Math.floor(ms / 86400000) * 86400000 : ms) };
    }
    if (column.options && column.strict && !column.options.some((o) => String(o) === text)) return { error: `${column.label} is one of ${column.options.slice(0, 8).join(', ')}${column.options.length > 8 ? '...' : ''}` };
    return { value: text };
}

// --- blocks of cells ---------------------------------------------------------------------------

const quoted = (s) => (/["\t\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
export const toTSV = (rows) => rows.map((r) => r.map(quoted).join('\t')).join('\n');

/** Rows of tab-separated text as spreadsheets put it on the clipboard: cells with line ends or quotes in quotes, a last line end no row. */
export function fromTSV(text) {
    const rows = [[]], s = text.replace(/\r\n?/g, '\n');
    let i = 0;
    while (i <= s.length) {
        let cell = '';
        if (s[i] === '"') {
            // A quote that nothing closes was only a quote.
            let k = i + 1, inside = '';
            for (; k < s.length; k++) { if (s[k] !== '"') inside += s[k]; else if (s[k + 1] === '"') { inside += '"'; k++; } else break; }
            if (k < s.length && (k + 1 === s.length || s[k + 1] === '\t' || s[k + 1] === '\n')) { cell = inside; i = k + 1; }
            else { const m = /[\t\n]|$/.exec(s.slice(i)); cell = s.slice(i, i + m.index); i += m.index; }
        } else { let k = i; while (k < s.length && s[k] !== '\t' && s[k] !== '\n') k++; cell = s.slice(i, k); i = k; }
        rows[rows.length - 1].push(cell);
        if (i >= s.length) break;
        if (s[i] === '\n') { if (i + 1 === s.length) break; rows.push([]); }
        i++;
    }
    return rows;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (s) => s.replace(/[&<>"]/g, (c) => ESC[c]);
/** Rows of `{ text, right, bold }` or texts as an HTML table; the first `header` of them are headings. */
export function toHTML(rows, header = 0) {
    const cell = (c, tag) => { const o = typeof c === 'string' ? { text: c } : c, style = [o.right && 'text-align:right', o.bold && tag === 'td' && 'font-weight:bold'].filter(Boolean).join(';'); return `<${tag}${style ? ` style="${style}"` : ''}>${escape(o.text).replace(/\n/g, '<br>')}</${tag}>`; };
    return `<table>${rows.map((r, i) => `<tr>${r.map((c) => cell(c, i < header ? 'th' : 'td')).join('')}</tr>`).join('')}</table>`;
}
