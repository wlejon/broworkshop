// A layered piece: what may follow what, layers by intensity, stingers in the chord. No sound is played.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { Sheet, chords, line } from '/lib/compose/index.js';
import { Director, checkGame, judge, layerAt, layered, prepare, rendered, report, staged, wayTo } from '../index.js';
import { walkPiece } from '../examples/walk.js';

const S = bro.score, piece = walkPiece(), BAR = piece.barQuarters * 60 / piece.tempo;

await test('the piece is data and whole', () => {
    eq(JSON.parse(JSON.stringify(piece)), piece);
    eq(piece.sections.map((s) => [s.name, s.bars]), [['walk', 8], ['view', 8], ['dusk', 8]]);
    const found = checkGame(piece);
    console.log(report(found));
    eq(found.filter((f) => f.severity !== 'hint'), []);
    for (const s of piece.sections) {
        const score = S.Score.fromJSON(s.score);
        eq(score.check(), []);
        eq(score.checkRange().filter((f) => f.severity === 'error').map((f) => f.text), []);
        console.log(`${s.name}\n${report(judge(score, { allow: ['open-end', 'no-close', 'always-all'], lead: 'Flute' }))}`);
    }
});

await test('stingers are of the chord', () => {
    for (const s of piece.stingers) for (const name of Object.keys(s.each)) {
        const tones = new Set(S.chordNotes(name).map((t) => S.midiOf(Object.assign({ octave: 4 }, t)) % 12)), { notes } = s.each[name];
        check(notes.length >= 2 && notes.every((n) => n.midi.every((m) => tones.has(m % 12))), `${s.name} over ${name}`);
    }
});

await test('layers by intensity', () => {
    const l = { from: 0.4, full: 0.6, until: 1 };
    eq([layerAt(l, 0.3), layerAt(l, 0.5), layerAt(l, 0.7), layerAt(l, 1)], [0, 0.5, 1, 1]);
    eq([layerAt({ from: 0, full: 0, until: 0.5 }, 0), layerAt({ from: 0, full: 0, until: 0.5 }, 0.9)], [1, 0]);
    const d = new Director(piece), first = d.until(0.01);
    eq(first.filter((e) => e.kind === 'layer' && e.gain > 0).map((e) => e.part), ['Harp'], 'at rest a harp');
    d.intensity = 1;
    const next = d.until(BAR * 2).filter((e) => e.kind === 'layer');
    eq(next.length, piece.layers.length - 1, 'all the others');
    check(next.every((e) => Math.abs(e.time - BAR) < 1e-6 && e.gain === 1), 'at the next bar line, once');
});

await test('sections change where they may', () => {
    const story = [{ at: BAR * 1.5, go: 'view' }, { at: BAR * 9.2, go: 'dusk' }], d = new Director(piece), events = staged(d, story, BAR * 30), sections = events.filter((e) => e.kind === 'section');
    eq(sections.slice(0, 3).map((e) => [e.section, Math.round(e.time / BAR * 1000) / 1000]), [['walk', 0], ['view', 4], ['dusk', 12]], 'after four bars, and after eight');
    check(events.every((e, i) => !i || e.time >= events[i - 1].time - 1e-9), 'in the order of time');
    for (let i = 1; i < sections.length; i++) {
        const { section, from, time } = sections[i], bars = Math.round((time - sections[i - 1].time) / BAR), was = piece.sections.find((s) => s.name === from);
        check(section === from ? bars === was.bars : was.exits.some((e) => e.to === section && e.at.includes(bars)), `${from} to ${section} after ${bars} bars`);
    }
    // Dusk leads only to walk, so the view is reached by way of it.
    eq(wayTo(piece, 'dusk', 'view'), ['walk', 'view']);
    const e = new Director(piece, { section: 'dusk' });
    e.until(0.1);
    e.go('view');
    eq(e.until(BAR * 8 + 0.1).filter((x) => x.kind === 'section').map((x) => x.section), ['walk', 'view']);
    throws(() => e.go('cave'), /cave/);
});

await test('left alone it goes on', () => {
    const sections = new Director(piece).until(BAR * 60).filter((e) => e.kind === 'section').map((e) => e.section);
    eq(sections.slice(0, 4), ['walk', 'walk', 'walk', 'view'], 'three times round, then on');
});

