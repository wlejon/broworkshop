// judge.js — what would keep a listener from following a score, as findings to act on.
//
//   judge(score) -> [{ rule, severity, bar, at, voices, text, why, try }]
//
// `review` of lib/compose reads the notes: ranges, parallels, repetition, a still bass. This
// goes over the same findings and adds what is only seen from further off: whether phrases go
// anywhere, whether sections differ, whether the end is one. Every finding has a bar (from 0,
// as in `score.bars`); one about the whole piece has `whole: true` and stands at its first.
// That it finds nothing does not say that the music is good.

import { measure, phrasesOf, review } from '/lib/compose/index.js';
import { BUSY } from './lines.js';

export { report } from '/lib/compose/index.js';

const S = bro.score, mean = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1), RANK = { error: 0, warning: 1, hint: 2 };

/** Where sections begin, as the score shows it: letters, double bars, changes of key; else every eight bars. */
export function sectionsOf(score) {
    const marked = score.bars.map((b, i) => i).filter((i) => {
        const b = score.bars[i], before = score.bars[i - 1];
        return !i || b.marks.some((m) => m.kind === 'rehearsal') || before.barline === 'double' || b.repeatStart || before.repeatEnd || b.key.fifths !== before.key.fifths;
    });
    return marked.length > 1 ? marked : score.bars.length >= 16 ? score.bars.map((b, i) => i).filter((i) => i % 8 === 0 && score.bars.length - i >= 4) : [0];
}

/**
 * The findings, from the first bar on. Options are those of `review` (`lead`, `key`,
 * `style`, `allow`, `motif`), `sections`, the bars at which they begin, and `cue`, what
 * `scoreFor` gave: then it is asked too whether the music keeps to its picture.
 */
