// apps/books/agent.js: the open book as `books`, for whoever drives it from outside (bro-ctl
// eval, a test). Every step goes the way a person's does and stands on the page, where it can be
// undone; answers are sentences, text or plain data, and come when the work is done.
//
//   books.open('C:/books/shop.book'); books.describe()          what there is and what is amiss
//   books.accounts('2026-12'); books.month('2026-12', 'Assets:Bank')
//   books.say('invoice Mill Bakery 12 hours at 60, 14 days')    a question back where something is open
//   books.bank('C:/bank/december.csv')                          what was read, sorted and asked
//   books.answer({ '1x7f2k': 'Expenses:Tools' }); books.enter() what is sure or answered is booked
//   books.report('income', { year: 2026, by: 'quarter' }); books.pdf('income', 'C:/out/income.pdf')
//   books.invoice('2026-014', 'C:/out/2026-014.pdf'); books.audit(); books.undo(); books.save()

import { findDocument, invoicePdf, openDocuments, statusOf, toUbl } from '/lib/ledger/index.js';
import { listed } from '/lib/ledger/money.js';
import { told } from '/lib/kit/plainly.js';
import { EXAMPLES, Unsure } from './words.js';
import { REPORTS } from './desk.js';
import { saveReport } from './views.js';

const table = (rows) => { const w = rows.reduce((a, r) => r.map((s, i) => Math.max(a[i] || 0, s.length)), []); return rows.map((r) => r.map((s, i) => (i === r.length - 1 ? s.padStart(w[i]) : s.padEnd(w[i]))).join('  ').trimEnd()).join('\n'); };

export function agentOf(desk) {
    const last = () => desk.months[desk.months.length - 1], documentOf = (number) => findDocument(desk.book, number) || (() => { throw new Error(`There is no one invoice or bill '${number}'.`); })();
    /** What the bank's file is, line by line, and its questions with what each may be answered by. */
    const read = () => {
        const { bank } = desk;
        if (!bank) return 'No file of a bank was read.';
        if (bank.error) return bank.error;
        return [...bank.statements.flatMap((s) => [...s.how, ...s.problems]), ...(bank.plan ? [bank.plan.text] : []), ...bank.asks.map((a) => `${a.id}: ${a.question} Answers: ${[...a.options.map((o) => `${o.answer}${o.means !== String(o.answer) ? ` (${o.means})` : ''}`), ...(a.about === 'line' ? ['an account', 'leave'] : [])].join(' / ')}${a.said ? `. Answered: ${a.said}` : ''}`)].join('\n');
    };
    return {
        examples: EXAMPLES, reports: REPORTS,
        /** Opens a book's file, or an example: 'shop', 'club' or 'empty'. */
        open(path) { if (['shop', 'club', 'empty'].includes(path)) desk.sample(path); else desk.open(path); return desk.summary; },
        save: (path) => desk.save(path),
        /** What there is, and what is amiss, worst first. */
        describe: () => [desk.summary, ...desk.book.problems.map((p) => `Line ${p.line}: ${p.what}`), ...openDocuments(desk.book, { on: desk.today }).slice(0, 10).map((s) => s.sentence)].join('\n'),
        audit: () => desk.faults.text,
        get text() { return desk.now.text; },
        set text(text) { desk.set(text); },
        /** The open book of lib/ledger, to be read; `change` changes one. */
        get book() { return desk.book; },
        /** Anything lib/ledger can do: books.change((book) => { book.add({ ... }); return 'what was done'; }). */
        change: (fn) => desk.change((b) => String(fn(b) || 'The book was changed.')),
        accounts: (month = last()) => table(desk.accounts(month).filter((a) => a.sums.length).map((a) => [a.name, a.say])),
        month: (month = last(), account = null) => { const rows = desk.month(month, account); return !rows.length ? `Nothing in ${month}.` : account ? table(rows.map((r) => [r.date, r.payee, r.note, desk.book.money(r.amount, r.currency), desk.book.money(r.balance, r.currency)])) : rows.map((r) => desk.book.say(r.entry)).join('\n'); },
        /** Does what a sentence says, or answers what it asks; where it leaves something open, gives the question and the sentences that answer it. */
        say(sentence) {
            try { const out = desk.hear(sentence); return told(out.took, out.say || out.said); } catch (e) { if (!(e instanceof Unsure)) throw e; return `Not done yet. ${e.message}\n${e.options.map((o) => o.sentence).join('\n')}`; }
        },
        /** Reads a file of the bank by its path; books nothing. */
        bank(path) { if (path !== undefined) desk.drop(path.split(/[\\/]/).pop(), require('fs').readFileSync(path)); return read(); },
        get questions() { return desk.bank ? desk.bank.asks.map(({ id, question, options, said }) => ({ id, question, options: options.map((o) => o.answer), said })) : []; },
        /** { id: answer }, an answer being one of its options, an account or 'leave'; { answer, always: true } makes a rule of it. */
        answer(answers) { for (const [id, a] of Object.entries(answers)) if (a && typeof a === 'object') desk.answer(id, a.answer, { always: a.always }); else desk.answer(id, a); return read(); },
        enter: () => desk.enter(),
        report: (kind, options) => desk.report(kind, options).text,
        /** Writes a report as .pdf, .xlsx or .txt. */
        pdf(kind, path, options) { return saveReport(desk, kind, path, options); },
        /** How an invoice or bill stands; with a path it is written as .pdf, or as UBL in .xml. */
        invoice(number, path) {
            const { book } = desk, d = documentOf(number);
            if (!path) return `${book.say(d)}\n${statusOf(book, d, desk.today).sentence}`;
            if (/\.xml$/i.test(path)) require('fs').writeFileSync(path, toUbl(book, d)); else invoicePdf(book, d, { path, on: desk.today });
            return `Saved ${path}.`;
        },
        /** Goes back a step, or on; says what was taken back, or that there is nothing. */
        undo: () => { const s = desk.undo(); return s ? `Undone: ${s}` : 'There is nothing to undo.'; },
        redo: () => { const s = desk.redo(); return s ? `Done again: ${s}` : 'There is nothing to do again.'; },
        get steps() { return desk.states.slice(0, desk.at + 1).map((s) => s.said); },
        help: () => `books.${listed(Object.keys(globalThis.books || {}), 40)}`,
    };
}
