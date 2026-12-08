// Sound Sculptor — Model-Aligned Control Surface for YuE2 Radio.
//
// Maps tactile studio controls directly to YuE2's empirically calibrated seams:
//   - Pad 1 (Tone & Form):      AR L24 timbre/density + AR L21 arrangement + NAR L21 texture
//   - Pad 2 (Source & Motion):  AR L21 electronic/groove + NAR L9 percussion
//   - Faders:                   AR L24 valence, [Tags] room space, VAE live energy (~1s)
//   - Fine Axes (9):            Direct access to every calibrated direction
//   - Voice & Tempo:            Instrumental / Wordless vocalise + ABC Q: BPM range
//   - Sonic Worlds A/B Blender: Rich production worlds + crossfade + exclusions
//   - Natural Language Drawer:  Optional free-text Blend or full Override

import { $, h, clear } from "/lib/kit/dom.js";
import { createXYPad } from "./xy_pad.js";
import {
    SONIC_WORLDS, CONCRETE_WORLDS, EXCLUSION_OPTIONS, DEFAULT_KNOBS,
} from "./palettes.js";
import { VOCALISE_STYLES } from "./vocalise.js";

const FINE_AXES = [
    { key: 'energy',      label: 'Energy',      seam: 'VAE live', neg: 'calm',        pos: 'drive',      step: 0.05 },
    { key: 'timbre',      label: 'Timbre',      seam: 'AR L24',   neg: 'warm/dark',   pos: 'bright',     step: 0.05 },
    { key: 'density',     label: 'Density',     seam: 'AR L24',   neg: 'sparse',      pos: 'full band',  step: 0.05 },
    { key: 'arrangement', label: 'Arrangement', seam: 'AR L21',   neg: 'minimal',     pos: 'layered',    step: 0.05 },
    { key: 'texture',     label: 'Texture',     seam: 'NAR L21',  neg: 'soft',        pos: 'crisp',      step: 0.05 },
    { key: 'electronic',  label: 'Source',      seam: 'AR L21',   neg: 'acoustic',    pos: 'electronic', step: 0.05 },
    { key: 'groove',      label: 'Groove',      seam: 'AR L21',   neg: 'floating',    pos: 'pocket',     step: 0.05 },
    { key: 'percussion',  label: 'Percussion',  seam: 'NAR L9',   neg: 'legato',      pos: 'punchy',     step: 0.15 },
    { key: 'valence',     label: 'Valence',     seam: 'AR L24',   neg: 'minor/dark',  pos: 'uplifting',  step: 0.05 },
];

export function knobRanges() {
    const r = (typeof bro !== 'undefined' && bro.music && bro.music.knobRanges) || null;
    if (r && Object.keys(r).length) return r;
    return {
        energy: { min: -2, max: 1 }, texture: { min: -2, max: 2 }, percussion: { min: -6, max: 6 },
        arrangement: { min: -2, max: 1 }, density: { min: -1.5, max: 1 }, timbre: { min: -1.5, max: 1 },
        groove: { min: -1.5, max: 1 }, valence: { min: -1.5, max: 1 }, electronic: { min: -1.5, max: 1.5 },
    };
}

// Asymmetric [-1, 1] <-> [min, max] mapping so 0 is always dead center on pads.
function normToAxis(n, r) {
    if (!r) return 0;
    return n >= 0 ? n * r.max : (-n) * r.min;
}
function axisToNorm(v, r) {
    if (!r) return 0;
    if (v >= 0) return r.max > 0 ? Math.min(1, v / r.max) : 0;
    return r.min < 0 ? Math.max(-1, -(v / r.min)) : 0;
}

