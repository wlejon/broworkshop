// lib/kit/test.js — helpers for headless test scripts.
//
// Test scripts are ES modules compiled in-process by bro-headless, so they
// import from /lib like any app module (and top-level await works):
//
//   // demos/foo/tests/test_main.js — run: scripts/validate.sh demos/foo
//   import { check, frames, waitFor, clickOn, setValue, shot, done } from "/lib/kit/test.js";
//   frames(10);
//   clickOn('#btn-load');
//   waitFor(() => /ready/.test(text('#status')), 'model loaded', 60000);
//   shot('loaded');
//   done();
//
// Failing is throwing: every check throws, and an uncaught throw makes
// bro-headless exit 1. `test(name, fn)` collects instead of stopping, and
// done() throws if any collected test failed.
//
// Globals from bro-headless used here: advanceTime/sleep, flush, click,
// mouseMove, keyDown/keyUp, textInput, screenshot. See bro docs/headless.md.

import { findWeights, missingWeights } from "./weights.js";

// --- test tiers -----------------------------------------------------------------

function env(k) {
    try { const p = globalThis.process || require('process'); return (p && p.env && p.env[k]) || ''; }
    catch (_) { return ''; }
}

/** True when running the quick test tier (`BRO_TEST_QUICK=1` or `BRO_TEST_TIER=quick`). */
export const QUICK = !!(
    globalThis.__BRO_TEST_QUICK ||
    /^(1|true|yes|quick)$/i.test(env('BRO_TEST_QUICK')) ||
    /^quick$/i.test(env('BRO_TEST_TIER'))
);

/** Return `quickVal` in the quick test tier, `fullVal` in the full test tier. */
export function tier(quickVal, fullVal) {
    return QUICK ? quickVal : fullVal;
}

// --- skipping -------------------------------------------------------------------

/** Log "SKIP: reason" and end the run with exit status 0 (nothing after it runs). */
export function skip(reason) {
    console.log('SKIP: ' + reason);
    process.exit(0);
}

/**
 * Weights an ML test needs: the absolute path (findWeights) when present,
 * else skip() naming what is missing. A test on a machine without the
 * weights passes as a skip instead of failing.
 */
export function needWeights(what, candidates, opts) {
    const p = findWeights(candidates, opts);
    if (!p) skip(missingWeights(what, candidates));
    return p;
}

// --- assertions -----------------------------------------------------------------

/** Throw `msg` unless cond is truthy. */
export function check(cond, msg) {
    if (!cond) throw new Error('check failed: ' + (msg || 'condition'));
}

/** Deep-equal via JSON. */
export function eq(actual, expected, msg) {
    const a = JSON.stringify(actual), b = JSON.stringify(expected);
    if (a !== b) throw new Error((msg || 'eq') + ': got ' + a + ', want ' + b);
}

/** |a - b| <= eps. */
export function near(a, b, eps, msg) {
    eps = eps == null ? 1e-6 : eps;
    if (!(Math.abs(a - b) <= eps)) throw new Error((msg || 'near') + ': ' + a + ' vs ' + b + ' (eps ' + eps + ')');
}

/** Expect fn to throw (optionally matching re). */
export function throws(fn, re, msg) {
    try { fn(); } catch (e) {
        if (re && !re.test(String((e && e.message) || e))) throw new Error((msg || 'throws') + ': wrong error ' + e);
        return;
    }
    throw new Error((msg || 'throws') + ': did not throw');
}

// --- collected tests ------------------------------------------------------------

let ran = 0, seen = 0, failures = [];
/** Which of a file's tests to run, by their places in it: `BRO_TESTS=1-5`, or `6-` for the sixth on. */
const PART = env('BRO_TESTS'), [FROM, TO] = PART ? (([a, b]) => [Number(a) || 1, Number(b) || Infinity])(PART.split('-')) : [1, Infinity];

