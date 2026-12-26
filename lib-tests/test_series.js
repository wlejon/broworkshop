// test_series.js — a band that bends and does not break, letters of one line's width, and sheets that go on in one another.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { band, disc, line, ring, stroke } from '/lib/series/band.js';
import { contrast, createSeries } from '/lib/series/series.js';
import { build, heavy } from '/lib/type/even.js';
import { createLettering } from '/lib/type/lettering.js';

const area = (c) => c.reduce((s, [x, y], i) => { const [u, v] = c[(i + 1) % c.length]; return s + x * v - u * y; }, 0) / 2;
const xs = (cs) => cs.flat().map((p) => p[0]), ys = (cs) => cs.flat().map((p) => p[1]);

test('a bowl meets its stem without a nick', () => {
    const wind = (c, x, y) => { let n = 0; c.forEach(([a, b], i) => { const [u, v] = c[(i + 1) % c.length]; if ((b > y) !== (v > y) && x < (u - a) * (y - b) / (v - b) + a) n += v > b ? 1 : -1; }); return n; };
    for (const weight of [98, 150]) { const by = new Map(build({ weight, kern: false }).glyphs.map((g) => [String.fromCodePoint(g.codes[0]), g.contours])); for (const [ch, y] of [['p', 498], ['n', 498], ['r', 498], ['m', 498], ['a', 498], ['a', 2], ['b', 2], ['d', 2], ['q', 498]]) { const c = by.get(ch), all = xs(c), a = Math.min(...all), b = Math.max(...all), stem = 'aqd'.includes(ch) ? b - weight / 2 : a + weight / 2, mid = ch === 'm' ? stem : ch === 'r' ? stem + weight * 0.7 : (a + b) / 2; for (let x = Math.min(stem, mid); x <= Math.max(stem, mid); x += 3) check(c.reduce((n, q) => n + wind(q, x, y), 0) !== 0, `${ch} at ${weight}: a hole ${Math.round(x)} along, ${y} high`); } }
});
test('a corner is an arc of the radius asked for', () => {
    const p = line([[0, 0], [200, 0, 80], [200, 200]]), on = p.filter(([x, y]) => x > 121 && y < 79);
    check(on.length > 10, 'there are points in the turn'); for (const [x, y] of on) near(Math.hypot(x - 120, y - 80), 80, 0.01, 'all as far from the middle');
});
test('a turn there is no room for is refused, with what there is', () => {
    throws(() => line([[0, 0], [50, 0, 80], [50, 200]]), /no room to turn with 80 at 50, 0: 50 at most/);
    throws(() => line([[0, 0], [100, 0, 60], [100, 100, 60], [200, 100]]), /no room to turn/);
});
test('the band is as broad as it says all along', () => {
    const b = band([[0, 0], [300, 0, 100], [300, 400, 100], [700, 400]], { width: 60 });
    near(Math.abs(area(b.contours[0])), b.length * 60, b.length * 0.3, 'its area is its length by its width'); eq(b.pinches.length, 0, 'nothing wrong with it'); eq(b.crossings.length, 0, 'it does not cross itself');
});
test('it says where it is pinched and where it comes too near to itself', () => {
    check(/less than half/.test(band([[0, 0], [300, 0, 15], [300, 400]], { width: 80 }).pinches.join()), 'a turn sharper than its width allows');
    check(/from itself/.test(band([[0, 0], [400, 0, 45], [400, 90, 45], [0, 90]], { width: 86 }).pinches.join()), 'a way back almost on itself');
});
test('a loop crosses itself once, and one pass lies on top', () => {
    const b = band([[-300, 0], [0, 0, 0], ring(0, -150, 150, 90, -360), [300, 0]], { width: 50, joins: true }); eq(b.crossings.length, 0, 'one that joins is not asked about');
    const c = band([[0, 400], [300, 100, 90], [150, -60, 60], [0, 100, 90], [300, 400]], { width: 40 }); eq(c.crossings.length, 1, 'once'); eq(c.upper.length, 1); near(c.crossings[0].x, 150, 1); near(c.crossings[0].y, 250, 1);
});
test('a ring has a hole', () => { const [o, i] = stroke(disc(0, 0, 100), 40, true); check(area(o) * area(i) < 0, 'its two outlines turn against one another'); near(Math.abs(area(o)), Math.PI * 120 ** 2, 120); near(Math.abs(area(i)), Math.PI * 80 ** 2, 120); });

