// orchestra.js — who plays what: how far an instrument carries at each height, which
// of them a line suits, doubling, and whether the tune is heard over the rest.

import { F, Line, midi } from './core.js';

const S = bro.score;

// How it carries against a violin in its middle, in decibels: at the bottom of its
// range, in the middle, at the top. A flute is lost low and shines high; an oboe is
// the other way about; brass covers anyone.
const CARRY = {
    piccolo: [-6, 3, 9], flute: [-7, -1, 5], recorder: [-6, -2, 3], oboe: [4, 2, -1], 'english horn': [2, 1, -2], clarinet: [0, -2, 5], 'clarinet in a': [0, -2, 5], 'bass clarinet': [1, -1, -3], bassoon: [3, 0, -3], contrabassoon: [2, 0, -3],
    horn: [0, 4, 8], trumpet: [1, 6, 11], 'trumpet in c': [1, 6, 11], trombone: [4, 7, 10], 'bass trombone': [5, 7, 9], tuba: [4, 5, 6],
    violin: [1, 0, 2], viola: [-1, -2, -1], cello: [1, -1, 2], 'double bass': [-1, -1, -3], guitar: [-8, -8, -10], harp: [-5, -6, -9], piano: [2, 0, -2], celesta: [-6, -5, -5],
    soprano: [-6, 0, 6], alto: [-3, 0, 4], tenor: [-5, 1, 6], bass: [-4, 0, 4],
};
const FAMILY = { woodwind: [0, 0, 1], brass: [2, 5, 9], strings: [0, 0, 1], plucked: [-5, -5, -7], keyboard: [1, 0, -1], mallets: [-1, 0, 2], voice: [-4, 0, 4], synth: [0, 0, 0], drums: [4, 4, 4] };
// Seconds that one breath lasts, at a middling loudness.
const BREATH = { flute: 7, piccolo: 7, recorder: 8, oboe: 18, 'english horn': 14, tuba: 5, 'bass trombone': 6, trombone: 8, contrabassoon: 7 };
const BREATHES = ['woodwind', 'brass', 'voice'];

function known(name) {
    const i = S.instrumentInfo(name);
    if (!i) throw new RangeError(`lib/compose: there is no instrument '${name}'`);
    return i;
}
/** How a note carries on an instrument, in decibels against a violin's middle played as loud. */
export function carry(instrument, pitch) {
    const i = known(instrument), [low, mid, high] = CARRY[i.name] || FAMILY[i.family], m = typeof pitch === 'number' ? pitch : midi(S.pitch(pitch));
    const x = Math.max(0, Math.min(1, (m - i.range[0]) / (i.range[1] - i.range[0])));
    return x < 0.5 ? low + (mid - low) * x * 2 : mid + (high - mid) * (x * 2 - 1);
}
/** Seconds of one breath, or 0 for who needs none. */
export const breathOf = (instrument) => { const i = known(instrument); return BREATHES.includes(i.family) ? BREATH[i.name] || 11 : 0; };

/**
 * How a line lies on an instrument: `inRange`, `easy` (the share of it, by length,
 * that speaks well), `carry` in decibels, `octave` (the octaves to move it for the
 * best fit) and `chords`, whether it asks one voice for several notes.
 */
export function suits(l, instrument) {
    const i = known(instrument), all = l.notes.flatMap((n) => n.notes.map((p) => [midi(p), n.length.valueOf()])), whole = all.reduce((a, x) => a + x[1], 0) || 1;
    const easy = (shift) => all.reduce((a, [m, w]) => a + (m + shift >= i.easy[0] && m + shift <= i.easy[1] ? w : m + shift >= i.range[0] && m + shift <= i.range[1] ? w * 0.4 : -w), 0) / whole;
    let octave = 0;
    for (const o of [-1, 1, -2, 2, -3, 3]) if (easy(o * 12) > easy(octave * 12) + 0.05) octave = o;
    return {
        inRange: all.every(([m]) => m >= i.range[0] && m <= i.range[1]), easy: all.reduce((a, [m, w]) => a + (m >= i.easy[0] && m <= i.easy[1] ? w : 0), 0) / whole,
        carry: all.reduce((a, [m, w]) => a + carry(instrument, m) * w, 0) / whole, octave, chords: BREATHES.includes(i.family) && l.notes.some((n) => n.notes.length > 1),
    };
}
/** Instruments for a line, the best first: [{instrument, easy, carry, octave, ...}]. `loud` asks for one that carries, `soft` for one that does not. */
export function whoFor(l, instruments, want) {
    const sign = want === 'loud' ? 0.06 : want === 'soft' ? -0.06 : 0;
    return instruments.map((instrument) => Object.assign({ instrument }, suits(l, instrument))).sort((a, b) => (b.inRange - a.inRange) || (b.easy + b.carry * sign) - (a.easy + a.carry * sign));
}
/** The line in the octave that lies best on an instrument. */
export const placed = (l, instrument) => { const { octave } = suits(l, instrument); return octave ? l.up(`${octave < 0 ? '-' : ''}P${Math.abs(octave) * 7 + 1}`) : l; };
/** A line with itself at an interval, in one part: 'P8' octaves. */
export const doubled = (l, interval) => { const other = l.up(interval || 'P8'); return new Line(l.notes.map((n, i) => Object.assign({}, n, { notes: [...n.notes, ...other.notes[i].notes].sort((a, b) => midi(a) - midi(b)) })), l.span); };

