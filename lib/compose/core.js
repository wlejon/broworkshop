// core.js — what the rest of lib/compose is made of: a line of notes in exact time,
// harmony as a list of chords in time, and the sheet they are put on, which makes
// the bar lines, ties and rests and gives a bro.score.Score.
//
//   const sheet = new Sheet({ title: 'Air', key: 'G', time: '3/4', tempo: 80, parts: ['Flute', 'Cello'] });
//   sheet.put('Flute', line('(D5:4 B4 G4) | A4:2.', { time: '3/4' }), { bar: 1 });
//   const score = sheet.score();

const S = bro.score;
export const F = S.fraction;
export const ZERO = F(0);
const STEPS = 'CDEFGAB';
export const min = (a, b) => (a.cmp(b) <= 0 ? a : b);
export const midi = (p) => S.midiOf(p);
export const pc = (p) => ((S.midiOf(p.octave === undefined ? Object.assign({ octave: 4 }, p) : p) % 12) + 12) % 12;
/** Which line or space a pitch is written on: C0 is 0. */
export const lineOf = (p) => p.octave * 7 + STEPS.indexOf(p.step);
/** The pitch a key has on a line or space. */
export function onLine(l, key) { const step = STEPS[((l % 7) + 7) % 7]; return { step, alter: S.keyAlter(key, step), octave: Math.floor(l / 7) }; }
export const barLength = (time) => { const [beats, unit] = String(time).split('/'); return time === 'C' ? F(1) : time === 'C|' ? F(1) : F(beats.split('+').reduce((a, b) => a + Number(b), 0), Number(unit)); };

