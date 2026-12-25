// page.js — a page of panels, drawn and then lettered.
//
//   import { panelsOf, drawPage } from '/lib/comic/page.js';
//   const panels = panelsOf({ width: 2000, height: 3000, margin: 110, gutter: 34 }, [{ tall: 3, row: [{ name: 'road' }] }, { tall: 2, row: [{ name: 'tam', wide: 2 }, { name: 'ida', lean: 40 }] }]);
//   const said = drawPage(ctx, panels, { road: { draw: (g, frame) => heads, says: [{ who: 'tam', text: 'WAIT!', how: 'shout' }] }, ... }, { pen });
//
// Panels are read by rows, and by columns within a cell: a cell may be { wide, column: [{ tall, name }, ...] }. `lean` px moves the lower
// end of the gutter before it to the left and the upper to the right. `bleed` 'left', 'right', 'top', 'bottom' (several, with spaces) runs a panel off the paper.
//
// A panel's `draw(ctx, frame)` draws within `frame` (cut to it) and gives who is there: { tam: { head: [x0, y0, x1, y1], mouth: [x, y], hands }, ... },
// with `keep` [{ box, much }] for what else is not to be covered. What is said is put about them, and drawn over the panel's border where it wants.
import { drawBalloon, placeBalloons } from '/lib/comic/balloon.js';
import { handLine } from '/lib/draw/line.js';

/** The panels' places: by name { x, y, width, height, shape, bleed }, in the order they are read. */
export function panelsOf({ width, height, margin = 100, gutter = 30, bleed = 40, top = margin }, rows) {
    const out = new Map(), put = (cell, x, y, w, h, last) => {
        if (cell.column) { split(cell.column, 'tall', h, (c, at, l, end) => put(c, x, y + at, w, l, last)); return; }
        const off = (cell.bleed ?? '').split(' '), x0 = off.includes('left') ? -bleed : x, y0 = off.includes('top') ? -bleed : y, x1 = off.includes('right') ? width + bleed : x + w, y1 = off.includes('bottom') ? height + bleed : y + h, a = (cell.lean ?? 0) / 2, b = (last ?? 0) / 2;
        if (out.has(cell.name)) throw new Error(`page: two panels are called '${cell.name}'`);
        out.set(cell.name, { name: cell.name, x: x0 - Math.abs(a), y: y0, width: x1 - x0 + Math.abs(a) + Math.abs(b), height: y1 - y0, seen: { x: Math.max(0, x0), y: Math.max(0, y0), width: Math.min(width, x1) - Math.max(0, x0), height: Math.min(height, y1) - Math.max(0, y0) }, shape: [[x0 + a, y0], [x1 + b, y0], [x1 - b, y1], [x0 - a, y1]], border: cell.border !== false && !off.includes('all') });
    };
    const split = (cells, by, long, each) => { const all = cells.reduce((s, c) => s + (c[by] ?? 1), 0), room = long - gutter * (cells.length - 1); let at = 0; cells.forEach((c, i) => { const l = room * (c[by] ?? 1) / all; each(c, at, l, cells[i + 1]); at += l + gutter; }); };
    split(rows, 'tall', height - top - margin, (r, y, h) => { if (r.gap) return; split(r.row ?? [r], 'wide', width - 2 * margin, (c, x, w, next) => put(c, margin + x, top + y, w, h, next?.lean)); });
    return out;
}

/**
 * Draws a page's panels and letters them. Returns [{ panel, report, balloons }] for those with words; `report.wrong` says in words what a
 * reader would trip over, and is empty where nothing is.
 */
export function drawPage(ctx, panels, scenes, { pen, width = 5, ink = '#1f1a2b', seed = 1, paper = '#fffdf6', letters = true } = {}) {
    const said = [], over = [];
    for (const [k, p] of [...panels.values()].entries()) {
        const scene = scenes[p.name]; if (!scene) throw new Error(`page: nothing is drawn for the panel '${p.name}'`);
        ctx.save(); ctx.beginPath(); p.shape.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.clip(); const who = scene.draw(ctx, p) ?? {}; ctx.restore();
        if (p.border && scene.border !== false) p.shape.forEach((a, i) => { const b = p.shape[(i + 1) % 4]; handLine(ctx, [a, b], { width, color: ink, seed: seed * 100 + k * 9 + i, wander: 0.8, taper: 0.02, reach: 5000 }); ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(a[0], a[1], width * 0.46, 0, 7); ctx.fill(); });
        if (!scene.says?.length || !letters) continue;
        const keep = [...(who.keep ?? []), ...Object.values(who).filter((w) => w?.head).flatMap((w) => [{ box: w.head, much: 1 }, ...Object.values(w.hands ?? {}).map(([x, y]) => ({ box: [x - pen.size, y - pen.size, x + pen.size, y + pen.size], much: 0.12 }))])];
        const list = scene.says.map((s) => { const by = s.by ?? who[s.who]?.mouth ?? null; if (s.who && !by) throw new Error(`page: '${s.who}' says something in '${p.name}' and is not there`); const f = p.seen; return { ...s, head: s.how === 'off' ? null : who[s.who]?.head, by: s.how === 'off' && by ? [Math.min(f.x + f.width, Math.max(f.x, by[0])), Math.min(f.y + f.height, Math.max(f.y, by[1]))] : by }; });
        const { balloons, report } = placeBalloons(p.seen, list, { pen, keep }), wrong = [];
        if (report.covered > 0.03) wrong.push(`${Math.round(report.covered * 100)} % of a head is covered`); if (report.misread) wrong.push('they are not read in their order'); if (report.crossed) wrong.push('two tails cross');
        said.push({ panel: p.name, report: { ...report, wrong }, balloons }); over.push(balloons);
    }
    over.forEach((balloons, k) => balloons.forEach((b, i) => drawBalloon(ctx, b, { pen, width: width * 0.62, ink, paper, seed: seed * 50 + k * 7 + i, after: b.join ? balloons[i - 1] : null })));
    return said;
}
