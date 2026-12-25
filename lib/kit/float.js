// float.js — the small things that come up over a page: a menu, a dialog of
// fields, and where to put what floats near something. Styles: float.css.
//
//     menu(button, [{ title: 'Open...', key: 'Ctrl+O', run: open }, null, swatches(colors, pick)]);
//     const got = await ask('Page', [{ name: 'title', label: 'Title', value: '' }]);   // or null
//     placeNear(bar, thing.getBoundingClientRect());

import { h } from './dom.js';
import { keyText } from './keys.js';

/**
 * Put `el`, which is `position: fixed`, above `rect` or, with no room there,
 * below it; `beside` tries its right and its left first, and with no room
 * anywhere covers its right end only.
 */
export function placeNear(el, rect, { below = false, beside = false, gap = 8, top = 48 } = {}) {
    const w = el.offsetWidth, high = el.offsetHeight, over = rect.top - high - gap, under = rect.bottom + gap;
    const fitsOver = over >= top, fitsUnder = under + high <= innerHeight - 8;
    const right = rect.right + gap, left = rect.left - w - gap;
    if (beside && (right + w <= innerWidth - 8 || left >= 8 || (!fitsOver && !fitsUnder))) {
        el.style.left = `${Math.round(right + w > innerWidth - 8 && left >= 8 ? left : Math.min(right, innerWidth - w - 8))}px`;
        el.style.top = `${Math.round(Math.max(top, Math.min(rect.top, innerHeight - high - 8)))}px`;
        return;
    }
    const y = below ? (fitsUnder || !fitsOver ? under : over) : (fitsOver || !fitsUnder ? over : under);
    el.style.left = `${Math.round(Math.max(8, Math.min(rect.left, innerWidth - w - 8)))}px`;
    el.style.top = `${Math.round(Math.max(top, Math.min(y, innerHeight - high - 8)))}px`;
}

/** Something to open a menu at when there is no element: a point, or a rectangle. */
export const pointAt = (x, y, w = 0, high = 0) => ({ getBoundingClientRect: () => ({ left: x, top: y, right: x + w, bottom: y + high, width: w, height: high }), contains: () => false });

let closeMenu = null;

/**
 * A menu under an element. Entries: `{ title, run, key, on, off }`, one with
 * `more` (entries) in place of `run`, which shows those in its stead, null for a
 * line between, or an element, whose own clicks close the menu when they are
 * on something with `data-pick`.
 */
export function menu(anchor, entries) {
    const again = closeMenu?.anchor === anchor;
    closeMenu?.();
    // The button that opened it closes it.
    if (again) return null;
    const box = h('div#menu', { role: 'menu' }), rows = [];
    let at = -1;
    const mark = (i) => {
        if (!rows.length) return;
        at = (i + rows.length) % rows.length;
        rows.forEach((r, k) => r.el.classList.toggle('on', k === at));
        rows[at].el.scrollIntoView({ block: 'nearest' });
    };
    const close = () => {
        box.remove();
        document.removeEventListener('mousedown', outside, true);
        document.removeEventListener('keydown', key, true);
        if (closeMenu === close) closeMenu = null;
    };
    const pick = (entry) => {
        close();
        if (entry.more) menu(anchor, [{ title: `\u2039 ${entry.title}`, back: true, run: () => menu(anchor, entries) }, null, ...entry.more]);
        else entry.run();
    };
    const outside = (e) => { if (!box.contains(e.target) && !anchor.contains(e.target)) close(); };
    const key = (e) => {
        if (e.key === 'Escape') close();
        else if (e.key === 'ArrowDown') mark(at + 1);
        else if (e.key === 'ArrowUp') mark(at < 0 ? rows.length - 1 : at - 1);
        else if (e.key === 'Enter' && at >= 0) pick(rows[at].entry);
        else if (e.key === 'ArrowRight' && rows[at]?.entry.more) pick(rows[at].entry);
        else if (e.key === 'ArrowLeft' && rows[0]?.entry.back) pick(rows[0].entry);
        else return void (e.key.length === 1 && close());
        e.preventDefault();
        e.stopPropagation();
    };
    for (const entry of entries) {
        if (!entry) box.append(h('hr'));
        else if (entry instanceof Element) box.append(entry);
        else if (!entry.off) {
            const el = h('div.row', { role: 'menuitem', class: entry.on ? 'set' : '', onclick: () => pick(entry) }, h('span', null, entry.title), h('span.key', null, entry.more ? '\u203a' : keyText(entry.key || '')));
            rows.push({ el, entry });
            box.append(el);
        }
    }
    // What is edited keeps the focus and its selection.
    box.addEventListener('mousedown', (e) => e.preventDefault());
    box.addEventListener('click', (e) => { if (e.target.closest('[data-pick]')) close(); });
    document.body.append(box);
    placeNear(box, anchor.getBoundingClientRect(), { below: true, gap: 4, top: 4 });
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', key, true);
    close.anchor = anchor;
    closeMenu = close;
    return box;
}

/** Colours to choose from; null is none. An entry can be `[value, colour, title]`. */
export function swatches(colors, pick) {
    return h('div.swatches', null, colors.map((c) => {
        const [value, shown, title] = Array.isArray(c) ? c : [c, c, c];
        return h('button', {
            'data-pick': '', title: title || 'None', style: `background: ${shown || 'linear-gradient(135deg, #fff 46%, #d93025 46%, #d93025 54%, #fff 54%)'}`, onclick: () => pick(value),
        });
    }));
}

