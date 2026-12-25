// bars.js — changes to bars and parts: time and key, bars put in and taken out,
// repeats, tempo, and who plays.

import { F, ZERO, extras, segments, write } from './lane.js';

const S = bro.score;
const emptyBar = () => ({ voices: [[]], clefs: [], marks: [], chords: [] });

/** The score without the bars at its end where every part rests for the whole bar. A score with nothing in it stays whole. */
export function upToTheEnd(score) {
    const used = (bar, b) => bar.marks.length || bar.repeatStart || bar.repeatEnd || bar.ending || score.parts.some(({ bars: { [b]: pb } }) => pb.voices.some((v) => v.some((e) => !e.wholeBar)) || pb.marks.length || pb.chords.length);
    const last = score.bars.findLastIndex(used);
    if (last < 0 || last === score.bars.length - 1) return score;
    const out = score.clone(), { barline } = out.bars[out.bars.length - 1];
    out.bars.length = last + 1;
    for (const part of out.parts) part.bars.length = last + 1;
    if (barline) out.bars[last].barline = barline;
    return out;
}
const fullLength = (time) => F(time.beats.reduce((a, b) => a + b, 0), time.unit);
const newBar = (like) => ({
    number: 0, start: ZERO, length: fullLength(like.time), time: like.time, key: like.key, tempos: [], marks: [],
    repeatStart: false, repeatEnd: 0, ending: null, barline: '', break: '',
});
const midis = (e) => e.notes.map((n) => S.midiOf(n)).join();

/** Notes tied over from one piece to the next as one long one. */
function joined(items) {
    const out = [];
    for (const x of items) {
        const last = out[out.length - 1], e = x.events.find((q) => !q.grace);
        if (last && !last.tuplet && !x.tuplet && x.events.length === 1 && e.notes.length && last.main.notes.length && last.main.notes.every((n) => n.tie) && midis(last.main) === midis(e) && last.at.add(last.length).eq(x.at)) {
            last.length = last.length.add(x.length);
            last.main = Object.assign({}, last.main, { notes: e.notes }, e.slurEnd ? { slurEnd: (last.main.slurEnd || []).concat(e.slurEnd) } : null, e.slurStart ? { slurStart: (last.main.slurStart || []).concat(e.slurStart) } : null);
            last.merged = true;
        } else out.push(Object.assign({ main: e }, x));
    }
    return out;
}

