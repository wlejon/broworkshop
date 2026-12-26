// sheet.js — a station's timetable for its wall: every hour a row, every minute a place in it, and up to each train a band: the wait. It is thin while there is time and swells in the last twenty minutes.
//
//   import { createSheet } from '/lib/timetable/sheet.js';
//   const sheet = createSheet(service, { how: ['Find the hour.', 'Go right along your colour.', 'The first figure is your train.'], foot: { sunday: 'and on Christmas Day' } });
//   sheet.svg;                                 // 1000 wide (a millimetre each, on a wall a metre broad), all of it outlines
//   sheet.hand({ day: 'week', minute: 1062 })  // the thread and its weight, to be laid over it: the sheet is a clock then
//   sheet.breaks                               // where words had no room, in sentences
//   sheet.draw(ctx, now)                       // the same on a canvas, one unit a px
//
// What does not stop has no figure: it is a cut in the band, and the wait goes on behind it. After the last train there is no band. A day of its own has a ground of its own, and its name stands
// along the hours, where everybody looks first. The weight's left side is now; it reaches as far ahead as it takes to run from the sheet to that platform, so a figure it touches is gone.
import { build } from '/lib/type/even.js';
import { createLettering } from '/lib/type/lettering.js';
import { path } from '/lib/series/band.js';
import { clock } from '/lib/timetable/service.js';
export const PAPER = '#f7efdf', INK = '#1c2230', SUNDAY = '#f6bf3f', COLOURS = ['#c22f1d', '#174a7c'], SWELLS = 20;
const faces = new Map();
/** Words as outlines in the sheet's face: { letters, width }. */
export function words(text, o, weight = 140) { if (!faces.has(weight)) faces.set(weight, createLettering(build({ weight }), { space: 235 })); return faces.get(weight).set(text, o); }
export const outline = (text, o, weight) => words(text, o, weight).letters.flatMap((l) => l.contours);
export const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => { const p = parseInt(a.slice(i, i + 2), 16), q = parseInt(b.slice(i, i + 2), 16); return Math.round(p + (q - p) * k).toString(16).padStart(2, '0'); }).join('');
/** How thick a band is, 0 to 1, with so many minutes to go: a thread, and in the last twenty minutes a wave that comes up. */
export const swell = (left) => 0.17 + 0.83 * Math.max(0, 1 - Math.max(0, left) / SWELLS) ** 1.25;
/** A band standing on `base` from minute a to b, its train at `to`; X gives a minute's place. */
export function wave(a, b, to, X, base, tall) { const top = [], n = Math.max(2, Math.ceil((b - a) / 0.5)); for (let i = 0; i <= n; i++) { const m = a + (b - a) * i / n; top.push([X(m), base - tall * swell(to - m)]); } return [[X(a), base], ...top, [X(b), base]]; }
export const trace = (g, list) => { for (const q of list) { g.fillStyle = q.fill; g.beginPath(); for (const c of q.contours) { c.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); } g.fill(); } };

