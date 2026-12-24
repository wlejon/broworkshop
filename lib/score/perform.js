// perform.js — a score as a pianist would play it: when each key goes down, how hard, for how long.
//
//   import { perform } from '/lib/score/perform.js';
//   const p = perform(score, { seed: 1 });
//   p.notes[0];              // { at, long, key, loud, staff, b, v, i }: seconds, a midi key, 0 to 1, and the note on the page
//   p.pedal;                 // [{ at, down }]
//   p.when(3, 960);          // the second at which bar 3's second quarter is played (the first time round)
//   perform(score, { plain: true });   // as written: strict time, one touch
//
// What it reads: slurs (a phrase gives a little at its ends and leans into its middle), loudness and
// hairpins, rit. and a tempo, held and short notes, pauses, trills, graces, rolled chords, the pedal
// (changed just after a new bass; carried on in that way past the last mark, as `simile` asks).
import { QUARTER, VOICES, STAFF, barTicks, keyAlter, midi } from './score.js';

const LEVEL = { ppp: 0.16, pp: 0.24, p: 0.34, mp: 0.44, mf: 0.54, f: 0.68, ff: 0.82, fff: 0.94 }, STRESS = ['sf', 'sfz', 'fz', 'rf', 'rfz'];
const GRID = 120, SLOWER = /rit|rall|allarg|calando|morendo|smorz/i, FASTER = /accel|string/i, BACK = /tempo|primo/i;

/** The bars in the order they are played, their repeats taken. */
export function order(score) {
    const out = []; let from = 0, again = false;
    for (let b = 0; b < score.bars.length; b++) {
        const q = score.bars[b]; if (q.repeat && !again) from = b; out.push(b);
        if (q.end === ':|') { if (again) { again = false; from = b + 1; } else { again = true; b = from - 1; } }
    }
    return out;
}

/**
 * The time of every tick: time(t) in s. Slower and faster where the words say so, held where `all` has a
 * pause, and giving at the ends of `phrases` ([from, to] in ticks); `plain` as a machine has it.
 */
export function clockOf(score, { total, phrases = [], all = [], plain = false, give = 1 }) {
    const n = Math.ceil(total / GRID) + 1, slow = new Float64Array(n).fill(1);
    if (!plain) {
        for (const [a, z] of phrases) { const l = z - a; if (l < 2 * QUARTER) continue; for (let i = Math.ceil(a / GRID); i * GRID < z && i < n; i++) { const t = (i * GRID - a) / l; slow[i] *= 1 + give * (0.07 * Math.max(0, 1 - t * 6) - 0.045 * Math.sin(Math.PI * t) + 0.15 * Math.max(0, (t - 0.82) / 0.18) ** 2); } }
        const words = all.filter((o) => o.e.words && (SLOWER.test(o.e.words) || FASTER.test(o.e.words) || BACK.test(o.e.words)));
        words.forEach((o, k) => {
            if (BACK.test(o.e.words) && !SLOWER.test(o.e.words)) return; const end = words[k + 1]?.from ?? total, most = FASTER.test(o.e.words) ? -0.2 : /poco/i.test(o.e.words) ? 0.4 : 0.6;
            for (let i = Math.ceil(o.from / GRID); i * GRID < end && i < n; i++) slow[i] *= 1 + most * ((i * GRID - o.from) / (end - o.from)) ** 1.3;
        });
    }
    // A pause holds its last sixteenth.
    const held = new Float64Array(n); for (const o of all) if (o.e.marks?.includes('fermata')) held[Math.min(n - 1, Math.floor((o.from + o.e.ticks - 1) / GRID))] = plain ? 0 : 1.1;
    const tick = 60 / score.tempo.bpm / score.tempo.beat, clock = new Float64Array(n + 1); clock[0] = 0.25; for (let i = 0; i < n; i++) clock[i + 1] = clock[i] + GRID * tick * slow[i] + held[i];
    return (t) => { const i = Math.max(0, Math.min(n - 1, Math.floor(t / GRID))); return clock[i] + (clock[i + 1] - clock[i]) * (t / GRID - i); };
}

/** How loud it is meant to be at a tick, 0 to 1: the marks of `all` (in order), and hairpins from one to the next. */
export function loudnessOf(all, total) {
    const n = Math.ceil(total / GRID) + 1, loud = new Float64Array(n).fill(LEVEL.mf); let level = LEVEL.mf, hair = null, from = 0;
    const fill = (to, target) => { for (let i = from; i <= to && i < n; i++) loud[i] = level + (target - level) * (to > from ? (i - from) / (to - from) : 1); };
    for (const o of all) {
        const at = Math.min(n - 1, Math.round(o.from / GRID)), mark = o.e.loud === 'fp' ? 'p' : o.e.loud, l = LEVEL[mark];
        if (l !== undefined) { fill(at, hair ? l : level); level = l; from = at; hair = null; }
        else if (o.e.hairEnd && hair) { const end = Math.min(n - 1, Math.round((o.from + o.e.ticks) / GRID)), next = Math.max(0.12, Math.min(0.95, level + (hair === '<' ? 0.13 : -0.13))); fill(end, next); level = next; from = end; hair = null; }
        if (o.e.hair) { fill(at, level); from = at; hair = o.e.hair; }
    }
    fill(n - 1, hair === '<' ? level + 0.13 : hair ? level - 0.13 : level);
    return (t) => loud[Math.min(n - 1, Math.round(t / GRID))];
}

