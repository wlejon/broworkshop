// apps/reports: a table opened and asked about; its questions become findings, each with a figure and a
// sentence, and what is written of them is held against the numbers.
import { boot } from '/lib/kit/app.js';
import { h } from '/lib/kit/dom.js';
import { ask, form, menu } from '/lib/kit/float.js';
import { nameFor } from '/lib/report/words.js';
import { baseName, KINDS, openSource } from '/lib/frame/open.js';
import { EXAMPLES } from './examples.js';
import { firstQuestions, kindOf, kindsOf, reasons, nextQuestion, reportOf, roleOf, spanOf, subjects, tidy } from './model.js';

const app = boot({ title: 'Reports', menu: false }), $ = (id) => document.getElementById(id);
/** `doc` is what is saved (model.js); it is never changed in place, so that undoing is going back to an older one. */
const state = { doc: null, table: null, report: null, review: null, path: null, saved: null, past: [], next: [], timer: 0 };

function attempt(fn) { try { const r = fn(); return r && typeof r.then === 'function' ? r.catch((e) => app.status.error(e)) : r; } catch (e) { app.status.error(e); return undefined; } }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// --- changing -----------------------------------------------------------------------------------------
/** Takes a new version of the report; one that cannot be made throws and changes nothing. */
function change(patch, { typing = false } = {}) {
    const doc = { ...state.doc, ...patch };
    if (same(doc, state.doc)) return;
    const made = reportOf(doc, state.table);
    // What is typed on is one step.
    if (!(typing && state.typing === typing)) state.past.push(state.doc);
    state.typing = typing; state.next = []; state.doc = doc; put(made, typing);
}
function step(from, to) { if (!from.length) return; to.push(state.doc); state.doc = from.pop(); state.typing = false; put(reportOf(state.doc, state.table)); }
const undo = () => step(state.past, state.next), redo = () => step(state.next, state.past);

/** Shows a report; `typing` leaves the fields at the right as they are. */
function put(made, typing = false) {
    const box = $('sheet'), top = box.scrollTop;
    state.report = made; state.review = made.review();
    box.textContent = ''; box.append(made.element); box.scrollTop = top;
    if (typing) faults(); else side();
    bar(); app.status.ok('');
}
function bar() {
    const on = !!state.doc, bad = on ? state.review.filter((f) => f.severity === 'error').length : 0;
    document.body.classList.toggle('none', !on);
    $('name').textContent = state.path ? baseName(state.path) : on ? state.doc.title || 'Untitled' : 'Untitled'; $('dot').hidden = !on || same(state.doc, state.saved);
    $('undo').disabled = !state.past.length; $('redo').disabled = !state.next.length;
    for (const id of ['ask', 'point', 'export']) $(id).disabled = !on;
    $('faults').hidden = !bad; $('faults').textContent = bad === 1 ? '1 statement is wrong' : `${bad} statements are wrong`;
}
function begin(doc, table, path = null) {
    const made = reportOf(doc, table);
    Object.assign(state, { doc, table, path, saved: doc, past: [], next: [], typing: false });
    $('sheet').scrollTop = 0; put(made);
}

// --- the side -----------------------------------------------------------------------------------------
const nameOf = (k) => (state.doc.columns && state.doc.columns[k] && state.doc.columns[k].label) || nameFor(k);
/** Something typed is taken when the typing rests, and at once when the field is left. */
function typed(el, key, take) {
    const now = () => { clearTimeout(state.timer); state.timer = 0; attempt(() => change(take(el.value), { typing: key })); };
    el.addEventListener('input', () => { clearTimeout(state.timer); state.timer = setTimeout(now, 350); });
    el.addEventListener('change', now);
    return el;
}
const area = (value, props, key, take) => { const e = typed(h('textarea', { rows: 1, spellcheck: false, ...props }), key, take); e.value = value; return e; };
const replaced = (list, i, v) => list.map((x, k) => (k === i ? v : x));

