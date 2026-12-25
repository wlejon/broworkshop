// plan.js: a garden drawn from above: trees as broad as they are after some years, and dashed as after twenty;
// beds with their plants, paving, hedges, fences, and heights where the land falls. And its sheets.

import { add, areaOf, boxOf, centroidOf, dist, edgesOf, left, mid, sub, unit } from '../plane.js';
import { GREY, INK, PALE, PEN, SCALES, Sheet, TYPE, View } from '../sheet.js';
import { flowering, MONTHS, shopping } from './buy.js';
import { Grounds } from './grounds.js';
import { FLOWERS, flowers, northern, sizeAt, TREES } from './plants.js';

const GREEN = '#5c8a4a', LEAFY = '#dcead2', MARGIN = 12;
/** Draws the grounds through a View; `month` colours what is in flower then. */
export function drawGarden(view, g, { year = 5, month = 6, names = true, levels = true } = {}) {
    const { building } = g, plan = building.plan(0), m = northern(month, building.site.place[1]), circle = (p, r, o) => view.sheet.circle(view.at(p), r * view.k, o), small = { size: TYPE, anchor: 'middle', halo: true };
    view.ring(g.plot, { fill: '#f3f8ee', stroke: INK, width: PEN.seen, dash: [5, 1.2, 1, 1.2], layer: 'SEEN' });
    for (const t of g.of('path')) for (const r of g.ringsOf(t)) view.ring(r, { fill: '#e9e6df', stroke: '', layer: 'SEEN' });
    for (const t of g.of('path')) { const n = (i, k) => { const a = t.line[Math.max(0, i - 1)], b = t.line[Math.min(t.line.length - 1, i + 1)], u = left(unit(sub(b, a))); return add(t.line[i], u, k * t.width / 2); }; for (const k of [-1, 1]) view.path(t.line.map((_, i) => n(i, k)), { stroke: GREY, width: PEN.thin, layer: 'SEEN' }); }
    for (const t of g.of('terrace')) { view.ring(t.ring, { fill: '#ece8df', stroke: INK, width: PEN.seen, layer: 'SEEN' }); if (t.paving !== 'gravel') view.hatch([t.ring], 'grid', { layer: 'SEEN' }); else view.hatch([t.ring], 'dots', { layer: 'HATCH' }); }
    for (const t of [...g.of('bed'), ...g.of('rain')]) {
        view.ring(t.ring, { fill: t.kind === 'rain' ? '#dcebf0' : '#efe7db', stroke: t.kind === 'rain' ? '#4d87a0' : '#8b7355', width: PEN.seen, dash: t.kind === 'rain' ? [2, 1] : null, layer: 'SEEN' });
        for (const { plant, at } of g.spots(t)) { const p = FLOWERS[plant], on = flowers(p, m), r = Math.min(0.32, 0.42 / Math.sqrt(p.perArea)); circle(at, r, { fill: on ? p.flower : '#a9c596', stroke: on ? GREY : GREEN, width: PEN.hair, layer: 'SEEN', opacity: 0.9 }); }
    }
    for (const t of g.of('hedge')) for (const r of g.ringsOf(t)) view.ring(r, { fill: '#a8c795', stroke: GREEN, width: PEN.thin, layer: 'SEEN' });
    for (const t of g.of('fence')) for (const [a, b] of g.runs(t)) { view.line(a, b, { width: PEN.edge, layer: 'SEEN' }); const d = unit(sub(b, a)), n = left(d); for (let s = 0; s <= dist(a, b); s += 1.8) view.line(add(add(a, d, s), n, -0.12), add(add(a, d, s), n, 0.12), { width: PEN.seen, layer: 'SEEN' }); }
    // The house as it stands on the ground, its doors open in the line.
    if (building.cover) view.ring(building.cover.eaves, { stroke: GREY, width: PEN.fine, dash: [2, 1.2], layer: 'ROOF' });
    for (const r of g.houses) { view.ring(r, { fill: '#d5d3ce', stroke: INK, width: PEN.cut, layer: 'WALLS' }); }
    for (const d of g.doors) view.line(add(d.face, d.edge.dir, -d.width / 2), add(d.face, d.edge.dir, d.width / 2), { stroke: d.glass ? '#4d87a0' : '#c98f30', width: 0.9, layer: 'DOORS' });
    for (const t of g.of('tree')) {
        const plant = TREES[t.plant], [, wide] = sizeAt(plant, year), [, last] = plant.sizes[2], on = flowers(plant, m);
        if (last > wide + 0.1) circle(t.at, last / 2, { stroke: GREEN, width: PEN.fine, dash: [2, 1.5], layer: 'SEEN' });
        circle(t.at, wide / 2, { fill: on ? plant.flower : LEAFY, stroke: GREEN, width: PEN.seen, layer: 'SEEN', opacity: 0.75 });
        circle(t.at, 0.09, { fill: '#6b4c33', stroke: '', layer: 'SEEN' });
    }
    if (names) {
        view.text(building.name.split(',')[0], centroidOf(plan.outline), { ...small, weight: 600 });
        for (const t of g.of('terrace')) view.text(`${t.paving === 'deck' ? 'Deck' : 'Terrace'} ${areaOf(t.ring).toFixed(0)} m²`, centroidOf(t.ring), small);
        for (const t of g.of('rain')) view.text(`Rain garden ${areaOf(t.ring).toFixed(0)} m²`, centroidOf(t.ring), small);
        for (const t of g.of('tree')) view.text(t.plant[0].toUpperCase() + t.plant.slice(1), add(t.at, [0, -1], 0.35 + 3 / view.k), small);
        const [a, b] = edgesOf(g.plot)[g.data.street], n = g.outward(g.data.street), flat = Math.abs(n[1]) > 0.5;
        view.text('Street', add(mid(a, b), n, (flat ? 4 : 3) / view.k), { size: TYPE, anchor: 'middle', fill: GREY, angle: flat ? 0 : 90 });
    }
    if (levels && g.data.fall.by) for (const p of [...g.plot, ...g.of('terrace').map((t) => t.ring[2])]) { const q = add(p, unit(sub(centroidOf(g.plot), p)), 6 / view.k), [x, y] = view.at(q), v = g.heightAt(p); view.sheet.path([[x - 1, y], [x + 1, y], [x, y + 1.4]], { close: true, fill: INK, width: PEN.hair }); view.sheet.text(`${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}`, [x, y - 1.2], { ...small }); }
    return view;
}

