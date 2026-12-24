// Hearth, made into a font: the letters given their room, their company, their marks.
//
//   import { build } from '/lib/type/hearth/build.js';
//   document.fonts.add(new FontFace('Hearth', build().file));
//
// Hearth-Regular.ttf beside this is its result, for a page that only wants the font.
import { bounds } from '/lib/type/pen.js';
import { kernPairs, space } from '/lib/type/space.js';
import { makeFont } from '/lib/type/font.js';
import { ASC, CAP, DESC, drawn, X } from './letters.js';

const ROOM = { small: { zone: [0, X], white: 84, deep: 130 }, cap: { zone: [0, CAP], white: 100, deep: 150 }, point: { zone: [0, X], white: 70, deep: 90 } };
const FIGURE = 540;

export function build() {
    const list = drawn(), by = {};
    for (const g of list) {
        if (g.kind === 'mark') { g.advance = 0; by[g.name] = g; continue; }
        const b = bounds(g); let left, right;
        if (g.kind === 'figure') { left = (FIGURE - (b[2] - b[0])) / 2 - b[0]; right = b[2] + (FIGURE - (b[2] - b[0])) / 2; }
        else { const r = ROOM[g.kind], zone = g.kind !== 'point' || (b[1] < X * 0.6 && b[3] > X * 0.8) ? r.zone : [b[1], b[3]]; ({ left, right } = space(g, { ...r, zone })); if (g.kind === 'point') { left = Math.max(left, 46 - b[0]); right = Math.max(right, b[2] + 46); } }
        g.contours = g.contours.map((c) => c.map(([x, y]) => [x + left, y])); g.advance = Math.round(left + right); by[g.name] = g;
    }
    // A letter with its marks, wherever Unicode says one is made so.
    const byCode = new Map(list.flatMap((g) => g.codes.map((c) => [c, g]))), glyphs = [...list];
    for (let code = 0xc0; code < 0x1f00; code++) {
        if (byCode.has(code) || (code > 0x24f && code < 0x1e00)) continue;
        const [first, ...on] = String.fromCodePoint(code).normalize('NFD');
        if (!on.length || !on.every((m) => byCode.has(m.codePointAt(0)))) continue;
        let g = byCode.get(first.codePointAt(0)); if (!g || g.kind === 'mark') continue;
        if ((first === 'i' || first === 'j') && on.some((m) => m.codePointAt(0) < 0x323 && m !== '\u031b')) g = first === 'i' ? by.dotlessi : by.dotlessj;
        // Over the middle of what is up there, not of the whole letter.
        const about = (from, to) => { let a = Infinity, z = -Infinity; for (const c of g.contours) for (const [x, y] of c) if (y >= from && y <= to) { a = Math.min(a, x); z = Math.max(z, x); } return z < a ? g.advance / 2 : (a + z) / 2; };
        const b = bounds(g), tall = g.kind === 'cap', high = tall ? CAP : Math.max(X, 'bdfhklt'.includes(first) ? b[3] : X);
        let up = high + (tall ? 30 : 52), down = Math.min(0, 'gjpqy'.includes(first) ? DESC : 0);
        const parts = [{ of: g.name }]; let name = g.name;
        for (const m of on) {
            const k = by['mark' + m.codePointAt(0).toString(16)], c = m.codePointAt(0); name += '.' + c.toString(16);
            if (c === 0x31b) { parts.push({ of: k.name, x: b[2] - 24, y: high - 50 }); continue; }
            if (c === 0x327 || c === 0x328) { parts.push({ of: k.name, x: c === 0x328 && !'oOq'.includes(first) ? b[2] - 74 : about(-20, 60), y: 0 }); continue; }
            if (c >= 0x323) { parts.push({ of: k.name, x: about(down - 20, down + 60), y: down }); continue; }
            // A caron beside a tall letter is an apostrophe.
            if (c === 0x30c && 'dltL'.includes(first)) { parts.push({ of: 'quoteright', x: b[2] - 60 - (first === 'L' ? 150 : 0), y: first === 't' ? 60 : 40 }); continue; }
            const at = 'bdhkl'.includes(first) ? about(ASC - 60, ASC + 10) : about(high - (tall ? 40 : 60), high + 20);
            parts.push({ of: k.name, x: at, y: up }); up += c === 0x304 ? 110 : 170;
        }
        glyphs.push({ name, codes: [code], advance: g.advance + (on.includes('\u031b') ? 40 : 0), parts, like: g.name });
    }
    const letters = list.filter((g) => g.kind === 'small' || g.kind === 'cap'), points = ['period', 'comma', 'quoteright', 'quoteleft', 'quotedblright', 'quotedblleft', 'hyphen', 'endash', 'colon', 'semicolon', 'question', 'exclam', 'parenright', 'parenleft'].map((n) => by[n]);
    // (Beside a capital an eye goes in further: under a T, along an A.)
    const small = letters.filter((g) => g.kind === 'small'), caps = letters.filter((g) => g.kind === 'cap'), rule = { deep: 130, near: 24 };
    const pairs = [
        ...kernPairs(small, small, { ...rule, zoneOf: () => [0, X], even: 2 * ROOM.small.white, trust: 0.5 }),
        ...kernPairs(caps, small, { ...rule, deep: 210, near: 34, zoneOf: () => [0, X], even: ROOM.cap.white + ROOM.small.white, trust: 0.7 }),
        ...kernPairs(caps, caps, { ...rule, deep: 180, near: 58, zoneOf: () => [0, CAP], even: 2 * ROOM.cap.white, trust: 0.55 }),
        ...kernPairs(letters, points, { ...rule, zoneOf: (a, b) => { const e = bounds(b); return [Math.max(0, e[1]), Math.min(CAP, e[3])]; }, even: 150, trust: 0.6, near: 34 }),
        ...kernPairs(points, letters, { ...rule, zoneOf: (a) => { const e = bounds(a); return [Math.max(0, e[1]), Math.min(CAP, e[3])]; }, even: 150, trust: 0.6, near: 34 }),
    ];
    return { glyphs, pairs, file: makeFont({ family: 'Hearth', style: 'Regular', weight: 400, unitsPerEm: 1000, ascent: 950, descent: -270, xHeight: X, capHeight: CAP, glyphs: [{ name: 'space', codes: [32, 160], advance: 246, contours: [] }, ...glyphs], pairs }) };
}
