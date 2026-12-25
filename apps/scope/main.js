// apps/scope — a recording seen in time, spectrogram and spectrum together. What is
// selected is what the spectrum shows, what is asked about and what is heard.
import { boot } from '/lib/kit/app.js';
import { clipPlayer, micRecorder, saveWav } from '/lib/kit/audio.js';
import { $, clear, h, trackDrag } from '/lib/kit/dom.js';
import { menu } from '/lib/kit/float.js';
import { found, tabs as makeTabs } from '/lib/kit/ui.js';
import { recentFiles, startScreen } from '/lib/kit/start.js';
import { told } from '/lib/kit/plainly.js';
import { wordsBox } from '/lib/kit/words.js';
import { writeCSV } from '/lib/frame/csv.js';
import { frame } from '/lib/frame/table.js';
import { between, followed, identify, orders, pulses, spectrum, study, turnsOf } from '/lib/signal/index.js';
import { say, sayTime } from '/lib/signal/common.js';
import { agentOf } from './agent.js';
import { Curve, Wanted } from './curve.js';
import { across, drawMap, drawTrace, Extremes, hertz, LEFT, scaleOf } from './draw.js';
import { Loop, LoopView } from './loop.js';
import { reportOf } from './report.js';
import { placeOf, rowOf } from './rows.js';
import { openFile, Recording, SAMPLES, SOUNDS, TABLES } from './sources.js';
import { understand } from './wishes.js';

let extremes = null, wants = false;
const app = boot({ title: 'Scope' }), tabs = makeTabs('#tabs', { onChange: () => redraw() }), player = clipPlayer();
/** More samples than this are not studied, shown filtered or averaged into a spectrum at once. */
const MOST = 2 ** 20;
const view = { from: 0, to: 1, select: null, head: null, marks: [] }, wanted = new Wanted(), loop = new Loop();
const desk = { rec: null, turn: 0, spectrum: null, filtered: null, study: null, pair: null, orders: null, looped: false, report: null, tones: [], playing: null, recording: null, busy: false, scale: scaleOf(1, true) };

function attempt(fn) { try { const r = fn(); return r && typeof r.then === 'function' ? r.catch((e) => app.status.error(e)) : r; } catch (e) { app.status.error(e); return undefined; } }
/** Says that it is at work, and works once that has been drawn. */
function soon(words, fn) { if (!desk.rec || desk.busy) return; desk.busy = true; app.status.busy(words); setTimeout(() => { attempt(fn); desk.busy = false; }, 30); }
/** Draws once in the next frame, however often it is asked. */
function redraw() { if (!wants) { wants = true; requestAnimationFrame(() => { wants = false; draw(); }); } }

const curve = new Curve('#curve', wanted, () => ({ spectrum: desk.spectrum, scale: desk.scale, tones: desk.tones, times: $('#both').checked && wanted.filter && wanted.filter.sos ? 2 : 1 }), (done) => filterChanged(done));
const plane = new LoopView('#plane', '#answer-in-time', loop, () => { desk.looped = true; loopSays(); });

function draw() {
    const { rec } = desk;
    if (rec) {
        drawTrace('#trace', rec, extremes, desk.filtered, view);
        drawMap('#map', rec, view, desk.scale, desk.turn, wanted.filter ? wanted.names.filter((k) => k[0] === 'p').map((k) => wanted.edges[k]) : []);
        curve.draw();
    }
    if (!document.querySelector('[data-pane="loop"]').hidden) plane.draw();
}

// --- the recording and the part of it that is seen ----------------------------------------------------------------
/** The stretch in question: what is selected, or else what is seen. */
const stretch = () => view.select || [view.from, view.to];
const samplesOf = ([a, b]) => { const { rec } = desk, i = Math.max(0, Math.floor(a * rec.rate)); return [i, Math.max(i + 1, Math.min(rec.x.length, Math.ceil(b * rec.rate)))]; };

