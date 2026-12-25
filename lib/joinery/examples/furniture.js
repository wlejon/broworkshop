// Furniture, each piece from the sentence above it.

import { box, piece, shelf, table, workbench } from '../index.js';

// "A bookshelf for the hall, 80 wide, 180 high and 28 deep, with four shelves, out of birch plywood."
export const books = () => shelf({ name: 'Bookshelf', width: 800, height: 1800, depth: 280, shelves: 4 });

// "An oak table for six."
export const dining = () => table({ name: 'Table for six', length: 1800, width: 850, wood: 'oak', leg: 70, rail: [100, 25] });

// "A dovetailed box for letters, in walnut."
export const letters = () => box({ name: 'Letter box', length: 260, width: 180, height: 100, thickness: 12, wood: 'walnut' });

// "A bench to plane boards on."
export const bench = () => workbench();

// "A stool, 45 high, that I can stand on": two sides, a stretcher through them, a seat on top.
export const stool = () => piece('Stool', (w) => {
    w.board('seat', { at: [0, 0, 422], size: [420, 260, 28], grain: 'x' });
    for (const [n, x] of [['left side', 45], ['right side', 347]]) w.board(n, { at: [x, 20, 0], size: [28, 220, 422], grain: 'z' }).dado('seat', n, { depth: 9 });
    w.board('stretcher', { at: [73, 116, 180], size: [274, 28, 90], grain: 'x' }).tenon('left side', 'stretcher', { through: true }).tenon('right side', 'stretcher', { through: true });
    w.carries('seat', { span: 274, depth: 260, thickness: 28, load: 330 });
    w.steps = ['Cut the grooves across the underside of the seat, and the mortises through the sides.', 'Glue the stretcher between the sides, then the seat onto them.', 'Break the edges and oil it.'];
}, { wood: 'ash' });

export const FURNITURE = { books, dining, letters, bench, stool };
