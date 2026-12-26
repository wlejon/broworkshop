// folk.js — people, each with a voice of their own, and what they say when no words are wanted.
//
//   import { person, tongue, laugh, hum, hush, cough } from '/lib/sing/folk.js';
//   import { sing } from '/lib/sing/voice.js';
//   import { read } from '/lib/sing/say.js';
//   const ann = person(7, 'woman'), about = tongue(3);        // a voice; what is talked about
//   sing(read({ ipa: about(ann.dice, 9, '?') }, ann.how), ann.singer);
//   sing(laugh(ann, { big: 0.8 }), ann.singer);
//
// Nobody here is recorded, and nobody says a thing. A tongue has the sounds of English and its beat, small words that lean on great ones, and a
// few words that are its own and keep coming back, as they do when people talk about something: it is as good as a conversation that is not quite heard.
import { PHONES } from '/lib/sing/phones.js';
import { RATE, hz } from '/lib/sing/voice.js';

/** Numbers from 0 to 1, the same for the same seed. */
export const dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x2b71fe65, 48271) >>> 0) || 1; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; for (let i = 0; i < 6; i++) r(); return r; };
const bell = (rnd) => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73, between = (rnd, a, b) => a + (b - a) * rnd();
const pick = (rnd, table) => { let u = rnd() * table.reduce((s, [, w]) => s + w, 0); for (const [v, w] of table) if ((u -= w) < 0) return v; return table[0][0]; };
const table = (text) => text.split(' ').map((s) => { const [, v, w] = /^(.*?)(\d+)$/.exec(s); return [v, +w]; });

// ---- who

const KINDS = {
    woman: { pitch: 203, wide: 0.12, size: [0.95, 1.07], breathy: [0.2, 0.65], range: [4.5, 8], creak: 0.35, loud: 1, hiss: 0.25, bright: 0.7, pressed: 0.5 },
    man: { pitch: 113, wide: 0.16, size: [0.80, 0.90], breathy: [0.05, 0.3], range: [3.5, 7], creak: 0.5, loud: 1.2, hiss: 0.16, bright: 1.1, pressed: 0.75 },
    child: { pitch: 285, wide: 0.1, size: [1.14, 1.26], breathy: [0.35, 0.6], range: [6, 9], creak: 0, loud: 0.85, hiss: 0.25, bright: 0.6, pressed: 0.45 },
};
export const WHO = Object.keys(KINDS);

/**
 * Somebody. `who` is one of WHO, `old` (0 to 1) is how old a voice it is. `singer` is for sing(), `how` for read();
 * `level` is what their sound is multiplied by to be as loud as such people are beside one another, `dice` is their own luck. The seed is the
 * person: the same one is the same throat, mouth and way of talking. Their tone is that of ANSI S3.5's raised speech, within a few dB.
 */
export function person(seed, who = 'woman', { old = 0 } = {}) {
    const k = KINDS[who]; if (!k) throw new Error(`no such person as '${who}': ${WHO.join(', ')}`);
    const rnd = dice(seed), high = Math.max(-1.8, Math.min(1.8, bell(rnd))), size = between(rnd, ...k.size);
    const singer = {
        size, mouth: [1 + 0.045 * bell(rnd), 1 + 0.05 * bell(rnd), 1 + 0.04 * bell(rnd), 1 + 0.05 * bell(rnd)], breathy: Math.min(0.9, between(rnd, ...k.breathy) + 0.25 * old),
        rough: 0.8 + 1.4 * rnd() ** 2 + 3 * old, creak: rnd() < 0.5 ? k.creak * rnd() : 0, drift: 12 + 14 * rnd() + 30 * old, hiss: k.hiss * (0.7 + 0.6 * rnd()), bright: k.bright * (0.7 + 0.6 * rnd()), pressed: k.pressed + 0.2 * rnd(), seed: Math.floor(seed * 13) + 1,
    };
    const pitch = k.pitch * Math.exp(k.wide * high) * (who === 'man' ? 1 + 0.12 * old : 1 - 0.1 * old);
    return { seed, who, old, singer, level: Math.sqrt(203 / pitch) * k.loud * 10 ** (0.1 * bell(rnd)), how: { pitch, range: between(rnd, ...k.range), pace: between(rnd, 0.92, 1.28) * (1 - 0.18 * old) }, dice: dice(seed + 0.5) };
}

// ---- what is said

