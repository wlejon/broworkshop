// sound.js — what one hears in the courts at night: a great bell, wood on stone, and
// what each kind of mask strikes with.
import { make, ring, modes, breath, many, createEars } from "/lib/together/sound.js";
import { PIKE, FAN, SLING, RAM, RINGER, TWICE, WHEEL, TIDE, PUSH, TURN, SWAP, PULL, WIDE, MASKS } from "./court.js";

const TAU = Math.PI * 2;
/** The notes of the court: D, E flat, G, A, C. */
const STEPS = [0, 1, 5, 7, 10, 12, 13, 17, 19];
const note = (k, base = 293.66) => base * 2 ** (STEPS[Math.max(0, Math.min(8, k))] / 12);
/** Dry wood: a clapper, a mask on the flagstones. */
const wood = (out, hz, loud, from = 0) => { modes(out, hz, [[1, loud, 0.035], [2.71, loud * 0.45, 0.018], [5.1, loud * 0.2, 0.009]], { from, rise: 0.0006 }); };
/** A string that is plucked, as of a koto: bright at first, then round. */
const string = (out, hz, loud, from = 0) => { for (let k = 1; k < 10; k++) ring(out, hz * k * (1 + 0.0004 * k * k), loud / k ** 1.1 * (k % 5 ? 1 : 0.3), 0.9 / k ** 0.8, { from, rise: 0.004 }); };

