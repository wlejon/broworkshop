// score.js — a piece as data, and as text a person can type: for piano, or for any players.
//
//   import { parse, print } from '/lib/score/score.js';
//   const s = parse(`title: Small Waltz
//   key: 2
//   time: 3/4
//   rh: d5/4( e5/8 f#5 g5/4) | [d5 f#5]/2.@ |
//   lh: d3/4 [a3 d4] [a3 d4] | [d3 a3]/2.   |`);
//   s.bars[0].voices.rh[0];   // { t: 0, ticks: 960, base: 4, dots: 0, notes: [{ p: 36, alter: 0 }], slur: [1, 0] }
//
// Voices: rh and rh2 on the upper staff, lh and lh2 on the lower. A line of a voice carries on
// from its last; bars are parted by `|`. The lines between two blank ones begin at the same bar, so a
// voice can be left out where it has nothing. `players: fl ob vn1 vn2` names other voices than a piano's
// (s.parts): lib/orchestra plays them. A note is its letter, `#` `b` `##` `bb` and octave (c4
// the middle C), as it sounds: `eb5` is written with a flat even where the key has one. `/8` its
// length, `/8.` dotted, and one that says none has the last one's. `[c4 e4 g4]/2` a chord, `r/4`
// a rest, `s/4` a rest not shown, `{3:2 a4/8 b4 c5}` three in the time of two, `*b4*` a quick
// grace note before the next.
// After a note, with no space: `~` tied on, `(` `)` a slur's ends, `'` short, `_` held, `,` a breath after it, `>` accent,
// `^` marked, `@` a pause, `!3` or `!1,3,5` fingers (a chord's from below), `\p` `\mf` ... loudness, `\<` `\>`
// louder, softer, up to `\!` or the next loudness, `\ped` `\*` the pedal down and up, `\tr` `\turn`
// `\mord`, `\arp` rolled, `\up` `\down` the stem's way, `\g` `\f` a clef from here on, `"dolce"` words.
// `|:` and `:|` repeat, `||` ends a part, `|]` the piece; `\break` before a bar begins a line there.
export const QUARTER = 960, VOICES = ['rh', 'rh2', 'lh', 'lh2'], STAFF = { rh: 0, rh2: 0, lh: 1, lh2: 1 };
const STEP = { c: 0, d: 1, e: 2, f: 3, g: 4, a: 5, b: 6 }, SEMI = [0, 2, 4, 5, 7, 9, 11], ALTER = { '': 0, '#': 1, b: -1, '##': 2, bb: -2, n: 0 };
const HEADS = ['title', 'subtitle', 'by', 'key', 'time', 'pickup', 'tempo', 'players'];
const LOUD = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sf', 'sfz', 'fz', 'fp', 'rf', 'rfz'];
const MARKS = { "'": 'staccato', _: 'tenuto', '>': 'accent', '^': 'marcato', '@': 'fermata', ',': 'breath' }, WORDS = { tr: 'trill', turn: 'turn', mord: 'mordent', arp: 'arpeggio' };

/** The key a note is on a piano: 60 the middle C. */
export const midi = (n) => 12 * (Math.floor(n.p / 7) + 1) + SEMI[((n.p % 7) + 7) % 7] + n.alter;
/** What a key signature (sharps, or flats below 0) makes of a letter 0..6. */
export const keyAlter = (key, step) => (key > 0 ? ([3, 0, 4, 1, 5, 2, 6].indexOf(step) < key ? 1 : 0) : [6, 2, 5, 1, 4, 0, 3].indexOf(step) < -key ? -1 : 0);
export const ticksOf = (base, dots = 0, tuplet = null) => QUARTER * 4 / base * (2 - 2 ** -dots) * (tuplet ? tuplet.in / tuplet.count : 1);
export const barTicks = (bar) => bar.pickup ?? QUARTER * 4 / bar.time[1] * bar.time[0];
export const nameOf = (n) => 'cdefgab'[((n.p % 7) + 7) % 7] + { 0: '', 1: '#', 2: '##', [-1]: 'b', [-2]: 'bb' }[n.alter] + Math.floor(n.p / 7);

