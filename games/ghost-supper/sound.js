// sound.js — what one hears on the street: every taste serves with a sound of its own, soft,
// for there are many; guests who go home full hum a note, and a lantern goes out with a breath.
import { make, ring, modes, breath, many, clink, dice, createEars } from "/lib/together/sound.js";
import { STALLS, GUESTS, COLS } from "./stalls.js";

const NIGHT = 1;
/** Five notes that go together, over two octaves: a long night climbs them. */
const STEPS = [0, 2, 5, 7, 9, 12, 14, 17, 19, 21], note = (n) => 196 * 2 ** (STEPS[n % STEPS.length] / 12);
/** Something heavy set down on boards: many low tones of like strength, so that none is heard as a note (one alone, or several that rise, are bubbles in a cartoon). */
const thud = (out, loud, from = 0) => { modes(out, 92, [[1, 0.3 * loud, 0.05], [1.43, 0.26 * loud, 0.04], [2.07, 0.22 * loud, 0.03], [2.81, 0.18 * loud, 0.022], [3.77, 0.13 * loud, 0.016], [5.3, 0.08 * loud, 0.011], [7.9, 0.04 * loud, 0.007]], { from, rise: 0.002 }); };
/** Wood: several tones that do not go together, and die at once. */
const wood = (out, hz, loud, from = 0) => { modes(out, hz, [[1, 0.34 * loud, 0.022], [1.61, 0.28 * loud, 0.019], [2.7, 0.22 * loud, 0.014], [4.1, 0.1 * loud, 0.009]], { from, rise: 0.0015 }); };

/** A coal that cracks: a very short burst without any tone. */
function snap(out, from, loud, last, n) { let a = 0, b = 0; const at = Math.round(from * 48000); for (let i = 0; i < 48000 * last * 7 && at + i < out.length; i++) { a += (n() - a) * 0.22; b += (a - b) * 0.22; out[at + i] += b * loud * Math.exp(-i / 48000 / last) * Math.min(1, i / 12); } }

