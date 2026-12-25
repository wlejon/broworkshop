// apps/sky: the sky over a place and a time. What is seen, when and from where is the Desk's (desk.js), the picture the Dome's
// (dome.js); this file is the page about them.

import { boot } from '/lib/kit/app.js';
import { clear, h, ids, trackDrag } from '/lib/kit/dom.js';
import { fitCanvas } from '/lib/kit/gauges.js';
import { COMETS, DAY, MONTHS, TOWNS, calendarText, clock, compass, dateText, eclipseMap, readComet, skyChart, sundialOutlines, sundialPlan, sundialSolid, toCanvas, toSVG, townNamed, wallClock } from '/lib/sky/index.js';
import { agentOf } from './agent.js';
import { Desk, RATES, RATE_NAMES } from './desk.js';
import { Dome, anglesOf, redden } from './dome.js';
import { EXAMPLES, iso, wallTo } from './words.js';

const app = boot({ title: 'Sky' }), fs = require('fs');
const el = ids('place', 'back', 'lines', 'names', 'milkyway', 'ecliptic', 'red', 'save', 'say', 'words', 'log', 'box', 'dome', 'card', 'play', 'rate', 'ways', 'date', 'hour', 'clock', 'dusk', 'now', 'tabs', 'night', 'way', 'dial', 'calendar', 'wayof', 'wayfrom', 'waylong', 'wayshow', 'wayhide', 'waytext', 'comet', 'kind', 'facingrow', 'facing', 'facingtext', 'tiltrow', 'tilt', 'width', 'height', 'time', 'plan', 'dialsave', 'dialtext', 'year', 'yearmake', 'yearsave', 'events', 'point');
const upper = (t) => t[0].toUpperCase() + t.slice(1), KEY = 'sky';
let dirty = true, tab = 'night';

// ---- What is kept: the place and a birthday ----

const kept = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const home = kept.place && Math.abs(kept.place.lat) <= 90 && Math.abs(kept.place.lon) <= 180 ? kept.place : TOWNS.find((t) => t.zone === zone) || townNamed('London');
const keep = () => localStorage.setItem(KEY, JSON.stringify({ place: desk.place, birthday: desk.birthday }));

const desk = new Desk(home, (what) => { dirty = true; if (what === 'state') state(); else if (what === 'way') wayPane(); else if (what === 'dial') dialPane(); else if (what === 'calendar') yearPane(); });
const dome = new Dome();
if (kept.birthday) desk.birthday = kept.birthday;

// ---- What is said, and what comes back ----

function talk() { const box = h('div'); el.log.insertBefore(box, el.log.firstChild); el.log.scrollTop = 0; return box; }
function line(kind, text, box = talk()) { const p = h(`p.${kind}`, null, text); box.append(p); return p; }
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn, box) { try { return await fn(); } catch (e) { const text = upper(String(e.message || e).replace(/^\w+: (?=\S)/, '')); line('bad', text, box); app.status.error(text.split('. ')[0]); return undefined; } }
const act = (text, fn) => h('button.try', { type: 'button', onclick: () => attempt(fn) }, text);
/** Does what a sentence says and gives the reply; throws what was not understood. */
async function tell(sentence, box = talk()) {
    line('me', sentence, box);
    app.status.busy('Looking it up...');
    const out = await desk.say(sentence);
    line('reply', out.text, box);
    if (out.items && !out.tab) for (const i of out.items) box.append(act(i.sentence, () => desk.showEvent(i, out.place)));
    if (out.there) box.append(act('See it from there', () => desk.visit(out.there)));
    if (out.map) setTimeout(() => attempt(() => { const map = toCanvas(eclipseMap(out.map, { size: 150, theme: 'night' }), 4); map.setAttribute('aria-label', 'Where the eclipse is seen'); if (desk.red) redden(map.getContext('2d'), map.width, map.height); box.append(map); map.style.height = `${Math.round(map.clientWidth * map.height / map.width)}px`; }, box), 0);
    if (out.tab) open(out.tab);
    app.status.ok(out.text.split('. ')[0]);
    return out;
}
const speak = (sentence) => { const box = talk(); return attempt(() => tell(sentence, box), box); };
el.say.onsubmit = (e) => { e.preventDefault(); const sentence = el.words.value.trim(); if (!sentence) return; el.words.value = ''; speak(sentence); };
el.words.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el.say.onsubmit(e); } });

// ---- The sky ----

