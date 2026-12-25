// apps/sheet/refs.js — the names of cells, and the places formulas speak of.
// Rows and columns count from 0 here, as in lib/grid; bro.sheet counts from 1.

export const MAX_ROW = 1048575, MAX_COL = 16383;
const NAMES = [];
export const colName = (c) => NAMES[c] ?? (NAMES[c] = bro.sheet.columnName(c + 1));
export const cellName = (r, c) => colName(c) + (r + 1);
export const rangeName = ({ r0, c0, r1, c1 }) => (r0 === r1 && c0 === c1 ? cellName(r0, c0) : `${cellName(r0, c0)}:${cellName(r1, c1)}`);
export const quoteSheet = (name) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`);
const plainSheet = (s) => (s[0] === "'" ? s.slice(1, -1).replace(/''/g, "'") : s);

const END = /^(\$?)([A-Za-z]{0,3})(\$?)(\d*)$/;
/** One end of a range: `{ r, c, fixR, fixC }`, r or c -1 where it names none; null when it is no such thing. */
function endOf(text) {
    let m = END.exec(text);
    if (!m || (!m[2] && !m[4])) return null;
    // In $5 the sign belongs to the row.
    if (!m[2]) m = [m[0], '', '', m[1] || m[3], m[4]];
    const c = m[2] ? bro.sheet.columnNumber(m[2].toUpperCase()) - 1 : -1, r = m[4] ? Number(m[4]) - 1 : -1;
    return r > MAX_ROW || c > MAX_COL || (m[4] && r < 0) ? null : { r, c, fixR: !!m[3], fixC: !!m[1] };
}

/** 'B2', 'B2:D9', 'B:D', '2:9' or "'My sheet'!B2" as `{ sheet, r0, c0, r1, c1, a, b }`; null when it is none. */
export function readRange(text) {
    const cut = text.lastIndexOf('!'), sheet = cut < 0 ? null : plainSheet(text.slice(0, cut)), [p, q, more] = text.slice(cut + 1).split(':');
    const a = endOf(p), b = q === undefined ? a : endOf(q);
    if (!a || !b || more !== undefined || (a.r < 0) !== (b.r < 0) || (a.c < 0) !== (b.c < 0) || (q === undefined && (a.r < 0 || a.c < 0))) return null;
    return { sheet, a, b, r0: a.r < 0 ? 0 : Math.min(a.r, b.r), r1: a.r < 0 ? MAX_ROW : Math.max(a.r, b.r), c0: a.c < 0 ? 0 : Math.min(a.c, b.c), c1: a.c < 0 ? MAX_COL : Math.max(a.c, b.c) };
}
/** The ranges of 'A1:B2 D4' or 'A1:B2,D4'. */
export const rangesOf = (ref) => String(ref).split(/[\s,]+/).map(readRange).filter(Boolean);
export const inRange = (r, row, col) => row >= r.r0 && row <= r.r1 && col >= r.c0 && col <= r.c1;

const PARTS = /"(?:[^"]|"")*"|(?:(?:'(?:[^']|'')+'|[A-Za-z_\u00c0-\uffff][\w.\u00c0-\uffff]*)!)?(?:\$?[A-Za-z]{1,3}\$?\d{1,7}(?::\$?[A-Za-z]{1,3}\$?\d{1,7})?|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}|\$?\d{1,7}:\$?\d{1,7})(?![\w(.!])/g;

/** The places a formula names: `[{ at, end, text, sheet, r0, ... }]`, `at` and `end` in its text. */
export function refsIn(formula) {
    const out = [];
    if (!formula || formula[0] !== '=') return out;
    PARTS.lastIndex = 0;
    for (let m; (m = PARTS.exec(formula));) {
        if (m[0][0] === '"') continue;
        // The end of a longer name is no cell: the AXB12 of TAXB12.
        if (/[\w.$\u00c0-\uffff\[]/.test(formula[m.index - 1] || '')) continue;
        const r = readRange(m[0]);
        if (r) out.push({ ...r, at: m.index, end: m.index + m[0].length, text: m[0] });
    }
    return out;
}

const endText = (e, dr, dc) => {
    const r = e.r < 0 ? -1 : e.fixR ? e.r : e.r + dr, c = e.c < 0 ? -1 : e.fixC ? e.c : e.c + dc;
    if ((e.r >= 0 && (r < 0 || r > MAX_ROW)) || (e.c >= 0 && (c < 0 || c > MAX_COL))) return null;
    return `${c < 0 ? '' : (e.fixC ? '$' : '') + colName(c)}${r < 0 ? '' : (e.fixR ? '$' : '') + (r + 1)}`;
};
/** A formula as it reads so many rows down and columns to the right. */
export function shift(formula, dr, dc) {
    let out = '', at = 0;
    for (const f of refsIn(formula)) {
        const cut = f.text.lastIndexOf('!') + 1, a = endText(f.a, dr, dc), b = f.a === f.b ? a : endText(f.b, dr, dc);
        out += formula.slice(at, f.at) + f.text.slice(0, cut) + (a === null || b === null ? '#REF!' : f.a === f.b ? a : `${a}:${b}`);
        at = f.end;
    }
    return out + formula.slice(at);
}
/** B2, $B$2, B$2, $B2 and round again, of the place at the caret: `{ text, caret }`, or null. */
export function turnFixed(formula, caret) {
    const f = refsIn(formula).find((x) => caret >= x.at && caret <= x.end);
    if (!f) return null;
    const cut = f.text.lastIndexOf('!') + 1, next = [[true, true], [true, false], [false, true], [false, false]], was = next.findIndex(([r, c]) => r === f.a.fixR && c === f.a.fixC), [fixR, fixC] = next[(was + 1) % 4];
    const a = endText({ ...f.a, fixR, fixC }, 0, 0), b = endText({ ...f.b, fixR, fixC }, 0, 0), t = f.text.slice(0, cut) + (f.a === f.b ? a : `${a}:${b}`);
    return { text: formula.slice(0, f.at) + t + formula.slice(f.end), caret: f.at + t.length };
}

// --- functions -------------------------------------------------------------------------------------

/** Those offered while a formula is typed, with what they take. */
const LIST = `
ABS(number)|AND(condition, ...)|AVERAGE(number, ...)|AVERAGEIF(range, criterion, [average])|AVERAGEIFS(average, range, criterion, ...)|CEILING(number, step)
CHOOSE(index, value, ...)|CONCAT(text, ...)|CORREL(ys, xs)|COUNT(value, ...)|COUNTA(value, ...)|COUNTBLANK(range)|COUNTIF(range, criterion)|COUNTIFS(range, criterion, ...)
DATE(year, month, day)|DATEDIF(start, end, unit)|DAY(date)|DAYS(end, start)|EDATE(date, months)|EOMONTH(date, months)|EXACT(text, text)|EXP(number)
FILTER(array, include, [empty])|FIND(text, within, [start])|FLOOR(number, step)|FORECAST(x, ys, xs)|FREQUENCY(data, bins)|FV(rate, periods, payment)|HLOOKUP(value, table, row, [near])|HOUR(time)
IF(condition, then, else)|IFERROR(value, instead)|IFNA(value, instead)|IFS(condition, value, ...)|INDEX(array, row, [column])|INT(number)|INTERCEPT(ys, xs)|IRR(values)|ISBLANK(value)|ISERROR(value)|ISNUMBER(value)|ISTEXT(value)
LAMBDA(name, ..., formula)|LARGE(array, k)|LEFT(text, [count])|LEN(text)|LET(name, value, ..., formula)|LN(number)|LOG(number, [base])|LOWER(text)|MATCH(value, array, [kind])|MAX(number, ...)|MAXIFS(max, range, criterion, ...)|MEDIAN(number, ...)|MID(text, start, count)|MIN(number, ...)|MINIFS(min, range, criterion, ...)|MINUTE(time)|MOD(number, divisor)|MODE(number, ...)|MONTH(date)
NETWORKDAYS(start, end, [holidays])|NOT(condition)|NOW()|NPV(rate, value, ...)|OFFSET(place, rows, columns)|OR(condition, ...)|PERCENTILE(array, k)|PERCENTRANK(array, x)|PI()|PMT(rate, periods, present)|POWER(number, power)|PRODUCT(number, ...)|PROPER(text)|PV(rate, periods, payment)|QUARTILE(array, quart)|QUOTIENT(number, divisor)
RAND()|RANDBETWEEN(low, high)|RANK(number, array, [order])|REPLACE(text, start, count, new)|REPT(text, times)|RIGHT(text, [count])|ROUND(number, digits)|ROUNDDOWN(number, digits)|ROUNDUP(number, digits)|ROW([place])|ROWS(array)|RSQ(ys, xs)|SEARCH(text, within, [start])|SEQUENCE(rows, [columns], [start], [step])|SIGN(number)|SLOPE(ys, xs)|SMALL(array, k)|SORT(array, [index], [order])|SORTBY(array, by, [order])|SQRT(number)|STDEV(number, ...)|STDEVP(number, ...)|SUBSTITUTE(text, old, new)|SUBTOTAL(function, range)|SUM(number, ...)|SUMIF(range, criterion, [sum])|SUMIFS(sum, range, criterion, ...)|SUMPRODUCT(array, ...)|SWITCH(value, case, result, ...)
TEXT(value, format)|TEXTJOIN(between, skipEmpty, text, ...)|TIME(hour, minute, second)|TODAY()|TRANSPOSE(array)|TRIM(text)|TRUNC(number, [digits])|UNIQUE(array)|UPPER(text)|VALUE(text)|VAR(number, ...)|VLOOKUP(value, table, column, [near])|WEEKDAY(date, [kind])|WEEKNUM(date)|WORKDAY(start, days)|XLOOKUP(value, lookup, return, [missing])|XMATCH(value, array)|YEAR(date)|YEARFRAC(start, end)`;
export const FUNCTIONS = new Map(LIST.trim().split(/[|\n]/).map((s) => [s.slice(0, s.indexOf('(')), s.slice(s.indexOf('('))]));

const outsideText = (s) => (s.match(/"/g) || []).length % 2 === 0;
/** What may stand where the caret is: functions and names that begin so, for lib/grid's list. */
export function completions(text, caret, names = []) {
    const before = text.slice(0, caret), m = /(^|[^\w.!$'"\]])([A-Za-z_][\w.]*)$/.exec(before);
    if (text[0] !== '=' || !m || !outsideText(before) || /^[\w(]/.test(text.slice(caret))) return [];
    const s = m[2].toUpperCase(), from = caret - m[2].length;
    return [
        ...names.filter((n) => n.toUpperCase().startsWith(s) && n.toUpperCase() !== s).map((n) => ({ text: n, note: 'a name', from, stay: true })),
        ...[...FUNCTIONS].filter(([f]) => f.startsWith(s)).sort((a, b) => a[0].length - b[0].length || (a[0] < b[0] ? -1 : 1)).slice(0, 9).map(([f, args]) => ({ text: f + '(', label: f, note: args, from, stay: true })),
    ];
}
/** The function the caret is inside of, and which of what it takes: `{ name, args, at }`, or null. */
export function callAt(text, caret) {
    if (text[0] !== '=') return null;
    const open = [];
    let quoted = false;
    for (let i = 1; i < caret; i++) {
        const c = text[i];
        if (c === '"') quoted = !quoted;
        if (quoted) continue;
        if (c === '(') open.push({ name: (/([A-Za-z_][\w.]*)$/.exec(text.slice(0, i)) || [])[1], at: 0 });
        else if (c === ')') open.pop(); else if (c === ',' && open.length) open[open.length - 1].at++;
    }
    const f = open.reverse().find((o) => o.name);
    return f && FUNCTIONS.has(f.name.toUpperCase()) ? { name: f.name.toUpperCase(), args: FUNCTIONS.get(f.name.toUpperCase()), at: f.at } : null;
}
/** Whether a cell that is clicked goes into the text at the caret. */
export const wantsPlace = (text, caret) => text[0] === '=' && outsideText(text.slice(0, caret)) && /[=(,+\-*/^&<>:;]\s*$/.test(text.slice(0, caret));
