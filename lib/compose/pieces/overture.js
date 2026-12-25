// Harbour Before Rain — an overture for orchestra, a sonata in C minor that ends in
// the major. The slow opening has the first theme at half speed in the basses; the
// clarinet's theme comes home in the light; the first has the last word.

import { Line, Sheet, chords, drums, figure, fit, hands, joined, lead, line, rekey, sonata, strike } from '../index.js';

const S = bro.score, time = '4/4', key = 'C minor';
const LOW = [['G3', 'C5'], ['C3', 'G4'], ['E2', 'C4']];
export const FIRST = line('C5:4.> G4:8 C5 D5 Eb5:4', { time });
export const SECOND = line(`(G4:2. Ab4:4 | Bb4:2 Eb5) | (C5:2. Bb4:4 | Ab4:2 F4) | (G4:2. Bb4:4 | Eb5:2 D5:4 C5) | (C5:4 A4 C5 Eb5 | D5:2 Bb4) |
    (G4:2. Ab4:4 | Bb4:2 Eb5) | (C5:2. Bb4:4 | Ab4:2 F4) | (Bb4:2. G5:4 | F5:4 Eb5 C5 Ab4) | (Bb4:2 D5:4 F5 | Eb5:1)`, { time });
export const PLAN = sonata({ key, intro: 8, first: 16, bridge: 8, second: 16, closing: 8, development: 24, retransition: 8, coda: 16, brighten: true });
const PARTS = ['Flute', 'Oboe', 'Clarinet', 'Bassoon', 'Horn', 'Trumpet', 'Trombone', 'Timpani', { name: 'Percussion', instrument: 'drums' }, { name: 'Violin I', instrument: 'violin' }, { name: 'Violin II', instrument: 'violin' }, 'Viola', 'Cello', 'Double Bass'];

