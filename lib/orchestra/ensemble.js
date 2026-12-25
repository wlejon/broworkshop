// ensemble.js — a score as people play it together: who leads, where they breathe, what each does because of the others.
//
//   import { rehearse } from '/lib/orchestra/ensemble.js';
//   const r = rehearse(score, seats, { seed: 1 });
//   r.players[0];      // { part, instrument, seat, notes: [...] }, notes as player.js or struck.js takes them
//   r.phrases;         // [{ part, from, to, peak, leads, answers }], in ticks: what they agreed on
//   r.breaths;         // [{ part, seat, at, how }]: 'rest', 'mark', 'stolen' (nobody wrote one, and he had to), 'staggered'
//
// Words over a part tell who leads: `solo`, `cantabile`, `espr.` until `accomp.` or a bar's rest; two may
// at once. `pizz.` and `arco`, `trem.` and `ord.` do what they do; `a2` or `a4` has so many winds on one line, `1.` one again.
//
//   Time      One pulse, bent by the phrase that leads. Nobody is on it: each has a lead or lag of his own that
//             wanders, and at every note mends a part of how far he was from those he listens to, the leader most.
//   Phrases   Between breaths. Each grows to its highest or longest note and goes; a note that rubs against the
//             harmony is leant on, and what it resolves to is let go. A phrase that takes up another's rhythm
//             just after it is an answer, and is shaped as that one was.
//   Under it  Those who accompany swell and ebb with the leader, and stay out of the way: brass speak a long
//             note, ease, and let it go before the next. Held flat to its end it is an organ's, whatever its tone.
//   Tuning    Held chords are drawn from the piano's thirds and sixths toward pure ones; a tune much less.
//   Breath    Air runs out, sooner when loud. It is taken at a rest or a comma; if none comes, after the
//             longest note there was; two who hold the same chord take turns. Bows turn too, not all at once,
//             under a long slur as well; at a comma they are lifted, and a soft last note is one bow, run out into nothing.
import { QUARTER, barTicks, keyAlter, midi } from '../score/score.js';
import { clockOf, loudnessOf, order } from '../score/perform.js';
import { INSTRUMENTS } from './player.js';

const LEADS = /\b(solo|cantabile|espr|lead)/i, YIELDS = /\b(accomp|tutti|sotto)/i, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dice = (seed) => { let s = (seed * 69621 + 11) | 1; for (let i = 0; i < 4; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; } return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; }; };
const ACCENTS = ['accent', 'marcato'], STRESS = ['sf', 'sfz', 'fz', 'rf', 'rfz', 'fp'];

/** A part through the piece: its notes, ties made one, each with what it is played as. */
function read(score, bars, part) {
    const all = [], notes = []; for (const { b, from, bar } of bars) (bar.voices[part] ?? []).forEach((e, i) => all.push({ e, b, i, bar, from: from + e.t }));
    let slur = 0, how = 'arco', trem = false, both = 1, leads = false, quiet = 0;
    all.forEach((o, k) => {
        const { e } = o, w = e.words ?? '';
        if (/pizz/i.test(w)) how = 'pizz'; if (/arco/i.test(w)) how = 'arco'; if (/trem/i.test(w)) trem = true; if (/\bord\b/i.test(w)) trem = false; both = /\b1\./.test(w) ? 1 : Number(/\ba ?([2-8])\b/.exec(w)?.[1] ?? both);
        if (LEADS.test(w)) leads = true; if (YIELDS.test(w)) leads = false; quiet = e.notes.length ? 0 : quiet + e.ticks; if (quiet >= barTicks(o.bar)) leads = false;
        const joined = slur > 0; slur += (e.slur?.[0] ?? 0) - (e.slur?.[1] ?? 0); if (!e.notes.length) return;
        const before = notes.at(-1), touching = before && Math.abs(before.to - o.from) < 1, held = touching && before.ties && e.notes.every((n) => before.keys.includes(midi(n)));
        if (held) { before.to = o.from + e.ticks; before.ties = e.notes.some((n) => n.tie); before.breath ||= !!e.marks?.includes('breath'); before.slurOut = slur > 0; before.last = o; return; }
        notes.push({ part, o, last: o, from: o.from, to: o.from + e.ticks, keys: e.notes.map(midi), ties: e.notes.some((n) => n.tie), marks: e.marks ?? [], slur: joined && !!touching, slurOut: slur > 0, breath: !!e.marks?.includes('breath'), how, trem, both, leads, stress: STRESS.includes(e.loud), grace: (e.grace ?? []).map(midi) });
    });
    return { part, all, notes };
}

