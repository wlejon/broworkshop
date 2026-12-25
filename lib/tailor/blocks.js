// lib/tailor/blocks.js — the patterns there are, what can be said of each in numbers, and how plain
// words become those numbers: 'knee length, looser, long sleeves, without pockets, in linen'.

import { body as bodyOf, FABRICS, fabricOf, FITS } from './measures.js';
import { Pattern } from './piece.js';
import { DARTS } from './darts.js';
import { jacket } from './jacket.js';
import { skirt } from './skirts.js';
import { apron, curtain, cushion, hat, tote } from './things.js';
import { dress, shirt, tshirt } from './tops.js';
import { trousers } from './trousers.js';

const knee = (b) => b.outseam - b.kneeHeight, small = (b) => b.kind === 'child';
/** `start`: what is taken when nothing is said, for a body. `needs`: false when it is made for no body. */
export const BLOCKS = {
    skirt: { make: skirt, fabric: 'cotton poplin', start: (b) => ({ shape: 'a-line', length: knee(b), flare: small(b) ? 4 : 6, fullness: 2, hem: 4, zip: small(b) ? 14 : 20, pockets: false }) },
    'T-shirt': { make: tshirt, fabric: 'jersey', start: (b) => ({ length: b.back + b.hipDepth + (small(b) ? 2 : 4), sleeves: 'short', neckline: 'round', depth: 0, band: small(b) ? 1.5 : 2, hem: 2.5, pockets: false }) },
    shirt: { make: shirt, fabric: 'cotton poplin', start: (b) => ({ length: b.back + b.hipDepth + (small(b) ? 4 : 9), sleeves: 'long', collar: 'pointed', hem: 1.5, pockets: true }) },
    dress: { make: dress, fabric: 'viscose', start: (b) => ({ length: knee(b), skirt: 'a-line', flare: small(b) ? 6 : 9, fullness: 1.8, sleeves: 'none', neckline: 'round', depth: 0, dart: b.kind === 'woman' ? 'side' : 'none', hem: 4, zip: null, pockets: false }) },
    jacket: { make: jacket, fabric: 'wool flannel', start: (b) => ({ length: b.back + b.hipDepth + (small(b) ? 4 : 7), sleeves: 'long', collar: 'stand', hem: small(b) ? 3 : 4, pockets: true }) },
    trousers: { make: trousers, fabric: 'twill', start: (b) => ({ length: b.outseam - (small(b) ? 2 : 3), leg: 'straight', waist: small(b) ? 'elastic' : 'band', elastic: small(b) ? 2 : 3, zip: small(b) ? 12 : 18, hem: small(b) ? 3 : 4, fly: true, pockets: true }) },
    apron: { make: apron, fabric: 'linen', start: (b) => ({ length: knee(b) - 3, bib: true, hem: 4, pockets: true }) },
    'tote bag': { make: tote, fabric: 'canvas', needs: false, start: () => ({ width: 36, height: 40, depth: 10, handle: 62, hem: 4 }) },
    cushion: { make: cushion, fabric: 'linen', needs: false, start: () => ({ width: 45, height: null, snug: 1.5 }) },
    'baby hat': { make: hat, fabric: 'jersey', start: () => ({ cuff: 3 }) },
    curtain: { make: curtain, fabric: 'curtain linen', needs: false, start: () => ({ width: 160, length: 220, fullness: 2, panels: 2, hem: 10 }) },
};
const SAID = { skirt: 'the skirt', shape: 'the shape', length: 'the length', sleeves: 'sleeves', pockets: 'pockets', neckline: 'a neckline', collar: 'a collar', leg: 'legs', waist: 'a waist to choose', bib: 'a bib', fullness: 'gathers', cuff: 'an edge to fold up', depth: 'a depth', width: 'a width', height: 'a height', hem: 'a hem to choose', zip: 'a zip', flare: 'flare', dart: 'darts to move', fly: 'a fly', handle: 'handles', panels: 'panels' };
const N = '(\\d+(?:[.,]\\d+)?)', num = (s) => parseFloat(s.replace(',', '.'));
// Said longest first, so that a part of a phrase is not taken for another. `w`: { o, b, fit(), block }.
const RULES = [
    [`${N} ?cm (longer|shorter) sleeves?`, 'sleeves', (m, w) => { const from = typeof w.o.sleeves === 'number' ? w.o.sleeves : { none: 0, short: 0.37, elbow: 0.56, long: 1 }[w.o.sleeves] * w.b.arm; w.o.sleeves = from + num(m[1]) * (m[2] === 'longer' ? 1 : -1); }],
    [`sleeves? of ${N} ?cm`, 'sleeves', (m, w) => { w.o.sleeves = num(m[1]); }],
    ['(?:no|without|with no) sleeves|sleeveless', 'sleeves', (m, w) => { w.o.sleeves = 'none'; }],
    ['(short|long|elbow)(?:[- ]length)? ?sleeves?d?', 'sleeves', (m, w) => { w.o.sleeves = m[1]; }],
    [`(?:a )?hem of ${N} ?cm|${N} ?cm hem`, 'hem', (m, w) => { w.o.hem = num(m[1] || m[2]); }],
    [`handles? of ${N} ?cm|${N} ?cm handles?`, 'handle', (m, w) => { w.o.handle = num(m[1] || m[2]); }],
    [`${N} ?cm (longer|shorter)`, 'length', (m, w) => { w.o.length += num(m[1]) * (m[2] === 'longer' ? 1 : -1); }],
    [`${N} ?cm long`, 'length', (m, w) => { w.o.length = num(m[1]); }],
    [`${N} ?cm wide`, 'width', (m, w) => { w.o.width = num(m[1]); }],
    [`${N} ?cm high`, 'height', (m, w) => { w.o.height = num(m[1]); }],
    [`${N} ?cm deep`, 'depth', (m, w) => { w.o.depth = num(m[1]); }],
    [`zip of ${N} ?cm`, 'zip', (m, w) => { w.o.zip = num(m[1]); }],
    ['(?:no|without)(?: a)? zip', 'zip', (m, w) => { w.o.zip = 0; }],
    ['half[- ]circle', ['shape'], (m, w) => { w.o.shape = 'half circle'; }],
    ['(?:full )?circle', ['shape'], (m, w) => { w.o.shape = 'circle'; }],
    ['a[- ]line', ['shape', 'skirt'], (m, w, k) => { w.o[k] = 'a-line'; }],
    ['gathered(?: skirt)?', ['shape', 'skirt'], (m, w, k) => { w.o[k] = 'gathered'; }],
    ['(wide|narrow|straight)(?:[- ]legs?| trouser legs?)', 'leg', (m, w) => { w.o.leg = m[1]; }],
    ['straight', ['shape', 'leg'], (m, w, k) => { w.o[k] = 'straight'; }],
    ['mini|above the knee', 'length', (m, w) => { w.o.length = Math.max(w.b.hipDepth + 12, knee(w.b) - 0.09 * w.b.height); }],
    ['knee[- ]length|to the knees?|shorts', 'length', (m, w) => { w.o.length = knee(w.b) - (w.block === 'trousers' ? 3 : -1); }],
    ['calf[- ]length|midi|to the calf', 'length', (m, w) => { w.o.length = w.b.outseam - 0.6 * w.b.kneeHeight; }],
    ['ankle[- ]length|maxi|to the ankles?', 'length', (m, w) => { w.o.length = w.b.outseam - 0.06 * w.b.height; }],
    ['(?:much |a lot )?(looser|closer|tighter)', null, (m, w) => { w.fit = FITS[Math.max(0, Math.min(2, FITS.indexOf(w.fit) + (m[1] === 'looser' ? 1 : -1)))]; }],
    ['loose(?:[- ]fitting)?|roomy|oversized', null, (m, w) => { w.fit = 'loose'; }],
    ['close(?:[- ]fitting)?|slim|tight|fitted', null, (m, w) => { w.fit = 'close'; }],
    ['easy(?:[- ]fitting)?|comfortable', null, (m, w) => { w.fit = 'easy'; }],
    ['v[- ]neck(?:line)?', 'neckline', (m, w) => { w.o.neckline = 'v'; }],
    ['(round|boat)[- ]neck(?:line)?', 'neckline', (m, w) => { w.o.neckline = m[1]; }],
    ['(deeper|higher) neck(?:line)?', 'neckline', (m, w) => { w.o.depth += m[1] === 'deeper' ? 2.5 : -1.5; }],
    ['(round|pointed|stand)(?:ed|ing)? collar', 'collar', (m, w) => { w.o.collar = m[1]; }],
    ['(?:no|without)(?: a| the)? collar|collarless', 'collar', (m, w) => { w.o.collar = 'none'; }],
    // The dart of the bust, by where it is to go.
    [`(?:(?:the )?(?:bust )?darts? )?(?:moved |put |let out |turned )?(?:at|to|into|from|in) the (${Object.keys(DARTS).join('|')})s?`, 'dart', (m, w) => { w.o.dart = m[1]; }],
    ['(side|shoulder|armhole|waist) darts?', 'dart', (m, w) => { w.o.dart = m[1]; }],
    ['(?:no|without)(?: the)? darts?', 'dart', (m, w) => { w.o.dart = 'hem'; }],
    ['(?:side|slanted|slant|hip|front) pockets?', 'pockets', (m, w) => { w.o.pockets = 'side'; }],
    ['(?:back|patch) pockets?', 'pockets', (m, w) => { w.o.pockets = 'patch'; }],
    ['all pockets', 'pockets', (m, w) => { w.o.pockets = true; }],
    ['(?:no|without)(?: a| the)? fly', 'fly', (m, w) => { w.o.fly = false; }],
    ['(?:with )?(?:a )?fly', 'fly', (m, w) => { w.o.fly = true; }],
    ['elastic(?:ated)?(?: waist)?', 'waist', (m, w) => { w.o.waist = 'elastic'; }],
    ['waistband(?: and zip)?', 'waist', (m, w) => { w.o.waist = 'band'; }],
    ['fuller|more gathers', 'fullness', (m, w) => { w.o.fullness += 0.5; }],
    ['less full|fewer gathers', 'fullness', (m, w) => { w.o.fullness = Math.max(1.2, w.o.fullness - 0.5); }],
    ['more flare|more flared', 'flare', (m, w) => { w.o.flare += 4; }],
    ['less flare|less flared', 'flare', (m, w) => { w.o.flare = Math.max(0, w.o.flare - 4); }],
    ['(?:no|without|with no)(?: a| the)? pockets?', 'pockets', (m, w) => { w.o.pockets = false; }],
    ['(?:with )?pockets?', 'pockets', (m, w) => { w.o.pockets = true; }],
    ['(?:no|without)(?: a| the)? bib', 'bib', (m, w) => { w.o.bib = false; }],
    ['(?:no|without)(?: a| the)? (?:cuff|folded edge)', 'cuff', (m, w) => { w.o.cuff = 0; }],
    [`(?:one|1) (?:curtain|panel)`, 'panels', (m, w) => { w.o.panels = 1; }],
];
const FILL = /\b(?:and|with|a|an|the|but|please|it|make|is|to be|in|of|for|very|skirt|dress|shirt|t-shirt|tee|jacket|trousers|pants|apron|bag|tote|cushion|curtains?|hat|baby|one)\b|[.,;:!]/g;

