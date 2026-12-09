// Data Lens watching a file with the companion loaded: when rows arrive, the
// companion says in one sentence what changed that matters. Skips without
// the Qwen4 weights.

import { check, eq, frames, test, done, shot, waitFor } from '/lib/kit/test.js';
import { companionPath } from '/app/companion.js';

frames(3);
const L = window.__LENS;

function settle(p, what, ms) {
    const box = {};
    p.then((v) => { box.v = v; box.ok = true; }, (e) => { box.e = e; });
    waitFor(() => box.ok || box.e, what, ms || 240000, 50);
    if (box.e) throw box.e;
    return box.v;
}

if (!companionPath()) {
    test('companion weights missing: skipped', () => check(true, 'no weights'));
} else {
    test('a watched file gains a week with one store\'s takings tripled: the companion says so', () => {
        const fs = require('fs');
        const dir = (bro.app.cacheDir || require('os').tmpdir()).replace(/\\/g, '/');
        fs.mkdirSync(dir, { recursive: true });
        const path = dir + '/lens-watch-sales.csv';
        const day = (i) => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
        let csv = 'date,store,revenue\n';
        for (let i = 0; i < 28; i++) for (const [s, v] of [['North', 400], ['South', 300]]) csv += `${day(i)},${s},${v + ((i * 37 + v) % 50)}\n`;
        fs.writeFileSync(path, csv);
        const w = L.watch(path);
        L.set({ view: 'line', x: 'date', y: 'revenue', agg: 'sum', split: 'store' }, { pin: true });
        // The companion loads on the first question; a question is how a person would load it.
        const r = settle(L.ask('Which store takes more?'), 'first question');
        console.log('LENS| A: ' + r.answer);
        let more = '';
        for (let i = 28; i < 35; i++) for (const [s, v] of [['North', 400], ['South', 900]]) more += `${day(i)},${s},${v + ((i * 37 + v) % 50)}\n`;
        fs.appendFileSync(path, more);
        const ev = settle(w.check(), 'the change', 120000);
        console.log(`LENS| change (${ev.ms} ms, notable ${ev.notable}): ${ev.change}`);
        eq(ev.diff.rowsAfter, 70, 'all rows in');
        check(ev.notable === true, 'notable');
        check(/south/i.test(ev.change || ''), 'names South: ' + ev.change);
        check(/tripl|3x|three|9\d\d|jump|rose|surg|spike|increas/i.test(ev.change || ''), 'says it rose: ' + ev.change);
        check(!document.querySelector('#lens-change').hidden, 'announced on the page');
        // The answer from before is still on screen: it says it's from before, one click from asked again.
        check(ev.answerStale, 'the earlier answer is marked as from before the change');
        check(!!document.querySelector('#ask-again'), 'with an ask-again button');
        shot('watch-companion');
        w.stop();
    });
}

done();
