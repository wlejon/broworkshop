// lib/ledger/ubl.js: invoices and credit notes as data: UBL 2.1 as EN 16931 fills it, written,
// and a supplier's read into a bill. The business terms (BT-...) are the norm's.
//
//     fs.writeFileSync('2026-014.xml', toUbl(book, findDocument(book, '2026-014')));
//     putDocument(book, billFrom(book, xml, { to: 'Expenses:Parts' }));
//
// Who sells is the book's `owner`, who buys a `party` of the document's name. Under both:
// address, postcode, city, country (two letters), tax-id, reg-id, email, endpoint (such as
// 0106:12345678), and for the owner iban, bic and `terms`.

import { LedgerError, decimal, fraction, isDay, listed, plain, product, sum } from './money.js';
import { isCredit, isSale, keyOf, totalsOf } from './documents.js';
import { readXml, writeXml } from './xml.js';

const fail = (s) => { throw new LedgerError(s); };
const UNITS = { '': 'C62', x: 'C62', pcs: 'C62', piece: 'C62', h: 'HUR', hour: 'HUR', hours: 'HUR', min: 'MIN', day: 'DAY', days: 'DAY', week: 'WEE', month: 'MON', months: 'MON', year: 'ANN', kg: 'KGM', g: 'GRM', t: 'TNE', m: 'MTR', cm: 'CMT', mm: 'MMT', km: 'KMT', m2: 'MTK', m3: 'MTQ', l: 'LTR', kwh: 'KWH' };
const codeOf = (unit) => UNITS[String(unit).toLowerCase()] || (/^[A-Z0-9]{2,3}$/.test(unit) ? unit : 'C62');
const unitOf = (code) => (code === 'C62' || code === 'EA' || code === 'H87' ? '' : Object.keys(UNITS).find((k) => k && UNITS[k] === code) || code);

/** What EN 16931 asks for and the book does not say, a sentence each. */
export function missingFor(book, doc) {
    const out = [], who = book.owner, to = book.party(doc.party), t = totalsOf(book, doc), m = (o, k) => (o && o.meta[k]) || '';
    if (!isSale(doc)) return [`${keyOf(doc)} is a supplier's; only our own are written.`];
    if (!who) out.push('The book does not say who sells; write "owner Name" with address, postcode, city, country and tax-id under it.');
    else { if (!m(who, 'country')) out.push(`The owner has no country (BT-40); write "country: NL".`); if (t.groups.some((g) => g.category !== 'O') && !m(who, 'tax-id')) out.push('The owner has no tax-id (BT-31), which taxed lines ask for.'); }
    if (!to) out.push(`${doc.party} is not among the parties; write "party ${doc.party}" with address, postcode, city and country under it.`);
    else if (!m(to, 'country')) out.push(`${doc.party} has no country (BT-55).`);
    if (doc.kind === 'invoice' && !doc.meta.due && !m(who, 'terms')) out.push('It says neither when it is due (BT-9) nor on what terms (BT-20).');
    for (const g of t.groups) {
        if (['E', 'AE', 'K', 'G', 'O'].includes(g.category) && !g.reason && g.category !== 'O') out.push(`The tax ${g.name} is of category ${g.category}, which needs a reason (BT-120); write "reason: ..." under it.`);
        if (g.category === 'O' && t.groups.length > 1) out.push('Some lines have a tax and some none; the norm does not allow both. Give the others a tax of 0% with its category (Z or E).');
        if (['AE', 'K'].includes(g.category) && !m(to, 'tax-id')) out.push(`The tax ${g.name} asks for the buyer's tax-id (BT-48).`);
        if (['Z', 'E', 'AE', 'K', 'G', 'O'].includes(g.category) && fraction(g.rate)[0] !== 0n) out.push(`The tax ${g.name} is of category ${g.category} and has a rate of ${g.rate}%, not 0%.`);
    }
    if (t.byLine && t.groups.some((g) => g.tax !== book.percent(g.base, g.rate))) out.push('Its tax is rounded line by line and is not that of the sums, which the norm asks for (BR-CO-17); leave "rounding: line" out.');
    return out;
}

const HEAD = { cac: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2', cbc: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2' };

