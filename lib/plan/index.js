// lib/plan: projects, rosters, timetables, meetings, routes and packing. A problem is plain data
// with a `kind`; an answer is plain data that says how good it is and why it is as it is.
//
//   import { check, solve, save } from '/lib/plan/index.js';
//   const { problems } = check(problem);              // sentences; empty when it can be planned
//   const answer = solve(problem, { time: 5 });
//   console.log(answer.quality.sentence, answer.why);
//   save('plan.pdf', problem, answer);                // or .html .xlsx .ics .svg .png .json

import { workerClient } from '/lib/kit/worker-rpc.js';
import { PlanError } from './common.js';

export { KINDS, check, repair, solve } from './solve.js';
export { PlanError } from './common.js';
export { chances, progress, slip } from './project/project.js';
export { chanceFigure, gantt, valueFigure } from './project/gantt.js';
export { rosterPicture } from './roster/roster.js';
export { timetablePicture } from './timetable/timetable.js';
export { meetingsPicture } from './timetable/meetings.js';
export { routesPicture } from './routes/routes.js';
export { packingPicture } from './routes/pack.js';
export { draw, events, report, save, say, tables, workbook } from './output.js';

/**
 * Solves in a Worker; the page goes on meanwhile.
 * @param {Object} problem
 * @param {Object} [options] - as for `solve`, with `keep` to repair, and `signal`, an AbortSignal that ends it
 * @returns {Promise<Object>} the answer; rejects with a PlanError where the problem cannot be planned
 */
export async function solveAsync(problem, { onProgress, signal, network, ...options } = {}) {
    if (network) throw new PlanError(['A network stays on its own thread; give the problem a matrix, or use solve.']);
    if (signal && signal.aborted) throw signal.reason;
    const rpc = workerClient(new URL('./worker.js', import.meta.url), { type: 'module' });
    let stop = null;
    try {
        if (onProgress) rpc.on('progress', (m) => onProgress(m.state));
        const ended = new Promise((_, no) => { if (signal) { stop = () => no(signal.reason); signal.addEventListener('abort', stop); } });
        const reply = await Promise.race([rpc.request({ type: 'solve', problem, options }), ended]);
        if (reply.type === 'refused') throw new PlanError(reply.problems);
        return reply.answer;
    } finally {
        if (stop) signal.removeEventListener('abort', stop);
        // Requests still open are rejected by this, and nobody waits for them any more.
        rpc.worker.terminate();
    }
}
