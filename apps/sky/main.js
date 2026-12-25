// apps/sky: the sky over a place and a time. What is seen, when and from where is the Desk's (desk.js), the picture the Dome's
// (dome.js); this file is the page about them.

import { boot } from '/lib/kit/app.js';
import { clear, h, ids, trackDrag } from '/lib/kit/dom.js';
import { ask, form, menu } from '/lib/kit/float.js';
import { fitCanvas } from '/lib/kit/gauges.js';
import { wordsBox } from '/lib/kit/words.js';
import { COMETS, DAY, MONTHS, TOWNS, calendarText, clock, compass, dateText, readComet, skyChart, sundialOutlines, sundialPlan, sundialSolid, toCanvas, toSVG, townNamed, wallClock } from '/lib/sky/index.js';
import { agentOf } from './agent.js';
import { Desk, RATES, RATE_NAMES, magnitudeText } from './desk.js';
import { Dome, anglesOf, redden } from './dome.js';
import { KIND_NAMES, nightRows, spanOf, yearRows } from './night.js';
import { EXAMPLES, iso, placeIn, wallTo, withClocks } from './words.js';

const app = boot({ title: 'Sky' }), fs = require('fs');
const el = ids('place', 'back', 'view','red', 'save', 'words', 'answer', 'box', 'dome', 'card', 'play', 'rate', 'ways', 'date', 'hour', 'clock', 'dusk', 'now', 'tabs', 'night', 'way', 'dial', 'calendar', 'wayof', 'wayfrom', 'waylong', 'wayshow', 'wayhide', 'waytext', 'comet', 'kind', 'facingrow', 'facing', 'facingtext', 'tiltrow', 'tilt', 'width', 'height', 'time', 'plan', 'dialsave', 'year', 'kinds', 'yearsave', 'events', 'point');
const upper = (t) => t[0].toUpperCase() + t.slice(1), KEY = 'sky';
let dirty = true, tab = 'night';

// ---- What is kept: the place and a birthday ----

const kept = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const home = kept.place && Math.abs(kept.place.lat) <= 90 && Math.abs(kept.place.lon) <= 180 ? withClocks(kept.place) : TOWNS.find((t) => t.zone === zone) || townNamed('London');
const keep = () => localStorage.setItem(KEY, JSON.stringify({ place: desk.place, birthday: desk.birthday, own }));

const desk = new Desk(home, (what) => { dirty = true; if (what === 'state') state(); else if (what === 'way') wayPane(); else if (what === 'dial') dialPane(); else if (what === 'calendar') yearPane(); });
const dome = new Dome();
if (kept.birthday) desk.birthday = kept.birthday;

// ---- What is asked, and what comes back ----

