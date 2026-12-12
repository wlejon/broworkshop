// Wrecking Lab — boots the lab (lab.js, importable by tests) and wires the toolbar.
import { boot } from "/lib/kit/app.js";
import { fpsMeter } from "/lib/kit/ui.js";
import { lab, startLab, rebuild, scrubToTick, onTick } from "/app/lab.js";

boot();
startLab(document.getElementById('stage'));

const $ = (id) => document.getElementById(id);
for (const name of ['tower', 'block', 'wall']) $('build-' + name).addEventListener('click', () => rebuild(name));
$('reset').addEventListener('click', () => rebuild());
$('slow').addEventListener('change', (e) => { lab.slow = e.target.checked; });

const scrubEl = $('scrub');
const scrubLabel = $('scrub-label');
const liveBtn = $('live-btn');

if (scrubEl) {
    scrubEl.addEventListener('input', (e) => {
        lab.scrubbing = true;
        const tick = +e.target.value;
        scrubToTick(tick);
        if (scrubLabel) scrubLabel.textContent = `t=${tick}`;
        if (liveBtn) liveBtn.textContent = 'Resume';
    });
}
if (liveBtn) {
    liveBtn.addEventListener('click', () => {
        lab.scrubbing = !lab.scrubbing;
        if (!lab.scrubbing && lab.ghostNode) lab.ghostNode.visible = false;
        liveBtn.textContent = lab.scrubbing ? 'Resume' : 'Pause';
    });
}

const fps = fpsMeter();
lab.vp.onFrame(() => fps.tick());
onTick(() => {
    const s = lab.structure.counts, w = lab.world.counts;
    $('stat-standing').textContent = s.standing + ' / ' + s.cells;
    $('stat-pieces').textContent = s.pieces;
    $('stat-bodies').textContent = w.bodies;
    $('stat-step').textContent = lab.stepMs.toFixed(2);
    $('stat-fps').textContent = fps.fps ? fps.fps.toFixed(0) : '—';
    const ac = bro.audio?.acousticsStats?.();
    if ($('stat-audio') && ac) $('stat-audio').textContent = `${ac.environment} (${ac.activeReflectionTaps} taps)`;
    if (scrubEl && lab.timeline && lab.timeline.tickCount > 0) {
        scrubEl.min = String(lab.timeline.minTick);
        scrubEl.max = String(lab.timeline.maxTick);
        scrubEl.disabled = false;
        if (!lab.scrubbing) {
            scrubEl.value = String(lab.timeline.maxTick);
            if (scrubLabel) scrubLabel.textContent = `t=${lab.timeline.maxTick}`;
        }
    } else if (scrubEl) {
        scrubEl.disabled = true;
        if (scrubLabel) scrubLabel.textContent = 't=0';
    }
});
