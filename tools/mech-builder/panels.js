// tools/mech-builder/panels.js — the piece catalog, the assembly tree, the
// mech's budgets (cost, power, leg torque, balance, speeds), the selected
// piece's inspector and the livery studio.

import { h, clear } from "/lib/kit/dom.js";
import { params as buildParamControls } from "/lib/kit/params.js";
import { CATEGORIES, PIECE_LIST, getPieceDef, sanitizeParams, buildPiece } from "/lib/mech/pieces.js";
import { MATERIAL_LIST, LIVERY_LIST, resolvePalette } from "/lib/mech/materials.js";
import { qFromEuler, COST_CLASSES } from "/lib/mech/compile.js";
import { CAPABILITY_DESCRIPTIONS } from "./controls.js";

const fmtCost = (c) => (c >= 1000 ? `${(c / 1000).toFixed(c >= 100000 ? 0 : 1)}k` : `${Math.round(c)}`) + ' cr';
const fmtMass = (kg) => (kg >= 1000 ? `${(kg / 1000).toFixed(1)} t` : `${Math.round(kg)} kg`);

// A piece's stats at its defaults, for the catalog cards.
const cardStats = new Map();
function defaultStats(type) {
    if (!cardStats.has(type)) cardStats.set(type, buildPiece(type, {}, { palette: resolvePalette({ preset: 'vanguard' }) }).stats);
    return cardStats.get(type);
}

function powerTag(s) {
    if (s.powerMW) return `+${s.powerMW} MW`;
    if (s.storeMJ) return `${s.storeMJ} MJ`;
    if (s.drawMW >= 0.05) return `−${s.drawMW.toFixed(1)} MW`;
    return '';
}

export function filterPieces(cat = 'all', query = '') {
    const q = query.trim().toLowerCase();
    return PIECE_LIST.filter((d) => (cat === 'all' || d.cat === cat)
        && (!q || d.label.toLowerCase().includes(q) || d.summary.toLowerCase().includes(q) || d.type.includes(q)));
}

/** Category pills, a search box and a card per piece. */
export function renderCatalog(el, state, handlers) {
    clear(el);
    const catRow = h('div', { class: 'mb-cats' });
    for (const c of CATEGORIES) {
        catRow.append(h('button', {
            class: 'small' + (state.cat === c.id ? ' active' : ''), 'data-cat': c.id,
            onclick: () => handlers.onCategory(c.id),
        }, c.label));
    }
    el.append(catRow);
    el.append(h('input', {
        type: 'text', class: 'mb-search', placeholder: `Filter ${PIECE_LIST.length} pieces...`,
        value: state.query || '', oninput: (e) => handlers.onSearch(e.target.value),
    }));
    const list = h('div', { class: 'mb-part-list' });
    const items = filterPieces(state.cat, state.query);
    for (const def of items) {
        const s = defaultStats(def.type);
        list.append(h('button', {
            class: 'mb-part-card' + (state.placeType === def.type ? ' active' : ''),
            'data-part-type': def.type,
            title: def.summary + ' (click, then click a surface to place it; double-click to mount it on the selected piece)',
            onclick: () => handlers.onPickCatalogPart(def.type),
            ondblclick: () => handlers.onQuickAttach(def.type),
        },
            h('div', { class: 'mb-part-top' },
                h('span', { class: 'mb-part-name' }, def.label),
                h('span', { class: 'mb-part-cat' }, def.cat),
            ),
            h('div', { class: 'mb-part-desc' }, def.summary),
            h('div', { class: 'mb-part-stats' },
                h('span', {}, fmtMass(s.massKg)), h('span', {}, fmtCost(s.cost)), h('span', { class: s.powerMW || s.storeMJ ? 'ok' : 'draw' }, powerTag(s)),
            ),
        ));
    }
    if (!items.length) list.append(h('div', { class: 'k-note' }, 'No matching pieces.'));
    el.append(list);
}

