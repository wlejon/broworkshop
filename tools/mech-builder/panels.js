// tools/mech-builder/panels.js — the shelf of pieces, the mech's parts as a
// tree, how the mech does (cost, power, legs, balance), its colours, and the
// chosen part's settings.

import { h, clear } from "/lib/kit/dom.js";
import { params as buildParamControls } from "/lib/kit/params.js";
import { CATEGORIES, PIECE_LIST, getPieceDef, sanitizeParams, buildPiece } from "/lib/mech/pieces.js";
import { MATERIAL_LIST, LIVERY_LIST, resolvePalette } from "/lib/mech/materials.js";
import { qFromEuler, COST_CLASSES } from "/lib/mech/compile.js";
import { CAPABILITY_DESCRIPTIONS } from "./controls.js";
import { pictureOf } from "./pictures.js";

const fmtCost = (c) => (c >= 1000 ? `${(c / 1000).toFixed(c >= 100000 ? 0 : 1)}k` : `${Math.round(c)}`);
const fmtMass = (kg) => (kg >= 1000 ? `${(kg / 1000).toFixed(1)} t` : `${Math.round(kg)} kg`);

const SHELF = { structure: 'Frame', joint: 'Joints', locomotion: 'Feet, wheels and thrusters', armor: 'Armor', weapon: 'Weapons', power: 'Power', control: 'Pilot and balance', detail: 'Details' };
const shelves = [...Object.keys(SHELF), ...CATEGORIES.map((c) => c.id).filter((id) => id !== 'all' && !SHELF[id])];

const defaults = new Map();
function defaultStats(type) {
    if (!defaults.has(type)) defaults.set(type, buildPiece(type, {}, { palette: resolvePalette({ preset: 'vanguard' }) }).stats);
    return defaults.get(type);
}

/** The pieces a search finds. */
export function filterPieces(query = '') {
    const q = query.trim().toLowerCase();
    return PIECE_LIST.filter((d) => !q || d.label.toLowerCase().includes(q) || d.summary.toLowerCase().includes(q) || d.type.includes(q));
}

/** Every piece by its picture, a shelf to a kind. */
export function renderCatalog(el, state, handlers) {
    clear(el);
    const items = filterPieces(state.query);
    for (const cat of shelves) {
        const on = items.filter((d) => d.cat === cat);
        if (!on.length) continue;
        el.append(h('h2', {}, SHELF[cat] || cat), h('div', { class: 'mb-shelf' }, ...on.map((def) => {
            const s = defaultStats(def.type);
            const picture = h('canvas', { width: 168, height: 120 });
            picture.getContext('2d').drawImage(pictureOf(def.type), 0, 0);
            return h('button', {
                class: 'mb-part-card' + (state.placeType === def.type ? ' active' : ''), 'data-part-type': def.type,
                title: `${def.summary}\n${fmtMass(s.massKg)}, costs ${fmtCost(s.cost)}`,
                onclick: () => handlers.onPickCatalogPart(def.type),
                ondblclick: () => handlers.onQuickAttach(def.type),
            }, picture, h('span', {}, def.label));
        })));
    }
    if (!items.length) el.append(h('div', { class: 'dim' }, 'Nothing by that name'));
}

/** The mech's parts, each under what it is mounted on. */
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
            el.append(h('button', {
                class: 'mb-tree-row' + (p.id === selectedPartId ? ' active' : ''),
                style: { paddingLeft: (8 + depth * 12) + 'px' }, 'data-part-id': p.id,
                onclick: () => handlers.onSelect(p.id),
            },
                h('span', { class: 'mb-tree-name' }, p.label || def.label),
                p.mirror ? h('span', { class: 'dim', title: 'One on each side' }, '×2') : '',
            ));
            walk(p.id, depth + 1);
        }
    };
    walk('__root__', 0);
}

function bar(label, value, max, text, cls = '', title = '') {
    const pct = Math.max(0, Math.min(100, (value / Math.max(1e-6, max)) * 100));
    return h('div', { class: 'mb-budget', title },
        h('div', { class: 'mb-budget-top' }, h('span', {}, label), h('span', { class: `mb-budget-v ${cls}` }, text)),
        h('div', { class: 'mb-budget-track' }, h('div', { class: `mb-budget-fill ${cls}`, style: { width: `${pct.toFixed(1)}%` } })),
    );
}

