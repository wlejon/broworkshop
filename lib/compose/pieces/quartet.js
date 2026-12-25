// Assembly — for string quartet. A driven tune over a chopping crowd; the viola
// stands up and is listened to; then the crowd again, with the last word.

import { Sheet, chords, lead, line, parallelsOf, strike } from '../index.js';

const time = '4/4', key = 'C minor';
const RANGES = [['G3', 'D5'], ['C3', 'G4'], ['C2', 'C4']];

export function assembly() {
    const first = chords('Cm | Cm | Ab | Fm | Cm/Eb | Dm7b5 | G | G', { time });
    const middle = chords('Eb | Bb/D | Cm | Gm | Ab | Eb/G | Fm/Ab | G7', { time });
    const last = chords('Cm | Cm/Eb | Ab | Db | Cm/G | G7 | Cm | Cm', { time });

    const tune = line(`(C5:8 D5) Eb5:4> G5:4. F5:8 | (Eb5:4 D5:8 C5) G4:2 | (C5:8 D5) Eb5:4> Ab5:4. G5:8 | (F5:4 Eb5:8 F5) C5:2 |
        (Eb5:8 F5) G5:4> C6:4. Bb5:8 | (Ab5:4 F5:8 D5) Ab4:4 C5 | B4:4.> C5:8 D5:4 G5 | D5:4* r G4* r`, { time });
    const plea = line(`(G3:2. Bb3:4 | F3:2 Bb3:4 D4) | (Eb4:2. D4:4 | Bb3:2. A3:4) | (C4:2 Ab3:4 Eb4 | Bb3:2. G3:4) | (C4:2 Ab3:4 F3 | G3:2 B3:4 D4)`, { time });
    const close = line(`(F5:4 Db5:8 F5) Ab5:2 | (G5:8 C6) Eb6:4> D6:4. C6:8 | (B5:4 G5:8 F5) D5:4 B4 | C5:8> r C5> r C5:4> r | C5:1>@fermata`, { time });
    const theme = tune.cut(0, 3).then(close);

    const chop = 'x* x* . x* x* . x* .', stamp = 'x> . x> . x> - . .', final = 'x> - - - - - - -';
    const [violin, viola, cello] = lead(first, { melody: tune, ranges: RANGES, key });
    // The viola has the tune here: two violins over it, the cello under.
    const [high, second, ground] = lead(middle, { melody: plea, place: 2, ranges: [['Bb4', 'Bb5'], ['Eb4', 'F5'], ['C2', 'G3']], key, check: ([a, b, c]) => parallelsOf([a, b, plea, c], { key, time, parts: ['Violin', 'Violin', 'Viola', 'Cello'] }) });
    const again = lead(last, { melody: theme, ranges: RANGES, key }).map((l, i) => strike(l.cut(0, 6), i === 2 ? 'x> . . x* x* . x* .' : chop).then(strike(l.cut(6, 7), stamp), strike(l.cut(7, 8), final)));

    const s = new Sheet({ title: 'Assembly', key, time, tempo: 138, parts: [{ name: 'Violin I', instrument: 'violin' }, { name: 'Violin II', instrument: 'violin' }, 'Viola', 'Cello'] });
    s.put('Violin I', tune).put('Violin II', strike(violin, chop)).put('Viola', strike(viola, chop)).put('Cello', strike(cello, 'x> . . x* x* . x* .'));
    s.put('Viola', plea, { bar: 9 }).put('Violin I', high.cut(0, '31/4'), { bar: 9 }).put('Violin II', second.cut(0, '31/4'), { bar: 9 }).put('Cello', strike(ground, 'x . x .', '1/4'), { bar: 9 });
    s.put('Violin I', theme, { bar: 17 });
    ['Violin II', 'Viola', 'Cello'].forEach((name, i) => s.put(name, again[i], { bar: 17 }));

    s.dynamics('Violin I', '1 f; 5 < 6; 6 ff; 7 > 9; 9 pp; 17 f; 20 < 21; 21 ff; 24 fff');
    for (const name of ['Violin II', 'Cello']) s.dynamics(name, '1 mf; 5 < 6; 6 f; 7 > 9; 9 pp; 15 < 17; 17 mf; 20 < 21; 21 f; 23 ff');
    s.dynamics('Viola', '1 mf; 5 < 6; 6 f; 7 > 8.3; 9 mf; 13 f; 15 < 17; 17 mf; 20 < 21; 21 f; 23 ff');
    s.words('Violin I', 1, 'urgent').words('Viola', 9, 'alone, singing').words('Cello', 9, 'pizz.').words('Cello', 17, 'arco');
    s.about(9, { rehearsal: 'A' }).about(17, { rehearsal: 'B' });
    return s.score();
}
