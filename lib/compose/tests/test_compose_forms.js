// lib/compose: ideas worked out and found again, a voice among voices, sonatas, variations, fugues. No sound is made.
import { check, done, eq, test, throws } from '/lib/kit/test.js';
import {
    Sheet, answer, chords, develop, divide, entered, fugue, head, invertible, joined, laid, line, liquidate, occurrences, parallels, rekey, review, sequence, sonata, strettos, tail, variations, weave,
} from '../index.js';

const S = bro.score;
const show = (l) => l.notes.map((n) => `${n.notes.map((p) => S.pitchName(p)).join('+')}:${n.length}`).join(' ');
const SUBJECT = line('r:8 D4 F4 A4 G#4:4 A4 | Bb4:8 A4 F4 D4 E4:4 r', { time: '4/4' });

test('an idea taken apart', () => {
    const l = line('(C4:4 D4 E4) G4');
    eq(show(head(l, 2)), 'C4:1/4 D4:1/4');
    eq([head(l, 2).notes[0].open, head(l, 3).notes[0].open], [0, 1]);
    eq(show(tail(l, 2)), 'E4:1/4 G4:1/4');
    eq(show(sequence(head(l, 2), 'C', -1, 3)), 'C4:1/4 D4:1/4 B3:1/4 C4:1/4 A3:1/4 B3:1/4');
    eq(show(develop(l, 'C', 'inv head:2.seq:1x2 aug.head:1')), 'C4:1/4 B3:1/4 A3:1/4 F3:1/4 C4:1/4 D4:1/4 D4:1/4 E4:1/4 C4:1/2');
    const gone = liquidate(l, 'C', 3);
    eq(String(gone.span), '3');
    eq(show(gone.cut(2, 3)), 'C4:1');
    throws(() => develop(l, 'C', 'twist'), /none of/);
});

test('a tune in running notes', () => {
    const l = divide(line('C4:2 G4:4 E4 | F4:1', { time: '4/4' }), 'C');
    eq(l.notes.length, 9);
    eq([0, '1/2', '3/4', 1].map((t) => S.pitchName(l.at(S.fraction(t)).notes[0])), ['C4', 'G4', 'E4', 'F4']);
    eq(String(l.span), '2');
});

test('from minor to major and back', () => {
    eq(show(rekey(line('D4:4 F4 C#5 D5'), 'D minor', 'F')), 'F4:1/4 A4:1/4 E5:1/4 F5:1/4');
    eq(show(rekey(line('C4:4 E4 B4 C5'), 'C', 'A minor')), 'A3:1/4 C4:1/4 G#4:1/4 A4:1/4');
    eq(show(rekey(line('D4:4 G#4'), 'D minor', 'G minor')), 'G4:1/4 C#5:1/4');
});

test('found again: moved, upside down, slower', () => {
    const idea = line('C4:4 E4:8 D4 G4:2'), s = new Sheet({ parts: ['Violin', 'Cello'] });
    s.put(0, idea.then(idea.along('C', 2))).put(1, idea.mirror('C').up('-P8'), { bar: 3 }).put(1, idea.stretch(2), { bar: 4 });
    const found = occurrences(s.score(), idea, { loose: 0 });
    eq(found.map((x) => [x.part, x.bar, x.steps, x.inverted, x.factor]), [[0, 0, 0, false, 1], [0, 1, 2, false, 1], [1, 2, -7, true, 1], [1, 3, 0, false, 2]]);
});

test('one voice more', () => {
    const harmony = chords('i V6 | i iv | V7 VI | iio6 V | i', { key: 'D minor' }), top = line('F5:2 E5 | D5 G5 | E5 D5 | E5:4 G5 E5:2 | D5:1', { time: '4/4' });
    for (let seed = 1; seed <= 4; seed++) {
        const lines = [top, null, null];
        lines[2] = weave(lines, harmony, { voice: 2, from: 0, to: 5, rhythm: '2', low: 'D2', high: 'D4', seed });
        lines[1] = weave(lines, harmony, { voice: 1, from: 0, to: 4, rhythm: '4 8 8 4 4', low: 'D3', high: 'D5', seed });
        eq(String(lines[1].span), '4');
        eq(lines[1].notes.length, 20);
        eq(parallels(lines).map((x) => `${x.time} ${x.voices}`), [], `seed ${seed}`);
    }
    throws(() => weave([top, null], chords('C'), { voice: 1, from: 0, to: 1, low: 'C3', high: 'C4' }), /key/);
});

