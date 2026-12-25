// lib/orchestra: instruments in tune and in reach, players who begin together, breathe, answer and lean,
// brass that let go, a tune that is heard, and a hall that rings on.
import { check, eq, near, throws, test, done } from '/lib/kit/test.js';
import { parse, print } from '/lib/score/score.js';
import { perform } from '/lib/score/perform.js';
import { line, INSTRUMENTS, RATE } from '/lib/orchestra/player.js';
import { STRUCK } from '/lib/orchestra/struck.js';
import { rehearse } from '/lib/orchestra/ensemble.js';
import { play, SEATS } from '/lib/orchestra/orchestra.js';
import { hall } from '/lib/orchestra/hall.js';

const SMALL = `tempo: "Andante" 1/4 = 80
key: 0
time: 4/4
players: ob cl tb vn1 vc

ob: e5/4("solo"\\mp a5/2 g5/8 f5 | e5/2 d5/4 c5), | r/1 | r/1 |
cl: r/1 | r/1 | c5/4("solo"\\mp f5/2 e5/8 d5 | c5/2 b4/4 a4) |
tb: r/1 | r/1 | [f3 a3 c4]/1\\mp | [g3 b3 d4]/1 |
vn1: c5/1\\mp | c5/1 | a4/1 | g4/1 |
vc: c3/1\\mp | a2/1 | f2/1 | g2/1 |`;
const at = (x, hz, a, b) => { let p = 0, q = 0, i0 = a * RATE | 0, n = (b - a) * RATE | 0; for (let i = 0; i < n; i++) { const w = 2 * Math.PI * hz * i / RATE, h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); p += x[i0 + i] * h * Math.cos(w); q += x[i0 + i] * h * Math.sin(w); } return Math.hypot(p, q); };
const level = (x, a, b) => { let t = 0; for (let i = a * RATE | 0; i < b * RATE; i++) t += x[i] ** 2; return Math.sqrt(t / ((b - a) * RATE)); };

test('every instrument is in tune, and says what it cannot play', () => {
    for (const name in INSTRUMENTS) { const I = INSTRUMENTS[name], key = Math.round((I.low + I.high) / 2), hz = 440 * 2 ** ((key - 69) / 12), x = line(name, [{ at: 0.05, end: 1.4, key, loud: 0.6, vib: 0 }], { seconds: 2, seed: 2 }), all = (f) => [1, 2, 3, 4].reduce((s, h) => s + at(x, f * h, 0.4, 1.3), 0); check(all(hz) > all(hz * 1.03) * 2 && all(hz) > all(hz / 1.03) * 2, name); check(level(x, 1.85, 2) < level(x, 0.5, 1) / 50, `${name} stops`); }
    throws(() => line('flute', [{ at: 0, end: 1, key: 40, loud: 0.5 }]), /out of its reach/); throws(() => line('kazoo', []), /there are flute/);
    for (const name in STRUCK) { const x = STRUCK[name]({ key: name.startsWith('bass') || name === 'timpani' ? 45 : 62, loud: 0.6, long: 1, seed: 1 }); check(x.length > 4800 && x.every((v) => Number.isFinite(v)) && level(x, 0, 0.1) > 1e-4, name); }
});
test('a score for players', () => {
    const s = parse(SMALL); eq(s.parts.join(' '), 'ob cl tb vn1 vc'); eq(print(parse(print(s))), print(s)); check(s.bars[1].voices.ob.at(-1).marks.includes('breath'), 'a comma is a breath'); throws(() => perform(s), /./); throws(() => rehearse(s, { ob: SEATS.ob }), /seat for 'cl'/); throws(() => play(s, { only: ['tuba'] }), /no part 'tuba'/);
});
test('together, and each because of the others', () => {
    const r = rehearse(parse(SMALL), SEATS, { seed: 3 }), of = (p) => r.players.filter((q) => q.part === p), cl = r.phrases.find((p) => p.part === 'cl'); eq(cl.answers, 'ob', 'the clarinet answers'); check(r.phrases.some((p) => p.part === 'ob' && p.leads), 'and the oboe led');
    const first = of('vn1').map((p) => p.notes[0].at), spread = Math.max(...first) - Math.min(...first); check(spread > 0.002 && spread < 0.09, `a section is together, not one: ${spread}`);
    check(of('ob')[1].notes.length === 0, 'one line is one player\'s'); eq(of('tb').map((p) => p.notes[0].key).join(), '60,57,53', 'a chord is shared out'); check(r.breaths.some((b) => b.part === 'ob'), 'they breathe');
    const t = of('tb')[0].notes; check(t[1].at - t[0].end > 0.15 && t[0].fade >= INSTRUMENTS.trombone.bell, 'brass let go before the next'); for (const p of r.players) for (let i = 1; i < p.notes.length; i++) check(p.notes[i].at >= p.notes[i - 1].at, 'in order');
    eq(JSON.stringify(rehearse(parse(SMALL), SEATS, { seed: 3 }).players), JSON.stringify(r.players), 'the same evening again'); check(JSON.stringify(rehearse(parse(SMALL), SEATS, { seed: 4 }).players) !== JSON.stringify(r.players), 'and another');
});
test('somewhere at a time, for a picture', () => {
    const s = parse(SMALL), n = s.bars.length, free = rehearse(s, SEATS, { seed: 3 }), bar = 960 * 4 * s.bars[0].time[0] / s.bars[0].time[1], r = rehearse(s, SEATS, { seed: 3, to: [[1, 0.5], [2, 3.25], [2.5, 5]] });
    check(Math.abs(r.time(0) - 0.5) < 1e-6 && Math.abs(r.time(bar) - 3.25) < 1e-6 && Math.abs(r.time(1.5 * bar) - 5) < 1e-6, 'they are there when they are to be'); const pace = (t) => r.time(t + 20) - r.time(t); check(Math.abs(pace(bar - 20) / pace(bar) - 1) < 0.08, `and no step in the pace: ${pace(bar - 20)}, ${pace(bar)}`);
    let was = -Infinity; for (let t = 0; t < bar * n; t += 60) { const v = r.time(t); check(v > was, 'time goes forward'); was = v; } eq(r.players.reduce((a, p) => a + p.notes.length, 0), free.players.reduce((a, p) => a + p.notes.length, 0), 'the same notes');
    throws(() => rehearse(s, SEATS, { to: [[1, 3], [2, 2]] }), /marks go forward/); throws(() => rehearse(s, SEATS, { to: [[n + 5, 3]] }), /no bar/);
});
test('the tune is heard, in a hall', () => {
    const { ears, report } = play(parse(SMALL), { seed: 1 }); check(ears.every((x) => x.every(Number.isFinite)), 'numbers'); check(report.balance.after[0] >= report.balance.before[0], 'those under it give way'); check(level(ears[0], 1, 4) > 1e-3, 'there is sound');
    const x = new Float32Array(RATE); x[100] = 1; const h = hall({}); h.play(x, { x: -6, z: 5 }); const [L, R] = h.sound(); check(level(L, 0, 0.1) > level(R, 0, 0.1), 'from the left'); check(level(L, 0.5, 0.7) > level(L, 1.5, 1.7) * 3 && level(L, 1.5, 1.7) > 0, 'and dies away');
});
done('orchestra');