/** Run fn, log ok/FAIL, keep going. Async fns are awaited when the caller awaits.
 *  globalThis.TEST_ONLY (set by a module imported before the tests) runs only the
 *  tests whose names contain it. A long file whose tests don't lean on one another
 *  can be run in parts side by side (BRO_TESTS, above). */
export function test(name, fn) {
    seen++;
    if (seen < FROM || seen > TO) return;
    if (globalThis.TEST_ONLY && !name.includes(globalThis.TEST_ONLY)) return;
    ran++;
    const fail = (e) => {
        failures.push(name);
        console.log('  FAIL ' + name + ': ' + ((e && e.message) || e));
    };
    try {
        const r = fn();
        if (r && typeof r.then === 'function') {
            return r.then(() => console.log('  ok   ' + name), fail);
        }
        console.log('  ok   ' + name);
    } catch (e) { fail(e); }
}

/** Print the tally; throw if any test() failed. Call once at the end. */
export function done(label) {
    console.log((label ? label + ': ' : '') + (ran - failures.length) + '/' + ran + ' passed' + (PART ? ` (tests ${PART} of ${seen})` : '') + (QUICK ? ' [quick]' : ''));
    if (PART && !ran) throw new Error(`no tests ran: BRO_TESTS=${PART}, of ${seen}`);
    if (failures.length) throw new Error(failures.length + ' failed: ' + failures.join(', '));
}

// --- time ---------------------------------------------------------------------

/** Advance n frames of virtual time (16 ms each) and flush. */
export function frames(n) {
    for (let i = 0; i < (n == null ? 1 : n); i++) advanceTime(16);
    flush();
}

/**
 * Pump the engine until pred() is truthy or `timeoutMs` of WALL time passes
 * (real threads — model loads, workers, child processes — need real time;
 * each step also advances virtual time so timers and callbacks deliver).
 * Returns the final pred() value.
 */
export function pumpUntil(pred, timeoutMs, stepMs) {
    const end = Date.now() + (timeoutMs == null ? 10000 : timeoutMs);
    const step = stepMs || 20;
    while (!pred()) {
        if (Date.now() > end) return pred();
        advanceTime(step);
    }
    return true;
}

/** pumpUntil that throws `msg` on timeout. */
export function waitFor(pred, msg, timeoutMs, stepMs) {
    if (!pumpUntil(pred, timeoutMs, stepMs)) {
        throw new Error('timed out waiting for ' + (msg || 'condition') + ' (' + (timeoutMs || 10000) + ' ms)');
    }
}

/**
 * waitFor at the wall-clock rate: each step advances `stepMs` (default 16)
 * of virtual time and sleeps out the rest of that much real time, so audio
 * plays, and a playhead moves, in real time rather than as fast as the loop
 * spins. For what is measured in wall time against playback (a stream's
 * request-to-audible latency). Throws `msg` on timeout.
 */
export function waitRealtime(pred, msg, timeoutMs, stepMs) {
    const end = Date.now() + (timeoutMs == null ? 10000 : timeoutMs);
    const step = stepMs || 16;
    while (!pred()) {
        if (Date.now() > end) {
            if (pred()) return;
            throw new Error('timed out waiting for ' + (msg || 'condition') + ' (' + (timeoutMs || 10000) + ' ms, real time)');
        }
        const t = Date.now();
        advanceTime(step);
        const left = step - (Date.now() - t);
        if (left > 0) wallSleep(left);
    }
}

/**
 * Advance VIRTUAL time in `stepMs` slices (default 50) until pred() is
 * truthy or `virtualMs` (default 10000) of game time has passed. For
 * in-engine simulation (physics, game loops) this is deterministic, unlike
 * the wall-clock pumpUntil. Returns the final pred() value.
 */
export function simUntil(pred, virtualMs, stepMs) {
    const step = stepMs || 50;
    for (let t = 0; t < (virtualMs == null ? 10000 : virtualMs); t += step) {
        if (pred()) return true;
        advanceTime(step);
        flush();
    }
    return !!pred();
}

// --- DOM ----------------------------------------------------------------------

