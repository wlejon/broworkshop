// game.js — music for a game: sections that lead into each other at set bars, layers that
// come in with intensity, stingers in the chord of the moment. A piece is data (JSON), and
// `Director` says from it what happens when; it makes no sound itself.
//
//   const piece = layered({ title, key: 'D', time: '3/4', tempo: 84, start: 'walk',
//       layers: [{ part: 'Harp', from: 0 }, { part: 'Flute', from: 0.3, full: 0.5 }],
//       sections: [{ name: 'walk', score, harmony, exits: [{ to: 'view', every: 4 }] }, ...],
//       stingers: [{ name: 'found', instrument: 'Celesta', steps: '1 2 3 5', rhythm: '16 16 16 4' }] });
//   const d = new Director(piece);
//   d.intensity = 0.7; d.go('view'); d.sting('found');
//   for (const e of d.until(seconds)) ...       // { time, kind: 'section' | 'layer' | 'sting', ... }

import { F, Line, Sheet, barLength, dice, midi, tonesIn } from '/lib/compose/core.js';

const S = bro.score, FORMAT = 'score-for/game';
const clamp = (x) => Math.max(0, Math.min(1, x)), ease = (x) => { const c = clamp(x); return c * c * (3 - 2 * c); };

/** How loud a layer is at an intensity, 0 to 1: nothing under `from`, all from `full`, and gone again past `until`. */
export const layerAt = (layer, intensity) => (intensity >= layer.until && layer.until < 1 ? 1 - ease((intensity - layer.until) / 0.15) : layer.full > layer.from ? ease((intensity - layer.from) / (layer.full - layer.from)) : intensity >= layer.from ? 1 : 0);

/** A stinger's notes over a chord: `steps` count its notes from the first at or over `low`; '1+3' together. */
function stingerLine(s, chord) {
    const low = S.instrumentInfo(s.instrument).easy, from = s.low === undefined ? Math.max(low[0], Math.min(72, low[1] - 24)) : midi(S.pitch(s.low)), tones = tonesIn(chord, from, low[1]), steps = s.steps.trim().split(/\s+/), lengths = s.rhythm.trim().split(/\s+/), notes = [];
    let at = F(0);
    steps.forEach((step, i) => {
        const m = /^(\d+)(\.?)$/.exec(lengths[i % lengths.length]);
        if (!m) throw new SyntaxError(`lib/score-for: the rhythm of '${s.name}' has '${lengths[i % lengths.length]}', not a length like 8 or 4.`);
        const length = F(1, Number(m[1])).mul(m[2] ? F(3, 2) : F(1));
        if (step !== 'r') {
            const chosen = step.split('+').map((n) => tones[Number(n) - 1]);
            if (chosen.some((t) => !t)) throw new RangeError(`lib/score-for: '${s.name}' goes past what ${s.instrument} has of ${chord.text} from its start: ${tones.length} notes`);
            notes.push({ at, length, notes: chosen.map(({ step: name, alter, octave }) => ({ step: name, alter, octave })) });
        }
        at = at.add(length);
    });
    return new Line(notes, at);
}

/**
 * A piece as data, checked. `sections` have a `score` (its parts are the layers), its
 * `harmony` as lib/compose has it, and `exits` [{to, every (bars), at: [bars]}]: where it may
 * be left, counted from its start, `every` its length if nothing is said; one with `next: true`
 * is taken by itself after `rounds`. `layers` [{part, from, full, until, gain (dB)}]. `stingers`
 * [{name, instrument, steps, rhythm, low, on: 'beat' or 'bar', gain}].
 */