/** Notes between one breath and the next. A long rest parts them, a short one inside a figure does not. */
function phrase(notes) {
    const out = []; let one = null;
    for (const n of notes) { const was = one?.notes.at(-1); if (!one || was.breath || n.from - was.to >= QUARTER * 0.75 || n.leads !== was.leads) out.push(one = { part: n.part, notes: [], leads: n.leads }); one.notes.push(n); }
    for (const p of out) {
        p.from = p.notes[0].from; p.to = p.notes.at(-1).to; const l = Math.max(1, p.to - p.from), tops = p.notes.map((n) => Math.max(...n.keys)), mean = tops.reduce((a, b) => a + b, 0) / tops.length; let best = -1e9;
        // Its high point: high, long, on the beat, and rather late than early.
        p.notes.forEach((n, i) => { const u = (n.from - p.from) / l, v = (tops[i] - mean) * 0.22 + Math.min(2, (n.to - n.from) / QUARTER) * 0.5 + (n.from % QUARTER < 1 ? 0.3 : 0) - 3 * (u - 0.6) ** 2; if (v > best) { best = v; p.peak = (n.from + Math.min(n.to - n.from, QUARTER) * 0.3); } });
        p.beat = p.notes.map((n) => Math.round((n.to - n.from) / 120)).slice(0, 5).join();
    }
    return out;
}

// What is sounding at a tick, by its letter: how long and low it is says how much it is the harmony.
function harmony(notes, t) { const pc = new Float64Array(12); let bass = 200; for (const n of notes) if (n.from <= t + 1 && n.to > t + 60) for (const k of n.keys) { pc[k % 12] += Math.min(4, (n.to - n.from) / QUARTER) * (k < 60 ? 1.5 : 1); if (k < bass) bass = k; } return { pc, bass }; }
const CHORDS = [[0, 4, 7], [0, 3, 7], [0, 4, 7, 10], [0, 3, 7, 10], [0, 4, 7, 11], [0, 3, 6, 9], [0, 3, 6, 10], [0, 5, 7]], PURE = { 0: 0, 3: 15.6, 4: -13.7, 5: -2, 7: 2, 10: -4, 11: -11.7, 6: -10, 9: -8 };
function chordAt(notes, t) {
    const { pc, bass } = harmony(notes, t); let all = 0, best = null; for (const v of pc) all += v; if (!all) return null;
    for (let r = 0; r < 12; r++) for (const c of CHORDS) { let s = 0; for (const i of c) s += pc[(r + i) % 12]; const v = s / all - 0.04 * c.length + (bass % 12 === r ? 0.12 : 0) + (pc[r] > 0 ? 0.03 : -0.2) - c.filter((i) => !pc[(r + i) % 12]).length * 0.05; if (!best || v > best.v) best = { v, root: r, tones: c }; }
    return best;
}

/**
 * A clock bent to be somewhere at a time: `marks` [[tick, seconds], ...]. Between two of them it goes as the
 * players would, only quicker or slower, and changes its pace without a step; past the last it goes on as it went.
 */
export function bendTo(time, marks) {
    const p = marks.map(([tick, s]) => [time(tick), s]).sort((a, b) => a[0] - b[0]), n = p.length; if (!n) return time;
    for (let i = 1; i < n; i++) if (!(p[i][1] > p[i - 1][1])) throw new Error(`music cannot be at ${p[i][1]} s after it was at ${p[i - 1][1]} s: marks go forward`);
    if (n === 1) return (t) => time(t) + p[0][1] - p[0][0];
    const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), m = p.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])));
    return (tick) => {
        const x = time(tick); if (x <= p[0][0]) return p[0][1] + (x - p[0][0]) * m[0]; if (x >= p[n - 1][0]) return p[n - 1][1] + (x - p[n - 1][0]) * m[n - 1];
        let i = 0; while (x > p[i + 1][0]) i++; const h = p[i + 1][0] - p[i][0], u = (x - p[i][0]) / h, v = 1 - u;
        return p[i][1] * (1 + 2 * u) * v * v + m[i] * h * u * v * v + p[i + 1][1] * u * u * (3 - 2 * u) - m[i + 1] * h * u * u * v;
    };
}

/**
 * `seats` by part: [{ instrument, x, z, ... }, ...], one for each who plays; the first is the principal. `to` has
 * them somewhere at a time, as music to a picture must be: [[bar, seconds], ...], bars from 1 as they are played, 4.5 half way through the fourth.
 */
