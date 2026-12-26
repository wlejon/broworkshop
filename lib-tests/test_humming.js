// A tune hummed by somebody who is doing something else (lib/sing/humming.js).
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { hummed, planHum } from '/lib/sing/humming.js';
import { croon, person } from '/lib/sing/folk.js';
import { hz, RATE, sing } from '/lib/sing/voice.js';

const him = person(23, 'man'), A = [['G3', 1], ['A3', 1], ['B3', 2]], B = [['C4', 1], ['D4', 1], ['E4', 2], ['D4', 2]], tune = { phrases: [A, B] }, what = (h) => h.happened.map((e) => e.what), at = (h, w) => h.happened.find((e) => e.what === w)?.at;
const rms = (x, a, b) => { let s = 0; const i = Math.round(a * RATE), j = Math.round(b * RATE); for (let k = i; k < j; k++) s += x[k] ** 2; return Math.sqrt(s / (j - i)); };

test('left alone it is the tune, in its order and at its pace, with breaths between', () => {
    const h = planHum(him, { tune, seconds: 14, bpm: 120 }); eq(h.notes.slice(0, 7).map((q) => Math.round(q.hz)).join(), [...A, ...B].map(([n]) => Math.round(hz(n))).join()); near(h.notes[2].to - h.notes[2].from, 1, 0.03, 'two beats'); check(h.breaths.length >= 1 && !h.strokes.length && !h.happened.length, 'and nothing happens');
    check(h.breaths.every((b) => h.notes.every((q) => q.to <= b.at + 0.02 || q.from >= b.at + b.for - 0.02)), 'nobody hums while breathing in');
});

test('the beat goes to the hands, and the hands to the beat', () => {
    const work = { every: 0.62, hard: 0.5 }, h = planHum(him, { tune, seconds: 20, bpm: 120, doing: [{ at: 0, for: 20, work }] }), gaps = h.strokes.slice(1).map((s, i) => s.at - h.strokes[i].at);
    near(gaps.reduce((a, b) => a + b) / gaps.length, 0.62, 0.02, 'a stroke as often as was said'); const late = h.notes.filter((q) => q.from > 5 && q.to < 19.9); check(late.every((q) => Math.abs((q.to - q.from) / q.beats - 0.62) < 0.03), 'and a beat to a stroke');
    check(late.every((q) => h.strokes.some((s) => Math.abs(s.at - q.from) < 0.06)), 'at the same time');
});

test('what needs looking at holds the note; what needs all of them takes the tune away', () => {
    const free = planHum(him, { tune, seconds: 12, bpm: 100 }), slow = planHum(him, { tune, seconds: 12, bpm: 100, doing: [{ at: 2.2, for: 1, takes: 0.6 }] }), i = free.notes.findIndex((q) => q.to > 2.25); check(slow.notes[i].to - slow.notes[i].from > 0.6 + free.notes[i].to - free.notes[i].from, 'it waits');
    const h = planHum(him, { tune, seconds: 14, bpm: 100, doing: [{ at: 5, for: 3, takes: 1 }] }), cut = h.notes.find((q) => q.cut === 'broken'); near(cut.to, 5.12, 0.06, 'dropped, a moment after'); check(!h.notes.some((q) => q.from > cut.to && q.from < 8), 'silent until it is seen to'); const next = h.notes.find((q) => q.from > 8); eq(next.n, 0, 'and the phrase from its beginning'); eq(next.line, cut.line);
    const short = planHum(him, { tune, seconds: 14, bpm: 100, doing: [{ at: 5, for: 0.4, takes: 1 }] }); check(what(short).includes('goes on'), 'or on from there, if it was nothing');
});

test('what is heavy is lifted with the breath held, and let out after', () => {
    const h = planHum(him, { tune, seconds: 12, bpm: 100, doing: [{ at: 4, for: 1.5, strain: 0.9 }] }); check(!h.notes.some((q) => q.to > 4.3 && q.from < 5.4), 'no hum in it'); near(h.breaths.find((b) => !b.inward).at, 5.5, 0.05, 'out');
});

