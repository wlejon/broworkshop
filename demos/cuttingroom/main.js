// Cutting Room: a film of many tracks, cut and heard as it is changed.

import { data } from '/lib/where.js';
import { boxAt, clipOf, end, lay, lengthOf, mediaOf, newId, nextCut, remove, setClips, setTrack, split, timecode, trackOf } from './edit.js';
import { farShore, FILES } from './farshore.js';
import { Player } from './player.js';
import { peaks, rows, thumb, Timeline } from './timeline.js';

const $ = (s) => document.querySelector(s), FPS = 30;
const past = [], future = [], sounds = new Map(), waves = new Map(), strips = new Map();
const player = new Player($('#screen'), sounds);
let film = { title: 'Untitled', fps: FPS, width: 1920, height: 1080, media: [], tracks: Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, kind: i < 3 ? 'v' : 'a', name: `${i < 3 ? 'Picture' : 'Sound'} ${i % 3 + 1}`, hue: [214, 34, 152][i % 3], gain: 1, clips: [] })) };
let picked = new Set(), held = null;

const app = {
    get film() { return film; }, get picked() { return picked; }, get lit() { return player.heard; }, strips, waves,
    frame: () => player.now(), seek: (f) => { player.seek(f); },
    pick(ids) { picked = new Set(ids); line.dirty = true; showClip(); },
    /** A changed film. Holding, as while something is dragged, it is one step to undo until told null. */
    change(label, next, holding) {
        if (label === null) { if (held && held !== film) { past.push(held); future.length = 0; } held = null; keep(); return; }
        if (next === film) return; if (holding) held ??= film; else { past.push(held ?? film); held = null; future.length = 0; }
        show(next); if (!holding) keep();
    },
};
const line = new Timeline($('#line'), app);

function show(next) {
    const heads = next.tracks.length !== film.tracks.length || next.tracks.some((t, i) => t.id !== film.tracks[i].id || t.mute !== film.tracks[i].mute || t.solo !== film.tracks[i].solo);
    film = next; player.film = film; line.dirty = true; for (const id of picked) if (!clipOf(film, id)) picked.delete(id);
    if (heads) showHeads(); $('#undo').disabled = !past.length && !held; $('#redo').disabled = !future.length; $('#long').textContent = timecode(lengthOf(film), FPS); showClip();
}
const step = (from, to) => { if (!from.length) return; to.push(film); show(from.pop()); keep(); };
const undo = () => step(past, future), redo = () => step(future, past);
let saving = 0;
const keep = () => { $('#undo').disabled = !past.length; $('#redo').disabled = !future.length; clearTimeout(saving); saving = setTimeout(() => { if (film.media.every((m) => !m.url.startsWith('blob:'))) localStorage.setItem('film', JSON.stringify(film)); }, 400); };

// ---- the tracks' heads -------------------------------------------------------
const meters = new Map();
function showHeads() {
    meters.clear();
    $('#heads').replaceChildren(...rows(film, line.h || 500).map(({ t, y, h }) => {
        const el = document.createElement('div'); el.className = 'head'; el.style.cssText = `top:${y}px;height:${h}px`;
        el.innerHTML = `<i style="background:hsl(${t.hue} 45% 55%)"></i><span></span><button data-do="mute" aria-pressed="${!!t.mute}" title="${t.kind === 'v' ? 'Hide' : 'Silence'}">${t.kind === 'v' ? 'H' : 'M'}</button><button data-do="solo" aria-pressed="${!!t.solo}" title="This alone">S</button>${t.kind === 'a' ? `<u style="background:hsl(${t.hue} 55% 60%)"></u>` : ''}`;
        el.querySelector('span').textContent = t.name; el.classList.toggle('off', !player.heard?.has(t.id));
        el.onclick = (e) => { const what = e.target.dataset?.do; if (what) app.change(what, setTrack(film, t.id, { [what]: !t[what] })); };
        if (t.kind === 'a') meters.set(t.id, { el: el.querySelector('u'), was: 0 }); return el;
    }));
}

