// main.js — the page: one person's hands on the game (rules.js), with partners
// played by the computer (partner.js), seen through view.js.
import { createState, tick, aimAt, preview, onBench, handOf, QUIET, SWEEP, OVER, OPS, FPS, WIDE, DEEP } from "./rules.js";
import { kindOf, numberOf, isCircuit, sorted } from "./sets.js";
import { Outbox } from "/lib/together/commands.js";
import { createPartner } from "./partner.js";
import { createView } from "./view.js";

const $ = (id) => document.getElementById(id), canvas = $('room'), view = createView(canvas), NAMES = ['You', 'Osk', 'Mirre', 'Tavi'];
const kept = { partners: 1, wit: 0.5, best: {}, ...JSON.parse(localStorage.getItem('vault') || '{}') };
const keep = () => localStorage.setItem('vault', JSON.stringify(kept));

/** What only this person's screen knows. */
const ui = { me: 0, names: NAMES, x: 0, y: 0, drag: null, down: null, over: -1, overChute: false, picked: new Set(), no: -1, byNumber: false, sort };
export const game = { state: null, ui, view, step, begin, running: true };
let out = null, partners = [], aim = 0, whole = 0, owed = 0, last = 0;

function sort(ids) { return [...ids].sort((a, b) => (ui.byNumber ? numberOf(a) - numberOf(b) || kindOf(a) - kindOf(b) : kindOf(a) - kindOf(b) || numberOf(a) - numberOf(b)) || a - b); }
const me = () => game.state.players[ui.me];
const send = (...bytes) => out.send(bytes);

export function begin({ partners: n = kept.partners, wit = kept.wit, seed = 1 + Math.floor(Math.random() * 1e9) } = {}) {
    game.state = createState(seed, [0, 1, 2, 3].map((i) => (i <= n ? { team: 0 } : null)));
    partners = [1, 2, 3].slice(0, n).map((i) => createPartner(i, { wit, seed }));
    out = new Outbox(0); aim = 0; whole = 0; ui.drag = null; ui.picked.clear();
    $('start').hidden = $('over').hidden = true;
}

/** One frame of the game. */
function step() {
    const { state } = game, p = me();
    if (state.phase === OVER) return;
    // A plan that holds is landed by itself after a moment, unless a piece is in hand.
    if (state.phase !== OVER && p.plan.length && !p.going && !ui.drag && out.done(p.box) && preview(state, p).ok) { if (++whole > 40) { send(OPS.LAND); whole = 0; } } else whole = 0;
    // In the sweep the runner goes where the pointer is.
    if (state.phase === SWEEP && !ui.drag) { const [x, y] = view.toRoom(ui.x, ui.y); if (y < DEEP + 0.4 && y > -0.4) aim = aimAt(Math.max(0.3, Math.min(WIDE - 0.3, x)), Math.max(0.3, Math.min(DEEP - 0.3, y))); }
    const inputs = [out.input(p.box, aim), 0, 0, 0];
    partners.forEach((play, k) => { inputs[k + 1] = play(state); });
    tick(state, inputs);
    if (state.phase === QUIET && aim && p.tx < 0) aim = 0;
    if (state.phase === OVER) finish();
}

// --- the hands ----------------------------------------------------------------------------

const stage = (ids, b) => { for (const id of ids) send(OPS.STAGE, id, b); whole = 0; };
/** Back to where it lies: out of the plan. */
function unplan(ids) { for (const id of ids) { const m = me().plan.find((q) => q[0] === id); if (m) send(OPS.STAGE, id, m[1] < 100 ? m[1] : 15); } }

/** A piece of the hand goes by itself where it fits, alone or with two others of the hand. */
function fit(id) {
    const { state } = game, p = me(), now = preview(state, p).benches, read = (b) => now.get(b) || onBench(state, b), hand = handOf(state, ui.me).filter((x) => !p.plan.some((m) => m[0] === x));
    for (let b = 0; b < 10; b++) if (read(b).length && isCircuit([...read(b), id])) return stage([id], b);
    const free = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find((b) => !read(b).length);
    let best = null;
    if (free !== undefined) for (const a of hand) for (const c of hand) if (a < c && a !== id && c !== id && isCircuit([id, a, c]) && !best) best = [id, a, c];
    if (best) return stage(sorted(best), free);
    ui.no = id; setTimeout(() => { ui.no = -1; }, 350);
}

