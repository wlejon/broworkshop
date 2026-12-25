// lib/compose: lines, sheets, harmony, melody, orchestration, playing, review. No sound is made.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import {
    Sheet, balance, breathe, carry, chords, contour, counter, doubled, figure, fit, hands, harmonise, interpret, lead, line, mark, parallels, placed, plan, progress, report, review, sing, strike, suits, suspend, vary, whoFor,
} from '../index.js';

const S = bro.score;
const show = (l) => l.notes.map((n) => `${n.notes.map((p) => S.pitchName(p)).join('+')}:${n.length}`).join(' ');
const voice = (score, part, bar, v) => score.parts[part].bars[bar].voices[v || 0].map((e) => `${e.notes.map((n) => S.pitchName(n) + (n.tie ? '~' : '')).join('+') || 'r'}:${e.length}`).join(' ');
const rules = (list) => new Set(list.map((f) => f.rule));

test('a line: lengths stick, bars are counted', () => {
    const l = line('(D5:4. E5:8) F#5+A5:2* | r:4 G5:2.@trill', { time: '4/4' });
    eq(show(l), 'D5:3/8 E5:1/8 F#5+A5:1/2 G5:3/4');
    eq(String(l.span), '2');
    eq([l.notes[0].open, l.notes[1].close, l.notes[2].articulations, l.notes[3].ornaments], [1, 1, ['staccato'], ['trill']]);
    eq(String(line('C4:2.+2. | E4:2.', { time: '3/4' }).span), '9/4');
    throws(() => line('C4:4 D4 | E4:2.', { time: '3/4' }), /bar 1/);
    throws(() => line('H4:4'), /not understood/);
});

test('lines turned about', () => {
    const l = line('C4:4 E4 G4:2');
    eq(show(l.up('M2')), 'D4:1/4 F#4:1/4 A4:1/2');
    eq(show(l.along('C', 1)), 'D4:1/4 F4:1/4 A4:1/2');
    eq(show(l.mirror('C')), 'C4:1/4 A3:1/4 F3:1/2');
    eq(show(l.backwards()), 'G4:1/2 E4:1/4 C4:1/4');
    eq(show(l.stretch('1/2')), 'C4:1/8 E4:1/8 G4:1/4');
    eq(show(l.cut('1/8', '3/4')), 'C4:1/8 E4:1/4 G4:1/4');
    eq(show(doubled(l.cut(0, '1/4'))), 'C4+C5:1/4');
    eq(show(strike(line('C4:2 D4:2'), 'x - . x')), 'C4:1/4 C4:1/8 D4:1/4 D4:1/8');
    eq(l.words('Glo- ri- a').notes[1].lyrics, [{ verse: 1, text: 'ri', hyphen: true }]);
});

test('a sheet: ties over the line, rests, triplets, two staves, an upbeat', () => {
    const s = new Sheet({ parts: ['Piano'], upbeat: '1/4' });
    s.put(0, line('G4:4'), { bar: 0 }).put(0, line('C5:2. E5:2')).put(0, line('C3:8t D3 E3 F3:4'), { staff: 1, bar: 2 });
    const score = s.score();
    eq(score.check(), []);
    eq(voice(score, 0, 0), 'G4:1/4');
    eq(voice(score, 0, 1), 'C5:3/4 E5~:1/4');
    eq(voice(score, 0, 2).split(' ')[0], 'E5:1/4');
    eq(voice(score, 0, 2, 4).split(' ').slice(0, 4), ['C3:1/12', 'D3:1/12', 'E3:1/12', 'F3:1/4']);
    const marked = new Sheet({ parts: ['Violin'] }).put(0, line('C5:1 D5:1 E5:1')).dynamics(0, '1 p; 1.3 < 3; 3 f').score();
    eq(marked.parts[0].bars[0].marks.map((m) => m.kind), ['dynamic', 'wedge']);
    eq(marked.parts[0].bars[0].marks[1].end.bar, 1);
    throws(() => new Sheet({ parts: ['Violin'] }).put('Viola', line('C4')), /no part/);
});