let last = 0, ticked = 0, size = { w: 0, h: 0 };
function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)), { clientWidth: w, clientHeight: h } = el.dome;
    last = now;
    if (desk.go(dt) || dirty || w !== size.w || h !== size.h) {
        dirty = false;
        if (w > 0 && h > 0) { const c = fitCanvas(el.dome); size = { w: c.w, h: c.h }; dome.draw(c.ctx, c.w, c.h, desk.picture); }
        // Beside a running sky the figures change some times a second only.
        if ((!desk.playing && !desk.aim) || now - ticked > 200) { ticked = now; hands(); card(); }
    }
    requestAnimationFrame(frame);
}
const at = (e) => { const r = el.dome.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
el.dome.addEventListener('mousedown', (e) => {
    if (e.button) return;
    let [x, y] = at(e), moved = 0;
    const from = [x, y];
    el.box.classList.add('held');
    trackDrag((m) => {
        const [a, b] = at(m), k = desk.fov / Math.max(1, size.w);
        moved = Math.max(moved, Math.hypot(a - from[0], b - from[1]));
        if (moved < 4) return;
        desk.turn(-(a - x) * k / Math.max(0.15, Math.cos(desk.alt * Math.PI / 180)), (b - y) * k);
        x = a; y = b;
    }, () => { el.box.classList.remove('held'); if (moved < 4) { const hit = dome.pick(...from); desk.picked = hit ? hit.name : null; dirty = true; } });
});
el.dome.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!dome.view) return;
    const [x, y] = at(e), { w, h } = size, before = anglesOf(dome.unproject(x, y));
    desk.zoom(Math.exp(Math.max(-240, Math.min(240, e.deltaY)) * 0.0016));
    if (desk.follow || desk.alt > 75) return;
    // What is under the pointer stays there.
    dome.aim(desk, w, h);
    const after = anglesOf(dome.unproject(x, y));
    desk.turn(((before.az - after.az + 540) % 360) - 180, before.alt - after.alt);
}, { passive: false });
el.dome.addEventListener('mousemove', (e) => { if (!dome.view) return; const [x, y] = at(e), hit = dome.pick(x, y), { az, alt } = anglesOf(dome.unproject(x, y)); el.point.textContent = hit ? `${upper(hit.name)}, magnitude ${hit.magnitude.toFixed(1).replace('-', '\u2212')}` : alt > 0 ? `${compass(az)} (${Math.round(az)}°), ${Math.round(alt)}° up` : ''; });
document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName || '';
    if (/^(?:INPUT|TEXTAREA|SELECT)$/.test(tag) || (tag === 'BUTTON' && e.key === ' ') || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = desk.fov / 12, done = { ArrowLeft: () => desk.turn(-step, 0), ArrowRight: () => desk.turn(step, 0), ArrowUp: () => desk.turn(0, step), ArrowDown: () => desk.turn(0, -step), '+': () => desk.zoom(0.8), '=': () => desk.zoom(0.8), '-': () => desk.zoom(1.25), ' ': () => desk.play(!desk.playing), n: () => desk.setTime(Date.now()), r: () => light(!desk.red), Escape: () => { desk.picked = null; dirty = true; } }[e.key];
    if (done) { e.preventDefault(); done(); }
});
/** What was pointed at. */
function card() {
    const hit = desk.picked && dome.hits.find((x) => x.name === desk.picked);
    el.card.hidden = !hit;
    if (!hit) { card.of = null; return; }
    const of = `${desk.picked} ${desk.t} ${desk.place.lat} ${desk.place.lon} ${!!desk.follow}`;
    if (card.of === of) return;
    card.of = of;
    const { title, rows, thing } = desk.card(hit), way = thing.comet || (thing.body && thing.body !== 'sun' && thing.body !== 'moon' ? thing.body : null), key = `${title} ${!!desk.follow}`;
    // The buttons stay while the figures change, so that a click finds them.
    if (card.key !== key) {
        card.key = key;
        clear(el.card).append(h('h2', null, title), h('div.rows'), h('div.do', null, h('button', { type: 'button', onclick: () => desk.lookAt(thing, { near: true }) }, 'Go near'), h('button', { type: 'button', onclick: () => { if (desk.follow) { desk.follow = null; desk.tell('state'); } else desk.lookAt(thing, { follow: true }); } }, desk.follow ? 'Let go' : 'Follow'), way ? h('button', { type: 'button', onclick: () => attempt(() => { desk.setWay(way, desk.t, desk.t + 240 * DAY); open('way'); }) }, 'Its way') : null));
    }
    clear(el.card.querySelector('.rows')).append(...rows.map(([a, b]) => h('div.row', null, h('span', null, a), h('b', null, b))));
}

