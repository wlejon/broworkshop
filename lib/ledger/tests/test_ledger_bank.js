// Files from banks: read by what they hold, and matched to the book.
//
// Run: bash scripts/validate.sh --tests lib/ledger
import { check, done, eq, test, throws } from '/lib/kit/test.js';
import { issue, readBank, readBook, reconcile, statusOf } from '/lib/ledger/index.js';
import { isIban } from '/lib/ledger/bank/csv.js';

const short = (s) => s.lines.map((l) => [l.date, l.amount, l.payee]);

test('CSV: a balance proves the amounts, the 14th the order of the days', () => {
    const [s] = readBank('Datum;Naam;Mededelingen;Bedrag;Saldo\n03-02-2026;Baker;bread;-12,35;987,65\n04-02-2026;"Jansen; Club";inv 2026-001;1.100,00;2.087,65\n14-02-2026;City Properties;rent;-850,00;1.237,65\n', { currency: 'EUR' });
    eq(s.questions, []);
    eq(short(s), [['2026-02-03', -1235, 'Baker'], ['2026-02-04', 110000, 'Jansen; Club'], ['2026-02-14', -85000, 'City Properties']]);
    eq([s.opening, s.closing, s.problems], [100000, 123765, []]);
    check(s.how.some((h) => /each balance is the one before it/.test(h)) && s.how.some((h) => /14-02-2026 can be no other/.test(h)), s.how.join('\n'));
    eq(s.lines[1].text, 'inv 2026-001');
});

test('CSV: the newest first, two columns of money, months first', () => {
    const [s] = readBank('Account export,,,,\nPosted,Description,Withdrawals,Deposits,Balance\n01/31/2026,Grocer,20.00,,130.00\n01/15/2026,Salary,,100.00,150.00\n01/02/2026,Phone,50.00,,50.00\n', { currency: 'USD' });
    eq(short(s), [['2026-01-02', -5000, 'Phone'], ['2026-01-15', 10000, 'Salary'], ['2026-01-31', -2000, 'Grocer']]);
    eq([s.opening, s.closing], [10000, 13000]);
});

test('CSV: a sign in a column of its own, the account and the other side', () => {
    const [s] = readBank('"Datum","Rekening","Tegenrekening","Af Bij","Bedrag","Munt","Naam"\n"20260203","NL91ABNA0417164300","DE89370400440532013000","Af","12,35","EUR","Baker"\n"20260204","NL91ABNA0417164300","GB82WEST12345698765432","Bij","50,00","EUR","Aunt"\n');
    eq([s.account, s.currency, s.lines.map((l) => [l.amount, l.other])], ['NL91ABNA0417164300', 'EUR', [[-1235, 'DE89370400440532013000'], [5000, 'GB82WEST12345698765432']]]);
    eq([isIban('NL91 ABNA 0417 1643 00'), isIban('NL92ABNA0417164300')], [true, false]);
});

test('CSV: what is unsure is asked', () => {
    const text = 'date,what,amount\n03/04/2026,Tea,2.50\n01/05/2026,Cake,4.00\n02/02/2026,Jam,1.00\n', [s] = readBank(text, { currency: 'EUR' });
    eq([s.lines.length, s.questions.map((q) => q.id)], [0, ['days', 'sign']]);
    check(/2026-04-03 or 2026-03-04/.test(s.questions[0].question), s.questions[0].question);
    const [t] = readBank(text, { currency: 'EUR', answers: { days: 'dmy', sign: 'out' } });
    eq(t.lines.find((l) => l.payee === 'Tea'), { date: '2026-04-03', amount: -250, currency: 'EUR', payee: 'Tea', text: '', ref: '', other: '' });
    eq(readBank('date,what,amount\n2026-01-02,a,1.234\n2026-01-03,b,-2.500\n', { currency: 'EUR' })[0].questions.map((q) => q.id), ['point']);
    eq(readBank('date,what,amount\n2026-01-02,a,1.234\n2026-01-03,b,-2.500\n', { currency: 'EUR', answers: { point: ',' } })[0].lines.map((l) => l.amount), [123400, -250000]);
    throws(() => readBank('date,what,amount\n2026-01-02,a,1.00\n'), /does not say its currency/);
    throws(() => readBank('hello\nthere\n', { currency: 'EUR' }), /no table/);
});

test('OFX without end tags', () => {
    const [s] = readBank('OFXHEADER:100\nDATA:OFXSGML\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>USD\n<BANKACCTFROM><BANKID>1<ACCTID>999-1\n<ACCTTYPE>CHECKING\n</BANKACCTFROM><BANKTRANLIST><DTSTART>20260101\n<DTEND>20260131\n<STMTTRN><TRNTYPE>DEBIT\n<DTPOSTED>20260105120000[-5:EST]\n<TRNAMT>-12.35\n<FITID>A1\n<NAME>BAKER &amp; SON\n</STMTTRN><STMTTRN><TRNTYPE>CREDIT\n<DTPOSTED>20260106\n<TRNAMT>100\n<FITID>A2\n<NAME>SALARY\n<MEMO>January\n</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>587.65\n<DTASOF>20260131\n</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>');
    eq([s.account, short(s), s.lines[1].text, s.balance], ['999-1', [['2026-01-05', -1235, 'BAKER & SON'], ['2026-01-06', 10000, 'SALARY']], 'January', { amount: 58765, date: '2026-01-31' }]);
});