/** Numbers in [0, 1), the same for the same seed. */
export function dice(seed) {
    let a = (Math.imul(seed | 0, 2654435761) + 1013904223) >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** The cheapest way through layers of candidates: own(candidate, layer) and move(from, to, layer) are costs. */
export function cheapest(layers, own, move) {
    let now = layers[0].map((c) => ({ c, cost: own(c, 0), back: null }));
    for (let i = 1; i < layers.length; i++) {
        now = layers[i].map((c) => {
            let best = null, cost = Infinity;
            for (const f of now) { const x = f.cost + move(f.c, c, i); if (x < cost || !best) { cost = x; best = f; } }
            return { c, cost: cost + own(c, i), back: best };
        });
    }
    const path = [];
    for (let at = now.reduce((a, b) => (b.cost < a.cost ? b : a)); at; at = at.back) path.unshift(at.c);
    return path;
}

// ---- lines ------------------------------------------------------------------------------

const TOUCH = { '*': 'staccato', '>': 'accent', '^': 'marcato', _: 'tenuto', "'": 'staccatissimo' };
const FLAGS = ['fermata', 'arpeggio'];
export const touches = (signs) => [...signs].map((c) => TOUCH[c]);

/**
 * Notes in time: each {at, length, notes: [pitch]} with `articulations`,
 * `ornaments`, `fermata`, `arpeggio`, `lyrics`, and `open` and `close`, how many
 * slurs begin and end on it. Between notes is silence. `span` is how long it all
 * takes. Every method gives a new line.
 */
export class Line {
    constructor(notes, span) { this.notes = notes; this.span = span || (notes.length ? notes[notes.length - 1].at.add(notes[notes.length - 1].length) : ZERO); }
    map(fn) { return new Line(this.notes.map((n, i) => Object.assign({}, n, fn(n, i))), this.span); }
    /** One after another. */
    then(...lines) {
        const notes = this.notes.slice();
        let span = this.span;
        for (const l of lines) { for (const n of l.notes) notes.push(Object.assign({}, n, { at: n.at.add(span) })); span = span.add(l.span); }
        return new Line(notes, span);
    }
    times(count) { let l = this; for (let i = 1; i < count; i++) l = l.then(this); return l; }
    /** Moved by an interval: 'P8', '-m3'. */
    up(interval) { return this.map((n) => ({ notes: n.notes.map((p) => S.shift(p, interval)) })); }
    /** Moved along a key by steps; what was sharpened stays so. */
    along(key, steps) { return this.map((n) => ({ notes: n.notes.map((p) => { const q = onLine(lineOf(p) + steps, key); q.alter += p.alter - S.keyAlter(key, p.step); return q; }) })); }
    /** Upside down in a key, about its first note or a pitch. */
    mirror(key, about) {
        if (!this.notes.length) return this;
        const axis = lineOf(about ? S.pitch(about) : this.notes[0].notes[0]);
        return this.map((n) => ({ notes: n.notes.map((p) => { const q = onLine(2 * axis - lineOf(p), key); q.alter -= p.alter - S.keyAlter(key, p.step); return q; }).sort((a, b) => midi(a) - midi(b)) }));
    }
    backwards() { return new Line(this.notes.map((n) => Object.assign({}, n, { at: this.span.sub(n.at).sub(n.length), open: n.close, close: n.open, lyrics: undefined })).reverse(), this.span); }
    /** All lengths times a factor: 2, '1/2'. */
    stretch(factor) { const f = F(factor); return new Line(this.notes.map((n) => Object.assign({}, n, { at: n.at.mul(f), length: n.length.mul(f) })), this.span.mul(f)); }
    /** What sounds from one time to another, cut to it. */
    cut(from, to) {
        const a = F(from), z = to === undefined ? this.span : F(to);
        return new Line(this.notes.filter((n) => n.at.add(n.length).cmp(a) > 0 && n.at.cmp(z) < 0).map((n) => {
            const at = n.at.cmp(a) < 0 ? a : n.at;
            return Object.assign({}, n, { at: at.sub(a), length: min(n.at.add(n.length), z).sub(at) });
        }), z.sub(a));
    }
    /** The same notes in the rhythm of another line, or the other way about: `rhythm.with(pitches)`. */
    with(other) { const p = other.notes; return p.length ? this.map((n, i) => ({ notes: p[i % p.length].notes.map((x) => Object.assign({}, x)) })) : this; }
    /** Syllables to the notes in turn: 'Glo- ri- a _ .'; `_` holds the one before, `.` leaves one out. */
    words(text, verse) {
        const list = text.trim().split(/\s+/), v = verse || 1;
        let last = null;
        return this.map((n, i) => {
            const w = list[i];
            if (w === undefined || w === '.') return {};
            if (w === '_') { if (last) last.extend = true; return {}; }
            last = { verse: v, text: w.replace(/-$/, '') };
            if (/-$/.test(w)) last.hyphen = true;
            return { lyrics: (n.lyrics || []).concat(last) };
        });
    }
    /** The note that sounds at a time, or null. */
    at(time) { return this.notes.find((n) => n.at.cmp(time) <= 0 && n.at.add(n.length).cmp(time) > 0) || null; }
}

function valueOf(text) {
    return text.split('+').reduce((sum, t) => {
        const m = /^(\d+)(\.*)(t?)$/.exec(t);
        if (!m) throw new SyntaxError(`lib/compose: '${text}' is not a length like 4, 8. or 2+8`);
        let f = F(1, Number(m[1])).mul(F(2 ** (m[2].length + 1) - 1, 2 ** m[2].length));
        if (m[3]) f = f.mul(F(2, 3));
        return sum.add(f);
    }, ZERO);
}

/**
 * A line from text: `(D5:4. E5:8) F#5+A5:2 r:4`. A length holds for the notes
 * after it; 8t is an eighth of a triplet, 2+8 a half and an eighth tied. `+` makes
 * chords, ( ) slurs, * > ^ _ ' articulations, @trill @fermata and so on the rest.
 * With `time`, each | has to come where a bar is full (after `upbeat`, if any).
 */
export function line(text, options) {
    const o = options || {}, bar = o.time ? barLength(o.time) : null, notes = [];
    let at = ZERO, value = F(1, 4), edge = o.upbeat ? F(o.upbeat) : bar, count = 1;
    // A note may last over bar lines, which are then left out.
    const full = () => at.cmp(edge) >= 0 && at.sub(edge).div(bar).d === 1;
    for (const word of text.trim().split(/\s+/)) {
        if (word === '|') {
            if (bar && !full()) throw new SyntaxError(`lib/compose: bar ${count} of '${text.slice(0, 40)}' comes to ${at.sub(edge).add(count === 1 && o.upbeat ? F(o.upbeat) : bar)}, not ${bar}`);
            if (bar) edge = at.add(bar);
            count++;
            continue;
        }
        const m = /^(\(*)(r|[A-G](?:##|bb|#|b)?\d(?:\+[A-G](?:##|bb|#|b)?\d)*)(?::([\d.+t]+))?([*>^_']*)((?:@[a-z]+)*)(\)*)$/.exec(word);
        if (!m) throw new SyntaxError(`lib/compose: '${word}' is not understood`);
        if (m[3]) value = valueOf(m[3]);
        if (m[2] !== 'r') {
            const n = { at, length: value, notes: m[2].split('+').map((p) => S.pitch(p)).sort((a, b) => midi(a) - midi(b)), open: m[1].length, close: m[6].length };
            if (m[4]) n.articulations = touches(m[4]);
            for (const s of m[5].split('@').filter(Boolean)) if (FLAGS.includes(s)) n[s] = true; else (n.ornaments || (n.ornaments = [])).push(s);
            notes.push(n);
        }
        at = at.add(value);
    }
    if (bar && !full() && !at.eq(edge.sub(bar))) throw new SyntaxError(`lib/compose: the last bar of '${text.slice(0, 40)}' is not full`);
    return new Line(notes, at);
}

// ---- harmony ---------------------------------------------------------------------------------

/**
 * Chords in time from text, a bar between each two |: 'Em | C G/B | Am:3 D:1 | %'.
 * Those of a bar share it evenly, or by the numbers after them; % is the bar
 * before. Roman numerals ('ii6', 'V7/V') need a `key`.
 */
export function chords(text, options) {
    const { time = '4/4', key } = options || {}, bar = barLength(time), out = [];
    let start = ZERO, before = '';
    for (const part of text.split('|').map((t) => t.trim()).filter(Boolean)) {
        const now = part === '%' ? before : part, list = now.split(/\s+/).map((t) => { const m = /^(.*?)(?::(\d+))?$/.exec(t); return { name: m[1], share: Number(m[2] || 1) }; });
        const whole = list.reduce((a, c) => a + c.share, 0);
        let at = start;
        for (const c of list) {
            const length = bar.mul(F(c.share, whole)), roman = /^[b#]*[IViv]/.test(c.name);
            if (roman && !key) throw new TypeError(`lib/compose: '${c.name}' needs a key`);
            out.push({ at, length, chord: roman ? S.chordOfRoman(c.name, key) : S.chord(c.name), roman: roman ? c.name : key ? S.roman(c.name, key) : '', key: key ? S.key(key) : null });
            at = at.add(length);
        }
        before = now;
        start = start.add(bar);
    }
    return out;
}
export const chordAt = (harmony, time) => { let c = harmony[0]; for (const h of harmony) { if (h.at.cmp(time) > 0) break; c = h; } return c; };
/** Harmonies one after another, each beginning where the one before ends. */
export function joined(...list) {
    const out = [];
    let at = ZERO;
    for (const harmony of list) { const start = at; for (const h of harmony) { out.push(Object.assign({}, h, { at: start.add(h.at) })); at = start.add(h.at).add(h.length); } }
    return out;
}
/** Harmony between two times, from 0 again. */
export const part = (harmony, from, to) => harmony.filter((h) => h.at.cmp(from) >= 0 && h.at.cmp(to) < 0).map((h) => Object.assign({}, h, { at: h.at.sub(from) }));
/** A chord's notes as spelled pitches within two pitches, from the bottom up. */
export function tonesIn(chord, low, high, degrees) {
    const lo = midi(S.pitch(low)), hi = midi(S.pitch(high)), out = [];
    for (const t of S.chordNotes(chord)) {
        if (degrees && !degrees.includes(t.degree)) continue;
        for (let octave = 0; octave < 9; octave++) { const p = { step: t.step, alter: t.alter, octave }, m = midi(p); if (m >= lo && m <= hi) out.push(Object.assign(p, { degree: t.degree })); }
    }
    return out.sort((a, b) => midi(a) - midi(b));
}
/** Its lowest note, wherever it may lie within two pitches. */
export function bassIn(chord, low, high) {
    const b = chord.bass || chord.root, lo = midi(S.pitch(low)), hi = midi(S.pitch(high)), out = [];
    for (let octave = 0; octave < 9; octave++) { const p = { step: b.step, alter: b.alter, octave }, m = midi(p); if (m >= lo && m <= hi) out.push(p); }
    return out;
}

// ---- the sheet --------------------------------------------------------------------------------------

const third = (f) => f.d % 3 === 0;

/** Rests over a stretch of a bar; thirds of a beat are written as triplets. */
function restsOver(from, to, time, more) {
    const out = [];
    while (from.cmp(to) < 0) {
        let end = to;
        if (third(from) || third(to)) end = min(to, F(Math.floor(from.valueOf() * 4 + 1e-9) + 1, 4));
        out.push(...written([], from, end, time, more));
        from = end;
    }
    return out;
}
function written(notes, from, to, time, more) {
    const length = to.sub(from);
    if (!third(from) && !third(to)) return S.events(notes, from, length, time, more);
    const [v] = S.values(0, length.mul(F(3, 2)), '4/4'), e = S.event(notes, v.base, v.dots, Object.assign({}, more, { tuplet: { n: 3, of: 2 } }));
    if (!third(from)) e.tuplet.start = true;
    if (!third(to)) e.tuplet.stop = true;
    return [e];
}

/** Lines put in places, and then a score. Bars are counted as printed, from 1 (an upbeat is 0), beats from 1 in the time's own unit. */
export class Sheet {
    constructor(options) {
        const o = this.options = Object.assign({ time: '4/4', key: 'C', tempo: 100, bars: 1 }, options);
        this.upbeat = o.upbeat ? F(o.upbeat) : null;
        this.times = new Map([[1, o.time]]);
        this.lines = [];
        this.later = [];
        this.bars = [];
        this.names = o.parts.map((p) => (typeof p === 'string' ? p : p.name));
    }
    partOf(name) { const i = typeof name === 'number' ? name : this.names.indexOf(name); if (i < 0 || i >= this.names.length) throw new RangeError(`lib/compose: there is no part '${name}'`); return i; }
    /** Where a bar and beat are, in whole notes from the start, by the times said so far. */
    time(bar, beat) {
        if (bar < (this.upbeat ? 0 : 1)) throw new RangeError(`lib/compose: there is no bar ${bar}`);
        let at = this.upbeat && bar > 0 ? this.upbeat : ZERO, time = this.times.get(1);
        for (let b = 1; b <= bar; b++) { time = this.times.get(b) || time; if (b < bar) at = at.add(barLength(time)); }
        return at.add(F(Math.round(((beat || 1) - 1) * 4), Number(time.split('/')[1] || (time === 'C|' ? 2 : 4)) * 4));
    }

    /** A line into a part from a bar on. `staff` 1 is the lower of two, `voice` 0 to 3 in it. */
    put(name, l, where) {
        const { bar = 1, beat = 1, staff = 0, voice = 0 } = where || {};
        this.lines.push({ id: `${this.partOf(name)}/${staff * 4 + voice}`, line: l, bar, beat });
        return this;
    }
    // Everything is put in its place when the score is made: only then are all changes of time known.
    placed() {
        const lanes = new Map();
        let slur = 0;
        for (const { id, line: l, bar, beat } of this.lines) {
            const start = this.time(bar, beat), open = [];
            if (!lanes.has(id)) lanes.set(id, []);
            for (const n of l.notes) {
                const slurEnd = [], slurStart = [];
                for (let i = 0; i < (n.close || 0); i++) if (open.length) slurEnd.push(open.pop());
                for (let i = 0; i < (n.open || 0); i++) { open.push(++slur); slurStart.push(slur); }
                lanes.get(id).push(Object.assign({}, n, { at: n.at.add(start), slurStart, slurEnd }));
            }
        }
        return lanes;
    }
    mark(name, bar, beat, fields, end) { this.later.push({ parts: name === '*' ? this.names.map((_, i) => i) : [this.partOf(name)], bar, beat, fields, end }); return this; }
    /** Loudness as text: '1 p; 5 < 8.3; 8.3 f; 9 > 12; 12 pp' — bar.beat, then a mark, or a hairpin to a bar.beat. '*' is all parts. */
    dynamics(name, text) {
        for (const t of text.split(';').map((x) => x.trim()).filter(Boolean)) {
            const m = /^(\d+)(?:\.(\d+))?\s+(<|>|[a-z]+)(?:\s+(\d+)(?:\.(\d+))?)?$/.exec(t);
            if (!m || (m[3] === '<' || m[3] === '>') !== (m[4] !== undefined)) throw new SyntaxError(`lib/compose: '${t}' is no loudness like '5 mf' or '5 < 8'`);
            const beat = Number(m[2] || 1);
            if (m[4]) this.mark(name, Number(m[1]), beat, { kind: 'wedge', type: m[3] === '<' ? 'crescendo' : 'diminuendo' }, [Number(m[4]), Number(m[5] || 1)]);
            else this.mark(name, Number(m[1]), beat, { kind: 'dynamic', value: m[3] });
        }
        return this;
    }
    words(name, bar, text, beat) { return this.mark(name, bar, beat || 1, { kind: 'words', text }); }
    /** The pedal down with each chord and up at the next. */
    pedal(name, harmony, bar) { for (const h of harmony) this.later.push({ parts: [this.partOf(name)], bar: bar || 1, beat: 1, after: h.at, fields: { kind: 'pedal' }, lasts: h.length }); return this; }
    symbols(name, harmony, bar) { for (const h of harmony) this.later.push({ parts: [this.partOf(name)], bar: bar || 1, beat: 1, after: h.at, chord: h.chord }); return this; }
    /** What is about bars: {time, key, tempo, repeat: lastBar, double, break, rehearsal}; a time or key holds until the next. */
    about(bar, set) {
        if (set.time) { barLength(set.time); this.times.set(bar, set.time); if (bar === 1) this.options.time = set.time; }
        this.bars.push({ bar, set });
        return this;
    }

    /** The score, with every bar full. */
    score() {
        const o = this.options, lanes = this.placed(), s = S.create({ title: o.title, subtitle: o.subtitle, composer: o.composer, key: o.key, time: o.time, tempo: o.tempo, swing: o.swing, parts: o.parts, bars: 1 });
        if (this.upbeat) { s.bars[0].length = this.upbeat; s.retime(); }
        let end = this.time(o.bars + 1);
        for (const l of lanes.values()) for (const n of l) { const z = n.at.add(n.length); if (z.cmp(end) > 0) end = z; }
        while (s.length.cmp(end) < 0) {
            s.addBars(1);
            const i = s.bars.length - 1, time = this.times.get(this.upbeat ? i : i + 1);
            if (time && i) s.setTime(i, time);
        }
        const last = s.bars[s.bars.length - 1];
        last.barline = 'final';
        s.parts.forEach((p, pi) => {
            for (const pb of p.bars) pb.voices = Array.from({ length: (p.staves - 1) * 4 + 1 }, () => []);
            for (let v = 0; v < p.staves * 4; v++) {
                const lane = lanes.get(`${pi}/${v}`);
                if (!lane && v % 4) continue;
                this.lay(s, p, v, lane || []);
            }
        });
        const place = (t, ending) => { let b = s.bars.length - 1; while (b > 0 && (ending ? s.bars[b].start.cmp(t) >= 0 : s.bars[b].start.cmp(t) > 0)) b--; return { bar: b, at: t.sub(s.bars[b].start) }; };
        for (const { bar, set } of this.bars.slice().sort((a, b) => a.bar - b.bar)) this.setBar(s, this.upbeat ? bar : bar - 1, set);
        for (const m of this.later) {
            const at = this.time(m.bar, m.beat).add(m.after || ZERO), stop = m.lasts ? at.add(m.lasts) : m.end && this.time(m.end[0], m.end[1]), q = place(at);
            if (at.cmp(s.length) >= 0) throw new RangeError(`lib/compose: a mark in bar ${m.bar} is past the end`);
            for (const p of m.parts) {
                const pb = s.parts[p].bars[q.bar];
                if (m.chord) pb.chords.push(Object.assign({ at: q.at }, m.chord));
                else pb.marks.push(Object.assign({ at: q.at, staff: 0 }, m.fields, stop ? { end: place(min(stop, s.length), true) } : null));
            }
        }
        const wrong = s.check();
        if (wrong.length) throw new Error(`lib/compose: ${wrong[0].text}`);
        return s;
    }
    lay(s, p, v, lane) {
        const staff = v >> 2, list = lane.slice().sort((a, b) => a.at.cmp(b.at)).map((n) => Object.assign({}, n));
        // A note gives way to the next one of its voice.
        list.forEach((n, i) => { const next = list[i + 1]; if (next && n.at.add(n.length).cmp(next.at) > 0) n.length = next.at.sub(n.at); });
        const more = v % 4 ? { staff, hidden: true } : { staff };
        s.bars.forEach((bar, b) => {
            const end = bar.start.add(bar.length), here = list.filter((n) => n.length.n > 0 && n.at.cmp(end) < 0 && n.at.add(n.length).cmp(bar.start) > 0), { voices } = p.bars[b];
            while (voices.length <= v) voices.push([]);
            if (!here.length) { if (v % 4 === 0) voices[v] = [S.event([], 1, 0, { length: bar.length, wholeBar: true, staff })]; return; }
            const out = [];
            let at = ZERO;
            for (const n of here) {
                const first = n.at.cmp(bar.start) >= 0, stop = n.at.add(n.length), over = stop.cmp(end) > 0, from = first ? n.at.sub(bar.start) : ZERO, to = min(stop, end).sub(bar.start);
                out.push(...restsOver(at, from, bar.time, more));
                const events = written(n.notes.map((x) => ({ step: x.step, alter: x.alter, octave: x.octave, tie: over })), from, to, bar.time, { staff }), a = events[0], z = events[events.length - 1];
                if (first) { for (const k of ['articulations', 'ornaments', 'arpeggio', 'lyrics', 'fingering']) if (n[k]) a[k] = n[k]; if (n.tremolo) for (const e of events) e.tremolo = n.tremolo; if (n.slurStart.length) a.slurStart = n.slurStart.slice(); }
                if (!over) { if (n.fermata) z.fermata = true; if (n.slurEnd.length) z.slurEnd = n.slurEnd.slice(); }
                out.push(...events);
                at = to;
            }
            out.push(...restsOver(at, bar.length, bar.time, more));
            voices[v] = out;
        });
    }
    setBar(s, bar, set) {
        const b = s.bars[bar];
        if (!b) throw new RangeError(`lib/compose: there is no bar ${bar}`);
        if (set.tempo !== undefined) s.setTempo(bar, set.tempo);
        if (set.key) s.setKey(bar, set.key);
        if (set.repeat) { b.repeatStart = true; s.bars[this.upbeat ? set.repeat : set.repeat - 1].repeatEnd = 2; }
        if (set.double) b.barline = 'double';
        if (set.break) b.break = set.break;
        if (set.rehearsal) b.marks.push({ at: ZERO, kind: 'rehearsal', text: set.rehearsal });
    }
}
