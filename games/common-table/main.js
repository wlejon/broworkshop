// main.js — the page: pieces that can be dragged, and a round going on.
import { PIECES, numberOf, colourOf, kindOf, sorted, strays, withPlan, find } from '/lib/together/table.js';
import { begin, step, lay, held, pace, TICKS } from '/app/rules.js';
import { Draft } from '/lib/together/draft.js';
import { Places } from '/app/places.js';
import { play } from '/app/sounds.js';

const $ = (q) => document.querySelector(q);
const COLOURS = ['#ffd479', '#8fc9ff', '#f3a6d8', '#a8e08c'], SHAPES = ['▲', '●', '■', '◆'], NAMES = ['You', 'Brann', 'Isolde', 'Tam'];
const ROWS = 6, YOU = 0;
const kept = { mode: 'race', with: '1', level: 'easy', long: '180', runs: [], ...JSON.parse(localStorage.getItem('common-table') || '{}') };
const keep = () => localStorage.setItem('common-table', JSON.stringify(kept));

let s = null, places = null, unit = 44, hold = null, shownUntil = 0, handOrder = [];
const draft = new Draft(), picked = new Set(), fresh = new Map(), hint = new Set();

const notes = document.createElement('div');
notes.id = 'notes';
document.body.appendChild(notes);
const pieces = Array.from({ length: PIECES }, (_, id) => {
    const el = document.createElement('div');
    el.className = 'piece c' + colourOf(id);
    el.innerHTML = numberOf(id) + '<i>' + SHAPES[colourOf(id)] + '</i>';
    el.dataset.id = id;
    el.hidden = true;
    document.body.appendChild(el);
    return el;
});

// --- where things are ------------------------------------------------------------------------
function measure() {
    const r = $('#table').getBoundingClientRect();
    unit = Math.max(26, Math.min(r.width / 29, (r.height - 40) / (ROWS * 1.55)));
    document.documentElement.style.setProperty('--u', unit + 'px');
}
const rowHigh = () => ($('#table').getBoundingClientRect().height - 34) / ROWS;
function pointOnTable(x, row) {
    const r = $('#table').getBoundingClientRect();
    return [r.left + (r.width - places.wide * unit) / 2 + x * unit, r.top + 12 + row * rowHigh()];
}
function spotAt(px, py) {
    const [x0, y0] = pointOnTable(0, 0);
    return { x: Math.max(0, Math.round((px - x0) / unit * 2) / 2), row: Math.max(0, Math.min(ROWS - 1, Math.round((py - y0) / rowHigh()))) };
}

function draw(wish = null) {
    if (!s) return;
    const sets = withPlan(s.table, draft.sets), spots = places.settle(sets.map((o) => o.ids), wish);
    const own = new Set(s.seats[YOU].hand), out = new Set(), theirs = new Map(), now = performance.now();
    s.seats.forEach((p, i) => { if (p.plan) for (const id of p.plan.flat()) theirs.set(id, i); });
    notes.textContent = '';
    spots.forEach((spot, j) => {
        if (!kindOf(sets[j].ids)) {
            const [x, y] = pointOnTable(spot.x, spot.row), n = document.createElement('span');
            n.textContent = why(sets[j].ids);
            n.style.transform = `translate(${x}px, ${y + unit * 1.36}px)`;
            notes.appendChild(n);
        }
        const open = !kindOf(sets[j].ids), odd = open ? strays(sets[j].ids) : [];
        spot.ids.forEach((id, k) => {
            out.add(id);
            const [x, y] = pointOnTable(spot.x + k, spot.row);
            put(id, x, y, { open, stray: odd.includes(id), theirs: theirs.has(id) && theirs.get(id), fresh: fresh.has(id) && fresh.get(id).until > now && fresh.get(id).who });
        });
    });
    handOrder = sorted([...own].filter((id) => !out.has(id))).sort((a, b) => colourOf(a) - colourOf(b) || numberOf(a) - numberOf(b));
    const r = $('#hand').getBoundingClientRect(), long = handOrder.length, w = Math.min(unit * 1.12, (r.width - 20) / Math.max(1, long));
    handOrder.forEach((id, k) => { out.add(id); put(id, r.left + r.width / 2 + (k - long / 2) * w, r.top + unit * 0.45, {}); });
    pieces.forEach((el, id) => { el.hidden = !out.has(id); });
}
function put(id, x, y, how) {
    const el = pieces[id];
    if (!hold || !hold.moved || !hold.ids.includes(id)) el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    const mark = (name, on) => el.classList.toggle(name, on);
    mark('open', !!how.open); mark('stray', !!how.stray); mark('picked', picked.has(id)); mark('shown', hint.has(id));
    mark('theirs', typeof how.theirs === 'number'); mark('fresh', typeof how.fresh === 'number');
    const who = typeof how.fresh === 'number' ? how.fresh : how.theirs;
    if (typeof who === 'number') el.style.setProperty('--w', COLOURS[who]);
}

