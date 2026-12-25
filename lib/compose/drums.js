// drums.js — lines for instruments without a pitch, for a part whose instrument is 'drums'.
//
//   drums({ hat: 'x x x x x x X x', snare: '. . x . . . x .', kick: 'X . . x x . . .' }, { times: 4 })

import { F, Line, min } from './core.js';

const S = bro.score;

/** What can be struck, by its General MIDI key. */
export const DRUMS = {
    kick: 36, 'bass drum': 35, stick: 37, snare: 38, clap: 39, 'low tom': 45, 'floor tom': 41, tom: 47, 'high tom': 50, hat: 42, 'pedal hat': 44, 'open hat': 46, crash: 49, ride: 51, bell: 53, cymbals: 57,
    tambourine: 54, cowbell: 56, 'high bongo': 60, 'low bongo': 61, 'high conga': 63, 'low conga': 64, maracas: 70, claves: 75, 'high block': 76, 'low block': 77, triangle: 81,
};

/**
 * Patterns by the drum's name (or MIDI key) as one line: `x` strikes, `X` strikes
 * hard, `r` rolls, `.` is nothing, each a `unit` long; `|` may stand anywhere. A
 * shorter pattern begins again until the longest is over. `voices: 2` gives two
 * lines, [hands, feet], for the two voices of a drum staff.
 */
export function drums(patterns, options) {
    const o = Object.assign({ unit: '1/8', times: 1, voices: 1 }, options), unit = F(o.unit);
    const rows = Object.keys(patterns).map((name) => {
        const key = DRUMS[name] !== undefined ? DRUMS[name] : Number(name), words = patterns[name].trim().split(/\s+/).filter((w) => w !== '|');
        if (!Number.isInteger(key)) throw new RangeError(`lib/compose: there is no drum '${name}': ${Object.keys(DRUMS).join(', ')}`);
        for (const w of words) if (!/^[xXr.]$/.test(w)) throw new SyntaxError(`lib/compose: '${w}' is not x, X, r or .`);
        return { key, words, foot: [35, 36, 44].includes(key) };
    });
    const count = Math.max(...rows.map((r) => r.words.length)) * o.times, span = unit.mul(F(count));
    const line = (list) => {
        const notes = [];
        for (let i = 0; i < count; i++) {
            const struck = list.filter((r) => r.words[i % r.words.length] !== '.');
            if (!struck.length) continue;
            const at = unit.mul(F(i)), signs = struck.map((r) => r.words[i % r.words.length]), n = { at, length: unit, notes: struck.map((r) => S.spell(r.key, 0)).sort((a, b) => S.midiOf(a) - S.midiOf(b)) };
            if (signs.includes('X')) n.articulations = ['accent'];
            if (signs.includes('r')) n.tremolo = 3;
            notes.push(n);
        }
        // A stroke is written as long as there is room, up to its beat's end.
        notes.forEach((n, i) => { const next = notes[i + 1] ? notes[i + 1].at : span, beat = F(Math.floor(n.at.valueOf() * 4 + 1e-9) + 1, 4); n.length = min(min(next, beat), span).sub(n.at); });
        return new Line(notes, span);
    };
    if (o.voices !== 2) return line(rows);
    const feet = rows.filter((r) => r.foot), handed = rows.filter((r) => !r.foot), none = new Line([], span);
    return [handed.length ? line(handed) : none, feet.length ? line(feet) : none];
}
