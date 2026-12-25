// apps/robot: a robot from a list or a URDF, moved by hand or told a task in words, whose motion is played with what
// it asks of the robot under it. What is there and what was done is the Desk's (desk.js); this file shows it.

import { boot } from '/lib/kit/app.js';
import { clear, h, ids } from '/lib/kit/dom.js';
import { Program, readProgram, toURDF } from '/lib/robot/index.js';
import { placeOf, say as number, sayPlace } from '/lib/robot/common.js';
import { standing } from './cell.js';
import { Desk, FLOORS } from './desk.js';
import { LATE, SIDES } from './pair.js';
import { ROBOTS } from './robots.js';
import { Space } from './space.js';
import { colorOf, Strips } from './strips.js';
import { EXAMPLES } from './words.js';
import { mapFrom, sayJoint } from './work.js';
import { agentOf } from './agent.js';

const app = boot({ title: 'Robot' }), fs = require('fs');
const el = ids('robots', 'open', 'undo', 'redo', 'save', 'say', 'words', 'log', 'box', 'space', 'under', 'play', 'along', 'clock', 'rate', 'verdict', 'strips', 'armside', 'onearm', 'twoarms', 'both', 'joints', 'hand', 'near', 'things', 'cartside', 'cart', 'rooms', 'point');
const upper = (t) => t[0].toUpperCase() + t.slice(1), note = (text) => { el.point.textContent = text; };
/** Which map is drawn, as it was at which time of the motion, and when. */
let drawn = { map: undefined, t: -1, when: 0 };

const desk = new Desk((what) => {
    if (what === 'state') { side(); buttons(); pose(); } else if (what === 'live') { sliders(); pose(); } else if (what === 'take') { motion(); pose(); } else if (what === 'busy') { el.say.classList.toggle('busy', desk.busy); if (desk.busy) app.status.busy('Working it out...'); else app.status.ok('Ready'); } else if (what === 'frame') watching();
});
const space = new Space(el.space, el.box, {
    grasp: () => desk.grasp(), hand: (p) => desk.hand(p), shift: (i, xy) => desk.shift(i, xy), cart: (xy) => desk.setCart(xy), settle: (said) => desk.settle(said), note,
    frame: (dt) => { const { take } = desk; if (take && take.playing) { take.go(dt); pose(); } },
});
const strips = new Strips(el.strips, (t) => desk.play(false, t));

// ---- What is said, and what comes back ----

