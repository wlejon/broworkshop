// skills.js — what a study can be about: for whom, from which level to which, the bar it is
// made of, and how to see in the notes that it is trained.
//
// A bar is `rhythm`, words of values (8, 4., 8t, r4) with slurs and touches as in lib/compose's
// `line`, and `shapes`, where each note stands above the first: in steps of the scale, or
// with `chordal` in notes of the chord. A list stands for notes struck together.

const S = bro.score;

const many = (word, n) => Array.from({ length: n }, () => word).join(' ');
const range = (n) => Array.from({ length: n }, (_, i) => i);
const both = (shape) => { const top = Math.max(...shape.flat()); return [shape, shape.map((x) => (Array.isArray(x) ? x.map((y) => top - y).reverse() : top - x))]; };
/** Notes to a bar of four beats. */
const speed = (level) => (level <= 2 ? 4 : level <= 5 ? 8 : 16);
const SCALE = { 4: range(4), 8: range(8), 16: [...range(9), 7, 6, 5, 4, 3, 2, 1] }, CHORD = { 4: [0, 1, 2, 3], 8: [0, 1, 2, 3, 4, 3, 2, 1], 16: [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1] };
const PAIRS = { 4: [0, 2, 1, 3], 8: [0, 2, 1, 3, 2, 4, 3, 5], 16: [0, 2, 1, 3, 2, 4, 3, 5, 6, 4, 5, 3, 4, 2, 3, 1] }, WAVE = { 4: [0, 1, 2, 1], 8: [0, 1, 2, 3, 2, 3, 1, 2], 16: [0, 1, 2, 3, 2, 3, 4, 5, 4, 3, 4, 2, 3, 2, 1, 2] };
const value = { 4: '4', 8: '8', 16: '16' };
const plain = (table) => (level) => { const n = speed(level); return { rhythm: many(value[n], n), shapes: both(table[n]) }; };

// ---- what is seen in the notes: x = {list, left, right} are strokes, `top` their highest notes

const top = (s) => Math.max(...s.notes.map((n) => n.midi)), centre = (s) => s.notes.reduce((a, n) => a + n.midi, 0) / s.notes.length;
const share = (list, f) => (list.length ? list.filter(f).length / list.length : 0);
const moves = (list, f) => share(list.slice(1), (s, i) => f(Math.abs(top(s) - top(list[i]))));
const wide = (low, high) => (x) => share(x.list, (s) => { const m = s.notes.map((n) => n.midi), d = Math.max(...m) - Math.min(...m); return d >= low && d <= high; });
const off = (s) => Math.abs(s.from - Math.round(s.from)) > 0.01;
export const STRINGS = { violin: [55, 62, 69, 76], viola: [48, 55, 62, 69], cello: [36, 43, 50, 57], 'double bass': [28, 33, 38, 43] };

/**
 * [name]: {who: 'any'|'keys'|'line'|'bowed', levels, bar(level) or `make`, sees(strokes) the share
 * of them that do it, aim the share it has to be, tip}. 'line' is whoever is not a keyboard.
 */
