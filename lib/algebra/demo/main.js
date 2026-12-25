// One expression and what can be done with it, and a field of TeX set as it is typed.
import { ZERO, diff, dsolve, equation, factor, integrate, parse, series, simplify, solve, sym, toTex, typeset } from '/lib/algebra/index.js';

const $ = (id) => document.getElementById(id), x = sym('x');
const side = (e) => (e.k === 'rel' ? e.args[0].sub(e.args[1]) : e);
/** Each answers { tex, check }. */
const ACTS = {
    simplify: (e) => ({ tex: `${toTex(e)} = ${toTex(simplify(e))}` }),
    factor: (e) => ({ tex: `${toTex(e)} = ${toTex(factor(e))}` }),
    differentiate: (e) => ({ tex: `\\frac{d}{dx}\\left(${toTex(e)}\\right) = ${toTex(simplify(diff(e, x)))}` }),
    integrate: (e) => { const r = integrate(e, x); return { tex: r.found ? `\\int ${toTex(e)}\\,dx = ${toTex(r.value)}` : toTex(r.value), check: r.check }; },
    series: (e) => { const r = series(e, x, 0, 6); return { tex: `${toTex(e)} = ${toTex(r.value)}${r.exact ? '' : ` + O\\left(x^{${toTex(r.order)}}\\right)`}`, check: r.check }; },
    'solve = 0': (e) => { const r = solve(side(e), x); return { tex: r.value.length ? r.value.map((v) => `x = ${toTex(v)}`).join(',\\quad ') : '\\text{nothing found}', check: r.check }; },
    "y' = ...": (e) => {
        const y = parse('y(x)', { functions: { y: 'x' } }), r = dsolve(equation(parse("y'", { functions: { y: 'x' } }), e), y);
        return { tex: r.value ? `y = ${toTex(r.value)}` : r.implicit ? toTex(r.implicit) : '\\text{nothing found}', check: r.check };
    },
};
let act = 'integrate';

function note(id, text, cls = '') { $(id).textContent = text; $(id).className = `note ${cls}`; }
function answer() {
    for (const b of $('acts').children) b.className = b.textContent === act ? 'on' : '';
    try {
        const e = parse($('expression').value, { functions: { y: 'x' } }), r = ACTS[act](e || ZERO);
        typeset($('answer'), r.tex, { display: true });
        note('check', r.check ? `${r.check.status}: ${r.check.how}` : '', r.check ? r.check.status : '');
    } catch (error) { $('answer').innerHTML = ''; note('check', error.message, 'error'); }
}
function set() {
    const r = typeset($('set'), $('tex').value, { display: true });
    note('errors', r.errors.map((e) => e.message).join('\n'), r.ok ? '' : 'error');
}

for (const name of Object.keys(ACTS)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.addEventListener('click', () => { act = name; answer(); });
    $('acts').appendChild(b);
}
$('expression').addEventListener('change', answer);
$('tex').value = String.raw`\newcommand{\R}{\mathbb{R}}
f(x) = \begin{cases} \displaystyle\sum_{n=0}^{\infty} \frac{x^n}{n!} & x \in \R \\[4pt]
  \sqrt{1 + \vec{v}\cdot\vec{w}} & \text{otherwise} \end{cases}`;
$('tex').addEventListener('input', set);
answer();
set();
