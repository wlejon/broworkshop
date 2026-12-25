// check.js — looking a film over for what an editor would send back.
//
//   const { findings, ok } = await checkFilm(film, pool);
//   // [{ kind, severity, at, len, track, clip, message, value, limit }], by severity and time
//
// `severity` is 'error' (the film is broken there), 'warning' (most likely a mistake) or
// 'note' (perhaps meant). Every frame is painted, small, and the whole sound mixed.

import { brightness } from './colour.js';
import { READING, reading } from './captions.js';
import { endOf, filmLength, hasSound, joinedTo, nameOf, room, shots, spread, taken, validate } from './film.js';
import { lufs } from './loudness.js';
import { mixFilm } from './sound.js';
import { Stage } from './stage.js';
import { CAPTION_STYLE, capitalHeight, layoutText } from './text.js';
import { breather, rateOf, timecode } from './time.js';

/** What is still well; give others to checkFilm as `limits`. */
export const LIMITS = {
    flash: 0.1,         // seconds: a shot shorter than this is a flash frame
    black: 6,           // of 255: a frame whose brightest hundredth is under this is black
    jump: 8,            // LU between the seconds before and after a cut
    offTarget: 1,       // LU from the target
    squashed: 6,        // dB that the limiter may take
    silence: 2,         // seconds without a sound, in a film that has some
    words: 4,           // words a second that a title may ask to be read
    small: 0.022,       // of the picture's height: how high a capital must be to be read
    ...READING,
};

const ORDER = { error: 0, warning: 1, note: 2 };

/**
 * What is wrong with the film as it is: { findings, ok, mix }. `picture` and `sound` false leave those out; `mix` is one there is already.
 * `every` 6 looks at one picture in six, and at those on both sides of each cut: quicker, but a black frame inside a shot may be passed over.
 */
export async function checkFilm(film, pool, { limits = {}, picture = true, sound = true, every = 1, mix = null, onProgress = null, signal = null } = {}) {
    const L = { ...LIMITS, ...limits }, findings = [], total = filmLength(film);
    const say = (kind, severity, at, len, message, more = {}) => findings.push({ kind, severity, at, len, message, ...more });
    const step = (u) => { if (signal && signal.aborted) throw signal.reason || new Error('stopped'); if (onProgress) onProgress(u); };

    for (const w of validate(film)) say('broken', 'error', 0, 0, w.message, { track: w.track, clip: w.clip });
    if (!total) return { findings, ok: !findings.length, mix: null };
    for (const { media, message } of await pool.ready(film)) {
        for (const t of film.tracks) for (const c of t.clips) if (c.media === media) say('missing', 'error', c.at, c.len, `${nameOf(film, c)}: ${message}`, { track: t.id, clip: c.id });
    }
    cuts(film, L, say);
    words(film, L, say);
    if (picture) await black(film, pool, L, say, (u) => step(u * (sound ? 0.7 : 1)), every);
    if (sound && film.tracks.some((t) => !t.muted && t.clips.some((c) => hasSound(film, t, c)))) {
        if (!mix) mix = await mixFilm(film, pool, { signal, onProgress: (u) => step((picture ? 0.7 : 0) + u * (picture ? 0.3 : 1)) });
        clipped(film, mix, say);
        loudness(film, mix, L, say);
    }
    findings.sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || a.at - b.at);
    return { findings, ok: !findings.some((f) => f.severity !== 'note'), mix };
}

/** Findings as lines of text. */
export const findingsText = (film, findings) => findings.map((f) => `${f.severity.padEnd(7)} ${timecode(film, f.at)} ${f.kind}: ${f.message}`).join('\n');

// Gaps, flashes, and transitions with nothing more in the file to show.
function cuts(film, L, say) {
    const rate = rateOf(film);
    for (const s of shots(film)) {
        const len = s.to - s.from;
        if (!s.clip) say('gap', 'warning', s.from, len, `there is no picture for ${len} frames`, { value: len });
        else if (len < L.flash * rate) say('flash', 'warning', s.from, len, `${nameOf(film, s.clip)} is seen for ${len} frame${len > 1 ? 's' : ''}`, { track: s.track.id, clip: s.clip.id, value: len / rate, limit: L.flash });
    }
    for (const t of film.tracks) t.clips.forEach((c, i) => {
        const a = joinedTo(t.clips, i);
        if (!a || !c.enter || t.kind !== 'picture') return;
        const { before, after } = spread(c.enter, a);
        const short = Math.max(after - room(film, a, 'tail', after), before - room(film, c, 'head', before));
        if (short > 1) say('handle', 'warning', c.at - before, before + after, `a clip stands still for ${short} frames of the ${c.enter.kind || 'dissolve'}: its file has no more`, { track: t.id, clip: c.id, value: short, limit: 1 });
    });
}

