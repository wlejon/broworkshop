import { $, h, clear } from '/lib/kit/dom.js';
import settings, { volumeOf, keepVolume, isQuiet } from './settings.js';
import { Link } from './link.js';
import { Player } from './player.js';

const MOST = 60, KINDS = { done: 'Done', question: 'Asks you', trouble: 'Trouble', note: '' };
const all = new Map();           // id -> message, with `sound`, `whole` and `card`
let speakers = [], voices = {}, up = false;

const percent = (v) => Math.round(v * 100) + '%';
const silent = () => settings.muted || isQuiet(new Date());

const player = new Player({ settings, volumeOf, change(m, how) { m.how = how; draw(m); state(); } });
const link = new Link({
    up() { up = true; state(); },
    down() { up = false; for (const m of all.values()) if (!m.whole) { m.failed = true; } player.look(); state(); },
    message(m) {
        if (m.all) { player.rate = m.rate; speakers = m.speakers; feeling(m.feeling ?? 1); welcome(m.all); }
        if (m.add) add(m.add, true);
        if (m.voices) { voices = m.voices; people(); }
        if (m.state) {
            const one = all.get(m.id);
            if (!one) return;
            if (m.state === 'coming') { one.sound.length = 0; one.whole = one.failed = false; }
            if (m.state === 'whole') one.whole = true;
            if (m.state === 'failed') one.failed = true;
            if (one.wanted && m.state === 'coming') { one.wanted = false; player.first(one); }
            draw(one);
            player.look();
        }
    },
    sound(id, x) { const one = all.get(id); if (one) { one.sound.push(x); player.look(); } },
});

function add(m, now) {
    if (all.has(m.id)) return;
    const one = { ...m, sound: [], whole: false, failed: false, how: now ? '' : 'missed' };
    all.set(one.id, one);
    if (now) { if (silent()) one.how = 'silent'; else player.add(one); }
    if (all.size > MOST) { const [old] = all.values(); if (old.card) old.card.remove(); all.delete(old.id); }
    draw(one);
    state();
}

/** The service came up: what it knows that we do not. A service begun anew counts from 1 again. */
function welcome(known) {
    if (known.some((k) => all.has(k.id) && all.get(k.id).at !== k.at) || (all.size && !known.length)) { all.clear(); clear($('#log')); }
    for (const k of known) add(k, false);
}

function again(m) {
    if (m.whole && m.sound.length) return player.first(m);
    m.wanted = true;
    link.send({ again: m.id });
}

const SAYS = { silent: 'Not said aloud', skipped: 'Skipped', missed: 'You were not here', speaking: 'Speaking' };
function draw(m) {
    const log = $('#log'), low = log.scrollTop + log.clientHeight > log.scrollHeight - 40;
    const at = new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const note = m.failed && !m.sound.length ? 'Could not be said' : SAYS[m.how] || '';
    const card = h('div.one.' + m.kind, { dataset: { id: m.id } },
        h('div.top', null, h('b', null, m.from), h('span', null, [KINDS[m.kind], at, note].filter(Boolean).join(' · ')),
            m.how && m.how !== 'speaking' ? h('button', { onclick: () => again(m) }, m.how === 'said' ? 'Again' : 'Say it') : null),
        h('p', null, m.text));
    card.classList.toggle('speaking', m.how === 'speaking');
    if (m.card) m.card.replaceWith(card); else log.appendChild(card);
    m.card = card;
    if (low) log.scrollTop = log.scrollHeight;
}

function state() {
    const waiting = player.queue.length, el = $('#state');
    el.textContent = !settings.server ? 'Set the address of the service' : !up ? 'No connection to ' + settings.server
        : player.paused ? 'Paused' + (waiting ? ', ' + waiting + ' waiting' : '') : waiting ? waiting + ' waiting' : isQuiet(new Date()) ? 'Quiet hours' : '';
    el.classList.toggle('bad', !up);
    $('#skip').disabled = !player.now;
    $('#pause').textContent = player.paused ? 'Go on' : 'Pause';
    $('#mute').textContent = settings.muted ? 'Muted' : 'Mute';
    $('#mute').classList.toggle('on', settings.muted);
    tray();
    const none = $('#log').querySelector('#none');
    if (all.size && none) none.remove();
    if (!all.size && !none) $('#log').appendChild(h('p#none', null, 'Nothing has been said yet.'));
}

