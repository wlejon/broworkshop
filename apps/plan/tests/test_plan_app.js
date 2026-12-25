// The page as a person uses it: a sentence, a task and a shift dragged or changed at the right, a
// project and a roster begun by their forms, the text changed, undo.
//
// Run: bash scripts/validate.sh apps/plan
import { check, clickOn, done, eq, frames, press, setValue, shot, test, text, typeInto, waitFor } from '/lib/kit/test.js';
import { nameOf } from '/lib/plan/common.js';
import { readied } from '/app/wishes.js';
import { understand } from '/app/words.js';

const { desk, editor, now, sample, store } = globalThis.__plan;
/** Waits for a state other than `before`. How many there are says nothing: after an undo those undone are still there. */
const wait = (before, what) => { waitFor(() => desk.at >= 0 && now() !== before && !desk.busy, `${what || 'a plan'} (${text('#status')})`, 60000); frames(3); };
const tell = (s) => { const before = now(); typeInto('#words', s); press('Enter'); wait(before, s); };
const all = (s) => [...document.querySelectorAll(s)], { plan } = globalThis;
/** Chooses from the menu of a button. */
const pick = (menu, label) => { clickOn(menu); frames(1); const row = all('#menu .row').find((x) => x.textContent.startsWith(label)); check(row, `no '${label}' in ${menu}`); clickOn(row); frames(3); };
/** Presses a dialog's button and waits for the plan it makes. */
const take = (what) => { const before = now(); clickOn('#dialog button.main'); wait(before, what); };
const taskOf = (id) => now().answer.tasks.find((t) => t.id === id);
/** Drags the middle of a spot by so many px, through the page's own input. */
function drag(key, dx, dy) {
    const b = document.querySelector(`.spot[data-key="${key}"]`); check(b, `no spot ${key}`); b.scrollIntoView({ block: 'center', inline: 'center' }); frames(2);
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, before = now();
    mouseDown(x, y); frames(1); mouseMove(x + dx / 2, y + dy / 2); frames(1); mouseMove(x + dx, y + dy); frames(1); mouseUp(x + dx, y + dy); wait(before,`what was dragged: ${key}`);
}

