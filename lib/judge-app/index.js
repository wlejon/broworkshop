// judge-app — looks a running app over as somebody who has to use it: at three
// window sizes, empty and with its example, with each menu and dialog open, its
// panels narrow and its words longer, and by the keyboard alone. It says in
// sentences what is wrong and where. Runs in bro-headless, in the app's own page:
//
//     import { judgeApp, report } from '/lib/judge-app/index.js';
//     report(await judgeApp({ states: { 'a long list': () => app.fill(500) } }));

import { kindOf, nameOf, placeOf, selectorOf } from '/lib/site/judge/place.js';
import { lookAt, lookAtText, measure } from './look.js';
import { close, drag, example, finish, grips, isDialog, lengthen, open, openers, press, pressable, settle, tabs, walk } from './drive.js';

export { drag, press, settle };
export const SIZES = [[1280, 720], [1920, 1080], [2560, 1440]];
/** What can be found, for `only` and `fine`. */
export const FAULTS = { cut: 'text or a control cut off or out of reach', spill: 'text goes out of its box', over: 'one thing lies over another', contrast: 'too pale', small: 'letters too small', target: 'too small to press', label: 'a control without a name', keys: 'the keyboard does not come to it or not away', focus: 'the focus cannot be seen', dialog: 'a dialog that does not take the focus or does not close', scroll: 'scrolling that holds one fast', status: 'a status nobody sees or hears', error: 'the app threw' };
const RANK = { error: 0, warning: 1, note: 2 }, upper = (s) => s[0].toUpperCase() + s.slice(1), some = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`, short = (s, n = 32) => (s.length > n ? `${s.slice(0, n - 1)}\u2026` : s);

/**
 * Judges the app that is running. Gives `{ app, ok, faults, looked, left, text }`:
 * `faults` the worst first, each `{ fault, severity, what, selector, states,
 * sizes, more }`; `looked` the states that were seen, `left` those that were
 * not, with the reason; `ok` when there is no error and no warning.
 *
 * `states` are states of the app's own, by name: a function that brings it there,
 * or `{ go, back, of, sizes }` with what brings it back, a selector of the part
 * that is to be looked at alone, and sizes other than the first. `auto: false`
 * leaves out those that are found without help. `sizes`, `only` and `fine` (faults
 * or `{ fault, selector }`, for what is meant to be so) narrow it; after `budget`
 * seconds no new state is begun.
 */
export async function judgeApp({ states = {}, auto = true, sizes = SIZES, only, fine = [], budget = 90, progress } = {}) {
    for (const f of [...(only || []), ...fine.map((x) => (typeof x === 'string' ? x : x.fault))]) if (!FAULTS[f]) throw new Error(`no fault is called ${f}; there are ${Object.keys(FAULTS).join(', ')}`);
    const found = new Map(), looked = [], left = [], from = Date.now(), first = [innerWidth, innerHeight], small = sizes[0];
    let state = 'start', size = '', window_ = null;
    const pass = (fault, el) => (!only || only.includes(fault)) && !fine.some((x) => (typeof x === 'string' ? x === fault : x.fault === fault && (!x.selector || el?.matches(x.selector))));
    const add = (fault, severity, el, what, { key } = {}) => {
        if (!pass(fault, el)) return;
        // One fault of many like it is one: rows of a list, buttons of a bar.
        const k = `${fault}|${key || (el ? kindOf(el) : what)}`, had = found.get(k);
        // To name each place takes time: past a hundred it is enough to know that there are many.
        if (had && had.places.size >= 100 && RANK[severity] >= RANK[had.severity]) { had.states.add(state); if (size) had.sizes.add(size); return; }
        const selector = el ? selectorOf(el) : null;
        if (!had) { found.set(k, { fault, severity, what: el === document.documentElement ? `The page ${what}` : el ? `${upper(placeOf(el))} ${what}` : what, selector, states: new Set([state]), sizes: new Set(size ? [size] : []), places: new Set([selector]) }); return; }
        had.states.add(state); if (size) had.sizes.add(size); had.places.add(selector);
        if (RANK[severity] < RANK[had.severity]) Object.assign(had, { severity, selector, what: el ? `${upper(placeOf(el))} ${what}` : what });
    };
    const thrown = (e) => add('error', 'error', null, `The app threw: ${short(String(e.message || e.reason?.message || e.reason || e), 160)}`);
    addEventListener('error', thrown); addEventListener('unhandledrejection', thrown);

    const at = ([w, h]) => { if (window_ === `${w}x${h}`) return; resize(w, h); window_ = `${w}x${h}`; settle(1500); };
    const look = (name, at_ = [small], scope = null) => {
        state = name;
        for (const s of at_) { at(s); size = window_; if (scope && !scope.isConnected) break; lookAt(measure(add, scope), placeOf); }
        size = '';
        looked.push(name);
        progress?.(name);
    };
    /** One state; what goes wrong on the way to it is said, and the next is gone on to. */
    const step = (name, fn) => {
        if (Date.now() - from > budget * 1000) { left.push({ state: name, why: `the ${budget} s were over` }); return; }
        state = name;
        try { fn(); } catch (e) { left.push({ state: name, why: e.message }); } finally { size = ''; }
    };

    try {
        at(small);
        if (auto) {
            step('start', () => { settle(6000); look('start', sizes); });
            step('example', () => { const name = example(); if (name) look(`example ${short(name)}`, sizes); });
            // From here on nobody says yes: what asks before it throws work away or writes a file is refused.
            setDialogAnswer(false);
            step('keyboard', () => { at(small); size = window_; walk(add, kindOf); looked.push('keyboard'); });
            for (const [name, action] of [['how to play', 'howto'], ['playing', 'play']]) {
                const item = [...document.querySelectorAll(`.menu-item[data-action^="${action}"]`)].find(pressable);
                if (item) step(name, () => {
                    press(item); settle(1500); look(name, sizes);
                    if (action === 'howto') { const back = [...document.querySelectorAll('.menu-item[data-action="back"], .menu-item[data-action="title"]')].find(pressable); if (back) press(back); settle(500); } else { keyDown('Escape'); keyUp('Escape'); settle(800); look('paused'); }
                });
            }
            step('menus and dialogs', () => {
                at(small);
                for (const opener of openers()) {
                    const name = short(nameOf(opener) || opener.id || 'a button');
                    if (Date.now() - from > budget * 1000) { left.push({ state: `open ${name}`, why: `the ${budget} s were over` }); break; }
                    if (!pressable(opener)) continue;
                    state = `open ${name}`;
                    const got = open(opener);
                    if (!got) continue;
                    if (!got.over) { if (got.changed) look(`after ${name}`); continue; }
                    const dialog = isDialog(got.over);
                    look(`open ${name}`, [small], got.over);
                    if (dialog && !got.over.contains(document.activeElement)) add('dialog', 'warning', got.over, 'comes up and does not take the focus, so the keyboard goes on under it');
                    const how = close(got.over, opener);
                    if (how !== 'escape') add('dialog', how ? 'warning' : 'error', got.over, how ? 'is not closed by Escape' : 'could not be closed: not by Escape, its buttons, or a press beside it');
                    if (!how) { left.push({ state: 'other menus', why: `what \u201c${name}\u201d opened stayed` }); break; }
                }
            });
            for (const el of tabs()) { const name = short(nameOf(el) || el.id); step(`tab ${name}`, () => { at(small); if (press(el)) { settle(1500); look(`tab ${name}`); } }); }
            step('narrow panels', () => {
                at(small);
                for (const g of grips()) for (const by of [-400, 400]) {
                    const went = drag(g, by);
                    if (Math.abs(went) < 8) continue;
                    look(`${by < 0 ? 'left' : 'right'} panel narrow`);
                    if (g.isConnected) drag(g, -went);
                }
            });
        }
        for (const [name, how] of Object.entries(states)) step(name, () => {
            at(small);
            finish((how.go || how)({ press, settle, drag }), name); settle();
            const part = how.of ? document.querySelector(how.of) : null;
            if (how.of && !part) throw new Error(`there is no ${how.of}`);
            look(name, how.sizes || [small], part);
            if (how.back) { finish(how.back({ press, settle, drag }), name); settle(); }
        });
        if (auto) step('longer words', () => {
            at(small);
            const back = lengthen(), was = new Set(found.keys());
            // What only longer words break is no fault yet, and one in the next language.
            try { size = window_; lookAtText(measure((fault, severity, el, what, more = {}) => { if (!was.has(`${fault}|${more.key || kindOf(el)}`)) add(fault, 'note', el, `with words two fifths longer ${what}`, more); }), placeOf); } finally { back(); }
            looked.push('longer words');
        });
    } finally {
        removeEventListener('error', thrown); removeEventListener('unhandledrejection', thrown);
        resize(...first); setDialogAnswer(true);
    }
    const faults = [...found.values()].map(({ places, ...f }) => ({ ...f, states: [...f.states], sizes: [...f.sizes], more: places.size - 1 })).sort((a, b) => RANK[a.severity] - RANK[b.severity] || b.states.length - a.states.length);
    const out = { app: document.title || 'app', ok: !faults.some((f) => f.severity !== 'note'), faults, looked, left, seconds: Math.round((Date.now() - from) / 1000) };
    out.text = textOf(out);
    return out;
}

const where = (f, all) => `${f.states.length > 2 && f.states.length >= all - 1 ? 'everywhere' : f.states.length > 2 ? `${f.states.slice(0, 2).join(', ')} and ${f.states.length - 2} more` : f.states.join(', ')}${f.sizes.length === 1 && f.sizes[0] !== '1280x720' ? ` at ${f.sizes[0]}` : ''}`;
const sentence = (f) => `${f.what}${f.more > 0 ? ` (and ${f.more} more like it)` : ''}`;
const count = (r, s) => r.faults.filter((f) => f.severity === s).length;

/** What was found, as lines to read. */
export function textOf(r) {
    return [`${r.app}: ${some(r.looked.length, 'state')} looked at in ${r.seconds} s. ${r.faults.length ? `${some(count(r, 'error'), 'error')}, ${some(count(r, 'warning'), 'warning')}, ${some(count(r, 'note'), 'note')}.` : 'Nothing was found.'}`,
        ...r.faults.map((f) => `${f.severity.padEnd(7)} ${f.fault.padEnd(8)} ${where(f, r.looked.length)}: ${sentence(f)}${f.selector ? `  [${f.selector}]` : ''}`),
        ...r.left.map((l) => `not seen  ${l.state}: ${l.why}`)].join('\n');
}

/** Writes a report to the log in the form that scripts/judge-apps.sh gathers: a line for each finding, its fields between tabs. */
export function report(r) {
    const line = (...fields) => console.log(`@judge\t${fields.map((x) => String(x).replace(/[\t\r\n]+/g, ' ')).join('\t')}`);
    for (const f of r.faults) line(f.severity, f.fault, where(f, r.looked.length), sentence(f), f.selector || '');
    for (const l of r.left) line('left', '-', l.state, l.why, '');
    line('done', count(r, 'error'), count(r, 'warning'), count(r, 'note'), r.looked.length, r.seconds);
    return r;
}