const ON = table('8 h5 w6 s8 m6 b6 d6 t7 k7 p5 f4 l5 n6 ɹ5 ɡ3 st3 tɹ2 pl2 bɹ1 kw1 ʃ2 ʧ1 ʤ1 v1 j2 θ1 sp1 kl1 fɹ1 ɡɹ1 sl1'), HEART = table('ɪ11 ɛ9 æ8 ʌ8 ɑ5 ɔ5 i8 u5 A7 I8 O7 W3 ʊ2 ɜɹ3'), OFF = table('8 n9 t9 d6 z5 s6 ɹ5 l6 k5 m4 v3 ŋ3 nt2 st2 nd3 ks1 p2 ʃ1 f1');
const LIGHT = table('ə8 ɪ4 i2'), LIGHT_OFF = table('8 n5 z2 d1 ɹ3 l3 ŋ2 t1 s1'), SHORT = 'ɪɛæʌʊ', SMALL = ['nə', 'əð', 'wə', 'sən', 'tə', 'ɪl', 'bəm', 'jə', 'ðɪn', 'əs', 'li', 'mə', 'hən', 'dəz'];
// What such a tongue would sooner or later say by accident, and is not to.
const RUDE = /f[ʌɪɑ]k|ʃɪ[td]|k[ʌɑɔ]n?[tk]|pɪs|d[ɪ]k|kɑk|b[ɪ]ʧ|n[ɪ]ɡ|sl[ʌ]t|h[ɔ]ɹ|æs$|æsh|t[ɪ]t|kɹæp|w[ɑæ]ŋk|p[ʊ]s|ɹ[A]p|k[I]k|sp[ɪ]k|f[æ]ɡ|kum|k[ʌ]m|p[i]n|d[A]ɡO/;

/** A word that is none, in written sounds, `long` syllables of it. */
export function word(rnd, long = pick(rnd, [[1, 5], [2, 4], [3, 1.3]])) {
    for (;;) {
        const heavy = long === 1 ? 0 : rnd() < 0.75 ? 0 : 1; let out = '';
        for (let i = 0; i < long; i++) {
            const last = i === long - 1;
            if (i === heavy) { const v = pick(rnd, HEART); let off = last || rnd() < 0.3 ? pick(rnd, OFF) : ''; while (last && !off && SHORT.includes(v)) off = pick(rnd, OFF); if (v.endsWith('ɹ') && off[0] === 'ɹ') off = ''; out += `ˈ${pick(rnd, ON)}${v}${last ? off : off.slice(0, 1)}`; }
            else out += (i ? pick(rnd, ON).slice(0, 1) || 'n' : pick(rnd, ON).slice(0, 1)) + pick(rnd, LIGHT) + (last ? pick(rnd, LIGHT_OFF) : '');
        }
        if (!RUDE.test(out.replace(/ˈ/g, ''))) return out;
    }
}

/**
 * What a conversation is about: a function (dice, words, mark) that gives a line in written sounds for read({ ipa }), some `words` long, ending
 * with '.', '?', '!' or ','. The same seed has the same few words of its own, some said often and some once.
 */
export function tongue(seed) {
    const own = dice(seed + 0.25), common = dice(0.75), mine = Array.from({ length: 9 }, () => word(own)), all = Array.from({ length: 60 }, () => word(common)), often = (rnd, list) => list[Math.floor(list.length * rnd() ** 1.8)];
    return (rnd, words, mark = '.') => {
        const out = []; let small = rnd() < 0.55, since = 0;
        for (let i = 0; i < words; i++) {
            // Great words come every second or third, and it never ends on a small one.
            if (small && i < words - 1) { out.push(SMALL[Math.floor(SMALL.length * rnd() ** 1.4)]); small = rnd() < 0.35; }
            else { out.push(rnd() < 0.42 ? often(rnd, mine) : often(rnd, all)); small = rnd() < 0.72; if (++since > 2 && i < words - 3 && rnd() < 0.3) { out[out.length - 1] += ','; since = 0; } }
        }
        return out.join(' ') + mark;
    };
}

// ---- what is no word at all

const made = (parts, lead, pitch, effort, murmur = 0) => { const sounds = [], notes = []; let t = lead; parts.forEach((p, i) => { const from = t; for (const [phone, len] of p) { sounds.push({ phone, from: t, to: t + len, note: i }); t += len; } notes.push({ from, to: t, end: t, first: i === 0, last: i === parts.length - 1 }); }); return { sounds, notes, end: t, words: [], pitch, effort, murmur }; };

