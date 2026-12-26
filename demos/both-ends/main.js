// main.js — Both Ends: a hand of cards, all of them, or patience; any card can be held up and turned round.
import { back, card, cards, COURT, ENDS, nameOf, RANKS, SUITS } from './deck.js';
import { createPatience, shuffled } from '/lib/cards/patience.js';
import { createTable, fan } from '/lib/cards/table.js';
const $ = (id) => document.getElementById(id), canvas = $('table'), rankOf = (id) => RANKS[id % 13], suitOf = (id) => SUITS[Math.floor(id / 13)], FULL = 1.06 * Math.max(1, Math.min(2, devicePixelRatio || 1));
const faces = await Promise.all(Array.from({ length: 52 }, (_, id) => cards.canvas(card(rankOf(id), suitOf(id)), { scale: FULL }))), reverse = await cards.canvas(back, { scale: FULL });
let view = 'hand', hand = [], raised = null, near = null, end = 0, game = null, seed = Math.floor(Math.random() * 1e6), carrying = null, spots = [], went = 0;

function ground(g, w, h) {
    g.fillStyle = '#35564d'; g.fillRect(0, 0, w, h); if (view !== 'play' || game.won) return; const m = measure();
    g.strokeStyle = 'rgba(247,240,225,0.17)'; g.lineWidth = 2; for (const q of [m.stock, ...m.home, ...m.columns.map((x) => ({ x, y: m.top }))]) { g.beginPath(); g.roundRect(q.x - m.w / 2, q.y - m.h / 2, m.w, m.h, m.w * 0.05); g.stroke(); }
}
const table = createTable(canvas, { faces, back: reverse, ground });

