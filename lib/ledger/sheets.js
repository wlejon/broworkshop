// lib/ledger/sheets.js: reports as a workbook whose amounts are formulas. The sheet Postings has
// every posting of the book; an account's cell sums it by account and day with SUMIFS, and a
// total adds its rows, so a posting or a day changed in the file changes the report there.
//
// A spreadsheet's numbers are binary: each formula rounds to the currency's digits, and the
// book stays what counts.

import { LedgerError, asNumber, digitsOf } from './money.js';
import { isCash } from './book.js';

const col = (n) => bro.sheet.columnName(n), dateOf = (iso) => new Date(`${iso}T00:00:00Z`), text = (s) => `"${String(s).replace(/"/g, '""')}"`;
const formatOf = (digits) => { const n = `#,##0${digits ? `.${'0'.repeat(digits)}` : ''}`; return `${n};[Red]-${n};-`; };
const HEAD = { bold: true, border: { bottom: 'thin' }, valign: 'bottom' };

/** The sheet of all postings. */
function putPostings(wb, book) {
    const s = wb.add('Postings'), rows = [['Date', 'Entry', 'Account', 'Amount', 'Currency', 'Booked', 'Cash', 'Payee', 'Note']];
    book.entries.forEach((e, i) => { const cash = e.postings.some((p) => isCash(book, p.account)) ? 'yes' : 'no'; for (const p of e.postings) rows.push([dateOf(e.date), i + 1, p.account, asNumber(p.amount, p.currency, book.units), p.currency, asNumber(book.booked(p, e.date), book.currency, book.units), cash, e.payee, e.note]); });
    s.setRows('A1', rows, { formulas: false });
    const n = Math.max(2, rows.length);
    s.style('A1:I1', HEAD); s.style(`A2:A${n}`, { format: 'yyyy-mm-dd' }); s.style(`D2:D${n}`, { format: '#,##0.00##' }); s.style(`F2:F${n}`, { format: formatOf(book.digits(book.currency)) });
    s.freeze('A2'); s.filter(`A1:I${n}`);
    for (const [c, w] of [['A', 11], ['B', 7], ['C', 34], ['D', 14], ['E', 9], ['F', 14], ['G', 6], ['H', 28], ['I', 40]]) s.column(c, w);
    return n;
}

function putReport(wb, report, last) {
    const { book } = report, s = wb.add(nameFor(wb, report.title)), digits = book.digits(book.currency), n = report.columns.length, TOP = 6, format = formatOf(digits), at = new Map(report.rows.map((r, i) => [r, TOP + i])), range = (c) => `Postings!$${c}$2:$${c}$${last}`;
    s.set('A1', { text: report.title }, { bold: true, size: 15 }).set('A2', { text: `${report.period}, in ${report.currency}` }, { color: '#5d656e' });
    report.columns.forEach((c, i) => {
        const k = col(i + 2);
        if (c.from) s.set(`${k}3`, dateOf(c.from), { format: 'yyyy-mm-dd', color: '#5d656e', align: 'right' });
        if (c.to) s.set(`${k}4`, dateOf(c.to), { format: 'yyyy-mm-dd', color: '#5d656e', align: 'right' });
        s.set(`${k}5`, { text: c.label }, { ...HEAD, align: 'right', wrap: true });
    });
    if (report.columns.some((c) => c.from)) s.set('A3', 'from', { color: '#5d656e' });
    if (report.columns.some((c) => c.to)) s.set('A4', 'to', { color: '#5d656e' });
    s.set('A5', { text: '' }, HEAD);
    // A day that is the column's own is read from above it, so that it can be changed there.
    const dayOf = (iso, c, i, row) => (iso === c[row === 3 ? 'from' : 'to'] ? `${col(i + 2)}$${row}` : `DATE(${+iso.slice(0, 4)},${+iso.slice(5, 7)},${+iso.slice(8, 10)})`);
    const sumOf = (q, c, i) => {
        const more = `${q.from ? `,${range('A')},">="&${dayOf(q.from, c, i, 3)}` : ''}${q.to ? `,${range('A')},"<="&${dayOf(q.to, c, i, 4)}` : ''}${q.cash ? `,${range('G')},"yes"` : ''}`, one = (a) => `SUMIFS(${range('F')},${range('C')},${text(a)}${more})`;
        return q.deep ? `(${one(q.account)}+${one(`${q.account}:*`)})` : one(q.account);
    };
    report.rows.forEach((r, j) => {
        const y = TOP + j;
        s.set(`A${y}`, { text: r.label }, { indent: r.depth });
        report.columns.forEach((c, i) => {
            const v = r.values[i], ref = `${col(i + 2)}${y}`, cell = (k) => `${col(k + 2)}${y}`;
            if (v === null || v === undefined) return;
            if (c.less) { s.set(ref, `=${cell(c.less[0])}-${cell(c.less[1])}`, { format }); return; }
            if (c.share) { s.set(ref, `=IF(${cell(c.share[1])}=0,"",${cell(c.share[0])}/${cell(c.share[1])})`, { format: '0%', align: 'right' }); return; }
            const extra = r.extra ? r.extra[i] : 0, terms = [];
            for (const q of (r.sums && r.sums[i]) || []) terms.push(`${r.sign * (q.minus ? -1 : 1) < 0 ? '-' : '+'}${sumOf(q, c, i)}`);
            for (const [p, k] of r.parts || []) if (at.has(p)) terms.push(`${k < 0 ? '-' : '+'}${col(i + 2)}${at.get(p)}`);
            if (c.all) terms.splice(0, terms.length, `+SUM(${col(2)}${y}:${col(c.all + 1)}${y})`);
            if (extra && terms.length) terms.push(`${extra < 0 ? '-' : '+'}${Math.abs(asNumber(extra, book.currency, book.units))}`);
            s.set(ref, terms.length ? `=ROUND(${terms.join('').replace(/^\+/, '')},${digits})` : asNumber(v, book.currency, book.units), { format });
        });
        if (r.kind === 'root' || r.kind === 'total') s.style(`A${y}:${col(n + 1)}${y}`, { bold: true, ...(r.kind === 'total' ? { border: { top: 'thin' } } : {}) });
    });
    report.notes.forEach((t, k) => s.set(`A${TOP + report.rows.length + 1 + k}`, { text: t }, { color: '#5d656e' }));
    s.column('A', Math.min(44, 6 + Math.max(...report.rows.map((r) => r.label.length + 2 * r.depth)))); s.column(`B:${col(n + 1)}`, 15);
    s.freeze('B6'); s.gridLines = false;
    return s;
}