export const SKILLS = {
    'left hand jumps': {
        who: 'keys', levels: [2, 8], make: 'jumps', aim: 0.5, sees: (x) => share(x.left.slice(1), (s, i) => Math.abs(centre(s) - centre(x.left[i])) >= 9),
        tip: 'Look at the bass key before the hand leaves the chord. Play the bass alone, then bass and chord without the right hand, and only then all of it.',
    },
    'alberti bass': {
        who: 'keys', levels: [2, 6], make: 'alberti', aim: 0.6, sees: (x) => share(x.left.slice(1), (s, i) => { const d = Math.abs(centre(s) - centre(x.left[i])); return d >= 3 && d <= 12; }),
        tip: 'Rest the hand on the little finger, let the thumb be light, and turn the wrist rather than lift the fingers.',
    },
    'hands together': {
        who: 'keys', levels: [1, 5], make: 'together', bar: (level) => ({ rhythm: many(level <= 2 ? '4' : '8', level <= 2 ? 4 : 8), shapes: both(level <= 2 ? SCALE[4] : WAVE[8]) }),
        aim: 0.6, sees: (x) => share(x.right, (s) => x.left.some((l) => Math.abs(l.from - s.from) < 0.01)), tip: 'Each hand alone until it needs no thought, then together at half the speed.',
    },
    thirds: { who: 'keys', levels: [5, 8], bar: (level) => { const n = level <= 6 ? 8 : 16; return { rhythm: many(value[n], n), shapes: both((n === 8 ? WAVE[8] : SCALE[16]).map((v) => [v, v + 2])) }; }, aim: 0.6, sees: wide(3, 4), tip: 'Both notes have to speak at once: play them short and slowly first, then legato by the upper one.' },
    octaves: { who: 'keys', levels: [6, 8], bar: (level) => { const n = level <= 7 ? 4 : 8; return { rhythm: many(value[n], n), shapes: both(WAVE[n].map((v) => [v, v + 7])) }; }, aim: 0.6, sees: wide(12, 12), tip: 'From a loose wrist, the hand keeping its shape. Stop as soon as the arm is tired.' },
    scales: { who: 'any', levels: [1, 8], bar: plain(SCALE), aim: 0.7, sees: (x) => moves(x.list, (d) => d >= 1 && d <= 3), tip: 'Every note as long and as loud as the next; the metronome goes up only when that is so.' },
    arpeggios: { who: 'any', levels: [2, 8], bar: (level) => { const n = speed(level); return { rhythm: many(value[n], n), shapes: both(CHORD[n]), chordal: true }; }, aim: 0.6, sees: (x) => moves(x.list, (d) => d >= 3 && d <= 12), tip: 'Play the bar as one chord first, to know where the hand has to be.' },
    'broken thirds': { who: 'any', levels: [2, 8], bar: plain(PAIRS), aim: 0.35, sees: (x) => moves(x.list, (d) => d === 3 || d === 4), tip: 'Hear the lower notes as a line of their own.' },
    leaps: {
        who: 'line', levels: [3, 8], bar: (level) => { const far = level <= 4 ? 4 : level <= 6 ? 5 : 7, n = level <= 5 ? 4 : 8, shape = range(n).map((i) => (i % 4 >> 1) + (i % 2 ? far : 0)); return { rhythm: many(value[n], n), shapes: both(shape) }; },
        aim: 0.4, sees: (x) => moves(x.list, (d) => d >= 6), tip: 'Hear the far note before playing it.',
    },
    'string crossing': {
        who: 'bowed', levels: [2, 8], bar: (level) => { const n = speed(level); return { rhythm: many(value[n], n), shapes: both(range(n).map((i) => (i % 2 ? 5 : [0, 1, 2, 1][(i >> 1) % 4]))) }; },
        aim: 0.6, sees: (x) => { const open = STRINGS[x.instrument], on = (s) => open.filter((m) => m <= top(s)).length; return share(x.list.slice(1), (s, i) => on(s) !== on(x.list[i])); }, tip: 'The elbow goes to the new string before the bow does. Practise it on the open strings alone.',
    },
    'long notes': { who: 'line', levels: [1, 8], bar: () => ({ rhythm: '1', shapes: [[0]] }), aim: 0.6, sees: (x) => share(x.list, (s) => s.length.valueOf() >= 0.74), tip: 'Soft, loud and soft again without the pitch or the tone changing.', slow: true },
    staccato: { who: 'any', levels: [2, 8], bar: (level) => { const n = speed(level); return { rhythm: many(`${value[n]}*`, n), shapes: both(WAVE[n]) }; }, aim: 0.6, sees: (x) => share(x.list, (s) => (s.event.articulations || []).includes('staccato')), tip: 'Short, not loud: the next note is prepared in the silence.' },
    slurs: {
        who: 'any', levels: [2, 8], bar: (level) => { const n = speed(level), by = level <= 3 ? 2 : n === 16 && level >= 7 ? 8 : 4, v = value[n]; return { rhythm: many(`(${many(v, by)})`, n / by), shapes: both(WAVE[n]) }; },
        aim: 0.6, sees: (x) => { let open = 0; return share(x.list, (s) => { open += (s.event.slurStart || []).length; const under = open > 0; open = Math.max(0, open - (s.event.slurEnd || []).length); return under; }); }, tip: 'One bow, one breath or one drop of the hand to each slur, and the last note of it let go.',
    },
    syncopation: { who: 'any', levels: [3, 8], bar: (level) => (level <= 5 ? { rhythm: '8 4 4 4 8', shapes: [[0, 1, 2, 1, 0], [2, 1, 0, 1, 2]] } : { rhythm: '8 4 8 16 8 8 8 16', shapes: [[0, 1, 2, 3, 2, 1, 2, 1], [3, 2, 1, 0, 1, 2, 1, 2]] }), aim: 0.2, sees: (x) => share(x.list, (s) => off(s) && Math.floor(s.from + 1e-6) + 1 < s.to - 0.01), tip: 'Tap the beat with the foot and say the rhythm before playing it.' },
    'dotted rhythm': { who: 'any', levels: [2, 7], bar: (level) => (level <= 4 ? { rhythm: '4. 8 4. 8', shapes: both(WAVE[4]) } : { rhythm: many('8. 16', 4), shapes: both(WAVE[8]) }), aim: 0.3, sees: (x) => share(x.list, (s) => [0.75, 1.5].some((v) => Math.abs(s.length.valueOf() * 4 - v) < 0.01)), tip: 'The short note belongs to the one after it.' },
    triplets: { who: 'any', levels: [3, 7], bar: (level) => (level <= 4 ? { rhythm: '8t 8t 8t 4 8t 8t 8t 4', shapes: both([0, 1, 2, 3, 4, 3, 2, 1]) } : { rhythm: many('8t', 12), shapes: both([0, 1, 2, 1, 2, 3, 2, 3, 4, 3, 2, 1]) }), aim: 0.5, sees: (x) => share(x.list, (s) => !!s.event.tuplet), tip: 'Three even notes to a beat: do not hurry the first two.' },
};
const SAME = { jumps: 'left hand jumps', 'long bows': 'long notes', 'long tones': 'long notes', 'double thirds': 'thirds', legato: 'slurs', 'broken chords': 'arpeggios', 'dotted rhythms': 'dotted rhythm', scale: 'scales', arpeggio: 'arpeggios' };

