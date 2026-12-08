// Left-rail Station & Vibe Controls:
//   - Station selector (curated built-ins + user-saved custom stations)
//   - Free-text vibe prompt
//   - Tri-state tag chips: click = Include, second click / right-click = Exclude, third = off
//   - Vocal Texture (Instrumental / Mix / Wordless) + Wordless Palette
//   - Live Sound Knobs (Energy live in ~1s; others with 1-click Retune Now)
//   - Transparent Session Taste readout with Reset

import { $, h, clear } from "/lib/kit/dom.js";
import { bindControl } from "/lib/kit/params.js";
import { VOCAB } from "./stations.js";
import { VOCALISE_STYLES } from "./vocalise.js";

const KNOB_META = [
    { key: 'energy',      label: 'energy',         live: true,  hint: 'Live (~1 s): louder, brighter latent offset' },
    { key: 'density',     label: 'sparse ↔ full',  live: false, hint: 'Full band (+) vs sparse (−)' },
    { key: 'timbre',      label: 'warm ↔ bright',  live: false, hint: 'Bright, crisp (+) vs warm, mellow (−)' },
    { key: 'arrangement', label: 'arrangement',    live: false, hint: 'Semantic arrangement energy' },
    { key: 'texture',     label: 'texture',        live: false, hint: 'NAR layer 21 texture steer' },
    { key: 'percussion',  label: 'percussion',     live: false, hint: 'NAR layer 9 onset / drum punch' },
];

export function knobRanges() {
    const r = (typeof bro !== 'undefined' && bro.music && bro.music.knobRanges) || null;
    if (r && Object.keys(r).length) return r;
    return {
        energy: { min: -2, max: 1 }, density: { min: -1.5, max: 1 }, timbre: { min: -1.5, max: 1 },
        arrangement: { min: -2, max: 1 }, texture: { min: -2, max: 2 }, percussion: { min: -6, max: 6 },
    };
}