canvas.addEventListener('pointermove', (e) => {
    ui.x = e.clientX; ui.y = e.clientY;
    if (!game.state) return;
    if (ui.down && !ui.drag && ui.down.id !== undefined && Math.hypot(e.clientX - ui.down.x, e.clientY - ui.down.y) > 5) {
        const { id, ids } = ui.down;
        // With Shift a piece of a bench brings those after it.
        const many = ui.picked.has(id) ? sorted([...ui.picked]) : e.shiftKey && ids ? ids.slice(ids.indexOf(id)) : [id];
        ui.drag = { id, ids: many };
    }
    const to = view.under(game.state, me(), sort, e.clientX, e.clientY);
    ui.over = ui.drag && to.place === 'bench' ? to.b : -1;
    ui.overChute = !!ui.drag && to.place === 'chute';
});
canvas.addEventListener('pointerdown', (e) => {
    ui.x = e.clientX; ui.y = e.clientY;
    if (!game.state || game.state.phase === OVER) return;
    const to = view.under(game.state, me(), sort, e.clientX, e.clientY);
    if (e.button === 2 || to.place === 'floor') { const [x, y] = view.toRoom(e.clientX, e.clientY); if (y < DEEP) aim = aimAt(x, y); return; }
    ui.down = { ...to, x: e.clientX, y: e.clientY };
});
addEventListener('pointerup', (e) => {
    const { down, drag } = ui;
    ui.down = ui.drag = null; ui.over = -1; ui.overChute = false;
    if (!down || !game.state) return;
    const p = me();
    if (drag) {
        const to = view.under(game.state, p, sort, e.clientX, e.clientY), traded = drag.ids.filter((id) => p.trade.includes(id));
        if (to.place === 'bench') stage(drag.ids, to.b);
        else if (to.place === 'chute') { for (const id of drag.ids) if (game.state.where[id] === 100 + ui.me && !p.trade.includes(id)) send(OPS.TRADE, id); }
        else { for (const id of traded) send(OPS.TRADE, id); unplan(drag.ids); }
        ui.picked.clear();
        return;
    }
    if (down.id === undefined) return;
    if (e.shiftKey) { if (!ui.picked.delete(down.id)) ui.picked.add(down.id); return; }
    if (down.place === 'chute') return send(OPS.TRADE, down.id);
    if (down.place === 'hand') return fit(down.id);
    if (p.plan.some((m) => m[0] === down.id)) unplan([down.id]);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
    if (!game.state || game.state.phase === OVER) return;
    if (e.key === ' ') { e.preventDefault(); if (preview(game.state, me()).ok) send(OPS.LAND); }
    if (e.key === 'Escape') { send(OPS.CLEAR); ui.picked.clear(); ui.drag = null; }
    if (e.key === 'r' || e.key === 'R') send(OPS.READY);
    if (e.key === 's' || e.key === 'S') ui.byNumber = !ui.byNumber;
});
addEventListener('resize', () => view.size());

// --- before and after ------------------------------------------------------------------------

function finish() {
    const { state } = game, on = state.players.filter((p) => p.on), all = on.reduce((a, p) => a + p.bank, 0), key = on.length + ' playing', best = kept.best[key] || 0;
    if (all > best) { kept.best[key] = all; keep(); }
    $('sum').textContent = all;
    $('than').textContent = all > best ? (best ? `The best yet: before it was ${best}` : 'The first night with ' + key) : `The best with ${key} is ${best}`;
    const say = (label, f) => `<tr><th>${label}</th>${on.map((p) => `<td>${f(p)}</td>`).join('')}</tr>`;
    $('table').innerHTML = `<tr><th></th>${on.map((p) => `<td class="who">${NAMES[p.i]}</td>`).join('')}</tr>` + say('Banked', (p) => p.bank) + say('Most at one time', (p) => p.did.banked) + say('Pieces laid', (p) => p.did.laid) + say('Pieces remade', (p) => p.did.moved) + say('Most remade at once', (p) => p.did.best) + say('Times hit', (p) => p.did.hit);
    $('over').hidden = false;
}
for (const b of document.querySelectorAll('[data-set]')) {
    const [name, v] = b.dataset.set.split('=');
    const show = () => { for (const o of document.querySelectorAll(`[data-set^="${name}="]`)) o.classList.toggle('on', Number(o.dataset.set.split('=')[1]) === kept[name]); };
    b.addEventListener('click', () => { kept[name] = Number(v); keep(); show(); });
    show();
}
$('go').addEventListener('click', () => begin());
$('again').addEventListener('click', () => begin());
$('back').addEventListener('click', () => { $('over').hidden = true; $('start').hidden = false; });

function frame(now) {
    requestAnimationFrame(frame);
    const { state } = game;
    if (!state) return;
    owed = Math.min(6, owed + (now - last) * FPS / 1000); last = now;
    if (game.running) while (owed >= 1) { step(); owed--; } else owed = 0;
    view.draw(state, ui);
}
if (globalThis.bro && bro.menu) bro.menu.hide();
globalThis.vault = game;
requestAnimationFrame(frame);