const fact = (label, value) => h('div', { class: 'mb-fact' }, h('span', {}, label), h('span', {}, value));

let detailsOpen = false;

/** How the mech does. `fireKeys`: what fires groups 1-3. */
export function renderTelemetry(el, compiled, fireKeys) {
    clear(el);
    const t = compiled.telemetry, mw = (v) => v.toFixed(v < 10 ? 1 : 0);
    el.append(h('div', { class: 'mb-tele-head' }, h('strong', {}, t.archetype),
        h('span', { class: 'dim' }, [fmtMass(t.massTons * 1000), t.topSpeedMs > 0.5 ? `${Math.round(t.topSpeedMs * 3.6)} km/h` : ''].filter(Boolean).join(' · '))));

    const cls = COST_CLASSES.find((c) => c.id === t.costClass);
    const prevMax = COST_CLASSES[COST_CLASSES.indexOf(cls) - 1]?.max ?? 0;
    const limited = Number.isFinite(cls.max), ceiling = limited ? cls.max : Math.max(t.cost, prevMax * 1.5);
    el.append(bar('Cost', t.cost - prevMax, ceiling - prevMax, limited ? `${fmtCost(t.cost)} of ${fmtCost(cls.max)}` : fmtCost(t.cost), '', `${cls.label} class`));
    el.append(bar('Power', t.combatMW, Math.max(0.1, t.supplyMW), `${mw(t.combatMW)} of ${mw(t.supplyMW)} MW`, t.combatMW <= t.supplyMW ? 'ok' : t.moveMW <= t.supplyMW ? 'warn' : 'err', 'Moving and firing at once'));
    if (t.legCount) el.append(bar('Legs', t.legLoad, 1, `${Math.round(t.legLoad * 100)}%`, t.legLoad <= 1 ? 'ok' : t.legLoad <= 2 ? 'warn' : 'err', 'How much of their strength walking takes'));
    const steady = t.rightingNm >= t.tippingNm;
    el.append(bar('Balance', t.rightingNm, t.tippingNm * 2, steady ? 'Steady' : 'Easily pushed over', steady ? 'ok' : 'warn'));

    for (const err of compiled.errors) el.append(h('div', { class: 'mb-diag err' }, err));
    for (const warn of compiled.warnings) el.append(h('div', { class: 'mb-diag warn' }, warn));

    const guns = [1, 2, 3].map((g) => compiled.groups.weapons.filter((w) => (w.weaponGroup ?? 1) === g).length);
    el.append(h('details', { open: detailsOpen, ontoggle: (e) => { detailsOpen = e.target.open; } }, h('summary', {}, 'More'),
        fact('Class', t.costClassLabel),
        fact('Wide, high, long', `${compiled.size.map((v) => v.toFixed(1)).join(' × ')} m`),
        fact('Armor', Math.round(t.armorHp).toLocaleString()),
        fact('Power to move', `${mw(t.moveMW)} MW`),
        fact('Battery', `${Math.round(t.storeMJ)} MJ`),
        t.liftN > 0 ? fact('Thrusters lift', `${Math.round(t.twr * 100)}% of its weight`) : '',
        ...guns.map((n, k) => (n ? fact(fireKeys[k], n === 1 ? '1 weapon' : `${n} weapons`) : '')),
        ...(t.capabilities || []).filter((c) => CAPABILITY_DESCRIPTIONS[c]).map((c) => h('div', { class: 'mb-cap' }, h('b', {}, CAPABILITY_DESCRIPTIONS[c].name), ' ', CAPABILITY_DESCRIPTIONS[c].how)),
    ));
}

