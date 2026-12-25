// apps/data/head.js — what stands under each column's name in the grid: how its
// values lie, its likely type, what is missing, what is odd, and the table it
// leads to. A `headDetail` of lib/grid.

import { isOpen } from './checks.js';
import { hasProfile, percent, profileOf, say, show } from './about.js';

export const TYPES = { f64: 'number', f32: 'number', i32: 'whole number', bool: 'yes or no', string: 'text', date: 'date' };
/** The kinds of warning that say a column is not what it is held as. */
const LIKELY = { 'numbers as text': 'number in text', 'dates as text': 'date in text', 'mixed types': 'mixed' };

/** A column's type as it is meant: 'date', 'id', 'category (6)', 'number in text'. */
export function likely(p, column, c) {
    const w = p.warnings.find((x) => x.column === column && LIKELY[x.kind]), o = p.columns[column];
    if (w) return LIKELY[w.kind];
    if (!o || (o.distinct === 0 && o.missing)) return 'empty';
    if (o.type === 'date') return o.day ? 'day' : 'time';
    if (o.id || (o.unique && /(^|_)(id|no|nr|code|key|sku)$/i.test(column))) return 'id';
    if (o.codes) return 'code';
    if (o.type === 'string' && o.distinct <= 50 && c.length > o.distinct * 2) return `category (${o.distinct})`;
    return TYPES[o.type];
}

export class Heads {
    /** `ask()` is called when a profile is wanted that is not made yet. */
    constructor(ask) { this.ask = ask; this.height = 60; this.item = null; this.keys = []; this.found = []; }
    show(item, keys, found) { this.item = item; this.keys = keys; this.found = found; }

    /** `{ type, missing, odd, key, range }` of a column, or null until it is known. */
    of(column) {
        if (!this.item || !this.item.table.columns.has(column)) return null;
        if (!hasProfile(this.item.table)) { this.ask(); return null; }
        const { table, name } = this.item, p = profileOf(table), o = p.columns[column], c = table.columns.get(column), odd = this.found.filter((f) => f.column === column && isOpen(f) && f.kind !== 'missing');
        const key = this.keys.find((k) => k.from.name === name && k.from.column === column), back = this.keys.filter((k) => k.to.name === name && k.to.column === column);
        const range = o.min === undefined || Number.isNaN(o.min) ? (o.type === 'string' ? `${say(o.distinct)} different` : '') : `${show(o.min)} to ${show(o.max)}`;
        return { type: likely(p, column, c), missing: o.missing, rows: p.rows, odd: odd.length, grave: odd.some((f) => f.level === 'high'), key: key ? `to ${key.to.name}` : back.length ? `key of ${back.map((k) => k.from.name).join(', ')}` : '', range };
    }
    /** The same in words, for those who do not see it. */
    say(column) {
        const o = this.of(column.key);
        return o ? [o.type, o.range, o.missing ? `${percent(o.missing, o.rows)} missing` : 'none missing', o.odd ? `${o.odd} ${o.odd === 1 ? 'problem' : 'problems'}` : '', o.key].filter(Boolean).join(', ') : 'not counted yet';
    }

    paint(view, column, { x, y, w }) {
        const { ctx, grid } = view, { theme: th } = grid, o = this.of(column.key), font = view.font(false, false, 11);
        view.spark(column, x - 4, y, w + 6, 20);
        if (!o) return;
        const text = (s, at, color, right) => { const room = w - (right ? view.measure(right.text, font) + 6 : 0), t = view.fit(s, room, font); ctx.font = font; ctx.fillStyle = color; ctx.fillText(t, x, at); if (right) { ctx.fillStyle = right.color; ctx.fillText(right.text, x + w - view.measure(right.text, font), at); } };
        // What is missing, as a line the length of its share.
        ctx.fillStyle = th.barPale; ctx.fillRect(x, y + 22, w, 2);
        if (o.missing) { ctx.fillStyle = th.error; ctx.fillRect(x, y + 22, Math.max(2, (w * o.missing) / o.rows), 2); }
        text(o.type, y + 33, th.headInk, o.missing ? { text: `${percent(o.missing, o.rows)} empty`, color: th.error } : null);
        text(o.key || o.range, y + 48, o.key ? th.active : th.muted, o.odd ? { text: `${o.odd} ${o.odd === 1 ? 'problem' : 'problems'}`, color: o.grave ? th.error : th.muted } : null);
    }
}
