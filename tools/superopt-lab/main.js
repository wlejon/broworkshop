// Code Proofs: whether two functions are the same for every number there is,
// what makes one go wrong, and whether it can be done in fewer steps.
//
// ask.js       the questions, asked of bro's provers and tried out
// picture.js   two functions over all numbers
// examples.js  something to begin with

import { $, boot, clear, h, segmented } from '/lib/kit/index.js';
import { menu } from '/lib/kit/float.js';
import { breaks, changedLines, compare, simpler } from './ask.js';
import { EXAMPLES } from './examples.js';
import { drawComparison } from './picture.js';

const QUESTIONS = { same: ['Are they the same?', 'Compare'], undo: ['Does it undo?', 'Check'], wrong: ['Can it go wrong?', 'Look for trouble'], simple: ['Can it be simpler?', 'Simplify'] };

const { status } = boot(), box = $('#reply');
export const state = { question: 'same', code: {}, result: null };
const pick = segmented('#questions', Object.fromEntries(Object.entries(QUESTIONS).map(([k, [name]]) => [k, name])), { small: false, value: 'same', onChange: (q) => { keep(); turn(q); } });

const two = () => state.question === 'same' || state.question === 'undo';
const said = (v) => (typeof v === 'string' ? v : v === undefined ? 'nothing' : v === Infinity ? 'infinity' : v === -Infinity ? '−infinity' : Number.isNaN(v) ? 'not a number' : Object.is(v, -0) ? '−0' : String(Number.isInteger(v) ? v : Number(v.toPrecision(6))).replace('-', '−'));
const call = (args) => args.map(said).join(', ');
const many = (n) => (n === 500_000 || n > 500_000 ? 'half a million' : n.toLocaleString('en-US'));
const nameOf = (src, or) => (/function\s+([\w$]+)/.exec(src) || [])[1] || or;

function keep() { state.code[state.question] = [$('#first').value, $('#second').value]; }

function turn(question) {
    state.question = question;
    pick.value = question;
    load(state.code[question] || Object.values(EXAMPLES[question])[0]);
}

export function load([first, second = '']) {
    $('#first').value = first;
    $('#second').value = second;
    $('#second').hidden = !two();
    $('#ask').textContent = QUESTIONS[state.question][1];
    ask();
}

export function ask() {
    const first = $('#first').value, second = $('#second').value, q = state.question;
    box.classList.remove('old');
    status.set('');
    let r;
    try { r = two() ? compare(first, second, q === 'undo') : q === 'wrong' ? breaks(first) : simpler(first); } catch (e) {
        state.result = null;
        clear(box).append(h('h1.unsure', null, e.message));
        return;
    }
    state.result = r;
    clear(box).append(...(two() ? comparison(r, first, second) : q === 'wrong' ? troubles(r) : simple(r, first)));
    if (two()) drawComparison($('#picture'), r);
}

function comparison(r, first, second) {
    const undo = state.question === 'undo', a = nameOf(first, 'the first'), b = nameOf(second, 'the second');
    const line = r.answer === 'same' ? [undo ? 'Yes, for every number' : 'The same, for every number', `Proven for all ${r.count === 1 ? '4 billion' : 'pairs of numbers'}, not just tried`]
        : r.answer === 'unsure' ? ['It cannot be proven either way', `${many(r.tries)} tries found no difference`.replace(/^h/, 'H')]
            : [undo ? `No: ${call(r.at)} comes back as ${said(r.b)}` : `Not the same: ${call(r.at)} gives ${said(r.a)} and ${said(r.b)}`,
                r.missed <= 1 ? 'Random tries would almost never find it' : `Random tries find it ${Math.max(1, Math.round((100 * r.missed) / r.tries))} times in 100`];
    const kind = { same: 'yes', differ: 'no', unsure: 'unsure' }[r.answer], key = (colour, name) => h('span', null, h('i', { style: { background: `var(--k-${colour})` } }), name);
    return [h(`h1.${kind}`, null, line[0]), h('p', null, line[1]),
        h('div.key', null, ...(r.points ? [key('muted', undo ? 'what went in' : a), key('accent', undo ? 'what came back' : b)] : [key('accent', 'the same')]), r.answer === 'differ' ? key('err', 'different') : ''),
        h('canvas#picture'),
        r.answer === 'differ' ? h('table', null, h('tr', null, ...[r.names.slice(0, r.count).join(', '), a, b].map((t) => h('th', null, t))),
            ...r.near.map((n) => h('tr', { class: n.here ? 'here' : '' }, h('td', null, call(n.args)), h('td', null, said(n.a)), h('td', { class: n.same ? '' : 'bad' }, said(n.b))))) : ''];
}

