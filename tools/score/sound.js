// Plays a performance as the worker makes it, a little ahead of itself, and says where it is.
import { workerClient } from '/lib/kit/worker-rpc.js';
import { audioContext } from '/lib/kit/audio.js';
import { RATE } from '/lib/score/piano.js';

const bare = ({ notes, pedal }) => ({ notes, pedal });    // what of a performance can be sent

export function player() {
    const rpc = workerClient('piano-worker.js', { type: 'module' }), small = workerClient('piano-worker.js', { type: 'module' });
    let run = null, touch = 0;
    const piece = (q, when, into) => { const ctx = audioContext(), b = ctx.createBuffer(2, q.l.length, RATE); b.copyToChannel(q.l, 0); b.copyToChannel(q.r, 1); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(when); into.push(s); return q.l.length / RATE; };
    const api = {
        /** Plays from a second on; `ended` once it is over by itself. */
        async play(played, from = 0, ended = null) {
            api.stop(); const me = run = { from, at: null, sources: [] }; await rpc.ready; await rpc.request({ type: 'start', played: bare(played), from }); let next = 0, first = true;
            while (run === me) {
                const q = await rpc.request({ type: 'next', seconds: first ? 0.8 : 2 }); if (run !== me) return; if (q.end) break;
                const ctx = audioContext(); if (first) { me.at = next = ctx.currentTime + 0.12; first = false; } else if (next < ctx.currentTime) { const late = ctx.currentTime + 0.05 - next; me.at += late; next += late; }
                next += piece(q, next, me.sources);
                while (run === me && next - audioContext().currentTime > 4) await new Promise((r) => setTimeout(r, 100));
            }
            while (run === me && audioContext().currentTime < next) await new Promise((r) => setTimeout(r, 50));
            if (run === me) { run = null; ended?.(); }
        },
        stop() { if (!run) return; for (const s of run.sources) { try { s.stop(); } catch { /* it is over */ } } run = null; },
        get playing() { return !!run; },
        /** The performance's second that is being heard; null before the first sound. */
        get time() { return run && run.at !== null ? Math.max(run.from, run.from + audioContext().currentTime - run.at) : null; },
        /** A note or chord by itself, as it is written down. */
        async note(keys, loud = 0.45) {
            if (run || !keys.length) return; const mine = ++touch; await small.ready; const played = { notes: keys.map((key) => ({ at: 0, long: 0.45, key, loud })), pedal: [] };
            await small.request({ type: 'start', played, from: 0 }); const q = await small.request({ type: 'next', seconds: 0.9 }); if (mine === touch && !run && !q.end) { for (const c of [q.l, q.r]) for (let i = 0; i < 9600; i++) c[c.length - 1 - i] *= i / 9600; piece(q, audioContext().currentTime + 0.01, []); }
        },
        whole: async (played) => { await rpc.ready; api.stop(); return rpc.request({ type: 'whole', played: bare(played) }); },
    };
    return api;
}