export function harbourBeforeRain() {
    const s = new Sheet({ title: 'Harbour Before Rain', subtitle: 'Overture', key, time, tempo: 60, parts: PARTS, bars: PLAN.bars });
    const at = (name) => PLAN.at(name).from;
    const give = (bar, l, names) => { for (const name of names.split(', ')) { const [, part, move] = /^(.*?)(?: (-?P\d+))?$/.exec(name); s.put(part, move ? l.up(move) : l, { bar }); } };
    /** The three lower voices under a tune: struck by the strings, and held by whom `holds` names, one for each voice. */
    const under = (bar, tune, harmony, k, strokes, low, holds) => {
        const lines = lead(harmony, { melody: tune, ranges: LOW, key: k }), air = (l) => l.cut(0, l.span.sub(S.fraction(1, 8)));
        ['Violin II', 'Viola', 'Cello'].forEach((name, i) => s.put(name, strike(lines[i], i === 2 ? low : strokes), { bar }));
        s.put('Double Bass', strike(lines[2], low).up('-P8'), { bar });
        (holds || []).forEach((name, i) => { if (name) give(bar, air(lines[i]), name); });
        return lines;
    };
    /** Timpani in C and G, where the chord has one of them. */
    const drum = (bar, harmony, pattern, roll) => {
        const notes = [];
        for (const h of harmony) {
            const names = S.chordNotes(h.chord).map((n) => n.step + n.alter), p = names.includes('C0') ? 'C3' : names.includes('G0') ? 'G2' : null;
            if (p) notes.push({ at: h.at, length: h.length, notes: [S.pitch(p)] });
        }
        const l = new Line(notes, harmony[harmony.length - 1].at.add(harmony[harmony.length - 1].length));
        s.put('Timpani', roll ? l.map(() => ({ tremolo: 3 })) : strike(l, pattern), { bar });
    };
    /** The first theme's bar on a chord, from its root at or over a pitch. */
    const call = (h, from, k) => {
        const root = h.chord.root;
        let octave = 0;
        while (S.midiOf({ step: root.step, alter: root.alter, octave }) < S.midiOf(S.pitch(from))) octave++;
        const steps = octave * 7 + 'CDEFGAB'.indexOf(root.step) - 35;
        return fit(FIRST.along(k, steps), [Object.assign({}, h, { at: S.fraction(0) })], { key: k });
    };

    const theme = FIRST.then(line(`D5:4 C5 G4:2 | C5:4.> Ab4:8 C5 D5 Eb5:4 | F5:4 Eb5:8 D5 C5:2 | F5:4.> C5:8 F5 G5 Ab5:4 | G5:4 F5:8 Eb5 C5:2 | F5:8 Eb5 D5 C5 B4:4 D5 | G4:2 r`, { time }));
    const close = line('F5:4.> C5:8 F5 G5 Ab5:4 | G5:4 C6 Eb6 D6 | B5:4 G5:8 A5 B5:4 D6 | C6:4* r C5* r', { time });
    const short = theme.cut(0, 4).then(close), minor = 'Cm | Cm | Ab | Fm', end = 'Fm | Cm/G | G7 | Cm', major = 'I | I | vi | IV | IV | I64 | V7 | I';
    const second = 'I | I6 | IV | V7 | iii | vi | V7/V | V7 | I | I6 | IV | V7 | I6 | IV | V7 | I';
    const chop = 'x* . x* x* . x* x* .', beat = 'x> . . x* x* . x* .', hits = 'x> . . . x> . . .';

    // ---- slow: the theme at half speed, far down
    const dark = chords('Cm | Cm | Fm/C | Cm | Ab | Fm | G | G', { key }), slow = theme.cut(0, 2).stretch(2).up('-P15');
    give(1, slow, 'Cello, Bassoon');
    give(3, line('r:1 | r:2 (G4:4 Bb4 | C5:1)', { time }), 'Oboe');
    s.put('Cello', line('Ab2:1 F2 G2:1 G2:2. r:4'), { bar: 5 }).put('Double Bass', line('C2:1 C2 C2 C2 Ab1 F1 G1 G1:2. r:4'), { bar: 1 });
    const veil = lead(dark, { ranges: [['C4', 'C5'], ['G3', 'G4'], ['C3', 'C4']], key });
    ['Violin I', 'Violin II', 'Viola'].forEach((name, i) => s.put(name, veil[i].cut(0, '31/4'), { bar: 1 }));
    give(5, line('(C5:2. Eb5:4 | F5:2 Ab4) | (G4:2 B4:4 D5 | F5:2.) r:4', { time }), 'Clarinet');
    s.put('Horn', line('G3:1 G3:2. r:4'), { bar: 7 });
    drum(7, chords('G | G', { key }), '', true);

    // ---- the first theme, by the strings, then by all
    const back = chords(`${minor} | ${end}`, { key }), f = at('first'), whole = chords(`${minor} | Fm | Cm/G | Dm7b5 G7 | G | ${minor} | ${end}`, { key }), long = theme.then(short);
    give(f, long, 'Violin I');
    under(f, long, whole, key, chop, beat);
    give(f + 8, short, 'Oboe, Flute');
    const tutti = lead(back, { melody: short, ranges: LOW, key }).map((l) => l.cut(0, '63/8'));
    s.put('Horn', tutti[0], { bar: f + 8 }).put('Clarinet', tutti[0], { bar: f + 8 }).put('Bassoon', tutti[2], { bar: f + 8 });
    s.put('Trumpet', line('G4:4* r G4* r | G4:4* r C5* r'), { bar: f + 14 });
    drum(f + 8, back, hits);

    // ---- the bridge: its first bar, handed about, out of the key
    const over = chords('Cm | Bb7/D | Eb | F7 | Bb | Gm | F7 | Bb7', { key: 'Eb' }), b = at('bridge');
    over.forEach((h, i) => give(b + i, call(h, ['C5', 'Bb3', 'Eb5', 'F3', 'Bb4', 'G3', 'F5', 'Bb4'][i], 'Eb'), ['Violin I, Flute', 'Viola, Bassoon', 'Violin I, Oboe', 'Cello, Bassoon', 'Violin I, Flute', 'Viola, Clarinet', 'Violin I, Flute', 'Oboe, Clarinet'][i]));
    const [warm, , ground] = lead(over, { ranges: LOW, key: 'Eb' });
    s.put('Violin II', strike(warm, '. x* . x* . x* x* .'), { bar: b }).put('Double Bass', strike(ground, beat).up('-P8'), { bar: b }).put('Horn', warm.cut(0, '63/8'), { bar: b });

    // ---- the second theme: a clarinet over plucked strings, then the violins
    const song = (from, k, bright) => {
        const harmony = chords(second, { key: k }), tune = k === 'Eb' ? SECOND : rekey(SECOND, 'Eb', k);
        under(from, tune, harmony, k, bright ? '. x . x . x x .' : '. . x* . . . x* .', 'x* . . . x* . . .', bright ? ['Horn', '', 'Bassoon'] : ['', '', '']);
        give(from, tune.cut(0, 8), bright ? 'Violin I P8, Clarinet, Oboe' : 'Clarinet');
        give(from + 8, tune.cut(8, 16), bright ? 'Violin I P8, Flute P8, Trumpet' : 'Violin I P8, Oboe');
        // Whoever has no tune answers at the ends of its phrases.
        if (!bright) for (const i of [3, 7]) give(from + i, figure(hands([harmony[i]].map((h) => Object.assign({}, h, { at: S.fraction(0) })), { low: 'D5', high: 'F6', bass: ['Bb3', 'Bb4'] }), '. . . . 1 2 3 .'), 'Flute');
    };
    song(at('second'), 'Eb', false);

    // ---- closing: the first theme in the major
    const c = at('closing'), sunny = rekey(short, key, 'Eb');
    give(c, sunny, 'Violin I, Flute, Oboe');
    under(c, sunny, chords(major, { key: 'Eb' }), 'Eb', chop, beat, ['Horn, Clarinet', 'Trombone', 'Bassoon']);

    // ---- the development: one bar of it through three keys, up to the summit
    const d = at('development');
    const parts = [
        [chords('Fm | C7/E | Fm | Db | Bbm | Eb7 | Ab | C7', { key: 'F minor' }), 'F minor', ['Cello, Bassoon', 'Viola, Clarinet', 'Violin I, Oboe', 'Cello, Bassoon', 'Viola, Clarinet', 'Violin I, Oboe', 'Violin I, Flute', 'Violin I, Flute'], ['F2', 'C4', 'F4', 'Db3', 'Bb3', 'Eb5', 'Ab4', 'C5']],
        [chords('Bbm | F7/A | Bbm | Gb | Ebm | Ab7 | Db | F7', { key: 'Bb minor' }), 'Bb minor', ['Horn', 'Oboe', 'Horn', 'Clarinet', 'Violin I', 'Viola', 'Violin I', 'Violin I, Oboe'], ['Bb3', 'F5', 'Bb3', 'Gb4', 'Eb5', 'Ab3', 'Db5', 'F5']],
        [chords('Db | Ab/C | Bbm | Fm | Ab | F#dim7 | Cm/G | G', { key }), key, ['Violin I, Flute', 'Violin I, Flute', 'Violin I, Flute, Oboe', 'Violin I, Flute, Oboe', 'Violin I, Flute, Oboe', 'Violin I, Flute, Oboe', 'Violin I, Flute, Oboe, Clarinet', 'Violin I, Flute, Oboe, Clarinet'], ['Db5', 'Ab4', 'Bb4', 'F5', 'Ab5', 'F#5', 'C6', 'G5']],
    ];
    parts.forEach(([harmony, k, who, from], n) => {
        const bar = d + n * 8, [upper, middle, low] = lead(harmony, { ranges: LOW, key: k }), quick = ['. x* x* . . x* x* .', '. . x . . . x .', 'x> x x x x> x x .'][n];
        harmony.forEach((h, i) => give(bar + i, call(h, from[i], k), who[i]));
        // A part that has the theme leaves the crowd for that bar.
        const crowd = (name, l) => { for (let i = 0; i < 8; i++) if (!who[i].split(', ').includes(name)) s.put(name, l.cut(i, i + 1), { bar: bar + i }); };
        crowd('Violin II', strike(upper, quick));
        crowd('Viola', strike(middle, quick));
        crowd('Cello', strike(low, n === 1 ? 'x . . . x . . .' : beat));
        s.put('Double Bass', strike(low, n === 1 ? 'x . . . . . . .' : beat).up('-P8'), { bar });
        if (n === 2) { s.put('Horn', upper.cut(0, '63/8'), { bar }).put('Trombone', middle.cut(0, '63/8'), { bar }).put('Bassoon', low.cut(0, '63/8'), { bar }).put('Trumpet', strike(upper, 'x> . . . x> . x> .').cut(4, 8), { bar: bar + 4 }); drum(bar, harmony, hits); }
    });

    // ---- waiting on the dominant
    const w = at('retransition'), wait = chords('G | G | Cm/G | G7 | Cm/G | G7 | G7 | G7', { key }), [a1, a2] = lead(wait, { ranges: LOW, key });
    s.put('Violin II', strike(a1, 'x x x x x x x .'), { bar: w }).put('Viola', strike(a2, 'x x x x x x x .'), { bar: w });
    s.put('Cello', line('G2:1').times(7).then(line('G2:2. r:4')), { bar: w }).put('Double Bass', line('G1:1').times(7).then(line('G1:2. r:4')), { bar: w });
    ['Horn', 'Clarinet', 'Horn', 'Oboe', 'Horn', 'Flute'].forEach((name, i) => give(w + i, line(i < 4 ? 'r:4 G4:4. D4:8 G4:4' : 'r:2 G4:4. D4:8', { time }).up(['P1', 'P1', 'P1', 'P8', 'P1', 'P8'][i]), name));
    s.put('Violin I', line('(G4:8 A4 B4 C5 D5 Eb5 F5 F#5 | G5:2.>) r:4', { time }), { bar: w + 6 });
    drum(w + 4, chords('Cm/G | G7 | G7 | G7', { key }), '', true);

    // ---- all of it again, and at home
    const again = at('first again');
    give(again, short, 'Violin I, Flute, Oboe, Clarinet');
    under(again, short, back, key, chop, beat, ['Horn', 'Trombone', 'Bassoon']);
    drum(again, back, hits);
    s.put('Trumpet', line('G4:4.> G4:8 G4:4 r | r:1 | C5:4.> C5:8 C5:4 r | r:1 | C5:4.> C5:8 C5:4 r | r:1 | G4:4* r G4* G4* | C5:4* r C5* r', { time }), { bar: again });
    const turn = chords('Cm | Ab | Dm7b5 | G7', { key }), t = at('bridge again'), [t1, t2, t3] = lead(turn, { ranges: LOW, key });
    turn.forEach((h, i) => give(t + i, call(h, ['C5', 'Ab3', 'D5', 'G3'][i], key), ['Violin I, Oboe', 'Viola, Clarinet', 'Violin I, Flute', 'Cello, Bassoon'][i]));
    s.put('Violin II', strike(t1, chop), { bar: t }).put('Horn', t2.cut(0, '31/8'), { bar: t }).put('Double Bass', strike(t3, beat).up('-P8'), { bar: t });
    song(at('second again'), 'C', true);

    const z = at('coda'), light = rekey(short, key, 'C'), last = line(`C5:4.> G4:8 C5 D5 E5:4 | F5:4.> C5:8 F5 G5 A5:4 | G5:4 C6 E6 D6 | D6:4 B5 G5 B5 | C6:4* r G5* r | E5:4* r C5* r | C5:4.> G4:8 C5:4* r | C5:1>@fermata`, { time });
    const finish = joined(chords(major, { key: 'C' }), chords('I | IV | I64 | V7 | I | I | I | I', { key: 'C' })), all = light.then(last);
    give(z, all, 'Violin I, Flute, Oboe');
    const lines = lead(finish, { melody: all, ranges: LOW, key: 'C' }), shape = (l, pattern) => strike(l.cut(0, 12), pattern).then(strike(l.cut(12, 14), 'x* . . . x* . . .'), strike(l.cut(14, 15), 'x> - - x x* . . .'), strike(l.cut(15, 16), 'x> - - - - - - -'));
    [['Violin II', 0, chop], ['Clarinet', 0, 'x> - - . x> - - .'], ['Horn', 0, 'x> - - . x> - - .'], ['Viola', 1, chop], ['Trombone', 1, 'x> - - . x> - - .'], ['Cello', 2, beat], ['Bassoon', 2, beat]].forEach(([name, i, pattern]) => s.put(name, shape(lines[i], pattern), { bar: z }));
    s.put('Double Bass', shape(lines[2], beat).up('-P8'), { bar: z });
    s.put('Trumpet', line('G4:4.> G4:8 C5 D5 E5:4 | r:1 | r:1 | r:1 | C5:4* r C5* r | C5:4* r E5* r | C5:4.> G4:8 C5:4* r | E5:1>', { time }), { bar: z + 8 });
    drum(z, finish.slice(0, 14), hits);
    s.put('Timpani', line('C3:4.> G2:8 C3:4* r | C3:1').map((n, i) => (i === 3 ? { tremolo: 3 } : {})), { bar: z + 14 });

    // ---- cymbals and the big drum, seldom
    const crash = drums({ crash: 'X . . .', 'bass drum': 'X . x .' }, { unit: '1/4' });
    for (const bar of [d + 16, d + 20, again, z, z + 8, z + 15]) s.put('Percussion', crash, { bar });

    s.about(f, { tempo: 144, rehearsal: 'A' }).about(at('second'), { key: 'Eb', rehearsal: 'B' }).about(d, { key, rehearsal: 'C' }).about(again, { rehearsal: 'D' }).about(at('second again'), { key: 'C', rehearsal: 'E' }).about(z, { rehearsal: 'F' });
    const n2 = at('second again');
    s.dynamics('*', `1 pp; 5 < 7; 7 mp; ${f} mf; ${f + 6} < ${f + 8}; ${f + 8} f; ${b + 4} > ${at('second')}; ${at('second')} p; ${c - 4} < ${c}; ${c} f; ${d} mp; ${d + 8} p; ${d + 12} < ${d + 16}; ${d + 16} f; ${d + 20} ff; ${w} mp; ${w + 2} > ${w + 4}; ${w + 4} pp; ${w + 5} < ${again}; ${again} ff; ${n2} mf; ${n2 + 8} f; ${z} ff; ${z + 14} fff`);
    s.words('Cello', 1, 'slow, from the depths').words('Violin I', f, 'quick').words('Clarinet', at('second'), 'singing').words('Violin II', at('second'), 'pizz.').words('Violin II', c, 'arco');
    return s.score();
}