function show(rec, { live = false } = {}) {
    if (!rec.x.length) throw new Error('there are no samples in it');
    const other = !desk.rec || desk.rec.rate !== rec.rate;
    if (!live) hush();
    desk.rec = rec; desk.turn++; desk.scale = scaleOf(rec.rate, $('#log').checked); extremes = new Extremes(rec.x);
    Object.assign(view, { from: 0, to: rec.seconds, select: null, head: null, marks: [] }); desk.tones = []; desk.filtered = null;
    if (other) { wanted.rate = rec.rate; if (wanted.type !== 'none') wanted.kind(wanted.type); }
    if (!live) {
        desk.study = desk.pair = desk.orders = null;
        for (const id of ['#reply', '#answer', '#pair-says', '#orders-says']) $(id).textContent = '';
        for (const id of ['#findings', '#pair-figure', '#orders-figure', '#orders-map']) clear($(id));
        columns(); filterSays();
    }
    document.body.classList.remove('at-start', 'tuning');
    named();
    $('#shape').textContent = `${sayTime(rec.seconds)}, ${rec.rate >= 1 ? `${say(rec.rate, 5)} samples a second` : `a sample every ${sayTime(1 / rec.rate)}`}${rec.gaps ? `, ${rec.gaps} gap${rec.gaps > 1 ? 's' : ''} bridged` : ''}`;
    looked(live);
}
function named() { const { rec } = desk; $('#name').textContent = `${rec.name}${rec.unsaved ? ' •' : ''}`; $('#name').title = rec.unsaved ? 'Not saved yet' : ''; }
/** What was recorded here is nowhere else until it is saved. */
const mayGo = () => !desk.recording && (!desk.rec?.unsaved || confirm('Leave the recording without saving it?'));
function columns() {
    const { rec } = desk, all = rec.columns, box = $('#column'), others = all.filter((c) => c !== rec.column), put = (sel, list) => { clear(sel); for (const c of list) sel.append(h('option', { value: c }, c)); };
    box.hidden = all.length < 2; put(box, all); if (rec.column) box.value = rec.column;
    $('#from-data').hidden = !others.length; put($('#input'), others);
    put($('#second'), others); $('#compare').disabled = !others.length;
    const by = clear($('#turned-by'));
    by.append(h('option', { value: 'signal' }, 'the signal: its strongest moving line'));
    for (const c of others) by.append(h('option', { value: `pulses:${c}` }, `pulses in ${c}`), h('option', { value: `speed:${c}` }, `${c}, in turns a minute`));
    // What is named after a pickup or a speed is one.
    const pickup = others.find((c) => /tach|puls|pickup|trigger|encoder/i.test(c)), speed = others.find((c) => /rpm|speed/i.test(c));
    if (pickup) by.value = `pulses:${pickup}`; else if (speed) by.value = `speed:${speed}`;
}
/** After the view or the selection has changed: the spectrum of it, and the filtered line. */
function looked(live = false) {
    const { rec } = desk;
    let [a, b] = samplesOf(stretch());
    const all = b - a;
    if (all > MOST) { a += (all - MOST) >> 1; b = a + MOST; }
    const n = b - a;
    desk.spectrum = n >= 32 ? spectrum(rec.x.subarray(a, b), { rate: rec.rate, unit: rec.unit, segment: Math.max(32, Math.min(65536, 2 ** Math.floor(Math.log2(n) - (n > 2048 ? 3 : 1)))) }) : null;
    $('#part').textContent = `${view.select ? 'Selected' : 'Seen'}: ${sayTime(stretch()[1] - stretch()[0])} from ${sayTime(stretch()[0])}${all > MOST ? `; the spectrum is of ${sayTime(n / rec.rate)} in its middle` : ''}`;
    $('#zoom').disabled = !view.select;
    if (!live) overlay();
    redraw();
}
function look(from, to) {
    const { rec } = desk, least = 16 / rec.rate, wide = Math.min(rec.seconds, Math.max(least, to - from)), a = Math.max(0, Math.min(rec.seconds - wide, from));
    view.from = a; view.to = a + wide; looked();
}
function select(a, b) { const { rec } = desk; view.select = a === null || Math.abs(b - a) * rec.rate < 8 ? null : [Math.max(0, Math.min(a, b)), Math.min(rec.seconds, Math.max(a, b))]; looked(); }

for (const id of ['#trace', '#map']) {
    const c = $(id), time = (e) => { const r = c.getBoundingClientRect(); return across(view, LEFT, r.width).at(e.clientX - r.left); };
    c.addEventListener('mousedown', (e) => {
        if (!desk.rec || e.button) return;
        e.preventDefault(); c.focus();
        const from = time(e);
        let moved = false;
        trackDrag((m) => { moved = true; const t = time(m); view.select = [Math.max(0, Math.min(from, t)), Math.min(desk.rec.seconds, Math.max(from, t))]; redraw(); }, (m) => { if (moved) select(from, time(m)); else select(null); });
    });
    c.addEventListener('wheel', (e) => {
        if (!desk.rec) return;
        e.preventDefault();
        const wide = view.to - view.from, d = e.deltaY || e.deltaX, away = Math.sign(d);
        if (e.shiftKey || !e.deltaY) look(view.from + 0.12 * wide * away, view.to + 0.12 * wide * away); else { const t = time(e), k = away > 0 ? 1.25 : 0.8; look(t - (t - view.from) * k, t + (view.to - t) * k); }
    }, { passive: false });
    c.addEventListener('keydown', (e) => {
        const wide = view.to - view.from, d = { ArrowLeft: [-0.1, -0.1], ArrowRight: [0.1, 0.1], ArrowUp: [0.1, -0.1], ArrowDown: [-0.125, 0.125] }[e.key];
        if (d && desk.rec) { e.preventDefault(); look(view.from + d[0] * wide, view.to + d[1] * wide); } else if (e.key === 'Escape') select(null);
    });
}
$('#map').addEventListener('mousemove', (e) => { if (!desk.rec) return; const r = $('#map').getBoundingClientRect(), t = across(view, LEFT, r.width).at(e.clientX - r.left), f = desk.scale.at(1 - (e.clientY - r.top) / (r.height - 18)); $('#under').textContent = t >= view.from && f >= 0 ? `${sayTime(t)}, ${hertz(f)}${f >= 1000 ? 'Hz' : ' Hz'}` : ''; });
$('#zoom').onclick = () => { if (view.select) { const [a, b] = view.select; view.select = null; look(a, b); } };
$('#all').onclick = () => { if (desk.rec) { view.select = null; look(0, desk.rec.seconds); } };
$('#log').onchange = () => { if (desk.rec) { desk.scale = scaleOf(desk.rec.rate, $('#log').checked); redraw(); } };
window.addEventListener('resize', redraw);

