// lib/score: text and back, bars that stay full whatever is done to them, a page with nothing
// through anything, a performance that keeps the page's notes, and a piano in tune.
import { check, eq, near, throws, test, done } from '/lib/kit/test.js';
import { parse, print, barTicks, midi, VOICES } from '/lib/score/score.js';
import { at, blank, change, hairpin, put, remove, setKey, setLength, slur, step, toggleNote, toneAt, tuplet } from '/lib/score/edit.js';
import { engrave } from '/lib/score/engrave.js';
import { perform, order } from '/lib/score/perform.js';
import { piano, pianist, RATE } from '/lib/score/piano.js';

const SMALL = `title: Small
tempo: "Allegretto" 1/4 = 100
key: 2
time: 3/4

rh: d5/4(\\p e5/8 f#5 g5/4) | {3:2 a5/8 g5 f#5} e5/4' [c#5 e5]~ | [c#5 e5]/2. |
rh2: s/2. | s/2. | r/8 a4 a4 a4 a4 a4 |
lh: d3/4\\ped [a3 d4] [a3 d4]\\* | a2 [g3 c#4] [g3 c#4] | [d2 d3]/2.@ |`;
const full = (s) => { s.bars.forEach((b, i) => { for (const v of VOICES) if (b.voices[v]) { let t = 0; for (const e of b.voices[v]) { near(e.t, t, 0.5, `bar ${i + 1} ${v}: one after another`); t += e.ticks; } near(t, barTicks(b), 0.5, `bar ${i + 1} ${v} is full`); } }); return s; };
const line = (s, v = 'rh') => print(s, { perLine: 99 }).split('\n').find((l) => l.startsWith(v + ':')) ?? '';

