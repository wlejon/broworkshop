// lib/grid/select.js — which cells are chosen: ranges of rows and columns, and in
// the last of them the one cell that typing goes to.

export class Selection {
    constructor(grid) { this.grid = grid; this.row = this.col = 0; this.from = { row: 0, col: 0 }; this.to = { row: 0, col: 0 }; this.ranges = [{ r0: 0, c0: 0, r1: 0, c1: 0 }]; }

    /** The range last chosen: `{ r0, c0, r1, c1 }`, ends included. */
    get range() { return this.ranges[this.ranges.length - 1]; }
    /** How many cells are chosen; one merged of several is one. */
    get count() {
        let n = 0;
        for (const r of this.ranges) n += (r.r1 - r.r0 + 1) * (r.c1 - r.c0 + 1);
        if (this.ranges.length === 1) { const m = this.grid.mergeAt(this.row, this.col), r = this.range; if (m && m.r0 === r.r0 && m.r1 === r.r1 && m.c0 === r.c0 && m.c1 === r.c1) return 1; }
        return n;
    }
    has(row, col) { return this.ranges.some((r) => row >= r.r0 && row <= r.r1 && col >= r.c0 && col <= r.c1); }

    /** From one cell to another; `add` keeps the ranges there are. The first is where typing goes. */
    set(from, to = from, { add = false, quiet = false } = {}) {
        const { grid } = this, R = Math.max(0, grid.Y.count - 1), C = Math.max(0, grid.X.count - 1), row = (v) => Math.max(0, Math.min(R, v)), col = (v) => Math.max(0, Math.min(C, v));
        this.from = { row: row(from.row), col: col(from.col) }; this.to = { row: row(to.row), col: col(to.col) };
        this.row = this.from.row; this.col = this.from.col;
        const m = grid.mergeAt(this.row, this.col);
        if (m) { this.row = m.r0; this.col = m.c0; }
        const r = grid.whole({ r0: Math.min(this.from.row, this.to.row), r1: Math.max(this.from.row, this.to.row), c0: Math.min(this.from.col, this.to.col), c1: Math.max(this.from.col, this.to.col) });
        this.ranges = add ? [...this.ranges, r] : [r];
        if (!quiet) grid.selected();
    }
    /** Moves the far end of the last range. */
    extend(to) { const { ranges } = this, active = { row: this.row, col: this.col }; this.ranges = ranges.slice(0, -1); this.set(this.from, to, { add: true, quiet: true }); this.row = active.row; this.col = active.col; this.grid.selected(); }
    /** Keeps to the rows and columns there are, after they changed. */
    clamp() { this.set(this.from, this.to, { quiet: true }); }

    /** Goes on to the next cell inside what is chosen, as Tab and Enter do; false when only one is. */
    step(down, back) {
        if (this.count < 2) return false;
        const { grid } = this;
        let k = this.ranges.findIndex((r) => this.row >= r.r0 && this.row <= r.r1 && this.col >= r.c0 && this.col <= r.c1), { row, col } = this, r = this.ranges[Math.max(0, k)];
        for (let guard = 0; guard < 10000; guard++) {
            const d = back ? -1 : 1;
            if (down) { row += d; if (row > r.r1) { row = r.r0; col++; } else if (row < r.r0) { row = r.r1; col--; } } else { col += d; if (col > r.c1) { col = r.c0; row++; } else if (col < r.c0) { col = r.c1; row--; } }
            if (row > r.r1 || col > r.c1 || row < r.r0 || col < r.c0) {
                k = (Math.max(0, k) + d + this.ranges.length) % this.ranges.length; r = this.ranges[k];
                [row, col] = back ? [r.r1, r.c1] : [r.r0, r.c0];
            }
            const m = grid.mergeAt(row, col);
            if (grid.X.get(col) && grid.Y.get(row) && !(m && (m.r0 !== row || m.c0 !== col))) break;
        }
        this.row = row; this.col = col; this.grid.selected();
        return true;
    }
}
