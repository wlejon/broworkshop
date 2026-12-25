// apps/robot: a robot from a list or a URDF, moved by hand or told a task in words, whose motion is played with what
// it asks of the robot under it. What is there and what was done is the Desk's (desk.js); this file shows it.

import { boot } from '/lib/kit/app.js';
import { h, ids } from '/lib/kit/dom.js';
import { menu } from '/lib/kit/float.js';
import { prefStore } from '/lib/kit/prefs.js';
import { recentFiles } from '/lib/kit/start.js';
import { wordsBox } from '/lib/kit/words.js';
import { Program, readProgram, toURDF } from '/lib/robot/index.js';
import { say as number } from '/lib/robot/common.js';
import { standing } from './cell.js';
import { Desk, FLOORS } from './desk.js';
import { LATE, SIDES } from './pair.js';
import { Panel } from './panel.js';
import { ROBOTS } from './robots.js';
import { written } from './scene.js';
import { Space } from './space.js';
import { Strips } from './strips.js';
import { EXAMPLES } from './words.js';
import { mapFrom } from './work.js';
import { agentOf } from './agent.js';
import { about } from './asks.js';

const app = boot({ title: 'Robot' }), fs = require('fs');
const el = ids('file', 'title', 'robots', 'undo', 'redo', 'words', 'export', 'tasks', 'sides', 'box', 'space', 'note', 'answer', 'working', 'doing', 'giveup', 'under', 'graphs', 'play', 'along', 'clock', 'rate', 'verdict', 'strips', 'armside', 'onearm', 'turning', 'twoarms', 'both', 'joints', 'hand', 'facts', 'add', 'things', 'cartside', 'width', 'unmapped', 'rooms', 'point');
/** What was open, for the next time, and the files; each scene's own file by its number. */
const prefs = prefStore('robot.v1', { open: '', file: '', graphs: false }), recent = recentFiles('robot'), docs = new Map(), filed = () => docs.get(desk.now?.doc) || { file: null, saved: '' };
const upper = (t) => t[0].toUpperCase() + t.slice(1), note = (text) => { el.point.textContent = text; };
/** Which map is drawn, as it was at which time of the motion, and when. */
let drawn = { map: undefined, t: -1, when: 0 };

const desk = new Desk((what) => {
    if (what === 'state') { side(); buttons(); pose(); } else if (what === 'live') { panel.values(desk.now.q); pose(); } else if (what === 'take') { motion(); pose(); } else if (what === 'busy') { el.working.hidden = !desk.busy; el.doing.textContent = 'Working it out…'; } else if (what === 'frame') watching();
});
const space = new Space(el.space, el.box, {
    grasp: () => desk.grasp(), hand: (p) => desk.hand(p), shift: (i, xy) => desk.shift(i, xy), cart: (xy) => desk.setCart(xy), settle: (said) => desk.settle(said), note, clicked: (i, e) => panel.thing(i, [e.clientX, e.clientY]),
    frame: (dt) => { const { take } = desk; if (take && take.playing) { take.go(dt); pose(); } },
});
const strips = new Strips(el.strips, (t) => desk.play(false, t));

const act = { note, attempt: (fn) => attempt(fn), wrong: (text) => tellNote(text, true), said: (sentence) => attempt(() => tell(sentence)), task: (task, said) => attempt(async () => { tellNote(''); return answered(await desk.run(task, said)); }), change };
const panel = new Panel(el, desk, act);

// ---- What is said, and what comes back ----

