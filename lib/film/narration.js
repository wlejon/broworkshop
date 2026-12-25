// narration.js — a script, spoken, laid into a film: its lines on a sound track, and the frames
// of its words and cues, to lay pictures and captions by.
//
//   const takes = await recordScript(`
//       Every pin is [cut]cut in two.
//
//       (0.8) The [key]key lifts them all to one line.`, voice, { dir: 'narration' });
//   [film, said] = layNarration(film, voiceTrack, takes, { at: 30 });
//   [film] = layToCues(film, pictures, [{ media: lock }, { media: section, cue: 'cut' }], said);
//   [film] = captionNarration(film, said);
//   film = duckUnder(film, music, voiceTrack);
//
// Lines are parted by an empty line. `[name]` is a cue at the word after it, or at the end of
// the line; `(0.8)` before a line is how many seconds of quiet come first.

import { addCaptions, captionsFromWords } from './captions.js';
import { addMedia, montage, place, setTrack } from './edit.js';
import { endOf, findClip } from './film.js';
import { measureLoudness } from './loudness.js';
import { writeSound } from './sound.js';
import { rateOf } from './time.js';
import { guessWords, voiced } from './voices.js';

// ── The script ──────────────────────────────────────────────────────────────

function lineOf(source) {
    if (typeof source !== 'string') {
        const line = lineOf(source.text);
        return { ...line, pause: source.pause === undefined ? line.pause : source.pause };
    }
    const quiet = /^\s*\((\d+(?:\.\d+)?)\)\s*/.exec(source), words = [], cues = {};
    for (const [token, cue] of (quiet ? source.slice(quiet[0].length) : source).matchAll(/\[([^\]]+)\]|[^\s[]+/g)) {
        if (cue === undefined) words.push(token);
        else if (cue in cues) throw new Error(`film: the cue ${cue} is in the script twice`);
        else cues[cue] = words.length;
    }
    return { text: words.join(' '), cues, ...(quiet ? { pause: Number(quiet[1]) } : {}) };
}

/** A script as lines: [{ text, cues: { name: index of its word }, pause }]. It may also be given as a list of texts or of { text, pause }. */
export function parseScript(script) {
    const lines = (Array.isArray(script) ? script : script.split(/\n[ \t]*\n/)).map(lineOf).filter((l) => l.text || Object.keys(l.cues).length), seen = new Set();
    for (const l of lines) {
        if (!l.text) throw new Error(`film: the cue ${Object.keys(l.cues)[0]} stands in a line with no words`);
        for (const name of Object.keys(l.cues)) {
            if (seen.has(name)) throw new Error(`film: the cue ${name} is in the script twice`);
            seen.add(name);
        }
    }
    return lines;
}

// ── Speaking it ─────────────────────────────────────────────────────────────

// A name for a text that another text will not have: two 32-bit hashes of it.
function nameFor(text) {
    let a = 0x811c9dc5, b = 5381;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        a = Math.imul(a ^ c, 0x01000193);
        b = (Math.imul(b, 33) + c) | 0;
    }
    return [a, b].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

const BEFORE = 0.04, AFTER = 0.14;

/**
 * A spoken line made ready to be laid: without the quiet at its ends, at `target` LUFS, its words
 * timed from its start. { samples, sampleRate, duration, words: [{ from, to, text }] }.
 */
export function prepareTake(text, { samples, sampleRate, words }, { target = -20 } = {}) {
    const timed = words || guessWords(text, { samples, sampleRate }), spans = voiced(samples, sampleRate);
    let from = 0, out = samples;
    if (spans.length) {
        from = Math.max(0, Math.round((spans[0].from - BEFORE) * sampleRate));
        out = samples.slice(from, Math.min(samples.length, Math.round((spans[spans.length - 1].to + AFTER) * sampleRate)));
        const now = measureLoudness([out, out], sampleRate).integrated;
        let most = 0;
        for (const v of out) most = Math.max(most, Math.abs(v));
        const gain = Math.min(Number.isFinite(now) ? 10 ** ((target - now) / 20) : 1, 0.95 / most);
        // In and out over two milliseconds, where the quiet was cut.
        const edge = Math.max(1, Math.round(sampleRate * 0.002)), n = out.length;
        for (let i = 0; i < n; i++) out[i] *= gain * Math.min(1, (i + 1) / edge, (n - i) / edge);
    }
    const duration = out.length / sampleRate, inside = (t) => Math.min(duration, Math.max(0, t - from / sampleRate));
    return { samples: out, sampleRate, duration, words: timed.map((w) => ({ from: inside(w.start), to: inside(w.end), text: w.text })) };
}

/**
 * Speak a script by a voice (voices.js), each line into a file of its own in `dir`: a list of
 * { text, path, duration, words, cues, pause }, cues in seconds from the line's start. A line that
 * the same voice has spoken before is taken from its file.
 */
