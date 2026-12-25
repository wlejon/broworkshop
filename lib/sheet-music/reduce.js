// reduce.js — a score for many on one piano: the tune and the bass as they are, and between them
// as much of the harmony as two hands reach.

import { ZERO, lineOf } from '/lib/compose/core.js';
import { perform } from '/lib/perform/index.js';
import { clefsFor } from './parts.js';
import { playable } from './playable.js';
import { beatsOf, strokesOf, writeLanes } from './strokes.js';

const S = bro.score, pc = (m) => ((m % 12) + 12) % 12, bare = (p) => ({ step: p.step, alter: p.alter, octave: p.octave });
const later = (a, b) => (a.cmp(b) > 0 ? a : b), sooner = (a, b) => (a.cmp(b) < 0 ? a : b);

/**
 * A piano reduction: {score, tune (for each bar the part it is from), left out, changes, findings}.
 * `easy` has the harmony on the beats of half a bar and no more than two notes to a hand;
 * `span` is the widest a hand goes, in semitones.
 */
export function pianoReduction(score, options) {
    const o = Object.assign({ easy: false, span: 14 }, options), pitched = score.parts.map((_, i) => i).filter((i) => !score.parts[i].percussion);
    if (!pitched.length) throw new RangeError('lib/sheet-music: nothing in this score has a pitch');
    const all = pitched.flatMap((part) => strokesOf(score, part).map((x) => Object.assign(x, { part }))).sort((a, b) => a.time.cmp(b.time)), lead = perform(score, { repeats: false }).melody, most = o.easy ? 1 : 2, right = [], left = [];
    const byBar = score.bars.map((_, b) => all.filter((x) => { const s = score.bars[b].start, e = s.add(score.bars[b].length); return x.time.cmp(e) < 0 && x.time.add(x.length).cmp(s) > 0; }));
    score.bars.forEach((bar, b) => {
        const start = bar.start, end = start.add(bar.length), here = byBar[b], beats = beatsOf(bar).filter((_, i, l) => !o.easy || i % Math.max(1, Math.round(l.length / 2)) === 0).map((t) => start.add(t));
        const sounding = (t) => here.flatMap((x) => (x.time.cmp(t) <= 0 ? x.notes.filter((n) => n.end.cmp(t) > 0) : [])).sort((a, c) => a.midi - c.midi);
        const top = (x) => x.notes.reduce((a, n) => (n.midi > a.midi ? n : a)), foot = (x) => x.notes.reduce((a, n) => (n.midi < a.midi ? n : a));

        // ---- the tune: whoever leads; where it is a low one it is the left hand's
        const led = here.filter((x) => x.part === lead[b] && x.voice === 0 && x.time.cmp(start) >= 0), height = led.reduce((a, x) => a + top(x).midi, 0) / (led.length || 1), deep = led.length > 0 && height < 56;
        const sung = led.map((x) => ({ at: x.time, length: top(x).length, notes: [bare(top(x).pitch)], midi: top(x).midi, tune: true, from: x.event }));

        // ---- the bass: what is lowest as it is struck
        const low = [];
        for (const x of here) {
            if (x.time.cmp(start) < 0) continue;
            const n = foot(x), under = sounding(x.time)[0];
            if (n.midi !== under.midi || n.midi >= 64 || low.length && low[low.length - 1].at.eq(x.time) || !deep && led.includes(x)) continue;
            low.push({ at: x.time, length: n.length, notes: [bare(n.pitch)], midi: n.midi, from: x.event });
        }
        const rh = deep ? [] : sung, lh = deep ? sung : low;

        // ---- the harmony between them, struck with them on the beats and where they are silent
        const add = (list, t, hand) => {
            const struck = list.find((n) => n.at.eq(t)), held = list.find((n) => n.at.cmp(t) < 0 && n.at.add(n.length).cmp(t) > 0);
            // A hand that is holding its line does not strike again.
            if (!struck && held) return;
            const other = (hand ? rh : lh).filter((n) => n.at.cmp(t) <= 0 && n.at.add(n.length).cmp(t) > 0).flatMap((n) => n.notes.map((p) => S.midiOf(p))), have = new Set((struck ? struck.notes.map((p) => S.midiOf(p)) : []).concat(other).map(pc));
            const chord = sounding(t), take = [], anchor = struck ? struck.midi : hand ? (chord[0] ? chord[0].midi : 48) : Math.max(60, Math.min(76, chord.length ? chord[chord.length - 1].midi : 67)), limit = Math.min(12, o.span);
            for (const n of hand ? chord : chord.slice().reverse()) {
                if (take.length >= (struck ? most : most + 1)) break;
                if (have.has(pc(n.midi))) continue;
                // In whatever octave lies under the hand: below the tune, above the bass.
                const p = bare(n.pitch);
                let m = n.midi;
                if (hand) { while (m <= anchor + (struck ? 2 : -1)) { p.octave++; m += 12; } while (m > anchor + limit) { p.octave--; m -= 12; } if (struck && m <= anchor + (anchor < 48 ? 6 : 2)) continue; if (other.length && m >= Math.min(...other)) continue; }
                else { while (m >= anchor + (struck ? 0 : 1)) { p.octave--; m -= 12; } while (m < anchor - limit) { p.octave++; m += 12; } if (struck && m >= anchor) continue; if (m < 53 || other.length && m <= Math.max(...other)) continue; }
                have.add(pc(m));
                take.push(p);
            }
            if (!take.length) return;
            if (struck) struck.notes = struck.notes.concat(take).sort((a, c) => S.midiOf(a) - S.midiOf(c));
            else {
                const next = list.map((n) => n.at).concat(beats).filter((x) => x.cmp(t) > 0).reduce(sooner, end);
                list.push({ at: t, length: next.sub(t), notes: take.sort((a, c) => S.midiOf(a) - S.midiOf(c)), midi: S.midiOf(take[0]), fill: true });
                list.sort((a, c) => a.at.cmp(c.at));
            }
        };
        for (const t of beats) {
            const strikes = here.some((x) => x.time.eq(t));
            if (!strikes) continue;
            add(rh, t, 0);
            add(lh, t, 1);
        }
        right.push(...rh);
        left.push(...lh);
    });

    // ---- one line for each hand: a note ends where the next begins, and none is struck twice at once
    const lane = (list) => list.sort((a, b) => a.at.cmp(b.at)).filter((n, i, l) => !i || !n.at.eq(l[i - 1].at)).map((n) => {
        const e = n.from || {};
        return Object.assign({ at: n.at, length: n.length, notes: n.notes }, n.tune ? { articulations: e.articulations, ornaments: (e.ornaments || []).filter((x) => /trill|mordent|prall|turn/.test(x)), fermata: e.fermata } : { fermata: e.fermata });
    });
    const s = score.clone(), piano = new S.Part({ name: 'Piano' });
    piano.bars = s.bars.map((_, b) => {
        // Loudness is the tune's, words are everybody's.
        const from = s.parts[lead[b] >= 0 ? lead[b] : pitched[0]], marks = from.bars[b].marks.filter((m) => ['dynamic', 'wedge'].includes(m.kind)).map((m) => Object.assign({}, m, { staff: 0 }));
        for (const p of s.parts) for (const m of p.bars[b].marks) if (m.kind === 'words' && !/^\s*=|pizz|arco|div|unis|mute|sord|solo|tutti/i.test(m.text) && !marks.some((x) => x.text === m.text)) marks.push(Object.assign({}, m, { staff: 0 }));
        return { voices: [], clefs: [], marks, chords: (s.parts.find((p) => p.bars[b].chords.length) || from).bars[b].chords };
    });
    // The same loudness is not said again when somebody else takes the tune over.
    let loud = '';
    for (const b of piano.bars) b.marks = b.marks.filter((m) => { if (m.kind === 'wedge') { loud = ''; return true; } if (m.kind !== 'dynamic') return true; if (m.value === loud) return false; loud = m.value; return true; });
    s.parts = [piano];
    writeLanes(s, piano, { 0: lane(right), 4: lane(left) });
    const made = playable(s, 0, { span: o.span });
    clefsFor(made.score.parts[0]);
    return { score: made.score, tune: lead, left: score.parts.filter((p) => p.percussion).map((p) => p.name), changes: made.changes, findings: made.findings };
}
