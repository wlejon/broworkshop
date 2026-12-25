// A bicycle repair shop over a year. Everything in it is made up, the tax rates too: people,
// sums and days come from a seed, so the same seed gives the same book to the letter.
//
//     const { book, december } = shop({ seed: 7 });
//
// The book has the year's invoices and bills; its bank entries go to the end of November.
// `december` is the bank's CSV of the last month, to be reconciled.

import { Book, addDays, issue, loan, loanEntry, monthEnd, periods, plain, putDocument, writeOff } from '../index.js';
import { dice, percentWithin } from '../money.js';

const CLUBS = ['Merrowan Wheelers', 'Harbour Couriers', 'Oakhurst School', 'Tolland Bakery', 'Ida Brandt', 'Jonas Veldkamp', 'Riverside Hotel', 'Marta Lind', 'Postal Riders Coop', 'Samuel Okoro', 'Green Lane Nursery', 'Petra Winkel'];
const WORK = [['Full service', 6500], ['Wheel trued', 1850], ['Brakes set', 2200], ['Gears set', 2400], ['Bottom bracket changed', 4200], ['Puncture mended', 1250], ['Fork overhauled', 8900]];
const PARTS = [['Chain', 2895], ['Brake pads, a pair', 1450], ['Tyre 28 x 1.75', 3295], ['Inner tube', 795], ['Cassette', 4650], ['Brake cable', 625], ['Front light', 3995]];
/** Invoices in each month. */
const BUSY = [10, 10, 16, 22, 26, 26, 22, 18, 20, 16, 12, 10];

