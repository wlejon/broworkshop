// Charts, views, maps and sundials: that things stand where they should, that names keep clear of each other, that a dial shows the time.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { DAY, dayStart, turn, wrap } from '/lib/sky/time.js';
import { fromAngles } from '/lib/sky/coords.js';
import { observe } from '/lib/sky/bodies.js';
import { findStar } from '/lib/sky/stars.js';
import { equationOfTime } from '/lib/sky/events.js';
import { solarAt, solarEclipses } from '/lib/sky/eclipses.js';
import { Labels, blend, faultsOf, litPart, textBox, textsOf, toCanvas, toSVG } from '/lib/sky/drawing.js';
import { skyChart, skyOver } from '/lib/sky/chart.js';
import { dimming, horizonView, skyLight, twilightAt } from '/lib/sky/horizon.js';
import { analemma, analemmaChart, contour, eclipseMap, moonPicture, orrery } from '/lib/sky/pictures.js';
import { WORLD } from '/lib/sky/world.js';
import { sundial, sundialOutlines, sundialPlan, sundialSolid } from '/lib/sky/sundial.js';

const OSLO = { name: 'Oslo', lat: 59.91, lon: 10.75, zone: 'Europe/Oslo' }, SYDNEY = { name: 'Sydney', lat: -33.87, lon: 151.21, zone: 'Australia/Sydney' }, areaOf = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0)) / 2;
const good = (d, what) => { const f = faultsOf(d); eq(f, { stacked: [], over: [] }, what); const svg = toSVG(d); check(svg.startsWith('<svg') && !/NaN|undefined|Infinity/.test(svg), `${what}: the file has a hole in it: ${(/.{60}(NaN|undefined|Infinity).{20}/s.exec(svg) || [''])[0]}`); };