export function createSheet(service, { colours = null, grounds = null, how = [], foot = {}, width: W = 1000, row = 48, margin = 34 } = {}) {
    const list = [], breaks = [], put = (fill, ...contours) => list.push({ fill, contours }), n = service.ways.length, colour = Object.fromEntries(service.ways.map((w, i) => [w.key, colours?.[w.key] ?? COLOURS[i]]));
    const STRIP = 84, LEFT = 208, RIGHT = W - margin, PER = (RIGHT - LEFT) / 60, lane = row / n, tall = lane - 3.4, figure = tall / 0.7, small = 14, fields = {}, X = (m) => LEFT + (m % 60) * PER; let y = margin;
    const wide = (text, size, weight) => words(text, { size }, weight).width, fit = (text, room, size, weight) => Math.min(size, size * room / wide(text, size, weight));
    // The name, how to read it, and which colour goes where.
    const name = fit(service.station, how.length ? W * 0.64 : W - 2 * margin, 132, 150); y += name * 0.74; put(INK, ...outline(service.station, { size: name, x: margin, y }, 150));
    how.forEach((s, i) => { const size = 18; if (wide(s, size, 118) > RIGHT - margin - wide(service.station, name, 150) - 20) breaks.push(`no room beside the name for '${s}'`); put(INK, ...outline(s, { size, x: RIGHT, y: y - (how.length - 1 - i) * 25, align: 'end' }, 118)); }); y += name * 0.3;
    for (const w of service.ways) { const h = 54, to = `to ${w.name}`, s = w.note ?? `platform ${w.platform}`; put(colour[w.key], box(margin, y, RIGHT, y + h)); put(PAPER, ...outline(to, { size: 50, x: margin + 14, y: y + h / 2 + 16 }, 145)); put(PAPER, ...outline(s, { size: 30, x: RIGHT - 14, y: y + h / 2 + 10, align: 'end' }, 125)); if (wide(s, 30, 125) + wide(to, 50, 145) > RIGHT - margin - 60) breaks.push(`${to}: no room for '${s}' beside it`); y += h + 5; }
    y += 26;
    service.days.forEach((d, at) => {
        const [h0, h1] = service.hours(d.key), rows = h1 - h0 + 1, ground = grounds?.[d.key] ?? (at ? SUNDAY : PAPER), top = y, high = rows * row, note = foot[d.key], end = top + high + (note ? 34 : 0), shade = (h) => ((h - h0) % 2 === 0 ? mix(ground, INK, 0.075) : ground);
        if (at) put(ground, box(0, top - 26, W, end + 20)); fields[d.key] = { top, h0, h1, ground, bottom: top + high };
        const size = fit(d.name, high - 24, 80, 150), long = wide(d.name, size, 150); put(INK, box(margin, top, margin + STRIP, top + high)); put(ground, ...outline(d.name, { size }, 150).map((c) => c.map(([a, b]) => [margin + STRIP / 2 + size * 0.265 + b, top + high / 2 + long / 2 - a])));
        for (let h = h0; h <= h1; h++) { const t = top + (h - h0) * row; if (shade(h) !== ground) put(shade(h), box(margin + STRIP, t, RIGHT, t + row)); put(INK, ...outline(String(h % 24), { size: 48, x: LEFT - 14, y: t + row / 2 + 16.8, align: 'end' }, 145)); }
        for (const q of [15, 30, 45]) put(mix(ground, INK, 0.24), box(LEFT + q * PER - 0.7, top, LEFT + q * PER + 0.7, top + high)); ['quarter past', 'half past', 'quarter to'].forEach((s, i) => put(INK, ...outline(s, { size: 14, x: LEFT + (i + 1) * 15 * PER, y: top - 5, align: 'middle' }, 115)));
        service.ways.forEach((w, j) => {
            const c = colour[w.key], base = (m) => top + (Math.floor(m / 60) - h0) * row + (j + 1) * lane - 1.6, all = service.waits(d.key, w.key);
            for (const wait of all) {
                const text = String(wait.to % 60).padStart(2, '0'), next = wide(text, figure, 150) + 9, say = `${d.name}, to ${w.name}`, pieces = []; let from = wait.from + (wait === all[0] ? 0 : (wide(String(wait.from % 60).padStart(2, '0'), figure, 150) + 9) / PER);
                while (Math.floor(from / 60) < Math.floor(wait.to / 60)) { const e = (Math.floor(from / 60) + 1) * 60; pieces.push([from, e - 1e-6]); from = e; } if (wait.to > from) pieces.push([from, wait.to - 3 / PER]);
                for (const [a, b] of pieces) if (b > a) put(c, wave(a, b, wait.to, X, base(a), tall));
                if (X(wait.to) + next - 9 > RIGHT + 1) breaks.push(`${say}: ${clock(wait.to)} goes over the edge`); put(c, ...outline(text, { size: figure, x: X(wait.to), y: base(wait.to) }, 150));
                // What there is to say of a wait stands over the band where it is thin, in black and without a figure: the only figures in a colour are trains one can take.
                const over = (s, x0, x1, m) => { const need = wide(s, small, 120); if (x1 - x0 < need + 4) { breaks.push(`${say}: no room for '${s}'`); return; } put(INK, ...outline(s, { size: small, x: x1, y: base(m) - tall * swell(wait.to - m) - 4, align: 'end' }, 120)); };
                for (const p of wait.through) { const x = X(p), b = base(p), piece = pieces.find(([a, e]) => p >= a && p <= e); put(shade(Math.floor(p / 60)), [[x - 5, b + 0.6], [x + 2, b - tall], [x + 9, b - tall], [x + 2, b + 0.6]]); over('one goes through', X(piece[0]), x - 1, p); }
                if (wait.last) { const x = X(wait.to) + next + 3, s = 'the last', p = pieces.findLast(([a, e]) => e - a > 12 && wait.to - e > SWELLS * 0.6) ?? null; if (x + wide(s, figure, 150) > RIGHT) breaks.push(`${say}: no room for 'the last' beside ${clock(wait.to)}`); put(c, ...outline(s, { size: figure, x, y: base(wait.to) }, 150)); if (p) over('the next is the last', X(p[0]), X(p[1]) - 6, p[1]); }
            }
        });
        if (note) put(INK, ...outline(note, { size: 19.5, x: LEFT, y: end - 4 }, 118)); y = end + (at < service.days.length - 1 ? 46 : 42);
    });
    const H = Math.round(y - 22), body = list.map((q) => `<path fill="${q.fill}" d="${path(q.contours)}"/>`).join('');
    /** Where a minute stands: { x, y, h } of its row, or null when the day has no such row. */
    const place = ({ day, minute }) => { const f = fields[day], h = Math.floor(minute / 60); return f && h >= f.h0 && h <= f.h1 ? { x: X(minute), y: f.top + (h - f.h0) * row, h: row, field: f } : null; };
    /** Thread and weight at a minute, as shapes; [] at an hour the day has no row for. */
    function hand(now) {
        const p = place(now); if (!p) return []; const shape = (o) => [[p.x - o, p.y - o], ...service.ways.flatMap((w, j) => { const x = p.x + Math.max(0.2, w.run ?? 0.5) * PER + o, s = j && (service.ways[j].run > service.ways[j - 1].run) ? -o : o; return [[x, p.y + j * lane + (j ? s : -o)], [x, p.y + (j + 1) * lane + (j === n - 1 ? o : service.ways[j + 1].run > w.run ? -o : o)]]; }), [p.x - o, p.y + p.h + o]];
        // The hour turns black, out of the strip with the day's name.
        const tab = [{ fill: INK, contours: [box(margin + STRIP - 1, p.y - 3, LEFT - 5, p.y + p.h + 3)] }, { fill: p.field.ground, contours: outline(String(Math.floor(now.minute / 60) % 24), { size: 48, x: LEFT - 14, y: p.y + row / 2 + 16.8, align: 'end' }, 145) }];
        return [...tab, { fill: INK, contours: [box(p.x - 1.4, p.field.top - 12, p.x + 1.4, p.field.bottom + 8)] }, { fill: PAPER, contours: [shape(3.2)] }, { fill: INK, contours: [shape(0)] }];
    }
    const svgOf = (more = []) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${service.station}: trains, ${service.days.map((d) => d.name).join(' and ')}"><rect width="${W}" height="${H}" fill="${PAPER}"/>${body}${more.map((q) => `<path fill="${q.fill}" d="${path(q.contours)}"/>`).join('')}</svg>`;
    return { width: W, height: H, list, breaks, fields, colour, per: PER, left: LEFT, place, hand, svg: svgOf(), svgAt: (now) => svgOf(hand(now)), draw: (g, now = null) => { g.fillStyle = PAPER; g.fillRect(0, 0, W, H); trace(g, list); if (now) trace(g, hand(now)); } };
}
