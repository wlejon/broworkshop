import { $, h, clear } from '/lib/kit/dom.js';
import settings, { volumeOf, keepVolume, isQuiet } from './settings.js';
import { Link } from './link.js';
import { Player } from './player.js';
import { Away } from './away.js';
import { Past } from './past.js';
import { thing } from './things.js';

const MOST = 60, KINDS = { done: 'Done', question: 'Asks you', trouble: 'Trouble', note: '' };
const all = new Map();           // id -> message, with `sound`, `whole`, `card` in the list and `was` in the history
let speakers = [], voices = {}, up = false;

const percent = (v) => Math.round(v * 100) + '%';
const silent = () => settings.muted || isQuiet(new Date());

const player = new Player({ settings, volumeOf, change(m, how) { m.how = how; if (how === 'said') away.said(m); draw(m); state(); } });
const away = new Away({ settings, change: () => state() });
const fresh = new Set();         // what came since the window was last looked at: these have a dot
const link = new Link({
    up() { up = true; state(); },
    down() { up = false; for (const m of all.values()) { m.wanted = ''; if (!m.whole && busy(m)) m.failed = true; } player.look(); state(); },
    message(m) {
        if (m.all) { player.rate = m.rate; speakers = m.speakers; feeling(m.feeling ?? 1); welcome(m.all); }
        if (m.add) add(m.add, true);
        if (m.voices) { voices = m.voices; people(); }
        if (m.past) past.got(m);
        if (m.state) {
            const one = all.get(m.id);
            if (!one) return;
            if (m.state === 'coming') { one.sound.length = 0; one.whole = one.failed = false; }
            if (m.state === 'whole') one.whole = true;
            if (m.state === 'failed') one.failed = true;
            if (one.wanted && m.state === 'coming') { const next = one.wanted === 'next'; one.wanted = ''; if (next) player.first(one); else player.later(one); }
            draw(one);
            player.look();
        }
    },
    sound(id, x) { const one = all.get(id); if (one) { one.sound.push(x); player.look(); } },
});

const past = new Past({ ask: (look) => link.send({ look }), card(m) {
    if (!all.has(m.id)) all.set(m.id, { ...m, sound: [], whole: false, failed: false, how: 'past', hidden: true });
    const one = all.get(m.id);
    return (one.was = card(one, 'was'));
} });
const busy = (m) => player.now?.message === m || player.queue.includes(m);

/** Off the list; the history has it still. */
function hide(m) {
    m.hidden = true;
    if (m.card) m.card.remove();
    m.card = null;
    fresh.delete(m);
    if (!busy(m)) { m.sound = []; m.whole = false; }
}
$('#clear').onclick = () => {
    const them = [...all.values()].filter((m) => m.card && !busy(m));
    if (!them.length) return;
    old(them);
    for (const m of them) hide(m);
    settings.cleared = Math.max(settings.cleared, newest(them));
    away.clear();
    state();
};
$('#history').onclick = () => { past.show(!past.open); $('#history').textContent = past.open ? 'Close history' : 'History'; state(); };

function add(m, now) {
    if (all.has(m.id)) return;
    const one = { ...m, sound: [], whole: false, failed: false, how: now ? '' : m.quiet ? 'written' : m.at > settings.seen ? 'missed' : 'past', hidden: !now && m.at <= settings.cleared };
    all.set(one.id, one);
    if (one.hidden) return;
    if (now) { if (m.quiet) one.how = 'written'; else if (silent()) one.how = 'silent'; else player.add(one); }
    if (!now || m.quiet || silent()) away.miss(one);
    if (m.at > settings.looked) fresh.add(one);
    const listed = [...all.values()].filter((o) => o.card);
    if (listed.length >= MOST) hide(listed[0]);
    if (now && past.open) past.ask();
    draw(one);
    state();
}

const newest = (them) => Math.max(1, ...them.map((m) => m.at));

/** The service came up: what it knows that we do not. A service begun anew counts from 1 again and has none of the old ones. */
function welcome(known) {
    if (known.some((k) => all.has(k.id) && all.get(k.id).at !== k.at) || (all.size && !known.length)) {
        for (const m of [...all.values()].filter((o) => typeof o.id === 'number')) { all.delete(m.id); m.id = 'was-' + m.at + '-' + m.id; all.set(m.id, m); draw(m); }
    }
    if (!settings.looked) { settings.looked = newest(known); fresh.clear(); }
    if (!settings.seen) settings.seen = away.last = newest(known);
    for (const k of known) add(k, false);
}

/** @param {'next'|'after'} [when] in place of what is being said, or after all that waits */
function again(m, when = 'next') {
    if (m.whole && m.sound.length) return when === 'next' ? player.first(m) : player.later(m);
    if (m.wanted || typeof m.id !== 'number') return;
    m.wanted = when;
    link.send({ again: m.id });
}

