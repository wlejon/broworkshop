// sound.js — what one hears in the bank: coins, how many of them, the floor, and feet that
// should not be there. The bell is heard step by step, as the page shows it.
import { make, ring, modes, breath, many, createEars } from "/lib/together/sound.js";
import { WIDE, THROWER, HAMMER, TOLL, CARRY, SMASH, SHIFT, xOf } from "./floor.js";

/** Notes that go together, G major without its half steps. */
const STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19], note = (k) => 392 * 2 ** (STEPS[Math.max(0, Math.min(8, k))] / 12);
/** A gold coin on others: soft metal and heavy, so lower and duller than small change. */
function clink(out, from, loud, one) {
    const hz = 1050 + 800 * one(), last = 0.009 + 0.012 * one() ** 2;
    modes(out, hz, [[1, loud * (0.4 + 0.5 * one()), last], [1.37 + 0.2 * one(), loud * 0.3, last * 0.7], [2.2 + 0.4 * one(), loud * 0.08, last * 0.4]], { from, rise: 0.0025 });
    ring(out, 330 + 200 * one(), loud * 0.6, 0.012, { from, rise: 0.002 });
}
const coins = (out, seed, count, seconds, thick, loud) => many(seed, count, seconds, (from, one) => clink(out, from, loud * (0.25 + 0.75 * one() ** 2), one), thick);
const stone = (out, seed, loud, from, seconds) => many(seed, 24, seconds, (at, one) => { const hz = 260 + 1300 * one() ** 2; modes(out, hz, [[1, loud * one(), 0.02 + 0.02 * one()], [2.3, loud * 0.4 * one(), 0.012]], { from: from + at }); }, 1.7);

