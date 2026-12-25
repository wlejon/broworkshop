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

/** A text in lines of about the same length, no more letters in one than `letters`. */
export function breakLines(text, letters = READING.letters) {
    const words = text.split(/\s+/).filter(Boolean), length = words.join(' ').length;
    if (length <= letters) return words.join(' ');
    const lines = Math.ceil(length / letters);
    // The narrowest measure that takes no more lines than the widest does.
    const wrap = (most) => {
        const out = [''];
        for (const w of words) {
            const last = out[out.length - 1];
            if (last && last.length + 1 + w.length > most) out.push(w); else out[out.length - 1] = last ? last + ' ' + w : w;
        }
        return out;
    };
    const least = Math.max(lines, wrap(letters).length);
    for (let m = Math.ceil(length / least); m < letters; m++) if (wrap(m).length <= least) return wrap(m).join('\n');
    return wrap(letters).join('\n');
}

/** Captions from words spoken at times, [{ from, to, text }]: ended at pauses, full stops and what can be read at once. */
export function captionsFromWords(words, { pause = 0.6, ...limits } = {}) {
    const r = { ...READING, ...limits }, out = [];
    let now = [];
    const end = () => {
        if (now.length) out.push({ from: now[0].from, to: now[now.length - 1].to, text: breakLines(now.map((w) => w.text.trim()).join(' '), r.letters) });
        now = [];
    };
    for (const w of words) {
        const last = now[now.length - 1];
        if (last) {
            const length = now.reduce((n, x) => n + x.text.trim().length + 1, 0) + w.text.trim().length;
            const lines = breakLines([...now, w].map((x) => x.text.trim()).join(' '), r.letters).split('\n').length;
            if (w.from - last.to >= pause || lines > r.lines || w.to - now[0].from > r.most || (/[.!?…]$/.test(last.text.trim()) && length > r.letters / 2)) end();
        }
        now.push(w);
    }
    end();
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
