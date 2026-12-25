// apps/tailor: a garment chosen and changed by its controls, by hand on its pattern or in words, worn by a figure of the
// measures given; its cloth laid out, its steps in order. The garment and its history are the Desk's (desk.js); this file shows them.

import { boot } from '/lib/kit/app.js';
import { clear, h, ids } from '/lib/kit/dom.js';
import { menu } from '/lib/kit/float.js';
import { recentFiles } from '/lib/kit/start.js';
import { found } from '/lib/kit/ui.js';
import { wordsBox } from '/lib/kit/words.js';
import { BLOCKS } from '/lib/tailor/index.js';
import { cm } from '/lib/tailor/curve.js';
import { CLOTHES } from '/lib/tailor/examples/clothes.js';
import { hours } from '/lib/tailor/guide.js';
import { agentOf } from './agent.js';
import { ClothView } from './cloth.js';
import { Desk, garmentOf, plainOf } from './desk.js';
import { nameOf, Panel } from './panel.js';
import { PatternView, plain } from './pattern.js';
import { clothOf, CLOTHS, COLOURS, lookOf, PRINTS, tileOf } from './prints.js';
import { Space } from './space.js';
import { EXAMPLES } from './words.js';

const app = boot({ title: 'Tailor' }), fs = require('fs');
const recent = recentFiles('tailor'), el = ids('wide', 'new','file', 'name', 'undo', 'redo', 'words', 'export', 'garment', 'measures', 'cloths', 'prints', 'colours', 'colour', 'tabs', 'lays', 'amount', 'pattern', 'cloth', 'sewing', 'strain', 'scale', 'turning', 'space', 'wait', 'found', 'point');
let tab = 'pattern', reply = '', path = null, saved = null;

const desk = new Desk((what) => { if (what === 'state') show(); else if (what === 'hung') { dress(); waits(); } else waits(); });
const pattern = new PatternView(el.pattern, {
    commit: (garment, said) => attempt(() => told(desk.take(garment, said))),
    follow: (garment) => desk.hang(garment || desk.garment, !!garment),
    note: (text) => { el.point.textContent = text; },
});
const cloth = new ClothView(el.cloth), space = new Space(el.space);
const capital = (s) => s[0].toUpperCase() + s.slice(1);

// ---- What is done, and what is said of it ----

/** Runs something; what goes wrong is said, not thrown, and the controls go back to what is so. */
function attempt(fn) {
    const bad = (e) => { app.status.error(plain(e)); if (desk.garment) show(); };
    try { const r = fn(); return r && r.then ? r.catch(bad) : r; } catch (e) { bad(e); return undefined; }
}
/** At the foot of the window; what is wrong with the pattern stands beside the figure already. */
function foot(text) { const shown = new Set(desk.garment ? desk.garment.problems.map((s) => `${s}.`) : []); app.status.ok(text.split('\n').filter((s) => !shown.has(s)).join(' ')); }
function told({ said, more }) { const text = [`${capital(said)}.`, ...more].join('\n'); foot(text); return text; }
/** Does what a sentence says and gives the reply; throws what was not understood or cannot be. An answer stays by the figure till something changes. */
function tell(sentence) {
    const before = desk.garment, text = desk.say(sentence);
    reply = desk.garment === before ? text : '';
    foot(reply ? '' : text);
    waits();
    return text;
}
wordsBox(el.words, {
    suggest: [...EXAMPLES.change.map((s) => ['', s]), ...EXAMPLES.ask.map((s) => ['', capital(s)]), ...EXAMPLES.make.map((s) => ['Another garment', s])],
    // What else could be said is in the list under the box.
    run: (s) => { try { tell(s); } catch (e) { app.status.error(plain(e).replace(/ is not understood\..*$/s, ' is not understood')); throw e; } },
});

const panel = new Panel(el.garment, el.measures, {
    set: (o) => attempt(() => told(desk.set(o))),
    measure: (o) => attempt(() => told(desk.measure(o))),
    size: (n) => attempt(() => tell(`size ${n}`)),
    wear: (kind) => attempt(() => told(desk.wear(kind === 'child' ? { kind, height: 116, name: 'size 116' } : { kind, name: '', ...(kind === 'man' ? { height: 178, chest: 100, waist: 88 } : { height: 168, chest: 92, waist: 76, hip: 100 }) }))),
});

