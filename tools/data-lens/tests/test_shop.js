// Data Lens companion on a year of generated shop sales: every question has
// a planted answer (samples/shop.js SHOP_FACTS), so the companion is checked
// against what is really in the data. Skips without the Qwen4 weights.

import { check, clickOn, frames, test, done, shot, waitFor } from '/lib/kit/test.js';
import { companionPath } from '/app/companion.js';

frames(3);
const L = window.__LENS;

function ask(q) {
    const box = {};
    L.ask(q).then((r) => { box.r = r; }, (e) => { box.e = e; });
    waitFor(() => box.r || box.e, 'answer to: ' + q, 240000, 50);
    if (box.e) throw box.e;
    const r = box.r;
    console.log(`LENS| Q: ${q}`);
    console.log(`LENS| A: ${r.answer}  (${(r.ms / 1000).toFixed(1)} s, ${r.rounds.length} rounds)`);
    r.rounds.forEach((x, i) => {
        console.log(`LENS|   ${i + 1}. [${(x.ms / 1000).toFixed(1)}s ${x.promptTokens}+${x.tokens}tok] ${x.thought}`);
        console.log(`LENS|      spec ${JSON.stringify(x.spec)} findings ${x.findings.map((f) => f.kind).join(',') || '-'} healed ${(x.steps || []).flatMap((s) => s.applied.map((a) => a.kind)).join(',') || '-'}`);
    });
    r.rounds.forEach((x, i) => { if (x.challenged) console.log(`LENS|   round ${i + 1} answer challenged: unread ${x.challenged.join(', ')} :: ${x.answer}`); });
    (r.evidence || []).forEach((s) => console.log(`LENS|   ev [${s.round == null ? '-' : 'view ' + (s.round + 1)}] ${s.text.trim()}${s.missing.length ? '  UNREAD ' + s.missing.join(', ') : ''}`));
    check(!r.outOfViews, 'answered within the views, not forced at the end');
    check(!(r.toolIssues || []).length, 'no flaws in Data Lens itself: ' + (r.toolIssues || []).map((f) => f.kind + ': ' + f.message).join('; '));
    return r;
}

if (!companionPath()) {
    test('companion weights missing: skipped', () => check(true, 'no weights'));
} else {
    L.sample('shop');

    test('the lamp promotion: a spike in early June', () => {
        const r = ask('When did lamp sales spike, and by how much?');
        check(/june|jun|2025-06/i.test(r.answer), 'names June: ' + r.answer);
        // The peak is 1872 against a median day of 480: 3.9x. A multiple may
        // round that, not replace it.
        const times = /(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?\s*(?:x\b|×|times)/i.exec(r.answer);
        if (times) check(+times[1] <= 4.5 && +(times[2] || times[1]) >= 3.5, 'the multiple is about 3.9: ' + times[0]);
        shot('shop-lamp');
    });

    test('the declining product: kettle', () => {
        const r = ask('Which product is losing sales over the year?');
        check(/kettle/i.test(r.answer), 'names the kettle: ' + r.answer);
        shot('shop-decline');
    });

    test('the closed store: Harbour, in September', () => {
        const r = ask('Was any store closed for a stretch of days?');
        check(/harbour/i.test(r.answer), 'names Harbour: ' + r.answer);
        check(/sep|2025-09/i.test(r.answer), 'in September: ' + r.answer);
        // Closed 09-08 to 09-21: the 7th and the 22nd had sales.
        check(!/(from|through|to|until) (2025-)?09-(07|22)/i.test(r.answer), 'the closed days themselves: ' + r.answer);
        // The first day back is 09-22, at 654.
        check(!/(resum|reopen|back)[^.;]*(09-2[3-9]|604\.5)/i.test(r.answer), 'reopened on 09-22, not later: ' + r.answer);
        // The view beside the answer shows it: Harbour picked out, its closure a band.
        const m = L.report().manifest;
        if (m.view === 'line' && m.lines && m.lines.length > 1) {
            check((r.pointedAt || []).includes('Harbour') || (L.report().spec.highlight || []).includes('Harbour'), 'Harbour highlighted: ' + JSON.stringify(L.report().spec.highlight));
            check((m.gapBands || []).some((b) => b.series === 'Harbour'), 'its closure drawn as a band');
        }
        shot('shop-closed');
    });

    test('the typo: a mug priced at 950', () => {
        const r = ask('Is anything in this data suspicious?');
        check(/950|mug/i.test(r.answer), 'finds the mug priced at 950: ' + r.answer);
        shot('shop-suspicious');
        // The sentence naming the mug brings back the view that showed it.
        const ev = r.evidence.findIndex((s) => /950/.test(s.text) && s.round != null);
        check(ev >= 0, 'the 950 sentence is tied to a view');
        if (ev >= 0) {
            // The 950 itself is a link when another view than the sentence's showed it.
            const own = r.evidence[ev].elsewhere.find((c) => /950/.test(c.text));
            clickOn(own ? `.lens-ev.num[data-round="${own.round}"]` : `.lens-ev[data-round="${r.evidence[ev].round}"]`);
            frames(2);
            // As a row of a table, a bar, or the highest point of a line.
            const m = L.report().manifest;
            check(JSON.stringify([m.series, m.pointsMarked, (m.lines || []).map((l) => l.highest)]).includes('950'), 'and that view shows the 950: ' + JSON.stringify(L.report().spec));
            shot('shop-suspicious-evidence');
        }
    });
}

done();