/** A sheet's name: at most 31 characters, none twice. */
function nameFor(wb, title) { const base = title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 27); let name = base; for (let i = 2; wb.has(name); i++) name = `${base} ${i}`; return name; }

/** A loan's schedule; the sum, the rate and the payment are cells, the rest follows from them. */
function putLoan(wb, l, title, units) {
    const s = wb.add(nameFor(wb, title)), v = (x) => asNumber(x, l.currency, units), d = digitsOf(l.currency, units), format = formatOf(d), { live } = l;
    s.set('A1', { text: title }, { bold: true, size: 15 }).set('A2', { text: l.says }, { color: '#5d656e' });
    s.set('A3', 'Sum').set('B3', v(l.principal), { format }).set('C3', 'Percent a year').set('D3', +live.rate).set('E3', 'Payment').set('F3', l.payment === null ? null : v(l.payment), { format });
    s.setRows('A5', [['Payment', 'Date', 'Paid', 'Interest', 'Principal', 'Left']], { header: false }); s.style('A5:F5', HEAD);
    l.rows.forEach((r, i) => {
        const y = 6 + i, before = i ? `F${y - 1}` : 'B$3', end = i === l.rows.length - 1;
        s.set(`A${y}`, r.n).set(`B${y}`, dateOf(r.date), { format: 'yyyy-mm-dd' });
        // Interest by days, and loans that are not annuities, are given as they were worked out.
        const own = l.payment !== null && live.days === 'periods';
        s.set(`D${y}`, own ? `=ROUND(${before}*D$3/100/${live.per},${d})` : v(r.interest), { format }).set(`E${y}`, own ? (end ? `=${before}` : `=F$3-D${y}`) : v(r.principal), { format }).set(`C${y}`, `=D${y}+E${y}`, { format }).set(`F${y}`, `=ROUND(${before}-E${y},${d})`, { format });
    });
    const y = 6 + l.rows.length;
    s.set(`A${y}`, 'All'); for (const c of ['C', 'D', 'E']) s.set(`${c}${y}`, `=SUM(${c}6:${c}${y - 1})`, { format });
    s.style(`A${y}:F${y}`, { bold: true, border: { top: 'thin' } }); s.column('A:F', 15); s.freeze('A6'); s.gridLines = false;
}

function putForecast(wb, f) {
    const s = wb.add(nameFor(wb, 'Forecast')), v = (x) => asNumber(x, f.currency, f.units), format = formatOf(digitsOf(f.currency, f.units)), n = f.rows.length;
    s.set('A1', { text: 'Cash ahead' }, { bold: true, size: 15 }).set('A2', { text: `from ${f.on}, in ${f.currency}` }, { color: '#5d656e' });
    s.setRows('A5', [['Month', 'Low', 'Middle', 'High'], ...f.rows.map((r) => [{ text: r.month }, v(r.low), v(r.middle), v(r.high)])], { header: false });
    s.style('A5:D5', HEAD); s.style(`B6:D${5 + n}`, { format }); s.column('A:D', 15);
    f.notes.forEach((t, k) => s.set(`A${7 + n + k}`, { text: t }, { color: '#5d656e' }));
    s.chart({ type: 'line', data: `A5:D${5 + n}`, title: 'Cash at the end of each month', at: 'F5' });
}

/**
 * A workbook of reports: workbookOf(book, [balance(...), income(...)], { loans: { 'The van': loan(...) }, forecast }).
 * Its sheets are the reports in their order, then loans, the forecast and Postings.
 */
export function workbookOf(book, reports, { loans = {}, forecast = null } = {}) {
    if (!globalThis.bro || !bro.sheet) throw new LedgerError('Spreadsheets are written by bro.sheet, which is not here.');
    const wb = bro.sheet.create(), last = Math.max(2, 1 + book.entries.reduce((n, e) => n + e.postings.length, 0));
    for (const r of reports) putReport(wb, r, last);
    for (const k in loans) putLoan(wb, loans[k], k, book.units);
    if (forecast) putForecast(wb, forecast);
    putPostings(wb, book);
    // An empty workbook may begin with a sheet of its own.
    for (const s of wb.sheets.slice()) if (!s.range && wb.sheets.length > 1) wb.remove(s);
    [wb.active] = wb.sheets;
    if (book.title) wb.properties = { ...wb.properties, title: book.title };
    return wb;
}
export function saveSheets(book, reports, path, options) { workbookOf(book, reports, options).save(path); return path; }