// --- filter -----------------------------------------------------------------------------------------------------------------
const numbered = (id, facts) => clear($(id)).append(...facts.map(([name, value, title]) => h('div', { title }, h('dt', null, name), h('dd', null, value))));
const kinds = [...document.querySelectorAll('#type button')];
/** Samples [a, b) of the recording as the filter gives them. */
function filteredPart(a, b) { const part = desk.rec.x.subarray(a, b); return $('#both').checked ? wanted.filter.both(part) : wanted.filter.run(part); }
/** The filtered line over the one that is seen. */
function overlay() {
    desk.filtered = null;
    if (!wanted.filter || !desk.rec) return;
    // Some of what lies before, so that the filter has settled where it is seen.
    const [a, b] = samplesOf([view.from, view.to]), room = Math.min(65536, Math.ceil(2 * wanted.filter.ringing * desk.rec.rate)), from = Math.max(0, a - room), to = Math.min(desk.rec.x.length, b + room);
    if (to - from <= MOST) desk.filtered = { extremes: new Extremes(filteredPart(from, to)), from };
}
function filterSays() {
    const { filter: f, wrong } = wanted, p = $('#filter-says'), shaped = !['none', 'hum'].includes(wanted.type);
    $('#method').hidden = $('#ripple').parentNode.hidden = !shaped; $('#both').parentNode.hidden = $('#keep-filtered').hidden = wanted.type === 'none';
    for (const b of kinds) { const on = b.dataset.type === wanted.type; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }
    $('#method').value = wanted.method; $('#ripple').value = String(wanted.ripple); $('#ripple-is').textContent = `${wanted.ripple} dB`;
    const said = f && (wanted.type === 'hum' ? wanted.check().text : wanted.check().problems.join(' '));
    p.className = wrong || shaped ? 'warn' : ''; p.textContent = wrong || said || '';
    numbered('#filter-facts', wanted.facts($('#both').checked));
    $('#curve').title = !f ? '' : shaped ? 'Drag the ring, the square or the curve' : 'Drag the square to where it hums';
    $('#filter-more').hidden = !f; if (f) $('#filter-code').textContent = wanted.code;
    $('#hear-filtered').disabled = $('#keep-filtered').disabled = !f; $('#keep-filtered').textContent = `Save the filtered ${desk.rec && !desk.rec.sound ? 'table' : 'sound'}…`;
}
function filterChanged(done) {
    if (done) { filterSays(); overlay(); if (desk.playing && desk.playing.filtered) { if (wanted.filter) play(true, headNow()); else hush(); } }
    redraw();
}
for (const b of kinds) b.onclick = () => attempt(() => { wanted.kind(b.dataset.type); filterChanged(true); });
$('#method').onchange = () => attempt(() => { wanted.method = $('#method').value; wanted.make(); filterChanged(true); });
$('#ripple').oninput = () => attempt(() => { wanted.ripple = Number($('#ripple').value); wanted.make(); filterChanged(true); });
$('#both').onchange = () => attempt(() => filterChanged(true));
/** All of the recording or [a, b) of it, as it is or filtered, to a file that is asked for. */
async function keep({ filtered = false, part = null } = {}) {
    const { rec } = desk, all = !part, [a, b] = part || [0, rec.x.length], kind = rec.sound ? 'wav' : 'csv';
    const name = `${rec.name.replace(/\.[^.]+$/, '')}${all ? '' : ', part'}${filtered ? ', filtered' : ''}`, [path] = [].concat((await showSaveFileDialogAsync(rec.sound ? 'Sound|wav' : 'Table|csv', `${name}.${kind}`)) || []);
    if (!path) return;
    // A filter is run over what lies before the part too, so that it has settled.
    const from = filtered ? Math.max(0, a - Math.min(65536, Math.ceil(2 * wanted.filter.ringing * rec.rate))) : a, y = filtered ? filteredPart(from, Math.min(rec.x.length, b + a - from)).subarray(a - from, b - from) : rec.x.subarray(a, b), saved = store(path, y);
    recent.add(saved);
    if (all && !filtered && rec.unsaved) { rec.unsaved = false; rec.name = saved.split(/[\\/]/).pop(); named(); }
    app.status.ok(`Saved ${saved}`);
}
$('#keep-filtered').onclick = () => attempt(() => keep({ filtered: true }));
$('#save').onclick = () => {
    const part = view.select && samplesOf(view.select), long = view.select && sayTime(view.select[1] - view.select[0]), f = !!wanted.filter, entry = (title, o) => ({ title, run: () => attempt(() => keep(o)) });
    menu($('#save'), [entry('All of it…', {}), ...(part ? [entry(`The selection, ${long}…`, { part })] : []), ...(f ? [null, entry('All of it, filtered…', { filtered: true }), ...(part ? [entry(`The selection, ${long}, filtered…`, { filtered: true, part })] : [])] : [])]);
};
function store(path, y) {
    const { rec } = desk;
    if (rec.sound) { const p = saveWav(Float32Array.from(y), rec.rate, { path }); if (!p) throw new Error(`${path} could not be written`); return p; }
    require('fs').writeFileSync(path, writeCSV(frame({ time: Float64Array.from(y, (_, i) => i / rec.rate), [rec.column || 'value']: y })));
    return path;
}

