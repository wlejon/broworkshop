// moods.js — a limited palette for the feeling of a picture: few pigments, and every colour drawn toward two or three.
//
//   const mood = moodFor(readScene('A boy waits by the river in the fog'));          // 'mist'
//   const see = seenIn(mood);   see('#5f7a5c')                                       // that green as the mood has it, '#rrggbb'
//   p.tune(see);                                                                    // and so for all that is mixed from now on
//
// A colour keeps its place among the others: what was lighter stays lighter, and what was red is still the reddest thing there.
import { colorOf, labOf } from '/lib/paint/palette.js';

/**
 * `keys` are the hues colours are drawn to, each to the nearest, by `pull` (0 not at all, 1 wholly); `rich` how strong they are after; `light` and `dark`
 * tint the lights and the shadows by `tint`; `low` and `high` are where black and white go. `pigments` are what it is mixed from, and
 * `edge` the paint and how much of it that quiets the page away from who is looked at. `suits` says which scenes ask for it, the first that does being taken.
 */
export const MOODS = {
    mist: { says: 'grey blue and a little ochre, everything close in value but what is near', suits: (s) => s.weather === 'fog', keys: ['#8fa3b0', '#b39a78', '#b0503c'], pull: 0.6, rich: 0.72, light: '#e4e6e0', dark: '#46566a', tint: 0.2, low: 0.08, high: 0.97, pigments: ['ochre', 'crimson', 'ultramarine', 'burntSienna', 'umber', 'white'], edge: [{ ultramarine: 0.7, umber: 0.5 }, 0.07] },
    rain: { says: 'slate and wet umber, with one warm red', suits: (s) => s.weather === 'rain' && !s.snow, keys: ['#6d8496', '#8f7a62', '#c0452f'], pull: 0.55, rich: 0.88, light: '#cfd9dc', dark: '#27364c', tint: 0.22, low: 0, high: 0.94, pigments: ['ochre', 'vermilion', 'ultramarine', 'burntSienna', 'umber', 'white'], edge: [{ ultramarine: 1, umber: 0.6 }, 0.15] },
    'snow light': { says: 'blue snow, and the gold of a lamp', suits: (s) => s.snow && ['night', 'dusk'].includes(s.hour), keys: ['#4f6ea6', '#e6ab52', '#c0452f'], pull: 0.6, rich: 1.08, light: '#f3dfb4', dark: '#1b2a58', tint: 0.2, low: 0, high: 1, pigments: ['ochre', 'vermilion', 'ultramarine', 'burntSienna', 'viridian', 'white'], edge: [{ ultramarine: 1.1, burntSienna: 0.4 }, 0.18] },
    'white day': { says: 'pale blue and cream, and few darks', suits: (s) => s.snow || (s.season === 'winter' && s.weather === 'fair' && !['night', 'dusk'].includes(s.hour)), keys: ['#8eaac4', '#d0ab7c', '#b8483a'], pull: 0.55, rich: 0.85, light: '#f6efe0', dark: '#46577c', tint: 0.18, low: 0.03, high: 1, pigments: ['ochre', 'vermilion', 'ultramarine', 'burntSienna', 'umber', 'white'], edge: [{ ultramarine: 0.8, burntSienna: 0.3 }, 0.09] },
    lamplight: { says: 'gold and brown, going off into a dark red shade', suits: (s) => s.lamplit || (s.hour === 'night' && ROOMS.includes(s.place)), keys: ['#d99a45', '#a8482f', '#55657c'], pull: 0.55, rich: 1.05, light: '#ffe0a0', dark: '#3a1f22', tint: 0.24, low: 0, high: 0.98, pigments: ['ochre', 'vermilion', 'ultramarine', 'burntSienna', 'umber', 'white'], edge: [{ burntSienna: 0.8, ultramarine: 0.8 }, 0.2] },
    ember: { says: 'orange going over into violet', suits: (s) => s.hour === 'dusk' && s.weather === 'fair', keys: ['#e8914e', '#6a5f9a', '#b8485a'], pull: 0.6, rich: 1.08, light: '#ffcf96', dark: '#33305e', tint: 0.24, low: 0, high: 0.97, pigments: ['ochre', 'vermilion', 'crimson', 'ultramarine', 'burntSienna', 'white'], edge: [{ ultramarine: 0.9, crimson: 0.35 }, 0.17] },
    moonlight: { says: 'deep blue and blue green, windows of gold', suits: (s) => s.hour === 'night', keys: ['#3f5f98', '#3f7f86', '#e6b260'], pull: 0.55, rich: 1, light: '#dfe3d6', dark: '#152046', tint: 0.22, low: 0, high: 0.96, pigments: ['ochre', 'vermilion', 'ultramarine', 'viridian', 'burntSienna', 'white'], edge: [{ ultramarine: 1.1, umber: 0.4 }, 0.17] },
    russet: { says: 'rust, gold and a grey blue', suits: (s) => s.season === 'autumn' && s.weather === 'fair', keys: ['#c8762f', '#d9ad4a', '#6f8a9c'], pull: 0.55, rich: 1.04, light: '#f8e2b0', dark: '#46304a', tint: 0.16, low: 0, high: 0.98, pigments: ['ochre', 'vermilion', 'ultramarine', 'burntSienna', 'umber', 'white'], edge: [{ burntSienna: 0.7, ultramarine: 0.7 }, 0.13] },
    'young green': { says: 'yellow green, rose and a clear pale sky', suits: (s) => ['spring', 'blossom'].includes(s.season) && s.weather === 'fair', keys: ['#93ad4e', '#d88a96', '#7fa8c6'], pull: 0.45, rich: 1.02, light: '#fdf3d6', dark: '#4a567a', tint: 0.14, low: 0.03, high: 1, pigments: ['ochre', 'crimson', 'vermilion', 'ultramarine', 'viridian', 'white'], edge: [{ ultramarine: 0.7, burntSienna: 0.5 }, 0.1] },
    'grey day': { says: 'soft greys, warm and cool, and earth', suits: (s) => s.weather === 'grey', keys: ['#8c99a2', '#a68a68', '#a84c3a'], pull: 0.55, rich: 0.82, light: '#e6e2d6', dark: '#3f4656', tint: 0.16, low: 0.02, high: 0.96, pigments: ['ochre', 'vermilion', 'ultramarine', 'burntSienna', 'umber', 'white'], edge: [{ ultramarine: 0.7, umber: 0.6 }, 0.12] },
    'first light': { says: 'pale gold and a thin blue', suits: (s) => s.hour === 'morning', keys: ['#e0b468', '#7f9fbe', '#c8604a'], pull: 0.5, rich: 0.96, light: '#fff0cc', dark: '#4a527c', tint: 0.18, low: 0.03, high: 1, pigments: ['ochre', 'vermilion', 'ultramarine', 'viridian', 'burntSienna', 'white'], edge: [{ ultramarine: 0.8, burntSienna: 0.5 }, 0.12] },
    'high noon': { says: 'clear colours, short shadows', suits: (s) => s.hour === 'noon', keys: ['#d8b060', '#5f96b8', '#c85640', '#7d9a50'], pull: 0.35, rich: 1.05, light: '#fff8e4', dark: '#3f4c78', tint: 0.1, low: 0, high: 1, pigments: ['ochre', 'vermilion', 'ultramarine', 'viridian', 'burntSienna', 'white'], edge: [{ ultramarine: 0.8, burntSienna: 0.5 }, 0.1] },
    'long afternoon': { says: 'honey, olive and a violet shade', suits: () => true, keys: ['#dba750', '#8a9450', '#77749c', '#bf5638'], pull: 0.45, rich: 1.02, light: '#ffebbe', dark: '#453f68', tint: 0.16, low: 0, high: 0.99, pigments: ['ochre', 'vermilion', 'ultramarine', 'viridian', 'burntSienna', 'white'], edge: [{ ultramarine: 0.8, burntSienna: 0.6 }, 0.13] },
};
const ROOMS = ['cafe', 'kitchen', 'workshop', 'library', 'church'];