// ---- Showing ----

function show() {
    const g = desk.garment;
    if (!g) return;
    pattern.show(g);
    cloth.show(g);
    el.undo.disabled = !desk.canUndo;
    el.redo.disabled = !desk.canRedo;
    el.undo.title = desk.canUndo ? `Undo: ${desk.now.said}` : 'Undo (Ctrl+Z)';
    el.name.textContent = (path ? path.split(/[\\/]/).pop().replace(/\.json$/, '') : capital(g.name)) + (saved && saved !== g ? ' •' : '');
    // Nor does what was refused of another garment stay in the box.
    if (show.of !== g) { reply = ''; if (document.activeElement !== el.words) el.words.value = ''; }
    show.of = g;
    looks(); panel.show(g); turnTo(tab); waits();
    // Another print is worn at once; another cut when it has been hung.
    if (desk.hung && desk.hung.garment.plan.block === g.plan.block) dress();
}
/** Shows one of the three: 'pattern', 'cloth' or 'sewing'. */
function turnTo(name) {
    tab = name;
    for (const b of el.tabs.querySelectorAll('button')) b.classList.toggle('active', b.dataset.tab === tab);
    for (const n of ['pattern', 'cloth', 'sewing']) el[n].hidden = n !== tab;
    const g = desk.garment, names = g ? Object.keys(g.lays) : [];
    el.lays.hidden = tab !== 'cloth' || names.length < 2;
    clear(el.lays).append(...names.map((n) => h('button', { type: 'button', class: n === cloth.which ? 'active' : '', onclick: () => { cloth.show(g, n); turnTo('cloth'); } }, n === 'main' ? g.pattern.fabric.name : n)));
    if (!g) return;
    // Of the cloth that is seen; its name stands beside it where there are several.
    const lay = tab === 'cloth' ? g.lays[cloth.which] : g.lay;
    el.amount.textContent = lay.missing.length ? 'Cloth too narrow' : `${(lay.buy / 100).toFixed(1)} m${el.lays.hidden ? ` of ${lay.fabric.name}` : ''}`;
    if (tab === 'pattern') pattern.draw(); else if (tab === 'cloth') cloth.draw(); else sewing(g);
}
el.tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) turnTo(b.dataset.tab); });
function sewing(g) {
    if (sewing.of === g) return;
    sewing.of = g;
    const { cutting, sewing: long } = g.time, box = clear(el.sewing);
    box.scrollTop = 0;
    box.append(h('h2', null, 'To buy'), h('ul', null, ...g.shopping.map((s) => h('li', null, s))), h('h2', null, `Sewing, about ${hours(long)} after ${hours(cutting)} of cutting out`));
    g.pattern.steps.forEach((s, i) => { const d = h('div.drawing'); d.innerHTML = g.step(i + 1); box.append(h('div.step', null, h('b', null, `${i + 1}. ${capital(s.id)}`, h('span', null, hours(s.minutes))), h('p', null, s.text), d)); });
    if (g.pattern.notes.length) box.append(h('h2', null, 'Good to know'), h('ul', null, ...g.pattern.notes.map((s) => h('li', null, s))));
}

// ---- Cloth and print ----