/** The blueprint's parts as a tree. */
export function renderTree(el, blueprint, selectedPartId, handlers) {
    clear(el);
    const byParent = new Map();
    for (const p of blueprint.parts || []) {
        const key = p.parentId || '__root__';
        if (!byParent.has(key)) byParent.set(key, []);
        byParent.get(key).push(p);
    }
    const walk = (parentId, depth) => {
        for (const p of byParent.get(parentId) || []) {
            let def;
            try { def = getPieceDef(p.type); } catch { continue; }
            const badges = [];
            if (p.mirror) badges.push(h('span', { class: 'mb-tag mir', title: 'Mirrored across X' }, 'MIR'));
            if (def.cat === 'weapon') badges.push(h('span', { class: 'mb-tag wpn' }, `G${p.weaponGroup ?? 1}`));
            if (def.cat === 'joint') badges.push(h('span', { class: 'mb-tag jnt' }, 'JNT'));
            el.append(h('button', {
                class: 'mb-tree-row' + (p.id === selectedPartId ? ' active' : ''),
                style: { paddingLeft: (8 + depth * 12) + 'px' }, 'data-part-id': p.id,
                onclick: () => handlers.onSelect(p.id),
            },
                h('span', { class: 'mb-tree-name' }, p.label || def.label),
                h('span', { class: 'mb-tree-tags' }, ...badges),
            ));
            walk(p.id, depth + 1);
        }
    };
    walk('__root__', 0);
}

function bar(label, value, max, text, cls = '') {
    const pct = Math.max(0, Math.min(100, (value / Math.max(1e-6, max)) * 100));
    return h('div', { class: 'mb-budget' },
        h('div', { class: 'mb-budget-top' }, h('span', {}, label), h('span', { class: `mb-budget-v ${cls}` }, text)),
        h('div', { class: 'mb-budget-track' }, h('div', { class: `mb-budget-fill ${cls}`, style: { width: `${pct.toFixed(1)}%` } })),
    );
}

function statTile(label, value, cls = '') {
    return h('div', { class: 'mb-stat' }, h('span', { class: 'mb-stat-k' }, label), h('span', { class: `mb-stat-v ${cls}` }, value));
}

/** The mech's budgets: cost class, power, legs, balance, speeds, and what it can do. */
/** `fireKeys`: the keys bound to fire groups 1-3, as the pilot sees them. */
export function renderTelemetry(el, compiled, fireKeys = ['LMB', 'Q', 'E']) {
    clear(el);
    const t = compiled.telemetry;
    el.append(h('div', { class: 'mb-tele-head' },
        h('span', { class: 'mb-arch' }, t.archetype),
        h('span', { class: 'k-badge' }, `${t.costClassLabel} · ${fmtCost(t.cost)}`),
    ));

    // Cost against its class's ceiling.
    const cls = COST_CLASSES.find((c) => c.id === t.costClass);
    const prevMax = COST_CLASSES[COST_CLASSES.indexOf(cls) - 1]?.max ?? 0;
    const ceiling = Number.isFinite(cls.max) ? cls.max : Math.max(t.cost, prevMax * 1.5);
    el.append(bar(`Cost (${cls.label} class)`, t.cost - prevMax, ceiling - prevMax, `${fmtCost(t.cost)} / ${Number.isFinite(cls.max) ? fmtCost(cls.max) : '∞'}`));

    // Power: what each mode draws against what the reactors make.
    const sup = Math.max(0.1, t.supplyMW);
    const cmp = (v) => (v <= t.supplyMW ? 'ok' : 'err');
    el.append(bar('Power: moving', t.moveMW, sup, `${t.moveMW.toFixed(1)} / ${t.supplyMW.toFixed(1)} MW`, cmp(t.moveMW)));
    el.append(bar('Power: moving + firing', t.combatMW, sup, `${t.combatMW.toFixed(1)} / ${t.supplyMW.toFixed(1)} MW`, cmp(t.combatMW)));
    if (t.thrustDrawMW > 0) el.append(bar('Power: full thrust', t.peakMW, sup, `${t.peakMW.toFixed(1)} MW · ${Math.max(0, t.storeMJ / Math.max(0.01, t.peakMW - t.supplyMW)).toFixed(0)} s on battery`, cmp(t.peakMW)));
    if (t.legCount) el.append(bar('Leg joint load (walking)', t.legLoad, 1, `${Math.round(t.legLoad * 100)}%`, t.legLoad <= 1 ? 'ok' : t.legLoad <= 2 ? 'warn' : 'err'));
    el.append(bar('Balance (righting / a shove)', t.rightingNm, t.tippingNm * 2, `${(t.rightingNm / 1000).toFixed(0)} / ${(t.tippingNm / 1000).toFixed(0)} kN·m`, t.rightingNm >= t.tippingNm ? 'ok' : 'warn'));

    el.append(h('div', { class: 'mb-tele-grid' },
        statTile('Mass', `${t.massTons.toFixed(1)} t`),
        statTile('Size', `${compiled.size[0].toFixed(1)}×${compiled.size[1].toFixed(1)}×${compiled.size[2].toFixed(1)} m`),
        statTile('Armor', `${Math.round(t.armorHp).toLocaleString()} HP`),
        statTile('Battery', `${Math.round(t.storeMJ)} MJ`),
        statTile('Top speed', t.topSpeedMs > 0.5 ? `${Math.round(t.topSpeedMs * 3.6)} km/h` : '—'),
        statTile('Lift / weight', t.liftN > 0 ? t.twr.toFixed(2) : '—', t.twr > 1.05 ? 'ok' : ''),
    ));

    const capRow = h('div', { class: 'mb-cap-chips' });
    for (const c of t.capabilities || []) {
        const info = CAPABILITY_DESCRIPTIONS[c];
        if (info) capRow.append(h('span', { class: 'mb-cap-chip', title: info.how }, info.name));
    }
    el.append(capRow);

    const groups = [1, 2, 3].map((g) => compiled.groups.weapons.filter((w) => (w.weaponGroup ?? 1) === g).length);
    el.append(h('div', { class: 'mb-wg-row' },
        ...[0, 1, 2].map((k) => h('span', { class: 'mb-wg' }, `G${k + 1} ${fireKeys[k]}: ${groups[k]}`)),
    ));
    for (const err of compiled.errors) el.append(h('div', { class: 'mb-diag err' }, `✗ ${err}`));
    for (const warn of compiled.warnings) el.append(h('div', { class: 'mb-diag warn' }, `! ${warn}`));
    if (compiled.readiness.ok && compiled.readiness.mobile && !compiled.warnings.length) {
        el.append(h('div', { class: 'mb-diag ok' }, `✓ Ready: ${t.instanceCount} pieces`));
    }
}

