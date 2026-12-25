// clip.js — stretches of music as a whole: what is copied, put elsewhere, repeated.
// A clip is plain data and can be kept as JSON.

import { F, ZERO, isPlainRest, rests, segments, write } from './lane.js';

const S = bro.score;
const revive = (e, more) => { const { notes, base, dots, length, ...rest } = e; return S.event(notes, base, dots, Object.assign({}, rest, { length: F(length) }, more)); };

export const clipOperations = {
    /** The stretch that places cover: {from, to, parts}, with places {bar, at}. */
    span(places) {
        let from = null, to = null;
        const parts = new Set();
        for (const q of [].concat(places)) {
            const f = this.find(q), a = this.timeOf(f), z = this.score.bars[f.bar].start.add(f.end);
            if (!from || a.cmp(from) < 0) from = a;
            if (!to || z.cmp(to) > 0) to = z;
            parts.add(f.part);
        }
        if (!from) throw new Error('Nothing is chosen');
        const end = to.cmp(this.score.length) >= 0 ? { bar: this.score.bars.length - 1, at: this.score.bars[this.score.bars.length - 1].length } : this.placeAt(to);
        return { from: this.placeAt(from), to: end, parts: [...parts].sort((a, b) => a - b) };
    },
    /** Whole bars, `to` left out, of some parts or of all. */
    barsSpan(from, to, parts) {
        const last = to - 1;
        if (!this.score.bars[from] || !this.score.bars[last]) throw new RangeError('There are no such bars');
        return { from: { bar: from, at: ZERO }, to: { bar: last, at: this.score.bars[last].length }, parts: parts || this.score.parts.map((_, i) => i) };
    },

    /** A stretch as a clip. A note that began before it, or a tuplet it cuts, is left out. */
    copy(span) {
        const from = this.timeOf(span.from), to = this.timeOf(span.to), first = span.parts[0], lanes = [];
        for (const p of span.parts) for (let v = 0; v < this.score.parts[p].staves * 4; v++) {
            const items = [];
            for (let b = span.from.bar; b <= span.to.bar; b++) for (const s of segments(this.voiceOf(p, b, v))) {
                const at = this.score.bars[b].start.add(s.at), end = this.score.bars[b].start.add(s.end);
                if (at.cmp(from) < 0 || at.cmp(to) >= 0 || s.tuplet && end.cmp(to) > 0 || s.events.every(isPlainRest) && !s.tuplet) continue;
                items.push({ at: at.sub(from), length: (end.cmp(to) > 0 ? to : end).sub(at), tuplet: !!s.tuplet, whole: end.cmp(to) <= 0, events: s.events });
            }
            if (items.length || v === 0) lanes.push({ part: p - first, voice: v, items });
        }
        return JSON.parse(JSON.stringify({ format: 'bro.score.clip', length: to.sub(from), lanes }));
    },

    /** The stretch as rests. */
    clear(span) {
        return this.change('Delete', () => {
            for (const p of span.parts) for (let v = 0; v < this.score.parts[p].staves * 4; v++) for (let b = span.from.bar; b <= span.to.bar; b++) {
                const list = this.voiceOf(p, b, v), bar = this.score.bars[b];
                if (!list.length) continue;
                const from = b === span.from.bar ? F(span.from.at) : ZERO, to = b === span.to.bar ? F(span.to.at) : bar.length;
                if (to.cmp(from) > 0) this.setVoice(p, b, v, write(list, bar, from, to, rests(from, to.sub(from), bar.time, v >> 2), v >> 2));
            }
        });
    },
    cut(span) { const clip = this.copy(span); this.clear(span); return clip; },

    /** A clip over what is at a place, its top part on the place's; returns the stretch it fills. */
    paste(place, clip) {
        if (!clip || clip.format !== 'bro.score.clip') throw new TypeError('That is not a clip of music');
        return this.change('Paste', () => {
            const base = place.part || 0, start = this.timeOf(place), length = F(clip.length), ids = new Map(), touched = new Set();
            const slur = (id) => { if (!ids.has(id)) ids.set(id, this.freeSlur() + ids.size); return ids.get(id); };
            this.placeAt(start.add(length).sub(F('1/1024')), true);
            for (const lane of clip.lanes) {
                const p = base + lane.part, part = this.score.parts[p], v = lane.voice;
                if (!part || v >= part.staves * 4) continue;
                // All that was there makes room, second voices too.
                if (!touched.has(p)) for (let w = 0; w < part.staves * 4; w++) {
                    const at = this.placeAt(start);
                    if (w % 4 === 0 || part.bars.some((b) => b.voices[w] && b.voices[w].length)) this.put(p, w, at.bar, at.at, [], length);
                }
                touched.add(p);
                for (const item of lane.items) {
                    const where = this.placeAt(start.add(F(item.at))), bar = this.score.bars[where.bar], whole = F(item.length);
                    const events = item.events.map((e) => { const x = revive(e, { staff: v >> 2 }); for (const k of ['slurStart', 'slurEnd']) if (x[k]) x[k] = x[k].map(slur); return x; });
                    if (item.tuplet) {
                        const end = where.at.add(whole);
                        if (end.cmp(bar.length) > 0) throw new Error(`A tuplet would cross the line after bar ${bar.number}`);
                        this.setVoice(p, where.bar, v, write(this.voiceOf(p, where.bar, v), bar, where.at, end, events, v >> 2));
                        continue;
                    }
                    const e = events.find((x) => !x.grace), { notes, base: value, dots, length: _, tuplet, wholeBar, ...more } = e;
                    this.put(p, v, where.bar, where.at, notes, whole, Object.assign({ more, graces: events.filter((x) => x.grace) }, item.whole && !wholeBar ? { base: value, dots } : null));
                }
            }
            if (!touched.size) throw new Error('There is no part there for it');
            const to = start.add(length), at = to.cmp(this.score.length) >= 0 ? null : this.placeAt(to), last = this.score.bars.length - 1;
            return { from: this.placeAt(start), to: at || { bar: last, at: this.score.bars[last].length }, parts: [...touched].sort((a, b) => a - b) };
        });
    },
    /** A stretch once more, right after itself. */
    repeat(span) {
        const clip = this.copy(span), time = this.timeOf(span.to);
        return this.change('Repeat', () => { const at = this.placeAt(time, true); return this.paste({ part: span.parts[0], bar: at.bar, at: at.at }, clip); });
    },
    /** The places of all notes and rests in a stretch. */
    placesIn(span) {
        const from = this.timeOf(span.from), to = this.timeOf(span.to), out = [];
        for (const p of span.parts) for (const x of this.score.events(p)) if (!x.event.grace && x.time.cmp(from) >= 0 && x.time.cmp(to) < 0) out.push({ part: p, bar: x.bar, voice: x.voice, at: String(x.at) });
        return out;
    },
};
