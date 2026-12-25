// apps/sheet/print.js — sheets as a PDF: each a table, its first rows repeated on
// every page, with its charts after it.

import { chartFigure } from './charts.js';
import { inRange, readRange } from './refs.js';
import { dressed } from './rules.js';

const px = (chars) => Math.round(chars * 7 + 5), CSS_ALIGN = { middle: 'middle', top: 'top', bottom: 'bottom' };
const lineOf = (b) => { if (!b) return ''; const o = typeof b === 'object' ? b : { style: b === true ? 'thin' : b }, w = { medium: 1.5, thick: 2.5, double: 3 }[o.style] || 0.75, kind = /dash/.test(o.style) ? 'dashed' : /dot/.test(o.style) ? 'dotted' : o.style === 'double' ? 'double' : 'solid'; return `${w}px ${kind} ${o.color || '#333'}`; };

const ruler = document.createElement('canvas').getContext('2d');
/** Whether a cell has nothing in it and looks like nothing. */
const bare = (sheet, r, c) => { const cell = sheet.cell(r + 1, c + 1), s = cell.style || {}; return cell.value === null && !s.fill && !s.border; };

/** A sheet as an HTML table of what it shows. */
function tableOf(sheet, lines) {
    const rows = sheet.rowCount, cols = sheet.columnCount, merges = sheet.merges.map(readRange).filter(Boolean), table = document.createElement('table');
    const wide = Array.from({ length: cols }, (_, c) => { const o = sheet.column(c + 1) || {}; return o.hidden ? 0 : px(o.width || 9); }), frozen = sheet.frozen ? readRange(String(sheet.frozen)) : null, top = frozen ? frozen.r0 : 0;
    table.style.cssText = `border-collapse:collapse;table-layout:fixed;width:${wide.reduce((a, b) => a + b, 0)}px;font:11px system-ui,sans-serif;color:#1a1d23;`;
    const group = document.createElement('colgroup');
    for (const w of wide) if (w) { const c = document.createElement('col'); c.style.width = w + 'px'; group.append(c); }
    const head = document.createElement('thead'), body = document.createElement('tbody');
    table.append(group, head, body);
    for (let r = 0; r < rows; r++) {
        const row = sheet.row(r + 1) || {};
        if (row.hidden) continue;
        const tr = document.createElement('tr');
        if (row.height) tr.style.height = `${row.height * 1.333}px`;
        for (let c = 0; c < cols; c++) {
            if (!wide[c]) continue;
            const m = merges.find((q) => inRange(q, r, c));
            if (m && (m.r0 !== r || m.c0 !== c)) continue;
            const cell = sheet.cell(r + 1, c + 1), v = cell.value, x = dressed(sheet, r, c, cell.style || {}), s = x.style, td = document.createElement('td'), b = s.border;
            if (m) { td.colSpan = m.c1 - m.c0 + 1; td.rowSpan = m.r1 - m.r0 + 1; }
            td.textContent = x.only ? '' : cell.text;
            // A text that is too long goes on over the empty cells beside it, as on the screen.
            if (!m && typeof v === 'string' && !s.wrap && !s.align && !x.only) {
                ruler.font = `${s.italic ? 'italic ' : ''}${s.bold ? '600 ' : ''}${s.size || 11}px system-ui, sans-serif`;
                const needs = ruler.measureText(cell.text).width + 10; let to = c;
                for (let has = wide[c]; has < needs && to + 1 < cols && bare(sheet, r, to + 1) && !merges.some((q) => inRange(q, r, to + 1)); to++) has += wide[to + 1];
                if (to > c) { td.colSpan = to - c + 1; c = to; }
            }
            const css = ['padding:2px 4px', 'overflow:hidden', `text-align:${s.align || (typeof v === 'number' || v instanceof Date ? 'right' : typeof v === 'boolean' ? 'center' : 'left')}`, `vertical-align:${CSS_ALIGN[s.valign] || 'bottom'}`, `white-space:${s.wrap ? 'pre-wrap' : 'nowrap'}`];
            if (lines) css.push('border:0.5px solid #d9dce2');
            if (b) for (const k of ['left', 'right', 'top', 'bottom']) { const l = lineOf(typeof b === 'object' && ('left' in b || 'right' in b || 'top' in b || 'bottom' in b) ? b[k] : b); if (l) css.push(`border-${k}:${l}`); }
            if (s.fill) css.push(`background:${s.fill}`); if (s.color) css.push(`color:${s.color}`);
            if (x.bar) css.push(`background:linear-gradient(to right, transparent ${x.bar.at * 100}%, ${x.bar.color} ${x.bar.at * 100}%, ${x.bar.color} ${(x.bar.at + x.bar.size) * 100}%, transparent ${(x.bar.at + x.bar.size) * 100}%)`);
            if (s.bold) css.push('font-weight:600'); if (s.italic) css.push('font-style:italic'); if (s.size && s.size !== 11) css.push(`font-size:${s.size}px`);
            if (s.underline || s.strike) css.push(`text-decoration:${s.underline ? 'underline' : ''} ${s.strike ? 'line-through' : ''}`);
            td.style.cssText = css.join(';'); tr.append(td);
        }
        (r < top ? head : body).append(tr);
    }
    return { table, width: wide.reduce((a, b) => a + b, 0) };
}

/** The workbook, or one sheet of it, as a PDF: written to `path`, or its bytes. Wide sheets lie on their side and are made small enough to go in. */
export function printBook(book, { path, only = null, size = 'A4', title = 'Workbook', lines = false } = {}) {
    const sheets = only ? [only] : book.sheets.filter((s) => s.state === 'visible' && (s.rowCount || s.charts.length)), page = document.createElement('div'), made = sheets.map((s) => ({ s, ...tableOf(s, lines) }));
    const widest = Math.max(...made.map((m) => m.width), 1), across = widest > 720, room = across ? 1010 : 700;
    page.style.cssText = `position:absolute;left:-20000px;top:0;width:${room}px;background:#fff;color:#1a1d23;`;
    made.forEach(({ s, table, width }, i) => {
        const part = document.createElement('section'), h = document.createElement('h2');
        h.textContent = s.name; h.style.cssText = 'font:600 15px system-ui,sans-serif;margin:0 0 8px;'; if (i) part.style.breakBefore = 'page';
        if (width > room) table.style.zoom = String(room / width);
        part.append(h, table);
        for (const c of s.charts) { const f = chartFigure(c); if (!f) continue; const box = document.createElement('div'); box.style.cssText = 'margin-top:14px;break-inside:avoid;'; box.append(f.element); part.append(box); }
        page.append(part);
    });
    document.body.append(page);
    try { return bro.pdf.print(page, { size, landscape: across, margins: 40, title, ...(path ? { path } : {}) }); } finally { page.remove(); }
}