export const barOperations = {
    barAt(bar) { const b = this.score.bars[bar]; if (!b) throw new RangeError(`There is no bar ${bar}`); return b; },

    /**
     * The time from a bar on, to the next change of it. The music keeps its lengths
     * and is written again in the new bars, tied where a line now cuts it.
     */
    setTime(bar, time) {
        return this.change('Time', () => {
            const { score } = this, first = this.barAt(bar), was = JSON.stringify(first.time), to = S.create({ time, bars: 1 }).bars[0].time;
            let end = bar;
            while (score.bars[end] && JSON.stringify(score.bars[end].time) === was) end++;
            // An upbeat stays as long as it is.
            let from = bar;
            if (bar === 0 && first.length.cmp(fullLength(first.time)) < 0) { first.time = to; from = 1; }
            if (from >= end) return;
            const start = score.bars[from].start, old = score.bars.slice(from, end), length = old.reduce((a, b) => a.add(b.length), ZERO), one = fullLength(to);
            const count = Math.ceil(length.div(one).valueOf() - 1e-9), shift = count - old.length;
            const offset = (b, at) => score.bars[b].start.add(at).sub(start);
            const place = (t) => { const i = Math.min(count - 1, Math.floor(t.div(one).valueOf() + 1e-9)); return { bar: from + i, at: t.sub(one.mul(F(i))) }; };
            // Where a mark that lasts comes to its end, wherever it began.
            const ending = (m) => { if (!m.end) return; if (m.end.bar >= end) m.end = { bar: m.end.bar + shift, at: m.end.at }; else if (m.end.bar >= from) { const t = offset(m.end.bar, m.end.at); m.end = t.cmp(one.mul(F(count))) >= 0 ? { bar: from + count - 1, at: one } : place(t); } };

            const held = score.parts.map((part) => {
                for (const pb of part.bars) pb.marks.forEach(ending);
                const lanes = [], about = [];
                for (let b = from; b < end; b++) {
                    const pb = part.bars[b];
                    pb.voices.forEach((voice, v) => { for (const s of segments(voice || [])) (lanes[v] || (lanes[v] = [])).push({ at: offset(b, s.at), length: s.end.sub(s.at), tuplet: s.tuplet, events: s.events }); });
                    for (const k of ['marks', 'chords', 'clefs']) for (const m of pb[k]) about.push([k, offset(b, m.at), m]);
                }
                return { lanes, about };
            });
            const fresh = [];
            for (let i = 0; i < count; i++) {
                const t = one.mul(F(i)), source = old.find((b, j) => { const a = offset(from + j, ZERO); return a.cmp(t) <= 0 && a.add(b.length).cmp(t) > 0; }) || old[old.length - 1];
                fresh.push(newBar({ time: to, key: source.key }));
            }
            old.forEach((b, j) => {
                const a = place(offset(from + j, ZERO)), z = fresh[place(offset(from + j, b.length).sub(F('1/1024'))).bar - from], n = fresh[a.bar - from];
                for (const t of b.tempos) { const q = place(offset(from + j, t.at)); fresh[q.bar - from].tempos.push(Object.assign({}, t, { at: q.at })); }
                for (const m of b.marks) { const q = place(offset(from + j, m.at)); fresh[q.bar - from].marks.push(Object.assign({}, m, { at: q.at })); }
                if (b.repeatStart) n.repeatStart = true;
                if (b.ending) n.ending = b.ending;
                if (b.break) n.break = b.break;
                if (b.repeatEnd) z.repeatEnd = b.repeatEnd;
                if (b.barline) z.barline = b.barline;
            });
            score.bars.splice(from, old.length, ...fresh);
            score.retime();
            score.parts.forEach((part, p) => {
                part.bars.splice(from, old.length, ...fresh.map(emptyBar));
                held[p].lanes.forEach((items, v) => {
                    for (const x of joined(items || [])) {
                        if (!x.main.notes.length && !x.tuplet && x.events.length === 1) {
                            // Rests fill themselves, but for those that say something.
                            if (!x.main.hidden && !x.main.fermata) continue;
                        }
                        const q = place(x.at);
                        if (x.tuplet) {
                            const stop = q.at.add(x.length);
                            if (stop.cmp(one) > 0) throw new Error(`A tuplet would cross the line after bar ${score.bars[q.bar].number}`);
                            this.setVoice(p, q.bar, v, write(this.voiceOf(p, q.bar, v), score.bars[q.bar], q.at, stop, x.events, v >> 2));
                        } else this.put(p, v, q.bar, q.at, x.main.notes, x.length, Object.assign({ more: extras(x.main), graces: x.events.filter((e) => e.grace) }, x.merged || x.main.wholeBar ? null : { base: x.main.base, dots: x.main.dots }));
                    }
                });
                for (const [k, t, m] of held[p].about) { const q = place(t); part.bars[q.bar][k].push(Object.assign({}, m, { at: q.at })); }
            });
        });
    },
    /** The key signature from a bar on; with `move` the notes go with it. */
    setKey(bar, key, move) {
        return this.change('Key', () => {
            this.barAt(bar);
            if (move) {
                const from = this.score.bars[bar].key, to = S.key(key), span = [];
                for (let b = bar; b < this.score.bars.length && JSON.stringify(this.score.bars[b].key) === JSON.stringify(from); b++) span.push(b);
                const tonic = (k) => S.pitch(S.keyName(k).split(' ')[0]);
                let by = { steps: 0, semitones: 0 };
                const a = tonic(from), z = tonic(to);
                by = { steps: 'CDEFGAB'.indexOf(z.step) - 'CDEFGAB'.indexOf(a.step), semitones: S.midiOf(z) - S.midiOf(a) };
                if (by.semitones > 6) by = { steps: by.steps - 7, semitones: by.semitones - 12 };
                if (by.semitones < -6) by = { steps: by.steps + 7, semitones: by.semitones + 12 };
                for (const part of this.score.parts) if (!part.percussion) for (const b of span) {
                    for (const v of part.bars[b].voices) for (const e of v) e.notes = e.notes.map((n) => Object.assign({}, n, S.shift(n, by)));
                    part.bars[b].chords = part.bars[b].chords.map((c) => { const name = (n) => S.pitchName(S.shift(Object.assign({ octave: 4 }, n), by)).replace(/-?\d+$/, ''); return Object.assign({ at: c.at }, S.chord(`${name(c.root)}${c.kind}${c.bass ? `/${name(c.bass)}` : ''}`)); });
                }
            }
            this.score.setKey(bar, key);
        });
    },
    /** A tempo at a place: quarters a minute, or {bpm, unit: '3/8', text}; null takes away the one there. */
    setTempo(place, tempo) {
        return this.change('Tempo', () => {
            const bar = this.barAt(place.bar), at = F(place.at || 0);
            if (tempo) { const bpm = typeof tempo === 'number' ? tempo : tempo.bpm; if (!(bpm >= 5 && bpm <= 999)) throw new RangeError('A tempo is 5 to 999 beats a minute'); this.score.setTempo(place.bar, tempo, at); }
            else bar.tempos = bar.tempos.filter((t) => !t.at.eq(at));
        });
    },
    /** A clef for a staff from a place on; the same clef again at the very start of the piece is the part's own. */
    setClef(place, clef) {
        return this.change('Clef', () => {
            if (!S.clefs.includes(clef)) throw new RangeError(`There is no clef '${clef}': ${S.clefs.join(', ')}`);
            const part = this.partAt(place.part || 0), staff = (place.voice || 0) >> 2, at = F(place.at || 0);
            this.barAt(place.bar);
            if (place.bar === 0 && at.n === 0) { part.clefs[staff] = clef; return; }
            const { clefs } = part.bars[place.bar], i = clefs.findIndex((c) => c.staff === staff && c.at.eq(at));
            if (i >= 0) clefs.splice(i, 1);
            clefs.push({ at, staff, clef });
            clefs.sort((a, b) => a.at.cmp(b.at));
        });
    },

    /** Empty bars before a bar; at the end when `bar` is how many there are. */
    insertBars(bar, count) {
        const n = count === undefined ? 1 : count;
        return this.change('Insert bars', () => {
            const { score } = this;
            if (bar === score.bars.length) { score.addBars(n); return; }
            const like = this.barAt(bar);
            for (const part of score.parts) for (const pb of part.bars) for (const m of pb.marks) if (m.end && m.end.bar >= bar) m.end = { bar: m.end.bar + n, at: m.end.at };
            score.bars.splice(bar, 0, ...Array.from({ length: n }, () => newBar(like)));
            for (const part of score.parts) part.bars.splice(bar, 0, ...Array.from({ length: n }, emptyBar));
            // What stood at the start of the piece stays there.
            if (bar === 0) { score.bars[0].tempos = like.tempos.filter((t) => t.at.n === 0); like.tempos = like.tempos.filter((t) => t.at.n > 0); }
        });
    },
    /** Bars gone, `to` left out. The clef and tempo that held after them still do. */
    deleteBars(from, to) {
        return this.change('Delete bars', () => {
            const { score } = this, end = Math.min(to === undefined ? from + 1 : to, score.bars.length), n = end - from;
            this.barAt(from);
            if (n <= 0) return;
            const next = score.bars[end];
            if (next) {
                const tempo = score.bars.slice(from, end).flatMap((b) => b.tempos).pop();
                if (tempo && !next.tempos.some((t) => t.at.n === 0)) next.tempos.unshift(Object.assign({}, tempo, { at: ZERO }));
                for (const part of score.parts) for (let staff = 0; staff < part.staves; staff++) {
                    const clef = part.bars.slice(from, end).flatMap((b) => b.clefs).filter((c) => c.staff === staff).pop(), there = part.bars[end].clefs;
                    if (clef && !there.some((c) => c.staff === staff && c.at.n === 0)) there.unshift({ at: ZERO, staff, clef: clef.clef });
                }
            }
            const like = newBar(score.bars[from]);
            for (const part of score.parts) {
                part.bars.forEach((pb, b) => { if (b < from) for (const m of pb.marks) if (m.end && m.end.bar >= from && m.end.bar < end) m.end = { bar: from - 1, at: score.bars[from - 1].length }; });
                for (const pb of part.bars) for (const m of pb.marks) if (m.end && m.end.bar >= end) m.end = { bar: m.end.bar - n, at: m.end.at };
                part.bars.splice(from, n);
            }
            score.bars.splice(from, n);
            if (!score.bars.length) { score.bars.push(like); for (const part of score.parts) part.bars.push(emptyBar()); }
        });
    },
    /** A short bar before the first ('1/4'), or null to take it away. */
    upbeat(length) {
        return this.change('Upbeat', () => {
            const first = this.score.bars[0], has = first.length.cmp(fullLength(first.time)) < 0;
            if (has) this.deleteBars(0, 1);
            if (!length) return;
            const l = F(length);
            if (l.n <= 0 || l.cmp(fullLength(first.time)) >= 0) throw new RangeError('An upbeat is shorter than a bar');
            this.insertBars(0, 1);
            this.score.bars[0].length = l;
        });
    },
    /** What is about a bar: {repeatStart, repeatEnd (times), ending: [1], barline: '' | 'double' | 'final', break: '' | 'system' | 'page', rehearsal}. */
    setBar(bar, set) {
        return this.change('Bar', () => {
            const b = this.barAt(bar);
            for (const k of Object.keys(set)) {
                if (k === 'rehearsal') { b.marks = b.marks.filter((m) => m.kind !== 'rehearsal'); if (set[k]) b.marks.push({ at: ZERO, kind: 'rehearsal', text: String(set[k]) }); }
                else if (k === 'repeatStart') b.repeatStart = !!set[k];
                else if (k === 'repeatEnd') b.repeatEnd = set[k] === true ? 2 : Number(set[k]) || 0;
                else if (k === 'ending') b.ending = set[k] && set[k].length ? set[k].map(Number) : null;
                else if (k === 'barline' || k === 'break') b[k] = set[k] || '';
                else throw new TypeError(`A bar has no '${k}'`);
            }
        });
    },

    // ---- parts ---------------------------------------------------------------------------

    /** A part, as `Score.addPart` takes it, at the end or before the one numbered `index`. Returns its number. */
    addPart(options, index) {
        return this.change('Add a part', () => {
            const { parts } = this.score, part = this.score.addPart(options), at = index === undefined ? parts.length - 1 : Math.max(0, Math.min(index, parts.length - 1));
            parts.pop();
            parts.splice(at, 0, part);
            return at;
        });
    },
    removePart(index) {
        return this.change('Remove a part', () => { this.partAt(index); if (this.score.parts.length === 1) throw new Error('A score has one part at least'); this.score.parts.splice(index, 1); });
    },
    movePart(from, to) {
        return this.change('Move a part', () => { const part = this.partAt(from); this.score.parts.splice(from, 1); this.score.parts.splice(Math.max(0, Math.min(to, this.score.parts.length)), 0, part); });
    },
    /** A part's {name, abbreviation, instrument, volume, pan}. Another instrument brings its transposition, and its name when the part had the old one's. */
    setPart(index, set) {
        return this.change('Part', () => {
            const part = this.partAt(index);
            if (set.instrument) {
                const i = S.instrumentInfo(set.instrument), was = S.instrumentInfo(part.instrument);
                if (!i) throw new RangeError(`There is no instrument '${set.instrument}'`);
                if ((i.family === 'drums') !== part.percussion) throw new Error('Drums and pitched instruments are written differently: add a part instead');
                const title = (n) => n[0].toUpperCase() + n.slice(1);
                if (was && part.name.toLowerCase() === was.name) part.name = title(i.name);
                part.abbreviation = i.abbreviation;
                Object.assign(part, { instrument: i.name, program: i.program, transpose: i.transpose });
                if (i.clefs.length === part.clefs.length && was && was.clefs.join() === part.clefs.join()) part.clefs = i.clefs.slice();
            }
            for (const k of ['name', 'abbreviation']) if (set[k] !== undefined) part[k] = String(set[k]);
            if (set.volume !== undefined) part.volume = Math.max(0, Math.min(1, Number(set.volume)));
            if (set.pan !== undefined) part.pan = set.pan === null ? null : Math.max(-1, Math.min(1, Number(set.pan)));
        });
    },
    /** {title, subtitle, composer, lyricist, rights, swing} */
    setTitle(set) { return this.change('Title', () => { for (const k of ['title', 'subtitle', 'composer', 'lyricist', 'rights']) if (set[k] !== undefined) this.score[k] = String(set[k]); if (set.swing !== undefined) this.score.swing = Number(set.swing) || 0; }); },
    /** A change that makes a whole new score: `edit.transform('Transpose', (s) => s.transpose('M2'))`. */
    transform(label, fn) { return this.change(label, () => { const made = fn(this.score); if (!(made instanceof S.Score)) throw new TypeError('A transformation gives back a score'); this.score = made; }); },
};
