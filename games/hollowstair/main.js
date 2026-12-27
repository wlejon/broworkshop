// main.js — the page: whoever plays here sees the stair, moves creatures and says when to strike.
import { PIECES, numberOf, colourOf, kindOf, withPlan, sorted, find } from '/lib/together/table.js';
import { planToBytes } from '/lib/together/commands.js';
import { Draft } from '/lib/together/draft.js';
import { Room } from '/lib/together/room.js';
import { CHARMS, HABITS, KINDS, value, sunk } from '/app/beats.js';
import { game as rules, forecast, room as roomFor, LAY, READY, PICK, BACK, MATES, AGAIN, SEND, SWAP, BEAT } from '/app/rules.js';
import { Places } from '/app/places.js';
import { nameOf } from '/app/names.js';

const $ = (q) => document.querySelector(q);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const SHAPES = ['▲', '●', '■', '◆'];
const kept = { mates: 1, bank: 0, best: 0, runs: [], ...JSON.parse(localStorage.getItem('hollowstair') || '{}') };
const keep = () => localStorage.setItem('hollowstair', JSON.stringify(kept));

let room = null, s = null, me = 0, box = null, hold = null, sent = [], drawn = '', told = '', seenLog = 0;
const draft = new Draft({ remake: true }), places = new Places(), hint = new Set();

const pieces = Array.from({ length: PIECES }, (_, id) => {
    const e = el('div', 'piece c' + colourOf(id));
    e.innerHTML = numberOf(id) + '<i>' + SHAPES[colourOf(id)] + '</i>';
    e.dataset.id = id;
    e.hidden = true;
    document.body.appendChild(e);
    return e;
});
const cols = Array.from({ length: 9 }, (_, i) => { const c = el('div', 'col'); $('#stair').appendChild(c); const b = el('div', 'beat'); b.innerHTML = '<div class="n">' + (i + 1) + '</div><div class="does"></div><div class="ours"></div>'; $('#beats').appendChild(b); return { c, b }; });
const links = el('div'); $('#stair').appendChild(links);

// --- where things are ------------------------------------------------------------------------
function measure() {
    const left = 24, right = 226, top = 160, bottom = 118, w = innerWidth - left - right, h = innerHeight - top - bottom, col = w / 9;
    const rows = Math.max(7, places.rows), row = Math.min(h / rows, 96), p = Math.max(34, Math.min(row - 8, col * 0.46, 74));
    box = { left, top, w, h, col, row, p, rows };
    document.documentElement.style.setProperty('--p', p + 'px');
    Object.assign($('#stair').style, { left: left + 'px', top: top + 'px', width: w + 'px', height: h + 'px' });
    Object.assign($('#beats').style, { left: left + 'px', width: w + 'px' });
    cols.forEach(({ c, b }, i) => { for (const e of [c, b]) { e.style.left = i * col + 'px'; e.style.width = col + 'px'; } });
}
const spot = (cell) => [box.left + (cell.col - 0.5) * box.col - box.p / 2, box.top + (cell.row + 0.5) * box.row - box.p / 2];

const plans = () => [...draft.sets, ...sent.flatMap((o) => o.plan)];
function why(ids) {
    const numbers = new Set(ids.map(numberOf)), colours = new Set(ids.map(colourOf));
    if (ids.length < 3) return 'needs ' + (3 - ids.length) + ' more';
    if (numbers.size === 1) return 'one kind twice';
    if (colours.size === 1) return numbers.size < ids.length ? 'one number twice' : 'not in a row';
    return numbers.size < colours.size ? 'numbers differ' : 'kinds differ';
}

function draw(wish = null) {
    const sets = withPlan(s.table, plans()), was = places.rows;
    const spots = places.settle(sets.map((o) => o.ids), wish);
    if (places.rows !== was || !box) measure();
    const out = new Set(), mine = s.seats[me], acting = s.phase === 'act' && s.beat >= 1 && s.beat <= 9 ? s.beat : 0;
    links.textContent = '';
    for (const o of spots) {
        const open = !kindOf(o.ids), a = spot({ col: Math.min(...o.cells.map((c) => c.col)), row: o.row }), b = spot({ col: Math.max(...o.cells.map((c) => c.col)), row: o.row + o.high - 1 });
        const l = el('div', open ? 'link open' : 'link');
        Object.assign(l.style, { left: a[0] - box.left - 5 + 'px', top: a[1] - box.top - 4 + 'px', width: b[0] - a[0] + box.p + 10 + 'px', height: b[1] - a[1] + box.p + 8 + 'px' });
        if (open) l.appendChild(el('span', '', why(o.ids)));
        links.appendChild(l);
        for (const c of o.cells) { out.add(c.id); put(c.id, ...spot(c), { open, fresh: mine.fresh.includes(c.id), acts: acting === numberOf(c.id) }); }
    }
    const hand = mine.hand.filter((id) => !out.has(id)).sort((a, b) => colourOf(a) - colourOf(b) || numberOf(a) - numberOf(b));
    const w = Math.min(box.p + 10, (box.w - 10) / Math.max(1, hand.length));
    hand.forEach((id, k) => { out.add(id); put(id, box.left + box.w / 2 + (k - hand.length / 2) * w, innerHeight - box.p - 26, {}); });
    pieces.forEach((e, id) => { e.hidden = !out.has(id); });
    tell();
}
function put(id, x, y, how) {
    const e = pieces[id];
    if (!(hold && hold.moved && hold.id === id)) e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    e.classList.toggle('open', !!how.open); e.classList.toggle('fresh', !!how.fresh); e.classList.toggle('acts', !!how.acts); e.classList.toggle('shown', hint.has(id));
    e.classList.toggle('can', s.phase === 'spoils' && !s.seats[me].sent && !!s.table.find((t) => t.includes(id)));
}

