// speech.js — what a mouth does while a line is said, and voices for a cast.
//
//   const lips = lipsFor('Is this seat taken?', take.words);      // for lib/draw/act.js's `says`
//   const voice = madeVoice({ pitch: 150, size: 0.86 });          // one for lib/film/voices.js, with no weights
//
// Which sounds a text has, and how they share a word's time, comes from lib/sing/say.js (the engine's
// lexicon); when each word is said, from the take. So the lips are right for whoever spoke it.

import { read } from '/lib/sing/say.js';
import { sing } from '/lib/sing/voice.js';

/** A line's words without the stars about those that are meant, and which those are. */
export function plainOf(text) {
    const meant = [], words = text.split(/\s+/).filter(Boolean).map((w, i) => { if (/\*/.test(w)) meant.push(i); return w.replace(/\*/g, ''); });
    return { text: words.join(' '), meant };
}

// Where the lexicon is not there: a sound for each letter, near enough for lips.
const LETTERS = { a: 'AE', e: 'EH', i: 'IH', o: 'OW', u: 'AH', y: 'IY', b: 'B', c: 'K', d: 'D', f: 'F', g: 'G', h: 'HH', j: 'JH', k: 'K', l: 'L', m: 'M', n: 'N', p: 'P', q: 'K', r: 'R', s: 'S', t: 'T', v: 'V', w: 'W', x: 'S', z: 'Z' };
function spelt(words) {
    const sounds = [];
    for (const w of words) {
        const list = [...w.text.toLowerCase().replace(/e\b(?=\W*$)/, '').replace(/(.)\1/g, '$1')].map((c) => LETTERS[c]).filter(Boolean), long = list.map((p) => ('AEIOU'.includes(p[0]) ? 2 : 1)), all = long.reduce((n, x) => n + x, 0);
        let at = w.from;
        (list.length ? list : ['AX']).forEach((phone, i) => { const to = at + (w.to - w.from) * (all ? long[i] / all : 1); sounds.push({ phone, from: at, to }); at = to; });
    }
    return sounds;
}

/**
 * A spoken line laid out as lib/sing/say.js lays one out, { sounds, words, end }, by the words' times
 * in the take: [{ from, to, text }] in seconds. `meant` are the places of words to nod on.
 */
export function lipsFor(text, words, { meant = [], ipa = null } = {}) {
    if (!words.length) throw new Error(`animate: no words are timed in "${text}"`);
    const timed = words.map((w) => ({ ...w, to: Math.max(w.to, w.from + 0.03) }));
    let line = null;
    try { line = read(ipa ? { ipa } : text, { lead: 0 }); } catch { /* no lexicon, or a word it does not know */ }
    const stress = (i, own) => (meant.includes(i) ? 1.5 : own);
    if (!line) return { sounds: spelt(timed), words: timed.map((w, i) => ({ ...w, stress: stress(i, w.text.length > 4 ? 1 : 0) })), end: timed[timed.length - 1].to };
    // As read, and as said: the same places in both.
    const same = line.words.length === timed.length, knots = same
        ? line.words.flatMap((w, i) => [[w.from, timed[i].from], [w.to, timed[i].to]])
        : [[line.words[0].from, timed[0].from], [line.words[line.words.length - 1].to, timed[timed.length - 1].to]];
    for (let i = 1; i < knots.length; i++) knots[i][1] = Math.max(knots[i][1], knots[i - 1][1]);
    const to = (t) => {
        let i = 1;
        while (i < knots.length - 1 && t > knots[i][0]) i++;
        const [[a, u], [b, v]] = [knots[i - 1], knots[i]];
        return b - a < 1e-6 ? u : u + (v - u) * Math.min(1, Math.max(0, (t - a) / (b - a)));
    };
    const said = same ? line.words.map((w, i) => ({ text: timed[i].text, from: timed[i].from, to: timed[i].to, stress: stress(i, w.stress) })) : timed.map((w, i) => ({ ...w, stress: stress(i, w.text.length > 4 ? 1 : 0) }));
    // Each sound by its own word: where two words are read without a pause, one may still have been made between them.
    const placed = (s) => {
        if (!same) return [to(s.from), to(s.to)];
        const mid = (s.from + s.to) / 2;
        let i = 0;
        while (i < timed.length - 1 && line.words[i + 1].from <= mid) i++;
        const w = line.words[i], q = timed[i], at = (t) => q.from + (q.to - q.from) * Math.min(1, Math.max(0, (t - w.from) / Math.max(1e-6, w.to - w.from)));
        return [at(s.from), at(s.to)];
    };
    return { sounds: line.sounds.map((s) => { const [from, till] = placed(s); return { phone: s.phone, from, to: till }; }).filter((s) => s.to > s.from), words: said, end: timed[timed.length - 1].to };
}

/**
 * A voice of lib/sing, made and not recorded: `pitch` in Hz, `size` of the head (over 1 a child's, below it a
 * man's), `pace`, `range` in semitones. It needs the engine's lexicon and no weights.
 */
export function madeVoice({ pitch = 215, size = 1, pace = 1, range = 5, breathy = 0.35, seed = 1 } = {}) {
    return {
        key: `made ${pitch} ${size} ${pace} ${range} ${breathy} ${seed}`,
        speak(text) {
            const line = read(text, { pitch, pace, range, lead: 0.3 }), samples = sing(line, { size, breathy, seed }), count = text.split(/\s+/).filter(Boolean).length;
            return { samples, sampleRate: 48000, words: line.words.length === count ? line.words.map((w) => ({ text: w.text, start: w.from, end: w.to })) : null };
        },
    };
}

/** A laugh or a sigh by such a voice: { samples, sampleRate }. */
export function madeSound(kind, { pitch = 215, size = 1, breathy = 0.5, seed = 1 } = {}) {
    const SAID = { laugh: ['hˈʌ hʌ hʌ hˈʌ hʌ!', 1.7, 1.25, 7], chuckle: ['hˈʌ hʌ hʌ.', 1.7, 1.12, 5], sigh: ['hˈʌ.', 0.55, 0.95, 6], gasp: ['hˈʌ!', 1.8, 1.3, 4] };
    if (!SAID[kind]) throw new Error(`animate: no sound "${kind}": ${Object.keys(SAID).join(', ')}`);
    const [ipa, pace, high, range] = SAID[kind];
    return { samples: sing(read({ ipa }, { pitch: pitch * high, pace, range, lead: 0.12 }), { size, breathy: kind === 'sigh' ? 0.9 : breathy, seed }), sampleRate: 48000 };
}
