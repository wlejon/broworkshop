// sound.js — what one hears in the vault. Every beat has its number as a note, and
// each kind of piece its own voice: what lies on the benches is also a tune.
import { make, ring, modes, breath, many, dice, RATE, createEars } from "/lib/together/sound.js";
import { DRILL, COIL, BRACE, kindOf, numberOf } from "./sets.js";
import { WIDE, BENCHES } from "./rules.js";

const TAU = Math.PI * 2;
/** The nine numbers as notes that go together: A minor without its half steps. */
const STEPS = [0, 3, 5, 7, 10, 12, 15, 17, 19];
export const pitch = (n, base) => base * 2 ** (STEPS[n - 1] / 12);
const COIN = [[1, 0.5, 0.06], [1.47, 0.34, 0.035], [2.09, 0.18, 0.02], [2.56, 0.08, 0.012]];
const coins = (out, seed, count, seconds, thick, loud = 1) => many(seed, count, seconds, (from, one) => modes(out, 1500 + 1500 * one(), COIN.map(([k, l, t]) => [k, l * loud * (0.25 + 0.75 * one() ** 2), t * (0.6 + one())]), { from }), thick);

export const VOICES = {
    /** A drill: a motor that takes hold, and stone giving way. */
    drill: (n) => make(0.52, (out) => {
        const hz = pitch(n, 110), shape = (t) => Math.min(1, t / 0.02) * Math.exp(-Math.max(0, t - 0.2) * 11); let p = 0;
        for (let i = 0; i < out.length; i++) { const t = i / RATE; p += hz * (0.82 + 0.18 * Math.min(1, t / 0.05)) / RATE; let v = 0; for (let k = 1; k < 9; k++) v += Math.sin(TAU * p * k) / k ** 1.25; out[i] += v * 0.3 * shape(t) * (0.8 + 0.2 * Math.sin(TAU * 41 * t)); }
        breath(out, n * 7, 1900, 0.5, (t) => 0.5 * shape(t) * (0.55 + 0.45 * Math.sin(TAU * 41 * t)));
    }),
    /** A coil: charge leaping into glass. */
    coil: (n) => make(0.9, (out) => {
        const hz = pitch(n, 330); let p = 0, q = 0;
        for (let i = 0; i < out.length; i++) { const t = i / RATE; p += TAU * hz / RATE; q += TAU * hz * 2.01 / RATE; out[i] += (Math.sin(p + (1.7 - 0.1 * n) * Math.exp(-t * 12) * Math.sin(q)) * 0.4 + Math.sin(p / 2) * 0.12) * Math.exp(-t * 5) * Math.min(1, t / 0.012) * (1 + 0.18 * Math.sin(TAU * 13 * t)); }
        breath(out, n * 5, 2400, 0.7, (t) => 0.1 * Math.exp(-t * 45));
    }),
    /** A brace: an iron foot set down. */
    brace: (n) => make(0.45, (out) => { const hz = pitch(n, 165); modes(out, hz, [[1, 0.6, 0.09], [2.32, 0.3, 0.06], [4.25, 0.18, 0.04], [6.63, 0.1, 0.025]], { rise: 0.0015 }); breath(out, n * 11, 700, 0.8, (t) => 0.5 * Math.exp(-t * 90)); }),
    /** A lure: two notes of a musical box, the second asking. */
    lure: (n) => make(0.9, (out) => { const hz = pitch(n, 659); for (const [k, from, l] of [[1, 0, 0.5], [1.5, 0.09, 0.42]]) modes(out, hz * k, [[1, l, 0.16], [3.93, l * 0.22, 0.05], [0.5, l * 0.12, 0.1]], { from }); }),
};
const NAMES = []; NAMES[DRILL] = 'drill'; NAMES[COIL] = 'coil'; NAMES[BRACE] = 'brace';
const voiceOf = (kind) => NAMES[kind] || 'lure';
/** How loud each may be, so that the drills carry the tune and the rest colours it. */
const LEVEL = { drill: 0.3, coil: 0.2, brace: 0.42, lure: 0.24 };

