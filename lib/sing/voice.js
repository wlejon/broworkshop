// voice.js — a voice that sings words. Nothing is recorded: the folds, the
// mouth, the breath and the way a singer goes from note to note are all made.
//
//   import { sing } from '/lib/sing/voice.js';
//   const samples = sing({ bpm: 84, notes: [
//       { at: 0, for: 1, note: 'E4', sing: 'L IH' }, { at: 1, for: 1, note: 'G4', sing: 'T AH LL' },
//       { at: 2, for: 3, note: 'A4', sing: 'L IY F' },
//   ] });                                               // Float32Array, mono, 48 kHz
//
// A note has a start and a length in beats, a pitch, and a syllable in the sounds of
// phones.js; one with no vowel ('M') is hummed. '-' for a syllable carries the last vowel on to a new pitch. A song's
// `whisper(s)` (0 to 1) is how much of the voice is breath at a second. `loud` (0 to 1)
// is how hard it is sung, or a list of that spread evenly over the note, for one that swells or dies;
// left out, the phrase shapes itself. Notes that touch are sung in one breath; before the first of a
// phrase she takes one. A song's `lead` is the seconds before its first beat, and `time(beat)`, given
// instead of `bpm`, the second a beat falls on, for a tempo that gives. `bend(s)` is how many cents
// she is off the written pitch at a second (choir.js: there she listens to the others). Its `murmur` (dB, about 24) is how
// much a hum has over 600 Hz: folk.js and humming.js set it by who hums.
//
// The vowel is what falls on the beat: consonants come before it, in the time of the
// note before. Pitch does not step: it is let go of early, slides, goes a little past
// and settles, drifts, and warms into vibrato once a note has been held.
import { PHONES } from '/lib/sing/phones.js';

export const RATE = 48000;
const STEP = 48, PI = Math.PI;                       // samples a frame: a millisecond

/**
 * What one singer is. Another is another set (folk.js makes them up): `size` over 1 a smaller head and higher resonances,
 * `mouth` what each of the four that speak is multiplied by besides, `pressed` how much faster the folds shut than when sung softly (0.5 is talk), `rough` how unlike each other two beats of the folds are,
 * `creak` (0 to 1) how far a spoken line falls apart into it where it is let go, `hiss` how strong the consonants are: 1 is a
 * singer who wants her words understood, a third of that somebody talking, and `bright` how much of the tones over 4 kHz is held up.
 * `middle` (Hz) is the pitch that costs no more and no less than others: above it a voice gets louder and brighter by itself.
 * `carry` (dB) is the ring near 3 kHz of the narrow tube over the folds, which singers learn: it is heard through a choir and across a church, softly sung too. Talk has none.
 * `gasp` is how much is heard of each breath in: 1 across a room, 2 or 3 at one's ear.
 * `flutter` is how unsteady all of it is from one hundredth of a second to the next: 1 as three people were who sang alone (3 to 5 cents, 0.2 dB), 0 a machine.
 */
export const VOICE = {
    size: 1, mouth: [1, 1, 1, 1], breathy: 0.35, pressed: 0, effort: 0.45, rough: 1, creak: 0, hiss: 1, bright: 1,
    vibrato: { rate: 5.5, depth: 38, after: 0.32, over: 0.5 },   // Hz; cents; s before it starts; s to its full depth
    slide: 0.10, scoop: 90, drift: 13, middle: 330, carry: 0, gasp: 1, flutter: 1, seed: 1,
};

export const hz = (note) => {
    if (typeof note === 'number') return 440 * 2 ** ((note - 69) / 12);
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(note);
    if (!m) throw new Error(`'${note}' is not a note ('C#4', or a MIDI number)`);
    return hz({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1));
};

