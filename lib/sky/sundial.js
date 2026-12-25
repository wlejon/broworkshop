// lib/sky/sundial.js: a sundial computed for a place and a surface that lies, leans or stands any way round: its lines, a plan to print in
// true size, outlines to cut, and a solid for a 3D printer.
//
// The dial's own coordinates are millimetres from the middle of the plate, x to the right and y up as somebody in front of it sees them. The
// shadow's edge is cast by a rod that points to the pole; its tip, the nodus, tells the date as well.

import { DEG, MONTHS, turn, zoneOffset } from './time.js';
import { compass, cross, dot as along, placeOf, unit } from './coords.js';
import { observe } from './bodies.js';
import { equationOfTime } from './events.js';
import { Labels, area, dot, line, words } from './drawing.js';
import { words as letters } from '../enclosure/letters.js';

const { sin, cos, abs, max, min, hypot, atan2 } = Math, TILT = 23.44;

/** The sun at an hour angle and a declination (degrees), as [east, north, up]. */
function sunWay(lat, H, dec) { const f = lat * DEG, q = cos(dec * DEG) * cos(H * DEG), n = sin(dec * DEG); return [-cos(dec * DEG) * sin(H * DEG), -q * sin(f) + n * cos(f), q * cos(f) + n * sin(f)]; }

/** From p in the direction d to where it leaves a rectangle [x0, y0, x1, y1]; and the part of a line that is in it, or null. */
function clip(p, q, [x0, y0, x1, y1]) {
    let a = 0, b = 1;
    const dx = q[0] - p[0], dy = q[1] - p[1];
    for (const [d, r] of [[-dx, p[0] - x0], [dx, x1 - p[0]], [-dy, p[1] - y0], [dy, y1 - p[1]]]) { if (abs(d) < 1e-12) { if (r < 0) return null; continue; } const t = r / d; if (d < 0) a = max(a, t); else b = min(b, t); }
    return a >= b ? null : [[p[0] + dx * a, p[1] + dy * a], [p[0] + dx * b, p[1] + dy * b]];
}

/**
 * A sundial for a place. The surface: `kind` 'horizontal', 'vertical' (with `facing`, where the wall looks: degrees from north by east, or 'south'), or `tilt` (0 lying, 90 standing) and `facing`.
 * `width` and `height` of the plate in mm. `time` 'zone' for the clock's standard time at the place's longitude, 'sun' for the sun's own. `dates` [{ name, dec }] for the lines of the nodus; the
 * solstices and the equinoxes when left out. `reach` is how high the nodus stands over the plate, in mm.
 *
 * { lines: [{ hour, label, H, from, to, half }], dates: [{ name, points: [[[x, y], ...], ...] }], foot, nodus: { at, height }, style: { angle (to the plate), length, direction }, shadow(t), hourAt(t), describe(), corrections }
 */