/** Words taken into options: gives { options, fit, fabric }. What is not understood is an error that says what is. */
export function changed(block, b, { options, fit, fabric }, words) {
    const w = { o: { ...options }, b, fit, block }, names = Object.keys(FABRICS).sort((x, y) => y.length - x.length);
    let rest = ` ${words.toLowerCase()} `, cloth = fabric;
    const m = new RegExp(`\\b(?:in|of|out of|from) (?:a )?(${names.join('|')})\\b`).exec(rest);
    if (m) { cloth = m[1]; rest = rest.replace(m[0], ' '); }
    for (const [text, about, act] of RULES) {
        const found = new RegExp(`\\b(?:${text})(?![\\w-])`).exec(rest);
        if (!found) continue;
        const key = about === null ? null : [].concat(about).find((k) => k in w.o);
        if (about !== null && !key) throw new RangeError(`tailor: '${found[0].trim()}' is not something that ${block === 'trousers' ? 'trousers have' : `a ${block} has`}: ${SAID[[].concat(about)[0]] || about} cannot be chosen for it`);
        act(found, w, key);
        rest = rest.replace(found[0], ' ');
    }
    rest = rest.replace(FILL, ' ').replace(/\s+/g, ' ').trim();
    if (rest) throw new RangeError(`tailor: '${rest}' is not understood. Said can be lengths ('5 cm longer', 'knee length'), 'looser', 'closer', a cloth ('in linen'), and of a ${block} ${Object.keys(w.o).map((k) => SAID[k]).filter(Boolean).join(', ')}; anything else is an option in numbers: ${Object.keys(w.o).join(', ')}`);
    return { options: w.o, fit: w.fit, fabric: cloth };
}

