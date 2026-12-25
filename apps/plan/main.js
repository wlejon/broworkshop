// apps/plan: a problem as text, the plan it makes, and changes to it by a sentence, by dragging or in
// the text. Each change is solved in a Worker, keeps what it can of the plan before, and says what it cost.

import { boot } from '/lib/kit/app.js';
import { codeEditor } from '/lib/code/index.js';
import { PlanError, check, draw, repair, save, say, solve, solveAsync } from '/lib/plan/index.js';
import { PROBLEMS } from '/lib/plan/examples/run.js';
import { EXAMPLES, understand } from './words.js';
import { about, costOf, moveShift, moveTask } from './moves.js';

const app = boot({ title: 'Plan' }), $ = (id) => document.getElementById(id);
const editor = codeEditor('#code', { value: '', language: 'json', theme: 'dark', minimap: false, wrap: true });
/** `states` are { problem, answer, said, cost }; the one at `at` is shown. An answer is null while there is too little to plan. */
const desk = { states: [], at: -1, busy: false, wrong: [], path: null };
const now = () => desk.states[desk.at] || { problem: null, answer: null, said: '', cost: null };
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
async function change(problem, { keep = null, said = '', anew = false } = {}) {
    // What was typed a moment ago does not come after this and undo it.
    clearTimeout(timer); timer = 0;
    if (stop) stop.abort();
    const mine = stop = new AbortController(), before = now().answer, found = check(problem);
    desk.wrong = found.ok ? [] : found.problems;
    // Too little to plan yet is no mistake: a new project has no task.
    if (!found.ok) {
        desk.busy = false;
        const empty = problem.kind === 'project' ? !(problem.tasks || []).length : problem.kind === 'roster' && !((problem.people || []).length && (problem.needs || []).length && (problem.shifts || []).length);
        if (empty) { desk.wrong = []; push({ problem, answer: null, said, cost: null }); app.status.ok('Go on: there is not enough to plan yet'); return; }
        app.status.error(found.problems[0]); side();
        return;
    }
    desk.busy = true;
    app.status.ok('Looking for a plan...');
    try {
        const options = { time: +$('time').value, seed: 1, signal: mine.signal, onProgress: (s) => { if (stop === mine) app.status.ok(`Looking for a plan: ${s.stage || ''} ${Math.round(100 * (s.share || 0))} %`); } };
        const answer = await solveAsync(problem, keep && keep.kind === problem.kind ? { ...options, keep } : options);
        if (stop !== mine) return;
        push({ problem, answer, said, cost: before && !anew ? costOf(before, answer) : null });
        app.status.ok(`${said ? `${said[0].toUpperCase()}${said.slice(1)}. ` : ''}Planned in ${answer.seconds.toFixed(1)} s`);
    } catch (e) {
        if (mine.signal.aborted) return;
        if (e instanceof PlanError) { desk.wrong = e.problems; side(); }
        app.status.error(e);
    } finally { if (stop === mine) { stop = null; desk.busy = false; } }
}
function push(state) { desk.states.splice(desk.at + 1); desk.states.push(state); desk.at = desk.states.length - 1; show(); }
/** Goes back or on; a plan that is still looked for is given up. */
function step(by) {
    const to = desk.at + by;
    if (stop) { stop.abort(); stop = null; desk.busy = false; }
    if (to < 0 || to >= desk.states.length) return;
    clearTimeout(timer); timer = 0; desk.at = to; desk.wrong = []; show();
    app.status.ok(by < 0 ? 'Undone' : 'Done again');
}

// ---- showing -------------------------------------------------------------------------------------
function show() {
    const { problem } = now(), text = textOf(problem);
    if (editor.value !== text && !sameText(problem)) { quiet++; editor.value = text; quiet--; }
    editor.setMarks('problems', []);
    $('undo').disabled = desk.at <= 0; $('redo').disabled = desk.at >= desk.states.length - 1;
    $('words').placeholder = (EXAMPLES[problem.kind] || EXAMPLES.none).slice(0, 3).map((e) => `"${e}"`).join('   ');
    paper(); side();
}
/** Whether the text says this problem already, in its own layout. */
function sameText(problem) { try { return JSON.stringify(JSON.parse(editor.value)) === JSON.stringify(problem); } catch (_) { return false; } }

