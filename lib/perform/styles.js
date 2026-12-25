// styles.js — how players of a kind play: numbers for the rules of the other files.
// What a style does not say it has from `ensemble`.

const S = bro.score;

const ensemble = {
    title: 'Ensemble', rubato: 0.35, pause: 0.08, linger: 0.05, final: 0.62, swing: 0.5, behind: 0, melodyEarly: 0, spread: 14, human: 1, voicing: 9, arch: 7, metre: 3, chord: 4, tension: 4, swell: 2.5,
    touch: { plain: 0.9, slurred: 1.02, staccato: 0.5, staccatissimo: 0.3, marcato: 0.8, tenuto: 1 }, pedal: 'off', trill: 'main', trillSpeed: 11, trillTurn: true, grace: 'before', turn: 'after', roll: 'on', lean: 0.5,
};
const style = (more, from) => Object.assign({}, from || ensemble, more, { touch: Object.assign({}, (from || ensemble).touch, more.touch) });

export const STYLES = {
    ensemble,
    // The harpsichord and the organ have no loudness of the finger: time and touch say it all.
    'baroque keyboard': style({ title: 'Baroque keyboard', rubato: 0.16, pause: 0.07, linger: 0.06, final: 0.72, spread: 5, human: 0.7, voicing: 2, arch: 1.5, metre: 1.5, chord: 0, tension: 1, swell: 0, touch: { plain: 0.76, slurred: 1, staccato: 0.45 }, trill: 'upper', trillSpeed: 12, grace: 'on', turn: 'on', roll: 'on', lean: 0.5 }),
    'romantic piano': style({ title: 'Romantic piano', rubato: 0.85, pause: 0.12, linger: 0.14, final: 0.48, melodyEarly: 22, spread: 5, human: 1, voicing: 16, arch: 11, metre: 2.5, chord: 7, tension: 7, touch: { plain: 0.93, slurred: 1.05 }, pedal: 'harmony', trill: 'main', trillSpeed: 12, grace: 'before', turn: 'after', roll: 'before' }),
    'string quartet': style({ title: 'String quartet', rubato: 0.5, pause: 0.12, linger: 0.08, final: 0.55, spread: 17, human: 1.1, voicing: 9, arch: 9, metre: 3.5, tension: 6, swell: 3.5, touch: { plain: 0.88 }, trillSpeed: 10 }),
    // The rhythm section keeps the time, and the soloist leans back on it.
    'jazz trio': style({ title: 'Jazz trio', rubato: 0, pause: 0, linger: 0, final: 0, swing: 'tempo', behind: 26, spread: 9, human: 1, voicing: 12, arch: 6, metre: -3, chord: 4, tension: 3, touch: { plain: 0.84, slurred: 1, staccato: 0.4 }, trill: 'main', trillSpeed: 11, grace: 'before', roll: 'before' }),
    // As written, for comparing and for click tracks.
    plain: style({ title: 'As written', rubato: 0, pause: 0, linger: 0, final: 0, spread: 0, human: 0, voicing: 0, arch: 0, metre: 0, chord: 0, tension: 0, swell: 0 }),
};

/** A style by name, or one given as numbers over a named one: {from: 'romantic piano', rubato: 0.4}. */
export function styleNamed(what) {
    if (typeof what === 'object' && what) return style(what, styleNamed(what.from || 'ensemble'));
    if (!STYLES[what]) throw new RangeError(`lib/perform: '${what}' is no style: ${Object.keys(STYLES).join(', ')}`);
    return STYLES[what];
}

/** The style that suits who plays: {name, why}. */
export function styleFor(score) {
    const names = score.parts.map((p) => p.instrument), all = (list) => names.every((n) => list.includes(n)), families = names.map((n) => (S.instrumentInfo(n) || {}).family);
    if (!names.length) return { name: 'ensemble', why: 'there are no parts' };
    if (all(['harpsichord', 'organ'])) return { name: 'baroque keyboard', why: `it is for ${names[0]}` };
    const drums = names.includes('drums'), low = names.some((n) => ['double bass', 'bass guitar'].includes(n));
    if (drums && low && names.length <= 6 && !families.includes('brass') && (score.swing > 0.5 || names.includes('double bass') && names.includes('piano'))) return { name: 'jazz trio', why: 'there are a bass and drums' + (score.swing > 0.5 ? ', and the score swings' : ' with a piano') };
    if (all(['piano', 'electric piano'])) return { name: 'romantic piano', why: 'it is for the piano alone' };
    if (names.length <= 6 && all(['violin', 'viola', 'cello', 'double bass'])) return { name: 'string quartet', why: `it is for ${names.length} strings` };
    return { name: 'ensemble', why: `${names.length} ${names.length === 1 ? 'part' : 'parts'} of no kind that has a style of its own` };
}

/** Where the offbeat eighth of jazz falls: late at a middling tempo, nearly even when it is fast. */
export const swingAt = (bpm) => Math.max(0.53, Math.min(0.68, 0.72 - Math.max(0, bpm - 90) * 0.00095));
