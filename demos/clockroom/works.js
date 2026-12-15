// works.js — what makes the clocks go: each beats in its own time, its
// pendulum swung and its wheels let on a tooth at a time, its hands told the
// hour of the day but for what it is fast or slow.
import { smooth } from "/lib/nature/noise.js";

const about = (node, a) => node.setRotation(0, 0, Math.sin(a / 2), Math.cos(a / 2));
const TURN = 2 * Math.PI;

/** How far on a wheel let go at the beat is, s (0 to 1) of the beat later: it drops, and is thrown back a little. */
const dropped = (s, beat) => { const t = s * beat / 0.055; return t >= 1 ? 1 : smooth(0, 0.6, t) * 1.09 - 0.09 * smooth(0.6, 1, t); };

/**
 * The clocks of the room. add(clock) has one go: { beat (s), off (s it is
 * fast by), lean (how far out of beat it is: its tock comes that part of a
 * beat late, and so the tick after it as much early), hour, minute, second (hands' nodes),
 * swings: [{ node, by (radians), still (its angle at rest) }], steps: [{
 * node, per (beats a turn), way (1 or -1), from }], at (where it is heard),
 * strikes, warn (minutes before it strikes that it gives warning), voice,
 * chime }.
 */
export function createWorks() {
    const clocks = [];
    let t = 0, was = null;
    const works = {
        clocks,
        /**
         * Told of each clock as it beats (clock, whether it is the tick or the
         * tock), as it gives warning that it will strike (clock, whether the
         * half), and as it strikes (clock, how many, whether the half).
         */
        onBeat: null, onWarn: null, onStrike: null,
        /** s that the works have gone. */
        get t() { return t; },
        add(clock) {
            // (Few clocks are set quite in beat.)
            clocks.push(Object.assign(clock, { n: -1, phase: clock.phase ?? (clocks.length * 0.618) % 1, lean: clock.lean ?? ((clocks.length * 0.381) % 1 - 0.5) * 0.08 }));
            return clock;
        },
        /** dt s on, the hour now `hour`, `still` while it is being turned rather than let run. */
        update(dt, hour, still) {
            t += dt;
            for (const c of clocks) {
                // A tick and its tock make a pair of beats, the one `lean` longer than the other.
                const b = t / c.beat + c.phase, pair = Math.floor(b / 2), u = b / 2 - pair, late = u >= 0.5 + c.lean / 2;
                const n = 2 * pair + (late ? 1 : 0), s = late ? (2 * u - 1 - c.lean) / (1 - c.lean) : 2 * u / (1 + c.lean);
                if (c.n >= 0 && n !== c.n && dt > 0) works.onBeat?.(c, n & 1);
                c.n = n;
                for (const { node, by, still: at = 0 } of c.swings ?? []) about(node, at + by * Math.sin(Math.PI * b));
                for (const { node, per, way, from = 0 } of c.steps ?? []) about(node, from + way * (n + dropped(s, c.beat)) / per * TURN);
                const h = hour + (c.off ?? 0) / 3600;
                // (The seconds go by its own beats, set to the hour's as near as a beat allows.)
                if (c.second) about(c.second, -TURN * (((n + dropped(s, c.beat)) * c.beat + (c.off ?? 0)) / 60 % 1));
                if (c.minute) about(c.minute, -TURN * (h % 1));
                if (c.hour) about(c.hour, -TURN * (h / 12 % 1));
                if (c.strikes && was !== null && !still) {
                    const before = was + (c.off ?? 0) / 3600, whole = Math.floor(h + 1e-9), half = Math.floor(h - 0.5 + 1e-9);
                    if (h > before && h - before < 0.2) {
                        if (whole > Math.floor(before + 1e-9)) works.onStrike?.(c, ((whole + 11) % 12) + 1, false);
                        else if (c.halves && half > Math.floor(before - 0.5 + 1e-9)) works.onStrike?.(c, 1, true);
                        const ahead = (c.warn ?? 4) / 60, crossed = (by) => Math.floor(h + ahead - by + 1e-9) > Math.floor(before + ahead - by + 1e-9);
                        if (crossed(0)) works.onWarn?.(c, false);
                        else if (c.halves && crossed(0.5)) works.onWarn?.(c, true);
                    }
                }
            }
            was = hour;
        },
    };
    return works;
}
