// drive.js — brings a running app into its states as a person would: its example
// loaded, its menus and dialogs opened and closed, its tabs, its panels drawn
// narrow, its words made longer, and the Tab key pressed from end to end.

import { nameOf } from '/lib/site/judge/place.js';
import { FOCUS, measure, seen } from './look.js';

const list = (sel, in_ = document) => [...in_.querySelectorAll(sel)], middle = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
/** Whether one could press it now: it is there, enabled, in the window and not under something. */
export function pressable(el) {
    if (!el.isConnected || el.disabled || el.matches('.disabled, [aria-disabled="true"]')) return false;
    const r = el.getBoundingClientRect(), [x, y] = middle(el);
    if (!(r.width > 0 && r.height > 0) || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
    const top = document.elementFromPoint(x, y);
    return !!top && (el.contains(top) || top.contains(el));
}
export function press(el) { el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); flush(); if (!pressable(el)) return false; click(...middle(el)); return true; }

/** Runs the app until its text and its elements stay as they are, or for `ms` of real time; what says it is busy is given longer. */
export function settle(ms = 2500, busy = 20000) {
    const from = Date.now(); let last = '', same = 0;
    for (;;) {
        advanceTime(33);
        const now = `${document.getElementsByTagName('*').length} ${document.body.textContent.length}`, held = !!document.querySelector('[aria-busy="true"]'), spent = Date.now() - from;
        same = now === last ? same + 1 : 0; last = now;
        if ((same >= 8 && !held) || spent > (held ? busy : ms)) return;
        wallSleep(4);
    }
}
/** Runs the app until a promise is settled; gives its value. */
export function finish(value, what, ms = 60000) {
    if (typeof value?.then !== 'function') return value;
    let out, bad, over = false;
    value.then((x) => { out = x; over = true; }, (e) => { bad = e; over = true; });
    if (!waitUntil(() => over, ms)) throw new Error(`${what} did not end in ${ms / 1000} s`);
    if (bad) throw bad;
    return out;
}

/** Loads the first example that a list or a button offers; gives its name, or null where there is none. */
export function example() {
    for (const s of list('select')) {
        if (!/example|sample|preset|demo/i.test(`${s.id} ${s.name} ${s.getAttribute('aria-label')} ${s.title}`) || s.disabled) continue;
        const o = [...s.options].find((x) => x.value && !x.disabled && x.value !== s.value);
        if (!o) continue;
        const name = o.textContent.trim();
        s.value = o.value;
        for (const type of ['input', 'change']) s.dispatchEvent(new Event(type, { bubbles: true }));
        settle(8000);
        return name;
    }
    const b = list('button, [role="button"]').find((x) => /^(load |open |try |show )?(an? |the )?(example|sample|demo)/i.test(nameOf(x)) && pressable(x));
    if (!b) return null;
    const name = nameOf(b);
    press(b); settle(8000);
    return name;
}

// ---- what comes up -------------------------------------------------------------------------------
const OPENS = /(\.\.\.|\u2026|\u25be|\u25bc|\u22ee|\u22ef|\u2630|\u2699)\s*$|^(menu|more|settings?|options|preferences|help|about|info|shortcuts|keys|keyboard|how to play|insert|filter|\?)$/i;
const NEVER = /\b(delete|remove|quit|exit|close|publish|send|buy|play|record|download|reset|clear|export|save|share|print|upload|reload|restart|log ?out|sign ?out|call|update|install)/i;
/** What opens a menu or a dialog, as far as its name or its markup says so. What it could do harm with is left alone. */
export function openers(most = 14) {
    return list('button, [role="button"], summary, [aria-haspopup], [popovertarget]').filter((el) => {
        const name = nameOf(el);
        if (NEVER.test(name) || el.closest('[role="menu"], dialog') || el.getAttribute('aria-haspopup') === 'false') return false;
        return el.matches('[aria-haspopup], [popovertarget], summary') || OPENS.test(name);
    }).filter(pressable).slice(0, most);
}