export const SOUNDS = {
    /** The bell of the house, small and old. */
    bell: () => make(3.2, (out) => { modes(out, 311, [[0.5, 0.3, 1.3], [1, 0.5, 0.95], [1.19, 0.28, 0.8], [1.5, 0.18, 0.5], [2, 0.42, 0.6], [2.52, 0.16, 0.34], [2.67, 0.12, 0.3], [3.01, 0.2, 0.26], [4.17, 0.12, 0.15], [5.43, 0.08, 0.08]]); breath(out, 3, 3400, 0.6, (t) => 0.3 * Math.exp(-t * 120)); }),
    coin: () => make(0.3, (out) => { modes(out, 1960, COIN); modes(out, 2120, COIN.map(([k, l, t]) => [k, l * 0.6, t * 1.4]), { from: 0.034 }); breath(out, 3, 800, 0.9, (t) => 0.3 * Math.exp(-t * 90)); }),
    /** A piece set down on felt. */
    lay: () => make(0.22, (out) => { ring(out, 128, 0.6, 0.035, { bend: 0.5 }); modes(out, 870, [[1, 0.13, 0.02], [2.4, 0.09, 0.014]]); breath(out, 13, 420, 0.9, (t) => 0.55 * Math.exp(-t * 75)); }),
    /** The warden lifts its hammer. */
    step: () => make(0.6, (out) => { ring(out, 62, 0.6, 0.09, { bend: 0.6 }); modes(out, 233, [[1, 0.12, 0.09], [2.7, 0.08, 0.05]], { from: 0.05 }); breath(out, 17, 260, 0.9, (t) => 0.7 * Math.exp(-t * 26)); }),
    /** Its blow on a brace: iron on iron, and nothing gives. */
    held: () => make(1.5, (out) => { modes(out, 196, [[1, 0.45, 0.32], [2.21, 0.36, 0.42], [3.61, 0.26, 0.3], [6.17, 0.2, 0.2], [9.85, 0.12, 0.1]]); ring(out, 58, 0.5, 0.09, { bend: 0.7 }); breath(out, 23, 2600, 0.7, (t) => 0.5 * Math.exp(-t * 60)); }),
    /** Its blow on a bench: weight, wood breaking, and pieces going everywhere. */
    struck: () => make(1.7, (out) => {
        ring(out, 41, 0.95, 0.24, { bend: 1.3, rise: 0.002 }); ring(out, 77, 0.4, 0.13, { bend: 0.5 }); breath(out, 29, 190, 0.9, (t) => 1.2 * Math.exp(-t * 15)); breath(out, 31, 1300, 0.8, (t) => 0.4 * Math.exp(-t * 24));
        many(37, 26, 0.9, (from, one) => { const hz = 380 + 1500 * one(); modes(out, hz, [[1, 0.12 * one(), 0.018 + 0.03 * one()], [2.6, 0.06 * one(), 0.012]], { from: 0.05 + from }); }, 1.8);
    }),
    /** Somebody struck: a dull blow, and a quarter of their gold on the floor. */
    hit: () => make(1.1, (out) => { ring(out, 86, 0.9, 0.07, { bend: 0.8 }); breath(out, 41, 330, 0.9, (t) => 0.9 * Math.exp(-t * 32)); coins(out, 43, 16, 0.75, 1.5, 0.3); }),
    /** Three bolts, one after another, and a door that swings. */
    unlocked: () => make(2.2, (out) => {
        const r = dice(47); for (const from of [0, 0.17, 0.34]) { modes(out, 142 * (1 + 0.04 * r()), [[1, 0.6, 0.06], [2.9, 0.3, 0.05], [5.3, 0.16, 0.03]], { from }); ring(out, 70, 0.4, 0.05, { from, bend: 0.8 }); }
        [[4, 0.52], [6, 0.62], [8, 0.72]].forEach(([n, from]) => modes(out, pitch(n, 440), [[1, 0.26, 0.5], [2, 0.08, 0.3], [2.76, 0.05, 0.12]], { from }));
        breath(out, 53, 240, 0.9, (t) => (t < 0.45 ? 0 : 0.3 * Math.min(1, (t - 0.45) / 0.2) * Math.exp(-(t - 0.45) * 3)));
    }),
    /** A lock that has not opened: one bolt, and it stays. */
    shut: () => make(0.6, (out) => { modes(out, 118, [[1, 0.6, 0.07], [2.4, 0.24, 0.04]]); breath(out, 59, 300, 0.9, (t) => 0.5 * Math.exp(-t * 45)); }),
    /** The vault empties itself over the floor. */
    pours: () => make(7.4, (out) => { coins(out, 61, 950, 7, 0.85, 0.14); breath(out, 67, 3600, 0.9, (t) => 0.1 * Math.min(1, t / 0.4) * Math.min(1, Math.max(0, 7 - t) / 1.5)); breath(out, 71, 170, 0.9, (t) => 0.4 * Math.min(1, t / 0.2) * Math.exp(-t * 0.8)); }),
    /** A sack set down behind the counter. */
    banked: () => make(0.9, (out) => { ring(out, 104, 0.6, 0.06, { bend: 0.6 }); coins(out, 73, 22, 0.32, 1.4, 0.4); }),
};
const TUNES = { won: [[1, 0], [4, 0.14], [6, 0.28], [8, 0.42], [9, 0.62]], dawn: [[6, 0], [5, 0.3], [3, 0.6], [1, 0.95]] };

