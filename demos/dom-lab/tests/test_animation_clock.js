// DOM Lab, Web Animations: the clock is exact. The test builds its own fixture
// (one linear transport animation, a five-rate ladder) beside the lab's tab and
// asserts the INTERPOLATED VALUE the engine computed at exact virtual times:
// 25% of the way through a linear 0→600px animation must read back as 150px
// from getComputedStyle, not merely "more than 0". It also measures
// playbackRate as a ratio of virtual time, the two finish delivery paths
// (onfinish and the finished promise), cancel's AbortError, and the
// identity-preserving getAnimations() registry.
//
//   scripts/validate.sh demos/dom-lab

import { frames } from '/lib/kit/test.js';

const near = (a, b, eps) => Math.abs(a - b) <= (eps === undefined ? 1e-3 : eps);
const px = (s) => parseFloat(s);
// getComputedStyle().transform is a resolved matrix(a, b, c, d, e, f) (as in
// Chromium); for scale(s) rotate(θ), s = hypot(a, b).
function matrixScale(t) {
    const m = /^matrix\(([^)]*)\)$/.exec(t);
    if (!m) return NaN;
    const v = m[1].split(',').map(Number);
    return Math.hypot(v[0], v[1]);
}

resize(1600, 1000);
frames(4);

// ── fixture ──────────────────────────────────────────────────────────────────
const TRANSPORT_MS = 4000;
const LADDER_RATES = [0.25, 0.5, 1, 2, 4];
const LADDER_MS = 8000;

const stage = document.createElement('div');
stage.style.cssText = 'position: fixed; left: 0; top: 0; width: 800px; height: 200px;';
const runner = document.createElement('div');
runner.style.cssText = 'position: absolute; left: 0; top: 20px; width: 40px; height: 40px;';
stage.appendChild(runner);
document.body.appendChild(stage);
flush();

const registryBefore = document.getAnimations().length;

const anim = runner.animate([
    { left: '0px',   backgroundColor: '#3b82f6', transform: 'scale(1) rotate(0deg)' },
    { left: '600px', backgroundColor: '#f43f5e', transform: 'scale(1.6) rotate(180deg)' },
], { duration: TRANSPORT_MS, easing: 'linear', fill: 'forwards', id: 'clock-transport' });

const seen = { finish: 0, resolved: 0, lastEvent: '' };
anim.onfinish = (e) => { seen.finish++; seen.lastEvent = 'finish @ ' + Math.round(e.currentTime); };
// The finished promise is replaced after each settle; re-arm like an app must.
(function watch() {
    const p = anim.finished;
    p.then(() => { seen.resolved++; if (anim.finished !== p) watch(); },
           () => { if (anim.finished !== p) watch(); });
})();

anim.pause();
anim.currentTime = 0;

const ladder = LADDER_RATES.map((rate) => {
    const dot = document.createElement('div');
    dot.style.cssText = 'position: absolute; left: 0; width: 10px; height: 10px; top: ' + (80 + 20 * LADDER_RATES.indexOf(rate)) + 'px;';
    stage.appendChild(dot);
    const a = dot.animate([{ transform: 'translateX(0px)' }, { transform: 'translateX(560px)' }],
        { duration: LADDER_MS, easing: 'linear', fill: 'forwards', iterations: Infinity, id: 'clock-ladder-' + rate });
    a.playbackRate = rate;
    return { rate, anim: a };
});
flush();

assert(anim.id === 'clock-transport', 'options.id round-tripped to anim.id, got ' + anim.id);
assert(anim.playState === 'paused', 'the transport is parked paused, got ' + anim.playState);
assert(anim.currentTime === 0, 'the paused transport holds currentTime 0, got ' + anim.currentTime);
assert(anim.playbackRate === 1, 'default playbackRate is 1, got ' + anim.playbackRate);
assert(anim.pending === false, 'pause() and a currentTime seek apply at once: not pending');

// ── currentTime is a real seek, and the interpolator agrees with it ─────────
//
// Linear 0px→600px, #3b82f6→#f43f5e, scale(1)→scale(1.6) over 4000 ms: a seek
// to fraction f lands at exactly f along every one of them. This is what would
// catch an interpolator running on its own approximate clock.
for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    anim.currentTime = f * TRANSPORT_MS;
    flush();
    const cs = getComputedStyle(runner);
    assert(near(px(cs.left), f * 600, 0.5), `seek to ${f * 100}% → left ${cs.left}, expected ${f * 600}px`);
    const s = matrixScale(cs.transform);
    assert(near(s, 1 + 0.6 * f, 0.01), `seek to ${f * 100}% → scale ${s} (${cs.transform}), expected ${1 + 0.6 * f}`);
}

