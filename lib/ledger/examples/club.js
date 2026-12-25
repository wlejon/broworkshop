// A rowing club's year as the text file it is kept in: fees, a grant, a boat, a summer trip
// paid in Swiss francs, a budget. The people and the sums are made up.
//
//     const book = readBook(CLUB);
//     print(budget(book, { year: 2026 }).text);

import { readBook } from '../index.js';

export const CLUB = `title Reedham Rowing Club
currency EUR
numbers F{year}-##

account Assets:Bank  EUR
    iban: DE89370400440532013000
account Assets:Cash  EUR
account Assets:Trip money  CHF
    cash: yes
account Assets:Boats  EUR
account Assets:Boats written off  EUR
account Assets:Receivable
    for: invoices
account Equity:Members
account Income:Fees
account Income:Grants
account Income:Summer feast
account Expenses:Boathouse
account Expenses:Repairs
account Expenses:Summer feast
account Expenses:Trip
account Expenses:Depreciation

owner Reedham Rowing Club
    address: 1 Boathouse Lane
    postcode: 26121
    city: Reedham
    country: DE
    iban: DE89370400440532013000
    terms: The club charges no tax.

party Reedham Town Council
    address: Market Square 1
    postcode: 26121
    city: Reedham
    country: DE

2026-01-01 rate CHF 1.0500 EUR
2026-07-01 rate CHF 1.0600 EUR
2026-12-31 rate CHF 1.0400 EUR

2026-01-01 budget Income:Fees  4800.00 EUR yearly
2026-01-01 budget Income:Grants  1500.00 EUR once
2026-01-01 budget Expenses:Boathouse  200.00 EUR monthly
2026-01-01 budget Expenses:Repairs  50.00 EUR monthly
2026-01-01 budget Expenses:Trip  900.00 EUR once
2026-01-01 budget Expenses:Depreciation  20.00 EUR monthly

2026-01-01 asset The eight, Heron
    cost: 2400.00
    months: 120
    expense: Expenses:Depreciation
    less: Assets:Boats written off

2025-12-31 * Opening | what there was
    Assets:Bank                    3,150.00 EUR
    Assets:Cash                       80.00 EUR
    Assets:Boats                   2,400.00 EUR
    Equity:Members

2026-01-15 * Members | fees, 40 of 60.00, first half
    Assets:Bank                    2,400.00 EUR
    Income:Fees
2026-02-01 * Reedham Harbour | boathouse, January to June
    Expenses:Boathouse             1,200.00 EUR
    Assets:Bank
2026-03-01 invoice F2026-01 Reedham Town Council
    due: 2026-03-31
    to: Income:Grants
    note: The grant for young rowers, as agreed on 12 January.
    - 1 x 1500.00  Grant for young rowers 2026
2026-03-27 * Reedham Town Council
    pays: F2026-01
    Assets:Bank                    1,500.00 EUR
    Assets:Receivable
2026-04-18 * Carver Boats | a new keel for the Heron
    Expenses:Repairs                 684.30 EUR
    Assets:Bank
2026-06-20 * Summer feast | cakes and raffle
    Assets:Cash                      412.50 EUR
    Income:Summer feast
2026-06-20 * Summer feast | tent and music
    Expenses:Summer feast            260.00 EUR
    Assets:Cash
2026-06-30 balance Assets:Cash  232.50 EUR
2026-07-01 * Members | fees, 38 of 60.00, second half
    Assets:Bank                    2,280.00 EUR
    Income:Fees
2026-07-03 * Exchange | money for the trip
    Assets:Trip money              1,000.00 CHF @@ 1,065.00 EUR
    Assets:Bank
2026-07-12 * Lake hostel | four nights, eleven people
    Expenses:Trip                    880.00 CHF
    Assets:Trip money
2026-08-01 * Reedham Harbour | boathouse, July to December
    Expenses:Boathouse             1,260.00 EUR
    Assets:Bank
2026-12-31 balance Assets:Bank  5,120.70 EUR
2026-12-31 balance Assets:Trip money  120.00 CHF
`;

export const club = () => readBook(CLUB);