/** Whether something of a plan can be dragged. */
const spotsOf = (picture, answer) => (answer.kind === 'project' ? picture.spots : answer.kind === 'roster' ? picture.spots.filter((s) => s.row < answer.people.length && answer.people[s.row].days[s.column]) : []);
let picture = null;
function paper() {
    const box = $('paper'), { problem, answer } = now(), focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : null;
    held = null; box.textContent = ''; picture = null;
    if (!answer) return;
    const wide = Math.max(760, $('desk').clientWidth - 16), sized = answer.kind === 'project' || answer.kind === 'routes' || answer.kind === 'tour' || answer.kind === 'packing' || answer.kind === 'meetings';
    picture = draw(problem, answer, sized ? { width: wide } : {});
    box.innerHTML = picture.svg(); box.style.width = `${picture.width}px`; box.style.height = `${picture.height}px`;
    for (const s of spotsOf(picture, answer)) {
        const b = el('button', 'spot'), words = about(answer, s);
        b.type = 'button'; b.dataset.key = s.task ?? `${s.row}:${s.column}`; b.setAttribute('aria-label', `${words}. Arrow keys move it.`);
        Object.assign(b.style, { left: `${s.x}px`, top: `${s.y}px`, width: `${Math.max(8, s.w)}px`, height: `${s.h}px` });
        b.onmousedown = (e) => { if (e.button === 0) { e.preventDefault(); b.focus(); take(b, s, e); } };
        b.onmouseenter = b.onfocus = () => { $('point').textContent = words; };
        b.onkeydown = (e) => {
            const x = { ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0, y = { ArrowUp: -1, ArrowDown: 1 }[e.key] || 0;
            if (x || (y && s.row !== undefined)) { e.preventDefault(); drop(s, s.row === undefined ? { days: x } : { row: s.row + y, column: s.column + x }); }
        };
        box.append(b);
        if (b.dataset.key === focus) b.focus();
    }
}

// ---- dragging ------------------------------------------------------------------------------------
/** Where a thing would come down: whole days along for a task, a cell for a shift; null where it cannot. */
function placeOf(s, dx, dy) {
    if (s.task !== undefined) return { days: Math.round(dx / picture.axis.day) };
    const g = picture.grid, row = s.row + Math.round(dy / g.high), column = s.column + Math.round(dx / g.cell);
    return row >= 0 && row < now().answer.people.length && column >= 0 && column < g.columns ? { row, column } : null;
}
function take(b, s, e) {
    const x = e.clientX, y = e.clientY, mark = el('div', 'target');
    held = { b, s, mark }; b.classList.add('held');
    const move = (m) => {
        const dx = m.clientX - x, dy = s.task === undefined ? m.clientY - y : 0, p = placeOf(s, dx, dy);
        b.style.transform = `translate(${dx}px, ${dy}px)`;
        if (!p) { mark.remove(); return; }
        const left = s.task === undefined ? picture.grid.x + p.column * picture.grid.cell : s.x + p.days * picture.axis.day, top = s.task === undefined ? picture.grid.y + p.row * picture.grid.high : s.y;
        Object.assign(mark.style, { left: `${left}px`, top: `${top}px`, width: `${s.w}px`, height: `${s.h}px` });
        if (!mark.parentNode) $('paper').append(mark);
        $('point').textContent = s.task !== undefined ? `${p.days > 0 ? '+' : ''}${p.days} days` : about(now().answer, p);
    };
    const end = (m) => {
        document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', end); document.removeEventListener('keydown', leave, true);
        b.classList.remove('held'); b.style.transform = ''; mark.remove(); held = null;
        const p = m && placeOf(s, m.clientX - x, m.clientY - y);
        if (p) drop(s, p);
    }, leave = (k) => { if (k.key === 'Escape') { k.preventDefault(); end(null); } };
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', end); document.addEventListener('keydown', leave, true);
}
/** Whether a change is still on its way: another one built on the plan that is shown would lose it. */
const waiting = () => desk.busy || !!timer, WAIT = 'The change before this one is still being planned: wait for it, or undo';
/** Something let go at a place:the problem is changed, and the rest follows. */
function drop(s, p) {
    const { problem, answer } = now();
    if (waiting()) { app.status.error(WAIT); return undefined; }
    if (s.task !== undefined) { if (!p.days) return undefined; const m = moveTask(problem, answer, s.task, p.days); return attempt(() => change(m.problem, m)); }
    if ((p.row === s.row && p.column === s.column) || !answer.people[p.row] || p.column < 0 || p.column >= answer.dates.length) return undefined;
    const m = moveShift(problem, answer, { person: s.row, day: s.column }, { person: p.row, day: p.column });
    return attempt(() => change(m.problem, m));
}

// ---- what is known of it -------------------------------------------------------------------------
function side() {
    const box = $('side'), { problem, answer, said, cost } = now(), put = (title, list, name = '') => { if (!list.length) return; box.append(el('h2', '', title)); for (const t of list) box.append(el('p', name, t)); };
    box.textContent = '';
    put('This cannot be planned', desk.wrong, 'bad');
    if (!answer) { put('What can be said', EXAMPLES[problem ? problem.kind : 'none'] || []); return; }
    put('How good it is', [answer.quality.sentence], 'good');
    if (cost && cost.say.length) put(said ? `What it cost: ${said}` : 'What the change cost', cost.say, cost.worse ? 'cost worse' : 'cost');
    put('This plan breaks rules', answer.faults, 'bad');
    put('Why it is so', answer.why);
    put('To know', [...answer.notes, ...(answer.assumed || [])]);
    put('What can be said', EXAMPLES[problem.kind] || []);
}

// ---- controls ------------------------------------------------------------------------------------
/** Does what a sentence says. */
function tell(sentence) {
    if (waiting()) throw new Error(WAIT);
    const u = understand(sentence, now().problem);
    $('words').value = '';
    return change(u.problem, { keep: u.fresh ? null : now().answer, said: u.said, anew: u.fresh });
}
$('say').onsubmit = (e) => { e.preventDefault(); attempt(() => tell($('words').value)); };
editor.on('change', () => {
    if (quiet) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
        timer = 0;
        let problem;
        try { problem = JSON.parse(editor.value); } catch (e) { app.status.error(`The text is not whole yet: ${e.message}`); return; }
        if (!now().problem || JSON.stringify(problem) !== JSON.stringify(now().problem)) attempt(() => change(problem, { keep: now().answer, said: 'the text was changed' }));
    }, 700);
});
$('undo').onclick = () => step(-1); $('redo').onclick = () => step(1);
$('anew').onclick = () => { if (waiting()) app.status.error(WAIT); else if (now().problem) attempt(() => change(now().problem, { said: 'planned anew, nothing kept' })); };
document.addEventListener('keydown', (e) => {
    // The text and the field have an undo of their own.
    if (!(e.ctrlKey || e.metaKey) || editor.focused || document.activeElement === $('words')) return;
    const key = e.key.toLowerCase(), by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); step(by); }
});
function sample(name) { return change(structuredClone(PROBLEMS[name]), { anew: true, said: `the example ${name}` }); }
for (const name of Object.keys(PROBLEMS)) { const o = el('option', '', PROBLEMS[name].name); o.value = name; $('samples').append(o); }
$('samples').onchange = () => { const name = $('samples').value; $('samples').value = ''; if (name) attempt(() => sample(name)); };

