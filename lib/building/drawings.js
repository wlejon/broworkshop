// drawings.js: a building's set of drawings: a sheet for each floor, the elevations, the sections and the
// tables, each at the largest usual scale that its paper holds.
//
//     const set = drawings(building, { paper: 'A3' });
//     set[0].canvas({ dpi: 150 }); set[0].svg(); writeDrawings(building, 'house.pdf');

import { quantities } from './checks.js';
import { Grounds } from './garden/grounds.js';
import { gardenSheet, plantSheet } from './garden/plan.js';
import { boxOf } from './plane.js';
import { drawPlan, markSection } from './plans.js';
import { PAPERS, SCALES, Sheet, toPDF, View } from './sheet.js';
import { drawElevation, drawSection, sectionLine, SIDES } from './views.js';

const MARGIN = 12;
const scaleFor = (metres, mm) => SCALES.find((s) => metres.every((m, i) => m * 1000 / s <= mm[i])) || SCALES[SCALES.length - 1];

function facts(building, scale, more = []) { return [...more, ['Scale', `1:${scale}`], ['Floor area', `${building.area.toFixed(1)} m²`]]; }

/** One floor on a sheet: { paper, scale, dims, furniture, section, title }. */
export function planSheet(building, n = 0, { paper = 'A3', scale, title = building.name, section = true, ...rest } = {}) {
    const plan = building.plan(n);
    if (!plan.outline) throw new Error(`building: ${plan.storey.name} has no walls that close, so there is no plan to draw`);
    const sheet = new Sheet({ paper, title, name: plan.storey.name }), { lo, size } = boxOf(plan.outline), [a, b] = sectionLine(building), chains = rest.dims === false ? 10 : 72, mark = section ? chains / 2 + 6 : 0;
    // The title stands in the corner, the drawing to its left; the section's marks beyond the dimensions.
    const flat = Math.abs(a[1] - b[1]) < 1e-9, around = [true, false].map((x) => (x === flat && section ? 2 * mark + 16 : chains)), room = [sheet.width - 2 * MARGIN - 66 - around[0], sheet.height - 2 * MARGIN - around[1]];
    sheet.scale = scale || scaleFor(size, room);
    const k = 1000 / sheet.scale, x = MARGIN + (sheet.width - 2 * MARGIN - 66 - size[0] * k) / 2, y = MARGIN + (sheet.height - 2 * MARGIN + size[1] * k) / 2, view = new View(sheet, [x - lo[0] * k, y + lo[1] * k]);
    drawPlan(view, building, n, rest);
    if (section) markSection(view, ...outward([a, b], mark / k), 'A');
    sheet.frame(facts(building, sheet.scale, [['On this floor', `${plan.rooms.reduce((s, r) => s + r.area, 0).toFixed(1)} m²`], ['Height, floor to floor', `${plan.height.toFixed(2)} m`]]));
    sheet.north([sheet.width - MARGIN - 30, MARGIN + 18], building.site.north);
    sheet.scaleBar([sheet.block.x + 3, sheet.block.y - 9]);
    return Object.assign(sheet, { view });
}
function outward([a, b], by) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return [[a[0] - d[0] * by, a[1] - d[1] * by], [b[0] + d[0] * by, b[1] + d[1] * by]]; }

// How high a building is over the land, and how wide.
function extent(building) {
    const box = boxOf(building.plan(0).outline), top = building.storeys.length, cover = building.cover;
    return { across: box.size, up: building.level(top) + (cover ? Math.max(0, cover.top) + building.roofDepth : 0) + 0.15 };
}

/** Elevations on a sheet, two by two: the sides are of the plan, named by where they really look. */
export function elevationSheet(building, { paper = 'A3', scale, title = building.name, sides = ['south', 'east', 'north', 'west'] } = {}) {
    const sheet = new Sheet({ paper, title, name: 'Elevations' }), { across, up } = extent(building), columns = sides.length > 1 ? 2 : 1, rows = Math.ceil(sides.length / columns);
    const cell = [(sheet.width - 2 * MARGIN) / columns, (sheet.height - 2 * MARGIN - 34) / rows], wide = Math.max(...across) + 3.2;
    sheet.scale = scale || scaleFor([wide, up], [cell[0] - 26, cell[1] - 20]);
    const k = 1000 / sheet.scale, words = { 0: 'North', 45: 'North-east', 90: 'East', 135: 'South-east', 180: 'South', 225: 'South-west', 270: 'West', 315: 'North-west' };
    sides.forEach((side, i) => {
        const f = SIDES[side], box = boxOf(building.plan(0).outline), r = [-f[1], f[0]], ends = [box.lo, box.hi].map((p) => p[0] * r[0] + p[1] * r[1]), mid = (ends[0] + ends[1]) / 2;
        const cx = MARGIN + cell[0] * (i % columns + 0.5) - 8, base = MARGIN + cell[1] * (Math.floor(i / columns) + 1) - 14, view = new View(sheet, [cx - mid * k, base]);
        drawElevation(view, building, side);
        const b = Math.round(building.bearing(f) / 45) * 45 % 360;
        sheet.text(`${words[b]} elevation`, [cx, base + 9], { size: 4.6, anchor: 'middle', weight: 600 });
    });
    sheet.frame(facts(building, sheet.scale));
    sheet.scaleBar([MARGIN + 6, sheet.height - MARGIN - 9]);
    return sheet;
}