test('it begins with nothing planned: a new plan, or an example', () => {
    frames(3); check(document.body.classList.contains('starting') && all('#start .examples button').length > 3, 'the start'); shot('plan_start');
    clickOn(all('#start .examples button').find((b) => b.textContent === 'A new kitchen'));
});
wait(null, 'the first example');
plan.seconds = 1;
test('the example stands there, with how good it is and why', () => {
    eq(now().answer.kind, 'project'); check(document.querySelectorAll('.spot').length === now().answer.tasks.length, 'a spot for each task'); check(/Finished.*to spare/s.test(text('#side')) && !/undefined|NaN/.test(text('#side')), text('#side')); shot('kitchen');
});
test('a sentence changes it, and says what it cost', () => {
    tell('top takes 3 days longer'); check(/Last change.*\+\d+ days/s.test(text('#side')), text('#side')); check(plan.cost.say.length > 1, 'and in sentences'); eq(now().problem.tasks.find((t) => t.id === 'top').guess, ['8d', '9d', '12d']);
    clickOn('#undo'); eq(now().problem.tasks.find((t) => t.id === 'top').guess[0], '5d'); clickOn('#redo'); eq(now().problem.tasks.find((t) => t.id === 'top').guess[0], '8d'); clickOn('#undo');
});
test('a sentence that is not understood changes nothing', () => {
    const at = desk.at; typeInto('#words', 'make it nicer'); press('Enter'); frames(5); eq(desk.at, at); check(/Not understood/.test(text('#status')) && text('#status').length < 120, text('#status'));
    typeInto('#words', 'redo'); press('Enter'); frames(5); eq(desk.at, at + 1); typeInto('#words', 'undo'); press('Enter'); frames(5); eq(desk.at, at);
});
/** Asks in the field, and gives what the status line says; nothing of the plan may change. */
const ask = (q) => { const before = now(); typeInto('#words', q); press('Enter'); frames(3); eq(now(), before, `${q} changed the plan`); return text('#status'); };
test('questions of a project are answered, and what they are about is picked out', () => {
    const { tasks, finish } = now().answer, most = Math.max(...tasks.map((t) => t.days)), top = tasks.find((t) => t.days === most);
    check(ask('what is the longest task?').includes(top.name), text('#status')); eq(desk.select, { task: top.id }); shot('asked');
    check(ask('When is it finished?').includes(String(+finish.slice(8, 10))), text('#status'));
    check(/^Paint takes 2 working days/.test(ask('how long does Paint take')), text('#status'));
    for (const q of ['what holds up the end?', 'who is busiest?', 'what does it cost?', 'who does Paint?', 'when does Paint start?', 'when is Paint?', 'can Paint slip?', 'what waits for Floor?', 'what does Paint wait for?', 'is anything late?', 'how long does it take?']) { const said = ask(q); console.log(`  ${q}  ${said}`); check(!/Not understood|undefined|NaN|There is no/.test(said), `${q}: ${said}`); }
    check(/Not understood.*what is next/.test(ask('what is the colour of the sky?')), text('#status'));
    clickOn('#paper');
});
test('a task is changed at the right', () => {
    clickOn('.spot[data-key="paint"]'); frames(2); eq(document.querySelector('#t-name').value, 'Paint'); shot('task');
    let before = now(); setValue('#t-long', '4'); wait(before, 'four days'); eq(now().problem.tasks.find((t) => t.id === 'paint').duration, '4d');
    // Two changes one right after the other are both kept.
    before = now(); setValue('#t-notBefore', '2026-04-01'); frames(1); setValue('#t-needs', 'joiner'); wait(before, 'a date and a person'); const t = now().problem.tasks.find((x) => x.id === 'paint'); eq([t.notBefore, Object.keys(t.needs)], ['2026-04-01', ['painting', 'joiner']]);
    before = now(); clickOn('#t-delete'); wait(before, 'without it'); check(!taskOf('paint'), 'deleted'); eq(now().problem.tasks.find((x) => x.id === 'units').after, ['delivery', 'floor+1ed', 'plaster+5ed', 'floor']);
    clickOn('#undo'); clickOn('#undo'); clickOn('#undo'); frames(2); eq(taskOf('paint').days, 2);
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
    editor.value = editor.value.replace('"The old kitchen"', '"No kitchen"'); sample('clinic'); wait(before, 'the clinic'); frames(60); eq(now().answer.kind, 'roster'); plan.seconds = 3;
    const a = now().answer, day = a.dates.findIndex((_, d) => a.people[8].days[d] && !a.people[9].days[d]), shift = a.people[8].days[day]; check(day >= 0, 'a day to change'); drag(`8:${day}`, 0, globalThis.__plan.picture.grid.high);
    eq([now().answer.people[8].days[day], now().answer.people[9].days[day]], [null, shift]); eq(now().problem.people[9].fixed[a.dates[day]], shift); check(/Last change/.test(text('#side')), text('#side')); shot('roster');
    plan.seconds = 1; const first = now(); clickOn(`.spot[data-key="9:${day}"]`); frames(2); check(/Set by hand/.test(text('#side')), text('#side')); clickOn(all('.choices button').find((b) => b.textContent === 'Free')); wait(first, 'free'); eq(now().answer.people[9].days[day], null);
});
test('questions of a roster', () => {
    const { people, dates } = now().answer, date = `${+dates[3].slice(8)} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+dates[3].slice(5, 7) - 1]}`, on = people.filter((p) => p.days[3]);
    const said = ask(`who works on ${date}?`); check(on.length && on.every((p) => said.includes(p.name)), `${said} for ${on.map((p) => p.name)}`);
    for (const q of ['who has the most hours?', 'what is not filled?', `when does ${people[0].name} work?`, `how many hours does ${people[0].name} have?`, `when is ${people[0].name} off?`]) { const s = ask(q); console.log(`  ${q}  ${s}`); check(!/Not understood|undefined|NaN|There is no/.test(s), `${q}: ${s}`); }
});
test('a project and a roster are begun by their forms', () => {
    pick('#file', 'New project'); clickOn('#dialog button.main'); frames(1); check(/name/.test(text('#dialog .says')), text('#dialog .says')); typeInto('#f-name', 'Shed'); setValue('#f-start', '2026-03-02'); typeInto('#f-people', 'Ann, Tom'); take('an empty project'); eq([now().answer, now().problem.resources.length], [null, 2]); check(document.querySelector('#export').disabled, 'nothing to export yet'); shot('empty');
    clickOn('#start button'); frames(2); typeInto('#f-name', 'Base'); typeInto('#f-long', '2'); setValue('#f-who', 'Ann'); take('a task'); pick('#add', 'Task'); typeInto('#f-name', 'Walls'); typeInto('#f-long', '3'); setValue('#f-who', 'Tom'); take('another'); eq([now().answer.finish, now().answer.faults], ['2026-03-06T17:00', []]); check(!document.querySelector('#export').disabled, 'a plan to export');
    pick('#file', 'New roster'); typeInto('#f-name', 'Cafe'); setValue('#f-start', '2026-03-02'); typeInto('#f-people', 'Ann, Bo, Cy, Dee'); take('a roster'); eq([now().answer.people.length, now().answer.dates.length, now().answer.gaps, now().answer.broken], [4, 14, [], []]); check(/All filled/.test(text('#side')), text('#side')); shot('cafe');
});
test('one is begun by sentences', () => {
    for (const s of ['new project Shed from 2026-03-02', 'add person Ann who can building', 'add Base 2 days needs Ann', 'add Walls 3 days after Base needs building']) tell(s);
    eq(now().answer.finish, '2026-03-06T17:00'); eq(now().answer.faults, []);
    const dir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'bro-plan-')); store(`${dir}/shed.json`); eq(JSON.parse(require('fs').readFileSync(`${dir}/shed.json`, 'utf8')).tasks.length, 2); require('fs').rmSync(dir, { recursive: true, force: true });
});
test('one says what is to be done as one would to a friend', () => {
    const said = (...l) => { for (const s of l) tell(s); return now().problem; }, task = (name) => now().problem.tasks.find((t) => nameOf(t) === name), at = (name) => now().answer.tasks.find((t) => t.name === name).start.slice(0, 10);
    said('new project Flat from 2026-03-02', 'paint the kitchen', 'can you please buy brushes on Thursday');
    eq(task('Paint the kitchen').duration, '1d'); eq(at('Buy brushes'), '2026-03-05');
    said('move the kitchen to Friday'); eq(at('Paint the kitchen'), '2026-03-06');
    said('make it 2 days longer'); eq(task('Paint the kitchen').duration, '3d'); said('it takes 2 days'); eq(task('Paint the kitchen').duration, '2d');
    said('postpone it by a week'); eq(at('Paint the kitchen'), '2026-03-13');
    said('buy brushes before paint the kitchen'); eq(task('Paint the kitchen').after.length, 1);
    said('Tom paints the kitchen'); eq(now().problem.resources.map(nameOf), ['Tom']); check(JSON.stringify(task('Paint the kitchen').needs).includes('Tom'));
    said('Tom is sick on March 16th'); check(JSON.stringify(now().problem.resources[0].off).includes('2026-03-16'));
    said('sand the floor for 2 days, then varnish the floor'); eq(task('Sand the floor').duration, '2d'); eq(task('Varnish the floor').after.length, 1);
    said('we work on saturdays too'); eq(now().problem.calendar.days, 'mon-sat');
    said('we have to be finished by April 10th'); eq(now().problem.deadline, '2026-04-10');
    said('rename varnish the floor to oil the floor', 'delete oil the floor'); eq(now().problem.tasks.length, 3);
    // What may be meant in two ways is asked, and a word answers it.
    ask('add Bob'); eq(now().problem.tasks.length, 3); said('person'); eq(now().problem.resources.map(nameOf), ['Tom', 'Bob']);
    ask('delete the piano'); ask('make it nicer'); ask('what is next?'); eq(now().problem.tasks.length, 3);
});
test('people of a roster are off, wish and work as one says it', () => {
    const p = { kind: 'roster', start: '2026-03-02', days: 14, shifts: [{ id: 'Early', from: '7:00', to: '15:00' }, { id: 'Late', from: '15:00', to: '23:00' }], people: [{ id: 'Ann' }, { id: 'Bo' }], needs: [] }, texts = (s) => readied(s, p, null, '2026-03-02').texts;
    eq(texts("Ann can't work on Friday"), ['Ann is off on 2026-03-06']); eq(texts('Bo is on holiday next week'), ['Bo is off from 2026-03-09 to 2026-03-15']); eq(texts("Ann doesn't want to work on Sunday"), ['Ann wants off on 2026-03-08']);
    eq(texts('add Cy and Dee'), ['add Cy', 'add Dee']); eq(texts('2 people per shift'), ['2 on Early', '2 on Late']); eq(texts('night shift from 11pm to 7am'), ['shift Night from 23:00 to 7:00']); eq(texts('put Bo on the late shift on Saturday'), ['Bo works Late on 2026-03-07']);
    eq(texts('no more than 4 days in a row'), ['at most 4 days in a row']); eq(texts('Bo quit'), ['remove Bo']);
});
test('the forms of a roster', () => {
    let p = understand('new roster Ward from 2026-03-02 for 2 weeks', null).problem; eq(p.days, 14);
    for (const s of ['shift Early from 7:00 to 15:00', '2 on Early mon-fri', '1 on Early', 'add Ann 36 h who can lead', 'add Bo', 'Ann is off on 5 March to 7 March', 'Bo wants off on 8 March', 'Bo works Early on 9 March', 'at most 5 days in a row', '11 hours rest']) p = understand(s, p).problem;
    eq(p.needs, [{ shift: 'Early', count: 2, days: 'mon-fri' }, { shift: 'Early', count: 1 }]); eq(p.people[0], { id: 'Ann', hours: 36, skills: ['lead'], off: [['2026-03-05', '2026-03-07']] }); eq(p.people[1].fixed, { '2026-03-09': 'Early' }); eq(p.rules, { inRow: 5, rest: 11 });
});
done('plan app');