// --- hearing it ------------------------------------------------------------------------------------------------------------------
/** What is slow is played faster, to come among what can be heard. */
const speedOf = (rec) => (rec.sound || rec.rate >= 4000 ? 1 : 8000 / rec.rate);
/** The samples as they are played: { pcm, rate, from, to (s), speed }. Both ways of hearing are as loud as each other. */
function heard(filtered, from = null) {
    const { rec } = desk, [a, b] = stretch(), start = from !== null && from > a && from < b - 0.02 * (b - a) ? from : a, [i, j] = samplesOf([start, b]), speed = speedOf(rec), y = filtered ? filteredPart(i, j) : rec.x.subarray(i, j), [p, q] = samplesOf([a, b]), [lo, hi] = extremes.of(p, q), mid = rec.sound ? 0 : (lo + hi) / 2, size = Math.max(hi - mid, mid - lo) || 1, gain = rec.sound ? Math.min(1, 0.7 / size) : 0.3 / size;
    // A filter that takes the level away has it taken away already.
    const off = filtered && Math.abs(wanted.filter.gain(0)) > 20 ? 0 : mid;
    return { pcm: Float32Array.from(y, (v) => Math.max(-1, Math.min(1, gain * (v - off)))), rate: rec.rate * speed, from: start, to: b, speed };
}
function play(filtered, from = null) {
    if (!desk.rec || (filtered && !wanted.filter)) return;
    const s = heard(filtered, from);
    player.play(s.pcm, s.rate);
    desk.playing = { filtered, from: s.from, to: s.to, speed: s.speed, since: performance.now() };
    $('#hush').hidden = false;
    app.status.ok(`Playing${filtered ? ' it filtered' : ''}${s.speed > 1 ? `, ${say(s.speed)} times as fast` : ''}`);
    follow();
}
const headNow = () => { const p = desk.playing; return p.from + ((performance.now() - p.since) / 1000) * p.speed; };
function follow() {
    const p = desk.playing;
    if (!p) return;
    const t = headNow();
    if (t >= p.to) { hush(); return; }
    view.head = t; redraw(); requestAnimationFrame(() => { if (desk.playing === p) follow(); });
}
function hush() { if (desk.playing) player.stop(); desk.playing = null; view.head = null; $('#hush').hidden = true; redraw(); }
$('#hear').onclick = () => attempt(() => play(false));
$('#hear-filtered').onclick = () => attempt(() => play(true));
$('#hush').onclick = hush;

