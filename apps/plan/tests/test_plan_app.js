// The page as a person uses it: a sentence, a task and a shift dragged, the text changed, undo.
//
// Run: bash scripts/validate.sh apps/plan
import { check, clickOn, done, eq, frames, setValue, shot, test, text, typeInto, waitFor } from '/lib/kit/test.js';
import { understand } from '/app/words.js';

const { desk, editor, now, sample, store } = globalThis.__plan;
/** Waits for a state other than `before`. How many there are says nothing: after an undo those undone are still there. */
const wait = (before, what) => { waitFor(() => desk.at >= 0 && now() !== before && !desk.busy, `${what || 'a plan'} (${text('#status')})`, 60000); frames(3); };
const tell = (s) => { const before = now(); typeInto('#words', s); clickOn('#say button'); wait(before, s); };
const taskOf = (id) => now().answer.tasks.find((t) => t.id === id);
/** Drags the middle of a spot by so many px, through the page's own input. */
function drag(key, dx, dy) {
    const b = document.querySelector(`.spot[data-key="${key}"]`); check(b, `no spot ${key}`); b.scrollIntoView({ block: 'center', inline: 'center' }); frames(2);
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, before = now();
    mouseDown(x, y); frames(1); mouseMove(x + dx / 2, y + dy / 2); frames(1); mouseMove(x + dx, y + dy); frames(1); mouseUp(x + dx, y + dy); wait(before,`what was dragged: ${key}`);
}

wait(null, 'the first example');
setValue('#time', '1');
test('the example stands there, with how good it is and why', () => {
    eq(now().answer.kind, 'project'); check(document.querySelectorAll('.spot').length === now().answer.tasks.length, 'a spot for each task'); check(/Why it is so/.test(text('#side')), text('#side')); shot('kitchen');
});
test('a sentence changes it, and says what it cost', () => {
    tell('top takes 3 days longer'); check(/The end/.test(text('#side')) && /What it cost/.test(text('#side')), text('#side')); eq(now().problem.tasks.find((t) => t.id === 'top').guess, ['8d', '9d', '12d']);
    clickOn('#undo'); eq(now().problem.tasks.find((t) => t.id === 'top').guess[0], '5d'); clickOn('#redo'); eq(now().problem.tasks.find((t) => t.id === 'top').guess[0], '8d'); clickOn('#undo');
});
test('a sentence that is not understood changes nothing', () => {
    const at = desk.at; typeInto('#words', 'make it nicer'); clickOn('#say button'); frames(5); eq(desk.at, at); check(/Not understood/.test(text('#status')), text('#status'));
});
test('a task is dragged a week on, and what waits for it follows', () => {
    const before = taskOf('lights').start; drag('lights', 7 * globalThis.__plan.picture.axis.day, 0);
    check(taskOf('lights').start.slice(0, 10) > before.slice(0, 10), `${before} to ${taskOf('lights').start}`); eq(now().answer.faults, []); check(now().problem.tasks.find((t) => t.id === 'lights').notBefore, 'held there'); shot('dragged');
    clickOn('#undo'); eq(taskOf('lights').start, before);
});
test('the text is changed by hand', () => {
    const before = now(); editor.value = editor.value.replace('"A new kitchen"', '"The old kitchen"'); wait(before, 'the text to be planned'); eq(now().answer.name, 'The old kitchen');
});
test('a shift is dragged to somebody else, and the needs are still met', () => {
    const before = now();
    // An example chosen just after typing is not taken back by the text.
    editor.value = editor.value.replace('"The old kitchen"', '"No kitchen"'); sample('clinic'); wait(before, 'the clinic'); frames(60); eq(now().answer.kind, 'roster'); setValue('#time', '3');
    const a = now().answer, day = a.dates.findIndex((_, d) => a.people[8].days[d] && !a.people[9].days[d]), shift = a.people[8].days[day]; check(day >= 0, 'a day to change'); drag(`8:${day}`, 0, globalThis.__plan.picture.grid.high);
    eq([now().answer.people[8].days[day], now().answer.people[9].days[day]], [null, shift]); eq(now().problem.people[9].fixed[a.dates[day]], shift); check(/changed/.test(text('#side')), text('#side')); shot('roster');
});
test('one is begun from nothing', () => {
    for (const s of ['new project Shed from 2026-03-02', 'add person Ann who can building', 'add Base 2 days needs Ann', 'add Walls 3 days after Base needs building']) tell(s);
    eq(now().answer.finish, '2026-03-06T17:00'); eq(now().answer.faults, []);
    const dir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'bro-plan-')); store(`${dir}/shed.json`); eq(JSON.parse(require('fs').readFileSync(`${dir}/shed.json`, 'utf8')).tasks.length, 2); require('fs').rmSync(dir, { recursive: true, force: true });
});
test('the forms of a roster', () => {
    let p = understand('new roster Ward from 2026-03-02 for 2 weeks', null).problem; eq(p.days, 14);
    for (const s of ['shift Early from 7:00 to 15:00', '2 on Early mon-fri', '1 on Early', 'add Ann 36 h who can lead', 'add Bo', 'Ann is off on 5 March to 7 March', 'Bo wants off on 8 March', 'Bo works Early on 9 March', 'at most 5 days in a row', '11 hours rest']) p = understand(s, p).problem;
    eq(p.needs, [{ shift: 'Early', count: 2, days: 'mon-fri' }, { shift: 'Early', count: 1 }]); eq(p.people[0], { id: 'Ann', hours: 36, skills: ['lead'], off: [['2026-03-05', '2026-03-07']] }); eq(p.people[1].fixed, { '2026-03-09': 'Early' }); eq(p.rules, { inRow: 5, rest: 11 });
});
done('plan app');