const wrong = (e) => app.status.error(upper(String(e.message || e).replace(/^\w+: (?=\S)/, '').split('. It can be asked')[0]));
/** Runs something; what goes wrong is said, not thrown. */
async function attempt(fn) { try { return await fn(); } catch (e) { if (!e.givenUp) wrong(e); return undefined; } }
/** Says something of the sky as it now is; it stays until the sky is another. */
function told(text) { hands(); app.status.ok(text); }
const go = (e, place) => attempt(() => told(desk.showEvent(e, place)));
/** An answer over the sky: what was asked, the text, and what can be done with it. */
function answer(asked, text, ...more) { clear(el.answer).append(h('button.close', { type: 'button', 'aria-label': 'Close', onclick: () => { el.answer.hidden = true; } }, '×'), h('p.asked', null, asked), h('p', null, text), ...more.filter(Boolean)); el.answer.hidden = false; el.answer.scrollTop = 0; }
/** Puts the map of an eclipse under the answer that is shown, unless that is another by then. */
async function mapOf(eclipse) {
    const { firstElementChild: shown } = el.answer, id = mapOf.count = (mapOf.count || 0) + 1, worker = mapOf.worker ||= new Worker(new URL('./map_worker.js', import.meta.url), { type: 'module' });
    const drawing = await new Promise((resolve, reject) => {
        worker.addEventListener('message', function heard({ data }) { if (data.id !== id) return; worker.removeEventListener('message', heard); if (data.error) reject(new Error(data.error)); else resolve(data.drawing); });
        worker.onerror = (e) => reject(new Error(e.message || 'The map could not be drawn'));
        worker.postMessage({ id, eclipse, options: { size: 150, theme: 'night' } });
    });
    if (el.answer.hidden || el.answer.firstElementChild !== shown) return;
    const map = toCanvas(drawing, 4);
    map.setAttribute('aria-label', 'Where the eclipse is seen');
    if (desk.red) redden(map.getContext('2d'), map.width, map.height);
    el.answer.append(map);
    map.style.height = `${Math.round(map.clientWidth * map.height / map.width)}px`;
}
/** When what the page says now can be seen; soon in any case, for a window that is hidden draws nothing. */
const seen = () => new Promise((then) => { requestAnimationFrame(() => setTimeout(then, 0)); setTimeout(then, 100); });
/** Does what a sentence says and gives the reply; throws what was not understood. */
async function tell(sentence) {
    app.status.busy('Looking it up…');
    el.answer.hidden = true;
    // The first question of a kind takes a tenth of a second.
    await seen();
    const out = await desk.say(sentence);
    if (out.tab) open(out.tab);
    told(out.text);
    const night = out.items && !out.tab;
    if (out.later) {
        answer(sentence, out.text, h('button.try', { type: 'button', onclick: () => attempt(() => { el.answer.hidden = true; told(desk.visit(out.later)); }) }, `Go to ${clock(desk.place, out.later.t)}`));
        app.status.ok('');
    } else if (out.answer || out.map || night || (!out.tab && out.text.length > 110)) {
        answer(sentence, out.text, out.there && h('button.try', { type: 'button', onclick: () => attempt(() => told(desk.visit(out.there))) }, 'See it from there'), ...(night ? nightRows(out.night, (i) => go(i, out.place)).slice(1) : []));
        app.status.ok('');
    }
    if (out.map) attempt(() => mapOf(out.map));
    return out;
}
wordsBox(el.words, { suggest: EXAMPLES, run: async (sentence) => { try { await tell(sentence); } catch (e) { wrong(e); throw e; } } });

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
el.dome.addEventListener('mousemove', (e) => { if (!dome.view) return; const [x, y] = at(e), hit = dome.pick(x, y), { az, alt } = anglesOf(dome.unproject(x, y)); el.point.textContent = hit ? `${upper(hit.name)}, magnitude ${magnitudeText(hit.magnitude)}` : alt > 0 ? `${compass(az)} (${Math.round(az)}°), ${Math.round(alt)}° up` : ''; });
el.dome.addEventListener('mouseleave', () => { el.point.textContent = ''; });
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
        clear(el.card).append(h('h2', null, title), h('div.rows'), h('div.do', null, h('button', { type: 'button', onclick: () => desk.lookAt(thing, { near: true }) }, 'Go near'), h('button', { type: 'button', onclick: () => { if (desk.follow) { desk.follow = null; desk.tell('state'); } else desk.lookAt(thing, { follow: true }); } }, desk.follow ? 'Let go' : 'Follow'), way ? h('button', { type: 'button', onclick: () => attempt(() => { desk.setWay(way, desk.t, desk.t + 240 * DAY); open('way'); }) }, 'Its path') : null));
    }
    clear(el.card.querySelector('.rows')).append(...rows.map(([a, b]) => h('div.row', null, h('span', null, a), h('b', null, b))));
}

// ---- The clock, the choices ----