test('plans of sonatas and variations', () => {
    const p = sonata({ key: 'C minor', intro: 8 });
    eq(p.sections[0].name, 'intro');
    eq([p.at('second').key, p.at('second again').key], ['Eb major', 'C minor']);
    eq(p.sections.reduce((a, s) => a + s.bars, 0), p.bars);
    eq(p.energy.length, p.bars);
    eq(sonata({ key: 'D' }).at('second').key, 'A major');
    eq(sonata({ key: 'D minor', brighten: true }).at('second again').key, 'D major');
    const v = variations({ key: 'G', bars: 16, count: 5, return: true });
    eq([v.bars, v.sections.length], [112, 7]);
    eq(v.sections.filter((x) => x.key === 'G minor').length, 1);
    eq(new Set(v.sections.slice(1, 6).map((x) => x.role)).size, 5);
});

test('fugue: answers, stretto, invertible counterpoint', () => {
    eq(show(answer(line('D4:4 F4 A4 G4'), 'D minor')), 'A4:1/4 C5:1/4 E5:1/4 D5:1/4');
    // Beginning on the dominant, it is answered by the tonic.
    eq(show(answer(line('A4:4 D4 E4 F4'), 'D minor')), 'D5:1/4 A4:1/4 B4:1/4 C5:1/4');
    check(strettos(SUBJECT).some((x) => String(x.after) === '1'), 'the subject follows itself after a bar');
    eq(invertible(line('E5:4 F5 E5:2'), line('C5:4 D5 G4:2')).length, 0);
    check(/fourth/.test(invertible(line('G5:4'), line('C5:4'))[0].text), 'a fifth turns to a fourth');
});

test('fugue: the plan, its lines, and what review sees', () => {
    const p = fugue({ key: 'D minor', voices: 4, subject: 2 });
    eq(p.entries.slice(0, 4).map((e) => [e.voice, e.bar, e.key]), [[1, 1, 'D minor'], [0, 3, 'A minor'], [2, 7, 'D minor'], [3, 9, 'A minor']]);
    eq(p.entries.filter((e) => e.part === 'stretto').map((e) => e.bar), [29, 30, 31, 32]);
    eq(p.bars, 37);
    const { lines, free } = entered(p, { subject: SUBJECT, ranges: [['C4', 'C6'], ['F3', 'F5'], ['C3', 'C5'], ['C2', 'D4']], time: '4/4' });
    check(free.every((f) => f.bars > 0) && free[0].voice === 1 && free[0].bar === 3, 'the first voice goes on');
    const parts = ['Violin', 'Violin 2', 'Viola', 'Cello'], s = new Sheet({ key: 'D minor', parts });
    lines.forEach((l, i) => s.put(i, l));
    const rules = (score) => review(score, { fugue: { subject: SUBJECT, key: 'D minor' } }).map((f) => f.rule);
    const found = rules(s.score());
    for (const rule of ['no-entry', 'answer', 'one-key', 'no-stretto', 'subject-away']) check(!found.includes(rule), `${rule} is not among ${found}`);
    const poor = new Sheet({ key: 'D minor', parts: ['Violin', 'Viola', 'Cello'] }).put(0, SUBJECT).put(1, SUBJECT.up('-P8'), { bar: 3 }).put(2, line('D3:1 A2')).score(), wrong = rules(poor);
    check(wrong.includes('no-entry') && wrong.includes('answer'), `${wrong}`);
});

test('review: a motif lost, a second theme that stays away', () => {
    const idea = line('C5:4 E5:8 D5 G5:2'), s = new Sheet({ parts: ['Violin'] }).put(0, idea).put(0, line('C5:2 B4 | A4 G4').times(12), { bar: 2 }).score();
    check(review(s, { motif: idea }).some((f) => f.rule === 'motif-lost'), 'lost');
    const plan = sonata({ key: 'C', first: 4, bridge: 2, second: 4, closing: 2, development: 4, retransition: 2, coda: 2 }), second = line('G5:4. F#5:8 D5:2');
    const at = (key) => new Sheet({ parts: ['Violin'], bars: plan.bars }).put(0, second, { bar: plan.at('second').from }).put(0, key, { bar: plan.at('second again').from }).score(), rules = (x) => review(x, { sonata: { plan, second } }).map((f) => f.rule);
    check(rules(at(second)).includes('second-theme-away'), 'still away');
    check(!rules(at(second.up('-P5'))).some((r) => r.startsWith('second-theme')), 'at home');
});

test('put together', () => {
    const two = joined(chords('C | G'), chords('F'));
    eq(two.map((h) => String(h.at)), ['0', '1', '2']);
    eq(show(laid(line('C4:4 D4 E4 F4'), line('G4:4'), '1/4')), 'C4:1/4 G4:1/4 E4:1/4 F4:1/4');
});

done('lib/compose forms');
