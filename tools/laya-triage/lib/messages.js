// messages.js — messages out of a file, and the sorted ones as a table.

/** The rows of a CSV text; the separator is the one its first line has most of. */
export function csvRows(text) {
    const first = text.split('\n', 1)[0];
    const sep = [',', ';', '\t'].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
    const rows = [[]];
    let cell = '', quoted = false;
    const endCell = () => { rows[rows.length - 1].push(cell); cell = ''; };
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c !== '"') cell += c;
            else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
        } else if (c === '"' && !cell) quoted = true;
        else if (c === sep) endCell();
        else if (c === '\n') { endCell(); rows.push([]); } else if (c !== '\r') cell += c;
    }
    endCell();
    return rows.filter((r) => r.some((v) => v.trim()));
}

const BODY = /^(body|message|text|description|content|comment|feedback|review)s?$/i, SUBJECT = /^(subject|title|summary)$/i;

/** [{ subject, body }] of a table: its message column by name, else the one with the most words in it. */
function fromTable(text) {
    const rows = csvRows(text), head = rows[0].map((v) => v.trim());
    let body = head.findIndex((v) => BODY.test(v));
    const subject = head.findIndex((v) => SUBJECT.test(v)), named = body >= 0 || subject >= 0;
    if (body < 0) {
        const size = head.map((_, i) => (i === subject ? -1 : rows.slice(1).reduce((n, r) => n + (r[i] || '').length, 0)));
        body = size.indexOf(Math.max(...size));
    }
    return rows.slice(named ? 1 : 0).map((r) => ({ subject: (r[subject] || '').trim(), body: (r[body] || '').trim() }));
}

/** [{ subject, body }] of a text: apart by empty lines where it has them, else one on each line. */
function fromText(text) {
    const parts = /\n[ \t]*\n/.test(text.trim()) ? text.split(/\n(?:[ \t]*\n)+/) : text.split('\n');
    return parts.map((p) => ({ subject: '', body: p.trim() }));
}

export function readMessages(text, name) {
    text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    return (/\.(csv|tsv)$/i.test(name) ? fromTable(text) : fromText(text)).filter((m) => m.subject || m.body);
}

const cell = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** The table that is saved: a row each, a column for every mark. */
export function tableOf(rows, marks) {
    const lines = [['Pile', 'Subject', 'Message', ...marks], ...rows.map((r) => [r.pile, r.subject, r.body, ...marks.map((m) => (r.marks.includes(m) ? 'yes' : ''))])];
    return '\uFEFF' + lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
}