export function rehearse(score, seats, { seed = 1, to = null } = {}) {
    const bars = []; let total = 0; for (const b of order(score)) { bars.push({ b, from: total, bar: score.bars[b] }); total += barTicks(score.bars[b]); }
    const parts = (score.parts ?? []).map((p) => { if (!seats[p]?.length) throw new Error(`nobody has a seat for '${p}'; there are seats for ${Object.keys(seats).join(' ')}`); return read(score, bars, p); });
    const every = parts.flatMap((p) => p.notes), marks = parts.flatMap((p) => p.all).sort((a, b) => a.from - b.from), rnd = dice(seed), phrases = parts.flatMap((p) => (p.phrases = phrase(p.notes))).sort((a, b) => a.from - b.from);
    // What an answer answers: the same rhythm by another, no later than two beats after.
    for (const p of phrases) { const q = phrases.filter((r) => r.part !== p.part && r.from < p.from && r.to >= p.from - 2 * QUARTER && r.from >= p.from - 40 * QUARTER && r.beat === p.beat && r.notes.length > 2).at(-1), own = { arch: 0.85 + 0.35 * Math.abs(rnd()), lean: 0.8 + 0.5 * Math.abs(rnd()), late: rnd() }; p.answers = q ?? null; p.way = q ? Object.fromEntries(Object.keys(own).map((k) => [k, q.way[k] * 0.75 + own[k] * 0.25])) : own; }
    // The pulse gives way to who leads, and to the last of them where two do.
    const led = phrases.filter((p) => p.leads && p.to - p.from >= 4 * QUARTER), bent = led.filter((p) => !led.some((q) => q !== p && q.from <= p.from && q.to > p.to - QUARTER)).map((p) => [p.from, p.to]), own = clockOf(score, { total, phrases: bent, all: marks, give: 0.9 });
    const time = to ? bendTo(own, to.map(([b, s]) => { const q = bars[Math.floor(b) - 1]; if (!q && b !== bars.length + 1) throw new Error(`no bar ${b} to be at ${s} s: there are ${bars.length}`); return [q ? q.from + (b % 1) * barTicks(q.bar) : total, s]; })) : own;

    // How far above or below what is written: for each phrase, its arch; for each note, its weight.
    const beatOf = (bar) => (bar.time[1] === 8 && bar.time[0] % 3 === 0 ? QUARTER * 1.5 : QUARTER * 4 / bar.time[1]);
    const arch = (p, t) => { const up = clamp((t - p.from) / Math.max(1, p.peak - p.from), 0, 1), down = clamp((t - p.peak) / Math.max(1, p.to - p.peak), 0, 1); return p.way.arch * (t < p.peak ? -0.055 + 0.105 * up ** 1.2 : 0.05 - 0.125 * down ** 1.3); };
    const chords = new Map(), chord = (t) => { if (!chords.has(t)) chords.set(t, chordAt(every, t)); return chords.get(t); };
    for (const p of phrases) p.notes.forEach((n, i) => {
        const top = Math.max(...n.keys), next = p.notes[i + 1], q = n.o, on = q.e.t % beatOf(q.bar) < 1, c = chord(n.from), foreign = c && c.v > 0.5 && !c.tones.some((k) => (c.root + k) % 12 === top % 12), step = next ? Math.abs(Math.max(...next.keys) - top) : 9;
        // It rubs, and goes on by step: a lean. What came of a lean is let go.
        n.lean = foreign && step > 0 && step <= 2 && (on || n.to - n.from >= QUARTER) ? 1 : 0; const eased = i && p.notes[i - 1].lean ? 1 : 0;
        n.weight = (n.lean * 0.055 - eased * 0.035) * p.way.lean + (q.e.t === 0 ? 0.016 : on ? 0.004 : -0.014) + (n.marks.some((m) => ACCENTS.includes(m)) || n.stress ? 0.11 : 0);
    });
    const leaders = led.map((p) => p), under = (t) => { const p = leaders.find((q) => q.from <= t && q.to > t); return p ? arch(p, t) : 0; };

    const players = [], breaths = [];
    for (const { part, notes, phrases: mine, all } of parts) {
        const loud = loudnessOf(all, total), chairs = seats[part], count = chairs.length, bowed = !!INSTRUMENTS[chairs[0].instrument]?.bow;
        chairs.forEach((seat, s) => {
            const I = INSTRUMENTS[seat.instrument], hand = dice(seed * 101 + s * 17 + part.charCodeAt(0) * 7 + part.length + part.charCodeAt(part.length - 1)), out = [];
            for (const p of mine) for (const [i, n] of p.notes.entries()) {
                // One line, the first plays it; a chord, each his own note from the top; strings all, and a chord divided.
                const m = n.keys.length; let key; if (!I) key = null; else if (bowed) key = n.keys[m - 1 - (s * m / count | 0)]; else if (m > 1) { if (s >= m) continue; key = n.keys[m - 1 - s]; } else { if (s >= n.both) continue; key = n.keys[0]; }
                const t = n.from, base = loud(t), way = n.leads ? 0.045 + arch(p, t) : -0.045 + 0.35 * arch(p, t) + 0.55 * under(t), l = clamp(base + way + n.weight * (n.leads ? 1 : 0.6) + hand() * 0.010, 0.06, 1);
                for (const k of key === null ? n.keys : [key]) out.push({ n, p, i, key: k, loud: l, base, order: n.keys.indexOf(k), last: i === p.notes.length - 1 });
            }
            players.push({ part, instrument: seat.instrument, seat, chair: s, I, out, hand, d: hand() * 0.012, notes: [] });
        });
    }
    listen(players, time, phrases);
    for (const p of players) p.notes = p.I ? sing(p, time, chord, breaths, score) : p.out.flatMap((o) => struck(p, o, time));
    return { players: players.map(({ part, instrument, seat, chair, notes }) => ({ part, instrument, seat, chair, notes })), phrases: phrases.map(({ part, from, to, peak, leads, answers, notes }) => ({ part, from, to, peak, leads, answers: answers?.part ?? null, notes: notes.length, leant: notes.filter((n) => n.lean).length })), breaths: breaths.sort((a, b) => a.at - b.at), seconds: time(total), time, bars: bars.map(({ b, from, bar }) => ({ b, at: time(from), end: time(from + barTicks(bar)) })) };
}

