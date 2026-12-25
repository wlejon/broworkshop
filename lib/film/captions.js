// captions.js — captions as SubRip and WebVTT, and cut to be read easily.

import { addTrack, place } from './edit.js';
import { endOf, findClip, trackOf } from './film.js';
import { rateOf, toFrames } from './time.js';

/** What is easy to read: letters a second, letters in a line, lines, and the least and most seconds. */
export const READING = { speed: 20, letters: 42, lines: 2, least: 0.8, most: 7 };

const seconds = (t) => { const p = t.replace(',', '.').split(':').map(Number); return p.reduce((s, x) => s * 60 + x, 0); };

/** The captions of a `.srt` or `.vtt` text: [{ from, to, text }] in seconds. */
export function parseCaptions(text) {
    const out = [];
    for (const block of text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
        const lines = block.split('\n'), at = lines.findIndex((l) => l.includes('-->'));
        if (at < 0) continue;
        const m = /((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)/.exec(lines[at]);
        if (!m) continue;
        const said = lines.slice(at + 1).join('\n').replace(/<[^>]*>|\{\\[^}]*\}/g, '')
            .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
        if (said) out.push({ from: seconds(m[1]), to: seconds(m[2]), text: said });
    }
    return out.sort((a, b) => a.from - b.from);
}

function stamp(s, comma) {
    const ms = Math.round(s * 1000), p = (n, w = 2) => String(n).padStart(w, '0');
    return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${comma ? ',' : '.'}${p(ms % 1000, 3)}`;
}

/** A captions track as text for a file, `as` 'srt' or 'vtt'. */
export function formatCaptions(film, trackId, as = 'srt') {
    const rate = rateOf(film), srt = as === 'srt', out = srt ? [] : ['WEBVTT'];
    trackOf(film, trackId).clips.forEach((c, i) => {
        const text = srt ? c.text : c.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        out.push(`${srt ? i + 1 + '\n' : ''}${stamp(c.at / rate, srt)} --> ${stamp(endOf(c) / rate, srt)}\n${text}`);
    });
    return out.join('\n\n') + '\n';
}

/** With a new captions track of [{ from, to, text }] in seconds: [film, trackId]. Where two overlap, the first ends sooner. */
export function addCaptions(film, list, options = {}) {
    let [next, id] = addTrack(film, 'captions', { name: 'Captions', ...options });
    list.forEach((c, i) => {
        const at = toFrames(film, c.from), after = list[i + 1] ? toFrames(film, list[i + 1].from) : Infinity;
        const len = Math.min(toFrames(film, c.to), after) - at;
        if (len >= 1) [next] = place(next, id, { text: c.text, len }, { at });
    });
    return [next, id];
}

const list = (s) => new Set(s.split(' '));
const JOINS = list('and but or so because that which who when where while if until then before after'), LEADS = list('of to in on at from with by for as than into over under through about between without');
// What belongs to the word after it.
const LEANS = list('the a an its his her their our my your this these no not very is are was were be it he she they we you i');
const NUMBER = /^(?:[\d.,]*\d%?|(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|point)(?:-[a-z]+)?)$/;
const bare = (w) => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}%]+$/gu, ''), open = (w) => !/[.!?…,;:—]["'”’)]?$/.test(w), number = (w) => !!w && NUMBER.test(bare(w));

/** How bad it is to part words before the one at `k`: 0 after a comma or a full stop, 12 inside of a number. */
function partingAt(words, k) {
    const a = words[k - 1], b = words[k];
    if (!open(a)) return 0;
    if (number(a) && (number(b) || (bare(b) === 'and' && number(words[k + 1])))) return 12;
    if (bare(a) === 'and' && number(words[k - 2]) && open(words[k - 2]) && number(b)) return 12;
    if (LEANS.has(bare(a)) || LEADS.has(bare(a)) || JOINS.has(bare(a))) return 4;
    if (JOINS.has(bare(b))) return 0.8;
    if (LEADS.has(bare(b))) return 1.2;
    return number(a) ? 3 : 2;
}

/** The best way to part `n` things in a row: [[from, to], ...], where cost(from, to) is that of one piece, Infinity for none such. */
function parted(n, cost) {
    const best = [0], from = [0];
    for (let j = 1; j <= n; j++) {
        best[j] = Infinity;
        for (let i = j - 1; i >= 0; i--) { const c = cost(i, j); if (c === Infinity) break; if (best[i] + c < best[j]) { best[j] = best[i] + c; from[j] = i; } }
    }
    const out = [];
    for (let j = n; j > 0; j = from[j]) out.unshift([from[j], j]);
    return out;
}

/** A text in as few lines as `letters` in one allow, about as long as each other and parted where the sense allows it. */
export function breakLines(text, letters = READING.letters) {
    const words = text.split(/\s+/).filter(Boolean), length = words.join(' ').length;
    if (length <= letters) return words.join(' ');
    const lengthOf = (i, j) => words.slice(i, j).join(' ').length, mean = length / Math.ceil(length / letters);
    return parted(words.length, (i, j) => {
        const l = lengthOf(i, j);
        return l > letters && j - i > 1 ? Infinity : 40 + ((l - mean) / 7) ** 2 + (j < words.length ? partingAt(words, j) : 0);
    }).map(([i, j]) => words.slice(i, j).join(' ')).join('\n');
}

/** Captions from words spoken at times, [{ from, to, text }]: ended at pauses and full stops, and what cannot be read at once parted at a clause. */
export function captionsFromWords(words, { pause = 0.6, ...limits } = {}) {
    const r = { ...READING, ...limits }, out = [], sentences = [];
    let now = [], length = 0;
    for (const w of words) {
        const last = now[now.length - 1], text = w.text.trim();
        if (last && (w.from - last.to >= pause || (/[.!?…]$/.test(last.text) && length + text.length > r.letters / 2))) { sentences.push(now); now = []; length = 0; }
        now.push({ from: w.from, to: w.to, text });
        length += text.length + 1;
    }
    if (now.length) sentences.push(now);
    for (const s of sentences) {
        const said = s.map((w) => w.text);
        for (const [i, j] of parted(s.length, (a, b) => {
            const text = said.slice(a, b).join(' '), long = s[b - 1].to - s[a].from;
            if (b - a > 1 && (long > r.most || text.length > r.lines * r.letters || breakLines(text, r.letters).split('\n').length > r.lines)) return Infinity;
            // One of a word or two is gone before it is seen.
            return 6 + Math.max(0, 24 - text.length) / 5 + 4 * Math.max(0, r.least + 0.4 - long) + (b < s.length ? partingAt(said, b) : 0);
        })) out.push({ from: s[i].from, to: s[j - 1].to, text: breakLines(said.slice(i, j).join(' '), r.letters) });
    }
    // Longer on the screen where there is room, so that it can be read.
    out.forEach((c, i) => {
        const want = Math.max(r.least, c.text.length / r.speed), next = out[i + 1] ? out[i + 1].from : Infinity;
        c.to = Math.max(c.to, Math.min(c.from + want, next));
    });
    return out;
}

/** How a caption reads: { speed (letters a second), letters (in its longest line), lines, seconds }. */
export function reading(film, id) {
    const { clip } = findClip(film, id), lines = clip.text.split('\n'), s = clip.len / rateOf(film);
    return { speed: clip.text.replace(/\s+/g, ' ').length / s, letters: Math.max(...lines.map((l) => l.length)), lines: lines.length, seconds: s };
}
