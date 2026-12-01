// lib/mech/catalog.js — Unified registry of all 30 parametric vehicle part generators across 7 categories.

import { CHASSIS_PARTS } from "./parts_chassis.js";
import { MOTION_PARTS } from "./parts_motion.js";
import { WEAPON_PARTS } from "./parts_weapons.js";
import { resolvePalette } from "./materials.js";

export const CATEGORIES = [
    { id: 'all', label: 'All' },
    { id: 'core', label: 'Cores' },
    { id: 'armor', label: 'Armor & Aero' },
    { id: 'locomotion', label: 'Locomotion' },
    { id: 'propulsion', label: 'Propulsion' },
    { id: 'joint', label: 'Joints' },
    { id: 'weapon', label: 'Weapons' },
    { id: 'system', label: 'Systems' },
];

export const PARTS = {
    ...CHASSIS_PARTS,
    ...MOTION_PARTS,
    ...WEAPON_PARTS,
};

export const PART_LIST = Object.values(PARTS);

export function getPartDef(type) {
    const def = PARTS[type];
    if (!def) throw new Error(`mech/catalog: unknown part type "${type}"`);
    return def;
}

export function defaultParams(type) {
    return { ...getPartDef(type).defaults };
}

/** Merge user params with defaults and clamp numeric fields to schema bounds. */
export function sanitizeParams(type, raw = {}) {
    const def = getPartDef(type);
    const out = { ...def.defaults };
    for (const [k, spec] of Object.entries(def.schema || {})) {
        if (raw[k] === undefined) continue;
        if (typeof def.defaults[k] === 'boolean') {
            out[k] = !!raw[k];
        } else if (spec.options) {
            const valid = spec.options.map((o) => (Array.isArray(o) ? o[0] : o));
            out[k] = valid.includes(raw[k]) ? raw[k] : def.defaults[k];
        } else {
            const n = Number(raw[k]);
            if (Number.isFinite(n)) {
                out[k] = Math.max(spec.min ?? -Infinity, Math.min(spec.max ?? Infinity, n));
            }
        }
    }
    return out;
}

/** Build a part spec (bounds, mass, colliders, sockets, stats, buildGeo) for one instance. */
export function buildPart(type, params, matGrade, paintSlot, customHex, palette, side = 1) {
    const def = getPartDef(type);
    const p = sanitizeParams(type, params);
    const pal = palette && palette.primary ? palette : resolvePalette(palette);
    const mg = matGrade || def.defaultMat || 'aero_titanium';
    const ps = paintSlot || def.defaultPaint || 'primary';
    const built = def.build(p, pal, mg, ps, customHex, side);
    return {
        type: def.type,
        label: def.label,
        cat: def.cat,
        params: p,
        matGrade: mg,
        paintSlot: ps,
        customHex: customHex || null,
        side,
        ...built,
    };
}

/** Filter parts by category and optional search text. */
export function filterParts(cat = 'all', query = '') {
    const q = String(query || '').trim().toLowerCase();
    return PART_LIST.filter((def) => {
        if (cat && cat !== 'all' && def.cat !== cat) return false;
        if (!q) return true;
        return def.label.toLowerCase().includes(q)
            || def.type.toLowerCase().includes(q)
            || def.summary.toLowerCase().includes(q)
            || def.cat.toLowerCase().includes(q);
    });
}