test('labels and shapes', () => {
    const l = new Labels(([x0, , x1]) => x0 > 0 && x1 < 100, 0);
    for (let i = 0; i < 12; i++) l.beside(50, 50, 1, { s: `name ${i}`, size: 4, fill: '#000' });
    check(l.shapes.length >= 4 && l.shapes.length + l.dropped.length === 12, `${l.shapes.length} set`);
    eq(faultsOf({ width: 100, height: 100, shapes: l.shapes }).stacked, []);
    // The lit part of a disc is that share of it.
    for (const lit of [0, 0.25, 0.5, 0.9, 1]) near(areaOf(litPart(0, 0, 1, lit, [1, 0])) / Math.PI, lit, 0.005);
    check(litPart(0, 0, 1, 0.3, [1, 0]).every(([x]) => x > -0.01), 'on the side of the sun');
    eq(blend('#000000', '#ffffff', 0.5), '#808080');
    const b = textBox({ s: 'wide', x: 0, y: 0, size: 10, angle: 90 });
    check(b[3] - b[1] > b[2] - b[0], 'turned');
});
test('a chart of the sky', () => {
    for (const [place, t, theme] of [[OSLO, '2026-01-15T21:00Z', 'print'], [SYDNEY, '2026-07-10T12:00Z', 'night'], [{ lat: 0, lon: 0 }, '2026-04-01T00:00Z', 'print'], [{ lat: 90, lon: 0 }, '2026-12-20T00:00Z', 'print']]) {
        const d = skyChart(place, t, { theme });
        good(d, `chart of ${place.name}`);
        check(d.stars > 120, `${d.stars} stars`);
        check(textsOf(d).filter((l) => l.kind === 'constellation').length >= 18, 'constellations by name');
    }
    const d = skyChart(OSLO, '2026-01-15T21:00Z'), sky = skyOver(OSLO, '2026-01-15T21:00Z'), names = textsOf(d).map((l) => l.s);
    check(['Sirius', 'Capella', 'Betelgeuse', 'Jupiter', 'ORION'].every((n) => names.includes(n)) && !names.includes('Antares'), names.join(', '));
    // The pole star towards N, on the line from the middle; east is on the left.
    const [x, y] = d.project(sky.star(findStar('Polaris'))), [ex] = d.project({ az: 90, alt: 10 }), mid = d.project({ az: 0, alt: 90 });
    near(x, mid[0], 1.5); check(y < mid[1] && ex < mid[0], 'north up, east left');
    // At the pole there is nothing but a picture that turns: Polaris in the middle.
    const p = skyChart({ lat: 90, lon: 0 }, '2026-12-20T00:00Z'), over = skyOver({ lat: 90, lon: 0 }, '2026-12-20T00:00Z');
    check(Math.hypot(...p.project(over.star(findStar('Polaris'))).map((v, i) => v - p.project({ az: 0, alt: 90 })[i])) < 1.2, 'Polaris overhead');
    throws(() => skyChart(OSLO, 0, { theme: 'sepia' }), /no theme/);
    const canvas = toCanvas(d, 3);
    eq([canvas.width, canvas.height], [Math.round(d.width * 3), Math.round(d.height * 3)]);
});
test('the Milky Way fills the band and not the rest', () => {
    // Inside by the even-odd rule at Deneb, outside at the galactic pole, whatever is overhead.
    for (const t of [0, 5, 10, 15, 20].map((h) => Date.UTC(2026, 6, 1, h))) {
        const d = skyChart(OSLO, t), sky = skyOver(OSLO, t), [band] = d.shapes.find((s) => s.t === 'group').shapes, hits = ({ az, alt }) => { const [x, y] = d.project({ az, alt }); let n = 0; for (const r of band.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) n++; return n % 2; };
        eq(hits(sky.star(findStar('Deneb'))), 1, 'Deneb');
        eq(hits(sky.star(findStar('Dubhe'))), 0, 'Dubhe');
        eq(hits(sky.at(fromAngles(192.9, 27.1))), 0, 'the pole of the Milky Way');
    }
});
test('the view at dusk', () => {
    const t = twilightAt(OSLO, '2026-03-20');
    near(observe('sun', OSLO, t).alt, -8, 0.01);
    check(observe('sun', OSLO, t).az > 180, 'in the evening');
    check(observe('sun', OSLO, twilightAt(OSLO, '2026-03-20', { dawn: true })).az < 180, 'in the morning');
    eq(twilightAt(OSLO, '2026-06-21'), null);
    for (const [place, day, o] of [[OSLO, '2026-03-20', { at: 'dusk' }], [SYDNEY, '2026-06-09', { at: 'dusk' }], [SYDNEY, '2026-06-20T13:00Z', {}], [OSLO, '2026-12-05', { at: 'dawn', wide: 140 }]]) { const d = horizonView(place, day, o); good(d, `${place.name} ${day}`); check(toCanvas(d).width === 1200, 'a canvas'); }
    // Straight ahead is in the middle, right is right.
    const d = horizonView(OSLO, '2026-03-20', { at: 'dusk', az: 270 }), [m] = d.project({ az: 270, alt: 0 }), [r, y] = d.project({ az: 300, alt: 0 });
    near(m, 600, 1e-6); check(r > 700, 'north of west is to the right'); near(y, d.project({ az: 240, alt: 0 })[1], 1e-9);
    check(skyLight(-20).limit > skyLight(-8).limit && skyLight(-8).limit > skyLight(3).limit, 'darker shows more');
    near(dimming(90), 0, 0.01); check(dimming(5) > 1.5 && dimming(5) < 2.5, `${dimming(5)}`);
    throws(() => horizonView(OSLO, '2026-06-21', { at: 'dusk' }), /no dusk/);
});
test('the planets from above', () => {
    const d = orrery('2020-12-21T18:00Z');
    good(d, 'orrery');
    eq(d.places.length, 8);
    // Jupiter and Saturn stood in line as seen from the Earth.
    const by = (n) => { const p = d.places.find((q) => q.name === n); return [p.distance * Math.cos(p.lon * Math.PI / 180), p.distance * Math.sin(p.lon * Math.PI / 180)]; }, e = by('earth'), dir = (n) => { const p = by(n); return Math.atan2(p[1] - e[1], p[0] - e[0]) * 180 / Math.PI; };
    near(turn(dir('jupiter') - dir('saturn')), 0, 0.2);
    good(orrery('2026-06-01T00:00Z', { planets: ['mercury', 'venus', 'earth', 'mars'], even: true, theme: 'night' }), 'inner planets');
});
test('the figure of eight', () => {
    const p = analemma(OSLO, { year: 2026 });
    eq(p.length, 365);
    near(Math.max(...p.map((x) => x.minutes)), 16.4, 0.2); near(Math.min(...p.map((x) => x.minutes)), -14.2, 0.2);
    near(Math.max(...p.map((x) => x.dec)) - Math.min(...p.map((x) => x.dec)), 46.87, 0.02);
    // Standard time all the year: no jump in summer.
    p.slice(1).forEach((x, i) => check(Math.abs(turn(x.az - p[i].az)) < 0.6, `a jump on day ${i}`));
    for (const o of [{ year: 2026 }, { year: 2026, hour: 8.5, theme: 'night' }]) good(analemmaChart(SYDNEY, o), 'analemma');
});
test('an eclipse on the map', () => {
    eq(contour({ lons: [0, 1], lats: [0, 1], values: [0, 1, 0, 1] }, 0.5).map((l) => l.map(([x]) => x)), [[0.5, 0.5]]);
    for (const [name, ring] of Object.entries(WORLD)) check(ring.length > 2 && ring.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) < 90), name);
    for (const [from, o] of [['2024-04-01', {}], ['2026-08-01', { theme: 'night' }], ['2027-07-25', { flat: true }], ['2025-03-20', {}], ['2021-12-01', { flat: true }]]) {
        const [e] = solarEclipses(`${from}T00:00Z`, Date.parse(`${from}T00:00Z`) + 25 * DAY), d = eclipseMap(e, o);
        good(d, `map of ${from}`);
        check(textsOf(d).some((l) => l.kind === 'level') && (!e.central || textsOf(d).some((l) => l.kind === 'time')), 'levels and times');
        if (e.central) for (const p of d.path) near(solarAt(e, p).max, p.t, 90000);
    }
    throws(() => eclipseMap({ kind: 'lunar' }), /of the sun/);
});
test('the Moon\'s face', () => {
    good(moonPicture('2024-01-18T04:00Z'), 'Moon');
    // At first quarter its right half is bright, seen from the north; the shadow is the last shape.
    const xs = (o) => { const ring = moonPicture('2024-01-18T04:00Z', o).shapes[1].shapes.pop().rings[0]; return ring.reduce((s, p) => s + p[0], 0) / ring.length; };
    check(xs({}) < 25 && xs({ south: true }) > 35, 'dark on the left, and turned over in the south');
});

