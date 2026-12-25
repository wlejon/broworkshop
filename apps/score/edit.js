// edit.js — every change to the piece, as functions. No page is needed: the app, a
// test and an agent all call these.
//
//   const edit = new Edit(bro.score.parse(text));
//   let p = edit.enter({ part: 0, bar: 0, at: 0 }, { notes: ['G4'], base: 8 });
//   p = edit.enter(p, { notes: ['A4', 'C5'], base: 4, dots: 1 });   // p is where the next goes
//
// A place is { part, bar, voice, at }: `at` is a length into the bar ('3/8'),
// `voice` is 4 times the staff and 0 to 3. A grace note, which has no time of its
// own, is { part, bar, voice, index }. `note` says which note of a chord.
//
// Every operation leaves all bars full, every tie and slur with two ends, and one
// step to undo. One that cannot be done throws, says why, and changes nothing.

import { History } from '/lib/kit/history.js';
import { barOperations } from './bars.js';
import { clipOperations } from './clip.js';
import { F, ZERO, barRest, extras, filled, isPlainRest, lengthOf, rests, segments, sumOf, tidy, tupletOf, write, writeInTuplet } from './lane.js';

const S = bro.score;
export const DYNAMICS = ['pppp', 'ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'ffff', 'sfz', 'sf', 'fp', 'rfz'];
const STEPS = 'CDEFGAB';
const lineOf = (n) => n.octave * 7 + STEPS.indexOf(n.step);
const fromLine = (l) => ({ step: STEPS[((l % 7) + 7) % 7], alter: 0, octave: Math.floor(l / 7) });

/**
 * Makes a score one that can be edited: bars that are too long become as long as
 * their music, short voices are filled. Returns what it did, in words.
 */
export function mend(score) {
    const said = [];
    score.bars.forEach((bar, b) => {
        let most = bar.length;
        for (const p of score.parts) for (const v of p.bars[b].voices) { const sum = sumOf(v || []); if (sum.cmp(most) > 0) most = sum; }
        if (!most.eq(bar.length)) { said.push(`Bar ${bar.number} is ${most} long, as its music is`); bar.length = most; }
        for (const p of score.parts) for (const v of p.bars[b].voices) if (v && v.length && sumOf(v).cmp(bar.length) < 0) said.push(`Bar ${bar.number} of ${p.name} was filled with rests`);
    });
    if (!score.bars.length) score.addBars(1);
    score.retime();
    return said;
}

export class Edit {
    constructor(score) {
        this.history = new History({ limit: 300 });
        this.listeners = new Set();
        this.inside = false;
        /** Where one is in the music, kept with each step: what it gives is told on undo and redo. */
        this.where = () => null;
        this.open(score || S.create({ parts: ['Piano'], bars: 8 }));
    }

    /** Another piece, with no past. Returns what had to be mended in it. */
    open(score) {
        this.score = score;
        const said = mend(score);
        this.settle();
        this.text = JSON.stringify(score);
        this.history.clear();
        this.tell('Open');
        return said;
    }
    onchange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
    tell(label, place = null) { for (const fn of [...this.listeners]) fn(label, place); }

    /** Runs a change of any kind as one step: it is undone whole, and taken back when it throws or leaves a bar wrong. */
    change(label, fn) {
        if (this.inside) return fn();
        const before = JSON.stringify(this.score), earlier = this.where();
        let later = null;
        this.inside = true;
        let result;
        try {
            result = fn();
            this.settle();
            const wrong = this.score.check();
            if (wrong.length) throw new Error(wrong[0].text);
        } catch (e) {
            this.score = S.Score.fromJSON(before);
            throw e;
        } finally { this.inside = false; }
        const after = JSON.stringify(this.score), load = (json, place) => { this.score = S.Score.fromJSON(json); this.text = json; this.tell(label, place); };
        if (after !== before) {
            this.text = after;
            this.history.record(label, () => load(after, later), () => { later = this.where(); load(before, earlier); });
            this.tell(label);
        }
        return result;
    }
    undo() { return this.history.undo(); }
    redo() { return this.history.redo(); }

    // ---- places --------------------------------------------------------------------

    partAt(p) {
        const part = this.score.parts[p];
        if (!part) throw new RangeError(`There is no part ${p}`);
        return part;
    }
    voiceOf(p, bar, v) { const b = this.partAt(p).bars[bar]; return (b && b.voices[v]) || []; }
    setVoice(p, bar, v, events) {
        const { voices } = this.partAt(p).bars[bar];
        while (voices.length <= v) voices.push([]);
        voices[v] = events;
    }
    /** What is at a place: {part, bar, voice, index, event, at, end}; `event` is null in an empty voice. */
    find(place) {
        const part = place.part || 0, bar = place.bar || 0, voice = place.voice || 0;
        if (voice < 0 || voice >= this.partAt(part).staves * 4) throw new RangeError(`${this.partAt(part).name} has no voice ${voice}`);
        if (!this.score.bars[bar]) throw new RangeError(`There is no bar ${bar}`);
        const list = this.voiceOf(part, bar, voice), byIndex = place.at === undefined && place.index !== undefined, want = byIndex ? ZERO : F(place.at || 0);
        let at = ZERO;
        for (let i = 0; i < list.length; i++) {
            const e = list[i], end = e.grace ? at : at.add(e.length);
            if (byIndex ? i === place.index : !e.grace && at.cmp(want) <= 0 && end.cmp(want) > 0) return { part, bar, voice, index: i, event: e, at, end };
            at = end;
        }
        if (byIndex || list.length) throw new RangeError(`There is nothing at ${byIndex ? `number ${place.index}` : want} of bar ${this.score.bars[bar].number}`);
        return { part, bar, voice, index: -1, event: null, at: ZERO, end: this.score.bars[bar].length };
    }
    /** A place as a time in whole notes from the start; one past the last bar is the end. */
    timeOf(place) { const bar = this.score.bars[place.bar]; return bar ? bar.start.add(F(place.at || 0)) : this.score.length; }
    /** The bar and place of a time in whole notes; bars are added when it is past the end and `grow` is set. */
    placeAt(time, grow) {
        time = F(time);
        while (grow && time.cmp(this.score.length) >= 0) this.score.addBars(1);
        const { bars } = this.score;
        let b = bars.length - 1;
        while (b > 0 && bars[b].start.cmp(time) > 0) b--;
        return { bar: b, at: time.sub(bars[b].start) };
    }
    /** The place of the event before (by -1) or after in the same voice, or null at the ends. */
    step(place, by) {
        const f = this.find(place);
        if (by > 0) {
            if (f.end.cmp(this.score.bars[f.bar].length) < 0) return this.placed(f, f.bar, f.end);
            return f.bar + 1 < this.score.bars.length ? this.placed(f, f.bar + 1, ZERO) : null;
        }
        if (f.at.n > 0) {
            let at = ZERO, last = ZERO;
            for (const e of this.voiceOf(f.part, f.bar, f.voice)) if (!e.grace && at.cmp(f.at) < 0) { last = at; at = at.add(e.length); }
            return this.placed(f, f.bar, last);
        }
        if (f.bar === 0) return null;
        const list = this.voiceOf(f.part, f.bar - 1, f.voice).filter((e) => !e.grace), end = list[list.length - 1];
        return this.placed(f, f.bar - 1, end ? sumOf(list).sub(end.length) : ZERO);
    }
    placed(f, bar, at) { return { part: f.part, voice: f.voice, bar, at: String(at) }; }

    // ---- notes -----------------------------------------------------------------------

    // Notes over a stretch of any length, tied over the bar lines, bars added at the end.
    put(p, v, bar, at, notes, length, how) {
        const { score } = this, staff = v >> 2, o = how || {};
        let first = true;
        while (length.n > 0) {
            if (bar >= score.bars.length) score.addBars(1);
            const b = score.bars[bar], room = b.length.sub(at);
            if (room.n <= 0) { bar++; at = ZERO; continue; }
            const here = length.cmp(room) > 0 ? room : length, left = length.sub(here);
            const tied = notes.map((n) => Object.assign({}, n, { tie: left.n > 0 || !!n.tie }));
            const more = Object.assign({}, first ? o.more : null, { staff });
            const fresh = first && !left.n && o.base ? [S.event(tied, o.base, o.dots || 0, more)] : notes.length ? S.events(tied, at, here, b.time, more) : rests(at, here, b.time, staff);
            this.setVoice(p, bar, v, write(this.voiceOf(p, bar, v), b, at, at.add(here), [...(first && o.graces || []), ...fresh], staff));
            at = at.add(here);
            length = left;
            first = false;
            if (at.cmp(b.length) >= 0) { bar++; at = ZERO; }
        }
        return { part: p, voice: v, bar, at: String(at) };
    }
    pitches(notes) {
        const out = [];
        for (const n of notes || []) { const q = S.pitch(n); if (!out.some((x) => S.midiOf(x) === S.midiOf(q))) out.push(Object.assign(q, n && n.tie ? { tie: true } : null)); }
        return out.sort((a, b) => S.midiOf(a) - S.midiOf(b));
    }
    tupletAt(p, bar, v, at) { return segments(this.voiceOf(p, bar, v)).find((s) => s.tuplet && s.at.cmp(at) <= 0 && s.end.cmp(at) > 0); }

    /**
     * A note, a chord or (without notes) a rest, over what is there. One that does
     * not fit in its bar is tied on into the next; in a tuplet the value counts as
     * the tuplet's, unless it begins with the tuplet and is too long for it: then it
     * takes the tuplet's place. Returns the place after it.
     */
    enter(place, what) {
        const { notes, base = 4, dots = 0, more } = what || {}, list = this.pitches(notes);
        return this.change(list.length ? 'Enter a note' : 'Enter a rest', () => {
            const p = place.part || 0, v = place.voice || 0;
            let bar = place.bar || 0, at = F(place.at || 0);
            this.partAt(p);
            if (v < 0 || v >= this.score.parts[p].staves * 4) throw new RangeError(`${this.score.parts[p].name} has no voice ${v}`);
            if (bar >= this.score.bars.length) this.score.addBars(bar + 1 - this.score.bars.length);
            if (at.cmp(this.score.bars[bar].length) >= 0) { bar++; at = ZERO; }
            const group = bar < this.score.bars.length && this.tupletAt(p, bar, v, at);
            if (group) {
                at = this.find({ part: p, bar, voice: v, at }).at;
                const e = S.event(list, base, dots, Object.assign({}, more, { staff: v >> 2, tuplet: group.tuplet }));
                if (at.eq(group.at) && at.add(e.length).cmp(group.end) > 0 && at.add(lengthOf(base, dots)).cmp(group.end) >= 0) return this.put(p, v, bar, at, list, lengthOf(base, dots), { base, dots, more });
                this.setVoice(p, bar, v, writeInTuplet(this.voiceOf(p, bar, v), group, at, e));
                const end = at.add(e.length), over = end.cmp(this.score.bars[bar].length) >= 0;
                return { part: p, voice: v, bar: over ? bar + 1 : bar, at: String(over ? ZERO : end) };
            }
            return this.put(p, v, bar, at, list, lengthOf(base, dots), { base, dots, more });
        });
    }

    /** One more note in the chord at a place; at a rest, the note in its place. */
    addNote(place, pitch) {
        return this.change('Add to the chord', () => {
            const f = this.find(place), [n] = this.pitches([pitch]);
            if (!f.event || f.event.wholeBar) { this.put(f.part, f.voice, f.bar, f.at, [n], f.end.sub(f.at)); return; }
            if (f.event.notes.some((x) => S.midiOf(x) === S.midiOf(n))) return;
            f.event.hidden = false;
            f.event.notes = [...f.event.notes, Object.assign({ tie: false }, n)].sort((a, b) => S.midiOf(a) - S.midiOf(b));
        });
    }

    /** Notes gone from chords, others turned into rests. */
    remove(places) {
        return this.change('Delete', () => {
            const found = [].concat(places).map((q) => { const f = this.find(q); return Object.assign(f, { picked: f.event && q.note >= 0 ? f.event.notes[q.note] : null }); });
            for (const f of found) {
                if (!f.event) continue;
                if (f.event.grace) { this.setVoice(f.part, f.bar, f.voice, this.voiceOf(f.part, f.bar, f.voice).filter((e) => e !== f.event)); continue; }
                if (f.picked && f.event.notes.length > 1) { f.event.notes = f.event.notes.filter((n) => n !== f.picked); continue; }
                f.event.notes = [];
                for (const k of Object.keys(extras(f.event))) if (k !== 'staff') delete f.event[k];
            }
            for (const f of found) this.setVoice(f.part, f.bar, f.voice, tidy(this.voiceOf(f.part, f.bar, f.voice), this.score.bars[f.bar], f.voice >> 2, true));
        });
    }

    /** Another value for what is at a place: longer takes from what follows, shorter leaves a rest. */
    setValue(places, value) {
        const base = value.base, dots = value.dots || 0;
        return this.change('Change the value', () => {
            const found = [].concat(places).map((q) => this.find(q)).sort((a, b) => this.timeOf(a).cmp(this.timeOf(b)));
            for (const f of found) {
                const list = this.voiceOf(f.part, f.bar, f.voice), e = f.event;
                // One that an earlier, longer one has covered is gone.
                if (!e || !list.includes(e)) continue;
                if (e.grace) { e.base = base; e.dots = dots; e.length = lengthOf(base, dots); continue; }
                const group = this.tupletAt(f.part, f.bar, f.voice, f.at);
                if (group) this.setVoice(f.part, f.bar, f.voice, writeInTuplet(list, group, f.at, S.event(e.notes, base, dots, Object.assign(extras(e), { tuplet: group.tuplet }))));
                else {
                    const graces = segments(list).find((s) => s.at.eq(f.at)).events.filter((x) => x.grace);
                    this.put(f.part, f.voice, f.bar, f.at, e.notes, lengthOf(base, dots), { base, dots, more: extras(e), graces });
                }
            }
        });
    }

    /** What is at a place as the first of `n` in the time of `of`; the rest of them are rests to fill. */
    tuplet(place, n, of) {
        return this.change('Tuplet', () => {
            const f = this.find(place), bar = this.score.bars[f.bar];
            if (f.event && (f.event.tuplet || f.event.grace)) throw new Error('A tuplet is made of a plain note or rest');
            if (!Number.isInteger(n) || n < 2 || n > 32) throw new RangeError('A tuplet has 2 to 32 notes');
            const e = f.event, length = f.end.sub(f.at), dotted = !!(e && e.dots);
            const time = of || (dotted && n % 3 ? (n > 6 ? 6 : 3) : 2 ** Math.floor(Math.log2(n - 0.5)));
            const more = e ? extras(e) : { staff: f.voice >> 2 };
            this.setVoice(f.part, f.bar, f.voice, write(this.voiceOf(f.part, f.bar, f.voice), bar, f.at, f.end, tupletOf(e ? e.notes.map((x) => Object.assign({}, x, { tie: false })) : [], length, n, time, more), f.voice >> 2));
        });
    }

    /** A grace note before what is at a place. */
    grace(place, pitch, kind) {
        return this.change('Grace note', () => {
            const f = this.find(place), list = this.voiceOf(f.part, f.bar, f.voice).slice();
            if (!f.event || !f.event.notes.length) throw new Error('A grace note stands before a note');
            list.splice(f.index, 0, S.event(this.pitches([pitch]), 8, 0, { grace: kind || 'acciaccatura', staff: f.voice >> 2 }));
            this.setVoice(f.part, f.bar, f.voice, list);
        });
    }

    // ---- pitch ------------------------------------------------------------------------------

    // The notes meant by places, and those they are tied to.
    chosen(places) {
        const byPart = new Map(), out = new Map();
        const ends = (p) => {
            if (byPart.has(p)) return byPart.get(p);
            const from = new Map(), to = new Map(), put = (m, k, e) => { k = String(k); if (!m.has(k)) m.set(k, []); m.get(k).push(e); };
            for (const x of this.score.events(p)) if (!x.event.grace && x.event.notes.length) { put(from, x.time, x); put(to, x.time.add(x.event.length), x); }
            byPart.set(p, { from, to });
            return byPart.get(p);
        };
        for (const q of [].concat(places)) {
            const f = this.find(q);
            if (!f.event) continue;
            for (const n of q.note >= 0 ? [f.event.notes[q.note]].filter(Boolean) : f.event.notes) {
                const take = (note, event, bar) => { if (!out.has(note)) out.set(note, { note, event, bar, part: this.score.parts[f.part] }); };
                take(n, f.event, f.bar);
                if (f.event.grace) continue;
                const { from, to } = ends(f.part), midi = S.midiOf(n), same = (x) => x.event.notes.find((m) => S.midiOf(m) === midi);
                let time = this.timeOf(f), length = f.event.length, now = n;
                while (now && now.tie) {
                    time = time.add(length);
                    const x = (from.get(String(time)) || []).find(same);
                    if (!x) break;
                    now = same(x);
                    take(now, x.event, x.bar);
                    length = x.event.length;
                }
                for (let t = this.timeOf(f); ;) {
                    const x = (to.get(String(t)) || []).find((y) => { const m = same(y); return m && m.tie; });
                    if (!x) break;
                    take(same(x), x.event, x.bar);
                    t = x.time;
                }
            }
        }
        return [...out.values()];
    }
    repitch(label, places, fn) {
        return this.change(label, () => {
            const list = this.chosen(places);
            for (const c of list) {
                const q = fn(c.note, c);
                if (!q) continue;
                const midi = S.midiOf(q);
                if (midi < 0 || midi > 127) throw new RangeError('That is beyond the keys there are');
                Object.assign(c.note, { step: q.step, alter: q.alter, octave: q.octave });
            }
            // Two notes of a chord that met are one.
            for (const e of new Set(list.map((c) => c.event))) {
                e.notes.sort((a, b) => S.midiOf(a) - S.midiOf(b));
                e.notes = e.notes.filter((n, i) => !i || S.midiOf(n) !== S.midiOf(e.notes[i - 1]));
            }
        });
    }
    /** Up or down: {steps} along the key, {semitones}, or {octaves}. */
    move(places, by) {
        return this.repitch('Move', places, (n, c) => {
            const key = this.score.bars[c.bar].key;
            if (by.octaves) return Object.assign({}, n, { octave: n.octave + by.octaves });
            if (by.semitones || c.part.percussion) return S.spell(S.midiOf(n) + (by.semitones || by.steps), key.fifths);
            const to = fromLine(lineOf(n) + by.steps);
            to.alter = S.keyAlter(key, to.step);
            return to;
        });
    }
    setPitch(place, pitch) { const q = S.pitch(pitch); return this.repitch('Change the pitch', [place], () => q); }
    /** The accidental as it is written in the part: 1 sharp, 0 natural, -1 flat. */
    alter(places, alter) {
        return this.repitch('Accidental', places, (n, c) => {
            if (c.part.percussion) return null;
            const t = c.part.transpose, back = t && { steps: -t.steps, semitones: -t.semitones };
            const w = t ? S.shift(n, back) : S.pitch(n);
            w.alter = alter;
            return t ? S.shift(w, t) : w;
        });
    }
    /** The same sound by its other name. */
    respell(places) {
        return this.repitch('Respell', places, (n) => {
            const midi = S.midiOf(n), names = [];
            for (let l = lineOf(n) - 1; l <= lineOf(n) + 1; l++) { const q = fromLine(l); q.alter = midi - S.midiOf(q); if (Math.abs(q.alter) <= 1 && q.step !== n.step) names.push(q); }
            return names[0] || null;
        });
    }
    /**
     * The pitch a letter means at a place: as it is written there, in the key, and
     * nearest to `near` (a pitch, or the middle of the staff when not given).
     */
    pitchFor(place, letter, near) {
        const part = this.partAt(place.part || 0), key = this.score.bars[Math.min(place.bar || 0, this.score.bars.length - 1)].key, by = part.transpose ? part.transpose.steps : 0;
        const middle = { bass: 'D3', bass8: 'D2', alto: 'C4', tenor: 'A3', treble8: 'B3', treble8va: 'B5' }[part.clefs[(place.voice || 0) >> 2]] || 'B4';
        const at = near ? lineOf(S.pitch(near)) - by : lineOf(S.pitch(middle)), step = STEPS.indexOf(String(letter).toUpperCase());
        if (step < 0) throw new TypeError(`'${letter}' is not a note's name`);
        let l = Math.floor(at / 7) * 7 + step;
        while (l - at > 3) l -= 7;
        while (at - l > 3) l += 7;
        const q = fromLine(l + by);
        q.alter = part.percussion ? 0 : S.keyAlter(key, q.step);
        return q;
    }

    // ---- what is written on and about notes ------------------------------------------------------

    /** Ties to the same note next to it, or the ties taken off. */
    tie(places) {
        return this.change('Tie', () => {
            let done = 0;
            for (const q of [].concat(places)) {
                const f = this.find(q);
                if (!f.event || f.event.grace) continue;
                const next = [...this.score.events(f.part)].filter((x) => !x.event.grace && x.time.eq(this.timeOf(f).add(f.event.length)));
                for (const n of q.note >= 0 ? [f.event.notes[q.note]].filter(Boolean) : f.event.notes) {
                    if (n.tie) { n.tie = false; done++; }
                    else if (next.some((x) => x.event.notes.some((m) => S.midiOf(m) === S.midiOf(n)))) { n.tie = true; done++; }
                }
            }
            if (!done) throw new Error('A tie goes to the same note right after');
        });
    }
    /** A slur over places, from the first to the last; the same again takes it off. */
    slur(places) {
        return this.change('Slur', () => {
            const list = [].concat(places).map((q) => this.find(q)).filter((f) => f.event && f.event.notes.length).sort((a, b) => this.timeOf(a).cmp(this.timeOf(b)) || a.index - b.index);
            const a = list[0], z = list[list.length - 1];
            if (!a || a.event === z.event) throw new Error('A slur goes over two notes or more');
            if (a.part !== z.part) throw new Error('A slur stays in one part');
            const both = (a.event.slurStart || []).filter((id) => (z.event.slurEnd || []).includes(id));
            if (both.length) { a.event.slurStart = a.event.slurStart.filter((id) => !both.includes(id)); return; }
            const id = this.freeSlur();
            a.event.slurStart = (a.event.slurStart || []).concat(id);
            z.event.slurEnd = (z.event.slurEnd || []).concat(id);
        });
    }
    freeSlur() { let id = 0; for (const x of this.score.events()) for (const i of x.event.slurStart || []) id = Math.max(id, i); return id + 1; }

    /** An articulation or ornament on the notes, or off when all of them have it. */
    toggle(places, name) {
        return this.change(name[0].toUpperCase() + name.slice(1), () => {
            const events = [].concat(places).map((q) => this.find(q).event).filter((e) => e && (e.notes.length || name === 'fermata'));
            if (!events.length) throw new Error('There is no note there');
            if (['fermata', 'arpeggio'].includes(name)) { const on = !events.every((e) => e[name]); for (const e of events) if (on) e[name] = true; else delete e[name]; return; }
            const field = ['staccato', 'staccatissimo', 'tenuto', 'accent', 'marcato'].includes(name) ? 'articulations' : 'ornaments', all = events.every((e) => (e[field] || []).includes(name));
            for (const e of events) { const rest = (e[field] || []).filter((x) => x !== name); if (all) e[field] = rest; else e[field] = rest.concat(name); if (!e[field].length) delete e[field]; }
        });
    }
    /** Fingers, from the lowest note up; none takes them off. */
    fingering(place, fingers) { return this.change('Fingering', () => { const { event } = this.find(place); if (event) { if (fingers && fingers.length) event.fingering = fingers.map(Number); else delete event.fingering; } }); }
    /** Beams through the stem, 0 to 5. */
    tremolo(places, beams) { return this.change('Tremolo', () => { for (const q of [].concat(places)) { const { event } = this.find(q); if (event && event.notes.length) { if (beams) event.tremolo = beams; else delete event.tremolo; } } }); }

    // One mark of a kind at a place; null takes it away.
    markAt(place, kind, fields) {
        const f = this.find(place), staff = f.voice >> 2, { marks } = this.score.parts[f.part].bars[f.bar], i = marks.findIndex((m) => m.kind === kind && (m.staff || 0) === staff && m.at.eq(f.at));
        if (i >= 0) marks.splice(i, 1);
        if (fields) marks.push(Object.assign({ at: f.at, staff, kind }, fields));
    }
    /** 'pp' to 'ff', 'sfz' and so on; null takes it away. */
    dynamic(place, value) {
        if (value && !DYNAMICS.includes(value)) throw new RangeError(`'${value}' is not a loudness: ${DYNAMICS.join(', ')}`);
        return this.change('Loudness', () => this.markAt(place, 'dynamic', value ? { value } : null));
    }
    /** Growing ('crescendo') or fading ('diminuendo') over places; null takes away what begins there. */
    hairpin(places, type) {
        return this.change('Hairpin', () => {
            const { from, to, parts } = this.span(places), place = { part: parts[0], voice: [].concat(places)[0].voice || 0, bar: from.bar, at: from.at };
            this.markAt(place, 'wedge', type ? { type, end: to } : null);
        });
    }
    /** Words over a place: 'dolce', 'pizz.'; '' takes them away. */
    words(place, text) { return this.change('Words', () => this.markAt(place, 'words', text ? { text } : null)); }
    /** The pedal down over places, or off again. */
    pedal(places) {
        return this.change('Pedal', () => {
            const { from, to, parts } = this.span(places), voice = [].concat(places)[0].voice || 0, { marks } = this.score.parts[parts[0]].bars[from.bar];
            const had = marks.some((m) => m.kind === 'pedal' && m.at.eq(from.at));
            this.markAt({ part: parts[0], voice, bar: from.bar, at: from.at }, 'pedal', had ? null : { end: to });
        });
    }
    /** A chord symbol as it is written in the part, 'F#m7/A'; '' takes it away. */
    chord(place, text) {
        return this.change('Chord symbol', () => {
            const f = this.find(place), { chords } = this.score.parts[f.part].bars[f.bar], i = chords.findIndex((c) => c.at.eq(f.at)), t = this.score.parts[f.part].transpose;
            if (i >= 0) chords.splice(i, 1);
            if (!text) return;
            let c = S.chord(text);
            if (!c) throw new SyntaxError(`'${text}' is not a chord`);
            if (t) { const name = (n) => S.pitchName(S.shift(Object.assign({ octave: 4 }, n), t)).replace(/-?\d+$/, ''); c = S.chord(`${name(c.root)}${c.kind}${c.bass ? `/${name(c.bass)}` : ''}`); }
            chords.push(Object.assign({ at: f.at }, c));
            chords.sort((a, b) => a.at.cmp(b.at));
        });
    }
    /** A syllable under a note: one ending in '-' goes on in the next, one ending in '_' is held; '' takes it away. */
    lyric(place, text, verse) {
        return this.change('Lyrics', () => {
            const { event } = this.find(place), v = verse || 1, t = String(text || '').trim();
            if (!event || !event.notes.length) throw new Error('A syllable goes under a note');
            const others = (event.lyrics || []).filter((l) => l.verse !== v);
            if (t) others.push(Object.assign({ verse: v, text: t.replace(/[-_]$/, '') }, /-$/.test(t) ? { hyphen: true } : /_$/.test(t) ? { extend: true } : null));
            if (others.length) event.lyrics = others.sort((a, b) => a.verse - b.verse); else delete event.lyrics;
        });
    }

    // ---- after every change ---------------------------------------------------------------------------

    // Bars full, second voices without a note gone, ties and slurs with both ends, marks inside the piece.
    settle() {
        const { score } = this, last = score.bars.length - 1;
        score.retime();
        score.parts.forEach((part, p) => {
            part.bars.forEach((pb, b) => {
                const bar = score.bars[b], count = Math.max(pb.voices.length, (part.staves - 1) * 4 + 1);
                pb.voices = Array.from({ length: Math.min(count, part.staves * 4) }, (_, v) => {
                    const voice = pb.voices[v] || [];
                    if (v % 4 && voice.every((e) => isPlainRest(e) && !e.tuplet)) return [];
                    if (voice.length === 1 && voice[0].wholeBar && !voice[0].length.eq(bar.length)) return [barRest(bar, v >> 2)];
                    return filled(voice, bar, v >> 2);
                });
                pb.marks = pb.marks.filter((m) => m.at.cmp(bar.length) <= 0);
                for (const m of pb.marks) if (m.end) {
                    if (m.end.bar > last) m.end = { bar: last, at: score.bars[last].length };
                    if (m.end.at.cmp(score.bars[m.end.bar].length) > 0) m.end = { bar: m.end.bar, at: score.bars[m.end.bar].length };
                }
                pb.marks = pb.marks.filter((m) => !m.end || m.end.bar > b || m.end.bar === b && m.end.at.cmp(m.at) > 0);
                pb.chords = pb.chords.filter((c) => c.at.cmp(bar.length) < 0);
            });
            const all = [...score.events(p)], begins = new Map();
            for (const x of all) if (!x.event.grace) { const k = String(x.time); if (!begins.has(k)) begins.set(k, new Set()); for (const n of x.event.notes) begins.get(k).add(S.midiOf(n)); }
            for (const x of all) if (!x.event.grace) for (const n of x.event.notes) if (n.tie) { const next = begins.get(String(x.time.add(x.event.length))); if (!next || !next.has(S.midiOf(n))) n.tie = false; }
            const open = new Map(), set = (e, k, list) => { if (list.length) e[k] = list; else delete e[k]; };
            all.sort((x, y) => x.time.cmp(y.time));
            for (const { event: e } of all) {
                if (e.slurEnd) set(e, 'slurEnd', e.slurEnd.filter((id) => e.notes.length && open.delete(id)));
                if (e.slurStart) { set(e, 'slurStart', e.slurStart.filter((id) => e.notes.length && !open.has(id))); for (const id of e.slurStart || []) open.set(id, e); }
            }
            for (const [id, e] of open) set(e, 'slurStart', e.slurStart.filter((x) => x !== id));
        });
    }
}

Object.assign(Edit.prototype, barOperations, clipOperations);
