// lib/ledger/bank/files.js: statements as banks send them: OFX and QFX, CAMT.053, MT940.
// What cannot be told apart by its form goes to csv.js.
//
// Every reader gives statements of one shape:
//   { format, account, currency, from, to, opening, closing, lines, problems, questions, how }
// and lines: { date, amount, currency, payee, text, ref, other }, where `amount` is in whole
// units, in being positive, and `other` is the other side's account where the bank names it.

import { LedgerError, digitsOf, fraction, isDay, isoOf, money, power, sum, whole } from '../money.js';
import { isCash } from '../book.js';
import { readXml } from '../xml.js';
import { readCsv } from './csv.js';

const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const bare = (s) => String(s || '').replace(/\s+/g, '');

/** '1204,5' or '1204.50', as banks write amounts, in whole units. */
function units(text, currency, declared) {
    const [n, d] = fraction(bare(text).replace(',', '.').replace(/\.$/, '')), up = n * power(digitsOf(currency, declared));
    if (up % d !== 0n) throw new LedgerError(`${text} has more digits after the point than ${currency} has.`);
    return whole(up / d);
}

/** Bytes as text: UTF-8 or UTF-16 by its mark, else UTF-8 where it is that, else Windows-1252. */
export function textOf(source) {
    if (typeof source === 'string') return source;
    const b = source instanceof Uint8Array ? source : new Uint8Array(source);
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    const s = new TextDecoder('utf-8').decode(b);
    return s.includes('\ufffd') ? new TextDecoder('windows-1252').decode(b) : s;
}

/** The currency of the book's accounts a file names, else of all its accounts of cash; where they have several, those to ask about. */
function currencyIn(book, text) {
    const all = bare(text).toUpperCase(), id = (a) => bare(a.meta.iban || a.meta.number).toUpperCase(), named = book.accounts.filter((a) => id(a).length > 5 && all.includes(id(a))), from = named.length ? named : book.accounts.filter((a) => isCash(book, a.name)), of = new Set(from.map((a) => (a.currencies.length === 1 ? a.currencies[0] : book.currency)));
    return of.size === 1 ? { currency: [...of][0], why: named.length ? `as the book has ${named[0].name}` : "as all the book's cash is" } : of.size ? { among: [...of] } : null;
}

/**
 * Reads a file from a bank, whatever it is: a list of statements. Options are those of csv.js;
 * with `book`, a file that does not say its currency has that of the book's account.
 */