for (const r of RATES) el.rate.append(h('option', { value: String(r) }, RATE_NAMES[r]));
/** The clock and the day under the sky. */
function hands() { const c = wallClock(desk.place, desk.t), day = iso(c.year, c.month, c.day); if (document.activeElement !== el.date && el.date.value !== day) el.date.value = day; el.hour.value = String(c.hour * 60 + c.minute); el.clock.textContent = clock(desk.place, desk.t); if (desk.night) { const [a, b] = spanOf(desk.night), k = (desk.t - a) / (b - a); el.night.classList.toggle('away', !(k >= 0 && k <= 1)); el.night.style.setProperty('--now', `${(k * 100).toFixed(2)}%`); } where(); }
/** The status line tells the day and the place, once the sky is another than the one that was last spoken of there. */
function where() { const key = `${desk.t} ${desk.place.lat} ${desk.place.lon}`; if (where.key === key) return; where.key = key; app.status.ok(`${dateText(desk.place, desk.t)}, ${desk.place.name || 'here'}`); }
function state() {
    dirty = true;
    const { place } = desk, name = place.name || `${place.lat}, ${place.lon}`;
    if (!townNamed(name)) others[name] = place;
    if (!Array.from(el.place.children).some((o) => o.value === name)) el.place.insertBefore(h('option', { value: name }, name), el.place.lastChild);
    el.place.value = name; el.back.disabled = !desk.trail.length;
    el.play.textContent = desk.playing ? 'Stop' : 'Play'; el.ways.setAttribute('aria-pressed', String(desk.back < 0));
    if (!RATES.includes(desk.rate) && !Array.from(el.rate.children).some((o) => o.value === String(desk.rate))) el.rate.append(h('option', { value: String(desk.rate) }, `${desk.rate} times`));
    el.rate.value = String(desk.rate);
    if (document.body.classList.contains('red') !== desk.red) { document.body.classList.toggle('red', desk.red); el.red.setAttribute('aria-pressed', String(desk.red)); if (tab === 'dial') dialPane(); }
    hands(); keep();
    if (!desk.playing && tab === 'night') nightPane();
}
function light(on) { desk.red = on; desk.tell('state'); }
// Those a person named are in the list again the next time.
const own = kept.own && typeof kept.own === 'object' ? kept.own : {}, others = { ...own }, OTHER = 'Another place…';
for (const t of [...TOWNS].sort((a, b) => a.name.localeCompare(b.name))) el.place.append(h('option', { value: t.name }, t.name));
for (const name of Object.keys(own)) el.place.append(h('option', { value: name }, name));
el.place.append(h('option', { value: OTHER }, OTHER));
/** A place that is no town here: by its name and where it lies. */
async function otherPlace() {
    const name = h('input', { type: 'text', id: 'ask-name' }), at = h('input', { type: 'text', id: 'ask-at',placeholder: '61.2, 10.4' }), there = () => { const p = placeIn(at.value); return p && !townNamed(p.name) ? p : null; };
    const zones = TOWNS.filter((t, i) => TOWNS.findIndex((o) => o.zone === t.zone) === i).sort((a, b) => a.name.localeCompare(b.name));
    // The clocks of the nearest town, till others are chosen.
    const clocks = h('select', { id: 'ask-clocks', onchange: () => { clocks.chosen = true; } }, h('option', { value: '' }, 'by the longitude'), ...zones.map((t) => h('option', { value: t.zone }, t.name)));
    at.addEventListener('input', () => { const p = there(); if (p && !clocks.chosen) clocks.value = p.zone ?? ''; });
    const got = await form('Another place', 'Go there', [['Name', name], ['Latitude, longitude', at], ['Clocks as in', clocks]], () => {
        const p = there();
        if (!p) throw new Error('Two numbers, such as 61.2, 10.4; south and west with a minus');
        return { ...p, name: name.value.trim() || p.name, zone: clocks.value || null };
    });
    if (!got) return state();
    own[got.name] = got;
    return visit(got);
}
const visit = (p) => { desk.keep(); desk.setPlace(p); };
el.place.onchange = () => { if (el.place.value === OTHER) { attempt(otherPlace); return; } const p = townNamed(el.place.value) || others[el.place.value]; if (p) visit(p); };
el.back.onclick = () => attempt(() => desk.goBack());
el.view.onclick = () => menu(el.view, [['lines', 'Constellations'], ['names', 'Names'], ['milkyway', 'Milky Way'], ['ecliptic', 'Path of the Sun']].map(([k, title]) => ({ title, on: desk.show[k], key: desk.show[k] ? '✓' : '', run: () => { desk.show[k] = !desk.show[k]; dirty = true; } })));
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
    clear(el.night).append(...nightRows(desk.makeNight(), (i) => go(i)));
    hands();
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
el.wayshow.onclick = () => attempt(() => { const n = Number(el.waylong.value); if (!(n > 0) || !/^\d{4}-/.test(el.wayfrom.value)) throw new Error('A path needs a day to begin and a number of months'); const [y, m, d] = el.wayfrom.value.split('-').map(Number), from = wallTo(desk.place, y, m, d); desk.setWay(comets().find((c) => cometName(c) === el.wayof.value) || el.wayof.value, from, from + n * 30.44 * DAY); });
el.wayhide.onclick = () => desk.setWay(null);
/** A comet that is not among those of lib/sky, from its line of elements. */
function addComet(text) { const c = readComet(text); desk.comets = [c, ...desk.comets.filter((x) => cometName(x) !== cometName(c))]; desk.comet = c; wayPane(); el.wayof.value = cometName(c); el.wayof.onchange(); dirty = true; return c; }
el.comet.onclick = () => attempt(async () => {
    const got = await ask('Add a comet', [{ name: 'line', label: 'Its line from the Minor Planet Center', kind: 'area', rows: 3 }], 'Add', ({ line }) => { try { readComet(line); return ''; } catch (e) { return e.message.replace(/^\w+: /, ''); } });
    if (got) { addComet(got.line); el.wayshow.onclick(); }
});