/** What came of the last task or question, the whole of it. */
let reply = '';
/** An answer or what went wrong, over the view until something else is done. */
function tellNote(text, bad = false) { if (text) reply = text; el.note.hidden = !text; el.note.classList.toggle('bad', bad); el.answer.textContent = text; }
el.note.querySelector('button').onclick = () => tellNote('');
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn) {
    try { return await fn(); } catch (e) {
        const text = upper(String(e.message || e).replace(/^\w+: (?=[a-z])/, ''));
        if (/^Given up/.test(text)) { reply = text; app.status.ok('Stopped'); } else tellNote(text, true);
        return undefined;
    }
}
/** What came of a motion stands under it; one that has none is told. */
function answered(take) { reply = take.text; if (!take.count) tellNote(take.text, !take.ok); return take.text; }
/** Does what a sentence says and gives the reply; throws what was not understood or cannot be begun. */
async function tell(sentence) {
    tellNote(''); reply = '';
    const { last, now } = desk, text = await desk.say(sentence);
    reply = text;
    // A motion says how it went under itself, and a change is seen; a task that gave none is told, also while the one before still plays.
    // What was taken for granted is told in any case.
    if (desk.last && desk.last !== last ? !desk.last.moves : desk.now === now) tellNote([desk.took, text].filter(Boolean).join(' '), !!desk.last && desk.last !== last && !desk.last.ok); else if (desk.took) { tellNote(desk.took); reply = `${desk.took} ${text}`; }
    return reply;
}
const words = wordsBox(el.words, { suggest: [], run: (sentence) => attempt(() => tell(sentence)).then((text) => { if (text === undefined) throw new Error('not done'); }) });
const suggestions = (s) => [...(s.arms ? EXAMPLES.pair.slice(2) : s.arm ? [EXAMPLES.arm[1], EXAMPLES.arm[4], EXAMPLES.arm[6], EXAMPLES.arm[7], EXAMPLES.arm[9]] : EXAMPLES.cart.slice(1)).map((t) => [/^can /.test(t) ? 'Ask' : 'Do', t]), ...(s.arm ? [EXAMPLES.ask[2]] : []).map((t) => ['Ask', t]), ...(s.things ? [['Change', EXAMPLES.things[2]]] : [])];
el.giveup.onclick = () => desk.giveUp();

// ---- Showing ----

const grids = new WeakMap();
/** A state's map as a GridMap, always the same one for the same map. */
function gridOf(map) { if (!map) return null; if (!grids.has(map)) grids.set(map, mapFrom(map)); return grids.get(map); }
/** Everything where it is now: in the motion that is shown, else as it stands. */
function pose() {
    const s = desk.now, { take } = desk;
    if (!s) return;
    space.show(s);
    if (s.arm || s.arms) {
        drawn.map = undefined; const q = take ? take.joints() : s.q; space.poseArm(q, take ? take.poses() : s.things.map(standing));
        if (s.arms) Array.from(el.both.querySelectorAll('p')).forEach((p, k) => { p.textContent = upper((take && !take.ended && take.mark(take.t, k)) || 'at home'); }); else { if (take) panel.values(q); panel.hand(s, q); }
    } else {
        space.poseCart(take ? take.place() : s.at);
        const map = take ? take.whole : gridOf(s.map);
        // A map that grows is drawn again only twice a second of the clock.
        const now = performance.now();
        if (map !== drawn.map || (take && take.since && Math.abs(take.t - drawn.t) > 1e-9 && (now - drawn.when > 500 || !take.playing))) { space.drawMap(take ? take.mapAt() : map); drawn = { map, t: take ? take.t : -1, when: now }; }
    }
    if (take) { el.verdict.querySelector('b').textContent = outcome(take); el.along.value = String(take.t); el.play.textContent = take.playing ? 'Stop' : 'Play'; el.clock.textContent = `${take.t.toFixed(take.duration > 90 ? 0 : 1)} of ${take.duration.toFixed(take.duration > 90 ? 0 : 1)} s`; note(s.arms ? '' : take.mark()); strips.draw(); }
}
/** The cart while it maps, as the Worker tells of it. */
function watching() {
    const f = desk.frame;
    space.poseCart(f.at);
    if (!(performance.now() - (watching.when || 0) < 300)) { watching.when = performance.now(); space.drawMap(mapFrom(f.map)); drawn = { map: undefined, t: -1, when: 0 }; }
    el.doing.textContent = `Mapping: ${number(f.known)} m² known after ${Math.round(f.time)} s`;
}
/** What came of the motion: it is done once it has been seen to its end. */
function outcome(take) { return !take.ok ? 'Not possible' : take.asked ? 'It can' : take.ended ? 'Done' : take.playing ? 'Moving' : 'Halted'; }
/** The bar, the sentence and the strips of the motion that is shown. */
function motion() {
    const { take } = desk;
    el.under.hidden = !take;
    if (motion.take === take) return;
    motion.take = take; drawn.t = -1;
    if (!take) { note(''); return; }
    el.along.max = String(take.duration); el.rate.value = String(take.rate);
    const more = el.verdict.querySelector('span');
    more.textContent = take.ok ? (take.margin ? `${Math.round(100 * take.margin.left)} % of ${take.margin.what === 'the goal' ? 'the room there' : take.margin.what} left` : '') : `Stopped by ${take.stops}. ${short(take.text)}`;
    el.verdict.title = take.text; el.verdict.classList.toggle('bad', !take.ok);
    strips.show(take);
}
/** The first sentence that says why: the whole is shown when one points at it. */
const short = (text) => (text.replace(/^No, [^.]+ cannot do it\. /, '').match(/.+?[.!](?= |$)/g) || [text]).slice(0, 1).join('');
function buttons() { el.undo.disabled = !desk.canUndo; el.redo.disabled = !desk.canRedo; el.undo.title = `Undo${desk.canUndo ? `: ${desk.now.said}` : ''} (Ctrl+Z)`; motion(); }

