// main.js — the page and the keys. All that counts is in rules.js, played by a room: this computer's own, or a table that another one holds.
import { Room, join } from '/lib/together/room.js';
import { H, HIGH, SURGES, W, levelAt, partOf, surgeAt, tideOf } from './shore.js';
import { KEYS, ROLE, ROLES, SWELL, TIDES, seenBy, winner } from './rules.js';
import { ASK, TAKE, UNLAY, CLAMP, DARE, GO, HUSH, WITHOUT, LAND, READY, WISH, game, isMate, isStill } from './game.js';
import { createWallView } from './wallview.js';
import { spotsToBytes } from '/lib/together/commands.js';
import { createDraw } from './draw.js';
import { createStage } from './stage.js';
import { createSound } from './sound.js';
import { createBook } from './book.js';
import { createTips } from './tips.js';
import { createAmong } from './among.js';

import { PORT } from './port.js';
const $ = (id) => document.getElementById(id), view = $('view'), draw = createDraw(view), stage = await createStage($('shore')), sound = createSound();
const kept = { role: 0, all: 3, skill: 1, sea: 0, walls: 0, name: '', where: '', best: {}, book: {}, nights: 0, seen: [], ...JSON.parse(localStorage.getItem('low-water') ?? '{}') };
const KEY = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ' ': 'act', Shift: 'power', e: 'power' }, down = new Set();
const save = () => localStorage.setItem('low-water', JSON.stringify(kept)), own = () => new Room(game, { seed: Date.now() % 1e6, name: kept.name || 'You' });
const wall = createWallView({ land: (plan) => room.say([LAND, ...spotsToBytes(plan)]), ready: (on) => room.say([READY, on ? 1 : 0]), clamp: (place) => room.say([CLAMP, place]), dare: (times) => room.say([DARE, times]), hush: (on) => room.say([HUSH, on ? 1 : 0]), without: (seat) => room.say([WITHOUT, seat]), take: (on) => room.say([TAKE, on ? 1 : 0]), unlay: () => room.say([UNLAY]), sound: (kind) => sound.play(kind) }, kept.seen);
const book = createBook(kept.book, save);
const among = createAmong($('talk'), { note: (t) => { $('table').textContent = t; }, heard: (kind) => sound.play(kind), back: (seat, at) => wall.back(seat, at) });
let tips = createTips(kept.seen), room = own(), paused = false, surge = 0, nights = 0, told = 0, before = 0;

