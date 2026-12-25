// lib/perform, by what can be measured: times, loudness, bows, breaths. No sound is made.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { breathOf } from '/lib/compose/orchestra.js';
import { PIECES } from '/lib/compose/pieces/index.js';
import { explain, measured, overrule, perform, swingAt, toMidi } from '../index.js';

const S = bro.score, mean = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
const TUNE = ['C5:4 E5 G5 E5', 'A5:2 G5', 'F5:4 E5 D5 F5', 'E5:1', 'G5:4 A5 B5 G5', 'C6:2 B5:4 A5', 'G5:4 F5 E5 D5', 'C5:1'];
const UNDER = ['C3:8 G3 E4 G3 C3 G3 E4 G3', 'F3:8 C4 A4 C4 E3 C4 G4 C4', 'D3:8 A3 F4 A3 G2 D4 F4 D4', 'C3:8 G3 E4 G3 C3 G3 E4 G3', 'G2:8 D4 G4 D4 G2 D4 G4 D4', 'A2:8 E4 A4 E4 F3 C4 A4 C4', 'G2:8 E4 G4 E4 G2 D4 F4 D4', 'C3:8 G3 E4 G3 C3 G3 E4 G3'];
const piano = () => S.parse(`@title Test\n@tempo 96\n@part Piano\n1: ${[...TUNE, ...TUNE].join(' | ')} |]\n2: ${[...UNDER, ...UNDER].join(' | ')} |]`);
const mark = (score, part, bar, text, at) => { score.parts[part].bars[bar].marks.push({ at: S.fraction(at || 0), staff: 0, kind: 'words', text }); return score; };
const timing = (p) => JSON.stringify(p.notes.map((n) => [Math.round(n.time * 1e6), n.midi]).sort((a, b) => a[0] - b[0] || a[1] - b[1]));
const force = (p) => JSON.stringify(p.notes.map((n) => [n.part, n.voice, Math.round(n.written * 96), n.midi, Math.round(n.velocity * 1e4)]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]));

test('a romantic piano', () => {
    const score = piano(), p = perform(score), flat = perform(score, { style: 'plain' }), m = measured(score, p), f = measured(score, flat);
    eq(p.style.name, 'romantic piano');
    check(f.tempo.sd < 0.5 && Math.abs(f.late.sd) < 0.1, `as written it is exact: ${f.tempo.sd.toFixed(2)} bpm, ${f.late.sd.toFixed(2)} ms`);
    check(m.tempo.sd > 0.03 * m.tempo.mean, `the tempo gives by ${m.tempo.sd.toFixed(1)} bpm`);
    near(p.duration, flat.duration, flat.duration * 0.14, 'and what is taken is given back');
    // Phrases slow into their ends.
    const ends = p.phrases.filter((x) => x.to - x.from >= 6);
    check(ends.length >= 2, `${ends.length} phrases`);
    for (const x of ends) { const inside = p.tempos.filter((t) => t.quarter >= x.from && t.quarter < x.to).map((t) => t.bpm); check(inside[inside.length - 1] < mean(inside), `the phrase to ${x.to} ends slower than it goes`); }
    check(p.tempos[p.tempos.length - 1].bpm < 0.75 * m.tempo.mean, 'the end slows most');
    check(m.loud.melody.mean - m.loud.rest.mean > 8, `the melody is ${(m.loud.melody.mean - m.loud.rest.mean).toFixed(1)} steps over the rest`);
    check(m.melody.mean - m.rest.mean < -10, `and ${(m.rest.mean - m.melody.mean).toFixed(1)} ms before it`);
    check(p.melody.every((x) => x === 0), 'one part has it');
});

test('the pedal goes down after a chord and up with the next', () => {
    const p = perform(piano()), pedal = p.controls.filter((c) => c.number === 64), downs = pedal.filter((c) => c.value > 0), starts = p.bars.map((b) => b.time);
    check(downs.length >= 14, `${downs.length} times in 16 bars`);
    let down = false;
    for (const c of pedal) { check(down === (c.value === 0), 'down and up take turns'); down = c.value > 0; }
    check(!down, 'it is up at the end');
    for (const d of downs) { const s = starts.filter((t) => t <= d.time + 1e-6).pop(); if (d.quarter % 4 === 0) check(d.time - s > 0.03 && d.time - s < 0.12, `${Math.round((d.time - s) * 1000)} ms after the bar`); }
    eq(perform(piano(), { override: { pedal: 'off' } }).controls.filter((c) => c.number === 64).length, 0);
    eq(perform(mark(piano(), 0, 0, 'senza ped.')).controls.filter((c) => c.number === 64).length, 0, 'as a musician writes it');
});

