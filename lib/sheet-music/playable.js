// playable.js — a part made so that a person can play it, and what is still hard about it.
//
//   const { score, changes, findings } = playable(piece, 'Clarinet');
//
// `changes` says what was altered and `findings` what was not and may trouble a player, both as
// [{rule, severity, bar (from 0), voices, text, why, try}].

import { fretting } from '/lib/compose/guitar.js';
import { perform } from '/lib/perform/index.js';
import { partNumber, strokesOf, tidyTies } from './strokes.js';

const S = bro.score, ALONE = ['woodwind', 'brass', 'voice'], BOWED = ['violin', 'viola', 'cello', 'double bass'];
const kindOf = (part) => S.instrumentInfo(part.instrument) || { name: part.instrument, family: 'keyboard', range: [0, 127], easy: [0, 127] };

/**
 * A part in a copy of the score, mended: phrases outside the instrument moved by octaves, one
 * note for who plays one, stops that a hand on strings can take, no hand of a keyboard wider
 * than `span` semitones (14, a ninth; 12 for small hands), places to breathe, and bows where
 * they do not simply go to and fro. `marks: false` leaves breaths and bows out.
 */
export function playable(score, part, options) {
    const o = Object.assign({ span: 14, marks: true }, options), s = score.clone(), pi = partNumber(s, part), p = s.parts[pi], info = kindOf(p), changes = [], findings = [];
    const say = (list, rule, severity, bar, text, why, more) => list.push({ rule, severity, bar, at: S.fraction(0), voices: [p.name], text: `bar ${s.bars[bar].number}: ${text}`, why, try: more || '' });
    if (p.percussion) return { score: s, part: pi, changes, findings };
    const single = ALONE.includes(info.family) && info.name !== 'choir', keys = info.family === 'keyboard' || info.name === 'harp';

    // ---- one note at a time
    if (single) {
        for (const x of [...s.events(pi)]) {
            if (x.voice) { if (!x.event.notes.length || p.bars[x.bar].voices.length < 2) continue; say(changes, 'one-voice', 'warning', x.bar, `the second line of ${p.name} is left out`, 'one player has one line', 'give it to another player'); p.bars[x.bar].voices.length = 1; continue; }
            if (x.event.notes.length > 1) { const top = x.event.notes.reduce((a, b) => (S.midiOf(b) > S.midiOf(a) ? b : a)); say(changes, 'one-note', 'hint', x.bar, `of ${x.event.notes.length} notes the highest is kept`, 'one player sounds one note'); x.event.notes = [top]; }
        }
    }

    // ---- what the instrument has, a phrase at a time
    const [low, high] = info.range, events = [...s.events(pi)].filter((x) => x.event.notes.length).sort((a, b) => a.time.cmp(b.time)), groups = [];
    let until = -1;
    for (const x of events) {
        const from = x.time.valueOf(), last = groups[groups.length - 1];
        if (!last || from > until + 1e-9) groups.push([x]); else last.push(x);
        until = Math.max(until, from + (x.event.grace ? 0 : x.event.length.valueOf()));
    }
    for (const g of groups) {
        const all = g.flatMap((x) => x.event.notes), m = all.map((n) => S.midiOf(n));
        if (m.every((x) => x >= low && x <= high)) continue;
        const fits = [12, -12, 24, -24, 36, -36].filter((d) => m.every((x) => x + d >= low && x + d <= high));
        if (fits.length) {
            // Where it lies best; an octave further has to spare two notes at the edge.
            const by = fits.reduce((a, d) => { const bad = (v) => m.filter((x) => x + v < info.easy[0] || x + v > info.easy[1]).length + Math.abs(v) / 6; return bad(d) < bad(a) ? d : a; });
            for (const n of all) n.octave += by / 12;
            say(changes, 'octave', 'warning', g[0].bar, `the phrase from here is ${Math.abs(by / 12) > 1 ? `${Math.abs(by / 12)} octaves` : 'an octave'} ${by > 0 ? 'higher' : 'lower'}`, `it lay outside a ${info.name}`);
        } else {
            for (const n of all) { while (S.midiOf(n) < low) n.octave++; while (S.midiOf(n) > high) n.octave--; }
            say(changes, 'folded', 'warning', g[0].bar, 'notes of the phrase from here are moved by an octave each', `it is wider than a ${info.name}`, 'write the line again for this instrument');
        }
    }

    // ---- stops
    if (BOWED.includes(info.name)) for (let turn = 0; turn < 3; turn++) {
        const wrong = new Set(s.checkRange().filter((f) => f.part === pi && f.severity === 'error').map((f) => `${f.bar}/${f.at}`));
        if (!wrong.size) break;
        for (const x of s.events(pi)) if (x.event.notes.length > 1 && wrong.has(`${x.bar}/${x.at}`)) {
            const list = x.event.notes.slice().sort((a, b) => S.midiOf(a) - S.midiOf(b)), gone = list[list.length > 2 ? 1 : 0];
            x.event.notes = x.event.notes.filter((n) => n !== gone);
            say(changes, 'stop', 'hint', x.bar, `${S.pitchName(gone)} is left out of a chord`, 'it does not lie under the hand with the others');
        }
    }

    // ---- hands
    if (keys) for (const x of s.events(pi)) {
        const e = x.event, sorted = () => e.notes.sort((a, b) => S.midiOf(a) - S.midiOf(b)), left = x.voice >= 4, wide = () => { const l = sorted(); return l.length > 1 ? S.midiOf(l[l.length - 1]) - S.midiOf(l[0]) : 0; }, was = e.notes.length;
        if (e.arpeggio || !was) continue;
        let moved = 0;
        while (wide() > o.span && moved < 8) {
            const l = sorted(), n = left ? l[l.length - 1] : l[0];
            // Towards the others: what is moved keeps its name.
            n.octave += left ? -1 : 1;
            const m = S.midiOf(n);
            if (e.notes.some((q) => q !== n && S.midiOf(q) === m)) e.notes = e.notes.filter((q) => q !== n);
            moved++;
        }
        while (e.notes.length > 5) { const l = sorted(), twice = l.find((n, i) => i && i < l.length - 1 && l.some((q) => q !== n && (S.midiOf(q) - S.midiOf(n)) % 12 === 0)) || l[1]; e.notes = e.notes.filter((n) => n !== twice); }
        if (moved || e.notes.length < was) say(changes, 'span', 'hint', x.bar, `the ${left ? 'left' : 'right'} hand's chord is closed up`, `it was wider than ${o.span} semitones, or more than five notes`, 'roll it if it has to be wide');
    }
    tidyTies(s);

    if (o.marks && !keys) signs(s, pi, info);
    for (const f of s.checkRange()) if (f.part === pi) findings.push(Object.assign({ try: 'move it by an octave where it must be soft or quick' }, f));
    if (keys) hard(s, pi, o, (...a) => say(findings, ...a)); else quick(s, pi, info, (...a) => say(findings, ...a));
    if (/guitar|banjo/.test(info.name)) findings.push(...fretting(s, pi).findings);
    return { score: s, part: pi, changes, findings };
}