const wished = () => room.say([WISH, kept.all, kept.skill, kept.sea, kept.walls]);
/** The night as one's own side sees it; with one wall that is everybody. */
const mySide = (n) => n.players[room.seat]?.side ?? 0, seen = (n) => seenBy(n, mySide(n));
/** At a table the others are drawn gliding after where the game has them: a bad line then shows no jumps. Who is far off (swept home) is there at once. */
const glide = new Map();
function gliding(n, dt) {
    if (room.where === 'here' || n.phase === 'wall') { glide.clear(); return n; } const u = 1 - Math.exp(-dt / 0.05);
    return { ...n, players: n.players.map((p, i) => { if (i === room.seat || !p.here) { glide.delete(i); return p; } let g = glide.get(i); if (!g || Math.hypot(p.x - g.x, p.y - g.y) > 160) glide.set(i, g = { x: p.x, y: p.y }); g.x += (p.x - g.x) * u; g.y += (p.y - g.y) * u; return { ...p, x: g.x, y: g.y }; }) };
}
/** Who sits at the table, and whether they are out: the first page follows it. */
let shownFor = '', entering = false, overAt = 0; const at = () => JSON.stringify([room.where, room.who, room.state.on, room.state.night.over, room.state.wish]);
/** A row of buttons of which one is chosen. */
/** The buttons stay the same ones: a click on its way must not fall on nothing because somebody else at the table has just chosen. */
function choice(id, list, value, pick) { const box = $(id); while (box.children.length < list.length) { const b = document.createElement('button'); b.setAttribute('role', 'radio'); box.append(b); } list.forEach(([v, name], i) => { const b = box.children[i]; if (b.textContent !== name) b.textContent = name; b.setAttribute('aria-checked', String(value === v)); b.onclick = () => pick(v); }); }
let paged = false;                                    // opened over a night one is in
function menu() {
    $('read').textContent = `Your book: ${book.count} of ${book.of}`; const w = room.state.wish, wish = (o) => { Object.assign(kept, o); save(); wished(); if (room.where === 'here') room.once(); menu(); }, here = room.where === 'here' ? kept : w;
    choice('role', ROLES.map((r, i) => [i, r.name]), kept.role, (role) => { kept.role = role; save(); menu(); }); const r = ROLES[kept.role]; $('does').textContent = `${r.power}: ${r.does}.`;
    choice('mates', [1, 2, 3, 4].map((n) => [n, String(n)]), here.all, (all) => wish({ all })); choice('skill', [[0, 'new to it'], [1, 'steady'], [2, 'sharp']], here.skill, (skill) => wish({ skill })); choice('walls', [[0, 'one wall, all together'], [1, 'two walls: we against each other'], [2, 'two walls: we against the mates']], here.all > 1 ? here.walls : 0, (walls) => wish({ walls, all: Math.max(walls ? 2 : 1, here.all) })); choice('sea', [[0, 'calm at first, then it grows'], [1, 'strong'], [2, 'wild']], here.sea, (sea) => wish({ sea }));
    const people = room.who.filter(Boolean); $('table').textContent = room.where === 'here' ? $('table').textContent : !people.length ? 'Sitting down…' : `At the table: ${people.join(', ')}.${room.state.on && !room.state.night.over ? (paged ? ' The night goes on meanwhile: press Go out to go back in, or get up.' : ' The night has begun: press Go out and go along.') : ' Press Go out: it begins for everybody.'}`; shownFor = at(); $('join').textContent = room.where === 'here' ? 'Sit down' : 'Get up';
}
async function sit() {
    if (room.where !== 'here') { room.close(); room = own(); $('table').textContent = ''; menu(); return; }
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); save(); if (!kept.where) { $('table').textContent = 'Where? Give the name or address of the computer that holds the table.'; $('where').focus(); return; }
    const [host, port] = kept.where.split(':'); $('table').textContent = `Going to ${host}…`;
    try { room = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', onclose: (why, left) => { if (left?.state.on && !left.state.night.over) { room = left; among.at(room); among.welcome('The table is gone. The night goes on here, with mates for the others'); return; } room = own(); $('start').hidden = false; $('end').hidden = true; menu(); $('table').textContent = why; } }); nights = room.state.on ? room.state.nights : 0; entering = true; } catch (e) { $('table').textContent = `${e.message}.`; }
    menu();
}
/** Out onto the sand: a new night, or along with the one that is going on. */
function go() {
    sound.begin(); $('start').hidden = $('end').hidden = true; paused = false; view.focus(); const s = room.state; if (s.on && !s.night.over) return;
    if (room.where === 'here') wished(); room.say([GO]); told = s.nights;
}
/** When somebody last moved the pointer or pressed something here. Only while they do not may the others go on without them. */
let stirred = 0; for (const kind of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(kind, () => { stirred = performance.now(); }, { capture: true, passive: true });
const input = () => { let v = KEYS.here | kept.role << ROLE; if ($('start').hidden) { if (walling()) v |= (wall.busy ? KEYS.act : 0) | (performance.now() - stirred < 1000 ? KEYS.power : 0); else for (const k of down) v |= KEYS[k]; } return v; };
function finish(s) {
    const n = seen(s.night), key = `${s.wish.all} ${s.wish.sea}${n.other ? ` ${s.wish.walls}` : ''}`, total = n.wall.held, old = kept.best[key] ?? 0; told = s.nights; sound.quiet(); kept.nights++; kept.best[key] = Math.max(old, total); save();
    $('end').querySelector('h2').textContent = n.other ? `${{ [-1]: 'Even', [mySide(s.night)]: 'Your wall has it' }[winner(s.night)] ?? 'The other wall has it'}: ${n.lamps} lamps to ${n.theirs.lamps}${n.lamps === n.theirs.lamps ? `, ${n.wall.held} held back to ${n.theirs.wall.held}` : ''}.` : n.lamps > 0 ? (n.wall.last?.held ? `The grey one has turned away, and the wall stands: ${n.lamps} ${n.lamps === 1 ? 'lamp' : 'lamps'} burning.` : `The grey one broke through, but the wall stands: ${n.lamps} ${n.lamps === 1 ? 'lamp' : 'lamps'} burning, of the ${n.wall.found} it found.`) : `Dark after ${n.sums.length} tides.`;
    const row = (cells, tag = 'td') => { const tr = document.createElement('tr'); tr.append(...cells.map((c) => { const e = document.createElement(tag); e.textContent = c; return e; })); return tr; };
    $('end').querySelector('table').replaceChildren(row(['', 'brought in', 'best haul', 'laid in the wall', 'swept home'], 'th'), ...[...n.players.entries()].sort(([, a], [, b]) => (a.side !== n.side) - (b.side !== n.side)).flatMap(([i, p]) => (p.bank || p.here ? [row([`${n.other && p.side !== n.side ? 'Over there: ' : ''}${i === room.seat ? 'You' : room.who[i] || (among.gone(i) ? `${among.gone(i)} (left early)` : 'A mate')}, ${ROLES[p.role].name.toLowerCase()}`, p.bank, p.best, p.laid, p.wet])] : [])));
    $('best').textContent = `You held back ${total} of the sea. ${n.high > 1 ? `At its highest it came ${Math.round(SWELL * 100) * n.high}% heavier, because everything held. ` : ''}${old && total > old ? `Your best yet like this: before it was ${old}.` : old ? `Your best like this is ${old}.` : ''}`; book.hush(); const list = book.tonight; const fresh = list.filter((f) => f.fresh), known = list.filter((f) => !f.fresh), el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text }); $('tonight').replaceChildren(...(fresh.length ? [el('h3', `New in your book: ${fresh.length}`)] : []), ...fresh.map((f) => { const o = el('div', ''); o.append(el('b', `★ ${f.name}`), el('span', f.how)); return o; }), ...(known.length ? [el('p', `Again tonight: ${known.map((f) => f.name).join(', ')}`)] : [])); $('leave').hidden = room.where === 'here'; $('end').hidden = false; $('again').focus();
}
/** What is to be heard and shown of where the room has got to. */
function follow() {
    const s = room.state, n = s.night; if (s.nights !== nights) { nights = s.nights; book.begin(); if (s.on && !n.over) { $('end').hidden = true; if (room.where !== 'here') $('start').hidden = true; surge = 0; if ($('start').hidden) view.focus(); } else menu(); wall.clear(); }
    if (!s.on || paused) return; book.follow(s.marks.done[room.seat] ?? [], performance.now(), () => sound.play('post')); $('note').className = n.phase === 'wall' ? 'wall' : ''; if (n.over) { if (told !== s.nights && $('start').hidden) { overAt ||= performance.now(); if (performance.now() - overAt > (n.wall.storm && n.lamps > 0 ? 7000 : 1500)) finish(s); } return; } overAt = 0;
    sound.hear(seen(n), room.seat); if (n.phase === 'wall') { sound.water(0.12); return; } const t = tideOf(n.tide), part = partOf(n.tide, n.f), k = part === 'back' ? surgeAt(n.tide, n.f - t.ebb - t.slack) + 1 : 0; if (k > surge) sound.play('surge'); surge = k; sound.water(part === 'back' ? 0.1 + k * 0.2 / SURGES : 0.05 * levelAt(n.tide, n.f) / HIGH);
}
function frame(now) {
    const k = devicePixelRatio || 1, w = Math.round(innerWidth * k), h = Math.round(innerHeight * k); if (view.width !== w || view.height !== h) { view.width = w; view.height = h; }
    if (!paused) room.frame(input()); if (entering && room.who[room.seat]) { entering = false; if (!room.state.on && room.who.filter(Boolean).length === 1) wished(); if (room.state.on && !room.state.night.over) { go(); const n = seen(room.state.night); among.at(room); const others = room.who.filter((v, i) => v && i !== room.seat); among.welcome(`${others.length ? `With ${others.join(' and ')}. ` : ''}Tide ${n.tide} of ${TIDES}, ${n.lamps} lamps burn. You are the ${ROLES[kept.role].name}: ${n.phase === 'wall' ? 'help build, everybody lays from the same pieces' : 'run out, and be back before the sea is'}`); } } if (!$('start').hidden && room.where !== 'here' && at() !== shownFor) menu(); follow(); const s = room.state;
    const names = room.who.map((v, i) => v || (isMate(s, i) ? '' : v)), walling = s.on && s.night.phase === 'wall' && $('start').hidden, dt = Math.min(0.05, (now - before) / 1000 || 0); before = now;
    const night = gliding(seen(s.night), dt); stage.draw(walling && wall.peeking ? seenBy(night, 1 - night.side) : night, room.seat, paused ? 0 : dt, !walling); stage.resize(w, h, Math.min(w / W, h / H));
    if (walling) wall.draw(view.getContext('2d'), w, h, night, room.seat, names, s.night.players.some((p, i) => isMate(s, i) && p.side === mySide(s.night)) ? s.hush[mySide(s.night)] : -1, among.minds(night, room.seat), { still: s.people.map((_, i) => isStill(s, i)), off: s.calls.map((p) => p.away) });
    else draw(night, $('start').hidden ? room.seat : -1, names, $('start').hidden && s.on ? tips.look(night, room.seat) : null);
    among.at(room); if (walling && !wall.peeking) among.mind(wall.mind); $('talk').hidden = !among.company || !$('start').hidden || !$('end').hidden; $('talk').className = walling ? 'wall' : ''; if ($('start').hidden && s.on && !s.night.over) among.draw(view.getContext('2d'), w, h, night, room.seat, names);
    if (paused) { const g = view.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = `600 ${32 * k}px system-ui`; g.textAlign = 'center'; g.fillText('Paused. P goes on, M leaves.', w / 2, h / 2); }
    requestAnimationFrame(frame);
}
const spot = (e) => [e.clientX * (devicePixelRatio || 1), e.clientY * (devicePixelRatio || 1)], walling = () => room.state.on && room.state.night.phase === 'wall' && !room.state.night.over && !paused;
view.addEventListener('contextmenu', (e) => e.preventDefault());
view.addEventListener('pointerdown', (e) => { if (e.button === 2 && room.state.on && !room.state.night.over) { const [a, b] = spot(e), k = Math.min(view.width / W, view.height / H); among.point((a - (view.width - W * k) / 2) / k, (b - (view.height - H * k) / 2) / k); const x = (a - (view.width - W * k) / 2) / k / W, y = (b - (view.height - H * k) / 2) / k / H; if ($('start').hidden && !paused && x >= 0 && x <= 1 && y >= 0 && y <= 1 && !(walling() && wall.peeking)) room.say([ASK, Math.round(x * 255), Math.round(y * 255)]); } if (walling() && !e.button) wall.down(...spot(e)); }); addEventListener('pointermove', (e) => { if (walling()) wall.move(...spot(e)); }); addEventListener('pointerup', () => { if (walling()) wall.up(); });
addEventListener('keydown', (e) => {
    if (!$('book').hidden) { if (e.key === 'Escape') $('book').querySelector('button').click(); return; }
    if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') sit(); return; } const n = KEY[e.key] ?? KEY[e.key.toLowerCase()], out = $('start').hidden && $('end').hidden; if (out && n) { down.add(n); e.preventDefault(); }
    // Alone one can stop the sea. With others it goes on: the page to leave by opens over it.
    if (out && !e.repeat && (e.key === 'Escape' || e.key.toLowerCase() === 'p')) { down.clear(); if (room.where === 'here') { paused = !paused; if (paused) sound.quiet(); } else { $('start').hidden = false; paged = true; menu(); } }
    if (paused && e.key.toLowerCase() === 'm') { paused = false; room = own(); nights = 0; $('start').hidden = false; menu(); }
});
addEventListener('keyup', (e) => { const n = KEY[e.key] ?? KEY[e.key.toLowerCase()]; if (n) down.delete(n); });
addEventListener('blur', () => { down.clear(); if (room.where === 'here' && room.state.on && !room.state.night.over && $('start').hidden) { paused = true; sound.quiet(); } });
$('go').onclick = $('again').onclick = go; $('change').onclick = () => { $('end').hidden = true; $('start').hidden = false; menu(); }; $('join').onclick = sit; $('leave').onclick = () => { $('end').hidden = true; $('start').hidden = false; sit(); $('table').textContent = 'You got up. What you brought in stays with the wall. Good night!'; }; $('read').onclick = () => book.open(); $('book').querySelector('button').onclick = () => { $('book').hidden = true; $('read').focus(); }; $('tips').onclick = () => { kept.seen.length = 0; tips = createTips(kept.seen); wall.again(); save(); $('table').textContent = 'Everything will be explained again as it turns up.'; }; $('name').value = kept.name; $('where').value = kept.where;
wished(); room.once(); menu(); requestAnimationFrame(frame);
globalThis.page = { wall, among, get seen() { return kept.seen; }, get room() { return room; }, step(held) { room.once(held ?? input()); follow(); } };