/** The pattern of a block for a body: `plan` is { block, body, options, fit, fabric, allow, name }. */
export function draft({ block, body, options = {}, fit = 'easy', fabric, allow = 1, name }) {
    const k = BLOCKS[block];
    if (!k) throw new RangeError(`tailor: there is no pattern '${block}'; there are ${Object.keys(BLOCKS).join(', ')}`);
    if (!body && k.needs !== false) throw new TypeError(`tailor: a ${block} is made for a body: give its measures`);
    const b = body ? bodyOf(body) : null, o = { ...k.start(b || {}) };
    for (const [n, v] of Object.entries(options)) { if (!(n in o)) throw new RangeError(`tailor: a ${block} has no option '${n}'; it has ${Object.keys(o).join(', ')}`); if (v !== undefined) o[n] = v; }
    if (o.sleeves !== undefined && typeof o.sleeves !== 'number' && !['none', 'short', 'elbow', 'long'].includes(o.sleeves)) throw new RangeError(`tailor: sleeves are none, short, elbow, long or a length in cm, not '${o.sleeves}'`);
    if (o.neckline !== undefined && !['round', 'v', 'boat'].includes(o.neckline)) throw new RangeError(`tailor: a neckline is round, v or boat, not '${o.neckline}'`);
    if (block !== 'trousers' && typeof o.pockets === 'string') { if (o.pockets !== 'patch') throw new RangeError(`tailor: a ${block} has patch pockets or none; slanted ones are for trousers`); o.pockets = true; }
    for (const n of ['length', 'width', 'height', 'hem', 'fullness']) if (typeof o[n] === 'number' && !(o[n] > 0)) throw new RangeError(`tailor: ${n} is to be above 0, not ${o[n]}`);
    const p = new Pattern(name || block, { body: b, fabric: fabricOf(fabric || k.fabric), fit, allow });
    p.block = block;
    p.options = o;
    k.make(p, b, o);
    return p;
}
