// plan.js — a piece before its notes: sections, their keys, phrases that ask and
// answer, where each closes and how, and how the whole rises and falls.
//
//   const p = plan({ form: 'ABA', key: 'E minor', phrase: 8 });
//   p.sections[0].phrases[0];   // { kind: 'period', from: 1, bars: 8, cadence: 'perfect', parts: [...], peak: 6 }
//   p.energy[12];               // 0 to 1, for bar 13

const S = bro.score;

// What the bars of a phrase do, as shares of it. A sentence says an idea, says it
// again otherwise, then breaks it up and drives on; a period asks and answers.
const KINDS = {
    sentence: [['idea', 1, 'as it is'], ['idea', 1, 'moved or over other harmony'], ['fragments', 1, 'half of it, twice, harmony quicker'], ['close', 1, 'new, to the cadence']],
    period: [['idea', 1, 'as it is'], ['contrast', 1, 'to a half close'], ['idea', 1, 'as it was'], ['close', 1, 'to the full close']],
    spinning: [['idea', 1, 'as it is'], ['sequence', 2, 'moved by step each time'], ['close', 1, 'to the cadence']],
    coda: [['echo', 1, 'the end of the idea'], ['close', 1, 'slower, over the tonic']],
};
const between = (a, b, x) => a + (b - a) * Math.max(0, Math.min(1, x));

/** The key a contrasting section goes to: the dominant from major, the relative major from minor; for a third one the subdominant side. */
export function awayFrom(key, nth) {
    const k = S.key(key), minor = k.mode === 'minor';
    return S.keyName(nth ? { fifths: k.fifths - 1, mode: k.mode } : minor ? { fifths: k.fifths, mode: 'major' } : { fifths: k.fifths + 1, mode: 'major' });
}

/** The bars of one phrase and what each group is for. */
export function phrase(kind, from, bars, cadence) {
    const shape = KINDS[kind];
    if (!shape) throw new RangeError(`lib/compose: a phrase is ${Object.keys(KINDS).join(', ')}, not '${kind}'`);
    const whole = shape.reduce((a, s) => a + s[1], 0), parts = [];
    let at = 0, sum = 0;
    for (const [role, share, how] of shape) { sum += share; const end = Math.round(bars * sum / whole); if (end > at) parts.push({ role, how, from: from + at, bars: end - at }); at = end; }
    return { kind, from, bars, cadence: cadence || 'perfect', parts, peak: from + Math.min(bars - 1, Math.round(bars * 0.68)) };
}

/**
 * A plan: `form` as letters ('AABA'; a small letter 'a' is a section come back
 * varied), `phrase` the bars of each, `phrases` how many a section has, `keys` and
 * `kinds` by letter over what is usual, `coda` in bars, `peak` where in the whole
 * the summit is.
 */
export function plan(options) {
    const o = Object.assign({ form: 'ABA', key: 'C', phrase: 8, phrases: 1, coda: 0, peak: 0.68, keys: {}, kinds: {} }, options), seen = new Map(), sections = [];
    let bar = 1;
    const letters = [...o.form];
    letters.forEach((letter, i) => {
        const name = letter.toUpperCase(), before = seen.get(name), nth = seen.size, home = name === letters[0].toUpperCase();
        const key = o.keys[name] || (home ? S.keyName(S.key(o.key)) : before ? before.key : awayFrom(o.key, nth - 1)), final = i === letters.length - 1;
        const section = { name: letter, key, from: bar, bars: 0, again: before ? before.from : 0, change: before ? (letter === name ? 'one thing at least: register, texture, or a new close' : 'its rhythm or accompaniment new') : '', phrases: [] };
        for (let k = 0; k < o.phrases; k++) {
            // Before a return the harmony waits on the dominant.
            const open = k < o.phrases - 1 || !final && letters[i + 1].toUpperCase() !== name && !home;
            const p = phrase(o.kinds[name] || (home ? 'period' : 'sentence'), bar, o.phrase, open ? 'half' : 'perfect');
            section.phrases.push(p);
            bar += o.phrase;
            section.bars += o.phrase;
        }
        if (!before) seen.set(name, section);
        sections.push(section);
    });
    if (o.coda) { sections.push({ name: 'coda', key: sections[0].key, from: bar, bars: o.coda, again: 0, change: '', phrases: [phrase('coda', bar, o.coda, 'plagal')] }); bar += o.coda; }
    const bars = bar - 1;
    return { key: S.keyName(S.key(o.key)), bars, sections, phrases: sections.flatMap((s) => s.phrases), energy: energyOf(sections.flatMap((s) => s.phrases), bars, o.peak), peak: Math.round(bars * o.peak) };
}

