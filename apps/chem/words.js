// apps/chem/words.js: sentences as tasks. The forms are fixed; what fits none is taken for a name, a SMILES or a formula.

import { ELEMENTS } from '/lib/chem/index.js';

export const EXAMPLES = ['aspirin', 'CN1CCCC1c1cccnc1', 'formula C3H8O', 'carbon nmr of ethyl acetate', 'put nitro on atom 4', 'salicylic acid + acetic anhydride -> aspirin + acetic acid with 5 g salicylic acid and 8 mL acetic anhydride', 'how many moles is 5 g?'];
/** Groups that can be put on an atom, by the atom they hang on. */
export const GROUPS = {
    methyl: 'C', ethyl: 'CC', propyl: 'CCC', isopropyl: 'C(C)C', 'tert-butyl': 'C(C)(C)C', vinyl: 'C=C', phenyl: 'c1ccccc1', hydroxy: 'O', hydroxyl: 'O', methoxy: 'OC', amino: 'N', nitro: '[N+](=O)[O-]', cyano: 'C#N',
    carboxy: 'C(=O)O', carboxyl: 'C(=O)O', formyl: 'C=O', acetyl: 'C(C)=O', acetoxy: 'OC(C)=O', fluoro: 'F', chloro: 'Cl', bromo: 'Br', iodo: 'I', trifluoromethyl: 'C(F)(F)F', sulfo: 'S(=O)(=O)O', sulfanyl: 'S',
};
const UNIT = '(?:kg|mg|g|mmol|mol|m[lL]|[lL])', AMOUNT = `\\d*\\.?\\d+\\s*${UNIT}`, unit = (s) => s.replace(/(\d\s*m?)l$/, '$1L').replace(/(\d\s*m?)l(?=\s)/, '$1L');
const ARROW = /\s(?:->|<=>|<->|=>|\u2192|\u21cc)/, plain = (s) => s.trim().replace(/[?!]+$/, '').trim();

/** 'N' from 'N', 'n' or 'nitrogen'; null for no element. */
export function elementOf(word) {
    const w = word.trim(), up = w[0].toUpperCase() + w.slice(1).toLowerCase();
    if (ELEMENTS.has(up)) return up;
    for (const [el, { name }] of ELEMENTS) if (name && name.toLowerCase() === w.toLowerCase()) return el;
    return null;
}
/** '5 g salicylic acid and 8 mL of acetic anhydride at 80 %' as { given: { name: amount }, at }. */
export function amountsIn(text) {
    let rest = plain(text), at = 1;
    const y = /[,\s]+(?:at|with)\s+(?:a\s+yield\s+of\s+)?([\d.]+)\s*%(?:\s+yield)?$/i.exec(rest);
    if (y) { at = Number(y[1]) / 100; rest = rest.slice(0, y.index); }
    const given = {};
    for (const piece of rest.split(new RegExp(`\\s*(?:,\\s|\\sand\\s|\\s\\+\\s)\\s*(?=${AMOUNT}\\b)`))) {
        const solution = new RegExp(`^(${AMOUNT}\\s+of\\s+[\\d.]+\\s*(?:mol/L|mmol/L|mM|M))\\s+(?:of\\s+)?(.+)$`).exec(piece), dense = new RegExp(`^(${AMOUNT})\\s+(?:of\\s+)?(.+?)\\s+(at\\s+[\\d.]+\\s*g/mL)$`).exec(piece), one = new RegExp(`^(${AMOUNT})\\s+(?:of\\s+)?(.+)$`).exec(piece);
        if (solution) given[solution[2]] = unit(solution[1]); else if (dense) given[dense[2]] = `${unit(dense[1])} ${dense[3]}`; else if (one) given[one[2]] = unit(one[1]); else throw new Error(`"${piece}" is no amount of anything; say it as in "5 g salicylic acid"`);
    }
    return { given, at };
}
/** The kind of spectrum a sentence speaks of, or null. */
export function kindIn(s) {
    if (!/nmr|spectr|\bIR\b|infrared|\bMS\b/i.test(s)) return null;
    return /carbon|13\s*-?\s*c|\u00b9\u00b3c/i.test(s) ? '13C' : /infrared|\bIR\b/i.test(s) ? 'IR' : /mass|\bMS\b/i.test(s) ? 'MS' : /nmr|proton/i.test(s) ? '1H' : null;
}