/** A place for a sentence and its reply, the newest at the top. */
function talk() { const box = h('div'); el.log.insertBefore(box, el.log.firstChild); el.log.scrollTop = 0; return box; }
function line(kind, text, box = talk()) { const p = h(`p.${kind}`, null, text); box.append(p); return p; }
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn, box) { try { return await fn(); } catch (e) { const text = upper(String(e.message || e).replace(/^\w+: (?=[a-z])/, '')); const p = line('bad', text, box); if (box) p.parentNode.classList.add('refused'); app.status.error(text); return undefined; } }
/** Does what a sentence says and gives the reply; throws what was not understood or cannot be begun. */
async function tell(sentence, box = talk()) {
    line('me', sentence, box);
    const last = desk.last, reply = await desk.say(sentence), fresh = desk.last !== last;
    // What was refused changed nothing, and may hold no longer.
    for (const old of Array.from(el.log.querySelectorAll('.refused'))) old.remove();
    line(fresh && !desk.last.ok ? 'bad' : 'reply', reply, box);
    app.status.ok(reply.split('. ')[0]);
    return reply;
}
const speak = (sentence) => { const box = talk(); return attempt(() => tell(sentence, box), box); };
el.say.onsubmit = (e) => { e.preventDefault(); const sentence = el.words.value.trim(); if (!sentence) return; el.words.value = ''; speak(sentence); };
el.words.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el.say.onsubmit(e); } });
/** Sentences to try, once, below all that was said: those for the robot that is there. */
function hints(kind) {
    if (hints.kind === kind) return;
    if (hints.box) hints.box.remove();
    hints.kind = kind; hints.box = h('div.examples'); line('hint', 'For example:', hints.box);
    for (const t of kind === 'cart' ? EXAMPLES.cart.slice(0, 3) : kind === 'pair' ? EXAMPLES.pair.slice(0, 3) : [EXAMPLES.arm[0], EXAMPLES.arm[3], EXAMPLES.arm[4], EXAMPLES.ask[1]]) hints.box.append(h('button.try', { type: 'button', onclick: () => speak(t) }, t));
    el.log.append(hints.box);
}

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
        if (s.arms) Array.from(el.both.querySelectorAll('p')).forEach((p, k) => { p.textContent = upper((take && !take.ended && take.mark(take.t, k)) || 'at home'); }); else { if (take) values(q); told(s, q); }
    } else {
        space.poseCart(take ? take.place() : s.at);
        const map = take ? take.whole : gridOf(s.map);
        // A map that grows is drawn again only twice a second of the clock.
        const now = performance.now();
        if (map !== drawn.map || (take && take.since && Math.abs(take.t - drawn.t) > 1e-9 && (now - drawn.when > 500 || !take.playing))) { space.drawMap(take ? take.mapAt() : map); drawn = { map, t: take ? take.t : -1, when: now }; }
        const at = take ? take.place() : s.at;
        el.cart.textContent = `${number(200 * s.cart.radius)} cm wide, at ${sayPlace(at.slice(0, 2))}. ${s.map ? 'It has a map.' : 'It knows nothing of the floor yet.'}`;
    }
    if (take) { el.along.value = String(take.t); el.play.textContent = take.playing ? 'Stop' : 'Play'; el.clock.textContent = `${take.t.toFixed(take.duration > 90 ? 0 : 1)} of ${take.duration.toFixed(take.duration > 90 ? 0 : 1)} s`; note(s.arms ? '' : take.mark()); strips.draw(); }
}
/** The cart while it maps, as the Worker tells of it. */
function watching() {
    const f = desk.frame;
    space.poseCart(f.at);
    if (!(performance.now() - (watching.when || 0) < 300)) { watching.when = performance.now(); space.drawMap(mapFrom(f.map)); drawn = { map: undefined, t: -1, when: 0 }; }
    app.status.busy(`It maps: ${number(f.known)} m² known after ${Math.round(f.time)} s of its time`);
}
/** The bar, the sentence and the strips of the motion that is shown. */
function motion() {
    const { take } = desk;
    el.under.hidden = !take;
    if (motion.take === take) return;
    motion.take = take; drawn.t = -1;
    if (!take) { note(''); return; }
    el.along.max = String(take.duration); el.rate.value = String(take.rate);
    const tight = take.margin ? ` ${Math.round(100 * take.margin.left)} % is left of ${take.margin.what}.` : '';
    el.verdict.textContent = take.ok ? `${take.asked ? 'It can.' : 'Done.'}${tight}` : `Stopped by ${take.stops}. ${short(take.text)}`;
    el.verdict.classList.toggle('bad', !take.ok);
    strips.show(take);
}
/** The first two sentences: the whole is in the log. */
const short = (text) => (text.match(/.+?[.!](?= |$)/g) || [text]).slice(0, 2).join('');
function told(s, q) {
    const T = s.arm.fk(q);
    el.hand.textContent = `At ${sayPlace(placeOf(T))} m, pointing along ${sayPlace([T[2], T[5], T[8]].map((v) => +v.toFixed(2)))}`;
    if (!desk.take || desk.take.ended) el.near.textContent = upper(`${desk.nearest({ ...s, q })}.`);
}
function buttons() { el.undo.disabled = !desk.canUndo; el.redo.disabled = !desk.canRedo; el.undo.title = desk.canUndo ? `Undo: ${desk.now.said}` : ''; motion(); }

