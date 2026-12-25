// Studies: for every instrument and level, playable, and about what they say. Nothing is played.
import { check, done, eq, test, throws } from '/lib/kit/test.js';
import { skillsFor, study } from '../index.js';

/** All skills of an instrument, at the easiest, a middle and the hardest level. */
function all(instrument) {
    for (const { name, levels: [least, most] } of skillsFor(instrument)) for (const level of new Set([least, (least + most) >> 1, most])) {
        const s = study({ instrument, level, what: name }), about = `${instrument}, ${name}, level ${level}`;
        eq(s.score.check().map((f) => f.text), [], `${about}: every bar is full`);
        eq(s.score.checkRange().filter((f) => f.severity === 'error').map((f) => f.text), [], `${about}: every note is there`);
        eq(s.score.bars.length, 16, about);
        check(s.trains.ok, `${about}: ${s.trains.share} of it, and ${s.trains.aim} is wanted`);
    }
}
for (const instrument of ['piano', 'violin', 'cello', 'double bass', 'flute', 'clarinet', 'horn', 'guitar', 'voice']) await test(instrument, () => all(instrument));

await test('left hand jumps', () => {
    const s = study({ instrument: 'piano', level: 3, what: 'left hand jumps' });
    check(s.trains.share >= 0.5, `${s.trains.share}`);
    check([...s.score.events(0)].some((x) => x.voice === 4 && x.event.fingering), 'the left hand has fingers');
    eq(s.findings.filter((f) => f.rule === 'stretch' || f.rule === 'jump').map((f) => f.text), []);
});

await test('the same seed is the same study, another is another', () => {
    const one = (seed) => study({ instrument: 'violin', level: 4, what: 'string crossing', seed }).score.toText();
    eq(one(1), one(1));
    check(one(1) !== one(2), 'two seeds, two studies');
});

await test('a line for the left hand, in the key asked for', () => {
    const s = study({ instrument: 'piano', level: 4, what: 'left hand scales', key: 'Eb' });
    eq([s.what, s.hand, s.key], ['scales', 'left', 'Eb major']);
    eq(s.score.bars[0].key.fifths, -3);
});

await test('what there is not is said', () => {
    throws(() => study({ instrument: 'flute', level: 3, what: 'left hand jumps' }), /no study of .* for flute: .*scales/);
    throws(() => study({ instrument: 'piano', level: 1, what: 'octaves' }), /levels 6 to 8/);
    throws(() => study({ instrument: 'drums', level: 1, what: 'scales' }), /no studies/);
    throws(() => study({ instrument: 'piano', level: 2 }), /needs `what`/);
});

done('sheet-music studies');
