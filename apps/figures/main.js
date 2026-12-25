// apps/figures — a gallery of lib/figure. The code beside a figure is what makes
// it: change it and the figure follows, with what check() and describe() say.
import { boot } from "/lib/kit/app.js";
import { tabs } from "/lib/kit/ui.js";
import { codeEditor } from "/lib/code/index.js";
import { figure, marks, transform } from "/lib/figure/index.js";
import { EXAMPLES, GROUPS } from "./examples.js";
import { data } from "./data.js";

const app = boot({ title: 'Figures' }), $ = (id) => document.getElementById(id), sheet = $('sheet');
const state = { example: null, fig: null, texts: new Map(), timer: 0 };
const editor = codeEditor('#code', { value: '', language: 'javascript', theme: 'dark', minimap: false, wrap: true });
tabs('#tabs');

/** Runs an example's code. Its `figure` takes the page's theme and size where the code says none. */
export function run(code, { theme = $('theme').value, size = $('size').value } = {}) {
    const scope = { ...marks, transform, data, figure: (d, spec) => (spec === undefined && d && (d.marks || d.panels) ? figure({ theme, size, ...d }) : figure(d, { theme, size, ...spec })) };
    const made = new Function(...Object.keys(scope), code)(...Object.values(scope));
    if (!made || !made.drawn) throw new Error('The code has to return a figure: start it with `return figure(...)`.');
    return made;
}

function draw() {
    const t0 = performance.now();
    try {
        const fig = run(editor.value);
        sheet.textContent = '';
        sheet.append(fig.element);
        state.fig = fig;
        const faults = fig.check();
        $('check').textContent = faults.text; $('check').classList.remove('bad');
        $('describe').textContent = fig.describe().text;
        app.status.ok(`Drawn and checked in ${Math.round(performance.now() - t0)} ms`);
    } catch (e) {
        // The last good figure stays while the code is being typed.
        $('check').textContent = String(e.message || e); $('check').classList.add('bad');
        app.status.error('The code does not run');
    }
}

function show(id) {
    if (state.example) state.texts.set(state.example.id, editor.value);
    const ex = EXAMPLES.find((e) => e.id === id);
    state.example = ex;
    for (const b of document.querySelectorAll('#list button')) b.classList.toggle('active', b.dataset.id === id);
    editor.value = state.texts.get(id) ?? ex.code;
    clearTimeout(state.timer);
    draw();
}

for (const [group, list] of GROUPS) {
    const h = document.createElement('h2');
    h.textContent = group; $('list').append(h);
    for (const [id, title] of list) {
        const b = document.createElement('button');
        b.textContent = title; b.dataset.id = id; b.onclick = () => show(id);
        $('list').append(b);
    }
}
editor.on('change', () => { clearTimeout(state.timer); state.timer = setTimeout(draw, 350); });
$('theme').onchange = $('size').onchange = draw;

for (const kind of ['png', 'svg', 'pdf']) $(kind).onclick = async () => {
    if (!state.fig) return;
    const picked = await showSaveFileDialogAsync(`${kind.toUpperCase()}|${kind}`, `${state.example.id}.${kind}`), [path] = [].concat(picked || []);
    if (!path) return;
    try { state.fig.save(path, kind === 'png' ? { dpi: 300 } : {}); app.status.ok(`Saved ${path}`); } catch (e) { app.status.error(e); }
};

show(EXAMPLES[0].id);
/** For the tests, which drive the page as a reader does. */
globalThis.__figures = { run, show, state, editor };