// Everybody's lead or lag, note after note: `d` s after the pulse.
function listen(players, time, phrases) {
    const onsets = new Map(); for (const p of players) for (const o of p.out) { const t = o.n.from; if (!onsets.has(t)) onsets.set(t, new Set()); onsets.get(t).add(p); }
    const heard = new Map();                                        // the last each was heard to do, and when
    for (const t of [...onsets.keys()].sort((a, b) => a - b)) {
        const now = time(t), here = [...onsets.get(t)], was = here.map((p) => {
            // Those who played lately count: the leader most, then one's own section, then who sits near.
            let s = 0, w = 0; for (const [q, h] of heard) { if (q === p || now - h.now > 2.5) continue; const g = (h.leads ? 5 : 1) * (q.part === p.part ? 2.5 : 1) / (1 + Math.hypot((q.seat.x ?? 0) - (p.seat.x ?? 0), (q.seat.z ?? 0) - (p.seat.z ?? 0)) / 5); s += g * h.d; w += g; } return w ? s / w : 0; });
        here.forEach((p, i) => {
            const o = p.out.find((q) => q.n.from === t), leads = o.n.leads, rest = !heard.has(p) || now - heard.get(p).to > 0.25, mend = leads ? 0.15 : 0.45;
            p.d += (was[i] - p.d) * mend + p.hand() * (leads ? 0.007 : 0.006) * (rest ? 1.6 : 1); if (leads) p.d += (o.p.way.late * 0.012 - p.d) * 0.12; p.d = clamp(p.d, -0.045, 0.045);
            for (const q of p.out) if (q.n.from === t) q.d = p.d; heard.set(p, { d: p.d, now, to: time(o.n.to), leads });
        });
    }
}

const tune = (o, chord) => { const c = chord(o.n.from); if (!c || c.v < 0.6 || o.n.to - o.n.from < QUARTER * 0.9) return 0; const i = ((o.key - c.root) % 12 + 12) % 12; return c.tones.includes(i) ? (PURE[i] ?? 0) * (o.n.leads ? 0.25 : 0.7) : 0; };

