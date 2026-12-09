// Tab 2: Starship Power & Thermal Budget — SMT Config Validator, Live Feasible Domain Brackets,
// Invalid LLM Draft Presets, SMT Repair, solveWithProver Optimization, and Grammar Readout.

import { h, clear } from '/lib/kit/index.js';
import { drawStarshipTelemetry } from './proof_map.js';

export const STARSHIP_FIELDS = [
    { name: 'reactor', min: 40, max: 120, unit: 'MW' },
    { name: 'shields', min: 0,  max: 80,  unit: 'MW' },
    { name: 'weapons', min: 0,  max: 80,  unit: 'MW' },
    { name: 'engines', min: 0,  max: 80,  unit: 'MW' },
    { name: 'coolant', min: 0,  max: 80,  unit: 'kJ' },
];

export const STARSHIP_CONSTRAINTS = [
    'shields + weapons + engines <= reactor',
    'coolant * 2 >= weapons + engines',
    'shields >= 15',
    'engines >= 10',
    'coolant <= reactor',
];

export const INVALID_DRAFTS = [
    {
        id: 'overloaded',
        name: 'Overloaded Weapons Grid',
        desc: 'Power draw 110 > 80 MW; shields 10 < 15.',
        config: { reactor: 80, shields: 10, weapons: 62, engines: 38, coolant: 22 },
    },
    {
        id: 'thermal',
        name: 'Thermal Meltdown Draft',
        desc: 'Thermal load 82 > 2×coolant (24 kJ).',
        config: { reactor: 110, shields: 25, weapons: 48, engines: 34, coolant: 12 },
    },
    {
        id: 'shield_drop',
        name: 'Unshielded Burn Draft',
        desc: 'Shields 4 < 15 MW; engines 6 < 10 MW.',
        config: { reactor: 70, shields: 4, weapons: 58, engines: 6, coolant: 40 },
    },
];

