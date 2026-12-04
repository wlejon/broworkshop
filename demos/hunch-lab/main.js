// Hunch Lab — fits rule.bk's knobs to bro.dynamics (hunch.js) and throws
// rows of boxes on the range (range.js) to see the rule called.
import { boot } from "/lib/kit/app.js";
import { historyPlot } from "/lib/kit/gauges.js";
import { gather, rng, sampleScene, RANGES } from "/app/hits.js";
import { loadRule, compileRule, accuracy, predictAll, fitRule, aimSpeed, KNOBS } from "/app/hunch.js";
import { range, startRange, throwRow } from "/app/range.js";

boot();
const $ = (id) => document.getElementById(id);
const status = (t) => { $('status').textContent = t; };

const src = await loadRule();
const rule = compileRule(src);
$('source').textContent = src.slice(src.indexOf('import std::fuzzy'));
startRange($('stage'), $('vp'));

export const lab = { rule, src, fitted: null, data: null, rowSeed: 100, range };
// The hard rule's score on the usual scenes as the fit goes, from as written.
const plot = historyPlot($('plot'), { size: 41, min: 0.7, max: 1.0, fmt: (v) => Math.round(v * 100) + '%' });

const pct = (x) => (100 * x).toFixed(1) + '%';
function showKnobs() {
    const rows = ['<tr><th>knob</th><th>as written</th><th>fitted</th></tr>'];
    for (const k of KNOBS) {
        const f = lab.fitted ? lab.fitted[k].toFixed(3) : '—';
        rows.push(`<tr><td>${k}</td><td>${rule.hand[k].toFixed(3)}</td><td>${f}</td></tr>`);
    }
    $('knobs').innerHTML = rows.join('');
}
showKnobs();

/** Gathers 2000 hits to fit on and 1000 of each kind to score on, then fits. */
export function gatherAndFit() {
    status('simulating 4000 hits…');
    const t0 = Date.now();
    lab.data = { train: gather(2000, RANGES.usual, 1), usual: gather(1000, RANGES.usual, 2), big: gather(1000, RANGES.big, 3) };
    const simMs = Date.now() - t0;
    plot.reset();
    plot.push(accuracy(rule, rule.hand, lab.data.usual));
    const scoreMs = [];
    const t1 = Date.now();
    lab.fitted = fitRule(rule, lab.data.train, {
        every: 10,
        onStep: (s, k) => { const t = Date.now(); plot.push(accuracy(rule, { ...k, W: 0 }, lab.data.usual)); scoreMs.push(Date.now() - t); },
    });
    const fitMs = Date.now() - t1 - scoreMs.reduce((a, b) => a + b, 0);
    plot.draw();
    $('s-hand-usual').textContent = pct(accuracy(rule, rule.hand, lab.data.usual));
    $('s-hand-big').textContent = pct(accuracy(rule, rule.hand, lab.data.big));
    $('s-fit-usual').innerHTML = `<span class="up">${pct(accuracy(rule, lab.fitted, lab.data.usual))}</span>`;
    $('s-fit-big').innerHTML = `<span class="up">${pct(accuracy(rule, lab.fitted, lab.data.big))}</span>`;
    $('fit-note').textContent = `4000 hits simulated in ${simMs} ms; 400 Adam steps over 2000 of them on the GPU in ${fitMs} ms (scored every 10)`;
    showKnobs();
    status('fitted; the shipped rule is the hard one (W = 0)');
}

function knobsInUse() { return $('which').value === 'fitted' && lab.fitted ? lab.fitted : { ...rule.hand, W: 0 }; }

/** Throws a row of six scenes from the chosen range, called by the chosen rule. */
export function row() {
    const r = rng(lab.rowSeed++);
    const scenes = Array.from({ length: 6 }, () => sampleScene(r, RANGES[$('range').value]));
    const truths = predictAll(rule, knobsInUse(), { labels: scenes, xs: Float32Array.from(scenes.flatMap((s) => [s.w, s.h, s.m, s.mu, s.mb, s.vb, s.y])) });
    throwRow(scenes, Array.from(truths), scenes.map((s) => `${s.m.toFixed(0)} kg box · ${s.mb.toFixed(1)} kg ball, ${s.vb.toFixed(1)} m/s`));
    $('row-score').textContent = '…';
    status(`a row of ${$('range').value} scenes, called by the ${$('which').value === 'fitted' ? 'fitted' : 'hand-written'} rule`);
}

/** Aims at the first box of the row: three copies, thrown at the rule's tipping speed and either side. */
export function aim() {
    const base = range.lanes[0] ? range.lanes[0].scene : sampleScene(rng(7), RANGES.usual);
    const scene = { ...base, y: Math.max(base.y, 0.8 * base.h) };
    const knobs = knobsInUse();
    const a = aimSpeed(src, knobs, scene);
    if (!a) { status('no speed tips that box by the rule: the blow slides it'); return; }
    const ks = [0.8, 1.0, 1.25];
    const scenes = ks.map((k) => ({ ...scene, vb: a.speed * k }));
    const truths = Array.from(predictAll(rule, knobs, { labels: scenes, xs: Float32Array.from(scenes.flatMap((s) => [s.w, s.h, s.m, s.mu, s.mb, s.vb, s.y])) }));
    throwRow(scenes, truths, ks.map((k) => `${k === 1 ? 'aimed' : k + '×'}: ${(a.speed * k).toFixed(2)} m/s`));
    $('row-score').textContent = '…';
    status(`the rule's tipping speed for this box, found by fitting the speed as a knob: ${a.speed.toFixed(2)} m/s`);
}

range.onSettled = (right, n) => { $('row-score').textContent = `${right} / ${n} called right`; };
$('fit').addEventListener('click', () => { gatherAndFit(); row(); });
$('row').addEventListener('click', row);
$('aim').addEventListener('click', aim);
$('slow').addEventListener('change', (e) => { range.slow = e.target.checked; });

gatherAndFit();
row();
