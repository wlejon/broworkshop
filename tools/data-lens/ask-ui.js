// ask-ui.js — the ask box, the trail of the companion's rounds, and the
// answer above the view. The model loads on the first question.

import { $, h, clear } from '/lib/kit/index.js';
import { asButton, rowKeys } from '/lib/kit/dom.js';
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
 * The answer, sentence by sentence, each tied to the view that showed it
 * (evidence.js): a click brings that view back. A number in it that only
 * another view showed brings back that one. A number or date no view
 * drew is marked as not read off any view.
 */
function showAnswer(a, r) {
    clear(a);
    const ev = r.evidence && r.evidence.length ? r.evidence : [{ text: r.answer || '(no answer)', round: null, missing: [] }];
    const last = r.rounds.length - 1;
    const specOf = (k) => (k === last || (r.rounds[k] && r.rounds[k].final) ? r.spec : r.rounds[k].healed);
    // A sentence, or one number in it that another view showed.
    const link = (tag, round, parts) => {
        const el = h(tag, { title: `shown in view ${round + 1}: click to see it`, dataset: { round: String(round) } }, ...parts);
        el.onclick = (e) => {
            e.stopPropagation();
            lens.apply(specOf(round));
            lens.heal();
            for (const o of a.querySelectorAll('.lens-ev')) o.classList.toggle('on', o === el);
        };
        return asButton(el);
    };
    const spans = ev.map((s) => {
        const parts = [];
        const marked = s.missing.map((tok) => ({ tok, at: s.text.indexOf(tok), title: 'not read off any view the companion drew' }))
            .concat((s.mispaired || []).map((w) => ({ tok: w.text, at: s.text.indexOf(w.text), title: `drawn for ${w.drawnFor}, not ${w.said}` })))
            .concat((s.overclaimed || []).map((w) => ({ tok: w.text, at: s.text.indexOf(w.text), title: `${w.said != null ? `not of ${w.said}` : 'not all'}: ${w.kept} of ${w.all}` })))
            .concat((s.backwards || []).map((w) => ({ tok: w.text, at: s.text.indexOf(w.text), title: `the wrong way round for ${w.a} and ${w.b}` })))
            .concat((s.notExtreme || []).map((w) => ({ tok: w.text, at: s.text.indexOf(w.text), title: `not ${w.said}: ${w.is}` })))
            .concat((s.miscounted || []).map((w) => ({ tok: w.text, at: s.text.indexOf(w.text), title: w.drawn != null ? `${w.drawn} are drawn at 0` : `${w.listed} are named` })))
            .concat((s.notAllOthers || []).map((w) => ({ tok: w.text, at: s.text.indexOf(w.text), title: `not ${w.name}, at ${w.value}` })))
            .concat((s.wrongUnit || []).map((w) => ({ tok: w.text, at: s.text.indexOf(w.text), title: `${w.n} is how many rows are missing, not days` })))
            .concat((s.wrongWhole || []).map((w) => ({ tok: w.text, at: s.text.indexOf(w.text), title: `the rate within ${w.name}: ${w.kept} of their own ${w.all}` })))
            .concat((s.elsewhere || []).map((w) => ({ tok: w.text, at: w.at, round: w.round })))
            .filter((x) => x.at >= 0).sort((a, b) => a.at - b.at || (a.round != null) - (b.round != null));
        let to = 0;
        for (const x of marked) {
            if (x.at < to) continue;
            parts.push(s.text.slice(to, x.at), x.round != null ? link('span.lens-ev.num', x.round, [x.tok]) : h('span.lens-unread', { title: x.title }, x.tok));
            to = x.at + x.tok.length;
        }
        parts.push(s.text.slice(to));
        return s.round == null ? h('span.lens-ev.none', null, ...parts) : link('span.lens-ev', s.round, parts);
    });
    for (const sp of spans) a.appendChild(sp);
    // The view on screen is the final one: its sentences start lit.
    for (const sp of a.querySelectorAll('.lens-ev')) if (+sp.dataset.round === last || (r.rounds[last] && r.rounds[last].final && +sp.dataset.round === last - 1)) sp.classList.add('on');
}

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
        history.push({ question, answer: r.answer, spec: r.spec, rounds: r.rounds });
        lastQuestion = question;
        const a = $('#lens-answer');
        showAnswer(a, r);
        a.hidden = false;
        a.classList.remove('stale');
        a.classList.toggle('unfinished', !!r.outOfViews);
        // The answer takes its room from the view: healed again at that size.
        r.spec = lens.heal().spec;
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
    // The last answer belongs to the view it was read off, not to these.
    $('#lens-answer').hidden = true;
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
    rowKeys('#gallery', '.lens-card:not(.broken)', { across: true });
    const go = () => {
        const q = $('#ask').value.trim();
        if (q) askNow(q).catch(() => {});
    };
    $('#ask-go').addEventListener('click', go);
    $('#explore-go').addEventListener('click', () => exploreNow().catch(() => {}));
    $('#ask').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    setState(companionPath() ? 'companion: loads on first question' : 'no companion weights', companionPath() ? '' : 'err');
}