function side() {
    const { doc, report, table } = state, box = $('side'), top = box.scrollTop, claims = doc.claims || [];
    const does = (sign, title, run, off = false) => h('button.does', { title, 'aria-label': title, disabled: off, onclick: () => attempt(run) }, sign);
    const moved = (i, d) => { const q = [...doc.questions]; [q[i], q[i + d]] = [q[i + d], q[i]]; return { questions: q }; };
    const field = (label, k, props = {}) => [h('label', { for: `t-${k}` }, label), typed(h('input', { id: `t-${k}`, type: 'text', value: doc[k] || '', ...props }), k, (v) => ({ [k]: v })), h('div.fault', { 'data-of': k })];
    const named = (k, what, props) => typed(h('input', { type: 'text', value: (doc.columns?.[k] || {})[what] || '', 'aria-label': `${what} of ${k}`, 'data-name': `${k}.${what}`, ...props }), `${k}.${what}`, (v) => ({ columns: { ...state.doc.columns, [k]: { ...(state.doc.columns || {})[k], [what]: v } } }));
    box.replaceChildren(
        h('h2', null, 'Key points', h('button', { onclick: addPoint }, '+ Add')),
        ...(claims.length ? claims.flatMap((c, i) => [
            h('div.point', { 'data-point': i }, h('span.mark'), area(c, { rows: c.length > 38 ? 2 : 1, 'aria-label': `Key point ${i + 1}` }, `claim ${i}`, (v) => ({ claims: replaced(state.doc.claims, i, v) })), h('button', { title: 'Remove', 'aria-label': 'Remove', onclick: () => attempt(() => change({ claims: claims.filter((_, k) => k !== i) })) }, '×')),
            h('div.fault', { 'data-of': `claim ${i}` })]) : [h('div.dim', null, 'The findings, as they are')]),
        h('h2', null, 'Questions', h('button', { onclick: () => question() }, '+ Add')),
        ...report.findings.map((f, i, all) => h('div.q', null,
            h('button.says', { onclick: () => showFinding(i) }, f.headline, h('small', null, f.question)),
            does('✎', 'Change', () => question(i)), does('↑', 'Up', () => change(moved(i, -1)), i === 0), does('↓', 'Down', () => change(moved(i, 1)), i === all.length - 1), does('×', 'Remove', () => change({ questions: doc.questions.filter((_, k) => k !== i) }), all.length === 1))),
        h('h2', null, 'Text'),
        h('div.fields', null, field('Title', 'title'), field('Subtitle', 'subtitle'), field('Author', 'author'),
            h('label', { for: 't-intro' }, 'Introduction'), area(doc.intro || '', { id: 't-intro', rows: 3, spellcheck: true }, 'intro', (v) => ({ intro: v })), h('div.fault', { 'data-of': 'intro' }),
            h('label', { for: 't-about' }, 'Data from'), area(doc.about || '', { id: 't-about', rows: 2, spellcheck: true, placeholder: 'Who gathered it, when' }, 'about', (v) => ({ about: v }))),
        h('h2', null, 'Columns', h('button', { onclick: aboutRows }, 'More…')),
        h('div.fields.names', null, ...[...report.used].flatMap((k) => [h('label', { title: k }, k), named(k, 'label', { placeholder: nameFor(k) }), named(k, 'unit', { placeholder: roleOf(table, k) === 'number' ? 'Unit' : '', disabled: roleOf(table, k) !== 'number' })])),
    );
    box.scrollTop = top; faults();
}
/** What is wrong stands under what says it, with what to write instead. */
function faults() {
    const { report, review } = state, of = (k) => $('side').querySelector(`[data-of="${k}"]`);
    for (const e of $('side').querySelectorAll('.fault')) e.replaceChildren();
    const say = (el, f) => el && el.append(h('div', null, f.what, f.remedy ? ` ${f.remedy}` : ''));
    // An empty line is no statement yet.
    let at = 0;
    (state.doc.claims || []).forEach((text, i) => {
        const c = text.trim() ? report.claims[at++] : null, bad = c ? c.faults.filter((f) => f.severity === 'error') : [], line = $('side').querySelector(`[data-point="${i}"]`);
        if (!line) return;
        line.classList.toggle('bad', !!bad.length); line.querySelector('.mark').textContent = bad.length ? '✗' : c ? '✓' : ''; for (const f of bad) say(of(`claim ${i}`), f);
    });
    for (const [k, where] of [['title', 'the title,'], ['subtitle', 'the subtitle,'], ['intro', 'the introduction,']]) for (const f of review) if (f.severity === 'error' && f.where.startsWith(where)) say(of(k), f);
}
function showFinding(i) { const heads = [...$('sheet').querySelectorAll('.report [data-style="Asked"]')]; if (heads[i]) (heads[i].previousElementSibling || heads[i]).scrollIntoView({ block: 'start', behavior: 'smooth' }); }
function addPoint() {
    // The first is added to the findings that stood there, which can then be changed or removed too.
    const there = state.doc.claims || [];
    change({ claims: [...(there.length ? there : state.report.findings.map((f) => `${f.headline}.`)), ''] });
    $('sheet').scrollTop = 0;   // where they stand
    const all = $('side').querySelectorAll('.point textarea'); all[all.length - 1].focus();
}

