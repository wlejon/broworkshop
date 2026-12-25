// tables.js — rows, columns and cells: adding, taking away, merging, splitting.
// All work on the cells the selection touches, and keep the grid whole: a cell
// that reaches over a new row or column grows by it.

import { Open, Place, nodeAt, node, paragraph } from '/lib/prose/node.js';
import { Grid, gridAt } from '/lib/prose/grid.js';
import { Selection, near } from '/lib/prose/selection.js';
import { insertNodes, makeTable } from '/lib/prose/edit.js';

const emptyCell = (attrs) => node('cell', attrs, paragraph());

/** The table the selection is in and the rectangle of cells it covers, or null. */
export function area(doc, sel) {
    const at = gridAt(doc, sel.type === 'cells' ? sel.anchor : sel.from);
    if (!at) return null;
    if (sel.type === 'cells') return { ...at, rect: at.grid.rectOf(sel.anchor - at.start, sel.head - at.start) };
    if (at.cell === null) return null;
    const other = gridAt(doc, sel.to), last = other && other.pos === at.pos && other.cell !== null ? other.cell : at.cell;
    return { ...at, rect: at.grid.rectOf(at.cell - at.start, last - at.start) };
}

const boxesIn = (at) => at.grid.cellsIn(at.rect).map((pos) => at.grid.cell(pos));
const openWith = (cell, attrs) => Open.make('cell', { ...cell.attrs, ...attrs });

/** An edit that changes the attributes of a cell of the grid. */
const change = (at, box, attrs) => [at.start + box.pos, at.start + box.pos + 1, openWith(box.node, attrs)];

export function insertTable(tr, rows = 3, columns = 3, header = true) {
    if (!(rows >= 1 && columns >= 1)) return false;
    insertNodes(tr, [makeTable(rows, columns, header)]);
    // Into its first cell.
    let last = null;
    tr.doc.between(0, tr.selection.from, (n, pos) => {
        if (n.type === 'table' && pos + n.size <= tr.selection.from) last = pos;
        return !n.isTextblock;
    });
    if (last !== null) tr.select(near(tr.doc, last + 1));
    return true;
}

/** Add a row above (`side` -1) or below (1) the selected cells. */
export function addRow(tr, side = 1) {
    const at = area(tr.doc, tr.selection);
    if (!at) return false;
    const { grid, start, rect } = at, y = side < 0 ? rect.top : rect.bottom, edits = [], cells = [];
    for (let x = 0; x < grid.width;) {
        const over = y > 0 && y < grid.height ? grid.at[y][x] : null;
        if (over && over.top < y) {
            edits.push(change(at, over, { rowspan: over.node.attrs.rowspan + 1 }));
            x = over.right;
        } else {
            // As the cell beside it, but only a header column goes on down.
            const like = grid.at[side < 0 ? Math.min(y, grid.height - 1) : y - 1][x], column = grid.at.every((r) => r[x]?.node.attrs.header);
            cells.push(emptyCell({ header: column, fill: column ? like?.node.attrs.fill ?? null : null }));
            x++;
        }
    }
    const pos = start + (y < grid.height ? grid.rowStart(y) - 1 : at.table.inside);
    tr.splice(...edits, [pos, pos, node('row', null, cells)]);
    return true;
}

/** Add a column before (-1) or after (1) the selected cells. */
export function addColumn(tr, side = 1) {
    const at = area(tr.doc, tr.selection);
    if (!at) return false;
    const { grid, start, rect, table, pos } = at, x = side < 0 ? rect.left : rect.right, edits = [];
    for (let y = 0; y < grid.height;) {
        const over = x > 0 && x < grid.width ? grid.at[y][x] : null;
        if (over && over.left < x) {
            edits.push(change(at, over, { colspan: over.node.attrs.colspan + 1 }));
            y = over.bottom;
        } else {
            const row = grid.at[y].every((c) => c?.node.attrs.header), slot = start + grid.slot(y, x);
            edits.push([slot, slot, emptyCell({ header: row })]);
            y++;
        }
    }
    if (table.attrs.widths) {
        const widths = [...table.attrs.widths], beside = Math.min(widths.length - 1, side < 0 ? x : x - 1), half = widths[beside] / 2;
        widths[beside] = half;
        widths.splice(x, 0, half);
        edits.push([pos, pos + 1, Open.make('table', { widths })]);
    }
    tr.splice(...edits);
    return true;
}

export function deleteRows(tr) {
    const at = area(tr.doc, tr.selection);
    if (!at) return false;
    const { grid, start, rect } = at;
    if (rect.bottom - rect.top === grid.height) return deleteTable(tr);
    const edits = [];
    for (const box of grid.cells) {
        const inside = Math.min(box.bottom, rect.bottom) - Math.max(box.top, rect.top);
        if (inside <= 0) continue;
        const left = box.bottom - box.top - inside;
        if (box.top < rect.top) edits.push(change(at, box, { rowspan: left }));
        else if (left > 0) {
            // It starts in a row that goes and reaches out of it: the rest of it starts lower.
            const slot = start + grid.slot(rect.bottom, box.left);
            edits.push([slot, slot, node('cell', { ...box.node.attrs, rowspan: left }, box.node.children)]);
        }
    }
    tr.splice(...edits, [start + grid.rowStart(rect.top) - 1, start + (rect.bottom < grid.height ? grid.rowStart(rect.bottom) - 1 : at.table.inside)]);
    return caretIn(tr, at, Math.min(rect.top, grid.height - (rect.bottom - rect.top) - 1), rect.left);
}

