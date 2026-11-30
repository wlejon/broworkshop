// The empty card: it says what to do first, offers what is missing, and the
// model menu offers only the choices whose models are installed.
// Run: scripts/validate.sh ai/birds
import { check, eq, test, done, frames, q, shot } from "/lib/kit/test.js";

frames(5);
const wildlife = bro.vision && bro.vision.wildlife;
const ready = wildlife ? [...q('#model').options].filter((o) => !wildlife.locate({ model: o.value }).missing.length) : [];

test('the card shows before a photo and names what it needs', () => {
    check(!q('#empty').hidden, 'card shown');
    check(q('#emptyTitle').textContent.length > 0, 'a title');
    eq(q('#emptyOpen').hidden, ready.length === 0, 'Open is offered iff a model is ready');
    eq(q('#open').disabled, ready.length === 0, 'the toolbar agrees');
});

test('the model menu offers only installed choices, and selects one', () => {
    for (const o of q('#model').options) {
        const installed = ready.includes(o);
        eq(o.disabled, !installed, o.value + ' enabled iff installed');
        check(/not installed/.test(o.textContent) === !installed, o.value + ' label: ' + o.textContent);
    }
    if (ready.length) check(!q('#model').selectedOptions[0].disabled, 'the selected choice is installed');
});

test('what is missing is listed with a way to get it', () => {
    const anyMissing = [...q('#model').options].some((o) => o.disabled);
    eq(q('#emptyMissing').hidden, !anyMissing, 'missing line iff something is missing');
    if (anyMissing && bro.models && bro.models.fetch) check(!q('#emptyFetch').hidden, 'a download is offered');
});

shot('empty');
done('birds ui');
