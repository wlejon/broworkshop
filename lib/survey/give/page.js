// lib/survey/give/page.js: the questionnaire as pages of plain HTML forms, with no
// script in them, so any browser shows them. What a person has said so far
// travels in the form itself (`state`); nobody keeps it before the end.

import { Random } from '/lib/frame/random.js';
import { NONE, clean, count, esc, hash, isObject } from '../common.js';
import { testsOf } from '../ask/condition.js';
import { checkAnswer, pathOf } from '../ask/survey.js';
import { VERSIONS } from '../ask/design.js';
import { lengthOf } from '../ask/length.js';
import { promise } from './anonymity.js';

const MOST = 6;     // questions on a page
const LONG = new Set(['grid', 'pairs', 'best', 'cards', 'rank']);   // each a page's worth

/** Where a person begins. `seed` picks their version of the designs and their order of shuffled answers. */
export const begin = (seed) => ({ answers: {}, pages: [], version: seed % VERSIONS, order: Math.floor(seed / VERSIONS) % 1e6, nudged: -1 });

/** The state as text for the form, and back; null when it is not one. */
export const pack = (state) => Buffer.from(JSON.stringify(state)).toString('base64');
export function unpack(text) {
    try {
        const s = JSON.parse(Buffer.from(String(text), 'base64').toString());
        return isObject(s) && isObject(s.answers) && Array.isArray(s.pages) && s.pages.every((p) => Array.isArray(p)) && Number.isInteger(s.version) && s.version >= 0 && s.version < VERSIONS && Number.isInteger(s.order) ? s : null;
    } catch { return null; }
}

/** The questions of the next page: up to where a part ends, or an answer on it decides what follows. */
export function nextPage(s, state) {
    const shown = new Set(state.pages.flat()), known = Object.fromEntries(Object.entries(state.answers).filter(([id]) => shown.has(id))), { asked } = pathOf(s, known);
    const first = asked.find((q) => !shown.has(q.id)), page = [];
    if (!first) return page;
    const leans = (tree) => tree && testsOf(tree).some((t) => page.includes(t.q));
    for (const q of s.questions.slice(s.questions.indexOf(first))) {
        if (page.length && (q.section !== first.section || leans(q.when) || leans(s.sections[q.section].when))) break;
        if (!asked.includes(q)) continue;
        const long = LONG.has(q.kind);
        if (page.length >= MOST || (long && page.some((id) => s.questions.find((x) => x.id === id).kind !== 'note'))) break;
        page.push(q.id);
        if (q.stop || long) break;
    }
    return page;
}