await test('a stinger comes at once and in tune', () => {
    const d = new Director(piece);
    d.until(BAR * 1.1);
    d.sting('found').sting('arrived');
    const events = d.until(BAR * 3).filter((e) => e.kind === 'sting'), beat = 60 / piece.tempo;
    eq(events.map((e) => e.name), ['found', 'arrived']);
    near(events[0].time, BAR + beat, 1e-6, 'on the next beat');
    near(events[1].time, BAR * 2, 1e-6, 'on the next bar');
    eq(events.map((e) => e.chord), [piece.sections[0].chords[1].name, piece.sections[0].chords[2].name]);
});

await test('what is wrong with a piece is said', () => {
    const make = (name, text) => { const time = '4/4', harmony = chords(text, { time }), sheet = new Sheet({ title: name, time, parts: ['Harp'], bars: harmony.length }); return { name, harmony, score: sheet.put('Harp', line('C5:1 D5 E5 C5')).score() }; };
    const bad = layered({ layers: [{ part: 'Harp', from: 0.2 }], sections: [Object.assign(make('a', 'C | F | G | C'), { exits: [{ to: 'b' }] }), Object.assign(make('b', 'F# | B | F# | B'), { exits: [] }), Object.assign(make('c', 'C | F | G | C'), { exits: [{ to: 'a' }] })] });
    const rules = checkGame(bad).map((f) => `${f.rule} ${f.section}`);
    for (const r of ['no-way-there c', 'no-way-out b', 'hard-seam a', 'empty-at-rest a']) check(rules.includes(r), `${r}: ${rules}`);
    throws(() => layered({ layers: [{ part: 'Harp' }], sections: [Object.assign(make('a', 'C | F | G | C'), { exits: [{ to: 'z' }] })] }), /'z'/);
    throws(() => layered({ time: '3/4', layers: [{ part: 'Harp' }], sections: [make('a', 'C | F | G | C')] }), /metre/);
});

await test('as it is heard', async () => {
    // A little piece at half the rate: a harp at rest, a flute from the middle on.
    const time = '4/4', harmony = chords('C | G', { time }), score = new Sheet({ title: 'a', time, parts: ['Harp', 'Flute'], bars: 2 }).put('Harp', line('C4:4 E4 G4 E4 | B3 D4 G4 D4', { time })).put('Flute', line('E5:1 | D5', { time })).score();
    const small = layered({ time, tempo: 120, layers: [{ part: 'Harp' }, { part: 'Flute', from: 0.5 }], sections: [{ name: 'a', score, harmony }], stingers: [{ name: 'x', instrument: 'Celesta', steps: '1 2 3', rhythm: '16' }] });
    const sounds = await prepare(small, { sampleRate: 24000 }), hear = async (story) => { const b = await rendered(small, sounds, story, 6); return [b.getChannelData(0), b.getChannelData(1)]; }, power = (pair, a, z) => { let s = 0; for (const x of pair) for (let i = Math.round(a * 24000); i < z * 24000; i++) s += x[i] * x[i]; return s / ((z - a) * 24000); };
    eq([...sounds.loops.keys()], ['a/Harp', 'a/Flute']);
    const quiet = await hear([]), full = await hear([{ at: 1.5, intensity: 1 }]), stung = await hear([{ at: 1.4, sting: 'x' }]);
    // Both sides: the players sit apart.
    check(quiet.every((x) => x.every(isFinite)) && power(quiet, 0.2, 1.8) > 1e-7, 'the harp sounds');
    check(power(quiet, 4.2, 5.8) > power(quiet, 0.2, 1.8) * 0.2, 'and goes round');
    near(power(full, 0.2, 1.8), power(quiet, 0.2, 1.8), 1e-9, 'the same until the bar line');
    check(power(full, 4.2, 5.8) > power(quiet, 4.2, 5.8) * 1.5, 'then the flute');
    check(power(stung, 1.5, 2) > power(quiet, 1.5, 2) * 1.2, 'a stinger over it');
    near(power(stung, 0.2, 1.4), power(quiet, 0.2, 1.4), 1e-9);
});

done('lib/score-for game');