function pitch(word, where) {
    const m = /^([a-g])(##|#|bb|b|n)?(\d)$/.exec(word);
    if (!m) throw new Error(`${where}: '${word}' is no note; one is a letter a to g, its # or b, and an octave, as eb5`);
    return { p: 7 * Number(m[3]) + STEP[m[1]], alter: ALTER[m[2] ?? ''] };
}
const fraction = (text, where) => { const m = /^(\d+)\/(\d+)$/.exec(text.trim()); if (!m) throw new Error(`${where}: '${text}' is no fraction as 3/4`); return [Number(m[1]), Number(m[2])]; };
export const emptyBar = (like) => ({ voices: {}, key: like?.key ?? 0, time: like?.time ?? [4, 4], end: '|' });

/** The text as a score: { title, by, tempo: { words, beat, bpm }, bars: [{ key, time, pickup, repeat, end, voices }] }. */
export function parse(text) {
    const s = { title: '', subtitle: '', by: '', tempo: { words: '', beat: 960, bpm: 96 }, bars: [] }, at = {}, last = {};
    let key = 0, time = [4, 4], pickup = null; const lines = text.split('\n');
    let from = 0;                                // the bar this paragraph begins at
    lines.forEach((raw, i) => {
        if (!raw.trim()) { from = Math.max(from, ...Object.values(at)); return; }
        const line = raw.replace(/(^|\s)%.*$/, '').trim(), where = `line ${i + 1}`; if (!line) return;
        const m = /^([a-z0-9]+)\s*:\s*(.*)$/i.exec(line); if (!m) throw new Error(`${where}: a line begins with what it is, as 'rh:' or 'title:'`);
        const [, what, rest] = m;
        if (what === 'players') { s.parts = rest.split(/\s+/); const odd = s.parts.find((p, k) => !/^[a-z][a-z0-9]*$/.test(p) || HEADS.includes(p) || s.parts.indexOf(p) !== k); if (odd !== undefined) throw new Error(`${where}: a player's name is small letters and digits, once each, and none of ${HEADS.join(' ')}: '${odd}'`); }
        else if (s.parts ? s.parts.includes(what) : what in STAFF) voice(what, rest, where);
        else if (what === 'title' || what === 'subtitle' || what === 'by') s[what] = rest;
        else if (what === 'key') { key = Number(rest); if (!(Math.abs(key) <= 7)) throw new Error(`${where}: a key is its number of sharps, or of flats below 0: -7 to 7`); }
        else if (what === 'time') time = fraction(rest, where);
        else if (what === 'pickup') { const [a, b] = fraction(rest, where); pickup = QUARTER * 4 * a / b; }
        else if (what === 'tempo') {
            const t = /^(?:"([^"]*)")?\s*(?:1\/(\d+)(\.)?\s*=\s*(\d+))?$/.exec(rest); if (!t) throw new Error(`${where}: a tempo is "Words" 1/4. = 60, or either`);
            s.tempo = { words: t[1] ?? '', beat: t[2] ? ticksOf(Number(t[2]), t[3] ? 1 : 0) : 960, bpm: t[4] ? Number(t[4]) : 96, shown: !!t[4] };
        } else throw new Error(`${where}: '${what}:' is nothing here; there are ${[...HEADS, ...(s.parts ?? VOICES)].join(', ')}`);
    });
    function voice(v, rest, where) {
        // Words and chords have spaces of their own.
        const words = rest.match(/(?:"[^"]*"|\[[^\]]*\]|[^\s"[])+/g) ?? []; let grace = [], tuplet = null, fresh = true, clef = null;
        at[v] = Math.max(at[v] ?? 0, from);
        const bar = () => { const k = at[v]; if (!s.bars[k]) { s.bars[k] = { ...emptyBar(), key, time, ...(k === 0 && pickup ? { pickup } : {}) }; } return s.bars[k]; };
        for (let w of words) {
            if (/^(\|\]|\|\||:\||\||\|:)$/.test(w)) {
                if (w === '|:') { bar().repeat = true; continue; }
                if (!fresh) { if (w !== '|') bar().end = w; close(v, bar(), where, at[v] + 1); at[v]++; }
                else if (w !== '|' && at[v]) s.bars[at[v] - 1].end = w;
                fresh = true; continue;
            }
            if (w === '\\break') { bar().breaks = true; continue; }
            if (w === '\\g' || w === '\\f') { clef = w[1]; continue; }
            const open = /^\{(\d+):(\d+)$/.exec(w); if (open) { tuplet = { count: Number(open[1]), in: Number(open[2]), id: Math.random() }; continue; }
            if (w === '}') { tuplet = null; continue; }
            const g = /^\*([^*]+)\*$/.exec(w); if (g) { grace.push(pitch(g[1], where)); continue; }
            let shut = false; if (w.endsWith('}')) { shut = true; w = w.slice(0, -1); }
            const e = event(w, v, where, tuplet); if (shut) tuplet = null;
            if (grace.length) { e.grace = grace; grace = []; } if (clef) { e.clef = clef; clef = null; }
            fresh = false; (bar().voices[v] ??= []).push(e);
        }
        if (!fresh) { close(v, bar(), where, at[v] + 1); at[v]++; }
    }
    function event(w, v, where, tuplet) {
        const m = /^(\[[^\]]*\]|[rs]|[a-g](?:##|#|bb|b|n)?\d)(?:\/(\d+)(\.*))?(.*)$/.exec(w);
        if (!m) throw new Error(`${where}: '${w}' is no note, chord or rest`);
        const l = m[2] ? last[v] = [Number(m[2]), m[3].length] : last[v] ?? [4, 0];
        if (![1, 2, 4, 8, 16, 32].includes(l[0])) throw new Error(`${where}: '${w}': a length is 1 2 4 8 16 or 32`);
        const e = { base: l[0], dots: l[1], notes: [] }; if (tuplet) e.tuplet = tuplet;
        if (m[1] === 'r') e.rest = true; else if (m[1] === 's') e.rest = e.hidden = true;
        else e.notes = (m[1][0] === '[' ? m[1].slice(1, -1).trim().split(/\s+/) : [m[1]]).map((x) => { const tied = x.endsWith('~'), n = pitch(tied ? x.slice(0, -1) : x, where); if (tied) n.tie = true; return n; }).sort((a, b) => a.p - b.p || a.alter - b.alter);
        let rest = m[4];
        while (rest) {
            const q = /^(?:([~()'_>^@,])|!([\d,]+)|"([^"]*)"|\\([a-z]+|[<>!*]))/.exec(rest); if (!q) throw new Error(`${where}: what is '${rest}' after '${w.slice(0, w.length - rest.length)}'?`);
            rest = rest.slice(q[0].length); const [, sign, fingers, words, name] = q;
            if (sign === '~') for (const n of e.notes) n.tie = true;
            else if (sign === '(' || sign === ')') { e.slur ??= [0, 0]; e.slur[sign === '(' ? 0 : 1]++; }
            else if (sign) (e.marks ??= []).push(MARKS[sign]);
            else if (fingers) fingers.split(',').forEach((f, i) => { if (e.notes[i]) e.notes[i].finger = f; });
            else if (words !== undefined) e.words = words;
            else if (LOUD.includes(name)) e.loud = name; else if (name === '<' || name === '>') e.hair = name; else if (name === '!') e.hairEnd = true;
            else if (name === 'ped') e.pedal = 'down'; else if (name === '*') e.pedal = 'up'; else if (name === 'up' || name === 'down') e.stem = name;
            else if (WORDS[name]) (e.marks ??= []).push(WORDS[name]);
            else throw new Error(`${where}: '\\${name}' is nothing here; there are ${LOUD.map((l) => '\\' + l).join(' ')} \\< \\> \\! \\ped \\* \\tr \\turn \\mord \\arp \\up \\down \\g \\f`);
        }
        return e;
    }
    s.bars.forEach((b, i) => { b.end ??= '|'; if (i === s.bars.length - 1 && b.end === '|') b.end = '|]'; });
    return s;
}
function close(v, bar, where, n) {
    settle(bar, v); const has = bar.voices[v].reduce((t, e) => t + e.ticks, 0), needs = barTicks(bar);
    if (Math.abs(has - needs) > 1) throw new Error(`${where}: ${v}'s bar ${n} is ${has / QUARTER} quarters long and wants ${needs / QUARTER}`);
}
/** Gives a voice's notes their place and length in ticks, after a change. */
export function settle(bar, v) { let t = 0; for (const e of bar.voices[v] ?? []) { e.t = t; e.ticks = ticksOf(e.base, e.dots, e.tuplet); t += e.ticks; } return bar; }

const signOf = Object.fromEntries(Object.entries(MARKS).map(([a, b]) => [b, a])), wordOf = Object.fromEntries(Object.entries(WORDS).map(([a, b]) => [b, a]));
function word(e, last) {
    const ties = e.notes.filter((n) => n.tie).length, all = ties && ties === e.notes.length, len = `${e.base}${'.'.repeat(e.dots)}`;
    let w = (e.grace ?? []).map((g) => `*${nameOf(g)}* `).join('') + (e.clef ? `\\${e.clef} ` : '');
    w += e.hidden ? 's' : e.rest ? 'r' : e.notes.length > 1 ? `[${e.notes.map((n) => nameOf(n) + (n.tie && !all ? '~' : '')).join(' ')}]` : nameOf(e.notes[0]);
    if (len !== last) w += '/' + len; if (all) w += '~';
    w += ')'.repeat(e.slur?.[1] ?? 0) + '('.repeat(e.slur?.[0] ?? 0) + (e.marks ?? []).map((m) => signOf[m] ?? '\\' + wordOf[m]).join('');
    if (e.notes.some((n) => n.finger)) w += '!' + e.notes.map((n) => n.finger ?? '').join(',').replace(/,+$/, '');
    return [w + (e.stem ? '\\' + e.stem : '') + (e.hairEnd ? '\\!' : '') + (e.loud ? '\\' + e.loud : '') + (e.hair ? '\\' + e.hair : '') + (e.pedal ? { down: '\\ped', up: '\\*' }[e.pedal] : '') + (e.words ? `"${e.words}"` : ''), len];
}
/** The score as text parse() reads back to the same. */
export function print(s, { perLine = 4 } = {}) {
    const t = s.tempo, len = [1, 2, 4, 8, 16].flatMap((b) => [[b, 0], [b, 1]]).find(([b, d]) => ticksOf(b, d) === t.beat) ?? [4, 0], f = s.bars[0], out = [`title: ${s.title}`];
    if (s.subtitle) out.push(`subtitle: ${s.subtitle}`); if (s.by) out.push(`by: ${s.by}`);
    out.push(`tempo: ${t.words ? `"${t.words}" ` : ''}${t.shown || !t.words ? `1/${len[0]}${len[1] ? '.' : ''} = ${t.bpm}` : ''}`.trim(), `key: ${f?.key ?? 0}`, `time: ${(f?.time ?? [4, 4]).join('/')}`);
    if (s.parts) out.push(`players: ${s.parts.join(' ')}`); const voices = s.parts ?? VOICES;
    if (f?.pickup) out.push(`pickup: ${f.pickup / 120}/32`);
    for (let i = 0; i < s.bars.length; i += perLine) {
        const some = s.bars.slice(i, i + perLine); out.push('', `% ${i + 1}`);
        for (const v of voices) {
            if (!some.some((b) => b.voices[v]?.length)) continue;
            let last = '', tuplet = null;
            out.push(`${v}: ` + some.map((b) => {
                const es = b.voices[v]?.length ? b.voices[v] : [...restsFor(0, barTicks(b), b)].map((r) => ({ ...r, hidden: true, rest: true, notes: [] })), first = v === voices.find((w) => some.some((q) => q.voices[w]?.length));
                const body = es.map((e, k) => { const [w, l] = word(e, last); last = l; const open = e.tuplet && e.tuplet.id !== tuplet ? `{${e.tuplet.count}:${e.tuplet.in} ` : ''; tuplet = e.tuplet?.id ?? null; return open + w + (e.tuplet && es[k + 1]?.tuplet?.id !== e.tuplet.id ? '}' : ''); }).join(' ');
                return (first && b.breaks ? '\\break ' : '') + (first && b.repeat ? '|: ' : '') + body + ' ' + (first ? b.end : '|');
            }).join(' '));
        }
    }
    return out.join('\n') + '\n';
}

/** Rests that fill a bar from `from` to `to`, each where its beat lets it stand. */
export function restsFor(from, to, bar) {
    const out = [], beat = bar.time[1] === 8 && bar.time[0] % 3 === 0 ? 1440 : QUARTER * 4 / bar.time[1]; let t = from;
    while (to - t > 1) {
        let best = null;
        for (const base of [1, 2, 4, 8, 16, 32]) for (const dots of [1, 0]) { const n = ticksOf(base, dots); if (dots && beat % 1440) continue; if (n <= to - t + 0.5 && (t % n === 0 || (t % beat) + n <= beat) && (!best || n > best.ticks)) best = { base, dots, ticks: n, t }; }
        if (!best) break; out.push(best); t += best.ticks;
    }
    return out;
}
/** Every note and rest of a voice through the piece, in order: [{ bar, i, e, at (ticks from the start) }]. */
export function* walk(s, v) { let at = 0; for (let b = 0; b < s.bars.length; b++) { const bar = s.bars[b]; for (const [i, e] of (bar.voices[v] ?? []).entries()) yield { bar: b, i, e, at: at + e.t }; at += barTicks(bar); } }