export const SOUNDS = {
    /** Broth: a ladle that empties into a bowl. */
    broth: () => make(0.5, (out) => { const r = dice(5); breath(out, 3, 300, 0.5, (t) => 0.03 * Math.min(1, t / 0.06) * Math.exp(-t * 12)); wood(out, 330, 0.3); for (let k = 0; k < 3; k++) snap(out, 0.05 + k * 0.05 + 0.02 * r(), 0.5, 0.004, r); }),
    /** Grill: something laid on the coals: a few dull ticks, and very little air. */
    grill: () => make(0.6, (out) => { wood(out, 285, 0.26); const n = dice(9); many(11, 9, 0.4, (from, one) => snap(out, from, 0.4 + 0.8 * one(), 0.002 + 0.002 * one(), n), 1.3); }),
    /** Sweet: a wooden spoon on a board. */
    sweet: () => make(0.3, (out) => { wood(out, 410, 0.7); wood(out, 520, 0.4, 0.075); breath(out, 13, 700, 0.9, (t) => 0.2 * Math.exp(-t * 60)); }),
    /** Tea: a cup set down on a cup. */
    tea: () => make(0.4, (out) => { modes(out, 560, [[1, 0.3, 0.05], [2.3, 0.1, 0.026], [3.7, 0.02, 0.012]], { rise: 0.003 }); breath(out, 17, 500, 0.9, (t) => 0.2 * Math.exp(-t * 55)); }),
    /** A bun that is caught. */
    bun: () => make(0.25, (out) => { ring(out, 170, 0.5, 0.03, { bend: 0.4, rise: 0.003 }); breath(out, 19, 420, 0.9, (t) => 0.5 * Math.exp(-t * 45)); }),
    /** A lantern is blown out: a breath, and the paper settles. */
    out: () => make(1.1, (out) => { breath(out, 23, 380, 0.7, (t) => 0.55 * Math.sin(Math.PI * Math.min(1, t / 0.5)) ** 2); modes(out, 294, [[1, 0.3, 0.22], [2.01, 0.06, 0.1]], { from: 0.16, rise: 0.02 }); modes(out, 220, [[1, 0.34, 0.3], [2.01, 0.06, 0.12]], { from: 0.38, rise: 0.02 }); }),
    coin: () => make(0.25, (out) => { const r = dice(31), one = () => (r() + 1) / 2; clink(out, 0, 0.5, one); }),
    /** A stall is set down: wooden feet, one after another. */
    place: () => make(0.4, (out) => { thud(out, 1); thud(out, 0.45, 0.085); }),
    /** Other offers: small boards turned over. */
    fresh: () => make(0.5, (out) => { thud(out, 0.5); wood(out, 300, 0.4, 0.1); }),
    /** The gong: deep, struck softly, and long. */
    gong: () => make(2.4, (out) => { modes(out, 165, [[1, 0.42, 0.75], [1.483, 0.24, 0.55], [2.02, 0.34, 0.5], [2.74, 0.24, 0.36], [3.46, 0.15, 0.25], [4.3, 0.09, 0.16]], { rise: 0.012 }); breath(out, 47, 380, 0.8, (t) => 0.25 * Math.exp(-t * 18)); }),
    /** The night begins: a bronze bowl, struck once with felt, higher and shorter than the gong. */
    open: () => make(2, (out) => { modes(out, 247, [[1, 0.4, 0.6], [1.006, 0.2, 0.66], [2.71, 0.16, 0.3], [4.95, 0.04, 0.12]], { rise: 0.016 }); }),
    /** The evening itself, for nine seconds that melt into the next: coals that crack now and then, dry and dull, and between them nothing. (Air made of noise is a ventilator, and small tones, even a cricket's, are bubbles.) */
    evening: () => make(9, (out) => {
        const n = dice(77); many(73, 26, 8.4, (from, one) => { for (let snaps = 1 + Math.floor(3 * one() ** 2), k = 0; k < snaps; k++) snap(out, from + k * (0.02 + 0.05 * one()), 0.1 + 0.5 * one() ** 3, 0.0012 + 0.0025 * one(), n); });
        for (let i = 0; i < out.length; i++) { const t = i / 48000; out[i] *= Math.sin(Math.PI / 2 * Math.min(1, t / 2, (9 - t) / 2)); }
    }),
};
/** A wooden bar with a little air about it: the higher, the softer it is struck. */
for (let k = 0; k < STEPS.length; k++) SOUNDS['note' + k] = () => make(1.3, (out) => { const thin = 1 / (1 + 0.28 * k); modes(out, note(k), [[1, 0.5, 0.28], [1.004, 0.18, 0.34], [2, 0.08 * thin, 0.12], [3.93, 0.06 * thin * thin, 0.045]], { rise: 0.005 + 0.0016 * k }); });
const TASTE = ['broth', 'grill', 'sweet', 'tea'], TUNE = [0, 1, 3, 2, 0, 2, 1, 3, 1, 0, 2];

