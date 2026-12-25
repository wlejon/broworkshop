// Each report stands as it is made, becomes a page, a PDF and slides, and a
// claim changed on the page is held against the numbers.
//
// Run: bash scripts/validate.sh apps/reports
import { check, done, eq, frames, setValue, shot, test, text, waitFor } from "/lib/kit/test.js";
import { EXAMPLES } from "/app/examples.js";

frames(5);
const { state, show } = globalThis.__reports;

for (const ex of EXAMPLES) test(`${ex.id}: its claims hold, and it is a page, a PDF and slides`, () => {
    const r = ex.make(ex.claims), v = r.review();
    check(v.ok, v.text);
    check(!/undefined|NaN|\[object|none (to|min)/.test(r.text), r.text);
    show(ex.id); frames(3);
    eq(document.querySelectorAll('#sheet figure .figure canvas').length, 2 * r.findings.length, 'every figure is live');
    eq(document.querySelectorAll('#sheet table').length, r.findings.length);
    shot(ex.id);
    const pdf = r.pdf();
    check(pdf.length > 5000 && String.fromCharCode(...pdf.subarray(0, 5)) === '%PDF-', 'a PDF');
    check(!document.querySelector('article[style*="-10000px"]'), 'what was printed is gone from the page');
    const deck = bro.slides.read(r.slides());
    eq(deck.slides.length, r.findings.length + 3);
    eq(deck.slides[2].title, r.findings[0].headline);
    check(deck.slides[2].items.some((i) => i.image) && deck.slides[2].notes.includes(r.findings[0].method[0]), 'a figure, and the method in the notes');
});

test('a claim changed on the page is struck through when the numbers do not carry it', () => {
    show('clinics'); frames(2);
    setValue('#claims', 'Waits are longer in Mill Lane than in Harbour.');
    waitFor(() => document.querySelector('#review').classList.contains('bad'), 'the review to object');
    check(/other way round/.test(text('#review')), text('#review'));
    check(document.querySelector('#sheet li s'), 'it is struck through');
    let why = '';
    try { state.report.pdf(); } catch (e) { why = String(e.message); }
    check(/not written/.test(why), 'and no file is written');
    setValue('#claims', 'Waits are longer in Harbour than in Mill Lane.');
    waitFor(() => !document.querySelector('#review').classList.contains('bad'), 'the review to agree');
    check(!document.querySelector('#sheet li s'), 'nothing is struck through');
});

done('reports');