// --- asking ---------------------------------------------------------------------------------------------
const choice = (id, list, value) => { const s = h('select', { id }, list.map(([v, t]) => h('option', { value: v }, t))); if (value !== undefined && value !== null) s.value = value; return s; };
const EVERY = [['1d', 'Each day'], ['1w', 'Each week'], ['1mo', 'Each month'], ['1q', 'Each quarter'], ['1y', 'Each year']];

/** What makes two questions the same one. */
const asks = (q) => JSON.stringify([q.about, q.by || null, q.of || 'mean', q.is ?? null, q.reduce || 'mean', q.given || []]);
/** The form of a question: one that is there, or a new one. */
async function question(i = -1) {
    const { table, doc } = state, was = doc.questions[i] || nextQuestion(table, doc.questions[0].about, doc.questions);
    const about = choice('q-about', subjects(table).map((k) => [k, nameOf(k)]), was.about), by = h('select', { id: 'q-by' }), more = h('div.more');
    let read = () => ({});
    const row = (label, el) => [h('label', { for: el.id }, label), el];
    const options = () => {
        const q = { about: about.value, by: by.value || null }, kind = kindOf(q, table), keep = q.about === was.about && q.by === (was.by || null) ? was : {};
        more.replaceChildren(); read = () => ({ ...(keep.said ? { said: keep.said } : {}) });
        if (kind === 'compare') { const of = choice('q-of', [['mean', 'Averages'], ['median', 'Medians']], keep.of || 'mean'); more.append(...row('Compare', of)); read = () => (of.value === 'median' ? { of: 'median' } : {}); }
        if (kind === 'share' && roleOf(table, q.about) === 'kind') { const all = kindsOf(table, q.about), is = choice('q-is', all.map((v, k) => [k, String(v)]), Math.max(0, all.indexOf(keep.is))); more.append(...row('Share that is', is)); read = () => ({ is: all[is.value] }); }
        if (kind === 'trend') { const every = choice('q-every', EVERY, keep.every || spanOf(table, q.by)), reduce = choice('q-reduce', [['mean', 'Average'], ['sum', 'Total']], keep.reduce || 'mean'); more.append(...row('A point for', every), ...row('As', reduce)); read = () => ({ every: every.value, reduce: reduce.value, ...(keep.season ? { season: keep.season } : {}) }); }
        if (kind === 'relate') {
            const others = reasons(table, q.about).filter((k) => k !== q.by && roleOf(table, k) !== 'date'), ticks = others.map((k) => h('input', { type: 'checkbox', value: k, checked: (keep.given || []).includes(k) }));
            if (others.length) more.append(h('span', null, 'With equal'), h('div.ticks', null, ticks.map((t) => h('label', null, t, nameOf(t.value)))));
            read = () => ({ ...(ticks.some((t) => t.checked) ? { given: ticks.filter((t) => t.checked).map((t) => t.value) } : {}), ...(keep.step ? { step: keep.step } : {}) });
        }
    };
    const fit = () => { const v = by.value, list = [['', 'nothing: how is it spread?'], ...reasons(table, about.value).map((k) => [k, nameOf(k)])]; if (roleOf(table, about.value) !== 'number') list[0][1] = 'nothing: how many are there?'; by.replaceChildren(...list.map(([k, t]) => h('option', { value: k }, t))); by.value = list.some(([k]) => k === v) ? v : ''; options(); };
    about.onchange = fit; by.onchange = options; fit(); by.value = was.by || ''; options();
    const made = await form(i < 0 ? 'New question' : 'Change question', i < 0 ? 'Add' : 'Change', [['What about', about], ['by', by], [null, more]], () => {
        const q = { about: about.value, ...(by.value ? { by: by.value } : {}), ...read() };
        if (doc.questions.some((o, k) => k !== i && asks(o) === asks(q))) throw new Error('The report answers this already');
        // What cannot be answered is said in the form.
        try { change({ questions: i < 0 ? [...doc.questions, q] : replaced(doc.questions, i, q) }); } catch (e) { throw new Error(e.message.replace(/^report: /, '')); }
        return true;
    });
    if (made) showFinding(i < 0 ? state.doc.questions.length - 1 : i);
}
/** What a row is, and what decided the groups: words that change what may be said. */
async function aboutRows() {
    const { doc, table } = state, kinds = table.names.filter((k) => ['kind', 'yes'].includes(roleOf(table, k))), names = table.names.filter((k) => roleOf(table, k) !== 'date');
    const got = await ask('About the data', [
        { name: 'rows', label: 'One row is a', value: doc.rows || 'row' },
        { name: 'subject', label: 'Rows belong to the same', kind: 'choice', value: doc.subject || '', choices: [['', 'Each stands alone'], ...names.map((k) => [k, nameOf(k)])] },
        { name: 'drawn', label: 'Groups drawn by lot', kind: 'choice', value: doc.drawn || '', choices: [['', 'None'], ...kinds.map((k) => [k, nameOf(k)])] },
    ]);
    if (got) attempt(() => change({ rows: got.rows.trim(), subject: got.subject || null, drawn: got.drawn || null }));
}

