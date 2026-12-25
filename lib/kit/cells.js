// cells.js — a small table one types into or pastes a spreadsheet's cells into,
// for the numbers behind a chart. It stands where a text area with
// comma-separated lines would: `value` is that text, and `input` events bubble
// from it as it is changed.
//
//     const table = cells({ value: 'year,sales\n2024,12', label: 'Data' });
//     table.addEventListener('input', () => draw(table.value));
//
// The first row holds the names of the columns. There is always an empty row
// and column to go on in; rows and columns left empty are not part of the value.
// Enter goes to the next row, to the column the row was begun in.

import { h } from './dom.js';

const MOST = 200;       // rows shown; what is after them stays as it is

/** The cells of a text: lines of commas, semicolons or tabs, with quotes. */
export function cellsOf(text) {
    const line = text.slice(0, (text.indexOf('\n') + 1 || text.length + 1) - 1), count = (c) => line.split(c).length;
    const by = ['\t', ';', ','].reduce((a, c) => (count(c) > count(a) ? c : a), ','), rows = [[]];
    for (let i = 0, cell = ''; i <= text.length; i++) {
        const c = text[i];
        if (c === '"' && !cell) {
            for (i++; i < text.length && (text[i] !== '"' || text[i + 1] === '"'); i++) {
                if (text[i] === '"') i++;
                cell += text[i];
            }
        } else if (c === by || c === '\n' || c === undefined) {
            rows.at(-1).push(cell);
            cell = '';
            if (c === '\n') rows.push([]);
        } else if (c !== '\r') cell += c;
    }
    return rows.filter((r) => r.some(Boolean));
}

/** Cells as comma-separated lines, without the rows and columns that are empty. */
export function textOf(rows) {
    const wide = Math.max(0, ...rows.map((r) => r.length)), kept = Array.from({ length: wide }, (_, c) => c).filter((c) => rows.some((r) => r[c]));
    const said = (v = '') => (/[",\n;\t]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    return rows.filter((r) => r.some(Boolean)).map((r) => kept.map((c) => said(r[c])).join(',')).join('\n');
}

/** Give a drop-down of columns the names there are now. A column that was only named anew stays chosen. */
export function columnsIn(select, names) {
    const list = ['', ...names], was = [...select.options].map((o) => o.value), { value } = select;
    if (was.join('\n') === list.join('\n')) return;
    select.replaceChildren(...list.map((c) => h('option', { value: c, text: c || '-' })));
    select.value = list.includes(value) ? value : (list.length === was.length && list[was.indexOf(value)]) || '';
}

export function cells({ value = '', label = 'Table' } = {}) {
    const body = h('tbody'), more = h('div.more'), el = h('div.k-cells', { role: 'group', 'aria-label': label }, h('table', null, body), more);
    let rows = [], text = '', wide = 0, home = 0;
    const at = (r, c) => body.rows[r]?.cells[c]?.firstChild;
    const place = (input) => ({ r: input.closest('tr').rowIndex, c: input.closest('td').cellIndex });
    const looks = (input) => input.classList.toggle('num', /^\s*[-+]?[\d.,]*\d\s*%?$/.test(input.value));

    const cell = (r, c) => {
        const input = h('input', { type: 'text', value: rows[r]?.[c] || '', spellcheck: false, 'aria-label': `${rows[0]?.[c] || `Column ${c + 1}`}, ${r ? `row ${r}` : 'name'}` });
        looks(input);
        return h('td', null, input);
    };
    /** As many cells as there is something in, and one more each way. */
    const grow = () => {
        const need = Math.max(1, ...rows.map((r) => r.length)) + 1, high = Math.min(rows.length, MOST) + (rows.length < MOST ? 1 : 0);
        for (let r = 0; r < body.rows.length; r++) for (let c = body.rows[r].cells.length; c < need; c++) body.rows[r].append(cell(r, c));
        wide = Math.max(wide, need);
        while (body.rows.length < high) body.append(h('tr', null, Array.from({ length: wide }, (_, c) => cell(body.rows.length, c))));
    };
    const put = (r, c, v) => {
        while (rows.length <= r) rows.push([]);
        while (rows[r].length <= c) rows[r].push('');
        rows[r][c] = v;
    };
    const go = (r, c) => {
        const to = at(r, c);
        to?.focus();
        to?.select();
        return !!to;
    };

    el.addEventListener('input', (e) => {
        const { r, c } = place(e.target);
        put(r, c, e.target.value);
        text = null;
        looks(e.target);
        grow();
    });
    el.addEventListener('paste', (e) => {
        const said = e.clipboardData?.getData('text/plain') || '';
        if (!/[\t\n]/.test(said.trim())) return;
        e.preventDefault();
        const { r, c } = place(e.target);
        cellsOf(said).forEach((line, i) => line.forEach((v, j) => put(r + i, c + j, v)));
        text = null;
        show();
        go(r, c);
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    el.addEventListener('mousedown', (e) => { if (e.target.matches('input')) home = place(e.target).c; });
    el.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
        const { r, c } = place(e.target), { selectionStart: from, selectionEnd: to, value: now } = e.target, all = from === 0 && to === now.length;
        const moved = e.key === 'Enter' ? go(r + (e.shiftKey ? -1 : 1), home) : e.shiftKey ? false
            : e.key === 'ArrowDown' ? go(r + 1, c) : e.key === 'ArrowUp' ? go(r - 1, c)
            : e.key === 'ArrowLeft' && (all || to === 0) ? go(r, c - 1) : e.key === 'ArrowRight' && (all || from === now.length) ? go(r, c + 1) : false;
        if (moved || e.key === 'Enter') e.preventDefault();
        if (moved && e.key !== 'Enter') home = place(document.activeElement).c;
    });

    const show = () => {
        body.replaceChildren();
        wide = 0;
        grow();
        more.textContent = rows.length > MOST ? `and ${(rows.length - MOST).toLocaleString('en')} rows more` : '';
    };
    Object.defineProperty(el, 'value', {
        get: () => text ?? textOf(rows),
        set(v) {
            text = String(v ?? '');
            rows = cellsOf(text);
            show();
        },
    });
    el.focus = () => go(0, 0);
    el.value = value;
    return el;
}