const atHour = (dial, h) => dial.lines.find((l) => l.hour === h), slope = (l) => Math.atan2(l.to[1] - l.from[1], l.to[0] - l.from[0]) * 180 / Math.PI;
test('hour lines by the old rules', () => {
    // Lying: tan(angle from noon) = sin(latitude) tan(hour angle); on a south wall the cosine.
    const flat = sundial({ lat: 52, lon: 0, zone: 0 }, { time: 'sun' }), wall = sundial({ lat: 52, lon: 0, zone: 0 }, { kind: 'vertical', facing: 'south', time: 'sun' }), r = Math.PI / 180;
    for (const h of [8, 9, 11, 12, 13, 15, 16]) {
        const H = 15 * (h - 12);
        near(90 - slope(atHour(flat, h)), Math.atan(Math.sin(52 * r) * Math.tan(H * r)) / r, 1e-6, `lying, ${h}`);
        near(wrap(slope(atHour(wall, h)) + 90), wrap(Math.atan(Math.cos(52 * r) * Math.tan(H * r)) / r), 1e-6, `wall, ${h}`);
    }
    near(flat.style.angle, 52, 1e-9); near(wall.style.angle, 38, 1e-9);
    check(atHour(flat, 5) && !atHour(wall, 5) && !atHour(flat, 23), 'a wall to the south has no sun at five');
    // Seen from in front, the hours go with the clock on a table and against it on a wall.
    check(atHour(flat, 15).to[0] > 0 && atHour(wall, 15).to[0] > 0 && atHour(flat, 15).to[1] > atHour(flat, 15).from[1] && atHour(wall, 15).to[1] < atHour(wall, 15).from[1], 'afternoon to the right');
    // In the south, a table's noon shadow falls to the south, which is its top.
    const south = sundial({ lat: -35, lon: 150, zone: 10 }, {});
    near(slope(atHour(south, 12)), 90, 1e-6); check(atHour(south, 15).to[0] < 0, 'hours go the other way round');
});
test('a dial shows the time', () => {
    const bergen = { lat: 60.39, lon: 5.32, zone: 1 };
    for (const o of [{}, { kind: 'vertical', facing: 200 }, { kind: 'vertical', facing: 'east' }, { tilt: 40, facing: 150 }, { tilt: 90 - 60.39, facing: 0 + 180 }]) {
        const d = sundial(bergen, o);
        let seen = 0;
        for (const day of ['2026-02-10', '2026-05-05', '2026-06-21', '2026-10-20']) {
            for (let h = 4; h < 21; h += 1) {
                // When the dial should show the hour: earlier or later by the equation of time.
                const t0 = dayStart(bergen, day) + h * 3600000, t = t0 - equationOfTime(t0) * 60000, p = d.shadow(t), l = atHour(d, h);
                near(turn((d.hourAt(t) - h) * 15), 0, 0.03, `${day} ${h}`);
                if (!p || !l) continue;
                const a = l.angle * Math.PI / 180, off = Math.abs((p[0] - l.from[0]) * Math.sin(a) - (p[1] - l.from[1]) * Math.cos(a)), size = Math.hypot(p[0] - d.nodus.at[0], p[1] - d.nodus.at[1]) + d.nodus.height;
                if (size > 20 * d.nodus.height) continue;
                check(off < 0.003 * size * size / d.nodus.height, `${JSON.stringify(o)} on ${day} at ${h}: ${off.toFixed(2)} mm off the line`);
                seen++;
            }
        }
        check(seen > 15, `${seen} hours looked at`);
    }
    // At the solstice the tip goes along its line.
    const d = sundial(bergen), june = d.dates.find((c) => c.dec > 1).points.flat(), p = d.shadow('2026-06-21T11:00Z');
    check(Math.min(...june.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1]))) < 2, 'on the line of June');
    throws(() => sundial(bergen, { kind: 'round' }), /horizontal/);
});
test('plans, outlines and a solid', () => {
    const table = sundial(OSLO, { width: 160, height: 160 }), wall = sundial(SYDNEY, { kind: 'vertical', facing: 'north' }), east = sundial(OSLO, { kind: 'vertical', facing: 'east' });
    check(east.parallel && !table.parallel, 'the rod runs along an east wall');
    for (const [d, what] of [[table, 'table'], [wall, 'wall'], [east, 'east wall']]) { good(sundialPlan(d, { hourShadow: '2026-06-01T09:00Z' }), what); check(d.lines.length > 8 && d.dates.length >= 2, `${what}: ${d.lines.length} lines`); }
    check(/standing upright and facing north/.test(wall.describe()) && /minutes of the table/.test(table.describe()), 'in words');
    near(table.corrections[1].days[1], 14, 1);
    if (!(globalThis.bro && bro.cad)) return;
    const o = sundialOutlines(table);
    check(bro.cad.encodeOutline(o.layers, 'dxf').includes('SECTION'), 'a DXF');
    for (const [d, what] of [[table, 'table'], [east, 'east wall']]) {
        const s = sundialSolid(d), c = s.check(), { size, min } = s.bounds;
        check(c.closed && c.lumps === 1, `${what}: ${c.problems.join('; ')}`);
        near(size[0], d.width, 0.01); near(min[2], 0, 1e-6); near(size[2], 4 + d.nodus.height, 0.01);
    }
});
done('sky drawings');