const floats = () => { const v = measure(() => {}); return v.all.filter((it) => (/absolute|fixed/.test(it.s.position) || it.el.localName === 'dialog' || it.el.hasAttribute('popover')) && seen(it) && it.r.width * it.r.height > 1500 && it.el.getAttribute('role') !== 'tooltip').map((it) => it.el); };
const there = (el) => el.isConnected && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';

/** Presses an opener: `{ over }`, what came up over the app, or `{ over: null, changed }` where something else did or did not. */
export function open(el) {
    const before = new Set(floats()), size = document.getElementsByTagName('*').length, text = document.body.textContent.length, was = el.closest('details')?.open;
    if (!press(el)) return null;
    settle(1500);
    const fresh = floats().filter((x) => !before.has(x)), tops = fresh.filter((x) => !fresh.some((o) => o !== x && o.contains(x)));
    const area = (x) => { const r = x.getBoundingClientRect(); return r.width * r.height; };
    const over = tops.sort((a, b) => area(b) - area(a))[0] || null;
    return { over, changed: document.getElementsByTagName('*').length !== size || document.body.textContent.length !== text || el.closest('details')?.open !== was };
}
/** Closes what came up: `escape` where that key does, else how it was done, or null where nothing did. */
export function close(over, opener) {
    const gone = () => { settle(600); return !there(over); };
    keyDown('Escape'); keyUp('Escape');
    if (gone()) return 'escape';
    const b = [/^cancel$/i, /^(close|done|back|dismiss|got it|ok|\u00d7|\u2715|\u2716|x)$/i].map((re) => list('button, [role="button"], .menu-item', over).find((x) => re.test(nameOf(x)) && pressable(x))).find(Boolean);
    if (b && press(b) && gone()) return 'button';
    if (opener.isConnected && pressable(opener) && press(opener) && gone()) return 'opener';
    click(2, innerHeight - 3);
    if (gone()) return 'outside';
    over.close?.(); over.hidePopover?.();
    return gone() ? 'script' : null;
}
/** Whether it is a dialog, which has to take the focus, or a menu, which may leave it where one writes. */
export const isDialog = (el) => el.matches('dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"], #dialog') || !!el.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], form');

export const tabs = (most = 10) => list('[role="tab"], .k-tabs button, button[data-tab]').filter((el, i, all) => all.indexOf(el) === i && pressable(el) && !NEVER.test(nameOf(el))).slice(0, most);

/** The narrow strips between panels that can be dragged sideways. */
export function grips(most = 3) {
    return measure(() => {}).all.filter((it) => /^(ew|col)-resize$/.test(it.s.cursor) && seen(it) && it.r.width <= 24 && it.r.height > 80 && pressable(it.el)).map((it) => it.el).slice(0, most);
}
/** Drags a strip by so many px; gives how far it went. */
export function drag(el, by) {
    const [x, y] = middle(el), to = Math.max(4, Math.min(innerWidth - 4, x + by));
    mouseMove(x, y); mouseDown(x, y); advanceTime(16);
    for (let i = 1; i <= 4; i++) { mouseMove(x + (to - x) * i / 4, y); advanceTime(16); }
    mouseUp(to, y); settle(800);
    return el.isConnected ? middle(el)[0] - x : 0;
}

/** Makes the words of buttons, labels and headings two fifths longer, as another language does; gives what puts them back. */
export function lengthen() {
    const more = ' und noch ein paar lange Worte dazu, die auch gelesen werden', done = [];
    for (const el of list('button, label, th, summary, h1, h2, h3, [role="tab"], [role="menuitem"], a[href]')) for (const n of el.childNodes) {
        const was = n.nodeType === 3 ? n.data : '', length = was.trim().length;
        if (length < 3 || !/\p{L}{2}/u.test(was)) continue;
        n.data = `${was.trimEnd()}${more.slice(0, Math.ceil(length * 0.4) + 1)}`;
        done.push([n, was, n.data]);
    }
    flush();
    return () => { for (const [n, was, now] of done) if (n.data === now) n.data = was; flush(); };
}

