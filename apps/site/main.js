// apps/site: a site's text, the page it makes at three widths, and what the judge of lib/site finds in
// it, pinned to the element it is about. Mending changes the text; publishing writes a folder.

import { boot } from '/lib/kit/app.js';
import { codeEditor } from '/lib/code/index.js';
import { Frame, fileAt, filesIn, judge, writeSite } from '/lib/site/index.js';
import { build, isText, mendProject, placeIn } from './text.js';
import { SAMPLES } from './samples.js';

const app = boot({ title: 'Site' }), $ = (id) => document.getElementById(id), WIDTHS = [360, 768, 1280];
const editor = codeEditor('#code', { value: '', language: 'markdown', theme: 'dark', minimap: false, wrap: true });
/** `states` are { project, said }; a project is a Map from a file's name to text or bytes (text.js). `shown` is what the page is drawn from. */
const desk = { states: [], at: -1, file: '', page: '/', built: null, wrong: '', busy: false, report: null, whole: null, shown: [], frame: null, folder: null, known: new Set(), chosen: null, fresh: null };
const now = () => desk.states[desk.at]?.project || new Map(), words = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
let quiet = 0, timer = 0, wanted = 0, running = null, press = 0;

function el(tag, name, text) { const e = document.createElement(tag); if (name) e.className = name; if (text !== undefined) e.textContent = text; return e; }
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn) { try { return await fn(); } catch (e) { app.status.error(e); return undefined; } }

// ---- the text ------------------------------------------------------------------------------------
const editable = (project) => [...project].filter(([, v]) => typeof v === 'string').map(([k]) => k).sort((a, b) => (b === 'site.json') - (a === 'site.json') || a.split('/').length - b.split('/').length || (a < b ? -1 : 1));
const languageOf = (file) => ({ md: 'markdown', json: 'json', css: 'css', js: 'javascript', html: 'html', htm: 'html', svg: 'html' })[file.split('.').pop()] || 'markdown';

/** Makes a project the one that is worked on. */
function push(project, said) {
    clearTimeout(timer); timer = 0;
    desk.states.splice(desk.at + 1); desk.states.push({ project, said }); desk.at = desk.states.length - 1;
    showText();
    return follow();
}
/** Goes back or on. */
function step(by) {
    settle();
    const to = desk.at + by;
    if (to < 0 || to >= desk.states.length) return undefined;
    desk.at = to; showText();
    app.status.ok(by < 0 ? 'Undone' : 'Done again');
    return follow();
}
function showText() {
    const project = now(), files = editable(project);
    if (!files.includes(desk.file)) desk.file = files.find((f) => /^index\.(md|html)$/.test(f)) || files[0] || '';
    $('file').replaceChildren(...files.map((f) => { const o = el('option', '', f); o.value = f; return o; }));
    $('file').value = desk.file;
    const text = project.get(desk.file) ?? '', language = languageOf(desk.file);
    quiet++;
    if (editor.language !== language) editor.setOptions({ language });
    if (editor.value !== text) editor.value = text;
    quiet--;
    $('undo').disabled = desk.at <= 0; $('redo').disabled = desk.at >= desk.states.length - 1;
}
/** Takes what was typed last into the project, if it waits still. */
function settle() {
    if (!timer) return undefined;
    clearTimeout(timer); timer = 0;
    const next = new Map(now()).set(desk.file, editor.value);
    return editor.value === now().get(desk.file) ? undefined : push(next, `${desk.file} was changed`);
}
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
    desk.file = desk.fresh = file;
    return push(new Map(now()).set(file, text), `${file} was written`);
}
function removeFile(file) {
    settle();
    if (!now().has(file)) throw new Error(`There is no file ${file}`);
    const next = new Map(now()); next.delete(file);
    return push(next, `${file} was removed`);
}

