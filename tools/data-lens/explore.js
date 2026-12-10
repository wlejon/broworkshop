// explore.js — "what's interesting here?": the companion proposes views of
// a dataset, each is drawn and healed in its own card, the ones Data Lens
// still finds wrong are dropped, and the companion captions the rest from the
// numbers each actually drew, keeping only what shows something.
//
//   const r = await explore(companion, lens, gallery, { count: 6, onCard });
//   // r = { cards: [{ spec, caption, kept, findings, el }], ms }

import { h, clear } from '/lib/kit/index.js';
import { askGrounded } from './evidence.js';
import { notesText } from './notes.js';
import { specSchema, specFrom, SPEC_HELP, profileText, drawnText } from './ask.js';

const SYSTEM = `You are the companion inside Data Lens. A person has just loaded a dataset and wants to know what is in it.
${SPEC_HELP}
Propose views that would each show something different and worth knowing: a comparison, a relationship, an outlier, a distribution, a ranking. No two alike. Each has a title saying what it shows.`;

const CAPTION_SYSTEM = `You are the companion inside Data Lens. A view was drawn from a dataset, and you are shown the numbers it actually drew.
Write one sentence (at most 35 words) a curious person would want to read: what the numbers show, with the specific values that make it interesting, rounded to two or three digits. Say which value is higher or lower, never that one beats another: a longer time is slower.
Set keep false if the view shows nothing notable (all values similar, no pattern, or it only repeats one of the other views). Use only the numbers shown. Say a code or abbreviation as the data has it: never guess what it stands for.`;

function proposalSchema(prof, count) {
    return {
        type: 'object',
        properties: { views: { type: 'array', items: specSchema(prof), minItems: count, maxItems: count } },
        required: ['views'],
    };
}

const CAPTION = {
    type: 'object',
    properties: { caption: { type: 'string', maxLength: 400 }, keep: { type: 'boolean' } },
    required: ['caption', 'keep'],
};

/** Cards draw into `gallery`; lens: { prof(), name(), healIn(el, spec) }. */
export async function explore(companion, lens, gallery, opts) {
    const o = opts || {};
    const count = o.count || 6;
    const prof = lens.prof();
    const t0 = Date.now();
    clear(gallery);

    const p = await companion.ask({
        system: SYSTEM,
        user: `Dataset "${lens.name()}", ${prof.rows} rows. Fields:\n${profileText(prof)}${notesText(prof)}\n\nPropose ${count} views.`,
        schema: proposalSchema(prof, count),
        maxNew: 220 * count,
    });
    if (!p.json) throw new Error('explore: proposals did not parse: ' + p.parseError);

    const cards = [];
    for (const raw of p.json.views.slice(0, count)) {
        const spec = specFrom(raw);
        const body = h('div.lens-card-view');
        const el = h('div.lens-card', null, body, h('div.lens-card-caption', null, '…'));
        gallery.appendChild(el);
        let r;
        try { r = lens.healIn(body, spec); } catch (e) { r = { spec, manifest: null, findings: [{ kind: 'spec-error', severity: 'error', message: e.message }] }; }
        const card = { spec: r.spec, manifest: r.manifest, findings: r.findings, el, body };
        card.broken = r.findings.some((f) => f.severity === 'error');
        if (card.broken) {
            el.classList.add('broken');
            el.lastChild.textContent = 'dropped: ' + r.findings.filter((f) => f.severity === 'error').map((f) => f.kind).join(', ');
        }
        cards.push(card);
        if (o.onCard) o.onCard(card);
    }

    // One caption per card: short prompts, and each card fills in as it's done.
    const live = cards.filter((c) => !c.broken);
    for (const card of live) {
        const others = live.filter((x) => x !== card).map((x) => `"${x.spec.title}"`).join(', ');
        const user = `View: "${card.spec.title}" (${card.spec.view})\nIt drew:\n${drawnText(card.manifest)}\n\nThe other views beside it: ${others}.`;
        const c = await askGrounded(companion, { system: CAPTION_SYSTEM, user, schema: CAPTION, maxNew: 250 }, 'caption',
            [{ manifest: card.manifest }, { text: card.spec.title || '' }], drawnText);
        // The view is still right without its sentence: the card keeps its title.
        if (!c.json) {
            card.caption = '';
            card.kept = false;
            card.unread = [];
            card.captionError = c.parseError;
            card.el.lastChild.textContent = 'no caption: the companion gave none that could be read';
            card.el.classList.add('dull');
            if (o.onCaption) o.onCaption(card);
            continue;
        }
        card.caption = c.json.caption;
        card.kept = c.json.keep;
        card.retried = !!c.retried;
        card.unread = c.unread;
        card.el.lastChild.textContent = card.caption + (c.unread.length ? ` (not borne out by this view: ${c.unread.join(', ')})` : '');
        card.el.classList.toggle('dull', !card.kept);
        if (o.onCaption) o.onCaption(card);
    }
    // The interesting ones first, then the dull, then the dropped.
    const rank = (c) => (c.broken ? 2 : c.kept ? 0 : 1);
    cards.slice().sort((a, b) => rank(a) - rank(b)).forEach((c) => gallery.appendChild(c.el));
    return { cards, ms: Date.now() - t0, proposeMs: p.ms };
}
