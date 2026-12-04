// Sound Match — pick a target, read a first guess off its measurement, then
// search the voice against it with bro.ear.fit (on native threads, the page
// live), and compare the stages by ear, by spectrogram, and by distance.
import { boot } from "/lib/kit/app.js";
import { historyPlot } from "/lib/kit/gauges.js";
import { TARGETS } from "/app/targets.js";
import { SEARCH } from "/app/voice.js";
import { prepare, fit, spectrograms, declared, stages } from "/app/match.js";

boot();
const $ = (id) => document.getElementById(id);
const status = (t) => { $('status').textContent = t; };

export const app = { p: null, job: null, generations: 0 };
const plot = historyPlot($('plot'), { size: 120, min: 0, max: 1, fmt: (v) => v.toFixed(2) });

for (const [id, t] of Object.entries(TARGETS)) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = t.label;
    $('target').appendChild(o);
}

const f3 = (v) => v.toFixed(3);
function showDistances() {
    const p = app.p;
    const rows = ['<tr><th></th><th>distance</th><th>envelope</th><th>spectrum</th><th>tonality</th></tr>'];
    const stages = [['as written', p.compareStart], ['measured', p.compareGuess]];
    if (p.compareFitted) stages.push(['searched', p.compareFitted]);
    const best = Math.min(...stages.map((s) => s[1].score));
    for (const [name, c] of stages) {
        const cls = c.score === best && stages.length > 1 ? ' class="best"' : '';
        rows.push(`<tr><td>${name}</td><td${cls}>${f3(c.score)}</td><td>${f3(c.envelope)}</td><td>${f3(c.spectrum)}</td><td>${f3(c.tonality)}</td></tr>`);
    }
    $('dist').innerHTML = rows.join('');
}

const fmtV = (v) => (v === undefined ? '—' : Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toPrecision(2));
function showParams() {
    const p = app.p;
    const fitted = p.result ? p.result.params : null;
    const rows = ['<tr><th></th><th>as written</th><th>measured</th><th>searched</th></tr>'];
    for (const s of SEARCH) {
        const dv = declared(p.desc, s.name);
        const gv = p.guess[s.name] !== undefined ? p.guess[s.name] : dv;
        rows.push(`<tr><td>${s.name}</td><td>${fmtV(dv)}</td><td>${fmtV(gv)}</td><td>${fitted ? fmtV(fitted[s.name]) : '—'}</td></tr>`);
    }
    $('params').innerHTML = rows.join('');
}

function showSpectrograms() {
    // `width` is the plot's; the axis labels add their own gutter on top.
    const avail = Math.floor($('spec').parentElement.clientWidth - 24);
    let img = spectrograms(app.p, avail, 120);
    if (img.width > avail) img = spectrograms(app.p, Math.max(200, 2 * avail - img.width), 120);
    const c = $('spec');
    c.width = img.width;
    c.height = img.height;
    c.style.width = img.width + 'px';
    c.style.height = img.height + 'px';
    c.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
}

/** Loads a target: measures it, reads the guess off the measurement, draws the stages so far. */
export function load(id) {
    if (app.job) { app.job.cancel(); app.job = null; }
    app.p = prepare(id);
    const t = TARGETS[id], m = app.p.measure;
    $('target-note').textContent = `${t.kind === 'stand-in' ? 'A stand-in for a recording' : 'A recording'}: ${t.note}. Measured: ${m.duration.toFixed(1)} s, ${(m.partials || []).length} partials, ` +
        `centroid ${Math.round(m.centroidHz)} Hz, tonality ${m.tonality.toFixed(2)}.`;
    plot.reset();
    plot.draw();
    $('search-note').textContent = 'press Match: CMA-ES from the measured guess, every candidate rendered and compared on native threads';
    showDistances();
    showParams();
    showSpectrograms();
    status(`${t.label}: the measured guess is at ${f3(app.p.compareGuess.score)}, the voice as written at ${f3(app.p.compareStart.score)}`);
}

/** Searches from the guess, asynchronously; the plot follows the best distance. */
export function match() {
    const p = app.p;
    if (app.job) return;
    plot.reset();
    app.generations = 0;
    const top = p.compareGuess.score * 1.5;
    const t0 = Date.now();
    status('searching…');
    app.job = fit(p, {
        onProgress: (g) => {
            app.generations = g.generation;
            plot.values.push(g.best / top);
            if (plot.values.length > 120) plot.values.shift();
            plot.draw();
            $('search-note').textContent = `generation ${g.generation}: ${g.evaluations} renders, best ${f3(g.best)}`;
        },
        onDone: (res, info) => {
            app.job = null;
            if (!res) { status('search failed: ' + (info.error || 'cancelled')); return; }
            const r = res.result;
            $('search-note').textContent = `${r.evaluations} renders in ${r.generations} generations, ${((Date.now() - t0) / 1000).toFixed(1)} s; ` +
                (p.compareFitted.score < p.compareGuess.score - 1e-4
                    ? `the search took it from ${f3(p.compareGuess.score)} to ${f3(p.compareFitted.score)}`
                    : 'nothing near the measured guess is closer: the measurement had it');
            showDistances();
            showParams();
            showSpectrograms();
            status(`${TARGETS[p.id].label}: ${f3(p.compareStart.score)} as written → ${f3(p.compareGuess.score)} measured → ${f3(p.compareFitted.score)} searched`);
        },
    });
}

// Listening: every stage at the target's loudness.
let ctx = null;
function play(i) {
    const s = stages(app.p)[i];
    if (!s) return;
    ctx = ctx || new AudioContext();
    const clip = s[1];
    const buf = ctx.createBuffer(1, clip.samples.length, clip.sampleRate);
    buf.getChannelData(0).set(clip.samples);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start();
}

$('target').addEventListener('change', () => load($('target').value));
$('match').addEventListener('click', match);
['play-target', 'play-start', 'play-guess', 'play-fitted'].forEach((id, i) => $(id).addEventListener('click', () => play(i)));
load($('target').value);
