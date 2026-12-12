// Apprentice — teach a skirmish (you at WASD, or a scripted style), fit the
// apprentice rule to it (learn.js), and watch both play the same waves.
import { boot } from "/lib/kit/app.js";
import { frameLoop } from "/lib/kit/ui.js";
import { createArena, step, DT } from "/app/arena.js";
import { STYLES } from "/app/styles.js";
import { loadRule, compileRule, pack, fitRule, rulePolicy, moveError, KNOBS } from "/app/learn.js";
import { reflexAvailable, createReflexApprentice, fitReflexDagger, reflexPolicy } from "/app/reflex_learn.js";
import { drawArena } from "/app/view.js";

boot();
const $ = (id) => document.getElementById(id);
const status = (t) => { $('status').textContent = t; };

const rule = compileRule(await loadRule());
$('source').textContent = rule.src.slice(rule.src.indexOf('import std::fuzzy'));

const learnerEl = $('learner');
if (learnerEl && !reflexAvailable()) {
    const opt = learnerEl.querySelector('option[value="reflex"]');
    if (opt) opt.disabled = true;
}

export const app = {
    mode: 'idle', lesson: [], learned: null, teacherId: 'kiter', learnerId: 'fuzzy',
    reflex: null, reflexFit: null,
    left: null, right: null,
    leftPolicy: null, rightPolicy: null, keys: new Set(), seed: 40, acc: 0,
};

const COLORS = { teacher: '#ffb35c', apprentice: '#6ec3ff', written: '#b39ddb' };
const label = (id) => (id === 'you' ? 'you' : STYLES[id].label);

// You, at the keys: WASD in screen directions (+z is down).
function youPolicy() {
    return () => {
        const k = app.keys;
        return [(k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0), (k.has('s') ? 1 : 0) - (k.has('w') ? 1 : 0)];
    };
}
addEventListener('keydown', (e) => app.keys.add(e.key.toLowerCase()));
addEventListener('keyup', (e) => app.keys.delete(e.key.toLowerCase()));

function showKnobs(err) {
    const rows = ['<tr><th></th><th>as written</th><th>learned</th></tr>'];
    for (const k of KNOBS) {
        rows.push(`<tr><td>${k}</td><td>${rule.hand[k].toFixed(2)}</td><td>${app.learned ? '<span class="up">' + app.learned[k].toFixed(2) + '</span>' : '—'}</td></tr>`);
    }
    if (err) rows.push(`<tr><td>move error</td><td>${err.written.toFixed(3)}</td><td><span class="up">${err.learned.toFixed(3)}</span></td></tr>`);
    $('knobs').innerHTML = rows.join('');
}
showKnobs();

/** Plays a lesson: the teacher alone, recorded. Headless (a style) it can run to the end at once. */
export function teach(instant) {
    app.teacherId = $('teacher').value;
    app.lesson = [];
    app.left = createArena(app.seed++);
    app.leftPolicy = app.teacherId === 'you' ? youPolicy()() : STYLES[app.teacherId].make();
    app.right = null;
    $('left-title').innerHTML = `teacher <span class="dim">· ${label(app.teacherId)} · recording</span>`;
    $('right-title').innerHTML = 'apprentice <span class="dim">· waiting for the lesson</span>';
    app.mode = 'teach';
    status(app.teacherId === 'you' ? 'your lesson: move with WASD; the hero strikes by itself' : `a lesson from the ${label(app.teacherId)}`);
    if (instant) while (app.mode === 'teach') tick();
}

function showReflexStats(fit) {
    const rows = [
        '<tr><th>metric</th><th>value</th></tr>',
        `<tr><td>DAgger loss</td><td>${fit.initialLoss.toFixed(3)} → <span class="up">${fit.finalLoss.toFixed(3)}</span></td></tr>`,
        `<tr><td>pref. range</td><td><span class="up">${fit.preferredDist.toFixed(2)} m</span></td></tr>`,
        `<tr><td>GPU D2D sync</td><td><span class="up">${fit.synced ? 'live (0 disk)' : 'error'}</span></td></tr>`,
        `<tr><td>SMT violations</td><td><span class="up">${app.reflex?.stats?.violations ?? 0}</span></td></tr>`,
        `<tr><td>SMT blocked</td><td>${app.reflex?.stats?.smtBlocked ?? 0}</td></tr>`,
    ];
    $('knobs').innerHTML = rows.join('');
}

