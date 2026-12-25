// apps/reports — reports made by lib/report. Change a claim: the report strikes
// it through when the numbers do not carry it, and the review says why.
import { boot } from "/lib/kit/app.js";
import { EXAMPLES } from "./examples.js";

const app = boot({ title: 'Reports' }), $ = (id) => document.getElementById(id);
const state = { example: null, report: null, texts: new Map(), timer: 0 };

const claimsIn = (text) => text.split('\n').map((s) => s.trim()).filter(Boolean);

function draw() {
    $('sheet').textContent = '';
    $('sheet').append(state.report.element);
    const r = state.report.review(), bad = r.filter((f) => f.severity === 'error').length;
    $('review').textContent = r.text; $('review').classList.toggle('bad', !r.ok);
    if (r.ok) app.status.ok('The numbers carry every claim'); else app.status.error(`${bad} ${bad === 1 ? 'objection' : 'objections'} the report must not go out with`);
}

function show(id) {
    if (state.example) state.texts.set(state.example.id, $('claims').value);
    const ex = state.example = EXAMPLES.find((e) => e.id === id);
    $('which').value = id;
    $('claims').value = state.texts.get(id) ?? ex.claims.join('\n');
    clearTimeout(state.timer);
    state.report = ex.make(claimsIn($('claims').value));
    draw();
}

for (const ex of EXAMPLES) { const o = document.createElement('option'); o.value = ex.id; o.textContent = ex.title; $('which').append(o); }
$('which').onchange = () => show($('which').value);
$('claims').addEventListener('input', () => { clearTimeout(state.timer); state.timer = setTimeout(() => { state.report.setClaims(claimsIn($('claims').value)); draw(); }, 400); });

for (const [kind, name] of [['pdf', 'PDF'], ['pptx', 'PowerPoint'], ['html', 'HTML']]) $(kind).onclick = async () => {
    const picked = await showSaveFileDialogAsync(`${name}|${kind}`, `${state.example.id}.${kind}`), [path] = [].concat(picked || []);
    if (!path) return;
    try { state.report.save(path); app.status.ok(`Saved ${path}`); } catch (e) { app.status.error(e); }
};

show(EXAMPLES[0].id);
/** For the tests, which drive the page as a reader does. */
globalThis.__reports = { state, show };
