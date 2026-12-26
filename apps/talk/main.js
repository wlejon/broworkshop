// Talk: the page. The connections are in net/, the microphone and what is
// heard in sound/, the parts of the page in ui/; this ties them together.

import { h, clear, ids } from '/lib/kit/dom.js';
import settings, { ownId, volumeOf, keepVolume } from './settings.js';
import { Mesh } from './net/mesh.js';
import { Mic } from './sound/mic.js';
import { Listen } from './sound/listen.js';
import { TalkKey } from './sound/talkkey.js';
import { barLength } from './sound/gate.js';
import { Camera } from './camera.js';
import { People, ALL, firstLetter } from './ui/people.js';
import { Chat } from './ui/chat.js';
import { Setup } from './ui/setup.js';

const ui = ids('hello', 'there', 'come', 'name', 'join', 'home', 'people', 'log', 'write', 'to', 'words', 'attach', 'files', 'send', 'setup', 'setup-body',
    'setup-close', 'notice', 'notice-text', 'notice-allow', 'notice-close', 'sign', 'sign-title', 'sign-more', 'own-level', 'mute', 'deaf',
    'camera', 'settings', 'leave');

let listen = null;       // made when joining: nothing plays before
let wish = '';           // whom we want to talk to, while the microphone opens
let opening = false;
let hotkey = 0;
let holding = false;     // Space
let looking = 0;         // the timer that asks how loud the others are

const nameOf = (id) => (mesh.people.has(id) ? mesh.people.get(id).name : names.get(id) || 'someone who left');
const names = new Map();
const list = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

let toldFor = 0;
/** Says something in the line above the microphone's; it goes by itself. */
function tell(message) {
    clearTimeout(toldFor);
    clearInterval(awaiting);
    if (message) toldFor = setTimeout(() => tell(''), 15000);
    ui.noticeText.textContent = message;
    ui.notice.hidden = !message;
    ui.noticeAllow.hidden = true;
}

const REFUSED = {
    net: 'Talk may not use the network, and without it nobody can be found.',
    mic: 'Talk is not allowed to use the microphone.',
    camera: 'Talk is not allowed to use the camera.',
};
let lacks = '';          // the permission the line above is about
let awaiting = 0;
/** Says what Talk may not use, with the way to allow it; it stays until that is done or closed. */
function refused(cap) {
    tell(REFUSED[cap]);
    clearTimeout(toldFor);
    lacks = cap;
    ui.noticeAllow.hidden = false;
    awaiting = setInterval(() => { if (bro.app.permissions.granted.includes(cap)) tell(''); }, 300);
}

/** A "no" is kept, and only its owner changes it, in Preferences; a question never answered is asked again. */
function allow() {
    if (bro.app.permissions.denied.includes(lacks)) bro.settings.openPreferences('privacy');
    else bro.app.requestPermission(lacks);
}

let unread = 0;
/** Something was written or offered: shown on the window's name while one looks elsewhere. */
function arrived() {
    if (document.hasFocus()) return;
    unread++;
    document.title = `(${unread}) Talk`;
    bro.window.flash(true);
}
window.addEventListener('focus', () => {
    unread = 0;
    document.title = 'Talk';
});

// ---- the parts --------------------------------------------------------------

const mesh = new Mesh({
    id: ownId(),
    name: settings.name || 'Somebody',
    on: {
        change(p) {
            names.set(p.id, p.name);
            if (listen) listen.setNeed(p.id, p.gain);
            later();
        },
        left(p) {
            if (listen) listen.forget(p.id);
            if (wish === p.id || (wish && !mesh.people.size)) stopTalking();
            if (addressed === p.id) {
                addressed = '';
                if (ui.words.value.trim() && mesh.people.size) tell(`${p.name} has left. What you write goes to ${writesTo() === ALL ? 'everyone' : nameOf(writesTo())} now.`);
            }
            later();
        },
        track(p, kind, track) {
            if (kind === 'video') people.picture(p.id, track);
            else if (listen) listen.hear(p.id, track);
        },
        message(m) {
            chat.message(m);
            if (!m.mine) arrived();
        },
        file(f) {
            const offered = !f.mine && f.state === 'offered' && !chat.items.has(f.key);
            chat.file(f);
            if (offered) arrived();
        },
    },
});

const mic = new Mic({
    level(rms) {
        own.goal = barLength(rms);
        moveOwn();
    },
    voice: (on) => mesh.setGate(on),
    gain: (gain) => mesh.setGain(gain),
    change: () => later(),
    lost(message) {
        lacking = !mic.all.length;
        stopTalking();
        if (bro.app.permissions.granted.includes('mic')) tell(message);
        else refused('mic');
    },
    track: (track) => mesh.setVoice(track),
    trouble: (message) => tell(message),
});
mic.wanted = { id: settings.micId, name: settings.micName };
mic.gated = settings.quiet;
mic.echo = settings.echo;
mic.others = () => Array.from(mesh.people.values()).some((p) => p.loud > 0.01);