// ---- The clock, the choices ----

for (const r of RATES) el.rate.append(h('option', { value: String(r) }, RATE_NAMES[r]));
/** The clock and the day under the sky. */
function hands() { const c = wallClock(desk.place, desk.t), day = iso(c.year, c.month, c.day); if (document.activeElement !== el.date && el.date.value !== day) el.date.value = day; el.hour.value = String(c.hour * 60 + c.minute); el.clock.textContent = clock(desk.place, desk.t); where(); }
/** The status line tells the day and the place, once the sky is another than the one that was last spoken of there. */
function where() { const key = `${desk.t} ${desk.place.lat} ${desk.place.lon}`; if (where.key === key) return; where.key = key; app.status.ok(`${dateText(desk.place, desk.t)}, ${desk.place.name || 'here'}`); }
function state() {
    dirty = true;
    const { place } = desk, name = place.name || `${place.lat}, ${place.lon}`;
    if (!townNamed(name)) others[name] = place;
    if (!Array.from(el.place.children).some((o) => o.value === name)) el.place.append(h('option', { value: name }, name));
    el.place.value = name; el.back.disabled = !desk.trail.length;
    el.play.textContent = desk.playing ? 'Stop' : 'Play'; el.ways.setAttribute('aria-pressed', String(desk.back < 0));
    if (!RATES.includes(desk.rate) && !Array.from(el.rate.children).some((o) => o.value === String(desk.rate))) el.rate.append(h('option', { value: String(desk.rate) }, `${desk.rate} times`));
    el.rate.value = String(desk.rate);
    for (const k of ['lines', 'names', 'milkyway', 'ecliptic']) el[k].checked = desk.show[k];
    if (document.body.classList.contains('red') !== desk.red) { document.body.classList.toggle('red', desk.red); el.red.setAttribute('aria-pressed', String(desk.red)); if (tab === 'dial') dialPane(); }
    hands(); keep();
    if (!desk.playing && tab === 'night') nightPane();
}
function light(on) { desk.red = on; desk.tell('state'); }
const others = {};
for (const t of [...TOWNS].sort((a, b) => a.name.localeCompare(b.name))) el.place.append(h('option', { value: t.name }, t.name));
el.place.onchange = () => { const p = townNamed(el.place.value) || others[el.place.value]; if (p) { desk.keep(); desk.setPlace(p); } };
el.back.onclick = () => attempt(() => desk.goBack());
for (const k of ['lines', 'names', 'milkyway', 'ecliptic']) el[k].onchange = () => { desk.show[k] = el[k].checked; dirty = true; };
el.red.onclick = () => light(!desk.red);
el.play.onclick = () => desk.play(!desk.playing);
el.rate.onchange = () => desk.setRate(Number(el.rate.value));
el.ways.onclick = () => { desk.back = -desk.back; desk.tell('state'); };
el.now.onclick = () => { desk.playing = false; desk.setTime(Date.now()); };
el.dusk.onclick = () => attempt(() => desk.dusk());
const setClock = (day, minutes) => { const [y, m, d] = day.split('-').map(Number); desk.setTime(wallTo(desk.place, y, m, d, minutes / 60)); };
const today = () => { const c = wallClock(desk.place, desk.t); return iso(c.year, c.month, c.day); };
el.date.onchange = () => { if (/^\d{4}-\d\d-\d\d$/.test(el.date.value)) setClock(el.date.value, Number(el.hour.value)); };
el.hour.oninput = () => { desk.playing = false; setClock(today(), Number(el.hour.value)); };

// ---- The right side ----