const noiseOf = (seed) => { let s = (seed * 48271 + 11) | 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; }; };
/** Smooth wandering, -1 to 1, about `rate` turns a second. */
const wander = (seed) => { const h = (i) => { let x = Math.imul(i + seed * 7919, 374761393); x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 2147483648 - 1; }; return (t) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return h(i) * (1 - u) + h(i + 1) * u; }; };
/** A list of values spread evenly over 0 to 1, read at `u`. */
const along = (list, u) => { const x = Math.min(1, Math.max(0, u)) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(x)); return list.length < 2 ? list[0] : list[i] + (list[i + 1] - list[i]) * (x - i); };
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ── The folds ────────────────────────────────────────────────────────────────
//
// Liljencrants and Fant's pulse, by its one number Rd: 0.7 pressed and bright, 1.2
// an even voice, 2.5 soft, nearly all fundamental. A period of each, with no more
// harmonics than fit, is kept in tables, so nothing folds back.
const TABLE = 1024, SOFTNESS = Array.from({ length: 12 }, (_, i) => 0.6 + i * 0.2), KEEP = [16, 24, 36, 54, 80, 120, 180];
let folds = null;
function pulse(rd) {
    const ra = (-1 + 4.8 * rd) / 100, rk = (22.4 + 11.8 * rd) / 100, rg = (rk / 4) * (0.5 + 1.2 * rk) / (0.11 * rd - ra * (0.5 + 1.2 * rk));
    const tp = 1 / (2 * rg), te = Math.min(tp * (1 + rk), 0.97), ta = Math.min(ra, (1 - te) * 0.9), w = PI / tp;
    let e = 1 / ta;
    for (let i = 0; i < 60; i++) e = (1 - Math.exp(-e * (1 - te))) / ta;
    const at = (a, t) => (t < te ? -Math.exp(a * (t - te)) * Math.sin(w * t) / Math.sin(w * te) : -(Math.exp(-e * (t - te)) - Math.exp(-e * (1 - te))) / (e * ta));
    // The flow comes back to where it was: the growth `a` for which the whole sums to none.
    const sum = (a) => { let s = 0; for (let i = 0; i < 800; i++) s += at(a, (i + 0.5) / 800); return s; };
    let lo = -40, hi = 80;
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (sum(m) > 0) lo = m; else hi = m; }
    return (t) => at((lo + hi) / 2, t);
}
function foldTables() {
    if (folds) return folds;
    const N = 2048, cos = Float64Array.from({ length: N }, (_, i) => Math.cos(2 * PI * i / N));
    folds = SOFTNESS.map((rd) => {
        const p = pulse(rd), x = Float64Array.from({ length: N }, (_, i) => p((i + 0.5) / N)), top = KEEP[KEEP.length - 1], re = [], im = [];
        for (let h = 1; h <= top; h++) { let a = 0, b = 0; for (let i = 0; i < N; i++) { const k = (h * i) % N; a += x[i] * cos[k]; b += x[i] * cos[(k + N * 3 / 4) % N]; } re.push(a * 2 / N); im.push(b * 2 / N); }
        const out = [], run = new Float64Array(TABLE);
        let h = 1;
        for (const keep of KEEP) {
            for (; h <= keep; h++) for (let i = 0; i < TABLE; i++) { const k = (h * i * (N / TABLE)) % N; run[i] += re[h - 1] * cos[k] + im[h - 1] * cos[(k + N * 3 / 4) % N]; }
            const t = new Float32Array(TABLE + 1); t.set(run); t[TABLE] = run[0];
            out.push(t);
        }
        return out;
    });
    return folds;
}

// ── From a song to what the mouth does, millisecond by millisecond ─────────────

const isVowel = (p) => PHONES[p].kind === 'vowel';