const camera = new Camera((message) => {
    mesh.setPicture(null);
    tell(message);
    later();
});

const people = new People(ui.people, {
    talk: (id) => (wish === id ? stopTalking() : talk(id)),
    choose(id) {
        people.choose(id);
        addressed = id;
        later();
    },
    volumeOf,
    volume(id, volume) {
        keepVolume(id, volume);
        if (listen) listen.setVolume(id, volume);
    },
    drop: (id, files) => sendFiles(id, files),
});

const chat = new Chat(ui.log, { nameOf, save: (f) => save(f), stop: (f) => mesh.files.stop(f.key) });

const setup = new Setup(ui.setupBody, {
    mic,
    rename(name) {
        settings.name = name;
        mesh.rename(name);
    },
    changed(key) {
        if (key === 'quiet') mic.setGated(settings.quiet);
        else if (key === 'echo') mic.setEcho(settings.echo);
        else if (key === 'output') useOutput();
        else if (key === 'key') useKey();
    },
});

// ---- coming and going -------------------------------------------------------

async function join() {
    const name = ui.name.value.trim();
    if (!name) { ui.name.focus(); return tell('Type your name first, so that the others know who you are.'); }
    tell('');
    settings.name = name;
    mesh.name = name;
    ui.join.disabled = true;
    if (!(await bro.app.requestPermission('net'))) {
        ui.join.disabled = false;
        return refused('net');
    }
    listen = listen || new Listen(volumeOf);
    useOutput();
    // The microphone is read and the network heard once a frame: not fewer of them behind another window.
    bro.settings.setDefault('graphics.backgroundFps', 0);
    await mesh.join();
    ui.join.disabled = false;
    if (!mesh.discovery.listening) tell('This computer will not let Talk listen on the network. The others may still find you.');
    looking = looking || setInterval(measure, 80);
    later();
}

function leave() {
    stopTalking();
    mesh.leave();
    clearInterval(looking);
    looking = 0;
    bro.settings.setDefault('graphics.backgroundFps', 30);
    showSetup(false);
    later();
}

let measuring = false, lacking = false;   // no microphone was there when one was wanted
async function measure() {
    if (measuring) return;
    measuring = true;
    try { await mesh.measure(); } finally { measuring = false; }
    if (Array.from(mesh.people.values()).some((p) => p.loud > 0)) people.move();
}

let missed = false;      // the output chosen is not there, and that was said
async function useOutput() {
    if (!listen) return;
    try {
        await listen.context.setSinkId(settings.outId);
        missed = false;
    } catch (_) {
        await listen.context.setSinkId('');
        if (!missed) tell(`"${settings.outName}" is not connected. You hear the others through your computer's own choice.`);
        missed = true;
    }
}

// Something was plugged in or out: the choices made hold for what is there now.
navigator.mediaDevices.addEventListener('devicechange', async () => {
    useOutput();
    await mic.refresh();
    setup.devices();
});

// ---- talking ----------------------------------------------------------------

async function talk(id) {
    const begins = !wish;
    wish = id;
    if (!mic.track) {
        opening = true;
        later();
        try {
            await mic.open();
            if (lacking) tell('');
            lacking = false;
        } catch (e) {
            lacking = !mic.all.length;
            if (wish) {
                stopTalking();
                if (e.name === 'NotAllowedError') refused('mic');
                else tell(mic.all.length ? 'The microphone could not be opened.' : 'No microphone is connected.');
            }
            return;
        } finally { opening = false; }
        if (!wish || !mic.track) return later();
    }
    if (camera.on && mesh.target !== wish) {   // turned on for somebody else
        mesh.setPicture(null);
        camera.close();
    }
    if (begins) mesh.setOpen(settings.start !== 'key');
    mesh.setVoice(mic.track);
    mesh.talkTo(wish);
    useKey();
    if (mic.wrong) tell(`"${mic.wanted.name}" is not connected. You are heard through "${mic.used.name}".`);
    later();
}

function stopTalking() {
    wish = '';
    opening = false;
    holding = false;
    mesh.talkTo('');
    mesh.setVoice(null);
    mesh.setPicture(null);
    camera.close();
    mic.close();
    useKey();
    later();
}

const talkKey = new TalkKey(() => mesh.open, (on) => {
    if (!mesh.target) return;
    mesh.setOpen(on);
    later();
});

