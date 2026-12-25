// agentfaults.js — finding faults, as calls for an agent (lib/code/why/): why something failed, which commit did it, the smallest input that
// still fails, what a call does line by line, and which changes no test would notice. What has to be tried is tried in a place apart.

import { hunksOf } from '/lib/code/agent.js';
import { kindOf } from '/lib/code/source.js';
import { firstBad, guilty } from '/lib/code/why/bisect.js';
import { alike, faultOf, sayFault } from '/lib/code/why/fault.js';
import { holes, sayHoles } from '/lib/code/why/holes.js';
import { why } from '/lib/code/why/index.js';
import { shrink } from '/lib/code/why/shrink.js';
import { calledBy, readTrace, sayTrace, traceOf } from '/lib/code/why/trace.js';
import { Apart, commandOf, runFor } from './apart.js';
import { fs, isInside, path, remove, slashes } from './disk.js';
import { changedTexts, wholeReview } from './review.js';
import { bronzeOf, runPiece } from './scratch.js';

const OUTSIDE = /(?:^|[\\/])(?:node_modules|site-packages|dist-packages)[\\/]|^(?:node|internal|native|wasm):?[\\/:]|[<>]/;
const plain = (text) => text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
const there = (file) => fs.stat(file).then((s) => !s.isDirectory(), () => false);