export function createValidatorTab(els, onStatus) {
    const fieldSpec = {};
    const proverFields = {};
    for (const f of STARSHIP_FIELDS) {
        fieldSpec[f.name] = { min: f.min, max: f.max };
        proverFields[f.name] = [f.min, f.max];
    }

    const validator = bro.lm.createVerifiedValidator({
        fields: fieldSpec,
        constraints: STARSHIP_CONSTRAINTS,
    });
    const schemaGrammar = validator.grammar();

    const state = {
        config: { reactor: 96, shields: 28, weapons: 36, engines: 24, coolant: 36 },
        lastValidation: null,
        lastRepair: null,
        lastProver: null,
        repairDeltas: [],
        domains: {},
        selectedField: 'shields',
    };

    const sliderRefs = {};

    function computeFieldFaults(cfg) {
        const faults = {};
        const powerOver = cfg.shields + cfg.weapons + cfg.engines > cfg.reactor;
        const thermalOver = cfg.weapons + cfg.engines > cfg.coolant * 2;
        if (powerOver) {
            faults.reactor = `FAULT: draw ${cfg.shields + cfg.weapons + cfg.engines} > ${cfg.reactor}`;
        }
        if (cfg.shields < 15) faults.shields = 'FAULT: shields < 15';
        else if (powerOver) faults.shields = 'FAULT: exceeds reactor budget';
        if (thermalOver) faults.weapons = `FAULT: thermal ${cfg.weapons + cfg.engines} > ${cfg.coolant * 2}`;
        else if (powerOver) faults.weapons = 'FAULT: exceeds reactor budget';
        if (cfg.engines < 10) faults.engines = 'FAULT: engines < 10';
        else if (thermalOver || powerOver) faults.engines = 'FAULT: budget / thermal';
        if (thermalOver) faults.coolant = `FAULT: 2×coolant (${cfg.coolant * 2}) < ${cfg.weapons + cfg.engines}`;
        else if (cfg.coolant > cfg.reactor) faults.coolant = 'FAULT: coolant > reactor';
        return faults;
    }

    function computeDeltas(before, after) {
        const out = [];
        for (const f of STARSHIP_FIELDS) {
            const b = before[f.name], a = after[f.name];
            if (b !== a) out.push({ field: f.name, before: b, after: a, diff: a - b });
        }
        return out;
    }

    function buildSliders() {
        clear(els.slidersContainer);
        for (const f of STARSHIP_FIELDS) {
            const valEl = h('span.domain-slider-val', null, String(state.config[f.name]));
            const rangeEl = h('span.domain-slider-range', null, 'feasible: —');
            const input = h('input', {
                type: 'range',
                id: 'val-slider-' + f.name,
                min: String(f.min),
                max: String(f.max),
                step: '1',
                value: String(state.config[f.name]),
            });
            const bracket = h('div.feasible-bracket');
            const marker = h('div.feasible-marker');
            const track = h('div.feasible-track', null, bracket, marker);

            input.addEventListener('input', () => {
                state.config[f.name] = parseInt(input.value, 10) || 0;
                state.selectedField = f.name;
                state.repairDeltas = [];
                refresh('manual');
            });

            const row = h('div.domain-slider', null,
                h('div.domain-slider-head', null,
                    h('span.domain-slider-name', null, `${f.name} (${f.unit})`),
                    rangeEl,
                    valEl
                ),
                input,
                track
            );
            els.slidersContainer.appendChild(row);
            sliderRefs[f.name] = { row, input, valEl, rangeEl, bracket, marker, spec: f };
        }
    }

    function buildDraftPresets() {
        clear(els.draftPresets);
        for (const preset of INVALID_DRAFTS) {
            const btn = h('button.challenge-card', { id: 'draft-' + preset.id },
                h('div.challenge-card-top', null,
                    h('span.challenge-card-title', null, preset.name),
                    h('span.challenge-card-tag', null, 'invalid draft')
                ),
                h('span.challenge-card-expr', null, preset.desc)
            );
            btn.addEventListener('click', () => injectDraft(preset.id));
            els.draftPresets.appendChild(btn);
        }
    }

    function computeDomains() {
        const out = {};
        for (const f of STARSHIP_FIELDS) {
            const partial = {};
            for (const other of STARSHIP_FIELDS) {
                if (other.name !== f.name) partial[other.name] = state.config[other.name];
            }
            out[f.name] = validator.validDomainForField(partial, f.name, { maxSamples: 8 });
        }
        state.domains = out;
        return out;
    }

    function renderSliders() {
        const faults = computeFieldFaults(state.config);
        for (const f of STARSHIP_FIELDS) {
            const ref = sliderRefs[f.name];
            const val = state.config[f.name];
            const dom = state.domains[f.name];
            const faultMsg = faults[f.name];
            const rawSpan = f.max - f.min;
            const span = rawSpan > 0 ? rawSpan : 1;

            ref.input.value = String(val);
            ref.valEl.textContent = String(val);

            const pct = Math.max(0.5, Math.min(99.5, ((val - f.min) / span) * 100));
            ref.marker.style.left = pct.toFixed(2) + '%';

            if (dom && dom.feasible && dom.min !== null && dom.max !== null) {
                const loPct = Math.max(0, Math.min(100, ((dom.min - f.min) / span) * 100));
                const hiPct = Math.max(loPct, Math.min(100, ((dom.max - f.min) / span) * 100));
                const wPct = Math.min(100, Math.max(1.5, hiPct - loPct));
                const safeLo = Math.max(0, Math.min(loPct, 100 - wPct));
                ref.bracket.style.display = 'block';
                ref.bracket.style.left = safeLo.toFixed(2) + '%';
                ref.bracket.style.width = wPct.toFixed(2) + '%';
                const inRange = val >= dom.min && val <= dom.max;
                ref.rangeEl.textContent = inRange
                    ? `SMT feasible: [${dom.min} .. ${dom.max}]`
                    : `${faultMsg || 'OUT OF RANGE'} · valid [${dom.min}..${dom.max}]`;
                ref.rangeEl.classList.toggle('infeasible', !inRange);
                ref.marker.classList.toggle('bad', !inRange);
                ref.row.classList.toggle('fault', !inRange);
            } else {
                ref.bracket.style.display = 'none';
                ref.rangeEl.textContent = faultMsg || 'FAULT: sibling conflict (click SMT Repair)';
                ref.rangeEl.classList.add('infeasible');
                ref.marker.classList.add('bad');
                ref.row.classList.add('fault');
            }
        }
    }

    function renderInvariants(validation) {
        clear(els.invariantsList);
        const violated = new Set(validation.violations || []);
        for (const c of STARSHIP_CONSTRAINTS) {
            const bad = violated.has(c);
            els.invariantsList.appendChild(
                h('div.inv-row' + (bad ? '.fail' : '.ok'), null,
                    h('b', null, bad ? '✗' : '✓'),
                    h('span', null, c)
                )
            );
        }
    }

    function renderCandidateAndRepair(validation) {
        els.jsonView.textContent = JSON.stringify(state.config, null, 2);

        clear(els.violationBadges);
        if (validation.valid) {
            els.violationBadges.appendChild(h('span.k-badge.ok', null, 'ALL 5 INVARIANTS SATISFIED'));
        } else {
            for (const v of validation.violations) {
                els.violationBadges.appendChild(h('span.k-badge.err', null, 'VIOLATION: ' + v));
            }
        }

        if (els.repairDeltas) {
            clear(els.repairDeltas);
            if (state.repairDeltas.length > 0) {
                els.repairDeltas.hidden = false;
                for (const d of state.repairDeltas) {
                    const sign = d.diff > 0 ? `+${d.diff}` : `${d.diff}`;
                    const label = `${d.field} ${d.before}→${d.after} (${sign})`;
                    els.repairDeltas.appendChild(
                        h('span.delta-pill' + (d.diff < 0 ? '.neg' : ''), null, label)
                    );
                }
            } else {
                els.repairDeltas.hidden = true;
            }
        }

        if (state.lastProver) {
            const p = state.lastProver;
            els.repairSummary.textContent =
                `solveWithProver maximized output=${p.objectiveValue} MW in ${p.iterations} rounds ` +
                `(${p.smtQueries} SMT queries) • cert ${p.certificateHash.slice(0, 16)}…`;
            els.repairSummary.className = 'k-note ok';
        } else if (state.lastRepair) {
            const r = state.lastRepair;
            els.repairSummary.textContent = r.valid
                ? `SMT Repair succeeded (smtSolved=${r.smtSolved}, iterations=${r.iterations})`
                : `SMT Repair UNSAT: ${(r.violations || []).join(', ')}`;
            els.repairSummary.className = 'k-note ' + (r.valid ? 'ok' : 'warn');
        } else {
            els.repairSummary.textContent = 'Drag sliders or inject an invalid LLM draft, then run SMT Repair.';
            els.repairSummary.className = 'k-note';
        }
    }

    function renderGrammarReadout() {
        const field = state.selectedField || 'shields';
        const partial = {};
        for (const f of STARSHIP_FIELDS) {
            if (f.name !== field) partial[f.name] = state.config[f.name];
        }
        const dom = state.domains[field];
        const fg = validator.fieldGrammar(partial, field);
        const curJson = JSON.stringify(state.config);
        const userPrefix = (els.grammarPrefix && els.grammarPrefix.value) || '{"reactor":96,';

        const probes = [
            {
                label: `schema.canAccept(currentJSON)`,
                code: curJson.slice(0, 44) + (curJson.length > 44 ? '…' : ''),
                ok: schemaGrammar.canAccept(curJson),
            },
            {
                label: `schema.canAccept(prefix)`,
                code: userPrefix,
                ok: schemaGrammar.canAccept(userPrefix),
            },
            {
                label: `schema.canAccept('{"reactor":"bad"}')`,
                code: '{"reactor":"bad"}',
                ok: schemaGrammar.canAccept('{"reactor":"bad"}'),
            },
        ];

        if (dom && dom.feasible && dom.sample !== null) {
            const goodToken = String(dom.sample);
            const badToken = String(Math.max(0, (dom.max || 0) + 17));
            probes.push({
                label: `fieldGrammar('${field}').canAccept('${goodToken}')`,
                code: `${field} = ${goodToken} (inside [${dom.min}..${dom.max}])`,
                ok: fg.canAccept(goodToken),
            });
            probes.push({
                label: `fieldGrammar('${field}').canAccept('${badToken}')`,
                code: `${field} = ${badToken} (outside feasible range)`,
                ok: fg.canAccept(badToken),
            });
        }

        clear(els.grammarProbes);
        for (const p of probes) {
            els.grammarProbes.appendChild(
                h('div.probe-row', null,
                    h('code', { title: p.label }, `${p.label}`),
                    h('span.k-badge' + (p.ok ? '.ok' : '.err'), null, p.ok ? 'ACCEPT' : 'MASKED')
                )
            );
        }
    }

    function refresh(reason) {
        const validation = validator.validate(state.config);
        state.lastValidation = validation;
        computeDomains();
        renderSliders();
        renderInvariants(validation);
        renderCandidateAndRepair(validation);
        renderGrammarReadout();
        drawStarshipTelemetry(els.starshipCanvas, state.config, validation.valid, state.repairDeltas);
        if (onStatus && reason) {
            if (validation.valid) onStatus('ok', 'Starship config valid (all 5 SMT invariants satisfied)');
            else onStatus('warn', `${validation.violations.length} invariant violation(s) detected`);
        }
    }

    function injectDraft(presetId) {
        const preset = INVALID_DRAFTS.find((d) => d.id === presetId) || INVALID_DRAFTS[0];
        state.config = Object.assign({}, preset.config);
        state.lastRepair = null;
        state.lastProver = null;
        state.repairDeltas = [];
        refresh('draft');
        return state.lastValidation;
    }

    function repairNow() {
        const before = Object.assign({}, state.config);
        const res = validator.repair(state.config);
        state.lastRepair = res;
        state.lastProver = null;
        if (res.valid && res.repaired) {
            state.config = Object.assign({}, res.repaired);
            state.repairDeltas = computeDeltas(before, state.config);
        } else {
            state.repairDeltas = [];
        }
        refresh('repair');
        return res;
    }

    function optimizeWithProver() {
        const before = Object.assign({}, state.config);
        const res = bro.lm.solveWithProver({
            fields: proverFields,
            constraints: STARSHIP_CONSTRAINTS,
            maximize: 'shields + weapons + engines',
            candidate: Object.assign({}, state.config),
        });
        state.lastProver = res;
        state.lastRepair = null;
        if (res.solved && res.solution) {
            state.config = Object.assign({}, res.solution);
            state.repairDeltas = computeDeltas(before, state.config);
        } else {
            state.repairDeltas = [];
        }
        refresh('prover');
        return res;
    }

    function generateFresh() {
        const before = Object.assign({}, state.config);
        const res = validator.generateValid();
        state.lastRepair = res;
        state.lastProver = null;
        if (res.valid && res.value) {
            state.config = Object.assign({}, res.value);
            state.repairDeltas = computeDeltas(before, state.config);
        } else {
            state.repairDeltas = [];
        }
        refresh('generate');
        return res;
    }

    buildSliders();
    buildDraftPresets();
    els.btnRepair.addEventListener('click', repairNow);
    els.btnOptimize.addEventListener('click', optimizeWithProver);
    els.btnGenerate.addEventListener('click', generateFresh);
    if (els.grammarPrefix) {
        els.grammarPrefix.addEventListener('input', renderGrammarReadout);
    }

    refresh();

    return {
        state,
        validator,
        refresh,
        injectDraft,
        repairNow,
        optimizeWithProver,
        generateFresh,
    };
}
