// apps/robot/panel.js: the column at the right: the hand, what is on the table and the joints, or the cart and its rooms;
// and the tasks over the view. What is done goes to `act`: task(task, words), said(sentence), change(things, words).

import { clear, h } from '/lib/kit/dom.js';
import { menu, pointAt } from '/lib/kit/float.js';
import { found } from '/lib/kit/ui.js';
import { placeOf, say as number } from '/lib/robot/common.js';
import { COLORS, inWay, named, onto, spotOn, underOf } from './cell.js';
import { colorOf } from './strips.js';
import { sayJoint } from './work.js';

const upper = (t) => t[0].toUpperCase() + t.slice(1), RAD = Math.PI / 180;

export class Panel {
    constructor(el, desk, act) { Object.assign(this, { el, desk, act, arm: null, key: '' }); el.add.onclick = () => this.adding();
        // A field that is clicked into is to be typed over; one that was typed in keeps that until it is used.
        for (const part of [el.hand, el.things, el.width.parentNode]) part.addEventListener('focusin', (e) => { if (e.target.type === 'text') e.target.addEventListener('mouseup', (up) => { up.preventDefault(); e.target.select(); }, { once: true }); });
        el.hand.addEventListener('input', () => { this.typed = true; });
    }

    // ---- Tasks ----

    tasks() {
        const { el, desk, act } = this, s = desk.now, loose = (s.things || []).some((t) => t.loose), pallet = (s.things || []).some((t) => t.name === 'pallet'), key = `${s.robot} ${!!s.map} ${loose} ${pallet}`;
        if (key === this.key) return;
        this.key = key; clear(el.tasks);
        const button = (title, run, more = {}) => { const b = h('button', { type: 'button', ...more }, title); b.onclick = () => run(b); el.tasks.append(b); return b; };
        if (s.arms) {
            button('Stack the boxes ▾', (b) => menu(b, ['one pile', 'two piles', 'three piles'].map((n) => ({ title: `In ${n}`, run: () => act.said(`stack the boxes in ${n}`) }))), { class: 'main', disabled: !loose });
            button('Put them back', () => act.said('put the boxes back'), { disabled: !loose });
        } else if (s.arm) {
            button('Stack the boxes', () => act.said('stack everything on the pallet'), { class: 'main', disabled: !loose || !pallet });
            button('Go home', () => act.said('go home'));
        } else {
            button('Map the floor', () => act.said('map this floor'), { class: s.map ? '' : 'main' });
            button('Back to its start', () => act.said('go back'), { disabled: !s.map });
        }
    }

    // ---- The hand ----

    hand(s, q) {
        const { el, desk, act } = this, T = s.arm.fk(q), at = placeOf(T);
        if (!el.hand.children.length) {
            const field = (name, label, more) => h('label', null, h('span', null, label), h('input', { name, type: 'text', 'aria-label': label, ...more }));
            el.hand.append(field('x', 'Forward, cm'), field('y', 'Left, cm'), field('z', 'Up, cm'), field('hold', 'Carrying, kg', { placeholder: '0' }), field('within', 'Within, s', { placeholder: 'any' }), h('button', { type: 'submit' }, 'Go there'));
            el.hand.onsubmit = (e) => {
                e.preventDefault();
                const v = (n) => { const t = el.hand.querySelector(`[name=${n}]`).value.trim().replace(',', '.'); return t === '' ? null : Number(t); }, to = ['x', 'y', 'z'].map(v), hold = v('hold'), within = v('within');
                if (to.some((n) => n === null || !Number.isFinite(n)) || Number.isNaN(hold) || Number.isNaN(within)) { act.wrong('The hand goes to three numbers of centimetres'); return; }
                document.activeElement?.blur(); this.typed = false;
                act.task({ do: 'go', to: to.map((n) => n / 100), ...(hold ? { hold } : {}), ...(within ? { within } : {}) }, 'the hand went elsewhere');
            };
        }
        if (!this.typed) ['x', 'y', 'z'].forEach((n, i) => { const f = el.hand.querySelector(`[name=${n}]`); if (document.activeElement !== f) f.value = String(+(100 * at[i]).toFixed(1)); });
        if (desk.take && !desk.take.ended) return;
        const near = desk.nearest({ ...s, q }), far = /, (.+) mm apart/.exec(near), can = desk.carries(), key = `${near} ${can.most}`;
        if (key === this.told) return;
        this.told = key;
        clear(el.facts).append(
            found({ what: 'Nearest', detail: far ? near.replace(/ (?:are|is) nearest.*/, '') : '', value: far ? `${far[1]} mm` : 'over 1 m', why: `${near}.` }),
            found({ what: 'Can hold here', detail: can.joint ? `${can.joint} gives in first` : '', value: can.most === Infinity ? 'not known' : `${number(can.most, 2)} kg`, why: 'Standing still like this, by the torque of its joints' }));
    }

    // ---- What is on the table ----