/** The song as sounds end to end: [{ phone, from, to, note }], seconds; and its notes in seconds. */
export function layOut(song) {
    if (song.sounds) return song;                    // (laid out already, as read() of say.js gives a spoken line)
    const beat = 60 / (song.bpm ?? 90), lead = song.lead ?? 0.6, time = song.time ?? ((b) => b * beat);
    const notes = song.notes.map((n) => {
        const all = n.sing.trim().split(/\s+/);
        if (n.sing !== '-') for (const p of all) if (!PHONES[p]) throw new Error(`'${p}' in '${n.sing}' is not a sound (see phones.js)`);
        // Without a vowel it is hummed, on the sound that can be: 'M', or 'HH M'.
        const core = () => { const open = all.findIndex(isVowel); return open >= 0 ? open : all.findIndex((p) => PHONES[p].kind === 'nasal'); }, i = n.sing === '-' ? -1 : core();
        if (n.sing !== '-' && i < 0) throw new Error(`'${n.sing}' has no vowel to sing, nor anything to hum`);
        return { ...n, hz: hz(n.note), from: lead + time(n.at), to: lead + time(n.at + n.for), on: i < 0 ? [] : all.slice(0, i), vowel: i < 0 ? null : all[i], off: i < 0 ? [] : all.slice(i + 1) };
    }).sort((a, b) => a.from - b.from);
    const length = (list) => list.reduce((s, p) => s + PHONES[p].len + (PHONES[p].puff ?? 0) + (PHONES[p].hold ?? 0), 0);
    const sounds = [];
    notes.forEach((n, i) => {
        const next = notes[i + 1], last = notes[i - 1];
        n.first = !last || n.from - last.to > 0.12 || !!n.breath;
        n.last = !next || next.from - n.to > 0.12 || !!next.breath;
        const end = n.last ? n.to - 0.05 : next.from - length(next.on);
        let on = length(n.on), off = length(n.off), room = end - n.from;
        // A short note gives its vowel at least half its time.
        const k = Math.min(1, room * 0.5 / Math.max(off, 1e-6));
        let t = n.from - on;
        const put = (phone, len) => { sounds.push({ phone, from: t, to: t + len, note: i }); t += len; };
        for (const p of n.on) put(p, length([p]));
        if (n.vowel) put(n.vowel, room - off * k); else { sounds[sounds.length - 1].to = end; t = end; }
        for (const p of n.off) put(p, length([p]) * k);
        n.end = end;
    });
    return { notes, sounds, end: notes[notes.length - 1].to };
}