/** Fits the apprentice to the lesson. */
export function learn() {
    const packed = pack(app.lesson);
    if (packed.n < 100) { status('the lesson is too short to learn from: teach first'); return; }
    app.learnerId = learnerEl ? learnerEl.value : 'fuzzy';
    if (app.learnerId === 'reflex') {
        if (!app.reflex) app.reflex = createReflexApprentice();
        app.reflexFit = fitReflexDagger(app.reflex, packed);
        showReflexStats(app.reflexFit);
        $('learn-note').textContent = `${packed.n} moments distilled via ${app.reflexFit.steps} GPU DAgger steps in ${app.reflexFit.ms} ms + zero-disk D2D syncToModel; every arena tick is masked by Brass bitvector-SMT and fused with GPU .bk rollouts.`;
        status(`Reflex LM trained from ${label(app.teacherId)} (loss ${app.reflexFit.initialLoss.toFixed(2)} → ${app.reflexFit.finalLoss.toFixed(2)}): press Watch`);
        return;
    }
    const t0 = Date.now();
    app.learned = fitRule(rule, packed);
    const ms = Date.now() - t0;
    const err = { written: moveError(rulePolicy(rule, rule.hand), packed), learned: moveError(rulePolicy(rule, app.learned), packed) };
    showKnobs(err);
    $('learn-note').textContent = `${packed.n} moments of the ${label(app.teacherId)}'s lesson; 500 Adam steps on the GPU in ${ms} ms. Move error: how far its moves are from the lesson's, in the same moments.`;
    status(`learned from the ${label(app.teacherId)}: now watch it play`);
}

/** The teacher (or, after your own lesson, the rule as written) and the apprentice on the same waves. */
export function watch() {
    app.learnerId = learnerEl ? learnerEl.value : 'fuzzy';
    const useReflex = app.learnerId === 'reflex';
    if (useReflex ? !app.reflexFit : !app.learned) { status('learn first'); return; }
    const seed = app.seed++;
    app.left = createArena(seed);
    app.right = createArena(seed);
    if (app.teacherId === 'you') {
        app.leftPolicy = rulePolicy(rule, rule.hand)();
        $('left-title').innerHTML = 'the rule as written <span class="dim">· for comparison</span>';
    } else {
        app.leftPolicy = STYLES[app.teacherId].make();
        $('left-title').innerHTML = `teacher <span class="dim">· ${label(app.teacherId)}</span>`;
    }
    if (useReflex) {
        app.rightPolicy = reflexPolicy(app.reflex, app.reflexFit)();
        $('right-title').innerHTML = `verified reflex LM <span class="dim">· SMT + GPU rollout · taught by ${label(app.teacherId)}</span>`;
    } else {
        app.rightPolicy = rulePolicy(rule, app.learned)();
        $('right-title').innerHTML = `apprentice <span class="dim">· taught by the ${label(app.teacherId)}</span>`;
    }
    app.mode = 'watch';
    status('the same waves, side by side');
}

function tick() {
    if (app.mode === 'teach') {
        const r = step(app.left, app.leftPolicy);
        if (r) app.lesson.push(r);
        if (app.left.over || app.left.t >= 60) {
            app.mode = 'idle';
            status(`lesson over: ${app.lesson.length} moments recorded; press Learn`);
            $('left-title').innerHTML = `teacher <span class="dim">· ${label(app.teacherId)} · lesson done</span>`;
        }
    } else if (app.mode === 'watch') {
        step(app.left, app.leftPolicy);
        step(app.right, app.rightPolicy);
        if ((app.left.over || app.left.t >= 60) && (app.right.over || app.right.t >= 60)) app.mode = 'idle';
    }
}

frameLoop((dt) => {
    app.acc += Math.min(0.25, dt) * ($('fast').checked ? 4 : 1);
    while (app.acc >= DT) { app.acc -= DT; tick(); }
    drawArena($('left'), app.left, { color: app.mode === 'watch' && app.teacherId === 'you' ? COLORS.written : COLORS.teacher });
    drawArena($('right'), app.right, { color: COLORS.apprentice });
});

$('teach').addEventListener('click', () => teach(false));
$('learn').addEventListener('click', learn);
$('watch').addEventListener('click', watch);
status('pick a teacher and press Teach; or teach it yourself with WASD');
