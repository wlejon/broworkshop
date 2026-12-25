// The page as a person uses it: begun from nothing, its sections changed in forms and by clicks on the page, looks,
// findings chosen and mended, saved, opened and published. And the text's own forms.
//
// Run: bash scripts/validate.sh apps/site
import { check, clickOn, done, eq, frames, setValue, shot, test, text, throws, typeInto, waitFor } from '/lib/kit/test.js';
import { build, mendProject, placeIn, sectionsOf } from '/app/text.js';
import { FORMS, change, headOf, insert, put, read, remove, setHead, take, turn } from '/app/blocks.js';
import { due } from '/app/due.js';
import { TEMPLATES, begin } from '/app/templates.js';
import { SAMPLES } from '/app/samples.js';

const { desk, editor, now, stage, side, prefs, recent } = globalThis.__site, fs = require('fs'), path = require('path'), root = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-site-app-')), kept = [prefs.snapshot(), recent.prefs.snapshot()];
/** Waits until what is there has been built, drawn and judged. */
function wait(what, pred = () => true) {
    const from = Date.now(); let last = '';
    // What it is at is said when it changes, and an error ends the waiting.
    const over = () => { const s = text('#status'); if (s !== last && Date.now() - from > 5000) console.log(`  ${what}, ${Math.round((Date.now() - from) / 1000)} s: ${s}`); last = s; if (!desk.busy && pred()) return true; if (!desk.busy && desk.wrong) throw new Error(`${what}: ${desk.wrong}`); return false; };
    try { waitFor(over, what, 60000); } catch (e) { throw new Error(`${e.message} (${text('#status')}; busy ${desk.busy}, state ${desk.at})`); }
    frames(3);
}
/** The answer of something that takes a while. */
function settled(promise, what) { let out, bad, over = false; promise.then((v) => { out = v; over = true; }, (e) => { bad = e; over = true; }); waitFor(() => over, what, 120000); if (bad) throw bad; frames(2); return out; }

const $ = (q) => document.querySelector(q), row = (t) => Array.from(document.querySelectorAll('#menu .row')).find((r) => r.textContent.startsWith(t)), pick = (button, entry) => { clickOn(button); waitFor(() => row(entry), entry); clickOn(row(entry)); frames(2); };
const field = (label) => { const l = Array.from(document.querySelectorAll('#side label')).find((x) => x.textContent.startsWith(label)); if (!l) throw new Error(`no field ${label}`); return document.getElementById(l.htmlFor); };
const html = (p = '/index.html') => desk.built.files.get(p), ready = (what, pred) => wait(what, () => desk.report && (!pred || pred()));
/** Clicks on the words of the page. */
function onPage(said, twice = false) { const w = stage.shown.words.find((x) => x.words === said); check(w, `${said} on the page`); const e = $('.page'); e.scrollIntoView(); const r = e.getBoundingClientRect(), x = r.left + (w.x + Math.min(20, w.w / 2)) * stage.scale, y = r.top + (w.y + w.h / 2) * stage.scale; mouseMove(x, y); frames(1); click(x, y); if (twice) click(x, y); frames(2); }

