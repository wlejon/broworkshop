// lib/compose: changes of time and key, drums, and the guitarist's hand. No sound is made.
import { check, done, eq, test, throws } from '/lib/kit/test.js';
import { Sheet, drums, fingered, fretting, line, reach, review } from '../index.js';

const S = bro.score;
const names = (score) => score.bars.map((b) => String(b.length));

test('time and key change, whatever is said first', () => {
    const s = new Sheet({ parts: ['Violin'] });
    s.put(0, line('C5:2 D5'), { bar: 4 }).dynamics(0, '4 f; 2 < 4').about(4, { time: '4/4', key: 'C' }).about(2, { time: '3/4', key: 'Eb' }).put(0, line('G4:2.'), { bar: 2 });
    const score = s.score();
    eq(names(score), ['1', '3/4', '3/4', '1']);
    eq(score.bars.map((b) => b.key.fifths), [0, -3, -3, 0]);
    eq(score.check(), []);
    eq(S.pitchName(score.parts[0].bars[3].voices[0][0].notes[0]), 'C5');
    eq(score.parts[0].bars[3].marks[0].value, 'f');
    eq(score.parts[0].bars[1].marks[0].end.bar, 2);
    const six = new Sheet({ parts: ['Violin'], upbeat: '1/4' }).about(2, { time: '6/8' }).put(0, line('G4:4'), { bar: 0 }).put(0, line('A4:8'), { bar: 3, beat: 4 }).score();
    eq(names(six), ['1/4', '1', '3/4', '3/4']);
    eq(six.parts[0].bars[3].voices[0].filter((e) => e.notes.length).length, 1);
    throws(() => new Sheet({ parts: ['Violin'] }).put(0, line('C5'), { bar: 0 }).score(), /no bar 0/);
});

test('drums', () => {
    const beat = drums({ hat: 'x x x x x x X x', snare: '. . x . . . x .', kick: 'x . . . x x . .' }, { times: 2 });
    eq(beat.notes.length, 16);
    eq(beat.notes[2].notes.map((n) => S.midiOf(n)), [38, 42]);
    eq(beat.notes[6].articulations, ['accent']);
    const [hands, feet] = drums({ hat: 'x x x x', kick: 'x . . .' }, { unit: '1/4', voices: 2 });
    eq([hands.notes.length, feet.notes.length, String(feet.notes[0].length)], [4, 1, '1/4']);
    const score = new Sheet({ parts: ['Drums'] }).put(0, hands).put(0, feet, { voice: 1 }).score();
    eq(score.check(), []);
    check(score.parts[0].percussion, 'a part of drums');
    check(score.perform({ seed: 1 }).notes.some((n) => n.midi === 36), 'the kick is a kick');
    throws(() => drums({ gong: 'x' }), /no drum 'gong'/);
});

test('a hand on the guitar', () => {
    const play = (text) => fretting(new Sheet({ parts: ['Guitar'] }).put(0, line(text)).score());
    const open = play('E2+B2+E3+G#3+B3+E4:1');
    eq(open.findings, []);
    eq(open.places[0].notes.map((n) => [n.string, n.fret]), [[6, 0], [5, 2], [4, 2], [3, 1], [2, 0], [1, 0]]);
    // F needs one finger flat across.
    const barre = play('F2+C3+F3+A3+C4+F4:1');
    eq(barre.places[0].notes.map((n) => n.fret), [1, 3, 3, 2, 1, 1]);
    eq(barre.places[0].notes.filter((n) => n.fret === 1).map((n) => n.finger), [1, 1, 1]);
    const no = play('F2+G#2:1');
    eq(no.findings.map((f) => f.rule), ['unplayable']);
    check(reach(1, 5) > reach(8, 12), 'frets are closer higher up');
    const score = new Sheet({ parts: ['Guitar'] }).put(0, line('E2+B2+E3:2 F2+C3+F3')).score(), copy = fingered(score, 0);
    eq(copy.parts[0].bars[0].voices[0][0].fingering, [0, 1, 2]);
    check(!score.parts[0].bars[0].voices[0][0].fingering, 'in a copy');
    check(review(new Sheet({ parts: ['Guitar'] }).put(0, line('F2+G#2:1')).score()).some((f) => f.rule === 'unplayable'), 'review tells');
});

done('lib/compose sheet');