function open(name) {
    tab = name;
    for (const b of Array.from(el.tabs.children)) b.classList.toggle('active', b.dataset.tab === name);
    for (const k of ['night', 'way', 'dial', 'calendar']) el[k].hidden = k !== name;
    if (name === 'night') nightPane(); else if (name === 'dial') dialPane(); else if (name === 'way') wayPane(); else yearPane();
}
el.tabs.onclick = (e) => { const b = e.target.closest('button'); if (b) open(b.dataset.tab); };
/** The night of the day that is shown, reckoned once for each. */
function nightPane() {
    const c = wallClock(desk.place, desk.nightDay()), key = `${desk.place.lat} ${desk.place.lon} ${iso(c.year, c.month, c.day)}`;
    if (nightPane.key === key) return;
    nightPane.key = key;
    const { text, items } = desk.makeNight();
    clear(el.night).append(h('p', null, text.split('\n')[0]), ...items.map((i) => h('button.item', { type: 'button', onclick: () => attempt(() => app.status.ok(desk.showEvent(i))) }, i.sentence)));
    if (!items.length) el.night.append(h('p', null, 'There is nothing much to be seen with the naked eye.'));
}
const PLANETS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'], comets = () => [...desk.comets, ...COMETS], cometName = (c) => `${c.name}, ${MONTHS[c.at[1] - 1]} ${c.at[0]}`;
function wayPane() {
    const all = [...PLANETS, ...comets().map(cometName)];
    if (el.wayof.children.length !== all.length) { const was = el.wayof.value; clear(el.wayof).append(...all.map((n) => h('option', { value: n }, PLANETS.includes(n) ? upper(n) : `Comet ${n}`))); el.wayof.value = was || 'mars'; }
    const { way } = desk;
    el.waytext.textContent = way ? way.text : '';
    if (way) { const c = wallClock(desk.place, way.from); el.wayof.value = typeof way.what === 'string' ? way.what : cometName(way.what); el.wayfrom.value = iso(c.year, c.month, c.day); el.waylong.value = String(Math.round((way.to - way.from) / DAY / 30.44)); } else if (!el.wayfrom.value) el.wayfrom.value = today();
}
// A comet begins with the time in which it was near the Sun.
el.wayof.onchange = () => { const c = comets().find((x) => cometName(x) === el.wayof.value); if (c) { const w = wallClock({ zone: 0 }, Date.UTC(c.at[0], c.at[1] - 1, c.at[2]) - 75 * DAY); el.wayfrom.value = iso(w.year, w.month, w.day); el.waylong.value = '5'; } };
el.wayshow.onclick = () => attempt(() => { const n = Number(el.waylong.value); if (!(n > 0) || !/^\d{4}-/.test(el.wayfrom.value)) throw new Error('A way needs a day to begin and a number of months'); const [y, m, d] = el.wayfrom.value.split('-').map(Number), from = wallTo(desk.place, y, m, d); desk.setWay(comets().find((c) => cometName(c) === el.wayof.value) || el.wayof.value, from, from + n * 30.44 * DAY); });
el.wayhide.onclick = () => desk.setWay(null);
/** A comet that is not among those of lib/sky, from its line of elements. */
function addComet(text) { const c = readComet(text); desk.comets = [c, ...desk.comets.filter((x) => cometName(x) !== cometName(c))]; desk.comet = c; wayPane(); el.wayof.value = cometName(c); el.wayof.onchange(); dirty = true; return c; }
el.comet.onchange = () => { if (el.comet.value.trim()) attempt(() => { const c = addComet(el.comet.value); el.comet.value = ''; app.status.ok(`Comet ${c.name} is in the list`); }); };

const plan = () => sundialPlan(desk.dial());
function dialPane() {
    if (tab !== 'dial') return;
    const d = desk.dialOf;
    for (const k of ['kind', 'facing', 'tilt', 'width', 'height', 'time']) el[k].value = String(d[k]);
    el.facingrow.hidden = d.kind === 'table'; el.tiltrow.hidden = d.kind !== 'leaning'; el.facingtext.textContent = `° ${compass(d.facing)}`;
    attempt(() => { const p = plan(); toCanvas(p, 584 / p.width, el.plan); el.plan.style.height = `${Math.round(el.plan.clientWidth * p.height / p.width)}px`; if (desk.red) redden(el.plan.getContext('2d'), p.width, p.height); el.dialtext.textContent = desk.dial().describe(); });
}
for (const k of ['kind', 'facing', 'tilt', 'width', 'height', 'time']) el[k].onchange = () => attempt(() => { try { desk.setDial({ [k]: k === 'kind' || k === 'time' ? el[k].value : Number(el[k].value) }); } catch (e) { el[k].value = String(desk.dialOf[k]); throw e; } });