// --- what one does ---------------------------------------------------------------------------
/** Whatever is whole lands by itself, set by set: nothing is lost by it, since what lies can be remade. */
function changed(wish) {
    hint.clear();
    for (let part; !s.over && (part = draft.part(s.table, s.seats[YOU].hand));) {
        if (!lay(s, YOU, part).ok) break;
        draft.sets = draft.sets.filter((o) => !part.includes(o));
        draft.past = [];
        draft.follow(s.table, s.seats[YOU].hand);
        picked.clear();
        news();
    }
    draw(wish);
    seats();
}
/** In few words, why three or more pieces are no set. */
function why(ids) {
    const numbers = new Set(ids.map(numberOf)), colours = new Set(ids.map(colourOf));
    if (ids.length < 3) return 'needs ' + (3 - ids.length) + ' more';
    if (numbers.size === 1) return 'one colour twice';
    if (colours.size === 1) return numbers.size < ids.length ? 'one number twice' : 'not in a row';
    return numbers.size < colours.size ? 'numbers differ' : 'colours differ';
}
/** Puts one of the hand where it fits as things lie. */
function fits(id) {
    const to = withPlan(s.table, draft.sets).find((o) => kindOf(o.ids) && kindOf([...o.ids, id]));
    if (to) { draft.put([id], to.ids[0], s.table); play('touch'); changed(); return; }
    pieces[id].classList.remove('no');
    void pieces[id].offsetWidth;
    pieces[id].classList.add('no');
}

addEventListener('pointerdown', (ev) => {
    const el = ev.target.closest && ev.target.closest('.piece');
    if (!el || !s || s.over || ev.button) return;
    const id = +el.dataset.id;
    if (ev.shiftKey) { if (!picked.delete(id)) picked.add(id); draw(); return; }
    const ids = picked.has(id) ? sorted([...picked]) : [id];
    if (!picked.has(id)) picked.clear();
    const r = el.getBoundingClientRect();
    hold = { id, ids, x: ev.clientX, y: ev.clientY, dx: ev.clientX - r.left, dy: ev.clientY - r.top, moved: false };
    ev.preventDefault();
});
addEventListener('pointermove', (ev) => {
    if (!hold) return;
    if (!hold.moved && Math.hypot(ev.clientX - hold.x, ev.clientY - hold.y) < 5) return;
    if (!hold.moved) { hold.moved = true; play('touch'); for (const id of hold.ids) pieces[id].classList.add('held'); }
    hold.ids.forEach((id, k) => { pieces[id].style.transform = `translate(${ev.clientX - hold.dx + (k - hold.ids.indexOf(hold.id)) * unit}px, ${ev.clientY - hold.dy}px)`; });
});
function letGo() {
    const h = hold;
    hold = null;
    if (h) for (const id of h.ids) pieces[id].classList.remove('held');
    return h;
}
addEventListener('pointerup', (ev) => {
    const h = letGo();
    if (!h || !s || s.over) return;
    if (!h.moved) { if (s.seats[YOU].hand.includes(h.id) && !draft.sets.flat().includes(h.id)) fits(h.id); return; }
    const cx = ev.clientX - h.dx + unit / 2, cy = ev.clientY - h.dy + unit * 0.66, moving = new Set(h.ids);
    if (cy > $('#hand').getBoundingClientRect().top) draft.back(h.ids, s.table);
    else {
        let near = null, least = unit * 1.15;
        for (const spot of places.at) for (let k = 0; k < spot.ids.length; k++) {
            if (moving.has(spot.ids[k])) continue;
            const [x, y] = pointOnTable(spot.x + k, spot.row), d = Math.hypot(x + unit / 2 - cx, (y + unit * 0.66 - cy) * 0.8);
            if (d < least) { least = d; near = spot.ids[k]; }
        }
        draft.put(h.ids, near, s.table);
    }
    picked.clear();
    play('touch');
    changed(spotAt(ev.clientX - h.dx, ev.clientY - h.dy));
});
addEventListener('pointercancel', () => { letGo(); draw(); });
addEventListener('keydown', (ev) => {
    if (!$('#start').hidden) { if (ev.key === 'Enter' && ev.target.tagName !== 'BUTTON') start(); return; }
    if (ev.key === 'z' || ev.key === 'Z') { draft.undo(); draft.follow(s.table, s.seats[YOU].hand); draw(); }
    if (ev.key === 'Escape') { letGo(); draft.clear(); picked.clear(); draw(); }
    if (ev.key === 'h' || ev.key === 'H') {
        const got = find(s.table, s.seats[YOU].hand, { deep: 3, tries: 4000 });
        hint.clear();
        if (got) for (const id of got.plan.flat()) hint.add(id);
        s.seats[YOU].hints = (s.seats[YOU].hints || 0) + 1;
        say(got ? '' : 'Nothing goes down just now');
        draw();
    }
});

// --- the round -------------------------------------------------------------------------------
function say(text, long = 2500) { $('#say').textContent = text; shownUntil = performance.now() + long; }