const bar = (q, now, then, full) => { $(q + ' i').style.transform = `scaleX(${Math.max(0, Math.min(now, then)) / full})`; $(q + ' u').style.transform = `scaleX(${Math.max(0, now) / full})`; };
/** What is known of the turn: shown while one thinks, and as it happens. */
function tell() {
    const k = s.keeper, acting = s.phase === 'act', t = acting ? s.turn : forecast(s), b = acting ? t.beats[Math.min(s.beat, t.beats.length) - 1] : null;
    const life = acting ? (b ? b.life : k.life) : k.life, light = acting ? (b ? b.light : s.us.light) : s.us.light;
    const done = s.phase === 'spoils' || s.phase === 'fallen';
    bar('#keeper', done ? k.life : life, acting || done ? life : t.life, k.full);
    bar('#us', light, acting || done ? light : t.light, s.us.full);
    $('#light').textContent = acting || done || t.light === light ? light : light + ' → ' + t.light;
    $('#keeper b').textContent = nameOf(k.floor);
    $('#keeper span').textContent = acting || done || t.life === life ? life : life + ' → ' + t.life;
    $('#habits').textContent = k.habits.map((h) => HABITS[h].says).join('  ·  ') + (sunk(k) ? '  ·  The stair sinks: strikes +' + sunk(k) * 20 + '%' : '');
    $('#where').textContent = 'Floor ' + s.floor + (s.home.length ? '  ·  ' + s.home.reduce((n, o) => n + value(o), 0) + ' home' : '');
    cols.forEach(({ c, b: e }, i) => {
        const does = t.plan[i + 1], r = t.beats[i], d = e.children[1];
        c.classList.toggle('now', acting && s.beat === i + 1);
        d.textContent = '';
        if (does.strike) d.appendChild(r ? el('span', r.strike ? 'strike' : 'held', '⚔' + does.strike + (r.strike && r.strike !== does.strike ? '→' + r.strike : '')) : el('span', 'shell', '–'));
        if (does.shell) d.appendChild(el('span', 'shell', ' ⛨'));
        if (does.open) d.appendChild(el('span', 'open', ' ×2'));
        if (does.mend) d.appendChild(el('span', r && r.hit ? 'held' : 'strike', ' +' + does.mend));
        if (does.snatch) d.appendChild(el('span', r && r.guard ? 'held' : 'strike', ' ↩'));
        e.children[2].innerHTML = r ? [r.hit ? '<b>' + r.hit + '</b>' : '', r.guard ? '■' + r.guard : '', r.heal ? '+' + r.heal : '', r.mark ? '◆' + r.mark : ''].filter(Boolean).join(' ') : '';
    });
    const seats = $('#seats');
    seats.textContent = '';
    s.seats.forEach((p, i) => { if (!p.in) return; const d = el('div', p.ready || p.took ? 'ready' : ''); d.append(el('b', '', i === me ? 'You' : p.name), el('span', '', s.phase === 'plan' ? (p.ready ? 'ready' : p.hand.length + ' in hand') : s.phase === 'spoils' && p.took ? '✓' : '')); seats.appendChild(d); });
    const charms = $('#charms');
    if (charms.children.length !== s.charms.length) { charms.textContent = ''; for (const c of s.charms) { const d = el('div'); d.append(el('b', '', CHARMS[c].name), CHARMS[c].says); charms.appendChild(d); } }
    const n = s.table.length, most = roomFor(s);
    $('#room').textContent = n + ' of ' + most + ' sets';
    $('#room').classList.toggle('full', n >= most);
    const mine = s.seats[me];
    $('#ready').textContent = mine.ready ? 'Waiting' : t.won ? 'Strike and win' : 'Strike';
    $('#ready').classList.toggle('waits', mine.ready);
    $('#bag').classList.toggle('used', mine.swapped || !s.bag.length);
    $('#bag span').textContent = s.bag.length;
    $('#ready').disabled = s.phase !== 'plan';
    over();
}