test('text and back', () => {
    const s = full(parse(SMALL)), once = print(s); eq(print(parse(once)), once, 'printed, read and printed again');
    eq(s.bars[0].voices.rh.length, 4); eq(midi(s.bars[0].voices.rh[2].notes[0]), 78, 'an f sharp');
    throws(() => parse('rh: d5/4 e5'), /2 quarters long and wants 4/); throws(() => parse('rh: h5'), /is no note/); throws(() => parse('rh: d5/1\\zz'), /nothing here/);
});
test('notes put anywhere leave every bar full', () => {
    const s = blank({ time: [3, 4], bars: 3 }), c = { p: 35, alter: 0 }; let p = put(s, { b: 0, v: 'rh', t: 480 }, { base: 2, notes: [c] }); full(s);
    eq([p.b, p.t].join(), '0,2400', 'just after it'); p = put(s, p, { base: 4, dots: 1, notes: [c] }); full(s); eq([p.b, p.t].join(), '1,960', 'over the line'); check(s.bars[0].voices.rh.at(-1).notes[0].tie, 'tied over it');
    remove(s, { b: 1, v: 'rh', t: 0 }); full(s); check(!s.bars[0].voices.rh.at(-1).notes[0].tie, 'a tie to nothing goes');
    let r = 7; const rnd = (n) => (r = (r * 48271) % 2147483647) % n;
    for (let i = 0; i < 400; i++) {
        const place = { b: rnd(s.bars.length), v: VOICES[rnd(4)], t: rnd(6) * 480 }, e = at(s, place); if (e) place.t = e.e.t; const what = rnd(6), n = { p: 28 + rnd(14), alter: 0 };
        if (what < 2) put(s, place, { base: 2 ** rnd(5), dots: rnd(2), notes: rnd(4) ? [n] : [] }); else if (what === 2) remove(s, place); else if (what === 3) setLength(s, place, 2 ** (1 + rnd(4)), rnd(2)); else if (what === 4) tuplet(s, place, 8); else toggleNote(s, place, n);
        full(s); if (s.bars.length > 12) s.bars.length = 12;
    }
    s.bars.at(-1).end = '|]'; const text = print(s); eq(print(parse(text)), text, 'and it can be written down');
});
test('changes', () => {
    const s = parse(SMALL), a = { b: 0, v: 'rh', t: 0 }; toggleNote(s, a, { p: 38, alter: 1 }); eq(line(s).slice(4, 11), '[d5 f#5'); toggleNote(s, a, { p: 38, alter: 1 }); eq(line(s).slice(4, 6), 'd5');
    slur(s, { b: 0, v: 'rh', t: 0 }, { b: 0, v: 'rh', t: 1920 }); check(!s.bars[0].voices.rh[0].slur, 'the same slur again is none'); hairpin(s, a, { b: 0, v: 'rh', t: 1920 }, '<'); check(s.bars[0].voices.rh[3].hairEnd, 'to its end');
    eq(toneAt(s, a, 38).alter, 1, 'an f in two sharps'); change(s, { b: 0, v: 'rh', t: 1440 }, (e) => { e.notes[0].alter = 0; }); eq(toneAt(s, { b: 0, v: 'rh', t: 1920 }, 38).alter, 0, 'one made natural stays so in its bar');
    eq(JSON.stringify(step(s, { b: 0, v: 'rh', t: 1920 }, 1)), '{"b":1,"v":"rh","t":0}'); eq(step(s, a, -1), null); setKey(s, 0, 0, true); eq(s.bars[2].voices.rh[0].notes[0].alter, 0, 'the notes follow a key');
});
test('a page: in order, inside its margins, nothing through anything', () => {
    const page = engrave(parse(SMALL)), P = page.pages[0]; eq(page.pages.length, 1);
    for (const o of P.events) { check(o.X > 9 && o.X < P.width - 8, 'inside'); check(o.Y > 0 && o.Y < P.height, 'on it'); }
    for (const v of VOICES) { const os = P.events.filter((o) => o.v === v); for (let i = 1; i < os.length; i++) if (os[i].system === os[i - 1].system) check(os[i].X > os[i - 1].X + 0.9, `${v}: one after another`); }
    const slow = engrave(blank({ bars: 90 })); check(slow.pages.length > 1, 'more bars, more pages'); eq(slow.pages.flatMap((q) => q.systems.flatMap((y) => y.bars)).length, 90);
});
test('a performance has the page in it', () => {
    const s = parse(SMALL), p = perform(s), plain = perform(s, { plain: true }); eq(p.notes.length, 27, 'every head but the tied'); near(plain.seconds, 9 * 0.6 + 0.25, 0.01, 'strict time'); check(p.seconds > plain.seconds, 'the pause is held');
    const chord = p.notes.filter((n) => n.b === 1 && n.v === 'rh' && n.key === 76).at(-1); check(chord.long > 2, 'tied notes sound on'); check(p.pedal[0].down && p.pedal.some((q) => !q.down), 'down and up');
    s.bars[0].repeat = true; s.bars[1].end = ':|'; eq(order(s).join(), '0,1,0,1,2');
});
test('the piano is in tune, louder is brighter, and a let-go key stops', () => {
    const one = (key, loud) => piano({ notes: [{ at: 0, long: 0.8, key, loud }] }, { hall: 0, tail: 1 })[0], level = (x, a, b) => { let t = 0; for (let i = Math.round(a * RATE); i < b * RATE; i++) t += x[i] ** 2; return Math.sqrt(t / (b - a) / RATE); };
    const heard = (x, hz) => { let a = 0, b = 0; for (let i = 4800; i < 28800; i++) { const w = 2 * Math.PI * hz * i / RATE, h = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i - 4800) / 24000); a += x[i] * h * Math.cos(w); b += x[i] * h * Math.sin(w); } return Math.hypot(a, b); };
    const a4 = one(69, 0.5); check(heard(a4, 440) > heard(a4, 444) * 2 && heard(a4, 440) > heard(a4, 436) * 2, 'a4 is 440');
    const soft = one(60, 0.2), hard = one(60, 0.85), top = (x) => { let d = 0, s = 0; for (let i = 500; i < 9600; i++) { d += (x[i] - x[i - 1]) ** 2; s += x[i] ** 2; } return d / s; }; check(level(hard, 0.05, 0.2) > level(soft, 0.05, 0.2) * 4, 'louder'); check(top(hard) > top(soft) * 1.3, 'brighter'); check(level(hard, 1.3, 1.5) < level(hard, 0.5, 0.7) / 100, 'damped');
    const p = { notes: [{ at: 0, long: 0.3, key: 50, loud: 0.5 }, { at: 0.4, long: 0.3, key: 57, loud: 0.5 }], pedal: [{ at: 0.1, down: true }] }, [L] = piano(p), s = pianist(p); let i = 0, off = 0; for (let q; (q = s.next(0.37));) for (const x of q[0]) off = Math.max(off, Math.abs(x - L[i++])); eq(off, 0, 'a piece at a time is the same');
});
done('score');
