// outline.js — how far a figure reaches into each line beside it.
//
//   import { reach } from '/lib/book/outline.js';
//   const into = reach(points, { side: 'right', width: 180, rows: 14, lead: 18.4, gap: 12 });   // px, by row
//
// `points` is the outline in the figure's own px, x to the right, y down from the top of its first row; several outlines
// may be given as a list of them. A line keeps `gap` from the nearest of it within the height the letters of
// that line take, and a little above and under them, so that a slope is not cut by a corner of the text.

/** `inks: [from, to]` what part of a row letters take, as shares of `lead`. */
export function reach(points, { side = 'right', width, rows, lead, gap = 10, inks = [0.12, 0.98] }) {
    const outlines = Array.isArray(points[0][0]) ? points : [points], out = new Float64Array(rows);
    for (let r = 0; r < rows; r++) {
        const y0 = (r + inks[0]) * lead, y1 = (r + inks[1]) * lead; let far = 0;
        const see = (x) => { far = Math.max(far, side === 'right' ? width - x : x); };
        for (const o of outlines) o.forEach(([ax, ay], i) => {
            const [bx, by] = o[(i + 1) % o.length]; if (Math.max(ay, by) < y0 || Math.min(ay, by) > y1) return;
            // The part of this edge within the row: its ends, cut at the row's.
            for (const t of [0, 1, (y0 - ay) / (by - ay), (y1 - ay) / (by - ay)]) if (t >= 0 && t <= 1) { const y = ay + (by - ay) * t; if (y >= y0 - 1e-6 && y <= y1 + 1e-6) see(ax + (bx - ax) * t); }
        });
        out[r] = far ? far + gap : 0;
    }
    return [...out];
}