/** `hear(e, state, me)`: something has happened. `street(state, me)`: every frame, for what the stalls on one's street serve. */
export function createSound(loud) {
    const ears = createEars({ loud, tail: 1.5, dark: 0.45 }), play = (name, o) => ears.play(name, SOUNDS[name], { tuned: name.startsWith('note'), ...o });
    let eve = -1e9, night = '', t = 0, sung = 0, served = {}, blown = -99, hummed = -99, put = -1e9, puts = 0;
    /** A stall that is set down: the more quickly one after another, the softer. */
    const set = (s, o) => { puts = s.frame - put < 150 ? puts + 1 : 0; put = s.frame; play('place', { ...o, g: o.g * Math.max(0.3, 0.65 ** puts), wet: 0.6 }); };
    return {
        ...ears,
        hear(e, s, me) {
            if (!ears.on) return;
            const p = s.players[me], k = e.street ?? p?.street ?? 0, here = !p || k === p.street, st = s.streets[k], own = e.p === undefined || e.p === me ? 1 : s.players[e.p]?.street !== p?.street ? 0 : s.players[e.p].computer ? 0.22 : 0.5;
            if (e.what === 'night') { sung = 0; served = {}; play('open', { g: 0.3, wet: 0.35 }); }
            if (!here || !own) return;
            // (A computer that moves its things about by day is not heard at all: it would tick like a clock.)
            if (e.p !== undefined && e.p !== me && s.players[e.p].computer && ['bought', 'moved', 'sold', 'fresh', 'place'].includes(e.what)) return;
            const pan = st && e.x !== undefined ? (e.x / (st.parts * COLS) - 0.5) * 1.1 : 0;
            // (Whoever goes home full hums a note: a tune that wanders, higher as the night goes on; a great one three at once.)
            // (When many go at once one hears no more than one in seven frames: a tune, not a heap. No note is above the eighth: those are glass.)
            if (e.what === 'full') { const now = s.frame ?? st.t, great = GUESTS[e.kind].great; if (!great && Math.abs(now - hummed) < 7) return; hummed = now; const n = sung++, base = Math.min(4, Math.floor(4.9 * st.next / Math.max(1, st.queue.length))) + TUNE[(n * 5 + s.night * 3) % TUNE.length]; for (const j of great ? [0, 2, 4] : [0]) play('note' + Math.min(7, base + j), { g: 0.26, pan, wait: j * 0.07, wet: 0.45 }); }
            if (e.what === 'hungry' && e.out) { const now = s.frame ?? st.t; if (Math.abs(now - blown) > 6) for (let j = 0; j < Math.min(3, e.out); j++) play('out', { g: 0.42, pan: 0.5, wait: j * 0.16, wet: 0.5 }); blown = now; sung = 0; }
            if (e.what === 'coin' && e.owner === me) play('coin', { g: 0.14, pan });
            if (e.what === 'bun') play('bun', { g: 0.4 * own });
            if (e.what === 'bought' || e.what === 'moved') set(s, { g: 0.11 * own, rate: e.what === 'bought' ? 0.95 : 0.9 });
            if (e.what === 'sold') play('coin', { g: 0.28 * own });
            if (e.what === 'fresh') play('fresh', { g: 0.11 * own, rate: 0.9, wet: 0.6 });
            if (e.what === 'place') set(s, { g: 0.17 * own, rate: 0.85 });
            if (e.what === 'gong' && e.on) play('gong', { g: 0.4 * Math.max(0.5, own), wet: 0.4 });
            if (e.what === 'gave' && (e.p === me || e.to === me)) [2, 5].forEach((j, i) => play('note' + j, { g: 0.26, wait: i * 0.1, wet: 0.4 }));
            if (e.what === 'joined') [0, 2, 4].slice(0, e.level).forEach((j, i) => play('note' + (j + e.level), { g: 0.3 * own, wait: 0.1 + i * 0.09, wet: 0.4 }));
            if (e.what === 'lit') [0, 3, 5, 7].forEach((j, i) => play('note' + j, { g: 0.3, wait: 0.3 + i * 0.12, wet: 0.5 }));
            if (e.what === 'over') (s.won === false ? [4, 2, 0] : [0, 2, 3, 5, 7, 8]).forEach((j, i) => play('note' + j, { g: 0.32, wait: 0.3 + i * 0.16, wet: 0.5 }));
        },
        street(s, me) {
            // The evening goes on under it all, by day too.
            if (ears.on && (s.frame - eve >= 420 || s.frame < eve)) { eve = s.frame; ears.play('evening', SOUNDS.evening, { g: s.phase === NIGHT ? 0.03 : 0.022, wet: 0.2, tuned: true }); }
            if (s.phase !== NIGHT) return;
            const p = s.players[me], st = s.streets[p?.street ?? 0], now = `${s.runs} ${s.night}`;
            if (night !== now || st.t < t) { night = now; t = 0; served = {}; }
            // (However many serve at one moment, each taste is heard once, and again only a while after: the softer, the oftener it was.)
            if (ears.on) for (const o of st.stalls) {
                if (!(o.shot > t && o.shot <= st.t)) continue;
                const name = TASTE[STALLS[o.kind].taste], h = served[name] ||= { n: 0, at: -99 };
                if (st.t - h.at < 70 + 37 * ((h.n * 3 + STALLS[o.kind].taste) % 5)) continue;
                h.at = st.t; play(name, { g: (o.owner === me ? 0.048 : 0.026) * Math.max(0.4, 0.92 ** h.n++), pan: (o.col / (st.parts * COLS) - 0.5) * 1.1, rate: 0.86 + ((o.col * 5 + o.side * 3 + h.n * 2) % 7) * 0.05, wet: 0.8 });
            }
            t = st.t;
        },
    };
}