// ---- the keyboard --------------------------------------------------------------------------------
const LOOKS = ['outlineStyle', 'outlineWidth', 'outlineColor', 'boxShadow', 'borderTopColor', 'borderBottomColor', 'borderTopWidth', 'borderBottomWidth', 'backgroundColor', 'color', 'textDecorationLine', 'opacity', 'transform'];
/** What an element, what it stands in and what stands in it (a caret, a frame) look like, as far as the focus could change it. */
function looks(el) {
    return [el, el.parentElement, ...[...el.querySelectorAll(':scope > *, :scope > * > *')].slice(0, 60)].filter(Boolean).map((e) => { const s = getComputedStyle(e), none = s.outlineStyle === 'none' || !(parseFloat(s.outlineWidth) > 0); return LOOKS.map((k) => (none && k.startsWith('outline') ? '' : s[k])).join(); }).join('|');
}
const tab = () => { keyDown('Tab'); keyUp('Tab'); return document.activeElement; };
/** What takes Tab for itself, as an editor may. */
const writes = (el) => el.matches('textarea, [contenteditable]:not([contenteditable="false"])');

/**
 * Presses Tab from the first control to the last and says what it does not come
 * to, where it stays, and what does not show that it has the focus.
 */
export function walk(say, kind, most = 160) {
    const v = measure(say), usable = (el) => !el.disabled && el.getAttribute('tabindex') !== '-1' && seen(v.of.get(el)) && !el.closest('[inert]') && !(el.localName === 'summary' && el.parentElement?.localName !== 'details'), all = list(FOCUS).filter(usable);
    if (!all.length) { if (list('button, input, select, .menu-item').length === 0 && v.all.some((it) => it.s.cursor === 'pointer')) say('keys', 'warning', document.body, 'has things to press and nothing that the keyboard comes to'); return 0; }
    document.activeElement?.blur?.();
    const before = new Map(all.map((el) => [el, looks(el)])), been = new Set(), kinds = new Set();
    let last = null, stuck = 0, whole = false;
    for (let i = 0; i < most; i++) {
        let el = tab();
        if (el === last && el && el !== document.body) {
            if (++stuck > 3) break;
            // It took the key. An editor may, if there is another way out; the rest goes on from what is after it.
            if (!writes(el) && all.length > 1) say('keys', 'error', el, 'does not let go of the focus: Tab stays on it');
            else if (writes(el)) say('keys', 'note', el, 'takes Tab for itself, so the keyboard comes no further than it');
            const next = all.slice(all.indexOf(el) + 1).find((x) => !el.contains(x) && !been.has(x) && x.isConnected);
            if (!next) break;
            next.focus(); el = document.activeElement;
        } else stuck = 0;
        if (!el || el === document.body || el === document.documentElement) { if (been.size) { whole = true; break; } last = el; if (i > 2) break; continue; }
        if (been.has(el)) { whole = true; break; }
        been.add(el); last = el;
        const k = kind(el);
        if (kinds.has(k) || !before.has(el) || el.matches('canvas, iframe') || writes(el)) continue;
        kinds.add(k);
        if (looks(el) !== before.get(el)) continue;
        advanceTime(200);                                          // it may come slowly
        if (document.activeElement === el && looks(el) === before.get(el)) say('focus', 'warning', el, 'does not show that it has the focus');
    }
    document.activeElement?.blur?.();
    if (!whole) return been.size;
    const missed = all.filter((el) => !been.has(el) && el.isConnected && !el.matches('input[type="radio"], iframe') && ![...been].some((b) => el.contains(b) && writes(el)));
    for (const el of missed) say('keys', 'warning', el, 'is not come to by Tab');
    return been.size;
}
