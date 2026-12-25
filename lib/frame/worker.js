// lib/frame/worker.js — a worker of parallel.js: a stretch of rows through the
// same loops the calling thread would run, or one whole step.

import { Column, openWords, packWords } from './column.js';
import { compiles, runSteps } from './compile.js';
import { doTask } from './execute.js';
import { tally } from './group.js';
import { serveWorker } from '../kit/worker-rpc.js';

const open = (list) => new Map(list.map(([k, c]) => [k, new Column(c.type, c.data, { dict: c.dict, day: c.day, nulls: c.nulls })]));
/** Notes the memory that may move with an answer: all but what is shared. */
const mover = () => { const transfer = new Set(); return { transfer, own: (a) => { if (!(a.buffer instanceof SharedArrayBuffer)) transfer.add(a.buffer); return a; } }; };

serveWorker({
    compiles: () => ({ type: 'compiles:ok', yes: compiles() }),
    steps({ columns, n, steps, need, lo, hi }) {
        const r = runSteps(open(columns), n, steps, new Set(need), lo, hi, false), { transfer, own } = mover();
        const out = [...r.columns].map(([k, c]) => [k, { type: c.type, data: own(c.data), dict: c.dict, day: c.day, nulls: c.nullCount }]);
        return { type: 'steps:ok', columns: out, idx: r.idx && own(r.idx), n: r.n, transfer: [...transfer] };
    },
    group({ columns, n, steps, keys, units, lo, hi }) {
        const s = tally(open(columns), n, steps, keys, units, lo, hi);
        return { type: 'group:ok', state: { N: s.N, F: s.F, slots: s.slots } };
    },
    whole({ task, sides, dicts }) {
        // A dictionary nobody reads is only as long as it should be, and known again in the answer.
        const words = dicts.map((d) => (d.words ? openWords(d.words) : new Array(d.length))), from = new Map(), { transfer, own } = mover();
        const [first, ...others] = sides.map((side, i) => ({ n: side.n, columns: new Map(side.columns.map(([k, c]) => {
            const column = new Column(c.type, c.data, { dict: c.dict === null ? null : words[c.dict], day: c.day, nulls: c.nulls });
            from.set(column, [i, k]);
            return [k, column];
        })) }));
        const r = doTask({ ...task, need: task.need && new Set(task.need), columns: first.columns, n: first.n, others });
        const out = [...r.columns].map(([k, c]) => {
            if (from.has(c)) return [k, { same: from.get(c) }];
            const dict = c.dict ? words.indexOf(c.dict) : -1;
            return [k, { type: c.type, data: own(c.data), dict: dict < 0 ? null : dict, words: c.dict && dict < 0 ? packWords(c.dict) : null, day: c.day, nulls: c.nullCount }];
        });
        return { type: 'whole:ok', columns: out, n: r.n, stats: r.stats, transfer: [...transfer] };
    },
});