test('the same again, and one thing changed changes nothing else', () => {
    const score = piano(), a = perform(score), b = perform(score), other = perform(score, { seed: 2 });
    eq(timing(a) === timing(b) && force(a) === force(b), true, 'the same');
    check(timing(a) !== timing(other), 'another seed is another evening');
    eq(timing(perform(score, { override: { voicing: 0 } })) === timing(a), true, 'loudness does not move time');
    eq(force(perform(score, { override: { rubato: 0 } })) === force(a), true, 'nor time loudness');
});

test('every decision has its reason, and is overruled by a mark', () => {
    const score = piano(), p = perform(score), was = JSON.stringify(score);
    check(p.decisions.length > 10 && p.decisions.every((d) => d.id && d.text && d.why && d.by === 'style'), `${p.decisions.length} decisions`);
    check(explain(p, { rule: 'rubato' }).split('\n').length === p.decisions.filter((d) => d.rule === 'rubato').length + 1, 'told in lines');
    const [first, second] = p.decisions.filter((d) => d.rule === 'rubato');
    overrule(score, first, 'off');
    const q = perform(score).decisions.filter((d) => d.rule === 'rubato');
    eq([q[0].id, q[0].value, q[0].by], [first.id, 0, 'mark']);
    eq([q[1].id, q[1].by], [second.id, 'style'], 'the next phrase is left alone');
    near(q[1].value, second.value, 1e-9);
    // It goes with the score into a file and back.
    eq(perform(S.parse(score.encode('musicxml'))).decisions.find((d) => d.rule === 'rubato').by, 'mark');
    overrule(score, first, 'auto');
    eq(JSON.stringify(score) === was, true, 'taken away again');
    const by = perform(score, { override: { [first.id]: 0.2 } }).decisions.find((d) => d.id === first.id);
    eq([by.value, by.by], [0.2, 'override']);
    throws(() => perform(mark(piano(), 0, 0, '=sparkle 3')), /sparkle/);
    throws(() => perform(piano(), { override: { sparkle: 1 } }), /sparkle/);
});

function trio(tempo) {
    const score = S.create({ title: 'Trio', parts: ['Piano', 'Double Bass', 'Drums'], bars: 8, tempo });
    const tune = [['C5', 'E5', 'G5', 'A5', 'Bb5', 'G5', 'E5', 'C5'], ['F5', 'A5', 'C6', 'D6', 'C6', 'A5', 'F5', 'Eb5']], walk = [['C2', 'E2', 'G2', 'A2'], ['F2', 'A2', 'C3', 'A2']];
    for (let b = 0; b < 8; b++) {
        score.parts[0].bars[b].voices[0] = tune[b % 2].map((n) => S.event([n], 8, 0));
        score.parts[1].bars[b].voices[0] = walk[b % 2].map((n) => S.event([n], 4, 0));
        score.parts[2].bars[b].voices[0] = Array.from({ length: 8 }, () => S.event(['F#2'], 8, 0));
    }
    return score;
}
test('a jazz trio swings by its tempo, and the soloist leans back', () => {
    check(swingAt(120) > swingAt(220) && swingAt(300) >= 0.5, 'the faster the more even');
    for (const tempo of [120, 220]) {
        const score = trio(tempo), p = perform(score), m = measured(score, p);
        eq(p.style.name, 'jazz trio');
        near((p.timeAt(8.5) - p.timeAt(8)) / (p.timeAt(9) - p.timeAt(8)), swingAt(tempo), 0.01, `at ${tempo}`);
        const hats = p.notes.filter((n) => n.part === 2), long = [], short = [];
        hats.slice(0, -1).forEach((n, i) => (n.written % 1 ? short : long).push(hats[i + 1].time - n.time));
        near(mean(long) / (mean(long) + mean(short)), swingAt(tempo), 0.03, 'as the hi-hat plays it');
        check(m.melody.mean - m.parts[2].mean > 8, `the piano is ${(m.melody.mean - m.parts[2].mean).toFixed(1)} ms behind the drums`);
        check(m.tempo.sd < 1, 'the time does not give');
    }
    const even = perform(mark(trio(120), 0, 0, 'straight eighths'));
    near((even.timeAt(8.5) - even.timeAt(8)) / (even.timeAt(9) - even.timeAt(8)), 0.5, 0.001, 'unless it says so');
});

