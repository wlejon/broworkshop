// apps/chem/paper.js: the sheet a molecule is drawn on, with the mouse and with keys for what is under it.
//
// The left button uses the chosen tool, the right and the middle one shift the sheet, the wheel goes nearer.

import { h, trackDrag } from '/lib/kit/dom.js';
import { fitCanvas } from '/lib/kit/gauges.js';
import { localPoint } from '/lib/kit/viewport3d.js';
import { menu } from '/lib/kit/float.js';
import { paintMolecule, smiles } from '/lib/chem/index.js';
import { GROUPS } from './words.js';

const icon = (body) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ring = (n, inner = '') => { const p = Array.from({ length: n }, (_, k) => { const t = -Math.PI / 2 + (n % 2 ? 0 : n === 4 ? Math.PI / 4 : 0) + k * 2 * Math.PI / n; return `${(10 + 8 * Math.cos(t)).toFixed(1)} ${(10 + 8 * Math.sin(t)).toFixed(1)}`; }); return icon(`<path d="M${p.join('L')}Z"/>${inner}`); };
/** What the mouse can draw: [name, what is said of it, icon or letters, the tool]. */
export const TOOLS = [
    ['move', 'Move atoms and bonds; elsewhere the sheet', icon('<path d="M10 2v16M2 10h16M7 5l3-3 3 3M7 15l3 3 3-3M5 7l-3 3 3 3M15 7l3 3-3 3"/>'), { kind: 'move' }],
    ['erase', 'Take away an atom or a bond', icon('<path d="M4 4l12 12M16 4L4 16"/>'), { kind: 'erase' }],
    ['single', 'Bond; on a bond it goes on to double and triple', icon('<path d="M3 15L17 5"/>'), { kind: 'bond', order: 1, wedge: '' }],
    ['double', 'Double bond', icon('<path d="M2 13L15 4M5 17L18 8"/>'), { kind: 'bond', order: 2, wedge: '' }],
    ['triple', 'Triple bond', icon('<path d="M2 12L14 3M4 15L16 6M6 18L18 9"/>'), { kind: 'bond', order: 3, wedge: '' }],
    ['wedge', 'Bond towards you; pressed again it turns round', icon('<path d="M3 16L15 3L18 7Z" fill="currentColor"/>'), { kind: 'bond', order: 1, wedge: 'up' }],
    ['hashed', 'Bond away from you; pressed again it turns round', icon('<path d="M4 15l1 1M6.5 12l2 2.4M9 9l3 3.6M11.5 6l4 4.8M14 3l5 6"/>'), { kind: 'bond', order: 1, wedge: 'down' }],
    ['benzene', 'Benzene ring', ring(6, '<circle cx="10" cy="10" r="4"/>'), { kind: 'ring', n: 6, aromatic: true }],
    ...[3, 4, 5, 6, 7, 8].map((n) => [`ring${n}`, `Ring of ${n}`, n < 7 ? ring(n) : ring(n, `<text x="10" y="13.4" font-size="9.5" text-anchor="middle" fill="currentColor" stroke="none">${n}</text>`), { kind: 'ring', n, aromatic: false }]),
    ...['C', 'N', 'O', 'S', 'P', 'F', 'Cl', 'Br', 'I', 'H'].map((el) => [el, el, el, { kind: 'atom', el }]),
    ['plus', 'One charge more', '+', { kind: 'charge', by: 1 }],
    ['minus', 'One charge less', '\u2212', { kind: 'charge', by: -1 }],
];
const LETTERS = { c: 'C', n: 'N', o: 'O', s: 'S', p: 'P', f: 'F', i: 'I', b: 'Br', l: 'Cl', h: 'H', B: 'B' };
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class Paper {
    /** `hooks`: sketch(), lit(), draw(sketch, said), light(atoms), note(text), tool(name). */
    constructor(canvas, hooks) {
        Object.assign(this, { canvas, hooks, view: { x: 0, y: 0, k: 44 }, tool: TOOLS.find(([n]) => n === 'single'), hover: null, live: null, pull: null, mouse: null, numbers: false });
        canvas.addEventListener('mousedown', (e) => this.down(e));
        canvas.addEventListener('mousemove', (e) => { this.mouse = localPoint(canvas, e); if (!this.pull) this.point(this.at(e)); });
        canvas.addEventListener('mouseleave', () => { this.mouse = null; if (!this.pull) this.point(null); });
        canvas.addEventListener('contextmenu', (e) => e.preventDefault());
        canvas.addEventListener('wheel', (e) => { e.preventDefault(); const p = this.at(e), v = this.view, k = Math.max(12, Math.min(120, v.k * Math.exp(-e.deltaY * 0.001))); v.x = p.x - (p.x - v.x) * v.k / k; v.y = p.y - (p.y - v.y) * v.k / k; v.k = k; this.shifted = true; this.paint(); });
        new ResizeObserver(() => { if (this.canvas.clientWidth) { if (this.shifted) this.keep(); else this.fit(); } }).observe(canvas);
    }
    choose(name) { this.tool = TOOLS.find(([n]) => n === name) || (GROUPS[name] && [name, '', '', { kind: 'group', name, group: GROUPS[name] }]); if (!this.tool) throw new Error(`There is no tool "${name}"; there are ${TOOLS.map(([n]) => n).join(', ')}`); this.hooks.tool(name); }
    get size() { return [this.canvas.clientWidth || 1, this.canvas.clientHeight || 1]; }
    at(e) { const [x, y] = localPoint(this.canvas, e); return this.place(x, y); }
    /** A pixel of the canvas as a place on the sheet, and back. */
    place(x, y) { const [w, hh] = this.size, v = this.view; return { x: v.x + (x - w / 2) / v.k, y: v.y - (y - hh / 2) / v.k }; }
    pixel(p) { const [w, hh] = this.size, v = this.view; return [w / 2 + (p.x - v.x) * v.k, hh / 2 - (p.y - v.y) * v.k]; }
    /** The page's pixel of an atom or the middle of a bond, for the tests. */
    page({ atom, bond }) { const s = this.hooks.sketch(), b = s.bonds[bond], p = b ? { x: (s.atoms[b.a].x + s.atoms[b.b].x) / 2, y: (s.atoms[b.a].y + s.atoms[b.b].y) / 2 } : s.atoms[atom], [x, y] = this.pixel(p), r = this.canvas.getBoundingClientRect(); return [r.left + x, r.top + y]; }
    /** Brings the whole drawing into view. */
    fit() {
        const { atoms } = this.hooks.sketch(), [w, hh] = this.size;
        this.shifted = false;
        if (!atoms.length) { this.view = { x: 0, y: 0, k: 44 }; this.paint(); return; }
        const xs = atoms.map((a) => a.x), ys = atoms.map((a) => a.y), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        this.view = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, k: Math.max(12, Math.min(76, (w - 50) / (x1 - x0 + 1.4), (hh - 50) / (y1 - y0 + 1.2))) };
        this.paint();
    }
    /** Fits only where something has come to stand outside of what is seen. */
    keep() { const [w, hh] = this.size; if (this.hooks.sketch().atoms.some((a) => { const [x, y] = this.pixel(a); return x < 12 || y < 12 || x > w - 12 || y > hh - 12; })) this.fit(); else this.paint(); }

    /** { atom } or { bond } under a place, or null. Less than half a bond beside an atom nothing new is meant, so that is the atom too. */
    under(p, but = -1) {
        const s = this.hooks.sketch(), r = Math.max(0.3, 9 / this.view.k);
        let best = null, least = r;
        s.atoms.forEach((a, i) => { const d = far(a, p); if (i !== but && d < least) { least = d; best = { atom: i }; } });
        if (best || but >= 0) return best;
        least = Math.max(0.2, 7 / this.view.k);
        s.bonds.forEach((b, k) => { const A = s.atoms[b.a], B = s.atoms[b.b], u = { x: B.x - A.x, y: B.y - A.y }, t = ((p.x - A.x) * u.x + (p.y - A.y) * u.y) / (u.x ** 2 + u.y ** 2 || 1), d = t < 0.1 || t > 0.9 ? Infinity : far(p, { x: A.x + t * u.x, y: A.y + t * u.y }); if (d < least) { least = d; best = { bond: k }; } });
        if (best || this.tool[3].kind === 'erase') return best;
        least = 0.5;
        s.atoms.forEach((a, i) => { const d = far(a, p); if (d < least) { least = d; best = { atom: i }; } });
        return best;
    }
    /** After the drawing has changed: what is under the mouse now, so that key can follow key. */
    refresh() { this.hover = null; if (this.mouse && !this.pull) this.point(this.place(...this.mouse)); }
    point(p) {
        const next = p && this.under(p), was = this.hover;
        if ((next && next.atom) === (was && was.atom) && (next && next.bond) === (was && was.bond)) return;
        this.hover = next;
        const s = this.hooks.sketch(), b = next && next.bond !== undefined ? s.bonds[next.bond] : null;
        this.hooks.light(!next ? [] : b ? [b.a, b.b] : [next.atom]);
        this.paint();
    }

    // ---- With the mouse ----

    down(e) {
        e.preventDefault(); this.canvas.focus();
        if (this.pull) return;
        const [, , , tool] = this.tool, p = this.at(e), hit = this.under(p), s = this.hooks.sketch();
        if (e.button !== 0 || (tool.kind === 'move' && !hit)) { let x = e.clientX, y = e.clientY; this.pull = {}; this.shifted = true; trackDrag((m) => { this.view.x -= (m.clientX - x) / this.view.k; this.view.y += (m.clientY - y) / this.view.k; x = m.clientX; y = m.clientY; this.paint(); }, () => { this.pull = null; }); return; }
        const start = [e.clientX, e.clientY], moved = (m) => Math.hypot(m.clientX - start[0], m.clientY - start[1]) > 5, drag = (move, up) => { this.pull = {}; let on = false; trackDrag((m) => { on = on || moved(m); if (on) { move(this.at(m)); this.paint(); } }, (m) => { this.pull = this.live = null; this.hover = null; up(on, this.at(m)); this.point(this.at(m)); this.paint(); }); };
        if (tool.kind === 'move') {
            const list = hit.atom !== undefined ? [hit.atom] : [s.bonds[hit.bond].a, s.bonds[hit.bond].b];
            drag((q) => { this.live = s.move(list, q.x - p.x, q.y - p.y); }, (on, q) => { if (!on) return; const next = s.move(list, q.x - p.x, q.y - p.y, { merge: true }); this.hooks.draw(next, next.size < s.size ? 'two atoms were joined' : list.length > 1 ? 'a bond was moved' : 'an atom was moved'); });
        } else if ((tool.kind === 'bond' || tool.kind === 'atom') && (!hit || hit.atom !== undefined)) {
            const base = hit ? s : tool.kind === 'atom' ? null : s.add(p.x, p.y), from = hit ? hit.atom : s.size, el = tool.kind === 'atom' ? tool.el : 'C', options = tool.kind === 'bond' ? { order: tool.order, wedge: tool.wedge } : {};
            /** Where a bond pulled to q ends: on an atom, or one bond's length away in steps of 15 degrees. */
            const end = (q) => { const a = base.atoms[from], on = this.under(q, from); if (on) return on; const t = Math.round(Math.atan2(q.y - a.y, q.x - a.x) * 12 / Math.PI) * Math.PI / 12; return { x: a.x + Math.cos(t), y: a.y + Math.sin(t) }; };
            const pulled = (q) => { const to = end(q); return to.atom !== undefined ? base.join(from, to.atom, options) : base.add(to.x, to.y, el, { on: from, ...options }); };
            drag((q) => { if (base) this.live = pulled(q); }, (on, q) => {
                if (on && base) this.hooks.draw(pulled(q), 'a bond was drawn'); else if (tool.kind === 'atom') this.hooks.draw(hit ? s.setAtom(from, { el }) : s.add(p.x, p.y, el), hit ? `atom ${from + 1} was made ${el}` : `an atom ${el} was drawn`); else if (!hit) this.hooks.draw(s.add(p.x - 0.43, p.y - 0.25).add(p.x + 0.43, p.y + 0.25, 'C', { on: s.size, ...options }), 'a bond was drawn'); else { const r = s.room(from, tool.order); this.hooks.draw(s.add(r.x, r.y, 'C', { on: from, ...options }), 'a bond was drawn'); }
            });
        } else this.press(tool, hit, p);
    }
    /** What a tool does where it is pressed, with no pulling. */
    press(tool, hit, p) {
        const s = this.hooks.sketch(), { draw } = this.hooks;
        if (tool.kind === 'erase') { if (hit) { draw(s.remove(hit.atom !== undefined ? { atoms: [hit.atom] } : { bonds: [hit.bond] }), hit.atom !== undefined ? 'an atom was taken away' : 'a bond was taken away'); } return; }
        if (tool.kind === 'group') { if (hit && hit.atom !== undefined) draw(s.attach(hit.atom, smiles(tool.group)), `${tool.name} was put on atom ${hit.atom + 1}`); else this.hooks.note('Press on the atom it hangs on'); return; }
        if (tool.kind === 'ring') draw(s.ring(tool.n, hit || p, tool.aromatic), 'a ring was drawn'); else if (tool.kind === 'charge') { if (hit && hit.atom !== undefined) draw(s.setAtom(hit.atom, { charge: s.atoms[hit.atom].charge + tool.by }), 'a charge was changed'); else this.hooks.note('Press on an atom to charge it'); } else if (hit && hit.bond !== undefined) this.bond(hit.bond, tool);
    }
    /** A bond made what the tool says; a single one goes on to double, triple and back, as far as its atoms allow. */
    bond(k, { kind, order = 1, wedge = '' }) {
        const s = this.hooks.sketch(), b = s.bonds[k];
        if (kind !== 'bond') return;
        if (wedge) { this.hooks.draw(s.setBond(k, { wedge, turn: b.wedge === wedge || (!b.wedge && s.near(b.a).length < 3 && s.near(b.b).length > 2) }), 'a wedge was drawn'); return; }
        const bad = (x) => x.faults.filter((f) => !f.mild).length, were = bad(s);
        let to = order;
        if (order === 1 && b.order >= 1 && !b.wedge) { to = b.order % 3 + 1; while (to !== 1 && bad(s.setBond(k, { order: to })) > were) to = to % 3 + 1; }
        if (to === b.order && !b.wedge) { this.hooks.note('Its atoms can have no further bonds'); return; }
        this.hooks.draw(s.setBond(k, { order: to, wedge: '' }), 'a bond was changed');
    }

    // ---- With keys ----

    /** Does what a key says to what is under the mouse, or chooses a tool; whether the key meant something. */
    key(e) {
        const { hover } = this, s = this.hooks.sketch(), { draw } = this.hooks, atom = hover ? hover.atom : undefined, bond = hover ? hover.bond : undefined, k = e.key, el = LETTERS[k] || LETTERS[k.toLowerCase()], pick = (n) => { this.choose(n); return true; };
        if (k === 'Escape') { this.hover = null; return pick('move'); }
        if (k === 'Delete' || k === 'Backspace') { if (hover) this.press({ kind: 'erase' }, hover); return !!hover; }
        if (k === '+' || k === '=' || k === '-') { const by = k === '-' ? -1 : 1; if (atom === undefined) return pick(by > 0 ? 'plus' : 'minus'); draw(s.setAtom(atom, { charge: s.atoms[atom].charge + by }), 'a charge was changed'); return true; }
        if (/^[1-8]$/.test(k)) {
            const n = Number(k);
            if (bond !== undefined && n < 4) { draw(s.setBond(bond, { order: n, wedge: '' }), 'a bond was changed'); return true; }
            if (atom !== undefined && n < 3) { const r = s.room(atom, n); draw(s.add(r.x, r.y, 'C', { on: atom, order: n }), 'a bond was drawn'); return true; }
            if (n < 3) return pick(n === 1 ? 'single' : 'double');
            if (!hover) return pick(`ring${n}`);
            draw(s.ring(n, hover), 'a ring was drawn'); return true;
        }
        if (k === 'a') { if (!hover) return pick('benzene'); draw(s.ring(6, hover, true), 'a ring was drawn'); return true; }
        if (k === 'w' || k === 'd') { if (bond === undefined) return pick(k === 'w' ? 'wedge' : 'hashed'); this.bond(bond, { kind: 'bond', wedge: k === 'w' ? 'up' : 'down' }); return true; }
        if (el) { if (atom === undefined) { if (TOOLS.some(([n]) => n === el)) return pick(el); return false; } draw(s.setAtom(atom, { el }), `atom ${atom + 1} was made ${el}`); return true; }
        return false;
    }

    // ---- Showing ----

    paint() {
        const { ctx, w, h: high } = fitCanvas(this.canvas), s = this.live || this.hooks.sketch();
        ctx.clearRect(0, 0, w, high);
        if (!s.size) { ctx.fillStyle = '#6a7280'; ctx.font = '15px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Choose a ring or a bond at the left and click here', w / 2, high / 2); return; }
        const d = s.draw({ bond: this.view.k, mark: this.live ? [] : [...this.hooks.lit()].filter((i) => i < s.size) }), at = s.atoms.map((a) => this.pixel(a)), dx = at[0][0] - d.atoms[0][0], dy = at[0][1] - d.atoms[0][1], k = this.view.k;
        ctx.save(); ctx.translate(dx, dy); paintMolecule(ctx, d); ctx.restore();
        for (const f of s.faults) { ctx.strokeStyle = f.mild ? '#c98a14' : '#d3322a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(...at[f.atom], k * 0.42, 0, 2 * Math.PI); ctx.stroke(); }
        if (this.numbers) { ctx.fillStyle = '#4a6ea8'; ctx.font = '11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; s.atoms.forEach((a, i) => { const near = s.near(i), out = near.reduce((o, n) => [o[0] + a.x - s.atoms[n.to].x, o[1] + a.y - s.atoms[n.to].y], [0, 0]), l = Math.hypot(...out), u = l > 0.2 ? [out[0] / l, out[1] / l] : [0.7, 0.7]; ctx.fillText(String(i + 1), at[i][0] + 0.42 * k * u[0], at[i][1] - 0.42 * k * u[1]); }); }
        const { hover } = this;
        if (!hover || this.live) return;
        ctx.strokeStyle = '#2f7df0'; ctx.lineWidth = 1.5; ctx.beginPath();
        if (hover.atom !== undefined && at[hover.atom]) ctx.arc(...at[hover.atom], k * 0.3, 0, 2 * Math.PI); else if (s.bonds[hover.bond]) { const b = s.bonds[hover.bond], p = at[b.a], q = at[b.b], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, v = [-(q[1] - p[1]) / l * k * 0.2, (q[0] - p[0]) / l * k * 0.2], mix = (t, side) => [p[0] + t * (q[0] - p[0]) + side * v[0], p[1] + t * (q[1] - p[1]) + side * v[1]]; ctx.moveTo(...mix(0.15, 1)); ctx.lineTo(...mix(0.85, 1)); ctx.lineTo(...mix(0.85, -1)); ctx.lineTo(...mix(0.15, -1)); ctx.closePath(); }
        ctx.stroke();
    }
}

