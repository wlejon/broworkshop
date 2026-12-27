// steps.js — long work with the window drawn in between, so that what is made can be watched, and used, as it comes.
//
//   import { steps, whole } from '/lib/kit/steps.js';
//   const run = steps(() => moving);                       // whether somebody is moving things: they come first
//   const all = await run(rivers(L), r => show(r));        // a generator run to its end; each thing it yields, as it comes
//   run.first(plan(town));                                 // before anything else: somebody is looking at it
//   const same = whole(rivers(L));                         // all of it now, for a test or where nobody waits
//
// A generator says with each `yield` that it may be left there for a frame; it yields a thing when it has made one. Several
// may be run at once: they share the time there is. An app that opens like this has `"splash": false` in its bro.json, or
// bro's own splash stands before what is to be seen; and what its page shows first is plain HTML, there before any script.
const frame = () => new Promise(requestAnimationFrame);

/** Milliseconds of work between two frames: most of the time while one only looks on, little while one moves something. */
const WATCHED = 22, MOVED = 7;

/** Runs a generator to its end at once. */
export function whole(work) { for (;;) { const { value, done } = work.next(); if (done) return value; } }

export function steps(moving = () => false) {
    let since = null, resting = null, working = 0; const ahead = [];
    const rest = () => resting ??= frame().then(() => { resting = null; since = performance.now(); });
    const breath = async () => { if (performance.now() - since > (moving() ? MOVED : WATCHED)) await rest(); };
    const run = async (work, each = () => {}) => {
        if (!working++) since = performance.now();
        try {
            for (;;) {
                while (ahead.length) { const now = ahead[0]; if (now.next().done) ahead.splice(ahead.indexOf(now), 1); await breath(); }
                const { value, done } = work.next(); if (done) return value; if (value !== undefined) each(value); await breath();
            }
        } finally { working--; }
    };
    run.first = work => { ahead.push(work); if (!working) run([].values()); };
    return run;
}
