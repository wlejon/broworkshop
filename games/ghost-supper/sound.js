// sound.js — what one hears on the street: every taste serves with a sound of its own, soft,
// for there are many; guests who go home full hum a note, and a lantern goes out with a breath.
import { make, ring, modes, breath, many, clink, dice, createEars } from "/lib/together/sound.js";
import { STALLS, GUESTS, COLS } from "./stalls.js";

/** Five notes that go together, over two octaves: a long night climbs them. */
const STEPS = [0, 2, 5, 7, 9, 12, 14, 17, 19, 21], note = (n) => 196 * 2 ** (STEPS[n % STEPS.length] / 12);
/** Wood: several tones that do not go together, and die at once. */
const wood = (out, hz, loud, from = 0) => { modes(out, hz, [[1, 0.6 * loud, 0.035], [2.7, 0.25 * loud, 0.018], [4.9, 0.1 * loud, 0.01]], { from, rise: 0.0015 }); };

export const SOUNDS = {
    /** Broth: a ladle that empties into a bowl. */
    broth: () => make(0.5, (out) => { const r = dice(5); breath(out, 3, 520, 0.7, (t) => 0.35 * Math.min(1, t / 0.05) * Math.exp(-t * 13)); for (let k = 0; k < 6; k++) ring(out, 330 + 190 * (r() + 1), 0.16, 0.022, { from: 0.03 + k * 0.035, rise: 0.006, bend: -0.25 }); }),
    /** Grill: fat on coals. */
    grill: () => make(0.7, (out) => { breath(out, 7, 1500, 1, (t) => 0.2 * Math.min(1, t / 0.07) * Math.exp(-t * 8)); breath(out, 9, 620, 0.9, (t) => 0.3 * Math.min(1, t / 0.07) * Math.exp(-t * 9)); many(11, 9, 0.45, (from, one) => ring(out, 500 + 500 * one(), 0.05 * one(), 0.007, { from, rise: 0.003 }), 1.4); }),
    /** Sweet: a wooden spoon on a board. */
    sweet: () => make(0.3, (out) => { wood(out, 410, 0.7); wood(out, 520, 0.4, 0.075); breath(out, 13, 700, 0.9, (t) => 0.2 * Math.exp(-t * 60)); }),
    /** Tea: a cup set down on a cup. */
    tea: () => make(0.4, (out) => { modes(out, 690, [[1, 0.3, 0.05], [2.3, 0.14, 0.03], [3.7, 0.05, 0.016]], { rise: 0.002 }); modes(out, 820, [[1, 0.16, 0.04], [2.41, 0.07, 0.022]], { from: 0.07, rise: 0.002 }); breath(out, 17, 500, 0.9, (t) => 0.2 * Math.exp(-t * 55)); }),
    /** A bun that is caught. */
    bun: () => make(0.25, (out) => { ring(out, 170, 0.5, 0.03, { bend: 0.4, rise: 0.003 }); breath(out, 19, 420, 0.9, (t) => 0.5 * Math.exp(-t * 45)); }),
    /** A lantern is blown out: a breath, and the paper settles. */
    out: () => make(1.1, (out) => { breath(out, 23, 380, 0.7, (t) => 0.55 * Math.sin(Math.PI * Math.min(1, t / 0.5)) ** 2); modes(out, 294, [[1, 0.3, 0.22], [2.01, 0.06, 0.1]], { from: 0.16, rise: 0.02 }); modes(out, 220, [[1, 0.34, 0.3], [2.01, 0.06, 0.12]], { from: 0.38, rise: 0.02 }); }),
    coin: () => make(0.25, (out) => { const r = dice(31), one = () => (r() + 1) / 2; clink(out, 0, 0.6, one); clink(out, 0.06, 0.4, one); breath(out, 37, 420, 0.9, (t) => 0.3 * Math.exp(-t * 80)); }),
    /** A stall is set down: four wooden feet. */
    place: () => make(0.4, (out) => { [0, 0.03, 0.075].forEach((from, k) => wood(out, 190 + 34 * k, 0.8 - 0.2 * k, from)); ring(out, 84, 0.45, 0.05, { bend: 0.4, rise: 0.003 }); breath(out, 41, 300, 0.9, (t) => 0.5 * Math.exp(-t * 45)); }),
    fresh: () => make(0.45, (out) => { for (let k = 0; k < 5; k++) wood(out, 360 + 46 * ((k * 3) % 5), 0.5, k * 0.055); breath(out, 43, 800, 0.9, (t) => 0.16 * Math.exp(-t * 9)); }),
    /** The gong: deep, struck softly, and long. */
    gong: () => make(2.4, (out) => { modes(out, 165, [[1, 0.42, 0.75], [1.483, 0.24, 0.55], [2.02, 0.34, 0.5], [2.74, 0.24, 0.36], [3.46, 0.15, 0.25], [4.3, 0.09, 0.16]], { rise: 0.012 }); breath(out, 47, 380, 0.8, (t) => 0.25 * Math.exp(-t * 18)); }),
    /** The shutters go up. */
    open: () => make(0.9, (out) => { [0, 0.09, 0.17, 0.24, 0.3].forEach((from, k) => wood(out, 230 + 24 * k, 0.6, from)); breath(out, 53, 340, 0.9, (t) => 0.3 * Math.sin(Math.PI * Math.min(1, t / 0.4))); }),
};
/** A wooden bar with a little air about it. */
for (let k = 0; k < STEPS.length; k++) SOUNDS['note' + k] = () => make(1.1, (out) => { modes(out, note(k), [[1, 0.5, 0.26], [1.004, 0.18, 0.3], [2, 0.08, 0.12], [3.93, 0.06, 0.045]], { rise: 0.005 }); breath(out, 59 + k, note(k) * 2, 0.5, (t) => 0.05 * Math.min(1, t / 0.03) * Math.exp(-t * 7)); });
const TASTE = ['broth', 'grill', 'sweet', 'tea'];

