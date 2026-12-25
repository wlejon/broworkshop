// ornaments.js — signs and small notes written out as they are played: trills from the
// note or the one above it, as fast as they can be heard, with a turn into the next note;
// mordents, turns, small notes before or on the beat, rolled chords.

const S = bro.score, STEPS = 'CDEFGAB';
const line = (p) => p.octave * 7 + STEPS.indexOf(p.step);

/** The pitch `steps` along the key from a note, with the accidentals its bar has had so far. */
function neighbour(score, s, pitch, steps) {
    const l = line(pitch) + steps, step = STEPS[((l % 7) + 7) % 7], octave = Math.floor(l / 7);
    let alter = S.keyAlter(score.bars[s.bar].key, step);
    for (const voice of score.parts[s.part].bars[s.bar].voices) {
        let at = 0;
        for (const e of voice) {
            if (at > s.at.valueOf() + 1e-9) break;
            for (const n of e.notes) if (n.step === step && n.octave === octave) alter = n.alter;
            if (!e.grace) at += e.length.valueOf();
        }
    }
    return S.midiOf({ step, alter, octave });
}
const SIGNS = ['trill', 'mordent', 'prall', 'turn', 'invertedturn'];

/**
 * A stroke's notes as they sound: [{midi, time, duration, velocity, grace?}]. `span` is
 * {from, to, next} in seconds: where it begins, how long it sounds, where its written
 * length ends; `chord` its own notes with their times and loudness.
 */