/** The XML. Throws what is missing for the norm, unless `anyway`. */
export function toUbl(book, doc, { anyway = false, customization = 'urn:cen.eu:en16931:2017', profile = null } = {}) {
    const missing = missingFor(book, doc);
    if (missing.length && !anyway) fail(`${keyOf(doc)} is not written as data. ${missing.join(' ')}`);
    const t = totalsOf(book, doc), credit = isCredit(doc), root = credit ? 'CreditNote' : 'Invoice', who = book.owner || { name: '', meta: {} }, to = book.party(doc.party) || { name: doc.party, meta: {} };
    const say = (v) => plain(v, t.currency, book.units, false), cash = (name, v) => [name, { currencyID: t.currency }, say(v)], scheme = ['cac:TaxScheme', ['cbc:ID', 'VAT']];
    const category = (name, g, reason) => [name, ['cbc:ID', g.category], g.category === 'O' ? null : ['cbc:Percent', g.rate], reason && g.reason ? ['cbc:TaxExemptionReason', g.reason] : null, scheme];
    const party = ({ name, meta }) => {
        const [id, end] = /^(\d{4}):(.+)$/.exec(meta.endpoint || '')?.slice(1) || (meta.email ? ['EM', meta.email] : ['', '']);
        return ['cac:Party',
            end ? ['cbc:EndpointID', { schemeID: id }, end] : null, ['cac:PartyName', ['cbc:Name', name]],
            ['cac:PostalAddress', ['cbc:StreetName', meta.address], ['cbc:CityName', meta.city], ['cbc:PostalZone', meta.postcode], ['cac:Country', ['cbc:IdentificationCode', meta.country]]],
            meta['tax-id'] ? ['cac:PartyTaxScheme', ['cbc:CompanyID', meta['tax-id']], scheme] : null,
            ['cac:PartyLegalEntity', ['cbc:RegistrationName', name], ['cbc:CompanyID', meta['reg-id']]],
            ['cac:Contact', ['cbc:Telephone', meta.phone], ['cbc:ElectronicMail', meta.email]]];
    };
    // Where prices have the tax in them the lines are given net, their discounts taken off already.
    const flat = t.within, group = new Map(t.groups.map((g) => [g.name, g])), lineNet = (l) => (flat ? l.net : l.amount), off = flat ? 0 : t.discount;
    const xml = [root, { xmlns: `urn:oasis:names:specification:ubl:schema:xsd:${root}-2`, 'xmlns:cac': HEAD.cac, 'xmlns:cbc': HEAD.cbc },
        ['cbc:CustomizationID', customization], ['cbc:ProfileID', profile], ['cbc:ID', doc.number], ['cbc:IssueDate', doc.date],
        credit ? null : ['cbc:DueDate', doc.meta.due], [`cbc:${root}TypeCode`, credit ? '381' : '380'], ['cbc:Note', doc.meta.note], ['cbc:DocumentCurrencyCode', t.currency],
        ['cbc:BuyerReference', doc.meta.reference], ['cac:OrderReference', ['cbc:ID', doc.meta.order]],
        ['cac:BillingReference', ['cac:InvoiceDocumentReference', ['cbc:ID', doc.meta.for]]],
        ['cac:AccountingSupplierParty', party(who)], ['cac:AccountingCustomerParty', party(to)],
        who.meta.iban ? ['cac:PaymentMeans', ['cbc:PaymentMeansCode', '30'], ['cbc:PaymentID', doc.number], ['cac:PayeeFinancialAccount', ['cbc:ID', who.meta.iban.replace(/\s/g, '')], ['cbc:Name', who.name], who.meta.bic ? ['cac:FinancialInstitutionBranch', ['cbc:ID', who.meta.bic]] : null]] : null,
        ['cac:PaymentTerms', ['cbc:Note', who.meta.terms]],
        ...(off ? t.groups.filter((g) => g.share).map((g) => ['cac:AllowanceCharge', ['cbc:ChargeIndicator', 'false'], ['cbc:AllowanceChargeReasonCode', '95'], ['cbc:AllowanceChargeReason', 'Discount'], cash('cbc:Amount', g.share), category('cac:TaxCategory', g)]) : []),
        ['cac:TaxTotal', cash('cbc:TaxAmount', t.tax), ...t.groups.map((g) => ['cac:TaxSubtotal', cash('cbc:TaxableAmount', g.base), cash('cbc:TaxAmount', g.tax), category('cac:TaxCategory', g.category === 'O' && !g.reason ? { ...g, reason: 'Not subject to VAT' } : g, true)])],
        ['cac:LegalMonetaryTotal', cash('cbc:LineExtensionAmount', sum(t.lines, lineNet)), cash('cbc:TaxExclusiveAmount', t.net), cash('cbc:TaxInclusiveAmount', t.total), off ? cash('cbc:AllowanceTotalAmount', off) : null, cash('cbc:PayableAmount', t.total)],
        ...t.lines.map((l, i) => {
            const g = group.get(l.taxName), folded = flat || l.price[0] === '-', quantity = folded && l.price[0] === '-' && l.quantity[0] !== '-' ? `-${l.quantity}` : l.quantity, size = quantity.replace('-', '');
            return [`cac:${root}Line`, ['cbc:ID', String(i + 1)], [credit ? 'cbc:CreditedQuantity' : 'cbc:InvoicedQuantity', { unitCode: codeOf(l.unit) }, quantity], cash('cbc:LineExtensionAmount', lineNet(l)),
                l.less && !folded ? ['cac:AllowanceCharge', ['cbc:ChargeIndicator', 'false'], ['cbc:AllowanceChargeReasonCode', '95'], ['cbc:AllowanceChargeReason', 'Discount'], cash('cbc:Amount', l.less)] : null,
                ['cac:Item', ['cbc:Name', l.text], category('cac:ClassifiedTaxCategory', g)],
                // The price of all of it, so that nothing is rounded: PriceAmount for BaseQuantity.
                folded ? ['cac:Price', cash('cbc:PriceAmount', Math.abs(lineNet(l))), ['cbc:BaseQuantity', { unitCode: codeOf(l.unit) }, size]] : ['cac:Price', ['cbc:PriceAmount', { currencyID: t.currency }, l.price]]];
        })];
    return `<?xml version="1.0" encoding="UTF-8"?>\n${writeXml(xml)}`;
}