/** The key for any window is taken from the system only while we talk. */
function useKey() {
    if (hotkey) bro.window.unregisterGlobalHotkey(hotkey);
    hotkey = 0;
    if (!mesh.target || !settings.key) return;
    hotkey = bro.window.registerGlobalHotkey(settings.key, () => talkKey.pressed());
    if (!hotkey && bro.window.hotkeyRouting === 'system') tell(`Another program uses ${settings.key}. Settings has other keys.`);
}

function hold(on) {
    if (on === holding || (on && mesh.open)) return;
    holding = on;
    mesh.setOpen(on);
    later();
}

const typing = (el) => !!el && (el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type === 'text'));

const isSpace = (e) => e.code === 'Space' || e.key === ' ';

window.addEventListener('keydown', (e) => {
    if (!isSpace(e) || !mesh.target || typing(document.activeElement)) return;
    e.preventDefault();      // not a click on the button used last
    if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur();
    if (!e.repeat) hold(true);
});
window.addEventListener('keyup', (e) => {
    if (!isSpace(e) || !holding) return;
    e.preventDefault();
    hold(false);
});
window.addEventListener('blur', () => { if (holding) hold(false); });

async function toggleCamera() {
    if (camera.on) {
        mesh.setPicture(null);
        camera.close();
        return later();
    }
    ui.camera.disabled = true;
    try {
        const track = await camera.open(settings.cameraId);
        if (track && mesh.target) mesh.setPicture(track);
        else camera.close();
    } catch (e) {
        if (e.code === 'EACCES' || e.name === 'NotAllowedError') refused('camera');
        else tell('No camera could be opened.');
    }
    later();
}

// ---- writing and files ------------------------------------------------------

let addressed = '';     // chosen in the list beside the words, or the one written to till now

/** Whom a message or a file goes to: the one chosen, else the one we talk to, else everyone. */
function writesTo() {
    if (addressed === ALL || mesh.people.has(addressed)) return addressed;
    if (mesh.people.has(mesh.target)) return mesh.target;
    return mesh.people.size === 1 ? mesh.people.keys().next().value : ALL;
}

/** The list of those who can be written to, made anew only when it changed. */
let offeredTo = '';
function showTo(all) {
    const rows = all.map((p) => [p.id, p.name]);
    if (all.length > 1) rows.unshift([ALL, 'Everyone']);
    const state = JSON.stringify(rows);
    if (state !== offeredTo) {
        offeredTo = state;
        clear(ui.to).append(...rows.map(([value, name]) => h('option', { value }, name)));
    }
    ui.to.hidden = !all.length;
    ui.to.value = writesTo();
}

/** Those who are there, before one joins: a face and a name each. */
let shownThere = '';
function showThere(all) {
    const looks = mesh.discovery.wanted, state = JSON.stringify([looks, ...all.map((p) => p.name)]);
    if (state === shownThere) return;
    shownThere = state;
    clear(ui.there).append(...(all.length ? all.map((p) => h('div.there', null, h('b', null, firstLetter(p.name)), h('span', null, p.name)))
        : [h('span.soft', null, looks ? 'Nobody is here yet' : 'Join to see who is here')]));
}

function sendFiles(id, files) {
    const to = id === ALL ? Array.from(mesh.people.keys()) : [id];
    for (const who of to) {
        for (const file of files) {
            if (!mesh.files.offer(who, file)) { tell(`${nameOf(who)} is not connected just now.`); break; }
        }
    }
}

async function save(f) {
    try {
        const handle = await showSaveFilePicker({ suggestedName: f.name });
        const out = await handle.createWritable();
        const taken = mesh.files.accept(f.key, {
            write: (bytes) => out.write(bytes), close: () => out.close(), abort: () => out.abort(),
        });
        if (taken) return;
        await out.abort();
        tell(`${nameOf(f.id)} is not connected just now.`);
    } catch (e) {
        if (e.name !== 'AbortError') tell('The file could not be saved there.');
    }
}

// ---- showing ----------------------------------------------------------------