function words(film, L, say) {
    const rate = rateOf(film), keyed = (v) => v && typeof v === 'object' && v.keys;
    for (const t of film.tracks) {
        if (t.hidden) continue;
        for (const [i, c] of t.clips.entries()) {
            const own = { track: t.id, clip: c.id };
            if (t.kind === 'captions' || (c.kind === 'text' && !keyed(c.scale) && !keyed(c.style) && !keyed((c.style || {}).size))) {
                const high = capitalHeight(t.kind === 'captions' ? { ...CAPTION_STYLE, ...t.style, ...c.style } : c.style) * (c.scale === undefined ? 1 : c.scale);
                if (high < L.small) say('text-small', 'warning', c.at, c.len, `"${nameOf(film, c)}" is too small to read: its capitals are ${(high * 100).toFixed(1)}% of the height`, { ...own, value: high, limit: L.small });
            }
            if (t.kind === 'captions') {
                const r = reading(film, c.id), said = `"${c.text.replace(/\s+/g, ' ').slice(0, 40)}"`;
                if (r.speed > L.speed) say('caption-fast', 'warning', c.at, c.len, `${said} asks for ${r.speed.toFixed(0)} letters a second`, { ...own, value: r.speed, limit: L.speed });
                else if (r.seconds < L.least) say('caption-short', 'warning', c.at, c.len, `${said} is there for ${r.seconds.toFixed(2)} s`, { ...own, value: r.seconds, limit: L.least });
                if (r.seconds > L.most) say('caption-long', 'note', c.at, c.len, `${said} stays for ${r.seconds.toFixed(1)} s`, { ...own, value: r.seconds, limit: L.most });
                if (r.letters > L.letters || r.lines > L.lines) say('caption-wide', 'warning', c.at, c.len, `${said} has ${r.lines} lines of up to ${r.letters} letters`, { ...own, value: r.letters, limit: L.letters });
            } else if (c.kind === 'text' && typeof c.text === 'string') {
                const [head, tail] = taken(t.clips, i), s = Math.max(1, c.len - (head + tail) / 2) / rate, n = c.text.split(/\s+/).filter(Boolean).length;
                if (n / s > L.words) say('title-fast', 'warning', c.at, c.len, `"${nameOf(film, c)}": ${n} words in ${s.toFixed(1)} s`, { ...own, value: n / s, limit: L.words });
                if ([c.x, c.y, c.scale, c.rotate, c.style].some((v) => v && typeof v === 'object' && v.keys) || c.rotate) continue;
                const l = layoutText(c.text, c.style, film.width, film.height), k = c.scale === undefined ? 1 : c.scale;
                const over = Math.max(Math.abs(c.x || 0) + l.width * k / film.width / 2, Math.abs(c.y || 0) + l.height * k / film.height / 2);
                if (over > 0.5) say('title-outside', 'warning', c.at, c.len, `"${nameOf(film, c)}" goes over the edge of the picture`, { ...own, value: over, limit: 0.5 });
            }
        }
    }
}

async function black(film, pool, L, say, step, every) {
    const total = filmLength(film), width = 160, stage = new Stage(pool, { width, height: Math.max(2, Math.round(160 * film.height / film.width)) }), pause = breather();
    const covered = shots(film), dips = [], missing = new Set();
    for (const t of film.tracks) for (const [i, c] of t.clips.entries()) {
        const { before, after } = c.enter ? spread(c.enter, joinedTo(t.clips, i)) : { before: 0, after: 0 };
        if (c.enter) dips.push([c.at - before, c.at + after]);
        if (c.leave) dips.push([endOf(c) - c.leave.len, endOf(c)]);
    }
    let run = null, at = 0;
    const end = (to) => {
        if (run === null) return;
        const len = to - run, meant = dips.some(([a, b]) => a <= to && b >= run), edge = run === 0 || to === total;
        while (at < covered.length - 1 && covered[at].to <= run) at++;
        // Where there is no picture at all, that is said already.
        const gap = !covered[at].clip && covered[at].from <= run && covered[at].to >= to;
        if (!gap && !(meant && len < rateOf(film))) {
            const c = covered[at].clip;
            say('black', edge || meant ? 'note' : 'warning', run, len, `${len} black frame${len > 1 ? 's' : ''}${edge ? (run === 0 ? ' at the start' : ' at the end') : ''}`, { clip: c && c.id, track: covered[at].track && covered[at].track.id, value: len });
        }
        run = null;
    };
    // What drawings write, by clip and text, at its largest: a number that counts up is one text.
    const written = new Map();
    const edges = new Set([total - 1, ...covered.flatMap((s) => [s.from, s.to - 1])]);
    for (let f = 0; f < total; f++) {
        if (f % every && !edges.has(f)) continue;
        stage.words = [];
        stage.show(film, f);
        for (const { clip, text, height } of stage.words) {
            const name = clip + '|' + text.replace(/\d+/g, '0'), w = written.get(name);
            if (!w) written.set(name, { clip, text, height, from: f, to: f + 1 });
            else { w.height = Math.max(w.height, height); w.to = f + 1; }
        }
        for (const m of stage.missing) if (!missing.has(m)) {
            missing.add(m);
            const known = pool.problem(film, m);
            if (!known) say('missing', 'error', f, 1, `${m} gave no picture`);
        }
        if (brightness(stage.pixels(), 2).max < L.black) { if (run === null) run = f; } else end(f);
        step((f + 1) / total);
        await pause();
    }
    end(total);
    const small = [...written.values()].filter((w) => w.height < L.small);
    for (const id of new Set(small.map((w) => w.clip))) {
        const own = small.filter((w) => w.clip === id), least = Math.min(...own.map((w) => w.height)), from = Math.min(...own.map((w) => w.from));
        say('text-small', 'warning', from, Math.max(...own.map((w) => w.to)) - from, `${own.slice(0, 4).map((w) => `"${w.text}"`).join(', ')}${own.length > 4 ? ` and ${own.length - 4} more` : ''}: too small to read, capitals from ${(least * 100).toFixed(1)}% of the height`, { clip: id, value: least, limit: L.small });
    }
    const table = (x) => x.grade && x.grade.lut && x.grade.lut.path;
    if (table(film) && !stage.cube(table(film))) say('missing', 'error', 0, total, `the colour table ${table(film)} cannot be read`);
    for (const t of film.tracks) for (const c of t.clips) if (table(c) && !stage.cube(table(c))) say('missing', 'error', c.at, c.len, `the colour table ${table(c)} cannot be read`, { track: t.id, clip: c.id });
}