function news() {
    for (const n of s.news.splice(0)) {
        for (const id of n.laid) fresh.set(id, { who: n.who, until: performance.now() + 1400 });
        play('land', n.moved);
        if (n.moved >= 3) say(NAMES[n.who] + (n.who === YOU ? ' remade ' : ' remade ') + n.moved + ' pieces');
    }
}

function seats() {
    const box = $('#seats');
    while (box.children.length < s.seats.length) { const d = document.createElement('div'); d.className = 'seat'; d.innerHTML = '<b></b><span class="n"></span><span class="t"></span>'; box.appendChild(d); }
    while (box.children.length > s.seats.length) box.lastChild.remove();
    s.seats.forEach((p, i) => {
        const d = box.children[i];
        d.style.setProperty('--c', COLOURS[i]);
        d.classList.toggle('near', p.hand.length <= 2);
        d.children[0].textContent = p.name;
        d.children[1].textContent = p.hand.length;
        d.children[2].textContent = p.plan ? 'has something' : 'in hand';
    });
}

function start(seed = Date.now() % 1e9) {
    const n = +kept.with;
    s = begin(seed, NAMES.slice(0, n + 1).map((name, i) => (i ? { name, level: kept.level } : { name })), kept.mode, +kept.long);
    measure();
    places = new Places(29, ROWS);
    draft.clear(); picked.clear(); fresh.clear(); hint.clear();
    $('#start').hidden = true;
    say('');
    seats();
    draw();
}

function over() {
    play('bell');
    letGo(); draft.clear(); picked.clear(); draw(); seats();
    const best = Math.min(...s.seats.map((p) => p.points)), all = s.seats.reduce((n, p) => n + p.points, 0);
    kept.runs.push({ at: Date.now(), mode: s.mode, level: kept.level, long: +kept.long, seconds: Math.round(s.tick / TICKS), why: s.over, hints: s.seats[YOU].hints || 0, seats: s.seats.map((p) => ({ name: p.name, points: p.points, laid: p.laid, best: p.best })) });
    keep();
    $('#start h1').textContent = s.mode === 'together' ? (all ? all + ' left at the bell' : 'All empty, ' + Math.round((s.round - s.tick) / TICKS) + ' seconds to spare')
        : s.over === 'out' ? (s.seats[YOU].points ? s.seats.find((p) => !p.hand.length).name + ' is out first' : 'You are out first!') : s.seats[YOU].points === best ? 'The bell: you hold the least' : 'The bell: ' + s.seats.find((p) => p.points === best).name + ' holds the least';
    const box = $('#result');
    box.textContent = '';
    s.seats.forEach((p, i) => {
        const d = document.createElement('div');
        d.style.setProperty('--c', COLOURS[i]);
        d.innerHTML = '<b></b><strong></strong><span></span>';
        d.children[0].textContent = p.name;
        d.children[1].textContent = p.points;
        d.children[2].textContent = p.laid + ' laid' + (p.best ? ', best remake ' + p.best : '');
        box.appendChild(d);
    });
    $('#go').textContent = 'Again';
    setTimeout(() => { $('#start').hidden = false; $('#go').focus(); }, 1100);
}

function choose() {
    for (const key of ['mode', 'with', 'level', 'long']) for (const b of $('#' + key).children) {
        b.classList.toggle('on', b.dataset.v === kept[key]);
        b.onclick = () => { kept[key] = b.dataset.v; keep(); choose(); };
    }
}
choose();
$('#go').onclick = () => start();
addEventListener('resize', () => { measure(); draw(); });

let last = 0, owed = 0, ended = true;
function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(100, now - last);
    last = now;
    if (!s || !$('#start').hidden) return;
    if (s.over) { if (!ended) { ended = true; over(); } return; }
    ended = false;
    owed += dt * TICKS / 1000;
    const before = JSON.stringify([s.table, s.seats.map((p) => [p.hand, p.plan])]), had = s.seats[YOU].hand.length;
    while (owed >= 1) { owed--; step(s); }
    if (JSON.stringify([s.table, s.seats.map((p) => [p.hand, p.plan])]) !== before) {
        if (s.seats[YOU].hand.length > had) play('come');
        news();
        draft.follow(s.table, s.seats[YOU].hand);
        seats();
        // What somebody else moved may have made this plan whole.
        if (draft.empty) draw(); else changed();
    }
    for (const [id, f] of fresh) if (f.until < now) { fresh.delete(id); draw(); }
    if (shownUntil && now > shownUntil) { shownUntil = 0; $('#say').textContent = ''; }
    $('#left').style.transform = 'scaleX(' + (1 - s.tick / s.round) + ')';
    $('#left').classList.toggle('late', s.round - s.tick < 15 * TICKS);
    $('#drip').style.transform = 'scaleX(' + Math.max(0, s.next / pace(s)) + ')';
}
requestAnimationFrame(frame);

export const game = { get state() { return s; }, get places() { return places; }, draft, pieces, start, kept, held, draw };
