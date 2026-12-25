// Window, Late — for guitar, quietly. Someone is still up across the way.

import { Sheet, chords, figure, hands, line } from '../index.js';

export function windowLate() {
    const time = '4/4';
    const first = chords('G | D/F# | Em | C | G/B | Am7 | D | D', { time });
    const middle = chords('Em | Bm | C | G/B | Am | Cm | G/D | D7', { time });
    const last = chords('G | D/F# | Em | C | Cm | G/D | D7', { time });

    const tune = line(`r:4 (D4:4 G4 A4 | A4:2.) F#4:4 | r (E4 G4 B4 | G4:2. E4:4) | r (G4 B4 D5 | C5:2 B4:4 A4) | F#4:2. A4:4 | D4:1`, { time });
    const lift = line(`(G4:4. A4:8 B4:2 | D5:2 B4) | (E5:4. D5:8 C5:2 | D5:2 G4) | (C5:4. B4:8 A4:2 | Eb5:2 C5) | (B4:2 D5 | C5:4 A4 F#4:2)`, { time });
    const end = line(`r:4 (G4 C5 Eb5 | D5:2. B4:4) | (A4:2 F#4) | G4:1@fermata`, { time });

    const hand = { count: 2, low: 'D3', high: 'C4', bass: ['E2', 'D3'] };
    const s = new Sheet({ title: 'Window, Late', key: 'G', time, tempo: 76, parts: ['Guitar'] });
    s.put('Guitar', tune.then(lift, tune.cut(0, 4), end));
    s.put('Guitar', figure(hands(first, hand), '0 1 2 1 2 1 2 1', { unit: '1/8' }).then(figure(hands(middle, hand), '0 2 1 2 0 2 1 2', { unit: '1/8' }), figure(hands(last, hand), '0 1 2 1 - - 2 -', { unit: '1/8' }), line('G2+D3+B3:1@arpeggio')), { voice: 1 });
    s.dynamics('Guitar', '1 p; 9 mp; 10 < 11; 14 > 16; 17 pp; 21 > 24').words('Guitar', 1, 'half asleep').words('Guitar', 22, 'rit.');
    return s.score();
}
