// ask.js — questions about a folder of code from a command line, answered on stdout:
//
//   bro-headless --grant files,declared,spawn apps/codemap apps/codemap/ask.js -- --ask "what uses Store.save" --in ../shop
//   bro-headless --grant files,declared,spawn apps/codemap apps/codemap/ask.js -- --ask "what does a change to src/net touch" --json
//   bro-headless --grant files,declared,spawn apps/codemap apps/codemap/ask.js -- --in ../bro --impact HEAD~3..HEAD --log ../tests.log
//
// --impact tells what a change touches and which tests to run first: a commit, a range, '' for what is not
// committed, or the name of a function; --diff takes the change from a file. --log is a log of tests, or a folder of them, for how
// long they take; --beside a,b names the repositories to look in too, 'none' for no other, without it all that build against this one.
//
// --ask may be there several times, and so may --impact. --in is the folder, else the one the command is given in.
// --json gives one object for each question, a line each. --tests takes tests in like other code.
// What was read is kept, so that the next question is answered from what changed since. It ends
// with 1 when a question could not be answered.

import { Index } from '/lib/diagram/from-code/store.js';
import { Sources } from '/lib/diagram/from-code/sources.js';
import { answer, meant, QUESTIONS } from '/app/asks.js';
import { Atlas } from '/app/atlas.js';
import { Git, repoOf } from '/app/git.js';
import { History } from '/app/history.js';
import { impactText } from '/app/impact.js';
import { Impacts } from '/app/impacts.js';

const path = require('path'), at = (p) => path.resolve(bro.app.cwd || '.', p);

function parse(argv) {
    const o = { ask: [], impact: [], logs: [], beside: null, json: false, tests: false, folder: '' };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i], value = () => { if (argv[i + 1] === undefined) throw new Error(`${a} needs a value`); return argv[++i]; };
        if (a === '--ask') o.ask.push(value()); else if (a === '--in') o.folder = value(); else if (a === '--json') o.json = true; else if (a === '--tests') o.tests = true;
        else if (a === '--impact') o.impact.push(value()); else if (a === '--diff') o.impact.push(require('fs').readFileSync(at(value()), 'utf8')); else if (a === '--log') o.logs.push(at(value())); else if (a === '--beside') o.beside = value().split(',').filter((n) => n && n !== 'none');
        else throw new Error(`"${a}" is not known; there are --ask "question", --impact change, --diff file, --log file, --beside a,b, --in folder, --json, --tests`);
    }
    if (!o.ask.length && !o.impact.length) throw new Error(`What is asked? --ask "question", as: ${QUESTIONS.join('; ')}`);
    return o;
}

const put = (text) => process.stdout.write(text.endsWith('\n') ? text : `${text}\n`), json = scriptArgs.includes('--json');
const fail = (question, e) => put(json ? JSON.stringify({ question, error: e.message.replace(/^diagram: /, '') }) : `error: ${e.message.replace(/^diagram: /, '')}`);
let bad = false;

/** What changes touch; the code of all repositories is read once. */
async function impacts(o, dir) {
    const begun = Date.now(), since = () => `${Date.now() - begun} ms`, tell = (what) => console.log(`${what}, ${since()}`);
    let said = begun;
    const i = new Impacts(dir, { cacheDir: bro.app.cacheDir, logs: o.logs, beside: o.beside, tell, said: ({ done, of }) => { if (Date.now() - said > 2000) { said = Date.now(); tell(`${done} of ${of} files`); } } });
    await i.open();
    for (const change of o.impact) {
        const name = change.includes('\n') ? 'a diff' : change;
        try { const got = await i.of(change); put(json ? JSON.stringify(got) : impactText(got)); } catch (e) { fail(name, e); bad = true; }
        tell(`"${name}"`);
    }
    if (i.save()) tell('what was found out is kept');
}

try {
    const o = parse(scriptArgs), dir = at(o.folder || '.'), begun = Date.now();
    if (o.impact.length) await impacts(o, dir);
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
