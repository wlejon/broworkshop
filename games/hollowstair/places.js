// places.js — where the sets stand. Across, a creature is always in the column of
// its number; down, a set keeps its row as long as it can. A run is one row high, a
// group two: it stands two by two in its column.
import { numberOf, kindOf, sorted } from '/lib/together/table.js';

// How far beside the middle of their column those of a group stand: whoever is in front looks out
// between the two behind, whose numbers hang down there.
const SPREAD = { 1: [0], 2: [-0.29, 0.29], 3: [-0.29, 0.29, 0.001], 4: [-0.42, 0.16, -0.16, 0.42] };
/** As many rows as the stair has before it has to grow. */
const ROWS = 8;
/** Where the first ones go: near enough to be seen well, with room on both sides. */
const MIDDLE = 3;

export class Places {
    constructor() { this.at = []; }
    /**
     * @param {number[][]} sets @param {number|null} wish the row where the newest one would like to be
     * @returns {{ ids: number[], row: number, high: number, cells: { id: number, col: number, row: number }[] }[]}
     */
    settle(sets, wish = null) {
        const pairs = [], from = sets.map(() => null), used = new Set();
        sets.forEach((ids, j) => this.at.forEach((o, i) => { const n = ids.filter((id) => o.ids.includes(id)).length; if (n) pairs.push([n, i, j]); }));
        pairs.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
        for (const [, i, j] of pairs) if (from[j] === null && !used.has(i)) { used.add(i); from[j] = this.at[i]; }
        // What is cut off a set stays where it lay as well.
        for (const [, i, j] of pairs) if (from[j] === null && sets[j].every((id) => this.at[i].ids.includes(id))) from[j] = this.at[i];
        const taken = new Set(), out = sets.map(() => null);
        const shape = (ids) => {
            const s = sorted(ids), byCol = new Map();
            for (const id of s) byCol.set(numberOf(id), [...(byCol.get(numberOf(id)) || []), id]);
            const cells = [];
            // Two side by side in a column where there are several, else in the middle.
            for (const [n, list] of byCol) list.forEach((id, k) => cells.push({ id, col: n + (SPREAD[list.length] || SPREAD[4])[k % 4], down: list.length > 1 ? k >> 1 : 0, n }));
            const high = Math.max(...cells.map((c) => c.down)) + 1, cols = [...byCol.keys()];
            return { ids, cells, high, from: Math.min(...cols), to: Math.max(...cols), run: kindOf(ids) === 'run' };
        };
        const free = (o, row) => { for (let r = row; r < row + o.high; r++) for (let c = o.from; c <= o.to; c++) if (taken.has(r + ':' + c)) return false; return true; };
        /** On how many sides somebody stands right before or behind it. */
        const tight = (o, row) => [row - 1, row + o.high].filter((r) => { for (let c = o.from; c <= o.to; c++) if (taken.has(r + ':' + c)) return true; return false; }).length;
        const beside = (o, row) => { for (let r = row; r < row + o.high; r++) if (taken.has(r + ':' + (o.from - 1)) || taken.has(r + ':' + (o.to + 1))) return 1; return 0; };
        const order = sets.map((_, j) => j).sort((a, b) => (from[b] ? 1 : 0) - (from[a] ? 1 : 0) || (from[a] ? (from[a].ids.length === sets[a].length ? 0 : 1) - (from[b].ids.length === sets[b].length ? 0 : 1) : 0));
        for (const j of order) {
            const o = shape(sets[j]), want = from[j] ? from[j].row : wish === null ? MIDDLE : wish;
            let row = 0, least = Infinity;
            // Those who stand keep their row; one that comes keeps clear of the rows beside it, and one that grows stays where people look for it.
            const stays = from[j] && from[j].ids.length === o.ids.length;
            for (let r = 0; r < 16; r++) if (free(o, r)) {
                const far = Math.abs(r - want) + (stays ? 0 : from[j] ? tight(o, r) * 0.4 : tight(o, r) * 6 + beside(o, r) * 3) + Math.max(0, r + o.high - ROWS) * 4;
                if (far < least) { least = far; row = r; }
            }
            for (let r = row; r < row + o.high; r++) for (let c = o.from; c <= o.to; c++) taken.add(r + ':' + c);
            out[j] = { ...o, row, cells: o.cells.map((c) => ({ id: c.id, col: c.col, row: row + c.down, down: c.down, high: o.high })) };
        }
        this.at = out;
        return out;
    }
    get rows() { return this.at.reduce((n, o) => Math.max(n, o.row + o.high), 0); }
}
