// lib/family: a household's week read for what goes wrong in it, and drawn as threads that must say the same.
import { clock, clockWord, every, readWeek } from '/lib/family/week.js';
import { between, drawDay, layoutDay } from '/lib/family/threads.js';
import { coloursOf, drawSheet, layoutSheet, mixed, whereNow } from '/lib/family/sheet.js';
import { drawOwn, ownDay } from '/lib/family/own.js';
import { picture, PICTURES } from '/lib/family/things.js';
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';

const people = [{ name: 'Gran', age: 70, helper: true }, { name: 'Ada', age: 40 }, { name: 'Ben', age: 41 }, { name: 'Cat', age: 12 }, { name: 'Dov', age: 6, bed: 19.5 }], read = (events, more = {}) => readWeek({ from: '2027-03-08', people, events, ...more });
const swim = (more = {}) => ({ what: 'Swim', pic: 'swim', day: 'Tue', who: 'Dov', from: '16:00', to: '17:00', ...more }), kinds = (w) => w.faults.map((f) => f.kind).join();

test('a small one is taken and fetched, or it is said who could', () => {
    const w = read([swim()]); eq(kinds(w), 'take,fetch'); eq(w.faults[1].could.join(), 'Ada,Ben'); eq(w.faults[1].says, 'Tuesday at five: nobody fetches Dov from Swim. Ada or Ben could.');
    eq(kinds(w.with(w.faults[0].event, { takes: 'Ada', fetches: 'Ben' })), ''); eq(kinds(read([swim({ who: ['Dov', 'Ada'] })])), '', 'with a parent there nobody has to'); eq(kinds(read([swim({ who: 'Cat' })])), '', 'a big one goes alone');
});
test('who is wanted in two places is said, and by whom it could be done; a helper only where nobody at home can', () => {
    const w = read([swim({ takes: 'Ada', fetches: 'Ada' }), { what: 'Doctor', day: 'Tue', who: 'Ada', from: '16:45', to: '17:30' }]); eq(kinds(w), 'clash'); eq(w.faults[0].who, 'Ada'); eq(w.faults[0].could.join(), 'Ben');
    const x = read([swim({ takes: 'Ada', fetches: 'Ada' }), { what: 'Doctor', day: 'Tue', who: 'Ada', from: '16:45', to: '17:30' }, ...every('Tue', { what: 'Work', who: 'Ben', from: 9, to: 18, usual: true })]); eq(x.faults[0].could.join(), 'Gran');
    eq(kinds(read([{ what: 'A', day: 1, who: 'Ada', from: 10, to: 11, at: 'the hall' }, { what: 'B', day: 1, who: 'Ada', from: 11, to: 12, at: 'the hall' }])), '', 'one after the other in one place'); eq(kinds(read([{ what: 'A', day: 1, who: 'Ada', from: 10, to: 11 }, { what: 'B', day: 1, who: 'Ada', from: 11, to: 12 }])), 'clash', 'no time to get from one place to the other');
});
test('a small one left at home alone is found, asleep or not', () => {
    const both = { what: 'Dinner', day: 'Sat', who: ['Ada', 'Ben'], from: 19, to: 22 }, w = read([both]); eq(kinds(w), 'alone'); check(w.faults[0].could.includes('Gran')); eq(kinds(read([both, { what: 'Gran minds', day: 'Sat', who: 'Gran', from: 18.5, to: 22, home: true }])), '');
});
test('what is far off is to be begun in its week', () => { const s = (on, days, more) => read([], { later: [{ what: 'x', on, days, ...more }] }).begin[0].state; eq(s('2027-04-09', 10), 'later'); eq(s('2027-04-09', 28), 'now'); eq(s('2027-04-09', 60), 'late'); eq(s('2027-04-09', 60, { begun: true }), 'begun'); });
test('hours are said as people say them, and what makes no sense is refused', () => { eq(clockWord(16.75), 'quarter to five'); eq(clockWord(12), 'noon'); eq(clockWord(12.5), 'half past twelve'); eq(clock(9.25), '9:15'); throws(() => read([swim({ who: 'Eve' })]), /nobody here is called 'Eve'/); throws(() => read([swim({ to: '15:00' })]), /ends before/); throws(() => read([swim({ day: 'Foo' })]), /no day/); throws(() => picture('yacht'), /no picture/); });