/** A mood by its name; an unknown one is refused with those there are. */
export function moodOf(name) {
    if (!MOODS[name]) throw new TypeError(`no mood '${name}'; there are ${Object.keys(MOODS).join(', ')}`);
    return MOODS[name];
}
/** The name of the mood a scene (readScene() of sentence.js) asks for. */
export const moodFor = (scene) => Object.keys(MOODS).find((name) => MOODS[name].suits(scene));

/** Colours as a mood has them: (colour) => '#rrggbb'. */
export function seenIn(name) {
    const m = moodOf(name), known = new Map(), way = m.keys.map((c) => { const [, a, b] = labOf(c), l = Math.hypot(a, b) || 1; return [a / l, b / l]; }), [, da, db] = labOf(m.dark), [, la, lb] = labOf(m.light);
    return (color) => {
        const key = String(color);
        if (!known.has(key)) {
            const [L, a, b] = labOf(color), [ka, kb] = way.reduce((best, k) => (k[0] * a + k[1] * b > best[0] * a + best[1] * b ? k : best)), along = Math.max(0, ka * a + kb * b), t = m.tint, drawn = (v, k) => (v * (1 - m.pull) + k * along * m.pull) * m.rich;
            known.set(key, colorOf([m.low + (m.high - m.low) * L, drawn(a, ka) * (1 - t) + (da * (1 - L) + la * L) * t, drawn(b, kb) * (1 - t) + (db * (1 - L) + lb * L) * t]));
        }
        return known.get(key);
    };
}