function measure() {
    const [W, H] = table.size(), w = Math.min((W - 40) / 8.3, (H - 90) / 5.1), h = w * 880 / 630, gap = w * 1.17, x0 = W / 2 - 3 * gap, y0 = 24 + h / 2, columns = Array.from({ length: 7 }, (_, i) => x0 + i * gap);
    return { W, H, w, h, columns, top: y0 + h + 26, stock: { x: columns[0], y: y0 }, waste: { x: columns[1], y: y0 }, home: [3, 4, 5, 6].map((i) => ({ x: columns[i], y: y0 })), low: H - 74 };
}
/** Where every card is in this view, and what it is there. */
function places() {
    const [W, H] = table.size(); spots = [];
    if (view === 'hand') { const wide = Math.min(W / 5.2, H / 3), n = hand.length, list = fan(n, { x: W / 2, y: H * 0.34 + wide * 0.55, radius: wide * 5.6, wide, step: Math.min(0.062, 0.62 / n), raised: hand.indexOf(raised) }); return list.map((q, i) => ({ ...q, id: hand[i] })); }
    if (view === 'deck') { const h = Math.min((H - 130) / 4, W / 9 * 880 / 630), w = h * 630 / 880, step = Math.min(w + 12, (W - 50 - w) / 12); return Array.from({ length: 52 }, (_, id) => ({ id, x: W / 2 + (id % 13 - 6) * step, y: 22 + h / 2 + Math.floor(id / 13) * (h + 12), wide: w, up: true })); }
    const m = measure(), s = game.state, out = [], put = (id, x, y, up, spot) => { out.push({ id, x, y, up, wide: m.w }); spots[id] = spot; };
    s.stock.forEach((id, i) => put(id, m.stock.x - i * 0.12, m.stock.y - i * 0.25, false, { from: 'stock' })); s.waste.forEach((id, i) => put(id, m.waste.x + Math.max(0, i - s.waste.length + 3) * m.w * 0.14, m.waste.y, true, i === s.waste.length - 1 ? { from: 'waste' } : null));
    // (All home: the twelve people come out for a bow.)
    if (game.won) { s.home.forEach((l, k) => l.slice(0, 10).forEach((id) => put(id, m.home[k].x, m.home[k].y, true, null))); const wide = Math.min(m.w * 1.15, H * 0.2), list = fan(12, { x: W / 2, y: (m.top + 40 + m.low) / 2, radius: wide * 18, wide, step: Math.min(0.6 / 18, (W - 90 - wide) / 11 / wide / 18) }); s.home.flatMap((l) => l.slice(10)).forEach((id, i) => { out.push({ ...list[i], id }); spots[id] = null; }); return out; }
    s.home.forEach((l, k) => l.forEach((id, i) => put(id, m.home[k].x, m.home[k].y, true, i === l.length - 1 ? { from: 'home', i: k } : null)));
    // (A column that would run off the table is laid closer, the covered cards first.)
    s.columns.forEach((c, k) => { const shut = c.filter((q) => !q.up).length, open = Math.max(0, c.length - shut - 1); let a = m.h * 0.075, b = m.h * 0.236; const room = m.low - m.top - m.h / 2, need = shut * a + open * b; if (need > room) { a = m.h * 0.045; b = Math.min(b, (room - shut * a) / Math.max(1, open)); } let y = m.top; c.forEach((q, at) => { put(q.id, m.columns[k], y, q.up, { from: 'column', i: k, at }); y += q.up ? b : a; }); });
    return out;
}
function lay({ from = null, wait = () => 0 } = {}) {
    const list = places().map((q, i) => ({ ...q, wait: wait(q, i) })); if (near !== null) { const [W, H] = table.size(), wide = Math.min(W * 0.42, (H - 190) * 630 / 880); const i = list.findIndex((q) => q.id === near), q = i < 0 ? { id: near } : list.splice(i, 1)[0]; list.push({ ...q, x: W / 2, y: H / 2 + 22, wide, up: true, turn: end * Math.PI, wait: 0 }); }
    table.lay(list, { from, alone: near !== null }); wake();
}
const say = (a = '', b = '') => { $('say').innerHTML = b ? `${a}<small>${b}</small>` : a; };
function tell() {
    for (const k of ['hand', 'play', 'deck']) $(k).setAttribute('aria-pressed', String(view === k)); $('undo').hidden = view !== 'play'; if (game) $('undo').disabled = !game.moves; $('play').textContent = view === 'play' ? 'Deal again' : 'Play patience';
    $('say').style.top = near === null && view === 'play' && game.won ? `${measure().top}px` : ''; if (near !== null) { const r = rankOf(near), s = suitOf(near); say(nameOf(r, s), ENDS[s][r]?.[((end % 2) + 2) % 2] ?? COURT(r, s)); } else if (view === 'play' && game.won) say('That is all of them.', `${game.moves} moves`); else say();
}
function deal(what) {
    view = what; near = null; end = 0; raised = null; const [W, H] = table.size(), from = { x: W / 2, y: H + 240, wide: 150, up: false }; seed = (seed + 1) % 1e6; table.lay([]);
    if (what === 'hand') { hand = shuffled(seed).slice(0, 11).sort((a, b) => a - b); lay({ from, wait: (_, i) => i * 0.07 }); } else if (what === 'deck') lay({ from, wait: (q) => (q.id % 13) * 0.03 + Math.floor(q.id / 13) * 0.09 });
    else { game = createPatience({ seed }); const m = measure(); lay({ from: { ...m.stock, wide: m.w, up: false }, wait: (q) => { const s = spots[q.id]; return s?.from === 'column' ? 0.1 + (s.at * 7 + s.i) * 0.035 : 0; } }); } tell();
}
function look(id) { near = id; end = 0; lay(); tell(); }
function away() { near = null; end = 0; lay(); tell(); }
/** When every card lies open the rest carries itself home. */
function finish() { if (view !== 'play' || !game.open || game.won) return; const s = game.state; for (const [from, i] of [['waste'], ...s.columns.map((_, k) => ['column', k])]) { const to = game.where(from, i).find((q) => q[0] === 'h'); if (to) { game.move(from, i, undefined, to); lay(); tell(); setTimeout(finish, 110); return; } } }
function played() { lay(); tell(); setTimeout(finish, 260); }
function tap(id) {
    if (near !== null) { if (id === near) { end++; lay(); tell(); } else away(); return; } if (view !== 'play' || game.won) { if (id !== null) look(id); return; }
    const s = id === null ? null : spots[id]; if (id === null) { const m = measure(); if (Math.abs(down.x - m.stock.x) < m.w / 2 && Math.abs(down.y - m.stock.y) < m.h / 2 && game.turn()) played(); return; } if (!s) return; if (s.from === 'stock') { game.turn(); played(); return; }
    const to = game.best(s.from, s.i, s.at); if (to) { game.move(s.from, s.i, s.at, to); played(); }
}
let down = null, holding = 0;
canvas.addEventListener('pointerdown', (e) => { if (e.button === 2) return; canvas.setPointerCapture?.(e.pointerId); const id = table.at(e.clientX, e.clientY); down = { x: e.clientX, y: e.clientY, id, far: false }; clearTimeout(holding); if (id !== null && near === null && view === 'play' && table.place(id).to.face) holding = setTimeout(() => { if (down && !down.far) { down = null; look(id); } }, 480); });
canvas.addEventListener('pointermove', (e) => {
    if (!down) { if (view === 'hand' && near === null) { const id = table.at(e.clientX, e.clientY); if (id !== raised) { raised = id; lay(); } canvas.style.cursor = id === null ? '' : 'pointer'; } else canvas.style.cursor = table.at(e.clientX, e.clientY) === null ? '' : 'pointer'; return; }
    if (!down.far && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down.far = true; clearTimeout(holding); const s = near === null && view === 'play' && down.id !== null ? spots[down.id] : null, ids = s && s.from !== 'stock' ? game.taken(s.from, s.i, s.at) : null; if (ids) carrying = { s, ids }; }
    if (carrying) { table.hold(carrying.ids, e.clientX, e.clientY); wake(); }
});
const up = (e) => {
    clearTimeout(holding); const d = down; down = null; if (!d) return; if (!carrying) { if (!d.far) { down = d; tap(d.id); down = null; } return; } const { s, ids } = carrying; carrying = null; const c = table.place(ids[0]), m = measure(); table.drop();
    // It goes to the nearest place it may, if it is over it at all.
    const at = (to) => { const [k, i] = to.split(' '); if (k === 'home') return m.home[+i]; const l = game.state.columns[+i]; const q = l.length ? table.place(l.at(-1).id).to : { x: m.columns[+i], y: m.top }; return q; }; const to = game.where(s.from, s.i, s.at).map((q) => [q, at(q)]).filter(([, q]) => Math.abs(q.x - c.x) < m.w * 0.75 && Math.abs(q.y - c.y) < m.h * 0.85).sort((a, b) => Math.hypot(a[1].x - c.x, a[1].y - c.y) - Math.hypot(b[1].x - c.x, b[1].y - c.y))[0]; if (to) { game.move(s.from, s.i, s.at, to[0]); played(); } else lay();
};
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => { clearTimeout(holding); down = null; if (carrying) { carrying = null; table.drop(); lay(); } });
canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); const id = table.at(e.clientX, e.clientY); if (near !== null) away(); else if (id !== null && table.place(id).to.face) look(id); });
canvas.addEventListener('pointerleave', () => { if (raised !== null && near === null) { raised = null; lay(); } });
$('hand').onclick = () => deal('hand'); $('play').onclick = () => deal('play'); $('deck').onclick = () => deal('deck'); const undo = () => { if (view === 'play' && near === null && game.undo()) { lay(); tell(); } }; $('undo').onclick = undo;
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { undo(); e.preventDefault(); } else if (e.key === 'Escape' && near !== null) away(); else if ((e.key === ' ' || e.key === 'Enter') && e.target.tagName !== 'BUTTON') { if (near !== null) { end++; lay(); tell(); } else if (view === 'play' && game.turn()) played(); e.preventDefault(); } });
let ticking = false; function wake() { if (!ticking) { ticking = true; requestAnimationFrame(tick); } } function tick(now) { went++; if (table.frame(now)) requestAnimationFrame(tick); else ticking = false; }
addEventListener('resize', () => { table.size(); lay(); tell(); });
globalThis.bothEnds = { deal, look, away, lay, table, get game() { return game; }, get view() { return view; }, get near() { return near; }, get hand() { return hand; }, get frames() { return went; }, spot: (id) => table.place(id)?.to, set seed(v) { seed = v; } };
deal('hand');
