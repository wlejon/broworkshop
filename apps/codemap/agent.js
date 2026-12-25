// agent.js — the app's work as calls for an agent, `codemap.help()` first. They
// answer with text or plain data, and what they show is on the page too.

import { Agent } from '/lib/code/agent.js';
import { answer, QUESTIONS } from './asks.js';
import { explainText } from './explain.js';
import { circlesText, compareText, overviewText, touchText } from './report.js';
import { COLOURS } from './look.js';

export function agentOf(app) {
    const agent = new Agent({ ask: () => Promise.resolve(false) }), open = () => { if (!app.atlas) throw new Error('No folder is open: open(folder)'); return app.atlas; };
    const place = (l) => ({ id: l.id, at: `${l.file}:${l.line}`, ...(l.what ? { what: l.what } : {}), ...(l.count > 1 ? { count: l.count } : {}) });
    /** One thing: known to the pictures, or by its name alone. */
    const one = (name) => open().one(name);

    agent.define('open(folder)', 'Read a folder; answers what is in it.', (folder) => agent.job(`open ${folder}`, async () => { await app.openFolder(folder); await app.learned; return overviewText(app.overview); }));
    agent.define('overview()', 'The folder in numbers: the largest files, the most imported, imports that lead nowhere.', () => { open(); return overviewText(app.overview); });
    agent.define('show(view)', 'Show a picture and answer it in words. view: { kind: modules | classes | calls | targets | tables | states, within: folder, focus: thing, depth, way: in | out | both, max: boxes, packages, file and variable for states }.', (view = {}) => {
        const atlas = open(), v = { kind: atlas.kinds[0], ...view };
        if (v.focus) v.focus = atlas.symbols.find((s) => s.picture === v.kind && s.id === v.focus) ? v.focus : (atlas.symbols.find((s) => s.picture === v.kind && (s.name === v.focus || `${s.of}.${s.name}` === v.focus || s.id.endsWith(`/${v.focus}`))) || { id: v.focus }).id;
        if (!app.go(v)) throw new Error(app.status.text);
        return app.words();
    });
    agent.define('into(id)', 'Go into a box of the picture that is shown: a folder, or "n more".', (id) => { open(); if (!app.seen(id)) throw new Error(`No box is called "${id}"`); app.enter(id); return app.words(); });
    agent.define('back()', 'Back to the picture before.', () => { open(); app.back(); return app.words(); });
    agent.define('look({ colour, size, tests })', `Colour the boxes (${Object.keys(COLOURS).join(', ')}), size them by lines, take tests in.`, (change = {}) => { open(); if (change.colour && !COLOURS[change.colour]) throw new Error(`There is no colour "${change.colour}"`); app.look(change); return app.status.text; });
    agent.define('find(words, limit)', 'Files, functions, classes, methods, targets and tables whose names fit.', (words, limit = 20) => { open(); return app.finds(words, limit).map((t) => { const s = t.symbol || t.word; return { name: s.of || s.within ? `${s.of || s.within}.${s.name}` : s.name, kind: s.kind, at: `${s.file}:${s.line}`, ...(t.symbol ? { id: s.id } : {}) }; }); });
    agent.define('uses(name)', 'What uses a thing and what it uses, each with the place where that is written. A name the pictures do not know, as in Go, is answered by where it is written.', async (name) => {
        let s = null, why = null;
        try { s = one(name); } catch (e) { why = e; }
        if (s) { app.show(s); return { id: s.id, at: `${s.file}:${s.line}`, kind: s.kind, by: open().uses(s).map(place), of: open().needs(s).map(place) }; }
        if (!app.names) throw why;
        await app.names.whole();
        const [def] = app.names.definitions(name);
        if (!def) throw why;
        const w = await app.showWord(def);
        return { name, kind: def.kind, at: `${def.file}:${def.line}`, by: w.places.filter((p) => p.kind !== 'definition').map((p) => ({ at: `${p.file}:${p.line}`, in: p.in, what: p.kind })) };
    });
    agent.define('touches(name)', 'What a change to a file, function, class, target or table could reach, nearest first, the tests among it, and the files that are changed with it.', async (name) => {
        const s = one(name);
        await app.learned;
        if (!app.go({ kind: 'touch', of: s.id, picture: s.picture })) throw new Error(app.status.text);
        return touchText(app.touched, app.history ? app.history.together([s.file]).slice(0, 12) : []);
    });
    agent.define('explain(folder)', 'A folder or file in a page of words with places: where one comes in, what it gives to the rest, what it leans on, its tests. Without a name, all of it.', async (what = '') => { open(); await app.learned; return explainText(app.explain(what)); });
    agent.define('ask(question, { json })', `A question in plain words, answered in words, or as data with json: true. There are: ${QUESTIONS.join('; ')}.`, async (question, { json = false } = {}) => { open(); await app.learned; const { text, ...data } = answer(app.atlas, question, app.history); return json ? data : text; });
    agent.define('circles()', 'Circles of imports, each with the import that would end it.', () => { open(); return `${circlesText(app.breaks).join('\n')}\n`; });
    agent.define('compare(version, { folder })', 'What is new, gone and moved since a commit, branch or tag; with folder: true against another folder.', (version, options = {}) => agent.job(`compare with ${version}`, async () => compareText(await app.compareWith(version, options))));
    agent.define('history(name)', 'The commits that changed a file or folder, and what is changed with it.', async (name) => {
        const atlas = open();
        await app.learned;
        if (!app.history) throw new Error('There is no git history of this folder');
        const files = atlas.src.has(name) ? [name] : atlas.among(name.replace(/\/+$/, ''));
        if (!files.length) throw new Error(`There is no file or folder "${name}"`);
        return { commits: app.history.commitsOf(files).slice(0, 30).map((c) => ({ commit: c.hash.slice(0, 10), when: new Date(c.time).toISOString().slice(0, 10), by: c.author, subject: c.subject })), together: app.history.together(files).map(({ path, both, of }) => ({ path, both, of })) };
    });
    agent.define('words()', 'The picture that is shown, in words, with places in the code.', () => { open(); return app.words(); });
    agent.define('faults()', 'What is wrong with the picture itself, as data: overlaps, crossings, clipped names.', () => { open(); const c = app.d.check(); return c.text || c; });
    agent.define('save(path, { theme, scale })', 'Save the picture as .svg, .png, .pdf, or .md for its words. theme: light (or dark).', (file, options = {}) => { open(); return app.save(file, options); });
    return agent.calls;
}
