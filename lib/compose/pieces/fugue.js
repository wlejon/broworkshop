// Stairwell — a fugue for organ in four voices, the lowest on the pedals. The
// subject climbs a chord, slips on a wrong step and comes down again; at the end
// the four of them crowd the stairs.

import { Sheet, chords, entered, fit, fugue, joined, laid, line, parallels, weave } from '../index.js';

const time = '4/4', key = 'D minor';
export const SUBJECT = line('r:8 D4 F4 A4 G#4:4 A4 | Bb4:8 A4 F4 D4 E4:4 r', { time });
const COUNTER = line('F5:4 D5 B4:8 D5 C#5 E5 | D5:4 A4:8 B4 C#5 D5 E5 C#5', { time });
const RANGES = [['D4', 'A5'], ['F3', 'D5'], ['C3', 'A4'], ['C2', 'D4']];
const RHYTHMS = ['4. 8 8 8 4 | 2 4 4', '4 8 8 4 4 | 8 8 8 8 2', '2 4 8 8 | 4 4 2', '4 4 4 4 | 2 4 4'];

export function stairwell() {
    const plan = fugue({ key, voices: 4, subject: 2 });
    const minor = (k) => chords('i:2 viio7/V:1 V:1 | iv:1 i:1 V:2', { key: k }), major = (k) => chords('I:2 viio7/V:1 V:1 | IV:1 I:1 V:2', { key: k });
    const harmony = joined(
        minor(key), minor('A minor'), chords('Am D7/F# | Gm A7', { key }), minor(key), minor('A minor'),
        chords('Dm G7/B | C F/A | Bb Gm | C C7', { key: 'F' }), major('F'), major('C'),
        chords('C F/A | D7/F# Gm | Cm F7/A | Bb D7', { key: 'G minor' }), minor('G minor'),
        chords('D7 Gm | C7/E F | Bb Edim/G | A A7', { key }),
        chords('i:2 viio7/V:1 V:1 | VI:1 i:1 viio7/V:1 V:1 | % | % | iv:1 i:1 V:2', { key }),
        chords('Bb Gm | A7 D7 | Gm:2 Dm/A:1 A7:1 | D', { key }),
    );
    const { lines, free } = entered(plan, { subject: SUBJECT, counter: COUNTER, ranges: RANGES, time });

    // The episodes go down on the subject's first steps, handed from voice to voice.
    const climb = line('r:8 D5 F5 A5 G5:4 F5', { time }), fall = line('r:8 A5 F5 D5 E5:4 F5', { time }), taken = new Set();
    for (const [bar, voice, idea, steps, k] of [[11, 0, climb, 0, 'F'], [12, 1, climb, -8, 'F'], [13, 0, climb, -2, 'F'], [19, 0, fall, 0, 'G minor'], [20, 1, fall, -6, 'G minor'], [21, 0, fall, -1, 'G minor'], [25, 1, climb, -7, key], [26, 2, climb, -11, key], [27, 0, climb, 0, key]]) {
        lines[voice] = laid(lines[voice], fit(idea.along(k, steps), harmony, { key: k, from: bar - 1 }), bar - 1);
        taken.add(`${voice}/${bar}`);
    }
    ['D5:1', 'A4:1', 'F#3:1', 'D2:1'].forEach((text, v) => { lines[v] = laid(lines[v], line(text), plan.bars - 1); taken.add(`${v}/${plan.bars}`); });
    // The pedals wait through the second episode.
    for (let b = 19; b <= 22; b++) taken.add(`3/${b}`);

    const gaps = [];
    for (const f of free) for (let b = f.bar; b < f.bar + f.bars; b++) {
        if (taken.has(`${f.voice}/${b}`)) continue;
        const last = gaps[gaps.length - 1];
        if (last && last.voice === f.voice && last.bar + last.bars === b) last.bars++; else gaps.push({ voice: f.voice, bar: b, bars: 1 });
    }
    for (const g of gaps.sort((a, b) => a.bar - b.bar || b.voice - a.voice)) {
        let best = null, fewest = Infinity;
        for (let seed = 1; seed <= 5 && fewest; seed++) {
            const now = lines.slice();
            now[g.voice] = weave(lines, harmony, { voice: g.voice, from: g.bar - 1, to: g.bar - 1 + g.bars, rhythm: RHYTHMS[g.voice], low: RANGES[g.voice][0], high: RANGES[g.voice][1], bass: g.voice === 3 || g.voice === 2 && g.bar >= 19 && g.bar <= 22, seed });
            const count = parallels(now).length;
            if (count < fewest) { fewest = count; best = now[g.voice]; }
        }
        lines[g.voice] = best;
    }

    const s = new Sheet({ title: 'Stairwell', subtitle: 'Fugue', key, time, tempo: 76, parts: ['Organ', { name: 'Pedal', instrument: 'organ', clefs: ['bass'] }] });
    lines.forEach((l, v) => s.put(v === 3 ? 'Pedal' : 'Organ', l, v === 3 ? {} : { staff: v === 2 ? 1 : 0, voice: v === 1 ? 1 : 0 }));
    s.dynamics('*', '1 mf; 11 mp; 15 mf; 19 p; 23 mf; 29 f; 34 ff').words('Organ', 34, 'broadly').words('Organ', 36, 'rit.');
    return s.score();
}
