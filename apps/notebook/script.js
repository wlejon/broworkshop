// script.js: cells of JavaScript, and values in prose.
//
// The code of a cell is the body of an async function. The names its top level makes
// are for the other cells, theirs are there by name, and so is what is listed in
// `BUILT_IN`. The last expression is the cell's result; what `show` and `print` were
// given stands before it.

import * as algebra from '/lib/algebra/index.js';
import { figure as plainFigure, marks, transform } from '/lib/figure/index.js';
import * as frames from '/lib/frame/index.js';
import { fromMarkdown, node, text } from '/lib/prose/index.js';
import { CellError } from './cells.js';
import { forScript } from './maths.js';
import { namesIn, tokens, withoutImports } from './names.js';
import { Html, Tex, canvasPiece, numberText, piecesOf, valueText } from './pieces.js';
import { sound } from './sound.js';

const LINES = 2000;   // of print, kept
/** What a cell can call without importing it. */
export const BUILT_IN = ['figure', 'marks', 'transform', 'frame', 'stats', 'algebra', 'show', 'print', 'console', 'canvas', 'sound', 'tex', 'html', 'use', 'onStop'];

/** Figures as wide as the notebook's text, on white, unless they say otherwise. */
const figure = (data, spec) => (spec === undefined && data && (data.marks || data.panels) ?plainFigure({ size: 'page', theme: 'light', ...data }) : plainFigure(data, { size: 'page', theme: 'light', ...spec }));

// ---- Names ----

export function scriptNames(source) {
    const code = withoutImports(source), n = namesIn(code);
    return { defines: n.defines, uses: n.uses, sets: n.sets };
}

// ---- Which line went wrong ----

const PLACE = /([^\s()]*?):(\d+):(\d+)/;
const label = (s) => s.replace(/\d+/g, '#');
const inside = (code) => `"use strict"; return (async () => { ${code}\n})()`;
let shifts = null;
/** How the engine counts the lines of a made function, found out by making one that fails on its third line. */
function calibrate() {
    if (shifts) return shifts;
    shifts = { file: null, by: 0, syntax: null };
    try { new Function('"use strict"; return (() => { \n\nthrow new Error("here");\n})()')(); } catch (error) {
        const frame = String(error.stack || '').split('\n').map((l) => PLACE.exec(l)).find(Boolean);
        if (frame) { shifts.file = label(frame[1]); shifts.by = Number(frame[2]) - 3; }
    }
    try { new Function(inside('\n\nconst = 1;')); } catch (error) { const at = said(error.message); if (at) shifts.syntax = at - 3; }
    return shifts;
}
const said = (message) => { const m = /\bline (\d+)|:(\d+):\d+/i.exec(message); return m ? Number(m[1] || m[2]) : 0; };
function lineOf(error, count) {
    const c = calibrate();
    let line = 0;
    if (error instanceof SyntaxError && c.syntax !== null && said(error.message)) line = said(error.message) - c.syntax;
    else if (c.file !== null) for (const l of String(error.stack || '').split('\n')) { const m = PLACE.exec(l); if (m && label(m[1]) === c.file) { line = Number(m[2]) - c.by; break; } }
    return line >= 1 && line <= count ? line : 0;
}

// ---- Running ----

