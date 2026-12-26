// model.js — finding the Laya models on this computer and loading them. There
// are two: one that reads English best, and one for every other language, which
// is often wrong, and sure of it, on English. Each loads with the first message
// it is needed for, and stays.

import { findWeights } from "/lib/kit/weights.js";

const fs = require('fs');

const WHERE = { english: '', multilingual: '/multilingual' };

/** The models loaded, by what they read. */
export const loaded = {};

const isModel = (dir) => ['model.safetensors', 'rl_agent_config.json'].every((f) => { try { return fs.existsSync(dir + '/' + f); } catch (_) { return false; } });

/** { english: dir, multilingual: dir } of what is here; `folder` is one the user chose. */
export function modelsHere(folder) {
    const roots = [folder, process.env.LAYA_MODEL_DIR, findWeights(['laya'], { probe: 'rl_agent_config.json' })];
    for (const root of roots.filter(Boolean).map((d) => d.replace(/\\/g, '/').replace(/\/+$/, ''))) {
        const found = Object.fromEntries(Object.entries(WHERE).map(([k, sub]) => [k, root + sub]).filter(([, dir]) => isModel(dir)));
        if (Object.keys(found).length) return found;
    }
    return {};
}

export const canRun = () => !!(globalThis.bro && bro.lm && bro.lm.available !== false && bro.lm.loadLayaAsync);

/** The model that reads `reads` ('english' | 'multilingual'), from `dir` the first time. */
export async function modelFor(reads, dir) {
    return loaded[reads] || (loaded[reads] = await bro.lm.loadLayaAsync(dir, { devices: 'all' }));
}