const busy = () => read([swim({ takes: 'Ada', fetches: 'Ben' }), { what: 'Football', pic: 'ball', day: 'Tue', who: 'Cat', from: 16.5, to: 18 }, { what: 'Boiler', pic: 'tools', day: 'Tue', who: 'Ben', from: 18, to: 19, home: true }, { what: 'Dentist', pic: 'tooth', day: 'Tue', who: 'Ada', from: 16.5, to: 17 }, { what: 'Talk', pic: 'talk', day: 'Tue', who: ['Ada', 'Ben'], from: 19.5, to: 21 }]);
test('a thread is up while its owner is out, beside whoever is there, and back in its own place', () => {
    const d = layoutDay(busy(), 1, { along: 20 }), v = (n, h) => d.lines.find((l) => l.name === n).across[Math.round(d.U(h) / d.L * 420)], home = (n) => d.lines.find((l) => l.name === n).home;
    for (const n of ['Ada', 'Ben', 'Cat', 'Dov']) near(v(n, 12), home(n), 1e-6, `${n} at home at noon`); check(v('Dov', 16.5) > home('Dov') + 2 * d.lane, 'Dov is out'); near(Math.abs(v('Ada', 20) - v('Ben', 20)), d.lane, 1e-6, 'side by side at the talk'); near(v('Ben', 18.5), home('Ben'), 1e-6, 'the boiler is at home'); near(Math.abs(v('Dov', 16.98) - v('Ben', 16.98)), d.lane, d.lane * 0.5, 'Ben is there to fetch');
    const lines = d.lines.filter((l) => l.end > l.start); for (let k = 0; k <= 420; k++) for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) if (lines[i].kind[k] === 'out' && lines[j].kind[k] === 'out') check(Math.abs(lines[i].across[k] - lines[j].across[k]) > d.lane * 0.9, `${lines[i].name} on ${lines[j].name}`);
});
test('no two pods or their words lie on each other, whichever way time runs', () => { for (const turned of [false, true]) { const d = layoutDay(busy(), 1, { along: turned ? 46 : 16, turned }); d.pods.forEach((p, i) => d.pods.slice(i + 1).forEach((q) => check(p.to <= q.from || q.to <= p.from || p.v + p.deep <= q.v || q.v + q.deep <= p.v, `${p.words[0]} and ${q.words[0]}`))); } });
test('threads that climb together keep their distance on the slope', () => { const w = read([{ what: 'Walk', pic: 'dog', day: 'Sun', who: ['Ada', 'Ben', 'Cat', 'Dov'], from: 14, to: 16 }]), d = layoutDay(w, 6, { along: 16 }), [a, b] = ['Ada', 'Ben'].map((n) => d.lines.find((l) => l.name === n).across.map((v, k) => v)); let least = 99; for (let k = 180; k < 230; k++) { let m = 99; for (let j = 150; j < 260; j++) m = Math.min(m, Math.hypot((k - j) * d.L / 420, a[k] - b[j])); least = Math.min(least, m); } check(least > d.lane * 0.75, `${(least / d.lane).toFixed(2)} of a lane`); });
test('half way between two arrangements a thread is half way', () => { const w = read([swim()]), a = layoutDay(w, 1), b = layoutDay(w.with(w.faults[0].event, { takes: 'Ada', fetches: 'Ada' }), 1), m = between(a, b, 0.5), k = 300; eq(between(a, b, 1), b); m.lines.forEach((l, i) => near(l.across[k], (a.lines[i].across[k] + b.lines[i].across[k]) / 2, 1e-6)); check(m.marks.every((q) => q.fade === 0.5), 'what was asked goes'); });
test('the sheet holds an empty week and a full one, and faces at one place do not hide each other', () => {
    const measure = (s, size) => s.length * size * 0.45, empty = layoutSheet(read([]), { measure }), full = layoutSheet(read(Array.from({ length: 7 }, (_, d) => busy().events.map(({ id, last, ...e }) => ({ ...e, day: d }))).flat()), { measure }); eq(empty.scale, 1); eq(full.over, 0); check(full.rows.at(-1).y + full.rows.at(-1).h < full.high - full.margin, 'all of it on the page');
    const c = coloursOf(people), s = drawSheet(full, { now: 30 }) + drawDay(empty.rows[0].day, { colours: c, picture, mixed }) + drawOwn(full.week, 'Dov'); check(!/NaN|undefined/.test(s), 'whole'); const now = whereNow(empty.rows[0].day, 12, 3); eq(now.length, 4); now.forEach((p, i) => now.slice(i + 1).forEach((q) => check(Math.hypot(p.u - q.u, p.v - q.v) > 4, 'apart')));
});
test('a child\'s own day has all of it, in order, and ends in bed', () => { const list = ownDay(busy(), 'Dov', 1); eq(list.map((q) => q.pic).join(), 'swim,bed'); eq(list[0].with.join(), 'Ada'); eq(list[0].home, 'Ben'); const w = read([swim({ takes: 'Ada', fetches: 'Ada' }), { what: 'Doctor', day: 'Tue', who: 'Ada', from: '16:45', to: '17:30' }]), q = ownDay(w, 'Dov', 1)[0]; eq(q.home, null, 'nobody is promised who cannot come'); check(q.asks && !q.asksIn); check(Object.keys(PICTURES).length >= 36); });
done('family');
