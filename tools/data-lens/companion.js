// companion.js — the local model Data Lens talks to (Qwen4 35B-A3B through
// bro.lm.loadHf), and the one call everything else is built on:
//
//   const c = await loadCompanion();           // ~17 s, on a worker
//   const r = await c.ask({ system, user, schema, effort, maxNew, onText });
//   // r = { text, json?, ms, tokens, promptTokens }
//
// `schema` (a JSON Schema object) constrains decoding, so `r.json` always
// parses and every enum (field names, views) holds. Calls queue: the model
// runs one sequence at a time, and its cache only rolls back to empty, so
// each call prefills its whole prompt (~1,700 tokens/s).

const DEFAULT_PATH = 'D:/models/qwen4-35b-a3b';
const IM_END = 248046;

export function companionPath() {
    const fs = require('fs');
    const env = (typeof process !== 'undefined' && process.env && process.env.DATA_LENS_MODEL) || '';
    for (const p of [env, DEFAULT_PATH]) if (p && fs.existsSync(p + '/config.json')) return p;
    return '';
}

/** Resolves with the companion, or rejects with why it can't load. */
export function loadCompanion(path) {
    const dir = path || companionPath();
    if (!dir) return Promise.reject(new Error('no Qwen4 weights (set DATA_LENS_MODEL or put them at ' + DEFAULT_PATH + ')'));
    const t0 = Date.now();
    return new Promise((resolve, reject) => {
        bro.lm.loadHf(dir, {
            onReady: ({ model, tokenizer }) => resolve(makeCompanion(model, tokenizer, dir, Date.now() - t0)),
            onError: (e) => reject(new Error(String(e && e.message || e))),
        });
    });
}

function prompt(system, user, effort) {
    const eff = effort || 'off';
    return `<|im_start|>system\nReasoning effort is set to ${eff}.\n\n${system}<|im_end|>\n` +
        `<|im_start|>user\n${user}<|im_end|>\n<|im_start|>assistant\n` +
        (eff === 'off' ? '<think></think>' : '<think>');
}

function makeCompanion(model, tokenizer, dir, loadMs) {
    let chain = Promise.resolve();
    const stats = { calls: 0, tokens: 0, ms: 0, grammarMs: 0 };
    // Compiled grammars by schema: the same reply schema serves every round.
    const grammars = new Map();
    function grammarFor(schema) {
        const key = JSON.stringify(schema);
        let g = grammars.get(key);
        if (!g) {
            const t = Date.now();
            g = bro.lm.Grammar.jsonSchema(schema);
            stats.grammarMs += Date.now() - t;
            if (grammars.size > 32) grammars.delete(grammars.keys().next().value);
            grammars.set(key, g);
        }
        return g;
    }
    function run(o) {
        const text = prompt(o.system || '', o.user, o.effort);
        const ids = tokenizer.encode(text);
        const maxNew = o.maxNew || 512;
        const grammar = o.schema ? grammarFor(o.schema) : o.grammar;
        return new Promise((resolve, reject) => {
            const t0 = Date.now();
            const out = [];
            model.allocateCache(ids.length + maxNew + 8);
            bro.lm.generate(model, ids, {
                maxNewTokens: maxNew,
                eosId: IM_END,
                grammar,
                sampling: o.sampling || { temperature: 0 },
                onToken: (id) => {
                    out.push(id);
                    if (o.onText) o.onText(tokenizer.decode(out));
                },
                onDone: (all, info) => {
                    if (info && info.error) { reject(new Error(info.error)); return; }
                    const ids2 = all && all.length ? Array.from(all) : out;
                    let s = tokenizer.decode(ids2);
                    // A thinking reply: the answer follows the closing tag.
                    const cut = s.lastIndexOf('</think>');
                    const thought = cut >= 0 ? s.slice(0, cut) : '';
                    if (cut >= 0) s = s.slice(cut + 8);
                    s = s.replace(/<\|im_end\|>\s*$/, '').trim();
                    const ms = Date.now() - t0;
                    stats.calls++; stats.tokens += ids2.length; stats.ms += ms;
                    const r = { text: s, thought, ms, tokens: ids2.length, promptTokens: ids.length };
                    if (o.schema) {
                        try { r.json = JSON.parse(s); } catch (e) { r.parseError = e.message; }
                    }
                    resolve(r);
                },
                onError: (m) => reject(new Error(String(m))),
            });
        });
    }
    return {
        dir, loadMs, stats,
        family: model.family,
        ask(o) {
            const p = chain.then(() => run(o));
            chain = p.catch(() => {});
            return p;
        },
    };
}
