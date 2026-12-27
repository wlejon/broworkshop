// main.js — the page: one person's hands on the tower (rules.js, in a room of
// lib/together), seen through scene.js.
import { PIECES, colourOf, numberOf } from "/lib/together/table.js";
import { Room, join } from "/lib/together/room.js";
import { Talk } from "/lib/together/talk.js";
import { Comings } from "/lib/together/comings.js";
import { watchMoves } from "/lib/together/still.js";
import { Asking, firstOf, wishes } from "/lib/together/again.js";
import { game, now, waited, BUILD, BLOWS, OVER, OPS, GUSTS, GROUND } from "./rules.js";
import { goes } from "./tower.js";
import { BREAKS, Ledge, blown, falling, layout } from "./places.js";
import { createScene } from "./scene.js";
import { PORT } from "./port.js";

const $ = (id) => document.getElementById(id), canvas = $('stage');
const kept = { partners: 1, name: '', where: '', best: 0, ...JSON.parse(localStorage.getItem('gustwork') || '{}') }, keep = () => localStorage.setItem('gustwork', JSON.stringify(kept));
let room = null, talk = null, comings = null, asks = null, held = null, over = null, ledge = new Ledge(), shown = '', pointer = { x: -1, y: -1 }, lit = -1, run = -1, storm = 0, blow = 0;
/** So far into a gust what it has left is said. */
const TOLD = 215, moved = watchMoves(), spots = new Map(), from = new Map();
export const page = { get state() { return room && room.state; }, get room() { return room; }, get held() { return held; }, spots, eyeOf, drop: null };

const fit = () => { canvas.width = Math.max(640, innerWidth); canvas.height = Math.max(400, innerHeight); };
fit(); addEventListener('resize', fit);
const world = await createScene(canvas);
const live = () => room && (room.where === 'here' || room.seated), me = () => room.state.players[room.seat], may = () => live() && room.state.phase === BUILD && $('start').hidden;
const tell = (...bytes) => room.say(bytes);

// --- the eye -------------------------------------------------------------------------------------