/** Places to breathe in a line for a player: after a long note or before a leap, and never later than the breath lasts at a tempo. Notes there end sooner and are marked. */
export function breathe(l, instrument, bpm, longest) {
    const most = (longest || breathOf(instrument) * 0.8) * bpm / 240, notes = l.notes.map((n) => Object.assign({}, n));
    if (!most) return l;
    let from = notes.length ? notes[0].at : null, best = -1, worth = -1;
    for (let i = 0; i + 1 < notes.length; i++) {
        const n = notes[i], next = notes[i + 1], end = n.at.add(n.length);
        if (next.at.cmp(end) > 0) { from = next.at; best = -1; worth = -1; continue; }
        const w = n.length.valueOf() * 4 + Math.min(4, Math.abs(midi(next.notes[0]) - midi(n.notes[0]))) * 0.12 + (n.close ? 1 : 0) + (end.sub(from).valueOf() / most) * 0.8;
        if (w >= worth && end.sub(from).valueOf() > most * 0.4) { worth = w; best = i; }
        if (next.at.add(next.length).sub(from).valueOf() > most && best >= 0) {
            const b = notes[best], gap = F(1, 16);
            b.ornaments = (b.ornaments || []).concat('breath');
            if (b.length.cmp(F(1, 4)) >= 0) b.length = b.length.sub(gap);
            from = notes[best + 1].at;
            i = best;
            best = -1;
            worth = -1;
        }
    }
    return new Line(notes, l.span);
}

/**
 * What is heard, bar by bar as printed: for each bar the level of every part in
 * decibels, and who leads. `lead` names the part with the tune (the highest part
 * sounding if not); `covered` is by how much the others together drown it, 0 when
 * they do not.
 */
export function balance(score, options) {
    const o = options || {}, p = score.perform({ human: 0, seed: 1, repeats: false }), bars = score.bars.map(() => score.parts.map(() => ({ power: 0, top: 0, time: 0 })));
    for (const n of p.notes) {
        const part = score.parts[n.part];
        if (part.percussion) continue;
        const b = bars[n.bar][n.part], db = 40 * Math.log10(n.velocity / 80) + carry(part.instrument, n.midi);
        b.power += 10 ** (db / 10) * n.duration;
        b.time += n.duration;
        b.top += n.midi * n.duration;
    }
    return bars.map((list, bar) => {
        const sounding = list.map((x, part) => ({ part, x })).filter(({ x }) => x.time), span = p.bars[bar + 1] ? p.bars[bar + 1].time - p.bars[bar].time : p.duration - p.bars[bar].time;
        if (!sounding.length) return { bar, levels: list.map(() => null), lead: -1, covered: 0 };
        const named = o.lead === undefined ? -1 : typeof o.lead === 'number' ? o.lead : score.parts.findIndex((x) => x.name === o.lead);
        const lead = sounding.some((s) => s.part === named) ? named : sounding.reduce((a, b) => (b.x.top / b.x.time > a.x.top / a.x.time ? b : a)).part;
        const levels = list.map((x) => (x.time ? Math.round(100 * Math.log10(x.power / span)) / 10 : null)), others = sounding.filter((s) => s.part !== lead).reduce((a, s) => a + s.x.power, 0);
        // Four players softer than one still make a wall: six decibels are allowed them.
        return { bar, levels, lead, covered: others ? Math.max(0, Math.round((10 * Math.log10(others / list[lead].power) - 6) * 10) / 10) : 0 };
    });
}
