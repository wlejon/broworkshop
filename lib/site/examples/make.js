// make.js — builds the examples, says what the judge finds in them, and
// writes them as folders that open from the disk.
// Run (from the repo root): bro-headless lib-tests lib/site/examples/make.js

import { judge, writeSite } from '/lib/site/index.js';
import { bakery } from '/lib/site/examples/bakery.js';
import { manual } from '/lib/site/examples/manual.js';
import { personal } from '/lib/site/examples/personal.js';
import { club } from '/lib/site/examples/club.js';

const out = require('path').join(require('os').tmpdir(), 'bro-sites');
for (const [name, make] of Object.entries({ bakery, manual, personal, club })) {
    const report = await judge(make());
    console.log(report.text);
    const dir = require('path').join(out, name), { written, removed, kept } = writeSite(make({ relative: true }).build(), dir);
    console.log(`${dir}: ${written.length} files written, ${kept} as they were, ${removed.length} taken away\n`);
}