// ---- the footage -------------------------------------------------------------
const worker = new Worker('strips_worker.js'), waiting = new Map(); let asked = 0;
worker.onmessage = async ({ data: r }) => {
    const { m, el } = waiting.get(r.id); waiting.delete(r.id); if (r.error) { console.warn(`${m.name}: ${r.error}`); return; }
    strips.set(m.id, { ...r, image: await createImageBitmap(new ImageData(r.data, r.width * r.across, r.height * r.down)) }); line.dirty = true;
    const s = strips.get(m.id); thumb(el.getContext('2d'), s, Math.floor(s.count / 3), 0, 0, 208, 117);
};
async function bring(m) {
    const el = document.createElement('div'); el.className = 'item'; el.draggable = true; el.dataset.media = m.id; el.innerHTML = '<canvas width="208" height="117"></canvas><span><b></b><time></time></span>';
    el.querySelector('b').textContent = m.name; el.querySelector('time').textContent = timecode(m.length, FPS).slice(0, 5); $('#media').append(el); const canvas = el.querySelector('canvas');
    el.ondragstart = (e) => { e.dataTransfer.setData('text/x-media', m.id); e.dataTransfer.effectAllowed = 'copy'; }; el.ondblclick = () => put(m, null, Math.round(player.now()));
    el.tabIndex = 0; el.setAttribute('role', 'button'); el.title = 'Drag it to a track; a double click, or Enter, lays it at the playhead'; el.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); el.ondblclick(); } };
    if (m.kind === 'v') { const id = ++asked; waiting.set(id, { m, el: canvas }); worker.postMessage({ id, path: m.path, seconds: m.length / FPS, height: 46 }); return; }
    const bytes = await (await fetch(m.url)).arrayBuffer(), buffer = await player.ac.decodeAudioData(bytes); sounds.set(m.id, buffer);
    const w = peaks(buffer); waves.set(m.id, w); line.dirty = true; const g = canvas.getContext('2d'); g.fillStyle = '#9fb0b5';
    for (let x = 0; x < 208; x++) { let v = 0; for (let i = Math.floor(x / 208 * w.data.length); i < (x + 1) / 208 * w.data.length; i++) v = Math.max(v, w.data[i]); const h = Math.max(1, v / (w.loud || 1) * 96); g.fillRect(x, 58 - h / 2, 1, h); }
}
/** Lays footage on a track (or the first of its kind that is free there) at a frame. */
function put(m, track, f) {
    const free = (t) => t.kind === m.kind && !t.clips.some((c) => c.start < f + m.length && end(c) > f); track = track?.kind === m.kind ? track : film.tracks.find(free) ?? film.tracks.find((t) => t.kind === m.kind);
    const clip = { id: newId(), media: m.id, start: f, in: 0, len: m.length, ...(m.kind === 'v' ? { box: [0, 0, 1, 1], look: [0.5, 0.5, 1] } : {}) };
    app.change('Lay', lay(film, [{ track: track.id, clip }])); app.pick([clip.id]);
}
const lengthOfFile = (url, kind) => new Promise((done, fail) => { const v = document.createElement(kind === 'v' ? 'video' : 'audio'); v.preload = 'metadata'; v.muted = true; v.onloadedmetadata = () => done({ seconds: v.duration, picture: v.videoWidth > 0 }); v.onerror = () => fail(new Error(v.error?.message ?? 'cannot be read')); v.src = url; });
async function add(files) {
    for (const f of files) {
        const url = f.path ?? URL.createObjectURL(f);
        try {
            const { seconds, picture } = await lengthOfFile(url, 'v'), m = { id: newId(), name: f.name.replace(/\.\w+$/, ''), kind: picture ? 'v' : 'a', path: f.path ?? url, url, length: Math.floor(seconds * FPS) };
            show({ ...film, media: [...film.media, m] }); await bring(m);
        } catch (e) { $('#pace').textContent = `${f.name}: ${e.message}`; }
    }
}
$('#add input').onchange = (e) => { add([...e.target.files]); e.target.value = ''; };
const lanes = $('#lanes');
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
    e.preventDefault(); if (e.dataTransfer.files.length) { add([...e.dataTransfer.files]); return; }
    const m = film.media.find((x) => x.id === e.dataTransfer.getData('text/x-media')), r = lanes.getBoundingClientRect(); if (!m || e.clientY < r.top || e.clientX < r.left) return;
    put(m, rows(film, line.h).find((o) => e.clientY - r.top >= o.y && e.clientY - r.top < o.y + o.h)?.t, Math.max(0, Math.round(line.at(e.clientX - r.left))));
});

