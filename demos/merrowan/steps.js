// steps.js — long work with the window drawn in between, so that what is made can be watched, and used, as it comes.
//
//   const run = steps(() => moving);                       // whether somebody is moving things: they come first
//   const all = await run(rivers(L), r => show(r));        // a generator run to its end; each thing it yields, as it comes
//   run.first(plan(town));                                 // before anything else: somebody is looking at it
//
// A generator says with each `yield` that it may be left there for a frame; it yields a thing when it has made one.
const frame = () => new Promise(requestAnimationFrame);

/** Milliseconds of work between two frames: most of the time while one only looks on, little while one moves the map. */
const WATCHED = 22, MOVED = 7;

export function steps(moving = () => false) {
    let since = performance.now(), working = 0; const ahead = [];
    const breath = async () => { if (performance.now() - since > (moving() ? MOVED : WATCHED)) { await frame(); since = performance.now(); } };
    const run = async (work, each = () => {}) => {
        working++;
        try {
            for (;;) {
                while (ahead.length) { if (ahead[0].next().done) ahead.shift(); await breath(); }
                const { value, done } = work.next(); if (done) return value; if (value !== undefined) each(value); await breath();
            }
        } finally { working--; }
    };
    run.first = work => { ahead.push(work); if (!working) run([].values()); };
    return run;
}