// --- asking ------------------------------------------------------------------------------------------------------------------------
/** Asks lib/signal's study of the stretch in question; the answer first, then what it rests on. */
function askNow(question) {
    let [a, b] = stretch();
    const { rec } = desk, most = MOST / rec.rate, cut = b - a > most;
    if (cut) b = a + most;
    const part = rec.part(a, b), s = study(part, question, { unit: rec.unit }), late = part.t ? 0 : a;
    desk.study = s;
    const box = clear($('#findings')), first = question ? s.asked : s.findings, others = s.findings.filter((q) => !first.includes(q));
    $('#answer').textContent = [cut ? `The first ${sayTime(most)}` : '', !s.findings.length ? 'Nothing stands out' : question && !first.length ? 'Nothing of that kind' : ''].filter(Boolean).join(': ');
    // A row opens to its figure, and goes to where it is when that is out of sight.
    const card = (f) => {
        const drawn = h('div.drawn', { hidden: true }), row = found({ ...rowOf(f, rec.unit), go: () => attempt(() => {
            const at = placeOf(f);
            if (f.figure && !drawn.firstChild) f.figure({ theme: 'dark', width: 380, height: 280 }).mount(drawn, { fit: true });
            drawn.hidden = !drawn.hidden; row.classList.toggle('open', !drawn.hidden);
            if (!drawn.hidden && at !== null && (at + late < view.from || at + late > view.to)) { const wide = view.to - view.from; look(at + late - wide / 2, at + late + wide / 2); }
        }) });
        // Hum is what one wants gone: the filter for just that is a press away.
        const q = f.numbers, out = f.kind === 'hum' && h('button.out', { type: 'button', onclick: () => attempt(() => { wanted.set({ hum: q.folded ? q.f : q.mains, of: q.folded ? [1] : q.parts.map((p) => p.k) }); tabs.select('filter'); filterChanged(true); }) }, 'Take it out');
        return h('div.found', { dataset: { kind: f.kind } }, row, out || null, drawn);
    };
    box.append(...first.map(card), ...(question && others.length ? [h('h3', null, 'Also in it')] : []), ...others.map(card));
    // What has a frequency or a time is marked where it is.
    desk.tones = s.findings.flatMap(({ kind, numbers: q }) => (kind === 'hum' && q.parts ? q.parts.map((p) => p.f) : ['tone', 'resonance', 'folding'].includes(kind) || kind === 'hum' ? [q.f] : [])).slice(0, 12);
    view.marks = s.findings.flatMap(({ numbers: q }) => q.times || (q.jumps || []).map((j) => j.at)).map((t) => t + late).slice(0, 400);
    redraw();
    return s;
}
const analyse = (question) => soon('Analysing…', () => { const n = askNow(question).findings.length; app.status.ok(n ? `${n} finding${n > 1 ? 's' : ''}` : 'Nothing stands out'); });
const words = wordsBox('#words', { suggest: ['Is there mains hum?', 'Which tones are in it?', 'Is something knocking?', 'Does it repeat?', 'Does it drift?', 'When is it loudest?', 'What note is it?', 'Remove the hum', 'Cut above 5 kHz', 'Play the first 2 seconds'], run: (text) => tell(text) });
$('#ask').onclick = () => { const text = $('#words').value.trim(); if (text) words.take(text); else analyse(''); };
/** Does what a sentence says (wishes.js); rejects where that cannot be, with why in the status line. */
function tell(sentence) {
    return new Promise((done, not) => {
        if (!desk.rec || desk.busy) { not(new Error('busy')); return; }
        desk.busy = true; app.status.busy('Working…');
        setTimeout(() => {
            let said = '', bad = null;
            try { said = heed(sentence) || ''; } catch (e) { bad = e; said = `${e.message.replace(/^\w+: /, '').replace(/^./, (c) => c.toUpperCase())}`; }
            desk.busy = false; app.status.ok('');
            answer(said, !!bad);
            if (bad) not(bad); else done(said);
        }, 30);
    });
}
/** What is said to a sentence, below the box. */
function answer(words, bad = false) { $('#reply').textContent = words; $('#reply').classList.toggle('bad', bad); }
/** The same at once; gives the reply. */
function heed(sentence) {
    const { rec } = desk, a = understand(sentence, { rec, part: () => { const [i, j] = samplesOf(stretch()); return { x: rec.x.subarray(i, j), rate: rec.rate, from: i / rec.rate }; }, spectrum: () => desk.spectrum }), reply = (said) => told(a.took, said);
    const filter = (spec) => { if (spec) wanted.set(spec); else wanted.kind('none'); tabs.select('filter'); filterChanged(true); if (wanted.wrong) throw new Error(wanted.wrong); }, kind = (...kinds) => { const s = askNow(''); return s.findings.find((f) => kinds.includes(f.kind)); };
    const span = (s) => { if (!s) return; view.select = null; look(...s); };
    if (a.act === 'ask') {
        tabs.select('ask');
        const s = askNow(a.question), list = a.question ? s.asked : s.findings, line = (f) => { const { what, detail, value } = rowOf(f, rec.unit); return [what, value || detail].filter(Boolean).join(': '); };
        return reply(list.length ? `${list.slice(0, 2).map(line).join('; ')}${list.length > 2 ? `; and ${list.length - 2} more` : ''}` : a.none || (a.question ? 'No, nothing of that kind stands out' : 'Nothing stands out'));
    }
    if (a.act === 'filter') { filter(a.spec); return reply(a.say); }
    if (a.act === 'hum') {
        const f = kind('hum'); if (!f) throw new Error('There is no mains hum in it to take out');
        const q = f.numbers; filter({ hum: q.folded ? q.f : q.mains, of: q.folded ? [1] : q.parts.map((p) => p.k) });
        return reply(`${wanted.check().text} “Play it” to hear`);
    }
    if (a.act === 'look') { span(a.span); return reply(`${sayTime(view.from)} to ${sayTime(view.to)} is shown`); }
    if (a.act === 'zoom') { const mid = (view.from + view.to) / 2, half = (view.to - view.from) * a.by / 2; look(mid - half, mid + half); return reply(`${sayTime(view.from)} to ${sayTime(view.to)} is shown`); }
    if (a.act === 'select') { if (a.span) { if (a.span[0] < view.from || a.span[1] > view.to) look(0, rec.seconds); select(...a.span); } else select(null); return reply(a.say); }
    if (a.act === 'play') { if (a.span) { look(0, rec.seconds); select(...a.span); } if (a.filtered && !wanted.filter) throw new Error('There is no filter yet; “remove the hum” makes one'); const filtered = a.filtered ?? !!wanted.filter; play(filtered); return reply(a.say || (filtered ? 'Playing it filtered' : 'Playing')); }
    if (a.act === 'stop') { hush(); return reply('Stopped'); }
    if (a.act === 'save') { if (a.filtered && !wanted.filter) throw new Error('There is no filter yet'); const part = a.span ? samplesOf(a.span) : a.selection && view.select ? samplesOf(view.select) : null; attempt(() => keep({ part, filtered: a.filtered || false })); return null; }
    if (a.act === 'column') { show(rec.pick(a.column)); return reply(`${a.column} is shown`); }
    if (a.act === 'compare') { tabs.select('pair'); const l = compareWith(a.column).text.split(/(?<=\.) (?=[A-Z])/); return reply(l.find((s) => /later|earlier|same time/.test(s)) || l[0]); }
    if (a.act === 'orders') {
        tabs.select('orders'); const [by, ...rest] = $('#turned-by').value.split(':');
        if (by === 'signal') return reply('Say where the speed comes from, and press “Analyse by speed”');
        byOrders({ by, column: rest.join(':'), perTurn: numbers($('#per-turn').value)[0] }); return reply(`By ${rest.join(':')}: ${$('#orders-says').textContent.split(/(?<=\.) /)[0]}`);
    }
    if (a.act === 'report') { showReport(); return reply('The report'); }
    if (a.act === 'tab') { tabs.select(a.tab); return reply(a.say || 'Here'); }
    if (a.act === 'record') { attempt(() => { if (mayGo()) record(); }); return null; }
    if (a.act === 'count') {
        if (a.go) { view.select = null; look(0, rec.seconds); }
        const f = kind('beat', 'events', 'knocks'), q = f && f.numbers, times = q && q.times && q.times.map((t) => t + (rec.raw && rec.raw.t ? 0 : stretch()[0])); tabs.select('ask');
        if (times && a.go) { const at = a.go === 'last' ? times[times.length - 1] : times[0], wide = Math.min(rec.seconds / 10, 0.5); look(at - wide / 2, at + wide); return reply(`The ${a.go} is at ${sayTime(at)}`); }
        if (times && a.when) return reply(`At ${times.slice(0, 5).map(sayTime).join(', ')}${times.length > 5 ? ` and ${times.length - 5} more` : ''}`);
        return reply(!f ? `No ${a.what} stand out` : q.times ? `${q.times.length} ${a.what}, the first at ${sayTime(times[0])}` : `${say(q.f, 3)} a second`); }
    if (a.act === 'tempo') { const f = kind('beat', 'repeats'); tabs.select('ask'); if (!f) throw new Error('No steady beat stands out in it'); return reply(`${say(60 / f.numbers.period, 3)} a minute, one every ${sayTime(f.numbers.period)}`); }
    // What was told of a moment goes there.
    if (a.at !== undefined) { view.marks = [a.at]; if (a.at < view.from || a.at > view.to) look(a.at - (view.to - view.from) / 2, a.at + (view.to - view.from) / 2); redraw(); }
    return reply(a.say);
}

