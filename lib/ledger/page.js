// lib/ledger/page.js: paper: an invoice as a page, and any report's pages, printed by bro.pdf.

import { plain, decimal, fraction } from './money.js';
import { escape } from './xml.js';
import { isCredit, statusOf, totalsOf } from './documents.js';

export const PAPER_CSS = `
.ledger-page { box-sizing: border-box; width: 672px; background: #ffffff; color: #1c1f23; font: 13px/1.45 system-ui, "Segoe UI", "Helvetica Neue", Arial, sans-serif; }
.ledger-page * { box-sizing: border-box; }
.ledger-page h1 { font-size: 26px; line-height: 1.2; font-weight: 600; margin: 0; }
.ledger-page h2 { font-size: 15px; font-weight: 600; margin: 26px 0 6px; }
.ledger-page p { margin: 0 0 6px; }
.ledger-page table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.ledger-page th { font-weight: 600; font-size: 11px; color: #5d656e; text-align: left; padding: 5px 8px 5px 0; border-bottom: 1px solid #1c1f23; vertical-align: bottom; }
.ledger-page td { padding: 5px 8px 5px 0; border-bottom: 1px solid #e3e6e9; vertical-align: top; }
.ledger-page tr { break-inside: avoid; }
.ledger-page .n { text-align: right; padding-right: 0; padding-left: 12px; white-space: nowrap; }
.ledger-page .dim { color: #5d656e; }
.ledger-page .small { font-size: 11.5px; }
.ledger-page .total td { font-weight: 600; border-bottom: 0; border-top: 1px solid #1c1f23; }
.ledger-page .head td { font-weight: 600; border-bottom: 0; padding-top: 12px; }
.ledger-page figure { margin: 10px 0 0; break-inside: avoid; }
.ledger-invoice .top { display: flex; justify-content: space-between; gap: 32px; padding-bottom: 22px; border-bottom: 3px solid var(--accent, #1f4e79); }
.ledger-invoice .from { font-size: 17px; font-weight: 600; color: var(--accent, #1f4e79); }
.ledger-invoice .who { text-align: right; font-size: 11.5px; color: #5d656e; }
.ledger-invoice .facts { display: flex; justify-content: space-between; gap: 32px; margin: 26px 0 28px; }
.ledger-invoice .to { font-size: 14px; }
.ledger-invoice .facts table { width: auto; }
.ledger-invoice .facts td { border: 0; padding: 1px 0 1px 18px; }
.ledger-invoice .facts td:first-child { padding-left: 0; }
.ledger-invoice .sums { display: flex; justify-content: flex-end; margin-top: 14px; break-inside: avoid; }
.ledger-invoice .sums table { width: 330px; }
.ledger-invoice .sums td { border: 0; padding: 3px 0; }
.ledger-invoice .sums .due td { border-top: 2px solid var(--accent, #1f4e79); font-size: 16px; font-weight: 600; padding-top: 8px; }
.ledger-invoice .pay { margin-top: 30px; padding: 14px 16px; background: #f3f5f7; break-inside: avoid; }
`;

const WORDS = {
    invoice: 'Invoice', credit: 'Credit note', number: 'Number', date: 'Date', due: 'Due', order: 'Your order', for: 'For invoice', what: 'Description', quantity: 'Quantity', price: 'Price', tax: 'Tax', amount: 'Amount', less: 'less',
    lines: 'Lines', discount: 'Discount', net: 'Total without tax', taxOn: 'on', total: 'Total', paid: 'Received', open: 'To pay', back: 'To be paid back to you', within: 'Prices have the tax in them.',
    pay: 'Please pay {amount} by {due} to {iban}, quoting {number}.', plain: 'Please pay {amount} by {due}, quoting {number}.', settled: 'This invoice is paid. Thank you.',
};