/** `hear(e, state, me)`: something has happened (rules.js) in the night this person plays in. */
export function createSound(loud) {
    const ears = createEars({ loud, tail: 1.6, dark: 0.45 }), side = (x) => (x / WIDE - 0.5) * 1.3, play = (name, o) => ears.play(name, SOUNDS[name], o);
    const note = (kind, n, g, pan = 0, wait = 0, wet = 0.3) => { const v = voiceOf(kind); ears.play(`${v} ${n}`, () => VOICES[v](n), { g: LEVEL[v] * g, pan, wait, wet, tuned: true }); };
    return {
        ...ears,
        /** A piece taken up: what it will sound like. */
        touch(id) { note(kindOf(id), numberOf(id), 0.4); },
        hear(e, state, me) {
            if (!ears.on) return;
            if (e.what === 'landed') for (let k = 0; k < Math.min(4, e.laid + e.moved); k++) play('lay', { g: e.p === me ? 0.5 : 0.32, pan: side(BENCHES[e.benches?.[0] ?? 4]?.[0] ?? 8), wait: k * 0.06, wet: 0.35, rate: 0.94 + 0.05 * k });
            if (e.what === 'bell') play('bell', { g: 0.42, wet: 0.5 });
            // (Several of one kind on one beat are one voice, a little louder.)
            if (e.what === 'fire') { const by = new Map(); for (const id of e.ids) by.set(kindOf(id), [...(by.get(kindOf(id)) || []), id]); for (const [kind, ids] of by) note(kind, e.n, 0.8 + 0.25 * ids.length, side(BENCHES[state.where[ids[0]]]?.[0] ?? 8)); }
            if (e.what === 'grab') play('coin', { g: (e.p === me ? 0.2 : 0.09) * Math.min(1.5, 0.7 + e.v / 60), pan: side(e.x), rate: 0.88 + ((e.id * 7) % 11) * 0.025, wet: 0.2 });
            if (e.what === 'aims') play('step', { g: 0.42, pan: side(e.x < 0 ? 8 : e.x) });
            if (e.what === 'held') play('held', { g: 0.42, pan: side(e.x), wet: 0.4 });
            if (e.what === 'struck') play('struck', { g: 0.62, pan: side(e.x), wet: 0.4 });
            if (e.what === 'hit') play('hit', { g: e.p === me ? 0.8 : 0.4 });
            if (e.what === 'banked') play('banked', { g: e.p === me ? 0.4 : 0.2 });
            if (e.what === 'unlocked') play('unlocked', { g: 0.6, wet: 0.4 });
            if (e.what === 'pours') play('pours', { g: 0.5, wet: 0.35 });
            if (e.what === 'shut') play('shut', { g: 0.45, wet: 0.35 });
            if (e.what === 'over') for (const [n, wait] of TUNES[state.lock.open ? 'won' : 'dawn']) note(COIL, n, 1.2, 0, 0.3 + wait, 0.5);
        },
    };
}