function people() {
    const box = clear($('#people')), names = Object.keys(voices);
    if (!names.length) box.appendChild(h('p', null, 'Nobody has spoken yet.'));
    for (const from of names) {
        const says = h('output', null, percent(volumeOf(from)));
        box.appendChild(h('div.person', null, h('b', { title: from }, from),
            h('input', { type: 'range', min: 0, max: 2, step: 0.05, value: volumeOf(from), 'aria-label': from + ', volume',
                oninput(ev) { keepVolume(from, Number(ev.target.value)); says.textContent = percent(volumeOf(from)); player.volume(); } }), says,
            h('select', { 'aria-label': from + ', voice', onchange(ev) { link.send({ from, voice: ev.target.value }); } },
                speakers.map((v) => h('option', { value: v, selected: v === voices[from] }, v[0].toUpperCase() + v.slice(1).replace('_', ' '))))));
    }
}

async function outputs() {
    const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default');
    const box = clear($('#out'));
    box.appendChild(h('option', { value: '' }, 'What my computer uses'));
    for (const d of list) box.appendChild(h('option', { value: d.deviceId }, d.label));
    if (settings.outId && !list.some((d) => d.deviceId === settings.outId)) box.appendChild(h('option', { value: settings.outId }, settings.outName + ' (not connected)'));
    box.value = settings.outId;
}
async function useOutput() {
    try { await player.context.setSinkId(settings.outId); } catch { await player.context.setSinkId('').catch(() => {}); }
}

function slider(id, key, text, then) {
    const el = $('#' + id), says = $('#' + (id === 'volume' ? 'loud' : id + '-says'));
    el.value = settings[key];
    says.textContent = text(settings[key]);
    el.addEventListener('input', () => { settings[key] = Number(el.value); says.textContent = text(settings[key]); if (then) then(); });
}
slider('volume', 'volume', percent, () => player.volume());
slider('ceiling', 'ceiling', percent);
slider('speed', 'speed', (v) => v.toFixed(2) + '×');

function feeling(much) { $('#feeling').value = much; $('#feeling-says').textContent = percent(much); }
$('#feeling').oninput = (ev) => feeling(Number(ev.target.value));
$('#feeling').onchange = (ev) => link.send({ feeling: Number(ev.target.value) });

$('#mute').onclick = () => { settings.muted = !settings.muted; if (settings.muted) { for (const m of player.queue.splice(0)) { m.how = 'silent'; draw(m); } player.skip(); } state(); };
$('#pause').onclick = () => { player.pause(!player.paused); state(); };
$('#skip').onclick = () => player.skip();
$('#more').onclick = () => { const s = $('#setup'); s.hidden = !s.hidden; $('#more').textContent = s.hidden ? 'Settings' : 'Close settings'; if (!s.hidden) outputs(); };
$('#out').onchange = (ev) => { settings.outId = ev.target.value; settings.outName = ev.target.value ? ev.target.selectedOptions[0].textContent : ''; useOutput(); };
$('#quiet').checked = settings.quiet;
$('#quiet').onchange = (ev) => { settings.quiet = ev.target.checked; state(); };
for (const [id, key] of [['from', 'quietFrom'], ['to', 'quietTo']]) {
    $('#' + id).value = settings[key];
    $('#' + id).onchange = (ev) => { if (ev.target.value) settings[key] = ev.target.value; state(); };
}
$('#server').value = settings.server;
$('#server').onchange = (ev) => { settings.server = ev.target.value.trim(); up = false; link.open(settings.server); state(); };

// In the tray it goes on being heard; its menu has what one wants in a hurry.
let trayed = '';
function tray() {
    const now = [settings.tray, settings.muted, player.paused].join();
    if (now === trayed) return;
    trayed = now;
    if (!settings.tray) return void bro.window.removeTray();
    bro.window.setTray({ icon: 'icon.png', tooltip: settings.muted ? 'Aloud, muted' : 'Aloud', click: () => bro.window.show(), menu: [
        { label: 'Open Aloud', click: () => bro.window.show() }, 'separator',
        { label: 'Mute', checked: settings.muted, click: () => $('#mute').click() },
        { label: 'Pause', checked: player.paused, click: () => $('#pause').click() },
        { label: 'Skip this one', click: () => player.skip() }, 'separator',
        { label: 'Quit', click: () => bro.quit() }] });
}
addEventListener('beforeunload', (ev) => { if (settings.tray && bro.window.hasTray()) { ev.preventDefault(); bro.window.hide(); } });
bro.app.addEventListener('instance', () => bro.window.show());
$('#tray').checked = settings.tray;
$('#tray').onchange = (ev) => { settings.tray = ev.target.checked; tray(); };
$('#login').checked = bro.app.opensAtLogin;
$('#login').onchange = (ev) => {
    try { bro.app.setOpenAtLogin(ev.target.checked, { hidden: true }); } catch (e) { console.warn(e.message); }
    ev.target.checked = bro.app.opensAtLogin;
};

if (!settings.server) $('#more').click();
useOutput();
people();
state();
link.open(settings.server);
setInterval(state, 30000);

export const app = { all, player, link, settings };