export const SOUNDS = {
    /** The bell: a beam against bronze, and it goes on for a long time, beating against itself. */
    bell: () => make(5.2, (out) => { modes(out, 98, [[1, 0.55, 2.2], [1.006, 0.4, 2.1], [2.03, 0.42, 1.5], [2.96, 0.3, 0.9], [2.972, 0.2, 0.9], [4.1, 0.16, 0.5], [5.38, 0.12, 0.3], [6.8, 0.07, 0.18]], { rise: 0.006 }); ring(out, 61, 0.5, 0.08, { bend: 0.5 }); breath(out, 3, 420, 0.9, (t) => 0.5 * Math.exp(-t * 45)); }),
    /** Feet on stone. */
    walk: () => make(0.42, (out) => { for (const from of [0, 0.16]) { ring(out, 150, 0.3, 0.025, { from, bend: 0.5 }); ring(out, 610, 0.08, 0.012, { from }); } breath(out, 5, 1500, 0.8, (t) => 0.2 * (Math.exp(-t * 60) + (t > 0.16 ? Math.exp(-(t - 0.16) * 60) : 0))); }),
    /** A mask pushed: wood that slides over stone, and stops. */
    push: () => make(0.5, (out) => { breath(out, 7, 520, 0.7, (t) => 0.9 * Math.min(1, t / 0.03) * Math.exp(-Math.max(0, t - 0.12) * 26) * (0.7 + 0.3 * Math.sin(TAU * 63 * t))); wood(out, 340, 0.5, 0.17); }),
    /** Turned: cloth, and a joint that catches. */
    turn: () => make(0.45, (out) => { breath(out, 9, 1700, 0.8, (t) => 0.5 * Math.sin(Math.PI * Math.min(1, t / 0.24)) ** 2); wood(out, 720, 0.3, 0.2); }),
    /** Two change places: air drawn one way and back. */
    swap: () => make(0.6, (out) => { breath(out, 11, 900, 0.6, (t) => 0.7 * Math.sin(Math.PI * Math.min(1, t / 0.2)) ** 2); breath(out, 13, 1500, 0.6, (t) => (t < 0.16 ? 0 : 0.7 * Math.sin(Math.PI * Math.min(1, (t - 0.16) / 0.24)) ** 2)); wood(out, 520, 0.22, 0.38); }),
    pike: () => make(0.5, (out) => { breath(out, 15, 1500, 0.7, (t) => 0.5 * Math.min(1, t / 0.06) * Math.exp(-Math.max(0, t - 0.06) * 34)); wood(out, 760, 0.4, 0.06); modes(out, 980, [[1, 0.2, 0.09], [2.4, 0.09, 0.05]], { from: 0.06 }); }),
    fan: () => make(0.6, (out) => { breath(out, 17, 1100, 0.8, (t) => 0.9 * Math.sin(Math.PI * Math.min(1, t / 0.28)) ** 2 * (0.6 + 0.4 * Math.sin(TAU * 34 * t))); wood(out, 900, 0.2, 0.27); }),
    /** Leather whirled about, let go, and a stone that lands. */
    sling: () => make(0.6, (out) => { breath(out, 19, 620, 0.6, (t) => 0.8 * Math.min(1, t / 0.16) * Math.exp(-Math.max(0, t - 0.17) * 45) * (0.55 + 0.45 * Math.sin(TAU * 15 * t))); wood(out, 640, 0.5, 0.18); wood(out, 300, 0.6, 0.27); ring(out, 120, 0.3, 0.03, { from: 0.27, bend: 0.5 }); }),
    ram: () => make(0.8, (out) => { ring(out, 52, 0.9, 0.12, { bend: 1 }); breath(out, 21, 240, 0.9, (t) => 0.9 * Math.exp(-t * 20)); wood(out, 210, 0.4, 0.01); }),
    /** What the great ones strike with. */
    great: () => make(1.5, (out) => { ring(out, 44, 1, 0.26, { bend: 1.2, rise: 0.003 }); ring(out, 92, 0.4, 0.16, { bend: 0.4 }); breath(out, 23, 210, 0.9, (t) => 1.1 * Math.exp(-t * 11)); breath(out, 25, 1500, 0.8, (t) => 0.3 * Math.exp(-t * 20)); }),
    hurt: () => make(0.3, (out) => { wood(out, 460, 0.8); wood(out, 610, 0.3, 0.012); breath(out, 27, 900, 0.8, (t) => 0.3 * Math.exp(-t * 80)); }),
    bump: () => make(0.3, (out) => { wood(out, 290, 0.8); ring(out, 118, 0.4, 0.03, { bend: 0.4 }); }),
    /** A mask falls: it strikes the stone, rocks, and lies still. */
    fell: () => make(1.1, (out) => { wood(out, 330, 0.9); breath(out, 29, 380, 0.9, (t) => 0.6 * Math.exp(-t * 32)); let from = 0.14, gap = 0.13; for (let k = 0; k < 7; k++) { wood(out, 390 + 24 * k, 0.5 * 0.7 ** k, from); from += gap; gap *= 0.74; } }),
    /** A lantern goes out: a breath, and the wick. */
    out: () => make(1.2, (out) => { breath(out, 31, 620, 0.9, (t) => 0.9 * Math.min(1, t / 0.04) * Math.exp(-t * 9)); breath(out, 33, 5200, 0.5, (t) => (t < 0.18 ? 0 : 0.14 * Math.exp(-(t - 0.18) * 5))); ring(out, 196, 0.25, 0.4, { from: 0.03, bend: 0.2, rise: 0.02 }); ring(out, 185, 0.25, 0.5, { from: 0.16, rise: 0.02 }); }),
    /** A shutter that holds. */
    shut: () => make(0.4, (out) => { wood(out, 250, 0.8); wood(out, 260, 0.5, 0.06); }),
    reel: () => make(0.6, (out) => { ring(out, 92, 0.9, 0.07, { bend: 0.8 }); breath(out, 35, 420, 0.9, (t) => 0.8 * Math.exp(-t * 30)); }),
    /** They run: many quick feet, further and further off. */
    flees: () => make(1.3, (out) => {
        const at = (t) => { const k = Math.floor((t - 0.02) / 0.088); return k < 0 || k > 12 ? 0 : 0.86 ** k * Math.exp(-(t - 0.02 - k * 0.088) * (70 + 14 * (k % 3))) * (k % 2 ? 0.7 : 1); };
        breath(out, 41, 1250, 0.9, at); breath(out, 43, 420, 0.9, (t) => 0.6 * at(t)); for (let k = 0; k < 13; k += 1) wood(out, 420 + 90 * ((k * 5) % 4), 0.1 * 0.86 ** k, 0.02 + k * 0.088);
    }),
    /** The next ones take their places. */
    move: () => make(0.8, (out) => { many(37, 9, 0.5, (from, one) => wood(out, 240 + 260 * one(), 0.25 + 0.3 * one(), from)); breath(out, 39, 700, 0.9, (t) => 0.25 * Math.min(1, t / 0.1) * Math.exp(-t * 5)); }),
};
for (let k = 0; k < 9; k++) SOUNDS['note' + k] = () => make(1.8, (out) => string(out, note(k), 0.4));
const STRIKES = []; Object.assign(STRIKES, { [PIKE]: 'pike', [FAN]: 'fan', [SLING]: 'sling', [RAM]: 'ram', [RINGER]: 'fan', [TWICE]: 'great', [WHEEL]: 'great', [TIDE]: 'great' });
const DEEDS = []; Object.assign(DEEDS, { [PUSH]: 'push', [TURN]: 'turn', [SWAP]: 'swap', [PULL]: 'push' });
const ENDS = { won: [0, 3, 5, 8, 5, 8], lost: [6, 5, 2, 1, 0] };

