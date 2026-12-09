// Data Lens explore — the companion proposes views of cities.csv, each is
// drawn and healed in a card, broken ones are dropped, and the rest are
// captioned from the numbers each drew. Skips without the Qwen4 weights.

import { check, eq, frames, test, done, shot, waitFor, clickOn } from '/lib/kit/test.js';
import { companionPath } from '/app/companion.js';

frames(3);
const L = window.__LENS;

if (!companionPath()) {
    test('companion weights missing: skipped', () => check(true, 'no weights'));
} else {
    test('explore: six views proposed, healed, captioned, the interesting first', () => {
        const box = {};
        L.explore({ count: 6 }).then((r) => { box.r = r; }, (e) => { box.e = e; });
        waitFor(() => box.r || box.e, 'explore', 300000, 50);
        if (box.e) throw box.e;
        const r = box.r;
        console.log(`LENS| explore ${(r.ms / 1000).toFixed(1)} s (proposals ${(r.proposeMs / 1000).toFixed(1)} s)`);
        for (const c of r.cards) {
            console.log(`LENS| ${c.broken ? 'DROPPED' : c.kept ? 'KEPT   ' : 'dull   '} ${JSON.stringify(c.spec)}`);
            console.log(`LENS|         ${c.caption || c.findings.map((f) => f.kind + ': ' + f.message).join('; ')}`);
        }
        eq(r.cards.length, 6, 'exactly six proposals (maxItems holds)');
        const kept = r.cards.filter((c) => c.kept);
        check(kept.length >= 3, `at least three worth a look: ${kept.length}`);
        const titles = new Set(r.cards.map((c) => JSON.stringify([c.spec.view, c.spec.x, c.spec.y, c.spec.where])));
        eq(titles.size, r.cards.length, 'no two views alike');
        // A caption must quote something the card drew.
        for (const c of kept) {
            const nums = JSON.stringify(c.manifest.series || '');
            const quoted = (c.caption.match(/[A-Z][a-z]+(?: [A-Z][a-z]+)*|\d[\d,.]*/g) || []).filter((t) => nums.includes(t.replace(/,/g, '')) || nums.includes(t));
            check(quoted.length > 0, `caption cites what it drew: "${c.caption}"`);
        }
        shot('explore');
        clickOn('.lens-card:not(.broken)');
        frames(2);
        check(!document.querySelector('#gallery').hidden === false, 'gallery closed');
        eq(L.report().spec.title, kept[0].spec.title, 'the first card is now the main view');
    });
}

done();