// --- the loop -------------------------------------------------------------------------------------------------------------------------
const numbers = (text) => { const v = text.split(/[\s,;]+/).filter(Boolean).map(Number); if (!v.length || v.some((q) => !Number.isFinite(q))) throw new Error(`"${text}" is not a list of numbers`); return v; }, limit = (text, none) => (text.trim() === '' ? none : numbers(text)[0]);
function loopSays() {
    numbered('#loop-facts', loop.stable ? loop.facts : []);
    $('#loop-says').className = 'warn'; $('#loop-says').textContent = loop.stable ? loop.wrong || '' : loop.text; $('#loop-code').textContent = loop.code;
    const put = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; }, n = (v) => String(+v.toPrecision(4));
    put('#num', loop.num.map(n).join(' ')); put('#den', loop.den.map(n).join(' ')); put('#delay', n(loop.delay)); put('#kd', n(loop.kd));
    put('#low', Number.isFinite(loop.low) ? n(loop.low) : ''); put('#high', Number.isFinite(loop.high) ? n(loop.high) : '');
}
const looped = () => { desk.looped = true; plane.wide(); loopSays(); redraw(); };
for (const id of ['#num', '#den', '#delay']) $(id).onchange = () => attempt(() => { loop.plant(numbers($('#num').value), numbers($('#den').value), numbers($('#delay').value)[0]); looped(); });
$('#kd').onchange = () => attempt(() => { loop.gains({ kd: numbers($('#kd').value)[0] }); looped(); });
for (const id of ['#low', '#high']) $(id).onchange = () => attempt(() => { const low = limit($('#low').value, -Infinity), high = limit($('#high').value, Infinity); if (!(high > low)) throw new Error('the input\'s limits are the lower first'); loop.low = low; loop.high = high; loop.work(loop.pair); looped(); });
$('#tune').onclick = () => attempt(() => { loop.tune({ overshoot: numbers($('#overshoot').value)[0] / 100, sensitivity: numbers($('#sensitivity').value)[0] }); looped(); app.status.ok(loop.tuned); });
/** The plant from two columns: what was put in, and the column shown. */
function findPlant(input) { const { rec } = desk, u = rec.other(input), n = Math.min(u.length, rec.x.length), r = identify(u.subarray(0, n), rec.x.subarray(0, n), { dt: 1 / rec.rate }); loop.fromModel(r.best); looped(); return r; }
$('#find').onclick = () => { app.status.busy('Looking for a model...'); setTimeout(() => attempt(() => { const r = findPlant($('#input').value); app.status.ok(`${r.check.fit < 60 ? 'A poor fit' : 'Found'}: ${r.text}`); }), 30); };

