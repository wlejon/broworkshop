# algebra

Symbolic and exact mathematics, and a TeX reader that makes MathML for bro to lay out.

```js
import { parse, sym, integrate, solve, limit, N, compile, toMathML, texToMathML } from '/lib/algebra/index.js';

const x = sym('x');
const r = integrate('1/(x^4 + 1)', x);
r.value.toString();     // an expression in logarithms and arctangents
r.check;                // { status: 'proved', how: 'the derivative of the value is the integrand: ...' }
N('pi^2/6', 40).text;   // 40 digits, each settled by interval arithmetic
```

Wherever a function takes an expression it also takes text, a number, a BigInt or a `Q` (an exact fraction).
A number is what it is written as: `0.1` is 1/10.

## How far an answer can be trusted

Answers that can be checked are objects `{ value, check, ... }`. `check.status` is one of

| status | meaning |
|---|---|
| `proved` | shown to hold; `how` says by what (a normal form that is 0, a bound for algebraic numbers, interval arithmetic) |
| `sampled` | it held to many digits at every point tried |
| `unchecked` | nothing could be said |
| `refuted` | it fails somewhere; `at` says where. Rarely handed out: a refuted candidate is dropped where there is another |

When nothing is found `value` is `null`, or the integral or sum as it was put with `found: false`.

`isZero(e)` and `isSame(a, b)` are the test itself: `{ zero: true | false | null, sure, how, at }`.

## Expressions

`sym('x', { positive: true })` makes a symbol; what is assumed (`real`, `positive`, `negative`, `nonnegative`,
`nonpositive`, `integer`, `nonzero`) is part of it, so `sym('x')` and a positive `x` are two symbols. Rewriting
holds for complex values and principal branches unless an assumption allows more: `sqrt(x^2)` stays, and is `x` for a positive one.

An expression is one object: two are equal in form exactly when they are `===`. They have methods `add sub mul div pow neg`,
`at(x, value)` (or `at([[x, 1], [y, 2]])`), `toString()` and `toTex()`. Objects made are kept for the life of the page.

Text: `2x^2 + sin(x)/3`, `sin x`, `sin^2(x)`, `|x|` as `abs(x)`, `n!`, `pi e i oo`, relations `= != < <= > >=`. `1/2x` is x/2.
A longer unknown name before a bracket, or `f g h`, is an unknown function. `parse(text, { functions: { y: 'x' } })` reads `y''` as a
derivative of `y(x)`. What cannot be read throws a `ParseError` with `at`, `line` and `column`.

| for | functions |
|---|---|
| forms | `simplify` `expand` `factor` `factorList` `normal` (one fraction in lowest terms) `collect` `apart` `trigToSums` `trigToExp` `expandLogs` `joinLogs` `assuming` |
| numbers | `N(e, digits, env)` `toNumber` `evaluate` (complex balls) `factorInt` `isPrime` `modpow` `minimalPolynomial` `rootOf(p, x, k)` `isAlgebraicZero` |
| polynomials | `gcd` `resultant` `discriminant` `groebner(list, vars, { order })` `solvePolynomial` `polyRoots` `coefficients` |
| calculus | `diff(e, x, n)` `gradient` `integrate(f, x)` `integrate(f, x, a, b)` `quadrature` `limit(e, x, a, side)` `series(e, x, a, n)` `sum(f, k, a, b)` `product` `antidifference` |
| equations | `solve(eq, x, { domain, radicals })` `solveSystem(eqs, vars)` `solveInequality` `nsolve(eq, x, lo, hi)` `solveIntegers(relations, bounds)` |
| differential equations | `dsolve(eq, y, { at: { 'y(0)': 1 } })` `dsolveSystem(A, x, { b, start })` |
| matrices | `matrix(rows)`: `times plus det rref inverse solve nullspace charpoly eigen jordan svd lu qr exp` |
| units | `quantity('3 km/h').to('m/s')` `temperature` `dimensionOf(e, { v: 'm/s' })` `dimensionless` `defineUnit` `CONSTANTS` |
| code | `compile(e, [x, y])` `closureOf(e, [x, y])` (without making code, for workers) `kernelSource` `compileKernel` |

What to know of some of them:

- `integrate` always finds the integral of a quotient of polynomials; one that needs roots of a polynomial without a formula
  is a `rootsum`. For the rest it tries substitution, parts, tables and the parallel Risch method; `found: false` is no
  proof that there is none. Logarithms are written without absolute values. A definite integral is held against quadrature, and is
  `proved` where the antiderivative is shown to be continuous between the ends (`proofs.js`: every place it could jump at is found).
- `solve` gives complex solutions unless `domain: 'real'` or a real symbol asks for real ones. Solutions of periodic equations
  hold the symbol `result.integer`. `complete: false` says there may be others.