/**
 * An invoice or credit note in UBL as plain data: { kind: 'bill' | 'bill-credit', number, date,
 * party, about, buyer, meta, lines, groups, notes }. Amounts are text, as in the file.
 */
export function readUbl(text) {
    const r = readXml(text);
    if (!r || !['Invoice', 'CreditNote'].includes(r.name)) fail(`This is no UBL invoice; it begins with <${r ? r.name : '?'}>.`);
    const credit = r.name === 'CreditNote', notes = [], currency = r.text('DocumentCurrencyCode'), side = (k) => {
        const p = r.get(`${k}/Party`);
        if (!p) return { name: '', meta: {} };
        const end = p.get('EndpointID'), meta = { address: p.text('PostalAddress/StreetName'), postcode: p.text('PostalAddress/PostalZone'), city: p.text('PostalAddress/CityName'), country: p.text('PostalAddress/Country/IdentificationCode'), 'tax-id': p.text('PartyTaxScheme/CompanyID'), 'reg-id': p.text('PartyLegalEntity/CompanyID'), email: p.text('Contact/ElectronicMail'), endpoint: end && end.at.schemeID && end.at.schemeID !== 'EM' ? `${end.at.schemeID}:${end.text()}` : '' };
        return { name: p.text('PartyLegalEntity/RegistrationName') || p.text('PartyName/Name'), meta: Object.fromEntries(Object.entries(meta).filter(([, v]) => v)) };
    };
    const seller = side('AccountingSupplierParty'), charge = (n) => n.text('ChargeIndicator') === 'true', lines = [], tax = (n) => ({ category: n ? n.text('ID') : '', rate: (n && n.text('Percent')) || '0' });
    for (const l of r.all(credit ? 'CreditNoteLine' : 'InvoiceLine')) {
        const q = l.get(credit ? 'CreditedQuantity' : 'InvoicedQuantity'), per = l.text('Price/BaseQuantity') || '1', net = l.text('LineExtensionAmount'), offs = l.all('AllowanceCharge'), t = tax(l.get('Item/ClassifiedTaxCategory'));
        lines.push({ quantity: q ? q.text() : '1', unit: unitOf(q ? q.at.unitCode || '' : ''), price: l.text('Price/PriceAmount'), per, net, less: offs.filter((a) => !charge(a)).map((a) => a.text('Amount')), more: offs.filter(charge).map((a) => a.text('Amount')), text: l.text('Item/Name') || l.text('Item/Description'), ...t });
    }
    const whole = r.all('AllowanceCharge').map((a) => ({ charge: charge(a), amount: a.text('Amount'), text: a.text('AllowanceChargeReason') || (charge(a) ? 'Charge' : 'Discount'), ...tax(a.get('TaxCategory')) }));
    const prepaid = r.text('LegalMonetaryTotal/PrepaidAmount');
    if (prepaid && fraction(prepaid)[0]) notes.push(`${prepaid} ${currency} of it was paid before.`);
    const iban = r.text('PaymentMeans/PayeeFinancialAccount/ID');
    if (iban) seller.meta.iban = iban;
    return { kind: credit ? 'bill-credit' : 'bill', number: r.text('ID'), date: r.text('IssueDate'), party: seller.name, about: seller.meta, buyer: side('AccountingCustomerParty'), currency, due: r.text('DueDate') || r.text('PaymentMeans/PaymentDueDate'), for: r.text('BillingReference/InvoiceDocumentReference/ID'), order: r.text('OrderReference/ID'), total: r.text('LegalMonetaryTotal/TaxInclusiveAmount'), tax: (r.all('TaxTotal').find((x) => (x.get('TaxAmount') || { at: {} }).at.currencyID === currency) || r).text('TaxAmount'), lines, charges: whole, notes };
}

