// Data Lens companion — questions about cities.csv answered by the local
// Qwen4 35B-A3B through the propose → draw → findings → revise loop. Skips
// (passes trivially) without the weights. Run with CUDA_VISIBLE_DEVICES=0.
//
// Each answer is checked against facts computed from the data, not against
// the model's wording.

import { check, eq, frames, test, done, shot, waitFor } from '/lib/kit/test.js';
import { companionPath } from '/app/companion.js';

frames(3);
const L = window.__LENS;

function ask(q, opts) {
    const box = {};
    L.ask(q, opts).then((r) => { box.r = r; }, (e) => { box.e = e; });
    waitFor(() => box.r || box.e, 'answer to: ' + q, 240000, 50);
    if (box.e) throw box.e;
    const r = box.r;
    const lines = [`Q: ${q}`, `A: ${r.answer}  (${(r.ms / 1000).toFixed(1)} s)`];
    r.rounds.forEach((x, i) => lines.push(
        `  ${i + 1}. [${(x.ms / 1000).toFixed(1)}s ${x.promptTokens}+${x.tokens}tok] ${x.thought}`,
        `     spec ${JSON.stringify(x.spec)}`,
        `     findings ${x.findings.map((f) => f.kind).join(',') || '-'}`));
    r.rounds.forEach((x, i) => { if (x.challenged) lines.push(`  round ${i + 1} answer challenged: ${x.challenged.join(', ')} :: ${x.answer}`); });
    for (const l of lines) console.log('LENS| ' + l);
    check(!r.outOfViews, 'answered within the views, not forced at the end');
    check(!(r.toolIssues || []).length, 'no flaws in Data Lens itself: ' + (r.toolIssues || []).map((f) => f.kind + ': ' + f.message).join('; '));
    return r;
}

if (!companionPath()) {
    test('companion weights missing: skipped', () => check(true, 'no weights'));
} else {
    test('which region has the most people: bars by region, East Asia', () => {
        const r = ask('Which region has the most people living in these cities?');
        eq(r.spec.view, 'bar', 'a bar chart');
        eq(r.spec.x, 'region', 'by region');
        check(/east asia/i.test(r.answer), 'answer names East Asia: ' + r.answer);
        check(!r.outOfViews, 'answered within the views');
        shot('ask-region');
    });

    test('a filter question: the view states the filter and the answer names the cities', () => {
        const r = ask('Which cities are growing faster than 3% a year?');
        check((r.spec.where || []).some((w) => w.field === 'growth_pct'), 'filters on growth_pct: ' + JSON.stringify(r.spec.where));
        check(/growth_pct/.test(document.querySelector('#view').textContent), 'the view says what it filtered');
        for (const c of ['Nairobi', 'Dhaka', 'Lagos']) check(r.answer.includes(c), `answer names ${c}: ${r.answer}`);
        check(!/Tokyo/.test(r.answer), 'and not Tokyo');
        shot('ask-fast');
    });

    test('a relationship question uses a scatter and reports what it found', () => {
        const r = ask('Do cities with more area have more people?');
        eq(r.spec.view, 'scatter', 'a scatter');
        check(r.answer.length > 20, 'an answer: ' + r.answer);
        shot('ask-scatter');
    });

    test('the person\'s pinned table holds; the answer comes from a real sort, not file order', () => {
        // Shuffled, so a table in the file's order can't happen to be right.
        const text = require('fs').readFileSync(bro.app.dir + '/samples/cities.csv', 'utf8').trim().split(/\r?\n/);
        const body = text.slice(1);
        for (let i = body.length - 1; i > 0; i--) { const j = (i * 7919 + 13) % (i + 1); [body[i], body[j]] = [body[j], body[i]]; }
        L.load([text[0]].concat(body).join('\n'), { name: 'cities-shuffled.csv' });
        L.set({ view: 'table' }, { pin: true });
        const r = ask('Show me the five largest cities by population.');
        const spec = L.report().spec;
        eq(spec.view, 'table', 'still a table');
        eq(spec.sort && spec.sort.field, 'population', 'sorted by population');
        const firstCity = document.querySelector('td[data-field="city"]');
        eq(firstCity && firstCity.textContent, 'Tokyo', 'Tokyo on top');
        for (const c of ['Tokyo', 'Delhi', 'Shanghai', 'Sao Paulo', 'Mexico City']) check(r.answer.includes(c), `names ${c}: ${r.answer}`);
        check(!/Cairo|Mumbai/.test(r.answer), 'and no sixth city');
        shot('ask-top5');
        L.unpin();
    });

    test('a follow-up narrows the view it follows', () => {
        ask('Which region has the most people living in these cities?');
        const r = ask('Now just the cities in Africa.');
        const where = r.spec.where || [];
        check(where.some((w) => w.field === 'region' && /africa/i.test(String(w.value))), 'filters to Africa: ' + JSON.stringify(where));
        check(/Lagos/.test(r.answer) && /Cairo/.test(r.answer), 'names the African cities: ' + r.answer);
        shot('ask-followup');
    });

    test('a question the data cannot answer is said to be unanswerable', () => {
        const r = ask('What is the GDP of Tokyo?');
        check(/(no|not|doesn|does not|cannot|can't|isn't)/i.test(r.answer) && !/\$\s?\d/.test(r.answer), 'declines without inventing a number: ' + r.answer);
    });
}

done();
