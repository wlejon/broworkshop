import { COUNT, CARGOES, PORTS, SHIPS, STATES, fleet as f, load, hear, darkShips } from './fleet.js';
import { read, find, sort } from './ask.js';
import { field, day } from './paint.js';
import { table, degrees, signed, lasts } from './table.js';

const $ = (s) => document.querySelector(s), q = $('#q'), body = $('#body');
load();

let asked = read(''), by = 'off', down = true, count = 0, picked = -1, sortedAt = -1e9, over = false;
const list = new Uint32Array(COUNT);
const rows = table({ body, rows: $('#rows'), head: $('#head'), onSort(k) { if (by === k) down = !down; else { by = k; down = k === 'off' || k === 'now'; } order(); body.scrollTop = 0; }, onPick: pick });
const cells = field($('#cells'), $('#cargoes'));

let told = '';
function tell() {
    const names = darkShips.map((s) => SHIPS[s]), key = names.join();
    if (key === told) return; told = key;
    $('#dark').replaceChildren(...(names.length ? ['No power on '] : []), ...names.map((n) => { const b = document.createElement('button'); b.textContent = n; b.dataset.ask = `ship:"${n.toLowerCase()}"`; return b; }));
}
const ask = (text) => { q.value = text; q.dispatchEvent(new Event('input')); q.focus(); };

function order() {
    count = find(asked, list); sort(list, count, by, down);
    rows.show(list, count, asked.words); rows.sorted(by, down); cells.all();
    $('#count').innerHTML = `<b>${count.toLocaleString('en-US')}</b> of ${COUNT.toLocaleString('en-US')} boxes`;
    sortedAt = performance.now(); tell();
}

q.addEventListener('input', () => { asked = read(q.value); body.scrollTop = 0; order(); });
body.addEventListener('pointerenter', () => { over = true; }); body.addEventListener('pointerleave', () => { over = false; });
$('#cargoes').addEventListener('click', (e) => { if (e.target.tagName === 'BUTTON') ask('cargo:' + (/\s/.test(e.target.textContent) ? `"${e.target.textContent}"` : e.target.textContent).toLowerCase()); });
$('#dark').addEventListener('click', (e) => { if (e.target.dataset.ask) ask(e.target.dataset.ask); });
$('#cells').addEventListener('click', (e) => { const i = cells.at(e.offsetX | 0, e.offsetY | 0); if (i >= 0) pick(i); });
addEventListener('resize', () => cells.lay());
addEventListener('keydown', (e) => {
    if (e.target === $('#note')) { if (e.key === 'Escape') q.focus(); return; }
    if (e.key === 'Escape') { if (picked >= 0) pick(-1); else { q.value = ''; q.dispatchEvent(new Event('input')); } q.focus(); }
    const by = { ArrowDown: 1, ArrowUp: -1, PageDown: 20, PageUp: -20 }[e.key];
    if (by) { const at = rows.place(picked), k = Math.max(0, Math.min(count - 1, at < 0 ? 0 : at + by)); if (count) { pick(list[k]); rows.reveal(k); } e.preventDefault(); }
});

const notes = JSON.parse(localStorage.getItem('notes') ?? '{}'), big = $('#day').getContext('2d');
$('#note').addEventListener('input', (e) => { notes[f.id[picked]] = e.target.value; localStorage.setItem('notes', JSON.stringify(notes)); });
function pick(i) {
    picked = i; rows.pick(i); $('#one').hidden = i < 0;
    if (i < 0) return;
    $('#one h2').textContent = f.id[i]; $('#note').value = notes[f.id[i]] ?? '';
    one();
}
function one() {
    const i = picked, c = CARGOES[f.cargo[i]];
    $('#trip').textContent = `${c.name}, ${PORTS[f.from[i]]} to ${PORTS[f.to[i]]} on the ${SHIPS[f.ship[i]]}`;
    day(big, i, 640, 300, true);
    $('#one dl').innerHTML = [['Now', degrees(f.now[i]) + ' °C'], ['Set', degrees(f.set[i]) + ' °C'], ['Off by', signed(f.off[i])], ['May stray', '±' + c.slack], ['Lands in', lasts(f.eta[i])], ['State', STATES[f.state[i]]]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}

const EACH = Math.round(COUNT / 30);
let pace = [], last = 0;
function frame(t) {
    requestAnimationFrame(frame);
    const from = performance.now(), first = hear(EACH);
    cells.heard(first, EACH);
    if (t - sortedAt > 1500 && !over) order();
    rows.draw(); cells.draw(list, count);
    if (picked >= 0 && f.at[picked] !== one.at) { one.at = f.at[picked]; one(); }
    pace.push([t - last, performance.now() - from]); last = t;
    if (pace.length === 60) {
        const mean = (k) => pace.reduce((s, p) => s + p[k], 0) / 60;
        $('#pace').textContent = `${(COUNT * 2).toLocaleString('en-US')} reports a second, ${Math.round(1000 / mean(0))} frames${mean(1) ? `, ${mean(1).toFixed(1)} ms of work in each` : ""}`;
        const d = new Date(Date.UTC(2031, 2, 3) + f.hours * 3600e3); $('#clock').textContent = d.toLocaleString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
        pace = [];
    }
}
$('#key').textContent = 'Type to find. Arrows to walk the list. Point at the list to hold it still.';
cells.lay(); order(); requestAnimationFrame(frame); q.focus();
