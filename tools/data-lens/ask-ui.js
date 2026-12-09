// ask-ui.js — the ask box, the trail of the companion's rounds, and the
// answer above the view. The model loads on the first question.

import { $, h, clear } from '/lib/kit/index.js';
import { loadCompanion, companionPath } from './companion.js';
import { askData } from './ask.js';
import { explore } from './explore.js';

let lens = null, ui = null, companion = null, loading = null, busy = false;
// This dataset's conversation so far; a new dataset starts a new one.
let history = [], historyFor = null;

function ensureCompanion() {
    if (companion) return Promise.resolve(companion);
    if (!loading) {
        setState('loading the companion (Qwen4 35B-A3B, ~20 s)…', 'warn');
        loading = loadCompanion().then((c) => {
            companion = c;
            setState(`companion ready (${(c.loadMs / 1000).toFixed(1)} s)`, 'ok');
            return c;
        }, (e) => { loading = null; setState(e.message, 'err'); throw e; });
    }
    return loading;
}

function setState(text, cls) {
    const el = $('#ask-state');
    el.textContent = text;
    el.className = 'k-badge ' + (cls || '');
}

function showRound(r, i) {
    const list = $('#convo');
    const errs = r.findings.filter((f) => f.severity === 'error').length;
    list.appendChild(h('div.lens-round', null,
        h('div.lens-f-head', null, h('span.lens-f-kind', null, `round ${i + 1}`),
            h('span.lens-f-check', null, `${r.spec.view}${r.spec.x ? ' · ' + r.spec.x : ''}${r.spec.y ? ' × ' + r.spec.y : ''}`),
            h('span.k-spacer'), h('span.lens-f-check', null, `${(r.ms / 1000).toFixed(1)} s · ${r.tokens} tok`)),
        h('div.lens-f-msg', null, r.thought),
        r.findings.length ? h('div.lens-f-fix', null, (errs ? `${errs} error(s): ` : '') + r.findings.map((f) => f.kind).join(', ')) : null));
    list.scrollTop = list.scrollHeight;
}

let lastQuestion = '';

/**
 * The data under a shown answer changed: the answer stays, marked as from
 * before, with the question one click from being asked again.
 * Returns whether there was an answer to mark.
 */
export function markAnswerStale() {
    const a = $('#lens-answer');
    if (a.hidden || !lastQuestion || a.classList.contains('stale')) return false;
    a.classList.add('stale');
    a.insertBefore(h('span.lens-stale-tag', null, 'answered before the data changed: '), a.firstChild);
    a.appendChild(h('button.small', { id: 'ask-again', onclick: () => askNow(lastQuestion).catch(() => {}) }, 'ask again'));
    return true;
}

export async function askNow(question, opts) {
    if (busy) throw new Error('the companion is still answering');
    busy = true;
    $('#ask-go').disabled = true;
    clear($('#convo'));
    $('#lens-answer').textContent = '';
    $('#lens-answer').hidden = true;
    closeGallery();
    try {
        const c = await ensureCompanion();
        setState('thinking…', 'warn');
        let n = 0;
        if (historyFor !== lens.prof()) { history = []; historyFor = lens.prof(); }
        const r = await askData(c, lens, question, Object.assign({ onStep: (round) => showRound(round, n++), history }, opts || {}));
        history.push({ question, answer: r.answer, spec: r.spec });
        lastQuestion = question;
        const a = $('#lens-answer');
        a.textContent = r.answer || '(no answer)';
        a.hidden = false;
        a.classList.remove('stale');
        a.classList.toggle('unfinished', !!r.outOfViews);
        setState(`${r.rounds.length} round${r.rounds.length > 1 ? 's' : ''}, ${(r.ms / 1000).toFixed(1)} s`, r.outOfViews ? 'warn' : 'ok');
        ui.log(`asked "${question}": ${r.rounds.length} rounds`);
        return r;
    } catch (e) {
        setState(e.message, 'err');
        throw e;
    } finally {
        busy = false;
        $('#ask-go').disabled = false;
    }
}

/** The loaded companion, or null: watchers use it when it is there, and never load it. */
export function currentCompanion() {
    return companion;
}

/** Fill the gallery with the companion's views; a click puts one in the main view. */
export async function exploreNow(opts) {
    if (busy) throw new Error('the companion is busy');
    busy = true;
    $('#explore-go').disabled = $('#ask-go').disabled = true;
    const gallery = $('#gallery');
    $('#view').hidden = true;
    gallery.hidden = false;
    clear($('#convo'));
    try {
        const c = await ensureCompanion();
        setState('exploring…', 'warn');
        const r = await explore(c, lens, gallery, opts);
        for (const card of r.cards) {
            if (card.broken) continue;
            card.el.addEventListener('click', () => closeGallery(card.spec));
        }
        const kept = r.cards.filter((x) => x.kept).length;
        setState(`${kept} of ${r.cards.length} worth a look, ${(r.ms / 1000).toFixed(1)} s`, 'ok');
        ui.log(`explored: ${kept} of ${r.cards.length} kept`);
        return r;
    } catch (e) {
        setState(e.message, 'err');
        closeGallery();
        throw e;
    } finally {
        busy = false;
        $('#explore-go').disabled = $('#ask-go').disabled = false;
    }
}

function closeGallery(spec) {
    $('#gallery').hidden = true;
    $('#view').hidden = false;
    if (spec) lens.show(spec);
}

export function initAsk(lensApi, uiApi) {
    lens = lensApi;
    ui = uiApi;
    const go = () => {
        const q = $('#ask').value.trim();
        if (q) askNow(q).catch(() => {});
    };
    $('#ask-go').addEventListener('click', go);
    $('#explore-go').addEventListener('click', () => exploreNow().catch(() => {}));
    $('#ask').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    setState(companionPath() ? 'companion: loads on first question' : 'no companion weights', companionPath() ? '' : 'err');
}
