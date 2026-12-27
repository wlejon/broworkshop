// places.js — where each set lies on the table. A set stays where it is as long as
// it can, however it changes, so that one finds again what one has seen.

const GAP = 0.7;                 // between two sets, in pieces

export class Places {
    /** @param {number} wide in pieces @param {number} rows */
    constructor(wide, rows) { this.wide = wide; this.rows = rows; this.at = []; }

    /**
     * @param {number[][]} sets
     * @param {{ x: number, row: number }|null} [wish] where the newest one would like to be
     * @returns {{ ids: number[], x: number, row: number }[]} in the order of `sets`
     */
    settle(sets, wish = null) {
        const pairs = [], out = sets.map(() => null), used = new Set();
        sets.forEach((ids, j) => this.at.forEach((was, i) => {
            const n = ids.filter((id) => was.ids.includes(id)).length;
            if (n) pairs.push([n, i, j]);
        }));
        pairs.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
        for (const [, i, j] of pairs) if (!out[j] && !used.has(i)) { used.add(i); out[j] = { ids: sets[j], x: this.at[i].x, row: this.at[i].row, before: this.at[i].ids.length }; }
        const clear = (x, row, long, but) => x >= 0 && x + long <= this.wide && row >= 0 && row < this.rows
            && out.every((o, k) => k === but || !o || !o.fixed || o.row !== row || x + long + GAP <= o.x || o.x + o.ids.length + GAP <= x);
        const nearest = (x, row, long, but) => {
            let best = null, least = Infinity;
            for (let r = 0; r < this.rows; r++) for (let a = 0; a + long <= this.wide; a += 0.5) {
                const d = Math.abs(a - x) + Math.abs(r - row) * 3;
                if (d < least && clear(a, r, long, but)) { least = d; best = { x: a, row: r }; }
            }
            return best;
        };
        // Those that did not change keep their place before any that did.
        const order = out.map((_, j) => j).sort((a, b) => (out[b] ? 1 : 0) - (out[a] ? 1 : 0) || (out[a] && out[b] ? (out[a].before === out[a].ids.length ? 0 : 1) - (out[b].before === out[b].ids.length ? 0 : 1) : 0));
        for (const j of order) {
            const long = sets[j].length, o = out[j] || { ids: sets[j], ...(wish || { x: this.wide / 2 - long / 2, row: Math.floor((this.rows - 1) / 2) }) };
            const spot = clear(o.x, o.row, long, j) ? { x: o.x, row: o.row } : nearest(o.x, o.row, long, j) || { x: 0, row: this.rows - 1 };
            out[j] = { ids: sets[j], ...spot, fixed: true };
        }
        this.at = out.map(({ ids, x, row }) => ({ ids, x, row }));
        return this.at;
    }
}