const own = { goal: 0, shown: 0, moving: false };
const ownBar = ui.ownLevel.querySelector('i');
function moveOwn() {
    if (own.moving) return;
    own.moving = true;
    const step = () => {
        own.shown += (own.goal - own.shown) * (own.goal > own.shown ? 0.5 : 0.12);
        if (own.shown < 0.004 && !own.goal) own.shown = 0;
        ownBar.style.transform = `scaleX(${own.shown.toFixed(3)})`;
        own.moving = own.shown > 0 || mic.state !== 'off';
        if (own.moving) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

function sign() {
    if (opening) return ['off', 'Opening the microphone', ''];
    if (mic.state === 'preview' && !mic.used) return ['off', 'No microphone', 'You can still hear and write'];
    if (mic.state === 'preview') return ['off', 'Microphone on, for you only', 'Nobody hears it'];
    if (lacking && !mic.all.length) return ['off', 'No microphone', 'You can still hear and write'];
    if (mic.state === 'off' || !mesh.target) return ['off', 'Microphone off', ''];
    if (!mesh.open) return ['muted', 'Muted', settings.key && hotkey ? `Hold Space, or ${settings.key}` : 'Hold Space to talk'];
    const hears = mesh.listeners().map((p) => p.name);
    if (!hears.length) return ['live', 'Microphone live', 'Nobody is connected just now'];
    return ['live', 'Microphone live', `${list(hears)} ${hears.length > 1 ? 'hear' : 'hears'} you`];
}

let due = false;
/** Shows how things are, once for all that changed in this turn. */
function later() {
    if (due) return;
    due = true;
    Promise.resolve().then(() => { due = false; show(); });
}

function show() {
    const all = Array.from(mesh.people.values()).sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
    const { joined } = mesh;
    if (setup.shown) setup.showMics();
    const talking = joined && !!mesh.target;
    ui.hello.hidden = joined || setup.shown;
    ui.home.hidden = !joined || setup.shown;
    showThere(all);
    if (joined) people.show(all, mesh.target || (opening ? wish : ''), opening);
    showTo(all);
    ui.words.placeholder = all.length ? `Write to ${writesTo() === ALL ? 'everyone' : nameOf(writesTo())}` : 'Nobody to write to yet';
    ui.words.disabled = ui.attach.disabled = ui.send.disabled = !all.length;

    const [state, title, more] = sign();
    ui.sign.className = state;
    ui.signTitle.textContent = title;
    ui.signMore.textContent = more;
    ui.ownLevel.hidden = mic.state === 'off' || !mic.used;

    ui.mute.hidden = !talking;
    ui.mute.textContent = mesh.open ? 'Mute' : 'Unmute';
    ui.mute.classList.toggle('on', !mesh.open);
    ui.deaf.hidden = !joined;
    ui.deaf.textContent = mesh.deaf ? 'Hear others' : 'Mute others';
    ui.deaf.classList.toggle('on', mesh.deaf);
    ui.camera.hidden = !talking;
    ui.camera.disabled = false;
    ui.camera.textContent = camera.on ? 'Camera off' : 'Camera';
    ui.camera.classList.toggle('on', camera.on);
    ui.leave.hidden = !joined;
    if (camera.on !== !!camera.canvas.parentNode) {
        if (camera.on) ui.sign.parentNode.insertBefore(camera.canvas, ui.sign.nextSibling);
        else camera.canvas.remove();
    }
    chat.names();
}

function showSetup(on) {
    if (setup.shown === on) return;
    ui.setup.hidden = !on;
    if (on) setup.open();
    else setup.close();
    later();
}

// ---- the page ----------------------------------------------------------------

ui.come.addEventListener('submit', (e) => { e.preventDefault(); join(); });
ui.write.addEventListener('submit', (e) => {
    e.preventDefault();
    if (mesh.write(writesTo(), ui.words.value)) ui.words.value = '';
});
// Whoever comes meanwhile does not get what was begun for somebody else.
ui.words.addEventListener('input', () => { addressed = writesTo(); });
ui.to.addEventListener('change', () => {
    addressed = ui.to.value;
    people.choose(addressed);
    later();
    ui.words.focus();
});
ui.attach.addEventListener('click', () => ui.files.click());
ui.files.addEventListener('change', () => {
    sendFiles(writesTo(), Array.from(ui.files.files));
    ui.files.value = '';
});
ui.mute.addEventListener('click', () => { mesh.setOpen(!mesh.open); later(); });
ui.deaf.addEventListener('click', () => {
    mesh.setDeaf(!mesh.deaf);
    listen.setDeaf(mesh.deaf);
    later();
});
ui.camera.addEventListener('click', toggleCamera);
ui.settings.addEventListener('click', () => showSetup(!setup.shown));
ui.setupClose.addEventListener('click', () => showSetup(false));
ui.leave.addEventListener('click', leave);
ui.noticeClose.addEventListener('click', () => tell(''));
ui.noticeAllow.addEventListener('click', allow);
// A file let go beside the cards is not opened by the page.
for (const type of ['dragover', 'drop']) window.addEventListener(type, (e) => e.preventDefault());
window.addEventListener('beforeunload', () => mesh.close());

ui.name.value = settings.name;
if (!settings.name) ui.name.focus();
if (bro.menu) bro.menu.hide();
// Who is there is seen before joining once the network is allowed; opening Talk does not ask for it.
if (bro.app.permissions.granted.includes('net')) mesh.listen();
show();

/** For the page's test. */
export const app = { mesh, mic, people, chat, setup, join, leave };
