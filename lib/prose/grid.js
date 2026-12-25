// grid.js — a table as columns and rows, with cells that reach over several.
//
// A row of the document holds only the cells that start in it, so where a
// column runs is worked out here once for each table (nodes never change, so
// the answer is kept with them). Positions are from the start of the table's
// content.

import { Place } from '/lib/prose/node.js';

const grids = new WeakMap();

export class Grid {
    constructor(table) {
        this.table = table;
        this.height = table.children.length;
        /** Cells as { pos, node, left, top, right, bottom }, in the order of the document. */
        this.cells = [];
        /** What is wrong: cells that overlap or stick out, rows that are short. */
        this.problems = [];
        const taken = [];
        let pos = 0;
        table.children.forEach((row, y) => {
            let x = 0, at = pos + 1;
            taken[y] = taken[y] || [];
            for (const cell of row.children) {
                while (taken[y][x]) x++;
                const { colspan, rowspan } = cell.attrs;
                const box = { pos: at, node: cell, left: x, top: y, right: x + colspan, bottom: Math.min(this.height, y + rowspan) };
                if (y + rowspan > this.height) this.problems.push(`the cell at row ${y + 1}, column ${x + 1} reaches past the last row`);
                for (let r = box.top; r < box.bottom; r++) {
                    taken[r] = taken[r] || [];
                    for (let c = box.left; c < box.right; c++) {
                        if (taken[r][c]) this.problems.push(`two cells at row ${r + 1}, column ${c + 1}`);
                        else taken[r][c] = box;
                    }
                }
                this.cells.push(box);
                x += colspan;
                at += cell.size;
            }
            pos += row.size;
        });
        this.at = taken;
        this.width = Math.max(0, ...taken.map((r) => r.length));
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) if (!taken[y][x]) this.problems.push(`nothing at row ${y + 1}, column ${x + 1}`);
        }
    }

    static of(table) {
        let grid = grids.get(table);
        if (!grid) grids.set(table, grid = new Grid(table));
        return grid;
    }

    cell(pos) { return this.cells.find((c) => c.pos === pos) || null; }

    /** The rectangle over two cells, grown until no cell is cut by its edge. */
    rectOf(a, b = a) {
        const p = this.cell(a), q = this.cell(b);
        const rect = {
            left: Math.min(p.left, q.left), top: Math.min(p.top, q.top),
            right: Math.max(p.right, q.right), bottom: Math.max(p.bottom, q.bottom),
        };
        for (let grew = true; grew;) {
            grew = false;
            for (const c of this.cells) {
                if (c.left >= rect.right || c.right <= rect.left || c.top >= rect.bottom || c.bottom <= rect.top) continue;
                for (const [side, pick] of [['left', Math.min], ['top', Math.min], ['right', Math.max], ['bottom', Math.max]]) {
                    const to = pick(rect[side], c[side]);
                    if (to !== rect[side]) {
                        rect[side] = to;
                        grew = true;
                    }
                }
            }
        }
        return rect;
    }

    /** The cells that touch a rectangle, by position. */
    cellsIn(rect) {
        return this.cells.filter((c) => c.left < rect.right && c.right > rect.left && c.top < rect.bottom && c.bottom > rect.top).map((c) => c.pos);
    }

    /** Where the content of row `y` starts. */
    rowStart(y) {
        let pos = 0;
        for (let i = 0; i < y; i++) pos += this.table.children[i].size;
        return pos + 1;
    }

    /** Where a cell whose left is column `x` goes in row `y`. */
    slot(y, x) {
        const next = this.cells.find((c) => c.top === y && c.left >= x);
        return next ? next.pos : this.rowStart(y) + this.table.children[y].inside;
    }
}

/** What is wrong with a table as a grid, in a few words, or null. */
export function tableFault(table) {
    const grid = Grid.of(table), { widths } = table.attrs;
    return grid.problems[0] || (widths && widths.length !== grid.width ? `${widths.length} widths for ${grid.width} columns` : null);
}

/**
 * Whether a step that made `doc` of `was` tore a table: a row that one person
 * adds while another adds a column has a cell too few. Only what is not the same
 * in both is looked at.
 */
export function tearsTable(doc, was) {
    const same = new Set(was.children);
    const torn = (n) => !n.isTextblock && n.children.some((c) => (c.type === 'table' && tableFault(c) !== null) || torn(c));
    return doc.children.some((c) => !same.has(c) && ((c.type === 'table' && tableFault(c) !== null) || torn(c)));
}

/** The innermost table around `pos`: `{ table, pos: before it, start: of its content, grid, cell: before the cell around or at pos }`, or null. */
export function gridAt(doc, pos) {
    const place = new Place(doc, pos), d = place.find('table');
    if (d < 0) return null;
    const table = place.node(d), c = place.depth >= d + 2 ? place.before(d + 2) : place.nodeAfter?.type === 'cell' ? pos : null;
    return { table, pos: place.before(d), start: place.start(d), grid: Grid.of(table), cell: c };
}