export function deleteColumns(tr) {
    const at = area(tr.doc, tr.selection);
    if (!at) return false;
    const { grid, start, rect, table, pos } = at;
    if (rect.right - rect.left === grid.width) return deleteTable(tr);
    const edits = [];
    for (const box of grid.cells) {
        const inside = Math.min(box.right, rect.right) - Math.max(box.left, rect.left);
        if (inside <= 0) continue;
        const left = box.right - box.left - inside;
        if (left > 0) edits.push(change(at, box, { colspan: left }));
        else edits.push([start + box.pos, start + box.pos + box.node.size]);
    }
    if (table.attrs.widths) edits.push([pos, pos + 1, Open.make('table', { widths: table.attrs.widths.filter((_, x) => x < rect.left || x >= rect.right) })]);
    tr.splice(...edits);
    return caretIn(tr, at, rect.top, Math.min(rect.left, grid.width - (rect.right - rect.left) - 1));
}

export function deleteTable(tr) {
    const at = gridAt(tr.doc, tr.selection.from);
    if (!at) return false;
    const alone = new Place(tr.doc, at.pos).parent.children.length === 1;
    tr.splice([at.pos, at.pos + at.table.size, ...(alone ? [paragraph()] : [])]);
    tr.select(near(tr.doc, Math.min(at.pos, tr.doc.inside)));
    return true;
}

function caretIn(tr, at, y, x) {
    const table = nodeAt(tr.doc, at.pos), grid = Grid.of(table), box = grid.at[y]?.[x] || grid.cells[0];
    tr.select(near(tr.doc, at.start + box.pos + 1));
    return true;
}

/** Make the selected cells one, holding what all of them held. */
export function mergeCells(tr) {
    const at = area(tr.doc, tr.selection), boxes = at ? boxesIn(at) : [];
    if (boxes.length < 2) return false;
    const { start, rect } = at, [first, ...others] = boxes;
    const says = (box) => box.node.children.length > 1 || !box.node.children[0].isTextblock || box.node.children[0].inside > 0;
    const content = boxes.filter(says).flatMap((box) => box.node.children);
    const merged = node('cell', { ...first.node.attrs, colspan: rect.right - rect.left, rowspan: rect.bottom - rect.top }, content.length ? content : [paragraph()]);
    tr.splice([start + first.pos, start + first.pos + first.node.size, merged], ...others.map((b) => [start + b.pos, start + b.pos + b.node.size]));
    tr.select(near(tr.doc, start + first.pos + merged.size - 1, -1));
    return true;
}

/** Make a merged cell its single cells again, the first with all it holds. */
export function splitCell(tr) {
    const at = area(tr.doc, tr.selection), boxes = at ? boxesIn(at).filter((b) => b.right - b.left > 1 || b.bottom - b.top > 1) : [];
    if (!boxes.length) return false;
    const edits = [], { grid, start } = at;
    for (const box of boxes) {
        const single = { colspan: 1, rowspan: 1 }, like = { header: box.node.attrs.header, fill: box.node.attrs.fill, valign: box.node.attrs.valign };
        const fresh = (n) => Array.from({ length: n }, () => emptyCell(like));
        edits.push(change(at, box, single));
        const end = start + box.pos + box.node.size;
        if (box.right - box.left > 1) edits.push([end, end, ...fresh(box.right - box.left - 1)]);
        for (let y = box.top + 1; y < box.bottom; y++) {
            const slot = start + grid.slot(y, box.left);
            edits.push([slot, slot, ...fresh(box.right - box.left)]);
        }
    }
    tr.splice(...edits);
    return true;
}

/** Give the selected cells attributes: `fill`, `valign`, `header`. */
export function setCells(tr, attrs) {
    const at = area(tr.doc, tr.selection);
    if (!at) return false;
    for (const box of boxesIn(at)) tr.setAttrs(at.start + box.pos, attrs);
    return true;
}

/** Make the first row (or column) a header, or plain when it is one. */
export function toggleHeader(tr, which = 'row') {
    const at = area(tr.doc, tr.selection);
    if (!at) return false;
    const first = at.grid.cells.filter((c) => (which === 'row' ? c.top : c.left) === 0), header = !first.every((c) => c.node.attrs.header);
    for (const box of first) tr.setAttrs(at.start + box.pos, { header });
    return true;
}

/** The widths of the columns, in CSS pixels, or null to share the page. */
export function setWidths(tr, widths, pos = gridAt(tr.doc, tr.selection.from)?.pos) {
    if (pos === undefined) return false;
    if (widths && widths.length !== Grid.of(nodeAt(tr.doc, pos)).width) throw new RangeError('one width for each column');
    tr.setAttrs(pos, { widths });
    return true;
}

/** The caret to the next (1) or the last (-1) cell; past the end a new row is begun. */
export function nextCell(tr, dir = 1) {
    const at = gridAt(tr.doc, tr.selection.head);
    if (!at || at.cell === null) return false;
    const i = at.grid.cells.findIndex((c) => c.pos === at.cell - at.start) + dir;
    if (i < 0) return true;
    if (i >= at.grid.cells.length) {
        tr.select(Selection.cells(at.cell));
        addRow(tr, 1);
        return caretIn(tr, at, at.grid.height, 0);
    }
    const box = at.grid.cells[i], from = at.start + box.pos + 1, to = from + box.node.inside;
    const a = near(tr.doc, from), b = near(tr.doc, to, -1);
    tr.select(a.type === 'text' && b.type === 'text' ? Selection.text(a.head, b.head) : a);
    return true;
}
