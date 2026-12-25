// apps/scope/rows.js — a finding of lib/signal's study as a row: what it is, how much,
// and a badge where it is a fault of the recording. The whole sentence is its tooltip.

import { say, sayTime } from '/lib/signal/common.js';

const hz = (f) => `${say(f, 4)} Hz`, many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** { what, detail, value } of a kind's numbers `q`; `u` is the unit with a space before it. */
const ROWS = {
    missing: (q) => ['Missing samples', 'bridged by straight lines', String(q.places.length)],
    sampling: (q) => (q.places ? ['Times that go backwards', 'left out', String(q.places.length)] : ['Uneven sampling', `a sample every ${sayTime(q.step)}`, `±${say(100 * q.jitter, 2)}%`]),
    gaps: (q) => ['Gaps in the record', many(q.gaps.length, 'gap'), sayTime(q.lost)],
    clipping: (q, u) => ['Cut off', q.ends.map((e) => `at the ${e.end}, ${say(e.at)}${u}`).join(', '), many(q.ends.reduce((s, e) => s + e.held, 0), 'sample')],
    stuck: (q, u) => (q.count ? ['Stands still', `at ${say(q.value)}${u}`, many(q.count, 'sample')] : ['Never changes', '', `${say(q.value)}${u}`]),
    coarse: (q, u) => ['Coarse steps', many(q.values, 'value'), `${say(q.step)}${u}`],
    spikes: (q) => ['Lone samples out of place', q.times.slice(0, 3).map(sayTime).join(', '), String(q.places.length)],
    steps: (q, u) => { const big = q.jumps.reduce((a, c) => (Math.abs(c.to - c.from) > Math.abs(a.to - a.from) ? c : a)); return ['Level jumps', `${many(q.jumps.length, 'jump')}, the largest at ${sayTime(big.at)}`, `${big.to > big.from ? '+' : ''}${say(big.to - big.from)}${u}`]; },
    drift: (q, u) => ['Drift', q.total > 0 ? 'upwards' : 'downwards', `${q.total > 0 ? '+' : ''}${say(q.total)}${u}`],
    wander: (q, u) => ['Level wanders', '', `±${say(q.spread)}${u}`],
    hum: (q) => (q.folded ? ['Mains hum, folded down', `from ${q.mains} Hz`, hz(q.f)] : ['Mains hum', q.parts.length > 1 ? `also ${q.parts.filter((p) => p.k > 1).slice(0, 3).map((p) => p.k * q.mains).join(', ')} Hz` : '', `${q.mains} Hz`]),
    tone: (q) => ['Tone', q.multiples.length > 1 ? many(q.multiples.length - 1, 'harmonic') : 'steady', hz(q.f)],
    resonance: (q) => ['Resonance', `${say(100 * q.damping, 2)}% damping`, hz(q.f)],
    folding: (q) => ['Close to half the rate', 'may be a higher frequency', hz(q.f)],
    noise: (q) => ['Background noise', q.slope < -0.3 ? 'stronger at low frequencies' : q.slope > 0.3 ? 'stronger at high frequencies' : 'even over all frequencies', ''],
    repeats: (q) => ['Repeats', `${say(100 * q.strength, 2)}% alike`, `every ${sayTime(q.period)}`],
    beat: (q) => ['Regular events', many(q.times.length, 'event'), `every ${sayTime(q.period)}`],
    events: (q) => ['Events', q.times.slice(0, 3).map(sayTime).join(', '), String(q.times.length)],
    knocks: (q) => ['Knocking', `rings between ${say(q.band[0])} and ${hz(q.band[1])}`, `${say(q.f, 4)} a second`],
};
const FAULTS = new Set(['missing', 'sampling', 'gaps', 'clipping', 'stuck', 'coarse', 'spikes', 'folding']);

/** What `found()` of the kit takes, for a finding. */
export function rowOf({ kind, numbers, text }, unit = '') {
    const [what, detail, value] = ROWS[kind](numbers, unit ? ` ${unit}` : '');
    return { what, detail, value, why: text, ...(FAULTS.has(kind) ? { badge: 'recording', tone: 'warn' } : null) };
}
/** Where in time a finding is, in seconds from the start of what was studied; null when it is all over. */
export function placeOf({ numbers: q }) {
    const at = q.times ? q.times[0] : q.jumps ? q.jumps[0].at : q.gaps ? q.gaps[0].from : null;
    return Number.isFinite(at) ? at : null;
}