export function perform(score, { seed = 1, plain = false } = {}) {
    if (score.parts) throw new Error('perform: a pianist has two hands; this score is for ' + score.parts.join(' ') + ' (lib/orchestra plays it)');
    let s = (seed * 48271) | 1; const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; };
    const bars = []; let total = 0; for (const b of order(score)) { bars.push({ b, from: total, bar: score.bars[b] }); total += barTicks(score.bars[b]); }
    const events = {}; for (const v of VOICES) events[v] = bars.flatMap(({ b, from, bar }) => (bar.voices[v] ?? []).map((e, i) => ({ v, b, i, e, from: from + e.t, bar })));
    const all = Object.values(events).flat().sort((a, b) => a.from - b.from), beatOf = (bar) => (bar.time[1] === 8 && bar.time[0] % 3 === 0 ? 1440 : QUARTER * 4 / bar.time[1]);

    // Phrases: what the upper hand's slurs hold together.
    const phrases = []; { const open = []; for (const o of events.rh) { for (let i = 0; i < (o.e.slur?.[1] ?? 0); i++) { const a = open.pop(); if (a !== undefined) phrases.push([a, o.from + o.e.ticks]); } for (let i = 0; i < (o.e.slur?.[0] ?? 0); i++) open.push(o.from); } }

    const time = clockOf(score, { total, phrases, all, plain }), loud = loudnessOf(all, total);
    const pedal = pedalling(score, bars, events, time, plain), notes = [];
    for (const v of VOICES) {
        const hand = events[v], alone = v === 'rh' || v === 'lh', wander = { at: 0 };
        // A tied note is one that goes on.
        const goesOn = (o, k, note) => { let end = o.from + o.e.ticks, tie = note.tie; for (let q = k + 1; tie && hand[q]; q++) { const m = hand[q].e.notes.find((x) => x.p === note.p); if (!m) break; end = hand[q].from + hand[q].e.ticks; tie = m.tie; } return end; };
        let slurred = 0;
        hand.forEach((o, k) => {
            const { e, bar } = o, marks = e.marks ?? []; slurred += (e.slur?.[0] ?? 0) - (e.slur?.[1] ?? 0); if (!e.notes.length) return;
            const beat = beatOf(bar), onBeat = Math.abs(e.t % beat) < 1, first = e.t === 0 && !bar.pickup, before = hand[k - 1], base = loud(o.from);
            wander.at += (rnd() * 0.012 - wander.at) * 0.3; let at = time(o.from) + (plain ? 0 : wander.at);
            const roll = marks.includes('arpeggio') ? 0.07 : 0, count = e.notes.length, graces = e.grace ?? [], quick = Math.min(0.1, 0.32 / Math.max(1, graces.length));
            e.notes.forEach((note, j) => {
                if (before?.e.notes.some((x) => x.tie && x.p === note.p)) return;
                const top = j === count - 1, sings = v === 'rh' && top; let l = base;
                if (!plain) {
                    // The tune over the rest; the bass a floor under it; the middle hardly there.
                    l *= sings ? 1.24 : v === 'rh' ? 0.68 : v === 'rh2' ? 0.46 : v === 'lh' && onBeat && j === 0 ? 0.74 : 0.52;
                    if (sings) { const near = hand.slice(Math.max(0, k - 3), k + 4).flatMap((q) => (q.e.notes.length ? [midi(q.e.notes.at(-1))] : [])), mean = near.reduce((a, b) => a + b, 0) / near.length; l *= 1 + Math.max(-0.12, Math.min(0.14, (midi(note) - mean) * 0.016)) + Math.min(0.08, (e.ticks / QUARTER - 1) * 0.06); }
                    const ph = phrases.find(([a, z]) => o.from >= a && o.from < z); if (ph) { const t = (o.from - ph[0]) / (ph[1] - ph[0]); l *= 0.93 + 0.13 * Math.sin(Math.PI * Math.min(1, t * 1.1)) - 0.12 * Math.max(0, t - 0.85) / 0.15; }
                    l *= (first ? 1.05 : onBeat ? 1.01 : 0.94) * (1 + rnd() * 0.035);
                }
                if (marks.includes('accent') || STRESS.includes(e.loud)) l *= 1.25; if (marks.includes('marcato')) l *= 1.35;
                const lead = plain ? 0 : sings && (hand.length && events.lh.length) ? 0.018 + 0.012 * base : 0, spread = plain ? 0 : Math.abs(rnd()) * 0.007;
                const start = at - lead + spread + roll * j, end = time(goesOn(o, k, note)), whole = end - time(o.from);
                const long = marks.includes('staccato') ? Math.min(0.16, whole * 0.45) : marks.includes('tenuto') ? whole * 0.98 : slurred > 0 || (e.slur?.[1] && !slurred && false) ? whole + (plain ? 0 : 0.03) : v[0] === 'l' && !plain ? whole * 0.97 : whole * 0.9;
                const push = (key, a, len, ll) => notes.push({ at: Math.max(0, a), long: Math.max(0.05, len), key, loud: Math.max(0.05, Math.min(1, ll)), staff: STAFF[v], v, b: o.b, i: o.i });
                if (top && (marks.includes('trill') || marks.includes('turn') || marks.includes('mordent'))) {
                    const p = note.p + 1, upper = midi({ p, alter: keyAlter(bar.key, ((p % 7) + 7) % 7) }), lp = note.p - 1, lower = midi({ p: lp, alter: keyAlter(bar.key, ((lp % 7) + 7) % 7) }), main = midi(note);
                    if (marks.includes('trill')) {
                        // It begins on its note, gathers, and gives way to the graces after it.
                        const after = hand[k + 1]?.e.grace?.length ?? 0, stop = whole - after * 0.1 - 0.02; let t = 0, i = 0; const steps = []; while (t < stop) { const d = i === 0 ? 0.17 : 0.105 - 0.025 * Math.min(1, t / (stop * 0.6)); steps.push([t, d]); t += d; i++; } if (steps.length % 2 === 0) steps.pop();
                        steps.forEach(([a, d], q) => push(q % 2 ? upper : main, start + a, q === steps.length - 1 ? stop - a : d * 1.15, l * (q === 0 ? 1 : 0.74 + 0.1 * Math.sin(Math.PI * q / steps.length))));
                    } else { const run = marks.includes('turn') ? [upper, main, lower, main] : [main, lower, main], d = Math.min(0.085, whole / (run.length + 1)); run.forEach((m, q) => push(m, start + q * d, q === run.length - 1 ? long - q * d : d * 1.1, l * (q ? 0.85 : 1))); }
                } else push(midi(note), start, long - roll * j, l);
            });
            graces.forEach((g, q) => notes.push({ at: Math.max(0, at - (graces.length - q) * quick), long: quick * 1.15, key: midi(g), loud: Math.max(0.05, base * 0.7), staff: STAFF[v], v, b: o.b, i: o.i }));
        });
    }
    notes.sort((a, b) => a.at - b.at);
    return { notes, pedal, seconds: time(total), when: (b, t = 0) => { const q = bars.find((x) => x.b === b); return time((q?.from ?? 0) + t); }, bars: bars.map(({ b, from, bar }) => ({ b, at: time(from), end: time(from + barTicks(bar)) })) };
}