function over() {
    const o = $('#over'), key = s.phase + s.floor + s.seats[me].took + s.seats[me].sent + s.runs;
    if (key === told) return;
    told = key;
    o.textContent = '';
    o.hidden = s.phase !== 'spoils' && s.phase !== 'fallen';
    if (s.phase === 'spoils') {
        o.append(el('h2', '', nameOf(s.floor) + ' gives way'));
        if (s.keeper.great) o.append(el('p', '', 'Everything that stood on the stair is home: ' + s.home.reduce((n, t) => n + value(t), 0)));
        const row = el('div', 'offer');
        s.seats[me].offer.forEach((c, i) => { const b = el('button', s.seats[me].took === c ? 'on' : ''); b.append(el('b', '', CHARMS[c].name), CHARMS[c].says); b.onclick = () => room.say([PICK, i]); row.appendChild(b); });
        o.append(row);
        if (!s.keeper.great && s.table.length > 1) o.append(el('p', '', s.seats[me].sent ? 'Your set is on its way home' : 'Click a set to send it home: safe for good, but it fights no more. Or keep it, and pick.'));
    }
    if (s.phase === 'fallen') {
        const e = s.ended;
        kept.runs.push({ at: Date.now(), ...e });
        keep();
        const b = el('button', 'go', 'Climb again');
        b.onclick = () => room.say([AGAIN]);
        o.append(el('h2', '', 'The light went out on floor ' + e.floor), el('p', '', s.home.reduce((n, t) => n + value(t), 0) + ' came home, ' + e.lost + ' stayed on the stair'), b, mates());
        b.focus();
    }
}
function mates() {
    const d = el('div', 'offer');
    for (const n of [0, 1, 2, 3]) { const b = el('button', kept.mates === n ? 'on' : '', n ? 'With ' + n : 'Alone'); b.style.width = 'auto'; b.onclick = () => { kept.mates = n; keep(); room.say([MATES, n]); for (const o of d.children) o.classList.toggle('on', o === b); }; d.appendChild(b); }
    return d;
}

