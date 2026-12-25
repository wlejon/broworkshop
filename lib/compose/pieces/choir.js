// Where It Falls — for four voices. The words are the piece's own:
//
//   Lamp by lamp the street goes white,
//   no one walks there, nothing calls.
//   All the noise we made by daylight
//   lies down softly where it falls.

import { Sheet, chords, lead, line, parallelsOf } from '../index.js';

const time = '3/4', key = 'Eb';

export function whereItFalls() {
    const harmony = chords(`Eb:2 Fm/Ab:1 | Eb/G:2 Cm:1 | Ab:2 Eb/G:1 | Fm7 | Bb Eb/Bb Bb7 | Eb | Ab:2 Bb7/Ab:1 | Eb/G |
        Cm Gm/Bb Ab | Eb/G Fm Bb/D | Cm | F7/A | Bb7:2 Eb/G:1 | Ab:2 Fm7:1 | Eb/Bb:2 Bb7:1 | Cm | Abmaj7:2 Fm7:1 | Eb/Bb:2 Bb7:1 | Eb | Eb`, { time });
    const top = line(`G4:2 Ab4:4 | Bb4:2 C5:4 | C5:2 Bb4:4 | Ab4:2.@breath | F4:4 G4 Ab4 | G4:2.@breath | C5:2 D5:4 | Eb5:2.@breath |
        Eb5:4 D5 C5 | Bb4 Ab4 Bb4 | C5:2. | Eb5:2 r:4 | D5:2 Eb5:4 | C5:2 Ab4:4 | G4:2 F4:4 | G4:2.@breath | C5:2 Ab4:4 | G4:2 F4:4 | Eb4:2.+2.@fermata`, { time })
        .words(`Lamp by lamp the street goes white, no one walks there, no- thing calls. All the noise we made by day- light
            lies down soft- ly where it falls, soft- ly where it falls.`);
    const parts = ['Soprano', 'Alto', 'Tenor', 'Bass'], check = (lines) => parallelsOf([top, ...lines], { key, time, parts });
    const [alto, tenor, bass] = lead(harmony, { rhythm: top, ranges: [['G3', 'C5'], ['C3', 'G4'], ['F2', 'D4']], key, check });

    const s = new Sheet({ title: 'Where It Falls', key, time, tempo: 63, parts });
    s.put('Soprano', top).put('Alto', alto).put('Tenor', tenor).put('Bass', bass);
    s.dynamics('*', '1 p; 7 < 8.3; 8.3 mp; 9 mf; 11 > 12.3; 13 p; 17 pp; 19 > 20.3');
    s.words('Soprano', 1, 'very still').words('Soprano', 18, 'rit.');
    return s.score();
}