export function layered(options) {
    const o = Object.assign({ title: 'Layers', time: '4/4', tempo: 100, key: 'C', layers: [], stingers: [], sections: [] }, options), bar = barLength(o.time).valueOf() * 4, names = o.sections.map((s) => s.name), chords = new Map();
    if (!names.length) throw new RangeError('lib/score-for: a piece has sections');
    const layers = o.layers.map((l) => Object.assign({ from: 0, full: l.from ? Math.min(1, l.from + 0.15) : 0, until: 1, gain: 0 }, l)), known = new Set(layers.map((l) => l.part));
    const sections = o.sections.map((s) => {
        const bars = s.score.bars.length, exits = (s.exits || []).map((e) => {
            const at = e.at ? e.at.slice() : Array.from({ length: Math.floor(bars / (e.every || bars)) }, (_, i) => (i + 1) * (e.every || bars));
            if (!names.includes(e.to)) throw new RangeError(`lib/score-for: '${s.name}' leads to '${e.to}', which is no section`);
            if (!at.length || at.some((b) => !Number.isInteger(b) || b < 1 || b > bars)) throw new RangeError(`lib/score-for: '${s.name}' has ${bars} bars and cannot be left after ${at.join(', ') || 'none of them'}`);
            return { to: e.to, at, next: !!e.next };
        });
        for (const b of s.score.bars) if (Math.abs(b.length.valueOf() * 4 - bar) > 1e-9) throw new RangeError(`lib/score-for: bar ${b.number} of '${s.name}' is not of ${o.time}; a loop has one metre`);
        for (const p of s.score.parts) if (!known.has(p.name)) throw new RangeError(`lib/score-for: '${p.name}' in '${s.name}' is no layer: ${[...known].join(', ')}`);
        for (const h of s.harmony) chords.set(h.chord.text, h.chord);
        const score = s.score.clone();
        // The tempo is the piece's.
        score.bars.forEach((b) => { b.tempos = []; });
        score.setTempo(0, o.tempo);
        return { name: s.name, bars, rounds: s.rounds || 2, parts: score.parts.map((p) => p.name), exits, chords: s.harmony.map((h) => ({ at: h.at.valueOf() * 4, length: h.length.valueOf() * 4, name: h.chord.text })), score: score.toJSON() };
    });
    const stingers = o.stingers.map((s) => {
        const x = Object.assign({ on: 'beat', rhythm: '8', gain: 0 }, s), each = {};
        for (const [name, chord] of chords) {
            const l = stingerLine(x, chord), sheet = new Sheet({ title: x.name, key: o.key, time: o.time, tempo: o.tempo, parts: [x.instrument] }).put(0, l);
            each[name] = { score: sheet.score().toJSON(), notes: l.notes.map((n) => ({ at: n.at.valueOf() * 4, length: n.length.valueOf() * 4, midi: n.notes.map(midi) })) };
        }
        return { name: x.name, instrument: x.instrument, on: x.on, gain: x.gain, each };
    });
    if (o.start && !names.includes(o.start)) throw new RangeError(`lib/score-for: it is to start with '${o.start}', which is no section`);
    // Text and back: what is kept is data and nothing else.
    return JSON.parse(JSON.stringify({ format: FORMAT, title: o.title, key: S.keyName(S.key(o.key)), time: o.time, tempo: o.tempo, barQuarters: bar, start: o.start || names[0], layers, sections, stingers }));
}

/** The way from one section to another, by exits: the names after the first, or null. */
export function wayTo(piece, from, to) {
    const back = new Map([[from, null]]), list = [from];
    for (const at of list) {
        if (at === to) { const out = []; for (let x = to; x !== from; x = back.get(x)) out.unshift(x); return out; }
        for (const e of piece.sections.find((s) => s.name === at).exits) if (!back.has(e.to)) { back.set(e.to, at); list.push(e.to); }
    }
    return null;
}

/** What is to be put right in a piece: [{rule, severity, section, bar, text, why, try}]. */
export function checkGame(piece) {
    const out = [], say = (rule, severity, section, bar, text, why, more) => out.push({ rule, severity, section, bar, text, why, try: more });
    for (const s of piece.sections) {
        if (s.name !== piece.start && !wayTo(piece, piece.start, s.name)) say('no-way-there', 'error', s.name, 1, `'${s.name}' is not reached from '${piece.start}'`, 'it is never heard', 'give a section an exit to it');
        if (piece.sections.length > 1 && !s.exits.length) say('no-way-out', 'warning', s.name, s.bars, `nothing leads out of '${s.name}'`, 'the game goes on and the music cannot', 'an exit every four bars');
        const first = Math.min(...s.exits.flatMap((e) => e.at).concat(s.bars)), seconds = first * piece.barQuarters * 60 / piece.tempo;
        if (s.exits.length && seconds > 16) say('slow-to-leave', 'hint', s.name, first, `'${s.name}' is not left before ${Math.round(seconds)} seconds`, 'what has happened in the game is over by then', 'let it be left where a phrase ends');
        for (const e of s.exits) for (const at of e.at) {
            // The chord under the seam and the one after it: by a fifth, a step or a third they follow; the same twice stands still.
            const q = at * piece.barQuarters, last = s.chords.filter((c) => c.at < q - 1e-6).pop(), next = piece.sections.find((x) => x.name === e.to).chords[0];
            if (!last || !next) continue;
            const pc = (c) => { const r = S.chord(c.name).root; return midi({ step: r.step, alter: r.alter, octave: 4 }) % 12; }, d = (pc(next) - pc(last) + 12) % 12;
            if (d === 6) say('hard-seam', 'warning', s.name, at, `after bar ${at}, ${last.name} goes to the ${next.name} of '${e.to}'`, 'a tritone between two chords sounds like a fault where nobody expects it', 'leave a bar sooner, or begin that section on another chord');
        }
        if (!s.parts.some((p) => piece.layers.find((l) => l.part === p).from <= 0)) say('empty-at-rest', 'warning', s.name, 1, `at no intensity nobody plays in '${s.name}'`, 'silence there is not chosen but falls out', 'let one layer begin at 0');
    }
    const steps = piece.layers.map((l) => l.from).sort((a, b) => a - b);
    for (let i = 1; i < steps.length; i++) if (steps[i] - steps[i - 1] > 0.45) say('gap', 'hint', piece.start, 1, `between intensity ${steps[i - 1]} and ${steps[i]} no layer comes in`, 'the player does more and hears the same', 'a layer half-way');
    return out;
}