// Recordings that were too loud when they were made. Each file is said once.
function clipped(film, mix, say) {
    const seen = new Set();
    for (const t of film.tracks) for (const c of t.clips) {
        if (t.muted || !hasSound(film, t, c) || seen.has(c.media)) continue;
        seen.add(c.media);
        const count = mix.flat[c.media];
        if (count) say('clipped', 'warning', c.at, c.len, `${nameOf(film, c)} was recorded too loud: it is cut off flat in ${count} place${count > 1 ? 's' : ''}`, { track: t.id, clip: c.id, value: count, limit: 0 });
    }
}

// A step of 10 LU is heard as twice as loud, or half.
function times(by) {
    const n = Math.round(2 ** (Math.abs(by) / 10));
    if (n > 4) return `much ${by > 0 ? 'louder' : 'quieter'}`;
    return `about ${(by > 0 ? ['twice', '3 times', '4 times'] : ['half', 'a third', 'a quarter'])[Math.max(0, n - 2)]} as loud`;
}

function loudness(film, mix, L, say) {
    const rate = rateOf(film), m = mix.measured, want = film.loudness && film.loudness.target, total = filmLength(film);
    if (!Number.isFinite(m.integrated)) { say('silent', 'warning', 0, total, 'nothing can be heard'); return; }
    if (typeof want === 'number' && Math.abs(m.integrated - want) > L.offTarget) say('loudness', 'warning', 0, total, `the film is ${m.integrated > want ? 'louder' : 'quieter'} than was chosen: ${m.integrated.toFixed(1)} LUFS instead of ${want}`, { value: m.integrated, limit: want });
    if (mix.turnedDown > L.squashed) {
        const worst = mix.over.reduce((a, b) => (b.peak > a.peak ? b : a), mix.over[0]);
        say('squashed', 'warning', worst.at, worst.len, `the loudest moments are far too loud and are pressed down, by up to ${mix.turnedDown.toFixed(1)} dB`, { value: mix.turnedDown, limit: L.squashed });
    }
    // Tenths of a second, as powers: the mean of a second on either side of each cut.
    const tenth = m.momentary.map((x) => (Number.isFinite(x) ? 10 ** ((x + 0.691) / 10) : 0));
    const mean = (a, b) => { let s = 0, n = 0; for (let i = Math.max(0, a); i < Math.min(tenth.length, b); i++) { s += tenth[i]; n++; } return n >= 5 ? lufs(s / n) : NaN; };
    const at = new Set();
    for (const t of film.tracks) if (!t.muted) t.clips.forEach((c) => { if (hasSound(film, t, c)) at.add(c.at).add(endOf(c)); });
    let last = -Infinity;
    for (const f of [...at].sort((a, b) => a - b)) {
        const i = Math.round(f / rate * 10);
        // Momentary loudness looks 0.4 s back, so what is after begins that much later.
        const a = mean(i - 10, i), b = mean(i + 4, i + 14), by = b - a;
        if (f - last < rate / 2 || !(Math.min(a, b) > -45) || !(Math.abs(by) > L.jump)) continue;
        last = f;
        say('jump', 'warning', f, 1, `the sound is suddenly ${times(by)}`, { value: by, limit: L.jump });
    }
    let from = -1;
    for (let i = 0; i <= tenth.length; i++) {
        const quiet = i < tenth.length && !(m.momentary[i] > -65);
        if (quiet && from < 0) from = i;
        if (!quiet && from >= 0) {
            if (i - from > L.silence * 10) say('silence', 'note', Math.round(from / 10 * rate), Math.round((i - from) / 10 * rate), `${((i - from) / 10).toFixed(1)} s without a sound`, { value: (i - from) / 10, limit: L.silence });
            from = -1;
        }
    }
}