// --- what one does ---------------------------------------------------------------------------
function note(text) { $('#note').textContent = text; clearTimeout(note.t); note.t = setTimeout(() => { $('#note').textContent = ''; }, 2600); }
function changed(wish) {
    hint.clear();
    for (let part; (part = draft.part(s.table, s.seats[me].hand));) {
        const after = withPlan(s.table, [...part, ...sent.flatMap((o) => o.plan)]).length;
        if (after > roomFor(s) && after > s.table.length) { note('The stair holds ' + roomFor(s) + ' sets: make two into one'); break; }
        room.say([LAY, ...planToBytes(part)]);
        sent.push({ plan: part, until: s.frame + 90 });
        draft.sets = draft.sets.filter((o) => !part.includes(o));
        draft.past = [];
    }
    draw(wish);
}
addEventListener('pointerdown', (ev) => {
    const e = ev.target.closest && ev.target.closest('.piece');
    if (!e || !s || ev.button) return;
    const id = +e.dataset.id, r = e.getBoundingClientRect();
    if (s.phase === 'spoils') { if (!s.seats[me].sent && s.table.some((t) => t.includes(id))) room.say([SEND, id]); return; }
    if (s.phase !== 'plan') return;
    hold = { id, x: ev.clientX, y: ev.clientY, dx: ev.clientX - r.left, dy: ev.clientY - r.top, moved: false };
    ev.preventDefault();
});
addEventListener('pointermove', (ev) => {
    if (!hold) return;
    if (!hold.moved && Math.hypot(ev.clientX - hold.x, ev.clientY - hold.y) < 5) return;
    hold.moved = true;
    pieces[hold.id].classList.add('held');
    pieces[hold.id].style.transform = `translate(${ev.clientX - hold.dx}px, ${ev.clientY - hold.dy}px)`;
});
addEventListener('pointerup', (ev) => {
    const h = hold;
    hold = null;
    if (!h) return;
    pieces[h.id].classList.remove('held');
    if (s.phase !== 'plan') { draw(); return; }
    const mine = s.seats[me], inPlan = draft.sets.some((o) => o.includes(h.id)), inHand = mine.hand.includes(h.id);
    if (!h.moved) { if (inHand && !inPlan) fits(h.id); return; }
    const cx = ev.clientX - h.dx + box.p / 2, cy = ev.clientY - h.dy + box.p / 2;
    const bag = $('#bag').getBoundingClientRect();
    if (inHand && !inPlan && cx < bag.right + 12 && cy > bag.top - 12) {
        if (mine.swapped) note('One swap a turn'); else room.say([SWAP, h.id]);
        draw();
        return;
    }
    if (cy > innerHeight - box.p - 44) {
        if (inPlan) draft.back([h.id], s.table);
        else if (mine.fresh.includes(h.id)) room.say([BACK, h.id]);
        else if (!inHand) note('Only what you laid this turn goes back to your hand');
        draw();
        return;
    }
    // The set it was dropped on: the nearest creature, or the row a run lies in.
    let near = null, least = box.p * 1.25;
    for (const o of places.at) {
        const others = o.cells.filter((c) => c.id !== h.id);
        for (const c of others) { const [x, y] = spot(c), d = Math.hypot(x + box.p / 2 - cx, y + box.p / 2 - cy); if (d < least) { least = d; near = c.id; } }
        if (!others.length) continue;
        const [x0, y0] = spot(others[0]), x1 = Math.max(...others.map((c) => spot(c)[0]));
        if (cx > x0 - box.col * 1.1 && cx < x1 + box.p + box.col * 1.1 && Math.abs(y0 + box.p / 2 - cy) < box.row * 0.42 && o.high === 1 && least > box.p) { least = box.p; near = others[0].id; }
    }
    draft.put([h.id], near, s.table);
    changed(Math.max(0, Math.round((cy - box.top) / box.row - 0.5)));
});
addEventListener('pointercancel', () => { if (hold) pieces[hold.id].classList.remove('held'); hold = null; draw(); });
/** A click on one in the hand: it goes where it fits, best for the turn. */
function fits(id) {
    let best = null, most = -Infinity;
    for (const t of withPlan(s.table, plans())) if (kindOf(t.ids) && kindOf([...t.ids, id])) {
        const f = forecast(s, s.table.map((o) => (o.includes(t.ids[0]) ? sorted([...t.ids, id]) : o))), v = f.dealt * 2 - f.taken * 3 + (f.won ? 999 : 0);
        if (v > most) { most = v; best = t.ids[0]; }
    }
    if (best === null) { note('It fits no set as they stand'); return; }
    draft.put([id], best, s.table);
    changed();
}
$('#ready').onclick = () => { if (draft.sets.length) { note('Some sets are not whole yet'); return; } room.say([READY, s.seats[me].ready ? 0 : 1]); };
addEventListener('keydown', (ev) => {
    if (ev.key === 'z') { draft.undo(); draft.follow(s.table, s.seats[me].hand); draw(); }
    if (ev.key === 'Escape') { draft.clear(); draw(); }
    if (ev.key === 'h' && s.phase === 'plan') { const got = find(s.table, s.seats[me].hand, { deep: 3, tries: 3000 }); hint.clear(); if (got) for (const id of got.plan.flat()) hint.add(id); else note('Nothing of your hand goes down just now'); draw(); }
});
addEventListener('resize', () => { measure(); draw(); });

/** Begins at the table of `r`, a Room or what join() gives. */
export function enter(r) {
    room = r; me = r.seat; s = r.state; draft.clear(); sent = []; places.at = []; told = drawn = '';
    measure();
    draw();
}
export function alone(seed = Date.now() % 1e9, mates_ = kept.mates) {
    const r = new Room(rules, { seed, name: 'You', kept: { bank: kept.bank, best: kept.best } });
    r.say([MATES, mates_]);
    enter(r);
}
function frame(now) {
    requestAnimationFrame(frame);
    if (!room) return;
    room.frame(0, now);
    s = room.state;
    const mine = s.seats[me];
    sent = sent.filter((o) => s.frame < o.until && o.plan.some((p) => !s.table.some((t) => t.length === p.length && p.every((id) => t.includes(id)))));
    const look = JSON.stringify([s.phase, s.floor, s.beat, s.table, mine.hand, mine.took, mine.sent, mine.swapped, s.seats.map((p) => [p.in, p.ready, p.took, p.hand.length]), sent.length, s.charms.length, s.us, s.keeper.life]);
    if (look === drawn) return;
    drawn = look;
    if (s.phase !== 'plan') draft.clear();
    draft.follow(s.table, mine.hand);
    if (draft.empty || s.phase !== 'plan') draw(); else changed();
    if (mine.bank !== kept.bank || mine.best !== kept.best) { kept.bank = mine.bank; kept.best = mine.best; keep(); }
}
requestAnimationFrame(frame);
alone();
export const view = { get room() { return room; }, get s() { return s; }, places, pieces, draft, spot, enter, alone, KINDS, BEAT };
