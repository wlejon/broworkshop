// say.js — words spoken, by the voice that sings them.
//
//   import { read } from '/lib/sing/say.js';
//   import { sing } from '/lib/sing/voice.js';
//   const line = read('Where does a *duck* go, with no river?', { pitch: 290, pace: 0.9 });
//   const samples = sing(line, { size: 1.12 });              // a child
//   line.sounds; line.words;                                 // when each is, for a mouth and a face
//
// read() is to speech what layOut() is to a song: which sounds, how long, how high, how
// loud. How a word is said comes from the engine (bro.tts.ipa, which needs its lexicon), or is
// written: read({ ipa: 'ˈO nˈO.' }). A word between *stars* is the one that is meant.
//
// How it goes: a stressed syllable is longer, higher and louder; the last of a phrase
// is drawn out; the voice comes down as its breath goes. A full stop falls, a comma
// waits up, a question that begins with its asking word falls too, and any other rises.
import { PHONES } from '/lib/sing/phones.js';

const IPA = {
    ɑ: 'AA', æ: 'AE', ʌ: 'AH', ə: 'AX', ɐ: 'AX', ᵊ: 'AX', ɔ: 'AO', ɛ: 'EH', ɜ: 'ER', ɪ: 'IH', ᵻ: 'IH', i: 'IY', ʊ: 'UH', u: 'UW', A: 'EY', I: 'AY', O: 'OW', W: 'AW', Y: 'OY',
    b: 'B', d: 'D', f: 'F', h: 'HH', j: 'Y', k: 'K', l: 'L', m: 'M', n: 'N', p: 'P', s: 'S', t: 'T', v: 'V', w: 'W', z: 'Z', ɡ: 'G', g: 'G', ŋ: 'NG', ɹ: 'R', r: 'R', ʃ: 'SH', ʒ: 'ZH', ð: 'DH', θ: 'TH', ʧ: 'CH', ʤ: 'JH', ɾ: 'DX', ʔ: 'T',
};
const LONG = { IH: 80, EH: 95, AH: 90, UH: 82, AX: 58, AE: 130, IY: 118, UW: 118, AA: 140, AO: 140, ER: 125, EY: 140, AY: 165, OW: 145, AW: 170, OY: 185 };   // ms
const DULL = new Set(['P', 'T', 'K', 'F', 'S', 'TH', 'SH', 'CH']);
const vowel = (p) => PHONES[p].kind === 'vowel';
const ASKING = /^(who|what|where|when|why|which|whose|how)\b/i;

/** Can a syllable begin so? */
const begins = (c) => {
    if (!c.length) return true;
    if (c.length === 1) return c[0] !== 'NG' && c[0] !== 'DX';
    const [a, b] = c.slice(-2), two = a === 'S' ? 'PTKLWMN'.includes(b) && b.length === 1 : b === 'R' ? ['P', 'B', 'T', 'D', 'K', 'G', 'F', 'TH', 'SH'].includes(a) : b === 'L' ? ['P', 'B', 'K', 'G', 'F'].includes(a) : b === 'W' ? ['K', 'T', 'D', 'G', 'HH', 'TH'].includes(a) : b === 'Y' && !['R', 'L', 'W'].includes(a);
    return two && (c.length === 2 || (c.length === 3 && c[0] === 'S' && 'PTK'.includes(a)));
};