/** The strips are for those who ask for them: the robot has the room. */
function graphs(on) { el.under.classList.toggle('graphs', on); el.strips.hidden = !on; el.graphs.setAttribute('aria-pressed', String(on)); }
graphs(prefs.data.graphs);
el.graphs.addEventListener('click', () => { prefs.set({ graphs: !prefs.data.graphs }); graphs(prefs.data.graphs); });

let keeping = 0;
function remember() { prefs.set({ open: written(desk.now), file: filed().file || '' }); }
function title() { const { file, saved } = filed(); el.title.textContent = `${file ? file.split(/[\\/]/).pop().replace(/\.robot$/i, '') : 'New scene'}${file && written(desk.now) !== saved ? ' •' : ''}`; }
/** The right side, built anew. */
function side() {
    const s = desk.now;
    if (!Array.from(el.robots.children).some((o) => o.value === s.robot)) el.robots.append(h('option', { value: s.robot }, s.robot));
    el.robots.value = s.robot; words.suggest = suggestions(s); panel.show(); title();
    app.status.ok(side.first ? upper(s.said) : ''); side.first = true;
    clearTimeout(keeping); keeping = setTimeout(remember, 500);
}
function change(things, said) { desk.grasp(); desk.push({ ...desk.now, things }, said); }

// ---- Controls and files ----

function step(by) { const said = desk.now.said, done = desk.step(by); if (done) tellNote(''); if (done) app.status.ok(by < 0 ? `Undone: ${said}` : `Done again: ${desk.now.said}`); return done; }
el.undo.onclick = () => step(-1);
el.redo.onclick = () => step(1);
document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && /^[so]$/i.test(e.key)) { e.preventDefault(); if (/o/i.test(e.key)) choosing(); else save(); return; }
    // Fields have an undo of their own.
    if (!(e.ctrlKey || e.metaKey) || (/^(?:INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '') && document.activeElement.type !== 'range')) return;
    const key = e.key.toLowerCase(), by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); step(by); }
});
for (const name of Object.keys(ROBOTS)) el.robots.append(h('option', { value: name }, upper(name)));
function pick(name) { if (!ROBOTS[name]) { side(); throw new Error('That one came from a file; open it again'); } tellNote(''); desk.choose(name); }
el.robots.onchange = () => attempt(() => pick(el.robots.value));
for (const b of el.sides.children) b.onclick = () => space.look(b.dataset.side);
el.width.onchange = () => attempt(async () => { try { await tell(`the cart is ${el.width.value.trim()} cm wide`); } catch (e) { panel.show(); throw /wide/.test(e.message) ? e : new Error('The cart is 16 cm to 2 m wide'); } });
el.play.onclick = () => desk.play(!desk.take.playing);
el.along.oninput = () => desk.play(false, Number(el.along.value));
el.rate.onchange = () => { if (desk.take) desk.take.rate = Number(el.rate.value); };