export function sundial(where, { kind, facing, tilt, width = 200, height = 200, time = 'zone', dates, reach, margin = 16 } = {}) {
    const place = placeOf(where), { lat } = place, POINTS = { north: 0, 'north-east': 45, east: 90, 'south-east': 135, south: 180, 'south-west': 225, west: 270, 'north-west': 315 };
    if (kind !== undefined && kind !== 'horizontal' && kind !== 'vertical') throw new RangeError(`sky: a sundial is 'horizontal' or 'vertical', or has a tilt; not '${kind}'`);
    const lean = tilt ?? (kind === 'vertical' ? 90 : 0), way = typeof facing === 'string' ? POINTS[facing] : facing ?? (lat >= 0 ? 180 : 0);
    if (way === undefined) throw new RangeError(`sky: a wall faces ${Object.keys(POINTS).join(', ')} or so many degrees from north by east`);
    if (!(lean >= 0 && lean <= 90)) throw new RangeError('sky: the tilt of a sundial is from 0 (lying) to 90 (standing)');
    if (time !== 'zone' && time !== 'sun') throw new RangeError('sky: the time of a sundial is \'zone\' or \'sun\'');
    const n = [sin(lean * DEG) * sin(way * DEG), sin(lean * DEG) * cos(way * DEG), cos(lean * DEG)];
    // Up on the plate: up the wall; on a table, away from the noon sun.
    const V = lean < 0.01 ? [0, lat >= 0 ? 1 : -1, 0] : unit([-n[0] * n[2], -n[1] * n[2], 1 - n[2] * n[2]]), U = cross(V, n), flat = (v) => [along(v, U), along(v, V)];
    const pole = [0, cos(lat * DEG), sin(lat * DEG)], out = along(pole, n), parallel = abs(out) < 0.03, D = out < 0 ? pole.map((x) => -x) : pole, lit = (s) => s[2] > 0 && along(s, n) > 0.02;
    // Where the shadow of a tip one high falls, from the place under it.
    const cast = (s) => { const k = along(s, n), [x, y] = flat(s); return [-x / k, -y / k]; }, rest = parallel ? [0, 0] : (([x, y]) => [-x / abs(out), -y / abs(out)])(flat(D));
    const zone = min(zoneOffset(place, Date.UTC(2026, 0, 1)), zoneOffset(place, Date.UTC(2026, 6, 1))), shift = time === 'zone' ? turn(place.lon - 15 * zone) : 0, year = [-TILT, -12, 0, 12, TILT], hours = [];
    for (let hour = 0; hour < 24; hour += 0.5) { const H = turn(15 * (hour - 12) + shift), seen = year.map((d) => sunWay(lat, H, d)).filter(lit); if (seen.length) hours.push({ hour, H, seen }); }
    if (!hours.length) throw new RangeError('sky: the sun never shines on that surface');
    const inner = [-width / 2 + margin, -height / 2 + margin, width / 2 - margin, height / 2 - margin];
    // The rays from the foot; the foot goes to where they have room.
    const dirs = hours.map(({ seen }) => { const p = cast(seen[Math.floor(seen.length / 2)]), d = [p[0] - rest[0], p[1] - rest[1]], l = hypot(...d) || 1; return [d[0] / l, d[1] / l]; }), sum = dirs.reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]), l = hypot(...sum) || 1, mean = parallel ? [0, 0] : [sum[0] / l, sum[1] / l], open = parallel ? 0 : min(1, l / dirs.length * 1.6);
    const foot = [-mean[0] * open * (inner[2] * 0.72), -mean[1] * open * (inner[3] * 0.72)];
    // The nodus so high that the longest shadow of the middle hour, in the year, stays on the plate.
    const middle = hours.filter((h) => h.seen.length === max(...hours.map((x) => x.seen.length))).sort((a, b) => abs(a.H) - abs(b.H))[0], shadows = middle.seen.map((s) => cast(s)).map(([x, y]) => [x - rest[0], y - rest[1]]), longest = shadows.reduce((a, b) => (hypot(...a) > hypot(...b) ? a : b)), way1 = clip(foot, [foot[0] + longest[0] * 1e4, foot[1] + longest[1] * 1e4], inner), room = hypot(way1[1][0] - foot[0], way1[1][1] - foot[1]);
    const h = reach ?? min(0.92 * room / hypot(...longest), 0.4 * min(width, height)), under = [foot[0] - rest[0] * h, foot[1] - rest[1] * h], tip = (s) => { const [x, y] = cast(s); return [under[0] + x * h, under[1] + y * h]; };

    const lines = [], direction = parallel ? unit([...flat(pole), 0]).slice(0, 2) : null, free = 0.06 * min(width, height);
    for (const { hour, H, seen } of hours) {
        const p = tip(seen[Math.floor(seen.length / 2)]), d = parallel ? direction : [p[0] - foot[0], p[1] - foot[1]], big = hypot(...d) || 1, u = [d[0] / big, d[1] / big], start = parallel ? [p[0] - u[0] * 1e4, p[1] - u[1] * 1e4] : [foot[0] + u[0] * free, foot[1] + u[1] * free], cut = clip(start, [start[0] + u[0] * 2e4, start[1] + u[1] * 2e4], inner);
        if (!cut) continue;
        const half = hour % 1 !== 0, [a, b] = cut, from = half ? [b[0] + (a[0] - b[0]) * 0.18, b[1] + (a[1] - b[1]) * 0.18] : a;
        lines.push({ hour, label: String(hour), H, from, to: b, half, angle: atan2(u[1], u[0]) / DEG });
    }
    const curves = (dates || [{ name: 'December solstice', dec: -TILT }, { name: 'Equinox', dec: 0 }, { name: 'June solstice', dec: TILT }]).map(({ name, dec }) => {
        const points = [];
        let run = [], last = null;
        for (let H = -179; H <= 180; H += 1) { const s = sunWay(lat, H, dec), p = lit(s) ? tip(s) : null, c = p && last ? clip(last, p, inner) : null; if (c) { if (!run.length) run.push(c[0]); run.push(c[1]); } else if (run.length) { points.push(run); run = []; } last = p; }
        if (run.length) points.push(run);
        return { name, dec, points };
    }).filter((c) => c.points.length);
    const base = hypot(rest[0], rest[1]) * h, style = { angle: parallel ? 0 : atan2(1, hypot(...rest)) / DEG, length: parallel ? null : hypot(base, h), direction: parallel ? direction : (([x, y]) => { const q = hypot(x, y) || 1; return [-x / q, -y / q]; })(rest) };
    const corrections = Array.from({ length: 12 }, (_, m) => ({ month: m + 1, days: [1, 11, 21].map((day) => -Math.round(equationOfTime(Date.UTC(2026, m, day, 12)))) }));
    const dial = {
        place, tilt: lean, facing: way, normal: n, width, height, margin, inner, time, zone, parallel, lines, dates: curves, foot: parallel ? under : foot, nodus: { at: under, height: h }, style, corrections,
        /** Where the shadow of the nodus is at a moment, or null when the sun is down, behind the plate, or the shadow off it. */
        shadow(t) { const { az, alt } = observe('sun', place, t), s = [sin(az * DEG) * cos(alt * DEG), cos(az * DEG) * cos(alt * DEG), sin(alt * DEG)]; return lit(s) ? tip(s) : null; },
        /** What the dial shows at a moment, in hours: standard time but for the equation of time, or the sun's. */
        hourAt(t) { return (((observe('sun', place, t).hour - shift) / 15 + 12) % 24 + 24) % 24; },
        describe() {
            const surface = lean < 0.01 ? 'lying level' : `${lean > 89.99 ? 'standing upright' : `leaning, ${+lean.toFixed(1)}° from level`} and facing ${compass(way)} (${+way.toFixed(1)}°)`, whole = lines.filter((x) => !x.half).map((x) => x.hour);
            return [`A sundial for ${place.name ?? `${lat.toFixed(2)}°, ${place.lon.toFixed(2)}°`}, ${surface}; the plate is ${width} × ${height} mm.`,
                parallel ? `The rod runs along the plate, ${h.toFixed(1)} mm above it.` : `The rod leaves the plate at ${style.angle.toFixed(1)}° and is ${style.length.toFixed(1)} mm long; its tip is ${h.toFixed(1)} mm above the plate.`,
                lean < 0.01 ? `Set it level, its top (12 o'clock) to true ${lat >= 0 ? 'north' : 'south'}, which a compass may miss by many degrees.` : 'Set the top edge level. A wall is seldom square to a point of the compass: measure where it faces, a degree off is up to four minutes.',
                `It shows ${whole[0]} to ${whole[whole.length - 1]} o'clock.`,
                time === 'zone' ? `It is laid out for the clock's standard time (UTC${zone < 0 ? '\u2212' : '+'}${abs(zone)}). Add the minutes of the table, and an hour in summer time.` : `It shows the sun's own time. For the clock add the minutes of the table and ${Math.round(-turn(place.lon - 15 * zone) * 4)} more.`].join('\n');
        },
    };
    return dial;
}