// ---- the clip chosen ----------------------------------------------------------
const KNOBS = {
    v: [['Strength', 'gain', 0, 1, 1], ['Nearer', 'zoom', 1, 4, 1], ['Across', 'lx', 0, 1, 0.5], ['Down', 'ly', 0, 1, 0.5], ['Fade in', 'fadeIn', 0, 90, 0], ['Fade out', 'fadeOut', 0, 90, 0]],
    a: [['Loudness', 'gain', 0, 2, 1], ['Fade in', 'fadeIn', 0, 150, 0], ['Fade out', 'fadeOut', 0, 150, 0]],
};
const LOOK = { lx: 0, ly: 1, zoom: 2 };
const read = (c, k, d) => k in LOOK ? (c.look ?? [0.5, 0.5, 1])[LOOK[k]] : c[k] ?? d;
const say = (k, v) => k.startsWith('fade') ? `${(v / FPS).toFixed(1)} s` : k === 'zoom' ? `${v.toFixed(2)}×` : `${Math.round(v * 100)}%`;
let formOf = null;
function showClip() {
    const c = picked.size === 1 ? clipOf(film, [...picked][0]) : null, form = $('#clip'); form.hidden = !c; $('#none').hidden = !!c; $('#none').textContent = picked.size > 1 ? `${picked.size} clips` : 'Choose a clip'; $('#split').disabled = !lengthOf(film); $('#drop').disabled = $('#close').disabled = !picked.size;
    showBox(); if (!c) { formOf = null; return; }
    const t = trackOf(film, c.id), m = mediaOf(film, c);
    if (formOf !== c.id) {
        formOf = c.id; form.innerHTML = `<h2></h2><dl><dt>Starts</dt><dd></dd><dt>Lasts</dt><dd></dd><dt>From</dt><dd></dd></dl>${KNOBS[t.kind].map(([name, k, a, b]) => `<label>${name}<output></output><input type="range" name="${k}" min="${a}" max="${b}" step="${k.startsWith('fade') ? 1 : 0.005}"></label>`).join('')}`;
    }
    form.querySelector('h2').textContent = `${m.name}, ${t.name}`; [c.start, c.len, c.in].forEach((v, i) => { form.querySelectorAll('dd')[i].textContent = timecode(v, FPS); });
    for (const [, k, , , d] of KNOBS[t.kind]) { const el = form.elements[k], v = read(c, k, d); if (document.activeElement !== el || !held) el.value = v; el.previousElementSibling.textContent = say(k, v); }
}
$('#clip').oninput = (e) => { const k = e.target.name, v = e.target.valueAsNumber; app.change('Set', setClips(film, picked, (c) => k in LOOK ? { look: (c.look ?? [0.5, 0.5, 1]).map((x, i) => i === LOOK[k] ? v : x) } : { [k]: v }), true); };
$('#clip').onchange = () => app.change(null);

