// apps/chem/sayings.js: what one says without knowing any form: "alcohol", "vinegar and baking soda", "is sugar soluble in
// water?", "how much does caffeine weigh?", "replace the nitrogen by carbon". Each is done with the Desk's own means.

import { ELEMENTS, densityOf, digits, molesOf } from '/lib/chem/index.js';
import { Lost } from '/lib/kit/plainly.js';
import { between, burning, given, NAMED, poured, substance } from './everyday.js';
import { elementOf, GROUPS } from './words.js';

const up = (t) => t[0].toUpperCase() + t.slice(1), AMOUNT = /^([\d.]+ ?(?:kg|mg|g|mmol|mol|m[lL]|[lL]))\s+(?:of\s+)?(.+)$/;
const PRONOUN = /^(?:it|this|that|they|them|this one|the (?:drawing|molecule|substance|thing|structure))$/i;
const ASKS = 'mass|weight|formula|name|structure|smiles|boiling point|boiling temperature|melting point|melting temperature|freezing point|solubility|density|groups|functional groups|pka|acidity|composition';
/** Questions that name a substance: what they are of, and what is asked of it once it is drawn. */
const OF = [
    [new RegExp(`^(?:what(?:'s| is| are) |tell me |show me |give me )?(?:the )?((?:molar |exact |molecular |chemical |systematic )?(?:${ASKS})) (?:of|for|in) (.+)$`, 'i'), (m) => [m[2], m[1]]],
    [new RegExp(`^(?:what(?:'s| is) )?(.+?)'s? ((?:molar |molecular )?(?:${ASKS}))$`, 'i'), (m) => [m[1], m[2]]],
    [/^(?:is|are) (.+?) ((?:water ?)?soluble|an? (?:acid|base|salt)|acidic|basic|chiral|aromatic|an? (?:solid|liquid|gas)|solid|liquid)(?: in water| at room temperature)?$/i, (m) => [m[1], `is it ${m[2]}`]],
    [/^(?:does|do|will|can|would) (.+?) (dissolve|melt|boil)(?: in water)?$/i, (m) => [m[1], m[2]]],
    [/^how (heavy|soluble|acidic) is (.+?)(?: in water)?$/i, (m) => [m[2], m[1]]],
    [/^how much does (?:(?:one|a|1) )?(.+?) weigh$/i, (m) => [m[1], 'weigh']],
    [/^(?:at (?:what|which) temperature|when|where|how hot) does (.+?) (boil|melt|freeze)s?$/i, (m) => [m[1], m[2]]],
    [/^what(?:'s| is| are) (.+?) made (?:up )?of$|^what is in (.+)$/i, (m) => [m[1] || m[2], 'composition']],
    [/^(?:what(?:'s| is| are)|tell me about|describe|what does) (.+?)(?: look like| in chemistry)?$/i, (m) => [m[1], 'describe it']],
];
/** What is asked of a substance and is not known here, and what is said instead. */
const CANNOT = [
    [/\b(?:dangerous|toxic|poison(?:ous)?|safe|harmful|explosive|flammable|drink|eat|edible|healthy)\b/i, 'It holds no safety data; the safety data sheet of a substance says that'],
    [/\b(?:colou?r|smells?|tastes?|used for|good for|costs?|price|invented|discovered|expensive)\b/i, 'That is not known here. It can tell the mass, the formula, and of common substances how they dissolve, melt and boil'],
];

/** What has no molecule of its own, and one that is in it. */
const MIXTURES = { oil: 'oleic acid', 'olive oil': 'oleic acid', fat: 'stearic acid', butter: 'butyric acid', soap: 'stearic acid', petrol: 'isooctane', gasoline: 'isooctane', gas: 'methane', air: 'nitrogen', wine: 'ethanol', beer: 'ethanol', coffee: 'caffeine', tea: 'caffeine', milk: 'lactose', honey: 'fructose', cola: 'phosphoric acid', plastic: 'styrene', blood: 'glucose', wood: 'glucose' };

/** "2 cups of vinegar" as { amount, what, who }, or null where it names no substance. */
function portion(text) {
    const t = /\b(?:cups?|spoons?|tbsp|tsp|\w*spoons?|pints?|lit(?:er|re)s?|grams?|kilos?|ounces?|oz|pounds?|lbs?|gallons?|millilit\w+|kilograms?)\b/i.test(text) ? poured(text) : text, m = AMOUNT.exec(t.trim()), what = (m ? m[2] : t).trim(), who = substance(what);
    return who ? { amount: m ? m[1].replace(/(\d ?m?)l$/, '$1L') : '', what, who } : null;
}
/** Two substances put together. */
function mixed(desk, q, sentence) {
    const t = q.replace(/^what (?:happens|comes out|do (?:i|you|we) get|comes|is made) (?:if|when|of|from|by) (?:(?:i|you|we|one) )?/i, '').replace(/^(?:what (?:do|does) |(?:the )?reaction (?:of|between) |how (?:do|does) )/i, '');
    const verb = /^(?:mix(?:ing)?|react|combine|put|add|pour|stir|dissolve|throw) /i.exec(t), rest = verb ? t.slice(verb[0].length) : t;
    for (const m of rest.matchAll(/ (?:and|with|\+|plus|to|on|into|in|onto|meets?|reacts? with|touches) /gi)) {
        const a = portion(rest.slice(0, m.index)), b = a && portion(rest.slice(m.index + m[0].length).replace(/ (?:together|mix|react|make|give|meet|do|are mixed)$/i, ''));
        if (!a || !b) continue;
        const amounts = Object.fromEntries([a, b].filter((x) => x.amount).map((x) => [x.what, x.amount])), some = given(amounts), { reaction } = desk.now;
        const r = between(a.who, b.who);
        if (!r && reaction && a.amount && b.amount) { desk.react(reaction.text, some.given, reaction.at); return { text: `${some.says} ${desk.outcome()}`.trim() }; }
        if (!r) throw new Error(`What ${a.what} and ${b.what} give is not known here. Write it with an arrow and it is balanced and counted: “${a.what} + ${b.what} -> …”`);
        if (r.never) throw new Error(r.never);
        if (r.nothing) return { text: r.nothing };
        desk.react(r.text, some.given);
        return { text: [r.says, some.says, a.amount || b.amount ? counted(desk) : ''].filter(Boolean).join(' ') };
    }
    return null;
}
/** What comes of amounts, and how large the gas is. */
function counted(desk) {
    const { result: r } = desk.prep, gas = r.parts.find((p) => p.side > 0 && p.grams !== null && p.formula.toText() === 'CO2');
    return `${desk.outcome().split('. ').filter((s) => !/→|->/.test(s)).join('. ')}${gas ? ` The gas fills about ${digits(Number(gas.mol) * 24, 2)} L.` : ''}`;
}
/** "the nitrogen" as "atom 4" where there is one. */
export function byElement(s, text) {
    if (!/^(?:put|add|attach|remove|delete|erase|take|replace|swap|change|make|turn|charge)\b/i.test(text)) return text;
    let t = text.replace(/^swap (.+?) (?:for|with|by) /i, 'replace $1 by ').replace(/^(?:change|turn) (.+?) (?:into|to|for) (?:an? )?(\w+)$/i, (all, a, b) => (elementOf(b) ? `replace ${a} by ${b}` : all)).replace(/^take (.+?) (?:away|off|out)$/i, 'remove $1');
    t = t.replace(/\bthe (?:only |single )?(\w+)( atom)?\b/gi, (all, word, atom) => {
        const el = elementOf(word); if (!el || (word.length < 3 && !atom && word !== el)) return all;
        const at = s.atoms.flatMap((a, i) => (a.el === el ? [i + 1] : [])), name = ELEMENTS.get(el).name.toLowerCase();
        if (!at.length) throw new Error(el === 'H' ? 'Hydrogens are not drawn: they are counted from the bonds. Say what is to be in their place, as in “put chloro on atom 4”' : `There is no ${name} in the drawing`);
        if (at.length > 1) throw new Error(`There are ${at.length} ${name}s: atoms ${at.join(', ')}. Say which, as in “atom ${at[0]}”`);
        return `atom ${at[0]}`;
    });
    return t.replace(/\bthe (double|triple) bond\b/i, (all, kind) => { const is = s.bonds.filter((b) => b.order === { double: 2, triple: 3 }[kind.toLowerCase()]); if (is.length !== 1) throw new Error(is.length ? `There are ${is.length} ${kind} bonds: ${is.map((b) => `${b.a + 1}-${b.b + 1}`).join(', ')}. Say which, as in “bond ${is[0].a + 1}-${is[0].b + 1}”` : `There is no ${kind} bond in the drawing`); return `bond ${is[0].a + 1}-${is[0].b + 1}`; });
}

/** Does what a sentence says that needs no form: { text, tries, took }, or null where it is none of these. */
export function saying(desk, sentence) {
    const q = sentence.trim().replace(/[?!.]+$/, '').trim(), mixture = MIXTURES[sentence.toLowerCase().replace(/[?!.]+$/, '').replace(/^(?:what(?:'s| is) |draw |show (?:me )?)?(?:an? |the |some )?/, '').trim()], low = q.toLowerCase(), { sketch: s } = desk;
    let m;
    if (/\s(?:->|<=>|<->|=>|\u2192|\u21cc)/.test(q)) return null;
    if (mixture) throw new Error(`That is a mixture and no one molecule. Name one in it: “${mixture}”`);
    const named = NAMED[low.replace(/^(?:what is |show me |show )?(?:the )?(?:(?:equation|reaction|formula) (?:of|for) )?/, '')];
    if (named) { desk.react(named.text); return { text: named.says }; }
    if ((m = /^(?:what happens (?:when|if) )?(?:(?:(?:i|you|we) )?burn(?:ing)?|(?:the )?combustion of) (.+)$/i.exec(q) || /^(?:what happens (?:when|if) |how does |does )?(.+?) (?:burns?|is burn(?:t|ed)|combusts)$/i.exec(q))) {
        const it = PRONOUN.test(m[1]), who = it && s.size ? { name: desk.systematic().common || 'it', molecule: s.molecule } : substance(m[1]);
        if (who) { const r = burning(who); if (!r) throw new Error(`How ${who.name} burns is not worked out here: only what is made of carbon, hydrogen and oxygen`); desk.react(r.text); return { text: r.says }; }
        if (it) throw new Error('Nothing is drawn yet');
    }
    // Before names and atoms: "put nitro on atom 4" is no mixture.
    if (!/\batom \d/i.test(q) && (m = mixed(desk, q))) return m;
    if ((m = /^how (?:much|many \w+) (?:is|are|are there in|are in|in) (.+)$/i.exec(q))) {
        const p = portion(m[1]);
        if (p && p.amount) {
            const some = given({ [p.what]: p.amount }), f = p.who.molecule.formula, mL = /^([\d.]+)\s*(mL|L)$/.exec(Object.values(some.given)[0]);
            let amount = Object.values(some.given)[0];
            if (mL) { const rho = densityOf(p.who.molecule); if (!rho) throw new Error(`How heavy a millilitre of ${p.what} is, is not known here; say it in grams`); amount = `${Number((Number(mL[1]) * (mL[2] === 'L' ? 1000 : 1) * rho).toPrecision(4))} g`; }
            const { n } = molesOf(f, amount);
            return { text: [some.says, `${up(p.amount)} of ${p.what} is ${digits(n)} mol, or ${digits(n.mul(f.weight))} g, of ${p.who.name}.`].filter(Boolean).join(' ') };
        }
    }
    if ((m = /^how many (?:(\w+?)s?( atoms?)?|atoms)(?: (?:are|does|do|has|is|have)(?: there)?)?(?: (?:it|this|that))?(?: have| has)?(?: in (.+))?$/i.exec(q)) && (/^atom/i.test(m[1] || 'atom') || elementOf(m[1]))) {
        if (m[3] && !PRONOUN.test(m[3])) { const it = substance(m[3]); if (!it) return null; desk.take(m[3], it.molecule); }
        if (!desk.sketch.size) throw new Error('Nothing is drawn yet');
        const el = /^atom/i.test(m[1] || 'atom') ? null : elementOf(m[1]), f = desk.facts.about.formula, n = [...f.counts].filter(([k]) => !el || k.replace(/^\d+/, '') === el).reduce((a, [, c]) => a + c.toNumber(), 0);
        return { text: `${n} ${el ? ELEMENTS.get(el).name.toLowerCase() : 'atom'}${n === 1 ? '' : 's'}: ${f}.` };
    }
    if (/^(?:what|which|how|is|are|does|do|will|can|would|when|where|at|tell|describe|show|give|the)\b|'s? /i.test(q)) for (const [form, of] of OF) {
        if (!(m = form.exec(q))) continue;
        const [who, ask] = of(m), own = PRONOUN.test(who);
        if (own) return { text: desk.answer(ask) };
        const it = substance(who);
        if (it) { if (!desk.sketch.size || !desk.is(it.molecule)) desk.take(who, it.molecule); return { text: [it.says, desk.answer(ask)].filter(Boolean).join(' ') }; }
        // "The mass", "its name", "left over" are of what is there; anything else is a name not known.
        if (ask === 'describe it' && !/^(?:its?|the|my|left|wrong|drawn|there|here|in|this|that)\b/i.test(who) && !new RegExp(`\\b(?:${ASKS})\\b`, 'i').test(who)) throw new Lost(sentence, `No substance is known here as “${who}”; another name, a formula or a SMILES may do`);
    }
    const cannot = CANNOT.find(([re]) => re.test(low) && /^(?:what|which|how|is|are|can|does|do|who|when)\b/.test(low));
    if (cannot) throw new Error(cannot[1]);
    if (/^(?:show )?(?:the |a |its )?spectr(?:um|a)$/.test(low)) return { ...desk.do({ do: 'spectrum', kind: '1H', of: null }), took: 'The proton NMR was taken; the others are beside it.' };
    if ((m = /^(?:put|add|attach|hang) (?:an? |another |one more )?([\w-]+?)(?: group| atom)?$/i.exec(q)) && (GROUPS[m[1].toLowerCase()] || elementOf(m[1]))) {
        if (!s.size) throw new Error('Nothing is drawn yet that it could be put on');
        throw new Error(`Say where: “put ${m[1].toLowerCase()} on atom ${Math.min(4, s.size)}”. The button Numbers shows the atoms' numbers`);
    }
    return null;
}