/** What a sentence asks for: { do, ... }. Throws what is refused. `groups` are the names of the groups in the drawing. */
export function understand(sentence, groups = []) {
    const s = plain(sentence);
    let m;
    if (!s) throw new Error('Nothing was said');
    if (/^undo$/i.test(s)) return { do: 'undo' };
    if (/^redo$/i.test(s)) return { do: 'redo' };
    if (ARROW.test(s)) {
        const text = s.replace(/^(?:balance|react|draw|scheme|show)(?:\s+the)?(?:\s+(?:reaction|scheme|equation))?\s*:?\s+/i, ''), last = Math.max(...['->', '<=>', '<->', '=>', '\u2192', '\u21cc'].map((a) => text.lastIndexOf(` ${a}`))), tail = new RegExp(`\\s(?:with|using|from|for)\\s+(?=${AMOUNT}\\b)`, 'i').exec(text.slice(last));
        return { do: 'react', text: (tail ? text.slice(0, last + tail.index) : text).trim(), ...(tail ? amountsIn(text.slice(last + tail.index + tail[0].length)) : { given: {}, at: 1 }) };
    }
    if ((m = new RegExp(`^(?:how much (?:for|to get)|with|using|use|from|for|take)\\s+(?=${AMOUNT}\\b)(.+)$`, 'i').exec(s))) return { do: 'amounts', ...amountsIn(m[1]) };
    if (/^(?:clean(?:\s*-?up)?|tidy(?: up)?|lay it out)(?: the drawing)?$/i.test(s)) return { do: 'clean' };
    if (/^mirror(?: it| image)?$|^turn it over$/i.test(s)) return { do: 'mirror' };
    if (/^(?:new(?: drawing)?|clear|empty|start over)$/i.test(s)) return { do: 'clear' };
    if ((m = /^(?:(?:make|turn|change)\s+)?atom\s+(\d+)\s+(?:(?:is|into|to|an?)\s+)*([a-z]+)$/i.exec(s) || /^replace\s+atom\s+(\d+)\s+(?:by|with)\s+(?:an?\s+)?([a-z]+)$/i.exec(s))) { const el = elementOf(m[2]); if (!el) throw new Error(`There is no element "${m[2]}"`); return { do: 'atom', at: Number(m[1]), change: { el } }; }
    if ((m = /^charge\s+atom\s+(\d+)\s+(?:by\s+|with\s+)?(\d?)([+\-\u2212])(\d?)$/i.exec(s))) return { do: 'atom', at: Number(m[1]), change: { charge: (m[3] === '+' ? 1 : -1) * Number(m[2] || m[4] || 1) } };
    if ((m = /^(?:put|add|attach)\s+(?:an?\s+)?([\w-]+?)(?:\s+group)?\s+(?:on|at|to)\s+atom\s+(\d+)$/i.exec(s))) { const what = GROUPS[m[1].toLowerCase()] || elementOf(m[1]); if (!what) throw new Error(`No group "${m[1]}" is known; there are ${Object.keys(GROUPS).join(', ')}`); return { do: 'attach', at: Number(m[2]), name: m[1], smiles: /^[A-Z][a-z]?$/.test(what) && !['B', 'C', 'N', 'O', 'P', 'S', 'F', 'Cl', 'Br', 'I'].includes(what) ? `[${what}]` : what }; }
    if ((m = /^(?:remove|delete|erase|take away)\s+atom\s+(\d+)$/i.exec(s))) return { do: 'remove', at: Number(m[1]) };
    if ((m = /^(?:(?:make|turn)\s+)?(?:the\s+)?bond\s+(\d+)\s*(?:-|to|and)\s*(\d+)\s+(?:is\s+|into\s+|an?\s+)*(single|double|triple|wedged?|hashed|plain)$/i.exec(s))) { const w = m[3].toLowerCase(); return { do: 'bond', a: Number(m[1]), b: Number(m[2]), change: w[0] === 'w' ? { wedge: 'up' } : w === 'hashed' ? { wedge: 'down' } : { order: { double: 2, triple: 3 }[w] || 1, wedge: '' } }; }
    if (/^(?:how\s+(?:do|does|can|could|to|would|is|are)\b.*\b(?:mak(?:e|ing)|made|synthesi[sz]ed?|prepared?|produced?|cook(?:ed)?|obtain(?:ed)?)\b|(?:make|synthesi[sz]e|prepare|produce|cook)\b)|\b(?:recipe|procedure|synthesis|synthetic route)\b/i.test(s)) throw new Error('This draws and calculates; it does not say how a substance is made. A reaction you know can be written with its names and an arrow, and is balanced and counted');
    const kind = kindIn(s);
    if (kind) { const of = /\s(?:of|for)\s+(.+)$/i.exec(s); return { do: 'spectrum', kind, of: of && !/^(?:it|this|that|the drawing)$/i.test(of[1]) ? of[1] : null }; }
    if ((m = new RegExp(`^how\\s+(?:much|many\\s+\\w+)\\s+(?:is|are|in)\\s+(${AMOUNT})(?:\\s+of\\s+it)?$`, 'i').exec(s))) return { do: 'convert', amount: unit(m[1]) };
    if ((m = /^(?:where is|where are|light|mark|show)\s+(?:the\s+)?(.+)$/i.exec(s))) { const w = m[1].toLowerCase().replace(/s$/, ''), g = groups.find((n) => n.replace(/s$/, '') === w) || groups.find((n) => n.split(' ').includes(w)); if (g) return { do: 'light', group: g }; if (/^(?:where|light|mark)/i.test(s)) throw new Error(`There is no ${m[1]} in the drawing${groups.length ? `; there are ${[...new Set(groups)].join(', ')}` : ''}`); }
    if (/^(?:what|which|how|is|does|has|name(?: it)?$|describe|tell)\b/i.test(s)) return { do: 'ask', question: s };
    if ((m = /^(?:the\s+)?formula\s+(?:of\s+)?(.+)$/i.exec(s))) return { do: 'formula', text: m[1] };
    return { do: 'draw', text: s.replace(/^(?:draw|show|load|take|open)(?:\s+me)?(?:\s+(?:an?|the|some))?\s+/i, '').replace(/^(?:an?\s+|the\s+)?(?:picture|image|drawing|model|structure|molecule)\s+of\s+/i, '').replace(/^(?:an?|the|some)\s+(?=\S)/i, '').replace(/\s+molecule$/i, '') };
}
