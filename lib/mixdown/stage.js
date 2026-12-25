// stage.js — who sits where, what each is for, and the kind of music it is.

const known = (name) => bro.score.instrumentInfo(name) || { name: String(name || 'piano'), family: 'keyboard' };
const LOW = ['double bass', 'bass guitar', 'synth bass', 'tuba', 'contrabassoon'];

/** Metres to the right and forwards from where one listens. */
const ORCHESTRA = {
    violin: [-4.5, 5], viola: [2.2, 6], cello: [4.5, 5.2], 'double bass': [6, 7.5], strings: [0, 6], harp: [-6, 8], piano: [-5, 9], celesta: [-6, 9],
    piccolo: [-2.2, 8.5], flute: [-1.2, 8.5], recorder: [-1.2, 8.5], oboe: [1.2, 8.5], 'english horn': [2.2, 8.5], clarinet: [-1.2, 10], 'bass clarinet': [-2.4, 10], bassoon: [1.2, 10], contrabassoon: [2.4, 10],
    horn: [-4.5, 11], trumpet: [1.5, 12], trombone: [3.4, 12], tuba: [5, 12], timpani: [0.8, 14], drums: [-2, 14], choir: [0, 16], voice: [0, 4],
};
const FAMILY = { woodwind: [0, 9], brass: [2, 12], strings: [0, 6], plucked: [-4, 7], keyboard: [-5, 9], mallets: [-4, 13], voice: [0, 15], synth: [0, 9], drums: [-2, 14] };
const PLANS = {
    quartet: { violin: [-1.6, 2.4], viola: [0.7, 2.9], cello: [1.6, 2.4], 'double bass': [2.2, 3] },
    band: { drums: [0, 3.2], 'double bass': [0.5, 2.4], 'bass guitar': [0, 2.4], piano: [-1.4, 2.2], 'electric piano': [-1.5, 2.3], organ: [-1.8, 2.8], guitar: [1.4, 2.2], 'electric guitar': [1.5, 2.3], vibraphone: [1.4, 2.4] },
};
const SINGERS = { soprano: -2.4, alto: -0.8, tenor: 0.8, bass: 2.4 };

/** What kind of ensemble it is: 'orchestra', 'choir', 'quartet', 'band', 'solo' or 'group'. */
export function kindOf(stems) {
    const infos = stems.map((s) => known(s.instrument)), of = (f) => infos.filter((i) => i.family === f).length, names = infos.map((i) => i.name);
    if (stems.length === 1) return 'solo';
    if (stems.length <= 6 && names.every((n) => ['violin', 'viola', 'cello', 'double bass'].includes(n))) return 'quartet';
    if (of('voice') >= 3 && of('voice') >= stems.length - 1) return 'choir';
    if (names.includes('drums') && of('strings') - names.filter((n) => n === 'double bass').length < 2 && of('brass') + of('woodwind') < 6 || names.includes('bass guitar') || names.includes('synth bass')) return 'band';
    if (stems.length >= 7 && of('strings') + of('woodwind') + of('brass') >= 5) return 'orchestra';
    return 'group';
}

/** A place for each stem: [{place: [x, y], pan, distance, why}]. */
export function seats(stems, kind) {
    const infos = stems.map((s) => known(s.instrument)), used = new Map(), table = kind === 'orchestra' ? ORCHESTRA : PLANS[kind] || {}, others = [];
    const out = infos.map((info, i) => {
        const { name, family } = info, before = used.get(name) || 0, second = before || /\b(II|2|second)\b/i.test(stems[i].name || '') ? Math.max(1, before) : 0;
        used.set(name, before + 1);
        if (kind === 'solo') return { place: [0, 2.5], why: 'one player is in the middle' };
        if (kind === 'choir' && family === 'voice') return { place: [SINGERS[name] === undefined ? 0 : SINGERS[name], 4.5], why: 'high voices to the left, low to the right' };
        if (kind === 'quartet' && name === 'violin' && second) return { place: [-0.7 + (second - 1) * 0.6, 2.9], why: 'the second violin sits inside the first' };
        if (kind === 'orchestra' && name === 'violin' && second) return { place: [-2.2, 6], why: 'the second violins sit beside the first' };
        if (kind === 'band' && family === 'voice') return { place: [(before % 2 ? 1 : -1) * Math.ceil(before / 2) * 0.8, 1.8], why: before ? 'singers stand beside the first' : 'the singer is in the middle and near' };
        const seat = table[name] || (kind === 'orchestra' ? FAMILY[family] : null);
        // Desks of one kind go outwards from each other.
        if (seat) return { place: [seat[0] + second * (seat[0] < 0 ? -0.9 : 0.9), seat[1] + second * 0.3], why: kind === 'orchestra' ? 'its desk in the orchestra' : `where the ${name} is in a ${kind}` };
        others.push(i);
        return null;
    });
    // The rest in a half circle, low ones to the middle.
    const deep = (i) => (LOW.includes(infos[i].name) ? 0 : infos[i].family === 'drums' ? 0.5 : infos[i].range ? (infos[i].range[0] + infos[i].range[1]) / 2 : 60);
    others.sort((a, b) => deep(a) - deep(b)).forEach((i, k) => {
        const step = others.length > 1 ? k / (others.length - 1) : 0, angle = (k % 2 ? 1 : -1) * step * 0.62;
        out[i] = { place: [Math.sin(angle) * 3, Math.cos(angle) * 3], why: k ? 'in the half circle of the players' : 'the lowest is in the middle of the half circle' };
    });
    return out.map((s, i) => {
        const [x, y] = s.place, low = LOW.includes(infos[i].name) || infos[i].name === 'timpani';
        // Low notes have no side, and only take room there.
        const pan = Math.max(-0.85, Math.min(0.85, Math.atan2(x, y) / (Math.PI / 4) * 0.75 * (low ? 0.5 : 1)));
        return { place: s.place, distance: Math.hypot(x, y), pan: Math.round(pan * 100) / 100, why: s.why + (low && x ? ', drawn to the middle: low notes have no side' : '') };
    });
}

/** What a stem is for: 'lead', 'bass', 'drums' or 'harmony'. `melody` is the share of the bars in which it has the tune, or undefined. */
export function roleOf(stem, kind) {
    const { name, family } = known(stem.instrument);
    if (family === 'drums') return 'drums';
    if (stem.melody !== undefined ? stem.melody > 0.4 : family === 'voice' && kind !== 'choir') return 'lead';
    return LOW.includes(name) || kind === 'quartet' && name === 'cello' ? 'bass' : 'harmony';
}

/** The hall, the loudness to come out at and how the whole is held together, for a kind. */
export const MANNERS = {
    orchestra: { hall: 'concert hall', target: -20, ratio: 1.4, over: 3 }, choir: { hall: 'church', target: -20, ratio: 1.4, over: 3 }, quartet: { hall: 'chamber', target: -19, ratio: 1.4, over: 3 },
    solo: { hall: 'chamber', target: -19, ratio: 1.4, over: 3 }, group: { hall: 'chamber', target: -18, ratio: 1.6, over: 3.5 }, band: { hall: 'club', target: -16, ratio: 2, over: 4 },
};

/** The lowest frequency a stem is asked for: of its lowest note when that is known, else of its instrument. */
export function lowestOf(stem) {
    const info = known(stem.instrument);
    if (info.family === 'drums') return 0;
    const midi = stem.lowest !== undefined ? stem.lowest : info.range ? info.range[0] : 0;
    return midi ? 440 * 2 ** ((midi - 69) / 12) : 0;
}