/** Written sounds as words of syllables: [{ parts: [{ on, vowel, off, stress }], stop }]. */
function wordsOf(ipa) {
    return ipa.trim().split(/\s+/).map((written) => {
        const seq = [];
        let stop = '', stress = 0;
        for (const c of written) {
            if (c === 'ˈ') stress = 1; else if (c === 'ˌ') stress = 0.5;
            else if (IPA[c]) {
                const phone = IPA[c], before = seq[seq.length - 1];
                // A vowel gone into its R is one sound.
                if (phone === 'R' && before && (before.phone === 'ER' || (before.phone === 'AX' && c === 'ɹ'))) { before.phone = 'ER'; continue; }
                seq.push({ phone, stress: vowel(phone) ? stress : 0 });
                if (vowel(phone)) stress = 0;
            } else if ('.,?!;:—…'.includes(c)) stop = c === ';' || c === ':' || c === '—' ? ',' : c === '…' ? '.' : c;
            else if (!'“”"\'‘’()-ː'.includes(c)) throw new Error(`'${c}' in '${written}' is not a sound this voice has`);
        }
        const at = seq.flatMap((s, i) => (vowel(s.phone) ? [i] : [])), parts = [];
        if (seq.length && !at.length) throw new Error(`'${written}' has no vowel to say`);
        let from = 0;
        at.forEach((i, k) => {
            const next = at[k + 1] ?? seq.length, between = seq.slice(i + 1, next).map((s) => s.phone);
            let cut = between.length;
            if (k + 1 < at.length) { cut = 0; while (!begins(between.slice(cut))) cut++; }
            parts.push({ on: seq.slice(from, i).map((s) => s.phone), vowel: seq[i].phone, stress: seq[i].stress, off: between.slice(0, cut).map((p) => (p === 'L' ? 'LL' : p)) });
            from = i + 1 + cut;
        });
        return { parts, stop };
    });
}

/** A line broken off: the sound that is being made at `at` s (and those that end its syllable) is the last. Null when nothing has been said by then. */
export function brokenOff(line, at) {
    const now = line.sounds.findLast((s) => s.from <= at); if (!now) return null;
    const notes = line.notes.slice(0, now.note + 1).map((n) => ({ ...n })), sounds = line.sounds.filter((s) => s.note <= now.note), end = sounds[sounds.length - 1].to;
    notes[notes.length - 1].last = true;
    return { ...line, notes, sounds, end, words: line.words.filter((w) => w.from < end) };
}

/**
 * A line, laid out to be spoken by sing(). `pitch` (Hz) where the voice rests and `range`
 * (semitones) how far it goes from it; `pace` 1 is easy talk, more is quicker; `loud` 0 to 1;
 * `lead` s before the first sound; `end`, 'fall' or 'rise', where the marks do not say.
 */