const scaleFor = (size, room) => SCALES.find((s) => size.every((v, i) => v * 1000 / s <= room[i])) || SCALES[SCALES.length - 1];
/** The garden on a sheet. */
export function gardenSheet(building, { paper = 'A3', scale, title = building.name, year = 5, month = 6, ...rest } = {}) {
    const g = Grounds.of(building);
    if (!g) throw new Error('building: it has no garden yet');
    const sheet = new Sheet({ paper, title, name: `Garden after ${year} year${year > 1 ? 's' : ''}, in ${MONTHS[month - 1]}` }), { lo, size } = boxOf(g.plot), room = [sheet.width - 2 * MARGIN - 80, sheet.height - 2 * MARGIN - 14], a = g.areas;
    sheet.scale = scale || scaleFor(size, room);
    const k = 1000 / sheet.scale, view = new View(sheet, [MARGIN + 4 + (room[0] - size[0] * k) / 2 - lo[0] * k, MARGIN + 7 + (room[1] + size[1] * k) / 2 + lo[1] * k]);
    drawGarden(view, g, { year, month, ...rest });
    sheet.frame([['Plot', `${a.plot.toFixed(0)} m²`], ['Lawn', `${a.lawn.toFixed(0)} m²`], ['Scale', `1:${sheet.scale}`]]);
    sheet.north([sheet.width - MARGIN - 30, MARGIN + 18], building.site.north);
    sheet.scaleBar([sheet.block.x + 3, sheet.block.y - 9]);
    return Object.assign(sheet, { view });
}
/** The list to buy, and a calendar of what flowers. */
export function plantSheet(building, { paper = 'A3', title = building.name } = {}) {
    const g = Grounds.of(building), sheet = new Sheet({ paper, title, name: 'Garden: to buy, and in flower' }), { rows, total } = shopping(g), { list } = flowering(g), top = MARGIN + 6, step = 6, room = Math.floor((sheet.height - 60 - top) / step) - 1;
    const wide = (sheet.width - 2 * MARGIN) / 2, lines = rows.map((r) => [r.what, r.more.slice(0, 34), `${r.count} ${r.unit}`.trim(), Math.round(r.amount).toLocaleString('en-US')]);
    lines.push(['In all, about', '', '', Math.round(total).toLocaleString('en-US')]);
    sheet.table([MARGIN + 4, top], ['To buy', '', 'Number', 'EUR'], lines.slice(0, room), [0, 52, 142, 168], { right: [2, 3], step });
    if (lines.length > room) sheet.text(`and ${lines.length - room} more`, [MARGIN + 4, top + (room + 1) * step], { fill: GREY });
    const x = MARGIN + wide + 8, cell = (wide - 62) / 12;
    sheet.text('In flower', [x, top], { weight: 600 });
    MONTHS.forEach((name, i) => sheet.text(name[0], [x + 54 + (i + 0.5) * cell, top], { anchor: 'middle', weight: 600 }));
    list.slice(0, room).forEach((p, i) => { const y = top + (i + 1.15) * step; sheet.text(p.plant[0].toUpperCase() + p.plant.slice(1), [x, y]); sheet.line([x, y + 1.6], [x + 54 + 12 * cell, y + 1.6], { width: PEN.hair, stroke: PALE }); for (const k of p.months) sheet.path([[0, -3.4], [1, -3.4], [1, 0.6], [0, 0.6]].map(([u, v]) => [x + 54 + (k - 1 + u) * cell, y + v]), { close: true, fill: p.colour, stroke: GREY, width: PEN.hair }); });
    return sheet.frame();
}
