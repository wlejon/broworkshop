// agent.js — the app's work as calls for an agent, `codemap.help()` first. Each is a promise of
// text or plain data, and what it shows is on the page too.

import { Agent } from '/lib/code/agent.js';
import { QUESTIONS } from './asks.js';
import { COLOURS } from './history.js';

export function agentOf(app) {
    const agent = new Agent({ ask: () => Promise.resolve(false) }), open = () => { if (!app.desk) throw new Error('No folder is open: open(folder)'); return app.desk; };
    /** Goes to a view, or says why that cannot be. */
    const go = async (view) => { const there = await app.go(view); if (!there) throw new Error(there === null ? 'Another picture was asked for meanwhile' : app.status.text); };

    agent.define('open(folder)', 'Read a folder; answers what is in it.', (folder) => agent.job(`open ${folder}`, async () => { await app.openFolder(folder); await app.learned; return open().ask('told', 'overview'); }));
    agent.define('overview()', 'The folder in numbers: the largest files, the most imported, imports that lead nowhere.', async () => open().ask('told', 'overview'));
    agent.define('show(view)', 'Show a picture and answer it in words. view: { kind: modules | classes | calls | targets | tables | states, within: folder, focus: thing, depth, way: in | out | both, max: boxes, packages, file and variable for states }.', async (view = {}) => { await go(await open().ask('view', view)); return app.words(); });
    agent.define('into(id)', 'Go into a box of the picture that is shown: a folder, or "n more".', async (id) => { open(); if (!app.seen(id)) throw new Error(`No box is called "${id}"`); await app.enter(id); return app.words(); });
    agent.define('back()', 'Back to the picture before.', async () => { open(); await app.back(); return app.words(); });
    agent.define('look({ colour, size, tests })', `Colour the boxes (${Object.keys(COLOURS).join(', ')}), size them by lines, take tests in.`, async (change = {}) => { open(); if (change.colour && !COLOURS[change.colour]) throw new Error(`There is no colour "${change.colour}"`); await app.look(change); return app.status.text; });
    agent.define('find(words, limit)', 'Files, functions, classes, methods, targets and tables whose names fit.', async (words, limit = 20) => { open(); return (await app.finds(words, limit)).map((t) => { const s = t.symbol || t.word; return { name: s.of || s.within ? `${s.of || s.within}.${s.name}` : s.name, kind: s.kind, at: `${s.file}:${s.line}`, ...(t.symbol ? { id: s.id } : {}) }; }); });
    agent.define('uses(name)', 'What uses a thing and what it uses, each with the place where that is written. A name the pictures do not know, as in Go, is answered by where it is written.', async (name) => {
        let got = null, why = null;
        try { got = await open().ask('uses', name); } catch (e) { why = e; }
        if (got) { const { thing: s, by, of } = got; await app.showThing(s); return { id: s.id, at: `${s.file}:${s.line}`, kind: s.kind, by, of }; }
        if (!app.names) throw why;
        await app.names.whole();
        const [def] = app.names.definitions(name);
        if (!def) throw why;
        const w = await app.showWord(def);
        if (!w) throw new Error('Another folder was opened meanwhile');
        return { name, kind: def.kind, at: `${def.file}:${def.line}`, by: w.places.filter((p) => p.kind !== 'definition').map((p) => ({ at: `${p.file}:${p.line}`, in: p.in, what: p.kind })) };
    });
    agent.define('touches(name)', 'What a change to a file, function, class, target or table could reach, nearest first, the tests among it, and the files that are changed with it.', async (name) => {
        const s = await open().ask('one', name);
        await app.learned;
        await go({ kind: 'touch', of: s.id, picture: s.picture });
        return open().ask('reach', app.picture.at);
    });
    agent.define('impact(change, { json, logs, beside })', 'For before a change and after it: which functions, tests, documents and other repositories it touches, how surely, which tests to run first, and what no test covers. change: a commit, "a..b", "" for what is not committed, the text of a diff, or names of functions with commas. logs: files with the output of tests/run_tests.sh, for how long tests take; beside: the repositories to look in too.', (change = '', { json = false, ...options } = {}) => agent.job(`impact of ${change.includes('\n') ? 'a diff' : change || 'what is not committed'}`, async () => { open(); const got = await app.impactOf(change, options); return json ? got.data : got.text; }));
    agent.define('explain(folder)', 'A folder or file in a page of words with places: where one comes in, what it gives to the rest, what it leans on, its tests. Without a name, all of it.', async (what = '') => { open(); await app.learned; return app.explain(what); });
    agent.define('ask(question, { json })', `A question in plain words, answered in words, or as data with json: true. There are: ${QUESTIONS.join('; ')}.`, async (question, { json = false } = {}) => { open(); await app.learned; return open().ask('answer', question, json); });
    agent.define('circles()', 'Circles of imports, each with the import that would end it.', async () => open().ask('told', 'circles'));
    agent.define('compare(version, { folder })', 'What is new, gone and moved since a commit, branch or tag; with folder: true against another folder.', (version, options = {}) => agent.job(`compare with ${version}`, () => app.compareWith(version, options)));
    agent.define('history(name)', 'The commits that changed a file or folder, and what is changed with it.', async (name) => { open(); await app.learned; return open().ask('changes', name); });
    agent.define('words()', 'The picture that is shown, in words, with places in the code.', async () => { open(); return app.words(); });
    agent.define('faults()', 'What is wrong with the picture itself, a line for each: overlaps, crossings, clipped names.', async () => { const desk = open(); if (!app.d) throw new Error('There is no picture'); return desk.ask('faults', app.d.laid()); });
    agent.define('save(path, { theme, scale })', 'Save the picture as .svg, .png, .pdf, or .md for its words. theme: light (or dark).', async (file, options = {}) => { open(); return app.save(file, options); });
    return agent.calls;
}