export async function recordScript(script, voice, { dir, target = -20, onLine = null }) {
    const fs = require('fs'), lines = parseScript(script), takes = [];
    fs.mkdirSync(dir, { recursive: true });
    for (const line of lines) {
        const path = `${dir}/${nameFor(`${voice.key}|${target}|${line.text}`)}.wav`, notes = path.replace(/wav$/, 'json');
        let kept = null;
        if (fs.existsSync(path) && fs.existsSync(notes)) kept = JSON.parse(String(fs.readFileSync(notes, 'utf8')));
        if (!kept || kept.text !== line.text) {
            const take = prepareTake(line.text, await voice.speak(line.text), { target });
            kept = { text: line.text, duration: take.duration, words: take.words };
            writeSound(path, { samples: take.samples, sampleRate: take.sampleRate });
            fs.writeFileSync(notes, JSON.stringify(kept));
        }
        takes.push(takeOf(line, { path, ...kept }));
        if (onLine) onLine(takes.length, lines.length);
    }
    return takes;
}

/** A line of parseScript with what was spoken of it, { path, duration, words }, as layNarration takes it. */
export function takeOf(line, { path, duration, words }) {
    const count = line.text.split(' ').length;
    if (words.length !== count) throw new Error(`film: ${words.length} words are timed, of ${count} in "${line.text}"`);
    const cues = Object.fromEntries(Object.entries(line.cues).map(([name, i]) => [name, i < count ? words[i].from : words[count - 1].to]));
    return { text: line.text, path, duration, words, cues, pause: line.pause };
}

// ── Laying it ───────────────────────────────────────────────────────────────

/**
 * Lay takes on a sound track one after another from frame `at`, `gap` seconds apart where a line
 * does not say its own pause: [film, said]. `holds` are frames that cues are to fall on,
 * { cut: 120 }: the line of one waits for it. `said` is
 *   { clips, words: [{ from, to, text, line }] in seconds of the film, cues: { name: frame },
 *     late: [{ cue, by }], end }
 * where `late` has the held cues that could not be met, by so many frames, and `end` is the
 * frame after the last word.
 */
export function layNarration(film, trackId, takes, { at = 0, gap = 0.35, holds = {} } = {}) {
    const rate = rateOf(film), said = { clips: [], words: [], cues: {}, late: [], end: at };
    for (const name of Object.keys(holds)) if (!takes.some((t) => name in t.cues)) throw new Error(`film: the script has no cue ${name}`);
    takes.forEach((take, line) => {
        let media, id;
        [film, media] = addMedia(film, { kind: 'sound', path: take.path, duration: take.duration, title: take.text.slice(0, 60) });
        // The same path is the same sound: with another length, this line would be cut short and the next begin within it.
        if (Math.abs(film.media[media].duration - take.duration) > 1e-3) throw new Error(`film: line ${line + 1} lasts ${take.duration} s, and ${take.path} is there already with ${film.media[media].duration} s; each line needs a file of its own`);
        const frame = (s) => Math.round(s * rate), held = Object.keys(take.cues).filter((name) => holds[name] !== undefined);
        let start = said.end + frame(take.pause === undefined ? (line ? gap : 0) : take.pause);
        // Only its first held cue can move the line; the others are where that leaves them.
        if (held.length) start = Math.max(start, holds[held[0]] - frame(take.cues[held[0]]));
        [film, id] = place(film, trackId, { media }, { at: start });
        said.clips.push(id);
        for (const w of take.words) said.words.push({ from: start / rate + w.from, to: start / rate + w.to, text: w.text, line });
        for (const [name, s] of Object.entries(take.cues)) said.cues[name] = start + frame(s);
        for (const name of held) if (said.cues[name] !== holds[name]) said.late.push({ cue: name, by: said.cues[name] - holds[name] });
        said.end = endOf(findClip(film, id).clip);
    });
    return [film, said];
}

/**
 * Lay shots on a picture track, each from its cue to the next one's, the last to `until`: [film, ids].
 * A shot is a clip with `cue`, a cue's name or a frame (none for a first shot at 0), and `lead`, how
 * many frames before its word it comes; pictures a little ahead of their words look right.
 */
export function layToCues(film, trackId, shots, said, { until = said.end, lead = 0 } = {}) {
    const at = shots.map(({ cue = 0, lead: own = cue ? lead : 0 }) => {
        const frame = typeof cue === 'number' ? cue : said.cues[cue];
        if (frame === undefined) throw new Error(`film: the script has no cue ${cue}`);
        return Math.max(0, frame - own);
    }).concat(until);
    at.forEach((f, i) => { if (i && f <= at[i - 1]) throw new Error(`film: shot ${i} would end at frame ${f}, and begins at ${at[i - 1]}`); });
    return montage(film, trackId, shots.map(({ cue, lead: own, ...clip }) => clip), at);
}

/** Captions of what is said, on a track of their own: [film, trackId]. `limits` as for captionsFromWords; no caption goes over from one line to the next. */
export function captionNarration(film, said, { limits = {}, ...track } = {}) {
    const lines = [...new Set(said.words.map((w) => w.line))];
    return addCaptions(film, lines.flatMap((n) => captionsFromWords(said.words.filter((w) => w.line === n), limits)), track);
}

/** Have a track (music) give way to voices: down before they begin, and not up again in the pauses between lines. */
export function duckUnder(film, trackId, voices, options = {}) {
    return setTrack(film, trackId, { duck: { under: [].concat(voices), by: 11, attack: 0.3, release: 0.9, hold: 0.7, threshold: -45, ...options } });
}