/** Opens a URDF as an arm, or a house of apps/house as a floor for the cart. */
function load(path) {
    const text = fs.readFileSync(path, 'utf8'), name = path.split(/[\\/]/).pop();
    tellNote('');
    if (/\.robot$/i.test(path)) { desk.openScene(text, name); docs.set(desk.now.doc, { file: path, saved: written(desk.now) }); title(); } else if (/\.json$/i.test(path)) desk.openHouse(JSON.parse(text), name.replace(/\.json$/i, '')); else { const arm = desk.openArm(text, name); if (arm.notes && arm.notes.length) tellNote(arm.notes.join(' ')); }
    recent.add(path);
    return desk.describe();
}
/** The motion that is shown as a programme for a robot's controller. */
function programme() {
    const { take } = desk;
    if (!take) throw new Error('There is no motion to save; tell it to do something');
    if (take.kind === 'cart') throw new Error('Only an arm\'s motion is written as a programme');
    if (take.ok && !take.program && !take.programs) throw new Error('A motion that begins or ends with something in the hand is not written as a programme');
    if (!take.program && !take.programs) throw new Error(`That motion is not written as a programme: it is stopped by ${take.stops}`);
    return take.programs ? take.programs.map((p) => new Program(p)) : new Program(take.program);
}
/** The names under which what belongs to each of two arms is saved: motion.json gives motion-left.json and motion-right.json. */
const sided = (path) => SIDES.map((side) => path.replace(/(\.\w+)$/, `-${side}$1`));
/** A programme that was written, read again: whether it keeps the joints' limits and is the motion that is shown. */
function readBack(path) {
    if (!desk.take || desk.take.kind !== 'pair') return readOne(path, 0);
    const both = sided(path).map(readOne);
    return { ok: both.every((r) => r.ok), both, text: both.map((r, k) => `${upper(desk.take.arms[k].name)}: ${r.text}`).join(' ') };
}
function readOne(path, k) {
    const p = readProgram(fs.readFileSync(path, 'utf8')), { take } = desk, limits = p.check(), same = take && take.kind !== 'cart' ? p.compare({ duration: take.duration, at: (t) => ({ q: take.jointsOf(k, t) }) }) : null;
    return { ok: limits.ok && (!same || same.ok), program: p, limits, same, text: [p.text, limits.text, same ? same.text : 'No motion is shown to hold it against.'].join(' ') };
}
/** Writes the motion that is shown (.csv, or as a programme: .script, .json, .yaml), the arm (.urdf) or what is seen (.png). Gives the path, or both of what is written for each of two arms. */
function store(path) {
    const ending = path.split('.').pop().toLowerCase(), s = desk.now;
    if (ending === 'robot') { const saved = written(s); fs.writeFileSync(path, saved); docs.set(s.doc, { file: path, saved }); recent.add(path); title(); remember(); app.status.ok(`Saved ${path}`); return path; }
    if (/^(?:script|json|ya?ml)$/.test(ending)) {
        const p = programme(), form = ending === 'json' ? 'json' : 'yaml';
        if (Array.isArray(p)) {
            const files = sided(path);
            // Each arm has a controller of its own, and both begin on one signal.
            p.forEach((one, k) => fs.writeFileSync(files[k], ending === 'script' ? one.urscript({ start: 0 }) : one.ros(form, { arm: `/${SIDES[k]}/joint_trajectory_controller/follow_joint_trajectory`, hand: `/${SIDES[k]}/gripper_controller/gripper_cmd` })));
            const r = readBack(path);
            tellNote(`Written to ${files.join(' and ')} and read back. ${r.text} The arms keep apart only if both begin together, up to ${number(LATE)} s off all the way: ${ending === 'script' ? 'each goes to its beginning and waits there for digital input 0, which both have to get at one moment' : 'send the first goal of both at one moment, and each next one as soon as the last is done'}.`, !r.ok);
            app.status.ok(`Saved ${files.join(' and ')}`);
            return files;
        }
        fs.writeFileSync(path, ending === 'script' ? p.urscript() : p.ros(form));
        const r = readBack(path);
        tellNote(r.ok ? 'Not tried on a real robot yet: set the hand and the names in it to yours first.' : `Written to ${path} and read back. ${r.text}`, !r.ok);
    } else if (ending === 'urdf' && s.arms) { const files = sided(path); s.arms.forEach((a, k) => fs.writeFileSync(files[k], toURDF(a))); app.status.ok(`Saved ${files.join(' and ')}`); return files; } else if (ending === 'csv') { if (!desk.take) throw new Error('There is no motion to save; tell it to do something'); fs.writeFileSync(path, desk.take.csv()); } else if (ending === 'urdf') { if (!s.arm) throw new Error('A cart has no URDF here; only arms are written'); fs.writeFileSync(path, toURDF(s.arm)); } else if (ending === 'png') picture(path); else throw new Error('What can be saved: the motion as .csv, as a URScript (.script) or for ROS 2 (.json, .yaml), the arm as .urdf, what is seen as .png');
    app.status.ok(`Saved ${path}`);
    return path;
}
function picture(path, options) {
    const { data, width, height } = space.picture(options), rgb = new Uint8Array(width * height * 3);
    for (let i = 0, o = 0; o < rgb.length; i += 4) { rgb[o++] = data[i]; rgb[o++] = data[i + 1]; rgb[o++] = data[i + 2]; }
    bro.image.encodePngFile(path, rgb, width, height, 3);
    return path;
}
const saveTo = (kind, ending, name) => attempt(async () => { const [path] = [].concat((await showSaveFileDialogAsync(`${kind}|${ending}`, name)) || []); if (path) store(path.toLowerCase().endsWith(`.${ending}`) ? path : `${path}.${ending}`); });
const saveAs = () => saveTo('Robot scene', 'robot', `${desk.now.robot.replace(/\W+/g, '-')}.robot`), save = () => { const { file } = filed(); return file ? attempt(() => store(file)) : saveAs(); };
const choosing = () => attempt(async () => { const [path] = [].concat((await showOpenFileDialogAsync('Scene, robot or house|robot;urdf;xml;json')) || []); if (path) load(path); });
el.file.onclick = () => {
    const before = recent.files.filter((f) => f !== filed().file).slice(0, 5);
    menu(el.file, [{ title: 'New scene', run: () => attempt(() => pick(ROBOTS[desk.now.robot] ? desk.now.robot : 'six-axis arm')) }, { title: 'Open…', key: 'Ctrl+O', run: choosing }, { title: 'Save', key: 'Ctrl+S', run: save }, { title: 'Save as…', run: saveAs }, { title: 'About this robot', run: () => tellNote(about(desk.now)) },
        ...(before.length ? [null] : []), ...before.map((f) => ({ title: f.split(/[\\/]/).pop(), run: () => attempt(() => load(f)) }))]);
};
el.export.onclick = () => {
    const { take } = desk, none = !take, no = none || take.kind === 'cart' || !(take.program || take.programs);
    menu(el.export, [
        { title: 'Program for a Universal Robot…', off: no, run: () => saveTo('URScript', 'script', 'motion.script') }, { title: 'Program for ROS 2…', off: no, run: () => saveTo('ROS 2 goals', 'yaml', 'motion.yaml') }, { title: 'Motion as a table (CSV)…', off: none, run: () => saveTo('Table', 'csv', 'motion.csv') }, null,
        ...(desk.now.things ? [{ title: 'Robot (URDF)…', run: () => saveTo('Robot', 'urdf', 'robot.urdf') }] : []), { title: 'Picture (PNG)…', run: () => saveTo('Picture', 'png', 'robot.png') },
    ]);
};

globalThis.robot = agentOf({ desk, space, tell, load, store, programme, readBack, picture, step, pick, change, EXAMPLES, ROBOTS, FLOORS });
/** For the tests, which drive the page as a person does. */
globalThis.__robot = { desk, space, strips, load, store, prefs, get reply() { return reply; } };

// What was there the last time, else an arm among boxes.
try {
    if (!prefs.data.open) throw null;
    const { open: was, file } = prefs.data;
    desk.openScene(was, 'the last scene');
    if (file && fs.existsSync(file)) { docs.set(desk.now.doc, { file, saved: fs.readFileSync(file, 'utf8') }); title(); }
} catch { desk.choose('six-axis arm'); }
desk.hire();