/** The tracks the voice is made from, a value a millisecond. */
function score(song, voice) {
    const { notes, sounds, end, pitch, effort } = layOut(song), { whisper } = song, said = !!pitch, n = Math.ceil((end + 0.5) * 1000), { seed } = voice;
    const T = Object.fromEntries(['f1', 'f2', 'f3', 'f4', 'voice', 'air', 'breath', 'hiss', 'zero', 'nose', 'h1', 'h2', 'h3', 'w1', 'w2', 'w3', 'g1', 'g2', 'g3', 'f0', 'effort', 'shut'].map((k) => [k, new Float32Array(n)]));
    const size = voice.size, F = ['f1', 'f2', 'f3', 'f4'];

    // Where the mouth is. Each sound has a place; between two it moves, and how fast is the sound's.
    const beside = (i, way) => { for (let j = i + way; j >= 0 && j < sounds.length; j += way) { const p = PHONES[sounds[j].phone]; if (p.kind === 'vowel' || p.kind === 'glide') return way < 0 && p.to ? p.to : p.f; if (Math.abs(j - i) > 2) break; } return PHONES.AX.f; };
    const place = sounds.map((s, i) => {
        const p = PHONES[s.phone];
        if (p.f && p.kind !== 'nasal') return [p.f, p.to ?? p.f];
        const spot = (f) => { if (p.kind === 'breath') return f; const [a, k, c] = p.locus; return [p.kind === 'nasal' ? 400 : 300, a + k * f[1], p.locus[0] === 700 ? Math.max(a + k * f[1] + 350, 2500) : c * 0.7 + f[2] * 0.3, f[3]]; };
        return [spot(beside(i, -1)), spot(beside(i, 1))];
    });
    const move = (s) => { const p = PHONES[s.phone]; return (p.kind === 'vowel' ? 0.09 : p.move ?? 0.05) * (said ? 0.8 : 1); };
    let si = 0;
    const here = new Float32Array(4);
    for (let i = 0; i < n; i++) {
        const t = i / 1000;
        while (si + 1 < sounds.length && t >= sounds[si + 1].from) si++;
        const s = sounds[si], p = PHONES[s.phone], [a, b] = place[si], len = s.to - s.from;
        // A glide is held on its first place, and gone through at the end.
        const g = p.to ? ease((t - (s.to - Math.min(0.24, len * 0.5))) / Math.min(0.22, len * 0.45)) : ease((t - s.from) / Math.max(len, 0.01));
        for (let k = 0; k < 4; k++) here[k] = a[k] + (b[k] - a[k]) * g;
        const mix = (o, w) => { for (let k = 0; k < 4; k++) here[k] += (o[k] - here[k]) * w; };
        const before = sounds[si - 1], after = sounds[si + 1], soft = (q) => ['vowel', 'glide', 'breath'].includes(PHONES[q.phone].kind);
        // Out of a closed place the mouth opens after it lets go, and shuts before it closes.
        if (before && t - before.to < 0.2 && before.to > s.from - 0.05) { const w = Math.max(move(s), move(before)) * (soft(before) && soft(s) ? 0.5 : 1); if (soft(s)) { const u = 1 - ease((t - s.from + (soft(before) ? w : 0)) / (soft(before) ? 2 * w : w)); if (u > 0) mix(place[si - 1][1], u); } }
        if (after && after.from < s.to + 0.05) { const w = Math.max(move(s), move(after)) * (soft(after) && soft(s) ? 0.5 : 1); if (soft(s)) { const u = ease((t - s.to + w) / (soft(after) ? 2 * w : w)); if (u > 0) mix(place[si + 1][0], u); } }
        for (let k = 0; k < 4; k++) T[F[k]][i] = here[k] * size * voice.mouth[k];
    }

    // What sounds: folds, breath, hiss, nose. Each written as levels at times, then eased.
    const span = (track, from, to, value) => { for (let i = Math.max(0, Math.round(from * 1000)); i < Math.min(n, Math.round(to * 1000)); i++) track[i] = value; };
    T.zero.fill(280);
    sounds.forEach((s, i) => {
        const p = PHONES[s.phone], next = sounds[i + 1], on = next && next.from < s.to + 0.02;
        if (p.hiss) p.hiss.forEach(([f, w, g], k) => { const near = f || place[i][1][1] * 1.05; const from = s.from - 0.01, to = s.to + 0.03; span(T['h' + (k + 1)], from, to, Math.max(near, 300) * (f ? 1 : size)); span(T['w' + (k + 1)], from, to, w); span(T['g' + (k + 1)], from, to, g); });
        if (p.kind === 'vowel') span(T.voice, s.from, s.to, 1);
        if (p.kind === 'glide') span(T.voice, s.from, s.to, p.voice);
        if (p.kind === 'nasal') { span(T.voice, s.from, s.to, p.voice); span(T.nose, s.from, s.to, 1); span(T.zero, s.from, s.to, p.zero * size); }
        if (p.kind === 'fric') { span(T.voice, s.from, s.to, p.voice); span(T.hiss, s.from, s.to, p.air); span(T.shut, s.from, s.to, 0.5); }
        if (p.kind === 'breath') { span(T.breath, s.from, s.to, 0.5); span(T.voice, s.from, s.to, 0.06); }
        if (p.kind === 'stop') {
            const go = s.from + (s.to - s.from) * p.len / (p.len + p.puff + (p.hold ?? 0));
            span(T.voice, s.from, go, on || i ? p.hum ?? 0 : 0); span(T.shut, s.from, go, 1);
            span(T.hiss, go, go + (p.hold ?? 0.011), p.burst);
            if (p.puff > 0.01) span(T.breath, go + 0.005, s.to, 0.42);
            if (p.hum) span(T.voice, go, s.to, 0.8);
        }
    });
    const lean = (track, up, down = up) => { let y = track[0]; for (let i = 0; i < n; i++) { const d = track[i] - y; y += d * (1 - Math.exp(-1 / (d > 0 ? up : down))); track[i] = y; } };
    lean(T.nose, 14, 26); lean(T.breath, 7, 12); lean(T.shut, 6, 6);

    // How she sings it: the pitch, and how hard.
    const goal = new Float32Array(n), last = notes[notes.length - 1], phrase = notes.map((q, i) => { let a = i, b = i; while (a > 0 && !notes[a].first) a--; while (b < notes.length - 1 && !notes[b].last) b++; return [notes[a].from, notes[b].to]; });
    let ni = 0;
    const cents = (f) => 1200 * Math.log2(f), slow = wander(seed), quick = wander(seed + 40), hand = wander(seed + 80);
    for (let i = 0; i < n; i++) {
        // (She lets go of a note a little before the next is due.)
        while (ni + 1 < notes.length && i / 1000 >= notes[ni + 1].from - (notes[ni + 1].first ? 0.25 : voice.slide * 0.55)) ni++;
        goal[i] = said ? cents(pitch(i / 1000 + 0.02)) : cents(notes[ni].hz) - (notes[ni].first ? voice.scoop * (1 - ease((i / 1000 - notes[ni].from + 0.06) / 0.13)) : 0);
    }
    // A mass on a spring: quick to go, a little past, and back.
    let y = goal[0], u = 0, wn = 2 * PI * 0.5 / (said ? 0.055 : voice.slide), vib = 0;
    ni = 0;
    for (let i = 0; i < n; i++) {
        const t = i / 1000;
        for (let k = 0; k < 2; k++) { u += (wn * wn * (goal[i] - y) - 2 * 0.62 * wn * u) * 0.0005; y += u * 0.0005; }
        while (ni + 1 < notes.length && t >= notes[ni + 1].from) ni++;
        const q = notes[ni], held = t - q.from, [p0, p1] = phrase[ni], v = voice.vibrato, long = q.to - q.from;
        const grow = !said && long > 0.55 ? ease((held - v.after) / v.over) * (1 - 0.5 * ease((held - long + 0.25) / 0.25)) : 0;
        vib += (v.rate + 0.5 * slow(t * 1.3 + 9) + 0.5 * ease(held / Math.max(long, 0.1))) / 1000;
        const wave = Math.sin(2 * PI * vib), deep = v.depth * grow * (1 + 0.25 * quick(t * 2.1));
        T.f0[i] = 2 ** ((y + (song.bend ? song.bend(t) : 0) + deep * wave + voice.drift * slow(t * 1.7) + 3.5 * quick(t * 11) - 45 * T.shut[i]) / 1200);
        // A phrase rises to its middle and is let down; a long note swells a little and goes.
        const arc = Math.sin(PI * Math.min(1, Math.max(0, (t - p0) / (p1 - p0))) ** 0.8), curve = Array.isArray(q.loud), swell = long > 0.8 && !curve ? Math.sin(PI * Math.min(1, Math.max(0, held / long))) * 0.12 : 0;
        const high = (Math.log2(q.hz / voice.middle)) * 0.18, asked = curve ? along(q.loud, held / long) : q.loud;
        T.effort[i] = said ? Math.min(1, Math.max(0.02, effort(t) + 0.03 * hand(t * 3))) : Math.min(1, Math.max(0.02, (asked ?? voice.effort + 0.16 * (arc - 0.5) + high) + swell - (q.last && !curve ? 0.22 * ease((held - long * 0.55) / (long * 0.5)) : 0) + 0.04 * hand(t * 3) + 0.03 * wave * grow));
    }
    lean(T.effort, said ? 35 : 60, said ? 35 : 60);
    lean(T.voice, 5, 9);
    // Nobody holds still: the pitch, the push of the breath and the mouth all tremble a little, each by itself, faster than one can mean to.
    if (voice.flutter) {
        const k = 3 * voice.flutter, [p1, p2, b1, b2, m1, m2, m3] = [160, 200, 240, 280, 320, 360, 400].map((o) => wander(seed + o));
        for (let i = 0; i < n; i++) {
            const t = i / 1000; T.f0[i] *= 2 ** (k * (9 * p1(t * 9) + 7 * p2(t * 23)) / 1200); T.voice[i] *= 10 ** (k * (1.3 * b1(t * 4) + 0.9 * b2(t * 13)) / 20);
            T.f1[i] *= 1 + 0.035 * k * m1(t * 5); T.f2[i] *= 1 + 0.028 * k * m2(t * 6); T.f3[i] *= 1 + 0.02 * k * m3(t * 6);
        }
    }
    // The first sound of a phrase is not struck, and the last is let go.
    phrase.forEach(([p0], i) => { if (!notes[i].first) return; const a = sounds.find((s) => s.note === i).from; for (let k = Math.max(0, Math.round(a * 1000)); k < (a + 0.04) * 1000 && k < n; k++) T.voice[k] *= 0.3 + 0.7 * ease((k / 1000 - a) / 0.04); });
    // (A note that carries on the last one's vowel has no sound of its own: it ends with that.)
    notes.forEach((q, i) => { if (!q.last) return; const z = sounds.filter((s) => s.note <= i && T.voice[Math.round((s.from + s.to) * 500)] > 0.3).pop()?.to; if (z === undefined) return; for (let k = Math.round((z - 0.13) * 1000); k < z * 1000 + 40 && k < n; k++) T.voice[k] *= 1 - 0.8 * ease((k / 1000 - z + 0.13) / 0.13); });
    // Whispered, the folds stand open, and all of it is breath.
    if (whisper) for (let i = 0; i < n; i++) { const w = Math.min(1, Math.max(0, whisper(i / 1000))); T.breath[i] += T.voice[i] * w * 0.55; T.voice[i] *= 1 - w; }
    // She breathes in before each phrase, through an open mouth.
    notes.forEach((q, i) => { if (!q.first) return; const len = Math.min(0.42, i ? q.from - notes[i - 1].to + 0.05 : 0.42) * 0.8, b = q.from - 0.16 - len; for (let k = Math.max(0, Math.round(b * 1000)); k < (b + len) * 1000; k++) { const e = Math.max(0, (k / 1000 - b) / len); T.air[k] = 0.11 * voice.gasp * Math.sin(PI * e ** 1.6) * (1 + 0.2 * quick(k / 30)); } });
    return { T, n, said };
}