// One who blows or bows: his notes as he plays them.
function sing(p, time, chord, breaths, score) {
    const { I, out, hand, part, chair } = p, notes = [], bow = !!I.bow, soon = (l) => (I.rise[0] + (I.rise[1] - I.rise[0]) * l) * 0.45; let air = 1, since = -9;
    // A string plucked is another instrument, for as long as it is.
    out.forEach((o, k) => {
        const { n } = o, next = out[k + 1], at0 = time(n.from) + o.d, slur = n.slur && k && Math.abs(out[k - 1].n.to - n.from) < 1, sharp = n.marks.some((m) => ACCENTS.includes(m)) || n.stress, end0 = time(n.to) + (next ? next.d ?? 0 : o.d), full = end0 - at0, short = n.marks.includes('staccato');
        if (n.how === 'pizz') { notes.push({ at: Math.max(0, at0 + hand() * 0.006), long: Math.min(full, 1.5), key: o.key, loud: o.loud, pizz: true }); return; }
        const at = at0 - (slur ? 0 : soon(o.loud)), joins = n.slurOut && next && Math.abs(next.n.from - n.to) < 1; let end = short ? at + clamp(full * 0.48, 0.09, 0.22) : joins ? at0 + full : at0 + full * (n.marks.includes('tenuto') ? 0.985 : 0.95) - (bow ? 0.012 : 0.03);
        // Where one who blows would breathe, one who bows takes the bow off, and the string is left to itself.
        const lift = bow && n.breath && !joins; if (lift) end -= Math.min(0.30, full * 0.16);
        if (!joins && next && !short) end = Math.min(end,time(next.n.from) + next.d - soon(next.loud) - (bow ? 0.012 : 0.035));
        const ease = I.bell && !n.leads && !joins && full > 0.8 ? I.bell : 0; if (ease) end = Math.min(end, at0 + full * 0.86);
        // The breath before this note, and whether what is left will do.
        const gap = at - since, cost = (l) => (0.65 + 0.75 * l) / (I.breath ?? 99); if (!bow) {
            if (!notes.length || gap > 0.3) { if (o.i === 0) breaths.push({ part, seat: chair, at: at - Math.min(gap, 0.55), how: notes.length && out[k - 1]?.n.breath ? 'mark' : 'rest' }); air = 1; }
            else {
                let need = 0; for (let j = k; j < out.length; j++) { need += (time(out[j].n.to) - time(out[j].n.from)) * cost(out[j].loud); if (out[j].last || out[j].n.breath || (out[j + 1] && time(out[j + 1].n.from) - time(out[j].n.to) > 0.25)) break; }
                const before = notes.at(-1), was = before.end - before.at; if (o.i === 0 || (need > air && air < (chair % 2 ? 0.42 : 0.62) && was > 0.45 && !slur) || (air < 0.22 && was > 0.3)) { const take = Math.min(0.30, was * 0.38); before.end = Math.min(before.end, at - take); before.fade = (before.fade ?? 0) + 3; breaths.push({ part, seat: chair, at: at - take, how: o.i === 0 ? 'mark' : 'stolen' }); air = Math.min(1, air + take / 0.32); o.fresh = true; }
            }
        }
        const lone = n.leads, long = end - at, expressive = lone ? 0.75 + 0.6 * o.loud : 0.45 + 0.5 * o.loud, leap = k ? Math.abs(o.key - out[k - 1].key) : 0;
        const one = { ...(lift ? { lift } : {}), at: Math.max(0, at), end: Math.max(at + 0.05, end), key: o.key, loud: o.loud, cents: tune(o, chord), slur: !!slur && !o.fresh, bite: sharp ? 0.95 : short ? 0.55 : o.i === 0 ? 0.12 + 0.3 * o.loud : 0.25, swell: long > 0.8 ? (n.lean ? 1 : 2.2) * (lone ? 1.2 : 0.8) : 0, fade: o.last ? Math.max(ease, long > 0.5 ? (bow && !next && o.loud < 0.45 ? 16 : 7) : 4) : ease ? ease : n.lean ? 1.5 : joins ? 0 : long > 1 ? 2.5 : 1, vib: long > 0.28 || slur ? expressive : 0.3 };
        // A singer's slide, on a string, up to a note that matters, but not to every one.
        if (bow && slur && leap >= 5 && lone && hand() > -0.3) one.slide = 0.035 + 0.02 * Math.abs(hand());
        const graces = n.grace; graces.forEach((g, q) => { const quick = 0.085, a = one.at - (graces.length - q) * quick; if (notes.length) notes.at(-1).end = Math.min(notes.at(-1).end, a); notes.push({ at: Math.max(0, a), end: a + quick, key: g, loud: o.loud * 0.9, slur: q > 0, bite: 0.3 }); }); if (graces.length) one.slur = true;
        if (n.trem) for (let a = one.at, w = 1 / (13.5 + 1.5 * hand()), q = 0; a < one.end - w * 0.5; a += w * (1 + 0.12 * hand()), q++) notes.push({ ...one, at: a, end: a + w * 0.86, slur: false, loud: o.loud * (q % 2 ? 0.95 : 1), bite: 0.3, swell: 0, fade: 0, vib: 0.4 });
        else if (n.marks.includes('trill')) { const s = n.o, up = trilled(o.key, s.bar.key); let q = 0; for (let a = one.at; a < one.end - 0.05; q++) { const w = q === 0 ? 0.16 : 0.078 + 0.006 * hand(); notes.push({ ...one, key: q % 2 ? up : o.key, at: a, end: Math.min(one.end, a + w), slur: q > 0 || one.slur, swell: 0, fade: 0, vib: 0.2 }); a += w; } }
        else turnsOf(one, bow ? I.bow * (!next && o.loud < 0.45 ? 2 : 1.25 - 0.5 * o.loud) : air / cost(o.loud), chair, hand, bow).forEach((q, j) => { if (j && !bow) breaths.push({ part, seat: chair, at: q.at - 0.25, how: 'staggered' }); notes.push(q); });
        air -= long * cost(o.loud); if (air < 0) air = 0.5; since = notes.at(-1).end;
    });
    notes.sort((a, b) => a.at - b.at); for (let i = 1; i < notes.length; i++) if (!notes[i].pizz && !notes[i - 1].pizz && notes[i - 1].end > notes[i].at) notes[i - 1].end = notes[i].at; if (bow) bows(notes, I.bow, hand); return notes;
}
const trilled = (key, sig) => { for (const up of [1, 2]) { const pc = (key + up) % 12, at = [0, 2, 4, 5, 7, 9, 11].findIndex((s, i) => (s + keyAlter(sig, i) + 12) % 12 === pc); if (at >= 0) return key + up; } return key + 2; };
// A slur longer than a bow: it turns under it, where a note begins, and rather after a long one, as little heard as can be.
function bows(notes, most, hand) {
    for (let i = 0; i < notes.length;) {
        let j = i + 1, loud = notes[i].loud; while (j < notes.length && notes[j].slur && !notes[j].pizz) loud += notes[j++].loud;
        const from = notes[i].at, long = notes[j - 1].end - from, some = Math.ceil(long / (most * (1.25 - 0.5 * loud / (j - i)))); let last = i;
        for (let k = 1; k < some; k++) { const want = from + long * k / some + 0.15 * hand(); let best = -1, v = 1e9; for (let m = last + 1; m < j; m++) { const c = Math.abs(notes[m].at - want) - 0.35 * Math.min(2, notes[m].at - notes[m - 1].at); if (c < v) { v = c; best = m; } } if (best < 0) break; notes[best].slur = false; notes[best].bite = 0.05; last = best; }
        i = j;
    }
}
// A note longer than a bow or a breath: in pieces, each player's elsewhere.
function turnsOf(note, most, chair, hand, bow) {
    const long = note.end - note.at; if (long <= most) return [note]; const some = Math.ceil(long / most), out = []; let a = note.at;
    for (let i = 0; i < some; i++) { const last = i === some - 1, b = last ? note.end : note.at + long * (i + 1) / some + long / some * (((chair * 0.37 + 0.2) % 0.6) - 0.3 + 0.1 * hand()), rest = bow ? 0.012 : 0.26; out.push({ ...note, at: a, end: last ? b : b - rest, slur: i ? false : note.slur, bite: i ? 0.05 : note.bite, swell: 0.6, fade: last ? note.fade : bow ? 0.5 : 3 }); a = b; }
    return out;
}
// What is hit or plucked: a chord on a harp is rolled, from below; a roll on a kettle is many blows.
function struck(p, o, time) {
    const { n } = o, at = time(n.from) + (o.d ?? 0), long = time(n.to) - time(n.from), roll = n.trem || n.marks.includes('trill');
    if (p.instrument === 'timpani' && roll) { const out = []; let q = 0; for (let a = at; a < at + long - 0.03; q++) { const u = (a - at) / long; out.push({ at: a, long: 0.5, key: o.key, loud: o.loud * (0.62 + 0.38 * (q ? u : 0.6)) * (1 + 0.06 * p.hand()) }); a += 0.072 + 0.008 * p.hand(); } return out; }
    return [{ at: Math.max(0, at + (p.instrument === 'harp' ? o.order * (n.marks.includes('arpeggio') ? 0.07 : 0.012) : 0)), long, key: o.key, loud: o.loud, roll }];
}