test('strings: bows, slurs and players apart', () => {
    const score = S.parse(`@title Test\n@tempo 72\n@part Violin\n(${TUNE[0].replace('E5 G5', 'E5) (G5')}) | ${TUNE.slice(1).join(' | ')} |]\n@part Viola\n${'E4:2 G4 | '.repeat(7)}E4:1 |]\n@part Cello\n${'C3:4 G3 C3 G3 | '.repeat(7)}C3:1 |]`), p = perform(score), m = measured(score, p);
    eq(p.style.name, 'string quartet');
    const violin = p.notes.filter((n) => n.part === 0);
    check(p.notes.every((n) => n.bow === 'down' || n.bow === 'up'), 'every note has its bow');
    eq(violin.slice(0, 4).map((n) => n.bow), ['down', 'down', 'up', 'up'], 'a slur is one bow');
    for (const s of m.parts) check(s.sd > 2 && s.sd < 45, `a player is ${s.sd.toFixed(1)} ms uneven`);
    const tight = measured(score, perform(score, { override: { spread: 2 } }));
    check(tight.late.sd < m.late.sd / 2, `${tight.late.sd.toFixed(1)} ms when asked to be together`);
    // Held notes grow, and expression comes back to where it rests.
    const curve = p.controls.filter((c) => c.part === 0 && c.number === 11);
    check(Math.max(...curve.map((c) => c.value)) > 104 && curve[curve.length - 1].value === 100, 'expression moves');
    eq(new Set(p.controls.filter((c) => c.number === 11 && c.time === 0).map((c) => c.part)).size, 3, 'and stands alike for all to begin with');
});

test('a flute breathes', () => {
    const score = S.create({ parts: ['Flute'], bars: 24, tempo: 60 }), names = ['C5', 'D5', 'E5', 'G5', 'F5', 'D5'];
    for (let b = 0; b < 24; b++) score.parts[0].bars[b].voices[0] = [S.event([names[b % 6]], 2, 0), S.event([names[(b + 2) % 6]], 2, 0)];
    const p = perform(score), air = breathOf('flute');
    let since = 0, taken = 0;
    p.notes.forEach((n, i) => {
        const next = p.notes[i + 1];
        if (!next || !n.breath) return;
        taken++;
        check(next.time - n.time - n.duration > 0.12, `${Math.round((next.time - n.time - n.duration) * 1000)} ms for it`);
        check(next.time - since < air * 1.15 + 5, `${(next.time - since).toFixed(1)} s on one breath of ${air}`);
        since = next.time;
    });
    check(taken >= 4, `${taken} breaths in ${Math.round(p.duration)} s`);
    const gone = p.decisions.find((d) => d.rule === 'breath');
    check(!perform(overrule(score, gone, 'off')).decisions.some((d) => d.id === gone.id && d.value > 0), 'and not where it is told not to');
});

test('ornaments', () => {
    const make = (name) => S.parse(`@title Test\n@tempo 72\n@part ${name}\n1: C5:4 D5 E5 F5 | G5:2@trill C5 | [C4 E4 G4 C5]:1@arpeggio |]\n2: C3:1 | G2:2 C3 | C3:1 |]`);
    const trill = (p) => p.notes.filter((n) => (n.event.ornaments || []).includes('trill'));
    const old = trill(perform(make('Harpsichord'))), late = trill(perform(make('Piano')));
    eq(perform(make('Harpsichord')).style.name, 'baroque keyboard');
    eq([old[0].midi, late[0].midi], [81, 79], 'from the note above, or from the note');
    for (const t of [old, late]) {
        const rate = (t.length - 1) / (t[t.length - 1].time - t[0].time);
        check(rate > 8 && rate < 16, `${rate.toFixed(1)} notes in a second`);
        eq(t[t.length - 1].midi, 79, 'it ends on its note');
    }
    eq(trill(perform(mark(make('Harpsichord'), 0, 1, '=trill main')))[0].midi, 79, 'as marked');
    const rolled = (p) => p.notes.filter((n) => n.event.arpeggio), a = perform(make('Harpsichord')), b = perform(make('Piano')), bar = (p) => p.bars[2].time;
    const r = rolled(a), l = rolled(b);
    check(r.every((n, i) => !i || n.time > r[i - 1].time && n.midi > r[i - 1].midi), 'from the bottom up');
    check(Math.abs(r[0].time - bar(a)) < 0.04 && Math.abs(l[3].time - bar(b)) < 0.06 && l[0].time < bar(b) - 0.04, 'the bass on the beat, or the top');
    // Small notes: before the beat, or on it.
    const graced = (name) => { const s = make(name), g = S.event(['D5'], 8, 0); g.grace = 'acciaccatura'; s.parts[0].bars[1].voices[0].splice(1, 0, g); return s; };
    const small = (p) => { const g = p.notes.find((n) => n.grace); return g.time - p.timeAt(6); };
    check(small(perform(graced('Piano'))) < -0.02 && small(perform(graced('Harpsichord'))) > -0.02, 'a crushed note');
    check(perform(graced('Piano')).notes.every((n) => n.event && n.at), 'every note has its place in the score');
});