export function ornamented(score, s, next, span, chord, style, ledger) {
    let notes = chord;
    const top = chord.reduce((a, b) => (b.midi > a.midi ? b : a)), pitch = s.event.notes.reduce((a, b) => (S.midiOf(b) > S.midiOf(a) ? b : a)), name = S.pitchName(pitch), place = { part: s.part, q: s.quarter, to: s.end }, length = span.next - span.from;
    let from = span.from;

    if (s.graces.length) {
        const slash = s.graces[0].grace === 'acciaccatura', count = s.graces.length;
        const how = slash ? ledger.decide(Object.assign({ rule: 'grace', value: style.grace, on: 'before', text: (x) => `${count === 1 ? 'the small note is' : `${count} small notes are`} played ${x === 'on' ? 'on the beat' : 'before the beat'}`, why: style.grace === 'on' ? 'of old the ornament has the beat' : 'the slash through it: crushed in, and the note itself has the beat' }, place)) : 'on';
        if (how !== 'off') {
            // A long one leans: it takes half of the note, or two thirds of a dotted one.
            const each = slash ? Math.min(0.075, length * 0.2) : count === 1 ? length * (s.event.dots ? 0.66 : style.lean) : Math.min(0.12, length / 2 / count), start = how === 'on' ? from : Math.max(0, from - each * count);
            const small = s.graces.flatMap((g, k) => g.notes.map((n) => ({ midi: S.midiOf(n), time: start + k * each, duration: each * 1.03, velocity: top.velocity + (slash ? -9 : 4), grace: true })));
            if (how === 'on') { const taken = each * count; from += taken; notes = notes.map((n) => Object.assign({}, n, { time: n.time + taken, duration: Math.max(0.03, n.duration - taken), velocity: n.velocity - (slash ? 0 : 5) })); }
            notes = [...small, ...notes];
        }
    }
    if (s.event.arpeggio && chord.length > 1) {
        const how = ledger.decide(Object.assign({ rule: 'roll', value: style.roll, on: 'on', text: (x) => `the chord is rolled, ${x === 'before' ? 'its top on the beat' : 'its bass on the beat'}`, why: style.roll === 'before' ? 'the melody is in the top, and keeps its place' : 'the bass has the beat' }, place));
        if (how !== 'off') {
            const order = notes.filter((n) => !n.grace).sort((a, b) => a.midi - b.midi), each = Math.min(0.05, length / 3 / order.length), early = how === 'before' ? each * (order.length - 1) : 0;
            const rolled = order.map((n, k) => { const time = Math.max(0, n.time - early + k * each); return Object.assign({}, n, { time, duration: Math.max(0.03, n.time + n.duration - time) }); });
            notes = [...notes.filter((n) => n.grace), ...rolled];
        }
    }
    const sign = (s.event.ornaments || []).find((x) => SIGNS.includes(x));
    if (!sign) return notes;
    const main = notes.filter((n) => !n.grace).reduce((a, b) => (b.midi > a.midi ? b : a)), others = notes.filter((n) => n !== main), up = neighbour(score, s, pitch, 1), down = Math.max(neighbour(score, s, pitch, -1), main.midi - 2), room = main.duration;
    const run = (list, each) => { let t = main.time; return list.map((midi, i) => { const last = i === list.length - 1, d = last ? Math.max(0.03, main.time + room - t) : each * 1.02, n = { midi, time: t, duration: d, velocity: main.velocity - (i % 2 ? 3 : 0) + (i ? 0 : 3) }; t += each; return n; }); };

    if (sign === 'trill') {
        const start = ledger.decide(Object.assign({ rule: 'trill', value: style.trill, on: 'main', text: (x) => `the trill on ${name} begins on ${x === 'upper' ? 'the note above' : 'the note itself'}`, why: style.trill === 'upper' ? 'it is a dissonance that is struck and resolved, over and over' : 'the melody has that note' }, place));
        if (start === 'off') return notes;
        // Low strings and long reeds speak more slowly.
        const speed = ledger.decide(Object.assign({ rule: 'trill-speed', value: Math.round(style.trillSpeed * (main.midi < 55 ? 0.8 : main.midi > 84 ? 1.08 : 1) * 10) / 10, on: 11, text: (x) => `${x} notes in a second`, why: main.midi < 55 ? 'low notes need longer to speak' : 'faster would blur, slower would count' }, place)) || 11;
        let count = Math.max(start === 'upper' ? 4 : 3, Math.round(room * speed));
        const turn = style.trillTurn && room > 0.7 && next && next.quarter - s.end < 0.02;
        // It ends on its own note.
        if ((start === 'upper') === (count % 2 === 1)) count++;
        const list = Array.from({ length: count }, (_, i) => ((start === 'upper') === (i % 2 === 0) ? up : main.midi));
        if (turn) list.push(down, main.midi);
        const weights = list.map((_, i) => 1.2 - 0.35 * Math.min(1, i / (list.length * 0.7))), sum = weights.reduce((a, b) => a + b, 0);
        let t = main.time;
        return [...others, ...list.map((midi, i) => { const each = room * weights[i] / sum, n = { midi, time: t, duration: Math.max(0.02, each * 1.02), velocity: main.velocity - (midi === main.midi ? 0 : 4) + (i ? 0 : 4) }; t += each; return n; })];
    }
    const quick = Math.min(0.07, room / 5);
    if (sign === 'mordent') return [...others, ...run([main.midi, down, main.midi], quick)];
    if (sign === 'prall') return [...others, ...run(style.trill === 'upper' ? [up, main.midi, up, main.midi] : [main.midi, up, main.midi], quick)];
    const how = ledger.decide(Object.assign({ rule: 'turn', value: style.turn === 'after' && room > 0.35 ? 'after' : 'on', on: 'on', text: (x) => `the turn on ${name} is played ${x === 'after' ? 'at the end of the note' : 'at once'}`, why: room > 0.35 ? (style.turn === 'after' ? 'the note is long enough to be heard first' : 'the ornament has the beat') : 'the note is short' }, place));
    if (how === 'off') return notes;
    const shape = sign === 'turn' ? [up, main.midi, down, main.midi] : [down, main.midi, up, main.midi], each = Math.min(0.095, room / 6);
    if (how === 'on') return [...others, ...run(shape, each)];
    const begins = main.time + room - each * 4;
    return [...others, Object.assign({}, main, { duration: Math.max(0.03, begins - main.time) }), ...shape.map((midi, i) => ({ midi, time: begins + i * each, duration: each * 1.02, velocity: main.velocity - 3 }))];
}