export const isKeys = (info) => info.family === 'keyboard' || info.name === 'harp';
const fits = (skill, info) => skill.who === 'any' || skill.who === (isKeys(info) ? 'keys' : 'line') || skill.who === 'bowed' && !!STRINGS[info.name];
/** The skills an instrument has: [{name, levels}]. */
export function skillsFor(instrument) {
    const info = S.instrumentInfo(instrument);
    if (!info) throw new RangeError(`lib/sheet-music: there is no instrument '${instrument}'`);
    return info.family === 'drums' ? [] : Object.keys(SKILLS).filter((n) => fits(SKILLS[n], info)).map((name) => ({ name, levels: SKILLS[name].levels.slice() }));
}
/** What is asked for, found: {name, skill, hand}. A keyboard may have any line in the 'left hand' too. */
export function skillNamed(what, info) {
    let name = String(what).trim().toLowerCase().replace(/\s+/g, ' ').replace(/-hand/, ' hand'), hand = '';
    const find = (n) => { const m = SKILLS[n] ? n : SAME[n]; return m === 'thirds' && !isKeys(info) ? 'broken thirds' : m; };
    if (!find(name)) { const m = /^(left|right) hand (.+)$/.exec(name); if (m && isKeys(info)) [, hand, name] = m; }
    name = find(name);
    if (!name || !fits(SKILLS[name], info)) throw new RangeError(`lib/sheet-music: there is no study of '${what}' for ${info.name}: ${skillsFor(info.name).map((x) => x.name).join(', ') || 'none at all'}`);
    return { name, skill: SKILLS[name], hand };
}