/**
 * A dial as a drawing in true size, in millimetres: the plate, beside it the shape of the piece that casts the shadow, and the table of minutes to add. `hourShadow` a moment, to have the nodus' shadow of it marked.
 */
export function sundialPlan(dial, { ink = '#1b2430', soft = '#6b7686', paper = '#ffffff', line: accent = '#a8481f', hourShadow } = {}) {
    const { width: w, height: h, inner, foot, nodus, style, parallel } = dial, pad = 10, ox = pad + w / 2, oy = pad + h / 2, at = ([x, y]) => [ox + x, oy - y], shapes = [], labels = new Labels(([x0, y0, x1, y1]) => x0 > pad + 1 && y0 > pad + 1 && x1 < pad + w - 1 && y1 < pad + h - 1, 0.6), size = min(9, dial.margin * 0.55);
    shapes.push({ t: 'path', rings: [[[pad, pad], [pad + w, pad], [pad + w, pad + h], [pad, pad + h]]], closed: true, stroke: ink, width: 0.5 });
    const [a, b] = [at([inner[0], inner[1]]), at([inner[2], inner[3]])];
    shapes.push({ t: 'path', rings: [[[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]]], closed: true, stroke: soft, width: 0.25 });
    for (const d of dial.dates) shapes.push({ t: 'path', rings: d.points.map((r) => r.map(at)), closed: false, stroke: accent, width: 0.35 });
    for (const l of dial.lines) shapes.push(line([at(l.from), at(l.to)], ink, l.half ? 0.25 : l.hour === 12 ? 0.9 : 0.55));
    // The figures in the margin, where each line would go on.
    for (const l of dial.lines) { if (l.half) continue; const u = [cos(l.angle * DEG), sin(l.angle * DEG)], k = (dial.margin / 2) / max(abs(u[0]) * (abs(abs(l.to[0]) - inner[2]) < 0.01 ? 1 : 0), abs(u[1]) * (abs(abs(l.to[1]) - inner[3]) < 0.01 ? 1 : 0), 0.35), [x, y] = at([l.to[0] + u[0] * k, l.to[1] + u[1] * k]); labels.put({ s: l.label, x, y, size, anchor: 'middle', bold: true, fill: ink, kind: 'hour' }); }
    for (const l of dial.lines) if (!l.half) for (let i = 0; i <= 12; i++) { const [x, y] = at([l.from[0] + (l.to[0] - l.from[0]) * i / 12, l.from[1] + (l.to[1] - l.from[1]) * i / 12]); labels.spot(x, y, 0.2); }
    for (const d of dial.dates) { const r = d.points.reduce((p, q) => (q.length > p.length ? q : p)); for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) { const [x, y] = at(r[Math.min(r.length - 1, Math.floor(r.length * f))]); if (labels.put({ s: d.name, x, y: y - 2.6, size: 3, anchor: 'middle', fill: accent, halo: paper, kind: 'date' })) break; } }
    const [fx, fy] = at(foot), [nx, ny] = at(nodus.at);
    if (!parallel) shapes.push(line([[fx, fy], [nx, ny]], soft, 0.3, { dash: [2, 1.2] }), dot(fx, fy, 1, ink));
    shapes.push(dot(nx, ny, 0.8, paper, { stroke: ink, width: 0.3 }));
    if (hourShadow !== undefined) { const p = dial.shadow(hourShadow); if (p) shapes.push(dot(...at(p), 1.2, accent)); }
    // Below: the shadow's caster, to be cut out and stood on the dashed line, and what to know.
    const y0 = pad + h + 12, base = parallel ? min(w * 0.6, 80) : hypot(foot[0] - nodus.at[0], foot[1] - nodus.at[1]), g = [pad, y0 + nodus.height + 4], piece = parallel ? [[0, 0], [base, 0], [base, nodus.height], [0, nodus.height]] : [[0, 0], [base, 0], [base, nodus.height]], on = ([x, y]) => [g[0] + x, g[1] - y];
    shapes.push({ t: 'path', rings: [[...piece.map(on)]], closed: true, stroke: ink, width: 0.5 }, { t: 'path', rings: [[on([0, 0]), on([base, 0]), on([base, -6]), on([0, -6])]], closed: true, stroke: soft, width: 0.3, dash: [2, 1.2] });
    shapes.push(words(g[0], g[1] + 10, parallel ? 'Shadow piece, to stand along the rod\'s way' : `Shadow piece, ${style.angle.toFixed(1)}° at the foot`, 3, soft), words(g[0], g[1] + 14.5, 'Dashed: a tab to fold or to let in', 3, soft));
    const tx = max(g[0] + base + 14, pad + w * 0.5), rows = dial.corrections;
    shapes.push(words(tx, y0, 'Minutes to add', 3.4, ink, { bold: true }), ...['1st', '11th', '21st'].map((s, i) => words(tx + 32 + i * 11, y0 + 5, s, 2.8, soft, { anchor: 'end' })));
    rows.forEach((r, i) => { const y = y0 + 9.5 + i * 4.1; shapes.push(words(tx, y, MONTHS[r.month - 1], 2.8, ink), ...r.days.map((m, j) => words(tx + 32 + j * 11, y, m > 0 ? `+${m}` : String(m).replace('-', '\u2212'), 2.8, ink, { anchor: 'end' }))); });
    const text = wrapText(dial.describe(), w, 3.2), y1 = max(g[1] + 21, y0 + 9.5 + 12 * 4.1 + 4);
    text.forEach((s, i) => shapes.push(words(pad, y1 + i * 4.8, s, 3.2, soft)));
    return { width: w + 2 * pad, height: y1 + text.length * 4.8 + pad - 2, unit: 'mm', background: paper, title: dial.describe().split('\n')[0], shapes: [...shapes, ...labels.shapes], dropped: labels.dropped };
}
function wrapText(text, width, size) {
    const out = [];
    for (const row of text.split('\n')) { let now = ''; for (const w of row.split(' ')) { if (now && (now.length + w.length + 1) * size * 0.52 > width) { out.push(now); now = w; } else now = now ? `${now} ${w}` : w; } out.push(now); }
    return out;
}

