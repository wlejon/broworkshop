// lib/plan/solve.js: any problem by its kind. This is all that the Worker loads.

import { PlanError, listed } from './common.js';
import { checkProject, solveProject } from './project/project.js';
import { checkRoster } from './roster/model.js';
import { solveRoster } from './roster/roster.js';
import { checkTimetable, solveTimetable } from './timetable/timetable.js';
import { checkMeetings, solveMeetings } from './timetable/meetings.js';
import { checkRoutes, solveRoutes, solveTour } from './routes/routes.js';
import { checkPacking, solvePacking } from './routes/pack.js';

const checkTour = (p) => (Array.isArray(p.stops) && p.stops.length ? { ok: true, problems: [], notes: [] } : { ok: false, problems: ['The tour has no stops.'], notes: [] });

export const KINDS = {
    project: { check: checkProject, solve: solveProject, keeps: true },
    roster: { check: checkRoster, solve: solveRoster, keeps: true },
    timetable: { check: checkTimetable, solve: solveTimetable, keeps: true },
    meetings: { check: checkMeetings, solve: solveMeetings, keeps: true },
    routes: { check: checkRoutes, solve: solveRoutes, keeps: true },
    tour: { check: checkTour, solve: solveTour, keeps: false },
    packing: { check: checkPacking, solve: solvePacking, keeps: true },
};

function kindOf(problem) {
    if (!problem || typeof problem !== 'object') throw new PlanError(['The problem is not an object.']);
    if (!Object.hasOwn(KINDS, problem.kind)) throw new PlanError([`The kind of the problem is '${problem.kind}'; it is one of ${listed(Object.keys(KINDS), 10)}.`]);
    return KINDS[problem.kind];
}

/** What is wrong with a problem: { ok, problems, notes }, both lists of sentences. */
export function check(problem) {
    try { return kindOf(problem).check(problem); } catch (e) { if (e instanceof PlanError) return { ok: false, problems: e.problems, notes: [] }; throw e; }
}

/** Solves a problem on this thread; options are { time, steps, seed, onProgress } and those of its kind. */
export const solve = (problem, options = {}) => kindOf(problem).solve(problem, options);

/** Solves a changed problem and keeps what it can of an answer that was given out. */
export function repair(problem, answer, options = {}) {
    const kind = kindOf(problem);
    if (!kind.keeps) throw new PlanError([`A ${problem.kind} is not repaired; solve it anew.`]);
    if (!answer || answer.kind !== problem.kind) throw new PlanError([`The answer to keep is of the kind '${answer && answer.kind}', and the problem is '${problem.kind}'.`]);
    return kind.solve(problem, { ...options, keep: answer });
}