// Intermediate really is intermediate, and the colour interpolates too:
// halfway between (59,130,246) and (244,63,94) is (151.5, 96.5, 170).
anim.currentTime = 0.5 * TRANSPORT_MS;
flush();
{
    const left = px(getComputedStyle(runner).left);
    assert(left > 250 && left < 350, 'midpoint left is genuinely intermediate: ' + left);
    const c = getComputedStyle(runner).backgroundColor;
    const rgb = (c.match(/[\d.]+/g) || []).map(Number);
    assert(rgb.length >= 3, 'background-color read back as rgb(), got ' + c);
    assert(near(rgb[0], 151.5, 3), `red channel midway: ${rgb[0]} vs 151.5`);
    assert(near(rgb[1], 96.5, 3), `green channel midway: ${rgb[1]} vs 96.5`);
    assert(near(rgb[2], 170, 3), `blue channel midway: ${rgb[2]} vs 170`);
}

// ── advanceTime drives it at exactly 1x ────────────────────────────────────
anim.currentTime = 0;
anim.play();
flush();
assert(anim.playState === 'running', 'play() → running, got ' + anim.playState);
advanceTime(1000);
assert(near(anim.currentTime, 1000, 40), 'at rate 1, 1000 ms of virtual time is 1000 ms of animation, got ' + anim.currentTime);
assert(near(px(getComputedStyle(runner).left), 150, 12), 'and the element is a quarter of the way: ' + getComputedStyle(runner).left);

// ── playbackRate 2, 0, 0.5 and -1 ────────────────────────────────────────────
{
    const before = anim.currentTime;
    anim.playbackRate = 2;
    advanceTime(1000);
    const d = anim.currentTime - before;
    assert(near(d, 2000, 80), `playbackRate 2: 1000 ms wall → ${d} ms animation, expected 2000`);
}
{
    anim.playbackRate = 0;
    const at = anim.currentTime;
    advanceTime(500);
    assert(near(anim.currentTime, at, 1e-6), `playbackRate 0 freezes: ${anim.currentTime} vs ${at}`);
    assert(anim.playState === 'running', 'a frozen animation is still "running", not paused');
}
{
    anim.playbackRate = 0.5;
    anim.currentTime = 0;
    advanceTime(1000);
    assert(near(anim.currentTime, 500, 60), `playbackRate 0.5: 1000 ms wall → ${anim.currentTime} ms, expected 500`);
}
{
    anim.playbackRate = 1;
    anim.currentTime = 3000;
    anim.playbackRate = -1;
    advanceTime(1000);
    assert(near(anim.currentTime, 2000, 60), `playbackRate -1 rewinds: ${anim.currentTime}, expected ~2000`);
    anim.playbackRate = 1;
}

// ── pause() holds; play() resumes from where it held ───────────────────────
anim.currentTime = 1200;
anim.pause();
flush();
{
    assert(anim.playState === 'paused', 'pause() → paused, got ' + anim.playState);
    const heldAt = anim.currentTime, heldLeft = getComputedStyle(runner).left;
    advanceTime(2000);
    assert(near(anim.currentTime, heldAt, 1e-6), 'paused time does not move: ' + anim.currentTime);
    assert(getComputedStyle(runner).left === heldLeft, 'and the element does not move either');
    anim.play();
    advanceTime(300);
    assert(anim.currentTime > heldAt + 200, 'play() resumes from the held time: ' + anim.currentTime);
}

// ── finish(): both delivery paths, once each ────────────────────────────────
{
    const finishesBefore = seen.finish, resolvedBefore = seen.resolved;
    anim.finish();
    flush(); advanceTime(16); flush();
    await Promise.resolve(); flush(); advanceTime(16); flush();
    await Promise.resolve(); flush();
    assert(anim.playState === 'finished', 'finish() → finished, got ' + anim.playState);
    assert(near(anim.currentTime, TRANSPORT_MS, 1), `finish() jumps to the end: ${anim.currentTime}`);
    assert(seen.finish === finishesBefore + 1, `onfinish fired exactly once, got ${seen.finish - finishesBefore}`);
    assert(seen.lastEvent.indexOf('finish') === 0, 'the finish event was seen');
    assert(near(px(getComputedStyle(runner).left), 600, 0.5), 'fill:forwards holds the end value: ' + getComputedStyle(runner).left);
    assert(seen.resolved === resolvedBefore + 1, `the finished promise resolved exactly once, got ${seen.resolved - resolvedBefore}`);
}

