// The film the room opens with: ninety-four seconds of The Far Shore, a piece for orchestra, where
// every group of players has a window that opens as they come in. Ten tracks of picture, ten of sound.

const G = 0.004;   // half the space between two windows, of the page's height
const box = (x, y, w, h) => [x + G * 9 / 16, y + G, w - G * 9 / 8, h - 2 * G];

// name, hue, sound, picture, and where in the picture's file each window looks: [second, x, y, zoom]
const PLAYERS = [
    ['Cellos, basses', 214, 'cellos', 'storm'], ['Violas', 262, 'violas', 'watch'], ['Violins II', 338, 'violins2', 'leaf'], ['Violins I', 8, 'violins1', 'winter'],
    ['Horns', 34, 'horns', 'map'], ['Brass', 48, 'brass', 'watch'], ['Oboe, flute', 92, 'oboe', 'turn'], ['Clarinet, bassoon', 152, 'clarinet', 'winter'],
    ['Harp', 184, 'harp', 'map'], ['Timpani, cymbal', 296, 'timpani', 'storm'],
];
const [VC, VA, V2, V1, HN, BR, OB, CL, HP, TM] = PLAYERS.keys();

// When, and the windows open from then: player, box, second of the picture, look.
const SCENES = [
    [0, [[HN, [0, 0, 1, 1], 0.2, [0.5, 0.55, 1.14]]]],
    [8.5, [[HN, box(0, 0, 2 / 3, 1), 3.2, [0.5, 0.5, 1.05]], [VC, box(2 / 3, 0, 1 / 3, 1), 24, [0.3, 0.5, 1]]]],
    [12.4, [[HN, box(0, 0, 1 / 3, 1), 4.2, [0.45, 0.5, 1]], [V1, box(1 / 3, 0, 1 / 3, 1), 7, [0.36, 0.55, 1]], [VC, box(2 / 3, 0, 1 / 3, 1), 27.9, [0.3, 0.5, 1]]]],
    [19.9, [[HN, box(0, 0, 1 / 3, 0.5), 1, [0.5, 0.5, 1.3]], [V1, box(1 / 3, 0, 1 / 3, 1), 10.7, [0.36, 0.55, 1]], [VC, box(2 / 3, 0.5, 1 / 3, 0.5), 36.2], [BR, box(2 / 3, 0, 1 / 3, 0.5), 12], [VA, box(0, 0.5, 1 / 3, 0.5), 45]]],
    // The storm under the drum roll; its lightning strikes at the arrival, and everybody is there.
    [23.8, [[TM, box(0, 0, 1, 0.7), 122.5, [0.5, 0.45, 1]], [HN, box(0, 0.7, 0.25, 0.3), 5], [V1, box(0.25, 0.7, 0.25, 0.3), 14.6, [0.4, 0.55, 1]], [VA, box(0.5, 0.7, 0.25, 0.3), 48.9], [BR, box(0.75, 0.7, 0.25, 0.3), 15.9]]],
    [27.3, [[V1, box(0.25, 0.2, 0.5, 0.6), 18.1, [0.4, 0.55, 1]], [HN, box(0, 0, 0.25, 1 / 3), 0.5], [VC, box(0, 1 / 3, 0.25, 1 / 3), 98], [VA, box(0, 2 / 3, 0.25, 1 / 3), 52.4], [BR, box(0.75, 1 / 3, 0.25, 1 / 3), 19.4],
        [V2, box(0.75, 0, 0.25, 1 / 3), 6, [0.5, 0.45, 1.1]], [OB, box(0.75, 2 / 3, 0.25, 1 / 3), 0.4, [0.5, 0.5, 1.1]], [CL, box(0.25, 0.8, 0.25, 0.2), 28, [0.4, 0.55, 1.1]], [HP, box(0.5, 0.8, 0.25, 0.2), 4], [TM, box(0.25, 0, 0.5, 0.2), 126, [0.5, 0.35, 1]]]],
    [35.05, [[OB, box(0, 0, 0.4, 0.6), 0.4, [0.5, 0.5, 1.1]], [CL, box(0, 0.6, 0.2, 0.4), 32, [0.45, 0.5, 1.2]], [HP, box(0.2, 0.6, 0.2, 0.4), 1], [V1, box(0.4, 0, 0.4, 0.6), 25.85, [0.4, 0.55, 1]], [V2, box(0.4, 0.6, 0.2, 0.4), 13.75, [0.5, 0.45, 1.3]], [VA, box(0.6, 0.6, 0.2, 0.4), 60.15],
        [HN, box(0.8, 0, 0.2, 0.3), 2], [VC, box(0.8, 0.3, 0.2, 0.3), 108.7], [BR, box(0.8, 0.6, 0.2, 0.4), 27.15]]],
    [42.6, [[BR, box(0, 0, 0.5, 0.7), 32.3], [VA, box(0.5, 0, 0.25, 0.35), 65.3], [HN, box(0.75, 0, 0.25, 0.35), 0.5], [V1, box(0.5, 0.35, 0.5, 0.65), 30, [0.4, 0.55, 1]], [V2, box(0, 0.7, 1 / 6, 0.3), 21.3, [0.5, 0.45, 1.2]], [CL, box(1 / 6, 0.7, 1 / 6, 0.3), 38, [0.45, 0.5, 1.2]], [OB, box(1 / 3, 0.7, 1 / 6, 0.3), 2.4, [0.5, 0.5, 1.2]]]],
    [46.5, [[VC, box(0, 0, 1, 0.42), 137.4, [0.5, 0.45, 1]], [TM, box(0, 0.42, 1 / 3, 0.58), 100.45], [V1, box(1 / 3, 0.42, 1 / 3, 0.58), 36, [0.45, 0.55, 1.05]], [BR, box(2 / 3, 0.42, 1 / 3, 0.58), 38.1]]],
    [50.15, [[TM, box(0, 0, 0.2, 0.5), 69.65, [0.7, 0.5, 1]], [HN, box(0.2, 0, 0.2, 0.5), 4], [VC, box(0.4, 0, 0.2, 0.5), 141.05, [0.3, 0.5, 1]], [BR, box(0.6, 0, 0.2, 0.5), 44], [OB, box(0.8, 0, 0.2, 0.5), 3, [0.5, 0.5, 1.1]], [V1, box(0, 0.5, 0.2, 0.5), 38.5, [0.45, 0.55, 1]], [V2, box(0.2, 0.5, 0.2, 0.5), 29, [0.5, 0.45, 1]], [VA, box(0.4, 0.5, 0.2, 0.5), 20], [CL, box(0.6, 0.5, 0.2, 0.5), 50, [0.4, 0.55, 1]], [HP, box(0.8, 0.5, 0.2, 0.5), 2.5]]],
    [57.9, [[V2, box(0, 0, 0.5, 1), 5, [0.5, 0.5, 1]], [VC, box(0.5, 0, 0.5, 0.5), 200], [VA, box(0.5, 0.5, 0.5, 0.5), 29]]],
    [65.6, [[CL, box(0, 0, 0.7, 1), 48.5, [0.42, 0.55, 1]], [V2, box(0.7, 0, 0.3, 0.5), 28, [0.5, 0.45, 1.1]], [HP, box(0.7, 0.5, 0.3, 0.5), 0.3]]],
    [73.3, [[VA, box(0, 0, 0.5, 1), 66, [0.5, 0.5, 1]], [HP, box(0.5, 0, 0.5, 1), 8, [0.5, 0.5, 1]]]],
    [77.1, [[HN, [0, 0, 1, 1], 0, [0.5, 0.55, 1.14]]]],
    [81, [[V2, [0, 0, 1, 1], 50, [0.5, 0.5, 1], 'winter']]],
];
const LENGTH = 94;

