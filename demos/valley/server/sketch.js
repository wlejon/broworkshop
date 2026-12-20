// sketch.js — a thing as it is being written: its code so far, as far as it is
// whole, is run by itself in a confined Worker (world/runner.js), and what it
// would look like is told, so that it can be seen taking shape.
import { createRunner } from "/app/world/runner.js";

/** ms a sketch may take. */
const PATIENCE = 2500;

/**
 * As much of a thing's module as is whole: cut after the last statement of its
 * look() that is finished, and closed. Null while look() has none.
 */
export function wholeOf(code) {
    const from = code.search(/export\s+function\s+look\s*\(/);
    if (from < 0) return null;
    const open = [];
    let cut = -1, body = false, quote = null;
    for (let i = from; i < code.length; i++) {
        const c = code[i], two = code.slice(i, i + 2);
        if (quote) {
            if (c === '\\') i++;
            else if (c === quote) quote = null;
            else if (quote === '`' && two === '${') { open.push('`'); quote = null; i++; }
            continue;
        }
        if (two === '//') { i = code.indexOf('\n', i); if (i < 0) break; continue; }
        if (two === '/*') { i = code.indexOf('*/', i); if (i < 0) break; i++; continue; }
        if (c === '"' || c === "'" || c === '`') quote = c;
        else if (c === '(' || c === '[' || c === '{') { open.push(c); if (c === '{' && open.length === 1) body = true; }
        else if (c === ')' || c === ']' || c === '}') {
            const was = open.pop();
            if (was === '`') { quote = '`'; continue; }
            // (It is all there.)
            if (body && !open.length) return code.slice(0, i + 1);
            // (What a block ends is whole, unless more of the same statement may follow it.)
            if (body && open.length === 1 && c === '}' && /^\s*\n\s*(?!else\b)[\w$]/.test(code.slice(i + 1, i + 60))) cut = i + 1;
        } else if (c === ';' && body && open.length === 1) cut = i + 1;
    }
    return cut < 0 ? null : `${code.slice(0, cut)}\n}`;
}

/**
 * Sketches of what is being made in the world of `host`: write({ id, x, z,
 * yaw, code }) with the code so far, as often as there is more, and `show` is
 * called with { id, recipe, x, y, z, yaw } each time more is to be seen; end()
 * once it is written. One that fails is let be, as there will be another, and
 * `missed` is called with { id, why, ms }.
 */
export function createSketches(host, show, missed = () => {}) {
    let busy = null, next = null, done = '', number = 0;
    async function draw({ id, x, z, yaw, text }) {
        const mine = number, began = Date.now();
        let runner = null;
        try {
            runner = createRunner({}, { [id]: { text } });
            const { [id]: { made, place } } = await runner.ask('looks', { rough: true, course: host.course, places: { [id]: { x, z, yaw, seed: host.seedOf(id) } } }, PATIENCE);
            if (mine === number && (made.makes.length || made.beast)) show({ id, recipe: made, ...place });
            else missed({ id, why: mine === number ? 'nothing is to be seen of it yet' : 'it was written by then', ms: Date.now() - began });
        } catch (e) { missed({ id, why: e.message, ms: Date.now() - began }); }
        runner?.end();
    }
    const go = async () => { while (next) { const now = next; next = null; await draw(now); } busy = null; };
    return {
        write({ id, x, z, yaw = 0, code }) {
            const at = [x, z, yaw].map(Number), text = code && id && at.every(Number.isFinite) && wholeOf(code);
            if (!text || text === done) return;
            done = text;
            next = { id, x: at[0], z: at[1], yaw: at[2], text };
            busy ??= go();
        },
        end() { number++; next = null; done = ''; },
    };
}