export function buildVibeControls(deps) {
    const sliders = {}, vals = {};
    const chipGroups = {};

    function renderStations() {
        const host = clear($('#station-list'));
        const activeId = deps.station().id;
        for (const s of deps.stations.all()) {
            const btn = h('button.station-pill' + (s.id === activeId ? '.active' : ''), {
                title: (s.mode === 'endless' ? 'Endless Flow · ' : 'Song Radio · ') + (s.vibePrompt || s.name),
                onclick: () => deps.onSelectStation(s.id),
            },
                h('span.station-name', null, s.name),
                h('span.station-mode', null, s.mode === 'endless' ? 'flow' : 'songs'));
            host.appendChild(btn);
        }
        const delBtn = $('#btn-station-delete');
        if (delBtn) delBtn.hidden = !!deps.station().builtin;
    }

    function buildTriChips(hostSel, list, incKey, excKey, allowExclude) {
        const host = clear($(hostSel));
        const chips = [];
        for (const tag of list) {
            const chip = h('span.k-chip.tri-chip', {
                title: allowExclude ? 'Click: include · Right-click (or cycle): exclude' : 'Click to toggle "' + tag + '"',
                onclick: () => {
                    const st = deps.station();
                    const inc = st[incKey], exc = excKey ? st[excKey] : null;
                    const inInc = inc.indexOf(tag), inExc = exc ? exc.indexOf(tag) : -1;
                    if (inInc >= 0) {
                        inc.splice(inInc, 1);
                        if (allowExclude && exc) exc.push(tag);
                    } else if (inExc >= 0) {
                        exc.splice(inExc, 1);
                    } else {
                        inc.push(tag);
                    }
                    syncChips();
                    deps.onStationMutated();
                },
                oncontextmenu: (e) => {
                    if (!allowExclude || !excKey) return;
                    e.preventDefault();
                    const st = deps.station();
                    const inc = st[incKey], exc = st[excKey];
                    const inInc = inc.indexOf(tag);
                    if (inInc >= 0) inc.splice(inInc, 1);
                    const inExc = exc.indexOf(tag);
                    if (inExc >= 0) exc.splice(inExc, 1); else exc.push(tag);
                    syncChips();
                    deps.onStationMutated();
                },
            }, tag);
            chip.dataset.tag = tag;
            chips.push(chip);
            host.appendChild(chip);
        }
        chipGroups[incKey] = { chips, incKey, excKey };
    }

    function syncChips() {
        const st = deps.station();
        for (const g of Object.values(chipGroups)) {
            const inc = new Set(st[g.incKey] || []);
            const exc = new Set(g.excKey ? (st[g.excKey] || []) : []);
            for (const c of g.chips) {
                const t = c.dataset.tag;
                c.classList.toggle('on', inc.has(t));
                c.classList.toggle('exc', exc.has(t));
            }
        }
    }

    function buildKnobs() {
        const host = clear($('#sound-knobs'));
        const ranges = knobRanges();
        for (const m of KNOB_META) {
            const r = ranges[m.key];
            if (!r) continue;
            const inp = h('input#knob-' + m.key, {
                type: 'range', min: r.min, max: r.max, step: m.key === 'percussion' ? 0.1 : 0.05, value: 0,
            });
            const v = h('span.k-val', null, '0.00');
            const lbl = h('span.knob-lbl', null, m.label, m.live ? h('em.live-dot', { title: 'Applies live (~1s)' }, ' LIVE') : null);
            host.appendChild(h('label.k-field.knob-row', { title: m.hint + ' (right-click resets to 0)' }, lbl, inp, v));
            sliders[m.key] = inp;
            vals[m.key] = v;
            bindControl(inp, {
                reset: 0,
                onChange: (val) => {
                    v.textContent = Number(val).toFixed(2);
                    deps.onKnob(m.key, Number(val));
                },
            });
        }
    }

    function syncFromStation() {
        const st = deps.station();
        renderStations();
        $('#vibe-prompt').value = st.vibePrompt || '';
        syncChips();
        for (const b of document.querySelectorAll('#vocal-mode button')) {
            b.classList.toggle('on', b.dataset.v === st.vocalMode);
        }
        const vs = $('#vocalise-style');
        if (vs) {
            vs.value = st.vocaliseStyle || 'auto';
            vs.disabled = st.vocalMode === 'instrumental';
        }
        const bpmOn = $('#bpm-on'), bpmLo = $('#bpm-lo'), bpmHi = $('#bpm-hi');
        bpmOn.checked = !!st.bpm;
        if (st.bpm) { bpmLo.value = String(st.bpm[0]); bpmHi.value = String(st.bpm[1]); }
        $('#cot-mode').value = st.cot || 'full';
        for (const k in sliders) {
            const v = (st.knobs && st.knobs[k] != null) ? st.knobs[k] : 0;
            sliders[k].value = String(v);
            vals[k].textContent = Number(v).toFixed(2);
        }
    }

    function renderTaste() {
        const t = deps.director.tasteSummary();
        const host = clear($('#taste-summary'));
        const s = t.stats;
        if (!s.skips && !s.likes && !s.saves && !s.fulls) {
            host.appendChild(h('span.dim', null, 'Listening adapts as you skip, keep & save.'));
            return;
        }
        host.appendChild(h('div.dim.taste-counts', null,
            s.saves + ' saved · ' + s.fulls + ' full · ' + s.likes + ' liked · ' + s.skips + ' skipped'));
        if (t.liked.length) {
            host.appendChild(h('div.taste-row', null, h('span.k-cap', null, 'leaning'),
                ...t.liked.map((x) => h('span.mini-badge.ok', null, x.key))));
        }
        if (t.avoided.length) {
            host.appendChild(h('div.taste-row', null, h('span.k-cap', null, 'cooling'),
                ...t.avoided.map((x) => h('span.mini-badge.exc', null, x.key))));
        }
    }

    function bind() {
        buildTriChips('#chips-genres', VOCAB.genres, 'genres', 'excludeGenres', true);
        buildTriChips('#chips-moods', VOCAB.moods, 'moods', 'excludeMoods', true);
        buildTriChips('#chips-instruments', VOCAB.instruments, 'instruments', 'excludeInstruments', true);
        buildTriChips('#chips-spaces', VOCAB.spaces, 'spaces', null, false);
        buildKnobs();

        const vs = clear($('#vocalise-style'));
        for (const name of VOCALISE_STYLES) {
            vs.appendChild(h('option', { value: name }, name === 'auto' ? 'auto (genre-matched)' : name));
        }
        vs.addEventListener('change', () => { deps.station().vocaliseStyle = vs.value; deps.onStationMutated(); });

        for (const b of document.querySelectorAll('#vocal-mode button')) {
            b.addEventListener('click', () => {
                deps.station().vocalMode = b.dataset.v;
                syncFromStation();
                deps.onStationMutated();
            });
        }

        $('#vibe-prompt').addEventListener('input', (e) => {
            deps.station().vibePrompt = e.target.value;
            deps.onStationMutated(true);
        });

        const updateBpm = () => {
            const on = $('#bpm-on').checked;
            const a = Math.max(50, Math.min(200, +$('#bpm-lo').value || 85));
            const b = Math.max(50, Math.min(200, +$('#bpm-hi').value || 120));
            deps.station().bpm = on ? [Math.min(a, b), Math.max(a, b)] : null;
            deps.onStationMutated();
        };
        for (const id of ['#bpm-on', '#bpm-lo', '#bpm-hi']) $(id).addEventListener('change', updateBpm);
        $('#cot-mode').addEventListener('change', (e) => { deps.station().cot = e.target.value; deps.onStationMutated(); });

        $('#btn-station-save').addEventListener('click', () => {
            const nameInput = $('#station-save-name');
            const name = (nameInput.value || '').trim() || (deps.station().name + ' Copy');
            const cur = deps.station();
            cur.name = name;
            const saved = deps.stations.saveCustom(cur);
            nameInput.value = '';
            deps.onSelectStation(saved.id);
            deps.status.ok('Saved station "' + saved.name + '"');
        });
        $('#btn-station-delete').addEventListener('click', () => {
            const cur = deps.station();
            if (cur.builtin) return;
            deps.stations.deleteCustom(cur.id);
            deps.onSelectStation(deps.stations.activeId());
            deps.status.ok('Deleted custom station');
        });
        $('#btn-taste-reset').addEventListener('click', () => {
            deps.director.resetTaste();
            renderTaste();
            deps.status.ok('Session taste reset');
        });
        $('#btn-retune-now').addEventListener('click', () => deps.onRetuneNow());

        syncFromStation();
        renderTaste();
    }

    return { bind, syncFromStation, renderTaste };
}