/**
 * A supplier's UBL as a document for `putDocument`. `to` is the account of its lines (or a
 * function of a line), `taxes` { '21': 'high' } says which of the book's taxes a rate is, where
 * more than one has it. What the file says it comes to is held against the lines.
 */
export function billFrom(book, text, { to, taxes = {} } = {}) {
    const u = typeof text === 'string' ? readUbl(text) : text, digits = book.digits(u.currency);
    if (!isDay(u.date) || !u.number || !u.party) fail('The invoice does not say its number, day and sender.');
    const same = (a, b) => { const [n, d] = fraction(a), [m, e] = fraction(b); return n * e === m * d; };
    const named = (l) => {
        const k = Object.keys(taxes).find((r) => same(r, l.rate));
        if (k) return taxes[k];
        const c = book.taxes.filter((t) => same(t.rate, l.rate) && (t.meta.category || 'S') === (l.category || 'S'));
        if (c.length === 1) return c[0].name;
        if (l.category === 'O' && !c.length) return undefined;
        return fail(`Its line '${l.text}' has a tax of ${l.rate}% (category ${l.category || 'not said'}), which ${c.length ? `${listed(c.map((t) => t.name))} of the book are` : 'the book does not have'}. Say which it is: { taxes: { '${l.rate}': '...' } }.`);
    };
    const add = (list) => list.reduce((s, v) => s + book.amount(v, u.currency), 0), lines = u.lines.map((l) => {
        const [pn, pd] = fraction(l.price || '0'), [bn, bd] = fraction(l.per), price = decimal(pn * bd, pd * bn, 8), less = add(l.less) - add(l.more), net = book.amount(l.net, u.currency), exact = product(l.quantity, price, digits) - less === net;
        // Where quantity, price and discount do not lead to the line's own sum, the sum holds.
        const o = exact ? { quantity: l.quantity, unit: l.unit, price, ...(less > 0 ? { less: plain(less, u.currency, book.units, false) } : {}) } : { quantity: '1', unit: '', price: plain(net, u.currency, book.units, false) };
        if (exact && less < 0) Object.assign(o, { quantity: '1', unit: '', price: plain(net, u.currency, book.units, false) });
        return { ...o, text: l.text || 'Without a name', tax: named(l), to: typeof to === 'function' ? to(l) : to };
    });
    for (const c of u.charges) lines.push({ quantity: '1', unit: '', price: `${c.charge ? '' : '-'}${c.amount}`, text: c.text, tax: named(c), to: typeof to === 'function' ? to(c) : to });
    const doc = { kind: u.kind, date: u.date, number: u.number.replace(/\s+/g, '-'), party: u.party.replace(/\s+/g, ' '), meta: { due: u.due || undefined, currency: u.currency === book.currency ? undefined : u.currency, for: u.for ? u.for.replace(/\s+/g, '-') : undefined, order: u.order || undefined, total: u.total, tax: u.tax }, lines };
    for (const k in doc.meta) if (!doc.meta[k]) delete doc.meta[k];
    const t = totalsOf(book, doc);
    if (u.total && book.amount(u.total, u.currency) !== t.total) fail(`${u.number} says it comes to ${u.total} ${u.currency}, and its lines to ${book.money(t.total, u.currency)}. Look at it before it is booked.`);
    return doc;
}