// ---- following -----------------------------------------------------------------------------------
/** Builds, draws and judges what is there now. While it runs, what comes in between is done once, after it. */
function follow() {
    wanted++; desk.busy = true;
    desk.whole = null;
    return running ||= (async () => {
        try {
            for (let done = 0; done !== wanted;) {
                done = wanted;
                // A page that cannot be drawn or judged is said where the findings stand, and not waited for.
                try { await once(() => done !== wanted); } catch (e) { desk.wrong = e.message; desk.report = null; pins(); list(); app.status.error(e); }
            }
        } finally { running = null; desk.busy = false; }
    })();
}
async function once(stale) {
    let built;
    try { built = build(now()); desk.wrong = ''; } catch (e) {
        // The page before stays, so that a word half typed does not empty the desk.
        desk.wrong = e.message; desk.report = null; desk.chosen = null;
        pins(); list(); app.status.error(e.message);
        return;
    }
    desk.built = built;
    // A file that was just written is what one wants to see.
    if (desk.fresh) { const p = built.pages.find((x) => x.from === desk.fresh || x.file === `/${desk.fresh}`); if (p) desk.page = p.path; desk.fresh = null; }
    if (!built.pages.some((p) => p.path === desk.page)) desk.page = (built.pages.find((p) => p.path === '/') || built.pages[0]).path;
    $('page').replaceChildren(...built.pages.map((p) => { const o = el('option', '', `${p.path}  ${p.title}`); o.value = p.path; return o; }));
    $('page').value = desk.page;
    app.status.ok('Drawing the page...');
    desk.report = null; desk.chosen = null; list();
    await draw();
    if (stale()) return;
    app.status.ok('Judging the page...');
    const report = desk.whole || await judge(built, { pages: [desk.page], widths: WIDTHS });
    if (stale()) return;
    desk.report = report;
    await places();
    if (stale()) return;
    pins(); list(); count(report);
}
function count(report) {
    const n = (s) => report.faults.filter((f) => f.severity === s).length;
    app.status.ok(`${report.pages === 1 ? desk.page : `${report.pages} pages`}: ${report.faults.length ? `${words(n('error'), 'error')}, ${words(n('warning'), 'warning')}, ${words(n('note'), 'note')}` : 'nothing was found'}`);
}

// ---- the page ------------------------------------------------------------------------------------
/** Pictures of the page at each width. They are pictures and not frames, so that three stand still side by side at any size. */
async function draw() {
    const page = desk.built.pages.find((p) => p.path === desk.page);
    desk.frame?.close();
    const frame = desk.frame = new Frame(desk.built), shown = [];
    await frame.open(page, $('side').value === 'dark');
    for (const width of $('width').value ? [+$('width').value] : WIDTHS) {
        const p = await frame.picture(width), canvas = document.createElement('canvas');
        canvas.width = p.width; canvas.height = p.height;
        canvas.getContext('2d').putImageData(p, 0, 0);
        const links = [...frame.doc.querySelectorAll('a[href]')].flatMap((a) => { const at = fileAt(desk.built, a.getAttribute('href'), page.file), to = at?.file && desk.built.pages.find((x) => x.file === at.file); return to ? [...a.getClientRects()].map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height, to: to.path })) : []; });
        shown.push({ width, height: p.height * width / p.width, canvas, links, spots: new Map() });
    }
    desk.shown = shown;
    lay();
}
/** Puts the pictures on the desk, as large as they fit. */
function lay() {
    const box = $('desk'), room = Math.max(300, box.clientWidth - 32 - 16 * (desk.shown.length - 1) - 14), share = { 360: 0.21, 768: 0.33, 1280: 0.46 };
    box.replaceChildren(...desk.shown.map((s) => {
        const wide = Math.min(s.width, Math.floor(desk.shown.length > 1 ? room * share[s.width] : room)), sheet = el('div', 'sheet'), page = s.page = el('div', 'page');
        s.scale = wide / s.width;
        sheet.style.width = page.style.width = s.canvas.style.width = `${wide}px`;
        page.style.height = s.canvas.style.height = `${Math.round(s.height * s.scale)}px`;
        s.canvas.setAttribute('role', 'img'); s.canvas.setAttribute('aria-label', `The page ${desk.page} at ${s.width} px`);
        const over = (e) => { const r = page.getBoundingClientRect(), x = (e.clientX - r.left) / s.scale, y = (e.clientY - r.top) / s.scale; return s.links.find((l) => x >= l.x && x < l.x + l.w && y >= l.y && y < l.y + l.h); };
        s.canvas.onmousemove = (e) => { const l = over(e); page.classList.toggle('link', !!l); $('where').textContent = l ? `Go to ${l.to}` : ''; };
        s.canvas.onclick = (e) => { const l = over(e); if (l) attempt(() => openPage(l.to)); else choose(null); };
        page.append(s.canvas); sheet.append(el('h2', '', `${s.width} px`), page);
        return sheet;
    }));
    pins();
}
/** Where the element of each finding is, at each width. */
async function places() {
    const { frame, shown, report } = desk;
    for (const s of shown) {
        await frame.size(s.width, Math.ceil(s.height));
        s.spots = new Map();
        for (const f of report.faults) {
            if (!f.selector || f.page !== desk.page) continue;
            let e = null;
            try { e = frame.doc.querySelector(f.selector); } catch { /* it has no place then */ }
            const r = e?.getBoundingClientRect();
            if (r && (r.width > 0 || r.height > 0)) s.spots.set(f, { x: r.left, y: r.top, w: r.width, h: r.height, words: e.textContent || e.getAttribute('alt') || '', here: !f.widths.length || f.widths.includes(s.width) });
        }
    }
}

