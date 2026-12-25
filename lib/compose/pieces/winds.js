// The Wrong Umbrella — for wind quintet. Short notes, polite to one another; the
// clarinet begins to sing and the flute cannot keep from remarking on it.

import { Sheet, chords, lead, line, strike } from '../index.js';

const time = '2/4', key = 'F';

export function wrongUmbrella() {
    const first = chords('F | C7 | F | Bb | Gm | C7 | F | C', { time });
    const middle = chords('Dm | A7/C# | Dm | Gm | C7 | F | Gm | C7', { time });
    const last = chords('F | C7/E | F | Bb | Gm | C7 | C7', { time });

    const joke = line(`C5:8* F5:16 G5 A5:8* F5* | G5:8* E5* C5:4 | A5:8* C6:16 Bb5 A5:8* F5* | Bb5:4 D5:8* r |
        Bb5:8* A5:16 G5 D5:8* G5* | E5:8* G5* Bb5:4 | A5:8 F5 C5* F5* | E5:8* r C5* r`, { time });
    const song = line(`(A4:4. F4:8 | G4:8 E4 C#4:4) | (D4:8 F4 A4:4 | Bb4:4 G4) | (C5:4. Bb4:8 | A4:8 G4 F4:4) | (G4:8 Bb4 D5:4 | C5:4 Bb4:8 G4)`, { time });
    const remarks = line(`r:2 | r:4 A5:16 C#6 E6:8* | r:2 | r:4 G5:16 Bb5 D6:8* | r:2 | r:4 F5:16 A5 C6:8* | r:2 | r:4 E5:16 G5 C6:8*`, { time });
    const joke2 = joke.cut(0, 3).then(line(`G5:8* E5:16 F5 G5:8* Bb5* | A5:8* r F5^ r`, { time }));

    const seats = [['D4', 'A5'], ['G3', 'G5'], ['C3', 'C5'], ['C2', 'C4']];
    const after = '. x* . x*', step = 'x* . x* .';
    const [oboe, clarinet, horn, bassoon] = lead(first, { melody: joke, ranges: seats, key });
    const [warm, walk] = lead(middle, { melody: song, ranges: [['F3', 'C5'], ['C2', 'C4']], key: 'D minor' });
    // The second time the horn does not hop with the others, and holds a line of its own.
    const [oboe2, clarinet2, horn2, bassoon2] = lead(last, { melody: joke2.cut(0, '7/2'), ranges: seats, key });

    const s = new Sheet({ title: 'The Wrong Umbrella', key, time, tempo: 112, parts: ['Flute', 'Oboe', 'Clarinet', 'Horn', 'Bassoon'] });
    // Whoever goes on after a seam leaves an eighth of air before it.
    s.put('Flute', joke).put('Oboe', strike(oboe, after)).put('Clarinet', strike(clarinet, after).cut(0, '31/8')).put('Horn', strike(horn, '. . . x*').cut(0, '31/8')).put('Bassoon', strike(bassoon, step));
    s.put('Clarinet', song, { bar: 9 }).put('Flute', remarks, { bar: 9 }).put('Horn', warm.cut(0, '31/8'), { bar: 9 }).put('Bassoon', strike(walk, 'x* . . .'), { bar: 9 });
    s.put('Flute', joke2, { bar: 17 }).put('Oboe', strike(oboe2, after).cut(0, '27/8'), { bar: 17 }).put('Clarinet', strike(clarinet2, after).cut(0, '27/8'), { bar: 17 }).put('Horn', horn2, { bar: 17 }).put('Bassoon', strike(bassoon2, step), { bar: 17 });
    const stop = { Oboe: 'C5:8* r C5^ r', Clarinet: 'A4:8* r A4^ r', Horn: 'r:4 C4:8^ r', Bassoon: 'F3:8* r F2^ r' };
    for (const name of Object.keys(stop)) s.put(name, line(stop[name], { time }), { bar: 24 });

    s.dynamics('Flute', '1 mf; 9 p; 17 f; 21 > 23; 23 p; 24 sfz');
    s.dynamics('Clarinet', '1 p; 9 mf; 12 < 13; 13 f; 14 > 16.2; 17 mp; 23 p; 24 sfz');
    for (const name of ['Oboe', 'Horn', 'Bassoon']) s.dynamics(name, '1 p; 17 mp; 23 p; 24 sfz');
    s.words('Flute', 1, 'dry, on tiptoe').words('Clarinet', 9, 'with feeling');
    return s.score();
}