test('the bar that is gone: hands stop, something is tried, it is left, and it comes by itself', () => {
    const lost = { phrase: 1, note: 2, tries: [{ notes: [['D4', 1]], says: 'no', then: 'again' }, { notes: [['C4', 1]], then: 'leave' }] }, h = planHum(him, { tune: { phrases: [A, B], lost }, seconds: 50, bpm: 110, remembers: 34, doing: [{ at: 0, for: 30, work: { every: 0.5, hard: 0.4 } }] });
    eq(what(h).join(), 'lost,no,again,lost,left,remembered'); const a = at(h, 'lost'), b = at(h, 'again'); check(!h.strokes.some((s) => s.at > a + 0.05 && s.at < b - 0.02), 'they think, and the hands are still'); check(!h.notes.some((q) => q.kind === 'phrase' && q.line === 1 && q.n >= 2 && q.from < 34), 'it was never got right');
    eq(h.notes.filter((q) => q.from >= 34).map((q) => q.n).join(), '0,1,2,3', 'and then all of it, once'); check(h.strokes.some((s) => s.at > at(h, 'left') && s.at < 30), 'the work goes on without a tune');
});

test('sleepy: slower, fewer notes to a breath, lower and softer', () => {
    const how = { tune, seconds: 24, bpm: 100 }, awake = hummed(him, how), late = hummed(him, { ...how, sleepy: () => 0.8 }), each = (h) => h.notes.length / Math.max(1, h.breaths.filter((b) => b.inward).length); check(late.notes.length < 0.75 * awake.notes.length && each(late) < 0.6 * each(awake), `${each(late)} and ${each(awake)} notes to a breath`);
    check(late.breaths.some((b) => !b.inward), 'the breath out is heard too');
});

test('heard: notes let go of one by one, a breath far under them, and the same each time', () => {
    const how = { tune, seconds: 10, bpm: 90 }, h = hummed(him, how), again = hummed(him, how); check(h.sound.length === 10 * RATE && h.sound.every((v, i) => Number.isFinite(v) && v === again.sound[i]), 'the same'); check(hummed(him, { ...how, seed: 2 }).sound.some((v, i) => Math.abs(v - h.sound[i]) > 1e-3), 'and another time another');
    const all = h.notes.map((q) => rms(h.sound, q.from + 0.05, q.to - 0.12)), mid = [...all].sort((a, b) => a - b)[all.length >> 1]; let apart = 0; for (let i = 1; i < h.notes.length; i++) { const t = h.notes[i].from; let least = 1; for (let k = -0.16; k < 0; k += 0.01) least = Math.min(least, rms(h.sound, t + k, t + k + 0.015)); if (least < mid * 0.12) apart++; } check(apart >= 0.5 * (h.notes.length - 1), `${apart} of ${h.notes.length - 1} notes begin anew`);
    const b = h.breaths[0]; check(rms(h.sound, b.at, b.at + b.for) < mid * 0.1, 'breath is no louder than it is');
});

test('a nose lets the upper tones by: what is hummed is not only its first partial', () => {
    const x = sing(croon(him, [['A3', 4]], { bpm: 60 }), him.singer), part = (f) => { let re = 0, im = 0; for (let i = 0; i < 9600; i++) { const g = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / 9600), s = x[RATE * 1.5 + i] * g; re += s * Math.cos(2 * Math.PI * f * i / RATE); im += s * Math.sin(2 * Math.PI * f * i / RATE); } return re * re + im * im; }, band = (a, b) => { let s = 0; for (let f = a; f < b; f += 4) s += part(f); return s; };
    const under = 10 * Math.log10(band(200, 240) / band(1000, 2400)); check(under > 16 && under < 44, `${under} dB, as people have`);
});

test('what cannot be is said', () => { throws(() => planHum(him, { tune: { phrases: [[[null, 1]]] }, seconds: 3 }), /has a note/); throws(() => planHum(him, { tune }), /how many seconds/); throws(() => planHum(him, { tune, seconds: 3, order: [4] }), /not there/); });
done('test_humming');
