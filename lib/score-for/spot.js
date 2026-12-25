// spot.js — what music has to fit: a picture as times, and a page of words about it.
//
//   const picture = pictureOf(film, { voices: 'Narrator' });
//   // { seconds, fps, scenes: [{ name, at, to, inside: [{ name, at }] }], speech: [{ from, to }], words, cues }
//   const words = brief(`
//       title: The lean
//       mood: curious, calm
//       instruments: Flute, Harp, Violin, Cello
//       theme earth: D5:4. E5:8 F#5:2
//       scene Globe: subject earth; energy 0.6; slows
//       hit Globe+3.3: it leans`);
//
// All times are seconds. A picture may as well be written by hand: `{ seconds, scenes: [{ name, at }] }`.

import { endOf, filmLength, nameOf } from '/lib/film/film.js';
import { parseScript } from '/lib/film/narration.js';
import { rateOf } from '/lib/film/time.js';
import { guessWords, silentVoice } from '/lib/film/voices.js';

const SPEAKS = /narrat|voice|speech|dialog/i;

/** Shots shorter than `least` seconds are no scene of their own: a run of them is one, and their cuts are `inside` it. */
function gathered(shots, seconds, least) {
    const list = shots.map((s, i) => ({ name: s.name, at: s.at, to: i + 1 < shots.length ? shots[i + 1].at : seconds, inside: (s.inside || []).slice() })), out = [];
    for (let i = 0; i < list.length; i++) {
        const s = list[i];
        if (s.to - s.at >= least) { out.push(s); continue; }
        let k = i;
        while (k + 1 < list.length && list[k + 1].to - list[k + 1].at < least) k++;
        const run = list.slice(i, k + 1), whole = { name: s.name, at: s.at, to: run[run.length - 1].to, inside: run.flatMap((r, j) => (j ? [{ name: r.name, at: r.at }] : []).concat(r.inside)) }, before = out[out.length - 1];
        if (whole.to - whole.at >= least || !before && k + 1 >= list.length) out.push(whole);
        else if (before) { before.to = whole.to; before.inside.push({ name: whole.name, at: whole.at }, ...whole.inside); }
        else { const next = list[k + 1]; next.inside.unshift(...whole.inside, { name: next.name, at: next.at }); next.at = whole.at; next.name = whole.name; }
        i = k;
    }
    return out;
}

/** Stretches of speech, those less than `gap` apart as one. */
function joinedUp(list, gap) {
    const out = [];
    for (const s of list.slice().sort((a, b) => a.from - b.from)) { const last = out[out.length - 1]; if (last && s.from - last.to < gap) last.to = Math.max(last.to, s.to); else out.push({ from: s.from, to: s.to }); }
    return out;
}

/** A picture made whole and checked: scenes in order from 0, with their ends. */
export function pictureFrom(p, options) {
    const { least = 2.2, gap = 0.6 } = options || {};
    if (!p || !(p.seconds > 0)) throw new TypeError('lib/score-for: a picture has `seconds`, how long it is');
    const shots = (p.scenes || []).map((s, i) => ({ name: s.name || `Scene ${i + 1}`, at: s.at, inside: s.inside })).filter((s) => s.at < p.seconds - 1e-6);
    shots.forEach((s, i) => { if (!(s.at >= 0) || i && !(s.at > shots[i - 1].at)) throw new RangeError(`lib/score-for: scene '${s.name}' begins at ${s.at}, which is not after the one before`); });
    if (!shots.length || shots[0].at > 1e-6) shots.unshift({ name: 'Opening', at: 0 });
    return { seconds: p.seconds, fps: p.fps || 25, scenes: gathered(shots, p.seconds, least), speech: joinedUp(p.speech || [], gap), words: p.words || [], cues: p.cues || {} };
}

/**
 * What a film of lib/film has for music to fit: the cuts of a picture track (`track`, its
 * name or id, else the first with clips), where somebody speaks (the sound tracks named by
 * `voices`, else those called voice, narrator ...), and what is said, from its captions.
 */