    /** What can be done with a thing, at a button or at the pointer. */
    thing(i, anchor) {
        const { desk, act } = this, s = desk.now, t = s.things[i], said = (title, sentence) => ({ title, run: () => act.said(sentence) });
        if (!t) return;
        const on = s.arm && t.loose ? s.things.flatMap((o, k) => (k !== i && o.name !== 'table' && (o.loose || o.name === 'pallet') && underOf(s.things, t) !== k ? [said(`Put it on ${o.loose ? '' : 'the '}${o.name}`, `put ${t.name} on ${o.name}`)] : [])) : [];
        menu(Array.isArray(anchor) ? pointAt(...anchor) : anchor, [...(s.arm ? [said('Go to it', `go to ${t.name}`)] : []), ...on, ...(s.arm ? [null] : []), said('Remove', `remove ${t.name}`)]);
    }
    adding() {
        const { desk, act, el } = this;
        const put = (word, size, loose) => () => act.attempt(() => {
            const { things } = desk.now, table = things.find((t) => t.name === 'table'), color = loose ? COLORS[things.length % COLORS.length] : '#7d8894', t = { name: named(things, word), size, at: [0, 0, 0], angle: 0, mass: loose ? 1.2 : 0, loose, color };
            const spot = table && spotOn(things, table, t, { near: [0.4, 0, 0], free: (at) => !desk.touches({ ...t, at }) && !inWay(things, { ...t, at }, { gap: 0.03, skip: ['table'] }) });
            if (!spot) throw new Error('There is no room on the table');
            act.change([...things, { ...t, at: spot.at, angle: spot.angle }], `${t.name} was added`);
        });
        menu(el.add, [{ title: 'Box', run: put('box', [0.1, 0.1, 0.08], true) }, { title: 'Large box', run: put('box', [0.16, 0.12, 0.1], true) }, { title: 'Wall', run: put('wall', [0.02, 0.3, 0.2], false) }, { title: 'Post', run: put('post', [0.06, 0.06, 0.4], false) }]);
    }
    things(s) {
        const { el, desk, act } = this;
        clear(el.things);
        s.things.forEach((t, i) => {
            if (t.name === 'table') return;
            const kg = t.loose && h('input', { type: 'text', value: String(+t.mass.toPrecision(3)), 'aria-label': `Kilograms of ${t.name}` }), more = h('button', { type: 'button', 'aria-label': `What to do with ${t.name}`, 'aria-haspopup': 'menu' }, '⋯');
            if (kg) kg.onchange = () => { const v = Number(kg.value.replace(',', '.')); if (v >= 0 && kg.value.trim()) act.change(desk.now.things.map((o, k) => (k === i ? { ...o, mass: v } : o)), `${t.name} weighs ${v} kg`); else kg.value = String(t.mass); };
            more.onclick = () => this.thing(i, more);
            const above = onto(s.things, i).length;
            el.things.append(h('div.thing', null, h('i', { style: { background: t.color } }), h('span', null, upper(t.name), above ? h('small', null, ` ${above} on it`) : null), kg, kg ? h('em', null, 'kg') : null, more));
        });
    }

    // ---- Joints ----

    joints(s) {
        const { el, desk, act } = this;
        if (this.arm === s.arm) return;
        this.arm = s.arm; this.told = ''; clear(el.joints);
        s.arm.joints.forEach((j, i) => {
            const turns = j.type === 'revolute', k = turns ? RAD : 0.01, lo = j.low === -Infinity ? -360 : j.low / k, hi = j.high === Infinity ? 360 : j.high / k;
            el.joints.append(h('label.joint', { title: `${sayJoint(j, j.low)} to ${sayJoint(j, j.high)}` }, h('i', { style: { background: colorOf(i) } }), h('span', null, upper(j.name)), h('b'), h('input', {
                type: 'range', min: String(lo), max: String(hi), step: turns ? '0.1' : '0.01',
                oninput: (e) => { desk.grasp(); act.note(desk.joint(i, Number(e.target.value) * k) || ''); },
                onchange: () => { desk.settle(`${j.name} was moved by hand`); this.values(desk.now.q); },
            })));
        });
    }
    values(q) { const s = this.desk.now; if (!s.arm) return; Array.from(this.el.joints.children).forEach((row, i) => { const j = s.arm.joints[i]; if (!j) return; row.querySelector('b').textContent = sayJoint(j, q[i]); row.querySelector('input').value = String(j.type === 'revolute' ? q[i] / RAD : 100 * q[i]); }); }

    // ---- All of it ----

    show() {
        const { el, desk, act } = this, s = desk.now;
        this.typed = false; el.armside.hidden = !s.things; el.cartside.hidden = !!s.things; el.onearm.hidden = el.turning.hidden = !s.arm; el.twoarms.hidden = !s.arms;
        this.tasks();
        if (s.arms) { clear(el.both); s.arms.forEach((a, k) => el.both.append(h('div.each', null, h('i', { style: { background: colorOf(k) } }), h('span', null, upper(a.name)), h('p')))); }
        if (s.things) { this.things(s); if (s.arm) { this.told = ''; this.joints(s); this.values(s.q); } return; }
        if (document.activeElement !== el.width) el.width.value = number(200 * s.cart.radius);
        el.unmapped.hidden = !!s.map; clear(el.rooms);
        for (const r of s.floor.rooms) el.rooms.append(h('button.room', { type: 'button', disabled: !s.map, onclick: () => act.said(`go to the ${r.name.toLowerCase()}`) }, upper(r.name)));
    }
}