test('harmony: names, numerals, progressions with an end', () => {
    const h = chords('C G/B:3 | ii6 V7 | %', { key: 'C' });
    eq(h.map((c) => c.chord.text), ['C', 'G/B', 'Dm/F', 'G7', 'Dm/F', 'G7']);
    eq(h.slice(0, 3).map((c) => String(c.at)), ['0', '1/4', '1']);
    for (const key of ['D', 'G minor']) for (const cadence of ['perfect', 'half', 'plagal', 'deceptive', 'imperfect']) {
        const p = progress({ key, count: 8, cadence, seed: 3, colour: 0.6 });
        eq(p.length, 8);
        check(/^[Ii]$/.test(p[0].roman), 'from the tonic');
        check({ perfect: /^[Ii]$/, half: /^V$/, plagal: /^[Ii]$/, deceptive: /^(vi|VI)$/, imperfect: /^[Ii]$/ }[cadence].test(p[7].roman), `${key} ${cadence}: ${p[7].roman}`);
    }
    eq(progress({ seed: 5 }).map((c) => c.roman), progress({ seed: 5 }).map((c) => c.roman));
    const tune = line('E4:2 G4 | A4 F4 | D4 G4 | C4:1', { time: '4/4' }), own = harmonise(tune, { key: 'C' });
    eq(own.length, 4);
    check(/^V/.test(own[2].roman) && own[3].roman === 'I', `the end of ${own.map((c) => c.roman)}`);
});

test('voices without parallels', () => {
    for (let seed = 1; seed <= 6; seed++) {
        const key = seed % 2 ? 'F' : 'E minor', harmony = progress({ key, seed, count: 8, length: '1/2', colour: 0.4 }), parts = ['Violin', 'Viola', 'Cello'];
        const s = new Sheet({ key, parts });
        lead(harmony, { key, ranges: [['A4', 'G5'], ['E3', 'A4'], ['C2', 'D4']] }).forEach((l, i) => s.put(i, l));
        eq(s.score().checkVoices({ style: 'loose' }).filter((f) => f.severity === 'error').map((f) => f.text), [], `seed ${seed}`);
    }
    const together = parallels([line('G4:2 A4 r B4 C5'), line('C4:2 D4 E4 E4 F4')]);
    eq(together.map((x) => [String(x.time), x.interval]), [['1/2', 'fifth'], ['2', 'fifth']]);
    // A bass and a tune in step: the bass has to go the other way.
    const tune = line('G4:2 A4 B4 C5'), [low] = lead(chords('C:1 Dm:1 | G:1 C:1'), { melody: tune, ranges: [['C2', 'D4']], key: 'C' });
    eq(parallels([tune, low]), []);
    // What a check forbids is not taken again.
    const harmony = chords('C | F | G | C'), first = lead(harmony, { key: 'C' });
    let asked = 0;
    const other = lead(harmony, { key: 'C', check: () => (asked++ ? [] : [harmony[1].at]) });
    eq(asked, 2);
    check(show(first[0].then(...first)) !== show(other[0].then(...other)), 'another way is found');
    eq(show(suspend(line('F4:2 E4:2'))), 'F4:3/4 E4:1/4');
});

test('melody: fitted, varied, sung, answered', () => {
    const harmony = chords('C | F | G7 | C');
    eq(show(fit(line('B4:2 D5'), harmony.slice(0, 1), { key: 'C' })).split(' ').every((n) => /^[CEG]\d/.test(n)), true);
    const idea = line('G4:4. A4:8 G4:4 E4');
    for (let seed = 1; seed < 8; seed++) eq(String(vary(idea, 'C', seed).span), '1');
    const tune = sing({ key: 'C', harmony, ideas: [idea, idea, idea.mirror('C'), line('D5:4 E5 C5:2')], energy: [0.3, 0.6, 0.9, 0.3], low: 'C4', high: 'A5' }), about = contour(tune);
    eq(String(tune.span), '4');
    eq(S.pitchName(tune.notes[tune.notes.length - 1].notes[0])[0], 'C');
    check(about.high <= S.midiOf(S.pitch('B5')) && about.low >= S.midiOf(S.pitch('A3')), `within reach: ${show(tune)}`);
    const against = counter(tune, harmony, { low: 'C3', high: 'C4', step: '1/2' });
    eq(String(against.span), '4');
    check(against.notes.length > 2, 'it moves');
});

test('figures', () => {
    const h = hands(chords('C | G'), { low: 'E3', high: 'G4', bass: ['C2', 'C3'] }), l = figure(h, 'broken');
    eq(l.notes.length, 16);
    eq(String(l.span), '2');
    check(h.every((x) => x.upper.length === 3), 'three notes in the hand');
    eq(figure(h, '0 - 12* .', { unit: '1/4' }).notes.map((n) => `${n.notes.length}:${n.length}`), ['1:1/2', '2:1/4', '1:1/2', '2:1/4']);
});