const SAYS = { silent: 'Not said aloud', skipped: 'Skipped', missed: 'You were not here', speaking: 'Speaking', written: 'Not said aloud' };
/** What a message looks like. Its files are made once for each `place`, so that a film goes on when the rest is drawn anew. */
function card(m, place) {
    const at = new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const note = m.failed && !m.sound.length ? 'Could not be said' : SAYS[m.how] || '';
    const things = (m.things ??= {})[place] ??= (m.show || []).map((t) => thing(settings.server, t, settings));
    const box = h('div.one.' + m.kind, { dataset: { id: m.id } },
        h('div.top', null, h('b', null, m.from), h('span', null, [KINDS[m.kind], at, note].filter(Boolean).join(' · ')),
            m.how && m.how !== 'speaking' ? h('button', { onclick: () => again(m) }, m.how === 'said' ? 'Again' : 'Say it') : null),
        h('p', null, m.text), things);
    box.classList.toggle('speaking', m.how === 'speaking');
    box.classList.toggle('fresh', fresh.has(m));
    box.onpointerenter = () => old([m]);
    return box;
}
const atEnd = () => { const log = $('#log'); return log.scrollTop + log.clientHeight > log.scrollHeight - 40; };
function draw(m) {
    if (m.was && m.was.isConnected) { const was = card(m, 'was'); m.was.replaceWith(was); m.was = was; }
    if (m.hidden) return;
    const log = $('#log'), low = atEnd(), box = card(m, 'card');
    if (m.card) m.card.replaceWith(box); else log.appendChild(box);
    m.card = box;
    if (low) log.scrollTop = log.scrollHeight;
}
// (A picture makes its card taller when it is here.)
let follow = true;
$('#log').addEventListener('scroll', () => { follow = atEnd(); });
$('#log').addEventListener('here', () => { if (follow) requestAnimationFrame(() => { $('#log').scrollTop = $('#log').scrollHeight; }); });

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
    $('#missed').hidden = !fresh.size;
    $('#missed span').textContent = fresh.size + ' since you last looked';
    const none = $('#log').querySelector('#none');
    const listed = [...all.values()].some((m) => m.card);
    $('#clear').disabled = past.open || !listed;
    if (none) none.remove();
    if (!listed) $('#log').appendChild(h('p#none', null, settings.cleared ? 'Nothing new.' : 'Nothing has been said yet.'));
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

/** Somebody looks at the window: the mark goes, and what is new has its dot until it is pointed at, played, or the window left. */
function look() {
    if (document.hidden || !away.unheard.size) return;
    away.clear();
    const [first] = fresh;
    if (first && first.card) first.card.scrollIntoView({ block: 'nearest' });
}
/** These are not new any more. */
function old(which) {
    const them = [...which].filter((m) => fresh.delete(m));
    for (const m of them) if (m.card) m.card.classList.remove('fresh');
    if (!fresh.size) settings.looked = Math.max(settings.looked, newest([...all.values()]));
    if (them.length) state();
}
/** All that is new, the oldest first. */
function catchUp() {
    const them = [...fresh].sort((x, y) => x.at - y.at);
    old(them);
    away.clear();
    for (const m of them) if (!m.quiet && !busy(m)) again(m, 'after');
}
$('#missed button').onclick = catchUp;
for (const type of ['pointermove', 'pointerdown', 'keydown']) addEventListener(type, look);
bro.window.addEventListener('focus', look);
document.addEventListener('visibilitychange', () => { if (document.hidden) return old(fresh); away.tucked = false; look(); });

// In the tray it goes on being heard; its menu has what one wants in a hurry.
let trayed = '';
function tray() {
    const n = away.unheard.size, now = [settings.tray, settings.muted, player.paused, n].join();
    if (now === trayed) return;
    trayed = now;
    if (!settings.tray) return void bro.window.removeTray();
    bro.window.setTray({ icon: n ? 'icon-new.png' : 'icon.png', tooltip: 'Aloud' + (settings.muted ? ', muted' : '') + (n ? ', ' + n + ' while you were away' : ''), click: () => bro.window.show(), menu: [
        { label: 'Open Aloud', click: () => bro.window.show() }, ...(n ? [{ label: 'Play all since I last looked', click: catchUp }] : []), 'separator',
        { label: 'Mute', checked: settings.muted, click: () => $('#mute').click() },
        { label: 'Pause', checked: player.paused, click: () => $('#pause').click() },
        { label: 'Skip this one', click: () => player.skip() }, 'separator',
        { label: 'Quit', click: () => bro.quit() }] });
}
addEventListener('beforeunload', (ev) => { if (settings.tray && bro.window.hasTray()) { ev.preventDefault(); away.tucked = true; bro.window.hide(); } });
bro.app.addEventListener('instance', () => bro.window.show());
$('#tray').checked = settings.tray;
$('#tray').onchange = (ev) => { settings.tray = ev.target.checked; tray(); };
$('#boop').checked = settings.boop;
$('#boop').onchange = (ev) => { settings.boop = ev.target.checked; if (settings.boop) player.announce(); };
$('#mark').checked = settings.mark;
$('#mark').onchange = (ev) => { settings.mark = ev.target.checked; };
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

export const app = { all, player, link, settings, away, fresh, past };
