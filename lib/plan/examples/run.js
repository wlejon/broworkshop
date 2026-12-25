// Solves the four examples and writes what comes out: a report, a picture, a workbook and, where there
// are dates, a calendar of each: run('out/plan', { time: 10 }).

import { chances, progress, save, say, solve } from '/lib/plan/index.js';
import { problem as kitchen, state } from './kitchen.js';
import { problem as clinic } from './clinic.js';
import { problem as school } from './school.js';
import { problem as deliveries } from './deliveries.js';

export const PROBLEMS = { kitchen, clinic, school, deliveries };

export function run(folder, { time = 10, only = Object.keys(PROBLEMS) } = {}) {
    require('fs').mkdirSync(folder, { recursive: true });
    const out = {};
    for (const name of only) {
        const problem = PROBLEMS[name], answer = out[name] = solve(problem, { time, seed: 1 }), more = {};
        console.log(say(answer));
        if (name === 'kitchen') { more.chance = chances(problem, answer, { runs: 1000 }); more.progress = progress(problem, answer, state, { time: 2 }); console.log(more.chance.say); console.log(more.progress.say); }
        save(`${folder}/${name}.pdf`, problem, answer, more); save(`${folder}/${name}.html`, problem, answer, more);
        for (const kind of ['png', 'xlsx', 'ics']) save(`${folder}/${name}.${kind}`, problem, answer);
    }
    return out;
}