/** querySelector that throws on a miss (or returns an element passed in). */
export function q(sel) {
    if (typeof sel !== 'string') return sel;
    const el = document.querySelector(sel);
    if (!el) throw new Error('no element matches ' + sel);
    return el;
}

/** Trimmed textContent of a selector. */
export function text(sel) { return q(sel).textContent.trim(); }

/** Center of an element in viewport coordinates. */
export function center(sel) {
    const r = q(sel).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * A real click through the engine's input pipeline (hit test, focus,
 * bubbling) at the element's center, or its first line's when its text wraps
 * over several (the middle of the whole can be another element's text).
 * Throws if the element has no box or another element is on top of that point.
 */
export function clickOn(sel, button) {
    const el = q(sel);
    // As a user would: scroll it into view first (nothing moves if it is).
    if (el.scrollIntoView) { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); flush(); }
    const lines = el.getClientRects ? el.getClientRects() : [];
    const r = lines.length > 1 ? lines[0] : el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) throw new Error('clickOn: ' + sel + ' has no box (hidden?)');
    // It keeps its box, and what is behind it takes the click.
    if (getComputedStyle(el).visibility !== 'visible') throw new Error('clickOn: ' + describe(el) + ' is not visible');
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = document.elementFromPoint ? document.elementFromPoint(x, y) : el;
    if (hit && hit !== el && !el.contains(hit) && !(hit.contains && hit.contains(el))) {
        throw new Error('clickOn: ' + sel + ' is covered by ' + describe(hit));
    }
    click(x, y, button || 0);
    flush();
}

/** Click into a field, replace its value by typing, and flush. */
export function typeInto(sel, value) {
    const el = q(sel);
    clickOn(el);
    el.value = '';
    textInput(String(value));
    flush();
}

/**
 * Set a control's value the way a user would leave it and fire input+change
 * (for ranges, selects, checkboxes: textInput cannot drive those).
 */
export function setValue(sel, value) {
    const el = q(sel);
    if (el.type === 'checkbox' || el.type === 'radio') el.checked = !!value;
    else el.value = String(value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    flush();
}

const SDLK = {
    Enter: 0x0d, Escape: 0x1b, Backspace: 0x08, Tab: 0x09, ' ': 0x20, Space: 0x20, Delete: 0x7f,
    ArrowRight: 0x4000004f, ArrowLeft: 0x40000050, ArrowDown: 0x40000051, ArrowUp: 0x40000052,
    Home: 0x4000004a, End: 0x4000004d, PageUp: 0x4000004b, PageDown: 0x4000004e,
};

/** Press and release a key through the engine: 'Enter', 'ArrowUp', 'a', '5'. mod = SDL keymod bits. */
export function press(key, mod) {
    const code = SDLK[key] != null ? SDLK[key] : key.length === 1 ? key.toLowerCase().charCodeAt(0) : null;
    if (code == null) throw new Error('press: unknown key ' + key);
    keyDown(code, 0, mod || 0);
    keyUp(code, 0, mod || 0);
    flush();
}

function describe(el) {
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
        (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '');
}

// --- output -------------------------------------------------------------------

/** Name of the app under test ('demos/stt-lab' -> 'demos_stt-lab'). */
export function appName() {
    const dir = String((globalThis.bro && bro.appDir) || '').replace(/\\/g, '/');
    const m = /\/(apps|games|demos|tools|ai|templates)\/([^/]+)\/?$/.exec(dir);
    return m ? m[1] + '_' + m[2] : dir.split('/').filter(Boolean).pop() || 'app';
}

/**
 * Screenshot to tests/out/shots/<app>-<name>.png (CWD = repo root, as
 * scripts/validate.sh runs), or crop to `sel`. Returns the path.
 */
export function shot(name, sel) {
    flush();
    const path = 'tests/out/shots/' + appName() + '-' + name + '.png';
    if (sel) screenshot(path, sel); else screenshot(path);
    return path;
}