for (const n of CLOTHS) el.cloths.append(h('option', { value: n }, capital(n)));
el.cloths.onchange = () => attempt(() => told(desk.look({ cloth: el.cloths.value })));
for (const n of Object.keys(PRINTS)) el.prints.append(h('button', { type: 'button', title: capital(n), 'aria-label': n, dataset: { print: n }, onclick: () => attempt(() => told(desk.look({ print: n }))) }, h('canvas', { width: 48, height: 48 })));
el.colours.prepend(...Object.entries(COLOURS).map(([n, c]) => h('button', { type: 'button', title: capital(n), 'aria-label': n, dataset: { colour: c }, style: { background: c }, onclick: () => attempt(() => told(desk.look({ color: c }))) })));
el.wide.onchange = () => { const v = Number(el.wide.value); attempt(() => told(desk.look({ width: v > 0 ? v : null }))); };
el.colour.onchange =() => attempt(() => told(desk.look({ color: el.colour.value })));
function looks() {
    const f = lookOf(desk.garment.plan.fabric);
    el.cloths.value = f.name;
    el.colour.value = f.color;
    el.wide.value = cm(desk.garment.pattern.fabric.width);
    for (const b of el.prints.querySelectorAll('button')) {
        const c = b.firstChild.getContext('2d'), t = tileOf(clothOf('linen', { color: f.color, print: b.dataset.print }));
        b.classList.toggle('active', b.dataset.print === f.print);
        c.fillStyle = f.color;
        c.fillRect(0, 0, 48, 48);
        // One and a half repeats of it, whatever its size.
        if (t) for (const x of [-24, 8, 40]) for (const y of [-24, 8, 40]) c.drawImage(t.canvas, x, y, 32, 32);
    }
    for (const b of el.colours.querySelectorAll('button')) b.classList.toggle('active', b.dataset.colour === f.color);
}

// ---- On the figure ----

function dress() { const { hung } = desk; if (hung) space.show(hung.solid, desk.garment.plan.fabric, `${hung.garment.plan.block} ${hung.garment.plan.options.shape || ''} ${hung.garment.body ? hung.garment.body.kind : ''}`); }
/** A sentence of lib/tailor as a row: what it is, then why or what to do. */
function fault(s, badge) { const [, what, detail] = /^(.*?)(?:: | \((?=.*\)$)|, (?=highest))(.*)$/.exec(s) || [null, s, '']; return found({ what: capital(what.replace(/^'(.*)'$/, '$1')), detail: detail && capital(detail.replace(/\)$/, '')), badge, tone: 'warn', why: `${s}.` }); }
/** Beside the figure: an answer, what is wrong, and how much room there is round each part. */
function waits() {
    const { hung, garment: g } = desk, there = hung && hung.garment.plan.block === g?.plan.block, box = clear(el.found);
    el.wait.hidden = !desk.busy || (there && desk.running?.quick);
    el.wait.textContent = there ? 'Fitting…' : 'Sewing it together…';
    if (reply) box.append(h('p.reply', null, reply));
    if (!g) return;
    if (desk.trouble) box.append(fault(`It could not be hung: ${plain(desk.trouble)}`, 'fault'));
    box.append(...g.problems.map((s) => fault(s, 'pattern')), ...(there && hung.report && g.body ? hung.report.words.map((s) => fault(s, 'fit')) : []));
    if (g.body && g.pattern.girths.length) box.append(h('div.rooms', null, ...g.pattern.girths.map((k) => { const by = k.garment - k.body; return h('span', { class: by < (k.least ?? 0) - 0.05 ? 'tight' : '', title: `${cm(k.garment)} cm round, on ${cm(k.body)} cm` }, `${capital(nameOf(k.where))} `, h('b', null, `${by < 0 ? '−' : '+'}${cm(Math.abs(by))} cm`)); })));
}
el.strain.onchange = () => { space.setStrain(el.strain.checked); el.scale.hidden = !el.strain.checked; };
el.turning.onchange = () => { space.turning = el.turning.checked; };

// ---- Controls and files ----

function step(by) { if (pattern.pulling) return false; const said = by < 0 ? desk.now.said : '', done = desk.step(by); if (done) app.status.ok(by < 0 ? `Undone: ${said}` : `Done again: ${desk.now.said}`); return done; }
el.undo.onclick = () => step(-1);
el.redo.onclick = () => step(1);
document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 's' || key === 'o') { e.preventDefault(); if (key === 's') save(e.shiftKey); else open(); return; }
    // Fields have an undo of their own.
    if (/^(?:INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return;
    const by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); step(by); }
});
/** A garment of the list: a pattern as it is when nothing is said, or an example with its own body. */
function pick(name) {
    const g = BLOCKS[name] ? null : Object.values(CLOTHES).map((f) => f()).find((k) => k.name === name);
    if (!BLOCKS[name] && !g) throw new Error(`There is no garment "${name}"; there are ${Object.keys(BLOCKS).join(', ')}`);
    path = saved = null;
    return told(g ? desk.take(garmentOf(plainOf(g)), g.name) : desk.make(name));
}
el.new.onclick = () => menu(el.new, [...Object.keys(BLOCKS), null, 'Kitchen apron', 'Circle skirt', 'Climbing trousers', 'Striped shirt', 'Chinos', 'Lined jacket', 'Summer dress'].map((n) => n && { title: capital(n), key: BLOCKS[n] ? '' : 'example', run: () => attempt(() => pick(n)) }));

