// "Nobody's Meadow": layers for a calm game of walking about. Three sections, each eight
// bars and to be left after four: walking, a wide view, and dusk. Standing still there is a
// harp; whoever goes on hears strings, then the tune, then what answers it.

import { Sheet, breathe, chords, counter, drums, figure, hands, lead, line, sing } from '/lib/compose/index.js';
import { layered } from '../game.js';
import { apart } from '../lines.js';

const TIME = '3/4', KEY = 'D major', TEMPO = 92;
const PARTS = ['Flute', 'Clarinet', 'Celesta', 'Harp', 'Viola', 'Cello', 'Double bass', 'Drums'];
const say = (text) => line(text, { time: TIME });
// One idea, its answer, and two ways to come to rest.
const STEP = say('(D5:4. E5:8 F#5:4)'), REACH = say('(A5:2 G5:4)'), FALL = say('(F#5:4 E5 D5)'), REST = say('E5:2.'), TURN = say('(E5:8 F#5 G5:4 E5)');

// [name, chords, the tune's ideas, energy of each bar, the harp's figure]
const SECTIONS = [
    ['walk', 'D | G/B | A | D | Bm | Em7 | G | A', [STEP, REACH, FALL, REST, STEP, TURN, FALL, REST], [0.3, 0.4, 0.4, 0.3, 0.4, 0.6, 0.5, 0.35], '0 1 2 3 2 1'],
    ['view', 'Bm | G | D | F#m | Em | G | D/A | A', [REACH, STEP, REACH, REST, STEP, REACH, TURN, REST], [0.5, 0.6, 0.7, 0.6, 0.7, 0.9, 0.7, 0.5], '0 1 2 3 4 3'],
    ['dusk', 'G | D/F# | Em | D | C | G/B | Em7 | A', [FALL, REST, STEP, REST, FALL, TURN, FALL, REST], [0.4, 0.3, 0.35, 0.25, 0.4, 0.45, 0.3, 0.2], '0 - 2 - 1 -'],
];

function section([name, text, ideas, energy, harp]) {
    const harmony = chords(text, { time: TIME, key: KEY }), tune = sing({ ideas, harmony, key: KEY, energy, bar: TIME, low: 'A4', high: 'D6', cadence: 'open' }), bars = harmony.length;
    const [viola, cello, bass] = lead(harmony, { melody: tune, ranges: [['G3', 'B4'], ['D3', 'F#4'], ['E2', 'E3']], key: KEY }), sheet = new Sheet({ title: name, key: KEY, time: TIME, tempo: TEMPO, bars, parts: PARTS });
    apart(figure(hands(harmony), harp, { unit: '1/8' })).forEach((l, staff) => sheet.put('Harp', l, { staff }));
    sheet.put('Flute', breathe(tune, 'flute', TEMPO)).put('Clarinet', breathe(counter(tune, harmony, { low: 'C4', high: 'B4', step: '1/4' }), 'clarinet', TEMPO)).put('Viola', viola).put('Cello', cello).put('Double bass', bass);
    sheet.put('Celesta', figure(hands(harmony, { bass: ['C5', 'C6'], low: 'A5', high: 'G7' }), '. . 1 . 3 .', { unit: '1/8' }));
    sheet.put('Drums', drums({ 'low conga': 'x . . . x .', maracas: '. . x . x x' }, { times: bars }));
    for (const p of PARTS) sheet.dynamics(p, `1 ${p === 'Flute' ? 'mf' : p === 'Drums' ? 'p' : 'mp'}`);
    return { name, score: sheet.score(), harmony };
}

export function walkPiece() {
    const exits = { walk: ['view', 'dusk'], view: ['walk', 'dusk'], dusk: ['walk'] };
    return layered({
        title: "Nobody's Meadow", key: KEY, time: TIME, tempo: TEMPO, start: 'walk',
        layers: [
            { part: 'Harp', from: 0 }, { part: 'Viola', from: 0.1, full: 0.3 }, { part: 'Cello', from: 0.1, full: 0.3 }, { part: 'Double bass', from: 0.2, full: 0.35 },
            { part: 'Flute', from: 0.35, full: 0.45, gain: 3 }, { part: 'Clarinet', from: 0.55, full: 0.7 }, { part: 'Celesta', from: 0.7, full: 0.8, gain: -4 }, { part: 'Drums', from: 0.8, full: 0.95, gain: -6 },
        ],
        sections: SECTIONS.map((s) => Object.assign(section(s), { rounds: 3, exits: exits[s[0]].map((to, i) => ({ to, every: 4, next: !i })) })),
        stingers: [
            { name: 'found', instrument: 'Celesta', steps: '1 2 3 4 6', rhythm: '16 16 16 16 4', low: 'A5' },
            { name: 'arrived', instrument: 'Horn', steps: '1 2 3 4', rhythm: '8 8 8 2', low: 'G3', on: 'bar', gain: -2 },
            { name: 'something moved', instrument: 'Cello', steps: '1 r 1+3', rhythm: '8 8 4.', low: 'C2', gain: -3 },
        ],
    });
}
