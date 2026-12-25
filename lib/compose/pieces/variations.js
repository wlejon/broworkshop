// The Same Street — a theme with six variations for piano. One walk: at a run, with
// someone else singing, skipping, after dark, two talking, in full light; and home.

import { Sheet, chords, divide, doubled, figure, fit, hands, line, rekey, strike, variations, weave } from '../index.js';

const time = '3/4', key = 'F';

export function sameStreet() {
    const plan = variations({ key, bars: 16, count: 6, return: true });
    const harmony = chords('F | C/E | Dm | Bb | F/A | Bb | Gm7 | C | F | C/E | Dm | D7/F# | Gm | C7 | F | F', { time, key });
    const dark = chords('Fm | Db/F | Bbm/F | C7/E | Fm | Db | Gm7b5 | C | Fm | C/E | Fm/Eb | Db | Bbm | C7 | Fm | Fm', { time, key: 'F minor' });
    const theme = line(`(A4:4. Bb4:8 C5:4 | G4:2 E4:4) | (F4:4. G4:8 A4:4 | D4:2.) | (C4:4 F4 A4 | Bb4:2 D5:4) | (D5:4. C5:8 Bb4:4 | G4:2.) |
        (A4:4. Bb4:8 C5:4 | G4:4 C5 E5) | (F5:4. E5:8 D5:4 | A4:2 C5:4) | (Bb4:4. A4:8 G4:4 | E4:4 G4 Bb4) | (A4:2 G4:4 | F4:2.)`, { time });

    const small = { count: 2, low: 'D3', high: 'C4', bass: ['C2', 'C3'] }, full = { count: 3, low: 'C3', high: 'C4', bass: ['C2', 'C3'] };
    const plain = figure(hands(harmony, small), '0 12 12', { unit: '1/4' });
    const s = new Sheet({ title: 'The Same Street', subtitle: 'Theme and six variations', key, time, tempo: 96, parts: ['Piano'] });
    const both = (name, right, left) => { const { from } = plan.at(name); s.put('Piano', right, { bar: from }).put('Piano', left, { bar: from, staff: 1 }).about(from, { rehearsal: name[0].toUpperCase() + name.slice(1) }); return from; };

    both('theme', theme, plain);
    const one = both('variation 1', divide(theme, key), figure(hands(harmony, small), '0 - 12 - 12 -', { unit: '1/8' }));
    // The tune goes to the left hand, an octave down, under chords that only breathe.
    const two = both('variation 2', figure(hands(harmony, { count: 3, low: 'G4', high: 'G5', bass: ['C2', 'C3'] }), '. 123_ 123_', { unit: '1/4' }), theme.up('-P8'));
    const three = both('variation 3', strike(theme,'x* x* . x* x* .', '1/8'), figure(hands(harmony, small), '0* . 12* . . 12*', { unit: '1/8' }));
    const four = both('variation 4', fit(rekey(theme, key, 'F minor'), dark, { key: 'F minor', held: '3/8' }), figure(hands(dark, Object.assign({}, small, { low: 'C3' })),'0 1 2 1 2 1', { unit: '1/8' }));
    // Two voices and nothing else: the lower is found against the tune.
    const five = both('variation 5', theme, weave([theme, null], harmony, { voice: 1, from: 0, to: 12, rhythm: '8 8 8 8 4 | 4 8 8 8 8 | 4. 8 4 | 2 4', low: 'D2', high: 'C4', seed: 2 }));
    const six = both('variation 6', doubled(theme), figure(hands(harmony, full), '0> 1 2 3 2 1 O 1 2 3 2 1', { unit: '1/16' }));
    const home = both('theme again', theme.cut(0, '45/4').then(line('F4:2.@fermata)')), plain.cut(0, '45/4').then(line('F2+C3+A3:2.@arpeggio')));

    s.about(two, { tempo: 80 }).about(three, { tempo: 126 }).about(four, { tempo: 63, key: 'F minor' }).about(five, { tempo: 92, key }).about(six, { tempo: 112 }).about(home, { tempo: 76 });
    s.dynamics('Piano', `1 mp; 9 < 11; 11 mf; 13 > 15; 15 p; ${one} mp; ${one + 8} < ${one + 10}; ${one + 10} f; ${two} p; ${two + 8} < ${two + 10}; ${two + 10} mp; ${three} mf; ${three + 14} p;
        ${four} pp; ${four + 8} < ${four + 11}; ${four + 11} mf; ${four + 12} > ${four + 15}; ${four + 15} ppp; ${five} mp; ${five + 12} < ${six}; ${six} f; ${six + 8} < ${six + 10}; ${six + 10} ff; ${home} p; ${home + 12} > ${home + 15}; ${home + 15} ppp`.replace(/\s+/g, ' '));
    s.words('Piano', 1, 'walking').words('Piano', two, 'the left hand sings').words('Piano', three, 'skipping').words('Piano', four, 'very quiet, as if listening').words('Piano', six, 'in full light').words('Piano', home + 13, 'rit.');
    return s.score();
}