/** The section along the house through its stair, and the one across it. */
export function sectionSheet(building, { paper = 'A3', scale, title = building.name, lines = [sectionLine(building, 'long'), sectionLine(building, 'short')] } = {}) {
    const sheet = new Sheet({ paper, title, name: 'Sections' }), { up } = extent(building), long = lines.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]));
    // Beside each: its eaves, the dimensions to its left and the levels to its right, which take more.
    const eaves = building.cover ? building.cover.overhang : 0, room = [sheet.width - 2 * MARGIN - 34 * lines.length, sheet.height - 2 * MARGIN - 66];
    sheet.scale = scale || scaleFor([long.reduce((n, l) => n + l, 0) + (2 * eaves + 1.4) * lines.length, up + 1.3], room);
    const k = 1000 / sheet.scale, free = sheet.width - 2 * MARGIN - long.reduce((n, l) => n + l * k, 0), base = MARGIN + 12 + (sheet.height - 2 * MARGIN - 66 + up * k) / 2;
    let x = MARGIN;
    lines.forEach(([a, b], i) => {
        x += free / lines.length / 2;
        const view = new View(sheet, [x - 0.3 * k - 3, base]);
        drawSection(view, building, a, b);
        sheet.text(`Section ${'ABCDEF'[i]}–${'ABCDEF'[i]}`, [x + long[i] * k / 2, base + 1.4 * k + 9], { size: 4.6, anchor: 'middle', weight: 600 });
        x += long[i] * k + free / lines.length / 2;
    });
    sheet.frame(facts(building, sheet.scale));
    sheet.scaleBar([MARGIN + 6, sheet.height - MARGIN - 9]);
    return sheet;
}

/** The tables of quantities on a sheet. */
export function tableSheet(building, { paper = 'A3', title = building.name } = {}) {
    const sheet = new Sheet({ paper, title, name: 'Rooms, walls, windows and doors' }), q = quantities(building), wide = (sheet.width - 2 * MARGIN - 14) / 2, bottom = sheet.height - 46;
    let x = MARGIN + 4, y = MARGIN + 6;
    for (const t of q.tables) {
        let rows = t.rows;
        // What does not fit goes on in the next column.
        while (rows.length) {
            if (y + 22 > bottom) { x += wide + 8; y = MARGIN + 6; }
            const fits = Math.max(1, Math.floor((bottom - y - 14) / 6)), some = rows.slice(0, fits), step = wide / t.head.length;
            const columns = t.head.map((_, i) => (i ? step * (i + 1) - 2 : 0)), right = t.head.map((_, i) => i).filter((i) => i);
            sheet.text(t.title, [x, y], { size: 4.6, weight: 600 });
            sheet.table([x, y + 7], t.head, some, columns, { right });
            rows = rows.slice(fits);
            y += 7 + (some.length + 2.4) * 6;
        }
    }
    sheet.frame([['Floor area', `${building.area.toFixed(1)} m²`], ['Over all', `${building.gross.toFixed(1)} m²`]]);
    return sheet;
}

/** The whole set: a plan for each floor, elevations, sections, tables. */
export function drawings(building, options = {}) {
    // One scale for all floors.
    const plans = building.storeys.map((_, n) => planSheet(building, n, options)), scale = options.scale || Math.max(...plans.map((s) => s.scale));
    const { paper, title } = options, given = { ...(paper ? { paper } : {}), ...(title ? { title } : {}) };
    return [...plans.map((s, n) => (s.scale === scale ? s : planSheet(building, n, { ...options, scale }))), elevationSheet(building, options), sectionSheet(building, options), tableSheet(building, options), ...(Grounds.of(building) ? [gardenSheet(building, given), plantSheet(building, given)] : [])];
}

/** Writes them by the name's ending: .pdf all in one; .svg, .dxf and .png a file each, named by what is on it. Gives the paths. */
export function writeDrawings(building, path, options = {}) {
    const fs = require('fs'), ending = path.split('.').pop().toLowerCase(), stem = path.slice(0, -ending.length - 1), set = options.sheets || drawings(building, options);
    if (ending === 'pdf') return [toPDF(set, { path, title: building.name })];
    if (!['svg', 'dxf', 'png'].includes(ending)) throw new RangeError(`building: drawings are written as .pdf, .svg, .dxf or .png, not .${ending}`);
    return set.map((s) => {
        const file = `${stem}-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${ending}`;
        if (ending === 'png') {
            const c = s.canvas({ dpi: options.dpi || 200 }), { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height), rgb = new Uint8Array(c.width * c.height * 3);
            for (let i = 0, o = 0; o < rgb.length; i += 4) { rgb[o++] = data[i]; rgb[o++] = data[i + 1]; rgb[o++] = data[i + 2]; }
            bro.image.encodePngFile(file, rgb, c.width, c.height, 3);
        } else fs.writeFileSync(file, s[ending]());
        return file;
    });
}
export { PAPERS };