export function buildControlSurface(deps) {
    const ranges = knobRanges();
    const fineSliders = {}, fineVals = {};
    let padTone = null, padMotion = null;

    function applyKnobPatch(patch) {
        const p = deps.preset();
        for (const [k, raw] of Object.entries(patch)) {
            const r = ranges[k];
            const val = r ? Math.max(r.min, Math.min(r.max, Math.round(raw * 100) / 100)) : raw;
            p.knobs[k] = val;
            if (fineSliders[k]) {
                fineSliders[k].value = String(val);
                fineVals[k].textContent = val.toFixed(2);
            }
            deps.onKnob(k, val);
        }
        syncFadersFromKnobs();
    }

    function syncPadsFromKnobs() {
        const k = deps.preset().knobs || DEFAULT_KNOBS;
        if (padTone) {
            padTone.set(axisToNorm(k.timbre || 0, ranges.timbre), axisToNorm(k.density || 0, ranges.density));
        }
        if (padMotion) {
            padMotion.set(axisToNorm(k.electronic || 0, ranges.electronic), axisToNorm(k.groove || 0, ranges.groove));
        }
    }

    function syncFadersFromKnobs() {
        const p = deps.preset();
        const k = p.knobs || DEFAULT_KNOBS;
        const setF = (id, valId, v, fmt) => {
            const el = $(id), vl = $(valId);
            if (el) el.value = String(v);
            if (vl) vl.textContent = fmt(v);
        };
        setF('#fader-valence', '#val-valence', k.valence || 0, (v) =>
            Math.abs(v) < 0.08 ? 'neutral' : (v > 0 ? '+' + v.toFixed(2) + ' bright' : v.toFixed(2) + ' dark'));
        setF('#fader-space', '#val-space', p.space || 0, (v) =>
            Math.abs(v) < 0.12 ? 'balanced' : (v > 0 ? 'lush hall' : 'dry room'));
        setF('#fader-energy', '#val-energy', k.energy || 0, (v) =>
            (v >= 0 ? '+' : '') + Number(v).toFixed(2));
        for (const key in fineSliders) {
            const v = k[key] || 0;
            fineSliders[key].value = String(v);
            fineVals[key].textContent = Number(v).toFixed(2);
        }
    }

    function renderPresets() {
        const sel = clear($('#preset-select'));
        const activeId = deps.preset().id;
        for (const p of deps.presets.all()) {
            sel.appendChild(h('option', { value: p.id, selected: p.id === activeId },
                p.name + (p.mode === 'endless' ? ' (Flow)' : '')));
        }
        sel.value = activeId;
        const del = $('#btn-preset-delete');
        if (del) del.hidden = !!deps.preset().builtin;
    }

    function renderWorlds() {
        const p = deps.preset();
        const host = clear($('#world-grid'));
        for (const w of SONIC_WORLDS) {
            const isA = p.worldA === w.id;
            const isB = !w.open && p.worldB === w.id;
            const btn = h('button.world-card' + (isA ? '.is-a' : '') + (isB ? '.is-b' : ''), {
                title: w.tags + ' · Right-click to set as Blend B',
                onclick: () => {
                    p.worldA = w.id;
                    if (w.open || p.worldB === w.id) p.worldB = '';
                    renderWorlds();
                    deps.onPresetMutated();
                },
                oncontextmenu: (e) => {
                    e.preventDefault();
                    if (w.open || p.worldA === w.id) return;
                    p.worldB = (p.worldB === w.id) ? '' : w.id;
                    renderWorlds();
                    deps.onPresetMutated();
                },
            },
                h('span.world-dot', { style: 'background:' + w.accent }),
                h('span.world-info', null,
                    h('span.world-name', null, w.name),
                    h('span.world-sub', null, w.short)),
                isA ? h('span.world-tag.tag-a', null, 'A') : (isB ? h('span.world-tag.tag-b', null, 'B') : null));
            btn.dataset.world = w.id;
            host.appendChild(btn);
        }

        const bSel = clear($('#world-b-select'));
        bSel.appendChild(h('option', { value: '', selected: !p.worldB }, 'None (solo World A)'));
        for (const w of CONCRETE_WORLDS) {
            if (w.id === p.worldA) continue;
            bSel.appendChild(h('option', { value: w.id, selected: p.worldB === w.id }, w.name + ' · ' + w.short));
        }
        bSel.value = p.worldB || '';
        const blendRow = $('#blend-slider-row');
        if (blendRow) blendRow.hidden = !p.worldB || p.worldA === 'open-atlas';
        const blendInp = $('#world-blend');
        if (blendInp) blendInp.value = String(Math.round((p.blend || 0.35) * 100));
        const blendLbl = $('#world-blend-val');
        if (blendLbl) {
            const pctB = Math.round((p.blend || 0.35) * 100);
            blendLbl.textContent = (100 - pctB) + '% A · ' + pctB + '% B';
        }
    }

    function renderExclusions() {
        const p = deps.preset();
        const set = new Set(p.exclusions || []);
        const host = clear($('#exclusion-pills'));
        for (const ex of EXCLUSION_OPTIONS) {
            const btn = h('button.ex-pill' + (set.has(ex.id) ? '.on' : ''), {
                onclick: () => {
                    const idx = p.exclusions.indexOf(ex.id);
                    if (idx >= 0) p.exclusions.splice(idx, 1);
                    else p.exclusions.push(ex.id);
                    renderExclusions();
                    deps.onPresetMutated();
                },
            }, ex.label);
            btn.dataset.ex = ex.id;
            host.appendChild(btn);
        }
    }

    function buildFineAxes() {
        const host = clear($('#fine-axes-list'));
        for (const ax of FINE_AXES) {
            const r = ranges[ax.key];
            if (!r) continue;
            const inp = h('input#knob-' + ax.key, {
                type: 'range', min: r.min, max: r.max, step: ax.step, value: 0,
            });
            const valEl = h('span.mono.fine-val', null, '0.00');
            inp.addEventListener('input', () => {
                const v = parseFloat(inp.value);
                deps.preset().knobs[ax.key] = v;
                valEl.textContent = v.toFixed(2);
                deps.onKnob(ax.key, v);
                syncPadsFromKnobs();
                syncFadersFromKnobs();
            });
            inp.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                inp.value = '0';
                inp.dispatchEvent(new Event('input'));
            });
            fineSliders[ax.key] = inp;
            fineVals[ax.key] = valEl;
            host.appendChild(h('div.fine-row', { title: ax.neg + ' ↔ ' + ax.pos + ' (' + ax.seam + ', right-click resets)' },
                h('span.fine-lbl', null, ax.label, h('em.seam-tag', null, ax.seam)),
                inp,
                valEl));
        }
    }

    function syncFromPreset() {
        const p = deps.preset();
        renderPresets();
        renderWorlds();
        renderExclusions();
        syncPadsFromKnobs();
        syncFadersFromKnobs();

        for (const b of document.querySelectorAll('#vocal-mode button')) {
            b.classList.toggle('on', b.dataset.v === p.vocalMode);
        }
        const vs = $('#vocalise-style');
        if (vs) {
            vs.value = p.vocaliseStyle || 'auto';
            vs.disabled = p.vocalMode === 'instrumental';
        }
        const bpmOn = $('#bpm-on'), bpmLo = $('#bpm-lo'), bpmHi = $('#bpm-hi');
        bpmOn.checked = !!p.bpm;
        bpmLo.disabled = !p.bpm;
        bpmHi.disabled = !p.bpm;
        if (p.bpm) { bpmLo.value = String(p.bpm[0]); bpmHi.value = String(p.bpm[1]); }
        $('#cot-mode').value = p.cot || 'full';

        $('#nl-prompt').value = p.promptText || '';
        for (const b of document.querySelectorAll('#nl-mode button')) {
            b.classList.toggle('on', b.dataset.m === (p.promptMode || 'blend'));
        }
    }

    function bind() {
        padTone = createXYPad($('#pad-tone'), {
            north: 'FULL BAND',
            south: 'SPARSE',
            west: 'WARM',
            east: 'CRISP',
            accent: '#e6a23c',
            accentRgb: '230, 162, 60',
            onChange: (x, y) => {
                applyKnobPatch({
                    timbre: normToAxis(x, ranges.timbre),
                    texture: normToAxis(x, ranges.texture) * 0.7,
                    density: normToAxis(y, ranges.density),
                    arrangement: normToAxis(y, ranges.arrangement) * 0.7,
                });
            },
            onCommit: () => deps.onPresetMutated(),
        });

        padMotion = createXYPad($('#pad-motion'), {
            north: 'GROOVE',
            south: 'DRIFT',
            west: 'ACOUSTIC',
            east: 'SYNTH',
            accent: '#4fd1a5',
            accentRgb: '79, 209, 165',
            onChange: (x, y) => {
                applyKnobPatch({
                    electronic: normToAxis(x, ranges.electronic),
                    groove: normToAxis(y, ranges.groove),
                    percussion: normToAxis(y, ranges.percussion) * 0.6,
                });
            },
            onCommit: () => deps.onPresetMutated(),
        });

        // Studio macro faders
        const bindFader = (sel, resetVal, onVal) => {
            const el = $(sel);
            if (!el) return;
            el.addEventListener('input', () => onVal(parseFloat(el.value)));
            el.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                el.value = String(resetVal);
                onVal(resetVal);
            });
        };
        const rVal = ranges.valence || { min: -1.5, max: 1 };
        const fVal = $('#fader-valence');
        if (fVal) { fVal.min = String(rVal.min); fVal.max = String(rVal.max); }
        bindFader('#fader-valence', 0, (v) => applyKnobPatch({ valence: v }));

        bindFader('#fader-space', 0, (v) => {
            deps.preset().space = v;
            syncFadersFromKnobs();
            deps.onPresetMutated();
        });

        const rEn = ranges.energy || { min: -2, max: 1 };
        const fEn = $('#fader-energy');
        if (fEn) { fEn.min = String(rEn.min); fEn.max = String(rEn.max); }
        bindFader('#fader-energy', 0, (v) => applyKnobPatch({ energy: v }));

        $('#btn-pads-reset').addEventListener('click', () => {
            deps.preset().space = 0;
            applyKnobPatch(Object.assign({}, DEFAULT_KNOBS));
            syncPadsFromKnobs();
            deps.onPresetMutated();
        });

        $('#btn-fine-toggle').addEventListener('click', () => {
            const box = $('#fine-axes-box');
            box.hidden = !box.hidden;
            $('#btn-fine-toggle').classList.toggle('on', !box.hidden);
        });

        buildFineAxes();

        // Voice-as-Instrument & Tempo
        const vs = clear($('#vocalise-style'));
        for (const name of VOCALISE_STYLES) {
            vs.appendChild(h('option', { value: name }, name === 'auto' ? 'auto palette' : name));
        }
        vs.addEventListener('change', () => { deps.preset().vocaliseStyle = vs.value; deps.onPresetMutated(); });
        for (const b of document.querySelectorAll('#vocal-mode button')) {
            b.addEventListener('click', () => {
                deps.preset().vocalMode = b.dataset.v;
                syncFromPreset();
                deps.onPresetMutated();
            });
        }

        const updateBpm = () => {
            const on = $('#bpm-on').checked;
            $('#bpm-lo').disabled = !on;
            $('#bpm-hi').disabled = !on;
            const a = Math.max(50, Math.min(200, +$('#bpm-lo').value || 84));
            const b = Math.max(50, Math.min(200, +$('#bpm-hi').value || 118));
            deps.preset().bpm = on ? [Math.min(a, b), Math.max(a, b)] : null;
            deps.onPresetMutated();
        };
        for (const id of ['#bpm-on', '#bpm-lo', '#bpm-hi']) $(id).addEventListener('change', updateBpm);
        $('#cot-mode').addEventListener('change', (e) => { deps.preset().cot = e.target.value; deps.onPresetMutated(); });

        // World B Blend controls
        $('#world-b-select').addEventListener('change', (e) => {
            deps.preset().worldB = e.target.value;
            renderWorlds();
            deps.onPresetMutated();
        });
        $('#world-blend').addEventListener('input', (e) => {
            const pct = parseInt(e.target.value, 10) || 35;
            deps.preset().blend = pct / 100;
            $('#world-blend-val').textContent = (100 - pct) + '% A · ' + pct + '% B';
            deps.onPresetMutated(true);
        });

        // Natural language drawer
        $('#btn-nl-toggle').addEventListener('click', () => {
            const box = $('#nl-drawer');
            box.hidden = !box.hidden;
            $('#btn-nl-toggle').classList.toggle('on', !box.hidden);
        });
        $('#nl-prompt').addEventListener('input', (e) => {
            deps.preset().promptText = e.target.value;
            deps.onPresetMutated(true);
        });
        for (const b of document.querySelectorAll('#nl-mode button')) {
            b.addEventListener('click', () => {
                deps.preset().promptMode = b.dataset.m;
                syncFromPreset();
                deps.onPresetMutated();
            });
        }

        // Presets
        $('#preset-select').addEventListener('change', (e) => deps.onSelectPreset(e.target.value));
        $('#btn-preset-save').addEventListener('click', () => {
            const box = $('#preset-save-row');
            box.hidden = !box.hidden;
            if (!box.hidden) $('#preset-save-name').focus();
        });
        $('#btn-preset-confirm').addEventListener('click', () => {
            const inp = $('#preset-save-name');
            const name = (inp.value || '').trim() || (deps.preset().name + ' Mix');
            const cur = deps.preset();
            cur.name = name;
            const saved = deps.presets.saveCustom(cur);
            inp.value = '';
            $('#preset-save-row').hidden = true;
            deps.onSelectPreset(saved.id);
            deps.status.ok('Saved mix "' + saved.name + '"');
        });
        $('#btn-preset-delete').addEventListener('click', () => {
            const cur = deps.preset();
            if (cur.builtin) return;
            deps.presets.deleteCustom(cur.id);
            deps.onSelectPreset(deps.presets.activeId());
            deps.status.ok('Deleted custom mix');
        });

        $('#btn-retune-now').addEventListener('click', () => deps.onRetuneNow());

        syncFromPreset();
    }

    return {
        bind,
        syncFromPreset,
        redrawPads() {
            if (padTone) padTone.redraw();
            if (padMotion) padMotion.redraw();
        },
    };
}
