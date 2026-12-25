// apps/plan: a problem and the plan it makes, changed by dragging, by the controls beside it
// (panels.js), by a sentence or in its text. Each change is solved in a Worker, keeps what it can of
// the plan before, and shows what it moved.

import { boot } from '/lib/kit/app.js';
import { codeEditor } from '/lib/code/index.js';
import { PlanError, check, draw, repair, save, say, solve, solveAsync } from '/lib/plan/index.js';
import { PROBLEMS } from '/lib/plan/examples/run.js';
import { h } from '/lib/kit/dom.js';
import { menu } from '/lib/kit/float.js';
import { wordsBox } from '/lib/kit/words.js';
import { recentFiles, startScreen } from '/lib/kit/start.js';
import { dayed, heard, Lost, meaning, told } from '/lib/kit/plainly.js';
import { DAY, idOf, many, minuteOf, nameOf, sayDay, weekdayOf } from '/lib/plan/common.js';
import { linkOf } from '/lib/plan/project/network.js';
import { asked, ASKS } from './asks.js';
import { readied, reckoned, Which } from './wishes.js';
import { EXAMPLES, understand } from './words.js';
import { about, costOf, moveShift, moveTask } from './moves.js';
import { drawSide } from './panels.js';
import { personForm, projectForm, rosterForm, shiftForm, taskForm } from './forms.js';

const app = boot({ title: 'Plan' }), $ = (id) => document.getElementById(id);
const editor = codeEditor('#code', { value: '', language: 'json', theme: 'dark', minimap: false, wrap: true });
/** `states` are { problem, answer, said, cost }; the one at `at` is shown. An answer is null while there is too little to plan. */
const desk = { states: [], at: -1, busy: false, wrong: [], path: null, saved: '', time: 1, select: null, pending: null, topic: '', which: null };
const now = () => desk.states[desk.at] || { problem: null, answer: null, said: '', cost: null };
const recent = recentFiles('plan');
let stop = null, quiet = 0, timer = 0, held = null;

function el(tag, name, text) { const e = document.createElement(tag); if (name) e.className = name; if (text !== undefined) e.textContent = text; return e; }
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn) { try { return await fn(); } catch (e) { app.status.error(e); return undefined; } }