// Sections given as [name, key, bars, what it is for], one after another, as a plan.
function laidOut(key, list, options) {
    const o = Object.assign({ phrase: 8, peak: 0.7 }, options), sections = [];
    let bar = 1;
    for (const [name, where, bars, role, kind] of list) {
        if (!bars) continue;
        const phrases = [], count = Math.max(1, Math.round(bars / o.phrase));
        for (let i = 0, at = 0; i < count; i++) { const end = Math.round(bars * (i + 1) / count); phrases.push(phrase(kind || 'sentence', bar + at, end - at, i < count - 1 || role.includes('open') ? 'half' : 'perfect')); at = end; }
        sections.push({ name, key: where, from: bar, bars, role, phrases });
        bar += bars;
    }
    const bars = bar - 1, phrases = sections.flatMap((s) => s.phrases);
    return { key, bars, sections, phrases, energy: energyOf(phrases, bars, o.peak), peak: Math.round(bars * o.peak), at: (name) => sections.find((s) => s.name === name) };
}

/**
 * A sonata's plan: two themes in two keys, their ideas worked out, and both again at
 * home. Bars of each section can be given: { intro, first, bridge, second, closing,
 * development, retransition, coda }. `at(name)` finds one; the second round has the
 * names with 'again' ('second again').
 */
export function sonata(options) {
    const o = Object.assign({ key: 'C', intro: 0, first: 16, bridge: 8, second: 16, closing: 8, development: 24, retransition: 8, coda: 8 }, options), key = S.keyName(S.key(o.key)), away = awayFrom(key), k = S.key(key), minor = k.mode === 'minor';
    // Of a minor piece the second theme may come back in the major of the same tonic.
    const home = minor && o.brighten ? S.keyName({ fifths: k.fifths + 3, mode: 'major' }) : key, far = S.keyName({ fifths: k.fifths - (minor ? 1 : 0), mode: 'minor' });
    return laidOut(key, [
        ['intro', key, o.intro, 'open: slow, the ideas in the dark'], ['first', key, o.first, 'the first theme: a rhythm to be known by', 'period'], ['bridge', away, o.bridge, 'open: breaks the first theme up and leaves the key', 'spinning'],
        ['second', away, o.second, 'the second theme: another character, other players', 'period'], ['closing', away, o.closing, 'closes there, with the first theme in it'],
        ['development', far, o.development, 'open: fragments, sequences, far keys, the summit near its end', 'spinning'], ['retransition', key, o.retransition, 'open: over the dominant, thinner, waiting', 'spinning'],
        ['first again', key, Math.ceil(o.first / 2), 'the first theme, shorter and by more players', 'period'], ['bridge again', key, Math.ceil(o.bridge / 2), 'open: turns back before it leaves', 'spinning'],
        ['second again', home, o.second, 'the second theme, at home now', 'period'], ['coda', home, o.coda, 'the first theme has the last word', 'coda'],
    ], o);
}

const WAYS = [
    ['figured', 'the tune in running notes over its own bass'], ['singing', 'the tune in the tenor, chords about it'], ['dance', 'its harmony in another rhythm, short and light'], ['dark', 'in the other mode, slower, with chords from further away'],
    ['two voices', 'as a canon or in two parts, bare'], ['brilliant', 'broken chords through all octaves, loud'], ['still', 'little left of it, high and slow'], ['march', 'dotted, in full chords'],
];
/**
 * A theme and variations: the theme's `bars`, `count` variations, each with something
 * to do that the one before did not; one in the other mode about two thirds in, the
 * last the fullest, and the theme again if `return` is set.
 */
export function variations(options) {
    const o = Object.assign({ key: 'C', bars: 16, count: 6, return: false }, options), k = S.key(o.key), key = S.keyName(k), minor = k.mode === 'minor', turned = S.keyName({ fifths: k.fifths + (minor ? 3 : -3), mode: minor ? 'major' : 'minor' });
    const dark = Math.max(1, Math.round(o.count * 0.62)), rest = WAYS.filter((w) => w[0] !== 'dark' && w[0] !== 'brilliant'), list = [['theme', key, o.bars, 'plain, so that it can be known again', 'period']];
    for (let i = 1, r = 0; i <= o.count; i++) {
        const way = i === dark ? WAYS[3] : i === o.count ? WAYS[5] : rest[r++ % rest.length];
        list.push([`variation ${i}`, i === dark ? turned : key, o.bars, `${way[0]}: ${way[1]}`, 'period']);
    }
    if (o.return) list.push(['theme again', key, o.bars, 'as at first, and heard otherwise', 'period']);
    return laidOut(key, list, Object.assign({ peak: 0.85 }, options));
}

/** How much goes on in each bar, 0 to 1: one long arch to the summit, a smaller one over each phrase, and rest at the end. */
export function energyOf(phrases, bars, peak) {
    const top = Math.max(1, bars * (peak || 0.68)), out = [];
    for (let b = 1; b <= bars; b++) {
        const long = b <= top ? between(0.3, 0.9, (b - 1) / (top - 1 || 1)) : between(0.9, 0.16, (b - top) / (bars - top || 1));
        const p = phrases.find((x) => b >= x.from && b < x.from + x.bars), x = p ? (b - p.from) / (p.bars - 1 || 1) : 0.5, y = p ? (p.peak - p.from) / (p.bars - 1 || 1) || 0.5 : 0.5;
        out.push(Math.round(Math.max(0, Math.min(1, long + 0.16 * (x < y ? x / y : 1 - (x - y) / (1 - y || 1)) - 0.08)) * 100) / 100);
    }
    return out;
}
