// humming.js — a tune hummed by somebody who is doing something else, and the tune is what gives way.
//
//   import { hummed } from '/lib/sing/humming.js';
//   const h = hummed(person(4, 'man'), {
//       tune: { phrases: [[['G3', 2], ['A3', 1], ['B3', 3]], [['C4', 2], ['D4', 1], ['E4', 3]]], lost: { phrase: 1, note: 2, tries: [{ notes: [['D4', 2]], says: 'no' }] } },
//       seconds: 40, bpm: 100,
//       doing: [{ at: 4, for: 12, work: { every: 0.5, hard: 0.6 } }, { at: 20, for: 1.4, takes: 1 }, { at: 25, for: 2, strain: 0.8 }],
//   });
//   h.sound;        // mono, 48 kHz, pascals at 1 m: the hum and the breath through the nose
//   h.strokes;      // [{ at, hard }]: when the hands did it, for the sound or the picture of the work
//
// There is one body. It has so much air, less when it is bent, stretched or at work, and breathes where the tune lets it, or where it must. The beat goes to
// the work: a stroke, half a beat, two or three to one, whichever is nearest to how fast the tune would go by itself; and each stroke is heard in the voice. What
// has to be looked at holds the note it finds until it is seen to, or takes the tune away altogether; after a moment it is taken up where it was, after longer from the
// beginning of the phrase. While something is lifted the breath is held. And at the place that is not remembered (`lost`) it is the other way about:
// they stop to think, and the hands stop too.
//
// doing: [{ at, for, ... }] in seconds, and of these any:
//   work    { every, hard, jolt }   the hands go once in `every` s; `hard` 0 to 1 how much is pushed; `jolt` 0 to 1 how much each shakes the chest, as a rung does
//   takes   0 to 1   how much of their mind it has. Under 0.7 the note waits; from there on the tune is dropped
//   strain  0 to 1   a weight, or a thing that will not turn. Over 0.6 the breath is held
//   tight   0 to 1   bent over, or with the arms up: less air, a thinner and a little sharper voice
// sleepy(t), 0 to 1: slower, lower, flatter, more breath than voice, a few notes to a breath, and in the end some notes are only meant.
//
// tune.phrases are lists of [note, beats] ('C4' or a MIDI number; null is a rest). They go round for as long as there is time, unless `order` says which come. `lost`: before note
// `note` of phrase `phrase` it is gone. `tries` are what comes instead, one each time: { notes, think: s, says: 'no' | 'what', then: 'again' | 'start' | 'on' | 'leave' }.
// 'again' goes back to the beginning of that phrase, 'start' to that of the tune, 'on' to the next phrase, 'leave' gives it up. When all are used it is known; and one that was
// given up comes by itself at `remembers` s, that phrase from its beginning to its end, and then they are quiet.
import { dice, hum, murmurOf, nose } from '/lib/sing/folk.js';
import { hz, RATE, sing } from '/lib/sing/voice.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (u) => { const q = clamp(u); return q * q * (3 - 2 * q); }, bell = (rnd) => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73, DT = 0.005, LOUD = 0.0085;

