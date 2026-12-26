// lib/timetable: which train, whether to run, and a sheet that says the same as the clock. And alike() in lib/glance.js, the figures of lib/type.
import { alike, apartFrom } from '/lib/glance.js';
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { createPocket } from '/lib/timetable/pocket.js';
import { clock, createAdvice, createService } from '/lib/timetable/service.js';
import { createSheet, outline, swell, trace } from '/lib/timetable/sheet.js';
import { build } from '/lib/type/even.js';
import { figure } from '/lib/type/figures.js';
import { createLettering } from '/lib/type/lettering.js';

const ways = [{ key: 'in', name: 'town', platform: 1, run: 0.5 }, { key: 'out', name: 'the hills', platform: 2, run: 1.5 }], said = { station: 'nowhere', ways, days: [{ key: 'week', name: 'weekdays', on: [1, 2, 3, 4, 5, 6], in: '6:10 7:10 7:16 8:40 22:30', out: '6:40 9:40 24:08', through: { in: '7:50' } }, { key: 'sunday', name: 'sunday', on: [0], in: '9:30 18:30', out: '10:30 17:30' }], holidays: { '2026-06-03': 'sunday' } }, s = createService(said), at = (d, h, m, sec = 0) => s.when(new Date(2026, 5, d, h, m, sec));   // June 2026: the 1st is a Monday

test('the next one, the last, and the first after it', () => {
    eq(clock(s.next('in', at(1, 7, 11)).at), '7:16'); const l = s.next('in', at(1, 9, 0)); check(l.last && l.at === 1350, 'the last', l); const t = s.next('in', at(1, 22, 31)); check(t.tomorrow && t.first && Math.abs(t.wait - (7 * 60 + 39)) < 1e-6, 'in the morning', t); eq(clock(s.next('in', at(6, 23, 0)).at), '9:30', 'after Saturday comes Sunday');
});
test('after midnight it is still the evening before; a holiday is a Sunday', () => { const n = at(2, 0, 5); eq(n.day, 'week'); near(n.minute, 1445, 1e-6); eq(clock(s.next('out', n).at), '0:08'); check(s.next('out', n).last, 'and the last'); eq(at(1, 0, 5).day, 'sunday', 'Monday 0:05 is Sunday night'); eq(at(3, 12, 0).day, 'sunday'); eq(clock(s.next('in', at(2, 23, 0)).at), '9:30', 'the holiday tomorrow'); });
test('what does not stop is not a train, but is told of', () => { const n = s.next('in', at(1, 7, 45)); eq(clock(n.at), '8:40'); near(n.through.wait, 5, 1e-6); eq(s.waits('week', 'in')[3].through.length, 1); });
test('what nobody could read is named', () => { const bad = createService({ ...said, days: [{ ...said.days[0], in: '6:10 6:12 7:59', through: { in: '6:11 9:00' } }, { ...said.days[1], on: [] }] }).faults; for (const w of [/2 minutes apart/, /no room before the hour/, /too near to tell/, /after the last one/, /weekday 0 has 0/]) check(bad.some((f) => w.test(f)), `${w}`, bad); eq(s.faults.length, 0); throws(() => createService({ ...said, days: [{ ...said.days[0], in: '6.10' }] }), /not a time/); });

const a = () => createAdvice(s, 'in');
test('walk, run, let it go; and nobody runs with another right behind', () => {
    eq(a().look(at(1, 8, 20), { walk: 5 }).word, 'no hurry'); eq(a().look(at(1, 8, 34), { walk: 5 }).word, 'walk'); eq(a().look(at(1, 8, 36), { walk: 5 }).word, 'run'); const g = a().look(at(1, 8, 39), { walk: 5 }); eq(g.word, 'let it go'); check(g.missed.at === 520 && g.train.at === 1350, 'the one after', g);
    eq(a().look(at(1, 7, 6), { walk: 5 }).word, 'walk', '7:16 comes six minutes later'); eq(a().look(at(1, 7, 48), { walk: 0.5 }).word, 'let it pass'); eq(a().look(at(1, 7, 48), { walk: 0.5 }).tag, 'yours'); const f = a().look(at(1, 22, 25), { walk: 20 }); eq(f.word, 'too late'); check(/22:30 is too far/.test(f.line), 'the one that still goes is named', f.line); eq(a().look(at(1, 8, 39), { walk: 0 }).word, 'here it comes'); eq(a().look(at(1, 22, 40), { walk: 5 }).word, 'no more');
});
test('it never says run for one that cannot be caught, and does not go back and forth', () => {
    const q = a(), words = []; for (let i = 0; i < 400; i++) { const m = 510 + i * 0.03, walk = Math.max(0, 6 - i * 0.012 + 0.5 * Math.sin(i * 1.7)), r = q.look({ day: 'week', minute: m, date: new Date(2026, 5, 1, 12) }, { walk }); if (r.word === 'run') check(r.left >= walk * 0.45, 'can be caught', [m, walk, r.left]); if (r.word !== words.at(-1)) words.push(r.word); } check(words.length <= 5, `few words: ${words.join(', ')}`);
    const p = a(); p.look(at(1, 8, 38, 30), { walk: 5 }); eq(p.look(at(1, 8, 38, 40), { walk: 2 }).word, 'let it go', 'who let it go is not sent after it');
});