/** A grid for a menu, to choose how many rows and columns a table has: `pick(rows, columns)`. */
export function tablePicker(pick) {
    const says = h('span', null, 'Table'), cells = h('div.cells');
    for (let y = 1; y <= 6; y++) for (let x = 1; x <= 8; x++) cells.append(h('i', { dataset: { pick: '', x, y } }));
    const at = (e) => (e.target.dataset.x ? [Number(e.target.dataset.y), Number(e.target.dataset.x)] : null);
    cells.addEventListener('mousemove', (e) => {
        const to = at(e);
        if (!to) return;
        for (const c of cells.children) c.classList.toggle('on', Number(c.dataset.y) <= to[0] && Number(c.dataset.x) <= to[1]);
        says.textContent = `${to[1]} by ${to[0]}`;
    });
    cells.addEventListener('click', (e) => { if (at(e)) pick(...at(e)); });
    return h('div.grid', null, says, cells);
}

/**
 * A dialog of fields: `{ name, label, kind: 'text' | 'area' | 'check' | 'choice' | 'numbers', value, choices, names, hint }`;
 * `choices` are texts, or `[value, text]`. Resolves to the values by name, or null when it was cancelled.
 * `check(values)` may give a sentence why they cannot be taken, which is said in the dialog.
 */
export function ask(title, fields, action = 'OK', check = null) {
    return new Promise((resolve) => {
        const back = document.activeElement, read = {}, form = h('form', null, h('h2', null, title));
        for (const f of fields) {
            let el;
            if (f.kind === 'choice') {
                el = h('select', null, f.choices.map((c) => (Array.isArray(c) ? h('option', { value: c[0], text: c[1] }) : h('option', { value: c, text: c }))));
                el.value = f.value;
                read[f.name] = () => el.value;
            } else if (f.kind === 'check') {
                el = h('input', { type: 'checkbox', checked: f.value });
                read[f.name] = () => el.checked;
            } else if (f.kind === 'numbers') {
                const each = f.names.map((n) => h('input', { type: 'number', step: 'any', value: String(f.value[n]), title: n, 'aria-label': `${f.label} ${n}` }));
                el = h('div.row', null, each);
                read[f.name] = () => Object.fromEntries(f.names.map((n, i) => [n, Math.max(0, Number(each[i].value) || 0)]));
            } else {
                const area = f.kind === 'area';
                el = h(area ? 'textarea' : 'input', { ...(area ? { rows: f.rows || 10 } : { type: 'text' }), value: f.value ?? '', placeholder: f.hint || '' });
                read[f.name] = () => el.value;
            }
            el.dataset.field = f.name;
            const label = h('label', null, f.label);
            if (f.kind !== 'numbers') { el.id = `ask-${f.name}`; label.setAttribute('for', el.id); }
            form.append(label, el);
        }
        const box = h('div#dialog', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, form), says = h('span.says', { role: 'alert' });
        const end = (value) => {
            box.remove();
            back?.focus?.();
            resolve(value);
        };
        const done = () => {
            const got = Object.fromEntries(Object.entries(read).map(([k, fn]) => [k, fn()])), wrong = check?.(got);
            if (wrong) says.textContent = wrong;
            else end(got);
        };
        form.append(h('div.acts', null, says, h('button', { type: 'button', onclick: () => end(null) }, 'Cancel'), h('button.main', { type: 'button', onclick: done }, action)));
        box.addEventListener('keydown', (e) => {
            const area = e.target.tagName === 'TEXTAREA' && !e.ctrlKey;
            if (e.key === 'Escape') end(null);
            else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && !area) done();
            else return;
            e.preventDefault();
            e.stopPropagation();
        });
        form.addEventListener('submit', (e) => e.preventDefault());
        document.body.append(box);
        form.querySelector('input, select, textarea')?.focus();
    });
}

/**
 * A dialog of an app's own controls: `rows` of [label, control], or [null, element] for one that takes the
 * whole width. `make()` gives what the promise resolves to, or throws what is wrong, which is said beside
 * the button. Null when it was cancelled.
 */
export function form(title, action, rows, make, { wide = false } = {}) {
    return new Promise((resolve) => {
        const back = document.activeElement, says = h('span.says', { role: 'alert' }), go = h('button.main', { type: 'submit' }, action);
        const el = h('form', { autocomplete: 'off' }, h('h2', null, title), rows.map(([label, control], i) => { if (!label) return control; control.id ||= `form-${i}`; return [h('label', { for: control.id }, label), control]; }), h('div.acts', null, says, h('button', { type: 'button', onclick: () => end(null) }, 'Cancel'), go));
        const box = h('div#dialog', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, class: wide ? 'wide' : '' }, el);
        function end(v) { box.remove(); back?.focus?.(); resolve(v); }
        el.addEventListener('submit', (e) => { e.preventDefault(); try { end(make()); } catch (err) { says.textContent = err.message; } });
        box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(null); } });
        document.body.append(box);
        el.querySelector('input:not([type=date]), select, textarea')?.focus();
    });
}
