// code.js — code that types itself, coloured by lib/code's languages, and is changed where it stands.
//
//   params: {
//     text: 'const x = 1;\n', language: 'javascript',
//     start: 0.4, speed: 24,       // letters a second; ends of lines and of statements take longer
//     edits: [{ find: '1', put: '2', at: 5, nth: 0 }],   // `find` is chosen, then typed over with `put`;
//                                  // without `at` 0.8 s after what came before
//     marks: [{ find: 'x', from: 3, until: 4.5 }, { line: 2, from: 5 }],   // lit up; a line counts from 1
//     title: 'main.js', numbers: true, window: true,
//     theme: 'light',              // or 'dark', or an object of colours over either { dark: false, background, ... }
//     size: 0.045, font, box, ground,
//   }
//
// typingEnds(params) says when the last letter is there.

import { language, lexLine } from '../../code/lexer.js';
import '../../code/languages/index.js';
import { theme as themeNamed } from '../../code/themes.js';
import { MONO, SANS, boxIn, fontAt, ground, measurer, once, progress } from './common.js';

const CHOSEN = 0.4, AFTER = 0.8, STEP = 1.5;

// The same letter in the same place always takes as long.
const uneven = (i, c) => { const x = Math.sin(i * 12.9898 + c * 78.233) * 43758.5453; return 0.7 + 0.6 * (x - Math.floor(x)); };

// When each letter of a text is there, from when its typing begins.
function typing(text, speed) {
    const out = new Float64Array(text.length);
    let t = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i], before = text[i - 1];
        // An editor sets a line in by itself.
        const free = (c === ' ' || c === '\t') && /^[ \t]*$/.test(text.slice(text.lastIndexOf('\n', i - 1) + 1, i)) && i > 0 && text.lastIndexOf('\n', i - 1) >= 0;
        if (!free) t += uneven(i, text.charCodeAt(i)) / speed + (before === '\n' ? 0.16 : /[;{},]/.test(before || '') ? 0.06 : 0);
        out[i] = t;
    }
    return out;
}

const placeOf = (text, find, nth = 0) => {
    let at = -1;
    for (let i = 0; i <= nth; i++) at = text.indexOf(find, at + 1);
    if (at < 0) throw new Error(`film: "${find}" is not in the code`);
    return at;
};

// Each state: from `at` on, `old` stands with [from, to) chosen until `types`; then `put` is typed there.
const statesOf = once(({ text = '', start = 0.4, speed = 24, edits = [] }) => {
    const clean = (s) => s.replace(/\r\n?/g, '\n').replace(/\t/g, '    '), first = clean(text), times = typing(first, speed);
    const out = [{ at: start, types: start, old: '', from: 0, to: 0, put: first, now: first, times, ends: start + (times[times.length - 1] || 0) }];
    for (const e of edits) {
        const last = out[out.length - 1], old = last.now, find = clean(e.find || ''), put = clean(e.put || ''), from = placeOf(old, find, e.nth), own = typing(put, speed);
        const at = Math.max(e.at === undefined ? last.ends + AFTER : e.at, last.ends), types = at + (find ? CHOSEN : 0.15);
        out.push({ at, types, old, from, to: from + find.length, put, now: old.slice(0, from) + put + old.slice(from + find.length), times: own, ends: types + (own[own.length - 1] || 0) });
    }
    return out;
});

const typed = (s, t) => { let lo = 0, hi = s.times.length; while (lo < hi) { const m = (lo + hi) >> 1; if (s.times[m] <= t - s.types) lo = m + 1; else hi = m; } return lo; };