- `nsolve` proves that the roots it gives are there and that the interval has no others, or lists the pieces it could not decide.
- `solveIntegers` asks `bro.solveWithCert`, whose numbers have 32 bits, and puts what it finds into the relations exactly.
- `limit` answers `value: null` and `why` where there is none, or where the two sides differ (`left`, `right`).
- `series(e, x, a, n)` has all terms below the n-th power, negative, broken and logarithmic ones too.
- Matrix answers have `conditions`: expressions taken not to be zero on the way. `jordan()` gives `{ P, J, chains }` with A P = P J, `svd()`
  `{ U, S, V, values, rank }` for real entries; both are exact, and null where an eigenvalue has no formula.
- `assuming(e, { x: 'positive' })` or `assuming(e, ['x > 2', 'x < y'])` simplifies with more known.
- `compile` gives a JavaScript function over doubles with shared parts worked out once; its `source` and `check` are on it.
  `kernelSource` writes brokernel, in `f32` or, for the CPU, `f64`.

Special functions known: gamma, digamma, zeta, erf, erfi, Ei, li, Si, Ci, Li2, lambertW, binomial, factorial. Apart from the elementary functions
they have numbers for real arguments only.

## Steps

The working, line by line: a list of `{ tex, why, check }`, `check` as above or `null` for a line that only says what was put.

| for | functions |
|---|---|
| calculus | `limitSteps(e, x, a, side)` `seriesSteps(e, x, a, n)` `definiteSteps(f, x, a, b)` |
| differential equations | `odeSteps(eq, y, result)`: by the class `dsolve` named in `kind` |
| systems | `systemSteps(eqs, vars)` `groebnerSteps(list, vars, { order })` `resultantSteps(f, g, x)` |
| matrices | `rrefSteps` `determinantSteps` `inverseSteps` `eigenSteps` `jordanSteps` `svdSteps`, each of a matrix |
| units, assumptions | `conversionSteps('90 km/h', 'm/s')` `assumingSteps(e, { x: 'positive' })` |

Most take the answer as a last argument, so that it is not worked out twice. Where no rule of the schoolbook leads on, the last line
says by which algorithm the answer was found. A limit's last line is `proved` when each line follows by a rule whose
conditions were shown to hold. Steps for derivatives, antiderivatives and single equations are in `apps/notebook/steps.js`.

## TeX

```js
parseTeX('\\int_0^1 x^2 \\,dx');         // the expression; texToText gives the text parse() reads
textToTex('1/2 + sin(x)^2');              // what was typed as TeX, not worked out
texToMathML('\\frac{1}{2}').mathml;
texToMathML(text, { display: true, macros: { R: '\\mathbb{R}', norm: ['\\lVert #1\\rVert', 1] } });
typeset(element, text);        // into the page; errors are shown in their place
toMathML(expression);
```

`parseTeX` reads mathematics with a value: what `toTex` writes comes back as the same expression (but `\gamma` is always the letter), and so
does what people write, with `\frac12`, `\sin^{-1}`, `|x|`, `x_{\text{max}}`. `f`, `g`, `h` and the names in `functions` are functions
before a bracket. What only sets type, such as `\pm` or an array, throws a `ParseError` with its place.

`texToMathML` reads TeX's and amsmath's mathematics: scripts, fractions and binomials, roots, accents and braces, stretchy and sized delimiters,
operators with limits, alphabets, text with mathematics inside, colours, boxes and strikes, phantoms, spaces, long arrows, `matrix` and its kin, `cases`,
`array` with lines, `aligned`, `align`, `gather`, `multline`, `split`, `\substack`, tags; and `\newcommand`, `\renewcommand`, `\providecommand`, `\def`
(with delimited parameters), `\let` and `\DeclareMathOperator`. `macrosFrom({})` makes a map that keeps definitions from one text to the next.
Equations are not numbered by themselves.

An error is a `TexError` with `reason`, `from`, `to`, `line` and `column` in the text as written, also for what a macro made (the place of
its call). With `recover: true` nothing is thrown: an `merror` stands where it went wrong and `errors` lists them all.

The result is MathML Core with TeX's spaces on the operators and letters in Unicode's mathematical alphabets. The one
exception is `menclose`, for boxes and strikes, which bro has and Core has not.

## Files

`num` integers and fractions, `real` balls, `core` expressions, `functions` what is known of functions and derivatives, `upoly` and `poly` polynomials,
`normal` normal forms, `numeric` values, `algebraic` algebraic numbers, `simplify` the zero test and shorter forms, `ratint` `heurisch` `integrate`, `series` `limits`
`sums`, `polysolve` `groebner` `resultant` `solve`, `matrix`, `ode`, `units`, `compile` `closures`, `parse` `print`, `proofs` continuity and
plain limits, `steps/` the working shown, `tex/` (`text.js` is the reader of mathematics, the rest makes MathML).

Tests: `bash scripts/validate.sh --tests 'lib/algebra/tests/test_*.js'`. The demo is `lib/algebra/demo`.
