// steps.js — steps for equation.js that are worked out by lib/algebra, and so are true.
//
//   workOut('2x + 3 = 11', ['- 3', '/ 2'])
//   // [{ tex: '2 x+3=11' }, { tex: '2 x = 8', note: '− 3 on both sides' }, { tex: 'x = 4', note: ... }]
//
// Kept apart from the drawing: this brings the whole of lib/algebra with it.

import { isSame, parse, simplify, toTex, toText } from '../../algebra/index.js';

const SIGNS = { '-': '−', '*': '×', '/': '÷' };

/**
 * An equation and what is done to both its sides, one after another: '- 3', '/ 2', '* (x + 1)',
 * '^ 2', or 'simplify'. Gives steps for the moving equation, each with a note unless `notes` is false.
 */
export function workOut(equation, moves, { notes = true } = {}) {
    let e = parse(equation);
    if (e.k !== 'rel') throw new Error(`film: "${equation}" is no equation`);
    const steps = [{ tex: toTex(e) }];
    for (const move of moves) {
        const m = /^\s*([-+*/^])\s*(.+)$/.exec(move);
        if (!m && move.trim() !== 'simplify') throw new Error(`film: "${move}" is nothing to do to both sides`);
        const sign = { '=': '=', '!=': '!=', '<': '<', '<=': '<=' }[e.name], sides = e.args.map((s) => simplify(parse(m ? `(${toText(s)}) ${m[1]} (${m[2]})` : toText(s))));
        if (sign !== '=' && m && !'+-'.includes(m[1])) throw new Error('film: only an equation can be multiplied through, for the sign of an inequality might turn');
        e = parse(`${toText(sides[0])} ${sign} ${toText(sides[1])}`);
        steps.push({ tex: toTex(e), ...(notes && m ? { note: `${SIGNS[m[1]] || m[1]} ${m[2]} on both sides` } : {}) });
    }
    return steps;
}

/**
 * Whether each of some ways to write one value is the same as the one before: [{ step, same }],
 * `same` true, false, or null where lib/algebra cannot tell. The texts are lib/algebra's, not TeX.
 */
export function sameThrough(texts) {
    return texts.slice(1).map((text, i) => { const r = isSame(parse(texts[i]), parse(text)); return { step: i + 1, same: r.zero }; });
}

/** Steps from expressions as lib/algebra writes them, each an equal of the one before: throws where that is not so. */
export function equalSteps(texts, { before = '' } = {}) {
    const wrong = sameThrough(texts).find((r) => r.same === false);
    if (wrong) throw new Error(`film: ${texts[wrong.step]} is not ${texts[wrong.step - 1]}`);
    return texts.map((text) => ({ tex: before + toTex(parse(text)) }));
}