function load(from) {
    let json;
    try { json = JSON.parse(fs.readFileSync(from, 'utf8')); } catch (e) { throw new Error(`${from} cannot be read: ${e.message}`); }
    const g = garmentOf(json.garment);
    path = from; saved = g;
    desk.take(g, `opened ${from.split(/[\\/]/).pop()}`);
    recent.add(from);
    app.status.ok(`Opened ${from}`);
}
/** Writes the pattern (.pdf in its true size on `paper`, .svg, .dxf), the booklet (.html) or the garment (.json). */
function store(to, { paper = 'A4' } = {}) {
    const g = desk.need(), ending = to.split('.').pop().toLowerCase(), text = { json: () => JSON.stringify({ garment: plainOf(g) }, null, 1), svg: () => g.svg(), dxf: () => g.dxf(), html: () => `<!DOCTYPE html><meta charset="utf-8"><title>${g.name}</title>${g.booklet()}` };
    if (ending === 'pdf') g.pdf({ paper, path: to }); else if (text[ending]) fs.writeFileSync(to, text[ending]()); else throw new Error(`A garment is written as .pdf, .svg, .dxf, .html or .json, not .${ending}`);
    app.status.ok(`Saved ${to}`);
    return to;
}
const fileName = () => desk.garment.name.replace(/[^\w -]+/g, '').trim().replace(/ +/g, '-').toLowerCase() || 'garment';
const ask = async (what, ending) => { desk.need(); const [to] = [].concat((await showSaveFileDialogAsync(`${what}|${ending}`, `${fileName()}.${ending}`)) || []); return to && (/\.\w+$/.test(to) ? to : `${to}.${ending}`); };
const give = (what, ending, options) => attempt(async () => { const to = await ask(what, ending); if (to) store(to, options); });
const open = () => attempt(async () => { const [from] = [].concat((await showOpenFileDialogAsync('Garment|json')) || []); if (from) load(from); });
const save = (as = false) => attempt(async () => { const to = (!as && path) || await ask('Garment', 'json'); if (!to) return; store(to); path = to; saved = desk.garment; recent.add(to); show(); app.status.ok(`Saved ${to}`); });
const lastOnes = () => recent.files.filter((f) => f !== path).map((f) => ({ title: f.split(/[\\/]/).pop().replace(/\.json$/, ''), run: () => attempt(() => load(f)) }));
el.file.onclick = () => menu(el.file, [{ title: 'Open…', key: 'Ctrl+O', run: open }, ...(lastOnes().length ? [{ title: 'Open recent', more: lastOnes() }] : []), null, { title: 'Save', key: 'Ctrl+S', run: () => save() }, { title: 'Save as…', run: () => save(true) }]);
el.export.onclick = () => menu(el.export, [
    ...[['A4', 'pages to tape'], ['Letter', 'pages to tape'], ['A3', 'pages to tape'], ['A0', 'copy shop']].map(([p, key]) => ({ title: `On ${p}`, key, run: () => give('Pattern', 'pdf', { paper: p === 'Letter' ? 'letter' : p }) })), null,
    { title: 'Sewing booklet', key: 'HTML', run: () => give('Booklet', 'html') }, null,
    { title: 'Drawing', key: 'SVG', run: () => give('Pattern', 'svg') }, { title: 'For a cutter', key: 'DXF', run: () => give('Pattern', 'dxf') },
]);

globalThis.tailor = agentOf({ desk, space, pattern, tell, told, pick, step, load, store, turnTo, el, EXAMPLES });
/** For the tests, which drive the page as a person does. */
globalThis.__tailor = { desk, pattern, cloth, space, pick, load, store, turnTo };

attempt(() => desk.say(EXAMPLES.make[0]));
app.status.ok('');
