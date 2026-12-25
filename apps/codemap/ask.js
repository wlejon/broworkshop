// ask.js — questions about a folder of code from a command line, answered on stdout:
//
//   bro-headless apps/codemap apps/codemap/ask.js -- --ask "what uses Store.save" --in ../shop
//   bro-headless apps/codemap apps/codemap/ask.js -- --ask "what does a change to src/net touch" --json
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
        const src = Sources.folder(dir.replace(/\\/g, '/')), index = new Index(src, bro.app.cacheDir).all(), atlas = new Atlas(src, { tests: o.tests });
        console.log(`${dir}: ${index.fresh} files read, ${index.known} known from before, ${Date.now() - begun} ms`);
        let history = null;
        if (asked.some((m) => m && m.git) && repoOf(dir)) try { const log = await new Git(dir).log(); if (log.length) history = new History(log); } catch (e) { console.log(`git: ${e.message}`); }
        o.ask.forEach((q, i) => {
            if (!asked[i]) return;
            try { const { text, ...data } = answer(atlas, q, history); put(json ? JSON.stringify(data) : text); } catch (e) { fail(q, e); bad = true; }
        });
        console.log(`answered after ${Date.now() - begun} ms`);
    }
} catch (e) { fail('', e); bad = true; }
if (bad) process.exit(1);
