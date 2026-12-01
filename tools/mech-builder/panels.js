// tools/mech-builder/panels.js — Part Foundry catalog, Assembly Tree, Live Vehicle Telemetry
// with Construction Capabilities, Parametric Part Inspector with Socket Quick-Attach & Fine Nudgers,
// and Livery Studio panels.

import { h, clear } from "/lib/kit/dom.js";
import { params as buildParamControls } from "/lib/kit/params.js";
import { CATEGORIES, filterParts, getPartDef, sanitizeParams } from "/lib/mech/catalog.js";
import { MATERIAL_LIST, LIVERY_LIST } from "/lib/mech/materials.js";
import { CAPABILITY_DESCRIPTIONS } from "./controls.js";
import { qFromEuler } from "/lib/mech/compile.js";

/** Render category filter pills + searchable Part Foundry cards into `el`. */
export function renderCatalog(el, state, handlers) {
    clear(el);
    const catRow = h('div', { class: 'mb-cats' });
    for (const c of CATEGORIES) {
        catRow.append(h('button', {
            class: 'small' + (state.cat === c.id ? ' active' : ''),
            'data-cat': c.id,
            onclick: () => handlers.onCategory(c.id),
        }, c.label));
    }
    el.append(catRow);

    el.append(h('input', {
        type: 'text',
        class: 'mb-search',
        placeholder: 'Filter 35 vehicle parts...',
        value: state.query || '',
        oninput: (e) => handlers.onSearch(e.target.value),
    }));

    const list = h('div', { class: 'mb-part-list' });
    const items = filterParts(state.cat, state.query);
    for (const def of items) {
        const isPlacing = state.placeType === def.type;
        list.append(h('button', {
            class: 'mb-part-card' + (isPlacing ? ' active' : ''),
            'data-part-type': def.type,
            title: def.summary + ' (Click to place on surface/socket, double-click to quick-attach)',
            onclick: () => handlers.onPickCatalogPart(def.type),
            ondblclick: () => handlers.onQuickAttach(def.type),
        },
            h('div', { class: 'mb-part-top' },
                h('span', { class: 'mb-part-name' }, def.label),
                h('span', { class: 'mb-part-cat' }, def.cat),
            ),
            h('div', { class: 'mb-part-desc' }, def.summary),
        ));
    }
    if (!items.length) list.append(h('div', { class: 'k-note' }, 'No matching parts.'));
    el.append(list);
}