/**
 * Says what happens when. Set `intensity`, call `go(section)` and `sting(name)`, and take
 * what is due with `until(seconds)`: events in the order of time, never one before what
 * was taken already. {kind: 'section', section, from (the one before)}, also when a section
 * goes round; {kind: 'layer', part, gain, over (seconds)}; {kind: 'sting', name, chord}.
 */
export class Director {
    constructor(piece, options) {
        if (piece.format !== FORMAT) throw new TypeError('lib/score-for: this is no piece of `layered`');
        const o = Object.assign({ intensity: 0, section: piece.start, seed: 1 }, options);
        Object.assign(this, { piece, intensity: o.intensity, wanted: null, random: dice(o.seed), waiting: [], gains: new Map(), history: [], beat: 60 / piece.tempo, next: 0, tick: 0, start: 0, rounds: 0, section: null });
        // Beats of six eighths are three eighths long.
        const [beats, unit] = piece.time.split('/').map(Number);
        this.step = unit === 8 && beats % 3 === 0 ? 1.5 : 1;
        this.steps = Math.round(piece.barQuarters / this.step);
        this.enter(o.section);
    }
    enter(name) { const s = this.piece.sections.find((x) => x.name === name); if (!s) throw new RangeError(`lib/score-for: there is no section '${name}'`); this.coming = s; }
    /** To a section, by the way there is, each left where it may be. */
    go(name) {
        const from = (this.section || this.coming).name;
        if (!this.piece.sections.some((s) => s.name === name)) throw new RangeError(`lib/score-for: there is no section '${name}'`);
        if (name !== from && !wayTo(this.piece, from, name)) throw new RangeError(`lib/score-for: nothing leads from '${from}' to '${name}'`);
        this.wanted = name === from ? null : name;
        return this;
    }
    sting(name) { const s = this.piece.stingers.find((x) => x.name === name); if (!s) throw new RangeError(`lib/score-for: there is no stinger '${name}'`); this.waiting.push(s); return this; }
    /** Bars played of the section that sounds, and its chord there. */
    get bar() { return Math.floor(Math.max(0, this.tick - this.start - 1) / this.steps); }
    chordAt(tick) { const q = (tick - this.start) * this.step; let c = this.section.chords[0]; for (const x of this.section.chords) { if (x.at > q + 1e-6) break; c = x; } return c.name; }

    until(seconds) {
        const out = [];
        for (; this.next <= seconds + 1e-9; this.tick++, this.next = this.tick * this.step * this.beat) {
            const time = this.next, inside = this.section ? this.tick - this.start : 0;
            if (inside % this.steps === 0) {
                if (this.section) this.leave(inside / this.steps);
                if (this.coming) {
                    const from = this.section;
                    this.rounds = from === this.coming ? this.rounds + 1 : 1;
                    this.section = this.coming;
                    this.coming = null;
                    this.start = this.tick;
                    if (this.wanted === this.section.name) this.wanted = null;
                    this.history.push({ time, section: this.section.name });
                    out.push({ time, kind: 'section', section: this.section.name, from: from && from.name });
                }
                // Layers change with the bars, so that nobody comes in in the middle of a word.
                const over = this.steps * this.step * this.beat;
                for (const l of this.piece.layers) {
                    const gain = layerAt(l, clamp(this.intensity)), was = this.gains.get(l.part);
                    if (was !== undefined && (gain === was || Math.abs(gain - was) < 0.04 && gain > 0 && gain < 1)) continue;
                    this.gains.set(l.part, gain);
                    out.push({ time, kind: 'layer', part: l.part, gain, over: was === undefined ? 0 : over });
                }
            }
            const now = this.waiting.filter((s) => s.on !== 'bar' || (this.tick - this.start) % this.steps === 0);
            this.waiting = this.waiting.filter((s) => !now.includes(s));
            for (const s of now) out.push({ time, kind: 'sting', name: s.name, chord: this.chordAt(this.tick) });
        }
        return out;
    }
    /** At a bar line, so many bars into a section: on to another if one is wanted and may come here, or round again at its end. */
    leave(bars) {
        const s = this.section, may = (to) => s.exits.some((e) => e.to === to && e.at.includes(bars));
        if (this.wanted) { const [to] = wayTo(this.piece, s.name, this.wanted); if (may(to)) { this.enter(to); return; } }
        if (bars < s.bars) return;
        const on = s.exits.filter((e) => e.next && e.at.includes(bars));
        if (!this.wanted && on.length && this.rounds >= s.rounds) this.enter(on[Math.floor(this.random() * on.length)].to); else this.coming = s;
    }
}
