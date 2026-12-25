// lib/grid/axis.js — where rows and columns lie: a size for all, and those that
// have one of their own. A million rows cost nothing until one differs.

export class Axis {
    constructor(count, size) { this.count = count; this.size = size; this.odd = new Map(); this.sums = null; }

    get(i) { return this.odd.get(i) ?? this.size; }
    /** A size of its own for one, 0 to hide it, null for the common one. */
    set(i, size) {
        if (size === null || size === undefined || size === this.size) this.odd.delete(i); else this.odd.set(i, Math.max(0, size));
        this.sums = null;
    }
    clear() { this.odd.clear(); this.sums = null; }

    // The odd ones in order, and by how much all up to each differ.
    index_() {
        if (this.sums) return;
        this.keys = Float64Array.from(this.odd.keys()).sort();
        this.sums = new Float64Array(this.keys.length + 1);
        this.keys.forEach((k, i) => { this.sums[i + 1] = this.sums[i] + this.odd.get(k) - this.size; });
    }

    /** Where the ith begins; that of `count` is the end of all. */
    offset(i) {
        if (!this.odd.size) return i * this.size;
        this.index_();
        let a = 0, b = this.keys.length;
        while (a < b) { const m = (a + b) >> 1; if (this.keys[m] < i) a = m + 1; else b = m; }
        return i * this.size + this.sums[a];
    }
    get total() { return this.offset(this.count); }

    /** The one at a place, from 0 to count - 1; hidden ones are never it, unless all are. */
    at(px) {
        if (!this.count || px <= 0 && !this.odd.size) return 0;
        if (!this.odd.size) return Math.min(this.count - 1, Math.floor(px / this.size));
        let a = 0, b = this.count - 1;
        while (a < b) { const m = Math.ceil((a + b) / 2); if (this.offset(m) <= px) a = m; else b = m - 1; }
        while (a > 0 && !this.get(a)) a--;
        return this.get(a) ? a : Math.max(0, this.next(a, 1));
    }

    /** The next that is not hidden, going by `step` (1 or -1), or -1. */
    next(i, step) {
        for (let k = i + step; k >= 0 && k < this.count; k += step) if (!this.odd.size || this.get(k) > 0) return k;
        return -1;
    }
}
