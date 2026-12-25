// names.js — names for a country: a word for the thing itself, and a word for what it is, so that a name tells.
//
//   import { naming } from '/lib/atlas/names.js';
//   const N = naming({ seed: 3 });
//   N.river()                                   // 'Aldren'
//   N.place({ why: ['harbour'], river: 'Aldren', mouth: true })    // 'Aldrenmouth'
//   N.of('peak'), N.of('bay'), N.of('wood')     // 'Garrow Pike', 'Tessel Bay', 'Hollin Wood'
//
// No name is given twice. A place on a river may take the river's; the rest are made of `stems`, which a map may give.
const STEMS = 'Ald Ansel Arren Ash Bran Bryn Calder Carrow Cass Corrie Dael Darrow Dun Edder Ellis Esk Fallow Farrin Fenn Garrow Glas Hallin Harrow Hesk Hollin Ister Jory Keld Kerrin Lamber Lorn Lusk Marrin Merrow Morwen Nairn Ness Nether Orrin Oster Penn Perrin Quill Rosk Rowan Sallow Senn Skerrin Sorrel Stann Tamsel Tarrin Tessel Thorn Torr Ullin Varrow Wenn Withy Wren Yarrow Yelden'.split(' ');
const ENDS = {
    river: ['', 'en', 'el', 'a', 'er', 'ow'], mouth: ['mouth'], bridge: ['bridge', 'ford', 'bridge'], meeting: ['meet', 'water', 'forks'],
    harbour: ['haven', 'wick', 'port', 'strand', 'sand', 'quay'], high: ['fell', 'head', 'garth', 'croft', 'law'], low: ['ham', 'ton', 'field', 'by', 'stead', 'mere', 'worth', 'bury', 'ley'],
    peak: [' Pike', ' Horn', ' Fell', ' Crag', ' Top', ' Stone', ' Knott'], hill: [' Down', ' Hill', ' Law', ' Beacon', ' Rigg'], pass: [' Pass', ' Gap', ' Stair'], bay: [' Bay', ' Sands', ' Roads'], cape: [' Head', ' Point', ' Ness'], isle: ['ay', ' Isle', 'holm'], wood: [' Wood', ' Forest', ' Chase', 'shaw'], moor: [' Moor', ' Moss', ' Common', ' Heath'],
};
const FIRST = ['Great', 'Little', 'Upper', 'Nether', 'Old', 'New', 'North', 'South', 'Long', 'High'];

export function naming({ seed = 1, stems = STEMS } = {}) {
    let s = seed >>> 0; const dice = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const of = a => a[Math.floor(dice() * a.length)], given = new Set();
    // Two of the same letter where the parts meet are one; three never are.
    const join = (a, b) => b === 'ow' && /ow$/.test(a) ? a : /^[ ]/.test(b) || !b ? a + b : /[aeiouy]$/.test(a) && /^[aeiou]/.test(b) ? a.slice(0, -1) + b : a.at(-1).toLowerCase() === b[0] ? a + b.slice(1) : a + b;
    const once = make => { for (let i = 0; i < 400; i++) { let n = make(); if (i > 60) n = `${of(FIRST)} ${n}`; if (!given.has(n)) { given.add(n); return n; } } throw new Error('names.js: no name left that is not taken: give more stems'); };
    return {
        given, take(n) { given.add(n); return n; }, dice,
        of(kind) { if (!ENDS[kind]) throw new RangeError(`names.js: no kind '${kind}': there are ${Object.keys(ENDS).join(', ')}`); return once(() => join(of(stems), of(ENDS[kind]))); },
        river() { return this.of('river'); },
        place({ why = [], river = null, mouth = false, height = 100 } = {}) {
            if (river && mouth && !given.has(join(river, 'mouth'))) return this.take(join(river, 'mouth'));
            const kind = why.includes('harbour') ? 'harbour' : why.includes('meeting') && dice() < 0.3 ? 'meeting' : height > 450 ? 'high' : why.includes('river') && dice() < 0.45 ? 'bridge' : 'low';
            if (river && kind !== 'harbour' && dice() < 0.3) for (const e of ENDS[kind]) { const n = join(river, e); if (n.length < 14 && !given.has(n)) return this.take(n); }
            return once(() => join(of(stems), of(ENDS[kind])));
        },
    };
}