/** What is hummed and when, without the sound of it: { notes, breaths, strokes, happened }. */
export function planHum(p, { tune, doing = [], seconds, from = 0.6, until = seconds, bpm = 92, remembers = Infinity, order = null, sleepy = () => 0, capacity = 8, seed = 1 }) {
    if (!(seconds > 0)) throw new RangeError('hummed: for how many seconds?'); if (!tune?.phrases?.length || !tune.phrases.every((q) => q.some(([n]) => n !== null))) throw new Error('hummed: a tune is phrases, and each has a note in it');
    if (order && order.some((i) => !tune.phrases[i])) throw new Error('hummed: order names a phrase that is not there');
    const rnd = dice(p.seed * 31 + seed), notes = [], breaths = [], strokes = [], happened = [], own = 60 / bpm, tries = [...(tune.lost?.tries ?? [])];
    const now = (t, what) => doing.reduce((m, d) => (d[what] !== undefined && t >= d.at && t < d.at + d.for ? Math.max(m, d[what]) : m), 0), workAt = (t) => doing.find((d) => d.work && t >= d.at && t < d.at + d.for), say = (what, more = {}) => happened.push({ at: t, what, ...more });
    let t = 0, clock = 1, thinking = false, lungs = 1, turn = 0, line = null, lastWork = null, rest = null;
    // The hands. While they think of the tune the hands are still, unless it is work that will not wait.
    const beatOf = () => { const s = clamp(sleepy(t)), free = own * (1 + 0.75 * s), d = workAt(t); if (!d) return [free, 0]; const { every } = d.work, k = [0.5, 1, 2, 3].reduce((a, b) => (Math.abs(Math.log(every * b / free)) < Math.abs(Math.log(every * a / free)) ? b : a)); return [free * (every * k / free) ** ease((t - d.at + 0.4) / 1.6), k]; };
    const tick = () => { const d = workAt(t); if (d !== lastWork) { clock = 1; lastWork = d; } if (d && !thinking) { const [beat, k] = beatOf(); clock += DT * k / beat; if (clock >= 1) { clock -= 1; strokes.push({ at: t + 0.012 * bell(rnd) * (1 - 0.6 * d.work.every), hard: clamp((d.work.hard ?? 0.5) * (1 + 0.18 * bell(rnd))), jolt: d.work.jolt ?? 0 }); } } t += DT; };
    const pass = (s) => { const end = t + s; while (t < end && t < seconds) tick(); }, gone = () => t >= until || t >= seconds;
    const air = () => capacity * (1 - 0.4 * now(t, 'tight')) * (1 - 0.35 * (workAt(t)?.work.hard ?? 0)) * (1 - 0.68 * clamp(sleepy(t)));
    const breathe = (much = 1) => { const s = clamp(sleepy(t)), long = (0.28 + 0.42 * (1 - lungs) * much) * (1 + 2.4 * s); if (s > 0.35) { const o = 0.5 + 1.1 * s; breaths.push({ at: t, for: o, inward: false, much: 0.35 + 0.65 * s }); pass(o + 0.7 * s * s); } breaths.push({ at: t, for: long, inward: true, much: 0.45 + 0.55 * (1 - lungs) }); pass(long + 0.03); lungs = 1; };
    const away = () => doing.find((d) => (d.takes ?? 0) >= 0.7 && t >= d.at && t < d.at + d.for), lifting = () => doing.find((d) => (d.strain ?? 0) > 0.6 && t >= d.at && t < d.at + d.for);
    /** Until nothing keeps them from it. Says how long that was. */
    const free = () => { const a = t; for (;;) { const d = away() ?? lifting(); if (!d) break; const held = !(d.takes >= 0.7); while (t < d.at + d.for && t < seconds) tick(); if (held && t < seconds) { const long = 0.35 + 0.35 * d.strain; breaths.push({ at: t, for: long, inward: false, much: 1.3 }); pass(long); lungs = 0.1; } else pass(0.25 + 0.3 * rnd()); if (gone()) break; } return t - a; };
    const go = (i, kind = 'phrase', list = tune.phrases[i]) => { line = { i, kind, list, n: 0, at: t }; }, following = () => { if (order) { if (turn >= order.length) return false; go(order[turn++]); } else go(turn++ % tune.phrases.length); return true; };

    pass(from); following();
    main: while (!gone()) {
        free(); if (gone()) break;
        const { lost } = tune;
        if (line.kind === 'phrase' && lost && line.i === lost.phrase && line.n === lost.note && tries.length && t < remembers) {
            // Gone. The hands stop; then something is tried.
            const q = tries.shift(); thinking = true; say('lost'); pass((q.think ?? 0.8) * (1 + 0.1 * bell(rnd))); if (lungs < 0.45) breathe(); go(line.i, 'try', q.notes); line.q = q; continue;
        }
        if (line.n >= line.list.length) {
            if (line.kind === 'try') {
                const { q } = line; if (q.says) { pass(0.32); const x = hum(p, { says: q.says, loud: 0.2, lead: 0, seed: seed + tries.length }); say(q.says, { long: x.end, line: x }); pass(x.end + 0.15); }
                thinking = false; clock = 1; if (q.then === 'leave') { say('left'); if (remembers > until) break main; pass(remembers - t); tries.length = 0; order = [tune.lost.phrase]; turn = 0; breathe(); say('remembered'); following(); continue; } say(q.then ?? 'again'); pass(0.35 + 0.3 * rnd()); breathe(0.6);
                if (q.then === 'on') { if (!following()) break; } else if (q.then === 'start') { turn = 0; following(); } else go(tune.lost.phrase);
            } else if (!following()) break;
            continue;
        }
        const [note, beats] = line.list[line.n];
        if (note === null) { const a = t, long = beats * beatOf()[0]; if (long > 0.3) breathe(0.7); if (t < a + long) pass(a + long - t); line.n++; continue; }
        // (Nobody breathes before the last note of a phrase if they can help it: it is only shorter.)
        const ends = line.n === line.list.length - 1 && line.n > 0, need = beats * beatOf()[0] / air(); if (lungs < (ends ? Math.min(0.14, need) : Math.min(0.95, need + 0.04)) || (line.n === 0 && line.kind === 'phrase' && lungs < 0.62)) { breathe(); if (free() > 0) continue; }
        // Taken up again, it waits for the hand.
        if (workAt(t) && !thinking && (!notes.length || t - notes[notes.length - 1].to > 0.06)) for (let k = 0; k < 400 && clock < 1 - DT * 2; k++) tick();
        const a = t; let left = rest ?? beats, cut = null; rest = null; const s0 = clamp(sleepy(t));
        while (left > 0 && !gone()) {
            const [beat] = beatOf(), takes = now(t, 'takes'), strain = now(t, 'strain'); left -= DT / beat * Math.max(0.04, 1 - 1.4 * takes) * (1 - 0.5 * strain); lungs -= DT / air(); tick();
            if (away() || lifting()) { pass(0.07 + 0.09 * rnd()); cut = 'broken'; break; } if (lungs <= 0) { cut = 'breathless'; break; }
        }
        // (So far gone, a short note is only thought.)
        const thought = s0 > 0.6 && beats <= 1 && rnd() < (s0 - 0.6) * 1.3; if (t - a > 0.04) notes.push({ from: a, to: t, hz: hz(note), beats, line: line.i, n: line.n, kind: line.kind, cut, off: 9 * bell(rnd), thought });
        if (cut === 'broken') {
            say('broken', { line: line.i, n: line.n }); const long = free();
            if (line.kind === 'try') { thinking = false; go(tune.lost.phrase); } else if (long > 1.6) { say('again'); go(line.i); } else say('goes on');
            continue;
        }
        // Out of air in a long note: what is left of it comes after the breath, unless they are too sleepy to care.
        if (cut === 'breathless' && left > 0.8 && s0 < 0.4 && !ends) { rest = left; continue; }
        line.n++;
    }
    thinking = false; while (t < seconds) tick();
    return { notes, breaths, strokes, happened };
}