export function pictureOf(film, options) {
    const o = options || {}, rate = rateOf(film), named = (t, list) => [].concat(list).some((x) => t.id === x || t.name === x);
    const track = o.track !== undefined ? film.tracks.find((t) => named(t, o.track)) : film.tracks.find((t) => t.kind === 'picture' && t.clips.length);
    if (!track) throw new RangeError(`lib/score-for: the film has no picture track${o.track !== undefined ? ` '${o.track}'` : ' with clips'}`);
    const voices = film.tracks.filter((t) => t.kind === 'sound' && (o.voices !== undefined ? named(t, o.voices) : SPEAKS.test(t.name || '')));
    const words = film.tracks.filter((t) => t.kind === 'captions').flatMap((t) => t.clips.flatMap((c) => guessWords(c.text, { seconds: c.len / rate }).map((w) => ({ text: w.text, from: c.at / rate + w.start, to: c.at / rate + w.end }))));
    return pictureFrom({
        seconds: filmLength(film) / rate, fps: rate, words, cues: Object.assign({}, o.cues),
        scenes: track.clips.map((c) => ({ name: nameOf(film, c), at: c.at / rate })), speech: voices.flatMap((t) => t.clips.map((c) => ({ from: c.at / rate, to: endOf(c) / rate }))),
    }, o);
}

/** A script for lib/film's narration timed before it is spoken: { words, speech, cues, end } in seconds, as a voice of common speed would say it. */
export function timed(script, options) {
    const { at = 0, gap = 0.35 } = options || {}, voice = silentVoice(), out = { words: [], speech: [], cues: {}, end: at };
    parseScript(script).forEach((l, i) => {
        const { words, samples, sampleRate } = voice.speak(l.text), start = out.end + (l.pause === undefined ? (i ? gap : 0) : l.pause);
        for (const w of words) out.words.push({ text: w.text, from: start + w.start, to: start + w.end });
        for (const name of Object.keys(l.cues)) { const w = words[l.cues[name]]; out.cues[name] = start + (w ? w.start : words[words.length - 1].end); }
        out.end = start + samples.length / sampleRate;
        out.speech.push({ from: start, to: out.end });
    });
    return out;
}

const bare = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Seconds of a place in a picture: a number, a scene ('Globe'), a scene and seconds after it ('Globe+3.3'), a cue, or words that are said ('"But it leans"'). */
export function whenIs(what, picture) {
    if (typeof what === 'number') return what;
    const text = String(what).trim(), said = /^"(.*)"$/.exec(text);
    if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
    if (said) {
        const want = bare(said[1]).split(' '), have = picture.words.map((w) => bare(w.text)), i = have.findIndex((_, k) => want.every((w, j) => have[k + j] === w));
        if (i < 0) throw new RangeError(`lib/score-for: nobody says ${text}`);
        return picture.words[i].from;
    }
    const m = /^(.*?)(?:\+(\d+(?:\.\d+)?))?$/.exec(text), name = m[1].trim(), later = Number(m[2] || 0);
    if (picture.cues[name] !== undefined) return picture.cues[name] + later;
    const all = picture.scenes.flatMap((s) => [s, ...s.inside]), s = all.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!s) throw new RangeError(`lib/score-for: there is no scene or cue '${name}': ${[...all.map((x) => x.name), ...Object.keys(picture.cues)].join(', ')}`);
    return s.at + later;
}

// ---- the page of words ---------------------------------------------------------------------

/**
 * What a mood is in music: `tempo` in beats a minute, `energy`, `mode`, `colour` of the
 * harmony (see `progress`), `lively`, how short the notes of its themes are, `leap`,
 * how far they jump, and `figure`, what a harp or a piano does.
 */