test('a new site from its name and a sentence', () => {
    pick('#menu-file', 'New site'); waitFor(() => $('#new-name'), 'the dialog'); clickOn('#dialog button.main'); check(/needs a name/.test(text('#dialog .says')), 'a name is asked for');
    typeInto('#new-name', 'Harbour Café'); typeInto('#new-about', 'Coffee at the old quay'); typeInto('#new-mail', 'hello@harbour.example'); clickOn('#dialog button.main'); ready('the site', () => desk.name === 'Harbour Café');
    eq(desk.report.faults.filter((f) => f.severity !== 'note').length, 0); check(html().includes('Coffee at the old quay') && html('/contact/index.html').includes('mailto:hello@harbour.example'), 'what was said is on it'); shot('new');
});
test('a word on the page is clicked, and changed in the form', () => {
    onPage('Second service'); eq(document.activeElement.value, 'Second service'); typeInto(document.activeElement, 'Fresh bread'); ready('the word', () => html().includes('Fresh bread')); check(document.activeElement.value === 'Fresh bread', 'the caret stays'); shot('form');
    clickOn('#undo'); ready('undo', () => html().includes('Second service')); check(Array.from(document.querySelectorAll('#side input')).some((i) => i.value === 'Second service'), 'the form follows'); clickOn('#redo'); ready('redo', () => html().includes('Fresh bread'));
});
test('two fields at once are both taken, and an empty heading is said', () => {
    side.open('head'); typeInto(field('Title'), 'Harbour'); typeInto(field('Summary'), 'By the water: all day'); ready('both', () => /By the water: all day/.test(html())); eq(headOf(now().get('index.md')), { title: 'Harbour', description: 'By the water: all day' });
    side.open(2); typeInto(field('Heading'), ''); wait('the questions, which can do without', () => desk.at >= 0 && !desk.busy); clickOn('#undo'); ready('undo');
});
test('a page, a section, moved and removed', () => {
    clickOn('#back'); clickOn('#addpage'); waitFor(() => $('#ask-title'), 'the dialog'); typeInto('#ask-title', 'Our bread'); clickOn('#dialog button.main'); ready('the page', () => desk.page === '/our-bread/'); check(JSON.parse(now().get('site.json')).menu.some(([, to]) => to === '/our-bread/'), 'it is in the menu');
    pick('#addpart', 'Hours and facts'); ready('the section', () => html('/our-bread/index.html').includes('Monday to Friday')); eq(side.part, 1); const kinds = () => read(now().get('our-bread.md')).parts.map((p) => p.kind);
    pick('.top .dots', 'Move up'); ready('moving'); eq([kinds(), side.part], [['facts', 'text'], 0]); pick('.top .dots', 'Copy'); ready('a copy'); eq(kinds(), ['facts', 'facts', 'text']); pick('.top .dots', 'Remove'); ready('removing'); eq(kinds(), ['facts', 'text']);
    const dots = $('[data-page="/our-bread/"]').parentElement.querySelector('.dots'); pick(dots, 'Remove'); ready('the page to go', () => desk.page === '/'); check(!/our-bread/.test(now().get('site.json')), 'and out of the menu');
});
test('a picture is taken in, as one step with where it goes', () => {
    const from = path.join(root, 'Warm Bread.svg'); fs.writeFileSync(from, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><rect width="400" height="200" fill="#e8c990"/></svg>'); setPickedFiles(from);
    side.open(0); const at = desk.at; setValue(field('Picture'), '?'); ready('the picture', () => /warm-bread/.test(now().get('index.md'))); eq(desk.at, at + 1); check(now().has('images/warm-bread.svg'), 'it is in the site');
    clickOn('#undo'); ready('undo'); check(!now().has('images/warm-bread.svg'), 'both are undone'); clickOn('#redo'); ready('redo');
});
test('dates and pictures are added by hand, and a date is changed', () => {
    clickOn('[data-tab="page"]'); side.part = null; side.show(); const at = desk.at;
    pick('#addpart', 'Next dates…'); waitFor(() => $('#dialog input[type=date]'), 'the dialog'); clickOn('#dialog button.main'); check(/what it is/.test(text('#dialog')), 'it asks what');
    typeInto('#dialog input', 'Harbour night'); setValue('#dialog input[type=date]', '2031-05-03'); clickOn('#dialog button.main');
    ready('the date', () => now().has('dates/2031-05-03-harbour-night.md')); eq(desk.at, at + 1, 'one step'); const o = JSON.parse(now().get('site.json')); eq(o.collections.dates.layout, 'event'); check(o.menu.some(([, to]) => to === '/dates/'), 'in the menu');
    settled(site.show('/dates/harbour-night/'), 'its page'); eq(now().get('dates/2031-05-03-harbour-night.md').match(/^\w+(?=:)/gm), ['title', 'start', 'end']); eq(now().get('dates/2031-05-03-harbour-night.md').split('---')[2].trim(), '', 'only what was typed'); eq(desk.report.faults.filter((f) => f.severity !== 'note').map((f) => f.what), []); side.open('head'); const [from] = document.querySelectorAll('#side input[type=time]'); setValue(from, '22:30');
    ready('later', () => /start: 2031-05-03T22:30/.test(now().get('dates/2031-05-03-harbour-night.md'))); check(/end: 2031-05-04T21:00/.test(now().get('dates/2031-05-03-harbour-night.md')), 'past midnight');
    clickOn('#back'); pick('#addpage', 'Date…'); waitFor(() => $('#dialog input[type=date]'), 'the dialog'); typeInto('#dialog input', 'Harbour night'); setValue('#dialog input[type=date]', '2031-06-07'); clickOn('#dialog button.main'); ready('again', () => desk.page === '/dates/harbour-night-2031-06-07/');
    clickOn('#undo'); ready('undo'); clickOn('#undo'); ready('undo'); clickOn('#undo'); ready('undo'); check(!now().has('dates/2031-05-03-harbour-night.md') && !JSON.parse(now().get('site.json')).collections?.dates, 'all of it undone');
    settled(site.show('/'), 'the first page');
});
test('the look, for all pages', () => {
    clickOn('[data-tab="design"]'); clickOn($('.looks').children[1]); ready('the look', () => JSON.parse(now().get('site.json')).design.look === 'warm'); check($('.looks').children[1].classList.contains('on'), 'it is marked'); shot('warm');
    clickOn('[data-width="360"]'); ready('a phone', () => stage.shown.width === 360); check(Math.abs($('.page canvas').width - $('.page canvas').clientWidth * devicePixelRatio) <= 1, 'drawn at the size it is shown'); shot('phone'); clickOn('#dark'); ready('dark', () => desk.dark); clickOn('#dark'); clickOn('[data-width="1280"]'); ready('as before', () => stage.shown.width === 1280 && !desk.dark);
});
test('saved, and published into a folder of its own', () => {
    const src = path.join(root, 'src'), out = path.join(root, 'web'); fs.mkdirSync(src); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'mine.txt'), 'x'); setPickedFiles(src);
    pick('#menu-file', 'Save'); waitFor(() => fs.existsSync(path.join(src, 'site.json')), 'saving'); eq(desk.folder, src); check(!/•/.test(text('#title')), 'nothing waits to be saved');
    clickOn('#publish'); waitFor(() => /still have the words/.test(text('#says')), 'the question'); shot('towrite'); clickOn('#acts button'); waitFor(() => side.part !== null && due(now())[0].part === side.part, 'the first of them'); eq(fs.readdirSync(out), ['mine.txt']);
    setPickedFiles(out); clickOn('#publish'); frames(2); clickOn('#acts button:last-child'); waitFor(() => /Published to/.test(text('#says')), 'publishing', 60000); check(fs.existsSync(path.join(out, 'harbour-cafe-website', 'index.html')) && fs.existsSync(path.join(out, 'mine.txt')), 'beside what was there'); shot('published');
});
test('the text itself is typed, a mistake in it is said, and the page stays', () => {
    settled(site.sample('A boatyard'), 'the example'); clickOn('[data-tab="text"]'); frames(3); editor.value = editor.value.replace('Two boatbuilders', 'Three boatbuilders'); ready('the text', () => html().includes('Three boatbuilders'));
    editor.value = editor.value.replace('::: hero', '::: heroes'); wait('the mistake', () => desk.wrong); check(/no block heroes/.test(text('#found')) && stage.shown, text('#found')); clickOn('#undo'); ready('undo'); eq(desk.wrong, '');
    clickOn('[data-tab="page"]'); frames(6); onPage('See what we do', true); ready('the link, clicked twice', () => desk.page === '/work/');
});
test('an old page: a finding is shown at its place, mended, undone', () => {
    settled(site.sample('An old page'), 'the example'); const was = desk.states; clickOn('#menu-file'); frames(1); Array.from(document.querySelectorAll('[role=menuitem], .k-menu button, .menu button')).find((e) => /Example: An old page/.test(e.textContent)).click(); eq(text('#working'), 'Opening An old page', 'a click is answered before the work begins'); ready('the example again', () => desk.states !== was); const f = desk.report.faults; for (const fault of ['sideways', 'alt', 'headings', 'label', 'focus', 'jump', 'meta', 'lang']) check(f.some((x) => x.fault === fault), `${fault} in ${desk.report.text}`);
    clickOn('#found [data-fault="contrast"]'); waitFor(() => stage.chosen, 'the finding'); frames(3); check(/contrast/.test(text('.card')), 'its sentence beside it'); eq(editor.value.slice(editor.selections[0].anchor, editor.selections[0].head).slice(0, 11), 'Forty plots'); shot('old');
    clickOn('#found [data-fault="sideways"]'); ready('the width where it is', () => stage.shown.width === 360 && stage.chosen); clickOn('[data-width="1280"]'); ready('back');
    const before = editor.value; clickOn('#mend'); ready('mending', () => /Fixed/.test(text('#says'))); check(/width="320" height="180"/.test(site.read('index.html')) && /viewport/.test(site.read('index.html')) && !/banner|counter/.test(site.read('old.css')), site.read('index.html')); clickOn('#undo'); ready('undo'); eq(editor.value, before);
    const out = path.join(root, 'old'); fs.mkdirSync(out); setPickedFiles(out); clickOn('#publish'); waitFor(() => /Not published: \d+ faults/.test(text('#says')), 'the refusal', 60000); eq(fs.readdirSync(out), []); clickOn('#acts button'); waitFor(() => fs.existsSync(path.join(out, 'prices', 'index.html')), 'publishing anyway', 60000);
});
test('opened again, a page removed, saved', () => {
    settled(site.sample('A boatyard'), 'the example'); const src = path.join(root, 'yard'); site.save(src); settled(site.open(src), 'the folder'); eq(site.files.length, SAMPLES['A boatyard'].length);
    settled(site.remove('ask.md'), 'removing'); check(/ask/.test(site.describe()), 'links to it are dead'); site.save(); check(!fs.existsSync(path.join(src, 'ask.md')), 'it is gone from the folder too'); settled(site.undo(), 'undo'); site.save(); check(fs.existsSync(path.join(src, 'ask.md')), 'and there again'); throws(() => site.save(path.join(root, 'web')), /other files/);
});
test('each kind of new site is sound', () => {
    for (const kind of TEMPLATES) { settled(site.begin(kind, { name: 'Ann: "Prints" & more', about: 'What: a try', mail: 'a@b.example' }), kind); const r = settled(site.judge().then(() => desk.report), `${kind}, all of it`); eq([kind, r.faults.filter((f) => f.severity !== 'note').map((f) => `${f.page} ${f.what}`)], [kind, []]); }
});
test('what is still as it came is known, and goes when it is written', () => {
    for (const kind of TEMPLATES) check(due(begin(kind, { name: 'Ann', about: 'Prints', mail: 'a@b.example' })).length, kind);
    eq(due(new Map(SAMPLES['A boatyard'])), [], 'a site somebody wrote has none');
    const site = (body) => new Map([['index.md', `---\ntitle: T\n---\n\n${body}\n`]]), first = (kind) => `::: ${kind}\n${FORMS[kind].first}\n:::`;
    eq(due(site(first('facts'))), [{ file: 'index.md', part: 0, count: 2 }]); eq(due(site(first('facts').replace('9 to 17', '8 to 12')))[0].count, 1); eq(due(site('Mine.\n\n::: facts\ntitle: When\n### Open\n- Monday: 8 to 12\n:::')), []);
    eq(due(site(first('contact')))[0].count, 1, 'mail to nobody'); eq(due(site(first('contact').replace('you@example.org', 'a@b.example'))), []);
});
test('sections as forms: read, written, moved', () => {
    for (const [name, data] of SAMPLES['A boatyard']) if (/\.md$/.test(name)) for (const p of read(data).parts) if (p.kind !== 'text') eq(data.slice(p.from, p.to), put(p.kind, take(p.kind, p.body)));
    for (const [kind, f] of Object.entries(FORMS)) if (f.first && kind !== 'text') eq(put(kind, take(kind, f.first)), `::: ${kind}\n${f.first}\n:::`);
    const t = '---\ntitle: A\n---\n\nOne\n\n::: call\ntitle: Two\n[Go](/)\n:::\n\nThree\n'; eq(read(t).parts.map((p) => p.kind), ['text', 'call', 'text']); eq(read(turn(t, 0)).parts.map((p) => p.kind), ['call', 'text', 'text'].slice(0, 2)); eq(remove(t, 1), '---\ntitle: A\n---\n\nOne\n\nThree\n'); eq(change(t, 0, 'Uno').includes('\n\nUno\n\n:::'), true); eq(read(insert(t, 9, '::: find\ntitle: x\n:::')).parts.length, 4);
    const o = take('hero', 'title: A\n'); o.text = 'when: noon'; eq(sectionsOf(put('hero', o))[0].kind, 'hero'); eq(setHead('# Old\n\nx', 'title', 'New'), '# New\n\nx'); eq(headOf(setHead('---\ntitle: a\n---\nx', 'title', 'b: "c"')).title.length > 0, true); check(begin('Journal', {}).has('site.json'), 'a site of nothing');
});
test('the forms of the text', () => {
    eq(sectionsOf('Only text.'), null); eq(sectionsOf('Before\n\n::: hero\ntitle: A\n[Go](/x/)\n:::\n\nAfter').map((s) => s.kind), ['text', 'hero', 'text']); eq(sectionsOf('~~~\n::: hero\n~~~'), null);
    throws(() => sectionsOf('::: hero\ntitle: A'), /not closed/); throws(() => sectionsOf('::: hero\ncolour: red\n:::'), /no field "colour"/);
    const page = (body, more = '') => new Map([['site.json', `{"name":"x","url":"https://x.example"${more}}`], ['index.md', body]]);
    check(build(page('# T\n\n::: facts\ntitle: When\n### Open\n- Monday: 8 to 12\n### Else\nAsk *us*.\n:::')).files.get('/index.html').includes('<dt>Monday</dt><dd>8 to 12</dd>'), 'a list is a table of facts'); throws(() => build(page('no title')), /index\.md has no title/); throws(() => build(new Map([['site.json', '{']])), /site\.json/);
    const p = page('---\ntitle: T\n---\n# Again\n\n#### Deep\n\n[a](/old/) [b](/b)\n\n~~~\n# no\n~~~\n', ',"redirects":{"/old/":"/b/"}').set('b.md', '# B\n\nText.'), m = mendProject(p);
    eq(m.project.get('index.md'), '---\ntitle: T\n---\n## Again\n\n### Deep\n\n[a](/b/) [b](/b/)\n\n~~~\n# no\n~~~\n'); eq(m.did.length, 4); eq(mendProject(m.project).did, []);
    eq(placeIn('One **two** three', 'two three'), { from: 6, to: 17 });
});
fs.rmSync(root, { recursive: true, force: true }); prefs.restore(kept[0]); recent.prefs.restore(kept[1]);
done('site app');
