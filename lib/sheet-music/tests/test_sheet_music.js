// Parts, pages, a reduction and practice tracks out of finished pieces. Nothing is played.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { Sheet, line } from '/lib/compose/index.js';
import { assembly, harbourBeforeRain, wrongUmbrella } from '/lib/compose/pieces/index.js';
import { gathered, handed, paged, partFor, partsOf, pianoReduction, playable, practiceTrack, printed } from '../index.js';

const S = bro.score;
/** Whole bars, ties that lead somewhere, and nothing the instrument does not have. */
function sound(score, name) {
    eq(score.check().map((f) => f.text), [], `${name}: every bar is full`);
    eq(score.checkRange().filter((f) => f.severity === 'error').map((f) => f.text), [], `${name}: every note is on the instrument`);
}
const notesOf = (score) => [...score.events(0)].flatMap((x) => x.event.notes.map((n) => S.midiOf(n)));

await test('a part for each player', () => {
    for (const piece of [assembly(), wrongUmbrella()]) for (const p of partsOf(piece)) { eq(p.score.parts.length, 1); eq(p.score.bars.length, piece.bars.length); sound(p.score, p.name); }
    const viola = partFor(assembly(), 'Viola');
    eq(viola.score.parts[0].clefs[0], 'alto');
    check([...viola.score.events(0)].some((x) => (x.event.ornaments || []).some((o) => o === 'upbow' || o === 'downbow')), 'bows are written in');
    throws(() => partFor(assembly(), 'Tuba'), /there is no part/);
});

await test('for another instrument, in its key', () => {
    const p = partFor(assembly(), 'Violin II', { for: 'Clarinet' });
    sound(p.score, p.name);
    eq(p.instrument, 'clarinet');
    eq(p.score.parts[0].transpose.semitones, -2);
    // Three flats as it sounds, one as a clarinet reads it.
    check(/<fifths>-1<\/fifths>/.test(p.score.encode('musicxml')), 'written a tone higher');
    throws(() => partFor(assembly(), 'Viola', { for: 'kazoo' }), /no instrument/);
});

await test('clefs change where a line is high', () => {
    const s = new Sheet({ bars: 8, parts: ['Cello'] }).put('Cello', line('C2:4 G2 C3 G2').times(3)).put('Cello', line('E5:4 F5 G5 E5').times(4), { bar: 4 }).put('Cello', line('C2:1'), { bar: 8 }).score(), { score } = partFor(s, 0);
    eq(score.parts[0].clefs, ['bass']);
    eq(score.parts[0].bars.map((b) => b.clefs.map((c) => c.clef).join()), ['', '', '', 'treble', '', '', '', 'bass']);
});

await test('one player, one line; and phrases that lie outside are moved whole', () => {
    const s = new Sheet({ bars: 4, parts: ['Flute'] }).put('Flute', line('C5+E5:2 D5+F5 | r:1 | C3:4 D3 E3:2 | r:1')).score(), { score, changes } = playable(s, 0);
    sound(score, 'Flute');
    eq(notesOf(score), [76, 77, 72, 74, 76], 'two octaves up, where a flute is heard');
    eq(changes.map((c) => c.rule).filter((r, i, l) => l.indexOf(r) === i), ['one-note', 'octave']);
});

await test('a hand is so wide and no wider', () => {
    const s = new Sheet({ bars: 1, parts: ['Piano'] }).put('Piano', line('C4+G4+E5+C6:1')).put('Piano', line('C2+G2+E3+C4:1'), { staff: 1 }).score(), { score } = playable(s, 0, { span: 12 });
    for (const x of score.events(0)) { const m = x.event.notes.map((n) => S.midiOf(n)); check(Math.max(...m) - Math.min(...m) <= 12, `${m} in one hand`); }
    // The tune and the bass stay where they are.
    check(notesOf(score).includes(84) && notesOf(score).includes(36), 'the outer notes are kept');
});

await test('rests of many bars are one, and what must be seen stops them', () => {
    const s = new Sheet({ bars: 14, parts: ['Oboe'] }).put('Oboe', line('C5:1')).put('Oboe', line('D5:1'), { bar: 14 }).about(8, { rehearsal: 'A' }).score(), g = gathered(s);
    eq(g.rests, [{ bar: 1, count: 6 }, { bar: 2, count: 6 }]);
    eq(g.score.bars.map((b) => b.number), [1, 2, 8, 14]);
});