// ---- what was found ------------------------------------------------------------------------------
/** Pins on the pictures, where a finding holds at that width; the chosen one has its sentence beside it. */
function pins() {
    for (const s of desk.shown) {
        if (!s.page) continue;
        for (const e of [...s.page.querySelectorAll('.pin, .ring, .card')]) e.remove();
        const taken = [];
        if (!desk.report) continue;
        desk.report.faults.forEach((f, i) => {
            const spot = s.spots.get(f);
            if (!spot?.here) return;
            const wide = s.width * s.scale, x = Math.max(0, Math.min(wide - 22, spot.x * s.scale - 11));
            let y = Math.max(0, spot.y * s.scale - 11);
            while (taken.some((t) => Math.abs(t.x - x) < 20 && Math.abs(t.y - y) < 20)) y += 21;
            taken.push({ x, y });
            const pin = el('button', `pin ${f.severity}`, i + 1);
            pin.type = 'button'; pin.dataset.n = i; pin.setAttribute('aria-label', `${f.severity}: ${f.what}`);
            Object.assign(pin.style, { left: `${x}px`, top: `${y}px` });
            pin.onclick = () => choose(f);
            s.page.append(pin);
            if (f !== desk.chosen) return;
            pin.classList.add('on');
            const ring = el('div', 'ring'), card = el('div', 'card', `${f.what}.`);
            Object.assign(ring.style, { left: `${spot.x * s.scale - 3}px`, top: `${spot.y * s.scale - 3}px`, width: `${spot.w * s.scale + 6}px`, height: `${spot.h * s.scale + 6}px` });
            // Beside the pin, and to its other side where the desk ends.
            const last = s === desk.shown.at(-1);
            Object.assign(card.style, { left: `${last ? Math.min(x + 28, wide - 270) : x + 28}px`, top: `${last && x + 28 > wide - 270 ? y + 28 : y}px` });
            s.page.append(ring, card);
        });
    }
}
function list() {
    const box = $('findings'), { report, wrong } = desk;
    box.replaceChildren();
    if (wrong) { box.append(el('p', 'bad', wrong)); return; }
    if (!report) { box.append(el('p', '', 'The page is being looked at.')); return; }
    if (!report.faults.length) box.append(el('p', 'good', report.pages === 1 ? 'Nothing was found on this page, light or dark, at any width.' : `Nothing was found on ${report.pages} pages.`));
    report.faults.forEach((f, i) => {
        const b = el('button', `finding ${f.severity}${f === desk.chosen ? ' on' : ''}`);
        b.type = 'button'; b.dataset.n = i;
        b.append(el('b', '', `${i + 1} ${f.severity}`), el('span', '', `${f.what}${f.more > 0 ? ` (and ${f.more} more like it)` : ''}.`), el('i', '', f.where));
        b.onclick = () => attempt(() => goTo(f));
        box.append(b);
    });
}
function choose(f) {
    desk.chosen = f; pins();
    for (const b of $('findings').querySelectorAll('.finding')) b.classList.toggle('on', desk.report.faults[+b.dataset.n] === f);
}
/** Chooses a finding, brings its place into view, and its words in the text. */
async function goTo(f) {
    const mine = ++press;
    if (f.page !== desk.page) await openPage(f.page);
    if (mine !== press || !desk.report?.faults.includes(f)) return;
    choose(f);
    const s = desk.shown.find((x) => x.spots.get(f)?.here), spot = s?.spots.get(f);
    if (!spot) return;
    s.page.querySelector('.pin.on')?.scrollIntoView({ block: 'center', inline: 'nearest' });
    const at = placeIn(editor.value, spot.words);
    if (at) editor.select([{ anchor: at.from, head: at.to }], { center: true });
}
/** Shows a page, and the text it is made of. */
async function openPage(path, withText = true) {
    settle();
    const page = desk.built?.pages.find((p) => p.path === path);
    if (!page) throw new Error(`There is no page ${path}`);
    if (withText) { const file = page.from || page.file.slice(1); if (typeof now().get(file) === 'string') { desk.file = file; showText(); } }
    if (desk.page === path) return running || undefined;
    desk.page = path;
    // What is known of all pages stays known: only another page is shown.
    const whole = desk.whole, going = follow();
    desk.whole = whole;
    return going;
}
async function judgeAll() {
    settle();
    await running;
    if (desk.wrong) throw new Error(desk.wrong);
    const { built } = desk, turn = wanted;
    desk.busy = true;
    try {
        const report = await judge(built, { progress: (p) => app.status.ok(`Judging ${p}`) });
        if (turn !== wanted) return report;
        desk.whole = desk.report = report; desk.chosen = null;
        await places();
        if (turn === wanted) { pins(); list(); count(report); }
        return report;
    } finally { if (!running) desk.busy = false; }
}

