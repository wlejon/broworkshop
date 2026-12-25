// read.js — a tour as a text: what is said, and under it what is done to the app as it is said.
//
//   # House
//
//   (0.3) Say what you want, a [brief]bungalow for two.
//       > brief: type "a bungalow for a couple, 80 m2" in #words; press Enter; wait until the plans are there
//
// Paragraphs, cues and pauses are an explainer's (explain/read.js). What is done comes one after another:
//
//   point X                    the pointer goes to it
//   click X
//   type "text" [in X]         clicks into X and types, in place of what stood there
//   press Ctrl+Z               a key, shown as it is pressed
//   drag X to Y
//   scroll X down 6            by so many lines, or up
//   zoom X [by 1.8]            the picture goes nearer to it; `zoom out` shows the whole window
//   highlight X [as "words"] [for 3]    the rest is darker for 2.5 seconds, with a few words beside it
//   wait until C               the film leaves out what the app takes for it
//   watch until C              the film goes on meanwhile: for what is worth seeing
//   rest 1.5                   seconds
//   still name [of X]          a picture of the window, or of X, into a file: for a README
//
// X is a control by the words on it, `"Do it"`; by a selector that begins with `#`, `.` or `[`; or a place that the
// tour's script has given a name. C is `X shows "words"`, `X is there`, `X is gone`, `settled` (3D and its light), or a
// name the script has given to something that must be true.

import { readActs } from '../explain/read.js';

const wrong = (what) => { throw new Error(what); };
const KEYS = new Set(['Enter', 'Escape', 'Tab', 'Space', 'Backspace', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const HELD = { ctrl: 'ctrlKey', shift: 'shiftKey', alt: 'altKey', meta: 'metaKey' };

/** What a target is: { words }, { css } or { name }. */
export function parseTarget(source) {
    const s = source.trim(), q = /^"([^"]+)"$/.exec(s);
    if (q) return { words: q[1] };
    if (/^[#.[]/.test(s)) return { css: s };
    return /^[\p{L}\d][\p{L}\d' -]*$/u.test(s) ? { name: s } : wrong(`"${s}" is no control: "its words", a selector that begins with #, . or [, or a name of yours`);
}

/** What is waited for: { shows, target }, { there }, { gone }, { settled } or { name }. */
export function parseCondition(source) {
    const s = source.trim();
    let m;
    if (s === 'settled') return { settled: true };
    if ((m = /^(.+?) shows "([^"]+)"$/.exec(s))) return { target: parseTarget(m[1]), shows: m[2] };
    if ((m = /^(.+?) is (there|gone)$/.exec(s)) && /^["#.[]/.test(m[1])) return { target: parseTarget(m[1]), [m[2]]: true };
    return /^[\p{L}\d][\p{L}\d' -]*$/u.test(s) ? { name: s } : wrong(`"${s}" is nothing to wait for`);
}

function parseKey(source) {
    const parts = source.split('+').map((p) => p.trim()), last = parts.pop(), held = {};
    for (const p of parts) held[HELD[p.toLowerCase()] || wrong(`"${p}" is not held down with a key: Ctrl, Shift, Alt or Meta`)] = true;
    if (!KEYS.has(last) && !/^[a-z0-9]$/i.test(last)) wrong(`there is no key "${last}"`);
    return { do: 'press', key: last.length === 1 ? last.toLowerCase() : last === 'Space' ? ' ' : last, held, shown: [...parts, last].join('+') };
}

const FORMS = [
    [/^(point|click)(?: (?:to|at|on))? (.+)$/, ([, act, x]) => ({ do: act, target: parseTarget(x) })],
    [/^type "([^"]+)"(?: in (.+))?$/, ([, text, x]) => ({ do: 'type', text, ...(x ? { target: parseTarget(x) } : {}) })],
    [/^press (\S+)$/, ([, k]) => parseKey(k)],
    [/^drag (.+?) to (.+)$/, ([, x, y]) => ({ do: 'drag', target: parseTarget(x), to: parseTarget(y) })],
    [/^scroll (.+) (up|down) (\d+)$/, ([, x, way, n]) => ({ do: 'scroll', target: parseTarget(x), lines: (way === 'up' ? -1 : 1) * Number(n) })],
    [/^zoom out$/, () => ({ do: 'zoom', target: null })],
    [/^zoom (.+?)(?: by (\d+(?:\.\d+)?))?$/, ([, x, by]) => ({ do: 'zoom', target: parseTarget(x), ...(by ? { by: Number(by) } : {}) })],
    [/^highlight (.+?)(?: as "([^"]+)")?(?: for (\d+(?:\.\d+)?))?$/, ([, x, note, n]) => ({ do: 'highlight', target: parseTarget(x), note: note || '', seconds: n ? Number(n) : 2.5 })],
    [/^(wait|watch) until (.+)$/, ([, act, c]) => ({ do: act, until: parseCondition(c) })],
    [/^rest (\d+(?:\.\d+)?)$/, ([, n]) => ({ do: 'rest', seconds: Number(n) })],
    [/^still ([\w-]+)(?: of (.+))?$/, ([, name, x]) => ({ do: 'still', name, ...(x ? { target: parseTarget(x) } : {}) })],
];

/** One thing that is done, as data; throws what is amiss with it. */
export function parseStep(source) {
    const s = source.trim().replace(/\s+/g, ' ');
    for (const [form, make] of FORMS) { const m = form.exec(s); if (m) return make(m); }
    return wrong(`"${s}" is nothing I can do: point, click, type, press, drag, scroll, zoom, highlight, wait until, watch until, rest or still`);
}

/** A tour's text as data, { title, script, acts }, as readExplainer gives an explainer's. Throws all that is amiss, by line. */
export const readTour = (source) => readActs(source, parseStep, 'tour');

/** Throws when a tour uses names that its script does not give: `names` of places, `when` of what is waited for. Two stills of one name too. */
export function checkTour({ acts }, { names = {}, when = {} } = {}) {
    const problems = [], stills = new Set();
    for (const { source, commands } of acts) for (const c of commands) {
        for (const t of [c.target, c.to, c.until && c.until.target]) if (t && t.name && !names[t.name]) problems.push(`line ${source}: no place is called "${t.name}"${Object.keys(names).length ? `; there are ${Object.keys(names).join(', ')}` : ''}`);
        if (c.until && c.until.name && !when[c.until.name]) problems.push(`line ${source}: it is not said what "${c.until.name}" means${Object.keys(when).length ? `; there are ${Object.keys(when).join(', ')}` : ''}`);
        if (c.do === 'still') { if (stills.has(c.name)) problems.push(`line ${source}: there is a still ${c.name} already`); stills.add(c.name); }
    }
    if (problems.length) throw new Error(`tour:\n${problems.join('\n')}`);
}