/** The film, over files in `folder`; `lengths` has each one's seconds by name. */
export function farShore(folder, lengths, fps = 30) {
    const F = (s) => Math.round(s * fps), file = (name, kind) => ({ id: name, name, kind, path: `${folder}/${name}.${kind === 'v' ? 'mp4' : 'flac'}`, length: F(lengths[name]) });
    const pictures = [...new Set(PLAYERS.map((p) => p[3]))], media = [...pictures.map((n) => file(n, 'v')), ...PLAYERS.map((p) => file(p[2], 'a'))];
    const tracks = PLAYERS.map(([name, hue], i) => ({ id: `v${i}`, kind: 'v', name, hue, clips: [] })), was = new Map();
    SCENES.forEach(([t, open], n) => {
        const to = SCENES[n + 1]?.[0] ?? LENGTH, now = new Map();
        for (const [p, where, sec, look = [0.5, 0.5, 1], other] of open) {
            const m = other ?? PLAYERS[p][3], long = F(lengths[m]), from = was.get(p), start = F(t);
            // One that was open slides from where it was; a new one opens from its middle.
            const [x, y, w, h] = where, small = [x + w / 2, y, 0, h];
            for (let at = start, src = F(sec); at < F(to);) {
                const len = Math.min(F(to) - at, long - src); tracks[p].clips.push({ id: `${p}.${n}.${at}`, media: m, start: at, in: src, len, box: where, look, ...(n && at === start ? { from: from ?? small, ease: F(0.4) } : {}), ...(n === 0 ? { fadeIn: F(2.5) } : {}), ...(n === SCENES.length - 1 && at + len === F(to) ? { fadeOut: F(3) } : {}) });
                at += len; src = 0;
            }
            now.set(p, where);
        }
        was.clear(); for (const [p, b] of now) was.set(p, b);
    });
    for (const [i, [name, hue, sound]] of PLAYERS.entries()) tracks.push({ id: `a${i}`, kind: 'a', name, hue, gain: 1, clips: [{ id: `s${i}`, media: sound, start: 0, in: 0, len: Math.min(F(LENGTH), F(lengths[sound])), fadeIn: F(0.5), fadeOut: F(1.5) }] });
    return { title: 'The Far Shore', fps, width: 1920, height: 1080, media, tracks };
}
export const FILES = { v: ['storm', 'watch', 'leaf', 'winter', 'map', 'turn'], a: PLAYERS.map((p) => p[2]) };