/** Drawing by hand: `canvas(w, h, (g, w, h, t) => ..., { animate: true })`, `t` in seconds. */
function drawing(say) {
    return (width, height, paint, { animate = false } = {}) => {
        if (!(width > 0 && height > 0) || typeof paint !== 'function') throw new TypeError('canvas(width, height, (g, width, height, t) => ...)');
        const c = document.createElement('canvas'), g = c.getContext('2d'), scale = globalThis.devicePixelRatio || 1, state = { t: 0 };
        c.width = Math.round(width * scale); c.height = Math.round(height * scale);
        c.style.width = `${width}px`; c.style.height = `${height}px`;
        const frame = () => { g.setTransform(scale, 0, 0, scale, 0, 0); g.clearRect(0, 0, width, height); paint(g, width, height, state.t); };
        frame();
        if (animate && !(globalThis.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
            let on = true, began = null;
            const next = (now) => {
                if (!on) return;
                if (began === null) began = now;
                state.t = (now - began) / 1000;
                try { frame(); } catch (error) { on = false; console.error(error); return; }
                requestAnimationFrame(next);
            };
            requestAnimationFrame(next);
            say.stop(() => { on = false; });
        }
        return canvasPiece(c, width, height, paint, state);
    };
}

/** Runs a cell of JavaScript: `{ values, outputs }`. `folder`: where the notebook is. */
export async function runScript(source, scope, say, folder = '') {
    const code = withoutImports(source), n = namesIn(code), { last } = n, out = [], values = new Map(), began = performance.now();
    let shownAt = began;
    const put = (pieces) => {
        out.push(...pieces);
        const now = performance.now();
        if (now - began > 200 && now - shownAt > 100) { shownAt = now; say.show([...out]); }
    };
    const print = (...list) => {
        const line = list.map((v) => valueText(v)).join(' '), before = out[out.length - 1];
        if (before && before.printed) { if (before.printed++ < LINES) before.text += `\n${line}`; else if (before.printed === LINES + 1) before.text += '\n\u2026'; put([]); } else put([{ type: 'text', text: line, printed: 1 }]);
    };
    const built = {
        figure, marks, transform, stats: frames, algebra, sound, print,
        frame: (...a) => frames.frame(...a),
        show: (...list) => { put(list.flatMap((v) => piecesOf(v))); },
        console: { log: print, info: print, warn: print, error: print, debug: print },
        canvas: drawing(say),
        tex: (s, ...parts) => new Tex(Array.isArray(s) && s.raw ? String.raw(s, ...parts.map((p) => (typeof p === 'number' ? numberText(p) : p && p.k ? algebra.toTex(p) : p))) : String(s)),
        html: (s, ...parts) => new Html(Array.isArray(s) && s.raw ? s.map((q, i) => q + (i < parts.length ? parts[i] : '')).join('') : String(s)),
        use: (path) => (/^\.{1,2}\//.test(path) ? import(require('path').resolve(folder || '.', path).replace(/\\/g, '/')) : import(path)),
        onStop: (f) => say.stop(f),
    };
    // The value of the last expression is caught where it stands, so that every line keeps its number.
    let body = code, lone = '';
    if (last && last.value) body = `${code.slice(0, last.at)}__out.value = (${code.slice(last.from, last.end)});${code.slice(last.end)}`;
    else if (last && ['const', 'let', 'var'].includes(last.first)) { const made = namesIn(code.slice(last.at, last.end)).defines; if (made.length === 1) [lone] = made; }
    const keep = `__out.names = { ${n.defines.map((d) => `${d}: () => ${d}`).join(', ')} };`;
    const given = new Map(BUILT_IN.filter((b) => n.uses.includes(b)).map((b) => [b, built[b]]));
    for (const [k, v] of scope) given.set(k, forScript(v));
    const box = { value: undefined, names: {} };
    try {
        const f = new Function('__out', ...given.keys(), inside(`${keep} ${body}`));
        await f(box, ...given.values());
    } catch (thrown) {
        const error = thrown instanceof Error ? thrown : new Error(valueText(thrown)), wrong = new CellError(`${error.name && error.name !== 'Error' ? `${error.name}: ` : ''}${error.message}`, lineOf(error, source.split('\n').length));
        wrong.items = out; wrong.cause = error;
        throw wrong;
    }
    for (const d of n.defines) { try { values.set(d, box.names[d]()); } catch { values.set(d, undefined); } }
    if (last && last.value) out.push(...piecesOf(box.value, /^[A-Za-z_$][\w$]*$/.test(code.slice(last.from, last.end)) ? code.slice(last.from, last.end) : ''));
    else if (lone && (typeof values.get(lone) !== 'function' || values.get(lone).tex)) out.push(...piecesOf(values.get(lone), lone));
    return { values, outputs: out };
}

// ---- Prose with values in it ----

const OPEN = '\ue000', CLOSE = '\ue001', HELD = /\ue000(\d+)\ue001/;

/** Prose whose {=expression} parts are cut out: `{ text, parts: [{ code, line }] }`. Code is left alone. */
export function readProse(source) {
    const parts = [];
    let out = '', i = 0, line = 1, fence = null;
    while (i < source.length) {
        if (i === 0 || source[i - 1] === '\n') {
            const end = source.indexOf('\n', i), whole = source.slice(i, end < 0 ? source.length : end), m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(whole);
            if (m || fence) {
                if (!fence) fence = m[1]; else if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = null;
                out += whole; i += whole.length;
                if (end >= 0) { out += '\n'; i++; line++; }
                continue;
            }
        }
        const ticks = /^`+/.exec(source.slice(i, i + 20));
        if (ticks) {
            const close = source.indexOf(ticks[0], i + ticks[0].length), to = close < 0 ? i + ticks[0].length : close + ticks[0].length, span = source.slice(i, to);
            out += span; line += span.split('\n').length - 1; i = to;
            continue;
        }
        if (source.startsWith('{=', i)) {
            // Up to the brace that ends it, as JavaScript counts them.
            const rest = source.slice(i + 2), cut = rest.search(/\n\s*\n|$/), list = tokens(rest.slice(0, cut));
            let depth = 0, end = -1;
            for (const t of list) if (t.t === 'op') { if (t.v === '{' || t.v === '${') depth++; else if (t.v === '}' && !depth--) { end = t.at; break; } }
            if (end >= 0) { out += OPEN + parts.length + CLOSE; parts.push({ code: rest.slice(0, end).trim(), line }); line += rest.slice(0, end).split('\n').length - 1; i += end + 3; continue; }
        }
        if (source[i] === '\n') line++;
        out += source[i++];
    }
    return { text: out, parts };
}

export function proseNames(source) {
    const uses = new Set();
    for (const p of readProse(source).parts) for (const u of namesIn(`(${p.code})`).uses) uses.add(u);
    return { defines: [], uses: [...uses] };
}

/** Pictures named beside the notebook, by their whole path. */
function placed(n, folder) {
    const kids = n.children.map((c) => placed(c, folder)), made = kids.some((c, i) => c !== n.children[i]) ? n.copy(kids) : n, { src } = made.attrs;
    if (!src || !folder || /^[a-z][a-z\d+.-]+:/i.test(src)) return made;
    return made.withAttrs({ src: require('path').resolve(folder, src).replace(/\\/g, '/') });
}

export function runProse(source, scope, folder = '') {
    const { text: words, parts } = readProse(source), doc = placed(fromMarkdown(words), folder);
    if (!parts.length) return { values: new Map(), outputs: [{ type: 'prose', doc }] };
    const given = new Map([['algebra', algebra], ['stats', frames], ...[...scope].map(([k, v]) => [k, forScript(v)])]);
    const got = parts.map(({ code, line }) => {
        try { return new Function(...given.keys(), `"use strict"; return (${code}\n);`)(...given.values()); } catch (error) { throw new CellError(`{=${code}}: ${error.message}`, line); }
    });
    const inTex = (v) => (typeof v === 'number' ? numberText(v, 4).replace(/e(-?\d+)$/, ' \\cdot 10^{$1}') : v && v.k ? algebra.toTex(v) : typeof v === 'function' && v.tex ? v.tex : `\\text{${valueText(v)}}`);
    const put = (n) => {
        if (n.isText) {
            if (!HELD.test(n.text)) return [n];
            return n.text.split(/(\ue000\d+\ue001)/).filter(Boolean).map((s) => {
                const m = HELD.exec(s), v = m && got[m[1]];
                if (!m) return text(s, n.marks);
                if ((v && v.k) || (typeof v === 'function' && v.tex)) return node('math', { latex: inTex(v) }).withMarks(n.marks);
                return text(typeof v === 'number' ? numberText(v, 4) : valueText(v) || ' ', n.marks);
            });
        }
        if (n.type === 'math' || n.type === 'formula') return [HELD.test(n.attrs.latex) ? n.withAttrs({ latex: n.attrs.latex.replace(/\ue000(\d+)\ue001/g, (_, k) => inTex(got[k])) }) : n];
        return [n.children.length ? n.copy(n.children.flatMap(put)) : n];
    };
    return { values: new Map(), outputs: [{ type: 'prose', doc: put(doc)[0] }] };
}