/** planHum(), and what is heard of it: { sound, notes, breaths, strokes, happened }. `loud` 0 to 1 is how hard it is hummed, `level` what the whole is multiplied by. */
export function hummed(p, how) {
    const { doing = [], seconds, loud = 0.27, sleepy = () => 0, seed = 1, level = 1 } = how, plan = planHum(p, how), { notes, breaths, strokes, happened } = plan, n = Math.ceil(seconds * 1000) + 1, rnd = dice(p.seed * 41 + seed);
    const cents = new Float32Array(n), force = new Float32Array(n), gain = new Float32Array(n).fill(1), airy = new Float32Array(n), base = new Float32Array(n).fill(hz(60));
    const span = (a, b, f) => { for (let i = Math.max(0, Math.round(a * 1000)); i < Math.min(n, Math.round(b * 1000)); i++) f(i, i / 1000); }, now = (t, what) => doing.reduce((m, d) => (d[what] === undefined ? m : Math.max(m, d[what] * Math.min(ease((t - d.at + 0.12) / 0.3), 1 - ease((t - d.at - d.for) / 0.4)))), 0);
    span(0, seconds, (i, t) => { const s = clamp(sleepy(t)), tight = now(t, 'tight'), strain = now(t, 'strain'); cents[i] = -190 * s ** 1.6 + 35 * tight + 80 * strain; force[i] = loud * (1 - 0.45 * s) + 0.12 * strain + 0.05 * tight; gain[i] = 10 ** ((-7 * s - 3 * tight) / 20); airy[i] = 0.62 * s ** 1.4; });
    const sounds = [], sung = []; let first = 0;
    notes.forEach((q, k) => {
        const last = notes[k - 1], next = notes[k + 1], tied = last && q.from - last.to < 0.08, on = next && next.from - q.to < 0.08, long = q.to - q.from, s = clamp(sleepy(q.from)); if (!tied) first = q.from;
        const slide = 0.075 * (1 + 1.6 * s), own = q.hz * 2 ** (q.off / 1200), before = tied ? last.hz * 2 ** (last.off / 1200) : own * 2 ** (-(110 + 90 * s) / 1200);
        span(q.from - slide, on ? q.to + 0.01 : q.to + 0.3, (i, t) => { base[i] = before * (own / before) ** ease((t - q.from + slide) / (2 * slide)); });
        if (!on) span(q.to - 0.16, next ? next.from - 0.02 : seconds, (i, t) => { gain[i] *= 1 - ease((t - q.to + 0.16) / 0.22); });
        if (!tied) span(q.from - 0.02, q.from + 0.04 + 0.05 * s, (i, t) => { gain[i] *= ease((t - q.from + 0.02) / (0.06 + 0.05 * s)); });
        span(q.from, q.to, (i, t) => { const held = t - q.from; cents[i] += 14 * ease((held - 0.7) / 0.5) * Math.sin(2 * Math.PI * 5.1 * held) * (1 - s) - 45 * s * Math.min(1, (t - first) / 3) - (q.cut === 'breathless' ? 60 * ease((t - q.to + 0.5) / 0.5) : 0); });
        // Hm, hm, hmm: most notes are let go of before the next is begun, down to nothing or nearly, and only some are led over into it; the sleepier, the more.
        // (So did all of sixteen people humming what they knew. One breath through all of it is an organ pipe.)
        if (tied) {
            const same = Math.abs(1200 * Math.log2(q.hz / last.hz)) < 30, apart = rnd() < (same ? 0.95 : 0.72 - 0.5 * s), before = last.to - last.from, still = Math.min(0.22 * before, (0.03 + 0.09 * rnd()) * (apart ? 1 : 0.2)), down = Math.min(0.4 * before, 0.07 + 0.1 * rnd() + 0.05 * s), least = 10 ** (-(apart ? 24 + 14 * rnd() : 7 + 6 * rnd()) / 20);
            span(q.from - still - down, q.from + 0.04, (i, t) => { gain[i] *= t < q.from - 0.012 ? 1 - (1 - least) * ease((t - q.from + still + down) / down) : least + (1 - least) * ease((t - q.from + 0.012) / (0.03 + 0.02 * s)); });
        }
        const much = 10 ** ((1.8 * bell(rnd) + (q.n === 0 || q.beats < 1 ? -1 : 0.7)) / 20); span(q.from, q.to, (i, t) => { const u = (t - q.from) / long; gain[i] *= much * (0.86 + 0.14 * ease(u / 0.2)) * (1 - 0.5 * u * (on ? 1 : 1.2)) * (q.thought ? 0.07 : 1); force[i] *= much * (1.3 - 0.6 * u); });
        if (q.cut === 'broken') span(q.to - 0.05, q.to, (i, t) => { gain[i] *= 1 - ease((t - q.to + 0.05) / 0.045); });
        const to = on ? next.from : q.to + 0.1; sounds.push({ phone: 'M', from: q.from, to, note: sung.length }); sung.push({ from: q.from, to, end: to, first: !tied, last: !on });
    });
    // What the hands do is felt in the chest: a push presses the voice up and out, a rung shakes it down.
    for (const { at, hard, jolt } of strokes) span(at - 0.01, at + 0.4, (i, t) => { const e = Math.exp(-Math.max(0, t - at) / 0.075) * Math.min(1, (t - at + 0.01) / 0.02), sway = Math.exp(-Math.max(0, t - at) / 0.09) * Math.cos((t - at) * 36); cents[i] += 38 * hard * e * (1 - jolt) - 85 * jolt * sway; gain[i] *= 10 ** ((2.6 * hard * e * (1 - jolt) - 7 * jolt * sway) / 20); force[i] += 0.1 * hard * e; });
    for (const h of happened) if (h.line?.sounds) { const x = h.line; for (const s of x.sounds) sounds.push({ ...s, from: s.from + h.at, to: s.to + h.at, note: sung.length }); sung.push({ from: h.at, to: h.at + x.end, end: h.at + x.end, first: true, last: true }); span(h.at - 0.02, h.at + x.end + 0.1, (i, t) => { base[i] = x.pitch(t - h.at); force[i] = x.effort(t - h.at); }); }
    const at = (track, t) => { const x = clamp(t * 1000, 0, n - 1.001), i = Math.floor(x); return track[i] + (track[i + 1] - track[i]) * (x - i); }, out = new Float32Array(Math.ceil(seconds * RATE));
    if (sung.length) {
        const order = sung.map((q, i) => i).sort((a, b) => sung[a].from - sung[b].from), place = new Map(order.map((o, i) => [o, i])), song = { sounds: sounds.map((s) => ({ ...s, note: place.get(s.note) })).sort((a, b) => a.from - b.from), notes: order.map((i) => sung[i]), words: [], murmur: murmurOf(p), end: Math.max(...sung.map((q) => q.to)), pitch: (t) => at(base, t) * 2 ** (at(cents, t) / 1200), effort: (t) => at(force, t), whisper: (t) => at(airy, t) };
        const x = sing(song, { ...p.singer, gasp: 0 }); let sum = 0, many = 0; for (const q of notes) if (!q.thought) for (let i = Math.round(q.from * RATE); i < q.to * RATE && i < x.length; i += 7) { sum += x[i] ** 2; many++; } const g = many ? LOUD * level / Math.sqrt(sum / many) : 0;
        // All the while the air of it rushes at the nostrils, and lies between the partials as high as it did in those sixteen: without it this is a reed.
        const on = new Float32Array(n); for (const q of notes) span(q.from, q.to + 0.05, (i) => { on[i] = 1; }); let fast = 0, rush = 0, low = 0;
        for (let i = 0; i < x.length && i < out.length; i++) { const k = at(gain, i / RATE); fast += (rnd() * 2 - 1 - fast) * 0.3; rush += (fast - rush) * 0.25; low += (rush - low) * 0.02; out[i] = x[i] * g * k + (rush - low) * at(on, i / RATE) * (0.3 + 0.7 * k) * LOUD * level * 0.1; }
    }
    for (const b of breaths) { const x = nose({ seconds: b.for, inward: b.inward, size: p.singer.size, level: 0.0011 * (1 + 3.5 * clamp(sleepy(b.at))) * b.much * level, rnd }), a = Math.round(b.at * RATE); for (let i = 0; i < x.length && a + i < out.length; i++) out[a + i] += x[i]; }
    return { ...plan, sound: out };
}