// ---- mending, publishing, the disk ---------------------------------------------------------------
/** Puts right in the text what has one right answer. */
async function mend() {
    settle();
    const { project, did } = mendProject(now());
    if (!did.length) { app.status.ok('Nothing here has one right answer: what is left needs you to choose'); return did; }
    await push(project, 'mended');
    app.status.ok(`Mended ${words(did.length, 'thing')}: ${did.slice(0, 3).map((d) => `${d.file} ${d.what}`).join('; ')}${did.length > 3 ? '; and more' : ''}`);
    return did;
}
/** Writes the finished site into a folder, once no page of it has an error; `anyway` leaves the judging out. */
async function publish(dir, { anyway = false } = {}) {
    settle();
    await running;
    if (desk.wrong) throw new Error(`Not published: ${desk.wrong}`);
    if (!anyway) {
        const report = desk.whole || await judgeAll(), bad = report.faults.filter((f) => f.severity === 'error').length;
        if (bad) throw new Error(`Not published: there ${bad === 1 ? 'is 1 error' : `are ${bad} errors`}. Hold Shift and press Publish to do it anyway`);
    }
    const out = writeSite(desk.built, dir);
    app.status.ok(`Published to ${dir}: ${words(out.written.length, 'file')} written, ${out.kept} as they were, ${out.removed.length} taken away`);
    return out;
}
async function open(dir) {
    const project = filesIn(dir);
    build(project);                      // a folder that is no site is refused before the one that is open goes
    Object.assign(desk, { folder: dir, known: new Set(project.keys()), page: '/', file: '' });
    await push(project, `opened ${dir}`);
}
/** Writes the text into its folder: what differs, and without the files that were removed here. */
function save(dir = desk.folder) {
    settle();
    const fs = require('fs'), path = require('path'), project = now(), there = dir === desk.folder;
    if (!there && fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error(`${dir} is not empty: give a new folder`);
    let n = 0;
    for (const [name, data] of project) {
        const to = path.join(dir, name);
        if (typeof data === 'string' ? fs.existsSync(to) && fs.readFileSync(to, 'utf8') === data : there && fs.existsSync(to)) continue;
        fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); n++;
    }
    if (there) for (const name of desk.known) if (!project.has(name) && fs.existsSync(path.join(dir, name))) fs.unlinkSync(path.join(dir, name));
    desk.folder = dir; desk.known = new Set(project.keys());
    app.status.ok(`Saved to ${dir}: ${words(n, 'file')} written`);
}
function sample(name) {
    if (!SAMPLES[name]) throw new Error(`There is no example ${name}; there are ${Object.keys(SAMPLES).join(', ')}`);
    Object.assign(desk, { folder: null, known: new Set(), page: '/', file: '' });
    return push(new Map(SAMPLES[name]), `the example ${name}`);
}

