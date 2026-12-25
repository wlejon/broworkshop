// The page as a person uses it: the text typed, pages opened, a finding chosen, mended, published. And the text's own forms.
//
// Run: bash scripts/validate.sh apps/site
import { check, clickOn, done, eq, frames, setValue, shot, test, text, throws, typeInto, waitFor } from '/lib/kit/test.js';
import { build, mendProject, placeIn, sectionsOf } from '/app/text.js';
import { SAMPLES } from '/app/samples.js';

const { desk, editor, now } = globalThis.__site, fs = require('fs'), path = require('path'), root = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-site-app-'));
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

wait('the first example', () => desk.report);
test('the page stands there at three widths, and is sound', () => {
    eq(desk.shown.map((s) => s.width), [360, 768, 1280]); eq(document.querySelectorAll('.page canvas').length, 3);
    check(!desk.report.faults.some((f) => f.severity !== 'note'), desk.report.text); shot('boatyard');
});
test('the text is typed, and the page follows', () => {
    editor.value = editor.value.replace('kept over winter', 'kept').replace('Two boatbuilders', 'Three boatbuilders');
    wait('the text to be taken', () => desk.at === 1 && desk.report); check(desk.built.files.get('/index.html').includes('Three boatbuilders'), 'the new words');
    clickOn('#undo'); wait('undo'); check(editor.value.includes('Two boatbuilders'), 'the words before'); clickOn('#redo'); wait('redo'); check(editor.value.includes('Three'), 'and again'); clickOn('#undo'); wait('undo');
});
test('a mistake in the text is said, and the page stays', () => {
    const at = desk.at, was = editor.value; editor.value = was.replace('::: hero', '::: heroes');
    wait('the mistake', () => desk.wrong); check(/no block heroes/.test(text('#findings')) && /index\.md/.test(text('#findings')), text('#findings')); eq(document.querySelectorAll('.page canvas').length, 3);
    clickOn('#undo'); wait('undo', () => desk.report); eq([desk.at, editor.value], [at, was]);
});
test('another page, by the list and by a link in the picture', () => {
    setValue('#page', '/work/'); wait('the page', () => desk.page === '/work/' && desk.report); eq(desk.file, 'work.md');
    const s = desk.shown[2], link = s.links.find((l) => l.to === '/ask/'); check(link, 'a link to /ask/'); const r = s.page.getBoundingClientRect(), x = r.left + (link.x + link.w / 2) * s.scale, y = r.top + (link.y + link.h / 2) * s.scale;
    mouseMove(x, y); frames(1); eq(text('#where'), 'Go to /ask/'); mouseDown(x, y); frames(1); mouseUp(x, y); wait('the link', () => desk.page === '/ask/' && desk.report); eq(desk.file, 'ask.md');
});
test('a file is added and removed', () => {
    typeInto('#name', 'where.md'); clickOn('#new button'); wait('the file', () => desk.file === 'where.md' && desk.report); check(desk.built.pages.some((p) => p.path === '/where/'), 'it is a page');
    clickOn('#remove'); wait('it to go', () => !now().has('where.md') && desk.report); throws(() => site.read('where.md'), /no file/);
});
test('an old page: findings are pinned to their elements, and one is chosen', () => {
    settled(site.sample('An old page'), 'the example'); const f = desk.report.faults, n = f.findIndex((x) => x.fault === 'contrast' && x.selector); check(n >= 0, desk.report.text);
    for (const fault of ['sideways', 'alt', 'headings', 'label', 'focus', 'jump', 'meta', 'lang']) check(f.some((x) => x.fault === fault), `${fault} in ${desk.report.text}`);
    check(document.querySelector(`.pin[data-n="${n}"]`), 'a pin'); clickOn(`.finding[data-n="${n}"]`); waitFor(() => desk.chosen, 'the finding'); frames(3);
    check(document.querySelectorAll('.card').length >= 1 && /contrast/.test(text('.card')), 'its sentence beside it');
    eq(editor.value.slice(editor.selections[0].anchor, editor.selections[0].head).slice(0, 11), 'Forty plots'); shot('old');
});
test('mended with one click, and undone', () => {
    const before = editor.value; clickOn('#mend'); wait('mending', () => /Mended/.test(text('#status')));
    check(/width="320" height="180"/.test(site.read('index.html')) && /viewport/.test(site.read('index.html')) && /tabindex="0"/.test(site.read('index.html')), site.read('index.html')); check(!/banner|counter/.test(site.read('old.css')), 'rules without a use are gone');
    check(!desk.report.faults.some((f) => f.fault === 'jump'), 'the picture keeps its place'); shot('mended'); clickOn('#undo'); wait('undo'); eq(editor.value, before);
});
test('published only without errors, or when told to', () => {
    const out = path.join(root, 'old'); let said = ''; try { settled(site.publish(out), 'publishing'); } catch (e) { said = e.message; } check(/Not published: there are \d+ errors/.test(said) && !fs.existsSync(out), said);
    settled(site.publish(out, { anyway: true }), 'publishing anyway'); check(fs.existsSync(path.join(out, 'prices', 'index.html')), 'the folder');
});
test('saved, opened again, and published', () => {
    settled(site.sample('A boatyard'), 'the example'); const src = path.join(root, 'src'), out = path.join(root, 'out'); site.save(src);
    settled(site.open(src), 'the folder'); eq(site.files.length, SAMPLES['A boatyard'].length); settled(site.remove('ask.md'), 'removing'); check(/ask/.test(site.describe()), 'links to it are dead'); site.save(); check(!fs.existsSync(path.join(src, 'ask.md')), 'it is gone from the folder too');
    settled(site.undo(), 'undo'); const r = settled(site.publish(out), 'publishing'); check(r.written.length > 8 && fs.existsSync(path.join(out, 'notes', 'steaming-a-rib', 'index.html')), JSON.stringify(r));
    throws(() => site.save(out), /not empty/);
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
fs.rmSync(root, { recursive: true, force: true });
done('site app');