/** The right side, built anew. */
function side() {
    const s = desk.now;
    if (!Array.from(el.robots.children).some((o) => o.value === s.robot)) el.robots.append(h('option', { value: s.robot }, s.robot));
    el.robots.value = s.robot; el.armside.hidden = !s.things; el.cartside.hidden = !!s.things; el.onearm.hidden = !s.arm; el.twoarms.hidden = !s.arms;
    el.words.placeholder = `Tell the ${s.arms ? 'arms' : s.arm ? 'arm' : 'cart'} what to do`; hints(s.arms ? 'pair' : s.arm ? 'arm' : 'cart');
    if (s.arms) { clear(el.both); s.arms.forEach((a, k) => el.both.append(h('div.each', null, h('i', { style: { background: colorOf(k) } }), h('span', null, upper(a.name)), h('p')))); }
    if (!s.things) { clear(el.rooms); for (const r of s.floor.rooms) el.rooms.append(h('button.room', { type: 'button', title: s.map ? '' : 'It has to map the floor first', disabled: !s.map, onclick: () => speak(`go to the ${r.name.toLowerCase()}`) }, `Go to the ${r.name.toLowerCase()}`)); return; }
    if (s.arm && side.arm !== s.arm) {
        side.arm = s.arm; clear(el.joints);
        s.arm.joints.forEach((j, i) => {
            const turns = j.type === 'revolute', k = turns ? Math.PI / 180 : 0.01, lo = j.low === -Infinity ? -360 : j.low / k, hi = j.high === Infinity ? 360 : j.high / k;
            el.joints.append(h('label.joint', { title: `${sayJoint(j, j.low)} to ${sayJoint(j, j.high)}` }, h('i', { style: { background: colorOf(i) } }), h('span', null, upper(j.name)), h('b'), h('input', {
                type: 'range', min: String(lo), max: String(hi), step: turns ? '0.1' : '0.01',
                oninput: (e) => { desk.grasp(); const stops = desk.joint(i, Number(e.target.value) * k); note(stops || ''); },
                onchange: () => { desk.settle(`${j.name} was moved by hand`); sliders(); },
            })));
        });
    }
    sliders();
    clear(el.things);
    s.things.forEach((t, i) => {
        if (t.name === 'table') return;
        el.things.append(h('div.thing', null, h('i', { style: { background: t.color } }), h('span', null, upper(t.name)),
            t.loose ? h('input', { type: 'text', value: String(+t.mass.toPrecision(3)), 'aria-label': `Kilograms of ${t.name}`, onchange: (e) => { const kg = Number(e.target.value); if (kg >= 0 && e.target.value.trim()) change(desk.now.things.map((o, k) => (k === i ? { ...o, mass: kg } : o)), `${t.name} weighs ${kg} kg`); else side(); } }) : null, t.loose ? 'kg' : null,
            h('button', { type: 'button', 'aria-label': `Take ${t.name} away`, onclick: () => speak(`remove ${t.name}`) }, '✕')));
    });
}
function change(things, said) { desk.grasp(); desk.push({ ...desk.now, things }, said); }
function sliders() { const s = desk.now; if (s && s.arm) values(s.q); }
function values(q) { const s = desk.now; Array.from(el.joints.children).forEach((row, i) => { const j = s.arm.joints[i]; if (!j) return; row.querySelector('b').textContent = sayJoint(j, q[i]); row.querySelector('input').value = String(j.type === 'revolute' ? (q[i] * 180) / Math.PI : 100 * q[i]); }); }

// ---- Controls and files ----