export function readBank(source, { book = null, ...rest } = {}) {
    const options = book ? { units: book.units, instead: currencyIn(book, textOf(source)), ...rest } : rest, text = textOf(source).replace(/^\ufeff/, ''), list = /<OFX>/i.test(text) ? readOfx(text, options) : /<(\w+:)?BkToCstmrStmt/.test(text) ? readCamt(text, options) : /^(\{.*)?:20:/m.test(text) && /^:60[FM]:/m.test(text) ? readMt940(text, options) : [readCsv(text, options)];
    if (/^\s*</.test(text) && !list.length) throw new LedgerError('The file has no statement of an account in it.');
    return list.map((s) => settle(s, options.units));
}

/** Holds what opens, moves and closes against each other. */
function settle(s, declared) {
    s.questions = s.questions || []; s.how = s.how || [];
    if (s.opening !== null && s.closing !== null && !s.questions.length) {
        const off = s.opening + sum(s.lines, (l) => l.amount) - s.closing;
        if (off) s.problems.push(`The lines do not lead from what it opens with to what it closes with: ${money(off, s.currency, declared)} is left over, so lines are missing or read wrongly.`);
        else s.how.push(`${s.lines.length} lines lead from ${money(s.opening, s.currency, declared)} to ${money(s.closing, s.currency, declared)}.`);
    }
    const days = s.lines.map((l) => l.date).sort();
    s.from = s.from || days[0] || null; s.to = s.to || days[days.length - 1] || null;
    return s;
}
const blank = (format, account, currency) => ({ format, account: bare(account), currency, from: null, to: null, opening: null, closing: null, lines: [], problems: [] });

// ---- OFX, QFX -----------------------------------------------------------------------------

/** Both the older form, whose values have no end tags, and the XML one. */
export function readOfx(text, { units: declared } = {}) {
    const value = (s, k) => { const m = new RegExp(`<${k}>([^<\\r\\n]*)`, 'i').exec(s); return m ? tidy(m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')) : ''; };
    const dayOf = (s) => { const m = /^(\d{4})(\d\d)(\d\d)/.exec(s), d = m && isoOf(+m[1], +m[2], +m[3]); return d && isDay(d) ? d : null; };
    const out = [];
    for (const m of text.matchAll(/<(STMTRS|CCSTMTRS)>([\s\S]*?)(?=<\/\1>|<STMTTRNRS>|<CCSTMTTRNRS>|$)/gi)) {
        const s = m[2], currency = value(s, 'CURDEF') || 'USD', st = blank('OFX', value(s, 'ACCTID'), currency), at = s.search(/<LEDGERBAL>/i);
        for (const t of s.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|$)/gi)) {
            const date = dayOf(value(t[1], 'DTPOSTED')), name = value(t[1], 'NAME') || value(t[1], 'PAYEE'), memo = value(t[1], 'MEMO');
            if (!date) { st.problems.push(`A line has the day '${value(t[1], 'DTPOSTED')}', which is none, and was left out.`); continue; }
            st.lines.push({ date, amount: units(value(t[1], 'TRNAMT'), currency, declared), currency, payee: name || memo, text: memo === name ? '' : memo, ref: value(t[1], 'FITID'), other: '', number: value(t[1], 'CHECKNUM') });
        }
        st.from = dayOf(value(s, 'DTSTART')); st.to = dayOf(value(s, 'DTEND'));
        if (at >= 0) { const b = s.slice(at); st.balance = { amount: units(value(b, 'BALAMT'), currency, declared), date: dayOf(value(b, 'DTASOF')) }; }
        out.push(st);
    }
    return out;
}

// ---- CAMT.053 -------------------------------------------------------------------------------

export function readCamt(text, { units: declared } = {}) {
    const root = readXml(text), out = [];
    for (const s of root.find('Stmt')) {
        const first = s.get('Bal/Amt'), currency = s.text('Acct/Ccy') || (first && first.at.Ccy) || '', st = blank('CAMT.053', s.text('Acct/Id/IBAN') || s.text('Acct/Id/Othr/Id'), currency);
        const signed = (n, path = 'Amt') => units(n.text(path), n.get(path).at.Ccy || currency, declared) * (n.text('CdtDbtInd') === 'DBIT' ? -1 : 1), dayIn = (n) => (n ? (n.text('Dt') || n.text('DtTm')).slice(0, 10) : '');
        for (const b of s.all('Bal')) {
            const code = b.text('Tp/CdOrPrtry/Cd');
            // A statement in parts may have interim balances; the first and the last count.
            if ((code === 'OPBD' || code === 'PRCD') && (st.opening === null || code === 'OPBD')) { st.opening = signed(b); st.from = dayIn(b.get('Dt')) || null; }
            if (code === 'CLBD') { st.closing = signed(b); st.to = dayIn(b.get('Dt')) || null; }
        }
        for (const e of s.all('Ntry')) {
            if ((e.text('Sts/Cd') || e.text('Sts')) === 'PDNG') continue;
            const date = dayIn(e.get('BookgDt')) || dayIn(e.get('ValDt')), amount = signed(e), parts = e.all('NtryDtls/TxDtls');
            if (!isDay(date)) { st.problems.push(`An entry of ${e.text('Amt')} has no day and was left out.`); continue; }
            const ref = e.text('AcctSvcrRef') || e.text('NtryRef');
            const lineOf = (d, v, k) => {
                const side = v < 0 ? 'Cdtr' : 'Dbtr', name = d && (d.text(`RltdPties/${side}/Nm`) || d.text(`RltdPties/${side}/Pty/Nm`)), said = d ? [...d.all('RmtInf/Ustrd').map((u) => u.text()), d.text('RmtInf/Strd/CdtrRefInf/Ref')].filter(Boolean).join(' ') : '', info = tidy(e.text('AddtlNtryInf'));
                return { date, amount: v, currency, payee: tidy(name) || tidy(said) || info, text: tidy(said) || info, ref: (d && d.text('Refs/AcctSvcrRef')) || (ref && k !== null ? `${ref}/${k + 1}` : ref), other: d ? bare(d.text(`RltdPties/${side}Acct/Id/IBAN`) || d.text(`RltdPties/${side}Acct/Id/Othr/Id`)) : '' };
            };
            // Many payments booked as one sum are taken apart where their amounts are given and add up.
            const each = parts.map((d) => (d.get('Amt') ? signed({ text: (p) => (p === 'CdtDbtInd' ? d.text(p) || e.text(p) : d.text(p)), get: (p) => d.get(p) }) : d.get('AmtDtls/TxAmt/Amt') ? units(d.text('AmtDtls/TxAmt/Amt'), d.get('AmtDtls/TxAmt/Amt').at.Ccy || currency, declared) * (amount < 0 ? -1 : 1) : null));
            if (parts.length > 1 && each.every((v) => v !== null) && sum(each) === amount) parts.forEach((d, k) => st.lines.push(lineOf(d, each[k], k)));
            else st.lines.push(lineOf(parts[0], amount, null));
        }
        out.push(st);
    }
    return out;
}

// ---- MT940 ----------------------------------------------------------------------------------

const century = (yy) => (+yy > 79 ? 1900 : 2000) + +yy;

/** What :86: says, in the forms banks use: /NAME/.../REMI/..., ?20...?32..., or free text. */
function detailsOf(said) {
    const joined = said.join('');
    if (/\?\d\d/.test(joined)) {
        const f = {};
        for (const m of joined.matchAll(/\?(\d\d)([^?]*)/g)) f[m[1]] = m[2];
        const run = (a, b) => { let s = ''; for (let i = a; i <= b; i++) s += f[String(i)] || ''; return tidy(s); };
        return { payee: tidy((f[32] || '') + (f[33] || '')), text: run(20, 29) || tidy(f['00']), other: bare(f[31]) };
    }
    if (/\/(NAME|REMI|IBAN|CNTP|EREF)\//.test(joined)) {
        const key = /\/(TRTP|IBAN|BIC|NAME|REMI|EREF|CNTP|ORDP|BENM|CSID|MARF|KREF|SVWZ|ISDT|PURP|ID|ADDR|USTD|STRD|CDTRREFTP|CDTRREF|ULTC|ULTD)\//, bits = joined.split(key), f = {};
        for (let i = 1; i + 1 < bits.length; i += 2) if (f[bits[i]] === undefined || !f[bits[i]].trim()) f[bits[i]] = bits[i + 1];
        const cp = (f.CNTP || '').split('/');
        return { payee: tidy(f.NAME || cp[2]).replace(/\/+$/, ''), text: tidy(f.USTD || f.CDTRREF || f.REMI || f.SVWZ).replace(/^\/+|\/+$/g, ''), other: bare(f.IBAN || cp[0]).replace(/\/+$/, '') };
    }
    return { payee: tidy(said[0]), text: tidy(said.join(' ')), other: '' };
}

export function readMt940(text, { units: declared } = {}) {
    const fields = [], out = [];
    for (const raw of text.split(/\r?\n/)) {
        const m = /^(?:\{.*\{4:)?:(\d\d[A-Z]?):(.*)$/.exec(raw);
        if (m) fields.push([m[1], [m[2]]]);
        else if (raw.trim() && !/^-\}?\s*$|^\{/.test(raw) && fields.length) fields[fields.length - 1][1].push(raw);
    }
    let st = null, line = null;
    const balance = (s) => { const m = /^([CD])(\d\d)(\d\d)(\d\d)([A-Z]{3})([\d,]+)/.exec(s); if (!m) throw new LedgerError(`'${s}' is not a balance of an MT940 statement.`); return { currency: m[5], date: isoOf(century(m[2]), +m[3], +m[4]), amount: units(m[6], m[5], declared) * (m[1] === 'D' ? -1 : 1) }; };
    for (const [k, said] of fields) {
        if (k === '20') { st = blank('MT940', '', ''); line = null; out.push(st); continue; }
        if (!st) continue;
        if (k === '25') { const m = /^(.*?)(?:\s*([A-Z]{3}))?$/.exec(said[0].trim()); st.account = bare(m[1]).split('/').pop(); }
        if (k === '60F' || (k === '60M' && st.opening === null)) { const b = balance(said[0]); st.opening = b.amount; st.currency = b.currency; st.from = b.date; }
        if (k === '62F' || k === '62M') { const b = balance(said[0]); st.closing = b.amount; st.to = b.date; line = null; }
        if (k === '61') {
            const m = /^(\d\d)(\d\d)(\d\d)(\d\d)?(\d\d)?(R?[CD])([A-Z])?([\d,]+)([A-Z][A-Z0-9]{3})?(.*?)(?:\/\/(.*))?$/.exec(said[0]);
            if (!m) { st.problems.push(`The line '${said[0]}' is not read.`); line = null; continue; }
            const valued = isoOf(century(m[1]), +m[2], +m[3]);
            let date = valued;
            // The day of booking has no year; it is the one nearest the day of value.
            if (m[4]) { const y = +valued.slice(0, 4) + (+m[4] === 1 && +m[2] === 12 ? 1 : +m[4] === 12 && +m[2] === 1 ? -1 : 0); date = isoOf(y, +m[4], +m[5]); }
            const sign = m[6] === 'C' || m[6] === 'RD' ? 1 : -1, own = tidy(m[10]);
            line = { date, amount: units(m[8], st.currency, declared) * sign, currency: st.currency, payee: '', text: tidy(said.slice(1).join(' ')), ref: tidy(m[11]) || (own === 'NONREF' ? '' : own), other: '' };
            st.lines.push(line);
        }
        if (k === '86' && line) { const d = detailsOf(said); line.payee = d.payee || line.text; line.text = d.text || line.text; line.other = d.other; }
    }
    return out;
}