/** Laughter, for sing(): `big` 0 is breath through the nose, 1 throws the head back. It starts high, comes in even bursts, and falls and tires. */
export function laugh(p, { big = 0.5, seed = 1, lead = 0.4 } = {}) {
    const rnd = dice(p.seed * 17 + seed), n = Math.round(2 + big * 6 + 2 * rnd()), beat = 0.205 - 0.03 * big + 0.03 * rnd(), v = pick(rnd, big < 0.3 ? [['M', 2], ['AX', 2]] : [['AX', 3], ['AH', 3], ['AE', 1], ['EH', 1]]), top = 1.15 + 0.75 * big * (0.7 + 0.5 * rnd()), parts = [];
    for (let i = 0; i < n; i++) { const b = beat * (1 + 0.035 * i) * (1 + 0.08 * bell(rnd)), open = 0.42 - 0.1 * i / n; parts.push([['HH', b * (1 - open)], [v, b * open]]); }
    const long = parts.reduce((s, q) => s + q[0][1] + q[1][1], 0), at = (t) => Math.min(1, Math.max(0, (t - lead) / long)), base = p.how.pitch;
    return made(parts, lead, (t) => { const u = at(t); return base * (1 + (top - 1) * Math.min(1, 0.55 + 3 * u) * (1 - 0.75 * u)); }, (t) => { const u = at(t); return 0.12 + (0.25 + 0.55 * big) * Math.min(1, 0.6 + 3 * u) * (1 - 0.6 * u); });
}

/** How bright somebody hums, dB: no two noses are alike. */
export const murmurOf = (p) => 24 + 3.5 * Math.max(-1.6, Math.min(1.6, bell(dice(p.seed * 43 + 5))));

/** 'Mm' (`says` 'yes'), 'mm-hm' ('go on'), 'mm?' ('what') or 'mm-mm' ('no'): what is said with the mouth shut. For sing(). */
export function hum(p, { says = 'yes', loud = 0.35, seed = 1, lead = 0.3 } = {}) {
    const rnd = dice(p.seed * 19 + seed), long = 0.2 + 0.09 * rnd(), parts = { yes: [[['M', long * 1.3]]], 'go on': [[['M', long * 0.6]], [['HH', 0.05], ['M', long]]], what: [[['M', long * 1.2]]], no: [[['M', long * 0.75]], [['M', long * 1.35]]] }[says]; if (!parts) throw new Error(`nobody hums '${says}': yes, go on, what, no`);
    const end = lead + parts.flat().reduce((s, q) => s + q[1], 0), way = { yes: -3.5, 'go on': 3, what: 6, no: -5 }[says], shut = lead + long * 0.75; // (Between the two of a no the throat shuts.)
    return made(parts, lead, (t) => p.how.pitch * 2 ** ((way * (Math.min(1, Math.max(0, (t - lead) / (end - lead))) - 0.4)) / 12), says === 'no' ? (t) => loud * Math.min(1, Math.max(0, Math.abs(t - shut) / 0.03 - 0.6)) : () => loud, murmurOf(p));
}

/**
 * A tune hummed to oneself with the mouth shut, for sing(): `tune` is [note, beats] one after the other ('C4' or a MIDI number; null is a rest, and a breath). Nobody is meant to
 * hear it, so it slides from note to note, sits a little under the high ones, is let go of early, and `stops` s before its end if something else needs doing.
 */
export function croon(p, tune, { bpm = 84, loud = 0.3, stops = 0, seed = 1, lead = 0.4 } = {}) {
    const rnd = dice(p.seed * 29 + seed), beat = 60 / bpm, held = [], parts = []; let t = lead;
    for (const [note, beats] of tune) { const long = beats * beat * (1 + 0.05 * bell(rnd)); if (note === null) { parts.push([['HH', long]]); } else { held.push({ hz: hz(note) * 2 ** ((9 * bell(rnd) - (hz(note) > p.how.pitch * 1.5 ? 18 : 0)) / 1200), from: t, to: t + long }); parts.push([['M', long]]); } t += long; }
    if (!held.length) throw new Error('croon: there is no note in the tune');
    const end = t - stops, on = (x) => { let i = 0; while (i < held.length - 1 && x >= held[i + 1].from) i++; return i; }, ease = (u) => { const q = Math.min(1, Math.max(0, u)); return q * q * (3 - 2 * q); };
    return made(parts, lead, (x) => { const i = on(x), h = held[i], next = held[i + 1], u = next ? ease((x - next.from + 0.11) / 0.13) : 0; return h.hz * (next ? (next.hz / h.hz) ** u : 1); },
        (x) => { const h = held[on(x)], u = (x - h.from) / (h.to - h.from); return x > end ? loud * Math.max(0, 1 - (x - end) / 0.12) : x > h.to ? 0.02 : loud * (0.55 + 0.45 * ease((x - h.from) / 0.09)) * (1 - 0.45 * Math.max(0, u) ** 2); }, murmurOf(p));
}

/** 'Shh', for sing(). */
export function hush(p, { seconds = 0.7, loud = 0.6, lead = 0.1 } = {}) { return made([[['SH', seconds]]], lead, () => p.how.pitch, (t) => loud * (1 - 0.5 * Math.max(0, (t - lead) / seconds - 0.5))); }