function step(by) { const said = desk.now.said, done = desk.step(by); if (done) app.status.ok(by < 0 ? `Undone: ${said}` : `Done again: ${desk.now.said}`); return done; }
el.undo.onclick = () => step(-1);
el.redo.onclick = () => step(1);
document.addEventListener('keydown', (e) => {
    // Fields have an undo of their own.
    if (!(e.ctrlKey || e.metaKey) || (/^(?:INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '') && document.activeElement.type !== 'range')) return;
    const key = e.key.toLowerCase(), by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); step(by); }
});
for (const name of Object.keys(ROBOTS)) el.robots.append(h('option', { value: name }, upper(name)));
function pick(name) { if (!ROBOTS[name]) { side(); throw new Error('That one came from a file; open it again'); } desk.choose(name); app.status.ok(upper(desk.now.said)); }
el.robots.onchange = () => attempt(() => pick(el.robots.value));
el.play.onclick = () => desk.play(!desk.take.playing);
el.along.oninput = () => desk.play(false, Number(el.along.value));
el.rate.onchange = () => { if (desk.take) desk.take.rate = Number(el.rate.value); };

/** Opens a URDF as an arm, or a house of apps/house as a floor for the cart. */
function load(path) {
    const text = fs.readFileSync(path, 'utf8'), name = path.split(/[\\/]/).pop();
    if (/\.json$/i.test(path)) desk.openHouse(JSON.parse(text), name.replace(/\.json$/i, '')); else { const arm = desk.openArm(text, name); line('reply', arm.describe()); }
    app.status.ok(`Opened ${name}`);
    return desk.describe();
}
/** The motion that is shown as a programme for a robot's controller. */
function programme() {
    const { take } = desk;
    if (!take) throw new Error('There is no motion to save; tell it to do something');
    if (take.kind === 'cart') throw new Error('Only an arm\'s motion is written as a programme');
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
    if (/^(?:script|json|ya?ml)$/.test(ending)) {
        const p = programme(), form = ending === 'json' ? 'json' : 'yaml';
        if (Array.isArray(p)) {
            const files = sided(path);
            // Each arm has a controller of its own, and both begin on one signal.
            p.forEach((one, k) => fs.writeFileSync(files[k], ending === 'script' ? one.urscript({ start: 0 }) : one.ros(form, { arm: `/${SIDES[k]}/joint_trajectory_controller/follow_joint_trajectory`, hand: `/${SIDES[k]}/gripper_controller/gripper_cmd` })));
            const r = readBack(path);
            line(r.ok ? 'reply' : 'bad', `Written to ${files.join(' and ')} and read back. ${r.text} The arms keep apart only if both begin together, up to ${number(LATE)} s off all the way: ${ending === 'script' ? 'each goes to its beginning and waits there for digital input 0, which both have to get at one moment' : 'send the first goal of both at one moment, and each next one as soon as the last is done'}.`);
            app.status.ok(`Saved ${files.join(' and ')}`);
            return files;
        }
        fs.writeFileSync(path, ending === 'script' ? p.urscript() : p.ros(form));
        const r = readBack(path);
        line(r.ok ? 'reply' : 'bad', `Written to ${path} and read back. ${r.text}`);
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
el.open.onclick = () => attempt(async () => { const [path] = [].concat((await showOpenFileDialogAsync('Robot or house|urdf;xml;json')) || []); if (path) load(path); });
el.save.onclick = () => attempt(async () => { const [path] = [].concat((await showSaveFileDialogAsync('Motion, programme, arm or picture|csv;script;json;yaml;urdf;png', desk.take ? 'motion.csv' : 'robot.png')) || []); if (path) store(path); });

globalThis.robot = agentOf({ desk, space, tell, load, store, programme, readBack, picture, step, pick, change, EXAMPLES, ROBOTS, FLOORS });
/** For the tests, which drive the page as a person does. */
globalThis.__robot = { desk, space, strips, load, store };

desk.choose('six-axis arm');
app.status.ok('Ready');
line('reply', 'Tell the arm what to do, or drag its hand, its joints or the boxes. Under the motion is shown what it asks of the arm.');