// --- two signals, and machines that change their speed ---------------------------------------------------------------
/** The stretch in question of the signal and of other columns, no longer than can be looked at: { x, others, rate }. */
function together(...names) {
    const { rec } = desk, others = names.map((c) => rec.other(c)), [a, b] = samplesOf(stretch()), end = Math.min(b, a + MOST, ...others.map((y) => y.length));
    return { x: rec.x.subarray(a, end), others: others.map((y) => y.subarray(a, end)), rate: rec.rate };
}
const drawn = (host, figure) => { figure.mount(clear($(host)), { fit: true }); };
/** The signal and another column, by lib/signal's between. */
function compareWith(column, { speed = null, spacing = null } = {}) {
    const { x, others: [y], rate } = together(column), names = [desk.rec.column || 'the signal', column], r = between(x, y, { rate, names, units: [desk.rec.unit, desk.rec.unit], speed, spacing });
    desk.pair = { names, ...r, figure: r.figure };
    $('#pair-says').textContent = r.text; drawn('#pair-figure', r.figure({ theme: 'dark', width: 380, height: 760 }));
    return r;
}
/** By orders: `by` is 'signal' (with `from`, `to` and `order` of the line to follow), 'pulses' or 'speed' (turns a minute) with their `column`. */
function byOrders({ by = 'signal', column = null, perTurn = 1, from = null, to = null, order = 1 } = {}) {
    if (!['signal', 'pulses', 'speed'].includes(by)) throw new Error(`the speed is from signal, pulses or speed, not ${by}`);
    const { x, others: [c], rate } = together(...(by === 'signal' ? [] : [column])), turning = by === 'signal' ? followed(x, { rate, from, to, order }) : by === 'pulses' ? pulses(c, { rate, perTurn }) : turnsOf(Float64Array.from(c, (v) => v / 60), { rate }), r = orders(x, { rate, turning, unit: desk.rec.unit });
    desk.orders = r;
    $('#orders-says').textContent = r.text; drawn('#orders-figure', r.figure({ theme: 'dark', width: 380, height: 660 })); drawn('#orders-map', r.map({ theme: 'dark', width: 380, height: 300 }));
    return r;
}
$('#compare').onclick = () => soon('Comparing...', () => { compareWith($('#second').value, { speed: limit($('#travels').value, null), spacing: limit($('#spacing').value, null) }); app.status.ok('Compared'); });
$('#second-file').onclick = () => attempt(async () => { const [path] = [].concat((await showOpenFileDialogAsync(`Recordings and tables|${SOUNDS};${TABLES}`)) || []); if (path) await openBeside(path); });
async function openBeside(path) { const two = await openFile(path); if (!desk.rec) throw new Error('open the first recording first'); show(desk.rec.beside(two)); app.status.ok(`${two.name} is beside it`); return desk.rec; }
$('#by-orders').onclick = () => soon('Following the speed...', () => { const [by, ...rest] = $('#turned-by').value.split(':'); byOrders({ by, column: rest.join(':') || null, perTurn: numbers($('#per-turn').value)[0], from: limit($('#line-from').value, null), to: limit($('#line-to').value, null), order: numbers($('#line-order').value)[0] }); app.status.ok('Read by orders'); });

// --- the report -----------------------------------------------------------------------------------------------------------------------
/** All that has been found so far, as report.js has it. What is in the signal is looked at if it was not. */
function makeReport({ title = $('#report-title').value.trim() || 'What was found', note = $('#report-note').value.trim() } = {}) {
    const { rec, pair, orders: o } = desk;
    if (!rec) throw new Error('nothing is open');
    if (!desk.study) askNow('');
    const { filter } = wanted;
    return (desk.report = reportOf({
        rec, study: desk.study, pair, orders: o, part: stretch(),
        filter: filter && { code: $('#filter-code').textContent, check: () => wanted.check(), figure: (q) => filter.figure(q) },
        loop: desk.looped ? { num: loop.num, den: loop.den, delay: loop.delay, text: loop.text, code: loop.code, simulated: loop.run } : null,
    }, { title, note }));
}
function showReport() { const r = makeReport(); clear($('#sheet')).append(r.element); $('#paper').hidden = false; return r; }
$('#report').onclick = () => { $('#report').blur(); soon('Writing the report...', () => { showReport(); app.status.ok('The report'); }); };
for (const id of ['#report-title', '#report-note']) $(id).onchange = () => attempt(showReport);
$('#report-close').onclick = () => { $('#paper').hidden = true; clear($('#sheet')); };
$('#report-save').onclick = () => attempt(async () => { const [path] = [].concat((await showSaveFileDialogAsync('Report|pdf;html', `${$('#report-title').value.trim() || 'report'}.pdf`)) || []); if (path) app.status.ok(`Saved ${desk.report.save(path)}`); });