// --- files ----------------------------------------------------------------------------------------------
const mayLeave = () => !state.doc || same(state.doc, state.saved) || confirm(`"${$('name').textContent}" has changes that are not saved. Leave them?`);
const pick = async (what) => [].concat((await showOpenFileDialogAsync(what)) || [])[0];
/** A table that has no report yet: what is it to be about? */
async function openTable(path) {
    const table = tidy(openSource(path)), able = subjects(table);
    if (!able.length) throw new Error(`${baseName(path)} has no column with numbers or a few groups to ask about`);
    const plain = baseName(path).replace(/\.gz$/i, '').replace(/\.[^.]+$/, ''), numbers = able.filter((k) => roleOf(table, k) === 'number');
    const about = choice('q-about', able.map((k) => [k, nameFor(k)]), numbers[0]), title = h('input', { id: 'q-title', type: 'text', value: plain.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase()) });
    const made = await form('New report', 'Make', [['Title', title], ['What about', about]], () => {
        const questions = firstQuestions(table, about.value);
        if (!questions.length) throw new Error('Too few rows to say anything of it');
        // What the file itself says of its columns: £12.50 is in pounds.
        const units = Object.entries(table.notes.types || {}).filter(([, t]) => t.unit).map(([k, t]) => [k, { unit: t.unit }]);
        return { table: path, title: title.value.trim(), claims: [], columns: Object.fromEntries(units), questions };
    });
    if (made) { begin(made, table); state.saved = null; bar(); }
}
async function openReport(path) {
    const doc = JSON.parse(require('fs').readFileSync(path, 'utf8')), ex = EXAMPLES.find((e) => `example:${e.id}` === doc.table);
    let table = null;
    if (ex) table = ex.table(); else try { table = tidy(openSource(doc.table)); } catch { const other = await pick(`Where is ${baseName(doc.table)}?|${KINDS}`); if (!other) return; doc.table = other; table = tidy(openSource(other)); }
    begin(doc, table, path);
}
const openPath = (path) => { if (mayLeave()) return attempt(() => (/\.report$/i.test(path) ? openReport(path) : openTable(path.replace(/\\/g, '/')))); };
const open = async () => { const p = await pick(`Tables and reports|report;${KINDS}`); if (p) openPath(p); };
function example(id) { const ex = EXAMPLES.find((e) => e.id === id); begin({ ...ex.doc, table: `example:${id}` }, ex.table()); }
function write(path) { require('fs').writeFileSync(path, JSON.stringify(state.doc, null, 2)); state.path = path; state.saved = state.doc; bar(); app.status.ok(`Saved ${path}`); }
const fileName = () => (state.doc.title || 'report').replace(/[^\p{L}\p{N} _-]+/gu, '').slice(0, 60);
async function save(as) { if (!state.doc) return; const path = (!as && state.path) || [].concat((await showSaveFileDialogAsync('Report|report', `${fileName()}.report`)) || [])[0]; if (path) attempt(() => write(path)); }
async function send(kind, name) {
    if (!state.review.ok) { showFaults(); return; }
    const [path] = [].concat((await showSaveFileDialogAsync(`${name}|${kind}`, `${fileName()}.${kind}`)) || []);
    if (path) attempt(() => { state.report.save(path); app.status.ok(`Saved ${path}`); });
}
function showFaults() { const e = [...$('side').querySelectorAll('.fault')].find((x) => x.textContent); if (e) { e.scrollIntoView({ block: 'center' }); (e.previousElementSibling.querySelector('textarea') || e.previousElementSibling).focus(); app.status.error('Correct what the numbers do not support first'); } }

