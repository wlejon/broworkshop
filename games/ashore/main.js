// main.js — the page and the keys. All that counts is in rules.js, played by a room: this computer's own, or a table that another one holds.
import { Room, join } from '/lib/together/room.js';
import { Talk } from '/lib/together/talk.js';
import { Comings } from '/lib/together/comings.js';
import { slider } from '/lib/together/sound.js';
import { GO, WISH, game, isMate } from './game.js';
import { H, KEYS, W } from './rules.js';
import { COLOURS, MARKS, createDraw, hintFor } from './draw.js';
import { createSound } from './sound.js';
import { PORT } from './port.js';
const $ = (id) => document.getElementById(id), view = $('view'), draw = createDraw(view);
const kept = { mates: 2, sea: 0, name: '', where: '', loud: 0.7, best: {}, done: { call: 0, pull: 0, home: 0 }, ...JSON.parse(localStorage.getItem('ashore') ?? '{}') }, save = () => localStorage.setItem('ashore', JSON.stringify(kept));
const sound = createSound(kept.loud), comings = new Comings({ goesOn: true }), down = new Set(); $('side').append(comings.box);
const KEY = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ' ': 'act', Shift: 'leap', e: 'leap' };
let room, talk = null, paused = false, before = 0, shown = '', ended = -1, heard = 0;

function at(r) {
    talk?.close(); room = r; heard = r.state.night.f; ended = r.state.night.over ? r.state.nights : -1; shown = '';
    talk = new Talk(r, { note: (t) => { $('note').textContent = t; }, how: 'Right click: point' }); $('side').append(talk.bar);
}
const own = () => at(new Room(game, { seed: Date.now() % 1e6, name: kept.name || 'You' }));
const wish = (o) => { Object.assign(kept, o); save(); room.say([WISH, kept.mates, kept.sea]); shown = ''; };
const playing = () => room.state.on && !room.state.night.over && $('start').hidden;

function choice(id, list, now, pick) { $(id).replaceChildren(...list.map(([v, label]) => { const b = document.createElement('button'); b.textContent = label; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(v === now)); b.className = v === now ? 'on' : ''; b.onclick = () => pick(v); return b; })); }
function menu() {
    const w = room.where === 'here' ? kept : room.state.wish, people = room.who.filter(Boolean).length || 1;
    choice('mates', [0, 1, 2, 3].filter((k) => people + k <= 4).map((k) => [k, String(k)]), Math.min(4 - people, w.mates), (mates) => wish({ mates })); choice('sea', [[0, '~ Calm'], [1, '≈ Strong'], [2, '≋ Wild']], w.sea, (sea) => wish({ sea }));
    $('go').textContent = room.state.on && !room.state.night.over ? 'Back  ▶' : 'Go out  ▶'; $('join').textContent = room.where === 'here' ? 'Sit down' : 'Get up'; $('best').textContent = kept.best[w.sea] ? `★ ${kept.best[w.sea]}` : '';
}
function go() { paused = false; $('start').hidden = $('end').hidden = true; if (!room.state.on || room.state.night.over) { if (room.where === 'here') room.say([WISH, kept.mates, kept.sea]); room.say([GO]); } view.focus(); }
async function sit() {
    if (room.where !== 'here') { room.close(); own(); $('note').textContent = ''; return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); save(); $('note').textContent = '…'; const [host, port] = kept.where.split(':');
    try { at(await join(game, { host: host || '127.0.0.1', port: +(port || PORT), name: kept.name || 'Somebody', onclose: (why, left) => { $('note').textContent = why; if (left) at(left); else own(); } })); $('note').textContent = ''; if (room.state.on && !room.state.night.over) go(); }
    catch (e) { $('note').textContent = String(e?.message ?? e); }
}
/** The end: how many lamps burn, who carried how many, who had it run aground. */
function finish(s) {
    const n = s.night; ended = s.nights; const all = n.over === 'all', best = n.score > (kept.best[n.sea] ?? 0); if (best) { kept.best[n.sea] = n.score; save(); }
    $('end').querySelector('h2').textContent = all ? 'All home!' : `${n.home} / ${n.all}`; $('end').className = all ? 'all' : ''; $('score').textContent = `${n.score}${best ? '  ★' : ''}`;
    $('who').replaceChildren(...n.players.flatMap((p, i) => { if (!p.here) return []; const tr = document.createElement('tr'); [[MARKS[i], ''], [room.who[i] || '⚙', ''], [`◍ ${p.home}`, 'Lamps brought home'], [`↯ ${p.ashore}`, 'Times it ran aground after this one']].forEach(([t, title]) => { const td = document.createElement('td'); td.textContent = t; td.title = title; td.style.color = COLOURS[i]; tr.append(td); }); return [tr]; }));
    $('end').hidden = false; $('again').focus();
}
const input = () => { let v = 0; if (playing()) for (const k of down) v |= KEYS[k]; return v; };
/** What one has done oneself needs no sign any more. */
function learn(n) { let more = false; for (const m of n.news) if (m.f > heard && m.seat === room.seat) { const k = { call: 'call', lamp: 'pull', home: 'home' }[m.kind]; if (k && kept.done[k] < 3) { kept.done[k]++; more = true; } } heard = n.f; if (more) save(); }
const point = { x: 0, y: 0 }, points = () => [0, 1, 2, 3].flatMap((seat) => { const q = room.who[seat] && talk.about(seat); return q && Number.isFinite(q.x) && Number.isFinite(q.y) ? [{ x: q.x, y: q.y, seat }] : []; });