const sheet = createSheet(s);
test('the sheet: every train has its figure at its minute, and nothing runs over', () => {
    eq(sheet.breaks.length, 0, sheet.breaks.join()); for (const d of s.days) for (const w of ways) for (const m of d.trains[w.key]) { const p = sheet.place({ day: d.key, minute: m }); check(p, 'a row', [d.key, m]); const found = sheet.list.some((q) => q.fill === sheet.colour[w.key] && q.contours.some((c) => { const x = Math.min(...c.map((v) => v[0])), y = c.map((v) => v[1]); return x >= p.x && x < p.x + 4 && Math.max(...y) <= p.y + p.h && Math.min(...y) >= p.y; })); check(found, 'a figure where it leaves', clock(m)); }
    for (const q of sheet.list) for (const c of q.contours) for (const [x, y] of c) check(x >= -1 && x <= sheet.width + 1 && y >= 0 && y <= sheet.height + 30, 'on the sheet', [x, y]); eq(sheet.place({ day: 'sunday', minute: 400 }), null); eq(sheet.hand({ day: 'sunday', minute: 400 }).length, 0);
});
test('a wait swells toward its train, and the hand touches a figure when it is too late', () => { for (let m = 40; m > 0; m--) check(swell(m - 1) >= swell(m), 'swells'); check(swell(40) < 0.2 && swell(0) === 1, 'from a thread'); const reach = (m) => { const h = sheet.hand({ day: 'week', minute: m }).at(-1).contours[0]; return Math.max(...h.map((v) => v[0])); }, x = sheet.place({ day: 'week', minute: 580 }).x; check(reach(578) < x && reach(579) > x, 'a minute and a half over the bridge', [reach(578), x, reach(579)]); });
test('on the telephone each half is its own, and one can be alone', () => { const p = createPocket(s), c = document.createElement('canvas'); c.width = 390; c.height = 844; const g = c.getContext('2d'), r = p.draw(g, { width: 390, height: 844, now: at(1, 8, 36), walk: { in: 5, out: 5 } }); eq(r.in.word, 'run'); eq([...g.getImageData(380, 200, 1, 1).data].slice(0, 3).join(), '194,47,29', 'filled where one runs'); eq(p.at(100, 200), 'in'); eq(p.at(100, 700), 'out'); p.draw(g, { width: 390, height: 844, now: at(1, 8, 36), only: 'out' }); eq(p.at(100, 200), 'out'); });

const pic = (t, blur = 0) => { const c = document.createElement('canvas'); c.width = 80; c.height = 60; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 80, 60); trace(g, [{ fill: '#000', contours: outline(t, { size: 70, x: 40, y: 54, align: 'middle' }, 130) }]); return { name: t, canvas: c }; };
test('what is taken for what: 5 and 8 before 1 and 8, and sooner from far off', () => { const f = ['1', '5', '8'].map((t) => pic(t)), r = alike(f, { wide: 0.02, from: 1 }); eq(r.worst[0].a + r.worst[0].b, '58'); check(alike(f, { wide: 0.02, from: 60 }).worst[0].apart < r.worst[0].apart, 'far'); const d = apartFrom(f, { wide: 0.02, limit: 0.1 }); check(d.from > 5 && d.from < 100, 'so far', d.from); eq(d.pair.a + d.pair.b, '58'); });
test('figures are in one piece, between their lines, and never touch one another', () => {
    for (const w of [60, 110, 150, 180]) { for (const d of '0123456789') for (const c of figure(d, w)) for (const [x, y] of c) check(x > -2 && x < 640 && y >= -9.6 && y <= 709.6, `${d} at ${w} between the lines`, [x, y]); const f = createLettering(build({ weight: w })); for (const p of ['44', '73', '64', '77', '71']) { const [l, r] = f.set(p, { size: 1000 }).letters, span = (g, y, k) => { let v = k > 0 ? -1e9 : 1e9; for (const c of g.contours) c.forEach(([x, q], i) => { const [u, t] = c[(i + 1) % c.length]; if ((q > y) !== (t > y)) { const z = x + (y - q) / (t - q) * (u - x); v = k > 0 ? Math.max(v, z) : Math.min(v, z); } }); return v; }; for (let y = -690; y < 0; y += 20) check(span(r, y, -1) - span(l, y, 1) > 20, `${p} at ${w}`, y); } }
});
done('test_timetable');
