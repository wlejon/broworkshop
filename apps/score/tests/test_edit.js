// The operations on a score, without the page: whatever is done, the bars stay full.
import { check, eq, test, throws, done } from '/lib/kit/test.js';
import { Edit } from '/app/edit.js';

const S = bro.score;
const at = (bar, place, more) => Object.assign({ part: 0, bar, voice: 0, at: place || 0 }, more);
/** A voice as text: notes and exact lengths, ~ for a tie, | between bars. */
const line = (edit, part = 0, voice = 0) => edit.score.parts[part].bars.map((b) => (b.voices[voice] || []).map((e) => `${e.notes.length ? e.notes.map((n) => S.pitchName(n)).join('+') : 'r'}:${e.length}${e.notes.some((n) => n.tie) ? '~' : ''}`).join(' ')).join(' | ');
const fresh = (bars = 2, parts = ['Violin']) => new Edit(S.create({ parts, bars }));
const enter = (edit, place, names, base = 4) => { let p = place; for (const n of names.split(' ')) p = edit.enter(p, { notes: n === 'r' ? [] : n.split('+'), base }); return p; };
const sound = (edit) => eq(edit.score.check(), [], 'the bars add up');

test('an empty score has whole rests', () => { const e = fresh(); eq(line(e), 'r:1 | r:1'); check(!e.history.canUndo(), 'nothing to undo'); });

test('entry goes on from place to place, over the bar line and past the end', () => {
    const e = fresh(1);
    let p = enter(e, at(0), 'C4 D4 E4');
    eq(line(e), 'C4:1/4 D4:1/4 E4:1/4 r:1/4');
    p = e.enter(p, { notes: ['F4'], base: 2 });
    eq(line(e), 'C4:1/4 D4:1/4 E4:1/4 F4:1/4~ | F4:1/4 r:1/4 r:1/2');
    eq([p.bar, p.at], [1, '1/4']);
    e.enter(at(0, '1/4'), { notes: ['G4', 'B4'], base: 8 });
    eq(line(e).split(' | ')[0], 'C4:1/4 G4+B4:1/8 r:1/8 E4:1/4 F4:1/4~');
    sound(e);
});

test('longer and shorter', () => {
    const e = fresh(1);
    enter(e, at(0), 'C4 D4 E4 F4');
    e.setValue(at(0), { base: 2 });
    eq(line(e), 'C4:1/2 E4:1/4 F4:1/4');
    e.setValue(at(0), { base: 4, dots: 1 });
    eq(line(e), 'C4:3/8 r:1/8 E4:1/4 F4:1/4');
    e.remove([at(0, '1/2'), at(0, '3/4')]);
    eq(line(e), 'C4:3/8 r:1/8 r:1/2');
    e.remove(at(0));
    eq(line(e), 'r:1');
});

test('tuplets', () => {
    const e = fresh(1);
    e.enter(at(0), { notes: ['C4'], base: 4 });
    e.tuplet(at(0), 3);
    eq(line(e), 'C4:1/12 r:1/12 r:1/12 r:1/4 r:1/2');
    const p = e.enter(at(0, '1/12'), { notes: ['E4'], base: 8 });
    eq(p.at, '1/6');
    eq(line(e), 'C4:1/12 E4:1/12 r:1/12 r:1/4 r:1/2');
    throws(() => e.enter(at(0, '1/6'), { notes: ['G4'], base: 4 }), /tuplet/);
    throws(() => e.tuplet(at(0), 3), /plain/);
    e.enter(at(0), { notes: ['A4'], base: 2 });
    sound(e);
});

test('pitch: along the key, with its ties, by other names', () => {
    const e = fresh(1);
    enter(e, at(0), 'C4 C4 E4 F4');
    e.tie(at(0));
    e.move(at(0), { steps: 1 });
    eq(line(e), 'D4:1/4~ D4:1/4 E4:1/4 F4:1/4');
    e.alter(at(0, '3/4'), 1);
    e.respell(at(0, '3/4'));
    eq(line(e).split(' ')[3], 'Gb4:1/4');
    throws(() => e.tie(at(0, '1/2')), /same note/);
    e.addNote(at(0, '1/2'), 'G4');
    e.remove(at(0, '1/2', { note: 0 }));
    eq(line(e).split(' ')[2], 'G4:1/4');
    e.setKey(0, 'D');
    eq(S.pitchName(e.pitchFor(at(0), 'F', 'E4')), 'F#4');
});

