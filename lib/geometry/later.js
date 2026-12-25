// lib/geometry/later.js: verdicts worked out by a worker, so that the page never waits for a proof.
//
// Where the free points stand changes no verdict, so those of a figure are kept, and dragging it proves nothing again.

import { workerClient } from '../kit/worker-rpc.js';

const LONGEST = 20000, KEPT = 60;   // ms for one claim; figures remembered
const known = new Map(), queue = [];
let client = null, busy = false;

/** Ends the worker; the next claim starts another. */
export function closeProver() { if (client) client.terminate(); client = null; }

function ask(job) {
    if (!client) client = workerClient(new URL('./prove_worker.js', import.meta.url), { type: 'module' });
    const mine = client, began = Date.now();
    let timer;
    // By the clock on the wall: in a headless run a page's timers go faster than the worker does.
    const late = new Promise((done) => { timer = setInterval(() => { if (Date.now() - began < LONGEST) return; done(`no proof was found in ${LONGEST / 1000} seconds`); if (client === mine) closeProver(); }, 250); });
    return Promise.race([mine.request(job).then((r) => r.verdict, (error) => error.message), late]).finally(() => clearInterval(timer));
}
async function work() {
    if (busy) return;
    busy = true;
    while (queue.length) {
        const { entry, index, job } = queue.shift(), claim = entry.claims[index], got = await ask(job);
        entry.claims[index] = typeof got === 'string' ? { ...claim, verdict: 'not decided', how: got } : { ...got, steps: got.steps ? () => got.steps : undefined };
        if (--entry.left === 0) entry.finish();
        for (const f of [...entry.watchers]) f();
    }
    busy = false;
}

/**
 * The verdicts on a figure's claims: { claims, done, watch(f) }. `claims` is as proveAll gives them, except that the
 * verdict is 'checking' until it is there; `done` is a promise of all, and f is called after each (watch gives back
 * what ends that).
 */
export function verdicts(g) {
    const key = g.signature();
    let entry = known.get(key);
    if (entry) return entry;
    const watchers = new Set();
    entry = { claims: g.claims.map(({ relation }) => ({ text: relation.text, says: relation.says, verdict: 'checking', how: 'the proof is being looked for' })), left: g.claims.length, watchers, watch(f) { watchers.add(f); return () => watchers.delete(f); } };
    entry.done = new Promise((finish) => { entry.finish = finish; });
    if (known.size >= KEPT) known.delete(known.keys().next().value);
    known.set(key, entry);
    if (!entry.left) entry.finish();
    const source = g.source ?? g.toString(), values = { ...g.values };
    g.claims.forEach((_, index) => queue.push({ entry, index, job: { type: 'prove', source, values, index } }));
    work();
    return entry;
}