/** The buttons of the tools; `act` holds what is no tool: clean(), mirror(), numbers(on). */
export function toolButtons(box, paper, act) {
    const group = h('button.wide', { type: 'button', id: 'group', title: 'Put a group on an atom', 'aria-haspopup': 'menu' }, 'Group ▾');
    group.onclick = () => menu(group, ['methyl', 'ethyl', 'isopropyl', 'tert-butyl', 'phenyl', 'hydroxy', 'methoxy', 'amino', 'nitro', 'cyano', 'carboxy', 'acetyl', 'acetoxy', 'trifluoromethyl', 'sulfo'].map((name) => ({ title: name[0].toUpperCase() + name.slice(1), on: paper.tool[0] === name, run: () => paper.choose(name) })));
    for (const [name, title, look] of TOOLS) { const b = h('button', { type: 'button', title, 'aria-label': title, dataset: { tool: name }, onclick: () => paper.choose(name) }); if (look.startsWith('<')) b.innerHTML = look; else b.textContent = look; box.append(b); }
    box.append(group, h('hr'), h('button.wide', { type: 'button', id: 'clean', title: 'Lay the drawing out anew', onclick: act.clean }, 'Tidy up'), h('button.wide', { type: 'button', title: 'Turn it over: its mirror image', onclick: act.mirror }, 'Mirror'), h('label', { title: 'Number the atoms' }, h('input', { type: 'checkbox', id: 'numbers', onchange: (e) => act.numbers(e.target.checked) }), 'Numbers'));
}