export function read(text, { pitch = 215, range = 5, pace = 1, loud = 0.5, lead = 0.6, end: turn = null } = {}) {
    const plain = typeof text === 'string' ? text.replace(/\*/g, '') : null, ipa = plain === null ? text.ipa : bro.tts.ipa(plain);
    if (!ipa) throw new Error(plain === null ? 'read() takes a text, or { ipa }' : `nothing to say in '${text}'`);
    const words = wordsOf(ipa).filter((w, i, all) => { if (!w.parts.length && i) all[i - 1].stop ||= w.stop; return w.parts.length; });
    const spelt = plain === null ? [] : text.trim().split(/\s+/).filter((w) => /[a-z0-9]/i.test(w));
    if (/\*/.test(text) && spelt.length !== words.length) throw new Error(`cannot tell which word is meant in '${text}': it is said as ${words.length} words (${ipa}) and written as ${spelt.length}`);
    words.forEach((w, i) => { w.text = (spelt.length === words.length ? spelt[i] : '').replace(/[*.,?!;:“”"]/g, ''); w.meant = spelt.length === words.length && /\*/.test(spelt[i]); });

    // Phrases: from one stop to the next.
    const phrases = [[]];
    for (const w of words) { phrases[phrases.length - 1].push(w); if (w.stop) phrases.push([]); }
    if (!phrases[phrases.length - 1].length) phrases.pop();

    const sounds = [], notes = [], tune = [], force = [];
    let t = lead;
    for (const phrase of phrases) {
        const stop = phrase[phrase.length - 1].stop || '.', all = phrase.flatMap((w) => w.parts.map((s, i) => ({ ...s, word: w, i })));
        const wide = range * (stop === '!' ? 1.45 : 1), some = all.some((s) => s.word.meant), start = t;
        const strong = all.filter((s) => s.stress === 1), last = [...strong].reverse().find((s) => !some || s.word.meant) ?? strong[strong.length - 1] ?? all[all.length - 1];
        const falls = turn ? turn === 'fall' : stop !== '?' || ASKING.test(phrase[0].text);
        phrase.forEach((w) => { w.from = null; });
        const spots = [];
        all.forEach((s, k) => {
            const z = k === all.length - 1, meant = s.word.meant && s.stress === 1, note = notes.length;
            const put = (phone, len) => { sounds.push({ phone, from: t, to: t + len, note }); t += len; };
            const cons = (p, slow) => put(p, (PHONES[p].len * slow + (PHONES[p].puff ?? 0) * (s.stress ? 1 : 0.6) + (PHONES[p].hold ?? 0)) / pace ** 0.6);
            s.word.from ??= t;
            for (const p of s.on) cons(p, (s.on.length > 1 ? 0.72 : 0.88) * (meant ? 1.25 : 1));
            let len = LONG[s.vowel] / 1000 * (meant ? 1.5 : s.stress === 1 ? 1.2 : s.stress ? 1 : 0.85) * (z ? (stop === ',' ? 1.4 : 1.65) : 1) * (s.word.parts.length > 2 ? 0.88 : 1);
            if (s.off.length && DULL.has(s.off[0])) len *= 0.78;
            const v = t; put(s.vowel, Math.max(0.045, len / pace));
            for (const p of s.off) cons(p, (s.off.length > 1 ? 0.72 : 0.85) * (z ? 1.25 : 1));
            s.word.to = t;
            notes.push({ from: v, to: t, hz: pitch, first: k === 0, last: z, end: t, stress: meant ? 1.5 : s.stress });
            spots.push({ s, v, to: t, meant });
        });
        // Its tune, in semitones from where the voice rests, at times.
        const long = t - start, line = (at) => wide * 0.45 * (1 - 1.3 * (at - start) / long);
        tune.push([start - 0.05, line(start) + (stop === '!' ? 1 : 0)]);
        for (const { s, v, to, meant } of spots) {
            const len = to - v, up = meant ? 1.25 : s.stress === 1 ? (some ? 0.35 : 0.7) : s.stress ? 0.2 : 0;
            if (s === last) {
                tune.push([v - 0.02, line(v) + wide * up * 0.55], [v + len * 0.3, line(v) + wide * up]);
                if (falls) tune.push([Math.min(v + len * 0.95, v + 0.32), -wide * (stop === ',' ? 0.05 : 0.7)]);
            } else if (up) tune.push([v - 0.03, line(v) + wide * up * 0.35], [v + len * 0.45, line(v) + wide * up], [to + 0.02, line(to) + wide * up * 0.15]);
            else tune.push([v + len * 0.5, Math.min(line(v), tune[tune.length - 1][1] + 1.5) - 0.4]);
            force.push([v + len * 0.4, (s.stress ? 0.06 + 0.06 * s.stress : -0.07) + (meant ? 0.07 : 0) - 0.12 * (v - start) / long]);
        }
        tune.push([t + 0.02, stop === ',' ? wide * 0.35 : falls ? -wide * 0.8 : wide * 1.5]);
        t += (stop === ',' ? 0.2 : 0.42) / pace;
    }
    const end = sounds[sounds.length - 1].to;
    tune.sort((a, b) => a[0] - b[0]);
    const along = (list) => (at) => {
        if (at <= list[0][0]) return list[0][1];
        for (let i = 1; i < list.length; i++) if (at < list[i][0]) { const [a, u] = list[i - 1], [b, v] = list[i], k = (at - a) / (b - a || 1); return u + (v - u) * k * k * (3 - 2 * k); }
        return list[list.length - 1][1];
    };
    const high = along(tune), hard = along(force);
    return { sounds, notes, end, words: words.map((w) => ({ text: w.text, from: w.from, to: w.to, stress: w.meant ? 1.5 : Math.max(...w.parts.map((s) => s.stress)) })), pitch: (at) => pitch * 2 ** (high(at) / 12), effort: (at) => loud + hard(at) };
}