/** Breaths and bows as lib/perform takes them, written where a player would pencil them in. */
function signs(s, pi, info) {
    const alone = s.clone(), own = [...s.events(pi)].map((x) => x.event);
    if (!own.some((e) => e.notes.length)) return;
    alone.parts = [alone.parts[pi]];
    // Events of the copy, to those of the score.
    const back = new Map([...alone.events(0)].map((x, i) => [x.event, own[i]])), seen = new Set(), add = (e, sign) => { const l = e.ornaments || (e.ornaments = []); if (!l.includes(sign)) l.push(sign); };
    let before = null;
    for (const n of perform(alone, { repeats: false }).notes.slice().sort((a, b) => a.written - b.written)) {
        if (n.grace || seen.has(n.event) || n.voice) continue;
        seen.add(n.event);
        const e = back.get(n.event);
        if (n.breath > 0) add(e, 'breath');
        if (BOWED.includes(info.name) && n.bow) {
            const taken = before && !before.legato && before.bow === n.bow, turned = before && before.legato && before.bow !== n.bow;
            if (!before || taken || turned) add(e, n.bow === 'down' ? 'downbow' : 'upbow');
            before = n;
        }
    }
}

/** Jumps, stretches and speed for hands on keys. */
function hard(s, pi, o, say) {
    const time = s.perform({ human: 0, phrasing: 0, repeats: false }).timeAt, all = strokesOf(s, pi);
    for (const staff of new Set(all.map((x) => x.staff))) {
        const list = all.filter((x) => x.staff === staff), hand = staff ? 'left' : 'right', said = new Set(), once = (rule, bar) => { const id = `${rule}/${bar}`; if (said.has(id)) return false; said.add(id); return true; };
        list.forEach((x, i) => {
            const held = list.slice(Math.max(0, i - 12), i + 1).filter((y) => y === x || y.to > x.from + 1e-6).flatMap((y) => y.notes.filter((n) => n.end.cmp(x.time) > 0).map((n) => n.midi)), wide = Math.max(...held) - Math.min(...held);
            if (wide > Math.max(16, o.span) && !x.event.arpeggio && once('stretch', x.bar)) say('stretch', 'warning', x.bar, `the ${hand} hand holds ${wide} semitones`, 'no hand is so wide', 'let go of one with the pedal down, or give it to the other hand');
            const before = list[i - 1];
            if (!before || before.from === x.from) return;
            const centre = (y) => (y.notes[0].midi + y.notes[y.notes.length - 1].midi) / 2, far = Math.abs(centre(x) - centre(before)), dt = time(x.from) - time(before.from);
            if (far > 12 && far / dt > 70 && once('jump', x.bar)) say('jump', 'warning', x.bar, `the ${hand} hand goes ${Math.round(far)} semitones in ${dt.toFixed(2)} s`, 'the eye cannot follow it, and it will miss', 'a nearer octave, or more time before it');
            const eight = list[i - 8];
            if (eight && 8 / (time(x.from) - time(eight.from)) > 12 && once('fast', x.bar)) say('fast', 'hint', x.bar, `the ${hand} hand has more than twelve strokes a second`, 'few play so fast', 'a slower tempo, or fewer notes');
        });
    }
}
function quick(s, pi, info, say) {
    const time = s.perform({ human: 0, phrasing: 0, repeats: false }).timeAt, list = strokesOf(s, pi).filter((x) => x.voice === 0);
    let last = -9;
    list.forEach((x, i) => {
        const eight = list[i - 8];
        if (eight && x.bar > last + 1 && 8 / (time(x.from) - time(eight.from)) > (info.family === 'brass' ? 9 : 12)) { last = x.bar; say('fast', 'hint', x.bar, `more than ${info.family === 'brass' ? 'nine' : 'twelve'} notes a second`, 'it is at the edge of what a good player does', 'a slower tempo, or slurs'); }
    });
}