/** One breath through the nose, `inward` or out, `seconds` long: samples at RATE, for a head of `size`. */
export function nose({ seconds = 1, inward = true, size = 1, level = 1, rnd = Math.random } = {}) {
    const m = Math.round(seconds * RATE), out = new Float32Array(m), lift = inward ? 1.18 : 1, S = [[620, 420, 0.7], [1500, 900, 1], [3100, 1900, 0.55]].map(([f, w, g]) => { const r = Math.exp(-Math.PI * w / RATE); return { b: 2 * r * Math.cos(2 * Math.PI * f * size * lift / RATE), c: -r * r, a: (1 - r) * g, y1: 0, y2: 0 }; });
    for (let i = 0; i < m; i++) { const u = i / m, x = (2 * rnd() - 1) * Math.sin(Math.PI * u ** (inward ? 1.3 : 0.6)) ** 1.5; let s = 0; for (const q of S) { const y = q.a * x + q.b * q.y1 + q.c * q.y2; q.y2 = q.y1; q.y1 = y; s += y; } out[i] = s * level; }
    return out;
}

/**
 * Somebody asleep: samples at RATE, `seconds` of slow breath through the nose. In, out and longer, and a rest; `deep` (0 to 1) is how far gone they are:
 * slower, evener, the breath out a little louder. A child's is quicker and higher.
 */
export function asleep(p, { seconds = 10, deep = 0.5, seed = 1 } = {}) {
    const rnd = dice(p.seed * 37 + seed), n = Math.round(seconds * RATE), out = new Float32Array(n), whole = (p.who === 'child' ? 2.7 : 3.9) * (0.85 + 0.35 * deep), size = p.singer.size; let t = 0.3 * rnd() * whole;
    while (t < seconds) {
        const long = whole * (1 + (0.12 - 0.08 * deep) * bell(rnd)), much = 1 + 0.15 * bell(rnd);
        for (const [from, part, level] of [[0, 0.36, 0.55], [0.42, 0.42, 0.6 + 0.4 * deep]]) {
            const a = Math.round((t + from * long) * RATE), x = nose({ seconds: part * long, inward: !from, size, level: level * much * 0.12, rnd });
            for (let i = 0; i < x.length && a + i < n; i++) out[a + i] += x[i];
        }
        t += long;
    }
    return out;
}

/** Somebody coughs, `times`: samples at RATE. The throat bursts open, the air goes, and it shuts again, with a little voice in it. `held` (0 to 1) is a hand before the mouth. */
export function cough(p, { times = 2, held = 0.5, seed = 1 } = {}) {
    const rnd = dice(p.seed * 23 + seed), out = new Float32Array(Math.ceil((times * 0.42 + 0.3) * RATE)), F = PHONES.AX.f.map((f, i) => f * p.singer.size * p.singer.mouth[i]); let t = 0.01;
    for (let c = 0; c < times; c++) {
        const loud = (c ? 0.55 + 0.3 * rnd() : 1), blow = 0.13 + 0.07 * rnd(), hum = 0.25 + 0.5 * rnd(), i0 = Math.round(t * RATE), n = Math.round((blow + 0.1) * RATE), hz = p.how.pitch * (1.25 + 0.2 * rnd()), rings = F.map((f, i) => { const r = Math.exp(-Math.PI * (130 + 60 * i) / RATE); return { b: 2 * r * Math.cos(2 * Math.PI * f / RATE), c: -r * r, a: (1 - r) * [1.5, 1.3, 1, 0.8][i], y: 0, z: 0 }; });
        let phase = 0, low = 0;
        for (let i = 0; i < n && i0 + i < out.length; i++) {
            const s = i / RATE, burst = Math.exp(-s / 0.016) * Math.min(1, s / 0.0012), rest = Math.min(1, s / 0.02) * Math.exp(-Math.max(0, s - blow * 0.5) / 0.035) * 0.34; phase += hz * (1 - 1.6 * s) * (1 + 0.25 * (rnd() - 0.5)) / RATE; if (phase > 1) phase -= 1;
            const x = (rnd() * 2 - 1) * (burst * 1.6 + rest) + (1 - 2 * phase) * hum * (burst * 0.4 + rest); let y = 0; for (const q of rings) { const v = x + q.b * q.y + q.c * q.z; q.z = q.y; q.y = v; y += v * q.a; }
            low += (y - low) * (1 - 0.72 * held); out[i0 + i] += low * loud;
        }
        t += blow + 0.12 + 0.1 * rnd();
    }
    let peak = 0; for (const v of out) peak = Math.max(peak, Math.abs(v)); return out.map((v) => v / peak * 0.8);
}
