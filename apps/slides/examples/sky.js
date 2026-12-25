// sky.js — an example deck: why the sky is blue. Its charts are worked out here,
// by the same formula as is on its slide with code.

import { newDeck, newSlide } from '/lib/deck/index.js';
import { fromMarkdown } from '/lib/prose/index.js';

const CODE = `// The part of light of a wavelength (in micrometres)
// that comes through the air without being scattered
function transmitted(wave, airMass) {
    const thick = 0.008569 * wave ** -4
        * (1 + 0.0113 * wave ** -2 + 0.00013 * wave ** -4);
    return Math.exp(-thick * airMass);
}

transmitted(0.45, 1);     // blue at noon        0.80
transmitted(0.45, 38);    // blue at sunset      0.0002
transmitted(0.70, 38);    // red at sunset       0.25`;

function transmitted(wave, airMass) {
    const thick = 0.008569 * wave ** -4 * (1 + 0.0113 * wave ** -2 + 0.00013 * wave ** -4);
    return Math.exp(-thick * airMass);
}

const WAVES = Array.from({ length: 31 }, (_, i) => 400 + i * 10);
const md = (s) => fromMarkdown(s).toJSON();
const withFormula = (doc, latex) => ({ ...doc, children: [...doc.children, { type: 'formula', attrs: { latex } }] });

export default function sky() {
    const deck = { ...newDeck('Night'), title: 'Why the sky is blue', author: 'Slides', minutes: 10 };
    const slide = (layout, say, notes, items = [], more = {}) => {
        const s = newSlide(deck, layout, say);
        return { ...s, notes, transition: 'fade', items: [...s.items, ...items], ...more };
    };
    const scattered = WAVES.map((nm) => `${nm},${((550 / nm) ** 4).toFixed(3)}`), through = [];
    for (const nm of WAVES) through.push(`${nm},noon,${(100 * transmitted(nm / 1000, 1)).toFixed(2)}`, `${nm},sunset,${(100 * transmitted(nm / 1000, 38)).toFixed(3)}`);
    return {
        ...deck, slides: [
            slide('Title', { title: 'Why the sky is blue', text: 'And why the evening is not' }, 'Ask first: who has an answer? The one about the sea being mirrored comes up nearly every time. Leave it standing until the third slide.', [], { transition: undefined }),
            slide('Statement', { title: 'Air scatters blue light about six times as strongly as red' }, 'That is all of it. The rest of the talk is where the six comes from, and what follows from it.'),
            slide('Text and object', {
                title: 'Small things scatter short waves',
                text: withFormula(md('- Sunlight is all colours at once\n- A molecule is over a thousand times smaller than a wave of it\n- So small a thing scatters by the fourth power:'), 'I \\propto \\frac{1}{\\lambda^4}'),
            }, 'Rayleigh worked this out in 1871. Take 450 for blue and 700 for red: 700 over 450 is 1.56, and that to the fourth is 5.9.', [
                { id: 'chart', kind: 'figure', role: 'object', data: ['nm,strength', ...scattered].join('\n'), spec: { x: { value: 'nm', label: 'Wavelength (nm)' }, y: { value: 'strength', label: 'Scattering, green (550 nm) = 1', zero: true }, mark: 'line' }, alt: 'Scattering against wavelength: 3.6 at 400 nanometres, 1 at 550, 0.4 at 700' },
            ], { builds: [{ id: 'text', how: 'fade', by: 'part' }] }),
            slide('Object', { title: 'What becomes of the light' }, 'Look away from the sun and what you see is only what was scattered: that is the blue. Look at where the sun is and the rest arrives, a little yellow for what it has lost.', [
                { id: 'ways', kind: 'diagram', role: 'object', text: 'sun: Sun\nair: Air\neye: Your eye, looking up\nground: The ground\nsun -> air: all colours\nair -> eye: mostly blue\nair -> ground: the rest', options: { direction: 'right' } },
            ]),
            slide('Title and text', { title: 'Violet is shorter still. Why is the sky not violet?', text: md('- The sun sends less violet than blue\n- High air takes some of it away before it reaches us\n- Our eyes hardly see it: they are some ten times better at blue') }, 'The question somebody always asks. If nobody does, ask it.', [], { builds: [{ id: 'text', how: 'rise', by: 'part' }] }),
            slide('Text and object', { title: 'In the evening the way is longer', text: md('- At noon light crosses the air once\n- At sunset it crosses 38 times as much\n- Of blue nothing is left; of red a quarter') }, 'The colour of the sunset is what everybody to the west of you has not taken out: their sky was blue with it.', [
                { id: 'chart', kind: 'figure', role: 'object', data: ['nm,when,through', ...through].join('\n'), spec: { x: { value: 'nm', label: 'Wavelength (nm)' }, y: { value: 'through', label: 'Light that comes through (%)', zero: true }, color: { value: 'when', label: 'When' }, mark: 'line' }, alt: 'Light that comes through the air: at noon 70 percent of violet to 96 of red, at sunset nothing below 500 nanometres and 25 percent at 700' },
            ]),
            slide('Object', { title: 'All of it, in six lines' }, 'The two small terms are for the air not being quite as simple as the fourth power. The 38 is how much more air there is towards the horizon than straight up.', [
                { id: 'code', kind: 'code', role: 'object', language: 'javascript', text: CODE, look: { size: 18 }, focus: ['3', '4-5', '6', '9-11'] },
            ], { builds: [{ id: 'code', how: 'appear', by: 'part' }] }),
            slide('Text and object', { title: 'See it in a glass', text: md('1. A tall glass of water\n2. A few drops of milk\n3. A white torch behind it, in the dark') }, 'Bring the glass. The fat in milk is larger than a molecule, so the blue is weaker than the sky\'s, but it is there. Two drops at first: too many and it is only white.', [
                { id: 'glass', kind: 'diagram', role: 'object', text: 'torch: Torch\nglass: Water and a little milk\nside: From the side: bluish\nend: From the end: orange\ntorch -> glass\nglass -> side\nglass -> end', options: { direction: 'right' } },
            ]),
        ],
    };
}