export function shop({ seed = 7, year = 2026 } = {}) {
    const roll = dice(seed), between = (a, b) => a + Math.floor(roll() * (b - a + 1)), pick = (l) => l[Math.floor(roll() * l.length)], eur = (v) => plain(v, 'EUR', {}, false), day = (m, d) => `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const book = new Book({ title: `Rosewood Cycles ${year}`, currency: 'EUR', numbers: '{year}-###' }), BANK = 'Assets:Bank';
    for (const [name, currencies, meta] of [
        [BANK, 'EUR', { iban: 'NL91ABNA0417164300' }], ['Assets:Cash', 'EUR'], ['Assets:Receivable', [], { for: 'invoices' }], ['Assets:VAT', 'EUR'], ['Assets:Workshop', 'EUR'], ['Assets:Workshop written off', 'EUR'],
        ['Liabilities:Payable', [], { for: 'bills' }], ['Liabilities:VAT', 'EUR'], ['Liabilities:Van loan', 'EUR'], ['Equity:Owner', 'EUR'],
        ['Income:Repairs', []], ['Income:Parts', []], ['Expenses:Parts', []], ['Expenses:Wages', 'EUR'], ['Expenses:Rent', 'EUR'], ['Expenses:Insurance', 'EUR'], ['Expenses:Phone', 'EUR'], ['Expenses:Van', 'EUR'], ['Expenses:Interest', 'EUR'], ['Expenses:Depreciation', 'EUR'], ['Expenses:Tools', 'EUR'],
    ]) book.declare(name, currencies, meta || {});
    const put = (it) => book._add({ meta: {}, ...it });
    put({ kind: 'tax', name: 'high', rate: '21', meta: { sales: 'Liabilities:VAT', purchases: 'Assets:VAT', category: 'S', label: 'VAT' } });
    put({ kind: 'tax', name: 'low', rate: '9', meta: { sales: 'Liabilities:VAT', purchases: 'Assets:VAT', category: 'S', label: 'VAT' } });
    put({ kind: 'owner', name: 'Rosewood Cycles', meta: { address: '12 Ropewalk', postcode: '1011 AB', city: 'Merrowan', country: 'NL', 'tax-id': 'NL000000000B00', 'reg-id': '00000000', email: 'shop@rosewood.example', iban: 'NL91ABNA0417164300', colour: '#1f5c4a', terms: 'Bicycles are kept until they are paid for.' } });
    CLUBS.forEach((name, i) => put({ kind: 'party', name, meta: { address: `${3 + 7 * i} Mill Lane`, postcode: `10${11 + i} CD`, city: 'Merrowan', country: 'NL', email: `${name.split(' ')[0].toLowerCase()}@mail.example` } }));
    put({ kind: 'rule', account: 'Expenses:Van', words: 'fuel' });

    // ---- budget, rates, what there was
    for (const [a, amount, every] of [['Income:Repairs', '1500.00', 'monthly'], ['Income:Parts', '2400.00', 'monthly'], ['Expenses:Parts', '700.00', 'monthly'], ['Expenses:Wages', '1900.00', 'monthly'], ['Expenses:Rent', '850.00', 'monthly'], ['Expenses:Insurance', '780.00', 'yearly'], ['Expenses:Phone', '40.00', 'monthly'], ['Expenses:Van', '150.00', 'monthly'], ['Expenses:Tools', '600.00', 'yearly'], ['Expenses:Depreciation', '60.00', 'monthly']]) book.budget(day(1, 1), a, amount, every);
    let dollar = 9200;
    for (let m = 1; m <= 12; m++) { dollar += between(-120, 120); book.rate(day(m, 1), 'USD', `0.${String(dollar).padStart(4, '0')}`); }
    book.add({ date: `${year - 1}-12-31`, payee: 'Opening', note: 'what there was before the first day', postings: [[BANK, 942000], ['Assets:Cash', 25000], ['Assets:Workshop', 360000], ['Liabilities:Van loan', -900000], ['Equity:Owner']] });
    put({ kind: 'asset', date: day(1, 1), name: 'Workstands and presses', meta: { cost: '3600.00', months: '60', expense: 'Expenses:Depreciation', less: 'Assets:Workshop written off' } });

    // ---- the bank: to the book until November, then to the statement
    const december = [];
    const bank = (date, payee, text, amount, others, meta = {}) => {
        if (date > day(12, 31)) return;
        if (date >= day(12, 1)) december.push({ date, payee, text, amount }); else book.add({ date, payee, note: text, meta, postings: [[BANK, amount], ...others] });
    };
    const van = loan({ principal: '9000.00', rate: '5.4', payments: 48, start: `${year - 1}-12-15` });

    // ---- invoices, by day
    const sales = [];
    for (let m = 1; m <= 12; m++) for (let i = 0; i < BUSY[m - 1]; i++) sales.push(day(m, between(2, 27)));
    sales.sort();
    for (const date of sales) {
        const party = pick(CLUBS), lines = [];
        for (let k = between(1, 3); k > 0; k--) { const [text, price] = pick(WORK); lines.push({ quantity: '1', price: eur(price), text, tax: text === 'Puncture mended' ? 'low' : 'high', to: 'Income:Repairs' }); }
        for (let k = between(0, 3); k > 0; k--) { const [text, price] = pick(PARTS); lines.push({ quantity: String(between(1, 4)), price: eur(price), text, tax: 'high', to: 'Income:Parts' }); }
        const often = party === 'Postal Riders Coop' || party === 'Harbour Couriers', doc = issue(book, { date, party, days: 14, meta: often ? { less: '5%' } : {}, lines }), total = totalOf(book, doc);
        // Most pay in time, some late, one in twenty-five not at all.
        if (roll() < 0.04) continue;
        const paid = addDays(date, roll() < 0.75 ? between(2, 14) : between(16, 55)), text = roll() < 0.8 ? `invoice ${doc.number}` : 'bicycles', on = [['Assets:Receivable', -total]];
        if (roll() < 0.06) { const half = Math.floor(total / 2); bank(paid, party, `invoice ${doc.number} first half`, half, [['Assets:Receivable', -half]], { pays: doc.number }); bank(addDays(paid, 21), party, `invoice ${doc.number} rest`, total - half, [['Assets:Receivable', half - total]], { pays: doc.number }); } else bank(paid, party, text, total, on, { pays: doc.number });
    }

    // ---- bills
    for (let m = 1; m <= 12; m++) {
        const lines = [['Chains and cables', between(9000, 21000)], ['Tyres and tubes', between(14000, 38000) * (m > 3 && m < 8 ? 2 : 1)], ['Brake parts', between(6000, 16000)]].map(([text, price]) => ({ price: eur(price), text, tax: 'high', to: 'Expenses:Parts' }));
        const b = putDocument(book, { kind: 'bill', date: day(m, between(3, 9)), number: String(55800 + 13 * m), party: 'Wheel Works', meta: { due: day(m, 25) }, lines }), t = totalOf(book, b);
        bank(day(m, between(20, 26)), 'Wheel Works', `your bill ${b.number}`, -t, [['Liabilities:Payable', t]], { pays: `Wheel Works/${b.number}` });
        if (m % 4 === 2) {
            // Frames from overseas, owed in dollars, paid at the day's price.
            const f = putDocument(book, { kind: 'bill', date: day(m, 10), number: `F-${100 + m}`, party: 'Redwood Frames', meta: { currency: 'USD', due: day(m + 1, 10) }, lines: [{ quantity: '2', price: eur(between(21000, 29000)), text: 'Steel frame', to: 'Expenses:Parts' }] }), usd = totalOf(book, f), r = `0.${String(dollar + between(-90, 90)).padStart(4, '0')}`;
            const paid = Math.floor((usd * Number(r.slice(2)) + 5000) / 10000), on = day(m + 1, 9);
            book.add({ date: on, payee: 'Redwood Frames', note: `${plain(usd, 'USD')} USD`, meta: { pays: `Redwood Frames/${f.number}` }, postings: [{ account: 'Liabilities:Payable', amount: usd, currency: 'USD', price: { total: paid, currency: 'EUR' } }, [BANK, -paid]] });
        }
    }

    // ---- what comes back every month, and the till
    let till = 25000;
    for (let m = 1; m <= 12; m++) {
        bank(day(m, 1), 'City Properties', 'rent', -85000, [['Expenses:Rent', 85000]]);
        bank(day(m, 3), 'Northsea Insurance', 'policy 8841', -6500, [['Expenses:Insurance', 6500]]);
        const phone = between(3650, 4350);
        bank(day(m, 12), 'Bell and Wire', 'phone', -phone, [['Expenses:Phone', phone]]);
        bank(day(m, 24), 'Noor Hadley', 'wages', -190000, [['Expenses:Wages', 190000]]);
        const e = loanEntry(van.rows[m - 1], { payee: 'Harbour Bank', from: BANK, loan: 'Liabilities:Van loan', interest: 'Expenses:Interest' });
        bank(e.date, e.payee, e.note, e.postings[2][1], e.postings.slice(0, 2));
        const fuel = between(9000, 19000);
        bank(day(m, between(14, 19)), 'Coast Road Fuel', 'fuel', -fuel, [['Expenses:Van', fuel]]);
        for (let d = 5; d <= 26; d += 7) {
            const gross = between(9000, 32000), tax = percentWithin(gross, '21');
            till += gross;
            book.add({ date: day(m, d), payee: 'Counter', note: 'the week in the shop', postings: [['Assets:Cash', gross], ['Income:Parts', tax - gross], ['Liabilities:VAT', -tax]] });
        }
        const brought = Math.floor((till - 10000) / 5000) * 5000;
        if (brought > 0) { till -= brought; bank(day(m, 28), 'Till to bank', 'cash brought in', brought, [['Assets:Cash', -brought]]); }
    }
    for (const [m, d, what, v] of [[2, 11, 'Hammer House', 18240], [5, 6, 'Hammer House', 9675], [9, 16, 'Hammer House', 41890]]) bank(day(m, d), what, 'tools', -v, [['Expenses:Tools', v]]);

    // ---- the tax office, each quarter in the month after
    for (const q of periods(day(1, 1), day(9, 30), 'quarter')) {
        const owed = -book.balance('Liabilities:VAT', { to: q.to }), back = book.balance('Assets:VAT', { to: q.to }), date = addDays(q.to, 20);
        book.add({ date, payee: 'Tax office', note: `VAT ${q.label}`, postings: [['Liabilities:VAT', owed], ...(back ? [['Assets:VAT', -back]] : []), [BANK, back - owed]] });
    }
    writeOff(book, day(12, 31));

    // ---- held against the bank, and closed
    for (const q of periods(day(1, 1), day(9, 30), 'quarter')) { book.assert(q.to, BANK, book.balance(BANK, { to: q.to })); book.close(q.to); }

    // ---- the last month as the bank sends it
    december.push({ date: day(12, 9), payee: 'Lantern Print', text: 'posters', amount: -8640 });
    december.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    let have = book.balance(BANK, { to: monthEnd(day(11, 1)) });
    const comma = (v) => plain(v, 'EUR', {}, false).replace('.', ',');
    // Entries of December that are in the book already are on the statement as well.
    const there = book.entries.filter((e) => e.date >= day(12, 1) && e.postings.some((p) => p.account === BANK)).map((e) => ({ date: e.date, payee: e.payee, text: e.note, amount: e.postings.find((p) => p.account === BANK).amount }));
    const rows = [...december, ...there].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((l) => { have += l.amount; return [`${l.date.slice(8, 10)}-${l.date.slice(5, 7)}-${l.date.slice(0, 4)}`, 'NL91ABNA0417164300', l.payee.toUpperCase(), l.text, comma(l.amount), comma(have)].map((s) => (/[;"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)).join(';'); });
    return { book, december: `Boekdatum;Rekening;Naam;Omschrijving;Bedrag;Saldo\n${rows.join('\n')}\n`, loan: van };
}

const totalOf = (book, doc) => { const e = book.entries.find((x) => x.from === doc); return Math.abs(e.postings[0].amount); };