/** The selected piece: its numbers, material, paint, fire group, offset and parameters. */
export function renderInspector(el, blueprint, compiled, selectedPartId, handlers) {
    clear(el);
    const part = (blueprint.parts || []).find((p) => p.id === selectedPartId);
    if (!part) {
        el.append(h('div', { class: 'k-note' }, 'Click a piece in the hangar or the tree to shape it, change its material, paint or fire group, or move it.'));
        return;
    }
    const def = getPieceDef(part.type);
    const pState = sanitizeParams(part.type, part.params);
    const inst = compiled && compiled.instById.get(part.id);
    el.append(h('div', { class: 'mb-insp-head' }, h('strong', {}, part.label || def.label), h('span', { class: 'k-badge' }, def.cat)));
    if (inst) {
        const s = inst.piece.stats;
        const bits = [fmtMass(s.massKg), fmtCost(s.cost), `${Math.round(s.armor)} HP`];
        if (s.powerMW) bits.push(`+${s.powerMW} MW`);
        if (s.drawMW >= 0.01) bits.push(`draws ${s.drawMW.toFixed(2)} MW`);
        if (s.storeMJ) bits.push(`${s.storeMJ} MJ`);
        if (s.torqueKNm) bits.push(`${Math.round(s.torqueKNm)} kN·m`);
        if (s.thrustKN) bits.push(`${Math.round(s.thrustKN)} kN`);
        if (inst.loadRatio) bits.push(`load ${Math.round(inst.loadRatio * 100)}%`);
        if (inst.role && inst.role !== 'idle') bits.push(`drives: ${inst.role}`);
        el.append(h('div', { class: 'mb-insp-stats' }, bits.join(' · ')));
    }
    el.append(h('div', { class: 'k-row mb-insp-acts' },
        h('label', { class: 'k-field mb-mir-chk' },
            h('input', { type: 'checkbox', checked: !!part.mirror, onchange: (e) => handlers.onUpdatePart(part.id, { mirror: e.target.checked }) }),
            'Mirror X'),
        h('button', { class: 'small', title: 'Duplicate it and what is mounted on it (Ctrl+D)', onclick: () => handlers.onDuplicate(part.id) }, 'Duplicate'),
        h('button', { class: 'small danger', disabled: blueprint.parts.length <= 1, title: 'Delete it and what is mounted on it (Del)', onclick: () => handlers.onDelete(part.id) }, 'Delete'),
    ));

    const matSel = h('select', { onchange: (e) => handlers.onUpdatePart(part.id, { matGrade: e.target.value }) },
        ...MATERIAL_LIST.map((m) => h('option', { value: m.id, selected: (part.matGrade || 'rha_steel') === m.id }, `${m.label} (${m.short}) · ${m.costPerKg} cr/kg`)));
    el.append(h('label', { class: 'k-field mb-row-field' }, h('span', {}, 'Material'), matSel));

    const curSlot = part.paintSlot || 'primary';
    el.append(h('div', { class: 'mb-subcap' }, 'Paint'), h('div', { class: 'k-row mb-paint-row' },
        ...[['primary', 'Primary'], ['secondary', 'Secondary'], ['frame', 'Frame'], ['accent', 'Accent']].map(([id, lbl]) => h('button', {
            class: 'small' + (curSlot === id ? ' active' : ''), onclick: () => handlers.onUpdatePart(part.id, { paintSlot: id }),
        }, lbl))));

    if (def.cat === 'weapon') {
        el.append(h('div', { class: 'mb-subcap' }, 'Fire group'), h('div', { class: 'k-row mb-paint-row' },
            ...[1, 2, 3].map((g) => h('button', {
                class: 'small' + ((part.weaponGroup ?? 1) === g ? ' active' : ''), onclick: () => handlers.onUpdatePart(part.id, { weaponGroup: g }),
            }, `G${g} (${(handlers.fireKeys ?? ['LMB', 'Q', 'E'])[g - 1]})`))));
    }

    const pos = part.pos || [0, 0, 0];
    const nudge = (axis, delta) => {
        const np = pos.slice();
        np[axis] = Math.round((np[axis] + delta) * 100) / 100;
        handlers.onUpdatePart(part.id, { pos: np });
    };
    el.append(h('div', { class: 'mb-subcap' }, 'Offset (0.05 m, in what it is mounted on)'), h('div', { class: 'mb-nudge-row' },
        h('span', { class: 'mb-nudge-lbl' }, pos.map((v) => v.toFixed(2)).join(', ')),
        ...[[0, -1, '-X'], [0, 1, '+X'], [1, -1, '-Y'], [1, 1, '+Y'], [2, -1, '-Z'], [2, 1, '+Z']].map(([a, s, l]) => h('button', { class: 'small', onclick: () => nudge(a, s * 0.05) }, l)),
        h('button', { class: 'small', title: 'Stand it straight on its mount', onclick: () => handlers.onUpdatePart(part.id, { rot: qFromEuler(0, 0, 0) }) }, '0°'),
    ));

    const paramBox = h('div', { class: 'mb-params' });
    const spec = {};
    for (const [k, s] of Object.entries(def.schema || {})) {
        if (typeof pState[k] === 'boolean') spec[k] = { label: s.label };
        else if (s.options) spec[k] = { label: s.label, options: s.options };
        else spec[k] = { label: s.label, min: s.min, max: s.max, step: s.step, fmt: (v) => (s.step >= 1 ? Math.round(v) : Number(v).toFixed(2)) };
    }
    buildParamControls(paramBox, pState, spec, { onChange: (key, val) => handlers.onUpdatePartParams(part.id, { [key]: val }) });
    el.append(h('div', { class: 'mb-subcap' }, 'Shape & specs'), paramBox);
}

/** The livery presets. */
export function renderLivery(el, blueprint, handlers) {
    clear(el);
    const cur = (blueprint.livery && blueprint.livery.preset) || 'vanguard';
    const grid = h('div', { class: 'mb-livery-grid' });
    for (const lv of LIVERY_LIST) {
        grid.append(h('button', {
            class: 'mb-livery-btn' + (cur === lv.id ? ' active' : ''), title: lv.name,
            onclick: () => handlers.onLivery({ preset: lv.id }),
        },
            h('span', { class: 'mb-sw', style: { background: lv.primary } }),
            h('span', { class: 'mb-sw', style: { background: lv.secondary } }),
            h('span', { class: 'mb-sw', style: { background: lv.accent } }),
            h('span', { class: 'mb-livery-name' }, lv.name.split(' ')[0]),
        ));
    }
    el.append(grid);
}
