// lib/assembly/bill.js — the bill of materials: every part once with its number, how many,
// what it is made of and what it weighs, and from that what to buy, to saw and to make.

import { cutting } from './profiles.js';

const mm = (v) => String(+v.toFixed(1));
const grams = (kg) => (kg >= 1 ? `${kg.toFixed(2)} kg` : `${(kg * 1000).toFixed(kg < 0.01 ? 1 : 0)} g`);
const KINDS = [['made', 'To make'], ['sawn', 'To saw'], ['bought', 'To buy']];

/**
 * An assembly's bill:
 *
 *   rows   [{ item, count, name, names, note, material, mass (kg, of one), all (kg), kind }],
 *          kind 'made', 'sawn' (from a bar) or 'bought'; parts of one solid or one note are one row
 *   count  of all parts; mass of all of them, kg
 *   bars   what is sawn from which bar, as `cutting` gives it
 */
export class Bill {
    constructor(asm, { kerf = 3 } = {}) {
        const rows = [], pieces = [];
        for (const p of asm.parts.values()) {
            if (!p.solid) continue;
            const old = rows.find((r) => r.solid === p.solid || (p.note && r.note === p.note && r.material === p.material));
            if (p.stock) pieces.push({ name: p.name, stock: p.stock });
            if (old) { old.names.push(p.name); continue; }
            const { size } = p.solid.bounds;
            rows.push({ solid: p.solid, names: [p.name], note: p.note || '', material: p.material, mass: asm.massOf(p.name).mass, kind: p.stock ? 'sawn' : p.bought ? 'bought' : 'made', size: size.map(mm).join(' x ') });
        }
        // What is made first, then what is sawn, then what is bought.
        rows.sort((a, b) => KINDS.findIndex(([k]) => k === a.kind) - KINDS.findIndex(([k]) => k === b.kind));
        this.rows = rows.map(({ solid, names, ...r }, i) => ({ item: i + 1, count: names.length, name: called(names), names, ...r, all: r.mass * names.length }));
        this.count = rows.reduce((n, r) => n + r.names.length, 0);
        this.mass = this.rows.reduce((n, r) => n + r.all, 0);
        this.bars = pieces.length ? cutting(pieces, { kerf }) : [];
    }
    /** The row of a part. */
    of(name) { const r = this.rows.find((k) => k.names.includes(name)); if (!r) throw new RangeError(`assembly.bill: there is no part '${name}'`); return r; }

    text() {
        const out = [];
        for (const [kind, title] of KINDS) {
            const mine = this.rows.filter((r) => r.kind === kind);
            if (!mine.length) continue;
            out.push(`${title}:`);
            for (const r of mine) out.push(`  ${String(r.item).padStart(2)}  ${String(r.count).padStart(3)} x ${kind === 'made' ? `${r.name}, ${r.material || 'its own material'}, ${r.size} mm${r.note ? `, ${r.note}` : ''}` : `${r.note || r.name}${r.note && r.name !== r.note ? ` (${r.name})` : ''}`}, ${grams(r.mass)}${r.count > 1 ? ` each, ${grams(r.all)}` : ''}`);
        }
        for (const b of this.bars) {
            out.push(`From ${b.bars.length} ${b.bars.length > 1 ? 'bars' : 'bar'} of ${b.stock}, ${mm(b.bars[0].length)} long:`);
            b.bars.forEach((r, i) => out.push(`  bar ${i + 1}: ${r.cuts.map((c) => `${mm(c.length)} (${c.name})`).join(' + ')}, ${mm(r.left)} left`));
        }
        out.push(`${this.count} parts, ${grams(this.mass)}.`);
        return out.join('\n');
    }
    /** With commas, a line for each row. */
    csv() {
        const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
        return [['item', 'count', 'name', 'what', 'material', 'kind', 'size_mm', 'mass_g', 'all_g'], ...this.rows.map((r) => [r.item, r.count, r.name, r.note, r.material, r.kind, r.size, (r.mass * 1000).toFixed(2), (r.all * 1000).toFixed(2)])].map((r) => r.map(q).join(',')).join('\n') + '\n';
    }
}

// What several alike are called: 'foot' for 'foot 1', 'foot 2' and so on.
function called(names) {
    if (names.length < 2) return names[0];
    const bare = names.map((n) => n.replace(/\s*\d+$/, ''));
    return bare.every((n) => n && n === bare[0]) ? bare[0] : names.length > 3 ? `${names[0]} and ${names.length - 1} more` : names.join(', ');
}

export const bill = (asm, options) => new Bill(asm, options);