const whole = (singer) => ({ ...VOICE, ...singer, vibrato: { ...VOICE.vibrato, ...singer.vibrato } });
/** What she does, to be drawn: { f0 (Hz), voice (0 to 1, how much of it is sung and not breath or a consonant), effort (0 to 1) }, a value a millisecond each. */
export const tracks = (song, singer = {}) => { const { f0, voice, effort } = score(song, whole(singer)).T; return { f0, voice, effort }; };

// ── The sound ────────────────────────────────────────────────────────────────

/** A song sung, or a line spoken (say.js), mono at 48 kHz. */
export function sing(song, singer = {}) {
    const voice = whole(singer);
    const { T, n, said } = score(song, voice), tables = foldTables(), out = new Float32Array(n * STEP), white = noiseOf(voice.seed + 3), rough = wander(voice.seed + 120);
    // The mouth's resonances: four that speak, and the ones above that only colour.
    const top = [4950, 5900, 7000, 8150].map((f) => f * voice.size), R = 9;
    const a = new Float64Array(R), b = new Float64Array(R), c = new Float64Array(R), y1 = new Float64Array(R), y2 = new Float64Array(R);
    const ring = (k, f, w) => { const r = Math.exp(-PI * w / RATE); c[k] = -r * r; b[k] = 2 * r * Math.cos(2 * PI * Math.min(f, 23000) / RATE); a[k] = 1 - b[k] - c[k]; };
    top.forEach((f, i) => ring(4 + i, f, 260 + 110 * i));
    let za = 1, zb = 0, zc = 0, z1 = 0, z2 = 0;        // the nose's own shadow
    const H = 3, ha = new Float64Array(H), hb = new Float64Array(H), hc = new Float64Array(H), hg = new Float64Array(H), h1 = new Float64Array(H), h2 = new Float64Array(H);
    const tube = 2 * PI * 2900 * (0.5 + 0.5 * voice.size) / RATE, ta = Math.sin(tube) / 1.8, tk = (10 ** (voice.carry / 20) - 1) * ta / (1 + ta), tb = 2 * Math.cos(tube) / (1 + ta), tc = -(1 - ta) / (1 + ta);
    // What a nose lets by of the tones over 600 Hz when all of a tune goes through it (sixteen people humming: 20 dB down there, 35 at 2 kHz; from the folds and the shut mouth alone it would be 40 and 60).
    const murmur = song.murmur ?? 0; let q1 = 0, q2 = 0, o1 = 0, o2 = 0, m0 = 1, m1 = 0, m2 = 0, m3 = 0, m4 = 0;
    if (murmur) { const A = 10 ** (murmur / 40), w = 2 * PI * 560 * voice.size / RATE, c = Math.cos(w), al = Math.sin(w) * 0.5 * Math.sqrt(2), r = 2 * Math.sqrt(A) * al, d = A + 1 - (A - 1) * c + r; m0 = A * (A + 1 + (A - 1) * c + r) / d; m1 = -2 * A * (A - 1 + (A + 1) * c) / d; m2 = A * (A + 1 + (A - 1) * c - r) / d; m3 = 2 * (A - 1 - (A + 1) * c) / d; m4 = (A + 1 - (A - 1) * c - r) / d; }
    let u1 = 0, u2 = 0, v1 = 0, v2 = 0;               // what went into the tube and what it answers
    let phase = 0, stretch = 1, strength = 1, lowAir = 0, n1 = 0, n2 = 0, shelf = 0, dc = 0;
    let level = 0, airLevel = 0, hissLevel = 0, odd = false;
    for (let i = 0; i < n; i++) {
        const j = Math.min(i + 1, n - 1), f0 = T.f0[i], e = T.effort[i], nose = T.nose[i], shut = T.shut[i];
        // The first resonance does not fall below the note: she opens her mouth as she goes up, and with it open the vowels are more like each other.
        const f1 = Math.max(T.f1[i], f0 * 1.06), open = said ? 0 : Math.min(0.6, (f1 / T.f1[i] - 1) * 0.5), f2 = T.f2[i] + (1600 * voice.size - T.f2[i]) * open;
        const wide = 1 + 0.5 * voice.breathy * (1 - e) + 0.8 * T.breath[i];
        ring(0, f1, (62 + f1 * 0.035) * wide + 90 * nose);
        ring(1, f2, (75 + f2 * 0.018) * wide + 160 * nose);
        ring(2, T.f3[i], (90 + T.f3[i] * 0.022) * wide + 160 * nose);
        ring(3, T.f4[i], 170 + 120 * nose);
        ring(8, 280 * voice.size, 110);
        { const w = 110 + 60 * nose, f = 280 * voice.size + (T.zero[i] - 280 * voice.size) * nose, r = Math.exp(-PI * w / RATE), cc = -r * r, bb = 2 * r * Math.cos(2 * PI * f / RATE), aa = 1 - bb - cc; za = 1 / aa; zb = -bb / aa; zc = -cc / aa; }
        for (let k = 0; k < H; k++) {
            const f = T['h' + (k + 1)][i], w = T['w' + (k + 1)][i]; hg[k] = T['g' + (k + 1)][i];
            if (hg[k] > 0 && f > 0) { const W = 2 * PI * f / RATE, al = Math.sin(W) * Math.min(0.95, w / (2 * f)); ha[k] = al / (1 + al); hb[k] = 2 * Math.cos(W) / (1 + al); hc[k] = -(1 - al) / (1 + al); }
        }
        // Harder is brighter as well as louder: the folds shut faster.
        const rd = Math.min(2.7, Math.max(0.62, 1.75 - voice.pressed - 1.15 * e + 0.5 * voice.breathy * (1 - e) + 0.9 * shut + 0.7 * (1 - Math.min(1, T.voice[i] * 1.15)))), at = (rd - 0.6) / 0.2, r0 = Math.min(SOFTNESS.length - 2, Math.floor(at)), rf = at - r0;
        const fit = RATE * 0.46 / f0; let m = 0; while (m + 1 < KEEP.length && KEEP[m + 1] <= fit) m++;
        const A = tables[r0][m], B = tables[r0 + 1][m];
        const loud = T.voice[i] * 10 ** ((-20 + 20 * e) / 20), air = loud * (0.03 + 0.10 * voice.breathy * (1.2 - e)) + T.breath[i] * 0.16 * (0.5 + e) + T.air[i] * 0.5, hiss = T.hiss[i] * (0.62 + 0.3 * e) * voice.hiss;   // (soft singing keeps its consonants)
        const d0 = level, d1 = (loud - level) / STEP, g0 = airLevel, g1 = (air - airLevel) / STEP, s1 = (hiss - hissLevel) / STEP; level = loud; airLevel = air;
        const f0Next = T.f0[j], creak = said ? voice.creak * ease((0.42 - e) / 0.2) : 0;   // (every other beat late and weak)
        for (let q = 0; q < STEP; q++) {
            phase += (f0 + (f0Next - f0) * q / STEP) * stretch / RATE;
            if (phase >= 1) { phase -= 1; odd = !odd; const c = odd ? creak : -creak; stretch = (1 + voice.rough * (0.0035 * white() + 0.002 * rough(i * 0.03))) * (1 - 0.14 * c - 0.18 * creak); strength = (1 + 0.035 * voice.rough * white()) * (1 - 0.3 * creak - 0.3 * c); }
            const x = phase * TABLE, xi = x | 0, xf = x - xi, sA = A[xi] + (A[xi + 1] - A[xi]) * xf, sB = B[xi] + (B[xi + 1] - B[xi]) * xf;
            const w = white();
            lowAir += (w - lowAir) * 0.45;
            // Breath goes with the folds: most while they are open.
            const open = phase < 0.75 ? 0.35 + 0.65 * Math.sin(PI * phase / 0.75) : 0.35;
            let s = (sA + (sB - sA) * rf) * strength * (d0 + d1 * q) + lowAir * (g0 + g1 * q) * (T.voice[i] > 0.05 ? open * 1.35 : 0.8);
            for (let k = 0; k < R; k++) { const v = a[k] * s + b[k] * y1[k] + c[k] * y2[k]; y2[k] = y1[k]; y1[k] = v; s = v; }
            { const v = za * s + zb * z1 + zc * z2; z2 = z1; z1 = s; s = v; }
            if (murmur) { const v = m0 * s + m1 * q1 + m2 * q2 - m3 * o1 - m4 * o2; q2 = q1; q1 = s; o2 = o1; o1 = v; s += (v - s) * nose; }
            if (tk) { const v = tk * (s - u2) + tb * v1 + tc * v2; u2 = u1; u1 = s; v2 = v1; v1 = v; s += v; }
            hissLevel += s1;
            if (hissLevel > 1e-4) {
                const src = w * hissLevel * (T.voice[i] > 0.15 ? 0.5 + 0.8 * open : 1); let sum = 0;
                for (let k = 0; k < H; k++) if (hg[k] > 0) { const v = ha[k] * src + hb[k] * h1[k] + hc[k] * h2[k] ; const band = v - h2[k]; h2[k] = h1[k]; h1[k] = v; sum += band * hg[k]; }
                s += sum;
            }
            // The resonances above the eighth, which hold up the top; and breath at the lips.
            shelf += (s - shelf) * 0.42; s += (s - shelf) * 2.2 * voice.bright + (w - lowAir) * open * (g0 + g1 * q) * 0.11 * voice.bright;
            dc += (s - dc) * 0.004;
            out[i * STEP + q] = s - dc;
        }
        hissLevel = hiss;
    }
    return out;
}
