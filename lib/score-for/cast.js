// cast.js — who does what in a cue: the players by what each is good for, and where on
// its instrument each lies.

const S = bro.score;
const LOW = ['double bass', 'bass guitar', 'synth bass', 'tuba', 'contrabassoon', 'cello', 'bassoon', 'bass clarinet', 'trombone', 'bass trombone', 'bass'];
const RINGS = ['glockenspiel', 'tubular bells', 'timpani', 'xylophone'];
const between = (x, a, b) => Math.max(a, Math.min(b, x));

/**
 * The players by their part: {all, info(name), tunes, sustain, figures, bass, strikes,
 * drums}. The lowest of them is the bass and nobody's tune while there are others.
 */
export function castOf(names) {
    if (!names.length) throw new RangeError("lib/score-for: nobody plays: 'instruments: Flute, Harp, Cello'");
    if (new Set(names).size !== names.length) throw new RangeError(`lib/score-for: two parts have one name: call them ${names[0]} I and ${names[0]} II`);
    const infos = new Map(names.map((n) => { const i = S.instrumentInfo(n); if (!i) throw new RangeError(`lib/score-for: there is no instrument '${n}'`); return [n, i]; })), info = (n) => infos.get(n);
    const drums = names.find((n) => info(n).family === 'drums') || null, pitched = names.filter((n) => info(n).family !== 'drums' && !RINGS.includes(info(n).name));
    const lows = pitched.filter((n) => LOW.includes(info(n).name)).sort((a, b) => LOW.indexOf(info(a).name) - LOW.indexOf(info(b).name));
    const figures = pitched.filter((n) => ['keyboard', 'mallets', 'plucked'].includes(info(n).family) && !LOW.includes(info(n).name)), others = pitched.filter((n) => !figures.includes(n));
    const bass = others.length > 1 || figures.length ? lows[0] || null : null, high = (n) => -(info(n).easy[0] + info(n).easy[1]), sustain = others.filter((n) => n !== bass).sort((a, b) => high(a) - high(b));
    return { all: names, info, tunes: sustain.length ? sustain : figures.length ? figures : [bass], sustain, figures, bass, drums, strikes: [...names.filter((n) => RINGS.includes(info(n).name) || info(n).name === 'celesta'), ...figures].filter((n, i, all) => all.indexOf(n) === i) };
}

/** Where a tune lies on an instrument, as [low, high] in MIDI: its singing register, a little higher the more goes on. */
export function tuneRange(info, energy) {
    const low = between(info.easy[1] - 24, info.easy[0], 67) + Math.round(3 * energy - 1);
    return [Math.max(info.range[0], low), Math.min(info.range[1], low + 19)];
}
/** Where the voice of so many from the top of an accompaniment lies: an octave and a third, on this instrument. */
export function voiceRange(info, place) {
    const low = between([62, 57, 52][Math.min(2, place)], info.easy[0], info.easy[1] - 15);
    return [low, low + 15];
}
export function bassRange(info) { const low = between(33, info.easy[0], info.easy[1] - 16); return [low, low + 16]; }
/** What the hands of a figure reach: options for `hands`. */
export function handRange(info) {
    const [low, high] = info.easy;
    if (info.clefs.length > 1 && low <= 45) return { bass: ['E2', 'F3'], low: 'G3', high: 'E5' };
    return { bass: [low, low + 12], low: Math.min(low + 7, high - 16), high: Math.min(high, low + 28) };
}
/** The same for a left hand alone, under a tune in the right. */
export const LEFT = { bass: ['C2', 'C3'], low: 'C3', high: 'F4' };
export const middle = ([a, b]) => (a + b) / 2;