// The chosen window on the screen, to be moved and sized there.
const screen = $('#screen'), frame = $('#frame');
function showBox() {
    const c = picked.size === 1 ? clipOf(film, [...picked][0]) : null, f = player.now(), on = c?.box && !player.playing && c.start <= f && f < end(c); frame.hidden = !on; if (!on) return;
    const r = screen.getBoundingClientRect(), v = $('#view').getBoundingClientRect(), [x, y, w, h] = boxAt(c, f); frame.style.cssText = `left:${r.left - v.left + x * r.width}px;top:${r.top - v.top + y * r.height}px;width:${w * r.width}px;height:${h * r.height}px`;
}
screen.onpointerdown = (e) => {
    const r = screen.getBoundingClientRect(), px = (ev) => [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height], [x, y] = px(e), f = player.now();
    const mine = [...picked].map((id) => clipOf(film, id)).find((c) => c.box && c.start <= f && f < end(c)), near = mine && Math.hypot((mine.box[0] + mine.box[2] - x) * r.width, (mine.box[1] + mine.box[3] - y) * r.height) < 12;
    const hit = near ? mine : film.tracks.filter((t) => t.kind === 'v' && player.heard.has(t.id)).reverse().flatMap((t) => t.clips.filter((c) => c.start <= f && f < end(c))).find((c) => { const [a, b, w, h] = boxAt(c, f); return x >= a && x < a + w && y >= b && y < b + h; });
    if (!hit) { app.pick([]); return; } app.pick([hit.id]); screen.setPointerCapture(e.pointerId); const ids = new Set([hit.id]), box = hit.box, stick = (v) => { for (const g of [0, 0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1]) if (Math.abs(v - g) < 0.008) return g; return v; }; let moved = false;
    const go = (ev) => {
        const [a, b] = px(ev), dx = a - x, dy = b - y; if (!moved && Math.hypot(dx, dy) < 0.004) return; moved = true; const [bx, by, bw, bh] = box;
        app.change('Window', setClips(film, ids, { from: undefined, box: near ? [bx, by, Math.max(0.04, stick(bx + bw + dx) - bx), Math.max(0.04, stick(by + bh + dy) - by)] : [stick(bx + dx), stick(by + dy), bw, bh] }), true);
    };
    screen.addEventListener('pointermove', go); screen.addEventListener('pointerup', () => { screen.removeEventListener('pointermove', go); if (moved) app.change(null); }, { once: true });
};

// ---- the bar and the keys -------------------------------------------------------
const toggle = () => { if (player.playing) player.pause(); else player.play(); showPlay(); };
function showPlay() { $('#play').textContent = player.playing ? '⏸' : '▶'; navigator.mediaSession.playbackState = player.playing ? 'playing' : 'paused'; navigator.mediaSession.setPositionState({ duration: lengthOf(film) / FPS, position: Math.min(player.now(), lengthOf(film)) / FPS }); showBox(); }
const go = (f) => { player.seek(f); line.follow(player.frame); showBox(); };
const acts = {
    play: toggle, back: () => go(nextCut(film, Math.round(player.now()), -1)), on: () => go(nextCut(film, Math.round(player.now()), 1)),
    split: () => app.change('Split', split(film, Math.round(player.now()), picked)), drop: () => app.change('Delete', remove(film, picked)), close: () => app.change('Close up', remove(film, picked, true)),
    undo, redo, fit: () => line.fit(), write: save,
};
for (const [id, fn] of Object.entries(acts)) $(`#${id}`).onclick = (e) => { fn(); e.currentTarget.blur(); };
$('#zoom').oninput = (e) => { const lo = Math.log(line.w / (lengthOf(film) || 1)), hi = Math.log(48); line.zoom(Math.exp(lo + (hi - lo) * e.target.valueAsNumber) / line.per); };
addEventListener('keydown', (e) => {
    if (e.target.matches?.('input:not([type="range"])')) return; const cmd = e.metaKey || e.ctrlKey, f = Math.round(player.now()), k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const act = cmd ? { z: e.shiftKey ? redo : undo, a: () => app.pick(film.tracks.flatMap((t) => t.clips.map((c) => c.id))) }[k] : {
        ' ': toggle, k: () => player.playing && toggle(), l: () => !player.playing && toggle(), s: acts.split, f: acts.fit, Backspace: e.shiftKey ? acts.close : acts.drop, Delete: e.shiftKey ? acts.close : acts.drop, Escape: () => app.pick([]),
        ArrowLeft: () => go(f - (e.shiftKey ? FPS : 1)), ArrowRight: () => go(f + (e.shiftKey ? FPS : 1)), ArrowUp: acts.back, ArrowDown: acts.on, Home: () => go(0), End: () => go(lengthOf(film)), '+': () => line.zoom(1.4), '=': () => line.zoom(1.4), '-': () => line.zoom(1 / 1.4),
    }[k];
    if (act) { e.preventDefault(); act(); }
});
const ms = navigator.mediaSession; ms.setActionHandler('play', toggle); ms.setActionHandler('pause', toggle); ms.setActionHandler('seekto', (d) => go(d.seekTime * FPS)); ms.setActionHandler('previoustrack', acts.back); ms.setActionHandler('nexttrack', acts.on);