export const SOUNDS = {
    /** A few coins, a pile, a heap set down. */
    few: () => make(0.4, (out) => { coins(out, 3, 6, 0.2, 1.2, 0.34); ring(out, 190, 0.5, 0.035, { bend: 0.3, rise: 0.003 }); breath(out, 49, 480, 0.9, (t) => 0.4 * Math.min(1, t / 0.005) * Math.exp(-t * 45)); }),
    pile: () => make(0.7, (out) => { coins(out, 5, 13, 0.26, 1.5, 0.34); ring(out, 150, 0.6, 0.04, { bend: 0.4 }); breath(out, 51, 480, 0.9, (t) => 0.55 * Math.exp(-t * 40)); }),
    heap: () => make(1, (out) => { coins(out, 7, 26, 0.42, 1.6, 0.3); ring(out, 98, 0.6, 0.06, { bend: 0.5 }); breath(out, 9, 300, 0.9, (t) => 0.4 * Math.exp(-t * 28)); }),
    /** A guard goes to another tile: iron feet. */
    shift: () => make(0.4, (out) => { for (const from of [0, 0.13]) modes(out, 260, [[1, 0.4, 0.03], [2.76, 0.2, 0.025], [5.4, 0.1, 0.015]], { from }); }),
    /** A pile smashed into a guard: it bursts, and the guard rings with it. */
    smash: () => make(1.7, (out) => { ring(out, 82, 0.7, 0.08, { bend: 0.8, rise: 0.005 }); breath(out, 11, 420, 0.9, (t) => 0.5 * Math.min(1, t / 0.01) * Math.exp(-t * 24)); stone(out, 53, 0.12, 0.02, 0.4); coins(out, 13, 30, 0.9, 2.2, 0.15); modes(out, 196, [[1, 0.24, 0.5], [2.02, 0.12, 0.4], [3.4, 0.05, 0.2]], { from: 0.05, rise: 0.02 }); }),
    /** The hand bell on the counter. */
    bell: () => make(2.2, (out) => { modes(out, 523, [[0.5, 0.16, 0.8], [1, 0.5, 0.6], [1.003, 0.3, 0.6], [2.41, 0.14, 0.25], [3.9, 0.05, 0.1]], { rise: 0.003 }); }),
    /** One step of whoever comes: soft soles. */
    step: () => make(0.16, (out) => { ring(out, 150, 0.4, 0.016, { rise: 0.004 }); breath(out, 17, 420, 0.9, (t) => 0.4 * Math.min(1, t / 0.006) * Math.exp(-t * 60)); }),
    /** And of the Toll: a crown's weight. */
    toll: () => make(0.8, (out) => { ring(out, 46, 0.9, 0.13, { bend: 0.9 }); breath(out, 19, 200, 0.9, (t) => 0.8 * Math.exp(-t * 20)); modes(out, 520, [[1, 0.07, 0.12], [2.7, 0.05, 0.08]], { from: 0.05 }); }),
    take: () => make(0.6, (out) => { breath(out, 21, 520, 0.8, (t) => 0.2 * Math.sin(Math.PI * Math.min(1, t / 0.22)) ** 2); ring(out, 170, 0.35, 0.05, { from: 0.06, rise: 0.008 }); many(23, 6, 0.26, (from, one) => clink(out, 0.05 + from, 0.22 * (0.4 + 0.6 * one()), one)); }),
    thrown: () => make(0.3, (out) => { breath(out, 25, 700, 0.8, (t) => 0.4 * Math.min(1, t / 0.02) * Math.exp(-t * 40)); modes(out, 390, [[1, 0.45, 0.025], [1.52, 0.25, 0.018], [2.3, 0.1, 0.01]], { from: 0.04, rise: 0.002 }); ring(out, 180, 0.3, 0.03, { from: 0.04 }); }),
    hammer: () => make(0.6, (out) => { ring(out, 88, 0.9, 0.07, { bend: 0.9 }); modes(out, 240, [[1, 0.3, 0.04], [1.6, 0.15, 0.025]], { rise: 0.003 }); breath(out, 27, 420, 0.9, (t) => 0.5 * Math.min(1, t / 0.006) * Math.exp(-t * 50)); }),
    /** A thief goes down, and what they carried rolls about. */
    down: () => make(0.9, (out) => { ring(out, 118, 0.7, 0.05, { bend: 0.6 }); breath(out, 29, 480, 0.9, (t) => 0.6 * Math.exp(-t * 34)); coins(out, 31, 12, 0.5, 1.5, 0.35); }),
    /** Gone, with a sack: a door, and coins getting fainter. */
    gone: () => make(0.9, (out) => { modes(out, 175, [[1, 0.5, 0.05], [2.6, 0.2, 0.03]]); for (const [k, from] of [[5, 0.08], [2, 0.26]]) ring(out, note(k) / 2, 0.26, 0.18, { from, rise: 0.006 }); }),
    crack: () => make(0.6, (out) => { ring(out, 110, 0.5, 0.045, { bend: 0.6, rise: 0.004 }); breath(out, 33, 340, 0.9, (t) => 0.5 * Math.min(1, t / 0.008) * Math.exp(-t * 34)); stone(out, 35, 0.09, 0.03, 0.35); }),
    /** The floor gives way: stone, a long way down, and all the gold after it. */
    fell: () => make(2.4, (out) => { ring(out, 52, 0.6, 0.2, { bend: 0.7, rise: 0.012 }); breath(out, 37, 210, 0.9, (t) => 0.8 * Math.min(1, t / 0.05) * Math.exp(-t * 5)); stone(out, 41, 0.14, 0.05, 1.1); many(43, 34, 1.7, (from, one) => clink(out, 0.15 + from, 0.13 * (1 - from / 2) * one(), one), 1.2); }),
    /** Gold from the other house comes rolling in. */
    rolled: () => make(1.6, (out) => { coins(out, 45, 60, 1.2, 0.9, 0.3); breath(out, 47, 420, 0.8, (t) => 0.4 * Math.sin(Math.PI * Math.min(1, t / 1.2)) ** 2); }),
};
for (let k = 0; k < 9; k++) SOUNDS['note' + k] = () => make(1.3, (out) => modes(out, note(k), [[1, 0.5, 0.35], [2, 0.12, 0.2], [2.76, 0.12, 0.12], [5.4, 0.06, 0.04]], { rise: 0.002 }));