function follow() {
    const s = room.state, n = s.night; learn(n); sound.look(n);
    if (s.on && n.over && ended !== s.nights) finish(s); if (s.on && !n.over && !$('end').hidden) { $('end').hidden = true; view.focus(); }
    const now = JSON.stringify([room.where, room.who, s.on, n.over, s.wish, kept.mates, kept.sea]); if (now !== shown) { shown = now; menu(); }
    const others = room.who.filter((v, i) => v && i !== room.seat).length; comings.look(n.players.map((p, i) => ({ on: !!room.who[i] || p.here, computer: !room.who[i], name: room.who[i], done: false })), room.seat, false); talk.among(others); $('side').hidden = room.where === 'here';
}
function frame(now) {
    const dt = Math.min(0.05, (now - before) / 1000 || 0), k = devicePixelRatio || 1, w = Math.round(innerWidth * k), h = Math.round(innerHeight * k); before = now;
    if (view.width !== w || view.height !== h) { view.width = w; view.height = h; } if (!paused) room.frame(input()); follow(); const n = room.state.night, out = $('start').hidden && $('end').hidden;
    draw(n, room.state.on ? room.seat : -1, w, h, paused ? 0 : dt, { names: room.who, mates: n.players.map((_, i) => isMate(room.state, i)), points: points(), hint: out ? hintFor(n, room.seat, kept.done) : '' });
    requestAnimationFrame(frame);
}
addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') sit(); return; }
    if (e.key === 'Escape' && playing()) { down.clear(); paused = room.where === 'here'; $('start').hidden = false; menu(); $('go').focus(); return; }
    const k = KEY[e.key] ?? KEY[e.key.toLowerCase()]; if (k && playing()) { down.add(k); e.preventDefault(); }
});
addEventListener('keyup', (e) => { const k = KEY[e.key] ?? KEY[e.key.toLowerCase()]; if (k) down.delete(k); });
addEventListener('blur', () => { down.clear(); if (room.where === 'here' && playing()) { paused = true; $('start').hidden = false; menu(); } });
view.addEventListener('contextmenu', (e) => { e.preventDefault(); const k = Math.min(innerWidth / W, innerHeight / H); point.x = Math.round((e.clientX - (innerWidth - W * k) / 2) / k); point.y = Math.round((e.clientY - (innerHeight - H * k) / 2) / k); talk.point({ ...point }); });
$('side').addEventListener('click', () => view.focus());
$('go').onclick = $('again').onclick = go; $('change').onclick = () => { $('end').hidden = true; $('start').hidden = false; }; $('join').onclick = sit; $('name').value = kept.name; $('where').value = kept.where; $('loud').append(slider(kept.loud, (v) => { kept.loud = v; save(); sound.loud(v); }, sound.try));
own(); requestAnimationFrame(frame);
globalThis.page = { get room() { return room; }, step(held) { room.once(held ?? input()); follow(); } };
