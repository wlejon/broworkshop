// fault.js — what a run failed of, in a form in which two runs can be compared: whoever takes a program apart to find a fault
// has to know that what fails now is still the same and not something that the taking apart broke.

import { readReport } from '../testreport.js';
import { readStack } from './stack.js';

// Without what differs from run to run: addresses, numbers, the folders of a path.
const plain = (s) => s.split('\n')[0].replace(/0x[\da-f]+/gi, '#').replace(/(?:[A-Za-z]:)?(?:[\\/][^\\/\s:'"()]+)*[\\/]([^\\/\s:'"()]+)/g, '$1').replace(/\d+(?:\.\d+)?/g, '#').trim().slice(0, 300);

/** Of a run { code, text, error, ended }: { failed, names, says, broken, ended }. `names` are the tests that failed, `broken` that it was not even built. */
export function faultOf({ code, text = '', error = '', ended = '' }) {
    const all = `${text}\n${error}`;
    if (code === 0 && !ended) return { failed: false, names: [], says: '', broken: false, ended: '' };
    const { failures, problems } = readReport(all), names = failures.map((f) => f.name).sort();
    return { failed: true, names, says: plain(readStack(all).message), broken: !names.length && problems.some((p) => p.severity === 'error'), ended };
}

/** Whether two runs failed of the same thing: a test they share, else what was said. */
export function alike(a, b) {
    if (!a.failed || !b.failed || a.broken !== b.broken) return false;
    if (a.ended || b.ended) return !!a.ended && !!b.ended;
    if (a.names.length || b.names.length) return a.names.some((n) => b.names.includes(n));
    return a.says === b.says;
}

/** What a fault is, in a few words. */
export const sayFault = (f) => (f.ended ? `it did not end: ${f.ended}` : f.names.length ? `${f.names.slice(0, 3).join(', ')}${f.names.length > 3 ? ` and ${f.names.length - 3} more` : ''} failed` : f.broken ? `it could not be built: ${f.says}` : f.says || 'it failed');