const CAMT = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt><Id>1</Id>
<Acct><Id><IBAN>NL91ABNA0417164300</IBAN></Id><Ccy>EUR</Ccy></Acct>
<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">100.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-02-01</Dt></Dt></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">215.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-02-28</Dt></Dt></Bal>
<Ntry><Amt Ccy="EUR">150.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-02-10</Dt></BookgDt><AcctSvcrRef>R1</AcctSvcrRef><NtryDtls>
<TxDtls><AmtDtls><TxAmt><Amt Ccy="EUR">100.00</Amt></TxAmt></AmtDtls><RltdPties><Dbtr><Nm>Jansen Club</Nm></Dbtr><DbtrAcct><Id><IBAN>DE89370400440532013000</IBAN></Id></DbtrAcct></RltdPties><RmtInf><Ustrd>2026-001</Ustrd></RmtInf></TxDtls>
<TxDtls><AmtDtls><TxAmt><Amt Ccy="EUR">50.00</Amt></TxAmt></AmtDtls><RltdPties><Dbtr><Nm>Aunt</Nm></Dbtr></RltdPties></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">35.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-02-12</Dt></BookgDt><NtryDtls><TxDtls><RltdPties><Cdtr><Nm>Phone &amp; Co</Nm></Cdtr></RltdPties></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">9.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>PDNG</Sts></Ntry></Stmt></BkToCstmrStmt></Document>`;

test('CAMT.053, a sum of two payments taken apart', () => {
    const [s] = readBank(CAMT);
    eq([s.account, s.opening, s.closing, s.problems], ['NL91ABNA0417164300', 10000, 21500, []]);
    eq(short(s), [['2026-02-10', 10000, 'Jansen Club'], ['2026-02-10', 5000, 'Aunt'], ['2026-02-12', -3500, 'Phone & Co']]);
    eq([s.lines[0].other, s.lines[0].text, s.lines[0].ref], ['DE89370400440532013000', '2026-001', 'R1/1']);
    check(/250\.00 EUR|5\.00 EUR is left over/.test(readBank(CAMT.replace('215.00', '210.00'))[0].problems[0]), 'lines that do not lead to the balance');
});

test('MT940', () => {
    const [s] = readBank(':20:X1\n:25:NL91ABNA0417164300EUR\n:28C:1/1\n:60F:C251230EUR100,00\n:61:2512310102D12,35NTRFNONREF//B77\n:86:/TRTP/SEPA/NAME/Baker/REMI/bread and\n cake/IBAN/DE89370400440532013000/\n:61:260103C50,NTRFREF1\n:86:166?00GUTSCHRIFT?20inv?21 2026-001?32Aunt?33 Mary\n:62F:C260103EUR137,65\n-\n');
    eq([s.account, s.currency, s.opening, s.closing, s.problems], ['NL91ABNA0417164300', 'EUR', 10000, 13765, []]);
    eq(short(s), [['2026-01-02', -1235, 'Baker'], ['2026-01-03', 5000, 'Aunt Mary']]);
    eq([s.lines[0].ref, s.lines[0].other, s.lines[1].ref, s.lines[1].text], ['B77', 'DE89370400440532013000', 'REF1', 'inv 2026-001']);
});

const BOOK = `currency EUR
numbers {year}-###
account Assets:Bank  EUR
    iban: NL91ABNA0417164300
account Assets:Savings  EUR
    iban: NL20INGB0001234567
account Assets:Receivable
account Income:Fees
account Expenses:Food
account Expenses:Phone
account Expenses:Tools
rule Expenses:Tools  hammer house

2026-01-03 * Baker
    Expenses:Food  10.00
    Assets:Bank
2026-01-10 * Baker
    Expenses:Food  11.00
    Assets:Bank
2026-01-12 * Phone Co
    Expenses:Phone  30.00
    Assets:Bank
2026-02-01 * Greengrocer
    Expenses:Food  7.77
    Assets:Bank