let stopping = null;
async function save() {
    if (stopping) { stopping.now = true; return; } if (!lengthOf(film)) return;
    const path = await bro.window.showSaveDialogAsync({ defaultPath: `${film.title}.webm`, filters: [{ name: 'WebM', extensions: ['webm'] }] }); if (!path) return;
    if (player.playing) toggle(); const me = stopping = { now: false }, { write } = await import('./export.js');
    try { const done = await write(film, sounds, path, (p) => { $('#write').textContent = `Stop, ${Math.round(p * 100)}%`; return me.now; }); $('#pace').textContent = done ? `Written: ${path}` : 'Stopped'; } catch (e) { $('#pace').textContent = `Not written: ${e.message}`; }
    stopping = null; $('#write').textContent = 'Export';
}

// ---- every frame ------------------------------------------------------------------
const levels = new Map(); let lastTime = '', quiet = true;
function tick() {
    requestAnimationFrame(tick);
    if (player.draw()) showPlay(); const f = player.now();
    if (player.playing && !line.held) line.follow(f);
    line.draw(); $('#head').style.transform = `translateX(${line.x(f)}px)`;
    const t = timecode(Math.max(0, f), FPS); if (t !== lastTime) { $('#time').textContent = lastTime = t; if (!player.playing) showBox(); }
    if (player.playing || !quiet) { player.levels(levels); quiet = true; for (const [id, m] of meters) { const v = Math.min(1, Math.sqrt(levels.get(id) ?? 0)); if (v > 0.004) quiet = false; if (Math.abs(v - m.was) > 0.004) { m.was = v; m.el.style.transform = `scaleX(${v.toFixed(3)})`; } } if (player.playing) quiet = false; }
}

async function open(next) {
    past.length = future.length = 0; next.media.forEach((m) => { m.url ??= m.path; }); $('#media').replaceChildren(); show(next); showHeads(); line.fitted = false; line.size(); document.title = next.title;
    ms.metadata = new MediaMetadata({ title: next.title, artist: 'Cutting Room' }); await Promise.all(next.media.map(bring)); $('#pace').textContent = '';
}
new ResizeObserver(() => { showHeads(); showBox(); }).observe(lanes);
const fitScreen = () => { const v = $('#view'), k = Math.min((v.clientWidth - 28) / film.width, (v.clientHeight - 28) / film.height); screen.style.width = `${Math.floor(film.width * k)}px`; screen.style.height = `${Math.floor(film.height * k)}px`; showBox(); };
new ResizeObserver(fitScreen).observe($('#view'));
const folder = data('cuttingroom'), here = (path) => { try { return require('fs').existsSync(path); } catch { return false; } };
show(film); showHeads(); requestAnimationFrame(tick);
async function resume() {
    const kept = localStorage.getItem('film'); let next = null;
    if (kept) { const k = JSON.parse(kept); if (k.media.length && k.media.every((m) => here(m.path))) next = k; }
    if (!next && here(`${folder}/winter.mp4`)) {
        const lengths = {}; await Promise.all([...FILES.v.map((n) => [n, 'v']), ...FILES.a.map((n) => [n, 'a'])].map(async ([n, k]) => { lengths[n] = (await lengthOfFile(`${folder}/${n}.${k === 'v' ? 'mp4' : 'flac'}`, k)).seconds; })); next = farShore(folder, lengths, FPS);
    }
    if (next) await open(next); else $('#pace').textContent = 'Add files, or drop them here';
}
// The film is made of files anywhere: until it may read them, it opens when asked to, so that the question comes with its reason.
let ready = Promise.resolve();
if (bro.app.permissions.undecided.includes('files')) {
    const b = document.createElement('button'); b.textContent = localStorage.getItem('film') ? 'Open the last film' : 'Open the sample film'; b.onclick = () => { ready = resume(); }; $('#pace').replaceChildren('Add files, or ', b);
} else ready = resume();
window.room = { app, player, line, ready, open, add };