const cam = { high: 6, eye: [0, 0, 20], at: [0, 0, 0], fov: 38 };
/** It stands back as far as the tower and the ledges need. */
function look(high, ease) {
    cam.high += (Math.max(6.2, high + 1.7) - cam.high) * ease;
    const lo = -3.55, mid = (cam.high + lo) / 2, back = Math.max((cam.high - lo) / 2, 7.4 * canvas.height / canvas.width) / Math.tan(cam.fov * Math.PI / 360) + 1.4;
    cam.at = [0.15, mid, 0]; cam.eye = [-back * 0.20, mid - back * 0.10, back * 0.975];
    world.scene.setCamera({ eye: cam.eye, target: cam.at, fov: cam.fov, near: 0.1, far: 2000 });
}
const minus = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v) => { const l = Math.hypot(...v); return v.map((k) => k / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function frameOf() { const f = unit(minus(cam.at, cam.eye)), r = unit(cross(f, [0, 1, 0])); return { f, r, u: cross(r, f), k: Math.tan(cam.fov * Math.PI / 360) }; }
/** Where a place of the world is on the page. */
function eyeOf(p) { const { f, r, u, k } = frameOf(), d = minus(p, cam.eye), z = dot(d, f), h = innerHeight / 2; return { x: innerWidth / 2 + dot(d, r) / z / k * h, y: h - dot(d, u) / z / k * h, size: h / z / k }; }
/** Where the pointer's ray meets the upright plane at `z`. */
function onPlane(x, y, z) { const { f, r, u, k } = frameOf(), h = innerHeight / 2, a = (x - innerWidth / 2) / h * k, b = (h - y) / h * k, d = f.map((v, i) => v + r[i] * a + u[i] * b), t = (z - cam.eye[2]) / d[2]; return [cam.eye[0] + d[0] * t, cam.eye[1] + d[1] * t]; }

// --- the hands -----------------------------------------------------------------------------------

/** The piece under the pointer: the nearest to the eye. */
function under(x, y) {
    let best = -1, near = 1e9;
    for (const [id, p] of spots) { const e = eyeOf([p.x, p.y, p.z + 0.38]); if (Math.abs(x - e.x) < e.size * 0.47 && Math.abs(y - e.y) < e.size * 0.5) { const far = cam.eye[2] - p.z; if (far < near) { near = far; best = id; } } }
    return best;
}
/** What letting go here would do with what is in hand: { to, above }, or null. */
function aim(x, y) {
    const s = room.state, rest = s.storeys.map((o) => ({ n: o.n, ids: o.ids.filter((id) => !held.ids.includes(id)) })).filter((o) => o.ids.length), { spans, high } = layout(rest), [px, py] = onPlane(x, y, 0);
    if (py < -0.25 || Math.abs(px) > 6.6) return held.whole ? null : { to: GROUND, above: false };
    // (A lantern set down on or under others of its number makes their pillar higher.)
    const same = (q) => q && !held.whole && q.ids.every((id) => numberOf(id) === numberOf(held.ids[0])) && goes(q.ids, held.ids[0]);
    if (!spans.length || py >= high) return { to: spans.length ? spans.at(-1).n : GROUND, above: !same(rest.at(-1)) };
    const k = spans.findIndex((o) => py < o.y1), o = spans[k], part = (py - o.y0) / (o.y1 - o.y0), edge = Math.min(0.24, 0.24 / (o.y1 - o.y0));
    if (!held.whole && part > edge && part < 1 - edge) {
        let have = rest[k].ids; if (held.ids.every((id) => { const ok = goes(have, id); have = [...have, id]; return ok; })) return { to: o.n, above: false };
    }
    for (const q of part > 0.5 ? [rest[k], rest[k + 1]] : [rest[k], rest[k - 1]]) if (same(q)) return { to: q.n, above: false };
    return part > 0.5 ? { to: o.n, above: true } : { to: k ? spans[k - 1].n : GROUND, above: true };
}
/** The tower as it would be if one let go now. */
function wouldBe(s) {
    if (!held || !held.moved || !over) return s.storeys;
    const list = s.storeys.map((o) => ({ n: o.n, ids: o.ids.filter((id) => !held.ids.includes(id)) })).filter((o) => o.ids.length);
    if (!over.above) { const o = list.find((q) => q.n === over.to); if (o) o.ids.push(...held.ids); return list; }
    list.splice(over.to === GROUND ? 0 : list.findIndex((o) => o.n === over.to) + 1, 0, { n: held.n || 255, ids: [...held.ids] });
    return list;
}
const storeyOf = (id) => room.state.storeys.find((o) => o.ids.includes(id));
function grab(id, whole, e) {
    const o = storeyOf(id);
    held = { ids: whole && o ? [...o.ids] : [id], n: o ? o.n : 0, whole: whole && !!o, moved: false, x: e.clientX, y: e.clientY }; over = null;
    if (e.pointerId !== undefined) canvas.setPointerCapture?.(e.pointerId);
}
function let_go() {
    const h = held; held = null; if (!h || !may()) return;
    if (!h.moved) {
        // A click: from the tower down to the ledge; from there to where it goes, or onto the top.
        const [id] = h.ids; if (h.whole) return;
        if (h.n) { tell(OPS.PUT, GROUND, 0, id); return; }
        const fits = room.state.storeys.filter((o) => goes(o.ids, id)), open = fits.find((o) => !layout([o]).spans[0].set) || null;
        if (open) tell(OPS.PUT, open.n, 0, id); else tell(OPS.PUT, room.state.storeys.at(-1)?.n ?? GROUND, 1, id);
        return;
    }
    if (!over) return;
    if (h.whole) tell(OPS.STOREY, h.n, over.to); else if (over.to !== h.n || over.above) tell(OPS.PUT, over.to, over.above ? 1 : 0, ...h.ids);
}
canvas.addEventListener('pointermove', (e) => {
    pointer = { x: e.clientX, y: e.clientY };
    if (held && !held.moved && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 6) held.moved = true;
    if (held && held.moved && may()) over = aim(e.clientX, e.clientY);
});
canvas.addEventListener('pointerdown', (e) => { pointer = { x: e.clientX, y: e.clientY }; if (!may()) return; const id = under(e.clientX, e.clientY); if (id >= 0) grab(id, e.button === 2 || e.shiftKey, e); });
addEventListener('pointerup', let_go);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
$('grip').addEventListener('pointerdown', (e) => { if (!may() || !grip) return; e.preventDefault(); grab(grip.ids[0], true, { clientX: e.clientX, clientY: e.clientY }); });
addEventListener('pointermove', (e) => { if (held && e.target !== canvas) { pointer = { x: e.clientX, y: e.clientY }; if (Math.hypot(e.clientX - held.x, e.clientY - held.y) > 6) held.moved = true; if (held.moved && may()) over = aim(e.clientX, e.clientY); } });
let grip = null;
const done = () => { if (may()) tell(OPS.DONE, me().done ? 0 : 1); }, undo = () => { if (may()) tell(OPS.UNDO); }, bet = () => { if (may()) tell(OPS.BET, room.state.bet ? 0 : 1); };
$('done').onclick = done; $('undo').onclick = undo; $('bet').onclick = bet;
addEventListener('keydown', (e) => { if (e.repeat || !$('start').hidden) return; const k = e.key.toLowerCase(); if (k === 'escape') held = null; if (k === 'z') undo(); if (k === 'b') bet(); if (k === 'enter') done(); });

// --- the picture ---------------------------------------------------------------------------------

/** Moves each lantern on toward where it belongs, and gives how high the tower is. */
function draw(s, dt) {
    const t = performance.now() / 1000, want = new Map(), blows = s.phase === BLOWS, last = s.last, ease = 1 - Math.exp(-dt * 13);
    let tower = layout(wouldBe(s)), bright = 0, sumX = 0;
    if (!blows) ledge.follow(s.yard);
    const check = s.phase === BUILD ? now(s, wouldBe(s)) : null, shaky = check ? check.falls : [], list = wouldBe(s), hard = Math.min(1, Math.abs(s.wind) / 18);
    storm += ((s.gust - 1) / (GUSTS - 1) - storm) * Math.min(1, dt * 0.4);
    const gust = blows ? Math.min(1, s.t / 45) * (s.t > 210 ? Math.max(0, 1 - (s.t - 210) / 70) : 1) : 0;
    blow += (Math.sign(s.wind) * (0.16 + 0.34 * hard + gust * (0.5 + 0.5 * hard)) - blow) * Math.min(1, dt * 3);
    if (blows) {
        const fall = falling(last, s.t), stood = layout(last.before.filter((o) => !last.falls.includes(o.n)));
        tower = { ...stood, high: Math.max(stood.high, s.t < TOLD ? layout(last.before).high : 0) };
        const lean = gust * 0.012 * Math.sign(s.wind) * (1 + 0.6 * Math.sin(t * 7));
        for (const [id, p] of stood.at) want.set(id, { x: p.x + lean * p.y, y: p.y, z: 0, roll: -lean, yaw: 0, burns: 1 + 0.25 * gust * Math.sin(t * 19 + id), at: 1 });
        for (const [id, p] of fall) want.set(id, s.t < BREAKS ? { ...p, x: p.x + lean * p.y * 1.6, roll: -lean * 1.6, at: 1 } : { ...p, at: 1 });
        for (const id of last.light) { if (!from.has(id)) from.set(id, { ...(spots.get(id) || { x: 0, y: -3, z: 3 }), id }); want.set(id, { ...blown(last, s.t, from.get(id)), at: 1 }); }
    } else {
        from.clear();
        for (const o of list) { const k = list.indexOf(o), wobbles = shaky.includes(k), set = tower.spans[k].set; for (const id of o.ids) { const p = tower.at.get(id), a = wobbles ? check.side * 0.022 * (1.1 + Math.sin(t * 5)) : 0; want.set(id, { x: p.x + a * p.y, y: p.y, z: 0, roll: -a, yaw: 0, burns: set ? (wobbles ? 0.75 + 0.25 * Math.sin(t * 11 + id) : 1) : 0.42 }); } }
        for (const id of s.yard) if (!want.has(id)) want.set(id, { ...ledge.at(id), roll: 0, burns: 0.40 });
        if (held && held.moved) held.ids.forEach((id, i) => { const p = want.get(id); if (over && tower.at.has(id)) { p.z = 0.35; p.burns = 1.15; } else { const [x, y] = onPlane(pointer.x, pointer.y, 2.6); want.set(id, { x: x + (i - (held.ids.length - 1) / 2) * 0.9, y, z: 2.6, roll: 0, yaw: 0, burns: 0.9 }); } });
        lit = held ? -1 : under(pointer.x, pointer.y); if (want.has(lit) && may()) { const p = want.get(lit); p.burns = Math.max(p.burns + 0.3, 0.85); p.z += 0.10; }
    }
    // (New ones come up out of the cloud, as lanterns do.)
    for (const [id, w] of want) {
        const p = spots.get(id);
        if (!p) { const r = (id * 0.618) % 1; spots.set(id, { x: w.x * 1.3, y: -8 - 5 * r, z: w.z + 3 + 2 * r, roll: 0, yaw: 0, burns: 0.8, born: t + 0.5 * r }); continue; }
        const e = w.at ? (s.t < 8 ? ease : 1) : p.born && t - p.born < 1.6 ? 1 - Math.exp(-dt * 3.2) : ease;
        for (const k of ['x', 'y', 'z', 'roll', 'yaw', 'burns']) p[k] += ((w[k] ?? 0) - p[k]) * e;
    }
    for (const id of [...spots.keys()]) if (!want.has(id)) spots.delete(id);
    for (let id = 0; id < PIECES; id++) { const p = spots.get(id); if (!p) { world.lanterns.away(id); continue; } world.lanterns.put(id, p.x, p.y, p.z, p.burns, { roll: p.roll, yaw: p.yaw }); }
    world.lanterns.show();
    for (const o of tower.spans) { bright += (o.to - o.from); sumX += (o.from + o.to) / 2 * (o.y1 - o.y0); }
    world.glow(Math.max(0.8, tower.high), tower.high ? sumX / tower.high : 0, tower.spans.length ? Math.min(1, 0.35 + bright / 22) : 0.12, 1 + 2 * storm + 3 * gust);
    world.wind(blow); world.storm.setShaderUniform('storm', 0.15 + 0.85 * storm);
    look(held ? cam.high - 1.7 : tower.high, 1 - Math.exp(-dt * 2.2));
    marks(s, tower, check, list);
}
/** What is said beside the thing it is about: how high it stands, where the weight comes down, a grip to take a storey by. */
function marks(s, tower, check, list) {
    const high = $('high'), top = eyeOf([tower.spans.length ? (tower.spans.at(-1).from + tower.spans.at(-1).to) / 2 : 0, tower.high, 0]);
    const n = check ? check.high : s.last && s.t > TOLD ? s.last.won : null, bets = check ? s.bet : s.last?.bet;
    high.hidden = n === null || s.phase === OVER || !tower.spans.length && s.phase === BUILD;
    if (n !== null) { high.textContent = check ? `${n}${bets ? ' ×2' : ''}` : `+${n}`; high.classList.toggle('won', !check); high.style.transform = `translate(${top.x}px, ${top.y - 12}px) translate(-50%, -100%)`; }
    // Where the load comes down on what bears it: the place nearest to giving way.
    const bar = $('bar'), worst = check && check.falls.length ? firstGives(list, s) : check && check.joints.length ? [...check.joints].sort((a, b) => slack(a) - slack(b))[0] : null;
    bar.hidden = !worst || s.phase !== BUILD;
    if (!bar.hidden) {
        // (tower.js counts columns from 1; the fifth stands in the middle.)
        const a = eyeOf([worst.from - 5, worst.base, 0.55]), b = eyeOf([worst.to - 5, worst.base, 0.55]), at = eyeOf([Math.max(worst.from - 1.4, Math.min(worst.to + 1.4, worst.load)) - 5, worst.base, 0.55]);
        bar.style.transform = `translate(${a.x}px, ${a.y}px)`; bar.style.width = `${Math.max(4, b.x - a.x)}px`; bar.classList.toggle('gives', !worst.ok);
        $('dot').style.transform = `translate(${at.x - a.x}px, 0) translate(-50%, -50%)${worst.ok ? '' : ' rotate(45deg)'}`;
    }
    const id = lit >= 0 && may() && !held ? lit : -1, o = id >= 0 ? storeyOf(id) : null; if (o) grip = o; else if (grip && (!s.storeys.some((q) => q.n === grip.n) || !$('grip').matches(':hover') && Math.hypot(pointer.x - gripAt.x, pointer.y - gripAt.y) > 90)) grip = null;
    const span = grip && tower.spans.find((q) => q.n === grip.n); $('grip').hidden = !span || !!held;
    if (span) { gripAt = eyeOf([span.from - 0.28, (span.y0 + span.y1) / 2, 0.4]); $('grip').style.transform = `translate(${gripAt.x}px, ${gripAt.y}px) translate(-50%, -50%)`; }
}
let gripAt = { x: 0, y: 0 };
const slack = (j) => Math.min(j.load - j.from, j.to - j.load);
/** The lowest place that gives way, as the tower stands before anything has fallen. */
function firstGives(list, s) { return now(s, list).broken; }

/** What the page says besides: whose turn, the wind, what was won. */
const CHEVRON = '<svg viewBox="0 0 12 16"><path d="M3 2l6 6-6 6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function signs(s) {
    const p = me(), all = s.players.filter((o) => o.on), told = s.phase !== BLOWS || s.t > TOLD, course = told ? s.course : s.course.slice(0, -1), key = JSON.stringify([s.phase, told, s.runs, s.gust, s.wind, s.bet, s.sum, p.done, s.back.at(-1)?.by === room.seat, s.course, all.map((o) => [o.i, o.name, o.computer, o.done, o.away, !!o.next])]);
    if (key === shown) return; shown = key;
    if (run !== s.runs) { run = s.runs; ledge = new Ledge(); $('start').hidden = true; }
    const n = Math.max(1, Math.round(Math.abs(s.wind) / 3)); $('wind').innerHTML = CHEVRON.repeat(n); $('wind').classList.toggle('left', s.wind < 0); $('wind').title = 'The next gust: how hard, and from where';
    $('course').replaceChildren(...Array.from({ length: GUSTS }, (_, i) => { const d = document.createElement('div'), c = course[i]; d.className = c ? (c.won ? 'been' : 'been lost') : i === course.length && s.phase !== OVER ? 'now' : ''; d.style.height = `${c ? 6 + 3 * Math.min(14, c.high) : 6}px`; d.title = c ? `${c.won}` : ''; return d; }));
    $('sum').textContent = course.reduce((n, c) => n + c.won, 0);
    $('acts').hidden = s.phase !== BUILD; $('done').classList.toggle('on', p.done); $('bet').classList.toggle('on', !!s.bet); $('undo').disabled = !s.back.length || s.back.at(-1).by !== room.seat;
    $('who').replaceChildren(...(all.length > 1 ? all.map((o) => { const d = document.createElement('div'); d.className = `${o.done || o.computer ? 'ready' : ''}${o.i === room.seat ? ' me' : ''}`; d.textContent = `${o.i === room.seat ? 'You' : o.name}${o.computer ? ' ⚙' : ''}`; return d; }) : []));
    $('over').hidden = s.phase !== OVER || !$('start').hidden;
    if (s.phase === OVER) {
        const first = s.sum > kept.best; if (first) { kept.best = s.sum; keep(); }
        $('total').textContent = s.sum; $('best').textContent = first ? '★' : `★ ${kept.best}`;
        $('heights').replaceChildren(...s.course.map((c) => { const d = document.createElement('div'); d.className = c.won ? '' : 'lost'; d.style.height = `${8 * Math.max(0.5, c.high)}px`; d.textContent = c.won; return d; }));
        const people = s.players.filter((o) => o.on && !o.computer); $('waits').textContent = people.length > 1 ? wishes(firstOf(s, people), p, people.filter((o) => !o.next).map((o) => o.name).join(', '), 'again') : '';
    }
}

// --- the table -----------------------------------------------------------------------------------

function enter(r) {
    room = r; shown = ''; spots.clear(); run = -1; talk?.close(); $('side').replaceChildren();
    comings = new Comings({ goesOn: true, without: (seat) => tell(OPS.WITHOUT, seat) }); asks = new Asking((how) => tell(OPS.WISH, how));
    $('side').append(comings.box, asks.box);
    if (r.where !== 'here') { talk = new Talk(r, { onpoint: () => {} }); $('side').append(talk.bar); } else talk = null;
    $('start').hidden = true;
}
const alone = () => { if (room && room.where !== 'here') { tell(OPS.RUN, kept.partners); return; } room?.close(); const r = new Room(game, { seed: Date.now() % 1e9, name: kept.name || 'You' }); enter(r); if (kept.partners !== 1) r.say([OPS.RUN, kept.partners]); };
$('go').onclick = () => { kept.name = $('name').value.trim(); keep(); alone(); };
$('again').onclick = () => tell(OPS.RUN, kept.partners);
$('on').onclick = () => { $('start').hidden = true; shown = ''; };
for (const id of ['out', 'back']) $(id).onclick = () => { $('start').hidden = false; $('on').hidden = !room || room.state.phase === OVER; $('go').classList.toggle('main', $('on').hidden); shown = ''; $('over').hidden = true; };
$('join').onclick = async () => {
    kept.name = $('name').value.trim(); kept.where = $('where').value.trim(); keep();
    const [host, port] = kept.where.split(':'); if (!host) { $('where').focus(); return; }
    $('says').textContent = '…';
    try {
        const r = await join(game, { host, port: +port || PORT, name: kept.name || 'Somebody', onclose: (why, left) => { if (left) enter(left); else { room = null; $('start').hidden = false; $('on').hidden = true; } $('says').textContent = why || ''; } });
        room?.close(); enter(r); $('says').textContent = '';
    } catch (e) { $('says').textContent = e.message; }
};
for (const b of $('mates').children) if (b.dataset.v) { const show = () => { for (const o of $('mates').children) o.classList.toggle('on', +o.dataset.v === kept.partners); }; b.onclick = () => { kept.partners = +b.dataset.v; keep(); show(); }; show(); }
$('name').value = kept.name; $('where').value = kept.where;

/** Behind the first page: a tower somebody built. */
const waiting = game.begin(41), piece = (n, kind, copy = 0) => copy * 36 + kind * 9 + n - 1; waiting.wind = -8; waiting.gust = 4;
waiting.storeys = [[[4, 0], [5, 0], [6, 0], [7, 0], [8, 0], [9, 0]], [[5, 2], [6, 2], [7, 2], [8, 2]], [[7, 1], [7, 0, 1], [7, 3]], [[5, 3], [6, 3], [7, 3, 1]], [[6, 2, 1], [6, 0, 1], [6, 1]]].map((o, i) => ({ n: i + 1, ids: o.map((p) => piece(...p)) }));
waiting.yard = waiting.yard.filter((id) => !waiting.storeys.some((o) => o.ids.includes(id))).slice(0, 7);
let before = performance.now();
function frame(t) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - before) / 1000); before = t;
    if (room) room.frame(moved() ? 1 : 0);
    const s = live() ? room.state : null;
    if (!s) { draw(waiting, dt); for (const id of ['high', 'bar', 'grip']) $(id).hidden = true; $('hud').hidden = true; return; }
    $('hud').hidden = !$('start').hidden;
    draw(s, dt); signs(s);
    if (room.where !== 'here') { comings.look(s.players, room.seat, s.phase === BUILD && waited(s).length > 1); talk.among(comings.others); asks.look(s, s.players.filter((p) => p.on && !p.computer), me(), s.phase === OVER, () => 'a new tower'); }
}
globalThis.gustwork = page; requestAnimationFrame(frame);
