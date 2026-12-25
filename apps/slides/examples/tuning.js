// tuning.js — an example deck: why a piano has twelve notes and none of its
// intervals but the octave is quite pure. The numbers are worked out here.

import { newDeck, newSlide, words } from '/lib/deck/index.js';
import { fromMarkdown } from '/lib/prose/index.js';

const cents = (ratio) => 1200 * Math.log2(ratio);
const PURE = [['Fifth', 3, 2, 7], ['Fourth', 4, 3, 5], ['Major third', 5, 4, 4], ['Minor third', 6, 5, 3], ['Major sixth', 5, 3, 9], ['Minor sixth', 8, 5, 8]];
const COMMA = cents(1.5 ** 12 / 2 ** 7);
const md = (s) => fromMarkdown(s).toJSON();
const signed = (v) => `${v > 0 ? '+' : '\u2212'}${Math.abs(v).toFixed(1)}`;

const CODE = `let note = 1;
for (let i = 0; i < 12; i++) {
    note *= 3 / 2;            // up a fifth
    if (note >= 2) note /= 2; // back into the octave
}
note;                         // 1.0136, not 1

1200 * Math.log2(note);       // 23.46 cents too high`;

export default function tuning() {
    const deck = { ...newDeck('Sand'), title: 'Twelve notes', author: 'Slides', minutes: 12 };
    const slide = (layout, say, notes, items = [], more = {}) => {
        const s = newSlide(deck, layout, say);
        return { ...s, notes, items: [...s.items, ...items], ...more };
    };
    const box = (id, x, w, text, fill) => ({ id, kind: 'shape', shape: 'roundRect', x, y: 300, w, h: 120, fill, doc: words(text), look: { size: 26, bold: true } });
    const off = PURE.map(([name, a, b, steps]) => [name, 100 * steps - cents(a / b)]).sort((p, q) => q[1] - p[1]);
    const table = ['| Interval | Pure | Cents | On a piano |', '| --- | --- | --- | --- |', ...PURE.map(([name, a, b, steps]) => `| ${name} | ${a} : ${b} | ${cents(a / b).toFixed(1)} | ${100 * steps} |`)].join('\n');
    return {
        ...deck, slides: [
            slide('Title', { title: 'Twelve notes', text: 'Why no piano is in tune, and why it does not matter' }, 'Play a fifth and a major third on the piano before the first word. Say nothing about them yet.'),
            slide('Title only', { title: 'Notes agree in small whole numbers' }, 'An octave is twice as fast. A fifth is three swings to two: every second swing of the one meets every third of the other, and the ear hears one thing.', [
                box('octave', 80, 340, 'Octave 2 : 1', 'accent'), box('fifth', 470, 340, 'Fifth 3 : 2', 'second'), box('third', 860, 340, 'Third 5 : 4', 'soft'),
            ], { builds: [{ id: 'octave', how: 'fade' }, { id: 'fifth', how: 'fade' }, { id: 'third', how: 'fade' }] }),
            slide('Title only', { title: 'So go up in fifths, and see where they lead' }, 'The fifth stays from the slide before. From it alone nearly all music has made its notes.', [
                { ...box('fifth', 470, 340, 'Fifth 3 : 2', 'second'), y: 180 },
                { id: 'says', kind: 'text', x: 240, y: 360, w: 800, h: 180, look: { size: 26, align: 'center' }, doc: words('Twelve fifths up are almost seven octaves up:\nthe circle almost closes') },
            ], { transition: 'move' }),
            slide('Text and object', { title: 'The circle of fifths', text: md('- Each arrow is a fifth up\n- After twelve you are at C again\n- **Almost**') }, 'Go round it once at the piano. On the piano it closes. That is the trick this talk is about.', [
                { id: 'circle', kind: 'diagram', role: 'object', text: 'C -> G -> D -> A -> E -> B -> F\u266f -> C\u266f -> G\u266f -> D\u266f -> A\u266f -> F -> C', options: { layout: 'circle', size: 20 }, alt: 'Twelve notes in a circle, each a fifth above the one before: C G D A E B F sharp C sharp G sharp D sharp A sharp F, and C again' },
            ]),
            slide('Object', { title: 'It misses by a quarter of a semitone' }, 'Three to the twelfth is odd and two to the nineteenth is even, so they can never be the same: no number of pure fifths ever makes octaves.', [
                { id: 'code', kind: 'code', role: 'object', language: 'javascript', text: CODE, look: { size: 20 }, focus: ['1-5', '6', '8'] },
            ], { builds: [{ id: 'code', how: 'appear', by: 'part' }] }),
            slide('Statement', { title: `The gap is ${COMMA.toFixed(2)} cents. It has to go somewhere.` }, 'For two thousand years the question was only where. Put it all in one fifth and that one howls: it was called the wolf.'),
            slide('Text and object', { title: 'A piano shares it out', text: md('- Every fifth is 2 cents too narrow: nobody hears it\n- The thirds pay for it, with 14 to 16') }, 'A semitone is 100 cents. Now play the third again, and let them listen for the slow beating.', [
                { id: 'chart', kind: 'figure', role: 'object', data: ['interval,cents', ...off.map(([name, v]) => `${name},${v.toFixed(2)}`)].join('\n'), spec: { x: { value: 'cents', label: 'Cents away from pure' }, y: { value: 'interval', label: 'Interval' }, mark: 'bar' }, alt: `How far the piano's intervals are from pure, in cents: ${off.map(([name, v]) => `${name.toLowerCase()} ${signed(v)}`).join(', ')}` },
            ]),
            slide('Title and text', { title: 'Pure, and as the piano has it', text: md(table) }, 'Leave this one standing for the questions.'),
            slide('Statement', { title: 'Every key equally wrong, so every key can be used' }, 'Play the first bars of something in C, and again in F sharp. That is what the cents have bought.'),
        ],
    };
}
