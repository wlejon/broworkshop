// lib/figure/rows.js — from marks back to the rows of the data, and from rows
// to the marks they are in: what a brush, a link and a transition go by.
//
// A layer whose marks are single rows has `rows`: 'all' when mark i is row i,
// else the row of each. A layer whose marks sum rows up has `members`.

/** Which rows are behind each of `n` marks. `fill(add)` calls `add(mark, row)` for each row once; it runs when first needed. */
export class Members {
    constructor(n, fill) { this.n = n; this._fill = fill; }
    _read() {
        if (this.start) return this;
        const m = [], r = [], start = new Int32Array(this.n + 1);
        let top = -1;
        this._fill((mark, row) => { if (mark < 0 || mark >= this.n || row < 0) return; m.push(mark); r.push(row); start[mark + 1]++; if (row > top) top = row; });
        for (let i = 0; i < this.n; i++) start[i + 1] += start[i];
        const at = start.slice(), rows = new Int32Array(r.length), mark = new Int32Array(top + 1).fill(-1);
        for (let k = 0; k < r.length; k++) { rows[at[m[k]]++] = r[k]; mark[r[k]] = m[k]; }
        this.rows = rows; this._mark = mark; this.start = start; this._fill = null;
        return this;
    }
    /** The rows behind mark `i`. */
    of(i) { this._read(); return this.rows.subarray(this.start[i], this.start[i + 1]); }
    /** The mark a row is in, or -1. */
    markOf(row) { this._read(); return row >= 0 && row < this._mark.length ? this._mark[row] : -1; }
    /** How many of a Set of rows are behind each mark. */
    count(set) {
        const out = new Int32Array(this.n);
        for (const r of set) { const m = this.markOf(r); if (m >= 0) out[m]++; }
        return out;
    }
}

/** Members from lists of places in a table, one for each mark. */
export const fromGroups = (t, groups) => new Members(groups.length, (add) => groups.forEach((g, i) => { for (const k of g) add(i, t.at(k)); }));
/** Members from the mark of each place in a table, -1 for none. */
export const fromCodes = (t, n, code) => new Members(n, (add) => { for (let k = 0; k < t.n; k++) { const m = code(k); if (m >= 0) add(m, t.at(k)); } });

const markAt = (t, i) => (t.i ? t.i[i] : i);

/** The data's row behind mark `i` of a target, or -1 when there is not just one. */
export function rowOf(t, i) {
    const k = markAt(t, i), r = t.layer.rows;
    if (r != null) return r === 'all' ? k : r[k];
    if (!t.layer.members || t.k === 'grid') return -1;
    const m = t.layer.members.of(k);
    return m.length === 1 ? m[0] : -1;
}

/** Every row behind mark `i` of a target, as a list. */
export function rowsOf(t, i) {
    if (t.k === 'grid') return [];
    const r = t.layer.rows;
    if (r != null) return [r === 'all' ? markAt(t, i) : r[markAt(t, i)]];
    return t.layer.members ? t.layer.members.of(markAt(t, i)) : [];
}

/** A function from a row's place in the data to its value in a column. */
export function valueByRow(table, column) {
    const v = table.column(column);
    if (!table.source) return (r) => v[r];
    const at = new Map();
    table.source.forEach((r, i) => at.set(r, v[i]));
    return (r) => at.get(r);
}