// A line as a bar so many mm wide.
const bar = ([a, b], [c, d], wide) => { const l = hypot(c - a, d - b) || 1, x = -(d - b) / l * wide / 2, y = (c - a) / l * wide / 2; return bro.cad.polygon([[a - x, b - y], [c - x, d - y], [c + x, d + y], [a + x, b + y]]); };
const numerals = (dial, size) => dial.lines.filter((l) => !l.half).map((l) => { const u = [cos(l.angle * DEG), sin(l.angle * DEG)], m = dial.margin / 2; return { l, at: [max(-dial.width / 2 + m, min(dial.width / 2 - m, l.to[0] + u[0] * dial.margin)), max(-dial.height / 2 + m, min(dial.height / 2 - m, l.to[1] + u[1] * dial.margin))], size }; })
    // Of figures that would run into each other the later one is left out.
    .reduce((kept, q) => (kept.every((k) => hypot(k.at[0] - q.at[0], k.at[1] - q.at[1]) > size * 2) ? [...kept, q] : kept), []);

/**
 * Outlines for a laser or a mill by layer, in mm: { plate (with the slot for the shadow piece), piece, engrave: [outlines], cut: { plate, piece } } for `bro.cad.write('dial.dxf', { ... })`. `thick` is the sheet's thickness.
 */