// The order of answers for one person: shuffled ones by their number, those that stand for no answer last.
const LAST = /^(?:none\b|nothing\b|neither\b|don['’]t know|not sure|prefer not|does not apply|no opinion)/i;
export function orderOf(q, list, state) {
    const at = list.map((_, i) => i);
    if (!q.shuffle) return at;
    const last = at.filter((i) => LAST.test(list[i]) || q.alone?.includes(list[i])), dice = new Random(hash(`${q.id} ${state.order}`));
    return [...dice.shuffle(at.filter((i) => !last.includes(i))), ...last];
}

/** The answer to a question that a sent form holds; undefined when it was left out. */
export function readForm(q, form, state) {
    const get = (name) => form.get(`${q.id}${name}`), at = (v) => (v === 'none' ? NONE : Number(v)), whole = (v) => (v === null || v === '' ? null : Number(v));
    // Words written beside "other" say that it was meant, ticked or not.
    if (q.kind === 'choice') { const v = get('') ?? (clean(get('.other')) ? 'other' : null); return v === null ? undefined : v === 'other' ? { other: clean(get('.other')) } : q.options[+v] ?? 'something else'; }
    if (q.kind === 'many') { const v = form.getAll(q.id); return v.length ? v.map((x) => (x === 'other' ? { other: clean(get('.other')) } : q.options[+x] ?? 'something else')) : undefined; }
    if (q.kind === 'scale') { const v = get(''); return v === null ? undefined : at(v); }
    if (q.kind === 'grid') { const got = q.items.map((_, i) => [i, get(`.${i}`)]).filter(([, v]) => v !== null); return got.length ? Object.fromEntries(got.map(([i, v]) => [i, at(v)])) : undefined; }
    if (q.kind === 'number') { if (get('.none') !== null) return NONE; const v = clean(get('')).replace(/^(-?\d+),(\d{1,2})$/, '$1.$2').replace(/[ ,](?=\d{3}\b)/g, ''); return v ? (/^-?\d+(\.\d+)?$/.test(v) ? Number(v) : NaN) : undefined; }
    if (q.kind === 'text') return String(get('') ?? '').replace(/\r\n/g, '\n').trim() || undefined;
    if (q.kind === 'rank') { const got = q.items.map((_, i) => [whole(get(`.${i}`)), i]).filter(([p]) => p !== null).sort((a, b) => a[0] - b[0]); return !got.length ? undefined : new Set(got.map(([p]) => p)).size < got.length ? 'twice' : got.map(([, i]) => i); }
    const picks = Array.from({ length: q.times }, (_, k) => (q.kind === 'best' ? [whole(get(`.${k}.b`)), whole(get(`.${k}.w`))] : whole(get(`.${k}`))));
    if (q.kind === 'best') return picks.every(([b, w]) => b === null && w === null) ? undefined : { version: state.version, picks: picks.map((p) => (p.includes(null) ? null : p)) };
    return picks.every((p) => p === null) ? undefined : { version: state.version, picks };
}

const missing = (q, a) => (a === undefined ? 1 : q.kind === 'grid' ? q.items.length - Object.keys(a).length : isObject(a) && a.picks ? a.picks.filter((p) => p === null).length : 0);

/**
 * Takes a sent page and gives where the person is now: `{ state, faults, nudge,
 * finished }`. What was left out is mentioned once on each page and then let be.
 */
export function take(s, before, form) {
    const state = { ...before, answers: { ...before.answers }, pages: before.pages.map((p) => [...p]) }, page = state.pages[state.pages.length - 1], faults = {}, back = form.get('go') === 'back';
    let left = 0;
    for (const id of page || []) {
        const q = s.questions.find((x) => x.id === id);
        if (!q || q.kind === 'note') continue;
        const a = readForm(q, form, state), wrong = a !== undefined && checkAnswer(q, a);
        if (wrong) faults[id] = wrong;
        else if (a === undefined) delete state.answers[id];
        else state.answers[id] = a;
        if (!wrong && missing(q, a)) { if (q.must && a === undefined) faults[id] = 'This one needs an answer; what comes next depends on it.'; else left++; }
    }
    if (back) { if (state.pages.length) state.pages.pop(); state.nudged = -1; return { state, faults: {}, nudge: 0, finished: false }; }
    if (Object.keys(faults).length) return { state, faults, nudge: 0, finished: false };
    if (left && state.nudged !== state.pages.length) { state.nudged = state.pages.length; return { state, faults, nudge: left, finished: false }; }
    const next = nextPage(s, state);
    if (next.length) state.pages.push(next);
    return { state, faults, nudge: 0, finished: !next.length };
}

/** The answers of the pages a person came by, for `Answers.add`. */
export const answersOf = (state) => { const shown = new Set(state.pages.flat()); return Object.fromEntries(Object.entries(state.answers).filter(([id]) => shown.has(id))); };

const STYLE = `:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#f4f5f7;color:#17191e;font:17px/1.5 system-ui,sans-serif}
main{max-width:720px;margin:0 auto;padding:24px 16px 48px}h1{font-size:26px;line-height:1.25;margin:8px 0 12px}h2{font-size:19px;margin:0 0 14px;color:#3d4350}
.q{border:0;margin:0 0 18px;padding:18px;background:#fff;border-radius:10px;min-width:0}.q legend,.q .words{float:left;width:100%;font-weight:600;margin:0 0 4px;padding:0}.q legend+*{clear:both}
.help{color:#565c69;font-size:15px;margin:0 0 8px;clear:both}.a{display:block;padding:8px 6px;border-radius:6px;cursor:pointer}.a:hover,.card:hover{background:#eef2fb}
input[type=radio],input[type=checkbox]{width:20px;height:20px;margin:0 8px 0 0;vertical-align:-4px;accent-color:#2456c4}input[type=text],textarea,select{font:inherit;color:inherit;background:#fff;padding:8px;border:1px solid #7d8494;border-radius:6px;max-width:100%}
textarea{width:100%}.wrong{color:#a11d12;font-weight:600;margin:0 0 6px;clear:both}.nudge{background:#fff4d6;padding:12px 16px;border-radius:8px;margin:0 0 16px}
.line{display:flex;gap:4px;clear:both}.line .a{flex:1;text-align:center;font-size:14px;line-height:1.25;min-width:0}.line input{display:block;margin:0 auto 6px}.ends{display:flex;justify-content:space-between;font-size:14px;color:#565c69}
table{border-collapse:collapse;width:100%;clear:both}th{font-weight:400;font-size:14px;line-height:1.25;padding:4px}td{border-top:1px solid #e1e4ea;padding:8px 4px;text-align:center}td:first-child{text-align:left}td input[type=radio]{margin:0}
.set{clear:both;border-top:1px solid #e1e4ea;padding:12px 0}.cards{display:flex;gap:10px;flex-wrap:wrap}.card{flex:1 1 180px;border:1px solid #7d8494;border-radius:8px;padding:12px;cursor:pointer}.card dt{font-size:14px;color:#565c69}.card dd{margin:0 0 8px;font-weight:600}
nav{display:flex;gap:12px;justify-content:space-between;flex-direction:row-reverse}button{font:inherit;font-weight:600;padding:11px 24px;border-radius:8px;border:1px solid #2456c4;background:#2456c4;color:#fff;cursor:pointer}button.back{background:#fff;color:#2456c4}
:focus-visible{outline:3px solid #f0a020;outline-offset:2px}progress{width:100%;height:8px;accent-color:#2456c4}.small{font-size:15px;color:#565c69}
@media (max-width:560px){.line{display:block}.line .a{text-align:left;font-size:17px}.line input{display:inline-block;margin:0 8px 0 0}.ends{display:none}}`;

const shell = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`;

/** What a question is answered with, as HTML; `a` is what was answered before. */
function field(q, a, state) {
    const id = q.id, on = (yes) => (yes ? ' checked' : ''), radio = (name, value, yes, words = '') => `<label class="a"><input type="radio" name="${name}" value="${value}"${on(yes)}>${words}</label>`;
    if (q.options) {
        const type = q.kind === 'many' ? 'checkbox' : 'radio', has = (v) => (Array.isArray(a) ? a.includes(v) : a === v), own = [].concat(a ?? []).find(isObject);
        const rows = orderOf(q, q.options, state).map((i) => ({ i, html: `<label class="a"><input type="${type}" name="${id}" value="${i}"${on(has(q.options[i]))}>${esc(q.options[i])}</label>` }));
        const other = q.other ? `<label class="a"><input type="${type}" name="${id}" value="other"${on(own)}>${esc(q.other)}</label><input type="text" name="${id}.other" maxlength="300" aria-label="${esc(q.other)}, in your own words" value="${esc(own?.other ?? '')}">` : '', alone = rows.filter((r) => q.alone?.includes(q.options[r.i]) || LAST.test(q.options[r.i]));
        return `${rows.filter((r) => !alone.includes(r)).map((r) => r.html).join('')}${other}${alone.map((r) => r.html).join('')}`;
    }
    if (q.kind === 'scale') {
        const { from, labels, none } = q.scale, full = labels.every(Boolean);
        return `${full || !labels[0] ? '' : `<div class="ends"><span>${esc(labels[0])}</span><span>${esc(labels[labels.length - 1])}</span></div>`}<div class="line">${labels.map((l, i) => radio(id, from + i, a === from + i, full ? esc(l) : `${from + i}${l ? `<span class="small"> ${esc(l)}</span>` : ''}`)).join('')}</div>${none ? radio(id, 'none', a === NONE, esc(none)) : ''}`;
    }
    if (q.kind === 'grid') {
        const { from, labels, none } = q.scale, heads = [...labels.map((l, i) => l || String(from + i)), ...(none ? [none] : [])], values = [...labels.map((_, i) => from + i), ...(none ? ['none'] : [])];
        return `<table><thead><tr><td></td>${heads.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${orderOf(q, q.items.map((t) => t.text), state).map((i) => `<tr><td>${esc(q.items[i].text)}</td>${values.map((v, k) => `<td><input type="radio" name="${id}.${i}" value="${v}" aria-label="${esc(`${q.items[i].text}: ${heads[k]}`)}"${on(a && (v === 'none' ? a[i] === NONE : a[i] === v))}></td>`).join('')}</tr>`).join('')}</tbody></table>`;
    }
    if (q.kind === 'number') return `<label><input type="text" inputmode="${q.whole ? 'numeric' : 'decimal'}" size="8" name="${id}" aria-label="${esc(q.text)}" value="${typeof a === 'number' ? a : ''}"> ${esc(q.unit)}</label>${q.none ? `<label class="a"><input type="checkbox" name="${id}.none" value="1"${on(a === NONE)}>${esc(q.none)}</label>` : ''}`;
    if (q.kind === 'text') return q.lines === 1 ? `<input type="text" name="${id}" size="40" maxlength="500" aria-label="${esc(q.text)}" value="${esc(a ?? '')}">` : `<textarea name="${id}" rows="${q.lines}" maxlength="5000" aria-label="${esc(q.text)}">${esc(a ?? '')}</textarea>`;
    if (q.kind === 'rank') return `<p class="help">${q.top < q.items.length ? `Give 1 to the first, and so on to ${q.top}; leave the rest empty.` : `Give 1 to the first, and so on to ${q.top}.`}</p>${orderOf(q, q.items.map((t) => t.text), state).map((i) => `<label class="a"><select name="${id}.${i}"><option value=""></option>${Array.from({ length: q.top }, (_, p) => `<option value="${p + 1}"${Array.isArray(a) && a[p] === i ? ' selected' : ''}>${p + 1}</option>`).join('')}</select> ${esc(q.items[i].text)}</label>`).join('')}`;
    const design = q.design[state.version], pick = (k) => a?.picks?.[k] ?? null;
    if (q.kind === 'pairs') return design.map((pair, k) => `<div class="set"><p class="small">${k + 1} of ${q.times}</p>${pair.map((i, side) => radio(`${id}.${k}`, side, pick(k) === side, esc(q.items[i].text))).join('')}</div>`).join('');
    if (q.kind === 'best') return design.map((set, k) => `<div class="set"><p class="small">${k + 1} of ${q.times}</p><table><thead><tr><td></td><th scope="col">Most</th><th scope="col">Least</th></tr></thead><tbody>${set.map((i, at) => `<tr><td>${esc(q.items[i].text)}</td>${['b', 'w'].map((w, side) => `<td><input type="radio" name="${id}.${k}.${w}" value="${at}" aria-label="${side ? 'Least' : 'Most'}: ${esc(q.items[i].text)}"${on(pick(k)?.[side] === at)}></td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('');
    return design.map((set, k) => `<div class="set"><p class="small">${k + 1} of ${q.times}</p><div class="cards">${set.map((card, at) => `<label class="card"><input type="radio" name="${id}.${k}" value="${at}"${on(pick(k) === at)} aria-label="Offer ${at + 1}"><dl>${card.map((l, j) => `<dt>${esc(q.attributes[j].name)}</dt><dd>${esc(q.attributes[j].levels[l])}</dd>`).join('')}</dl></label>`).join('')}</div>${q.neither ? radio(`${id}.${k}`, q.size, pick(k) === q.size, esc(q.neither)) : ''}</div>`).join('');
}

const form = (state, inner, action) => `<form method="post" action="${esc(action)}"><input type="hidden" name="state" value="${pack(state)}">${inner}</form>`;

/** The page before the first question: what it is, who asks, how long, what is kept. */
export function welcome(s, state, { action = '', codes = false, notes = [] } = {}) {
    return shell(s.title, form(state, `<h1>${esc(s.title)}</h1>${s.about ? `<p>${esc(s.about)}</p>` : ''}<p>${esc(lengthOf(s, { ways: 100 }).told)} You can leave out any question you do not want to answer, and stop at any time; what you wrote is kept only when you finish.</p><p>${esc(promise(s, { codes }))}</p>${notes.map((n) => `<p class="small">${esc(n)}</p>`).join('')}${s.asker || s.contact ? `<p class="small">${esc([s.asker && `Asked by ${s.asker}.`, s.contact && `Questions about it: ${s.contact}`].filter(Boolean).join(' '))}</p>` : ''}<nav><button name="go" value="on">Begin</button></nav>`, action));
}

/** The page a person is on. */
export function page(s, state, { faults = {}, nudge = 0, action = '' } = {}) {
    const ids = state.pages[state.pages.length - 1], before = state.pages.slice(0, -1).flat().length, { asked } = pathOf(s, answersOf(state)), part = s.sections[s.questions.find((q) => q.id === ids[0]).section].title, wrong = Object.keys(faults).length;
    const body = ids.map((id) => {
        const q = s.questions.find((x) => x.id === id);
        if (q.kind === 'note') return `<div class="q">${esc(q.text)}</div>`;
        return `<fieldset class="q" id="${id}"><legend>${esc(q.text)}</legend>${q.help ? `<p class="help">${esc(q.help)}</p>` : ''}${faults[id] ? `<p class="wrong" role="alert">${esc(faults[id])}</p>` : ''}<div>${field(q, state.answers[id], state)}</div></fieldset>`;
    }).join('');
    const last = !nextPage(s, state).length && !s.questions.some((q) => ids.includes(q.id) && s.questions.some((x) => x.when && testsOf(x.when).some((t) => t.q === q.id)));
    return shell(wrong ? `To mend: ${s.title}` : s.title, form(state, `<progress max="${Math.max(asked.length, before + ids.length)}" value="${before}" aria-label="How far you are"></progress><h2>${esc(part || s.title)}</h2>${wrong ? `<p class="nudge" role="alert">${count(wrong, 'answer needs', 'answers need')} another look.</p>` : ''}${nudge ? `<p class="nudge" role="alert">Something is still open on this page. You can fill it in, or go on without it.</p>` : ''}${body}<nav><button name="go" value="on">${last ? 'Send' : 'Next'}</button><button class="back" name="go" value="back">Back</button></nav>`, action));
}

/** A page that only says something: the thanks, or why nothing can be answered. */
export const plain = (title, words) => shell(title, `<h1>${esc(title)}</h1><p>${esc(words)}</p>`);