test('who plays what', () => {
    const low = line('C2:1 G2 C3');
    eq(whoFor(low, ['Flute', 'Cello'])[0].instrument, 'Cello');
    check(!suits(low, 'Flute').inRange, 'no flute plays that');
    check(suits(placed(low, 'Flute'), 'Flute').inRange, 'but higher it does');
    check(carry('flute', 'C4') < carry('flute', 'C7') && carry('trumpet', 'A5') > carry('flute', 'A5'), 'a low flute is lost, a trumpet never');
    const marked = breathe(line('C5:4 D5 E5:2').times(12), 'Flute', 60);
    check(marked.notes.some((n) => (n.ornaments || []).includes('breath')), 'breaths are marked');
    const s = new Sheet({ parts: ['Flute', 'Trumpet'] }).put(0, line('E4:1 E4')).put(1, line('C4:1 C4')).score();
    check(balance(s)[0].covered > 0, 'a trumpet covers a low flute');
});

test('plans', () => {
    const p = plan({ form: 'ABa', key: 'E minor', phrase: 8, coda: 4 });
    eq([p.bars, p.energy.length, p.sections.map((s) => s.key)], [28, 28, ['E minor', 'G major', 'E minor', 'E minor']]);
    eq(p.sections[1].phrases[0].cadence, 'half');
    eq(p.sections[2].again, 1);
    check(p.phrases.every((x) => x.parts.reduce((a, b) => a + b.bars, 0) === x.bars), 'phrases are full');
    check(p.energy.every((e) => e >= 0 && e <= 1) && p.energy.indexOf(Math.max(...p.energy)) > 12, 'one summit, late');
});

test('marks and playing', () => {
    const s = new Sheet({ parts: ['Flute', 'Cello'] }).put(0, line('(C5:4 D5 E5 F5 | G5:2.) r:4').times(8)).put(1, line('C3:1 G2:1').times(8)).score(), m = mark(s);
    check(m.parts[0].bars.some((b) => b.marks.some((x) => x.kind === 'dynamic')) && !s.parts[0].bars.some((b) => b.marks.length), 'marked in a copy');
    eq(m.check(), []);
    const plain = m.perform({ seed: 2 }), played = interpret(m, { seed: 2, rubato: 1 });
    eq(played.notes.length, plain.notes.length);
    check(played.phrases.length >= 4, `phrases: ${played.phrases.length}`);
    check(played.duration > plain.duration, 'time gives');
    for (let q = 0; q < played.quarters; q += 0.25) check(played.timeAt(q + 0.25) > played.timeAt(q), `time goes on at ${q}`);
    const still = interpret(m, { seed: 2, rubato: 0, air: 0, voicing: 0 });
    near(still.duration, plain.duration, 1e-6);
});

test('review: what is dull', () => {
    const s = new Sheet({ parts: ['Violin'] }).put(0, line('C5:4 C5 C5 C5').times(8)).score(), found = review(s), r = rules(found);
    for (const rule of ['narrow-melody', 'repeated-notes', 'even-rhythm', 'same-rhythm', 'same-bar', 'no-dynamics', 'static-harmony']) check(r.has(rule), `${rule} is among ${[...r]}`);
    check(found.every((f) => f.text && f.why && f.try && ['error', 'warning', 'hint'].includes(f.severity)), 'each says what, why and what to do');
    check(!rules(review(s, { allow: ['even-rhythm'] })).has('even-rhythm'), 'what is allowed is left out');
    check(report(found).includes('narrow-melody'), 'as text');
    eq([...rules(review(new Sheet({ parts: ['Violin'] }).score()))], ['empty']);
});

test('review: what is wrong', () => {
    const s = new Sheet({ parts: ['Violin', 'Viola'] }).put(0, line('G4:2 A4 | B4 C5')).put(1, line('C4:2 D4 | E4 F4')).score();
    check(review(s).some((f) => f.rule === 'parallel-fifths' && f.severity === 'error'), 'fifths');
    const low = new Sheet({ parts: ['Flute'] }).put(0, line('C3:1 C3')).score(), range = review(low).filter((f) => f.rule === 'range');
    eq([range.length, range[0].count, range[0].severity], [1, 2, 'error']);
    const mud = new Sheet({ parts: ['Piano'] }).put(0, line('C2+D2:1'), { staff: 1 }).score();
    check(rules(review(mud)).has('low-and-close'), 'mud');
    const pedal = new Sheet({ parts: ['Violin', 'Cello'] }).put(0, line('E5:2 F5 | G5 D5').times(4)).put(1, line('C3:1').times(8)).score();
    check(rules(review(pedal)).has('static-bass'), 'a bass that stays');
});

done('lib/compose');
