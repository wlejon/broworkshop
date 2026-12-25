// desk.js: the place that is open, the changes drawn into it with their history, and the
// question that was asked, of the place as it is and as it would be.

import { DAILY, Place } from '/lib/place/index.js';
import { far, share } from '/lib/place/words.js';
import { hearing } from './wishes.js';
import { applied } from './changes.js';
import { asking } from './views.js';

const count = (v) => Math.round(v).toLocaleString('en-US'), metres = (v) => (v === null ? 'none' : far(v));

/** The numbers of an answer that a change may better or worsen: [{ title, value, say, good }], good 1 when more is better, -1 when less is. */
export function numbersOf(kind, a, { hour } = {}) {
    const n = (title, value, say, good) => ({ title, value, say, good });
    if (kind === 'walkable') return [n('Good to walk', a.shares.good + a.shares.shared, share, 1), n('Beside fast cars', a.shares.poor, share, -1)];
    if (kind === 'wheels' && a.shares) return [n('Easy in a wheelchair', a.shares.easy, share, 1), n('Closed to it', a.shares.no, share, -1), n('Homes cut off', a.cutOff, count, -1)];
    if (kind === 'wheels') return [n('Length in a wheelchair', a.way ? a.way.metres : null, metres, -1), n('Length on foot', a.feet ? a.feet.metres : null, metres, -1)];
    if (kind === 'shade') {
        const up = a.hours.filter((h) => h.up), at = hour === undefined ? null : a.hours.reduce((p, h) => (Math.abs(h.hour - hour) < Math.abs(p.hour - hour) ? h : p));
        return [...(at ? [n(`Streets in shade at ${at.clock}`, at.shade, share, 1)] : []), ...(up.length ? [n('Over the day', up.reduce((s, h) => s + h.shade, 0) / up.length, share, 1)] : [])];
    }
    if (kind === 'coolWay') return [n('In the sun', a.sun.cool, metres, -1), n('Length of the cool way', a.cool.metres, metres, -1), n('Length of the quickest', a.quick.metres, metres, -1)];
    if (kind === 'noise') return (a.night ? [55, 45] : [65, 55]).map((l) => n(`Homes over ${l} dB(A)`, a.over(l), count, -1));
    if (kind === 'missing') {
        const { bench, stop, crossing } = a.stand;
        return [...(bench ? [n('Walks far from a bench', bench.without, share, -1)] : []), ...(stop ? [n('Homes far from a stop', stop.without, count, -1)] : []), ...(crossing ? [n('Walks over a busy road without a crossing', crossing.total ? crossing.open / crossing.total : 0, share, -1)] : [])];
    }
    if (kind === 'within' && a.kinds) return [n('Homes with everything', a.full, share, 1), ...Object.entries(a.kinds).sort((p, q) => p[1] - q[1]).slice(0, 3).map(([k, v]) => n(`With ${{ food: 'a grocer', stop: 'a stop', cafe: 'a café' }[k] || `a ${k}`} near`, v, share, 1))];
    if (kind === 'within') return [n('Everyday things', DAILY.length - a.missing.length, (v) => `${v} of ${DAILY.length}`, 1), n('Homes in reach', a.homes, count, 1)];
    if (kind === 'water') return [n('Deepest water', a.pools.length ? a.pools[0].depth : 0, (v) => `${v.toFixed(1)} m`, -1), n('Buildings in its way', a.wet.length, count, -1)];
    if (kind === 'sight' && a.seen !== undefined) return [n('In sight', a.seen ? 1 : 0, (v) => (v ? 'yes' : 'no'), 0)];
    if (kind === 'sight') return [n(a.raster ? 'Ground in sight' : 'Streets that see it', a.share, share, 0)];
    if (kind === 'site') return [n('Points of 100, the best place', a.sites.length ? a.sites[0].score : 0, count, 1)];
    return [];
}

export class Desk {
    constructor() {
        this.parts = null;
        this.marks = { a: null, b: null };
        this.asked = null;            // { said, hearing, answer, was, numbers }
        const now = new Date();
        this.day = `${now.getFullYear()}-07-21`;
        this.hour = 15;
        this.forget();
    }
    forget() {
        this.past = [];
        this.changes = [];
        this.future = [];
        this.places = new WeakMap();  // by their list of changes
        this.next = 1;
        this.kept = this.changes;     // what a file has of them
    }
    /** Whether there are changes that no file has. */
    get unsaved() { return this.changes !== this.kept; }

    /** `parts` are what a Place is made of (open.js). */
    open(parts) {
        const place = new Place(parts);
        this.parts = parts;
        this.forget();
        this.first = this.changes;
        this.places.set(this.changes, place);
        this.marks = { a: null, b: null };
        this.asked = this.moved = this.topic = this.begun = null;
        return place;
    }

    /** The changes, pins and hour that a file has. */
    restore({ changes = [], marks = this.marks, day = this.day, hour = this.hour }) {
        if (changes.length) {
            this.placeOf(changes);
            this.changes = this.kept = changes;
            this.next = 1 + Math.max(...changes.map((c) => c.id));
        }
        this.marks = { a: marks.a || null, b: marks.b || null };
        Object.assign(this, { day, hour });
    }

    // ---- the place, before and after --------------------------------------------------------------