await test('pages turn in rests', () => {
    // Eighths without end, but for a bar's rest after every seven.
    const eight = line('C4:8 D4 E4 F4 G4 A4 B4 C5').times(7).then(line('r:1')), s = new Sheet({ title: 'Perpetual', tempo: 96, bars: 240, parts: ['Violin'] }).put('Violin', eight.times(30)).score();
    const p = paged(partFor(s, 0), { facing: false });
    check(p.count > 2, `${p.count} pages`);
    eq(p.turns.length, p.count - 1);
    for (const t of p.turns) check(t.ok && t.seconds >= 1.8, `page ${t.after} is turned in ${t.seconds} s`);
    check(p.svg(1).includes('Violin'), 'the player is named on every page');
    eq(paged(partFor(s, 0)).turns.map((t) => t.after).filter((n) => n % 2), [], 'only right-hand pages are turned');
    // And where nobody rests it is said.
    const never = new Sheet({ tempo: 96, bars: 160, parts: ['Violin'] }).put('Violin', line('C4:8 D4 E4 F4 G4 A4 B4 C5').times(160)).score(), q = paged(partFor(never, 0), { facing: false });
    check(q.findings.length === q.turns.length && q.turns.length > 0, 'a turn without a rest is found');
    check(q.svg(0).includes('V.S.'), 'and marked');
});

await test('an orchestra part, printed', () => {
    const p = paged(partFor(harbourBeforeRain(), 0)), bytes = printed(p);
    check(p.rests.length > 0, 'it counts rests');
    eq(String.fromCharCode(...bytes.slice(0, 5)), '%PDF-');
});

await test('a piano reduction two hands can play', () => {
    for (const piece of [assembly(), wrongUmbrella(), harbourBeforeRain()]) {
        const r = pianoReduction(piece), { score } = r;
        sound(score, piece.title);
        eq(score.bars.length, piece.bars.length);
        for (const x of score.events(0)) {
            const m = x.event.notes.map((n) => S.midiOf(n));
            check(m.length <= 5 && (m.length < 2 || Math.max(...m) - Math.min(...m) <= 14), `${piece.title}, bar ${x.bar + 1}: ${m} in one hand`);
        }
    }
    const { score } = pianoReduction(assembly()), first = [...score.events(0)].filter((x) => x.voice === 0 && x.bar === 0).map((x) => Math.max(...x.event.notes.map((n) => S.midiOf(n))));
    eq(first, [72, 74, 75, 79, 77], 'the tune is on top');
});

await test('fingers', () => {
    const s = handed(new Sheet({ bars: 2, parts: ['Piano'] }).put('Piano', line('C4:8 D4 E4 F4 G4 A4 B4 C5 | C5:1')).score(), 0);
    eq([...s.events(0)].filter((x) => x.voice === 0).slice(0, 8).map((x) => x.event.fingering[0]), [1, 2, 3, 1, 2, 3, 4, 5]);
});

await test('a track to play along with', () => {
    const piece = assembly(), t = practiceTrack(piece, 'Viola', { from: 9, to: 10, tempo: [0.5, 1], sampleRate: 24000 }), beat = 60 / 138;
    eq(t.passes.map((p) => p.tempo), [0.5, 1]);
    near(t.passes[0].music, 4 * beat * 2, 0.02, 'a bar is counted at half the speed');
    near(t.passes[1].music - t.passes[1].at, 4 * beat, 0.02, 'and at the whole');
    near(t.passes[0].bars[1].at - t.passes[0].bars[0].at, 4 * beat * 2, 0.03, 'the bars are twice as long');
    eq(t.passes[0].bars.map((b) => b.number), [9, 10]);
    check(t.samples.every(Number.isFinite), 'every sample is a number');
    // Sound against sound, over the first bar of the music.
    const power = (x) => { const a = Math.round(x.passes[0].music * 24000) * 2, z = a + Math.round(beat * 8 * 24000) * 2; let sum = 0; for (let i = a; i < z; i++) sum += x.samples[i] ** 2; return sum / (z - a); }, one = (own) => power(practiceTrack(piece, 'Viola', { from: 9, to: 9, tempo: 0.5, sampleRate: 24000, own }));
    const only = one('only'), none = one('none');
    check(only > 0 && none > 0, 'both are heard');
    check(only > none * 2, `one's own part ${only.toExponential(2)}, the others ${none.toExponential(2)}`);
    throws(() => practiceTrack(piece, 'Viola', { from: 99 }), /no bar 99/);
    throws(() => practiceTrack(piece, 'Viola', { hand: 'left' }), /two staves/);
});

done('sheet-music');