// ── reverse() on a finished animation runs it back from the end ────────────
// reverse() sets a PENDING rate (as Chromium has it): playbackRate answers the
// old rate and pending is true until the next frame applies it.
anim.reverse();
assert(anim.playbackRate === 1 && anim.pending === true, 'reverse() leaves -1 pending, got rate ' + anim.playbackRate + ' pending ' + anim.pending);
advanceTime(16);
assert(anim.playbackRate === -1 && anim.pending === false, 'the next frame applies it, got ' + anim.playbackRate);
advanceTime(1000);
assert(anim.currentTime < TRANSPORT_MS - 500, 'reverse() from the end runs backwards: ' + anim.currentTime);
assert(anim.playState === 'running', 'and it is running again, got ' + anim.playState);

// ── getAnimations(): count, identity, and what cancel() removes ────────────
{
    const all = document.getAnimations();
    assert(all.length === registryBefore + 1 + LADDER_RATES.length,
        `the registry grew by transport + ladder: ${all.length} vs ${registryBefore} + ${1 + LADDER_RATES.length}`);
    assert(all.indexOf(anim) >= 0, 'getAnimations() returns the exact object animate() returned');
    assert(runner.getAnimations().length === 1 && runner.getAnimations()[0] === anim, 'the runner holds exactly the transport');

    const extra = runner.animate([{ opacity: 1 }, { opacity: 0.2 }], { duration: 2000, fill: 'forwards' });
    flush();
    assert(runner.getAnimations().length === 2, 'a second animate() on the element adds an entry');
    advanceTime(1000);
    const op = Number(getComputedStyle(runner).opacity);
    assert(near(op, 0.6, 0.05), 'the later animation drives opacity to ~0.6, got ' + op);

    extra.cancel();
    flush();
    assert(extra.playState === 'idle', 'cancel() → idle, got ' + extra.playState);
    assert(extra.currentTime === null, 'a cancelled animation has null currentTime, got ' + extra.currentTime);
    assert(runner.getAnimations().length === 1 && runner.getAnimations()[0] === anim, 'cancel() removed it from the element registry');
    assert(near(Number(getComputedStyle(runner).opacity), 1, 1e-3), 'cancel() dropped the effect: opacity ' + getComputedStyle(runner).opacity);
}

// ── cancel() rejects `finished` with an AbortError ─────────────────────────
{
    const victim = runner.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1000 });
    const p = victim.finished;
    let rejection = null;
    p.catch((e) => { rejection = e; });
    victim.cancel();
    flush();
    await Promise.resolve(); flush(); advanceTime(16); flush();
    await Promise.resolve(); flush();
    assert(rejection && rejection.name === 'AbortError', 'cancel() rejected finished with an AbortError, got ' + (rejection && rejection.name));
    assert(victim.finished !== p, 'cancel() installed a fresh pending finished promise');
}

// ── the rate ladder fans out in exact ratio ────────────────────────────────
for (const e of ladder) { e.anim.cancel(); e.anim.play(); e.anim.playbackRate = e.rate; }
flush();
advanceTime(1000);
{
    const times = ladder.map((e) => e.anim.currentTime);
    const base = times[LADDER_RATES.indexOf(1)];
    assert(base > 500, 'the 1x ladder entry advanced: ' + base);
    for (let i = 0; i < ladder.length; i++) {
        const ratio = times[i] / base;
        assert(near(ratio, LADDER_RATES[i], 0.12), `ladder ${LADDER_RATES[i]}× ran at ${ratio.toFixed(3)} of 1×`);
        if (i) assert(times[i] > times[i - 1], `ladder times increase with rate: ${times[i - 1]} < ${times[i]}`);
    }
    let threw = null;
    try { ladder[0].anim.finish(); } catch (e) { threw = e; }
    assert(threw && threw.name === 'InvalidStateError', 'finish() on an infinite animation throws InvalidStateError, got ' + (threw && threw.name));
}

anim.cancel();
for (const e of ladder) e.anim.cancel();
stage.remove();
console.log('  ✓ Web Animations clock');
