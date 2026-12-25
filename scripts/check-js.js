// check-js.js — the problems that Code finds in JavaScript (lib/code/js/service/), for a whole folder, as lines
// `file:line:column: message`. With --hints also what is not used. Run by bro-headless from this folder:
//
//   bro-headless --no-gpu --grant files apps/code scripts/check-js.js -- [folder] [--hints] [part of a path]

import { disk, docsFiles, docsFolder } from '/lib/code/js/service/disk.js';
import { globalsOf, HINT, problems } from '/lib/code/js/service/problems.js';
import { describe, moduleNames } from '/lib/code/js/service/runtime.js';
import { slashes, Workspace } from '/lib/code/js/service/workspace.js';
import { World } from '/lib/code/js/service/world.js';

const path = require('path'), words = scriptArgs.filter((a) => a !== '--hints'), hints = words.length < scriptArgs.length;
const root = slashes(path.resolve(words[0] || '.')), part = words[1] || '', start = perf.now();

let list = null, failed = null;
bro.search.files(root, { ignore: true, requireGit: false, maxResults: 200000 }).then((all) => { list = all; }, (e) => { failed = e; });
waitUntil(() => list || failed);
if (failed) throw failed;

const ws = new Workspace({ host: disk, root, builtins: moduleNames() }), world = new World([describe()]), docs = docsFolder(process.execPath, root);
if (docs) for (const file of docsFiles(docs)) world.learn(file, disk.read(file) || '');
ws.setFiles(list.map((f) => (path.isAbsolute(f) ? f : `${root}/${f}`)));
ws.watched = true;

const globals = new Set(), counts = {};
for (const p of ws.scripts) { const f = ws.file(p); if (f) for (const g of globalsOf(f)) globals.add(g); }
let files = 0;
for (const p of ws.scripts) {
    const f = p.includes(part) && ws.file(p);
    if (!f) continue;
    files++;
    for (const d of problems(f, { ws, world, defines: (name) => globals.has(name) })) {
        counts[d.code] = (counts[d.code] || 0) + 1;
        if (hints || d.severity < HINT) { const { line, character } = f.at(d.start); console.log(`${p.slice(root.length + 1)}:${line + 1}:${character + 1}: ${d.message}`); }
    }
    ws.sweep();
}
console.log(`${files} files in ${((perf.now() - start) / 1000).toFixed(1)} s: ${Object.entries(counts).map(([code, n]) => `${n} ${code}`).join(', ') || 'nothing found'}`);