export function sundialOutlines(dial, { thick = 3, wide = 0.4 } = {}) {
    const { cad } = bro, { foot, nodus, style, parallel } = dial, base = parallel ? 0.5 * min(dial.width, dial.height) : hypot(foot[0] - nodus.at[0], foot[1] - nodus.at[1]), u = style.direction, from = parallel ? [nodus.at[0] - u[0] * base / 2, nodus.at[1] - u[1] * base / 2] : foot, tab = [0.25 * base, 0.75 * base];
    const slot = bar([from[0] + u[0] * tab[0], from[1] + u[1] * tab[0]], [from[0] + u[0] * tab[1], from[1] + u[1] * tab[1]], thick), plate = cad.rect(dial.width, dial.height, { radius: 4 }).with(slot);
    const top = parallel ? [[base, nodus.height], [0, nodus.height]] : [[base, nodus.height]], piece = cad.polygon([[0, 0], [tab[0], 0], [tab[0], -thick], [tab[1], -thick], [tab[1], 0], [base, 0], ...top]).move(dial.width / 2 + 10, -dial.height / 2 + thick);
    const engrave = [...dial.lines.map((l) => bar(l.from, l.to, l.half ? wide / 2 : wide)), ...numerals(dial, min(8, dial.margin * 0.5)).map(({ l, at, size }) => letters(l.label, { size }).outline.move(...at))];
    return { plate, piece, engrave, layers: { cut: plate.with(piece), engrave: engrave[0].with(...engrave.slice(1)) } };
}

/**
 * The dial as one solid of bro.cad in mm, lying on z = 0 with its face up, to print as it lies: `thick` the plate, `groove` how deep the lines are, `raise` how high the figures stand, `fin` how thick the shadow piece is.
 * The lines are for a rod without thickness in the middle of the piece: read the middle of the shadow.
 */
export function sundialSolid(dial, { thick = 4, groove = 0.8, raise = 0.8, fin = 2, wide = 1 } = {}) {
    const { cad } = bro, { foot, nodus, style, parallel } = dial, top = thick, u = style.direction, base = parallel ? 0.6 * min(dial.width, dial.height) : hypot(foot[0] - nodus.at[0], foot[1] - nodus.at[1]), from = parallel ? [nodus.at[0] - u[0] * base / 2, nodus.at[1] - u[1] * base / 2] : foot, sink = thick / 2;
    let s = cad.extrude(cad.rect(dial.width, dial.height, { radius: 4 }), thick, { name: 'plate' });
    s = s.subtract(...dial.lines.map((l) => cad.extrude(bar(l.from, l.to, l.half ? wide * 0.6 : wide), groove + 1, { from: top - groove, to: top + 1, name: 'hour' })));
    // The piece stands on the line under the rod, its plane square to the plate.
    const plane = { origin: [from[0], from[1], top], x: [u[0], u[1], 0], normal: [u[1], -u[0], 0] }, h = nodus.height, shape = cad.polygon(parallel ? [[0, -sink], [base, -sink], [base, h], [0, h]] : [[0, -sink], [base, -sink], [base, h], [0, 0]]);
    s = s.add(cad.extrude(shape, fin, { plane, both: true, name: 'fin' }), ...numerals(dial, min(9, dial.margin * 0.55)).map(({ l, at, size }) => cad.extrude(letters(l.label, { size }).outline.move(...at), raise, { from: top - 0.2, to: top + raise, name: 'figure' })));
    return s;
}