function yearPane() {
    const { calendar: c } = desk;
    if (!el.year.value || (c && document.activeElement !== el.year)) el.year.value = String(c ? c.year : wallClock(desk.place, desk.t).year);
    el.yearsave.disabled = !(c && c.done);
    if (c && !c.done) { clear(el.events).append(h('p', null, `Going through ${c.year}...`)); return; }
    if (yearPane.shown === c) return;
    yearPane.shown = c; clear(el.events);
    if (!c) { el.events.append(h('p', null, `Phases, eclipses, planets, meetings and meteors of a year, as seen from ${desk.place.name}.`)); return; }
    let month = '';
    for (const e of c.events) {
        const w = wallClock(desk.place, e.t);
        if (MONTHS[w.month - 1] !== month) { month = MONTHS[w.month - 1]; el.events.append(h('h2', null, month)); }
        el.events.append(h('button.item', { type: 'button', onclick: () => attempt(() => app.status.ok(desk.showEvent(e))) }, `${w.day} ${month.slice(0, 3)}: ${e.title}`, h('small', null, e.text)));
    }
}
const makeYear = (year) => { app.status.busy(`Going through ${year}...`); return desk.setYear(year).then((c) => { app.status.ok(`${c.events.length} events of ${year}`); return c; }); };
el.yearmake.onclick = () => attempt(() => makeYear(Number(el.year.value)));

// ---- Files ----

function png(canvas, path) {
    const { width: w, height: hh } = canvas, { data } = canvas.getContext('2d').getImageData(0, 0, w, hh), rgb = new Uint8Array(w * hh * 3);
    for (let i = 0, o = 0; o < rgb.length; i += 4) { rgb[o++] = data[i]; rgb[o++] = data[i + 1]; rgb[o++] = data[i + 2]; }
    bro.image.encodePngFile(path, rgb, w, hh, 3);
    return path;
}
/** What is seen as a .png, or the whole sky as a chart to print, .svg. */
function picture(path, { width = size.w || 1000, height = size.h || 700 } = {}) {
    if (/\.svg$/i.test(path)) { fs.writeFileSync(path, toSVG(skyChart(desk.place, desk.t))); return path; }
    if (!/\.png$/i.test(path)) throw new Error('What is seen is saved as .png, the whole sky as a chart to print as .svg');
    const canvas = h('canvas', { width, height }), other = new Dome();
    other.draw(canvas.getContext('2d'), width, height, desk.picture);
    return png(canvas, path);
}
/** The sundial: to print in true size (.svg, .png), to cut and engrave (.dxf), or as a solid (.3mf, .stl, .step). */
function saveDial(path) {
    const ending = path.split('.').pop().toLowerCase(), dial = desk.dial();
    if (ending === 'svg') fs.writeFileSync(path, toSVG(plan())); else if (ending === 'png') { const p = plan(); png(toCanvas(p, Math.min(300 / 25.4, 6000 / Math.max(p.width, p.height))), path); } else if (ending === 'dxf') bro.cad.write(path, sundialOutlines(dial).layers); else if (/^(?:3mf|stl|step)$/.test(ending)) bro.cad.write(path, sundialSolid(dial)); else throw new Error('A sundial is saved as .svg or .png to print, .dxf to cut, .3mf, .stl or .step as a solid');
    return path;
}
function saveYear(path) { const { calendar: c } = desk; if (!c || !c.done) throw new Error('First list a year, then it can be saved'); if (!/\.ics$/i.test(path)) throw new Error('The events are saved as .ics'); fs.writeFileSync(path, calendarText(c.events, desk.place, { name: `The sky of ${c.year}` })); return path; }
const ask = (kinds, name, save) => attempt(async () => { const [path] = [].concat((await showSaveFileDialogAsync(kinds, name)) || []); if (path) { save(path); app.status.ok(`Saved ${path}`); } });
el.save.onclick = () => ask('Picture, or chart to print|png;svg', 'sky.png', picture);
el.dialsave.onclick = () => ask('To print, to cut, or a solid|svg;png;dxf;3mf;stl;step', 'sundial.svg', saveDial);
el.yearsave.onclick = () => ask('Calendar|ics', `sky-${desk.calendar.year}.ics`, saveYear);

globalThis.sky = agentOf({ desk, dome, tell, makeYear, picture, saveDial, saveYear, addComet, EXAMPLES, size: () => size });
/** For the tests, which drive the page as a person does. */
globalThis.__sky = { desk, dome, open };

state(); dialPane();
const first = h('div.examples'); line('hint', 'Drag the sky, go nearer with the wheel, click what you want to know. Or ask:', first);
for (const t of EXAMPLES) first.append(h('button.try', { type: 'button', onclick: () => speak(t) }, t));
el.log.append(first);
requestAnimationFrame((t) => { last = t; frame(t); });