export function judge(score, options) {
    const o = Object.assign({ allow: [] }, options), nr = (b) => score.bars[b].number, out = [];
    const say = (rule, severity, bar, text, why, more, extra) => out.push(Object.assign({ rule, severity, bar, at: S.fraction(0), voices: [], text: `bar ${nr(bar)}: ${text}`, why, try: more }, extra));
    const crossed = new Map();
    for (const f of review(score, o)) {
        if (f.rule === 'crossing') {
            const id = f.voices.join('/'), first = crossed.get(id);
            if (first) { first.count++; continue; }
            crossed.set(id, Object.assign(f, { count: 1, try: 'give the lower the note under it, or let them change parts for the phrase' }));
        }
        out.push(f.bar === null ? Object.assign(f, { bar: 0, whole: true }) : f);
    }
    for (const f of crossed.values()) if (f.count > 1) f.text += `, and ${f.count - 1} times more`;
    if (out.some((f) => f.rule === 'empty')) return out;

    const m = measure(score, o), played = score.perform({ human: 0, phrasing: 0, repeats: false }), name = score.parts[m.lead].name, count = score.bars.length, quarters = score.length.valueOf() * 4, barAt = (q) => { let i = count - 1; while (i > 0 && score.bars[i].start.valueOf() * 4 > q + 1e-6) i--; return i; };

    // ---- phrases
    const phrases = phrasesOf(played, m.lead).map((p) => Object.assign({}, p, { notes: m.melody.filter((n) => n.from * 4 >= p.from - 1e-6 && n.from * 4 < p.to - 1e-6) })).filter((p) => p.notes.length >= 5 && p.to - p.from >= 4);
    for (const p of phrases) {
        const h = p.notes.map((n) => n.midi), top = Math.max(...h), range = top - Math.min(...h), first = barAt(p.from), last = barAt(p.to - 0.01), bar = score.bars[last].length.valueOf() * 4;
        const reached = h.filter((x, i) => x === top && (!i || h[i - 1] !== top)).length, where = (p.notes[h.indexOf(top)].from * 4 - p.from) / (p.to - p.from), closes = m.cadences.some((c) => { const q = (score.bars[c.bar].start.valueOf() + c.at.valueOf()) * 4; return q > p.to - bar * 1.3 && q < p.to + 0.1; });
        p.top = top;
        if (range >= 4 && reached <= 2 && where > 0.12 || closes && range >= 3 && reached <= 3) continue;
        const how = range < 4 ? `it moves within ${range} semitones` : reached > 2 ? `it touches its highest note ${reached} times` : 'its highest note is its first, and nothing answers it';
        say('no-goal', 'warning', first, `the phrase of ${name} to bar ${nr(last)} goes nowhere: ${how}${closes ? '' : ', and no cadence ends it'}`, 'a phrase is followed for as long as it is on its way to something', 'one note above all others about two thirds in, or a dominant falling to rest under its last', { voices: [name], to: last });
    }
    for (let i = 0; i + 2 < phrases.length;) {
        let k = i;
        while (k + 1 < phrases.length && phrases[k + 1].top === phrases[i].top) k++;
        if (k - i >= 2) say('same-summit', 'hint', barAt(phrases[i + 2].from), `${k - i + 1} phrases of ${name} running rise to the same ${S.pitchName(S.spell(phrases[i].top, score.bars[barAt(phrases[i].from)].key.fifths))}`, 'each is good and together they stand still', 'let the last one go a step or a third past it', { voices: [name], count: k - i + 1 });
        i = Math.max(k, i + 1);
    }

    // ---- registers: many notes low down at once, though none of them is too close to its neighbour
    const thick = m.bars.map((b) => { const low = b.notes.filter((n) => n.midi < 58), starts = [...new Set(low.map((n) => n.from))]; return starts.length ? starts.filter((t) => new Set(low.filter((n) => n.from <= t + 1e-9 && n.to > t + 1e-9).map((n) => n.midi)).size >= 5).length / starts.length : 0; });
    for (let b = 0; b < count; b++) if (thick[b] >= 0.5 && !(b && thick[b - 1] >= 0.5)) { let n = 1; while (b + n < count && thick[b + n] >= 0.5) n++; say('mud', 'warning', b, `five notes or more sound at once below B3${n > 1 ? ` for ${n} bars` : ''}`, 'their overtones lie where the tune is, and it is heard through a blanket', 'leave the bass alone down there: double upwards, and give the middle voices an octave more', { count: n }); }

    // ---- sections beside each other
    const starts = o.sections || sectionsOf(score), power = score.bars.map(() => []);
    for (const n of played.notes) if (!score.parts[n.part].percussion) power[n.bar].push(n.velocity);
    const about = starts.map((from, i) => {
        const to = starts[i + 1] || count, bars = m.bars.slice(from, to), notes = bars.flatMap((b) => b.notes.map((n) => n.midi)), length = score.bars.slice(from, to).reduce((a, b) => a + b.length.valueOf(), 0) * 4;
        return { from, to, bars: to - from, notes, players: new Set(bars.flatMap((b) => b.parts)), density: bars.reduce((a, b) => a + b.strokes, 0) / length, height: mean(notes), loud: mean(power.slice(from, to).flat()), key: score.bars[from].key.fifths };
    });
    for (let i = 1; i < about.length; i++) {
        const a = about[i - 1], b = about[i];
        if (a.bars < 4 || b.bars < 4 || !a.notes.length || !b.notes.length) continue;
        const same = [[a.players.size === b.players.size && [...a.players].every((p) => b.players.has(p)), 'the players'], [Math.abs(a.density / b.density - 1) < 0.15, 'how much they do'], [Math.abs(a.height - b.height) < 2.5, 'the register'], [Math.abs(a.loud - b.loud) < 5, 'the loudness'], [a.key === b.key, 'the key']];
        if (same.every((x) => x[0])) say('same-section', 'warning', b.from, `the section from here is as the one from bar ${nr(a.from)}: ${same.map((x) => x[1]).join(', ')} are the same`, 'a new section is heard as one when something is new', 'change two of them: rest a player, move the tune an octave, halve the accompaniment, go to another key', { sections: [a.from, b.from] });
    }

    // ---- the end
    const end = m.melody[m.melody.length - 1], chord = m.chords[m.chords.length - 1];
    if (count >= 4 && end && chord) {
        const tonic = S.midiOf(Object.assign(S.pitch(chord.key.split(' ')[0]), { octave: 4 })) % 12, step = (end.midi - tonic + 120) % 12, wrong = [], late = (end.from + end.length) * 4;
        if (quarters - late > score.bars[count - 1].length.valueOf() * 8) wrong.push(`${name} stops in bar ${nr(end.bar)} and does not come back`);
        else {
            if (![0, 3, 4, 7].includes(step)) wrong.push(`${name} ends on a note that is not of the tonic chord`);
            if (end.length < 0.25) wrong.push('its last note is shorter than a beat');
            if (Math.abs(end.at.valueOf() * 4 % 1) > 1e-6) wrong.push('it is struck between the beats');
        }
        if (wrong.length) say('no-close', 'warning', end.bar, `the end does not close: ${wrong.join(', ')}`, 'what stops without arriving sounds cut off', 'the tonic or its third on a strong beat, held as long as anything in the piece, with a dominant before it', { voices: [name] });
    }

    if (o.cue) against(o.cue, say);
    return out.filter((f) => !o.allow.includes(f.rule)).sort((a, b) => a.bar - b.bar || RANK[a.severity] - RANK[b.severity]);
}

/** What does not keep to the picture. */
function against(cue, say) {
    for (const m of cue.meets) if (!m.met) say(m.what === 'hit' ? 'hit-missed' : 'cut-missed', m.what === 'hit' || m.what === 'cut' ? 'warning' : 'error', m.bar, `'${m.name}' at ${m.at.toFixed(2)} s is ${Math.abs(Math.round(m.off))} ms ${m.off < 0 ? 'after' : 'before'} the beat meant for it`, 'the eye sees it and the ear hears it, and they do not agree', 'another tempo or metre for this scene, or a hit less in it');
    for (const s of cue.scenes) {
        if (!s.singer) continue;
        const part = cue.score.parts.findIndex((p) => p.name === s.singer);
        const busy = s.bars.filter((b) => b.spoken > 0.5 && cue.score.parts[part].bars[b.number - 1].voices[0].filter((e, i, all) => e.notes.length && !(i && all[i - 1].notes.some((n) => n.tie))).length / (cue.fit.clock.at(b.start + b.quarters) - cue.fit.clock.at(b.start)) > BUSY);
        if (busy.length) say('busy-under-voice', 'warning', busy[0].number - 1, `${s.singer} has a tune of its own under a voice in ${busy.length} bars of '${s.name}'`, 'two things to follow, and the words lose', 'long notes there, and the theme when nobody speaks', { voices: [s.singer], count: busy.length });
    }
}