function troubles(r) {
    const n = r.troubles.length, often = r.hits ? `Random tries hit trouble ${Math.max(1, Math.round((100 * r.hits) / r.tries))} times in 100` : 'Random tries never find it';
    return [n ? h('h1.no', null, n === 1 ? 'Yes, in one way' : `Yes, in ${n} ways`) : h('h1.yes', null, 'Nothing found that goes wrong'),
        h('p', null, n ? often : `${r.ways.length} ways through it, and ${many(r.tries)} random tries`),
        n ? h('table#troubles', null, h('tr', null, h('th', null, 'With'), h('th', null, 'Gives'), h('th')), ...r.troubles.map((t) => h('tr', null, h('td', null, call(t.args)), h('td.bad', null, said(t.gives)), h('td.what', null, t.what)))) : '',
        h('h3', null, 'Every way through it'),
        h('table#ways', null, h('tr', null, h('th', null, 'With'), h('th', null, 'Gives'), h('th')), ...r.ways.map((v) => h('tr', null, h('td', null, call(v.args)), h('td', { class: v.wrong ? 'bad' : '' }, said(v.gives)), h('td.what', null, v.rare ? 'random tries miss it' : ''))))];
}

function simple(r, first) {
    if (!r.source) return [h('h1.unsure', null, 'Nothing simpler found')];
    const before = first.trim().split('\n'), after = r.source.trim().split('\n'), { gone, come } = changedLines(before, after);
    const code = (lines, set, name) => h('pre', null, ...lines.map((t, i) => h('span', { class: set.has(i) ? name : '' }, t || ' ')));
    const most = Math.max(...r.ms, 0.001), ms = (v) => `${v} ms`;
    const bar = (name, v, cls) => [h('span', null, name), h('i', { class: cls, style: { width: `${Math.max(1, (100 * v) / most)}%` } }), h('span', null, ms(v))];
    return [r.differ ? h('h1.no', null, 'What it found is not the same') : h('h1.yes', null, `Yes: ${r.steps[0]} steps become ${r.steps[1]}`),
        h('p', null, r.differ ? `${r.differ} of ${many(r.tries)} tries differ` : 'Proven to give the same for every number'),
        h('div.pair', null, code(before, gone, 'gone'), code(after, come, 'come')),
        r.differ ? '' : h('button#use', { style: { alignSelf: 'flex-start' }, onclick: () => load([r.source]) }, 'Use this'),
        h('h3', null, 'Two million runs'), h('div.bars', null, ...bar('Before', r.ms[0], ''), ...bar('After', r.ms[1], 'after'))];
}

$('#ask').addEventListener('click', ask);
for (const id of ['#first', '#second']) {
    $(id).addEventListener('input', () => { if (!box.classList.contains('old')) { box.classList.add('old'); status.set('Changed'); } });
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ask(); } });
}
$('#examples').addEventListener('click', () => menu($('#examples'), Object.entries(EXAMPLES[state.question]).map(([name, code]) => ({ title: name, run: () => load(code) }))));
addEventListener('resize', () => { if (state.result && two()) drawComparison($('#picture'), state.result); });
turn('same');