// ---- controls ------------------------------------------------------------------------------------
const pick = async () => [].concat((await showOpenFolderDialogAsync(desk.folder || '')) || [])[0];
editor.on('change', () => { if (quiet) return; clearTimeout(timer); timer = setTimeout(() => attempt(settle), 600); });
$('file').onchange = () => attempt(() => openFile($('file').value));
$('page').onchange = () => attempt(() => openPage($('page').value));
$('width').onchange = $('side').onchange = () => { const whole = desk.whole, going = follow(); desk.whole = whole; return going; };
$('new').onsubmit = (e) => { e.preventDefault(); attempt(async () => { const name = $('name').value.trim(); if (now().has(name)) throw new Error(`There is a file ${name} already`); await setFile(name, /\.md$/.test(name) ? `---\ntitle: ${name.replace(/^.*\/|\.md$/g, '')}\ndescription: \n---\n\n` : ''); $('name').value = ''; }); };
$('remove').onclick = () => attempt(() => removeFile(desk.file));
$('undo').onclick = () => attempt(() => step(-1)); $('redo').onclick = () => attempt(() => step(1));
$('judge').onclick = () => attempt(judgeAll);
$('mend').onclick = () => attempt(mend);
$('publish').onclick = (e) => { const anyway = e.shiftKey; attempt(async () => { const dir = await pick(); if (dir) await publish(dir, { anyway }); }); };
$('open').onclick = () => attempt(async () => { const dir = await pick(); if (dir) await open(dir); });
$('save').onclick = () => attempt(async () => { const dir = desk.folder || await pick(); if (dir) save(dir); });
for (const name of Object.keys(SAMPLES)) { const o = el('option', '', name); o.value = name; $('samples').append(o); }
$('samples').onchange = () => { const name = $('samples').value; $('samples').value = ''; if (name) attempt(() => sample(name)); };
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && desk.chosen) { choose(null); return; }
    // The text and the field have an undo of their own.
    if (!(e.ctrlKey || e.metaKey) || editor.focused || document.activeElement === $('name')) return;
    const key = e.key.toLowerCase(), by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); attempt(() => step(by)); }
});
// Laid out again in the next frame and once for all that came till then; the desk's scrollbar is always there, so its width is not of what is on it.
let room = 0, laying = 0;
new ResizeObserver(() => { laying ||= requestAnimationFrame(() => { laying = 0; const w = $('desk').clientWidth; if (Math.abs(w - room) > 4) { room = w; if (desk.shown.length) lay(); } }); }).observe($('desk'));

/** The page for whoever drives it from outside: every change goes the way a person's does; answers are text or plain data. */
globalThis.site = {
    get files() { return [...now().keys()]; }, get pages() { return (desk.built?.pages || []).map((p) => ({ path: p.path, title: p.title, from: p.from || p.file.slice(1) })); }, get page() { return desk.page; }, get busy() { return desk.busy; },
    read: (file) => { settle(); const t = now().get(file); if (t === undefined) throw new Error(`There is no file ${file}`); return t; },
    write: async (file, text) => { await setFile(file, text); return site.describe(); }, remove: async (file) => { await removeFile(file); return site.describe(); },
    show: async (path) => { await openPage(path); return site.describe(); }, judge: async () => (await judgeAll()).text, mend: async () => (await mend()).map((d) => `${d.file} ${d.what}`),
    describe: () => desk.wrong || desk.report?.text || 'The page is being looked at.',
    get faults() { return desk.report?.faults || []; }, open: async (dir) => { await open(dir); return site.describe(); }, sample: async (name) => { await sample(name); return site.describe(); },
    save, publish, undo: () => step(-1), redo: () => step(1),
};
/** For the tests, which drive the page as a person does. */
globalThis.__site = { desk, editor, now, isText };
attempt(() => sample(Object.keys(SAMPLES)[0]));
