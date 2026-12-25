// pages.js — lines put on pages, all pages of a chapter weighed at once.
//
//   import { makePages } from '/lib/book/pages.js';
//   const { pages, cost } = makePages(blocks, { rows: 33, first: 43 });
//
// Every line stands on the same grid, so lines face lines across the fold. Two pages that face each other end on the same
// line; that line may be one higher or lower than it should be, for both. No paragraph leaves its first or its last line alone on a
// page, nothing stands under a heading but its text, and a note is on the page that calls it. What makes this
// come out is that a paragraph can be had in several lengths (lines.js), each with its price: no page is stretched.
//
// Blocks:
//   { ways(fig) }          a paragraph: a Map from how many lines to { cost, lines: [{ hyphen }], notes: [height by line] };
//                          `fig` is how many rows of the figure beside it are above its first line, or null
//   { figure: { rows, from } }  on a paragraph: a figure as high as so many rows begins beside its line `from`
//   { rows, drop, keep }   a heading or white: so many rows, of which `drop` are left out at the top of a page; with `keep`
//                          it is never the last thing on a page
// Rows are counted from the top of the page, from 0.

export const DEARER = 1e7;      // a page that had to break a rule costs this and more

/**
 * `rows` on a page; `lead` a row's height, `rule` the room between text and notes, both as the notes' heights are;
 * `first` the number of the first page, odd ones on the right; `alone` the fewest lines of a paragraph on a page;
 * `other` what each page a line longer or shorter costs; `slack` what white above the notes costs, by its rows, squared.
 */
export function makePages(blocks, options = {}) {
    // A page far too short is thought of only where there is no other way at all, as before a figure that is very high.
    return lay(blocks, options, 3) ?? lay(blocks, options, Infinity);
}

function lay(blocks, { rows, lead = 1, rule = 0, first = 1, alone = 2, other = 2500, slack = 1500, turnHyphen = 6000, least = 5 }, whitest) {
    const start = { page: first, row: 0, high: 0, d: 0, fig: null, cost: 0, held: false, prev: null, put: null };
    const need = (s, more = 0) => (s.high + more ? Math.ceil((s.high + more + rule) / lead - 1e-6) : 0);
    const fits = (s, k, more = 0) => s.row + k + need(s, more) <= rows + s.d;
    /** The states the next page may begin in, once this one ends here. */
    const turned = (s, extra = 0) => {
        const left = rows + s.d - s.row - need(s), price = left === 0 ? 0 : s.high && left <= 2 ? slack * left * left : DEARER * left, page = s.page + 1;
        if (left > whitest) return [];
        return (page % 2 ? [s.d] : [0, -1, 1]).map((d) => ({ page, row: 0, high: 0, d, fig: s.fig, cost: s.cost + price + extra + (d ? other : 0), held: false, prev: s, put: null }));
    };
    const keep = (list) => { const best = new Map(); for (const s of list) { const key = `${s.page} ${s.row} ${Math.round(s.high * 4)} ${s.d} ${s.fig?.at ?? '-'} ${s.held}`, was = best.get(key); if (!was || s.cost < was.cost) best.set(key, s); } return [...best.values()].sort((a, b) => a.cost - b.cost).slice(0, 4000); };
    let states = [start];
    for (const [block, b] of blocks.entries()) {
        const next = [];
        if (!b.ways) {
            for (const s of states) {
                if (s.fig) continue;
                const go = (from) => { const k = from.row ? b.rows : b.rows - (from === start ? 0 : b.drop ?? 0); if (fits(from, k)) next.push({ ...from, row: from.row + k, held: !!b.keep, prev: from, put: { block, row: from.row, rows: k } }); };
                go(s); if (s.row && !s.held) for (const t of turned(s)) go(t);
            }
        } else {
            // Those beside the same row of a figure go through the paragraph together: where two stand alike, the cheaper goes on.
            const own = b.figure ? { rows: b.figure.rows, block } : null, groups = new Map();
            for (const s of states) if (!own || !s.fig) { const at = s.fig ? s.fig.at : null; if (!groups.has(at)) groups.set(at, []); groups.get(at).push(s); }
            for (const [was, group] of groups) for (const [count, way] of b.ways(was)) {
                const fig = own ?? group[0].fig;
                let front = group.map((s) => ({ ...s, cost: s.cost + way.cost, prev: s, put: { block, count, from: 0, row: s.row } }));
                for (let k = 0; k < count && front.length; k++) {
                    const more = way.notes?.[k] ?? 0, beside = own ? k - b.figure.from : fig ? was + k : -1, inFigure = beside > 0 && beside < fig.rows, after = [];
                    const tall = own && k === b.figure.from ? own.rows : 1, parts = k === 0 || k >= alone && count - k >= alone;
                    for (const f of front) {
                        // On the same page.
                        if (fits(f, tall, tall > 1 ? 0 : more) && fits(f, 1, more)) after.push({ ...f, row: f.row + 1, high: f.high + more, held: false, put: { ...f.put, to: k + 1 } });
                        // Or on the next.
                        if (inFigure || !parts || (k === 0 && (f.held || !f.row))) continue;
                        const extra = k === 0 ? way.cost : way.lines[k - 1].hyphen ? turnHyphen * (f.page % 2 ? 1.5 : 0.5) : 0;
                        for (const t of turned(k ? f : f.prev, extra)) if (fits(t, tall, more)) after.push({ ...t, row: 1, high: more, put: { block, count, from: k, to: k + 1, row: 0 } });
                    }
                    front = keep(after);
                }
                const at = own ? count - b.figure.from : fig ? was + count : null;
                for (const f of front) next.push({ ...f, fig: at !== null && at < fig.rows ? { rows: fig.rows, at, block: fig.block } : null });
            }
        }
        states = keep(next);
        if (!states.length && whitest < rows) return null;
        if (!states.length) throw new Error(`block ${block} fits on no page${b.figure ? ': its figure is too high for what is left, or stands beside a heading' : ''}`);
    }
    const ended = (s) => s.cost + (s.row < least ? 20000 * (least - s.row) : 0) + (s.fig ? DEARER : 0);
    const end = states.reduce((a, b) => (ended(b) < ended(a) ? b : a));
    // Back from the end, what was put where.
    const puts = []; for (let s = end; s; s = s.prev) if (s.put) puts.unshift({ ...s.put, page: s.page, d: s.d, spent: s.cost });
    const pages = []; for (const p of puts) { let page = pages.at(-1); if (!page || page.number !== p.page) pages.push(page = { number: p.page, left: p.page % 2 === 0, rows: rows + p.d, parts: [] }); const { page: _, d, ...part } = p; page.parts.push(part); }
    // What white is left at the foot of each, above its notes; the last page ends where the text does.
    const last = new Map(); for (let s = end; s; s = s.prev) if (!last.has(s.page)) last.set(s.page, s);
    for (const p of pages) { const s = last.get(p.number); p.short = s === end ? 0 : p.rows - s.row - need(s); }
    return { pages, cost: ended(end) };
}