/** `hear(e, state, me)`: something has happened. `street(state, me)`: every frame, for what the stalls on one's street serve. */
export function createSound(loud) {
    const ears = createEars({ loud, tail: 1.5, dark: 0.45 }), play = (name, o) => ears.play(name, SOUNDS[name], { tuned: name.startsWith('note'), ...o });
    let night = '', t = 0, sung = 0, served = {}, blown = -99;
    return {
        ...ears,
        hear(e, s, me) {
            if (!ears.on) return;
            const p = s.players[me], k = e.street ?? p?.street ?? 0, here = !p || k === p.street, st = s.streets[k], own = e.p === undefined || e.p === me ? 1 : s.players[e.p]?.street !== p?.street ? 0 : s.players[e.p].computer ? 0.22 : 0.5;
            if (e.what === 'night') { sung = 0; served = {}; play('open', { g: 0.3, wet: 0.35 }); }
            if (!here || !own) return;
            const pan = st && e.x !== undefined ? (e.x / (st.parts * COLS) - 0.5) * 1.1 : 0;
            // (Each that goes home full is a step higher, a great one three at once.)
            if (e.what === 'full') { const n = sung++; for (const j of GUESTS[e.kind].great ? [0, 2, 4] : [0]) play('note' + ((n % 8) + j) % 10, { g: 0.26, pan, wait: j * 0.07, wet: 0.45 }); }
            if (e.what === 'hungry' && e.out) { const now = s.frame ?? st.t; if (Math.abs(now - blown) > 6) for (let j = 0; j < Math.min(3, e.out); j++) play('out', { g: 0.42, pan: 0.5, wait: j * 0.16, wet: 0.5 }); blown = now; sung = 0; }
            if (e.what === 'coin' && e.owner === me) play('coin', { g: 0.14, pan });
            if (e.what === 'bun') play('bun', { g: 0.4 * own });
            if (e.what === 'bought' || e.what === 'moved') play('place', { g: 0.28 * own, rate: e.what === 'bought' ? 1.25 : 1.1, wet: 0.4 });
            if (e.what === 'sold') play('coin', { g: 0.28 * own });
            if (e.what === 'fresh') play('fresh', { g: 0.22 * own });
            if (e.what === 'place') play('place', { g: 0.4 * own, rate: 0.85 });
            if (e.what === 'gong' && e.on) play('gong', { g: 0.4 * Math.max(0.5, own), wet: 0.4 });
            if (e.what === 'gave' && (e.p === me || e.to === me)) [2, 5].forEach((j, i) => play('note' + j, { g: 0.26, wait: i * 0.1, wet: 0.4 }));
            if (e.what === 'joined') [0, 2, 4].slice(0, e.level).forEach((j, i) => play('note' + (j + e.level), { g: 0.3 * own, wait: 0.1 + i * 0.09, wet: 0.4 }));
            if (e.what === 'lit') [0, 3, 5, 7].forEach((j, i) => play('note' + j, { g: 0.3, wait: 0.3 + i * 0.12, wet: 0.5 }));
            if (e.what === 'over') (s.won === false ? [4, 2, 0] : [0, 2, 3, 5, 7, 8]).forEach((j, i) => play('note' + j, { g: 0.32, wait: 0.3 + i * 0.16, wet: 0.5 }));
        },
        street(s, me) {
            const p = s.players[me], st = s.streets[p?.street ?? 0], now = `${s.runs} ${s.night}`;
            if (night !== now || st.t < t) { night = now; t = 0; served = {}; }
            // (However many serve at one moment, each taste is heard once, and again only a while after: the softer, the oftener it was.)
            if (ears.on) for (const o of st.stalls) {
                if (!(o.shot > t && o.shot <= st.t)) continue;
                const name = TASTE[STALLS[o.kind].taste], h = served[name] ||= { n: 0, at: -99 };
                if (st.t - h.at < 44 + 9 * (h.n % 3)) continue;
                h.at = st.t; play(name, { g: (o.owner === me ? 0.12 : 0.065) * Math.max(0.4, 0.92 ** h.n++), pan: (o.col / (st.parts * COLS) - 0.5) * 1.1, rate: 0.9 + ((o.col * 5 + o.side * 3) % 7) * 0.04, wet: 0.5 });
            }
            t = st.t;
        },
    };
}