`;
const line = (date, amount, payee, more = {}) => ({ date, amount, currency: 'EUR', payee, text: '', ref: '', other: '', ...more });
const statement = (account, lines) => ({ account, currency: 'EUR', opening: null, closing: null, from: null, to: null, lines, problems: [], questions: [], how: [] });

test('lines matched to the book, each with its reason', () => {
    const b = readBook(BOOK), bank = 'NL91ABNA0417164300';
    issue(b, { date: '2026-02-01', party: 'Jansen Club', lines: [{ price: '80.00', text: 'Fee', to: 'Income:Fees' }] });
    const lines = [
        line('2026-02-02', -777, 'GREENGROCER 0123'), line('2026-02-03', -1250, 'Baker'), line('2026-02-04', -1999, 'Hammer House Ltd'),
        line('2026-02-05', -3000, 'Phone Co'), line('2026-02-06', -50000, 'Savings', { other: 'NL20 INGB 0001 2345 67' }),
        line('2026-02-07', 5000, 'J. Jansen', { text: 'part of 2026-001' }), line('2026-02-08', -4321, 'Nobody Known'), line('2026-02-09', -100, 'Baker'), line('2026-02-09', -100, 'Baker'),
    ];
    const plan = reconcile(b, [statement(bank, lines), statement('NL20INGB0001234567', [line('2026-02-07', 50000, 'From current account')])]);
    eq(plan.steps.map((s) => s.does), ['match', 'new', 'new', 'ask', 'transfer', 'pay', 'half', 'ask', 'new', 'new']);
    check(/all 2 earlier ones of Baker went to Expenses:Food/.test(plan.text) && /'hammer house' goes to Expenses:Tools/.test(plan.text) && /30\.00 EUR stays open/.test(plan.text), plan.text);
    eq(plan.questions.map((q) => q.options), [['Expenses:Phone'], []]);
    const [phone, nobody] = plan.questions, said = plan.apply({ [phone.id]: 'Expenses:Phone' });
    eq([said.added.length, said.matched.length, said.left.map((l) => l.payee)], [7, 1, ['Nobody Known']]);
    eq([b.balance('Assets:Savings'), b.balance('Expenses:Food'), statusOf(b, b.documents[0]).open], [50000, 1000 + 1100 + 777 + 1250 + 200, 3000]);
    // The same file again, a day longer, after the book has been to disk and back.
    const c = readBook(b.text()), next = reconcile(c, [statement(bank, [...lines, line('2026-02-10', -1000, 'Phone Co')])]);
    eq(next.steps.map((s) => s.does), ['seen', 'seen', 'seen', 'seen', 'seen', 'seen', 'ask', 'seen', 'seen', 'new']);
    eq(next.questions[0].id, nobody.id);
    throws(() => next.apply({ [nobody.id]: 'Expenses:Nothing' }), /does not answer/);
    eq(next.apply({ [nobody.id]: 'leave' }).added.length, 1);
});

test('a file without a currency has that of the book\'s account', () => {
    const book = readBook(`${BOOK}account Assets:Dollars  USD\n    number: 123456789\n`), none = 'date,what,amount\n2026-01-02,a,-1.00\n';
    const [s] = readBank(none, { book });
    eq(s.currency, 'EUR'); check(s.how.some((h) => /it is EUR, as all the book's cash is/.test(h)), s.how.join('\n'));
    const [t] = readBank(`account 123456789\n${none}`, { book });
    eq([t.currency, t.lines[0].amount], ['USD', -100]); check(t.how.some((h) => /as the book has Assets:Dollars/.test(h)), t.how.join('\n'));
    eq(readBank(none, { book, currency: 'GBP' })[0].currency, 'GBP');
    // Cash in two currencies is asked about.
    const two = readBook(`${BOOK}account Assets:Cash  USD\n`);
    eq(readBank(none, { book: two })[0].questions.map((q) => [q.id, q.options.map((o) => o.answer)]), [['currency', ['EUR', 'USD']]]);
    eq(readBank(none, { book: two, answers: { currency: 'USD' } })[0].lines[0].currency, 'USD');
});

test('what looks alike is asked, not taken', () => {
    const b = readBook(BOOK);
    // The same sum the other way, but neither line names the other account.
    const plan = reconcile(b, [statement('NL91ABNA0417164300', [line('2026-02-06', -2500, 'Counter')]), statement('NL20INGB0001234567', [line('2026-02-06', 2500, 'Cash')])]);
    eq(plan.questions[0].options, ['transfer', 'new']);
    eq(plan.apply({ [plan.questions[0].id]: 'transfer' }).added.length, 1);
    eq(b.balance('Assets:Savings'), 2500);
    // The right sum for an invoice from somebody else.
    issue(b, { date: '2026-02-01', party: 'Jansen Club', lines: [{ price: '80.00', text: 'Fee', to: 'Income:Fees' }] });
    const p = reconcile(b, [statement('NL91ABNA0417164300', [line('2026-02-09', 8000, 'M. de Vries')])]);
    eq(p.questions[0].options, ['pays 2026-001', 'new']);
    p.apply({ [p.questions[0].id]: 'pays 2026-001' });
    eq(statusOf(b, b.documents[0]).state, 'settled');
    throws(() => reconcile(b, [statement('XX', [])]), /no account of the book has/);
});

done('lib/ledger bank');