/** Date of a page: '3 February 2026', or as `words.months` has it. */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDay = (iso, months = MONTHS) => `${+iso.slice(8, 10)} ${months[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
const fill = (s, by) => s.replace(/\{(\w+)\}/g, (_, k) => escape(by[k] ?? ''));

/** The HTML within an invoice's page. `words` puts others in place of the English ones, `on` is the day payments are counted to. */
export function invoiceHtml(book, doc, { words = {}, on, logo = '' } = {}) {
    const W = { ...WORDS, ...words }, t = totalsOf(book, doc), s = statusOf(book, doc, on), who = book.owner || { name: book.title, meta: {} }, to = book.party(doc.party) || { name: doc.party, meta: {} }, credit = isCredit(doc);
    const say = (v) => plain(v, t.currency, book.units), cash = (v) => `${say(v)} ${t.currency}`, e = (v) => escape(v ?? ''), lines = (l) => l.filter(Boolean).map(e).join('<br>'), several = t.groups.length > 1, taxed = t.groups.some((g) => g.name);
    const place = (m) => [m.address, [m.postcode, m.city].filter(Boolean).join(' '), m.country], label = (g) => (book.tax(g.name) && book.tax(g.name).meta.label) || W.tax;
    const row = (k, v, cls = '') => `<tr class="${cls}"><td>${k}</td><td class="n">${v}</td></tr>`, fact = (k, v) => (v ? `<tr><td class="dim">${e(k)}</td><td>${e(v)}</td></tr>` : '');
    // The rate of a line is shown only where there are several.
    const rows = t.lines.map((l) => `<tr><td>${e(l.text)}${l.less ? `<div class="dim small">${e(W.less)} ${/%/.test(l.said) ? `${e(l.said)}, ` : ''}${say(l.less)}</div>` : ''}</td><td class="n">${e(l.quantity)}${l.unit ? ` ${e(l.unit)}` : ''}</td><td class="n">${e(priceOf(l.price, t.currency, book))}</td>${several ? `<td class="n">${l.taxName ? `${e(l.rate)}%` : ''}</td>` : ''}<td class="n">${say(l.amount)}</td></tr>`).join('');
    const sums = [
        t.discount || t.within ? row(e(W.lines), say(t.before)) : '', t.discount ? row(`${e(W.discount)}${/%/.test(doc.meta.less) ? ` ${e(doc.meta.less)}` : ''}`, `-${say(t.discount)}`) : '',
        taxed ? row(e(W.net), say(t.net)) : '', ...t.groups.filter((g) => g.name).map((g) => row(`${e(label(g))} ${e(g.rate)}%${several ? ` ${e(W.taxOn)} ${say(g.base)}` : ''}${g.reason ? `<div class="dim small">${e(g.reason)}</div>` : ''}`, say(g.tax))),
        row(e(W.total), cash(t.total), 'due'), s.paid && !credit ? row(e(W.paid), `-${say(s.paid)}`) + row(e(W.open), cash(s.open), 'due') : '',
    ].join('');
    const told = { amount: cash(s.open), due: longDay(s.due, W.months), iban: who.meta.iban, number: doc.number }, ask = credit ? `${e(W.back)}: ${cash(t.total)}` : s.open <= 0 ? e(W.settled) : fill(who.meta.iban ? W.pay : W.plain, told);
    return `<div class="top"><div>${logo ? `<img src="${e(logo)}" alt="${e(who.name)}" style="max-height:56px">` : `<div class="from">${e(who.name)}</div>`}</div><div class="who">${lines([logo ? who.name : '', ...place(who.meta), who.meta.phone, who.meta.email, who.meta['tax-id'], who.meta['reg-id']])}</div></div>
<div class="facts"><div class="to">${lines([to.name, ...place(to.meta), to.meta['tax-id']])}</div><div><h1>${e(credit ? W.credit : W.invoice)}</h1><table>${fact(W.number, doc.number)}${fact(W.date, longDay(doc.date, W.months))}${fact(W.due, doc.meta.due && longDay(doc.meta.due, W.months))}${fact(W.for, doc.meta.for)}${fact(W.order, doc.meta.order)}</table></div></div>
<table><thead><tr><th>${e(W.what)}</th><th class="n">${e(W.quantity)}</th><th class="n">${e(W.price)}</th>${several ? `<th class="n">${e(W.tax)}</th>` : ''}<th class="n">${e(W.amount)}</th></tr></thead><tbody>${rows}</tbody></table>
<div class="sums"><table>${sums}</table></div>${t.within ? `<p class="dim small">${e(W.within)}</p>` : ''}${doc.meta.note ? `<p style="margin-top:22px">${e(doc.meta.note)}</p>` : ''}
<div class="pay">${ask}${who.meta.terms ? `<div class="dim small">${e(who.meta.terms)}</div>` : ''}</div>`;
}
/** A price with at least the digits its currency has. */
function priceOf(price, currency, book) { const [n, d] = fraction(price), s = decimal(n, d, 8), digits = book.digits(currency), [a, b = ''] = s.split('.'); return digits || b ? `${a}.${b.padEnd(digits, '0')}` : a; }

/** An element for the screen or the printer. */
export function pageElement(html, { cls = '', accent = null } = {}) {
    if (!document.getElementById('ledger-style')) { const s = document.createElement('style'); s.id = 'ledger-style'; s.textContent = PAPER_CSS; document.head.append(s); }
    const el = document.createElement('article');
    el.className = `ledger-page ${cls}`; el.innerHTML = html;
    if (accent) el.style.setProperty('--accent', accent);
    return el;
}
export const invoiceElement = (book, doc, options = {}) => pageElement(invoiceHtml(book, doc, options), { cls: 'ledger-invoice', accent: options.accent || (book.owner && book.owner.meta.colour) });

/** Prints an element that is in no page yet: PDF bytes, or with `path` the file. */
export function printed(el, { path, title, author, size = 'A4', margins = '16mm', foot = true, language = 'en' } = {}) {
    const s = document.createElement('style');
    s.textContent = foot ? '@page { @bottom-right { content: counter(page) " / " counter(pages); font: 8.5pt system-ui, sans-serif; color: #5d656e; } }' : '';
    el.style.position = 'absolute'; el.style.left = '-10000px'; el.style.top = '0';
    document.head.append(s); document.body.append(el);
    try { return bro.pdf.print(el, { size, margins, title, language, ...(author ? { author } : {}), ...(path ? { path } : {}) }); } finally { el.remove(); s.remove(); }
}

/** An invoice or credit note as a PDF: bytes, or with `path` the file. Options are those of invoiceHtml, `accent`, `size`, `margins`. */
export function invoicePdf(book, doc, options = {}) {
    const W = { ...WORDS, ...(options.words || {}) };
    return printed(invoiceElement(book, doc, options), { title: `${isCredit(doc) ? W.credit : W.invoice} ${doc.number}`, author: book.owner ? book.owner.name : undefined, ...options });
}