const plan = () => sundialPlan(desk.dial());
function dialPane() {
    if (tab !== 'dial') return;
    const d = desk.dialOf;
    for (const k of ['kind', 'facing', 'tilt', 'width', 'height', 'time']) el[k].value = String(d[k]);
    el.facingrow.hidden = d.kind === 'table'; el.tiltrow.hidden = d.kind !== 'leaning'; el.facingtext.textContent = `° ${compass(d.facing)}`;
    attempt(() => { const p = plan(); toCanvas(p, 584 / p.width, el.plan); el.plan.style.height = `${Math.round(el.plan.clientWidth * p.height / p.width)}px`; if (desk.red) redden(el.plan.getContext('2d'), p.width, p.height); el.plan.setAttribute('aria-label', desk.dial().describe()); });
}
for (const k of ['kind', 'facing', 'tilt', 'width', 'height', 'time']) el[k].onchange = () => attempt(() => { try { desk.setDial({ [k]: k === 'kind' || k === 'time' ? el[k].value : Number(el[k].value) }); } catch (e) { el[k].value = String(desk.dialOf[k]); throw e; } });

function yearPane() {
    const { calendar: c } = desk;
    if (!el.year.value || (c && document.activeElement !== el.year)) el.year.value = String(c ? c.year : wallClock(desk.place, desk.t).year);
    el.yearsave.disabled = !(c && c.done);
    // The year is listed when its tab is open, for the place where one is.
    if (!c) { if (tab === 'calendar') attempt(() => makeYear(Number(el.year.value))); return; }
    const key = `${c.year} ${desk.place.name} ${c.events.length} ${c.done} ${el.kinds.value}`;
    if (yearPane.key === key) return;
    yearPane.key = key;
    const top = el.events.scrollTop;
    clear(el.events).append(...yearRows(c, desk.place, el.kinds.value, desk.t, (e) => go(e)));
    // Once it is whole, what comes next is in sight.
    const next = c.done && el.events.querySelector('.next');
    el.events.scrollTop = next ? next.offsetTop - el.events.offsetTop - 60 : top;
}
for (const [k, name] of Object.entries(KIND_NAMES)) el.kinds.append(h('option', { value: k }, name));
el.kinds.onchange = yearPane;
const makeYear = (year) => { app.status.busy(`Going through ${year}…`); return desk.setYear(year).then((c) => { app.status.ok(`${c.events.length} events of ${year}`); return c; }); };
el.year.onchange = () => attempt(() => makeYear(Number(el.year.value)));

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
/** A drawing in millimetres in its true size: in the middle of an A4 page when it fits there, else on a page of its own size. */
function printed(drawing, path) {
    const [w, high] = drawing.width <= 210 && drawing.height <= 297 ? [210, 297] : [drawing.width, drawing.height];
    const page = h('div', { style: { position: 'fixed', left: '-20000px', top: 0, width: `${w}mm`, height: `${high - 0.2}mm`, overflow: 'hidden', background: '#fff' } });
    page.innerHTML = toSVG(drawing);
    Object.assign(page.firstElementChild.style, { display: 'block', position: 'absolute', left: `${(w - drawing.width) / 2}mm`, top: `${(high - drawing.height) / 2}mm` });
    document.body.append(page);
    try { return bro.pdf.print(page, { size: { width: `${w}mm`, height: `${high}mm` }, margins: 0, title: drawing.title || 'Sky', path }); } finally { page.remove(); }
}
/** The sundial: to print in true size (.pdf, .svg, .png), to cut and engrave (.dxf), or as a solid (.3mf, .stl, .step). */
function saveDial(path) {
    const ending = path.split('.').pop().toLowerCase(), dial = desk.dial();
    if (ending === 'pdf') printed(plan(), path); else if (ending === 'svg') fs.writeFileSync(path, toSVG(plan())); else if (ending === 'png') { const p = plan(); png(toCanvas(p, Math.min(300 / 25.4, 6000 / Math.max(p.width, p.height))), path); } else if (ending === 'dxf') bro.cad.write(path, sundialOutlines(dial).layers); else if (/^(?:3mf|stl|step)$/.test(ending)) bro.cad.write(path, sundialSolid(dial)); else throw new Error('A sundial is saved as .pdf, .svg or .png to print, .dxf to cut, .3mf, .stl or .step as a solid');
    return path;
}
function saveYear(path) { const { calendar: c } = desk; if (!c || !c.done) throw new Error('First list a year, then it can be saved'); if (!/\.ics$/i.test(path)) throw new Error('The events are saved as .ics'); fs.writeFileSync(path, calendarText(c.events, desk.place, { name: `The sky of ${c.year}` })); return path; }
/** Asks where to, and writes it there; a name without an ending gets the one that was chosen. */
const give = (what, name, save) => attempt(async () => { const ending = name.split('.').pop(), [to] = [].concat((await showSaveFileDialogAsync(`${what}|${ending}`, name)) || []); if (!to) return; const path = /\.\w+$/.test(to) ? to : `${to}.${ending}`; save(path); app.status.ok(`Saved ${path}`); });
const choose = (button, entries, name, save) => menu(button, entries.map((e) => e && { title: e[0], key: e[1].toUpperCase(), run: () => give(e[0], `${name}.${e[1]}`, save) }));
el.save.onclick = () => choose(el.save, [['What I see', 'png'], ['Chart of the whole sky', 'svg']], 'sky', picture);
el.dialsave.onclick = () => choose(el.dialsave, [['Print, true size', 'pdf'], ['Drawing', 'svg'], ['Picture', 'png'], null, ['Cut and engrave', 'dxf'], null, ['3D print', '3mf'], ['3D print', 'stl'], ['Solid', 'step']], 'sundial', saveDial);
el.yearsave.onclick = () => give('Calendar', `sky-${desk.calendar.year}.ics`, saveYear);

globalThis.sky = agentOf({ desk, dome, tell, makeYear, picture, saveDial, saveYear, addComet, EXAMPLES, size: () => size });
/** For the tests, which drive the page as a person does. */
globalThis.__sky = { desk, dome, open };

state(); dialPane();
requestAnimationFrame((t) => { last = t; frame(t); });
