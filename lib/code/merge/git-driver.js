// git-driver.js — the merge by structure for git on a command line. Once for a user, with the real path:
//
//   git config --global merge.structure.name "by structure"
//   git config --global merge.structure.driver "bronze run D:/broworkshop/lib/code/merge/git-driver.js -- %O %A %B %P"
//
// and in a repository's .gitattributes, or .git/info/attributes for oneself alone:
//
//   *.js   merge=structure
//   *.json merge=structure
//
// Merges, rebases, cherry-picks and stash pop go through it then. What it says of conflicts is on stderr.

import { drive } from './driver.js';

Bronze.exit(drive(Bronze.args.slice(), { read: (file) => Bronze.fs.readText(file), write: (file, text) => Bronze.fs.writeText(file, text), say: (line) => console.error(line) }));