/** Render collapsible assembly tree of blueprint parts. */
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
            const def = getPartDef(p.type);
            const badges = [];
            if (p.mirror) badges.push(h('span', { class: 'mb-tag mir', title: 'X-Mirrored' }, 'MIR'));
            if (def.cat === 'weapon') badges.push(h('span', { class: 'mb-tag wpn' }, `G${p.weaponGroup ?? 1}`));
            el.append(h('button', {
                class: 'mb-tree-row' + (p.id === selectedPartId ? ' active' : ''),
                style: { paddingLeft: (8 + depth * 12) + 'px' },
                'data-part-id': p.id,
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

/** Render live vehicle engineering telemetry gauges, construction capabilities & readiness diagnostics. */
export function renderTelemetry(el, compiled) {
    clear(el);
    const t = compiled.telemetry;
    const twrClass = t.twrHover >= 1.05 ? 'ok' : (t.twrMax >= 0.75 || (t.twrSkim || 0) >= 0.9) ? 'warn' : '';
    const twrLabel = t.twrHover >= 1.05
        ? `VTOL ${t.twrHover.toFixed(2)}`
        : t.twrMax >= 0.65
            ? `JUMP ${t.twrMax.toFixed(2)}`
            : (t.twrSkim || 0) >= 0.8
                ? `SKIM ${t.twrSkim.toFixed(2)}`
                : `GROUND ${t.twrMax.toFixed(2)}`;

    el.append(h('div', { class: 'mb-tele-head' },
        h('span', { class: 'mb-arch' }, t.archetype),
        h('span', { class: `k-badge ${twrClass}` }, twrLabel),
    ));

    el.append(h('div', { class: 'mb-tele-grid' },
        statTile('Mass / Agility', `${t.massTons.toFixed(1)} t · ${(t.agility || 1).toFixed(1)}x`),
        statTile('Dimensions', `${compiled.size[0].toFixed(1)}×${compiled.size[1].toFixed(1)}×${compiled.size[2].toFixed(1)} m`),
        statTile('Max Air', t.estMaxAirspeedMs > 1 ? `${Math.round(t.estMaxAirspeedMs * 3.6)} km/h` : '—'),
        statTile('Max Ground', t.estMaxGroundSpeedMs > 1 ? `${Math.round(t.estMaxGroundSpeedMs * 3.6)} km/h` : '—'),
        statTile('Armor', `${Math.round(t.armorHp).toLocaleString()} HP`),
        statTile('Power / Cap', `${t.powerGenMW.toFixed(0)} MW · ${Math.round(t.energyMJ || 30)} MJ`, t.powerDrawMW > t.powerGenMW ? 'err' : 'ok'),
    ));

    // Active capabilities derived purely from construction
    const capRow = h('div', { class: 'mb-cap-chips' });
    for (const c of (t.capabilities || []).slice(0, 6)) {
        const info = CAPABILITY_DESCRIPTIONS[c];
        if (!info) continue;
        capRow.append(h('span', { class: 'mb-cap-chip', title: info.how }, info.name.replace(/ .*/, ' ') + info.name.split(' ').slice(1, 2).join(' ')));
    }
    el.append(capRow);

    el.append(h('div', { class: 'mb-wg-row' },
        h('span', { class: 'mb-wg' }, `G1 LMB: ${t.weaponGroups[1].count}`),
        h('span', { class: 'mb-wg' }, `G2 RMB: ${t.weaponGroups[2].count}`),
        h('span', { class: 'mb-wg' }, `G3 E: ${t.weaponGroups[3].count}`),
    ));

    for (const err of compiled.errors) el.append(h('div', { class: 'mb-diag err' }, `✗ ${err}`));
    for (const warn of compiled.warnings) el.append(h('div', { class: 'mb-diag warn' }, `! ${warn}`));
    if (compiled.readiness === 'ready') {
        el.append(h('div', { class: 'mb-diag ok' }, `✓ Combat Ready — ${t.instanceCount} assemblies`));
    }
}

function statTile(label, value, cls = '') {
    return h('div', { class: 'mb-stat' },
        h('span', { class: 'mb-stat-k' }, label),
        h('span', { class: `mb-stat-v ${cls}` }, value),
    );
}

/** Render dynamic parametric inspector with fine transform nudgers & 1-click socket attach. */
export function renderInspector(el, blueprint, compiled, selectedPartId, handlers) {
    clear(el);
    const part = (blueprint.parts || []).find((p) => p.id === selectedPartId);
    if (!part) {
        el.append(h('div', { class: 'k-note' }, 'Click any part in the 3D Hangar or Assembly Tree to edit its dimensions, armor grade, paint slot, position, or fire group.'));
        return;
    }
    const def = getPartDef(part.type);
    const pState = sanitizeParams(part.type, part.params);
    const inst = compiled && compiled.instById.get(part.id);

    el.append(h('div', { class: 'mb-insp-head' },
        h('strong', {}, def.label),
        h('span', { class: 'k-badge' }, def.cat),
    ));

    const acts = h('div', { class: 'k-row mb-insp-acts' });
    acts.append(
        h('label', { class: 'k-field mb-mir-chk' },
            h('input', {
                type: 'checkbox',
                checked: !!part.mirror,
                onchange: (e) => handlers.onUpdatePart(part.id, { mirror: e.target.checked }),
            }),
            'Mirror X',
        ),
        h('button', { class: 'small', title: 'Duplicate part & children (Ctrl+D)', onclick: () => handlers.onDuplicate(part.id) }, 'Duplicate'),
        h('button', {
            class: 'small danger',
            disabled: blueprint.parts.length <= 1,
            title: 'Delete part (Del)',
            onclick: () => handlers.onDelete(part.id),
        }, 'Delete'),
    );
    el.append(acts);

    // Armor material grade
    const matSel = h('select', {
        onchange: (e) => handlers.onUpdatePart(part.id, { matGrade: e.target.value }),
    }, ...MATERIAL_LIST.map((m) => h('option', { value: m.id, selected: (part.matGrade || def.defaultMat) === m.id }, `${m.label} (${m.short})`)));
    el.append(h('label', { class: 'k-field mb-row-field' }, h('span', {}, 'Armor Grade'), matSel));

    // Paint slot
    const curSlot = part.paintSlot || def.defaultPaint || 'primary';
    el.append(
        h('div', { class: 'mb-subcap' }, 'Paint Slot'),
        h('div', { class: 'k-row mb-paint-row' },
            ...[['primary', 'Primary'], ['secondary', 'Secondary'], ['frame', 'Frame'], ['accent', 'Accent']].map(([id, lbl]) => h('button', {
                class: 'small' + (curSlot === id ? ' active' : ''),
                onclick: () => handlers.onUpdatePart(part.id, { paintSlot: id }),
            }, lbl)),
        ),
    );

    // Weapon group assignment
    if (def.cat === 'weapon') {
        el.append(
            h('div', { class: 'mb-subcap' }, 'Fire Group'),
            h('div', { class: 'k-row mb-paint-row' },
                ...[1, 2, 3].map((g) => h('button', {
                    class: 'small' + ((part.weaponGroup ?? 1) === g ? ' active' : ''),
                    onclick: () => handlers.onUpdatePart(part.id, { weaponGroup: g }),
                }, g === 1 ? 'G1 (LMB)' : g === 2 ? 'G2 (RMB)' : 'G3 (E)')),
            ),
        );
    }

    // Fine Transform Offset & Quick Rotate Nudgers
    if (part.parentId) {
        const pos = part.pos || [0, 0, 0];
        const nudge = (axis, delta) => {
            const np = pos.slice();
            np[axis] = Math.round((np[axis] + delta) * 100) / 100;
            handlers.onUpdatePart(part.id, { pos: np });
        };
        const tRow = h('div', { class: 'mb-nudge-row' },
            h('span', { class: 'mb-nudge-lbl' }, `X ${pos[0].toFixed(2)}`),
            h('button', { class: 'small', onclick: () => nudge(0, -0.15) }, '-X'),
            h('button', { class: 'small', onclick: () => nudge(0, 0.15) }, '+X'),
            h('button', { class: 'small', onclick: () => nudge(1, -0.15) }, '-Y'),
            h('button', { class: 'small', onclick: () => nudge(1, 0.15) }, '+Y'),
            h('button', { class: 'small', onclick: () => nudge(2, -0.15) }, '-Z'),
            h('button', { class: 'small', onclick: () => nudge(2, 0.15) }, '+Z'),
            h('button', { class: 'small', title: 'Reset rotation to upright forward', onclick: () => handlers.onUpdatePart(part.id, { rot: qFromEuler(0, 0, 0) }) }, '0°'),
        );
        el.append(h('div', { class: 'mb-subcap' }, 'Precision Offset Nudge (0.15 m)'), tRow);
    }

    // 1-Click Socket Quick-Attach Chips (attach active catalog part right onto a named socket!)
    const sockets = inst && inst.spec.sockets ? inst.spec.sockets : [];
    if (sockets.length > 0 && handlers.onAttachToSocket) {
        const sRow = h('div', { class: 'k-row mb-sock-row' });
        for (const s of sockets.slice(0, 6)) {
            sRow.append(h('button', {
                class: 'small',
                title: `Attach currently chosen Foundry part to ${s.label}`,
                onclick: () => handlers.onAttachToSocket(part.id, s),
            }, `+ ${s.label}`));
        }
        el.append(h('div', { class: 'mb-subcap' }, 'Sockets (Click to Mount Selected Foundry Part)'), sRow);
    }

    // Parametric dimensional & engineering sliders
    const paramBox = h('div', { class: 'mb-params' });
    const spec = {};
    for (const [k, s] of Object.entries(def.schema || {})) {
        if (typeof pState[k] === 'boolean') spec[k] = { label: s.label };
        else if (s.options) spec[k] = { label: s.label, options: s.options };
        else spec[k] = { label: s.label, min: s.min, max: s.max, step: s.step, fmt: (v) => (s.step >= 1 ? Math.round(v) : Number(v).toFixed(2)) + (s.unit ? ' ' + s.unit : '') };
    }
    buildParamControls(paramBox, pState, spec, {
        onChange: (key, val) => handlers.onUpdatePartParams(part.id, { [key]: val }),
    });
    el.append(h('div', { class: 'mb-subcap' }, 'Parametric Dimensions & Specs'), paramBox);
}

/** Render Livery presets. */
export function renderLivery(el, blueprint, handlers) {
    clear(el);
    const curPreset = (blueprint.livery && blueprint.livery.preset) || 'vanguard';
    const presets = h('div', { class: 'mb-livery-grid' });
    for (const lv of LIVERY_LIST) {
        presets.append(h('button', {
            class: 'mb-livery-btn' + (curPreset === lv.id ? ' active' : ''),
            title: lv.name,
            onclick: () => handlers.onLivery({ preset: lv.id }),
        },
            h('span', { class: 'mb-sw', style: { background: lv.primary } }),
            h('span', { class: 'mb-sw', style: { background: lv.secondary } }),
            h('span', { class: 'mb-sw', style: { background: lv.accent } }),
            h('span', { class: 'mb-livery-name' }, lv.name.split(' ')[0]),
        ));
    }
    el.append(presets);
}