// Notes and their seconds, by the tempo track, out of a MIDI file.
function heard(bytes) {
    const at = { i: 14 }, tempos = [], ons = [], num = (n) => { let v = 0; while (n--) v = v * 256 + bytes[at.i++]; return v; }, vlq = () => { let v = 0, b; do { b = bytes[at.i++]; v = v * 128 + (b & 127); } while (b & 128); return v; };
    const ppq = bytes[12] * 256 + bytes[13];
    while (at.i < bytes.length) {
        at.i += 4;
        const size = num(4), end = at.i + size;
        let tick = 0;
        while (at.i < end) {
            tick += vlq();
            const s = bytes[at.i++];
            if (s === 0xff) { const type = bytes[at.i++], n = vlq(); if (type === 0x51) tempos.push({ tick, us: num(3) }); else at.i += n; } else if ((s & 0xf0) === 0xc0) at.i++; else { const key = bytes[at.i++], v = bytes[at.i++]; if ((s & 0xf0) === 0x90 && v) ons.push({ tick, key }); }
        }
    }
    const seconds = (tick) => { let t = 0; tempos.forEach((x, i) => { const to = Math.min(tick, tempos[i + 1] ? tempos[i + 1].tick : Infinity); if (to > x.tick) t += (to - x.tick) / ppq * x.us / 1e6; }); return t; };
    return ons.map((n) => ({ key: n.key, time: seconds(n.tick), tick: n.tick / ppq })).sort((a, b) => a.time - b.time || a.key - b.key);
}
test('MIDI keeps the seconds, and the bars', () => {
    const score = piano(), p = perform(score), list = heard(toMidi(score, p)), mine = p.notes.slice().sort((a, b) => a.time - b.time || a.midi - b.midi);
    eq(list.length, mine.length);
    check(list.every((n, i) => Math.abs(n.time - mine[i].time) < 0.004), 'each note where it is played');
    check(list.some((n) => Math.abs(n.tick - 32) < 0.12), 'and the ninth bar at quarter 32');
    eq(S.parse(toMidi(score, p)).parts.length >= 1, true, 'it can be read');
});

test('whole pieces', () => {
    for (const name of ['goatOnTheRoof', 'windowLate', 'stairwell', 'harbourBeforeRain']) {
        const score = PIECES[name](), p = perform(score);
        console.log(`${score.title}: ${p.style.name}, ${p.notes.length} notes in ${p.duration.toFixed(1)} s, ${p.decisions.length} decisions`);
        check(p.notes.every((n, i) => n.time >= 0 && n.duration > 0 && n.velocity >= 1 && n.velocity <= 127 && isFinite(n.quarter) && (!i || n.time >= p.notes[i - 1].time)), `${name} can be played`);
        check(p.bars.every((b, i) => !i || b.time > p.bars[i - 1].time), 'the bars follow each other');
        check(p.controls.every((c) => c.value >= 0 && c.value <= 127 && c.time >= 0), 'so can its controls');
    }
    const score = PIECES.windowLate(), sound = score.render({ performance: perform(score), to: 4, tail: 0.5, sampleRate: 24000 });
    check(sound.samples.some((v) => Math.abs(v) > 0.01), 'and it sounds');
});

done('lib/perform');
