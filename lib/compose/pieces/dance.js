// Goat on the Roof — a dance in seven for clarinet, violin, accordion and bass. The
// clarinet's round, the violin's round higher up, and then both at once.

import { Sheet, chords, figure, hands, lead, line } from '../index.js';

const time = '2+2+3/8';

export function goatOnTheRoof() {
    const round = chords('Am | Am | G | G | Am | D | C | Am', { time });
    const higher = chords('C | D | G | Am | F | C/E | Dm | E7', { time });
    const both = chords('Am | Am | G | G | Am | D | E7 | Am', { time });

    const tune = line(`A4:8> C5 E5:4 D5:8> C5 B4 | A4:8 B4 C5:4 A4:4. | B4:8> D5 G5:4 F#5:8> E5 D5 | E5:8 D5 B4:4 G4:4. |
        A4:8> C5 E5:4 A5:8> G5 E5 | F#5:8 E5 D5:4 A4:4. | E5:8> D5 C5:4 B4:8> A4 G4 | A4:4 E4 A4:4.`, { time });
    const answer = line(`G5:8> E5 C5:4 E5:8> F#5 G5 | A5:4 F#5 D5:4. | B5:8> A5 G5:4 D5:8> E5 G5 | E5:4 C5 A4:4. |
        C6:8> A5 F5:4 A5:8> G5 F5 | G5:4 E5 C5:4. | D5:8> F5 A5:4 F5:8> E5 D5 | E5:4 G#5 B5:4.`, { time });
    const top = tune.cut(0, '21/4');
    const low = top.then(line('E5:8> D5 B4:4 G#4:8> A4 B4 | A4:4* r A4:4.^', { time }));
    // The violin goes a third above, and finds its own way home.
    const high = top.along('A dorian', 2).then(line('G#5:8> F#5 E5:4 B4:8> C5 D5 | C5:4* r C5:4.^', { time }));
    const [held] = lead(higher, { melody: answer, ranges: [['E4', 'C5'], ['E1', 'E3']] });

    const chop = '. 123* . 123* . 123* .', walk = '0* . V* . 0* V* .';
    const s = new Sheet({ title: 'Goat on the Roof', key: 'A dorian', time, tempo: 144, parts: ['Clarinet', 'Violin', { name: 'Accordion', clefs: ['treble'] }, 'Double Bass'] });
    s.put('Clarinet', tune).put('Violin', answer, { bar: 9 }).put('Clarinet', held, { bar: 9 }).put('Clarinet', low, { bar: 17 }).put('Violin', high, { bar: 17 });
    [round, higher, both].forEach((harmony, i) => {
        const list = i === 2 ? harmony.slice(0, 7) : harmony, h = hands(list, { low: 'G3', high: 'A4', bass: ['E1', 'E2'] });
        s.put('Accordion', figure(h, chop, { unit: '1/8' }), { bar: 1 + i * 8 }).put('Double Bass', figure(h, walk, { unit: '1/8' }), { bar: 1 + i * 8 });
        s.symbols('Accordion', harmony, 1 + i * 8);
    });
    s.put('Accordion', line('A3+C4+E4:4* r A3+C4+E4:4.^', { time }), { bar: 24 }).put('Double Bass', line('A1:4* r A1:4.^', { time }), { bar: 24 });
    s.about(1, { repeat: 8 });
    s.dynamics('Clarinet', '1 mf; 9 p; 15 < 17; 17 f; 24 ff').dynamics('Violin', '9 f; 21 < 24; 24 ff');
    for (const name of ['Accordion', 'Double Bass']) s.dynamics(name, '1 mp; 15 < 17; 17 mf; 24 f');
    return s.score();
}