// --- where it comes from -----------------------------------------------------------------------------------------------------------------
const recent = recentFiles('scope');
async function open(path) { const rec = await openFile(path); show(rec); recent.add(path); app.status.ok(`Opened ${rec.name}`); return rec; }
/** Opens a file or an example in place of what is open, if that may go. */
const go = (fn) => attempt(() => (mayGo() ? fn() : undefined));
const pick = () => go(async () => { const [path] = [].concat((await showOpenFileDialogAsync(`Recordings and tables|${SOUNDS};${TABLES}`)) || []); if (path) await open(path); });
$('#open').onclick = () => {
    const last = recent.files, line = (title, run, key) => ({ title, run, key });
    menu($('#open'), [line('Open a file…', pick, 'Ctrl+O'), ...(last.length ? [null, ...last.map((f) => line(f.split(/[\\/]/).pop(), () => go(() => open(f))))] : []), null, { title: 'Examples', more: SAMPLES.map((s) => line(s.title, () => go(() => sample(s.id)))) }]);
};
document.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase(), typing = e.target.closest?.('input, select, textarea, button, summary, #dialog');
    if ((e.ctrlKey || e.metaKey) && key === 'o') { e.preventDefault(); pick(); }
    else if ((e.ctrlKey || e.metaKey) && key === 's' && desk.rec && !desk.recording) { e.preventDefault(); attempt(() => keep()); }
    else if (key === ' ' && !typing && desk.rec && !desk.recording && $('#paper').hidden) { e.preventDefault(); if (desk.playing) hush(); else attempt(() => play(false)); }
});
function begin() {
    startScreen('#start', {
        begin: [['Open a file…', pick], ['Record', () => attempt(record)], ['Tune a controller', () => { document.body.classList.add('tuning'); tabs.select('loop'); }]],
        recent: recent.files, open: (f) => attempt(() => open(f)), examples: SAMPLES.map((s) => [s.title, () => attempt(() => sample(s.id))]),
    });
    $('#start').prepend(h('h1', null, 'Scope'), h('p', null, 'See what is in a sound or a measurement'));
    app.status.ok('');
}
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => { const f = e.dataTransfer && [...e.dataTransfer.files].map((q) => q.path).find(Boolean); if (f) { e.preventDefault(); go(() => open(f)); } });
$('#column').onchange = () => attempt(() => show(desk.rec.pick($('#column').value)));
function sample(id) { show(SAMPLES.find((s) => s.id === id).make()); app.status.ok('An example'); }
const RATE = 48000, SEEN = 4;
/** While recording, the last few seconds are shown ten times a second. `live: false` opens no device, for tests. */
function record(options) {
    hush();
    const last = new Float32Array(RATE * SEEN), mic = micRecorder({ rate: RATE, chunkFrames: 480, onChunk: (c) => { if (c.samples) { last.copyWithin(0, c.samples.length); last.set(c.samples, last.length - c.samples.length); } } });
    mic.start(options);
    desk.recording = { mic, timer: setInterval(() => attempt(() => { show(new Recording({ name: 'microphone', x: last.slice(), rate: RATE, sound: true }), { live: true }); $('#shape').textContent = `recording, ${sayTime(mic.seconds)}`; }), 100) };
    $('#mic').textContent = 'Stop recording'; $('#mic').classList.add('danger'); $('#open').disabled = $('#save').disabled = true; app.status.ok('Recording');
}
function stopRecording() {
    const { mic, timer } = desk.recording, pcm = mic.stop();
    clearInterval(timer); desk.recording = null; $('#mic').textContent = 'Record'; $('#mic').classList.remove('danger'); $('#open').disabled = $('#save').disabled = false;
    if (pcm) { const rec = new Recording({ name: 'Recording', x: pcm, rate: RATE, sound: true }); rec.unsaved = true; show(rec); app.status.ok('Recorded'); } else app.status.error('Nothing came from the microphone');
}
$('#mic').onclick = () => attempt(() => { if (desk.recording) stopRecording(); else if (mayGo()) record(); });

/** The page for programs and agents that drive it (agent.js). */
globalThis.scope = agentOf({ desk, view, wanted, loop, open, sample, look, select, askNow, findPlant, filterChanged, looped, store, filteredPart, openBeside, compareWith, byOrders, makeReport });
/** For the tests. */
globalThis.__scope = { recent, desk, view, wanted, loop, curve, plane, tabs, show, sample, open, look, select, askNow, findPlant, heard, store, filteredPart, record, stopRecording, openBeside, compareWith, byOrders, makeReport };
loopSays();
begin();