/** `hear(e, state, me)`: something has happened (rules.js) in the court this person plays in. */
export function createSound(loud) {
    // (An open court with walls about it: long, and not bright.)
    const ears = createEars({ loud, tail: 1.7, dark: 0.5 }), side = (x) => (x === undefined ? 0 : (x / (WIDE - 1) - 0.5) * 1.2), play = (name, o) => ears.play(name, SOUNDS[name], { tuned: name.startsWith('note'), ...o });
    let felled = 0;
    return {
        ...ears,
        hear(e, s, me) {
            if (!ears.on) return;
            const own = e.p === undefined || e.p === me ? 1 : 0.55;
            if (e.what === 'deed') play(DEEDS[e.deed] || 'push', { g: 0.4 * own, pan: side(s.masks.find((m) => m.id === e.mask)?.x) });
            if (e.what === 'bell') { felled = 0; play('bell', { g: 0.62, wet: 0.5 }); }
            if (e.what === 'strike') play(STRIKES[e.kind] || 'pike', { g: MASKS[e.kind]?.great ? 0.6 : 0.34, pan: side(e.x), wet: 0.25 });
            if (e.what === 'hurt') play('hurt', { g: 0.4, pan: side(e.x), wait: 0.1 });
            if (e.what === 'bump') play('bump', { g: 0.4, pan: side(e.x), wait: 0.12 });
            // (Every one that falls at the same bell is a note higher: that is what one is after.)
            if (e.what === 'fell') { play('fell', { g: 0.5, pan: side(e.x), wait: 0.14 }); play('note' + Math.min(8, felled++ + 1), { g: 0.42, pan: side(e.x), wait: 0.2, wet: 0.5 }); }
            if (e.what === 'out') play('out', { g: 0.6, pan: side(e.x), wait: 0.12, wet: 0.5 });
            if (e.what === 'shut') play('shut', { g: 0.5, pan: side(e.x), wait: 0.12 });
            if (e.what === 'reel') play('reel', { g: 0.6 * own, pan: side(e.x), wait: 0.1 });
            if (e.what === 'sum' && e.n > 1) for (let k = 0; k <= Math.min(5, e.n); k++) play('note' + (k + 2), { g: 0.3, wait: 0.1 + k * 0.09, wet: 0.5 });
            if (e.what === 'flees') play('flees', { g: 0.4, pan: side(e.x) });
            if (e.what === 'turn' && s.bell > 1) play('move', { g: 0.28 });
            if (e.what === 'clear') for (let k = 0; k < e.lit; k++) play('note' + (3 + k), { g: 0.36, wait: 0.25 + k * 0.2, wet: 0.5 });
            if (e.what === 'over') ENDS[e.won ? 'won' : 'lost'].forEach((k, i) => play('note' + k, { g: 0.4, wait: 0.3 + i * (e.won ? 0.15 : 0.34), wet: 0.6 }));
        },
    };
}
