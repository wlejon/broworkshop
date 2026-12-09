// watch.js — keep a view on a file that changes. Data Lens polls the file;
// on a change it reloads with the person's spec and pins untouched, checks
// the view again, and (when the companion is loaded) asks it what changed
// that matters, from what the view drew before and after.
//
//   const w = watchFile(path, { reload, companion: () => c, onChange });
//   w.check();   // poll now (tests); w.stop();

import { drawnText } from './ask.js';
import { askGrounded } from './evidence.js';

const CHANGE = {
    type: 'object',
    properties: { notable: { type: 'boolean' }, change: { type: 'string', maxLength: 400 } },
    required: ['notable', 'change'],
};

const SYSTEM = `You are the companion inside Data Lens, watching a view of a data file that just changed.
You are shown what the view drew before and after. In one sentence (at most 40 words), say what changed that the person would want to know, with the values. If nothing notable changed, set notable false and say so briefly. Use only the numbers shown.`;

export function watchFile(path, o) {
    const fs = require('fs');
    const stamp = () => { try { const s = fs.statSync(path); return s.mtimeMs + ':' + s.size; } catch (e) { return ''; } };
    let last = stamp();
    let busy = false;
    async function check() {
        const now = stamp();
        if (busy || !now || now === last) return null;
        last = now;
        busy = true;
        try {
            const diff = o.reload({ path });
            const event = { diff, at: Date.now() };
            const c = o.companion && o.companion();
            if (c) {
                const user = `Title: ${diff.after && diff.after.view}\nRows: ${diff.rowsBefore} before, ${diff.rowsAfter} after.\n\nBefore, the view drew:\n${drawnText(diff.before)}\n\nAfter, it drew:\n${drawnText(diff.after)}` +
                    (diff.fresh.length ? `\n\nNew problems with the view since the change: ${diff.fresh.map((f) => f.message).join('; ')}` : '');
                const r = await askGrounded(c, { system: SYSTEM, user, schema: CHANGE, maxNew: 250 }, 'change',
                    [{ manifest: diff.before }, { manifest: diff.after }, { text: user }], drawnText);
                if (r.json) {
                    Object.assign(event, r.json, { ms: r.ms, retried: !!r.retried, unread: r.unread });
                    if (r.unread.length) event.change += ` (not borne out by the view:${r.unread.join(', ')})`;
                }
            }
            if (o.onChange) o.onChange(event);
            return event;
        } finally {
            busy = false;
        }
    }
    const timer = setInterval(() => { check().catch((e) => o.onError && o.onError(e)); }, o.intervalMs || 1000);
    return { check, stop: () => clearInterval(timer), path };
}