/** The chosen part: what it is made of, its colour, what fires it, its shape. */
export function renderInspector(el, blueprint, compiled, selectedPartId, handlers) {
    clear(el);
    const part = (blueprint.parts || []).find((p) => p.id === selectedPartId);
    if (!part) return;
    const def = getPieceDef(part.type);
    const pState = sanitizeParams(part.type, part.params);
    const inst = compiled && compiled.instById.get(part.id);
    el.append(h('div', { class: 'mb-insp-head' }, h('strong', { title: def.summary }, part.label || def.label), h('button', { id: 'btn-unselect', class: 'small', title: 'Back to the whole mech', onclick: () => handlers.onClose() }, 'Done')));
    if (inst) {
        const s = inst.piece.stats, bits = [fmtMass(s.massKg), `costs ${fmtCost(s.cost)}`];
        if (s.powerMW) bits.push(`gives ${s.powerMW} MW`);
        if (s.drawMW >= 0.05) bits.push(`takes ${s.drawMW.toFixed(1)} MW`);
        if (s.storeMJ) bits.push(`stores ${s.storeMJ} MJ`);
        if (inst.loadRatio) bits.push(`${Math.round(inst.loadRatio * 100)}% loaded`);
        el.append(h('div', { class: 'mb-insp-stats' }, bits.join(' · ')));
    }
    el.append(h('div', { class: 'k-row mb-insp-acts' },
        h('label', { class: 'mb-mir-chk' },
            h('input', { type: 'checkbox', checked: !!part.mirror, onchange: (e) => handlers.onUpdatePart(part.id, { mirror: e.target.checked }) }),
            'On both sides'),
        h('button', { class: 'small', title: 'With what is mounted on it (Ctrl+D)', onclick: () => handlers.onDuplicate(part.id) }, 'Copy'),
        h('button', { class: 'small danger', disabled: blueprint.parts.length <= 1, title: 'With what is mounted on it (Del)', onclick: () => handlers.onDelete(part.id) }, 'Remove'),
    ));

    el.append(h('label', { class: 'mb-row-field' }, h('span', {}, 'Made of'), h('select', { onchange: (e) => handlers.onUpdatePart(part.id, { matGrade: e.target.value }) },
        ...MATERIAL_LIST.map((m) => h('option', { value: m.id, selected: (part.matGrade || 'rha_steel') === m.id }, m.label)))));

    const curSlot = part.paintSlot || 'primary', hex = resolvePalette(blueprint.livery).hex;
    el.append(h('div', { class: 'mb-row-field' }, h('span', {}, 'Color'), h('div', { class: 'k-row' },
        ...[['primary', 'Main'], ['secondary', 'Second'], ['frame', 'Frame'], ['accent', 'Bright']].map(([id, name]) => h('button', {
            class: 'mb-paint' + (curSlot === id ? ' active' : ''), title: name, 'aria-label': name, style: { background: hex[id] },
            onclick: () => handlers.onUpdatePart(part.id, { paintSlot: id }),
        })))));

    if (def.cat === 'weapon') {
        el.append(h('label', { class: 'mb-row-field' }, h('span', {}, 'Fired with'), h('select', { onchange: (e) => handlers.onUpdatePart(part.id, { weaponGroup: +e.target.value }) },
            ...[1, 2, 3].map((g) => h('option', { value: String(g), selected: (part.weaponGroup ?? 1) === g }, handlers.fireKeys[g - 1])))));
    }

    const paramBox = h('div', { class: 'mb-params' });
    const spec = {};
    for (const [k, s] of Object.entries(def.schema || {})) {
        if (typeof pState[k] === 'boolean') spec[k] = { label: s.label };
        else if (s.options) spec[k] = { label: s.label, options: s.options };
        else spec[k] = { label: s.label, min: s.min, max: s.max, step: s.step, fmt: (v) => (s.step >= 1 ? Math.round(v) : Number(v).toFixed(2)) };
    }
    buildParamControls(paramBox, pState, spec, { onChange: (key, val) => handlers.onUpdatePartParams(part.id, { [key]: val }) });
    el.append(paramBox);

    if (part.parentId) el.append(h('button', { class: 'small', title: 'Undo its turning', onclick: () => handlers.onUpdatePart(part.id, { rot: qFromEuler(0, 0, 0) }) }, 'Stand it straight'));
}

/** The mech's colours. */
export function renderLivery(el, blueprint, handlers) {
    clear(el);
    const cur = (blueprint.livery && blueprint.livery.preset) || 'vanguard';
    el.append(h('div', { class: 'mb-livery-grid' }, ...LIVERY_LIST.map((lv) => h('button', {
        class: 'mb-livery-btn' + (cur === lv.id ? ' active' : ''), title: lv.name, 'aria-label': lv.name,
        onclick: () => handlers.onLivery({ preset: lv.id }),
    }, ...[lv.primary, lv.secondary, lv.accent].map((c) => h('span', { class: 'mb-sw', style: { background: c } }))))));
}
