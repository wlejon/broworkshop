// ask.js — questions about a folder of code from a command line, answered on stdout:
//
//   bro-headless --grant files,declared,spawn apps/codemap apps/codemap/ask.js -- --ask "what uses Store.save" --in ../shop
//   bro-headless --grant files,declared,spawn apps/codemap apps/codemap/ask.js -- --ask "what does a change to src/net touch" --json
//
// --ask may be there several times. --in is the folder, else the one the command is given in.
// --json gives one object for each question, a line each. --tests takes tests in like other code.
// What was read is kept, so that the next question is answered from what changed since. It ends
// with 1 when a question could not be answered.

import { Index } from '/lib/diagram/from-code/store.js';
import { Sources } from '/lib/diagram/from-code/sources.js';
import { answer, meant, QUESTIONS } from '/app/asks.js';
import { Atlas } from '/app/atlas.js';
import { Git, repoOf } from '/app/git.js';
import { History } from '/app/history.js';

const path = require('path');

function parse(argv) {
    const o = { ask: [], json: false, tests: false, folder: '' };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i], value = () => { if (argv[i + 1] === undefined) throw new Error(`${a} needs a value`); return argv[++i]; };
        if (a === '--ask') o.ask.push(value()); else if (a === '--in') o.folder = value(); else if (a === '--json') o.json = true; else if (a === '--tests') o.tests = true;
        else throw new Error(`"${a}" is not known; there are --ask "question", --in folder, --json, --tests`);
    }
    if (!o.ask.length) throw new Error(`What is asked? --ask "question", as: ${QUESTIONS.join('; ')}`);
    return o;
}

const put = (text) => process.stdout.write(text.endsWith('\n') ? text : `${text}\n`), json = scriptArgs.includes('--json');
const fail = (question, e) => put(json ? JSON.stringify({ question, error: e.message.replace(/^diagram: /, '') }) : `error: ${e.message.replace(/^diagram: /, '')}`);
let bad = false;

try {
    const o = parse(scriptArgs), dir = path.resolve(bro.app.cwd || '.', o.folder || '.'), begun = Date.now();
    // One that is not understood is said before thousands of files are read.
    const asked = o.ask.map((q) => { try { return meant(q); } catch (e) { fail(q, e); bad = true; return null; } });
    if (asked.some(Boolean)) {
        const src = Sources.folder(dir.replace(/\\/g, '/')), index = new Index(src, bro.app.cacheDir), since = () => `${Date.now() - begun} ms`;
        console.log(`${dir}: ${src.files.size} files found, ${since()}`);
        // Git is at work while the files are read.
        const log = asked.some((m) => m && m.git) && repoOf(dir) ? new Git(dir).log({ keep: bro.app.cacheDir }).catch((e) => { console.log(`git: ${e.message}`); return []; }) : [];
        let said = begun;
        for await (const { done, of } of index.read()) if (Date.now() - said > 2000) { said = Date.now(); console.log(`${done} of ${of} files, ${since()}`); }
        console.log(`${index.fresh} files read, ${index.known} known from before, ${since()}`);
        if (src.leftOut()) console.log(src.leftOut());
        for (const n of src.notes.slice(0, 10)) console.log(n);
        const commits = await log, history = commits.length ? new History(commits) : null, atlas = new Atlas(src, { tests: o.tests, brief: true });
        if (history) console.log(`${commits.length} commits, ${since()}`);
        o.ask.forEach((q, i) => {
            if (!asked[i]) return;
            try { const { text, ...data } = answer(atlas, q, history); put(json ? JSON.stringify(data) : text); } catch (e) { fail(q, e); bad = true; }
            console.log(`"${q}" after ${since()}`);
        });
        if (atlas.save()) console.log(`what was found out is kept, ${since()}`);
    }
} catch (e) { fail('', e); bad = true; }
if (bad) process.exit(1);