export const MOODS = {
    calm: { tempo: 72, energy: 0.3, mode: 'major', colour: 0.25, lively: 0.15, leap: 0.25, figure: '0 1 2 3 2 1' }, curious: { tempo: 96, energy: 0.45, mode: 'major', colour: 0.5, lively: 0.6, leap: 0.45, figure: '0 2* . 1* 3* .' },
    wonder: { tempo: 80, energy: 0.5, mode: 'major', colour: 0.8, lively: 0.3, leap: 0.6, figure: '0 1 2 3 4 3 2 1' }, bright: { tempo: 116, energy: 0.65, mode: 'major', colour: 0.2, lively: 0.7, leap: 0.5, figure: '0 2 1 2 3 2 1 2' },
    playful: { tempo: 120, energy: 0.55, mode: 'major', colour: 0.4, lively: 0.9, leap: 0.6, figure: '0* 23* . 13*' }, warm: { tempo: 84, energy: 0.4, mode: 'major', colour: 0.35, lively: 0.3, leap: 0.3, figure: '0 1 3 2' },
    hopeful: { tempo: 92, energy: 0.55, mode: 'major', colour: 0.3, lively: 0.4, leap: 0.5, figure: '0 1 2 3' }, grand: { tempo: 88, energy: 0.9, mode: 'major', colour: 0.3, lively: 0.35, leap: 0.7, figure: '0123> - 12 3 12 3' },
    tense: { tempo: 112, energy: 0.65, mode: 'minor', colour: 0.7, lively: 0.65, leap: 0.3, figure: '0 1 0 2' }, urgent: { tempo: 138, energy: 0.8, mode: 'minor', colour: 0.4, lively: 0.85, leap: 0.4, figure: '0 1 2 1' },
    sad: { tempo: 62, energy: 0.3, mode: 'minor', colour: 0.4, lively: 0.15, leap: 0.3, figure: '0 - 1 2 3 -' }, dark: { tempo: 66, energy: 0.4, mode: 'minor', colour: 0.6, lively: 0.2, leap: 0.3, figure: '0 - 1 -' },
    mysterious: { tempo: 76, energy: 0.35, mode: 'minor', colour: 0.9, lively: 0.35, leap: 0.45, figure: '0 . 3 . 1 2' },
};
/** Several moods as one: their numbers between them, the rest from the first. */
export function moodOf(names) {
    const list = names.map((n) => { if (!MOODS[n]) throw new RangeError(`lib/score-for: '${n}' is no mood: ${Object.keys(MOODS).join(', ')}`); return MOODS[n]; });
    if (!list.length) list.push(MOODS.calm);
    const out = Object.assign({}, list[0]);
    for (const k of Object.keys(out)) if (typeof out[k] === 'number') out[k] = list.reduce((a, m) => a + m[k], 0) / list.length;
    return out;
}

const names = (v) => v.split(',').map((x) => x.trim()).filter(Boolean), number = (v, what) => { const n = Number(v); if (v === '' || !isFinite(n)) throw new SyntaxError(`lib/score-for: '${v}' is no number for ${what}`); return n; };
const FIELDS = { subject: (v) => v, mood: names, energy: number, key: (v) => v, tempo: number, metre: (v) => v, instrument: (v) => v }, SIGNS = ['slows', 'held', 'silent', 'closes'];

/**
 * A page of words as data. Lines are `title`, `mood`, `instruments`, `key`, `tempo`,
 * `metre`, `seed`, `theme <subject>` with notes as `line` of lib/compose takes them,
 * `scene <name>` with fields apart by `;`, and `hit <where>` with what happens there.
 * A scene says `subject`, `mood`, `energy` 0 to 1, `key`, `tempo`, `metre`,
 * `instrument` (who has the tune), and `slows`, `held` (a fermata), `closes` or `silent`.
 */
export function brief(text) {
    if (typeof text !== 'string') return Object.assign({ title: '', mood: [], instruments: [], themes: {}, scenes: {}, hits: [], seed: 1 }, text);
    const out = { title: '', mood: [], instruments: [], themes: {}, scenes: {}, hits: [], seed: 1 };
    for (const row of text.split('\n').map((l) => l.trim()).filter((l) => l && l[0] !== '#')) {
        // What stands in quotes may have a colon of its own.
        const m = /^((?:"[^"]*"|[^:"])+):\s*(.*)$/.exec(row), head = m && /^(\S+)\s*(.*)$/.exec(m[1].trim());
        if (!m) throw new SyntaxError(`lib/score-for: '${row}' is not a line like 'mood: calm'`);
        const word = head[1].toLowerCase(), about = head[2].trim(), value = m[2].trim();
        if (word === 'theme' && about) out.themes[about.toLowerCase()] = value;
        else if (word === 'hit' && about) out.hits.push({ when: about, text: value });
        else if (word === 'scene' && about) {
            const s = out.scenes[about.toLowerCase()] = {};
            for (const field of value.split(';').map((f) => f.trim()).filter(Boolean)) {
                const f = /^(\S+)\s*(.*)$/.exec(field), k = f[1].toLowerCase();
                if (SIGNS.includes(k) && !f[2]) s[k] = true;
                else if (FIELDS[k] && f[2]) s[k] = FIELDS[k](f[2], k);
                else throw new SyntaxError(`lib/score-for: scene ${about} says '${field}', and knows ${[...Object.keys(FIELDS), ...SIGNS].join(', ')}`);
            }
        } else if (about) throw new SyntaxError(`lib/score-for: '${m[1]}' is not understood`);
        else if (word === 'mood' || word === 'instruments') out[word] = names(value);
        else if (word === 'tempo' || word === 'seed') out[word] = number(value, word);
        else if (word === 'title' || word === 'key' || word === 'metre') out[word] = value;
        else throw new SyntaxError(`lib/score-for: '${word}' is not understood: title, mood, instruments, key, tempo, metre, seed, theme, scene or hit`);
    }
    return out;
}