// ---- text ----------------------------------------------------------------------------------------
/** The problem as text, a line for each task, person or stop. */
function textOf(problem) {
    const parts = Object.entries(problem).map(([k, v]) => `  ${JSON.stringify(k)}: ${Array.isArray(v) && v.some((x) => x && typeof x === 'object') ? `[\n${v.map((x) => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]` : JSON.stringify(v)}`);
    return `{\n${parts.join(',\n')}\n}\n`;
}

// ---- solving -------------------------------------------------------------------------------------
/** Makes a problem the one that is planned. With `keep` the plan before it is kept as far as that goes. */
async function change(problem, { keep = null, said = '', anew = false, time = desk.time } = {}) {
    // What was typed a moment ago does not come after this and undo it.
    clearTimeout(timer); timer = 0;
    if (stop) stop.abort();
    if (anew) words.text = '';
    desk.pending = null;
    const mine = stop = new AbortController(), before = now().answer, found = check(problem);
    desk.wrong = found.ok ? [] : found.problems;
    // Too little to plan yet is no mistake: a new project has no task.
    if (!found.ok) {
        desk.busy = false;
        const empty = problem.kind === 'project' ? !(problem.tasks || []).length : problem.kind === 'roster' && !((problem.people || []).length && (problem.needs || []).length && (problem.shifts || []).length);
        if (empty) { desk.wrong = []; push({ problem, answer: null, said, cost: null }); app.status.ok(said); return; }
        app.status.error(found.problems[0]); side();
        return;
    }
    desk.busy = true; desk.pending = problem; $('desk').classList.add('busy');
    app.status.busy('Planning…');
    try {
        const options = { time, seed: 1, signal: mine.signal, onProgress: (s) => { if (stop === mine) app.status.busy(`Planning… ${Math.round(100 * (s.share || 0))} %`); } };
        const answer = await solveAsync(problem, keep && keep.kind === problem.kind ? { ...options, keep } : options);
        if (stop !== mine) return;
        push({ problem, answer, said, cost: before && !anew ? costOf(before, answer) : null });
        app.status.ok(said ? `${said[0].toUpperCase()}${said.slice(1)}` : 'Planned');
    } catch (e) {
        if (mine.signal.aborted) return;
        if (e instanceof PlanError) { desk.wrong = e.problems; side(); }
        app.status.error(e);
    } finally { if (stop === mine) { stop = null; desk.busy = false; desk.pending = null; $('desk').classList.remove('busy'); } }
}
/** The problem changes are made on: the one that is being planned, or the one that is shown. */
const latest = () => desk.pending || now().problem;
/** Changes the problem by fn(problem), which says what it did. */
function edit(fn) {
    typed();
    const problem = structuredClone(latest()), said = fn(problem);
    return change(problem, { keep: now().answer, said });
}
/** What was typed a moment ago counts before the next change is made. */
function typed() { if (!timer) return; clearTimeout(timer); timer = 0; try { desk.pending = JSON.parse(editor.value); } catch (_) { /* not whole: what was planned stands */ } }
function push(state) { desk.states.splice(desk.at + 1); desk.states.push(state); desk.at = desk.states.length - 1; show(); }
/** Goes back or on; a plan that is still looked for is given up. */
function step(by) {
    const to = desk.at + by;
    if (stop) { stop.abort(); stop = null; desk.busy = false; desk.pending = null; $('desk').classList.remove('busy'); }
    if (to < 0 || to >= desk.states.length) return;
    clearTimeout(timer); timer = 0; desk.at = to; desk.wrong = []; show();
    app.status.ok(by < 0 ? 'Undone' : 'Done again');
}

// ---- showing -------------------------------------------------------------------------------------
function show() {
    const { problem, answer } = now();
    document.body.classList.toggle('starting', !problem); $('export').disabled = !answer;
    if (!problem) { paper(); side(); return; }
    const text = textOf(problem);
    if (editor.value !== text && !sameText(problem)) { quiet++; editor.value = text; quiet--; }
    editor.setMarks('problems', []);
    $('undo').disabled = desk.at <= 0; $('redo').disabled = desk.at >= desk.states.length - 1;
    $('title').textContent = `${problem.name || 'Plan'}${text === desk.saved ? '' : ' •'}`; $('file').title = desk.path || 'Not saved yet';
    // A few changes and a few questions before one types; the rest as one does.
    const says = answer ? EXAMPLES[problem.kind] || EXAMPLES.none : EXAMPLES.none, asks = (answer && ASKS[problem.kind]) || [];
    words.suggest = [...says.slice(0, 4), ...asks.slice(0, 3), ...says.slice(4), ...asks.slice(3)];
    const has = problem.kind === 'project' ? problem.tasks.some((t) => idOf(t) === desk.select?.task) || many(problem.resources).some((r) => idOf(r) === desk.select?.person) : problem.kind === 'roster' && (problem.people.some((p) => idOf(p) === desk.select?.person) || desk.select?.row < problem.people.length);
    if (!has) desk.select = null;
    $('add').hidden = $('words').hidden = !['project', 'roster'].includes(problem.kind);
    paper(); side();
}
/** Whether the text says this problem already, in its own layout. */
function sameText(problem) { try { return JSON.stringify(JSON.parse(editor.value)) === JSON.stringify(problem); } catch (_) { return false; } }

/** Whether something of a plan can be dragged. */
const spotsOf = (picture, answer) => (answer.kind === 'project' ? picture.spots : answer.kind === 'roster' ? answer.people.flatMap((p, row) => p.days.map((s, column) => { const g = picture.grid; return { row, column, x: g.x + column * g.cell, y: g.y + row * g.high, w: g.cell, h: g.high, empty: !s }; })) : []);
let picture = null;
/** A picture with a size of its own, as wide as there is room, up to half as large again; with it the places on it. */
function fitted(p, wide) {
    const k = Math.min(1.5, Math.max(1, wide / p.width)), larger = (o, ...names) => ({ ...o, ...Object.fromEntries(names.map((n) => [n, o[n] * k])) });
    return { width: p.width * k, height: p.height * k, svg: () => p.svg(), spots: p.spots.map((s) => larger(s, 'x', 'y', 'w', 'h')), grid: p.grid && larger(p.grid, 'x', 'y', 'cell', 'high') };
}
function paper() {
    const box = $('paper'), { problem, answer } = now(), focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : null;
    held = null; $('point').textContent = ''; box.textContent = ''; picture = null; box.hidden = !answer; $('start').hidden = !!answer; $('desk').classList.toggle('none', !answer);
    if (!answer) { begin(problem); return; }
    const wide = Math.max(760, $('desk').clientWidth - 16), sized = answer.kind === 'project' || answer.kind === 'routes' || answer.kind === 'tour' || answer.kind === 'packing' || answer.kind === 'meetings';
    picture = sized ? draw(problem, answer, { width: wide }) : fitted(draw(problem, answer), wide);
    box.innerHTML = picture.svg(); box.style.width = `${picture.width}px`; box.style.height = `${picture.height}px`;
    for (const s of spotsOf(picture, answer)) {
        const b = el('button', `spot${s.empty ? ' empty' : ''}${chosen(s) ? ' on' : ''}`), words = about(answer, s);
        b.type = 'button'; b.dataset.key = s.task ?? `${s.row}:${s.column}`; b.setAttribute('aria-label', words);
        Object.assign(b.style, { left: `${s.x}px`, top: `${s.y}px`, width: `${Math.max(8, s.w)}px`, height: `${s.h}px` });
        b.onmousedown = (e) => { if (e.button === 0) { e.preventDefault(); b.focus(); take(b, s, e); } };
        b.onmouseenter = b.onfocus = () => { $('point').textContent = words; };
        b.onmouseleave = b.onblur = () => { $('point').textContent = ''; };
        b.onkeydown = (e) => {
            const x = { ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0, y = { ArrowUp: -1, ArrowDown: 1 }[e.key] || 0;
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(s); } else if (s.empty) return; else if (x || (y && s.row !== undefined)) { e.preventDefault(); drop(s, s.row === undefined ? { days: x } : { row: s.row + y, column: s.column + x }); }
        };
        box.append(b);
        if (b.dataset.key === focus) b.focus();
    }
}

// ---- dragging ------------------------------------------------------------------------------------
const chosen = (s) => desk.select && (s.task !== undefined ? desk.select.task === s.task : desk.select.row === s.row && desk.select.column === s.column);
/** Shows a thing of the plan at the right, with all that can be changed of it. */
function choose(select) {
    desk.select = select && (select.task !== undefined ? { task: select.task } : select.person !== undefined ? { person: select.person } : { row: select.row, column: select.column });
    for (const b of document.querySelectorAll('.spot')) b.classList.toggle('on', !!desk.select && b.dataset.key === String(desk.select.task ?? `${desk.select.row}:${desk.select.column}`));
    side();
}
/** What stands in place of a plan while there is nothing to plan. */
function begin(problem) {
    $('start').classList.remove('k-start');
    if (!problem) {
        startScreen('#start', {
            begin: [['New project', () => fresh(projectForm)], ['New roster', () => fresh(rosterForm)], ['Open…', open]], recent: recent.files, open: (f) => attempt(() => load(f)),
            examples: Object.keys(PROBLEMS).map((name) => [PROBLEMS[name].name, () => attempt(() => sample(name))]),
        });
        return;
    }
    const add = problem && problem.kind === 'project' ? ['Add the first task', 'task'] : problem && problem.kind === 'roster' ? (problem.shifts.length ? ['Add people', 'person'] : ['Add a shift', 'shift']) : null;
    $('start').textContent = '';
    $('start').append(h('h2', null, add ? problem.name : 'What do you want to plan?'), ...(add ? [h('button.main', { type: 'button', onclick: () => make(add[1]) }, add[0])] : [h('button.main', { type: 'button', onclick: () => fresh(projectForm) }, 'Project'), h('button', { type: 'button', onclick: () => fresh(rosterForm) }, 'Roster')]));
}

/** Where a thing would come down: whole days along for a task, a cell for a shift; null where it cannot. */
function placeOf(s, dx, dy) {
    if (s.task !== undefined) return { days: Math.round(dx / picture.axis.day) };
    const g = picture.grid, row = s.row + Math.round(dy / g.high), column = s.column + Math.round(dx / g.cell);
    return row >= 0 && row < now().answer.people.length && column >= 0 && column < g.columns ? { row, column } : null;
}
function take(b, s, e) {
    const x = e.clientX, y = e.clientY, mark = el('div', 'target');
    held = { b, s, mark };
    let far = false;
    const move = (m) => {
        if (s.empty || !(far = far || Math.hypot(m.clientX - x, m.clientY - y) > 3)) return;
        b.classList.add('held');
        const dx = m.clientX - x, dy = s.task === undefined ? m.clientY - y : 0, p = placeOf(s, dx, dy);
        b.style.transform = `translate(${dx}px, ${dy}px)`;
        if (!p) { mark.remove(); return; }
        const left = s.task === undefined ? picture.grid.x + p.column * picture.grid.cell : s.x + p.days * picture.axis.day, top = s.task === undefined ? picture.grid.y + p.row * picture.grid.high : s.y;
        Object.assign(mark.style, { left: `${left}px`, top: `${top}px`, width: `${s.w}px`, height: `${s.h}px` });
        if (!mark.parentNode) $('paper').append(mark);
        $('point').textContent = s.task !== undefined ? `${p.days > 0 ? '+' : ''}${p.days} ${Math.abs(p.days) === 1 ? 'day' : 'days'}` : about(now().answer, p);
    };
    const end = (m) => {
        document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', end); document.removeEventListener('keydown', leave, true);
        b.classList.remove('held'); b.style.transform = ''; mark.remove(); held = null;
        const p = m && placeOf(s, m.clientX - x, m.clientY - y);
        if (m && !far) choose(s); else if (p) drop(s, p);
    }, leave = (k) => { if (k.key === 'Escape') { k.preventDefault(); end(null); } };
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', end); document.addEventListener('keydown', leave, true);
}
/** Something let go at a place: the problem is changed, and the rest follows. */
function drop(s, p) {
    typed();
    const { answer } = now(), problem = latest();
    if (s.task !== undefined && !problem.tasks.some((t) => idOf(t) === s.task)) return undefined;
    if (s.task !== undefined) { if (!p.days) return undefined; const m = moveTask(problem, answer, s.task, p.days); return attempt(() => change(m.problem, m)); }
    if ((p.row === s.row && p.column === s.column) || !answer.people[p.row] || p.column < 0 || p.column >= answer.dates.length) return undefined;
    const m = moveShift(problem, answer, { person: s.row, day: s.column }, { person: p.row, day: p.column });
    return attempt(() => change(m.problem, m));
}

// ---- what is known of it -------------------------------------------------------------------------
const side = () => drawSide($('side'), { ...now(), wrong: desk.wrong, select: desk.select }, act);
const act = {
    edit: (fn) => attempt(() => edit(fn)), select: choose, text: showText,
    /** Lets a change go that could not be planned. */
    forget: () => { desk.wrong = []; show(); app.status.ok('Undone'); },
    /** Takes a task out; those that waited for it wait for what it waited for. */
    remove: (id) => attempt(() => edit((p) => {
        const ids = new Set(p.tasks.map(idOf)), t = p.tasks.find((x) => idOf(x) === id), before = many(t.after), waits = (a) => linkOf(a, ids).task === id;
        p.tasks = p.tasks.filter((x) => x !== t);
        for (const x of p.tasks) if (many(x.after).some(waits)) x.after = [...new Set(many(x.after).flatMap((a) => (waits(a) ? before : [a])))];
        for (const r of many(p.risks)) if (r.adds) delete r.adds[id];
        return `${nameOf(t)} deleted`;
    })),
};

// ---- controls ------------------------------------------------------------------------------------
/** Does what a sentence says. */
function tell(sentence) {
    const back = /^(undo|redo)(?: (?:that|it|this))?[.!]?$/i.exec(sentence.trim());
    if (back) { step(/^u/i.test(back[1]) ? -1 : 1); return Promise.resolve(); }
    typed();
    // Which of several was asked; a name answers it.
    const which = desk.which, named = which && which.names.filter((n) => n.toLowerCase().includes(sentence.trim().toLowerCase().replace(/^the /, '').replace(/[.!]$/, '')));
    desk.which = null;
    if (named && named.length === 1) sentence = which.make(named[0]);
    const { answer } = now(), problem = latest(), names = () => [...COMMON, ...Object.values(EXAMPLES).flat(), ...Object.values(ASKS).flat(), ...['tasks', 'resources', 'people', 'shifts'].flatMap((k) => many(problem && problem[k]).map(nameOf))];
    const topic = problem && problem.kind === 'project' ? many(problem.tasks).map(nameOf).find((n) => n === desk.topic) || '' : '';
    try {
        const { got, took, text } = heard(sentence, (s) => {
            const day = today(), said = asked(problem ? dayed(ABOUT.test(s) ? meaning(s, topic) : s, reckoned(problem, answer, day)) : s, problem, answer, problem && reckoned(problem, answer, day));
            if (said) return { said };
            const r = readied(s, problem, answer, day, { topic });
            if (r.move) return r;
            let u = { problem };
            const does = [];
            try { for (const one of r.texts) { u = understand(one, u.problem); does.push(u.said); } } catch (e) { throw e instanceof Lost ? new Lost(s, e.hint) : e; }
            return { ...u, said: null, does: does.join(', '), took: r.took };
        }, { known: names });
        if (got.said) { if (got.said.select) { choose(got.said.select); topicOf(got.said.select.task); } app.status.ok(told(took, got.said.say)); return Promise.resolve(told(took, got.said.say)); }
        if (got.move) return moved(got.move, [took, got.took].filter(Boolean).join(' '));
        if (got.fresh) { desk.path = null; desk.select = null; }
        const was = new Set(many(problem && problem.tasks).map(idOf)), added = many(got.problem.tasks).filter((t) => !was.has(idOf(t))).pop(), low = text.toLowerCase(), spoken = added || many(got.problem.tasks).filter((t) => low.includes(nameOf(t).toLowerCase())).sort((a, b) => nameOf(b).length - nameOf(a).length)[0];
        if (spoken) topicOf(idOf(spoken), got.problem);
        return change(got.problem, { keep: got.fresh ? null : answer, said: told([took, got.took].filter(Boolean).join(' '), got.does), anew: got.fresh });
    } catch (e) { if (e instanceof Which) desk.which = e; throw e; }
}
/** Questions in which "it" is a task; in the others it is the whole. */
const ABOUT = /\bit (?:slip|wait|start|begin)|\bwaits? for it|^who (?:does|is on|is doing) it/i, COMMON = ['paint kitchen move Friday Monday Tuesday Wednesday Thursday Saturday Sunday tomorrow weekend longer shorter later earlier before after holiday finished deadline project bathroom ceiling floor garden'];
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** The task spoken of last is "it". */
function topicOf(id, problem = now().problem) { const t = many(problem && problem.tasks).find((x) => idOf(x) === id); if (t) desk.topic = nameOf(t); }
/** A task taken to a day or by some days; where it could not come to stand there it is said what holds it. */
async function moved({ id, to, days }, took) {
    const problem = latest(), { answer } = now(), day = (time) => Math.floor(minuteOf(time) / DAY), at = answer.tasks.find((t) => t.id === id), by = to ? day(to) - day(at.start) : days;
    topicOf(id, problem);
    if (!by) { const s = told(took, `${at.name} begins on ${sayDay(minuteOf(at.start))} already`); app.status.ok(s); return s; }
    if (day(at.start) + by < day(problem.start)) throw new Error(`The project begins on ${sayDay(minuteOf(problem.start))}; “start on ${sayDay((day(at.start) + by) * DAY).slice(4)}” makes it begin sooner`);
    const m = moveTask(problem, answer, id, by);
    await change(m.problem, { ...m, said: told(took, m.said) });
    const now2 = now().answer && now().answer.tasks.find((t) => t.id === id), wish = day(at.start) + by;
    if (!now2 || day(now2.start) === wish) return undefined;
    const before = many(problem.tasks.find((t) => idOf(t) === id).after).length;
    const s = told(took, `${now2.name} begins on ${sayDay(minuteOf(now2.start))}: ${weekdayOf(wish * DAY) > 4 && day(now2.start) > wish && day(now2.start) - wish < 3 ? `${sayDay(wish * DAY)} is not worked` : before ? 'what it waits for is not done sooner' : 'there is nobody free, or no work, sooner'}`);
    app.status.ok(s);
    return s;
}
const words = wordsBox('#words', { suggest: EXAMPLES.none, run: (s) => { try { const done = tell(s); done.catch((e) => app.status.error(e)); } catch (e) { app.status.error(e); throw e; } } });
/** Something new by its form: 'task', 'person' or 'shift'. */
const make = (what) => attempt(async () => { const does = await { task: taskForm, person: personForm, shift: shiftForm }[what](latest()); if (does) await edit(does); });
/** Another problem altogether, by its form. */
const fresh = (form) => attempt(async () => { const problem = await form(); if (problem) { desk.path = null; desk.select = null; await change(problem, { anew: true, said: `${problem.name} created` }); } });
function showText(on = $('code').hidden) { $('code').hidden = !on; if (on) { const { problem } = now(); if (problem && !sameText(problem)) { quiet++; editor.value = textOf(problem); quiet--; } editor.focus?.(); } }
editor.on('change', () => {
    if (quiet) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
        timer = 0;
        let problem;
        try { problem = JSON.parse(editor.value); } catch (e) { app.status.set(e.message, 'warn'); return; }
        if (!now().problem || JSON.stringify(problem) !== JSON.stringify(now().problem)) attempt(() => change(problem, { keep: now().answer, said: 'Text changed' }));
    }, 700);
});
$('undo').onclick = () => step(-1); $('redo').onclick = () => step(1);
const again = (time) => attempt(() => { typed(); return change(latest(), { said: 'Planned again', time }); });
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && desk.select && !held && !document.querySelector('#dialog, #menu') && !editor.focused) { choose(null); return; }
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 's' || key === 'o') { e.preventDefault(); if (key === 's') keep(); else open(); return; }
    // The text and the fields have an undo of their own.
    if (editor.focused || (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) && document.activeElement.type !== 'date')) return;
    const by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); step(by); }
});
function sample(name) { desk.path = null; desk.select = null; desk.saved = textOf(PROBLEMS[name]); return change(structuredClone(PROBLEMS[name]), { anew: true, said: PROBLEMS[name].name }); }
const open = () => attempt(async () => { const [path] = [].concat((await showOpenFileDialogAsync('Plans|json')) || []); if (path) await load(path); });
function load(path) { const p = JSON.parse(require('fs').readFileSync(path, 'utf8')); desk.path = path; recent.add(path); desk.select = null; desk.saved = textOf(p); return change(p, { anew: true, said: `Opened ${path.split(/[\\/]/).pop()}` }); }
const where = async (filter, name) => { const [to] = [].concat((await showSaveFileDialogAsync(filter, name.replace(/[^\p{L}\p{N} ._-]+/gu, '-'))) || []); return to; };
const called = () => now().problem?.name || 'Plan';
const keepAs = () => attempt(async () => { const to = await where('Plan|json', `${called()}.json`); if (to) store(to); });
const keep = () => (desk.path ? attempt(() => store(desk.path)) : keepAs());
const saveAs = (name, kind) => attempt(async () => { const to = await where(`${name}|${kind}`, `${called()}.${kind}`); if (to) store(to); });
$('file').onclick = () => menu($('file'), [
    { title: 'New project…', run: () => fresh(projectForm) }, { title: 'New roster…', run: () => fresh(rosterForm) }, { title: 'Open…', key: 'Ctrl+O', run: open }, null,
    ...(now().problem ? [{ title: 'Save', key: 'Ctrl+S', run: keep }, { title: 'Save as…', run: keepAs }, null,
    { title: 'Look 10 s for a better plan', run: () => attempt(() => { typed(); return change(latest(), { keep: now().answer, said: 'Planned again', time: 10 }); }) }, { title: 'Plan again from nothing', run: () => again(3) }, { title: $('code').hidden ? 'Show as text' : 'Hide the text', run: () => showText() }, null] : []),
    ...Object.keys(PROBLEMS).map((name) => ({ title: `Example: ${PROBLEMS[name].name}`, run: () => attempt(() => sample(name)) })),
]);
$('export').onclick = () => { const { answer } = now(); menu($('export'), [['PDF', 'pdf'], ['Excel', 'xlsx'], ...(answer && ['project', 'roster', 'meetings'].includes(answer.kind) ? [['Calendar', 'ics']] : []), ['Picture', 'png'], ['Web page', 'html']].map(([title, kind]) => ({ title, run: () => saveAs(title, kind) }))); };
$('add').onclick = () => menu($('add'), (now().problem.kind === 'project' ? [['Task', 'task'], ['Person', 'person']] : [['Person', 'person'], ['Shift', 'shift']]).map(([title, what]) => ({ title, run: () => make(what) })));
/** Writes the problem as .json, and the plan as anything else. */
function store(path) {
    const { problem, answer } = now();
    if (/\.json$/i.test(path)) { const text = textOf(problem); require('fs').writeFileSync(path, text); desk.path = path; recent.add(path); desk.saved = text; show(); } else { if (!answer) throw new Error('There is no plan yet'); save(path, problem, answer); }
    app.status.ok(`Saved ${path}`);
}
let width = 0;
new ResizeObserver(() => { const w = $('desk').clientWidth; if (Math.abs(w - width) > 4 && !held) { width = w; if (now().answer) paper(); } }).observe($('desk'));

/** The page for whoever drives it from outside: every change goes the way a person's does; answers are text or plain data. */
globalThis.plan = {
    examples: EXAMPLES, get problem() { return now().problem; }, get answer() { return now().answer; }, get cost() { return now().cost; }, get wrong() { return desk.wrong; }, get busy() { return desk.busy; }, get seconds() { return desk.time; }, set seconds(s) { desk.time = Math.max(0.1, +s || 1); },
    say: async (sentence) => (await tell(sentence)) || plan.describe(), set: async (problem) => { await change(problem, { keep: now().answer, said: 'the problem was set' }); return plan.describe(); },
    describe: () => [...desk.wrong, ...(now().cost ? now().cost.say : []), now().answer ? say(now().answer) : 'There is no plan yet.'].join('\n'), undo: () => step(-1), redo: () => step(1), save: store, solve, repair,
};
$('paper').addEventListener('click', (e) => { if (!e.target.closest('.spot')) choose(null); });
/** For the tests, which drive the page as a person does. */
globalThis.__plan = { desk, editor, now, sample, load, store, get picture() { return picture; } };
show();
