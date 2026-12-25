// write.js: the three houses of houses.js as files.
//
// Run: bro-headless --grant files,declared lib-tests lib/building/examples/write.js -- <folder>

import { run } from '/lib/building/examples/houses.js';

const [folder] = scriptArgs;
if (!folder) throw new Error('say a folder: -- <folder>');
require('fs').mkdirSync(folder, { recursive: true });
for (const path of run(folder)) console.log(path);