test('letters have the stroke asked for at any size', () => {
    for (const w of [60, 110, 158]) { const face = createLettering(build({ weight: w }), { space: 235 }), l = face.set('l', { size: 1000 }).letters[0].contours; near(Math.max(...xs(l)) - Math.min(...xs(l)), w, 0.01, `the l at ${w}`); }
    near(heavy(300, 45), 150, 1e-9); near(heavy(150, 45) / heavy(300, 45), 2, 1e-9, 'half the size, twice the weight');
});
test('every letter is there, stands on the line and keeps a counter', () => {
    const { glyphs } = build({ weight: 158, kern: false }), of = (c) => glyphs.find((g) => g.codes[0] === c.codePointAt(0));
    for (const c of 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:·\'’-–!?') { const g = of(c); check(g, `there is a ${c}`); check(g.advance > 0 && g.contours.flat(2).every(Number.isFinite), `${c} is sound`); }
    for (const c of 'abcdehiklmnorsuvwxz') near(Math.min(...ys(of(c).contours)), 0, 10, `${c} stands on the line`);
    for (const c of 'abdegopq') check(of(c).contours.some((k) => area(k) < 0) || c === 'e', `${c} is open inside`);
});
const s = createSeries({ from: ['a', 'b'], foot: ['x'] }), plain = { title: 'bread', line: 'It rises.', when: 'Now', ground: '#0d5c4c', places: [[300, s.level, 60], [300, 300, 60], [700, 300, 60], [700, s.level, 60]] };
test('a title fills the width, and its strokes are half the band where they can be', () => {
    for (const t of ['bread', 'swimming', 'the sky']) { const q = s.title(t); check(q.width <= s.width - 2 * s.margin + 5 && q.width > 0.93 * (s.width - 2 * s.margin), `${t} fills it: ${q.width}`); } const d = s.title('dogs'); near(d.size * d.weight / 1000, s.thick / 2, 1, 'dogs'); check(s.title('dogs').size > s.title('swimming').size, 'a short word is larger');
});
test('every sheet comes in and goes out at one height', () => {
    const p = s.sheet(plain); eq(p.breaks.length, 0, p.breaks.join()); for (const x of [0, s.width]) { const at = p.band.points.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a)); near(at[1], s.level, 1e-6); }
});
test('what breaks the system is said', () => {
    const say = (more) => s.sheet({ ...plain, ...more }).breaks.join('; ');
    check(/the title begins/.test(say({ places: [[300, s.level, 60], [300, 1000, 60], [700, 1000, 60], [700, s.level, 60]] })), 'into the title'); check(/the band on this ground/.test(say({ ground: '#e0a020' })), 'a ground too like it'); check(/shapes/.test(say({ before: () => Array.from({ length: 7 }, () => ({ fill: 'paper', contours: [disc(500, 500, 10)] })) })), 'too many shapes');
    check(/same ground/.test(s.wall([s.sheet(plain), s.sheet(plain)]).breaks.join()), 'two of a colour together'); near(contrast('#ffffff', '#000000'), 21, 0.01);
});
test('for a printer it runs over the edge and has marks to cut by', () => { const q = s.print(s.sheet(plain), { wide: 420, bleed: 3, marks: 6 }); eq(q.width, 438); near(q.height, 420 * 1.414 + 18, 0.01); check(q.svg.includes('stroke="#000000"'), 'marks'); });
done('test_series');