/** `hear(e, state, me)`: something has happened between the bells. `bell(s, at)`: how far the bell has come, in steps; what is new since is heard. */
export function createSound(loud) {
    const ears = createEars({ loud, tail: 1.3, dark: 0.5 }), side = (t) => (t === undefined || t < 0 ? 0 : (xOf(t) / (WIDE - 1) - 0.5) * 1.2), play = (name, o) => ears.play(name, SOUNDS[name], { tuned: name.startsWith('note'), ...o }), size = (n) => (n > 20 ? 'heap' : n > 6 ? 'pile' : 'few');
    let of = null, last = -1, heard = {};
    /** The same thing again at the same bell is softer each time, and several at one moment are heard as one. */
    const again = (name, now, o) => { const h = heard[name] ||= { n: 0, now: -1 }; if (h.now === now) return; h.now = now; play(name, { ...o, g: o.g * Math.max(0.2, 0.66 ** h.n++) }); };
    return {
        ...ears,
        hear(e, s, me) {
            if (!ears.on) return;
            // (What others do is softer, and what a computer does, one thing after another, softer still.)
            const own = e.p === undefined || e.p === me ? 1 : s.players[e.p]?.computer ? 0.28 : 0.5;
            if (e.what === 'deed' && e.deed === CARRY) play(size(e.n), { g: 0.36 * own, pan: side(e.to), rate: own === 1 ? 0.84 : 0.66 });
            if (e.what === 'deed' && e.deed === SHIFT) play('shift', { g: 0.36 * own, pan: side(e.to) });
            if (e.what === 'deed' && e.deed === SMASH) play('smash', { g: 0.5 * own, pan: side(e.to), wait: 0.25, wet: 0.4 });
            if (e.what === 'undo') play('few', { g: 0.2 * own, rate: 0.8 });
            if (e.what === 'bell') play('bell', { g: 0.45, wet: 0.45 });
            if (e.what === 'gift') [2, 4, 5].forEach((k, i) => play('note' + k, { g: 0.32, wait: i * 0.1, wet: 0.4 }));
            if (e.what === 'rolls') play('fell', { g: 0.18, pan: 0.8, wet: 0.9, rate: 0.85 });
            if (e.what === 'rolled') play('rolled', { g: 0.45 });
            if (e.what === 'over') [0, 2, 4, 5, 7, 8].forEach((k, i) => play('note' + k, { g: 0.36, wait: 0.2 + i * 0.13, wet: 0.45 }));
        },
        bell(s, at) {
            if (of !== s.show) { of = s.show; last = -1; heard = {}; }
            if (!ears.on) { last = at; return; }
            // (What the piles bring is two notes, from another place at each bell: always the same tune is a till.)
            let paid = 0; const walked = new Set(), from = (s.bell * 3) % 5;
            for (const e of s.show) {
                const step = e.step < 99 ? e.step : s.steps + 0.4;
                if (step > at || step <= last) continue;
                const pan = side(e.at), kind = s.before.thieves[e.i]?.kind, by = e.what === 'hit' ? s.before.guards.find((g) => g.at === e.by)?.kind : -1;
                // (However many walk, they are heard as one, and the Toll besides.)
                if ((e.what === 'step' || e.what === 'in') && !walked.has(kind) && (kind === TOLL || !walked.size)) { walked.add(kind); again(kind === TOLL ? 'toll' : 'step', step, { g: kind === TOLL ? 0.4 : 0.07, pan, rate: 0.85 + ((e.i * 5) % 7) * 0.06 }); }
                if (e.what === 'take') again('take', step, { g: 0.09, pan, wait: 0.06 });
                if (e.what === 'hit') again(by === HAMMER ? 'hammer' : 'thrown', step, { g: by === THROWER ? 0.12 : 0.22, pan, wait: 0.1 });
                if (e.what === 'down') again('down', step, { g: 0.28, pan, wait: 0.16, rate: 0.85 });
                if (e.what === 'out' && e.n) again('gone', step, { g: 0.4 });
                if (e.what === 'crack') again('crack', step, { g: 0.24, pan });
                if (e.what === 'fell') again('fell', step, { g: 0.5, pan, wait: 0.05, wet: 0.45 });
                if (e.what === 'bears' && paid < 2) play('note' + (from + 2 * paid), { g: 0.2, pan, wait: 0.35 + 0.13 * paid++, wet: 0.4 });
            }
            last = at;
        },
    };
}