    placeOf(changes) {
        if (!this.places.has(changes)) {
            const { notes, ...parts } = applied(this.parts, changes), place = new Place({ ...parts, bounds: this.before.bounds });
            place.assumed.unshift(...notes);
            place.parts = parts;
            this.places.set(changes, place);
        }
        return this.places.get(changes);
    }
    get before() { return this.places.get(this.first); }
    get here() { return this.changes.length ? this.placeOf(this.changes) : this.before; }
    /** The layers the place is made of now, with the changes. */
    get now() { return this.changes.length ? this.here.parts : this.parts; }

    set(changes) {
        // Made first: what cannot be is not taken.
        if (changes.length) this.placeOf(changes);
        else changes = this.first;
        this.past.push(this.changes);
        this.future = [];
        this.changes = changes;
        return this.again();
    }
    /** Puts changes in: one or several. A building whose name another has gets a number, so that each can be asked for. */
    add(...changes) {
        const all = [...this.changes], taken = (name) => all.some((c) => c.kind === 'building' && c.name === name);
        for (const c of changes) {
            let { name } = c;
            if (c.kind === 'building') for (let k = 2; taken(name); k++) name = `${c.name} ${k}`;
            all.push({ ...c, ...(name === undefined ? {} : { name }), id: c.id || this.next++ });
        }
        return this.set(all);
    }
    remove(id) { return this.set(this.changes.filter((c) => c.id !== id)); }
    /** Undoes (-1) or does again (1). */
    step(by) {
        const from = by < 0 ? this.past : this.future, to = by < 0 ? this.future : this.past;
        if (!from.length) return false;
        to.push(this.changes);
        this.changes = from.pop();
        this.again();
        return true;
    }

    // ---- questions ------------------------------------------------------------------------------------

    get context() { return { here: this.here, parts: this.now, marks: this.marks, day: this.day, hour: this.hour, changes: this.changes, topic: this.topic, begun: this.begun }; }
    /** What a sentence means (wishes.js, ask.js). `topic` is "it" in it: { name, at, id, named }; `begun` a sentence that still lacks its place. */
    hear(sentence) { return hearing(sentence, this.context); }
    /** Asks what a sentence was heard as; the hour is the sentence's again. */
    question(sentence, hearing = this.hear(sentence)) {
        this.moved = null;
        return this.ask(sentence, hearing);
    }

    /** Asks without words: a kind of question and its options (views.js). */
    put(kind, options) { return this.question('', asking(kind, options, this)); }

    /** Asks what was understood, and of the place before its changes as well. The pins go to its ends. */
    ask(said, hearing) {
        const { here, before } = this, answer = hearing.run(here), { from, to } = hearing.options;
        if (hearing.day) Object.assign(this, { day: hearing.day, hour: hearing.hour });
        if (from) this.marks.a = from;
        if (from && to && hearing.kind !== 'sight') this.marks.b = to;
        this.asked = { said, hearing, answer, was: null, gone: '', numbers: [] };
        if (here !== before) {
            // What is only there with the change has no before.
            const fresh = hearing.of && this.changes.some((c) => c.kind === 'building' && bro.geo.distance(c.at, hearing.of) < 1);
            if (fresh) this.asked.gone = 'It does not stand there yet, so there is nothing to compare.';
            else {
                try { this.asked.was = hearing.run(before); } catch (e) { this.asked.gone = `Before the change there was no answer: ${plain(e)}.`; }
            }
        }
        const now = numbersOf(hearing.kind, answer, hearing), was = this.asked.was ? numbersOf(hearing.kind, this.asked.was, hearing) : [];
        this.asked.numbers = now.map((e) => ({ ...e, was: (was.find((w) => w.title === e.title) || {}).value }));
        return this.asked;
    }
    /** The same question again, after a change, or at another hour. */
    again() {
        if (!this.asked) return null;
        const { moved, asked: { said, hearing } } = this;
        this.trouble = '';
        try {
            // A sentence is heard anew, as what it names may have come or gone.
            this.ask(said, said ? this.hear(said) : hearing);
            if (moved) this.setWhen(moved);
            return this.asked;
        } catch (e) {
            this.asked = null;
            this.trouble = plain(e);
            return null;
        }
    }
    /** Another hour or day, for the questions that go by the sun. */
    setWhen({ day = this.day, hour = this.hour }) {
        const other = day !== this.day;
        Object.assign(this, { day, hour });
        const { asked } = this;
        if (!asked || !['shade', 'coolWay'].includes(asked.hearing.kind)) return;
        this.moved = { day, hour };
        const { hearing, said } = asked, next = asking(hearing.kind, hearing.options, { day, hour, notes: hearing.notes });
        if (hearing.kind === 'shade' && !other) {
            // The day is reckoned already; only what is shown of it is another.
            asked.hearing = next;
            asked.numbers = numbersOf('shade', asked.answer, next).map((e, i) => ({ ...e, was: asked.was ? numbersOf('shade', asked.was, next)[i]?.value : undefined }));
        } else this.ask(said, next);
    }

    /** A sentence on what the change does to the answer, or ''. */
    get difference() {
        const { asked } = this;
        if (!asked) return '';
        if (asked.gone) return asked.gone;
        if (!asked.was) return '';
        const list = asked.numbers.filter((e) => e.was !== undefined && e.say(e.was) !== e.say(e.value));
        return list.length ? `With the change: ${list.map((e) => `${e.title.charAt(0).toLowerCase()}${e.title.slice(1)} ${e.say(e.value)}, before ${e.say(e.was)}`).join('; ')}.` : 'The change makes no difference to these numbers.';
    }
}

/** An error's words as they are shown. */
export const plain = (e) => String((e && e.message) || e).replace(/^place: /, '').replace(/^./, (c) => c.toUpperCase()).replace(/\.$/, '');
