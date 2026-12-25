// Tide Table — for piano. A tune over a bass that sinks, swells to a storm in the
// major, and comes back an octave higher and nearly without hands.

import { Sheet, chords, doubled, figure, hands, line } from '../index.js';

const time = '6/8', bar = (n) => `${n * 3}/4`;

export function tideTable() {
    const low = chords('Em | Em/D | Cmaj7 | Am/C | Em/B | B7 | Em | B7', { time });
    const storm = chords('G | D/F# | Em | Bm/D | C | Am7 | F#m7b5 | B7', { time });
    const back = chords('Em | Em/D | Cmaj7 | Am/C | Em/B | B7 | C | Am | Em/B | B7 | Em', { time });

    const tune = line(`(B4:4. G4:4 A4:8 | B4:4 E5:8 D5:4.) | (C5:4 B4:8 G4:4. | A4:4 C5:8 E5:4.) |
        (G5:4. F#5:8 E5 B4 | A4:4 B4:8 D#5:4.) | (E5:4. B4:8 G4 B4 | F#4:2.)`, { time });
    const swell = line(`(D5:4 E5:8 D5 B4 G4 | A4:4 D5:8 F#5:4.) | (G5:4 A5:8 G5 E5 B4 | D5:4 F#5:8 B5:4.) |
        (C6:4.> B5:8 G5 E5 | A5:4 G5:8 E5:4.) | (C5:4 E5:8 A5:4 G5:8 | F#5:4. D#5:4.)`, { time });
    const end = line(`(E5:4. G5:8 E5 C5 | C5:4 B4:8 A4:4.) | (G4:4 B4:8 E5:4. | D#5:4. F#4:4.) | (G4:4. F#4:4. | E4:2.@fermata)`, { time });

    const reach = { low: 'D3', high: 'D4', bass: ['E2', 'D3'] };
    const s = new Sheet({ title: 'Tide Table', key: 'E minor', time, tempo: { bpm: 54, unit: '3/8' }, parts: ['Piano'] });
    s.put('Piano', tune.then(swell, doubled(tune.cut(0, bar(6))), end));
    s.put('Piano', figure(hands(low, reach), '0 1 2 3 2 1')
        .then(figure(hands(storm, reach), '0 1 2 3 2 1 O 1 2 3 2 1', { unit: '1/16' }), figure(hands(back, reach), '0 1 2 3 - -'), line('E2+B2+G3:2.')), { staff: 1 });
    s.dynamics('Piano', '1 p; 5 < 5.4; 5.4 mp; 7 > 8.6; 9 mp; 10 < 12.6; 13 f; 15 > 16.6; 17 pp; 23 p; 25 > 28; 28 ppp');
    s.words('Piano', 1, 'flowing').words('Piano', 16, 'rit.').words('Piano', 17, 'a tempo, from far off').words('Piano', 26, 'rit.');
    return s.score();
}
