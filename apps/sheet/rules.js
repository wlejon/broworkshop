// apps/sheet/rules.js — how conditional formats look, and what may be typed into a
// cell. Where a format holds is bro.sheet's to say (sheet.highlighted).

import { cellName, inRange, rangesOf, shift } from './refs.js';

const DAY = 86400000;
const num = (v) => (v instanceof Date ? +v : v);
const textOf = (v) => (v === null ? '' : typeof v === 'object' && 'error' in v ? v.error : String(v)).toLowerCase();

// --- conditional formats --------------------------------------------------------------------------------

const CANVAS = document.createElement('canvas').getContext('2d');
const rgb = (css) => { CANVAS.fillStyle = '#000000'; CANVAS.fillStyle = css; const s = String(CANVAS.fillStyle), h = /^#(..)(..)(..)/.exec(s); return h ? h.slice(1).map((x) => parseInt(x, 16)) : (s.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number); };
/** Black or white, whichever is read on this ground. */
const inkOn = (css) => { const [r, g, b] = rgb(css); return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#1a1d23' : '#ffffff'; };

const ICON = ['#d64545', '#e8853a', '#e6b422', '#9bbf3b', '#3f9e4d'];
/** Which of `count` marks: arrows from down to up, or discs from red to green. */
const icon = ({ set, index, count }) => (ctx, x, y, s) => {
    const t = count < 2 ? 1 : index / (count - 1);
    ctx.fillStyle = /Gray/i.test(set) ? '#7a808c' : ICON[Math.round(t * 4)]; ctx.beginPath();
    if (/Arrow|Triangle/i.test(set)) {
        const a = (0.5 - t) * Math.PI, cx = x + s / 2, cy = y + s / 2, p = (u, v) => [cx + Math.cos(a) * u - Math.sin(a) * v, cy + Math.sin(a) * u + Math.cos(a) * v];
        [[s / 2, 0], [0, -s / 2], [0, -s / 6], [-s / 2, -s / 6], [-s / 2, s / 6], [0, s / 6], [0, s / 2]].forEach(([u, v], i) => (i ? ctx.lineTo(...p(u, v)) : ctx.moveTo(...p(u, v))));
    } else ctx.arc(x + s / 2, y + s / 2, s / 2 - 1, 0, Math.PI * 2);
    ctx.fill();
};

/** A cell's style with what its sheet's formats make of it: `{ style, bar, icon, only }`, `icon` a function that draws it. Rows and columns from 0. */
export function dressed(sheet, row, col, own = {}) {
    const h = sheet.highlighted(row + 1, col + 1);
    if (!h) return { style: own };
    const over = h.style || {}, style = { ...own, ...over };
    // A ground that comes without an ink of its own must still be read on.
    if (over.fill && !over.color && !own.color) style.color = inkOn(over.fill);
    return { style, bar: h.bar || null, icon: h.icon ? icon(h.icon) : null, only: !!h.only };
}

// --- what may be typed ---------------------------------------------------------------------------------

/** The validation a cell has, or null; the last that was set counts. */
export function validationAt(sheet, row, col) { const all = sheet.validations.filter((v) => rangesOf(v.ref).some((r) => inRange(r, row, col))); return all[all.length - 1] || null; }

/** The choices of a validation as texts, or null. */
export function choicesOf(book, sheet, rule) {
    if (!rule || !rule.list) return null;
    if (Array.isArray(rule.list)) return rule.list.map(String);
    const text = rule.list.replace(/^=/, ''), r = rangesOf(book.names[text] ? String(book.names[text]).replace(/^=/, '') : text)[0];
    if (!r) return null;
    const s = r.sheet ? book.sheet(r.sheet) : sheet;
    return s.rows(`${cellName(r.r0, r.c0)}:${cellName(Math.min(r.r1, s.rowCount - 1), r.c1)}`).flat().filter((v) => v !== null).map(String);
}

const within = (n, when, a) => {
    if (when === 'between' || when === 'notBetween') { const [lo, hi] = [num(a[0]), num(a[1])].sort((x, y) => x - y); return (n >= lo && n <= hi) === (when === 'between'); }
    const b = num(a);
    return when === '=' ? n === b : when === '<>' ? n !== b : when === '>' ? n > b : when === '>=' ? n >= b : when === '<' ? n < b : when === '<=' ? n <= b : true;
};

/** Why a value may not stand in the cell at `row`, `col`, or null. Formulas are not held to it. */
export function refusal(book, sheet, rule, v, row, col) {
    if (!rule || (v === null && rule.blank !== false)) return null;
    const say = (s) => rule.message || s, choices = choicesOf(book, sheet, rule), first = rangesOf(rule.ref)[0], ref = cellName(row, col);
    // Its formulas are written as for the first cell of its range.
    const work = (f) => { try { const x = sheet.evaluate(shift(f[0] === '=' ? f : '=' + f, row - first.r0, col - first.c0), ref); return Array.isArray(x) ? x[0][0] : x; } catch { return null; } };
    if (choices) return choices.some((c) => c.toLowerCase() === textOf(v)) ? null : say(`It is one of ${choices.slice(0, 6).join(', ')}${choices.length > 6 ? '...' : ''}`);
    if (rule.formula) {
        // It speaks of the cell itself, so the value is put there for as long as that takes.
        const before = book.mark();
        try { sheet.set(ref, typeof v === 'string' ? { text: v } : v); const x = work(rule.formula); return x === true || (typeof x === 'number' && x !== 0) ? null : say(`It must hold that ${rule.formula.replace(/^=/, '')}`); } finally { book.rewind(before); }
    }
    if (!rule.type) return null;
    const size = rule.type === 'textLength' ? textOf(v).length : num(v);
    if (typeof size !== 'number') return say(rule.type === 'date' ? 'It is a date' : 'It is a number');
    if (rule.type === 'whole' && !Number.isInteger(size)) return say('It is a whole number');
    // A date comes out of a formula as its number, days from the end of 1899.
    const limit = (x) => { if (typeof x !== 'string' || x[0] !== '=') return num(x); const n = work(x); return typeof n === 'number' && rule.type === 'date' ? (n - 25569) * DAY : n; };
    const lo = limit(rule.min), hi = limit(rule.max), w = (x) => (rule.type === 'date' ? new Date(x).toISOString().slice(0, 10) : x);
    if (typeof lo === 'number' && size < lo) return say(`It is at least ${w(lo)}`);
    if (typeof hi === 'number' && size > hi) return say(`It is at most ${w(hi)}`);
    if (rule.when) { const a = Array.isArray(rule.value) ? rule.value.map(limit) : limit(rule.value); if ([].concat(a).every((x) => typeof x === 'number') && !within(size, rule.when, a)) return say(`It is ${rule.when} ${[].concat(a).map(w).join(' and ')}`); }
    return null;
}