/** What stands there at a time: { text, hidden: [from, to) of it still to come, chosen, caret }. */
export function codeAt(params, t) {
    const { text, start, speed, edits } = params, states = statesOf({ text, start, speed, edits });
    let s = states[0];
    for (const x of states) if (t >= x.at) s = x;
    if (t < s.types && s.old) return { text: s.old, hidden: [0, 0], chosen: [s.from, s.to], caret: s.to };
    const n = t < s.types ? 0 : typed(s, t);
    // The whole new text, for its colours to be right from the first letter, less what is not typed yet.
    return { text: s.now, hidden: [s.from + n, s.from + s.put.length], chosen: null, caret: s.from + n };
}

/** When the last letter is typed, in seconds of the clip. */
export function typingEnds({ text, start, speed, edits }) {
    const states = statesOf({ text, start, speed, edits });
    return states[states.length - 1].ends;
}

/** Lines of coloured pieces: [[{ text, type }]], less what is hidden. */
const coloured = once(({ text, name, hidden: [from, to] }) => {
    const lang = language(name), out = [[]];
    let state = lang.start, at = 0;
    for (const [n, line] of text.split('\n').entries()) {
        const { tokens, end } = lexLine(lang, line, state);
        state = end;
        for (let i = 0; i < tokens.length; i += 2) {
            const a = at + tokens[i], b = at + (i + 2 < tokens.length ? tokens[i + 2] : line.length);
            const seen = text.slice(a, Math.min(b, Math.max(a, from))) + text.slice(Math.max(a, Math.min(b, to)), b);
            if (seen) out[out.length - 1].push({ text: seen, type: tokens[i + 1] });
        }
        at += line.length + 1;
        // The end of a line that is not typed yet does not break it.
        if (n < text.split('\n').length - 1 && !(at - 1 >= from && at - 1 < to)) out.push([]);
    }
    return out;
}, 40);

// The first line in sight changes when the caret goes below; worked out for all time at once.
const scrolling = once(({ text, start, speed, edits, rows }) => {
    const out = [], states = statesOf({ text, start, speed, edits });
    let top = 0;
    const see = (line, all, at) => {
        const most = Math.max(0, all - rows), want = Math.min(most, line >= top + rows - 1 ? line - rows + 2 : line < top ? Math.max(0, line - 1) : top);
        if (want !== top) { top = want; out.push({ at, top }); }
    };
    const count = (s) => { let n = 0; for (const c of s) if (c === '\n') n++; return n; };
    for (const s of states) {
        const before = count(s.old.slice(0, s.from)), rest = count(s.old.slice(s.to));
        see(before, Math.max(before + rest + 1, 1), s.at);
        let line = before;
        for (let i = 0; i < s.put.length; i++) if (s.put[i] === '\n') { line++; see(line, line + rest + 1, s.types + s.times[i]); }
    }
    return out;
});

const lineAt = (text, i) => { let n = 0, from = 0; for (let k = text.indexOf('\n'); k >= 0 && k < i; k = text.indexOf('\n', k + 1)) { n++; from = k + 1; } return [n, i - from]; };