$('open').onclick = () => attempt(async () => { const [path] = [].concat((await showOpenFileDialogAsync('Problems|json')) || []); if (path) await load(path); });
function load(path) { const p = JSON.parse(require('fs').readFileSync(path, 'utf8')); return change(p, { anew: true, said: `opened ${path.split(/[\\/]/).pop()}` }); }
$('save').onclick = () => attempt(async () => {
    const { problem } = now();
    if (!problem) return;
    const [path] = [].concat((await showSaveFileDialogAsync('Problem, report, workbook, calendar or picture|json;pdf;html;xlsx;ics;png;svg', `${problem.name || 'plan'}.json`)) || []);
    if (path) store(path);
});
/** Writes the problem as .json, and the plan as anything else. */
function store(path) {
    const { problem, answer } = now();
    if (/\.json$/i.test(path)) require('fs').writeFileSync(path, textOf(problem)); else { if (!answer) throw new Error('There is no plan yet'); save(path, problem, answer); }
    app.status.ok(`Saved ${path}`);
}
let width = 0;
new ResizeObserver(() => { const w = $('desk').clientWidth; if (Math.abs(w - width) > 4 && !held) { width = w; if (now().answer) paper(); } }).observe($('desk'));

/** The page for whoever drives it from outside: every change goes the way a person's does; answers are text or plain data. */
globalThis.plan = {
    examples: EXAMPLES, get problem() { return now().problem; }, get answer() { return now().answer; }, get cost() { return now().cost; }, get wrong() { return desk.wrong; }, get busy() { return desk.busy; },
    say: async (sentence) => { await tell(sentence); return plan.describe(); }, set: async (problem) => { await change(problem, { keep: now().answer, said: 'the problem was set' }); return plan.describe(); },
    describe: () => [...desk.wrong, ...(now().cost ? now().cost.say : []), now().answer ? say(now().answer) : 'There is no plan yet.'].join('\n'), undo: () => step(-1), redo: () => step(1), save: store, solve, repair,
};
/** For the tests, which drive the page as a person does. */
globalThis.__plan = { desk, editor, now, sample, load, store, get picture() { return picture; } };
attempt(() => sample('kitchen'));
