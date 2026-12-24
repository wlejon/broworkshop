// The piano, off the page's thread: a performance begun, and then its sound a piece at a time.
import { serveWorker } from '/lib/kit/worker-rpc.js';
import { pianist, piano } from '/lib/score/piano.js';
let going = null;
serveWorker({
    start({ played, from }) { going = pianist(played, { from }); return { length: going.length }; },
    next({ seconds }) { const q = going?.next(seconds); return q ? { l: q[0], r: q[1], transfer: [q[0].buffer, q[1].buffer] } : { end: true }; },
    whole({ played }) { const [l, r] = piano(played); return { l, r, transfer: [l.buffer, r.buffer] }; },
});