// The pedal goes up as a new bass is struck and down again just after it, so that nothing is left dry between.
function pedalling(score, bars, events, time, plain) {
    const marked = events.lh.concat(events.rh, events.lh2, events.rh2).filter((o) => o.e.pedal).sort((a, b) => a.from - b.from), out = []; if (!marked.length) return out;
    const changes = marked.map((o) => ({ t: o.from + (o.e.pedal === 'up' ? 0 : 0), down: o.e.pedal === 'down' })), last = marked.at(-1);
    if (!plain) {
        const after = bars.filter((q) => q.from > last.from); let was = null;
        for (const q of after) {
            const beat = q.bar.time[1] === 8 && q.bar.time[0] % 3 === 0 ? 1440 : 1920; was = null;
            for (const e of q.bar.voices.lh ?? []) { if (!e.notes.length || Math.abs(e.t % beat) > 1) continue; const low = midi(e.notes[0]); if (was === null || low <= was + 5 && low % 12 !== was % 12) { changes.push({ t: q.from + e.t, down: true }); was = Math.min(low, was ?? 999); } }
        }
    }
    let down = false;
    changes.forEach((c, k) => {
        const at = time(c.t), next = changes[k + 1];
        if (!c.down) { if (next?.down && next.t - c.t <= QUARTER && !plain) return; out.push({ at, down: false }); down = false; return; }
        if (down) out.push({ at: at + 0.015, down: false }); out.push({ at: at + (down || k ? 0.13 : 0.03), down: true }); down = true;
    });
    if (down) out.push({ at: time(bars.at(-1).from + barTicks(bars.at(-1).bar)) + 0.15, down: false });
    return out;
}