test('a tie, a slur and a mark lose their place with their notes', () => {
    const e = fresh(2);
    enter(e, at(0), 'C4 C4 E4 F4');
    e.tie(at(0));
    e.slur([at(0, '1/2'), at(0, '3/4')]);
    e.remove(at(0, '1/4'));
    e.remove(at(0, '3/4'));
    const [first, , third] = e.score.parts[0].bars[0].voices[0];
    check(!first.notes[0].tie && !third.slurStart, 'no loose ends');
    e.hairpin([at(0), at(1)], 'crescendo');
    e.deleteBars(1);
    eq(e.score.parts[0].bars[0].marks[0].end.bar, 0);
    sound(e);
});

test('another time writes the music in new bars', () => {
    const e = fresh(2);
    enter(e, at(0), 'C4 D4 E4 F4 G4 A4 B4 C5');
    e.setTime(0, '3/4');
    eq(line(e), 'C4:1/4 D4:1/4 E4:1/4 | F4:1/4 G4:1/4 A4:1/4 | B4:1/4 C5:1/4 r:1/4');
    e.setTime(0, '2/4');
    e.enter(at(0), { notes: ['C4'], base: 1 });
    eq(line(e).split(' | ').slice(0, 2), ['C4:1/2~', 'C4:1/2']);
    e.setTime(0, '4/4');
    eq(line(e).split(' | ')[0], 'C4:1', 'one note again');
    sound(e);
});

test('bars put in and taken out', () => {
    const e = fresh(2);
    enter(e, at(0), 'C4 D4 E4 F4 G4 A4 B4 C5');
    const was = line(e);
    e.insertBars(1, 2);
    eq(e.score.bars.length, 4);
    eq(e.score.bars.map((b) => b.number), [1, 2, 3, 4]);
    e.deleteBars(1, 3);
    eq(line(e), was);
    e.upbeat('1/4');
    eq(line(e), 'r:1/4 | ' + was);
    e.upbeat(null);
    eq(line(e), was);
});

test('copy, paste and repeat', () => {
    const e = fresh(2);
    enter(e, at(0), 'C4 D4 E4 F4');
    const clip = JSON.parse(JSON.stringify(e.copy(e.span([at(0), at(0, '1/4')]))));
    e.paste(at(1, '1/4'), clip);
    eq(line(e).split(' | ')[1], 'r:1/4 C4:1/4 D4:1/4 r:1/4');
    const span = e.repeat(e.barsSpan(0, 2));
    eq([span.from.bar, e.score.bars.length], [2, 4]);
    eq(line(e).split(' | ')[2], 'C4:1/4 D4:1/4 E4:1/4 F4:1/4');
    e.clear(e.barsSpan(0, 1));
    eq(line(e).split(' | ')[0], 'r:1');
    sound(e);
});

test('parts', () => {
    const e = fresh(1, ['Violin', 'Piano']);
    eq(e.addPart({ name: 'Clarinet', instrument: 'clarinet' }, 1), 1);
    eq(e.score.parts.map((p) => p.name), ['Violin', 'Clarinet', 'Piano']);
    e.movePart(2, 0);
    e.removePart(1);
    e.setPart(1, { volume: 0.5 });
    eq(e.score.parts.map((p) => [p.name, p.volume]), [['Piano', 1], ['Clarinet', 0.5]]);
    e.setPart(1, { instrument: 'trumpet' });
    eq(e.score.parts[1].name, 'Trumpet');
    enter(e, { part: 0, bar: 0, voice: 4, at: 0 }, 'C3 G3');
    eq(line(e, 0, 4), 'C3:1/4 G3:1/4 r:1/2');
});

test('the key with the notes', () => {
    const e = fresh(1);
    enter(e, at(0), 'C4 E4');
    e.setKey(0, 'D', true);
    eq(line(e), 'D4:1/4 F#4:1/4 r:1/2');
});

test('one step back for each change, and none for what failed', () => {
    const e = fresh(1), was = line(e);
    enter(e, at(0), 'C4 D4');
    e.lyric(at(0), 'la-');
    e.dynamic(at(0), 'mf');
    const now = JSON.stringify(e.score);
    throws(() => e.lyric(at(0, '1/2'), 'no'), /note/);
    throws(() => e.removePart(0), /one part/);
    throws(() => e.change('Two', () => { e.remove(at(0)); throw new Error('stop'); }), /stop/);
    eq(JSON.stringify(e.score) === now, true, 'unchanged');
    let steps = 0;
    while (e.undo()) steps++;
    eq(steps, 4);
    eq(line(e), was);
    while (e.redo()) steps--;
    eq(steps, 0);
    eq(JSON.stringify(e.score) === now, true, 'all of it again');
});

done('edit');