/** `parts` are those of agent.js: { app, agent, define, at, short, shorter, need, place, textOf, repo, testing }. */
export function faultCalls({ app, agent, define, at, short, shorter, need, place, textOf, repo, testing }) {
    // ── Why ─────────────────────────────────────────────────────────────────

    // The file of the folder that a stack means: by its path, else, for one of another machine or a page, by the end of it.
    const meant = async (file) => {
        if (!file || OUTSIDE.test(file)) return '';
        const bare = file.replace(/^\w+:\/\/[^/]*/, ''), own = path.isAbsolute(bare) && await there(bare);
        if (own) return isInside(app.root, bare) ? path.resolve(bare) : '';
        // A place apart (apart.js) had the folder at its top.
        const rest = slashes(bare).replace(/^.*\/bro-apart-[^/]+\/(?:tree\/)?/, '').replace(/^(?:\.?\/)+/, '');
        for (const name of [rest, rest.replace(/^app\//, '')]) { const f = path.resolve(app.root, name); if (isInside(app.root, f) && await there(f)) return f; }
        const parts = rest.toLowerCase().split('/'), all = (await app.allFiles()).map((name) => { const p = name.toLowerCase().split('/'); let n = 0; while (n < p.length && n < parts.length && p[p.length - 1 - n] === parts[parts.length - 1 - n]) n++; return { name, n }; }).filter((x) => x.n);
        const most = Math.max(0, ...all.map((x) => x.n)), best = all.filter((x) => x.n === most);
        return best.length === 1 && (most > 1 || parts.length === 1) ? path.join(app.root, best[0].name) : '';
    };
    const commit = ({ hash, author, time, subject, none }) => (none ? { none: true } : { hash, author, time: new Date(time).toISOString(), subject });
    // Who wrote a line, and which commits changed the lines round it, also by taking some out.
    const history = async ({ file, text, line, from, to }) => {
        const r = await app.git.repoFor(file);
        if (!r) return { line: null, commits: [] };
        const name = r.name(file), b = app.buffers.find(file), head = await r.text('HEAD', name);
        if (head === null) return { line: { none: true }, commits: [] };
        const { lines, commits } = await r.blame(name, b ? b.doc.fileText() : text), counts = new Map();
        for (const hash of lines.slice(from - 1, to)) counts.set(hash, (counts.get(hash) || 0) + 1);
        // The same lines in the last commit.
        const hunks = hunksOf(plain(head), text), back = (n) => { let by = 0; for (const { at: h } of hunks) if (n - 1 >= h.b1) by += (h.a1 - h.a0) - (h.b1 - h.b0); return n + by; }, last = plain(head).split('\n').length;
        const a = Math.max(1, Math.min(back(from), last)), z = Math.max(a, Math.min(back(to), last));
        const all = new Map([...counts].map(([hash, n]) => [hash, { ...commits.get(hash), lines: n }]));
        for (const c of await r.touched(name, a, z).catch(() => [])) if (!all.has(c.hash)) all.set(c.hash, { ...c, lines: 0 });
        const own = commits.get(lines[line - 1]);
        return { line: own ? commit(own) : null, commits: [...all.values()].sort((x, y) => (y.none ? 1 : 0) - (x.none ? 1 : 0) || y.time - x.time).slice(0, 8).map((c) => ({ ...commit(c), lines: c.lines })) };
    };
    const reaching = async (places) => {
        if (!app.project.on) return { tests: [], why: 'there is no index' };
        await app.project.whole();
        // A line that is another is one that is changed.
        const changes = [];
        for (const { file, line } of places) { const before = await textOf(file), rows = before.split('\n'); rows[line - 1] += ' '; changes.push({ file, before, after: rows.join('\n') }); }
        return app.reach.of({ changes });
    };
    define('why(error, { most })', "Why something failed, from what it printed, or an Error: text is to be read first. The frames of its stack (JavaScript, Python, Go, Rust, C++ from gdb, lldb, cdb or a sanitizer) in the files of the folder, with their code; suspects are the values of the line that could be the cause, each with where it came from (trail), also by way of the callers; then who changed the line and the function lately, and the tests that reach it. Runs nothing.", (error, { most = 8 } = {}) => agent.job('why', async () => {
        need();
        if (!error) throw new Error('What was printed, or the Error');
        const r = await why(error, { most, open: async (file) => { const f = await meant(file); return f ? { file: f, text: plain(await textOf(f)) } : null; }, history, tests: reaching, path: (f) => (path.isAbsolute(f) ? short(f) : f) });
        return shorter(r);
    }));

    // ── Which commit ────────────────────────────────────────────────────────

    // What a run says of a state: 'good', 'bad', or 'skip' for one that fails of something else. `ref` holds what it is about.
    const judge = (r, ref, says) => {
        if (r.ended === 'it was stopped') throw new Error('It was stopped');
        if (r.code === 125) return 'skip';
        const f = faultOf(r);
        if (!f.failed) return 'good';
        if (says && !`${r.text}\n${r.error}`.includes(says)) return 'skip';
        if (!ref.fault) ref.fault = f;
        return says || alike(ref.fault, f) ? 'bad' : 'skip';
    };
    define("bisect({ good, bad, test, setup, with, says, times, timeout, narrow, wait })", "Which commit after `good` (a commit or a branch) made a test fail that fails at `bad`, 'HEAD' when left out. test is { command, args, cwd, shell } or a line for the shell, else what test() runs: 0 is good, 125 says nothing, anything else is bad when it fails as at `bad`, or prints `says`. It runs in a worktree of its own and never in the user's files: setup is a command to run first in each commit (npm ci), with are files to bring along as they are now, the new test say. times runs it more often, for one that fails only at times. Answers the commit, what it does by structure, and `by`: the declarations whose changes alone make it fail (narrow: false leaves that out).", ({ good, bad = 'HEAD', test = null, setup = null, with: along = [], says = '', times = 1, timeout = 0, narrow = true, wait } = {}) => agent.job('bisect', async ({ signal, said }) => {
        const r = await repo(), t = commandOf(test || await testing()), files = [].concat(along), ref = { fault: null }, notes = [];
        if (!good) throw new Error('Since which commit? good is one where it did not fail');
        let from = await r.commitOf(good);
        const to = await r.commitOf(bad), base = await r.common(from, to);
        if (!base) throw new Error(`${good} and ${bad} have no commit in common`);
        if (base === to) throw new Error(`${bad} is not after ${good}`);
        if (base !== from) { notes.push(`${good} is not before ${bad}: it is looked for since ${base.slice(0, 9)}, which they have in common`); from = base; }
        const commits = await r.since(from, to), apart = await Apart.at(app, r, to);
        let runs = 0;
        const out = { commit: null, others: [], tried: [], by: [], sure: false, review: '', left: [], notes, runs: 0, text: '' };
        // The state is set by `make`; then what goes along, the setup, and the test.
        const ask = async (make) => {
            await make();
            for (const f of files) await apart.take(f);
            if (setup) { const s = await apart.run(setup, { timeout, signal, said }); if (s.ended === 'it was stopped') throw new Error('It was stopped'); if (s.code !== 0) return 'skip'; }
            let how = 'good';
            for (let i = 0; i < Math.max(1, times); i++) { runs++; how = judge(await apart.run(t, { timeout, signal }), ref, says); if (how !== 'good') break; }
            return how;
        };
        const at1 = async (hash) => { const how = await ask(() => apart.go(hash)); said(`${hash.slice(0, 9)} ${how}\n`); return how; };
        try {
            const last = await at1(to);
            if (last !== 'bad') throw new Error(last === 'good' ? `The test does not fail at ${bad}${files.length ? '' : ': is it only in files that are not committed? with: [files] brings them along'}` : `At ${bad} the test could not be run${says ? `, or did not print ${JSON.stringify(says)}` : ''}`);
            const first = await at1(from);
            if (first !== 'good') throw new Error(`At ${good} it ${first === 'bad' ? `fails already: ${sayFault(ref.fault)}` : 'could not be run, or fails of something else'}`);
            const found = await firstBad(commits, to, at1, { signal }), c = await r.one(found.hash);
            Object.assign(out, { commit: { ...commit(c), message: await r.about(found.hash) }, others: found.others, tried: found.tried });
            const { files: changed, left } = await changedTexts(app, `${found.hash}^`, found.hash), { parents } = commits.find((x) => x.hash === found.hash);
            out.left = left;
            if (changed.length) out.review = (await wholeReview(app, changed)).text;
            if (changed.length && narrow && !found.others.length && parents.length) {
                const g = await guilty(changed, async (texts) => { const how = await ask(async () => { await apart.go(parents[0]); for (const [f, text] of texts) await apart.write(f, text); }); said(`${how === 'bad' ? 'enough' : 'not enough'}: ${texts.size} files\n`); return how === 'bad'; }, { most: typeof narrow === 'number' ? narrow : 40, signal });
                out.by = g.pieces.map((p) => ({ file: short(p.file), name: p.name, kind: p.kind, line: p.line, how: p.how }));
                out.sure = g.sure && !left.length;
            }
        } finally { const why1 = await apart.end(); if (why1) notes.push(why1); }
        out.runs = runs;
        const names = out.by.map((p) => `${p.name || (p.how === 'changed' ? 'code outside of functions' : `the ${p.how} file`)} in ${p.file}${p.how === 'gone' ? '' : `:${p.line}`}`), { commit: c } = out;
        out.fault = sayFault(ref.fault);
        out.text = `${[`${c.hash.slice(0, 9)}, ${c.time.slice(0, 10)}, ${c.author}: ${c.subject}`, `is the first of ${many(commits.length, 'commit')} where ${out.fault}.${out.others.length ? ` ${many(out.others.length, 'other')} could not be tested and can as well be it: ${out.others.slice(0, 5).map((h) => h.slice(0, 9)).join(', ')}.` : ''}`, ...(out.by.length && out.sure ? ['', `What does it: ${names.join('; ')}.${out.by.length > 1 ? ' None of these does it without the others.' : ''}`] : out.by.length ? ['', `Which of its changes does it is not sure; what it changes is ${names.slice(0, 8).join('; ')}${names.length > 8 ? ' and more' : ''}.`] : []), ...notes, ...(out.review ? ['', 'The commit:', out.review.trimEnd()] : [])].join('\n')}\n`;
        return out;
    }, { wait }));

    // ── The smallest ────────────────────────────────────────────────────────

    define("shrink(input, stillFails, { file, how, most, timeout, wait })", "The smallest text that still fails: input is a text, or { file }, which is not changed. stillFails is a function(text) that answers true or false, now or later; or { command, args, cwd, shell, says }, which gets the text as a file where an argument has ${file}, else to read, and fails when it ends with another code than 0 in the same way as with the whole input, or prints `says`; or a text that JavaScript fails with when bronze runs it. file says what language it is by its ending; how: 'json', 'js', 'braces' (C, C++, Go, TypeScript ...), 'python' or 'lines' does so too. Answers { text, runs, done, from, to }.", (input, stillFails, { file = '', how = '', most = 1000, timeout = 10000, wait } = {}) => agent.job('shrink', async ({ signal, said }) => {
        const own = typeof input === 'string', of = own ? file : input && input.file, text = own ? input : plain(await textOf(at(of)));
        if (!stillFails) throw new Error('What says that it still fails? A function, { command, args }, or the text of an error');
        const options = { file: of, how, most, signal, said };
        if (typeof stillFails === 'function') return shrink(text, async (t) => !!await stillFails(t), options);
        if (typeof stillFails === 'string') {
            const where = of ? at(of) : path.join(app.root || bro.app.cwd, 'input.js');
            if (kindOf(where) !== 'js') throw new Error('Only JavaScript is run here: give { command, args }');
            return shrink(text, async (t) => { const r = await runPiece(app, { file: where, text: t, timeout, signal }).catch(() => ({ error: null })); return !!r.error && r.error.message.includes(stillFails); }, options);
        }
        const t = commandOf(stillFails), folder = await Apart.folder(), to = path.join(folder, of ? path.basename(of) : 'input.txt'), named = [t.command, ...t.args].some((a) => a.includes('${file}'));
        const fill = (a) => a.split('${file}').join(t.shell ? `"${to}"` : to);
        let fault = null;
        try {
            return await shrink(text, async (next) => {
                if (named) await fs.writeFile(to, next);
                const r = await runFor({ ...t, command: fill(t.command), args: t.args.map(fill), cwd: path.resolve(app.root || folder, t.cwd || '.'), input: named ? '' : next }, { timeout, signal }), f = faultOf(r);
                if (!f.failed || r.ended === 'it was stopped') return false;
                if (t.says) return `${r.text}\n${r.error}`.includes(t.says);
                fault ||= f;
                return alike(fault, f);
            }, options).then((r) => ({ ...r, fault: fault ? sayFault(fault) : t.says }));
        } finally { await remove(folder, { recursive: true }).catch(() => {}); }
    }, { wait }));

    // ── Line by line ────────────────────────────────────────────────────────

    define("trace(call, { file, of, line, given, timeout, wait })", "What a call of a JavaScript function does, line by line: trace(\"load('a')\") runs it with bronze in a copy and tells what each line held, a loop as one line; text is to be read first, ran is false for lines that were never reached. file is where the function is, found by its name when left out; the call can use what that file has. of: 'Pile.add' looks into another function than the one that is called, line tells two of one name apart; given as in scratch(). It really runs: what it does is done.", (call, { file = '', of = '', line = 0, given = {}, timeout = 30000, wait } = {}) => agent.job('trace', async ({ signal }) => {
        if (typeof call !== 'string' || !call.trim()) throw new Error("A call as text: trace(\"load('a')\")");
        const name = of || calledBy(call);
        if (!name) throw new Error('This is not the call of a function: give { of: name } for the one to look into');
        let where = file ? at(file) : '';
        if (!where) {
            const p = await place(name.replace(/\.constructor$/, '').split('.').pop());
            if (!p.file) throw new Error(p.all && p.all.length ? `${p.name} is defined in ${p.all.length} places: give { file }: ${p.all.slice(0, 5).map((d) => `${short(d.file)}:${d.line}`).join(', ')}` : `There is no ${name} in the folder: give { file }`);
            where = p.file;
        }
        if (kindOf(where) !== 'js') throw new Error(`${short(where)} is not JavaScript: debug() stops in other programs`);
        const p = traceOf(await textOf(where), call, { of, line }), r = await runPiece(app, { file: where, text: p.text, from: p.from, to: p.to, into: p.into, given, timeout, signal });
        if (r.lost) throw new Error(`These only exist inside a function: ${r.lost.map((l) => `${l.name} (line ${l.line})`).join(', ')}. Say what they are: given: { ${r.lost[0].name}: '...' }`);
        const told = readTrace(p, r);
        return { ok: !r.error && !r.ended, text: sayTrace(told, p) + (r.ended ? `\nEnded: ${r.ended}\n` : ''), file: short(where), ...told, error: r.error, taken: r.taken, ...(r.missing.length ? { missing: r.missing } : {}), ...(r.ended ? { ended: r.ended } : {}) };
    }, { wait }));

    // ── What no test notices ────────────────────────────────────────────────

    // Test files as commands that run them, one after another until one fails.
    const runnersOf = async (files) => {
        const by = (kind) => files.filter((f) => kindOf(f) === kind), [js, py, go] = ['js', 'python', 'go'].map(by), out = [];
        if (js.length + py.length + go.length < files.length) throw new Error(`What runs ${files.find((f) => !js.includes(f) && !py.includes(f) && !go.includes(f))} is not known: give { command, args }`);
        const bronze = js.length ? await bronzeOf(app) : '';
        for (const f of js) out.push({ command: bronze, args: ['run', f] });
        if (py.length) out.push({ command: 'python', args: ['-m', 'pytest', '-q', '-x', '-p', 'no:cacheprovider', ...py] });
        if (go.length) out.push({ command: 'go', args: ['test', ...new Set(go.map((f) => `./${path.dirname(f) === '.' ? '' : slashes(path.dirname(f))}`))] });
        return out;
    };
    const testersOf = async (tests, file) => {
        if (tests && tests.command) return [commandOf(tests)];
        if (typeof tests === 'string' && !await there(at(tests))) return [commandOf(tests)];
        if (tests) return runnersOf([].concat(tests).map((f) => short(at(f))));
        try { return [commandOf(await testing())]; } catch (e) {
            // Those that reach anything in it.
            if (app.project.on) await app.project.whole();
            const all = app.project.on ? (await app.reach.of({ changes: [{ file, before: await textOf(file), after: '' }] })).tests.map((t) => t.file) : [];
            if (!all.length) throw new Error(`No test is known to reach ${short(file)}: ${e.message}`);
            return runnersOf(all);
        }
    };
    define("holes(file, tests, { most, name, lines, setup, timeout, wait })", "What the tests do not notice: a JavaScript, Python, Go, C or C++ file is changed in one small way after another (a comparison turned, a number moved, a check taken as true, a call left out), each time the tests run, and those changes that pass are told as sentences; text is to be read first. tests are files, { command, args, cwd, shell } or a line for the shell, else what test() runs or the tests that reach the file. It is done in a copy of the folder, without what .gitignore names: setup is a command to run there first (npm ci). name or lines: [from, to] keep to a part, most (40) is how many changes are tried. A change that passes can also be one that makes no difference.", (file, tests = null, { most = 40, name = '', lines = null, setup = null, timeout = 0, wait } = {}) => agent.job('holes', async ({ signal, said }) => {
        need();
        const from = at(file), text = plain(await textOf(from)), all = await testersOf(tests, from), apart = await Apart.copy(app, { signal });
        let limit = timeout;
        const ask = async () => { for (const t of all) { const r = await apart.run(t, { timeout: limit, signal }); if (r.ended === 'it was stopped') throw new Error('It was stopped'); if (r.code !== 0) return r; } return null; };
        try {
            if (setup) { const s = await apart.run(setup, { signal, said }); if (s.code !== 0) throw new Error(`The setup fails: ${`${s.text}\n${s.error}`.trim().slice(-1000)}`); }
            const began = performance.now(), before = await ask();
            if (before) throw new Error(`The tests fail in a copy of the folder before anything is changed: ${sayFault(faultOf(before))}\n${`${before.text}\n${before.error}`.trim().slice(-1000)}`);
            // One that goes on without end is noticed too.
            limit ||= Math.max(10000, 5 * (performance.now() - began) + 2000);
            const python = kindOf(from) === 'python';
            const r = await holes(text, from, async (next) => {
                await apart.write(from, next);
                const bad = await ask();
                if (!bad) return 'passed';
                return faultOf(bad).broken || (python && /^\s*(?:E\s+)?(?:SyntaxError|IndentationError)\b/m.test(bad.text + bad.error)) ? 'broken' : 'noticed';
            }, { most, name, lines, signal, said });
            return { text: sayHoles(r, short(from)), file: short(from), ran: all.map((t) => [t.command, ...t.args].join(' ')), ...r };
        } finally { await apart.end(); }
    }, { wait }));
}
