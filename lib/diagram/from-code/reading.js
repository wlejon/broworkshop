// lib/diagram/from-code/reading.js — a Worker of store.js: it is given some files of a folder,
// { root, batch: [[path, time, size]] }, reads them, and answers with their lines as packed.js makes them.
// Told { end: true } it ends by itself: whoever ends it from outside waits until it has.

import { noRow, rowOf } from './packed.js';
import { LARGEST } from './sources.js';

const fs = require('fs');

self.onmessage = ({ data: { root, batch, end } }) => {
    if (end) { self.close(); return; }
    const rows = [], problems = [];
    for (const [path, time, size] of batch) {
        let text = '';
        try { if (size <= LARGEST) text = fs.readFileSync(`${root}/${path}`, 'utf8'); } catch { problems.push(`"${path}" could not be read.`); rows.push(noRow(path, time, size)); continue; }
        const { row, problem } = rowOf(path, text, time, size);
        rows.push(row);
        if (problem) problems.push(problem);
    }
    self.postMessage({ rows, problems, files: batch.length });
};