export function draw(ctx, { t, width, height, params }) {
    ground(ctx, params, width, height);
    const { text, start, speed, edits, title = '', numbers = true, window: framed = true, language: name = 'javascript', marks = [], font = MONO } = params;
    const colours = themeNamed(params.theme || 'light'), size = (params.size || 0.045) * height, step = size * STEP, box = boxIn(params, width, height), head = framed ? size * 2 : 0;
    const ruler = measurer();
    ruler.font = fontAt(100, { font, weight: 500 });
    const cell = ruler.measureText('0'.repeat(20)).width / 2000 * size, pad = size * 0.9, now = codeAt(params, t), lines = coloured({ text: now.text, name, hidden: now.hidden });
    const gutter = numbers ? cell * (String(Math.max(9, now.text.split('\n').length)).length + 2) : 0, rows = Math.max(1, Math.floor((box.h - head - pad * 1.2) / step)), left = box.x + pad + gutter, top = box.y + head + pad * 0.6;
    ctx.save();
    if (framed) {
        ctx.save();
        ctx.shadowColor = colours.dark ? 'rgba(0,0,0,0.5)' : 'rgba(40,30,20,0.22)';
        ctx.shadowBlur = size * 0.9;
        ctx.shadowOffsetY = size * 0.25;
        ctx.fillStyle = colours.background;
        ctx.beginPath();
        ctx.roundRect(box.x, box.y, box.w, box.h, size * 0.4);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = colours.dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.045)';
        ctx.beginPath();
        ctx.roundRect(box.x, box.y, box.w, head, [size * 0.4, size * 0.4, 0, 0]);
        ctx.fill();
        if (title) {
            ctx.font = fontAt(size * 0.95, { font: SANS, weight: 600 });
            ctx.fillStyle = colours.gutterActive;
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'left';
            ctx.fillText(title, box.x + pad, box.y + head / 2);
        }
    }
    ctx.beginPath();
    ctx.rect(box.x, box.y + head, box.w, box.h - head);
    ctx.clip();
    let scroll = 0;
    for (const s of scrolling({ text, start, speed, edits, rows })) scroll += (s.top - scroll) * progress(t, s.at, 0.25, 'inOutCubic');
    // Places in the text as it is seen: what is hidden is not counted.
    const [from, to] = now.hidden, shown = now.text.slice(0, from) + now.text.slice(to), xy = (i) => { const [line, col] = lineAt(shown, i); return [left + col * cell, top + (line - scroll) * step]; };
    const stretch = (a, b, colour, round = size * 0.12) => {
        ctx.fillStyle = colour;
        for (let i = a; i < b;) {
            const next = shown.indexOf('\n', i), end = next < 0 || next >= b ? b : next, [x, y] = xy(i);
            ctx.beginPath();
            ctx.roundRect(x - cell * 0.1, y + step * 0.06, Math.max(cell * 0.4, (end - i) * cell + cell * 0.2), step * 0.9, round);
            ctx.fill();
            i = end + 1;
        }
    };
    const base = ctx.globalAlpha;
    for (const m of marks) {
        const on = progress(t, m.from || 0, 0.25) * (1 - progress(t, m.until === undefined ? Infinity : m.until, 0.25));
        if (on <= 0) continue;
        ctx.globalAlpha = base * on;
        if (m.line) { ctx.fillStyle = m.colour || colours.findCurrent; ctx.globalAlpha = base * on * 0.4; ctx.fillRect(box.x, top + (m.line - 1 - scroll) * step, box.w, step); } else {
            let at = -1;
            for (let i = 0; i <= (m.nth || 0); i++) at = shown.indexOf(m.find, at + 1);
            if (at >= 0) stretch(at, at + m.find.length, m.colour || colours.findCurrent);
        }
    }
    ctx.globalAlpha = base;
    if (now.chosen) stretch(...now.chosen, colours.selection, 0);
    ctx.textBaseline = 'middle';
    lines.forEach((pieces, i) => {
        const y = top + (i - scroll + 0.5) * step;
        if (y < box.y + head - step || y > box.y + box.h + step) return;
        ctx.font = fontAt(size, { font, weight: 500 });
        if (numbers) { ctx.textAlign = 'right'; ctx.fillStyle = colours.gutter; ctx.fillText(String(i + 1), left - cell * 1.6, y); }
        ctx.textAlign = 'left';
        let col = 0;
        for (const p of pieces) { if (p.text.trim()) { ctx.fillStyle = colours.types[p.type]; ctx.fillText(p.text, left + col * cell, y); } col += p.text.length; }
    });
    // The caret stands while there is typing, and else goes on and off.
    const last = typingEnds({ text, start, speed, edits });
    if (t >= (start === undefined ? 0.4 : start) - 0.3 && (t < last || (t - last) % 1 < 0.55)) { const [x, y] = xy(now.caret); ctx.fillStyle = colours.caret; ctx.fillRect(x - size * 0.03, y + step * 0.12, Math.max(2, size * 0.07), step * 0.76); }
    ctx.restore();
}
