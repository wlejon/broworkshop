// apps/site: a website, its page large at the right, and at the left what is on it: its sections as forms, the
// design, or the text it is all kept as. What would trouble a visitor stands under the page and at its place in
// it. Publishing writes a folder.

import { boot } from '/lib/kit/app.js';
import { clear, h } from '/lib/kit/dom.js';
import { ask, form, menu } from '/lib/kit/float.js';
import { prefStore } from '/lib/kit/prefs.js';
import { recentFiles, startScreen } from '/lib/kit/start.js';
import { found } from '/lib/kit/ui.js';
import { codeEditor } from '/lib/code/index.js';
import { filesIn, judge, slug, writeSite } from '/lib/site/index.js';
import { FORMS, read, titleOf } from './blocks.js';
import { Side } from './side.js';
import { Stage } from './stage.js';
import { TEMPLATES, begin } from './templates.js';
import { due } from './due.js';
import { build as buildNow, isText, mendProject, placeIn } from './text.js';
import { SAMPLES } from './samples.js';

const app = boot({ title: 'Site' }), fs = require('fs'), path = require('path'), $ = (id) => document.getElementById(id), WIDTHS = [360, 768, 1280];
const prefs = prefStore('site.v1', { open: '', folder: '', out: {}, page: '/' }), recent = recentFiles('site');
const editor = codeEditor('#code', { value: '', language: 'markdown', theme: 'dark', minimap: false, wrap: true });
/** `states` are { project, said }; a project is a Map from a file's name to text or bytes (text.js). */
const desk = { states: [], at: -1, file: '', page: '/', width: 1280, dark: false, tab: 'page', built: null, wrong: '', busy: false, report: null, whole: null, folder: null, name: '', known: new Set(), saved: null, fresh: null, small: false };
let staged = null, waiting = [], timer = 0, quiet = 0, join = false, wanted = 0, running = null, press = 0;
const now = () => staged || desk.states[desk.at]?.project || new Map(), words = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`, upper = (t) => t[0].toUpperCase() + t.slice(1);

/** What a project makes. A project is never changed, so the last few made serve again: when one is opened, and going back and on. */
const made = new Map();
function build(project) {
    const built = made.get(project) || buildNow(project);
    made.delete(project); made.set(project, built); if (made.size > 8) made.delete(made.keys().next().value);
    return built;
}

// ---- What is said ----

function note(text, { bad = false, acts = [] } = {}) { $('note').hidden = !text; $('note').classList.toggle('bad', bad); $('says').textContent = text; clear($('acts')).append(...acts.map(([t, run]) => h('button', { type: 'button', onclick: run }, t))); }
$('note').querySelector(':scope > button').onclick = () => note('');
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn) { try { return await fn(); } catch (e) { note(plainly(e.message), { bad: true }); return undefined; } }
/** What the makers of a page complain of, in the words of the forms. */
const plainly = (said) => upper(said.replace(/a section "(\w+)" needs (\w+)/, (_, kind, key) => `${FORMS[kind]?.name || kind} needs ${key === 'title' ? 'a heading' : key === 'items' ? 'something in it' : key}`));
const working = (what) => { $('working').hidden = !what; $('working').textContent = what || ''; };

// ---- The text ----

const editable = (project) => [...project].filter(([, v]) => typeof v === 'string').map(([k]) => k).sort((a, b) => (b === 'site.json') - (a === 'site.json') || a.split('/').length - b.split('/').length || (a < b ? -1 : 1));
const languageOf = (file) => ({ md: 'markdown', json: 'json', css: 'css', js: 'javascript', html: 'html', htm: 'html', svg: 'html' })[file.split('.').pop()] || 'markdown';

/** Makes a project the one that is worked on; `typed` when a form that is open made it. */
function push(project, said, file = '', typed = false) {
    settle();
    desk.states.splice(desk.at + (join && desk.at > 0 ? 0 : 1)); desk.states.push({ project, said }); desk.at = desk.states.length - 1; join = false;
    if (file) desk.file = desk.fresh = file;
    showText(); side.show(typed); keep();
    return follow();
}
/** Changes the project after a moment, with all that was typed till then. */
function later(make, said) { waiting.push({ make, said }); clearTimeout(timer); timer = setTimeout(() => attempt(settle), 400); }
/** Takes what was typed last into the project, if it waits still. */
function settle() {
    clearTimeout(timer); timer = 0;
    if (!waiting.length) return undefined;
    const list = waiting, before = now(); waiting = [];
    let next;
    try { for (const { make } of list) next = staged = make(); } finally { staged = null; }
    return [...next].every(([k, v]) => before.get(k) === v) && next.size === before.size ? undefined : push(next, list.at(-1).said, '', true);
}
/** Goes back or on. */
function step(by) {
    settle();
    const to = desk.at + by; if (to < 0 || to >= desk.states.length) return undefined;
    const { said } = desk.states[by < 0 ? desk.at : to];
    desk.at = to; showText(); side.show(); keep(); note('');
    app.status.ok(`${by < 0 ? 'Undone' : 'Done again'}: ${said}`);
    return follow();
}
function showText() {
    const project = now(), files = editable(project);
    if (!files.includes(desk.file)) desk.file = files.find((f) => /^index\.(md|html)$/.test(f)) || files[0] || '';
    $('file').replaceChildren(...files.map((f) => h('option', { value: f }, f))); $('file').value = desk.file;
    const text = project.get(desk.file) ?? '', language = languageOf(desk.file);
    quiet++;
    if (editor.language !== language) editor.setOptions({ language });
    if (editor.value !== text) editor.value = text;
    quiet--;
    $('undo').disabled = desk.at <= 0; $('redo').disabled = desk.at >= desk.states.length - 1;
    let name = desk.folder ? path.basename(desk.folder) : desk.built?.name || 'Site'; try { name = JSON.parse(project.get('site.json')).name || name; } catch { /* a site that is made, or a line half typed */ }
    desk.name = name; $('title').textContent = `${name}${project === desk.saved ? '' : ' •'}`; $('menu-file').title = desk.folder || 'Not saved yet';
}
editor.on('change', () => { if (!quiet) { const { file } = desk; later(() => new Map(now()).set(file, editor.value), `${file} was changed`); } });
/** Shows a file, and the page that is made of it. */
function openFile(file) {
    settle();
    if (!now().has(file)) throw new Error(`There is no file ${file}`);
    desk.file = file; showText();
    const page = desk.built?.pages.find((p) => p.from === file || p.file === `/${file}`);
    return page ? openPage(page.path, false) : undefined;
}
function setFile(file, text) {
    settle();
    if (!file || /(^|\/)\.\.?(\/|$)|^\/|\\|:/.test(file)) throw new Error(`${file || 'Nothing'} is no name for a file: give one such as notes/first.md`);
    return push(new Map(now()).set(file, text), `${file} was written`, file);
}
function removeFile(file) {
    settle();
    if (!now().has(file)) throw new Error(`There is no file ${file}`);
    const next = new Map(now()); next.delete(file);
    return push(next, `${file} was removed`);
}

// ---- The page ----

const stage = new Stage($('desk'), {
    count: () => (isText(now()) ? read(side.text).parts.length : 0),
    name: (i) => { if (i === 'head') return 'Title and summary'; const p = read(side.text).parts[i]; return p ? FORMS[p.kind].name : ''; },
    part: (i, said) => { choose(null); if (desk.tab === 'text') { const at = placeIn(editor.value, said); if (at) editor.select([{ anchor: at.from, head: at.to }], { center: true }); } else { tab('page'); side.open(i, said); } },
    go: (to) => attempt(() => { side.part = null; return openPage(to); }), choose: (f) => (f ? attempt(() => goTo(f)) : choose(null)), where: (text) => { $('where').textContent = text; },
});
const side = new Side($('side'), {
    now, later, settle, push, attempt, openPage, built: () => desk.built, page: () => desk.page, picked: (i) => stage.light(i, i !== null),
    /** Files taken in as pictures of the site; their names, or none. */
    pickPictures: async (several) => {
        const files = [].concat((await showOpenFileDialogAsync('Picture|png;jpg;jpeg;webp;svg', several)) || []);
        return files.map((from) => {
            const ending = path.extname(from).toLowerCase(), base = slug(path.basename(from, path.extname(from))) || 'picture', had = now();
            let name = base; for (let n = 2; [...had.keys()].some((k) => k.replace(/\.\w+$/, '') === `images/${name}`); n++) name = `${base}-${n}`;
            push(new Map(had).set(`images/${name}${ending}`, ending === '.svg' ? fs.readFileSync(from, 'utf8') : new Uint8Array(fs.readFileSync(from))), 'a picture was added', '', true);
            join = true;                 // it and the section it goes to are one step
            return name;
        });
    },
});

/** Builds, draws and judges what is there now. While it runs, what comes in between is done once, after it. */
function follow() {
    wanted++; desk.busy = true; desk.whole = null;
    return running ||= (async () => {
        try {
            for (let done = 0; done !== wanted;) {
                done = wanted;
                // A page that cannot be drawn or judged is said where the findings stand, and not waited for.
                try { await once(() => done !== wanted); } catch (e) { desk.wrong = e.message; desk.report = null; list(); }
            }
        } finally { running = null; desk.busy = false; working(''); }
    })();
}
async function once(stale) {
    let built;
    try { built = build(now()); desk.wrong = ''; } catch (e) {
        // The page before stays, so that a word half typed does not empty the desk.
        desk.wrong = e.message; desk.report = null; stage.show(null); list(); app.status.error(plainly(e.message));
        return;
    }
    desk.built = built; if (!isText(now())) showText();
    // A file that was just written is what one wants to see.
    if (desk.fresh) { const p = built.pages.find((x) => x.from === desk.fresh || x.file === `/${desk.fresh}`); if (p) desk.page = p.path; desk.fresh = null; }
    if (!built.pages.some((p) => p.path === desk.page)) desk.page = (built.pages.find((p) => p.path === '/') || built.pages[0]).path;
    side.show(true); desk.report = null; working('Drawing the page');
    await stage.draw(built, built.pages.find((p) => p.path === desk.page), desk.width, desk.dark);
    if (side.part !== null && desk.tab === 'page') stage.light(side.part);
    if (stale()) return;
    working('Checking the page');
    const report = desk.whole || await judge(built, { pages: [desk.page], widths: WIDTHS });
    if (stale()) return;
    desk.report = report; stage.show(report); list();
}
/** Shows a page, and the text it is made of. */
async function openPage(to, withText = true) {
    settle();
    const page = desk.built?.pages.find((p) => p.path === to);
    if (!page) throw new Error(`There is no page ${to}`);
    if (withText) { const file = page.from || page.file.slice(1); if (typeof now().get(file) === 'string') { desk.file = file; showText(); } }
    if (desk.page === to) { side.show(true); return running || undefined; }
    desk.page = to; side.part = null; side.show(); prefs.set({ page: to });
    return again();
}
/** Draws anew; what is known of all pages stays known. */
function again() { const { whole } = desk, going = follow(); desk.whole = whole; return going; }

// ---- What was found ----

const SHORT = { sideways: 'Scrolls sideways', cut: 'Text is cut off', spill: 'Text leaves its box', over: 'Text over text', target: 'Too small to tap', contrast: 'Too pale to read', small: 'Letters too small', long: 'Lines too long', spacing: 'Uneven room', orphan: 'A card alone in its row', focus: 'Cannot be seen from the keyboard', order: 'The keyboard jumps about', headings: 'Headings out of order', alt: 'Picture without words', label: 'Nothing says what it is for', id: 'Two things of one name', lang: 'Language is not said', landmark: 'No main part', jump: 'Jumps while it loads', link: 'Link leads nowhere', meta: 'Title or summary', data: 'What search engines are told', weight: 'Slow to load', unused: 'Style without a use' };
const onOnly = (f) => (!f.widths.length || f.widths.includes(1280) === f.widths.includes(360) ? '' : f.widths.includes(360) ? 'Phone' : 'Computer');
function list() {
    const box = clear($('found')), { report, wrong } = desk;
    if (wrong) { box.hidden = false; box.append(found({ what: plainly(wrong), badge: 'Stops the page', tone: 'err', why: wrong })); return; }
    const all = report?.faults || [], real = all.filter((f) => f.severity !== 'note'), small = all.filter((f) => f.severity === 'note'), shown = desk.small ? all : real;
    box.hidden = !shown.length; if (!report) return;
    const left = due(now()).reduce((n, d) => n + d.count, 0), still = left ? ` · ${words(left, 'text')} of the site still to write` : '';
    if (real.length) app.status.set?.(''); else app.status.ok(`${report.pages === 1 ? 'No problems on this page' : `No problems on ${report.pages} pages`}${still}`);
    if (!shown.length) return;
    let mends = 0; try { mends = mendProject(now(), desk.built).did.length; } catch { /* then nothing can be mended */ }
    const bar = h('div.bar', null, h('b', null, real.length ? words(real.length, 'fault') : 'No faults'), small.length ? h('button', { type: 'button', id: 'small', onclick: () => { desk.small = !desk.small; list(); } }, `${desk.small ? 'Hide' : 'Show'} ${words(small.length, 'small note')}`) : null, h('div.k-spacer'), mends ? h('button', { type: 'button', id: 'mend', onclick: () => attempt(mend) }, `Fix ${mends} for me`) : null);
    const pageOf = (f) => (f.page && f.page !== desk.page ? desk.built.pages.find((p) => p.path === f.page)?.title : '');
    box.append(bar, ...shown.map((f) => {
        const row = found({ what: SHORT[f.fault] || f.fault, detail: f.what, badge: [pageOf(f), onOnly(f), f.more > 0 ? `${f.more + 1} places` : ''].filter(Boolean).join(', '), tone: { error: 'err', warning: 'warn' }[f.severity], why: f.what, go: () => attempt(() => goTo(f)) });
        row.dataset.fault = f.fault; if (f === stage.chosen) row.classList.add('on');
        return row;
    }));
}
function choose(f) { if (!f && !stage.chosen) return; stage.choose(f, !!f); list(); }
/** Shows a finding at its place, at a width where it is, and opens what it is about. */
async function goTo(f) {
    const mine = ++press;
    if (f.page && f.page !== desk.page) { side.part = null; await openPage(f.page); }
    if (f.widths.length && !f.widths.includes(desk.width)) { const to = WIDTHS.find((w) => f.widths.includes(w)); if (to) await width(to); }
    // A page that is drawn anew has its findings anew.
    const it = desk.report?.faults.find((x) => x === f || (x.fault === f.fault && x.selector === f.selector && x.page === f.page));
    if (mine !== press || !it) return;
    choose(it);
    const spot = stage.shown?.spots.get(it);
    if (!spot) { if (it.fault === 'meta' && isText(now())) { tab('page'); side.open('head'); } return; }
    if (desk.tab === 'text' || !isText(now())) { const at = placeIn(editor.value, spot.words); if (at) editor.select([{ anchor: at.from, head: at.to }], { center: true }); return; }
    const part = stage.shown.parts.find((p) => spot.y + spot.h / 2 >= p.y && spot.y + spot.h / 2 < p.y + p.h); if (part) { tab('page'); side.open(part.i, spot.words); stage.choose(it, true); }
}
async function judgeAll() {
    settle(); await running;
    if (desk.wrong) throw new Error(desk.wrong);
    const { built } = desk, turn = wanted; desk.busy = true;
    try {
        const report = await judge(built, { progress: (p) => working(`Checking ${p}`) });
        if (turn !== wanted) return report;
        desk.whole = desk.report = report; stage.show(report); list();
        return report;
    } finally { if (!running) { desk.busy = false; working(''); } }
}
/** Puts right in the text what has one right answer. */
async function mend() {
    settle();
    const { project, did } = mendProject(now());
    if (!did.length) { note('Nothing here has one right answer. What is left is yours to choose.'); return did; }
    await push(project, `${words(did.length, 'thing')} fixed`);
    note(`Fixed ${words(did.length, 'thing')}: ${did.slice(0, 3).map((d) => `${d.what} (${d.file})`).join('; ')}${did.length > 3 ? '; and more' : ''}.`);
    return did;
}

// ---- The disk ----

/** Remembers what is open, also a site that has no folder yet, as long as it is not large. */
function keep() {
    const project = now(), size = [...project.values()].reduce((n, v) => n + v.length, 0);
    prefs.set({ open: size > 3e6 ? '' : JSON.stringify([...project].map(([k, v]) => [k, typeof v === 'string' ? v : { bytes: Buffer.from(v).toString('base64') }])), folder: desk.folder || '', page: desk.page });
}
function opened(project, said, folder = null) {
    settle();
    build(project);                      // a folder that is no site is refused before the one that is open goes
    waiting = []; Object.assign(desk, { states: [], at: -1, folder, known: new Set(folder ? project.keys() : []), saved: folder ? project : null, page: '/', file: '', report: null, whole: null, small: false });
    side.part = null; stage.close(); note(''); $('start').hidden = true; $('body').hidden = false; document.body.classList.remove('empty');
    $('tabs').children[1].hidden = !isText(project); tab(isText(project) ? 'page' : 'text');
    return push(project, said);
}
function open(dir) { const going = opened(filesIn(dir), `opened ${dir}`, dir); recent.add(dir); return going; }
/** A folder for this: the one that was chosen, or one of its own in it where that has files already. */
const roomIn = (dir, name, mine = () => false) => (!fs.existsSync(dir) || !fs.readdirSync(dir).length || mine(dir) ? dir : path.join(dir, name));
/** Writes the text into its folder: what differs, and without the files that were removed here. */
function save(dir = desk.folder) {
    settle();
    const project = now(), there = dir === desk.folder;
    if (!there && fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error(`${dir} has other files in it. Choose an empty folder.`);
    let n = 0;
    for (const [name, data] of project) {
        const to = path.join(dir, name);
        if (typeof data === 'string' ? fs.existsSync(to) && fs.readFileSync(to, 'utf8') === data : there && desk.saved?.get(name) === data && fs.existsSync(to)) continue;
        fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); n++;
    }
    if (there) for (const name of desk.known) if (!project.has(name) && fs.existsSync(path.join(dir, name))) fs.unlinkSync(path.join(dir, name));
    Object.assign(desk, { folder: dir, known: new Set(project.keys()), saved: project }); recent.add(dir); showText(); keep();
    app.status.ok(`Saved to ${dir}`);
    return n;
}
const pick = async (from) => [].concat((await showOpenFolderDialogAsync(from || '')) || [])[0];
const saveAs = () => attempt(async () => { const dir = await pick(); if (dir) save(roomIn(dir, slug(desk.name) || 'site')); });
const saving = () => (desk.folder ? attempt(() => save()) : saveAs()), opening = () => attempt(async () => { const dir = await pick(); if (dir) await openSoon(dir); });
/** Writes the finished site into a folder, once no page of it has an error; `anyway` leaves the judging out. */
async function publish(dir, { anyway = false } = {}) {
    settle(); await running;
    if (desk.wrong) throw new Error(`Not published. ${plainly(desk.wrong)}`);
    if (!anyway) {
        const report = desk.whole || await judgeAll(), bad = report.faults.filter((f) => f.severity === 'error').length;
        if (bad) { const e = new Error(`Not published: ${words(bad, 'fault')} would stop visitors`); e.faults = bad; throw e; }
    }
    const out = writeSite(desk.built, dir);
    prefs.set({ out: { ...prefs.data.out, [desk.folder || desk.name]: dir } });
    app.status.ok(`Published to ${dir}`);
    return out;
}
const mineOut = () => { const dir = prefs.data.out[desk.folder || desk.name]; return dir && fs.existsSync(dir) ? dir : ''; };
function publishing(elsewhere = false, sure = false) {
    return attempt(async () => {
        settle();
        // Asked before a site goes out for the first time: some may be left as they are on purpose.
        const left = sure || mineOut() ? [] : due(now()), many = left.reduce((n, d) => n + d.count, 0);
        if (left.length) {
            const [{ file, part }] = left, first = desk.built?.pages.find((p) => p.from === file);
            note(`${words(many, 'text')} still ${many === 1 ? 'has' : 'have'} the words the site came with.`, { bad: true, acts: [['Show the first', () => attempt(async () => { note(''); if (first) await openPage(first.path); tab('page'); side.open(part); })], ['Publish anyway', () => publishing(elsewhere, true)]] });
            return;
        }
        const chosen = (!elsewhere && mineOut()) || await pick(); if (!chosen) return;
        const dir = chosen === mineOut() ? chosen : roomIn(chosen, `${slug(desk.name) || 'site'}-website`), done = async (anyway) => { const out = await publish(dir, { anyway }); note(`Published to ${dir}: ${out.written.length ? `${words(out.written.length, 'file')} new or changed` : 'nothing had changed'}.`); };
        try { await done(false); } catch (e) { if (!e.faults) throw e; note(`${e.message}.`, { bad: true, acts: [['Publish anyway', () => attempt(() => done(true))]] }); }
    });
}

// ---- Controls ----

function tab(name) { desk.tab = name; $('side').hidden = name === 'text'; $('text').hidden = name !== 'text'; for (const b of $('tabs').children) b.classList.toggle('active', b.dataset.tab === name); if (name !== 'text' && side.tab !== name) { side.tab = name; side.show(); } if (name === 'text') requestAnimationFrame(() => editor.layout?.()); }
function width(to) { desk.width = to; for (const b of $('sizes').children) b.classList.toggle('active', +b.dataset.width === to); return again(); }
for (const b of $('tabs').children) b.onclick = () => { settle(); if (b.dataset.tab === 'page' && desk.tab === 'page') { side.part = null; side.show(); } tab(b.dataset.tab); };
for (const b of $('sizes').children) b.onclick = () => attempt(() => { settle(); return width(+b.dataset.width); });
$('dark').onclick = () => attempt(() => { settle(); desk.dark = !desk.dark; $('dark').classList.toggle('active', desk.dark); return again(); });
$('file').onchange = () => attempt(() => openFile($('file').value));
$('addfile').onclick = () => attempt(async () => {
    const got = await ask('A new file', [{ name: 'name', label: 'Name', hint: 'about.md' }], 'Add', ({ name }) => (now().has(name.trim()) ? 'There is a file of that name' : '')), name = got?.name.trim();
    if (name) await setFile(name, /\.md$/.test(name) ? `---\ntitle: ${name.replace(/^.*\/|\.md$/g, '')}\ndescription: \n---\n\n` : '');
});
$('removefile').onclick = () => attempt(() => removeFile(desk.file));
$('undo').onclick = () => attempt(() => step(-1)); $('redo').onclick = () => attempt(() => step(1));
$('publish').onclick = () => publishing();
function fresh() {
    const name = h('input', { type: 'text', id: 'new-name', placeholder: 'Lowmoor Boatyard' }), about = h('input', { type: 'text', id: 'new-about', placeholder: 'Wooden boats, mended and kept over winter' }), mail = h('input', { type: 'text', id: 'new-mail', placeholder: 'you@example.org' }), kind = h('select', { id: 'new-kind' }, ...TEMPLATES.map((t) => h('option', { value: t }, t)));
    return attempt(async () => {
        const site = await form('A new site', 'Make it', [['Name', name], ['In a sentence', about], ['Email', mail], ['Kind', kind]], () => { if (!name.value.trim()) throw new Error('It needs a name'); if (mail.value.trim() && !/^\S+@\S+\.\S+$/.test(mail.value.trim())) throw new Error('That is no email address'); return begin(kind.value, { name: name.value, about: about.value, mail: mail.value }); });
        if (site) await opened(site, 'a new site');
    });
}
/** Opens what a click asked for, once a frame has said so: the first one of a launch takes half a second. */
async function soon(name, run) {
    const from = $('start').hidden;
    $('start').hidden = true; $('body').hidden = false; working(`Opening ${name}`);
    await new Promise((shown) => requestAnimationFrame(() => requestAnimationFrame(shown)));
    try { return await run(); } catch (e) { if (!desk.states.length) { $('start').hidden = from; $('body').hidden = true; } throw e; } finally { if (!running) working(''); }
}
const openSoon = (dir) => attempt(() => soon(path.basename(dir), () => open(dir)));
function sample(name) { if (!SAMPLES[name]) throw new Error(`There is no example ${name}; there are ${Object.keys(SAMPLES).join(', ')}`); return opened(new Map(SAMPLES[name]), `the example ${name}`); }
const samples = Object.keys(SAMPLES).map((name) => [name, () => attempt(() => soon(name, () => sample(name)))]);
$('menu-file').onclick = () => {
    const none = $('body').hidden, before = recent.files.filter((f) => none || f !== desk.folder).slice(0, 5);
    menu($('menu-file'), [{ title: 'New site…', run: fresh }, { title: 'Open folder…', key: 'Ctrl+O', run: opening }, { title: 'Save', key: 'Ctrl+S', off: none, run: saving }, { title: 'Save in another folder…', off: none, run: saveAs }, null, { title: 'Check all pages', off: none, run: () => attempt(judgeAll) }, { title: 'Small notes too', on: desk.small, off: none || !desk.report?.faults.some((f) => f.severity === 'note'), run: () => { desk.small = !desk.small; list(); } }, { title: 'Publish somewhere else…', off: none || !mineOut(), run: () => publishing(true) },
        ...(none ? [] : [null]), ...samples.map(([title, run]) => ({ title: `Example: ${title}`, run })), ...(before.length ? [null] : []), ...before.map((f) => ({ title: path.basename(f), run: () => openSoon(f) }))]);
};
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (stage.chosen) choose(null); else if (side.part !== null && desk.tab === 'page') { settle(); side.part = null; side.show(); } return; }
    if (!(e.ctrlKey || e.metaKey) || document.querySelector('#dialog')) return;
    const key = e.key.toLowerCase(), open = !$('body').hidden;
    if (key === 'o') { e.preventDefault(); opening(); } else if (key === 's' && open) { e.preventDefault(); saving(); }
    // The text and the fields have an undo of their own.
    if (!open || editor.focused || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) return;
    const by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); attempt(() => step(by)); }
});
// Laid out again in the next frame and once for all that came till then.
let room = 0, laying = 0;
new ResizeObserver(() => { laying ||= requestAnimationFrame(() => { laying = 0; const w = $('desk').clientWidth; if (Math.abs(w - room) > 4) { room = w; stage.lay(); } }); }).observe($('desk'));

/** The page for whoever drives it from outside: every change goes the way a person's does; answers are text or plain data. */
globalThis.site = {
    get files() { return [...now().keys()]; }, get pages() { return (desk.built?.pages || []).map((p) => ({ path: p.path, title: p.title, from: p.from || p.file.slice(1) })); }, get page() { return desk.page; }, get busy() { return desk.busy; },
    read: (file) => { settle(); const t = now().get(file); if (t === undefined) throw new Error(`There is no file ${file}`); return t; },
    write: async (file, text) => { await setFile(file, text); return site.describe(); }, remove: async (file) => { await removeFile(file); return site.describe(); },
    show: async (to) => { await openPage(to); return site.describe(); }, judge: async () => (await judgeAll()).text, mend: async () => (await mend()).map((d) => `${d.file} ${d.what}`),
    describe: () => desk.wrong || desk.report?.text || 'The page is being looked at.',
    get faults() { return desk.report?.faults || []; }, open: async (dir) => { await open(dir); return site.describe(); }, sample: async (name) => { await sample(name); return site.describe(); },
    begin: async (kind, given) => { await opened(begin(kind, given), 'a new site'); return site.describe(); }, save, publish, undo: () => step(-1), redo: () => step(1),
};
/** For the tests, which drive the page as a person does. */
globalThis.__site = { desk, editor, now, stage, side, prefs, recent, titleOf };

// What was there the last time, else where to begin.
try {
    const { open: text, folder, page } = prefs.data; if (!text) throw null;
    const project = new Map(JSON.parse(text).map(([k, v]) => [k, typeof v === 'string' ? v : new Uint8Array(Buffer.from(v.bytes, 'base64'))])), there = folder && fs.existsSync(folder);
    opened(project, 'the last site', there ? folder : null); desk.page = page || '/';
    // What was not saved then is not saved now.
    if (there) { const disk = filesIn(folder); if (disk.size !== project.size || [...project].some(([k, v]) => typeof v === 'string' && disk.get(k) !== v)) desk.saved = null; desk.known = new Set(disk.keys()); showText(); }
} catch {
    $('body').hidden = true; $('start').hidden = false; document.body.classList.add('empty');
    startScreen($('start'), { begin: [['New site', fresh], ['Open folder…', opening]], recent: recent.files, open: openSoon, examples: samples });
}