$('begin').onclick = open; $('undo').onclick = undo; $('redo').onclick = redo; $('ask').onclick = () => question(); $('point').onclick = addPoint; $('faults').onclick = showFaults;
$('export').onclick = () => menu($('export'), [['pdf', 'PDF'], ['pptx', 'PowerPoint'], ['html', 'Web page']].map(([kind, name]) => ({ title: `${name}…`, run: () => send(kind, name) })));
const samples = EXAMPLES.map((e) => ({ title: e.doc.title, run: () => { if (mayLeave()) example(e.id); } }));
$('file').onclick = () => menu($('file'), [{ title: 'New or open…', key: 'Ctrl+O', run: open }, null, { title: 'Save', key: 'Ctrl+S', off: !state.doc, run: () => save(false) }, { title: 'Save as…', key: 'Ctrl+Shift+S', off: !state.doc, run: () => save(true) }, null, ...samples.map((s) => ({ ...s, title: `Example: ${s.title}` }))]);
$('examples').append(...samples.map((s) => h('button', { onclick: s.run }, s.title)));
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f && f.path) { e.preventDefault(); openPath(f.path); } });
document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || $('dialog')) return;
    const k = e.key.toLowerCase(), writing = /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName), does = { s: () => save(e.shiftKey), o: open, ...(writing ? {} : { z: e.shiftKey ? redo : undo, y: redo }) }[k];
    if (does) { e.preventDefault(); does(); }
});
bar();
/** For the tests, which drive the page as a person does. */
globalThis.__reports = { state, example, change, openPath, write, question };
