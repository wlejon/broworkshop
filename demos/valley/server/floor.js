// floor.js — one mind for two things: the work it is at, and whoever speaks to
// it meanwhile. What is said has the floor: the work rests for it, and goes on
// from the very word it was at.

/**
 * Over `stream`, a provider for lib/kit/agent.js that knows opts.pause
 * (lib/kit/agent-qwen4.js; one that does not is waited for). Both are called
 * as it is:
 *   work(context, opts, emit)  one at a time; rests while there is talk
 *   talk(context, opts)        as soon as the model is free of the work
 */
export function createFloor(stream) {
    let run = null, talks = 0;
    const resting = [], quiet = () => new Promise((yes) => resting.push(yes));
    return {
        async work(context, opts, emit) {
            while (talks) await quiet();
            const mine = run = { hold: null, rested: null };
            mine.over = new Promise((yes) => { mine.end = yes; });
            const pause = { holds(hold) { mine.hold = hold; }, rest() { mine.rested?.(); return quiet(); } };
            try { return await stream(context, { ...opts, pause }, emit); }
            finally { run = null; mine.end(); }
        },
        async talk(context, opts) {
            talks++;
            try {
                if (run) {
                    const { over, hold } = run, rest = new Promise((yes) => { run.rested = yes; });
                    hold?.();
                    await Promise.race([over, rest]);
                }
                return await stream(context, opts, () => {});
            } finally { if (!--talks) for (const yes of resting.splice(0)) yes(); }
        },
    };
}
